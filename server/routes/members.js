const { Router } = require('express')
const { pool, genId, mapMember } = require('../db')
const requireRole = require('../middleware/requireRole')
const events = require('../lib/events')
const v = require('../lib/validate')

const router = Router()

router.get('/', async (req, res, next) => {
  try {
    const { rows } = await pool.query('SELECT * FROM members ORDER BY joined_at DESC')
    res.json(rows.map(mapMember))
  } catch (e) { next(e) }
})

router.get('/phone/:phone', async (req, res, next) => {
  try {
    const phone = v.phone(req.params.phone, 'phone')
    const { rows } = await pool.query('SELECT * FROM members WHERE phone=$1', [phone])
    if (!rows.length) return res.status(404).json({ error: 'No member with that phone number' })
    res.json(mapMember(rows[0]))
  } catch (e) { next(e) }
})

// A cashier signs members up at the counter, so this is not manager-gated.
router.post('/', async (req, res, next) => {
  try {
    const name = v.string(req.body?.name, 'name', { max: 100 })
    const phone = v.phone(req.body?.phone, 'phone')
    const email = v.email(req.body?.email, 'email')

    const { rows } = await pool.query(
      'INSERT INTO members (id,name,phone,email) VALUES ($1,$2,$3,$4) RETURNING *',
      [genId(), name, phone, email ?? null]
    )
    const member = mapMember(rows[0])
    // A member signed up at one till is immediately findable at the other.
    events.publish('member:created', member)
    res.status(201).json(member)
  } catch (e) { next(e) }
})

// Deleting a member discards their lifetime spend, so managers only. Their
// past orders survive with member_id set to NULL.
router.delete('/:id', requireRole('manager'), async (req, res, next) => {
  try {
    const { rowCount } = await pool.query('DELETE FROM members WHERE id=$1', [req.params.id])
    if (!rowCount) return res.status(404).json({ error: 'Member not found' })
    events.publish('member:deleted', { id: req.params.id })
    res.json({ ok: true })
  } catch (e) { next(e) }
})

module.exports = router
