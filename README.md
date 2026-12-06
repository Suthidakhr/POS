<div align="center">

<img src="https://img.shields.io/badge/Shesha-Cafe%20POS-758650?style=for-the-badge&logo=coffeescript&logoColor=FFE27C" alt="Shesha Cafe POS" height="40"/>

# Shesha Cafe POS

**A modern, full-featured Point of Sale system built for cafes**  
Clean UI · PostgreSQL persistence · Role-based auth · Member discounts · Live multi-device sync · Printable receipts

[![React](https://img.shields.io/badge/React-18.3-61DAFB?style=flat-square&logo=react)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.5-3178C6?style=flat-square&logo=typescript)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-5.4-646CFF?style=flat-square&logo=vite)](https://vitejs.dev)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?style=flat-square&logo=postgresql&logoColor=white)](https://www.postgresql.org)
[![Express](https://img.shields.io/badge/Express-4.19-000000?style=flat-square&logo=express)](https://expressjs.com)
[![Version](https://img.shields.io/badge/version-2.0.0-758650?style=flat-square)](./CHANGELOG.md)

### 🚀 [Live Demo → pos-a5a9.onrender.com](https://pos-a5a9.onrender.com)

> **Demo credentials:** Manager — PIN `1234`  
> *(Free tier — may take ~30s to wake up on first load)*

</div>

---

## What it does, in one screen

Seven screens, two roles, one PostgreSQL database.

| Screen | What happens there | Who can open it |
|---|---|---|
| **New Order** | Browse the menu, build a cart, look a member up by phone for their 10% discount, add a manual discount, pick Cash / Card / QR, place the order, print the receipt | Cashier · Manager |
| **Manage Orders** | The live board. Advance each order `Pending → Preparing → Ready → Completed`, cancel, expand for the full breakdown, print or reprint a receipt | Cashier · Manager |
| **Menu** | Add, edit, delete items; toggle an item off when it sells out without losing its history | Manager |
| **Members** | Register members by phone, see lifetime orders and spend, remove | Manager |
| **Summary** | Revenue, order count, average order, items sold, tax; revenue by hour, by payment method, by category; top eight sellers; last ten completed orders. Today / 7 days / All time | Manager |
| **Settings** | Add staff, change a role, change a PIN, deactivate an account | Manager |
| **Login** | Pick your name, enter a 4-digit PIN | everyone |

Everything is in whole Thai Baht. VAT is 7%, the member discount is a flat 10%,
and both rates live in one file each on the server and the client.

**Three things the system guarantees**, because they are the ones that would be
expensive to get wrong:

1. **The server decides what an order costs.** The browser sends item ids and
   quantities. Prices come out of the database and every total is recomputed
   there, so a stale or tampered client cannot mis-charge or distort the sales
   report.
2. **Roles are enforced on the server, per route.** A hidden menu link is a
   convenience, not a boundary — a cashier calling a manager endpoint directly
   gets `403`.
3. **Every change reaches every device.** A second till or a kitchen screen
   stays current without anyone pressing refresh.

---

## What changed in 2.0

The feature list grew, but most of the work went into things that were quietly
wrong. The "before" column is what the previous version actually did.

| | Before | Now |
|---|---|---|
| **Order totals** | The browser sent `subtotal`, `tax` and `total`, and the server wrote them to the database as given — including the item name and price snapshot | Prices are read from `menu_items` under a row lock and every amount is recomputed server-side. Client amounts are ignored. An item switched off mid-order is rejected by name instead of silently charged at the old price |
| **Access control** | Only the staff endpoints checked the role. A cashier could delete orders and rewrite menu prices by calling the API directly | Enforced per route. Menu writes, member deletion, order deletion and all staff endpoints return `403` for a cashier |
| **Request validation** | None. A negative price or a status of `shipped` reached PostgreSQL unchecked | Every endpoint validates its body and returns `400` naming the field that is wrong. Phone numbers are normalised, so `081-234-5678` and `0812345678` are one member |
| **Multiple devices** | A second device never saw a new order until someone refreshed, which ruled out a kitchen screen | Every change streams over Server-Sent Events. A dot beside your name shows live, reconnecting, or offline — a silently dropped connection otherwise looks exactly like a quiet shift |
| **Receipts** | A toast notification, and nothing to hand the customer | A printable 80 mm slip, reprintable from any past order including cancelled ones. Reprints are exact to the baht because every amount is stored on the order |
| **Sales Summary** | The browser downloaded every order ever placed and added them up itself | Eight SQL aggregates. Period boundaries use a server-side timezone, so the day's takings no longer depend on which device opened the screen |
| **Orders list** | The full order history on every single load | Keyset-paginated with a "Load older orders" button. Every still-open order is always on the first page, however old, so no ticket can quietly fall off the board |
| **Member totals** | Only ever increased. Every cancelled order inflated a member's lifetime spend permanently | Reversed on cancel and on delete, inside the same transaction |
| **Database** | No CHECK constraints, and no indexes beyond the primary keys | Nine CHECK constraints, five indexes, `NOT NULL` where a default always existed, and a stored `subtotal`. Applied idempotently on boot, so deploying is the whole migration step |
| **Manager lockout** | One click could leave the cafe with no way into Settings, Menu or Summary | A manager cannot deactivate or demote themselves, and the last active manager cannot be disabled |
| **Theming** | The palette was 332 hex literals spread across the components | 45 named tokens in `src/theme.ts`. Rebranding for another cafe is two files |
| **Documentation** | Described an authentication layer that did not exist yet, among twelve other drifted claims | Corrected throughout, plus a full API reference, a Thai operator manual, and an honest roadmap |
| **Licence** | None | Commercial — one licence per business location |

Full detail per release is in [`CHANGELOG.md`](./CHANGELOG.md). What is
deliberately *not* built, and why, is in
[`docs/ROADMAP.md`](./docs/ROADMAP.md).

### Breaking change

`GET /api/orders` now returns `{ orders, nextCursor }` instead of a bare array.
Anything reading the array needs `.orders`. The bundled frontend is updated;
only an external integration would be affected.

---

## Screenshots

> Captured before 2.0, so they do not show the receipt button on the orders
> board or the connection dot beside the signed-in user. Everything else — the
> layout, the palette, the three breakpoints — is current. To regenerate them,
> see the header comment in `scripts/capture-screenshots.cjs`.

### Responsive Design — works on every screen size

#### 🖥️ Desktop (1280px)

| Login | New Order | Manage Orders |
|-------|-----------|---------------|
| ![Login](docs/screenshots/responsive/desktop-login.png) | ![New Order](docs/screenshots/responsive/desktop-order.png) | ![Manage Orders](docs/screenshots/responsive/desktop-manage.png) |

| Sales Summary |
|---------------|
| ![Sales Summary](docs/screenshots/responsive/desktop-summary.png) |

---

#### 📱 Tablet (768px) — icon-only sidebar

| Login | New Order | Manage Orders |
|-------|-----------|---------------|
| ![Login](docs/screenshots/responsive/tablet-login.png) | ![New Order](docs/screenshots/responsive/tablet-order.png) | ![Manage Orders](docs/screenshots/responsive/tablet-manage.png) |

| Sales Summary |
|---------------|
| ![Sales Summary](docs/screenshots/responsive/tablet-summary.png) |

---

#### 📲 Mobile (390px) — top bar + bottom navigation

| Login | New Order | Manage Orders |
|-------|-----------|---------------|
| ![Login](docs/screenshots/responsive/mobile-login.png) | ![New Order](docs/screenshots/responsive/mobile-order.png) | ![Manage Orders](docs/screenshots/responsive/mobile-manage.png) |

---

## 1. Project Overview

**Shesha Cafe POS** is a browser-based Point-of-Sale system designed for single-location cafe operations. It covers the full order lifecycle — from browsing the menu and building a cart, through kitchen status tracking, to daily sales reporting — with all data persisted in a PostgreSQL database.

The system runs as two processes: a **React SPA** served by Vite on port `5173`, and an **Express REST API** backed by PostgreSQL on port `3001`. Vite proxies all `/api/*` requests to Express in development, so the browser only ever talks to one origin.

```
Browser (React SPA :5173)
  └── /api/* proxied by Vite
        └── Express API (:3001)
              └── PostgreSQL (cafe_pos :5432)
```

---

## 2. Tech Stack

### Frontend

| Layer | Technology | Version |
|-------|-----------|---------|
| UI Framework | React | 18.3 |
| Language | TypeScript | 5.5 |
| Build Tool | Vite | 5.4 |
| Styling | Inline `style={}` for layout · `src/theme.ts` for all colour | — |
| State Management | React `useState` + `useCallback` in `App.tsx` (no store) | — |
| HTTP Client | Native `fetch` (`src/api.ts`) | — |
| Icons | Emoji (native, no library) | — |

### Backend

| Layer | Technology | Version |
|-------|-----------|---------|
| Runtime | Node.js | 20 |
| HTTP Framework | Express | 4.19 |
| Database Client | node-postgres (`pg`) | 8.12 |
| Database | PostgreSQL | 16 |
| Authentication | jsonwebtoken + bcrypt | — |
| Session | httpOnly cookie (JWT, 24 h) | — |
| Live updates | Server-Sent Events (no dependency) | — |
| Configuration | dotenv | 16 |

### Developer Tools

| Tool | Purpose |
|------|---------|
| `concurrently` | Run Vite + Express in one terminal |
| `tsc` | Type checking — `npm run build` is the quality gate |
| `node --test` | Pricing unit tests via `npm test` (built in, no dependency) |
| `puppeteer` | Only needed to regenerate `docs/screenshots/`. Deliberately **not** a dependency — install it ad hoc with `npm i -D puppeteer` before running `node scripts/capture-screenshots.cjs` |

---

## 3. Features

### New Order
- Browse 26 menu items across 5 categories: Coffee, Tea, Smoothie, Food, Bakery
- Search by name in real time; filter by category chip
- Add items to cart, adjust quantity, attach a per-item note
- **Member lookup** — enter phone number to auto-apply 10% member discount
- Manual extra discount field (cashier-controlled)
- Payment method selector: Cash / Card / QR
- Table number and customer name fields
- Live subtotal → discount → 7% tax → total calculation
- **All amounts are recalculated on the server** from the database before
  saving — the request carries item ids and quantities only, so a stale menu
  or an edited payload cannot produce a wrong charge
- Success toast showing order number and amount saved

### Manage Orders
- Three tabs: **Active** (pending / preparing / ready), **Completed**, **All Orders**
- Live badge count on sidebar for pending and preparing orders
- Advance order through status stages: `Pending → Preparing → Ready → Completed`
- Cancel orders at any active stage
- Expand order card to see full item breakdown, discounts, tax, payment method
- **Orders and status changes arrive automatically on every device** — no refresh
- Print or reprint a receipt from any order
- Loads the 50 newest orders with a **Load older orders** button; every still-open
  order is always present, however old
- Remove completed / cancelled orders from the board *(manager only)*

### Menu Management
- Searchable, filterable table of all 26 menu items
- Toggle item **availability** with one click (hides / shows on Order page instantly)
- **Edit** any item: name, price, category, emoji, description
- **Add** new menu items via an inline form with emoji picker
- **Delete** items with two-step confirmation
- All changes are persisted immediately to PostgreSQL

### Membership
- Register members with name, phone (unique), optional email
- Members automatically receive **10% discount** on every order
- Lookup member by phone directly from the order screen
- View per-member stats: total orders and total spent (updated with each order)
- Search members by name or phone
- Remove members with confirmation

### Receipts
- Printable slip laid out for an 80 mm thermal roll; prints on A4 too
- Printed from the success toast, or reprinted later from any order
- Full breakdown: line items with unit price and notes, subtotal, member
  discount, manual discount, VAT, total, payment method, amount saved
- Reprints are exact — every amount is stored on the order, never re-derived
- Bilingual Thai/English labels, dates in Buddhist Era
- Shop name, address, phone and tax ID come from `src/shop.ts`

### Live Updates
- Every change streams to all signed-in devices over Server-Sent Events, so a
  second till or a kitchen screen stays current without a refresh
- Events carry the change itself, so devices merge rather than refetch the
  whole order history
- Reconnects on its own after a network blip, and reloads once to close the gap
- A dot beside the signed-in user shows live / reconnecting / offline — a
  silently dropped connection otherwise looks exactly like a quiet shift

### Sales Summary
- Period filter: **Today / Last 7 Days / All Time**
- KPI cards: Revenue, Orders Completed, Avg. Order Value, Items Sold
- Active orders count, Cancelled count, Total tax collected
- Revenue by Hour bar chart (7 am – 8 pm)
- Payment method breakdown with progress bars (Cash / Card / QR)
- Top 8 selling items ranked by quantity
- Revenue by category with colour-coded bars
- Recent 10 completed orders table
- **All figures aggregated in SQL** — the page asks the server for totals
  instead of downloading the order history to add it up in the browser
- Period boundaries and hourly buckets use a server-side timezone, so the
  day's takings do not depend on which device opened the screen

### Authentication & Access Control
- Login screen with staff name dropdown and 4-digit PIN entry
- Two roles: **Cashier** (Order + Manage Orders) and **Manager** (all pages)
- **Roles are enforced on the server, per route** — a cashier calling a
  manager endpoint directly gets `403`, not just a hidden link
- Session persists across reloads via httpOnly JWT cookie (24-hour expiry)
- Lockout after 5 consecutive failed PIN attempts (15 minutes)
- Identical error for unknown name, inactive account and wrong PIN, so the
  login screen cannot be used to enumerate staff
- Logout clears the session cookie server-side
- Role-filtered sidebar — restricted links are hidden, not just disabled
- A manager cannot deactivate or demote themselves, and the last active
  manager account cannot be disabled

### Staff Settings *(Manager only)*
- View all staff accounts with role and active/inactive status
- Add new Cashier or Manager accounts (name, role, PIN with confirmation)
- Change PIN for any account
- Deactivate accounts to block login without deleting history
- Default Manager account (PIN: `1234`) seeded on first deploy

---

## 4. Setup Instructions

### Prerequisites

| Requirement | Minimum version |
|-------------|----------------|
| Node.js | 20+ |
| npm | 9+ |
| PostgreSQL | 14+ (16 recommended) |

### Install

```bash
# Clone the repo
git clone https://github.com/Suthidakhr/POS.git
cd POS

# Install frontend dependencies
npm install

# Install server dependencies
cd server && npm install && cd ..
```

### Configure environment

```bash
# Copy the example and edit with your credentials
cp server/.env.example server/.env
```

Open `server/.env` and fill in your values:

```env
DATABASE_URL=postgresql://<user>@localhost:5432/cafe_pos
PORT=3001
JWT_SECRET=change-this-to-a-long-random-string
```

> **Important:** `JWT_SECRET` and `DATABASE_URL` must both be set — the server
> refuses to start without either. Generate the secret with
> `openssl rand -hex 32`. Changing it later invalidates every active session.
>
> Optional: set `SEED_MANAGER_PIN` to choose the first manager's PIN instead of
> defaulting to `1234`.

### Start

```bash
# Start both Vite (frontend) and Express (backend) together
npm run dev:all
```

| URL | Service |
|-----|---------|
| http://localhost:5173 | React frontend |
| http://localhost:3001 | Express API |

The server auto-creates all tables, seeds the 26 menu items, and creates a default Manager account (PIN: `1234`) on first run. Open http://localhost:5173 — log in as **Manager** with PIN `1234` to get started.

### Other scripts

```bash
npm run dev          # Frontend only (Vite)
npm run dev:server   # Backend only (Express with --watch)
npm run build        # Production build (tsc + vite build) — also the type-check gate
npm run preview      # Preview production build locally
npm test             # Pricing unit tests (node --test, no dependencies)
npm start            # Run the production server (serves dist/ when NODE_ENV=production)
```

Check the API is alive at any time:

```bash
curl http://localhost:3001/api/health
# {"status":"ok","database":"connected","version":"2.0.0","liveClients":0}
```

---

## 5. PostgreSQL Setup

### macOS — Homebrew

```bash
# Install PostgreSQL if not already installed
brew install postgresql@16

# Start the service
brew services start postgresql@16

# Create the database
psql -U $(whoami) -d postgres -c "CREATE DATABASE cafe_pos;"
```

Connection string (no password required on Homebrew installs):

```env
DATABASE_URL=postgresql://<your-macos-username>@localhost:5432/cafe_pos
```

### Ubuntu / Debian

```bash
sudo apt install postgresql postgresql-contrib

sudo -u postgres psql -c "CREATE USER cafe_owner WITH PASSWORD 'yourpassword';"
sudo -u postgres psql -c "CREATE DATABASE cafe_pos OWNER cafe_owner;"
```

```env
DATABASE_URL=postgresql://cafe_owner:yourpassword@localhost:5432/cafe_pos
```

### Neon + Render (cloud deployment — recommended)

This project is deployed using **[Neon](https://neon.com)** (free PostgreSQL) and **[Render](https://render.com)** (free web service).

1. Create a free database at [neon.com](https://neon.com) — copy the connection string
2. Deploy to Render from GitHub — set these environment variables:

| Variable | Value |
|---|---|
| `DATABASE_URL` | Neon connection string (include `?sslmode=require`) |
| `JWT_SECRET` | `openssl rand -hex 32` |
| `NODE_ENV` | `production` |
| `REPORT_TIMEZONE` | e.g. `Asia/Bangkok` — the zone the sales report is computed in |

See [`docs/DEPLOYMENT.md`](./docs/DEPLOYMENT.md) for the full step-by-step guide.

### Database schema

The server creates and migrates the schema on startup — no manual migration step,
no migration CLI. Five tables are created automatically:

| Table | Description |
|-------|-------------|
| `menu_items` | All menu items (seeded with 26 items on first run) |
| `members` | Registered members and their lifetime stats |
| `orders` | Order header — totals, payment method, status, timestamps |
 | `order_items` | Line items — stores a price/name snapshot at order time |
| `staff` | Login accounts — name, bcrypt PIN hash, role, active flag |

Plus one sequence (`order_number_seq`), nine CHECK constraints and five
indexes, all applied idempotently on every boot.

Relationships:

```
staff                 (standalone — sessions are JWT-based; orders are
  │                    not attributed to a cashier)
  └── login only

menu_items            members
    │                    │
    │ loose string ref   │ SET NULL
    ▼                    ▼
order_items ◄──────── orders
   (CASCADE on order delete)
```

Full column-by-column reference: [`docs/DATABASE.md`](./docs/DATABASE.md)

### Inspecting the database

**Terminal (psql):**

```bash
psql -U <your-username> -d cafe_pos

\dt                           -- list all tables
\d orders                     -- show columns and constraints
SELECT * FROM menu_items;     -- view menu
SELECT * FROM orders;         -- view orders
SELECT * FROM members;        -- view members
SELECT * FROM order_items;    -- view order lines
\q                            -- quit
```

**pgAdmin 4** (free GUI — [pgadmin.org](https://www.pgadmin.org)):

Register a new server with these connection details:

| Field | Value |
|-------|-------|
| Host | `localhost` |
| Port | `5432` |
| Maintenance database | `postgres` |
| Username | your system username |
| Password | *(leave blank on Homebrew)* |

After connecting: **Databases → cafe_pos → Schemas → public → Tables**

---

## 6. Current Limitations

Known gaps, with reasoning and effort estimates in
[`docs/ROADMAP.md`](./docs/ROADMAP.md). Nothing here is a surprise waiting to
be found — the ones that affect daily use are also written in plain Thai in
[`docs/USER_GUIDE.md § 11`](./docs/USER_GUIDE.md).

| Limitation | Impact | Priority |
|------------|--------|----------|
| **No direct printer control** | Receipts print through the browser dialog, so there is no cash-drawer kick and no automatic paper cut | Medium |
| **Live feed is single-process** | The SSE subscriber list lives in one Express process, so a multi-instance deploy would need a shared channel | Low |
| **No order editing after submit** | A mistake has to be cancelled and re-entered | Medium |
| **No item customisation** | No size variants, temperature (hot/iced), or sugar level options per item — the per-item note is the workaround | Medium |
| **No accessibility pass** | No `aria-current`, no focus management, no keyboard path through the menu grid | Medium |
| **No member editing** | Name, phone and email are fixed after registration; correcting a typo means delete and re-register, which resets lifetime stats | Low |
| **Hardcoded categories** | The five categories are a TypeScript union plus a CHECK constraint — new categories require a code change | Low |
| **Short random IDs** | Primary keys are 7-char random strings, not UUIDs — collision risk negligible at cafe scale, with no retry on collision | Low |
| **Single location per deployment** | No `location_id` in the schema; run one deployment per branch | Low |
| **No order archival** | The `orders` table grows indefinitely. Paginated reads keep that off the critical path, but a multi-year deployment will want partitioning or a rollup table | Low |

Resolved in 2.0: keyset pagination on the orders board and the Sales Summary
aggregated in SQL.
Resolved in 1.1: real-time multi-device updates and printable receipts.
Resolved in 1.0: server-side pricing authority, per-route role enforcement,
request validation on every endpoint, CHECK constraints and indexes, and
member-stat reversal on cancel or delete. See
[`CHANGELOG.md`](./CHANGELOG.md).

---

## Project Structure

```
POS/
├── src/
│   ├── main.tsx                     # React root mount
│   ├── App.tsx                      # Root — auth gate, shared state, page switching
│   ├── api.ts                       # Typed fetch client for every REST endpoint
│   ├── theme.ts                     # All 45 colour tokens — the only place hex lives
│   ├── constants.ts                 # VAT + member-discount rates, for live display
│   ├── shop.ts                      # Shop name, address, tax ID — printed on receipts
│   ├── index.css                    # Reset, body, scrollbars, brand CSS variables
│   ├── types/index.ts               # Shared interfaces (MenuItem, Order, Member, AuthUser…)
│   ├── data/menu.ts                 # Category chip definitions for the Order page
│   ├── hooks/
│   │   ├── useBreakpoint.ts         # Responsive breakpoints (mobile / tablet / desktop)
│   │   └── useServerEvents.ts       # Live change feed — EventSource + reconnect resync
│   └── components/
│       ├── LoginPage.tsx            # Login screen — name dropdown + PIN entry
│       ├── Sidebar.tsx              # Role-filtered navigation + user chip + logout
│       ├── OrderPage.tsx            # New order — menu grid + cart + member lookup
│       ├── ManageOrderPage.tsx      # Order status board
│       ├── MenuManagePage.tsx       # Menu CRUD (manager)
│       ├── MembershipPage.tsx       # Member registration + list
│       ├── SummaryPage.tsx          # Sales analytics
│       ├── SettingsPage.tsx         # Staff accounts — add, re-role, change PIN, deactivate
│       └── Receipt.tsx              # Printable slip + the body portal that prints it
│
├── server/
│   ├── server.js                    # Express entry — mount order, error mapping, shutdown
│   ├── db.js                        # Pool, schema + migrations + constraints, row mappers
│   ├── lib/
│   │   ├── events.js                # SSE fan-out — the live change feed
│   │   ├── pricing.js               # The only place order totals are calculated
│   │   ├── pricing.test.js          # node:test unit tests for the above
│   │   ├── validate.js              # Dependency-free body validation → 400 + field
│   │   ├── constants.js             # Closed value sets shared by routes and CHECKs
│   │   └── seed-menu.js             # Starter catalogue — replace with your own
│   ├── middleware/
│   │   ├── auth.js                  # requireAuth — verifies the httpOnly JWT cookie
│   │   └── requireRole.js           # requireRole('manager') — per-route role gate
│   ├── routes/
│   │   ├── summary.js               # GET /summary — eight SQL aggregates for the report
│   │   ├── auth.js                  # POST /login, POST /logout, GET /me, GET /staff
│   │   ├── staff.js                 # Manager-only staff management
│   │   ├── menu.js                  # Menu CRUD — reads open, writes manager-only
│   │   ├── members.js               # Member CRUD + phone lookup
│   │   └── orders.js                # Order creation (server-priced), status, delete
│   ├── .env                         # DATABASE_URL + JWT_SECRET (gitignored)
│   ├── .env.example                 # Template — copy to .env
│   └── package.json
│
├── docs/
│   ├── README.md                    # Documentation index — start here
│   ├── API.md                       # Endpoint reference, roles, error codes
│   ├── ARCHITECTURE.md              # How the pieces fit together
│   ├── DATABASE.md                  # Schema, constraints, design decisions
│   ├── DEPLOYMENT.md                # Neon + Render deployment guide (Thai)
│   ├── FEATURES.md                  # Feature-by-feature status inventory
│   ├── USER_GUIDE.md                # Operator manual for cashiers and managers (Thai)
│   ├── ROADMAP.md                   # What is next, and what is deliberately absent
│   └── screenshots/                 # UI screenshots (7 pages × 3 breakpoints)
│
├── scripts/capture-screenshots.cjs  # Screenshot helper (needs puppeteer installed ad hoc)
├── vite.config.ts                   # Vite config with the /api dev proxy
├── CHANGELOG.md
├── LICENSE                          # Commercial licence — one deployment per location
└── package.json
```

> **Note on dependencies:** the runtime packages are listed in both
> `package.json` and `server/package.json`. That duplication is what lets a host
> run one `npm install` at the root and then `node server/server.js`. Keep the
> two lists in step when upgrading.

---

## Color Palette

Defined once in [`src/theme.ts`](./src/theme.ts) as 45 named tokens, mirrored
as CSS variables in `src/index.css`. There are no hex literals anywhere in
`src/components` — **to rebrand, edit those two files and nothing else.**

| Token | Hex | Usage |
|-------|-----|-------|
| `primary` | `#758650` Olive Green | Sidebar, headings, primary buttons |
| `primaryDark` | `#5c6a3e` Deep Olive | Sidebar gradient foot |
| `accent` | `#B5C267` Yellow-Green | Category chips, active states |
| `highlight` | `#FFE27C` Light Yellow | Highlights, order number badges |
| `cta` | `#E8B634` Golden | Prices, CTA buttons, accents |
| `surface` | `#F8F9F8` Off-White | Page backgrounds |
| `beige` | `#C9B6A1` Beige | Muted text, subtle borders |

The remaining tokens are neutrals, text greys, and status colours (danger,
success, warning, info) paired with their backgrounds.

---

## Menu Categories

| Category | Items |
|----------|-------|
| ☕ Coffee | Espresso, Americano, Latte, Cappuccino, Flat White, Cold Brew, Matcha Latte, Mocha |
| 🍵 Tea | Thai Milk Tea, Chamomile, Earl Grey, Green Tea |
| 🥤 Smoothie | Mango, Berry Blast, Green Detox, Banana Oat |
| 🍽️ Food | Avocado Toast, Club Sandwich, Caesar Salad, Egg Benedict, Granola Bowl |
| 🥐 Bakery | Croissant, Blueberry Muffin, Banana Bread, Cinnamon Roll, Lemon Tart |

---

## Documentation

| Document | What it covers |
|---|---|
| [`docs/USER_GUIDE.md`](./docs/USER_GUIDE.md) | คู่มือการใช้งานสำหรับพนักงานหน้าร้านและผู้จัดการ — how to actually run a shift |
| [`docs/DEVELOPMENT.md`](./docs/DEVELOPMENT.md) | How to work on the code: what to run, the invariants you must not break, recipes for common changes, how the tests are meant to be used, how to release |
| [`docs/API.md`](./docs/API.md) | Every endpoint: request and response bodies, validation rules, the role matrix, error codes |
| [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) | Frontend flow, state ownership, the order lifecycle end to end, options for splitting the deploy |
| [`docs/DATABASE.md`](./docs/DATABASE.md) | Table-by-table schema, constraints and indexes in force, design decisions, how migrations are applied |
| [`docs/DEPLOYMENT.md`](./docs/DEPLOYMENT.md) | คู่มือ deploy ขึ้น Neon + Render ทีละขั้น |
| [`docs/FEATURES.md`](./docs/FEATURES.md) | Feature inventory with verified status and the gaps per feature |
| [`docs/ROADMAP.md`](./docs/ROADMAP.md) | What shipped in 1.0, what is next with effort estimates, and the deliberate limitations |
| [`docs/process/v2-engineering-journal.md`](./docs/process/v2-engineering-journal.md) | Why 2.0 was built the way it was: decisions with rejected alternatives, what went wrong in the process, what was verified and how, and where each decision stops being right at larger scale |
| [`CHANGELOG.md`](./CHANGELOG.md) | Release history |

---

## License

Commercial software — see [`LICENSE`](./LICENSE). One licence covers one
deployment serving a single business location. Licensees may modify and
rebrand the source for their own use, but may not resell, sublicense, offer it
as a hosted service, or publish the source. Contact the copyright holder for
multi-location or written terms.

Third-party open-source dependencies (React, Express, node-postgres, bcrypt,
jsonwebtoken) remain under their own licences.

---

<div align="center">

Made with ☕ for **Shesha Cafe**

</div>
