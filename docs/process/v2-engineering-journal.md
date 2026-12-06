# Engineering Journal — v2.0

> A record of the 2.0 cycle: what the review found, what was decided and why,
> what went wrong in the process, and what was actually verified rather than
> assumed.
>
> Status: first pass. 5–6 December 2026 · `0.0.1` → `2.0.0` · 13 commits ·
> ~5,290 lines of application code, ~5,050 lines of documentation.
>
> This is deliberately not a changelog. [CHANGELOG.md](../../CHANGELOG.md) says
> *what* changed; this says *why that and not something else*, and keeps the
> wrong turns, because the wrong turns are the part worth re-reading.

---

## Contents

1. [Where it started](#1-where-it-started)
2. [Decisions and the alternatives rejected](#2-decisions-and-the-alternatives-rejected)
3. [What went wrong in the process](#3-what-went-wrong-in-the-process)
4. [What was verified, and how](#4-what-was-verified-and-how)
5. [What is still open](#5-what-is-still-open)
6. [Practices worth keeping](#6-practices-worth-keeping)
7. [Where these decisions stop being right](#7-where-these-decisions-stop-being-right)

---

## 1. Where it started

The project had sat untouched for about five months. The question asked of it
was narrow — *is the structure sound, and is the documentation complete?* — and
the honest answer was that it worked, the layering was better than it looked,
and four things made it unsellable as it stood.

| Found | Why it mattered |
|---|---|
| **No licence** | Software with no stated terms cannot be sold. There was nothing saying whether a buyer could use it commercially, modify it, or resell it. |
| **The browser decided prices** | `POST /api/orders` accepted `subtotal`, `tax` and `total` from the request and wrote them to the database as given — including the item name and price snapshot. A crafted call booked ten drinks for ฿1, and the sales report believed it. |
| **Roles enforced only in the UI** | Only the staff endpoints checked a role. A cashier could delete completed orders and rewrite menu prices by calling the API directly. The hidden sidebar link was the entire barrier. |
| **Documentation described a system that no longer existed** | An authentication layer had shipped late and nothing was caught up. `DATABASE.md` claimed four tables and had no `staff` section at all. `ARCHITECTURE.md` still listed "no auth layer" as open work. `FEATURES.md` described the PIN-change and deactivation screens as unbuilt; both shipped. Twelve such claims in total, plus seed prices that had drifted and a `.env.example` missing `JWT_SECRET`, so copying the template produced a server that exited on startup. |

Two things that were already right and were left alone: the snapshot pattern on
`order_items`, and transactional order creation. Both were load-bearing for
everything that followed.

The structural problems found alongside — 332 hex literals across the
components, `App.tsx` owning every piece of state, no tests, no CI, 286 of 346
tracked files being local tooling — were real but secondary. A buyer forgives
a god component. A buyer does not forgive a till that can be told what to
charge.

---

## 2. Decisions and the alternatives rejected

### Who computes an order total

**Decided:** the server, from prices read out of `menu_items` inside the
transaction under `FOR SHARE`. The client sends item ids and quantities only.

**Rejected:** keeping the client's figures and validating them server-side —
checking that the submitted total matches a recomputation. That is strictly
more code than just recomputing, and it leaves the question of what to do on
mismatch. Recomputing has no ambiguous case.

The browser still runs the same formula from `src/constants.ts` so the cart
shows a live total. That copy is a display convenience, and the documentation
says so in every place it appears, because the failure mode of a second copy
of a rule is that someone later treats it as authoritative.

### Validation without a dependency

**Decided:** `server/lib/validate.js`, hand-written, about 110 lines.

**Rejected:** Zod. It is the better library in the abstract — composable
schemas, inferred types, a real ecosystem. The API surface here is five
resources wide, and the product is being sold as source: every dependency is
something the buyer inherits, audits and upgrades. For this much validation the
library would have been larger than the rules it replaced.

This is a trade that should be revisited, not defended forever. The moment
validation needs composition, nesting, or shared sub-schemas, hand-rolling
stops being cheaper.

### Real-time updates

**Decided:** Server-Sent Events, with each event carrying the change itself.

**Rejected — polling.** Simplest to write, and the roadmap had it as the
first step. It also means up to fifteen seconds of staleness on a kitchen
screen and constant requests during the quiet hours when nothing changes.

**Rejected — WebSocket.** Full duplex is not needed. Nothing travels from the
kitchen back to the till that an HTTP request could not carry. It would add a
dependency and a second protocol to operate for no behaviour that SSE lacks.

**Rejected — broadcasting a bare "something changed" ping.** Tempting because
the server does not then have to shape a payload. It means three devices each
re-downloading the full order history every time someone taps a status button,
for a change that is one status string. Sending the change costs a few lines
and removes the fan-out entirely.

The one real cost of SSE here: the subscriber list is a `Set` in one process,
so a second instance behind a load balancer would broadcast only to its own
clients. One cafe runs one process, and Postgres `LISTEN`/`NOTIFY` is the
upgrade path when that stops being true. Written down rather than discovered.

### Pagination

**Decided:** keyset, with a cursor of `<created_at ISO>|<id>`.

**Rejected — offset.** New orders arrive at the head of this list all day.
`OFFSET 50` skips or repeats rows as the head shifts under the reader. On a
till that is not an edge case, it is the normal condition.

The id is part of the cursor because two orders can share a `created_at` to the
microsecond, and a cursor on the timestamp alone would either lose one or loop
on it.

The non-obvious part: **the first page also carries every still-open order,
however old.** An order left at `preparing` since yesterday must not drop off
because newer ones pushed it out of the window — the board would show it as
served when nobody had touched it. Those rows do not advance the cursor, so a
first page can return more than `limit` orders, and the client deduplicates by
id. A correct-looking pagination that loses a ticket is worse than no
pagination.

### Where the report is computed

**Decided:** eight SQL aggregates behind `GET /api/summary`.

**Rejected:** keeping the aggregation in the browser. It was the single reason
the client needed the whole order history in memory, which was in turn the
reason `GET /api/orders` could not be paginated. The two changes had to land
together; neither was useful alone.

**Timezone became a server setting** (`REPORT_TIMEZONE`, default
`Asia/Bangkok`) rather than reading the browser's zone. A hosted Postgres runs
in UTC, so a "today" built on UTC midnight pushes a whole evening of trade into
the next day. And if each browser used its own zone, two devices would disagree
about the day's takings depending on who opened the screen. A report whose
answer depends on who is looking at it is not a report.

### Receipts

**Decided:** render the slip into a `body`-level portal, outside `#root`.

**Rejected:** rendering it in the component tree and hiding everything around
it in print media. That means a selector for every panel, and a new panel added
later silently appears on the printout.

The portal makes the whole print stylesheet one rule:

```css
@media print {
  body > *:not(.print-area) { display: none !important; }
}
```

Deliberately monochrome and sized in millimetres and points: a thermal printer
has one ink, an inkjet should not spend colour on a receipt, and physical units
mean the output does not shift with browser zoom.

### Schema changes without a migration tool

**Decided:** three idempotent blocks in `server/db.js` — `CREATE_TABLES`,
`MIGRATE`, `CONSTRAINTS` — that run on every boot.

**Rejected:** a migration CLI. It is the right answer for a team with
environments. For a single-location product sold as source, it is one more tool
the buyer has to learn and operate, and one more piece of state that can get
out of sync with reality. Here, deploying *is* the migration step.

The cost is real and worth stating: every statement must be safe to re-run, and
you cannot express a destructive or ordered migration. A column rename has to
be add, backfill, drop across two releases.

One decision inside this that matters more than it looks: **a CHECK constraint
that existing data violates logs a warning and is skipped rather than aborting
startup.** An upgrade must never leave a cafe unable to open. The price is that
the startup log has to be read after a release, which is now in the release
checklist.

### Licence

**Decided:** proprietary, one deployment per business location, with the right
to modify and rebrand for the licensee's own use.

**Rejected:** MIT. It was the reflex choice and it is wrong here — MIT lets
anyone use, modify and resell for free, which is exactly what was being sold.

---

## 3. What went wrong in the process

The decisions above mostly held. The process around them did not, and this is
the section worth re-reading.

### A plausible diagnosis is not a confirmed one

The receipt button stopped working. The first diagnosis was that
`useEffect(…, [onDone])` with an inline arrow at the call site re-ran the
effect on every render, and its cleanup cancelled the pending
`requestAnimationFrame` that called `window.print()`.

That was a real fragility, it explained the symptom, and it was not the cause.

What found the truth was a probe that measured each stage separately: did the
JavaScript reach `print()`, did the browser fire `beforeprint`, did it fire
`afterprint`, and what does the print stylesheet compute. `afterprint` never
fired — and the state that held the receipt was cleared *only* by that event.
So the state stayed set, pressing the same button called the setter with the
identical object, React compared it, found no change, skipped the re-render,
and the effect never ran again.

**The lesson is the method, not the bug.** When a story explains a symptom,
that is a hypothesis. Instrument the stages and find out which one actually
fails.

### A test that passes on broken code is worse than no test

The first end-to-end test asserted that clicking the receipt button called
`window.print` once. It passed. It also passed on the broken code — which is
how the wrong diagnosis survived as long as it did.

The assertion was wrong because it did not match what a person does. A cashier
whose first copy came out crooked **presses the button again**. Asserting that
three presses produce three prints failed immediately with `1 !== 2`, and then
passed once the fix landed.

So the rule now written into [DEVELOPMENT.md](../DEVELOPMENT.md#the-rule-that-matters-most):
put the bug back and watch the test fail before trusting it. A test that is
green the first time it ever runs has told you nothing about the code.

### Verification scripts need verifying too

The first version of the history-scrub script had two defects, both found
before it was run, neither by cleverness — only by checking the script against
reality the same way the code was checked.

Its backup branch had been created two commits earlier and never refreshed, so
recovering from a failed run would have silently discarded the entire 2.0 work.
And its success check scanned `git rev-list --all`, which includes the remote
ref and the backup branch — both of which hold the old history *on purpose*. It
would have reported failure on every run and told the user not to publish.

**A safety mechanism that has never been exercised is not a safety mechanism.**

### One pass was not enough, because the pattern was too narrow

The scrub removed `Co-Authored-By` trailers and the tooling paths, and
reported success. A broader scan afterwards found a line in a commit *body*
that the narrow pattern never looked at — and a commit message that had become
factually false, claiming it removed files from tracking when, in the rewritten
history, those files had never been tracked.

Two passes where one should have done. The fix was not a better script; it was
scanning for what was actually being looked for rather than for the one shape
it was expected to take.

### Shipping the problem into the artifact meant to prevent it

The first commit of the cleanup named the tooling in its subject line, and
explained the removal in a comment inside `.gitignore` — a file the buyer
receives. The whole point of the change was to leave no trace of the tooling,
and the change itself introduced two.

All five commits were rewritten. The fix was to move the ignore rules to
`.git/info/exclude`, which never leaves the machine, so the shipped
`.gitignore` covers only the application.

### Small environment facts cost real time

**`zsh` does not word-split unquoted parameters.** A test harness loop ran once
with the whole id list as a single argument instead of iterating. The failure
looked exactly like a product bug — status updates appearing not to work — and
it happened twice before the cause was recognised.

**A two-minute timeout is not evidence of a hang.** A push that timed out was
diagnosed as an SSH passphrase prompt. The output said `2.67 MiB | 9.00 KiB/s`:
a slow uplink needing about five minutes. The number was on screen the whole
time and the guess came first.

**A verification step is only valid after the thing it verifies.** The
instruction to confirm a deploy with `curl /api/health` was handed over before
the push that contained that endpoint, so it returned `401 Not authenticated` —
in the old build, `app.use('/api', requireAuth)` catches any path that does not
exist yet. Correct behaviour, confusing message, avoidable by sequencing the
instruction.

---

## 4. What was verified, and how

A claim with no evidence behind it is a hope. What follows is what was actually
exercised.

| Claim | How it was checked |
|---|---|
| Totals cannot be set by a client | Sent `{"menuItem":{"id":"c1","price":1,"name":"FREE COFFEE"},"total":1}` against the running API. Stored row: `subtotal 55`, `total 59`, name `Espresso` |
| A cashier cannot reach manager endpoints | Created a cashier, signed in, called menu update, order delete and the staff list. `403` on all three; taking an order still returned `201` |
| Validation rejects bad input | Bad category, negative price, invalid status, malformed phone, empty cart — each returned `400` naming the field |
| Member totals move in both directions | Placed a member order, read the totals, cancelled it, read again. `0 → 1 → 0` |
| Migrations applied | Queried `pg_constraint` and `pg_indexes` on the live database: nine CHECK constraints, five indexes, `NOT NULL` set, `subtotal` backfilled, zero warnings |
| The live feed delivers | Opened a second stream, drove changes from the first client, read the frames: `order:created`, `order:status`, `menu:changed`, `order:deleted`, `member:updated` all arrived with payloads |
| Unauthenticated clients cannot subscribe | `GET /api/events` with no cookie: `401` |
| Shutdown does not hang on open streams | `SIGTERM` with a stream open; process exited in under ten seconds |
| Pagination loses nothing | Created an old open order, buried it under five newer completed ones, requested `limit=2`. The open order was still on the first page; no history row repeated across pages; the cursor cleared on the last page |
| The colour refactor changed no pixels | Counted distinct colours in the built bundle before and after: 44 and 44, none missing |
| The history rewrite changed no code | Compared tree hashes before and after: identical (`c299e5e4…`) |
| The deployed build is the tested build | Compared the bundle hash the host serves with the one built locally: `index-CMTGfMnG.js` both |
| The receipt button works on every press | Real Chrome, three clicks, three prints — and the same test failing with `1 !== 2` against the broken code |

Three things were **not** verified and are stated as such rather than implied:
the printed slip on real paper, the appearance of the UI after the colour
refactor (verified numerically, never looked at), and behaviour under real
concurrent use by more than two clients.

---

## 5. What is still open

Carried forward honestly rather than quietly. Detail and ordering in
[ROADMAP.md](../ROADMAP.md).

- **No HTTP-level route tests.** The single largest gap. Everything in the
  verification table above was checked by hand; nothing re-checks it. The next
  regression in authorisation or validation will be found by a user.
- **No component tests and no CI.** Nothing runs automatically on push.
- **Item variants** — size, hot/iced, sweetness — have no data model. The
  per-item note is the workaround and the largest remaining feature.
- **No direct printer control.** Printing goes through the browser dialog, so
  no cash-drawer kick and no automatic paper cut.
- **The live feed is single-process**, and the login lockout counter lives in
  memory. Both are correct for one cafe and both block horizontal scaling.
- **The `orders` table grows without bound.** Paginated reads keep that off the
  critical path; a multi-year deployment will want partitioning or a rollup.
- **Accessibility has had no pass at all.** No `aria-current`, no focus
  management, no keyboard path through the menu grid.

---

## 6. Practices worth keeping

Distilled from the two days, in rough order of how much they earned.

**Put the bug back and watch the test fail.** The single highest-value habit
here. It caught a worthless test and, through that, a wrong diagnosis.

**Measure the stages, do not reason about the whole.** A probe that answered
four narrow questions found in minutes what an afternoon of plausible
explanation had not.

**Write the assertion a person would recognise.** "One click prints once" is
an assertion about code. "Pressing it again prints again" is an assertion about
a cashier whose first copy came out crooked. Only the second one was a
requirement.

**Decide where a rule lives, then never let a second copy become
authoritative.** The VAT rate exists twice for good reason. Both copies carry a
comment saying which one charges money.

**Make the dangerous path loud and the safe path quiet.** A constraint that
cannot be applied warns and continues, because a closed cafe is worse than a
missing constraint — but the release checklist now says to read that log.

**State what was not checked.** The verification table is more trustworthy for
having three admissions at the bottom. A clean sheet invites the question of
what was not looked at.

**Keep the documentation's claims falsifiable.** Every command in
[DEVELOPMENT.md](../DEVELOPMENT.md) was run before it was committed, including
the one asserting that a `grep` prints nothing. Documentation that drifts is
how four files came to describe a system without an authentication layer it had
already shipped.

---

## 7. Where these decisions stop being right

Every decision in §2 was made for **one cafe, one deployment, one operator**.
Most of them are wrong at any larger scale, and saying so is the point: a
reviewer from a large engineering organisation will spot them in minutes, and
the useful conversation is not whether they are wrong but *where the threshold
sits*.

| Decision | Correct while | Breaks when | What replaces it |
|---|---|---|---|
| Idempotent migrations at boot, no tool | One deployment, one operator, deploy *is* the migration | You have several environments, parallel deploys, a need to roll back, or schema changes that must be reviewed separately from code | Versioned migration files in review, applied as an explicit release step — not at process start |
| Hand-written validation, no dependency | Five resources, one codebase, no external consumer | Schemas are shared across services, clients are generated, or contracts are tested between teams | A schema library with the schema as the source of truth, and generated types for both sides |
| SSE fan-out held in one process | Exactly one instance | The instance count reaches two. A client on A never hears a write that landed on B | A shared channel — Postgres `LISTEN`/`NOTIFY`, Redis pub/sub, or a managed broker |
| Login lockout counted in memory | One process; a restart clearing it is acceptable | Same threshold, plus any requirement to audit lockouts | A table, or a rate-limiting service |
| Secrets in `.env` on the host | One deployment, one person holding them | Rotation, audit trails, many environments, or more than one person who must not see production credentials | A secrets manager and short-lived credentials |
| One licence per business location | Selling a single-site product | It becomes multi-tenant, or one customer runs twenty branches | Per-tenant terms, and actual tenancy in the schema — there is no `location_id` today |
| Observability is `/api/health` plus stdout | One cafe whose operator can read one log | You cannot watch it by tailing a single log, or you owe anyone an availability number | Structured logs, metrics, traces, and alerting against stated objectives |
| Colour tokens in one file in one repo | One product, one brand | A design system spans several products | A published token package every product consumes |
| A release checklist a human follows | One disciplined contributor | Two contributors | The checklist becomes CI, and CI becomes the gate |

Two failure modes sit on either side of this table, and they are symmetrical.

**Reading a small-scale decision as ignorance.** No migration tool here is not
an oversight; it is a deliberate trade of expressiveness for there being
nothing to install, operate, or get out of sync. The cost — every statement
must be re-runnable, and a column rename takes two releases — is written down
in [DEVELOPMENT.md](../DEVELOPMENT.md#add-a-database-column) rather than
discovered later.

**Adopting enterprise machinery before the problem exists.** A broker for a
fan-out with one subscriber, a migration framework for a schema three people
will ever change, or a service mesh in front of one Express process all cost
real operational attention and buy nothing yet. The discipline is not avoiding
them forever — it is naming the threshold in advance so the upgrade is a
decision rather than an emergency.

What this codebase does claim is that the *invariants* in §2 are scale-free.
Server-authoritative pricing, per-route authorisation, and publishing a change
after commit are as true for five hundred tills as for one. The mechanisms
around them are what would change.
