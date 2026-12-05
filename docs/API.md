# API Reference

> Shesha Cafe POS v2.0 · Express REST API · all routes prefixed `/api`

Every response is JSON. In development the browser talks to Vite on `:5173`,
which proxies `/api/*` to Express on `:3001`; in production a single Express
process serves both the API and the built React app, so the API is same-origin
either way.

---

## Table of Contents

1. [Authentication](#1-authentication)
2. [Roles and access](#2-roles-and-access)
3. [Error format](#3-error-format)
4. [Health](#4-health)
5. [Auth endpoints](#5-auth-endpoints)
6. [Menu endpoints](#6-menu-endpoints)
7. [Member endpoints](#7-member-endpoints)
8. [Order endpoints](#8-order-endpoints)
9. [Summary endpoint](#9-summary-endpoint)
10. [Live updates](#10-live-updates)
11. [Staff endpoints](#11-staff-endpoints)
12. [How order totals are calculated](#12-how-order-totals-are-calculated)

---

## 1. Authentication

Sign in with `POST /api/auth/login`. On success the server sets a `session`
cookie containing a signed JWT:

| Cookie attribute | Value |
|---|---|
| `httpOnly` | `true` — JavaScript cannot read it, so XSS cannot steal the session |
| `secure` | `true` when `NODE_ENV=production` (HTTPS only) |
| `sameSite` | `strict` |
| `maxAge` | 24 hours |

Browsers send the cookie automatically. A non-browser client must keep and
resend it — with `curl` use a cookie jar:

```bash
curl -c jar.txt -X POST http://localhost:3001/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"name":"Manager","pin":"1234"}'

curl -b jar.txt http://localhost:3001/api/orders
```

There is no bearer-token or API-key mode. Every route except `/api/health` and
`/api/auth/*` returns `401` without a valid session cookie.

---

## 2. Roles and access

Two roles exist: `cashier` and `manager`. The sidebar hides links a cashier may
not use, but that is only cosmetic — the table below is enforced on the server,
so calling a manager endpoint directly as a cashier returns `403`.

| Endpoint | Cashier | Manager |
|---|---|---|
| `GET /menu` | ✅ | ✅ |
| `POST`/`PUT`/`DELETE /menu` | ❌ | ✅ |
| `GET /members`, `GET /members/phone/:phone` | ✅ | ✅ |
| `POST /members` | ✅ | ✅ |
| `DELETE /members/:id` | ❌ | ✅ |
| `GET /orders`, `POST /orders`, `PUT /orders/:id/status` | ✅ | ✅ |
| `DELETE /orders/:id` | ❌ | ✅ |
| `GET`/`POST`/`PUT /staff` | ❌ | ✅ |

A cashier can take, advance, and cancel orders — the two actions that rewrite
history (deleting an order, deleting a member) and anything that changes prices
or accounts are manager-only.

---

## 3. Error format

| Status | Meaning | Body |
|---|---|---|
| `400` | The request body failed validation | `{ "error": "price must be at least 0", "field": "price" }` |
| `401` | No session cookie, or it has expired | `{ "error": "Not authenticated" }` |
| `403` | Signed in, but the role is not permitted | `{ "error": "This action requires manager access" }` |
| `404` | No record with that id | `{ "error": "Order not found" }` |
| `409` | A unique value is already taken | `{ "error": "That phone number is already registered to another member" }` |
| `429` | Five failed PIN attempts — account locked 15 minutes | `{ "error": "Account locked. Try again in 14 minutes." }` |
| `500` | Unexpected server fault | `{ "error": "Something went wrong. Please try again." }` |

`400` responses carry a `field` naming the offending input, so a form can put
the message next to the right box.

In production a `500` never includes the underlying exception text — the full
error, including the SQL, is written to the server log instead. Set
`NODE_ENV=development` to see it in the response while debugging.

---

## 4. Health

### `GET /api/health`

No authentication. Checks that the database is actually reachable, not just
that Node is running — point your host's health check or uptime monitor here.

```json
{ "status": "ok", "database": "connected", "version": "2.0.0", "liveClients": 2 }
```

`liveClients` is the number of devices currently subscribed to
[the live feed](#10-live-updates) — useful for confirming that a kitchen screen
is actually connected.

Returns `503` with `{ "status": "degraded", "database": "unreachable" }` when
the database cannot be queried.

---

## 5. Auth endpoints

### `GET /api/auth/staff`

Public. Names only — this populates the login dropdown before anyone has
signed in. PIN hashes are never returned by any endpoint.

```json
[ { "id": "k3n8ap1", "name": "Manager" }, { "id": "9fh2qx0", "name": "Nok" } ]
```

Inactive accounts are omitted.

### `POST /api/auth/login`

```json
{ "name": "Manager", "pin": "1234" }
```

**200** — sets the `session` cookie and returns the signed-in user:

```json
{ "id": "k3n8ap1", "name": "Manager", "role": "manager" }
```

**401** `Invalid name or PIN` — returned identically for an unknown name, an
inactive account, and a wrong PIN, so the login screen cannot be used to
discover which staff names exist.

**429** after 5 consecutive failures for one account; that account is locked
for 15 minutes. The counter is held in memory and resets if the server
restarts.

### `GET /api/auth/me`

Restores the session after a page reload. **200** returns the same user object
as login; **401** if there is no valid cookie.

### `POST /api/auth/logout`

Clears the cookie. Always **200** `{ "ok": true }`.

---

## 6. Menu endpoints

### `GET /api/menu`

Every signed-in user. Ordered by category then name.

```json
[
  {
    "id": "c1",
    "name": "Espresso",
    "category": "coffee",
    "price": 55,
    "description": "Rich single shot",
    "emoji": "☕",
    "available": true
  }
]
```

`price` is whole Thai Baht. `available: false` hides the item on the Order
screen without deleting it or touching past orders.

### `POST /api/menu` · manager

```json
{
  "name": "Yuzu Soda",
  "category": "smoothie",
  "price": 95,
  "description": "Citrus and sparkling water",
  "emoji": "🍋",
  "available": true
}
```

**201** returns the created item with its server-assigned `id`.

| Field | Rules |
|---|---|
| `name` | required, 1–100 characters |
| `category` | required, one of `coffee` `tea` `smoothie` `food` `bakery` |
| `price` | required, whole number, 0–1,000,000 |
| `description` | optional, up to 500 characters, defaults to `""` |
| `emoji` | optional, 1–10 characters, defaults to `☕` |
| `available` | optional boolean, defaults to `true` |

### `PUT /api/menu/:id` · manager

Same body and rules as `POST`. Replaces every field, so send the whole object.
**404** if the id does not exist.

Raising a price never alters a past order — `order_items` keeps its own
name/price snapshot. See [DATABASE.md](./DATABASE.md#4-order_items).

### `DELETE /api/menu/:id` · manager

**200** `{ "ok": true }`, or **404**. Past orders keep the deleted item's name
and price.

---

## 7. Member endpoints

### `GET /api/members`

Newest first.

```json
[
  {
    "id": "m4k2p8x",
    "name": "Ploy",
    "phone": "0812345678",
    "email": "ploy@example.com",
    "joinedAt": "2026-05-23T09:14:22.100Z",
    "totalSpent": 1840,
    "totalOrders": 12
  }
]
```

`totalSpent` and `totalOrders` count every order the member has placed except
cancelled ones — cancelling or deleting an order rolls its contribution back.

### `GET /api/members/phone/:phone`

Exact match on the stored digits. **404** `No member with that phone number`.

### `POST /api/members`

Cashiers may register members at the counter.

```json
{ "name": "Ploy", "phone": "081-234-5678", "email": "ploy@example.com" }
```

| Field | Rules |
|---|---|
| `name` | required, 1–100 characters |
| `phone` | required, 8–15 digits; spaces, dashes and brackets are stripped before storing, so `081-234-5678` and `0812345678` are the same member |
| `email` | optional, must look like an address |

**201** returns the created member. **409** if the phone is already registered.

### `DELETE /api/members/:id` · manager

**200** `{ "ok": true }`, or **404**. The member's past orders survive with
`memberId` set to `null`; the discount they received is already recorded on
each order.

---

## 8. Order endpoints

### `GET /api/orders`

One page of orders, newest first.

```
GET /api/orders                       first page, default limit
GET /api/orders?limit=100             first page, 100 rows
GET /api/orders?before=<cursor>       the page after that cursor
```

| Parameter | Rules |
|---|---|
| `limit` | optional, 1–200, defaults to 50 |
| `before` | optional cursor from a previous response's `nextCursor` |

```json
{
  "orders": [ … ],
  "nextCursor": "2026-12-05T08:20:46.376Z|1d9gfnc"
}
```

`nextCursor` is `null` when there is nothing older — the server reads one row
beyond the page to know that, rather than inferring it from a full page, so a
client never offers a "load more" that returns nothing.

**The first page also contains every still-open order**, however old, in
addition to the newest `limit` rows. An order left at `preparing` since
yesterday must not drop off the board because newer ones pushed it out of the
window — the board would show it as served when nobody has touched it. Those
folded-in rows do not advance the cursor, so a first page can return more than
`limit` orders. Deduplicate by id when appending later pages.

The cursor is keyset, not an offset: `<created_at ISO>|<order id>`. Offset
paging would skip or repeat rows as new orders arrive at the head of the list,
which on a till is constant. The id is part of the key because two orders can
share a `created_at` to the microsecond. Treat the cursor as opaque.

Each order looks like this:

```json
  {
    "id": "o7b3k1m",
    "orderNumber": 142,
    "status": "completed",
    "tableNumber": 4,
    "customerName": "Ploy",
    "createdAt": "2026-12-05T02:14:22.100Z",
    "completedAt": "2026-12-05T02:21:03.880Z",
    "subtotal": 170,
    "discount": 0,
    "memberDiscount": 17,
    "tax": 11,
    "total": 164,
    "paymentMethod": "qr",
    "memberId": "m4k2p8x",
    "items": [
      {
        "menuItem": {
          "id": "c3", "name": "Latte", "price": 85,
          "emoji": "🥛", "category": "coffee",
          "description": "", "available": true
        },
        "quantity": 2,
        "note": "extra hot"
      }
    ]
  }
```

The `menuItem` inside `items` is the snapshot taken when the order was placed,
not the current menu row — `description` and `available` are placeholders there.

### `POST /api/orders`

**The request says what was ordered, never what it costs.** Prices come from
`menu_items`, and `subtotal`, `memberDiscount`, `tax` and `total` are computed
on the server. Amounts sent by a client are ignored, as are item names and
prices — the line-item snapshot is written from the database row.

```json
{
  "items": [
    { "menuItem": { "id": "c3" }, "quantity": 2, "note": "extra hot" }
  ],
  "tableNumber": 4,
  "customerName": "Ploy",
  "discount": 0,
  "paymentMethod": "qr",
  "memberId": "m4k2p8x"
}
```

| Field | Rules |
|---|---|
| `items` | required, 1–100 entries |
| `items[].menuItem.id` | required, must exist in `menu_items` and be available |
| `items[].quantity` | required, whole number 1–999 |
| `items[].note` | optional, up to 200 characters |
| `tableNumber` | optional, whole number 1–999; omit for takeaway |
| `customerName` | optional, up to 100 characters |
| `discount` | optional manual discount in baht, defaults to `0`; clamped so the bill cannot go below zero |
| `paymentMethod` | required, one of `cash` `card` `qr` |
| `memberId` | optional; must be an existing member, and grants the 10% discount |

**201** returns the saved order in the shape above.

**400** cases worth handling in a UI:

| Body | When |
|---|---|
| `These items are no longer on the menu: c9. Reload the menu and try again.` | the cashier's menu is stale |
| `Not currently available: Latte` | the item was switched off mid-order |
| `Member not found` | `memberId` does not exist |

Order creation is one transaction: the order row, its line items, and the
member's running totals all commit together or not at all.

### `PUT /api/orders/:id/status`

```json
{ "status": "preparing" }
```

`status` must be one of `pending` `preparing` `ready` `completed` `cancelled`.
The normal progression is `pending → preparing → ready → completed`, and an
order can be cancelled from any stage — the API accepts any transition, so the
screens decide which buttons to show.

```json
{ "ok": true, "status": "preparing", "completedAt": null }
```

`completedAt` is stamped the first time an order reaches `completed` and
cleared if it is moved back out of that state. Moving an order into or out of
`cancelled` adjusts the member's lifetime totals accordingly.

### `DELETE /api/orders/:id` · manager

Removes the order and, by cascade, its line items. If the order counted toward
a member's totals, they are rolled back first. **200** `{ "ok": true }`, or
**404**.

---

## 9. Summary endpoint

### `GET /api/summary?period=today|week|all` · manager

Returns the Sales Summary screen's figures, already aggregated. `period`
defaults to `today`.

The Summary screen used to derive all of this in the browser from every order
ever placed, which meant downloading the entire order history to render one
screen. These are eight SQL aggregates instead.

```json
{
  "period": "today",
  "timezone": "Asia/Bangkok",
  "revenue": 12480,
  "ordersCompleted": 42,
  "avgOrderValue": 297,
  "itemsSold": 128,
  "taxCollected": 816,
  "activeOrders": 3,
  "cancelledOrders": 1,
  "revenueByHour": [ { "hour": 7, "revenue": 0 }, { "hour": 8, "revenue": 940 } ],
  "paymentBreakdown": [ { "method": "cash", "orders": 20, "revenue": 5200 } ],
  "topItems": [ { "name": "Latte", "emoji": "🥛", "quantity": 24, "revenue": 2040 } ],
  "revenueByCategory": [ { "category": "coffee", "revenue": 5000 } ],
  "recentCompleted": [
    {
      "id": "o7b3k1m", "orderNumber": 142,
      "createdAt": "2026-12-05T02:14:22.100Z",
      "completedAt": "2026-12-05T02:21:03.880Z",
      "customerName": "Ploy", "tableNumber": 4,
      "total": 164, "paymentMethod": "qr"
    }
  ]
}
```

#### What counts

Every money figure counts **completed orders only** — an order still being made
is not revenue. The two exceptions are `activeOrders` and `cancelledOrders`,
which exist precisely to report what is not completed.

`revenueByHour` is a dense series across opening hours (07:00–20:00), so a chart
does not have to invent the gaps. Sales outside those hours are not represented.

`topItems` and `revenueByCategory` use line revenue — `item_price × quantity`
from the order-line snapshot, before order-level discounts. That is the same
basis the screen used when it computed these in the browser, so the numbers did
not shift when the work moved to SQL.

`topItems` groups by the snapshot **name**, not `menu_item_id`. An item deleted
from the menu leaves a dangling id, and a report that splits "Latte" into two
rows because the item was recreated is not what anyone wants to read.

#### Timezone

`period` boundaries and the hourly buckets are evaluated in the server's
`REPORT_TIMEZONE` (default `Asia/Bangkok`), echoed back as `timezone`.

This has to be a server setting. A Neon instance runs in UTC, so a `today` built
on UTC midnight would push a whole evening of trade into the next day; and if
each browser used its own zone, two devices would disagree about the day's
takings depending on who opened the screen.

---

## 10. Live updates

### `GET /api/events`

A [Server-Sent Events](https://developer.mozilla.org/docs/Web/API/Server-sent_events)
stream. Requires a session like any other endpoint — an unauthenticated request
gets `401` rather than a stream.

Every change made through the API is broadcast to all connected devices, so a
second till or a kitchen screen updates without a refresh.

```js
const events = new EventSource('/api/events')
events.addEventListener('order:created', e => {
  const order = JSON.parse(e.data)
  // merge into local state
})
```

```bash
# From a terminal
curl -N -b jar.txt http://localhost:3001/api/events
```

#### Events

| Event | Payload | Emitted when |
|---|---|---|
| `connected` | `{ at }` ISO timestamp | immediately on subscribing |
| `order:created` | the full order, same shape as `POST /api/orders` returns | an order is placed |
| `order:status` | `{ id, status, completedAt }` | an order is advanced or cancelled |
| `order:deleted` | `{ id }` | an order is deleted |
| `menu:changed` | the full menu item | an item is created or updated, including an availability toggle |
| `menu:deleted` | `{ id }` | a menu item is deleted |
| `member:created` | the full member | a member registers |
| `member:updated` | the full member | a member's lifetime totals change |
| `member:deleted` | `{ id }` | a member is deleted |

**Payloads carry the change itself, not a "something changed" ping.** A busy
counter with three devices would otherwise re-download the entire order history
on every status tap. Handlers merge the payload directly.

#### Things a client must handle

**Your own changes come back to you.** The device that placed the order receives
`order:created` for it too. Guard on the id rather than appending blindly:

```js
setOrders(prev => prev.some(o => o.id === order.id) ? prev : [order, ...prev])
```

**Reconnection loses the gap.** `EventSource` reconnects automatically after a
dropped connection but cannot replay what it missed. A second `connected` event
therefore means "you have a hole" — reload the data once. The reference client
does this in `src/hooks/useServerEvents.ts`.

**Writes made outside the API are not broadcast.** Editing rows in the Neon SQL
editor changes the database without emitting anything; connected devices will
not notice until they reload.

#### Operational notes

- A `: ping` comment is sent every 25 seconds. `EventSource` ignores comments;
  it exists so proxies and load balancers do not reap an idle connection.
- The response sets `X-Accel-Buffering: no`, which stops nginx-style proxies
  from holding events back until a buffer fills.
- Subscribers are a `Set` of open responses in one Express process. **This does
  not survive horizontal scaling** — a client connected to instance A would
  never hear a write that landed on instance B. Postgres `LISTEN`/`NOTIFY` is
  the natural fix, since the database is already shared.
- Streams are closed explicitly during graceful shutdown; without that,
  `server.close()` would wait forever for responses that never end.
- An open stream keeps a Render free-tier instance awake, which is convenient
  during opening hours but means the instance is no longer idling for free.

---

## 11. Staff endpoints

Manager-only. `pin_hash` is never returned.

### `GET /api/staff`

```json
[
  {
    "id": "k3n8ap1",
    "name": "Manager",
    "role": "manager",
    "active": true,
    "createdAt": "2026-05-23T08:00:00.000Z"
  }
]
```

### `POST /api/staff`

```json
{ "name": "Nok", "role": "cashier", "pin": "4821" }
```

| Field | Rules |
|---|---|
| `name` | required, 1–100 characters, unique across all staff |
| `role` | required, `cashier` or `manager` |
| `pin` | required, 4–12 digits |

**201** returns the created account. **409** if the name is taken.

### `PUT /api/staff/:id`

Partial update — send only the fields you want to change. Omitted fields are
left alone; sending none returns **400** `Nothing to update`.

```json
{ "active": false }
```

```json
{ "pin": "9087" }
```

Two safeguards exist so a cafe cannot lock itself out of the manager screens:

| Response | When |
|---|---|
| **400** `You cannot deactivate or demote your own account` | the target is the signed-in manager |
| **400** `This is the last active manager account — promote another manager first` | the change would leave zero active managers |

There is no `DELETE /staff`. Deactivating blocks login while keeping the
account's history intact, which is what an audit of past shifts needs.

---

## 12. How order totals are calculated

Implemented once in `server/lib/pricing.js` and covered by
`server/lib/pricing.test.js` (`npm test`). The browser runs the same formula
from `src/constants.ts` purely to show a live total as the cart is built.

```
subtotal       = Σ (menu_items.price × quantity)
memberDiscount = member attached ? round(subtotal × 0.10) : 0
discount       = clamp(round(requested), 0, subtotal − memberDiscount)
tax            = round((subtotal − memberDiscount − discount) × 0.07)
total          = subtotal − memberDiscount − discount + tax
```

All amounts are whole Thai Baht — there are no fractional satang anywhere in
the system, so the arithmetic is exact with no floating-point drift.

To change the VAT or member-discount rate, edit the two constants at the top of
`server/lib/pricing.js` and the matching pair in `src/constants.ts`. Past
orders keep the rates that applied when they were placed, because the resulting
amounts are stored on the order row rather than recomputed.
