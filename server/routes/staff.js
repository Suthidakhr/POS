const { Router } = require('express')
const bcrypt = require('bcrypt')
const { pool, genId } = require('../db')
const { ROLES } = require('../lib/constants')
const requireRole = require('../middleware/requireRole')
const v = require('../lib/validate')

const router = Router()

// The whole router is manager-only; pin_hash never leaves the database.
router.use(requireRole('manager'))

const PUBLIC_COLUMNS = 'id, name, role, active, created_at'

function mapStaff(r) {
  return { id: r.id, name: r.name, role: r.role, active: r.active, createdAt: r.created_at }
}

function readPin(value, field = 'pin') {
  const pin = v.string(String(value ?? ''), field, { min: 4, max: 12 })
  if (!/^\d+$/.test(pin)) v.fail(field, 'PIN must contain digits only')
  return pin
}

/**
 * Refuses a change that would leave the cafe with no way to sign in as a
 * manager. Without this, a manager can lock the whole business out of the
 * Settings, Menu, and Summary screens with one click.
 */
async function assertManagerRemains(client, staffId, { role, active }) {
  const demoting = role !== undefined && role !== 'manager'
  const deactivating = active === false
  if (!demoting && !deactivating) return

  const { rows } = await client.query(
    `SELECT COUNT(*)::int AS count FROM staff
      WHERE role = 'manager' AND active = TRUE AND id <> $1`,
    [staffId]
  )
  if (rows[0].count === 0) {
    v.fail('active', 'This is the last active manager account — promote another manager first')
  }
}

router.get('/', async (req, res, next) => {
  try {
    const { rows } = await pool.query(`SELECT ${PUBLIC_COLUMNS} FROM staff ORDER BY created_at`)
    res.json(rows.map(mapStaff))
  } catch (e) { next(e) }
})

router.post('/', async (req, res, next) => {
  try {
    const name = v.string(req.body?.name, 'name', { max: 100 })
    const role = v.oneOf(req.body?.role, 'role', ROLES)
    const pin = readPin(req.body?.pin)

    const pinHash = await bcrypt.hash(pin, 10)
    const { rows } = await pool.query(
      `INSERT INTO staff (id, name, pin_hash, role) VALUES ($1,$2,$3,$4) RETURNING ${PUBLIC_COLUMNS}`,
      [genId(), name, pinHash, role]
    )
    res.status(201).json(mapStaff(rows[0]))
  } catch (e) { next(e) }
})

router.put('/:id', async (req, res, next) => {
  const client = await pool.connect()
  try {
    const body = req.body || {}
    const name = v.string(body.name, 'name', { max: 100, required: false })
    const role = body.role === undefined || body.role === null
      ? undefined
      : v.oneOf(body.role, 'role', ROLES)
    const active = body.active === undefined || body.active === null
      ? undefined
      : v.boolean(body.active, 'active')
    const pin = body.pin === undefined || body.pin === null ? undefined : readPin(body.pin)

    if (name === undefined && role === undefined && active === undefined && pin === undefined) {
      return res.status(400).json({ error: 'Nothing to update' })
    }

    // A manager locking or demoting themselves is almost always a mistake and
    // takes effect only after they next sign in, which is confusing. Block it.
    if (req.params.id === req.user.id && (active === false || (role !== undefined && role !== 'manager'))) {
      return res.status(400).json({ error: 'You cannot deactivate or demote your own account' })
    }

    await client.query('BEGIN')
    const { rows: existing } = await client.query('SELECT id FROM staff WHERE id=$1 FOR UPDATE', [req.params.id])
    if (!existing.length) {
      await client.query('ROLLBACK')
      return res.status(404).json({ error: 'Staff member not found' })
    }
    await assertManagerRemains(client, req.params.id, { role, active })

    const updates = []
    const values = []
    let idx = 1
    if (name !== undefined) { updates.push(`name=$${idx++}`); values.push(name) }
    if (role !== undefined) { updates.push(`role=$${idx++}`); values.push(role) }
    if (active !== undefined) { updates.push(`active=$${idx++}`); values.push(active) }
    if (pin !== undefined) { updates.push(`pin_hash=$${idx++}`); values.push(await bcrypt.hash(pin, 10)) }
    values.push(req.params.id)

    const { rows } = await client.query(
      `UPDATE staff SET ${updates.join(',')} WHERE id=$${idx} RETURNING ${PUBLIC_COLUMNS}`,
      values
    )
    await client.query('COMMIT')
    res.json(mapStaff(rows[0]))
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {})
    next(e)
  } finally {
    client.release()
  }
})

module.exports = router
