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

module.exports = { CATEGORIES, ORDER_STATUSES, PAYMENT_METHODS, ROLES, CANCELLED, COMPLETED }
