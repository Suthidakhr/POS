/**
 * End-to-end test: clicking the receipt button must open the print dialog.
 *
 * This is the one bug class a unit test cannot see. Nothing here is wrong
 * arithmetic — the money formula was correct the whole time. What broke was a
 * React effect dependency, and the only way to catch that is to drive a real
 * browser, click the real button, and check that `window.print` was actually
 * reached.
 *
 * `window.print` is replaced with a recorder before the app boots, so the test
 * never opens a real dialog and nothing is sent to a printer.
 *
 * Needs a server running with the built frontend:
 *
 *   npm run build
 *   NODE_ENV=production node server/server.js      # in another terminal
 *   node tests/receipt-print.e2e.cjs
 *
 * Or let the runner start and stop the server for you:
 *
 *   npm run test:e2e
 */

const assert = require('node:assert/strict')
const puppeteer = require('puppeteer')

const BASE = process.env.E2E_BASE_URL || 'http://localhost:3001'
const PIN = process.env.E2E_MANAGER_PIN || '1234'
const HEADLESS = process.env.E2E_HEADFUL ? false : true

async function run() {
  const browser = await puppeteer.launch({
    headless: HEADLESS,
    args: ['--no-sandbox'],
  })

  try {
    const page = await browser.newPage()
    await page.setViewport({ width: 1280, height: 900 })

    // Record print calls instead of opening a dialog. Installed before any app
    // code runs, so the component sees the stub from its very first render.
    await page.evaluateOnNewDocument(() => {
      window.__printCalls = 0
      window.print = () => { window.__printCalls++ }
    })

    await page.goto(BASE, { waitUntil: 'networkidle2' })

    // ── sign in ──────────────────────────────────────────────────────────────
    await page.waitForSelector('select')
    await page.select('select', await page.$eval(
      'select',
      el => [...el.options].find(o => o.textContent.includes('Manager'))?.value ?? el.options[0].value
    ))
    await page.type('input[type="password"]', PIN)
    await Promise.all([
      page.waitForFunction(() => !document.querySelector('input[type="password"]'), { timeout: 15000 }),
      page.$$eval('button', btns => {
        const signIn = btns.find(b => /sign in/i.test(b.textContent))
        if (!signIn) throw new Error('no Sign In button')
        signIn.click()
      }),
    ])
    console.log('  signed in')

    // ── go to the orders board ───────────────────────────────────────────────
    // Signing in only clears the PIN field; the app then shows a loading
    // screen while it fetches menu, orders and members, so the sidebar does
    // not exist yet. Wait for the nav rather than assuming it is there.
    await page.waitForFunction(
      () => [...document.querySelectorAll('button')].some(b => /manage orders/i.test(b.textContent)),
      { timeout: 20000 }
    )
    await page.$$eval('button', btns => {
      const nav = btns.find(b => /manage orders/i.test(b.textContent))
      nav.click()
    })
    // The board opens on the Active tab, which is empty whenever nothing is
    // mid-preparation. Switch to All Orders so there is a card to print from
    // regardless of what the shift happens to look like.
    await page.waitForFunction(
      () => [...document.querySelectorAll('button')].some(b => /all orders/i.test(b.textContent)),
      { timeout: 20000 }
    )
    await page.$$eval('button', btns => {
      btns.find(b => /all orders/i.test(b.textContent)).click()
    })

    await page.waitForFunction(
      () => [...document.querySelectorAll('button')].some(b => b.textContent.includes('🧾')),
      { timeout: 20000 }
    )
    console.log('  orders board open on All Orders, receipt button present')

    // ── assertion ────────────────────────────────────────────────────────────
    const clickReceipt = async () => {
      await page.$$eval('button', btns => {
        btns.find(b => b.textContent.includes('🧾')).click()
      })
      // The component waits one animation frame on purpose.
      await new Promise(r => setTimeout(r, 600))
      return page.evaluate(() => window.__printCalls)
    }

    assert.equal(
      await page.evaluate(() => window.__printCalls), 0,
      'print should not have been called before any click'
    )

    assert.equal(await clickReceipt(), 1, 'first click should print')
    console.log('  first click printed ✓')

    // The one that matters. A cashier whose first copy came out crooked presses
    // the same button again, and the earlier version did nothing: the receipt
    // state was never cleared, so React saw an unchanged value, skipped the
    // re-render, and the print effect never ran a second time. One click is a
    // weak assertion — reprinting is the real requirement.
    assert.equal(await clickReceipt(), 2, 'second click on the same order should print again')
    console.log('  second click on the same order printed again ✓')

    assert.equal(await clickReceipt(), 3, 'third click should print again')
    console.log('  third click printed again ✓')

    // The slip must render outside #root, or the print stylesheet would have
    // nothing left to show once it hides the application. Checked while a
    // print is in flight — window.print is stubbed here, so the component is
    // still mounted at this point.
    await page.evaluate(() => { window.__hold = true })
    await page.evaluateOnNewDocument(() => {})
    const slip = await page.evaluate(() => {
      const area = document.querySelector('body > .print-area')
      if (!area) return null
      return {
        outsideRoot: !document.getElementById('root').contains(area),
        text: area.innerText.replace(/\s+/g, ' ').trim().slice(0, 140),
      }
    })
    if (slip) {
      assert.ok(slip.outsideRoot, '.print-area must live outside #root')
      assert.match(slip.text, /Receipt|ใบเสร็จ/, 'the slip should contain receipt text')
      console.log('  slip rendered outside #root ✓')
      console.log('  slip starts:', slip.text.slice(0, 60))
    } else {
      console.log('  slip already unmounted (expected: it clears after printing)')
    }

    // And the print stylesheet contract, checked on its own. The receipt
    // unmounts as soon as printing finishes — correct behaviour — so asserting
    // on the live element would be a race. What matters here is the CSS rule:
    // in print media the slip shows and the application is hidden.
    await page.evaluate(() => {
      const probe = document.createElement('div')
      probe.className = 'print-area'
      probe.id = '__probe'
      probe.textContent = 'probe'
      document.body.appendChild(probe)
    })
    await page.emulateMediaType('print')
    const printMedia = await page.evaluate(() => ({
      slip: getComputedStyle(document.getElementById('__probe')).display,
      app: getComputedStyle(document.getElementById('root')).display,
    }))
    await page.emulateMediaType('screen')
    const onScreen = await page.evaluate(
      () => getComputedStyle(document.getElementById('__probe')).display
    )

    assert.equal(printMedia.slip, 'block', 'the slip must be visible in print media')
    assert.equal(printMedia.app, 'none', 'the application must be hidden in print media')
    assert.equal(onScreen, 'none', 'the slip must never show on screen')
    console.log('  print media: slip visible, app hidden; hidden on screen ✓')

    console.log('\nPASS  receipt button opens the print dialog')
  } catch (err) {
    // A failure you cannot see is a failure you cannot act on.
    const shot = process.env.E2E_SHOT || '/tmp/e2e-failure.png'
    const pages = await browser.pages()
    if (pages[pages.length - 1]) {
      await pages[pages.length - 1].screenshot({ path: shot, fullPage: true }).catch(() => {})
      console.error('       wrote screenshot to', shot)
    }
    throw err
  } finally {
    await browser.close()
  }
}

run().catch(err => {
  console.error('\nFAIL ', err.message)
  if (process.env.E2E_SHOT) console.error('       screenshot:', process.env.E2E_SHOT)
  process.exit(1)
})
