require('dotenv').config()
const express = require('express')
const cookieParser = require('cookie-parser')
const path = require('path')
const { pool, initDB } = require('./db')
const requireAuth = require('./middleware/auth')
const { ValidationError } = require('./lib/validate')
const events = require('./lib/events')

for (const name of ['JWT_SECRET', 'DATABASE_URL']) {
  if (!process.env[name]) {
    console.error(`❌ ${name} is required — copy server/.env.example to server/.env and fill it in`)
    process.exit(1)
  }
}

const isProduction = process.env.NODE_ENV === 'production'
const app = express()

app.disable('x-powered-by')
app.use(express.json({ limit: '256kb' }))
app.use(cookieParser())

// Liveness probe for the host (Render, Docker, uptime monitors). Reports
// whether the database is actually reachable, not just that Node is up.
app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1')
    res.json({
      status: 'ok',
      database: 'connected',
      version: require('../package.json').version,
      liveClients: events.subscriberCount(),
    })
  } catch {
    res.status(503).json({ status: 'degraded', database: 'unreachable' })
  }
})

// Public auth routes — no session cookie required
app.use('/api/auth', require('./routes/auth'))

// Everything below needs a valid session. Per-route manager gates live in the
// route files themselves (see middleware/requireRole.js).
app.use('/api', requireAuth)

// Live change feed. Mounted before the resource routers because it is a
// long-lived response rather than a request/response pair — see lib/events.js.
app.get('/api/events', (req, res) => events.subscribe(req, res))

app.use('/api/menu',    require('./routes/menu'))
app.use('/api/members', require('./routes/members'))
app.use('/api/orders',  require('./routes/orders'))
app.use('/api/staff',   require('./routes/staff'))
app.use('/api/summary', require('./routes/summary'))

app.use('/api', (_req, res) => res.status(404).json({ error: 'Unknown API endpoint' }))

// Serve the built React app from the same process in production
if (isProduction) {
  const distPath = path.join(__dirname, '../dist')
  app.use(express.static(distPath))
  app.get('*', (_req, res) => res.sendFile(path.join(distPath, 'index.html')))
}

const PG_UNIQUE_VIOLATION = '23505'
const PG_FOREIGN_KEY_VIOLATION = '23503'
const PG_CHECK_VIOLATION = '23514'

// Friendly text for the unique indexes a user can actually collide with.
const UNIQUE_MESSAGES = {
  members_phone_key: 'That phone number is already registered to another member',
  staff_name_key: 'A staff member with that name already exists',
}

app.use((err, _req, res, _next) => {
  if (err instanceof ValidationError) {
    return res.status(400).json({ error: err.message, field: err.field })
  }
  if (err.code === PG_UNIQUE_VIOLATION) {
    return res.status(409).json({ error: UNIQUE_MESSAGES[err.constraint] || 'That value is already in use' })
  }
  if (err.code === PG_FOREIGN_KEY_VIOLATION) {
    return res.status(400).json({ error: 'That record is still referenced by other data' })
  }
  if (err.code === PG_CHECK_VIOLATION) {
    return res.status(400).json({ error: 'That value is outside the allowed range' })
  }

  // Anything unrecognised is a bug on our side. Log it in full, but never
  // return the raw message in production — it can leak schema and query text.
  console.error('Unhandled error:', err)
  res.status(500).json({
    error: isProduction ? 'Something went wrong. Please try again.' : err.message,
  })
})

const PORT = process.env.PORT || 3001

initDB()
  .then(() => {
    const server = app.listen(PORT, () => console.log(`✓ API server → http://localhost:${PORT}`))

    // Finish in-flight requests and close the pool so a deploy or restart
    // never cuts off an order mid-write.
    for (const signal of ['SIGTERM', 'SIGINT']) {
      process.on(signal, () => {
        console.log(`\n${signal} received — shutting down`)
        // SSE responses never end on their own, so server.close() would wait
        // forever for them. Close the streams first.
        events.closeAll()
        server.close(() => pool.end().then(() => process.exit(0)))
      })
    }
  })
  .catch(err => {
    console.error('DB init failed:', err.message)
    process.exit(1)
  })
