const test = require('node:test')
const assert = require('node:assert/strict')
const { calculateOrderTotals, VAT_RATE, MEMBER_DISCOUNT_RATE } = require('./pricing')

test('sums line items and applies 7% VAT', () => {
  // 2 × ฿85 + 1 × ฿55 = ฿225 → tax ฿16 (225 × 0.07 = 15.75, rounded)
  const t = calculateOrderTotals({
    lines: [{ price: 85, quantity: 2 }, { price: 55, quantity: 1 }],
  })
  assert.deepEqual(t, { subtotal: 225, memberDiscount: 0, discount: 0, tax: 16, total: 241 })
})

test('applies the 10% member discount before tax', () => {
  const t = calculateOrderTotals({ lines: [{ price: 100, quantity: 2 }], isMember: true })
  assert.equal(t.subtotal, 200)
  assert.equal(t.memberDiscount, 20)
  assert.equal(t.tax, 13)   // 180 × 0.07 = 12.6
  assert.equal(t.total, 193)
})

test('caps the manual discount at the post-member-discount subtotal', () => {
  const t = calculateOrderTotals({
    lines: [{ price: 100, quantity: 1 }],
    isMember: true,
    requestedDiscount: 9999,
  })
  assert.equal(t.memberDiscount, 10)
  assert.equal(t.discount, 90)  // not 9999 — the bill can never go negative
  assert.equal(t.total, 0)
})

test('ignores a negative manual discount instead of inflating the bill', () => {
  const t = calculateOrderTotals({
    lines: [{ price: 100, quantity: 1 }],
    requestedDiscount: -500,
  })
  assert.equal(t.discount, 0)
  assert.equal(t.total, 107)
})

test('rounds a fractional manual discount to whole baht', () => {
  const t = calculateOrderTotals({ lines: [{ price: 100, quantity: 1 }], requestedDiscount: 10.6 })
  assert.equal(t.discount, 11)
})

test('an empty cart costs nothing', () => {
  assert.deepEqual(calculateOrderTotals({ lines: [] }), {
    subtotal: 0, memberDiscount: 0, discount: 0, tax: 0, total: 0,
  })
})

test('every returned amount is a whole number of baht', () => {
  const t = calculateOrderTotals({
    lines: [{ price: 95, quantity: 3 }, { price: 145, quantity: 1 }],
    isMember: true,
    requestedDiscount: 37,
  })
  for (const [key, value] of Object.entries(t)) {
    assert.ok(Number.isInteger(value), `${key} = ${value} is not an integer`)
  }
})

test('total always equals subtotal - discounts + tax', () => {
  const cases = [
    { lines: [{ price: 55, quantity: 1 }], isMember: false, requestedDiscount: 0 },
    { lines: [{ price: 85, quantity: 7 }], isMember: true, requestedDiscount: 13 },
    { lines: [{ price: 165, quantity: 2 }, { price: 65, quantity: 4 }], isMember: true, requestedDiscount: 100 },
  ]
  for (const input of cases) {
    const t = calculateOrderTotals(input)
    assert.equal(t.total, t.subtotal - t.memberDiscount - t.discount + t.tax)
  }
})

test('rates match the values documented for customers', () => {
  assert.equal(VAT_RATE, 0.07)
  assert.equal(MEMBER_DISCOUNT_RATE, 0.10)
})
