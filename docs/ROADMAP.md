# Roadmap & Known Limitations

> Shesha Cafe POS · as of v1.0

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

---

## Next up

Ordered by what a cafe actually feels first.

### 1. Real-time order updates — *highest value*

**Today:** each browser loads orders once at sign-in and updates only its own
local state. A second device never sees a new order without a manual refresh,
which rules out a separate kitchen screen.

**Options, cheapest first:**

| Approach | Effort | Notes |
|---|---|---|
| Poll `GET /api/orders` every 15 s from `App.tsx` | hours | Good enough for one cafe; wasteful but trivially correct |
| Server-Sent Events on an `/api/events` route | 1–2 days | One-way push, survives proxies, no extra dependency |
| WebSocket (`ws`) | 2–4 days | Only needed if the kitchen must push back to the cashier (e.g. "we're out of oat milk") |

Start with polling. Add `ETag`/`If-None-Match` or a `?since=` filter so a quiet
cafe is not re-downloading the full order list every 15 seconds.

### 2. Receipts and printing

No print layout exists. A `window.print()` route with a `@media print`
stylesheet covers paper receipts in well under a day — `orders.subtotal`,
`discount`, `member_discount` and `tax` are all stored precisely so the
breakdown can be reprinted exactly.

Thermal printers (ESC/POS) need either a native bridge or a vendor SDK —
budget considerably more, and decide on hardware first.

### 3. Order pagination

`GET /api/orders` returns every order ever placed, and `SummaryPage` aggregates
them in the browser. At roughly 100 orders a day this stays comfortable for
several months and then degrades steadily.

The fix is two-part: paginate the orders board (`?limit` / `?before`), and move
Summary aggregation into SQL so the browser receives totals rather than rows.

### 4. Item variants

Size, hot/iced, and sweetness level have no data model — the per-item note is
the workaround. Doing this properly means a `menu_item_variants` table and a
price delta per variant, and it touches the cart, the order payload, and the
line-item snapshot. It is the largest single feature left.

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
| **In-memory login lockout** | The failed-attempt counter lives in the process, so a restart clears it and a second instance would not share it. Fine for the single-process deployment this is built for; move to a table before running behind a load balancer. |
| **Duplicate dependency lists** | The runtime dependencies appear in both `package.json` and `server/package.json`. This is what lets Render run one `npm install` at the root and then `node server/server.js`. Converting to npm workspaces would remove the duplication but changes the deploy, so it is left alone — **keep the two lists in step when upgrading.** |

---

## Engineering debt

Not user-visible, but it is what a technical buyer will ask about.

| Item | Current state |
|---|---|
| **Backend tests** | `server/lib/pricing.test.js` covers the money path (`npm test`, zero dependencies). Routes are covered only by manual verification — no HTTP-level test suite. |
| **Frontend tests** | None. No component or end-to-end tests. Vitest plus Testing Library would be the natural choice; Playwright for the order-to-completion flow. |
| **Linting** | No ESLint config. TypeScript runs with `strict`, `noUnusedLocals` and `noUnusedParameters`, and `npm run build` is the gate. |
| **CI** | None. A GitHub Actions workflow running `npm ci && npm run build && npm test` would take minutes to add. |
| **Shared types** | `src/types/index.ts` describes the API shape but the Express server cannot import it — the contract is maintained by hand on both sides. An npm workspace with a `shared` package would fix this. |
| **Inline styles** | Every component styles itself with inline `style={{}}` objects. Now that colour comes from `src/theme.ts` the values are centralised, but spacing, radii and typography are still repeated per component. |
| **Screenshot script** | `scripts/capture-screenshots.cjs` needs Puppeteer, which is intentionally **not** a dependency — install it ad hoc with `npm i -D puppeteer` when regenerating `docs/screenshots/`. |
| **No migration tool** | Schema changes go into the idempotent `CREATE_TABLES` / `MIGRATE` blocks in `server/db.js`, which run on every boot. This is deliberate — no migration CLI to operate — but it means every change must be written to be safe to re-run. |
