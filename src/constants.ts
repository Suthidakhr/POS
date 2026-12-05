/**
 * Rates used to show a live total while the cashier builds the cart.
 *
 * These MUST match server/lib/pricing.js — the server recalculates every
 * amount from the database before saving, so if the two drift apart the
 * on-screen total will simply disagree with the receipt. The server's figure
 * is always the one that is charged and reported.
 */
export const VAT_RATE = 0.07
export const MEMBER_DISCOUNT_RATE = 0.1
