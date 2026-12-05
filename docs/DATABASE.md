---
title: Shesha Cafe POS — Database Reference
created: 2026-05-23
status: Live schema as of v1.0
source: server/db.js — CREATE_TABLES, MIGRATE, CONSTRAINTS
---

# Database Reference

PostgreSQL 16 · Database `cafe_pos` · 5 tables, 1 sequence, 9 CHECK constraints, 5 indexes

---

## Schema Diagram

```
staff                               (no FK to the tables below — a session is
  id (PK)                            authenticated per request via JWT, and
  name (UNIQUE)                      orders are not attributed to a cashier)
  pin_hash
  role
  active

menu_items                          members
  id (PK)                             id (PK)
  category VARCHAR(20)                name
  name                                phone (UNIQUE)
  price                               email
  description                         joined_at
  emoji                               total_spent     ◄── denormalized counter
  available                           total_orders    ◄── denormalized counter
    │
    │  (menu_item_id — string ref, no FK in live schema)
    ▼
order_items ◄──── orders
  id (PK)           id (PK)
  order_id ─────────┘  order_number (from sequence)
  menu_item_id         member_id ────────────────────► members
  item_name (snapshot) status
  item_price (snap.)   table_number
  item_emoji (snap.)   customer_name
  item_category (snap) discount
  quantity             member_discount
  note                 tax
                       total
                       payment_method
                       created_at
                       completed_at

order_number_seq → orders.order_number (auto-increment)
```

---

## Sequence

### `order_number_seq`

| Property | Value |
|----------|-------|
| Type | PostgreSQL sequence |
| Start | 1 |
| Increment | 1 |
| Purpose | Generates sequential, human-readable order numbers |

