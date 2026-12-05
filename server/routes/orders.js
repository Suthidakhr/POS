const { Router } = require('express')
const { pool, genId, mapOrder, mapMember, groupItemsByOrder } = require('../db')
const events = require('../lib/events')
const { calculateOrderTotals } = require('../lib/pricing')
const { ORDER_STATUSES, PAYMENT_METHODS, CANCELLED, COMPLETED } = require('../lib/constants')
const requireRole = require('../middleware/requireRole')
const v = require('../lib/validate')

const router = Router()

/**
 * A member's lifetime totals count every order except a cancelled one, so a
 * status change across the cancelled boundary has to move them. Called inside
 * the caller's transaction.
 */
async function adjustMemberStats(client, memberId, { countedBefore, countedAfter, total }) {
  if (!memberId || countedBefore === countedAfter) return null

  const delta = countedAfter
    ? 'total_orders = total_orders + 1, total_spent = total_spent + $1'
    : 'total_orders = GREATEST(0, total_orders - 1), total_spent = GREATEST(0, total_spent - $1)'

  const { rows } = await client.query(
    `UPDATE members SET ${delta} WHERE id = $2 RETURNING *`,
    [total, memberId]
  )
  // Returned so the caller can broadcast the new totals to other devices.
  return rows[0] ? mapMember(rows[0]) : null
}

router.get('/', async (req, res, next) => {
  try {
    const { rows: orderRows } = await pool.query('SELECT * FROM orders ORDER BY created_at DESC')
    const { rows: itemRows } = await pool.query('SELECT * FROM order_items')
    const byOrder = groupItemsByOrder(itemRows)
    res.json(orderRows.map(o => mapOrder(o, byOrder.get(o.id) || [])))
  } catch (e) { next(e) }
})

/**
 * Creates an order.
 *
 * The request says *what* was ordered; it never says what it costs. Prices are
 * read from menu_items, totals are recomputed here, and the line-item snapshot
 * is written from the database row — so a tampered or stale client cannot
 * under-charge, over-credit a member, or poison the sales report.
 */
router.post('/', async (req, res, next) => {
  const client = await pool.connect()
  try {
    const body = req.body || {}
    const rawItems = v.array(body.items, 'items', { min: 1, max: 100 })

    const requested = rawItems.map((item, i) => ({
      menuItemId: v.string(item?.menuItem?.id, `items[${i}].menuItem.id`, { max: 20 }),
      quantity: v.integer(item?.quantity, `items[${i}].quantity`, { min: 1, max: 999 }),
      note: v.string(item?.note, `items[${i}].note`, { max: 200, required: false, min: 0 }) || '',
    }))

    const tableNumber = v.integer(body.tableNumber, 'tableNumber', { min: 1, max: 999, required: false })
    const customerName = v.string(body.customerName, 'customerName', { max: 100, required: false })
    const paymentMethod = v.oneOf(body.paymentMethod, 'paymentMethod', PAYMENT_METHODS)
    const requestedDiscount = v.integer(body.discount, 'discount', { min: 0, max: 1_000_000, required: false, fallback: 0 })
    const memberId = v.string(body.memberId, 'memberId', { max: 20, required: false })

    await client.query('BEGIN')

    // Authoritative prices. FOR SHARE keeps a concurrent menu edit from
    // changing a price between this read and the insert.
    const ids = [...new Set(requested.map(r => r.menuItemId))]
    const { rows: menuRows } = await client.query(
      'SELECT id, name, price, emoji, category, available FROM menu_items WHERE id = ANY($1) FOR SHARE',
      [ids]
    )
    const menu = new Map(menuRows.map(r => [r.id, r]))

    const unknown = ids.filter(id => !menu.has(id))
    if (unknown.length) {
      v.fail('items', `These items are no longer on the menu: ${unknown.join(', ')}. Reload the menu and try again.`)
    }
    const unavailable = ids.filter(id => !menu.get(id).available)
    if (unavailable.length) {
      v.fail('items', `Not currently available: ${unavailable.map(id => menu.get(id).name).join(', ')}`)
    }

    let member = null
    if (memberId) {
      const { rows } = await client.query('SELECT id FROM members WHERE id = $1 FOR UPDATE', [memberId])
      if (!rows.length) v.fail('memberId', 'Member not found')
      member = rows[0]
    }

    const lines = requested.map(r => ({ ...r, menu: menu.get(r.menuItemId), price: menu.get(r.menuItemId).price }))
    const totals = calculateOrderTotals({
      lines,
      isMember: Boolean(member),
      requestedDiscount,
    })

    const id = genId()
    const { rows } = await client.query(
      `INSERT INTO orders
         (id, table_number, customer_name, subtotal, discount, member_discount, tax, total, payment_method, member_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [id, tableNumber ?? null, customerName ?? null, totals.subtotal, totals.discount,
       totals.memberDiscount, totals.tax, totals.total, paymentMethod, memberId ?? null]
    )

    for (const line of lines) {
      await client.query(
        `INSERT INTO order_items
           (order_id, menu_item_id, item_name, item_price, item_emoji, item_category, quantity, note)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [id, line.menu.id, line.menu.name, line.menu.price, line.menu.emoji, line.menu.category, line.quantity, line.note]
      )
    }

    const updatedMember = await adjustMemberStats(client, memberId, { countedBefore: false, countedAfter: true, total: totals.total })

    const { rows: itemRows } = await client.query('SELECT * FROM order_items WHERE order_id = $1 ORDER BY id', [id])
    await client.query('COMMIT')

    const order = mapOrder(rows[0], itemRows)
    events.publish('order:created', order)
    if (updatedMember) events.publish('member:updated', updatedMember)

    res.status(201).json(order)
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {})
    next(e)
  } finally {
    client.release()
  }
})

