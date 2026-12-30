// Use only synthetic hardware. Set HANDPAN_LIVE=1 to exercise the published site.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { chromium } from 'playwright'

const app = spawn(process.argv[2], [], { stdio: ['ignore', 'pipe', 'inherit'] })
const responses = createInterface({ input: app.stdout })[Symbol.asyncIterator]()
const site = 'https://handpan.pumpit.app/'
let browser
try {
  const { value: url } = await responses.next()
  assert.ok(url?.startsWith(site + '#pad='), 'missing link')
  browser = await chromium.launch({
    executablePath: process.env.HANDPAN_BROWSER,
    args: ['--mute-audio', '--disable-webgl'],
  })
  const context = await browser.newContext({ viewport: { width: 1240, height: 800 } })
  // Permission applies only to the disposable automated test context.
  await context.grantPermissions(['local-network-access'], { origin: site })
  const page = await context.newPage()
  page.setDefaultTimeout(7000)
  page.on('pageerror', (e) => console.error(e.message))
  if (process.env.HANDPAN_LIVE !== '1') {
    await page.route('**/*', (route) =>
      route.request().url() === site ? route.fulfill({ path: 'dist/index.html' }) : route.abort(),
    )
  }
  const response = await page.goto(url)
  assert.equal(response.status(), 200)
  await page.waitForSelector('#trackpad')
  assert.ok(page.url() === site, 'pairing data must immediately disappear from URL')
  assert.equal(await page.locator('h1').textContent(), 'Handpan')
  await page.keyboard.press('KeyT')
  await page.waitForFunction(() => Number(document.querySelector('.note').dataset.velocity) > 0.8)
  assert.equal(await page.locator('#map-panel').isVisible(), true)
  assert.equal(await page.locator('.note').first().getAttribute('data-hit'), '1')
  assert.equal(await page.locator('.note').nth(1).getAttribute('data-hit'), '1')
  assert.match(await page.textContent('#tap-value'), /^D3 · 9\d%$/)
  if (process.env.HANDPAN_SCREEN) await page.screenshot({ path: process.env.HANDPAN_SCREEN })
  await page.waitForSelector('.map i', { state: 'detached' })
  await page.waitForTimeout(850)
  assert.equal(await page.locator('#map-panel').isVisible(), true)
  await page.keyboard.press('Escape')
  assert.equal((await responses.next()).value, 'released')
  assert.equal(await page.locator('#map-panel').isVisible(), false)
  await page.keyboard.press('KeyT')
  await page.waitForFunction(() => document.querySelector('.note').dataset.hit === '2')
  await page.close()
  assert.equal((await responses.next()).value, 'released')
  console.log(
    'Swift → Chromium passed. Two zones, stronger attack, heartbeat, Esc, reconnect and tab close.',
  )
} finally {
  app.kill()
  await browser?.close()
}
