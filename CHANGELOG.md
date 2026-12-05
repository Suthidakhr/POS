# Changelog

All notable changes to Shesha Cafe POS. This project follows
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [2.0.0] — 2026-12-05

Two reads grew without limit. Both are now bounded, which is what makes the
system safe to leave running for years rather than months.

### BREAKING

- **`GET /api/orders` returns an object, not an array.**

  ```diff
  - [ { "id": "…", … }, … ]
  + { "orders": [ { "id": "…", … }, … ], "nextCursor": "2026-12-05T08:20:46.376Z|1d9gfnc" }
  ```

  Any integration reading the bare array needs `.orders`. The bundled frontend
  is updated. See [docs/API.md § 8](./docs/API.md#8-order-endpoints).

### Added

- **Keyset pagination on `GET /api/orders`.** `limit` (default 50, max 200) and
  a `before` cursor of `<created_at ISO>|<id>`. The orders board loads the
  newest page and appends with a "Load older orders" button.

  Keyset rather than offset: new orders arrive at the head of this list all
  day, and `OFFSET 50` would skip or repeat rows as the head shifts under the
  reader. The id is part of the key because two orders can share a
  `created_at` to the microsecond.

  **The first page always carries every still-open order, however old.** An
  order left at `preparing` since yesterday must not drop off because newer
  ones pushed it out of the window — the board would show it as served when
  nobody has touched it. Those rows do not advance the cursor, so a first page
  can return more than `limit` orders; clients deduplicate by id.

  The server reads one row beyond the page to decide whether `nextCursor`
  should be set, rather than inferring it from a full page. Without that the
  last page still hands back a cursor and the board offers a button that
  fetches nothing.

  Line items are now fetched for exactly the orders being returned instead of
  selecting the whole `order_items` table on every request.

- **`GET /api/summary?period=today|week|all`** (manager) returns the Sales
  Summary figures aggregated in SQL — eight queries run concurrently covering
  revenue, completed count, average order, items sold, tax, active and
  cancelled counts, revenue by hour, payment breakdown, top items, revenue by
  category, and the ten most recent completed orders.

  This is what removed the client's reason to hold the order history at all.
  The screen previously derived every one of those figures in the browser from
  every order ever placed.

- **`REPORT_TIMEZONE`** (default `Asia/Bangkok`) sets the zone the report is
  computed in: where "today" starts and which hour a sale is bucketed into.

  It has to be a server setting. A Neon instance runs in UTC, so a `today`
  built on UTC midnight would push a whole evening of trade into the next day;
  and if each browser used its own zone, two devices would disagree about the
  day's takings depending on who opened the screen. The zone in force is
  echoed back in the response and shown under the hourly chart.

### Changed

- `SummaryPage` fetches its own aggregates instead of taking the full order
  array as a prop. It re-aggregates when orders change — debounced, so a rush
  of orders is one request rather than five — and shows the figures it last
  loaded with a warning and a Retry if a fetch fails, rather than emptying the
  screen mid-shift.
- Top-selling items group by the order-line snapshot **name** rather than
  `menu_item_id`. An item deleted from the menu leaves a dangling id, and a
  report that splits "Latte" into two rows because the item was recreated is
  not what anyone wants to read.
- `GET /api/health` reports version `2.0.0`.

### Notes

- The `orders` table itself is still unbounded. Paginated reads keep its size
  off the critical path, but a multi-year deployment will eventually want
  partitioning or a rollup table.
- Sales outside 07:00–20:00 are not represented on the hourly chart. That was
  true before and has not changed.

## [1.1.0] — 2026-12-05

The two things a cafe felt most keenly: a second device never saw new orders,
and there was no way to hand a customer a receipt.

### Added

- **Real-time updates.** `GET /api/events` streams every change over
  Server-Sent Events, so a second till or a kitchen screen stays current
  without a refresh. Covers orders created, advanced, cancelled and deleted;
  menu items changed or deleted, including availability toggles; and members
  registered, updated and deleted.

  Events carry the change itself rather than a "something changed" ping — a
  busy counter with three devices would otherwise re-download the entire
  unpaginated order history on every status tap. Handlers merge the payload and
  guard on id, because the device that made the change receives its own echo.

  `EventSource` reconnects on its own but cannot replay what it missed, so a
  second `connected` event triggers one full reload. A dot beside the signed-in
  user shows live / reconnecting / offline; a silently dropped connection
  otherwise looks exactly like a quiet shift. `GET /api/health` now reports
  `liveClients` so a kitchen screen's connection can be confirmed.

- **Printable receipts.** A slip laid out for an 80 mm thermal roll, which also
  prints on A4. Printed from the success toast straight after an order, and
  reprintable from any order on the Manage Orders board — including cancelled
  ones, which are stamped accordingly.

  Shows line items with unit price and per-item notes, subtotal, member
  discount, manual discount, VAT, total, payment method and the amount saved.
  Reprints are exact because every one of those amounts is stored on the order
  row rather than re-derived from the current menu. Labels are bilingual
  Thai/English and dates are in Buddhist Era, per Thai receipt convention.

  Shop name, address, phone, tax ID and footer come from `src/shop.ts` — one
  file to edit per cafe.

- `server/lib/events.js` — the SSE fan-out, with a 25-second heartbeat so
  proxies do not reap idle connections and `X-Accel-Buffering: no` so they do
  not buffer events.
- `src/hooks/useServerEvents.ts` — the client half: subscription, event
  routing, and reconnection detection.
- `src/components/Receipt.tsx` and the `@media print` block in `src/index.css`.

### Changed

- `PUT /api/orders/:id/status` now returns `completedAt` alongside `status`.
- Removing a finished order and printing its receipt share one card footer on
  the Manage Orders board; printing is available to any role, removing stays
  manager-only.
- Graceful shutdown closes open SSE streams first. Without that, `server.close()`
  waits forever for responses that are never meant to end.
- `adjustMemberStats()` returns the updated member so the new totals can be
  broadcast rather than left for other devices to discover on reload.

### Notes

- The SSE subscriber list lives in one Express process. A multi-instance deploy
  would need a shared channel — Postgres `LISTEN`/`NOTIFY` is the natural fit
  since the database is already shared. One cafe runs one process.
- An open stream keeps a Render free-tier instance awake. Convenient during
  opening hours, but the instance is no longer idling for free.
- Receipts print through the browser dialog, so there is no cash-drawer kick or
  automatic paper cut. Direct ESC/POS control needs a native bridge or a vendor
  SDK; the layout already matches the roll width.

## [1.0.0] — 2026-12-05

First release packaged for distribution. The feature set is unchanged from the
0.x line; this release is about making the system safe to hand to someone else
to run.

### Security

- **Order totals are now calculated on the server.** `POST /api/orders` reads
  prices from `menu_items` and computes the subtotal, discounts, tax and total
  itself. Amounts, item names and prices sent by a client are ignored, so a
  crafted request can no longer under-charge an order or distort the sales
  report.
- **Role checks moved to the server.** Menu writes, member deletion, order
  deletion and the entire staff router are gated by
  `middleware/requireRole.js`. Previously a cashier could reach manager-only
  endpoints by calling the API directly — the hidden sidebar link was the only
  barrier.
- **Request validation on every endpoint** (`server/lib/validate.js`): types,
  ranges, string lengths, closed value sets, phone and email format. Invalid
  bodies return `400` with the offending field instead of reaching PostgreSQL.
- `500` responses no longer include the underlying exception text in
  production.
- The server refuses to start without `DATABASE_URL` as well as `JWT_SECRET`.
- A manager can no longer deactivate or demote their own account, and the last
  active manager account cannot be disabled.

### Fixed

- **Member lifetime totals no longer drift.** Cancelling or deleting an order
  rolls back its contribution to `total_spent` and `total_orders`; moving an
  order out of `cancelled` re-applies it. Previously totals only ever
  increased.
- `completed_at` is stamped when an order first reaches `completed` and cleared
  if it is moved back out.
- `GET /api/orders` groups line items in a single pass instead of re-scanning
  the full item list once per order.
- `DELETE` on a missing menu item, member or order now returns `404` rather
  than a misleading success.

### Added

- `docs/API.md` — complete endpoint reference with request and response bodies,
  validation rules, the role matrix, and every error code.
- `docs/USER_GUIDE.md` — operator manual in Thai for cashiers and managers.
- `docs/ROADMAP.md` — what shipped, what is next, and the deliberate
  limitations.
- `LICENSE` — commercial licence, one deployment per business location.
- `orders.subtotal` column, written at order time so a receipt can be
  reproduced exactly. Existing rows are backfilled on upgrade.
- Nine `CHECK` constraints covering order status, payment method, monetary
  amounts, item quantity and price, menu category, member totals and staff
  role; `NOT NULL` on columns that always had a default.
- Five indexes covering the orders board, Summary date filters and all
  foreign-key joins.
- `GET /api/health` — reports whether the database is actually reachable.
- Graceful shutdown on `SIGTERM`/`SIGINT`: in-flight requests drain and the
  connection pool closes before exit.
- `npm test` — zero-dependency unit tests for the pricing rules via
  `node --test`.
- `src/theme.ts` — all 45 colours as named tokens. Rebranding is one file.
- `server/lib/seed-menu.js` — the starter catalogue, separated so it can be
  replaced without touching `db.js`.
- `SEED_MANAGER_PIN` environment variable to set the first manager's PIN
  instead of defaulting to `1234`.

### Changed

- `server/.env.example` now lists `JWT_SECRET` and `NODE_ENV`. Previously it
  omitted `JWT_SECRET`, so copying the template produced a server that exited
  on startup.
- All 332 hard-coded hex colour literals in components replaced with
  `src/theme.ts` tokens. No pixel changed.
- The Remove button on completed and cancelled orders is hidden for cashiers,
  matching the new server-side rule.
- Postgres unique, foreign-key and check violations map to `409` / `400` with
  readable messages.
- `package.json` version set to `1.0.0`, with `engines.node >= 20` and the
  licence declared. Removed the unused `lucide-react` dependency.
- Local authoring tooling and its planning artefacts are no longer tracked in
  git — 346 tracked files down to 58. The repository now contains only the
  application, its documentation, and its licence.

### Documentation

- `README.md`, `docs/ARCHITECTURE.md`, `docs/DATABASE.md` and
  `docs/FEATURES.md` corrected throughout. The authentication layer added late
  in 0.x was missing from all of them: `DATABASE.md` documented four tables and
  omitted `staff` entirely, `ARCHITECTURE.md` still listed "no auth layer" as
  an open item, and `FEATURES.md` described the PIN-change and deactivation
  screens as unbuilt. Seed prices, file paths and line references were also
  stale.