router.put('/:id/status', async (req, res, next) => {
  const client = await pool.connect()
  try {
    const status = v.oneOf(req.body?.status, 'status', ORDER_STATUSES)

    await client.query('BEGIN')
    const { rows } = await client.query('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [req.params.id])
    if (!rows.length) {
      await client.query('ROLLBACK')
      return res.status(404).json({ error: 'Order not found' })
    }
    const order = rows[0]

    // The completion timestamp is set the first time an order reaches
    // "completed" and cleared if it is moved back out of that state.
    const { rows: updated } = await client.query(
      `UPDATE orders
          SET status = $1,
              completed_at = CASE WHEN $2 THEN COALESCE(completed_at, NOW()) ELSE NULL END
        WHERE id = $3
        RETURNING *`,
      [status, status === COMPLETED, req.params.id]
    )

    const updatedMember = await adjustMemberStats(client, order.member_id, {
      countedBefore: order.status !== CANCELLED,
      countedAfter: status !== CANCELLED,
      total: order.total,
    })

    await client.query('COMMIT')

    const change = {
      id: req.params.id,
      status: updated[0].status,
      completedAt: updated[0].completed_at,
    }
    events.publish('order:status', change)
    if (updatedMember) events.publish('member:updated', updatedMember)

    res.json({ ok: true, ...change })
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {})
    next(e)
  } finally {
    client.release()
  }
})

// Deleting a paid order removes it from the sales report, so it is a
// manager-only action.
router.delete('/:id', requireRole('manager'), async (req, res, next) => {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const { rows } = await client.query('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [req.params.id])
    if (!rows.length) {
      await client.query('ROLLBACK')
      return res.status(404).json({ error: 'Order not found' })
    }
    const order = rows[0]

    const updatedMember = await adjustMemberStats(client, order.member_id, {
      countedBefore: order.status !== CANCELLED,
      countedAfter: false,
      total: order.total,
    })

    await client.query('DELETE FROM orders WHERE id = $1', [req.params.id])
    await client.query('COMMIT')

    events.publish('order:deleted', { id: req.params.id })
    if (updatedMember) events.publish('member:updated', updatedMember)

    res.json({ ok: true })
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {})
    next(e)
  } finally {
    client.release()
  }
})

module.exports = router
