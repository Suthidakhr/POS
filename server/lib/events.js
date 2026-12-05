// Server-Sent Events fan-out.
//
// One cafe runs one Express process, so the subscriber list is just a Set of
// open responses in memory — no broker, no extra dependency. If you ever run
// more than one instance behind a load balancer this has to become a shared
// channel (Postgres LISTEN/NOTIFY is the obvious fit, since the database is
// already there), because a client connected to instance A would otherwise
// never hear about a write that landed on instance B.
//
// Events carry the change itself, not a "something changed" ping. A busy
// counter would otherwise have every device refetching the whole order history
// on every status tap.

const HEARTBEAT_MS = 25_000

/** @type {Set<import('express').Response>} */
const clients = new Set()

function write(res, event, data) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
}

/**
 * Registers an SSE response and keeps it open until the client disconnects.
 * Returns nothing — the response is intentionally never ended by the server.
 */
function subscribe(req, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    // Tells nginx and similar not to buffer, which would hold events back
    // until the buffer filled.
    'X-Accel-Buffering': 'no',
  })
  res.flushHeaders?.()

  clients.add(res)
  write(res, 'connected', { at: new Date().toISOString() })

  // A comment line keeps proxies and load balancers from reaping an idle
  // connection. EventSource ignores comments.
  const heartbeat = setInterval(() => {
    try { res.write(': ping\n\n') } catch { /* cleaned up below */ }
  }, HEARTBEAT_MS)

  const cleanup = () => {
    clearInterval(heartbeat)
    clients.delete(res)
  }
  req.on('close', cleanup)
  res.on('error', cleanup)
}

/**
 * Broadcasts to every connected client. Always call this *after* COMMIT —
 * a subscriber that reacts by reading the database must not see a state the
 * transaction has not published yet.
 *
 * @param {string} event  e.g. 'order:created'
 * @param {object} data   the change itself, already in API (camelCase) shape
 */
function publish(event, data) {
  for (const res of clients) {
    try {
      write(res, event, data)
    } catch {
      clients.delete(res)
    }
  }
}

/** Closes every stream. Called during graceful shutdown. */
function closeAll() {
  for (const res of clients) {
    try { res.end() } catch { /* already gone */ }
  }
  clients.clear()
}

const subscriberCount = () => clients.size

module.exports = { subscribe, publish, closeAll, subscriberCount }
