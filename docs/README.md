# Documentation

Shesha Cafe POS v2.0 · start here.

---

## By what you need to do

### "I'm going to run this cafe's till today"

→ **[USER_GUIDE.md](./USER_GUIDE.md)** — คู่มือการใช้งานภาษาไทย

Every screen, what each button does, how the bill is calculated, how to print
and reprint receipts, what the connection dot beside your name means, what the
error messages mean, and an honest list of what the system cannot do yet.
Written for cashiers and managers, not developers.

### "I need to get this online"

→ **[DEPLOYMENT.md](./DEPLOYMENT.md)** — คู่มือ deploy ภาษาไทย

Neon (PostgreSQL) plus Render, step by step: environment variables, build and
start commands, the health check, what to do immediately after the first
deploy, backups, and a troubleshooting section — including how to reset the PIN
if you lock yourself out of the last manager account.

For local setup instead, see [§4 of the root README](../README.md#4-setup-instructions).

### "I'm going to change the code"

→ **[DEVELOPMENT.md](./DEVELOPMENT.md)** — start here

What to run, the three invariants you must not break, recipes for the changes
that come up most (new endpoint, new column, new screen, rebrand, change a
rate), how the two test layers are meant to be used, and how to release. Keeps
the reasoning behind each rule, so you do not reintroduce a bug that was fixed
once.

→ **[ARCHITECTURE.md](./ARCHITECTURE.md)** — how the pieces fit together

Frontend render flow and the auth gate, where state lives and why, the full
order lifecycle from button press to committed transaction, the server module
layout, and the options for splitting frontend and backend later.

→ **[API.md](./API.md)** — the contract

Every endpoint with request and response bodies, validation rules per field,
the role matrix, and every error code the API can return. Read §10 before
touching anything that handles money.

→ **[DATABASE.md](./DATABASE.md)** — the schema

Table by table, column by column, with the business meaning of each field.
Also the constraints and indexes in force, the design decisions behind integer
baht and the line-item snapshot pattern, and the procedure for adding a column
safely.

### "I want to see how the decisions were made"

→ **[process/v2-engineering-journal.md](./process/v2-engineering-journal.md)**

What the 2.0 review found, each decision with the alternatives that were
rejected and why, what went wrong in the process — including a diagnosis that
turned out to be wrong and a test that passed on broken code — a table of what
was verified and how it was verified, and where each decision stops being right
at larger scale.

Not a changelog. [CHANGELOG.md](../CHANGELOG.md) says what changed; this says
why that and not something else.

### "I'm deciding whether to buy or extend this"

→ **[FEATURES.md](./FEATURES.md)** — what exists, verified against the code

→ **[ROADMAP.md](./ROADMAP.md)** — what is next, what is deliberately absent,
and the engineering debt, with effort estimates

→ **[../CHANGELOG.md](../CHANGELOG.md)** — release history

---

## All documents

| Document | Language | Audience |
|---|---|---|
| [USER_GUIDE.md](./USER_GUIDE.md) | ไทย | Cashiers, managers |
| [DEPLOYMENT.md](./DEPLOYMENT.md) | ไทย | Whoever hosts it |
| [DEVELOPMENT.md](./DEVELOPMENT.md) | English | Developers — read before changing anything |
| [process/v2-engineering-journal.md](./process/v2-engineering-journal.md) | English | Developers, reviewers — the reasoning behind 2.0 |
| [API.md](./API.md) | English | Developers, integrators |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | English | Developers |
| [DATABASE.md](./DATABASE.md) | English | Developers, DBAs |
| [FEATURES.md](./FEATURES.md) | English | Buyers, product |
| [ROADMAP.md](./ROADMAP.md) | English | Buyers, product, developers |
| [../README.md](../README.md) | English | Everyone — overview, stack, local setup |
| [../LICENSE](../LICENSE) | English | Licensing terms |

`screenshots/` holds the UI captures used by the root README and the user
guide: seven pages at desktop width, plus login / order / manage / summary at
tablet and mobile widths. To regenerate them, see the header comment in
`scripts/capture-screenshots.cjs`.

---

## The three things worth knowing up front

**1. The server is the authority on money.** The browser sends item ids and
quantities. Prices come out of `menu_items`, and the subtotal, discounts, tax
and total are computed in `server/lib/pricing.js` inside the order transaction.
Amounts in a request body are ignored. If you change how pricing works, change
it there — and `npm test` covers it.

**2. Roles are enforced on the server, per route.** The hidden sidebar link is
a convenience; `server/middleware/requireRole.js` is the boundary. Any new
endpoint that writes prices, deletes records, or touches accounts needs its own
gate — see the role matrix in [API.md § 2](./API.md#2-roles-and-access).

**3. Every change is broadcast to all devices.** Mutating routes call
`events.publish()` after `COMMIT`, and the event carries the change itself so
clients merge rather than refetch. A new endpoint that writes data should
publish too, or a second till will quietly show stale state —
[API.md § 10](./API.md#10-live-updates) lists the events and
[ARCHITECTURE.md § 6](./ARCHITECTURE.md#6-live-updates) explains the rules.
