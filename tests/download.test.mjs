import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium } from 'playwright'
import pkg from '../package.json' with { type: 'json' }
import { instruments, pitchName, trackpadZone } from '../src/instruments.ts'

test(
  'Mac source and build instructions match the release and keep browser glide available',
  { timeout: 30000 },
  async (t) => {
    const site = 'https://handpan.pumpit.app/'
    const repo = 'https://github.com/tarkanlar/handpan'
    const tag = `v${pkg.version}`
    const command = 'npm ci && npm run mac && open Handpan.app'
    const browser = await chromium.launch({ args: ['--mute-audio', '--disable-webgl'] })
    t.after(() => browser.close())
    const page = await browser.newPage({ viewport: { width: 1240, height: 800 } })
    page.setDefaultTimeout(6000)
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'platform', { value: 'MacIntel' })
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (text) => {
            window.copied = text
          },
        },
      })
      window.micRequests = 0
      Object.defineProperty(navigator, 'mediaDevices', {
        value: {
          getUserMedia: async () => {
            window.micRequests++
            throw new DOMException('Unexpected microphone request', 'NotAllowedError')
          },
        },
      })
    })
    await page.routeWebSocket(/.*/, (ws) => {
      errors.push('Unexpected connection: ' + ws.url())
      return ws.close()
    })
    await page.route('**/*', (route) => {
      const url = route.request().url()
      if (url === site) return route.fulfill({ path: 'dist/index.html' })
      errors.push('Unexpected request: ' + url)
      return route.abort()
    })
    await page.goto(site)
    await page.locator('#get-mac').waitFor()
    assert.equal(
      await page.evaluate(() => 'handpanTouches' in window || 'handpanNativeMode' in window),
      false,
    )
    const dialog = page.locator('#pad-options')
    const trackpad = page.locator('#trackpad')
    const download = dialog.locator('#download-mac')
    const pitches = dialog.locator('.map span')
    await page.click('#get-mac')
    await download.waitFor()
    assert.deepEqual(await pitches.allTextContents(), instruments[0].notes.map(pitchName))
    const guide = dialog.locator('#github-mac')
    assert.equal(await download.evaluate((a) => a.href), `${repo}/archive/refs/tags/${tag}.zip`)
    assert.equal(await guide.evaluate((a) => a.href), `${repo}/blob/${tag}/README.md#build-on-a-mac`)
    // Check that both links are actionable without contacting GitHub.
    await download.click({ trial: true })
    await guide.click({ trial: true })
    assert.equal(await dialog.locator('#build-command').innerText(), command)
    assert.equal(await page.evaluate(() => window.copied), undefined)
    await dialog.locator('#copy-command').click()
    assert.equal(await page.evaluate(() => window.copied), command)
    assert.equal(await dialog.locator('#open-mac').count(), 0)
    assert.match(await dialog.innerText(), /works offline/)
    assert.equal(await page.locator('#listen').count(), 0)
    await page.click('#pad-close')
    await dialog.waitFor({ state: 'hidden' })

    await page.keyboard.press('Digit2')
    await page.keyboard.press('KeyT')
    await dialog.waitFor()
    assert.deepEqual(await pitches.allTextContents(), instruments[1].notes.map(pitchName))
    const positions = await pitches.evaluateAll((labels) =>
      labels.map((label) => {
        const pad = label.parentElement.getBoundingClientRect()
        const box = label.getBoundingClientRect()
        return [
          (box.x + box.width / 2 - pad.x) / pad.width,
          (box.y + box.height / 2 - pad.y) / pad.height,
        ]
      }),
    )
    positions.forEach(([x, y], i) => assert.equal(trackpadZone(x, y), i))
    await page.keyboard.press('KeyG')
    await dialog.waitFor({ state: 'hidden' })
    const center = page.locator('.note').first()
    await center.hover()
    assert.equal(await center.getAttribute('data-hit'), '1')
    await page.keyboard.press('Escape')
    assert.equal(await trackpad.getAttribute('aria-pressed'), 'false')
    await trackpad.click()
    assert.equal(await trackpad.getAttribute('aria-pressed'), 'true')
    await center.hover()
    assert.equal(await center.getAttribute('data-hit'), '2')
    await page.keyboard.press('Escape')
    assert.equal(await trackpad.getAttribute('aria-pressed'), 'false')
    assert.equal(await page.evaluate(() => window.micRequests), 0)
    // A bookmark from the old Mac app must behave like a regular visit.
    await page.goto('about:blank')
    await page.goto(site + '#pad=52714.' + '0'.repeat(32))
    await page.locator('#get-mac').waitFor()
    await page.keyboard.press('KeyT')
    await dialog.waitFor()
    assert.equal(await page.isVisible('#map-panel'), false)
    assert.deepEqual(errors, [])
  },
)

test('mobile visitors can open Mac build instructions and return to screen taps', async (t) => {
  const site = 'https://handpan.pumpit.app/'
  const browser = await chromium.launch({ args: ['--mute-audio', '--disable-webgl'] })
  t.after(() => browser.close())
  const page = await browser.newPage({
    viewport: { width: 375, height: 740 },
    hasTouch: true,
    isMobile: true,
  })
  page.setDefaultTimeout(6000)
  await page.route('**/*', (route) =>
    route.request().url() === site ? route.fulfill({ path: 'dist/index.html' }) : route.abort(),
  )
  await page.goto(site + '#mac')
  await page.locator('#pad-options').waitFor()
  assert.equal(await page.locator('#open-mac').count(), 0)
  await page.getByText('Play on screen').tap()
  assert.equal(await page.isVisible('#trackpad'), false)
  assert.ok(await page.isVisible('#get-mac'))
  await page.locator('.note').first().tap()
  assert.equal(await page.locator('.note').first().getAttribute('data-hit'), '1')
  for (const width of [320, 360, 371, 375, 390, 420, 480, 768, 1024]) {
    await page.setViewportSize({ width, height: 760 })
    const brand = await page.locator('.brand').boundingBox()
    const tools = await page.locator('.tools').boundingBox()
    assert.ok(
      brand.x + brand.width <= tools.x && tools.x + tools.width <= width,
      'header fits at ' + width,
    )
  }
})