**Business purpose:** Every order gets a short sequential number (e.g., `#42`) that staff can call out to customers. This is separate from the primary key `id` (a random 7-char string) because sequential numbering resets expectations (staff expect #43 after #42), while random IDs serve only as database keys and are never shown in the UI.

---

## Tables

### 1. `menu_items`

Catalog of all drinks and food available for sale.

```sql
CREATE TABLE menu_items (
  id          VARCHAR(20) PRIMARY KEY,   -- random 7-char string, e.g. 'c1', 'abc1234'
  name        VARCHAR(100) NOT NULL,
  category    VARCHAR(20)  NOT NULL,     -- 'coffee' | 'tea' | 'smoothie' | 'food' | 'bakery'
  price       INTEGER      NOT NULL,     -- Thai Baht, whole number only (฿55, ฿85, etc.)
  description TEXT         DEFAULT '',
  emoji       VARCHAR(10)  DEFAULT '☕',
  available   BOOLEAN      DEFAULT TRUE
);
```

#### Column Reference

| Column | Type | Nullable | Default | Business Meaning |
|--------|------|----------|---------|-----------------|
| `id` | VARCHAR(20) | No | — | Primary key. Seeded items use short codes (`c1`–`c8`, `t1`–`t4`, etc.). New items get a 7-char random string. |
| `name` | VARCHAR(100) | No | — | Display name on the Order page menu grid. |
| `category` | VARCHAR(20) | No | — | Groups items into filter chips. One of: `coffee`, `tea`, `smoothie`, `food`, `bakery`. Stored as a plain string — no FK to a categories table in the live schema. |
| `price` | INTEGER | No | — | Selling price in Thai Baht (฿). Stored as an integer because Thai Baht has no sub-unit used in cafe pricing. |
| `description` | TEXT | No | `''` | Short description shown on the menu card. Optional. |
| `emoji` | VARCHAR(10) | No | `'☕'` | Single emoji displayed on menu card. Allows visual scanning without images. |
| `available` | BOOLEAN | No | `TRUE` | When `FALSE`, item is hidden on the Order page but not deleted. Toggled by staff via Menu Management. |

#### Seeded Data

26 items from `server/lib/seed-menu.js` are inserted automatically on first
run if the table is empty. Replace that file with your own catalogue before the
first deploy; once the table has any row it is never read again.

| Category | Items | Price range |
|---|---|---|
| Coffee | Espresso, Americano, Latte, Cappuccino, Flat White, Cold Brew, Matcha Latte, Mocha | ฿55 – ฿95 |
| Tea | Thai Milk Tea, Chamomile, Earl Grey, Green Tea | ฿60 – ฿75 |
| Smoothie | Mango, Berry Blast, Green Detox, Banana Oat | ฿90 – ฿110 |
| Food | Avocado Toast, Club Sandwich, Caesar Salad, Egg Benedict, Granola Bowl | ฿130 – ฿185 |
| Bakery | Croissant, Blueberry Muffin, Banana Bread, Cinnamon Roll, Lemon Tart | ฿65 – ฿90 |

#### Key Behaviours

- **Availability toggle** is instant and reversible — it only sets `available = FALSE`, never deletes. This means the item reappears in the Order page immediately when toggled back on.
- **Delete** (Menu Management, manager only) issues a hard `DELETE FROM menu_items`. `order_items.menu_item_id` is a loose string reference with no FK, so existing rows keep the now-dangling id — harmless, because the `item_name` / `item_price` snapshot columns preserve everything needed to display or reprint the order.
- **Edit** (PUT `/api/menu/:id`) updates in place. Any future orders will use the new price; past `order_items` snapshots are unaffected.

---

### 2. `members`

Registered loyalty program members who receive a 10% discount on every order.

```sql
CREATE TABLE members (
  id           VARCHAR(20) PRIMARY KEY,
  name         VARCHAR(100) NOT NULL,
  phone        VARCHAR(20)  UNIQUE NOT NULL,
  email        VARCHAR(100),
  joined_at    TIMESTAMPTZ  DEFAULT NOW(),
  total_spent  INTEGER      DEFAULT 0,
  total_orders INTEGER      DEFAULT 0
);
```

#### Column Reference

| Column | Type | Nullable | Default | Business Meaning |
|--------|------|----------|---------|-----------------|
| `id` | VARCHAR(20) | No | — | Primary key (7-char random string). |
| `name` | VARCHAR(100) | No | — | Member's full name. Displayed on the Membership page card. |
| `phone` | VARCHAR(20) | No | — | Mobile phone number. **Must be unique** — used as the lookup key when a cashier searches for a member during order placement. |
| `email` | VARCHAR(100) | Yes | NULL | Optional contact email. Not used for any automated communication in the current version. |
| `joined_at` | TIMESTAMPTZ | No | `NOW()` | Timestamp when the member registered. Displayed as "Member since" on the card. |
| `total_spent` | INTEGER | No | `0` | Denormalized running total of ฿ spent. Incremented when an order is placed and decremented when it is cancelled or deleted, inside the same transaction. |
| `total_orders` | INTEGER | No | `0` | Denormalized count of the member's orders, excluding cancelled ones. Maintained alongside `total_spent`. |

#### Key Behaviours

- **Phone uniqueness** is enforced at the DB level (`UNIQUE NOT NULL`); `MembershipPage.tsx` also pre-checks against loaded state so the common case fails fast, and `server/lib/validate.js` strips spaces, dashes and brackets first, so `081-234-5678` and `0812345678` are the same member.
- **Discount application** — at order time `POST /api/orders` verifies `member_id` exists, then applies a flat 10% (`MEMBER_DISCOUNT_RATE` in `server/lib/pricing.js`). The rate is not stored per member; a `discount_rate` column would be the additive way to add tiers.
- **Deletion** — `DELETE FROM members WHERE id = $1`. The `orders.member_id` FK uses `ON DELETE SET NULL`, so all past orders of the deleted member remain intact but lose the member reference.
- **Stats are symmetric** — `total_spent` and `total_orders` are incremented inside the order-creation transaction and decremented inside the transaction that cancels or deletes an order. Moving an order back out of `cancelled` re-applies them. The arithmetic is floored at zero via `GREATEST(0, …)`, so a legacy row cannot drive a total negative. See `adjustMemberStats()` in `server/routes/orders.js`.

---

### 3. `orders`

One row per customer transaction. Stores the financial totals, status, and links to the member and line items.

```sql
CREATE TABLE orders (
  id              VARCHAR(20) PRIMARY KEY,
  order_number    INTEGER     DEFAULT nextval('order_number_seq'),
  status          VARCHAR(20) NOT NULL DEFAULT 'pending',
  table_number    INTEGER,
  customer_name   VARCHAR(100),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at    TIMESTAMPTZ,
  subtotal        INTEGER     NOT NULL DEFAULT 0,
  total           INTEGER     NOT NULL,
  discount        INTEGER     NOT NULL DEFAULT 0,
  member_discount INTEGER     NOT NULL DEFAULT 0,
  tax             INTEGER     NOT NULL DEFAULT 0,
  payment_method  VARCHAR(10),
  member_id       VARCHAR(20) REFERENCES members(id) ON DELETE SET NULL,

  CONSTRAINT orders_status_check         CHECK (status IN ('pending','preparing','ready','completed','cancelled')),
  CONSTRAINT orders_payment_method_check CHECK (payment_method IS NULL OR payment_method IN ('cash','card','qr')),
  CONSTRAINT orders_amounts_check        CHECK (subtotal >= 0 AND total >= 0 AND discount >= 0
                                                AND member_discount >= 0 AND tax >= 0)
);
```

#### Column Reference

| Column | Type | Nullable | Default | Business Meaning |
|--------|------|----------|---------|-----------------|
| `id` | VARCHAR(20) | No | — | Primary key (7-char random string). |
| `order_number` | INTEGER | No | `nextval(seq)` | Sequential display number shown to staff (`#1`, `#2`, …). Never reused. Human-readable alternative to the random `id`. |
| `status` | VARCHAR(20) | No | `'pending'` | Current kitchen/cashier status. Constrained to `pending`, `preparing`, `ready`, `completed`, `cancelled` — any other string is rejected by the database. |
| `table_number` | INTEGER | Yes | NULL | Dine-in table number. `NULL` indicates a takeaway or counter order. |
| `customer_name` | VARCHAR(100) | Yes | NULL | Optional customer name for display on the kitchen board. |
| `created_at` | TIMESTAMPTZ | No | `NOW()` | When the order was placed. Used for Sales Summary date filters (today / last 7 days). |
| `completed_at` | TIMESTAMPTZ | Yes | NULL | Stamped by `PUT /api/orders/:id/status` the first time the order reaches `completed`, and cleared if it is moved back out of that state. |
| `subtotal` | INTEGER | No | `0` | Sum of `item_price × quantity` across the order's line items, before any discount or tax. Written by the server at order time so a receipt can be reproduced without re-deriving it. |
| `total` | INTEGER | No | — | Final charged amount in ฿ after all discounts and tax. `total = (subtotal - discount - member_discount) + tax`. |
| `discount` | INTEGER | No | `0` | Cashier-applied manual extra discount in ฿. |
| `member_discount` | INTEGER | No | `0` | Discount earned by member loyalty (10% of subtotal before manual discount). Stored separately so receipts can show each line of savings. |
| `tax` | INTEGER | No | `0` | 7% VAT calculated on the discounted subtotal. Stored as a snapshot at order time. |
| `payment_method` | VARCHAR(10) | Yes | NULL | How the order was paid — constrained to `cash`, `card`, or `qr`. Nullable only so legacy rows remain valid; the API requires it on every new order. |
| `member_id` | VARCHAR(20) | Yes | NULL | FK → `members.id`. `NULL` for guest orders. Set to `NULL` on member deletion (history preserved). |

#### Status State Machine

```
         ┌──────────┐
  start ─►  pending  ├──────────────────────────────┐
         └────┬─────┘                               │
              │ staff advances                      │ cancel (any stage)
              ▼                                     ▼
         ┌───────────┐                        ┌──────────┐
         │ preparing  ├───────────────────────►          │
         └────┬──────┘                        │cancelled │
              │                               │          │
              ▼                               └──────────┘
         ┌─────────┐
         │  ready  ├───────────────────────────────┐
         └────┬────┘                               │ cancel
              │                                    ▼
              ▼                              ┌──────────┐
         ┌───────────┐                       │cancelled │
         │ completed │                       └──────────┘
         └───────────┘
```

#### Financial Calculation

```
subtotal        = Σ (menu_items.price × quantity)   priced from the DB, not the request
member_discount = subtotal × 0.10                   (if member_id present)
discount        = clamp(requested, 0, subtotal - member_discount)
discounted      = subtotal - member_discount - discount
tax             = ROUND(discounted × 0.07)
total           = discounted + tax
```

**Every one of these figures is computed on the server**, in
`server/lib/pricing.js`, from prices read out of `menu_items` inside the
order-creation transaction. Amounts present in the request body are ignored —
see [API.md § 10](./API.md#10-how-order-totals-are-calculated). The browser
runs the same formula from `src/constants.ts` only to show a live total while
the cart is being built.

All five amounts are stored on the row, so changing the VAT or member rate
later never retroactively alters a past order.

---

### 4. `order_items`

One row per item in an order. Stores a **point-in-time snapshot** of the menu item's name and price at the moment the order was placed.

```sql
CREATE TABLE order_items (
  id            SERIAL       PRIMARY KEY,
  order_id      VARCHAR(20)  NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  menu_item_id  VARCHAR(20),            -- plain string, no FK in live schema
  item_name     VARCHAR(100) NOT NULL,  -- snapshot
  item_price    INTEGER      NOT NULL,  -- snapshot
  item_emoji    VARCHAR(10)  DEFAULT '',
  item_category VARCHAR(20)  DEFAULT '',
  quantity      INTEGER      NOT NULL DEFAULT 1,
  note          TEXT         DEFAULT ''
);
```

#### Column Reference

| Column | Type | Nullable | Default | Business Meaning |
|--------|------|----------|---------|-----------------|
| `id` | SERIAL | No | auto | Auto-incremented integer PK. Line items have no independent business identity beyond their parent order. |
| `order_id` | VARCHAR(20) | No | — | FK → `orders.id` with `ON DELETE CASCADE`. When an order is deleted, all its line items are deleted automatically. |
| `menu_item_id` | VARCHAR(20) | Yes | NULL | Soft reference to `menu_items.id`. Not a foreign key in the live schema — no referential integrity enforced. Set to `NULL` if the menu item is deleted after the order was placed. |
| `item_name` | VARCHAR(100) | No | — | **Snapshot** of `menu_items.name` at order time. Frozen — never changes even if the menu item is later renamed or deleted. |
| `item_price` | INTEGER | No | — | **Snapshot** of `menu_items.price` at order time. Preserves historical receipt accuracy. |
| `item_emoji` | VARCHAR(10) | No | `''` | **Snapshot** of the item emoji at order time. Used to render line items in the order detail card. |
| `item_category` | VARCHAR(20) | No | `''` | **Snapshot** of the item category. Enables category-level reporting on historical orders even if the item is recategorized. |
| `quantity` | INTEGER | No | `1` | Number of units ordered. Always ≥ 1. |
| `note` | TEXT | No | `''` | Per-item customisation note entered by the cashier (e.g., "no sugar", "extra hot"). |

#### Why Snapshots Matter

```
Day 1: Latte priced at ฿85, order #10 placed — order_items.item_price = 85
Day 5: Staff raises Latte price to ฿95 (PUT /api/menu/c3)
       → menu_items.price = 95
       → order #10 order_items.item_price still = 85  ✓ correct receipt
```

Without the snapshot, retroactively changing a menu item's price would alter all historical order totals and corrupt the Sales Summary.

---

### 5. `staff`

Login accounts. One row per person who signs in; there is no separate user or
role table.

```sql
CREATE TABLE staff (
  id         VARCHAR(20) PRIMARY KEY,
  name       VARCHAR(100) NOT NULL UNIQUE,
  pin_hash   VARCHAR(100) NOT NULL,
  role       VARCHAR(10)  NOT NULL DEFAULT 'cashier',
  active     BOOLEAN      NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ  DEFAULT NOW(),

  CONSTRAINT staff_role_check CHECK (role IN ('cashier','manager'))
);
```

#### Column Reference

| Column | Type | Nullable | Default | Business Meaning |
|--------|------|----------|---------|-----------------|
| `id` | VARCHAR(20) | No | — | Primary key (7-char random string). Carried in the session JWT. |
| `name` | VARCHAR(100) | No | — | Display name, and the login identifier. **Unique** — staff pick their name from a dropdown rather than typing a username, so two people cannot share one. |
| `pin_hash` | VARCHAR(100) | No | — | bcrypt hash of the PIN, cost factor 10. The plaintext PIN is never stored, and this column is excluded from every API response. |
| `role` | VARCHAR(10) | No | `'cashier'` | `cashier` or `manager`. Determines which screens render and which endpoints the server will accept — see [API.md § 2](./API.md#2-roles-and-access). |
| `active` | BOOLEAN | No | `TRUE` | `FALSE` blocks login and hides the name from the login dropdown, while keeping the account's history. There is no `DELETE /api/staff` — deactivating is the intended way to offboard someone. |
| `created_at` | TIMESTAMPTZ | No | `NOW()` | When the account was created. |

#### Key Behaviours

- **Seeded once.** If the table is empty at startup, one `manager` account
  named `Manager` is created with PIN `1234` (override with the
  `SEED_MANAGER_PIN` environment variable). Change it immediately after the
  first deploy.
- **Authentication** — `POST /api/auth/login` compares the submitted PIN with
  `pin_hash` using `bcrypt.compare()`. On success a JWT carrying
  `{ id, name, role }` is signed with `JWT_SECRET` and set as an httpOnly
  cookie for 24 hours. The role in that token is what every subsequent
  authorisation check reads.
- **Lockout** — five consecutive failures lock that account for 15 minutes. The
  counter lives in the Express process, not this table, so a restart clears it.
- **Lockout protection** — the API refuses to deactivate or demote the
  requesting manager's own account, and refuses any change that would leave
  zero active managers. Without these, one click could lock a cafe out of the
  Menu, Summary, and Settings screens entirely.
- **No orders attribution.** `orders` has no `staff_id` — the system records
  what was sold, not who rang it up. Adding per-cashier reporting means a new
  nullable `orders.staff_id` column populated from `req.user.id`.

---

## Relationships

| Relationship | Type | FK Column | On Delete | Business Rule |
|---|---|---|---|---|
| `orders` → `members` | Many-to-one | `orders.member_id` | SET NULL | A member can have many orders. If the member is deleted, orders survive with `member_id = NULL`. The discount earned at order time is already recorded in `orders.member_discount`. |
| `order_items` → `orders` | Many-to-one | `order_items.order_id` | CASCADE | An order has 1–N line items. Deleting an order deletes all its items — there is no purpose for orphaned line items. |
| `order_items` → `menu_items` | Many-to-one | `order_items.menu_item_id` | *(no FK in live schema)* | A line item originates from a menu item, but the link is informational only. The snapshot columns preserve all display data, so no FK is enforced. Adding one with `ON DELETE SET NULL` is a one-line change — see [ROADMAP.md](./ROADMAP.md#constraints-in-force). |

---

## Design Decisions

### Prices as Integers

All monetary values (`price`, `total`, `discount`, `member_discount`, `tax`, `item_price`) are stored as `INTEGER` representing Thai Baht. Thai Baht has no sub-unit used in cafe pricing, so integer arithmetic produces exact results with no floating-point rounding error. All calculations (tax, discounts) use `Math.round()` or `ROUND()` to produce whole-baht results.

### Snapshot Pattern on `order_items`

The four snapshot columns (`item_name`, `item_price`, `item_emoji`, `item_category`) are written once at INSERT time and never updated. This decouples historical order records from live menu state. The trade-off is slight data duplication per row (~130 bytes extra), which is negligible at cafe scale.

### Denormalized Member Stats

`members.total_spent` and `members.total_orders` are running totals, maintained inside the same transaction that creates, cancels, or deletes an order. Keeping them denormalised avoids a JOIN on every Membership page load; keeping the updates symmetric — `adjustMemberStats()` in `server/routes/orders.js` adds on creation and subtracts on cancel or delete — is what stops them drifting.

The alternative, recomputing from a live JOIN on every read, would be self-correcting but costs a scan of `orders` per page load. If you ever suspect a legacy row has drifted, this query recomputes the truth:

```sql
UPDATE members m SET
  total_orders = COALESCE(agg.n, 0),
  total_spent  = COALESCE(agg.sum, 0)
FROM (
  SELECT member_id, COUNT(*) AS n, SUM(total) AS sum
    FROM orders
   WHERE member_id IS NOT NULL AND status <> 'cancelled'
   GROUP BY member_id
) agg
WHERE m.id = agg.member_id;
```

### Random String IDs

Primary keys are generated as 7-character base-36 random strings by `genId()` in `server/db.js` — roughly 78 billion combinations, with no retry on collision. At a few hundred rows a day the probability is immaterial. `gen_random_uuid()` is the correct answer if this ever becomes multi-tenant; see [ROADMAP.md](./ROADMAP.md#deliberate-limitations).

### `order_number` as Separate Display Key

The `id` (random string) is the database key used in API URLs and foreign keys. The `order_number` (sequential integer from `order_number_seq`) is the display key shown to staff and called out to customers. Separating them means the human-visible number is always predictable and sequential, while the URL-safe key avoids enumeration.

---

## Constraints in Force

All of these are applied idempotently by `server/db.js` on every startup, so an
existing database is brought up to date simply by deploying.

### CHECK constraints

| Table | Constraint | Rule |
|---|---|---|
| `orders` | `orders_status_check` | `status` ∈ pending, preparing, ready, completed, cancelled |
| `orders` | `orders_payment_method_check` | `payment_method` is NULL or ∈ cash, card, qr |
| `orders` | `orders_amounts_check` | `subtotal`, `total`, `discount`, `member_discount`, `tax` all ≥ 0 |
| `order_items` | `order_items_quantity_check` | `quantity` ≥ 1 |
| `order_items` | `order_items_price_check` | `item_price` ≥ 0 |
| `menu_items` | `menu_items_price_check` | `price` ≥ 0 |
| `menu_items` | `menu_items_category_check` | `category` ∈ coffee, tea, smoothie, food, bakery |
| `members` | `members_totals_check` | `total_spent`, `total_orders` ≥ 0 |
| `staff` | `staff_role_check` | `role` ∈ cashier, manager |

A constraint that cannot be added because pre-existing rows violate it logs a
`WARNING` and is skipped rather than aborting startup — an upgrade never leaves
a cafe unable to open. Check the startup log for `Skipped constraint` if you
are upgrading a database with historical data.

### NOT NULL

`orders.status`, `orders.created_at`, `orders.discount`,
`orders.member_discount`, `orders.tax`, `orders.subtotal`,
`members.total_spent`, `members.total_orders`, `menu_items.available` and
`staff.active` are all `NOT NULL`. Rows created before v1.0 were backfilled
with their column defaults during migration.

### Indexes

| Index | Column(s) | Serves |
|---|---|---|
| `idx_orders_created_at` | `orders (created_at DESC)` | the orders board's `ORDER BY`, Summary date filters |
| `idx_orders_status` | `orders (status)` | Active / Completed tab filtering |
| `idx_orders_member_id` | `orders (member_id)` | member order history |
| `idx_order_items_order` | `order_items (order_id)` | loading an order's line items |
| `idx_menu_items_category` | `menu_items (category)` | category chips on the Order page |

`members.phone` and `staff.name` are already indexed by their UNIQUE
constraints.

### Remaining gaps

| Gap | Impact | Why it is still open |
|-----|--------|----------------------|
| No FK on `order_items.menu_item_id` | A deleted menu item leaves a dangling id | Harmless by design — the snapshot columns carry everything the UI and receipts need. Adding the FK with `ON DELETE SET NULL` is a one-line change if you want the integrity guarantee. |
| `orders.order_number` is nullable | An explicit `NULL` insert would bypass the sequence | Only reachable by writing SQL directly; the API never sets it. |
| No pagination on `GET /api/orders` | Every order ever placed is sent on each load | Comfortable for months at cafe volume; see [ROADMAP.md](./ROADMAP.md#3-order-pagination). |
| No soft deletes | Deleting a menu item or member is permanent | Order history survives regardless, via the snapshot columns and `ON DELETE SET NULL`. |

---

## How Schema Changes Are Applied

There is no migration CLI and no `migrations/` directory. `server/db.js` holds
three blocks that run, in order, on **every** server startup:

| Block | Contents | Requirement |
|---|---|---|
| `CREATE_TABLES` | `CREATE TABLE IF NOT EXISTS` for all five tables and the sequence | Describes the schema as it should look on a fresh database |
| `MIGRATE` | `ADD COLUMN IF NOT EXISTS`, data backfills, `SET NOT NULL`, `CREATE INDEX IF NOT EXISTS` | Brings a database built by an older version up to the current shape |
| `CONSTRAINTS` | CHECK constraints, each guarded by a `pg_constraint` lookup | Postgres has no `ADD CONSTRAINT IF NOT EXISTS` |

**Every statement must be safe to run repeatedly**, and safe to run against a
database that `CREATE_TABLES` has only just built. To add a column:

1. Add it to the `CREATE TABLE` in `CREATE_TABLES` for new installs.
2. Add `ALTER TABLE … ADD COLUMN IF NOT EXISTS …` to `MIGRATE` for existing ones.
3. Backfill in `MIGRATE` before any `SET NOT NULL` that depends on it.
4. If it needs a CHECK, append it to the `CONSTRAINTS` array.

The trade-off is deliberate: nothing to install or operate, no migration state
to get out of sync, and a restart is always sufficient to reconcile the schema.
The cost is that you cannot express a destructive or ordered migration — a
column rename has to be done as add, backfill, then drop across two releases.

Changes that would be worth making if this grows beyond a single cafe —
UUID keys, a `categories` table, soft deletes, a per-member `discount_rate` —
are listed in [ROADMAP.md](./ROADMAP.md).

---

## Quick Reference: API ↔ Table Mapping

| API Route | Role | Tables Read | Tables Written |
|-----------|------|-------------|----------------|
| `GET /api/health` | public | — (issues `SELECT 1`) | — |
| `GET /api/auth/staff` | public | `staff` (id, name only) | — |
| `POST /api/auth/login` | public | `staff` | — |
| `GET /api/menu` | any | `menu_items` | — |
| `POST /api/menu` | manager | — | `menu_items` |
| `PUT /api/menu/:id` | manager | — | `menu_items` |
| `DELETE /api/menu/:id` | manager | — | `menu_items` |
| `GET /api/members` | any | `members` | — |
| `GET /api/members/phone/:phone` | any | `members` | — |
| `POST /api/members` | any | — | `members` |
| `DELETE /api/members/:id` | manager | — | `members`, `orders` (`member_id` → NULL) |
| `GET /api/orders` | any | `orders`, `order_items` | — |
| `POST /api/orders` | any | `menu_items` (pricing, `FOR SHARE`), `members` (`FOR UPDATE`) | `orders`, `order_items`, `members` (stats) |
| `PUT /api/orders/:id/status` | any | `orders` (`FOR UPDATE`) | `orders`, `members` (stats, on cancel) |
| `DELETE /api/orders/:id` | manager | `orders` (`FOR UPDATE`) | `orders` (CASCADE → `order_items`), `members` (stats) |
| `GET /api/staff` | manager | `staff` (no `pin_hash`) | — |
| `POST /api/staff` | manager | — | `staff` |
| `PUT /api/staff/:id` | manager | `staff` (`FOR UPDATE`) | `staff` |

Full request and response bodies are in [API.md](./API.md).

---

## Database Access

```bash
# Connect via psql (local install — use your own OS username)
psql -U "$(whoami)" -d cafe_pos

# Useful inspection queries
\dt                                    -- list all tables
\d orders                              -- show orders columns and constraints
SELECT * FROM menu_items WHERE available = TRUE;
SELECT o.order_number, o.status, o.total, m.name AS member
  FROM orders o
  LEFT JOIN members m ON m.id = o.member_id
  ORDER BY o.created_at DESC LIMIT 10;
SELECT order_id, SUM(quantity) AS items, COUNT(*) AS lines
  FROM order_items GROUP BY order_id;
```
