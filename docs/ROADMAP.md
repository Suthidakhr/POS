# Roadmap & Known Limitations

> Shesha Cafe POS · as of v2.0

An honest account of what this release does, what it deliberately does not do,
and what the next work would be. Nothing here is a surprise waiting to be
found — if a limitation affects daily use it is also written in plain language
in [USER_GUIDE.md § 11](./USER_GUIDE.md#11-สิ่งที่ระบบยังทำไม่ได้).

---

## Closed in 1.0

These were open gaps in the 0.x releases and are now implemented and verified.

| Area | What changed |
|---|---|
| **Pricing integrity** | `POST /api/orders` no longer accepts amounts from the client. Prices are read from `menu_items`, every total is recomputed in `server/lib/pricing.js`, and the line-item snapshot is written from the database row — so a tampered request cannot under-charge or distort the sales report. Covered by `server/lib/pricing.test.js`. |
| **Authorisation** | Role checks moved to the server. `middleware/requireRole.js` gates menu writes, member deletion, order deletion, and the whole staff router. Previously the only barrier was the hidden sidebar link. |
| **Request validation** | `server/lib/validate.js` validates every request body — types, ranges, string lengths, closed sets, phone and email format. Failures return `400` with the offending field name instead of reaching PostgreSQL. |
| **Database constraints** | `CHECK` constraints on order status, payment method, all monetary amounts, item quantity and price, menu category, member totals, and staff role. Nullable columns that always had a default are now `NOT NULL`. |
| **Indexes** | Five indexes covering the orders board's `ORDER BY`, the Summary page date filters, and every foreign-key join. Previously every read was a sequential scan. |
| **Member stat drift** | `total_spent` / `total_orders` now move in both directions. Cancelling or deleting an order rolls its contribution back; moving an order out of `cancelled` re-applies it. |
| **Stored subtotal** | `orders.subtotal` is written at order time, so a receipt can be reproduced without re-deriving it. Existing rows were backfilled on upgrade. |
| **Manager lockout** | A manager can no longer deactivate or demote their own account, and the last active manager account cannot be disabled. |
| **`completed_at`** | Stamped the first time an order reaches `completed`, cleared if it is moved back out. |
| **Error handling** | `500` responses no longer leak exception text in production. Postgres unique, foreign-key, and check violations map to `409` / `400` with readable messages. |
| **Operations** | `GET /api/health` reports real database reachability. `SIGTERM`/`SIGINT` drain in-flight requests and close the pool before exit. The server refuses to start without `JWT_SECRET` **or** `DATABASE_URL`. |
| **Theming** | All 332 hard-coded hex literals replaced by 45 named tokens in `src/theme.ts`. Rebranding is now one file. |
## Closed in 1.1

| Area | What changed |
|---|---|
| **Real-time updates** | `GET /api/events` streams every change over Server-Sent Events, so a second till or a kitchen screen stays current without a refresh. Events carry the change itself rather than a ping, so a busy counter does not re-download the order history on every status tap. A reconnect reloads once, because the stream cannot replay a gap. The sidebar shows a live/reconnecting/offline dot — a silently dropped connection otherwise looks exactly like a quiet shift. |
| **Receipts** | A printable slip laid out for an 80 mm thermal roll, which also prints on A4. Printed from the order-success toast, and reprintable from any order on the Manage Orders board. Shop name, address, phone and tax ID come from `src/shop.ts`. The full breakdown reprints exactly because `subtotal`, `discount`, `member_discount` and `tax` are all stored on the order. |

---

## Closed in 2.0

| Area | What changed |
|---|---|
| **Order pagination** | `GET /api/orders` takes `limit` and a keyset `before` cursor and returns `{ orders, nextCursor }`. The board loads the newest 50 and a "Load older orders" button appends from there. The first page still carries **every open order**, however old, so a ticket left at `preparing` since yesterday can never fall off the window and read as served. Keyset rather than offset because new orders arrive at the head of the list constantly, and offsets would skip or repeat rows. |
| **Summary aggregated in SQL** | `GET /api/summary?period=` returns the eight figures the report needs, computed in the database. The screen previously derived all of them in the browser from every order ever placed — the single reason the client had to hold the whole history. Period boundaries and hourly buckets are evaluated in a server-side `REPORT_TIMEZONE`, so the day's takings no longer depend on which device opened the screen or on the database running in UTC. |

---

## Next up

Ordered by what a cafe actually feels first.

### 1. Item variants

Size, hot/iced, and sweetness level have no data model — the per-item note is
the workaround. Doing this properly means a `menu_item_variants` table and a
price delta per variant, and it touches the cart, the order payload, the
line-item snapshot, and the receipt. It is the largest single feature left.

### 2. Thermal printer integration

Receipts print through the browser dialog today, which works on any printer
including an 80 mm thermal roll driven by its own driver. Direct ESC/POS
control — no dialog, cash-drawer kick, auto-cut — needs either a native bridge
or a vendor SDK (Star Micronics, Epson ePOS). Decide on hardware first; the
receipt layout itself already matches the roll width.

### 3. Kitchen display mode

The live feed makes a dedicated kitchen screen viable, but `ManageOrderPage` is
still laid out for a cashier: three tabs, expandable cards, small type. A KDS
mode would be full-screen, sorted by age, large type, no navigation, with a
sound on each new order. Mostly a presentation layer over state that already
arrives in real time.

### 4. Order editing after submit

A mistake currently has to be cancelled and re-entered, which leaves a
cancelled row in the history and re-prints the order number. Editing means
recomputing totals, reversing and reapplying member stats, and deciding whether
the original receipt is void.

### 5. Accessibility

No `aria-current` on navigation, no focus management when forms open, no
keyboard path through the menu grid. Also worth auditing contrast on
`colors.beige` text, which is decorative-weight against white.

---

## Deliberate limitations

These are scope decisions, not oversights. Changing any of them is a product
decision rather than a bug fix.

| Limitation | Why it is this way |
|---|---|
| **Single location per deployment** | The schema has no `location_id`. Multi-site would mean tenancy, per-location menus and consolidated reporting — a different product. Run one deployment per branch in the meantime. |
| **Five fixed categories** | `coffee` `tea` `smoothie` `food` `bakery` are a TypeScript union, a CHECK constraint, and a chip row. A `categories` table is maybe half a day of work; it is listed low because most cafes fit the five. |
| **Flat 10% member discount** | No tiers, no points, no per-member rate. `members.discount_rate` would be an additive change. |
| **No member editing** | Name, phone and email are fixed after registration; correcting a typo means delete and re-register, which resets lifetime stats. |
| **Emoji instead of item photos** | Keeps the build dependency-free and the page under 215 KB with no image hosting, CDN, or upload pipeline. Photos would need all three. |
| **No stock or ingredient tracking** | Out of scope. A POS that also does inventory is a much larger system. |
| **No supplier, shift, or payroll features** | Same reasoning. |
| **7-character random primary keys** | `Math.random().toString(36).slice(2,9)` — about 78 billion combinations, with no retry on collision. At a few hundred rows a day the risk is immaterial, but `gen_random_uuid()` is the correct answer if this ever becomes multi-tenant. |
| **Live feed is single-process** | The SSE subscriber list is a `Set` in one Express process, so a second instance behind a load balancer would broadcast only to its own clients. Postgres `LISTEN`/`NOTIFY` is the fix when that day comes; one cafe does not need it. |
| **Receipts print through the browser** | A print dialog, not direct ESC/POS. Works with any printer and needs no native bridge, but there is no cash-drawer kick and no auto-cut. |
| **In-memory login lockout** | The failed-attempt counter lives in the process, so a restart clears it and a second instance would not share it. Fine for the single-process deployment this is built for; move to a table before running behind a load balancer. |
| **Duplicate dependency lists** | The runtime dependencies appear in both `package.json` and `server/package.json`. This is what lets Render run one `npm install` at the root and then `node server/server.js`. Converting to npm workspaces would remove the duplication but changes the deploy, so it is left alone — **keep the two lists in step when upgrading.** |

---

## Engineering debt

Not user-visible, but it is what a technical buyer will ask about.

| Item | Current state |
|---|---|
| **Backend tests** | `server/lib/pricing.test.js` covers the money path (`npm test`, zero dependencies). Routes and the SSE feed are covered only by manual verification — no HTTP-level test suite. |
| **Frontend tests** | None. No component or end-to-end tests. Vitest plus Testing Library would be the natural choice; Playwright for the order-to-completion flow. The receipt layout and the print stylesheet in particular are only verified by printing one. |
| **Linting** | No ESLint config. TypeScript runs with `strict`, `noUnusedLocals` and `noUnusedParameters`, and `npm run build` is the gate. |
| **CI** | None. A GitHub Actions workflow running `npm ci && npm run build && npm test` would take minutes to add. |
| **Shared types** | `src/types/index.ts` describes the API shape but the Express server cannot import it — the contract is maintained by hand on both sides. An npm workspace with a `shared` package would fix this. |
| **Inline styles** | Every component styles itself with inline `style={{}}` objects. Now that colour comes from `src/theme.ts` the values are centralised, but spacing, radii and typography are still repeated per component. |
| **Screenshot script** | `scripts/capture-screenshots.cjs` needs Puppeteer, which is intentionally **not** a dependency — install it ad hoc with `npm i -D puppeteer` when regenerating `docs/screenshots/`. |
| **No migration tool** | Schema changes go into the idempotent `CREATE_TABLES` / `MIGRATE` blocks in `server/db.js`, which run on every boot. This is deliberate — no migration CLI to operate — but it means every change must be written to be safe to re-run. |
