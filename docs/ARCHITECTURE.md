---
title: Shesha Cafe POS — Architecture
project_name: Shesha Cafe POS
version: '2.0'
date: '2026-12-05'
---

# ARCHITECTURE.md — Shesha Cafe POS

> Version 2.0 · describes the code as it actually stands.
> Companion documents: [API.md](./API.md) for the endpoint contract,
> [DATABASE.md](./DATABASE.md) for the schema, [ROADMAP.md](./ROADMAP.md) for
> what is deliberately not here yet.

---

## Table of Contents

1. [Frontend Flow](#1-frontend-flow)
2. [State Flow](#2-state-flow)
3. [PostgreSQL Integration](#3-postgresql-integration)
4. [Order Lifecycle](#4-order-lifecycle)
5. [Member Flow](#5-member-flow)
6. [Live Updates](#6-live-updates)
7. [Receipts](#7-receipts)
8. [Future Backend Separation Considerations](#8-future-backend-separation-considerations)

---

## 1. Frontend Flow

### Runtime Architecture

The frontend is a single-page application (SPA). There is no client-side router — page navigation is controlled entirely by a `page` string in React state. Vite serves the app on port `5173` and proxies all `/api/*` requests to Express on port `3001`.

```
index.html
  └── main.tsx            (React root mount)
        └── App.tsx        (auth gate + state owner + page switcher)
              ├── LoginPage.tsx       ← rendered alone until a session exists
              ├── Sidebar.tsx
              └── <ActivePage />      (one of 6 page components)
```

`App.tsx` renders one of five things, in this order of precedence:

| Condition | Rendered |
|---|---|
| session not yet checked | `<LoadingScreen message="Checking session…" />` |
| no signed-in user | `<LoginPage />` |
| initial data still loading | `<LoadingScreen message="Connecting to database…" />` |
| initial load failed | `<ErrorScreen />` with a Retry button |
| otherwise | `<Sidebar />` + the active page |

### Component Tree

```
App.tsx  ← owns ALL shared state
│
├── LoginPage.tsx          [no authUser]
│     • Reads:  GET /api/auth/staff for the name dropdown
│     • Calls:  onLogin(user) once POST /api/auth/login succeeds
│
├── Sidebar.tsx
│     • Reads: orders[], members[]
│     • Renders: nav badges (pending count, member count)
│
├── OrderPage.tsx          [page === 'order']
│     • Reads:  menuItems[], cart[]
│     • Calls:  onAddToCart, onUpdateCartItem, onClearCart
│     │         onPlaceOrder (async), onFindMember
│     └── MenuCard (local)
│     └── CartItem (local, has per-item note toggle)
│     • Also calls: onPrintReceipt, from the success toast
│
├── ManageOrderPage.tsx    [page === 'manage']
│     • Reads:  orders[]
│     • Calls:  onUpdateStatus (async), onDeleteOrder (async), onPrintReceipt
│
├── MenuManagePage.tsx     [page === 'menu']
│     • Reads:  menuItems[]
│     • Calls:  onUpdateItem (async), onAddItem (async), onDeleteItem (async)
│     └── ItemForm (local, handles both add and edit)
│
├── MembershipPage.tsx     [page === 'members']
│     • Reads:  members[]
│     • Calls:  onAddMember (async), onDeleteMember (async)
│     └── MemberCard (local)
│
├── SummaryPage.tsx        [page === 'summary']
│     • Reads:  GET /api/summary (its own fetch — see §3)
│     • Watches: ordersVersion, to re-aggregate when sales land
│
└── SettingsPage.tsx       [page === 'settings', manager only]
      • Reads:  GET /api/staff (its own fetch — not held in App state)
      • Calls:  POST /api/staff, PUT /api/staff/:id
      └── AddStaffForm, ChangePinForm (local)
```

`SettingsPage` and `SummaryPage` own their own server state rather than
receiving it from `App.tsx`. Staff accounts are not needed anywhere else, and
both pages are manager-only, so lifting their data into the root would mean
every cashier session fetching lists it can never see.

`SummaryPage` is the more interesting case. It used to take the full `orders`
array and derive every figure from it, which is the only reason the client ever
needed the whole order history. Now it asks the server for aggregates and
watches `ordersVersion` — a counter `App.tsx` bumps on any change to `orders` —
to know when to ask again, debounced so a rush of orders is one request rather
than five.

### Page Rendering Pattern

No React Router — `App.tsx` uses conditional rendering:

```tsx
// App.tsx
{page === 'order'    && <OrderPage       ... />}
{page === 'manage'   && <ManageOrderPage ... />}
{page === 'menu'     && <MenuManagePage  ... />}
{page === 'summary'  && <SummaryPage     ... />}
{page === 'members'  && <MembershipPage  ... />}
{page === 'settings' && <SettingsPage />}
```

Navigation goes through `navigate(page)` rather than `setPage` directly, so the
role check in one place covers every entry point:

```tsx
function navigate(p: Page) {
  if (authUser?.role === 'cashier' && !CASHIER_PAGES.includes(p)) {
    showToast('Access restricted')
    return
  }
  setPage(p)
}
```

This is a usability guard, not a security boundary — the server enforces the
same rules independently. See [API.md § 2](./API.md#2-roles-and-access).

When a page is not active its component is **unmounted** — local UI state
(search text, open forms, etc.) resets on every navigation. This is intentional
for simplicity at current scale.

### Styling

Layout is written as inline `style={{}}` objects — no Tailwind, no CSS modules.
**Colour, however, is centralised**: every component imports from
`src/theme.ts`, and there is not a single hex literal left in `src/components`.

```tsx
import { colors } from '../theme'

<div style={{ background: colors.primary, color: colors.white }}>
<div style={{ border: `1px solid ${colors.border}` }}>
```

`src/theme.ts` holds 45 named tokens. The ones that carry the brand:

| Token | Hex | Semantic use |
|-------|-----|-------------|
| `primary` | `#758650` | Sidebar, headings, confirm buttons |
| `primaryDark` | `#5c6a3e` | Sidebar gradient foot |
| `accent` | `#B5C267` | Category chips, active state |
| `highlight` | `#FFE27C` | Badges, order numbers |
| `cta` | `#E8B634` | Place Order, Register buttons, prices |
| `surface` | `#F8F9F8` | Page backgrounds |
| `beige` | `#C9B6A1` | Placeholder text, subtle borders |

The remainder are neutrals, text greys, and status colours (danger, success,
warning, info) with their background pairs. `src/index.css` mirrors the brand
tokens as CSS custom properties for the few rules that must live in real CSS —
body background and scrollbars.

**To rebrand**, edit `src/theme.ts` and the matching `:root` block in
`src/index.css`. Nothing else needs touching. Spacing, radii and typography are
still repeated per component — see [ROADMAP.md](./ROADMAP.md#engineering-debt).

### Loading & Error States

`App.tsx` owns the top-level async lifecycle:

```
mount → api.getMe()
      → 401: setAuthChecked(true) → <LoginPage />
      → 200: setAuthUser(user) → loadData()

loadData() → setLoading(true)
           → Promise.all([fetchMenu, fetchOrders, fetchMembers])
           → success: setLoading(false), populate state
           → failure: setError(message), show ErrorScreen with Retry
```

The same `loadData()` runs after a successful login and is what the Retry
button calls, so there is one code path for "fill the app with data".

`<LoadingScreen />` and `<ErrorScreen />` are rendered at the App level and
replace the entire UI until the initial load resolves.

---

## 2. State Flow

### Ownership Model

All shared state lives in `App.tsx`. Child components receive data as props
and mutate it only through callback props. No context, no external store.

```
App.tsx state slices
┌──────────────────────────────────────────────────────────┐
│  authUser      AuthUser|null  ← GET /api/auth/me or login │
│  authChecked   boolean        ← has the session probe run │
│  managedMenu   MenuItem[]     ← from DB                   │
│  orders        Order[]        ← from DB                   │
│  members       Member[]       ← from DB                   │
│  cart          OrderItem[]    ← local only, never synced  │
│  page          Page           ← local only                │
│  loading       boolean        ← boot only                 │
│  error         string|null    ← boot only                 │
│  toast         string|null    ← transient, 3s auto-clear  │
│  receiptOrder  Order|null     ← set to open print dialog  │
│  ordersCursor  string|null    ← next page of history      │
│  ordersVersion number         ← bumped on any order change │
└──────────────────────────────────────────────────────────┘
         │ props + callbacks
         ▼
    Child components
    (read-only view of state,
     mutate via async callbacks)
```

Server pushes land in these same slices through the live feed — see
[§6](#6-live-updates). `App.tsx` is the only place that merges them.

### Data Flow Direction

```
DB → fetchOnMount → App state → props → Component renders

User action → Component calls async callback
                    → callback calls api.ts
                          → HTTP to Express
                                → SQL to PostgreSQL
                          ← Order/Member/MenuItem returned
                    → App state updated (optimistic local update)
               ← Component re-renders with new state
```

### Callback Signatures (App.tsx → Child)

Every mutation callback is `async` and calls the API before updating state.
On API failure the callback throws — the child component catches and shows
an inline error toast.

| Callback | Signature | State updated |
|----------|-----------|---------------|
| `placeOrder` | `(items, opts) => Promise<Order>` | orders, cart, members — `opts` carries table, customer, manual discount, payment method and member id, but **no amounts** |
| `updateOrderStatus` | `(id, status) => Promise<void>` | orders |
| `deleteOrder` | `(id) => Promise<void>` | orders |
| `updateMenuItem` | `(item) => Promise<void>` | managedMenu |
| `addMenuItem` | `(item) => Promise<void>` | managedMenu |
| `deleteMenuItem` | `(id) => Promise<void>` | managedMenu |
| `addMember` | `(data) => Promise<Member>` | members |
| `deleteMember` | `(id) => Promise<void>` | members |
| `findMemberByPhone` | `(phone) => Member\|undefined` | — (read-only) |

### Cart State

`cart` is the only state slice that never touches the API. It lives entirely
in the browser and is cleared by `placeOrder` on success.

```
addToCart(item)
  → if item already in cart: increment quantity
  → else: append { menuItem, quantity: 1 }

updateCartItem(id, qty, note?)
  → qty <= 0: remove item
  → qty > 0:  update quantity and optional note

clearCart()  → []
```

### State Update After placeOrder

```tsx
// 1. Send only items + quantities + notes. No prices, no tax, no total —
//    the server computes those from menu_items. See §4.
const order = await api.createOrder({
  items: items.map(i => ({ menuItem: { id: i.menuItem.id }, quantity: i.quantity, note: i.note })),
  tableNumber, customerName, discount, paymentMethod, memberId,
})

// 2. Prepend the saved order to the list (newest first)
setOrders(prev => [order, ...prev])

// 3. Clear cart
setCart([])

// 4. Mirror the member-stat update the DB just made, using the server's
//    figure rather than a locally recomputed one
if (memberId) {
  setMembers(prev => prev.map(m =>
    m.id === memberId
      ? { ...m, totalOrders: m.totalOrders + 1,
                totalSpent:  m.totalSpent  + order.total }
      : m
  ))
}
```

---

## 3. PostgreSQL Integration

### Connection Architecture

```
server/db.js
  └── pg.Pool({ connectionString: process.env.DATABASE_URL })
        • SSL enabled automatically when the URL points at neon.tech
        • Most routes use pool.query()   — auto acquire/release
        • Order writes use pool.connect() — manual BEGIN/COMMIT, with the
          client always released in a finally block
        • Closed on SIGTERM/SIGINT so a deploy never cuts a write in half
```

`db.js` owns three things and nothing else: the pool, the schema
(`CREATE_TABLES` / `MIGRATE` / `CONSTRAINTS`), and the snake_case→camelCase row
mappers. Route files import from it; it imports no route.

```
server/
├── server.js              app wiring, auth mount order, error mapping, shutdown
├── db.js                  pool, schema, seed, row mappers
├── lib/
│   ├── constants.js       closed value sets shared by routes, validation, CHECKs
│   ├── pricing.js         the only place money is calculated
│   ├── pricing.test.js    node:test unit tests for the above
│   ├── validate.js        dependency-free body validation → 400 + field name
│   └── seed-menu.js       starter catalogue, swap for your own
├── middleware/
│   ├── auth.js            requireAuth — verifies the httpOnly JWT cookie
│   └── requireRole.js     requireRole('manager') — per-route role gate
└── routes/
    ├── auth.js  staff.js  menu.js  members.js  orders.js
```

### Schema (live — confirmed against the running database)

```sql
menu_items
  id            VARCHAR(20)   PK
  name          VARCHAR(100)  NOT NULL
  category      VARCHAR(20)   NOT NULL
  price         INTEGER       NOT NULL        -- Thai Baht, no decimals
  description   TEXT          DEFAULT ''
  emoji         VARCHAR(10)   DEFAULT '☕'
  available     BOOLEAN       DEFAULT true

members
  id            VARCHAR(20)   PK
  name          VARCHAR(100)  NOT NULL
  phone         VARCHAR(20)   NOT NULL  UNIQUE
  email         VARCHAR(100)
  joined_at     TIMESTAMPTZ   DEFAULT now()
  total_spent   INTEGER       DEFAULT 0
  total_orders  INTEGER       DEFAULT 0

orders
  id              VARCHAR(20)   PK
  order_number    INTEGER       DEFAULT nextval('order_number_seq')
  status          VARCHAR(20)   DEFAULT 'pending'
  table_number    INTEGER
  customer_name   VARCHAR(100)
  created_at      TIMESTAMPTZ   NOT NULL DEFAULT now()
  completed_at    TIMESTAMPTZ
  subtotal        INTEGER       NOT NULL DEFAULT 0
  total           INTEGER       NOT NULL
  discount        INTEGER       DEFAULT 0
  member_discount INTEGER       DEFAULT 0
  tax             INTEGER       DEFAULT 0
  payment_method  VARCHAR(10)
  member_id       VARCHAR(20)   FK → members(id)  ON DELETE SET NULL

order_items
  id             SERIAL        PK
  order_id       VARCHAR(20)   NOT NULL  FK → orders(id)  ON DELETE CASCADE
  menu_item_id   VARCHAR(20)             -- no FK (loose reference)
  item_name      VARCHAR(100)  NOT NULL  -- snapshot at order time
  item_price     INTEGER       NOT NULL  -- snapshot at order time
  item_emoji     VARCHAR(10)   DEFAULT ''
  item_category  VARCHAR(20)   DEFAULT ''
  quantity       INTEGER       NOT NULL  DEFAULT 1   -- CHECK >= 1
  note           TEXT          DEFAULT ''

staff
  id            VARCHAR(20)   PK
  name          VARCHAR(100)  NOT NULL  UNIQUE          -- the login identifier
  pin_hash      VARCHAR(100)  NOT NULL                  -- bcrypt, cost 10
  role          VARCHAR(10)   NOT NULL  DEFAULT 'cashier'  -- CHECK cashier|manager
  active        BOOLEAN       NOT NULL  DEFAULT true
  created_at    TIMESTAMPTZ   DEFAULT now()
```

Nine CHECK constraints and five indexes are also in force — the full list is in
[DATABASE.md § Constraints in Force](./DATABASE.md#constraints-in-force).

### Relationship Map

```
menu_items
    │
    │ menu_item_id (nullable, no FK enforced — loose reference)
    ▼
order_items ──── order_id ────► orders ──── member_id ────► members
   ON DELETE                  ON DELETE                   ON DELETE
   CASCADE                    SET NULL                    SET NULL
```

### API Route → SQL Mapping

| HTTP | Route | SQL operation |
|------|-------|---------------|
| GET | `/api/menu` | `SELECT * FROM menu_items ORDER BY category, name` |
| POST | `/api/menu` | `INSERT INTO menu_items … RETURNING *` |
| PUT | `/api/menu/:id` | `UPDATE menu_items SET … WHERE id=$1 RETURNING *` |
| DELETE | `/api/menu/:id` | `DELETE FROM menu_items WHERE id=$1` |
| GET | `/api/members` | `SELECT * FROM members ORDER BY joined_at DESC` |
| GET | `/api/members/phone/:phone` | `SELECT * FROM members WHERE phone=$1` |
| POST | `/api/members` | `INSERT INTO members … RETURNING *` |
| DELETE | `/api/members/:id` | `DELETE FROM members WHERE id=$1` |
| GET | `/api/orders` | keyset page of orders (+ all open on page 1), then order_items for exactly those ids, grouped in one pass in JS |
| GET | `/api/summary` | eight aggregate queries over orders and order_items, run concurrently |
| POST | `/api/orders` | Transaction: SELECT menu_items FOR SHARE → INSERT orders + order_items → UPDATE members |
| PUT | `/api/orders/:id/status` | Transaction: SELECT FOR UPDATE → UPDATE orders → UPDATE members if the cancelled boundary is crossed |
| DELETE | `/api/orders/:id` | Transaction: SELECT FOR UPDATE → UPDATE members → `DELETE FROM orders` (cascades items) |
| GET | `/api/auth/staff` | `SELECT id, name FROM staff WHERE active=true` |
| POST | `/api/auth/login` | `SELECT * FROM staff WHERE name=$1 AND active=true` + bcrypt compare |
| GET | `/api/staff` | `SELECT id,name,role,active,created_at FROM staff` — never `pin_hash` |
| POST | `/api/staff` | `INSERT INTO staff … RETURNING` (public columns only) |
| PUT | `/api/staff/:id` | Transaction: SELECT FOR UPDATE → last-manager guard → dynamic UPDATE |

Role requirements per route are in [API.md § 2](./API.md#2-roles-and-access).

### Bounded Reads

Two queries used to grow without limit, and both have been bounded.

**`GET /api/orders` is keyset-paginated.** It returns the newest `limit` rows
(default 50, max 200) plus a `nextCursor` of `<created_at ISO>|<id>`.

```
page 1  →  newest 50  +  every open order, however old
page 2  →  WHERE (created_at, id) < (cursor)  ORDER BY created_at DESC, id DESC
```

Three decisions worth knowing:

- **Keyset, not offset.** New orders arrive at the head of this list all day.
  `OFFSET 50` would skip or repeat rows as the head shifts under the reader.
- **The id is part of the key.** Two orders can share a `created_at` to the
  microsecond, and a cursor on the timestamp alone would either lose one or
  loop on it.
- **The first page always carries every open order.** An order left at
  `preparing` since yesterday must not drop off because newer ones pushed it
  out of the window — the board would show it as served when nobody has
  touched it. Those rows do not advance the cursor, so a first page can return
  more than `limit` orders, and the client deduplicates by id when appending.

The server also reads one row beyond the page to decide whether `nextCursor`
should be set, rather than inferring "there is more" from a full page. Without
that the last page still hands back a cursor and the board offers a "load
older" button that fetches nothing.

Line items are fetched for exactly the ids being returned
(`WHERE order_id = ANY($1)`), not for the whole table.

**`GET /api/summary` aggregates in SQL.** Eight queries, run concurrently,
returning the figures the Sales Summary screen draws:

| Query | Produces |
|---|---|
| totals | revenue, completed count, tax collected |
| items sold | line quantity across completed orders |
| state counts | active and cancelled counts |
| revenue by hour | dense series across opening hours |
| payment breakdown | orders and revenue per method |
| top items | eight best sellers by quantity |
| revenue by category | line revenue per category |
| recent completed | last ten completed orders |

This is what removed the client's reason to hold the whole history. The screen
previously derived all of it in the browser from every order ever placed.

Period boundaries and hourly buckets are evaluated in `REPORT_TIMEZONE`
(default `Asia/Bangkok`):

```sql
date_trunc('day', now() AT TIME ZONE $tz) AT TIME ZONE $tz
```

A Neon instance runs in UTC, so a `today` built on UTC midnight would push a
whole evening of trade into the next day. Making it a server setting rather
than reading the browser's zone also means two devices cannot disagree about
the day's takings.

What is still unbounded is the `orders` table itself. Paginated reads keep its
size off the critical path, but a multi-year deployment will eventually want
partitioning or a rollup table — see [ROADMAP.md](./ROADMAP.md#engineering-debt).

### Schema Initialization

On every server start, `initDB()` runs three blocks in order:

```
1. CREATE_TABLES   CREATE TABLE IF NOT EXISTS × 5, CREATE SEQUENCE IF NOT EXISTS
2. MIGRATE         ADD COLUMN IF NOT EXISTS, backfills, SET NOT NULL,
                   CREATE INDEX IF NOT EXISTS
3. CONSTRAINTS     9 CHECK constraints, each guarded by a pg_constraint lookup
                   (Postgres has no ADD CONSTRAINT IF NOT EXISTS)

then: SELECT COUNT(*) FROM menu_items → if 0, INSERT the 26 seed items
      SELECT COUNT(*) FROM staff      → if 0, INSERT the default Manager
```

Every statement is written to be safe to re-run, so restarting is always
sufficient to reconcile the schema — there is no migration CLI and no
migration state to get out of sync. A CHECK that cannot be applied because
legacy rows violate it logs a `WARNING` and is skipped rather than aborting
startup, so an upgrade never leaves a cafe unable to open.

The trade-off and the procedure for adding a column are in
[DATABASE.md § How Schema Changes Are Applied](./DATABASE.md#how-schema-changes-are-applied).

### Remaining Integrity Gaps

The CHECK constraints, NOT NULL columns and symmetric member-stat updates that
used to be listed here are implemented as of v1.0. What is still open:

| Gap | Risk | Why it is open |
|-----|------|----------------|
| No FK on `order_items.menu_item_id` | A deleted menu item leaves a dangling id | Intentional — the snapshot columns carry everything the UI needs |
| Nullable `orders.order_number` | An explicit `NULL` would bypass the sequence | Only reachable by hand-written SQL |
| No pagination on `GET /api/orders` | The whole order history is sent on each load | Fine for months at cafe volume; see [ROADMAP.md](./ROADMAP.md#3-order-pagination) |

---

## 4. Order Lifecycle

### Status State Machine

```
         ┌─────────┐
         │ pending │ ◄── created by placeOrder
         └────┬────┘
              │ "Start Preparing"
         ┌────▼────────┐
         │  preparing  │
         └────┬────────┘
              │ "Mark Ready"
         ┌────▼────┐
         │  ready  │
         └────┬────┘
              │ "Complete"
         ┌────▼──────────┐
         │   completed   │ ◄── completedAt timestamp set
         └───────────────┘

  Any active state ──► cancelled  (Cancel button)
  completed / cancelled ──► deleted (Remove button)
```

### Creation Flow (detailed)

The division of labour is the important part: **the browser decides what was
ordered, the server decides what it costs.**

```
1. BROWSER — OrderPage.handlePlaceOrder()
   Guards: cart.length === 0 → abort | submitting → abort (debounce)

2. BROWSER — OrderPage, display only
   subtotal        = Σ(price × qty)
   memberDiscount  = round(subtotal × 0.10)   if a member is attached
   manualDiscount  = clamp(cashier input, 0, subtotal - memberDiscount)
   tax             = round((subtotal - discounts) × 0.07)
   total           = discounted + tax
   ↑ shown live in the cart. Rates come from src/constants.ts. These numbers
     are never sent to the server, and are never authoritative.

3. BROWSER — App.placeOrder()
   api.createOrder({
     items: [{ menuItem: { id }, quantity, note }],   ← ids and counts only
     tableNumber, customerName, discount, paymentMethod, memberId
   })

4. NETWORK — fetch POST /api/orders  (credentials: 'include')
   Dev:  Vite proxies localhost:5173/api → localhost:3001/api
   Prod: same origin, no proxy

5. SERVER — routes/orders.js
   pool.connect() → dedicated connection
   BEGIN

   SELECT id, name, price, emoji, category, available
     FROM menu_items WHERE id = ANY($1) FOR SHARE
   → FOR SHARE blocks a concurrent price edit until this order commits
   → unknown id        → 400 "no longer on the menu"
   → available = false → 400 "not currently available"

   if memberId: SELECT id FROM members WHERE id=$1 FOR UPDATE
   → missing → 400 "Member not found"

   calculateOrderTotals({ lines, isMember, requestedDiscount })
   → lib/pricing.js, priced from the rows just read

   INSERT INTO orders (…, subtotal, discount, member_discount, tax, total, …)
   → order_number auto-assigned by the sequence

   for each line:
     INSERT INTO order_items (…, item_name, item_price, item_emoji, item_category, …)
     → snapshot values come from the DB row, NOT from the request, so a
       crafted payload cannot write a fake name or price into history

   if memberId:
     UPDATE members SET total_orders = total_orders + 1,
                        total_spent  = total_spent + <server-computed total>

   SELECT * FROM order_items WHERE order_id = $1   ← read back what was stored
   COMMIT   (all writes succeed, or none do)

6. SERVER — db.js mapOrder()
   snake_case columns → camelCase JSON, HTTP 201

7. BROWSER — App.placeOrder()
   setOrders(prev => [order, ...prev])   prepend the server's order
   setCart([])                           clear cart
   setMembers(prev => …order.total)      sync member display

8. BROWSER — OrderPage
   setLastOrder(order) → toast "✓ Order #N placed — ฿XXX"
   built from the server's total, so the toast cannot disagree with the record
```

If the cashier's menu is stale — someone raised a price or switched an item off
mid-order — step 5 rejects the order with a message naming the items, rather
than silently charging the old price.

### Cancellation & Deletion

```
Cancel order                                    any signed-in user
  → onUpdateStatus(id, 'cancelled')
  → PUT /api/orders/:id/status
  → BEGIN
      SELECT * FROM orders WHERE id=$1 FOR UPDATE
      UPDATE orders SET status='cancelled', completed_at=NULL
      adjustMemberStats(countedBefore: true, countedAfter: false)
        → UPDATE members SET total_orders = GREATEST(0, total_orders - 1),
                             total_spent  = GREATEST(0, total_spent - <order total>)
    COMMIT
  → Local: setOrders(map status)

Delete order (completed or cancelled only)      MANAGER ONLY — 403 otherwise
  → onDeleteOrder(id)
  → DELETE /api/orders/:id
  → BEGIN
      SELECT * FROM orders WHERE id=$1 FOR UPDATE
      adjustMemberStats(countedBefore: status !== 'cancelled', countedAfter: false)
      DELETE FROM orders WHERE id=$1      → order_items CASCADE
    COMMIT
  → Local: setOrders(filter out)
```

`adjustMemberStats()` keys off whether the order crosses the `cancelled`
boundary, not off which endpoint was called. That is what makes the three
cases consistent: cancelling subtracts, deleting an already-cancelled order
subtracts nothing (it was already removed), and moving an order back out of
`cancelled` adds it again.

The `GREATEST(0, …)` floor means a row created before v1.0, when stats only
ever increased, cannot drive a member's totals negative.

---

## 5. Member Flow

### Registration Flow

```
1. MembershipPage — "Register Member" button
   → setShowForm(true)

2. User fills: name (required), phone (required, unique), email (optional)

3. validate()
   → name empty?  → error
   → phone empty? → error
   → phone already in members[]? → "Phone already registered" error
      (A fast-fail against loaded state. The DB's UNIQUE constraint is the
       authority — if two tabs race, the second gets HTTP 409 with
       "That phone number is already registered to another member")

4. onAddMember({ name, phone, email })
   → api.createMember  POST /api/members
   → INSERT INTO members (id, name, phone, email)
      phone UNIQUE constraint enforced at DB level (authoritative check)
   → Returns new Member with server-assigned id, joined_at

5. App.tsx: setMembers(prev => [member, ...prev])
   Success toast: "✓ {name} registered as member!"
```

### Order-time Lookup Flow

```
OrderPage — cashier types phone number in Member Lookup box

onFindMember(phone)
  → members.find(m => m.phone === phone.trim())
  → SYNCHRONOUS local search (no API call)
  → returns Member | undefined

Found:
  setActiveMember(member)
  setCustomerName(member.name)     ← auto-fills customer name
  memberDiscountAmt = Math.round(subtotal × 0.1)

Not found:
  setMemberNotFound(true)          ← red border + "No member found" hint
```

### Discount Calculation

```
subtotal          = Σ(menu_items.price × qty)         priced from the DB
memberDiscount    = isMember ? round(subtotal × 0.10) : 0
manualDiscount    = clamp(requestedDiscount, 0, subtotal - memberDiscount)
discounted        = subtotal - memberDiscount - manualDiscount
tax               = round(discounted × 0.07)
total             = discounted + tax
```

This lives in `server/lib/pricing.js` and runs on the server; the identical
formula in `OrderPage` exists only to show a live total as the cart is built,
and reads its two rates from `src/constants.ts`. Keep the two rate pairs in
step — `server/lib/pricing.test.js` asserts the server's values.

All five amounts are stored on the `orders` row (`subtotal`, `discount`,
`member_discount`, `tax`, `total`) so a receipt can show the full breakdown,
and so changing a rate later never retroactively alters a past order.

### Stats Update Flow

```
Order placed with member:
  DB:    UPDATE members SET total_orders+1, total_spent+total
  Local: setMembers(map → update matching member, using order.total)

Order cancelled:
  DB:    UPDATE members SET total_orders-1, total_spent-total  (floored at 0)
  Local: no change ← the Membership page re-reads on next visit

Order un-cancelled (cancelled → any other status):
  DB:    UPDATE members SET total_orders+1, total_spent+total
  Local: no change

Order deleted (manager only):
  DB:    stats reversed first if the order was not already cancelled,
         then DELETE FROM orders
  Local: setOrders(filter out)

Member deleted (manager only):
  DB:    UPDATE orders SET member_id = NULL (ON DELETE SET NULL)
         member row and its stats are gone; the discount each order received
         is already recorded in orders.member_discount
  Local: setMembers(filter out deleted member)
         orders in state still show memberId (until next page load)
```

The local-state cases marked "no change" are a known rough edge rather than a
data problem: the database is correct immediately, and the Membership page
shows the correct figures on its next load. Fixing it properly is part of
[real-time updates](./ROADMAP.md#1-real-time-order-updates--highest-value).

### Member Data Diagram

```
Member
  id            VARCHAR(20)
  name          VARCHAR(100)
  phone         VARCHAR(20)   UNIQUE  ← authoritative dedup
  email         VARCHAR(100)  optional
  joined_at     TIMESTAMPTZ
  total_orders  INTEGER       denormalized ← maintained in both directions
  total_spent   INTEGER       denormalized ← maintained in both directions
       │
       │ member_id FK (SET NULL on delete)
       ▼
    orders (many)
```

---

## 6. Live Updates

Every change made through the API is pushed to all signed-in devices, so a
second till or a kitchen screen stays current without a refresh.

```
       device A                     Express                    device B
          │                            │                           │
   POST /api/orders ───────────────────►│                           │
          │                      BEGIN … COMMIT                    │
          │                            │                           │
          │◄────── 201 + order ────────│                           │
          │                            │                           │
          │                   events.publish('order:created')       │
          │◄─ SSE order:created ───────┼──── SSE order:created ────►│
          │   (own echo, deduped)      │      (merged into state)   │
```

### Why the payload, not a ping

An event carries the change itself. The obvious alternative — broadcast
"orders changed", let each client refetch — means three devices each
re-downloading the entire unpaginated order history on every status tap. At a
busy counter that is a refetch every few seconds per device, for a payload that
is one status string.

### Publishing rule

`publish()` is always called **after `COMMIT`**, never inside the transaction.
A subscriber that reacts by reading the database must not be told about a state
the transaction has not made visible yet.

### What the client has to cope with

| Situation | Handling |
|---|---|
| Your own change echoes back | Every merge handler guards on id — `prev.some(o => o.id === order.id) ? prev : [order, ...prev]` — because the originating device already updated optimistically |
| Connection drops | `EventSource` reconnects on its own, but cannot replay the gap. A *second* `connected` event means "you have a hole", so `useServerEvents` calls `onResync`, which is `loadData()` |
| Stream never opens | The sidebar dot turns red and the app keeps working as it did before — a manual refresh is still a correct way to catch up |
| Writes outside the API | Editing rows in the Neon SQL editor emits nothing. Connected devices notice on reload |

### Where it lives

| File | Responsibility |
|---|---|
| `server/lib/events.js` | The subscriber `Set`, SSE framing, heartbeat, `closeAll()` for shutdown |
| `server/server.js` | Mounts `GET /api/events` after `requireAuth`, closes streams on SIGTERM |
| `server/routes/orders.js`, `menu.js`, `members.js` | Call `events.publish()` after each commit |
| `src/hooks/useServerEvents.ts` | Opens the `EventSource`, routes events to handlers, detects reconnection |
| `src/App.tsx` | The merge handlers — the only place server pushes touch state |

The subscriber list being process-local is the one scaling limit: a client
connected to instance A never hears a write that landed on instance B. One
cafe runs one process, so this is correct today; Postgres `LISTEN`/`NOTIFY` is
the natural upgrade because the database is already the shared component.

Shutdown deserves a note. An SSE response is never ended by the server, so
`server.close()` would wait forever for it. `events.closeAll()` runs first.

---

## 7. Receipts

The slip is a React component that renders into a **body-level portal** rather
than inside `#root`:

```
document.body
├── div#root                 ← the whole application
└── div.print-area           ← the receipt, only while printing
      └── .receipt-sheet
```

That structure is the entire trick. It lets the print stylesheet hide the
application with one selector instead of chasing every panel:

```css
@media print {
  body > *:not(.print-area) { display: none !important; }
  .print-area { display: block; }
  @page { size: 80mm auto; margin: 0; }
}
```

`.print-area` is `display: none` on screen — the receipt exists only to be
printed, never as a preview.

### Flow

```
user taps "Print receipt"
  → App.setReceiptOrder(order)
  → <PrintableReceipt> mounts into the body portal
  → requestAnimationFrame, so the portal is painted first
  → window.print()
  → 'afterprint' fires (printed or cancelled)
  → onDone() → App.setReceiptOrder(null) → portal unmounts
```

The one frame of delay matters: calling `window.print()` in the same tick
captures the page before React has committed the portal, and the dialog shows
a blank sheet.

### Design constraints

- **No theme colours.** A thermal printer has one ink and an inkjet should not
  spend colour on a receipt, so the subtree is black on white by intent.
- **Millimetres and points, not pixels**, so output does not change with the
  browser's zoom level.
- **80 mm wide**, the common thermal roll, which also prints centred on A4.
  The width is declared twice in `index.css` (`.receipt-sheet` and `@page`)
  because `@page size` cannot read a CSS custom property.
- **Reprints are exact** because `subtotal`, `discount`, `member_discount`,
  `tax` and `total` are all stored on the order row — nothing is re-derived
  from the current menu.
- Shop identity (name, address, phone, tax ID, footer) lives in `src/shop.ts`,
  the one file to edit per cafe.

The member's name is resolved in `App.tsx` rather than read off the order: the
order row stores only `member_id` and the discount it granted.

---

## 8. Future Backend Separation Considerations

The current architecture couples frontend and backend tightly:
one repo, one deploy, one Express process. As the system grows, here
are the considerations for separating them cleanly.

### Current Coupling Points

| Coupling | File | What it means |
|----------|------|---------------|
| Vite proxy | `vite.config.ts` | Dev-only workaround — production must use a real reverse proxy or CORS |
| Shared types | `src/types/index.ts` | TypeScript interfaces exist only in the frontend package |
| Single repo | `package.json` | Frontend and backend share one `npm install` |
| ID format | `server.js genId()` + frontend | Short random strings — no UUID contract |
| Session cookie | `middleware/auth.js` | `sameSite: 'strict'` on an httpOnly cookie assumes one origin. Splitting the deploy means either `sameSite: 'none'` plus CORS credentials, or moving to an `Authorization` header |

### Option A — Monorepo Split (Recommended First Step)

Keep one repo, separate the packages:

```
POS/
├── packages/
│   ├── frontend/         (React + Vite)
│   │   └── package.json
│   ├── backend/          (Express + pg)
│   │   └── package.json
│   └── shared/           (TypeScript types)
│       └── package.json  ← MenuItem, Order, Member interfaces
└── package.json          (workspace root)
```

**Benefits:**
- Shared TypeScript types become a contract between frontend and backend
- Independent `npm install` and deploy per package
- No circular dependencies
- Types stay in sync without duplication

**Steps to get there:**
1. Extract `src/types/index.ts` → `packages/shared/types.ts`
2. Update imports in both frontend and server
3. Configure npm workspaces in root `package.json`
4. Add `shared` as a dependency in both `frontend` and `backend`

### Option B — Separate Repositories

When the team grows or CI pipelines diverge:

```
shesha-pos-frontend/   (React SPA → deploy to CDN / Vercel)
shesha-pos-api/        (Express → deploy to Railway / Render)
shesha-pos-types/      (shared npm package, versioned)
```

**Additional requirements before this is viable:**

1. **CORS** — Add `cors` middleware to Express:
   ```js
   app.use(cors({ origin: process.env.FRONTEND_URL }))
   ```

2. **Auth transport** — sessions already work, but the cookie is
   `sameSite: 'strict'`, which a cross-origin frontend cannot send. Either
   relax it to `sameSite: 'none'; secure` and enable CORS with
   `credentials: true`, or switch `middleware/auth.js` to read an
   `Authorization: Bearer <token>` header and have the frontend hold the
   token in memory — not localStorage, which is readable by XSS.

3. **Environment config** — Frontend needs `VITE_API_URL` env var
   instead of the Vite proxy:
   ```ts
   // api.ts
   const BASE = import.meta.env.VITE_API_URL || '/api'
   ```

4. **Versioned API** — Prefix all routes with `/v1/` before publishing
   as a standalone API to avoid breaking changes:
   ```
   /api/v1/menu
   /api/v1/orders
   /api/v1/members
   ```

### Option C — BFF Pattern (Backend for Frontend)

If a mobile app or third-party integrations are added later, a
Backend-for-Frontend layer can sit between the React app and a
core API service:

```
React SPA
    │
    ▼
BFF (Express — cafe-specific logic, auth, aggregation)
    │
    ▼
Core API (pure REST — menu, orders, members CRUD)
    │
    ▼
PostgreSQL
```

The current `server.js` already plays the BFF role — it handles
business logic (discount calculation, member stat updates) on top
of raw DB operations. Separating "business logic" from "data access"
is the natural split line.

### Real-time Order Updates

**Implemented in 1.1 — see [§6](#6-live-updates).** The options below are kept
because they remain the decision points if the deployment shape changes.

**Option 1 — Polling (simplest):**
```ts
// ManageOrderPage.tsx
useEffect(() => {
  const interval = setInterval(async () => {
    const fresh = await api.fetchOrders()
    setOrders(fresh)           // or lift to App.tsx
  }, 15_000)                   // every 15 seconds
  return () => clearInterval(interval)
}, [])
```

**Option 2 — Server-Sent Events (medium complexity):**
```js
// server.js — new route
app.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream')
  // push on every order INSERT/UPDATE
})
```

**Option 3 — WebSocket (full duplex, highest complexity):**
Use `ws` or `socket.io`. Required if kitchen staff need
to push back "item 86'd" notifications to the cashier screen.

### Database Scalability Path

Current schema is appropriate for a single-cafe deployment.
For multi-location or SaaS scenarios:

```
Current:  single cafe_pos database
↓
Step 1:   add locations table + location_id FK on orders/menu_items
↓
Step 2:   Row-level security in PostgreSQL per location_id
↓
Step 3:   Schema-per-tenant (separate PostgreSQL schemas)
↓
Step 4:   Database-per-tenant (for full data isolation)
```

### Summary — Recommended Sequence

| Phase | Action | Unlocks |
|-------|--------|---------|
| ✅ done in 1.0 | CHECK constraints, NOT NULL, indexes | Data integrity |
| ✅ done in 1.0 | JWT session + per-route role gates | Security baseline |
| ✅ done in 1.0 | Server-side pricing and body validation | Trustworthy sales data |
| ✅ done in 1.1 | SSE change feed | Multi-device tills and a kitchen screen |
| ✅ done in 1.1 | Printable receipt | Paper receipts, reprints |
| ✅ done in 2.0 | Keyset pagination + Summary aggregated in SQL | Holds up past a few thousand orders |
| Next | Item variants (size, hot/iced, sweetness) | The largest remaining feature |
| Soon | Extract shared types to `packages/shared` | Type-safe API contract |
| Later | CORS config + `VITE_API_URL` env var | Deploy frontend separately |
| Later | Add `/v1/` route prefix | Stable public API |
| Future | Add `location_id` to support multi-site | SaaS/franchise expansion |

Full reasoning and effort estimates are in [ROADMAP.md](./ROADMAP.md).
