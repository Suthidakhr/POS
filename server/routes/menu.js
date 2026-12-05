const { Router } = require('express')
const { pool, genId, mapMenuItem } = require('../db')
const { CATEGORIES } = require('../lib/constants')
const requireRole = require('../middleware/requireRole')
const events = require('../lib/events')
const v = require('../lib/validate')

const router = Router()

/** Validates and normalises a menu-item body for both create and update. */
function readItem(body = {}) {
  return {
    name: v.string(body.name, 'name', { max: 100 }),
    category: v.oneOf(body.category, 'category', CATEGORIES),
    price: v.integer(body.price, 'price', { min: 0, max: 1_000_000 }),
    description: v.string(body.description, 'description', { min: 0, max: 500, required: false }) || '',
    emoji: v.emoji(body.emoji, 'emoji'),
    available: v.boolean(body.available, 'available', { required: false, fallback: true }),
  }
}

// Every signed-in user needs to read the menu to take an order.
router.get('/', async (req, res, next) => {
  try {
    const { rows } = await pool.query('SELECT * FROM menu_items ORDER BY category, name')
    res.json(rows.map(mapMenuItem))
  } catch (e) { next(e) }
})

// Changing prices or availability is a manager decision.
router.post('/', requireRole('manager'), async (req, res, next) => {
  try {
    const item = readItem(req.body)
    const { rows } = await pool.query(
      `INSERT INTO menu_items (id,name,category,price,description,emoji,available)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [genId(), item.name, item.category, item.price, item.description, item.emoji, item.available]
    )
    const created = mapMenuItem(rows[0])
    events.publish('menu:changed', created)
    res.status(201).json(created)
  } catch (e) { next(e) }
})

router.put('/:id', requireRole('manager'), async (req, res, next) => {
  try {
    const item = readItem(req.body)
    const { rows } = await pool.query(
      `UPDATE menu_items SET name=$1, category=$2, price=$3, description=$4, emoji=$5, available=$6
        WHERE id=$7 RETURNING *`,
      [item.name, item.category, item.price, item.description, item.emoji, item.available, req.params.id]
    )
    if (!rows.length) return res.status(404).json({ error: 'Menu item not found' })
    const updated = mapMenuItem(rows[0])
    // Lets a cashier's Order screen drop a sold-out item the moment it is
    // switched off, rather than failing at checkout.
    events.publish('menu:changed', updated)
    res.json(updated)
  } catch (e) { next(e) }
})

// Past orders keep their own name/price snapshot, so a delete never rewrites
// history — see order_items in docs/DATABASE.md.
router.delete('/:id', requireRole('manager'), async (req, res, next) => {
  try {
    const { rowCount } = await pool.query('DELETE FROM menu_items WHERE id=$1', [req.params.id])
    if (!rowCount) return res.status(404).json({ error: 'Menu item not found' })
    events.publish('menu:deleted', { id: req.params.id })
    res.json({ ok: true })
  } catch (e) { next(e) }
})

module.exports = router
