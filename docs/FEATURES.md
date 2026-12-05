# Shesha Cafe POS — Feature Inventory

> Last updated: 2026-12-05 (v2.0) | Stack: React 18 + TypeScript (frontend) · Express + PostgreSQL/Neon (backend)
>
> Status per feature is verified against the code, not against intent. For the
> prioritised list of what is next and why, see [ROADMAP.md](./ROADMAP.md).

---

## Feature Inventory Table

| # | Feature | Current Status | Missing Parts | Technical Risk |
|---|---------|---------------|---------------|----------------|
| 1 | [New Order](#1-new-order) | ✅ Complete | Receipt print, split bill, item customization (size/temp), barcode scan, order edit after submit | **Low** — totals are computed server-side from DB prices, so a stale or tampered client cannot mis-charge |
| 2 | [Manage Orders](#2-manage-orders) | ✅ Complete | Kitchen display mode, sound alerts, order editing, "cancelled" tab | **Low** — changes stream to every device over SSE; elapsed time display is still static (no re-render timer) |
| 3 | [Menu Management](#3-menu-management) | ✅ Complete | Image/photo upload (emoji only), new category creation, price history, bulk toggle, drag-to-reorder | **Low** — all CRUD operations fully wired to API; menu changes persist to DB |
| 4 | [Membership](#4-membership) | ✅ Complete | Member edit (name/phone/email), membership tiers, points/rewards system, order history per member, bulk CSV | **Low** — phone lookup is exact-match only; deleting a member sets `member_id = null` on linked orders |
| 5 | [Sales Summary](#5-sales-summary) | ✅ Complete | Date range picker, CSV/PDF export, trend comparison, member analytics, profit margin, daily/weekly breakdown | **Low** — aggregated in SQL by `GET /api/summary`, so the page no longer needs the order history in memory |
| 6 | [Backend API](#6-backend-api) | ✅ Complete | Global rate limiting, HTTP-level route tests | **Low** — every body validated, every amount recomputed server-side, orders keyset-paginated, reports aggregated in SQL |
| 7 | [Data Persistence](#7-data-persistence) | ✅ Complete | — | **Low** — PostgreSQL on Neon; schema auto-created on startup; seed data loads once |
| 8 | [Authentication / Authorization](#8-authentication--authorization) | ✅ Complete | Third "admin" tier above manager, per-cashier order attribution | **Low** — JWT sessions via httpOnly cookie; roles enforced **on the server** per route, not just in the UI |
| 9 | [Receipt / Print](#9-receipt--print) | ✅ Complete | Direct ESC/POS control (cash drawer, auto-cut), email/SMS receipt | **Low** — prints through the browser dialog, so any printer works including an 80 mm thermal roll |
| 10 | [Sidebar Navigation](#10-sidebar-navigation) | ✅ Complete | Keyboard navigation / accessibility attributes | **Low** — role-filtered nav fully implemented; badge count is O(n) over a small array |
| 11 | [Settings / Staff Management](#11-settings--staff-management) | ✅ Complete | Audit log of who changed what | **Low** — create, rename, re-role, change PIN, deactivate and reactivate all available; guards prevent locking out the last manager |
| 12 | [Live Updates](#12-live-updates) | ✅ Complete | Shared channel for multi-instance deploys, sound alerts | **Low** — SSE from one Express process; reconnects on its own and reloads once to close the gap |

---

## Feature Details

### 1. New Order
**File:** `src/components/OrderPage.tsx`

**What works:**
- Browse all menu items in a grid; search by name; filter by category chip
- Add to cart, adjust quantity, add per-item text note
- Member lookup by phone number → auto-applies 10% discount
- Manual extra discount field (capped at remaining subtotal)
- Payment method: Cash / Card / QR
- 7% Thai VAT on the post-discount amount; live subtotal/total as the cart is built
- Order submitted via `POST /api/orders` — persisted to PostgreSQL in one transaction
- **Prices and totals are recalculated on the server** from `menu_items`; the
  request carries item ids and quantities only. A stale menu, an edited
  payload, or a price change mid-order cannot produce a wrong charge
- An item deleted or switched off mid-order is rejected with a message naming it
- Success toast with order number and savings amount, built from the server's figures

**Missing:**
- No item customization options (hot/iced, size, sugar level)
- No split bill or partial payment
- No way to edit an order after it is placed
- No receipt printed or emailed at checkout
- No barcode/QR scanner for fast item lookup

---

### 2. Manage Orders
**File:** `src/components/ManageOrderPage.tsx`

**What works:**
- Three tabs: Active (pending/preparing/ready) · Completed · All Orders
- Live badge counts per tab on sidebar
- Status progression: Pending → Preparing → Ready → Completed
- Cancel at any active stage
- Expand card to see full item list, discounts, tax, payment method
- Remove completed/cancelled orders from board
- Status changes call `PUT /api/orders/:id/status` and persist

- **Orders, status changes and deletions arrive automatically** on every signed-in
  device over the live feed — no refresh. A dot next to the signed-in user shows
  whether this device is still connected
- Print or reprint a receipt from any order card

**Missing:**
- Elapsed time display is calculated once at render and never ticks
- No kitchen display (KDS) mode — full-screen, auto-sorted by urgency, large type
- No sound alert when a new pending order arrives
- No ability to modify an order once placed

---

### 3. Menu Management
**File:** `src/components/MenuManagePage.tsx`

**What works:**
- Searchable, filterable table of all items
- Toggle `available` flag inline (hides/shows on Order page instantly)
- Edit any field: name, price, category, emoji, description
- Add new item; delete with inline confirmation
- All changes call the API (`POST/PUT/DELETE /api/menu`) and persist to DB

**Missing:**
- No photo upload — only emoji; no image URL field
- Cannot add new categories (hardcoded: coffee, tea, smoothie, food, bakery)
- No price history or audit log
- No bulk availability toggle
- No drag-to-reorder within a category

---

### 4. Membership
**File:** `src/components/MembershipPage.tsx`

**What works:**
- Register members with name, phone (unique), optional email via `POST /api/members`
- Search by name or phone
- View per-member stats: total orders and total spent, maintained in both
  directions — cancelling or deleting an order rolls its contribution back
- Delete with two-step confirmation; calls `DELETE /api/members/:id`
- Membership badge on sidebar showing total count

**Missing:**
- No edit — once registered, name/phone/email cannot be changed
- No membership tiers or variable discount rates (fixed 10%)
- No points / rewards system
- No per-member order history page
- No bulk CSV import or export

**Technical note:** phone numbers are normalised to digits before storage and
lookup, so `081-234-5678` and `0812345678` resolve to the same member; matching
is otherwise exact, with no partial or fuzzy search. `ON DELETE SET NULL` means
deleting a member leaves their orders intact with `member_id = null` — the
discount each order received stays recorded in `orders.member_discount`.

---

### 5. Sales Summary
**File:** `src/components/SummaryPage.tsx`

**What works:**
- Period filter: Today / Last 7 Days / All Time
- KPI cards: Revenue, Orders Completed, Avg. Order Value, Items Sold
- Status row: Active orders count, Cancelled orders count, Total tax collected
- Revenue by Hour bar chart (7am–8pm)
- Payment method breakdown with progress bars (Cash / Card / QR)
- Top 8 selling items by quantity
- Revenue by category with color-coded bars
- Recent 10 completed orders table

- **All figures are aggregated in SQL** by `GET /api/summary` — eight queries
  instead of deriving everything in the browser from every order ever placed
- Period boundaries and hourly buckets use a server-side `REPORT_TIMEZONE`, so
  the day's takings do not depend on which device opened the screen
- Re-aggregates automatically when orders change, debounced, without the
  layout jumping; a stale-figures warning with Retry if the fetch fails

**Missing:**
- No custom date range picker
- No export to CSV, Excel, or PDF
- No period-over-period comparison (e.g., today vs. yesterday)
- No member-specific analytics (top spenders, discount totals)
- No profit margin or cost tracking
- Sales outside 07:00–20:00 are not represented on the hourly chart

---

### 6. Backend API
**Files:** `server/server.js`, `server/db.js`, `server/routes/`

**What works:**
- Express + PostgreSQL with idempotent schema creation, migration and constraint
  application on startup via `initDB()`
- Full CRUD: `GET/POST/PUT/DELETE` for menu items, members, orders
- Transactional order creation (order + order_items + member stats in one `BEGIN/COMMIT`),
  with `FOR SHARE` / `FOR UPDATE` row locks against concurrent price and member edits
- **Request validation on every endpoint** (`server/lib/validate.js`) — types,
  ranges, lengths, closed sets, phone and email format. Failures return `400`
  with the offending field name
- **Server-side pricing** (`server/lib/pricing.js`, unit-tested) — client amounts ignored
- **Per-route role gates** (`middleware/requireRole.js`) on menu writes, member
  deletion, order deletion, and the whole staff router
- Seed data loads automatically if `menu_items` is empty, from `server/lib/seed-menu.js`
- `order_items` snapshots name/price/emoji/category at order time, written from
  the DB row rather than the request
- Route structure: `server/routes/{menu,orders,members,auth,staff}.js`
- Auth routes: `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `GET /api/auth/staff`
- Session handling: JWT in an httpOnly cookie; `credentials: 'include'` on all API calls
- `GET /api/health` reports real database reachability for uptime monitors
- Error mapping: validation → `400`, unique violation → `409`, FK/check → `400`;
  `500` never leaks exception text in production
- Graceful shutdown on `SIGTERM`/`SIGINT` — in-flight requests drain, pool closes
- Full endpoint reference: [API.md](./API.md)

- **Keyset pagination** on `GET /api/orders` (`limit` + `before`), with every
  open order always included on the first page so no ticket can fall off the window
- **`GET /api/summary`** aggregates the report in SQL rather than shipping rows

**Missing:**
- No global rate limiting — only the per-account login lockout (5 attempts / 15 min),
  and that counter is in-process, so a restart clears it
- No HTTP-level route tests; only `server/lib/pricing.test.js` is automated
- No CORS configuration (not needed — same-origin in production via Express static serving)

---

### 7. Data Persistence
**What works:**
- All orders, menu changes, and members persist to PostgreSQL on Neon
- Database connection via `DATABASE_URL` env var in `server/.env`
- Schema, migrations, constraints and indexes are applied idempotently by
  `initDB()` on every server start — no migration tool to install or operate
- `App.tsx` loads all startup data in a single `Promise.all([fetchMenu(), fetchOrders(), fetchMembers()])` after login
- Local state updates after mutations use the server's returned record; no full re-fetch needed
- Nine CHECK constraints and five indexes guard integrity and read performance

**Missing:**
- No automated backups — that is the database host's job. On Neon, enable
  point-in-time restore; for a self-hosted Postgres, schedule `pg_dump`
- No automatic archival — the `orders` table grows indefinitely. Paginated
  reads keep that off the critical path, but a multi-year deployment will
  eventually want partitioning or a rollup table

---

### 8. Authentication / Authorization
**Files:** `src/components/LoginPage.tsx`, `server/routes/auth.js`, `server/routes/staff.js`

**What works:**
- Login screen: staff selects their name from a dropdown, enters a 4-digit PIN
- `POST /api/auth/login` validates the PIN with `bcrypt.compare()` and issues a
  JWT in an httpOnly, `sameSite: strict` cookie (24-hour expiry, `secure` in production)
- `GET /api/auth/me` restores the session on page reload — no re-login after refresh
- `POST /api/auth/logout` clears the cookie
- Two roles: **Cashier** (New Order + Manage Orders) and **Manager** (all pages)
- **Enforced server-side per route** by `middleware/requireRole.js`: menu writes,
  member deletion, order deletion and all staff endpoints return `403` for a
  cashier regardless of what the UI does
- Navigation guard in `App.navigate()` and a role-filtered sidebar keep cashiers
  from reaching restricted pages in the first place — a usability layer on top
  of the server check, not a replacement for it
- The Remove button on finished orders is hidden for cashiers, matching the server rule
- Staff accounts have an `active` flag; inactive accounts cannot log in and do
  not appear in the login dropdown
- `GET /api/auth/staff` returns ids and names only; `pin_hash` is excluded from
  every response in the system
- Login lockout: 5 consecutive failures lock that account for 15 minutes
- Identical error text for unknown name, inactive account and wrong PIN, so the
  login screen cannot be used to enumerate staff
- Lockout protection: a manager cannot deactivate or demote their own account,
  and the last active manager cannot be disabled

**Missing:**
- No third "admin" tier above manager
- No per-cashier attribution on orders — `orders` has no `staff_id`, so sales
  cannot be broken down by who rang them up
- Lockout state is per-process, so a restart clears it and a second instance
  would not share it

---

### 9. Receipt / Print
**Files:** `src/components/Receipt.tsx`, `src/shop.ts`, the `@media print` block in `src/index.css`

**What works:**
- Printable slip laid out for an 80 mm thermal roll; also prints on A4
- Printed from the success toast immediately after an order is placed
- **Reprintable from any order** on the Manage Orders board, including
  cancelled ones, which are stamped `** ยกเลิก / CANCELLED **`
- Full breakdown: line items with unit price and per-item notes, subtotal,
  member discount, manual discount, VAT, total, payment method, and the total
  saved. Reprints exactly, because every amount is stored on the order row
- Bilingual Thai/English labels; dates in Buddhist Era per Thai receipt convention
- Shop name, address, phone, tax ID and footer come from `src/shop.ts` — one
  file to edit per cafe
- Monochrome by design: a thermal printer has one ink, and an inkjet should not
  spend colour on a receipt

**Missing:**
- No direct ESC/POS control — printing goes through the browser dialog, so
  there is no cash-drawer kick and no automatic paper cut
- No digital receipt (email or SMS)
- No daily or shift summary slip (X/Z report)

**Technical note:** the receipt renders into a body-level portal, which is what
lets the print stylesheet hide the whole application with one selector
(`body > *:not(.print-area)`). Direct thermal control would need a native
bridge or a vendor SDK (Star Micronics, Epson ePOS).

---

### 10. Sidebar Navigation
**File:** `src/components/Sidebar.tsx`

**What works:**
- Nav items filtered by logged-in user's role at render time (`ALL_NAV.filter(item => item.roles.includes(user.role))`)
- Cashier sees: New Order, Manage Orders
- Manager sees: New Order, Manage Orders, Menu, Members, Summary, Settings
- Three responsive layouts: desktop (220px full sidebar), tablet (64px icon-only), mobile (top bar + bottom nav)
- Active-order badge (pending + preparing) on Manage Orders
- Member count badge on Membership (desktop + tablet only)
- Logged-in user name, role label, and Sign Out button shown in all layouts

**Missing:**
- No keyboard navigation / accessibility attributes (`aria-current`, focus management)

---

### 11. Settings / Staff Management
**File:** `src/components/SettingsPage.tsx`

**What works:**
- Manager-only page, enforced both in navigation and on every `/api/staff` route
- View all staff accounts with name, role, and active status
- Add a staff account with name, role and PIN (entered twice) via `POST /api/staff`
- **Change PIN** for any account from the UI — PIN entered twice, hashed server-side
- **Deactivate / Reactivate** any account with one button; inactive accounts are
  dimmed and labelled, and cannot log in
- Edit name and role via `PUT /api/staff/:id`
- Staff data fetched from `GET /api/staff`, which never returns `pin_hash`
- Validation: unique name, PIN must be 4–12 digits

**Missing:**
- No audit log of who changed which account, or when
- No self-service PIN change — a cashier cannot rotate their own PIN; a manager
  has to do it
- No `DELETE /api/staff` — intentional, so an account's history survives
  offboarding. Deactivate instead

---

### 12. Live Updates
**Files:** `server/lib/events.js`, `server/routes/*.js` (publishers), `src/hooks/useServerEvents.ts`, `src/App.tsx` (merge handlers)

**What works:**
- `GET /api/events` streams every change over Server-Sent Events to all
  signed-in devices — orders created, advanced, cancelled and deleted; menu
  items changed or deleted, including availability toggles; members registered,
  updated and deleted
- **Events carry the change itself**, so a handler merges a payload instead of
  refetching. Three devices on a busy counter do not re-download the order
  history on every status tap
- A device that made a change receives its own echo; handlers guard on id so
  nothing duplicates
- `EventSource` reconnects automatically, and because a stream cannot replay a
  gap, a reconnect triggers one full reload
- Connection state is visible as a dot beside the signed-in user: green live,
  yellow reconnecting, red offline. A silently dropped connection otherwise
  looks exactly like a quiet shift
- A 25-second heartbeat comment stops proxies reaping idle connections;
  `X-Accel-Buffering: no` stops them buffering events
- Streams are closed during graceful shutdown, so `server.close()` does not
  wait forever on responses that never end
- `GET /api/health` reports `liveClients`, so you can confirm a kitchen screen
  is actually connected

**Missing:**
- Single process only — the subscriber list is in memory, so a second instance
  behind a load balancer would broadcast to its own clients only. Postgres
  `LISTEN`/`NOTIFY` is the fix when it is needed
- Writes made outside the API (editing rows in the Neon SQL editor) emit
  nothing; connected devices notice only on reload
- No sound or desktop notification on a new order

---

## Summary Scorecard

| Layer | Status |
|-------|--------|
| UI / Frontend pages | ✅ 6/6 complete (+ Login) |
| In-memory state management | ✅ Fully functional |
| Backend server (Express + PG) | ✅ Complete |
| Frontend ↔ Backend integration | ✅ Fully connected |
| Data persistence (Neon PostgreSQL) | ✅ Complete |
| Authentication (JWT + session) | ✅ Complete |
| Role-based access (Cashier / Manager) | ✅ Complete |
| Server-side pricing authority | ✅ Complete (unit-tested) |
| Request validation | ✅ Complete (all endpoints) |
| Role enforcement (server-side) | ✅ Complete (per route) |
| Schema constraints & indexes | ✅ Complete (9 CHECKs, 5 indexes) |
| Order pagination | ✅ Complete (keyset cursor) |
| Report aggregation in SQL | ✅ Complete (`GET /api/summary`) |
| Receipt / Print | ✅ Complete (browser print dialog) |
| Real-time multi-device updates | ✅ Complete (Server-Sent Events) |
| Tests — pricing rules | ✅ `npm test`, 9 cases, zero dependencies |
| Tests — HTTP routes | ❌ None (manual verification only) |
| Tests — frontend / e2e | ❌ None |
| Linting | ❌ No ESLint config (`tsc` strict is the gate) |
| CI pipeline | ❌ None |
| Error handling (API errors) | ✅ Status-mapped, field-level 400s, inline UI states, retry |
