// Shared domain vocabulary. Anything the API accepts as a closed set lives
// here so routes, validation, and the CHECK constraints in db.js cannot drift
// apart.

const CATEGORIES = ['coffee', 'tea', 'smoothie', 'food', 'bakery']
const ORDER_STATUSES = ['pending', 'preparing', 'ready', 'completed', 'cancelled']
const PAYMENT_METHODS = ['cash', 'card', 'qr']
const ROLES = ['cashier', 'manager']

// A cancelled order is excluded from a member's lifetime stats; every other
// status counts toward them.
const CANCELLED = 'cancelled'
const COMPLETED = 'completed'

/** Statuses an order can still move out of — the orders board's `Active` tab. */
const OPEN_STATUSES = ['pending', 'preparing', 'ready']

/**
 * Timezone the sales report is computed in.
 *
 * This has to be a server-side setting rather than the browser's zone: two
 * devices in different zones would otherwise disagree about where "today"
 * starts and which hour a sale belongs to, and the report would change
 * depending on who opened it.
 */
const REPORT_TIMEZONE = process.env.REPORT_TIMEZONE || 'Asia/Bangkok'

module.exports = {
  CATEGORIES, ORDER_STATUSES, PAYMENT_METHODS, ROLES,
  CANCELLED, COMPLETED, OPEN_STATUSES, REPORT_TIMEZONE,
}
