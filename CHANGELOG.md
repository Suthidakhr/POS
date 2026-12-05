# Changelog

All notable changes to Shesha Cafe POS. This project follows
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
