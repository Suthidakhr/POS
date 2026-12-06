# Development Guide

> How to work on this codebase: what to run, what you must not break, recipes
> for the changes that come up most, and how the tests are meant to be used.
>
> Written for whoever picks this up next — including the author six months from
> now. It keeps the reasoning, not just the instructions, because the reasoning
> is the part that stops you reintroducing a bug that was already fixed once.

---

## Contents

1. [Running it](#1-running-it)
2. [Three invariants](#2-three-invariants)
3. [Where things live](#3-where-things-live)
4. [Recipes](#4-recipes)
5. [Testing](#5-testing)
6. [Releasing](#6-releasing)
7. [Conventions](#7-conventions)

---

## 1. Running it

```bash
git clone <repo> && cd POS
npm install
cd server && npm install && cd ..

cp server/.env.example server/.env    # then fill in DATABASE_URL and JWT_SECRET
npm run dev:all                       # Vite on :5173, Express on :3001
```

Open http://localhost:5173 and sign in as `Manager` with PIN `1234`.

The server creates its own schema, seeds 26 menu items and seeds that Manager
account on first run, so an empty database is a valid starting point. Full setup
including PostgreSQL installation is in [§4 and §5 of the README](../README.md#4-setup-instructions).

**The two processes are not symmetrical.** Vite serves the frontend and proxies
`/api/*` to Express; that proxy exists only in development. In production a
single Express process serves both the API and the built frontend out of
`dist/`, which is why `NODE_ENV=production` changes real behaviour and not just
log verbosity. When you are debugging something that only happens on the live
deployment, reproduce it the same way:

```bash
npm run build
cd server && NODE_ENV=production node server.js
# everything on http://localhost:3001
```

---

## 2. Three invariants

These are the properties that would be expensive to lose. Each one was absent
at some point, each one caused a real defect, and each one is cheap to break
again by accident.

### The server decides what an order costs

`POST /api/orders` takes item ids and quantities. Prices are read from
`menu_items` inside the transaction, every amount is computed in
`server/lib/pricing.js`, and the line-item snapshot is written from the
database row — never from the request.

`src/constants.ts` holds the same VAT and member-discount rates so the cart can
show a live total while the cashier builds it. **That copy is for display
only.** If the two ever disagree, the server's figure is the one that is
charged and reported; the screen is simply wrong until you fix it.

> **What it looked like when this was missing:** the request carried
> `subtotal`, `tax` and `total`, and the server wrote them as given. A crafted
> call booked ten drinks for ฿1, and the sales report believed it.

**If you add anything that touches money**, it goes in `pricing.js` and it gets
a unit test. That file is the only place in the system allowed to decide an
amount.

### Roles are enforced on the server, per route

`server/middleware/requireRole.js` is the boundary. The sidebar hiding a link
is a convenience for the person using the till, not a security control.

Any new endpoint that writes prices, deletes records, or touches accounts needs
its own gate:

```js
router.delete('/:id', requireRole('manager'), async (req, res, next) => { … })
```

The role matrix in [API.md § 2](./API.md#2-roles-and-access) is the
specification. Keep it current — it is the thing a buyer reads to decide
whether to trust the system.

> **What it looked like when this was missing:** only the staff endpoints
> checked a role. A cashier could delete orders and rewrite menu prices by
> calling the API directly.

### Every write publishes an event after COMMIT

Mutating routes call `events.publish()` so a second till or a kitchen screen
stays current. Two rules, both of which matter:

**After `COMMIT`, never inside the transaction.** A subscriber that reacts by
reading the database must not be told about a state the transaction has not
made visible yet.

**Send the change, not a ping.** An event carries the new order, or
`{ id, status, completedAt }`, so clients merge it. The tempting alternative —
broadcast "orders changed", let each client refetch — means three devices each
re-downloading the order history every time someone taps a status button.

```js
await client.query('COMMIT')
events.publish('order:status', { id, status, completedAt })
```

A new write endpoint that forgets to publish leaves other devices showing
stale data, and nothing will fail loudly to tell you.

---

## 3. Where things live

```
src/
  App.tsx            all shared state, the auth gate, SSE merge handlers
  api.ts             every HTTP call, typed; nothing else calls fetch
  theme.ts           all 45 colours — the only place a hex literal belongs
  constants.ts       VAT and member-discount rates, for display only
  shop.ts            shop name, address, tax id — printed on receipts
  types/index.ts     the shapes shared with the API
  hooks/
    useBreakpoint.ts     mobile / tablet / desktop
    useServerEvents.ts   the live feed client, with reconnect resync
  components/        one file per screen, plus Receipt.tsx

server/
  server.js          mount order, error mapping, graceful shutdown
  db.js              pool, schema, migrations, constraints, row mappers
  lib/
    pricing.js       the only place an amount is decided
    validate.js      request-body validation, no dependencies
    constants.js     closed value sets, shared with the CHECK constraints
    events.js        SSE fan-out
    seed-menu.js     starter catalogue
  middleware/
    auth.js          requireAuth, verifies the session cookie
    requireRole.js   requireRole('manager')
  routes/            auth · menu · members · orders · staff · summary

tests/
  receipt-print.e2e.cjs   real Chrome, real clicks
  run-e2e.cjs             boots the server, runs the suite, shuts it down
```

Two deliberate oddities worth knowing before they confuse you:

**`SettingsPage` and `SummaryPage` fetch their own data** instead of taking it
as props. Both are manager-only, and neither one's data is needed anywhere
else, so lifting it into `App.tsx` would mean every cashier session fetching
lists it can never see.

**Runtime dependencies are listed in both `package.json` files.** That
duplication is what lets a host run one `npm install` at the root and then
`node server/server.js`. Upgrading a package means editing both files.

---

## 4. Recipes

### Add an API endpoint

1. Add the route in `server/routes/<resource>.js`.
2. Validate the body with `server/lib/validate.js` — every field, no
   exceptions. Validation failures return `400` naming the field.
3. Gate it with `requireRole('manager')` if it writes prices, deletes records,
   or touches accounts.
4. If it writes, `events.publish()` the change **after `COMMIT`**.
5. Add the typed call to `src/api.ts`. Nothing else in the frontend calls
   `fetch`.
6. Document it in [API.md](./API.md), including the role and the error cases.

### Add a database column

There is no migration tool. `server/db.js` has three blocks that run on every
startup, and **every statement must be safe to run repeatedly**:

| Block | Add what |
|---|---|
| `CREATE_TABLES` | the column in the `CREATE TABLE`, for a fresh database |
| `MIGRATE` | `ALTER TABLE … ADD COLUMN IF NOT EXISTS`, then any backfill, then `SET NOT NULL` if it needs one |
| `CONSTRAINTS` | a `CHECK` if the column has a closed set or a range |

Order matters inside `MIGRATE`: backfill before `SET NOT NULL`, or the
constraint fails on existing rows.

Then update `mapOrder` / `mapMember` / `mapMenuItem` in `db.js`, the interface
in `src/types/index.ts`, and the column table in
[DATABASE.md](./DATABASE.md).

> A constraint that existing data violates logs a warning and is skipped
> rather than aborting startup. That is on purpose — an upgrade must never
> leave a cafe unable to open. It also means **you have to read the startup
> log** after deploying a new constraint; look for `Skipped constraint`.

### Add a screen

1. Add the id to the `Page` union in `src/types/index.ts`.
2. Add an entry to `ALL_NAV` in `Sidebar.tsx`, with the roles that may see it.
3. If cashiers must not reach it, add the id to `CASHIER_PAGES` in `App.tsx` —
   and remember that guard is cosmetic. The server-side gate is the real one.
4. Render it in the page switch in `App.tsx`.

### Rebrand for another cafe

Two files: `src/theme.ts` for the palette and the matching `:root` block in
`src/index.css`. There are no hex literals in `src/components`, so nothing
else needs touching.

`src/shop.ts` holds the name, address, phone and tax id that print on
receipts.

### Change the starter menu

`server/lib/seed-menu.js`. It is read once, only when `menu_items` is empty, so
editing it has no effect on a database that already has a menu — change those
rows from the Menu screen instead.

### Change the VAT or member-discount rate

Both rates exist twice on purpose: `server/lib/pricing.js` decides what is
charged, `src/constants.ts` shows a live total in the cart. **Edit both, in the
same commit**, and update the assertion at the bottom of
`server/lib/pricing.test.js` that pins the expected values.

Past orders keep the rates they were placed with, because the resulting
amounts are stored on the order row rather than recomputed.

---

## 5. Testing

```bash
npm test          # unit — pure functions, no browser, no database
npm run test:e2e  # end to end — builds, boots the server, drives real Chrome
npm run test:all  # both
./check.sh --e2e  # the release gate: the above plus the static checks
```

`npm run test:e2e` needs `server/.env` pointing at a reachable database with at
least one order in it to print.

### The rule that matters most

**A test that passes on broken code is worse than no test.** It certifies the
bug and stops anyone looking there again.

So before you trust a test, watch it fail. Either write it before the fix, or
put the bug back:

```bash
git stash push src/components/Receipt.tsx
npm run build && npm run test:e2e     # must FAIL
git stash pop
npm run build && npm run test:e2e     # must PASS
```

If a test is green the first time you ever run it, you have learned nothing
about the code — only that the test runs.

### A worked example, including the wrong turn

The receipt button stopped working. The sequence is worth keeping because
almost none of it was the part that looked obvious.

**First diagnosis, wrong.** `PrintableReceipt` had `useEffect(…, [onDone])`,
and `onDone` was an inline arrow at the call site — a new function on every
render, so the effect re-ran constantly and its cleanup cancelled the pending
`requestAnimationFrame` that called `window.print()`. A plausible story, and a
real fragility.

**The test disproved it.** An end-to-end test clicked the button and asserted
`window.print` was reached. It passed on the broken code. The fragility was
real; it was not the cause.

**The test was also too weak.** "One click prints once" is not the
requirement. A cashier whose first copy came out crooked presses the button
*again* — so the requirement is that **every** press prints. Asserting three
presses produce three prints failed immediately with `1 !== 2`.

**The actual cause.** State held the order being printed. Pressing the same
button twice called `setReceiptOrder` with the identical object; React compared
it, found no change, skipped the re-render, and the effect never ran again. The
state also never cleared, because clearing hung entirely off the `afterprint`
event — which does not fire in headless Chrome and is unreliable in Safari.

**The fix.** State holds a print *request* — the order plus an incrementing
counter — so every press is a distinct value, and the component gets a new
`key` per request so each press is a fresh mount. `window.print()` blocks until
the preview closes in Chrome and Firefox, so the clear runs straight after it
as well as on `afterprint`, guarded against firing twice.

Three things to take from it: a plausible diagnosis is not a confirmed one;
the assertion has to match what someone actually does, not the simplest thing
you can assert; and the thing that found the truth was a probe that measured
each stage separately — did JS reach `print()`, did the browser fire
`beforeprint`, did it fire `afterprint`, what does the print stylesheet
compute.

### Which layer to write

| Write a unit test when | Write an end-to-end test when |
|---|---|
| The failure mode is **a wrong answer** | The failure mode is **wrong wiring** |
| Money, rounding, validation rules, date boundaries | A button that does not fire, state that does not clear, CSS that hides the wrong element, two devices disagreeing |
| Milliseconds, no setup, run constantly | Seconds, needs a browser and a database |
| `server/lib/*.test.js`, run by `node --test` | `tests/*.e2e.cjs`, run by puppeteer |

Unit tests could never have caught the receipt bug: the arithmetic was correct
the whole time. Equally, an end-to-end test is a clumsy way to check that
`round(153 × 0.07)` is 11.

### What is missing

**HTTP-level route tests.** There is no automated coverage of the API itself —
that an unauthenticated request gets `401`, a cashier gets `403` on a manager
route, a negative price gets `400`, the orders cursor does not repeat a row.
All of that has been verified by hand but nothing re-checks it.

That is the highest-value gap. The shape would be: start the Express app
against a scratch database, hit routes with `fetch`, assert status and body,
and tear the database down afterward. `node --test` is enough; no framework
needed.

**Frontend component tests.** Nothing renders a component in isolation. Vitest
plus Testing Library would make assertions like "the Remove button is absent
for a cashier" cheap, where today they need a whole browser.

**CI.** Nothing runs any of this automatically. A workflow running
`npm ci && npm run build && npm test` on push would take minutes to add; the
end-to-end suite needs a database, so it belongs in a separate job.

---

## 6. Releasing

1. **Bump the version in two files** — `package.json` and
   `server/package.json`. `GET /api/health` reports the root one, which is how
   you confirm a deploy actually went out.
2. **Write the CHANGELOG entry.** Breaking changes get their own heading with
   the before and after shape, because that is what an integrator needs.
   Versioning follows [semver](https://semver.org): a changed response shape is
   a major bump, however small the diff.
3. **`./check.sh --e2e`** — the gate. Build, unit tests, the end-to-end suite,
   and the static checks: no stray hex literals, `.env.example` documents every
   variable the server reads, the two manifests agree on versions and
   dependencies, every documentation link resolves, no attribution trailer in
   an unpushed commit.

   It decides, and nothing else does. "I checked" is not a result; the exit code
   is. On its first run it caught a variable the server reads that the template
   a buyer copies did not document — the same class of bug as the missing
   `JWT_SECRET` that had supposedly been fixed by hand a release earlier.

   The idea of putting the pass/fail decision in a deterministic script, outside
   anyone's judgement, is taken from Panit Watcharawitch's Software Factory and
   its Quality Gate: <https://github.com/panitw/software-factory>. This is a much
   smaller version of it.
4. **Push to `main`.** The host redeploys from there.
5. **Confirm the deploy, do not assume it.**

   ```bash
   curl https://<your-app>/api/health
   # {"status":"ok","database":"connected","version":"2.0.0","liveClients":0}
   ```

   The version in that response is the proof. A matching bundle hash between
   what the host serves and what you built locally is stronger still:

   ```bash
   curl -s https://<your-app>/ | grep -o 'assets/index-[^"]*'
   ls dist/assets
   ```

6. **Read the startup log** if the release touched the schema. `initDB()` runs
   before the server listens and exits on failure, so a healthy `/api/health`
   already proves the migration completed — but a `Skipped constraint` warning
   means existing data violated a new constraint and it was skipped to keep the
   cafe open. That needs following up.

Deployment specifics — environment variables, the host's build commands, the
post-deploy checklist — are in [DEPLOYMENT.md](./DEPLOYMENT.md).

---

## 7. Conventions

**Money is whole Thai Baht, stored as `INTEGER`.** No decimals anywhere, no
floats. Thai Baht has no sub-unit used in cafe pricing, so integer arithmetic
is exact and there is no rounding drift to reason about. `Math.round()` at the
point a rate is applied, never later.

**No hex literals in `src/components`.** Colour comes from `src/theme.ts`. This
is checkable:

```bash
grep -rE '#[0-9A-Fa-f]{3,6}' src --exclude=theme.ts --exclude=index.css
```

That should print nothing.

**`src/api.ts` is the only file that calls `fetch`.** Components never talk to
the network directly, so the API surface is readable in one place.

**Snapshot, do not join, for historical records.** `order_items` stores the
item's name, price, emoji and category as they were when the order was placed.
Raising a price tomorrow must not change yesterday's receipt or last month's
report. Anything that needs to survive an edit to live data gets copied, not
referenced.

**Validate at the edge, constrain at the database.** Both. Validation gives a
readable `400` naming the field; the `CHECK` constraint means a bug or a
hand-written `UPDATE` still cannot write nonsense.

**TypeScript strict is the gate.** `npm run build` runs `tsc -b` with
`strict`, `noUnusedLocals` and `noUnusedParameters`. There is no ESLint config;
the compiler and review carry that load.

**Commit messages are a subject line and a body, no trailers.** Write what
changed and *why it was wrong before* — the body is where the reasoning for a
decision survives. Breaking changes use `feat!:` and say so explicitly.

**Keep the docs true.** [FEATURES.md](./FEATURES.md) and
[ROADMAP.md](./ROADMAP.md) claim verified status, and
[API.md](./API.md) is a contract. A change that makes one of them wrong is not
finished. The authentication layer once shipped while three documents still
described a system without it; that is the failure mode to avoid.

---

## Reading order for someone new

1. [README — what it does](../README.md#what-it-does-in-one-screen) · the seven screens in one table
2. [§2 above](#2-three-invariants) · what you must not break
3. [ARCHITECTURE.md](./ARCHITECTURE.md) · how the pieces fit, the order lifecycle end to end
4. [API.md](./API.md) · the contract, the role matrix, the error codes
5. [DATABASE.md](./DATABASE.md) · the schema and why it is shaped that way
6. [ROADMAP.md](./ROADMAP.md) · what is deliberately absent, so you do not "fix" a decision
