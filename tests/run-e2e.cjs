/**
 * Boots the production server, runs the end-to-end tests against it, and shuts
 * it down again — so `npm run test:e2e` is one command rather than two
 * terminals.
 *
 * Runs in production mode on purpose: that is the mode Express serves the built
 * frontend in, and it is what the live deployment runs. A dev-server run would
 * also double-invoke React effects under StrictMode, which changes the very
 * timing these tests are about.
 *
 * Needs server/.env with a reachable DATABASE_URL, and at least one order in
 * the database to print.
 */

const { spawn } = require('node:child_process')
const path = require('node:path')

const ROOT = path.join(__dirname, '..')
const PORT = process.env.PORT || 3001
const BASE = `http://localhost:${PORT}`
const SUITES = ['receipt-print.e2e.cjs']

const wait = ms => new Promise(r => setTimeout(r, ms))

async function waitForHealth(timeoutMs = 40000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE}/api/health`)
      if (res.ok) return (await res.json())
    } catch { /* not up yet */ }
    await wait(500)
  }
  throw new Error(`server did not become healthy at ${BASE} within ${timeoutMs}ms`)
}

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd: ROOT, stdio: 'inherit', ...opts })
    child.on('exit', code => (code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}`))))
    child.on('error', reject)
  })
}

async function main() {
  console.log('building…')
  await run('npm', ['run', 'build'], { stdio: ['ignore', 'ignore', 'inherit'] })

  console.log(`starting server on ${PORT}…`)
  const server = spawn('node', ['server.js'], {
    cwd: path.join(ROOT, 'server'),
    env: { ...process.env, NODE_ENV: 'production', PORT: String(PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  const serverLog = []
  server.stdout.on('data', d => serverLog.push(d.toString()))
  server.stderr.on('data', d => serverLog.push(d.toString()))

  const stop = () => { if (!server.killed) server.kill('SIGTERM') }
  process.on('exit', stop)
  process.on('SIGINT', () => { stop(); process.exit(130) })

  let failed = false
  try {
    const health = await waitForHealth()
    console.log(`server up: v${health.version}, database ${health.database}\n`)

    for (const suite of SUITES) {
      console.log(`── ${suite} ${'─'.repeat(Math.max(0, 54 - suite.length))}`)
      await run('node', [path.join('tests', suite)], {
        env: { ...process.env, E2E_BASE_URL: BASE },
      })
      console.log('')
    }
  } catch (err) {
    failed = true
    console.error(`\n${err.message}`)
    if (serverLog.length) {
      console.error('\nserver output:')
      console.error(serverLog.join('').split('\n').map(l => `  ${l}`).join('\n'))
    }
  } finally {
    stop()
    // Give SIGTERM a moment to drain before the process group goes away.
    await wait(500)
  }

  process.exit(failed ? 1 : 0)
}

main()
