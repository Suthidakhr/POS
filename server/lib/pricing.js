// Single source of truth for money. The browser runs the same formula to show
// a live total while the cashier builds the cart, but the figures written to
// the database are always the ones this module produces on the server from
// prices read out of menu_items — a client is never trusted with an amount.

const VAT_RATE = 0.07            // Thai VAT
const MEMBER_DISCOUNT_RATE = 0.10 // flat loyalty discount

/**
 * @param {object}  input
 * @param {Array<{price:number, quantity:number}>} input.lines  priced from the DB
 * @param {boolean} input.isMember        whether a valid member is attached
 * @param {number}  input.requestedDiscount  manual discount the cashier typed, in baht
 * @returns {{subtotal:number, memberDiscount:number, discount:number, tax:number, total:number}}
 *          All values are whole baht.
 */
function calculateOrderTotals({ lines, isMember = false, requestedDiscount = 0 }) {
  const subtotal = lines.reduce((sum, l) => sum + l.price * l.quantity, 0)
  const memberDiscount = isMember ? Math.round(subtotal * MEMBER_DISCOUNT_RATE) : 0

  // The manual discount can never push the bill below zero, and never eats
  // into the member discount already granted.
  const headroom = Math.max(0, subtotal - memberDiscount)
  const discount = Math.min(Math.max(0, Math.round(requestedDiscount)), headroom)

  const discounted = subtotal - memberDiscount - discount
  const tax = Math.round(discounted * VAT_RATE)

  return { subtotal, memberDiscount, discount, tax, total: discounted + tax }
}

module.exports = { VAT_RATE, MEMBER_DISCOUNT_RATE, calculateOrderTotals }
