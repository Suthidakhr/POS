const { Router } = require('express')
const bcrypt = require('bcrypt')
const jwt = require('jsonwebtoken')
const { pool } = require('../db')
const v = require('../lib/validate')

const router = Router()

const MAX_ATTEMPTS = 5
const LOCKOUT_MS = 15 * 60 * 1000
const SESSION_MS = 24 * 60 * 60 * 1000

// staffId → { count, lockedUntil }. Deliberately in-memory: a single-process
// deployment, and a restart clearing a lockout is an acceptable trade for
// having no extra table. Move to the database if you run more than one
// instance behind a load balancer.
const failedAttempts = new Map()

function cookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
  }
}

// Names only — populates the login dropdown before anyone is authenticated.
router.get('/staff', async (req, res, next) => {
  try {
    const { rows } = await pool.query('SELECT id, name FROM staff WHERE active=true ORDER BY name')
    res.json(rows)
  } catch (e) { next(e) }
})

router.get('/me', (req, res) => {
  const token = req.cookies?.session
  if (!token) return res.status(401).json({ error: 'Not authenticated' })
  try {
    const user = jwt.verify(token, process.env.JWT_SECRET)
    res.json({ id: user.id, name: user.name, role: user.role })
  } catch {
    res.status(401).json({ error: 'Session expired' })
  }
})

router.post('/login', async (req, res, next) => {
  try {
    const name = v.string(req.body?.name, 'name', { max: 100 })
    const pin = v.string(String(req.body?.pin ?? ''), 'pin', { min: 1, max: 12 })

    const { rows } = await pool.query('SELECT * FROM staff WHERE name=$1 AND active=true', [name])
    // Same message for an unknown name, an inactive account, and a wrong PIN,
    // so the login screen cannot be used to enumerate staff.
    if (!rows.length) return res.status(401).json({ error: 'Invalid name or PIN' })

    const staff = rows[0]
    const record = failedAttempts.get(staff.id) || { count: 0, lockedUntil: null }

    if (record.lockedUntil && Date.now() < record.lockedUntil) {
      const mins = Math.ceil((record.lockedUntil - Date.now()) / 60000)
      return res.status(429).json({ error: `Account locked. Try again in ${mins} minute${mins !== 1 ? 's' : ''}.` })
    }

    if (!await bcrypt.compare(pin, staff.pin_hash)) {
      const count = record.count + 1
      const lockedUntil = count >= MAX_ATTEMPTS ? Date.now() + LOCKOUT_MS : null
      failedAttempts.set(staff.id, { count, lockedUntil })
      if (lockedUntil) {
        return res.status(429).json({ error: `Account locked for 15 minutes after ${MAX_ATTEMPTS} failed attempts.` })
      }
      return res.status(401).json({ error: 'Invalid name or PIN' })
    }

    failedAttempts.delete(staff.id)

    const token = jwt.sign(
      { id: staff.id, name: staff.name, role: staff.role },
      process.env.JWT_SECRET,
      { expiresIn: '24h' }
    )
    res.cookie('session', token, { ...cookieOptions(), maxAge: SESSION_MS })
    res.json({ id: staff.id, name: staff.name, role: staff.role })
  } catch (e) { next(e) }
})

router.post('/logout', (req, res) => {
  res.clearCookie('session', cookieOptions())
  res.json({ ok: true })
})

module.exports = router
