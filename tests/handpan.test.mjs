import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { instruments, keys, pitchName, trackpadZone, dynamic } from '../src/instruments.ts'

test('absolute trackpad regions use the same physical ordering as the keys', () => {
  let cells = []
  for (const y of [0.12, 0.5, 0.88]) {
    for (const x of [0.12, 0.5, 0.88]) {
      cells.push(keys[trackpadZone(x, y)])
    }
  }
  assert.equal(cells.join(''), 'QWEASDZXC')
  assert.equal(trackpadZone(1, 1), 4)
  assert.equal(trackpadZone(0, 0), 8)
  assert.ok(dynamic(0.6, 0.15) < dynamic(0.6, 0.85))
  assert.equal(dynamic(1, 1), 1)
  assert.equal(pitchName(58), 'B♭3')
  for (const item of instruments) {
    assert.equal(new Set(item.notes).size, 9)
    assert.equal(Math.min(...item.notes), item.notes[0])
  }
})

test('offline instrument, playing, recording and mobile layout', { timeout: 90000 }, async (t) => {
  const browser = await chromium.launch({ args: ['--mute-audio', '--enable-unsafe-swiftshader'] })
  t.after(() => browser.close())
  const errors = []
  async function createPage(width, height, withGL, simulateMac = false) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: !withGL })
    page.setDefaultTimeout(7500)
    page.on('pageerror', (e) => errors.push(String(e)))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    page.on('request', (req) => {
      if (req.url().startsWith('http')) errors.push('Network: ' + req.url())
    })
    if (simulateMac) {
      await page.addInitScript(() => {
        window.webkit = {
          messageHandlers: {
            trackpad: { postMessage: (active) => window.handpanNativeMode(active, active) },
          },
        }
      })
    }
    await page.addInitScript((gl) => {
      if (!gl) {
        const get = HTMLCanvasElement.prototype.getContext
        HTMLCanvasElement.prototype.getContext = function (name, ...args) {
          return name === 'webgl2' ? null : get.call(this, name, ...args)
        }
      }
      const make = AudioContext.prototype.createAnalyser
      AudioContext.prototype.createAnalyser = function () {
        window.analyser = make.call(this)
        return window.analyser
      }
    }, withGL)
    await page.goto(pathToFileURL('dist/index.html').href)
    await page.waitForSelector('.note')
    await page.evaluate(() => document.fonts.ready)
    assert.equal(await page.locator('#fallback').isHidden(), withGL)
    return page
  }
  const main = await createPage(1240, 800, true)
  assert.equal(await main.title(), 'Handpan · Pumpit.app')
  assert.equal(await main.locator('h1').textContent(), 'Handpan')
  const banner = main.locator('a.pumpit')
  assert.equal(await banner.getAttribute('href'), 'https://pumpit.app/')
  assert.equal(await banner.getAttribute('target'), '_blank')
  if (await banner.locator('img').count()) {
    assert.ok(
      await banner
        .locator('img')
        .evaluateAll(
          (imgs) => imgs.length === 2 && imgs.every((img) => img.complete && img.naturalWidth > 0),
        ),
    )
  } else {
    assert.equal(await banner.locator('.pumpit-credit').innerText(), 'pumpit.app')
  }
  assert.ok(
    await banner.evaluate((link) =>
      link.getAnimations({ subtree: true }).some((a) => a.playState === 'running'),
    ),
  )
  await main.emulateMedia({ reducedMotion: 'reduce' })
  assert.equal(
    await banner
      .locator('.ribbons path')
      .first()
      .evaluate((path) => getComputedStyle(path).animationName),
    'none',
  )
  await main.emulateMedia({ reducedMotion: 'no-preference' })
  const hits = (page) =>
    page.locator('.note').evaluateAll((ns) => ns.map((n) => Number(n.dataset.hit ?? 0)))
  await main.locator('.note').first().click()
  await main.waitForFunction(() => {
    const samples = new Float32Array(512)
    window.analyser?.getFloatTimeDomainData(samples)
    return samples.some((v) => Math.abs(v) > 0.001)
  })
  assert.deepEqual(await hits(main), [1, 0, 0, 0, 0, 0, 0, 0, 0])
  for (const key of keys.slice(1)) await main.keyboard.press('Key' + key)
  assert.deepEqual(await hits(main), Array(9).fill(1))
  await main.keyboard.press('Digit3')
  assert.equal(await main.locator('.pitch').first().textContent(), 'C3')
  await main.keyboard.press('Space')
  await main.close()
  const tap = await createPage(1240, 800, false, true)
  assert.equal(await tap.locator('#get-mac').count(), 0)
  await tap.keyboard.press('KeyT')
  await tap.locator('#map-panel').waitFor()
  await tap.waitForFunction(() => window.analyser?.context.currentTime > 0.1)
  const measure = async (hard) =>
    tap.evaluate(async (firm) => {
      const contact = { id: 'f', x: 0.5, y: 0.5 }
      const wait = (ms) => new Promise((r) => setTimeout(r, ms))
      window.handpanTouches([{ ...contact, phase: 'began', force: 0.14 }])
      await wait(9)
      window.handpanTouches([{ ...contact, phase: 'moved', force: firm ? 0.84 : 0.14 }])
      await wait(50)
      window.handpanTouches([{ ...contact, phase: 'ended' }])
      await wait(42)
      const wave = new Float32Array(2048)
      window.analyser.getFloatTimeDomainData(wave)
      return Math.sqrt(wave.reduce((sum, value) => sum + value * value, 0) / wave.length)
    }, hard)
  const soft = await measure(false)
  await tap.keyboard.press('Space')
  await tap.waitForTimeout(140)
  const firm = await measure(true)
  console.log('Same note RMS with simulated soft and firm contact', soft.toFixed(4), firm.toFixed(4))
  assert.ok(soft > 0.001 && firm > soft * 2)
  assert.deepEqual(await hits(tap), [2, 0, 0, 0, 0, 0, 0, 0, 0])
  await tap.keyboard.press('Escape')
  assert.equal(await tap.isVisible('#map-panel'), false)
  await tap.evaluate(() =>
    window.handpanTouches([{ id: 'unused', phase: 'began', x: 0.5, y: 0.5, force: 1 }]),
  )
  assert.deepEqual(await hits(tap), [2, 0, 0, 0, 0, 0, 0, 0, 0])
  await tap.close()
  const page = await createPage(1240, 800, false)
  for (const i of [1, 3, 2, 0]) {
    await page.locator('.choice').nth(i).click()
    assert.deepEqual(await page.locator('.pitch').allTextContents(), instruments[i].notes.map(pitchName))
  }
  for (const note of await page.locator('.note').all()) await note.tap()
  assert.deepEqual(await hits(page), Array(9).fill(1))
  await page.click('#mute')
  assert.equal(await page.inputValue('#volume'), '0')
  await page.click('#mute')
  assert.equal(await page.inputValue('#volume'), '80')
  await page.locator('#sustain').press('Home')
  assert.equal(await page.inputValue('#sustain'), '0')
  await page.click('#reset')
  assert.equal(await page.inputValue('#sustain'), '65')
  await page.locator('.toggle').last().click()
  assert.ok(await page.locator('.note kbd').first().isVisible())
  await page.click('#help')
  assert.ok(await page.isVisible('#guide'))
  await page.keyboard.press('Escape')
  await page.click('#trackpad')
  const b = await page.locator('.note').first().boundingBox()
  await page.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.5)
  assert.equal((await hits(page))[0], 2)
  await page.keyboard.press('Escape')
  assert.equal(await page.getAttribute('#trackpad', 'aria-pressed'), 'false')
  await page.click('#record')
  await page.keyboard.press('KeyQ')
  await page.waitForTimeout(100)
  await page.keyboard.press('KeyW')
  await page.waitForTimeout(100)
  await page.click('#record')
  assert.ok(await page.isEnabled('#play'))
  await page.click('#loop')
  await page.click('#play')
  await page.waitForFunction(() => Number(document.querySelectorAll('.note')[8].dataset.hit) >= 4)
  await page.keyboard.press('KeyP')
  await page.click('#erase')
  assert.ok(await page.isDisabled('#play'))
  assert.ok(await page.isEnabled('#record'))
  for (const [width, height] of [
    [320, 568],
    [375, 667],
    [390, 844],
    [768, 590],
    [1000, 700],
    [1366, 768],
  ]) {
    await page.setViewportSize({ width, height })
    const cut = await page.evaluate(() =>
      [...document.querySelectorAll('header,.choice,#pan,.transport,#erase,.pumpit,.pumpit-brand')]
        .filter((el) => {
          const r = el.getBoundingClientRect()
          return (
            r.left < -0.5 || r.right > innerWidth + 0.5 || r.top < -0.5 || r.bottom > innerHeight + 0.5
          )
        })
        .map((el) => el.id || el.className),
    )
    assert.deepEqual(cut, [], width + 'px viewport')
  }
  assert.deepEqual(errors, [])
})
