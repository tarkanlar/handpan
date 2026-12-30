import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { test } from 'node:test'
import { chromium } from 'playwright'

test('Handpan Link plays pressure-sensitive taps only while armed', { timeout: 30000 }, async (t) => {
  const site = 'https://handpan.pumpit.app/'
  const token = '0123456789abcdef0123456789abcdef'
  const endpoint = 'ws://127.0.0.1:52714/'
  const browser = await chromium.launch({ args: ['--mute-audio', '--disable-webgl'] })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1240, height: 800 } })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))

  // Simulate both ends. Never contact the live site or a local device.
  await page.route('**/*', (route) => {
    if (route.request().url() === site) return route.fulfill({ path: 'dist/index.html' })
    errors.push('Unexpected request: ' + route.request().url())
    return route.abort()
  })
  let socket
  const commands = []
  const events = new EventEmitter()
  await page.routeWebSocket(/.*/, (ws) => {
    socket = ws
    if (ws.url() !== endpoint) errors.push('Unexpected socket: ' + ws.url())
    ws.onClose(() => events.emit('closed'))
    let paired = false
    ws.onMessage((message) => {
      if (message === 'ping') return ws.send('pong')
      commands.push(message)
      if (message === 'pair ' + token) {
        paired = true
        ws.send('paired')
      } else if (paired && message === 'start') ws.send('active')
      else if (paired && message === 'stop') events.emit('stop')
      else errors.push('Unexpected message: ' + message)
    })
  })
  await page.goto(site + '#pad=52714.' + token)
  await page.waitForSelector('.note')
  assert.equal(page.url(), site)
  assert.equal(await page.locator('#get-mac').count(), 0)
  assert.equal(socket, undefined, 'The link should wait for a user gesture')

  const map = page.locator('#map-panel')
  const markers = page.locator('.map i')
  const center = page.locator('.note').first()
  const hits = () => page.locator('.note').evaluateAll((ns) => ns.map((n) => Number(n.dataset.hit ?? 0)))
  const send = (...contacts) => socket.send(JSON.stringify(contacts))
  const arm = async () => {
    await page.keyboard.press('KeyT')
    await map.waitFor({ state: 'visible' })
    assert.equal(commands.at(-1), 'start')
  }
  const released = async () => {
    await map.waitFor({ state: 'hidden' })
    assert.equal(await markers.count(), 0)
    assert.equal(await page.getAttribute('#trackpad', 'aria-pressed'), 'false')
  }
  const release = async (action) => {
    const signal = AbortSignal.timeout(5000)
    await Promise.all([once(events, 'stop', { signal }), once(events, 'closed', { signal }), action()])
    await released()
  }
  await arm()
  assert.deepEqual(commands, ['pair ' + token, 'start'])
  const soft = { id: 'p1', phase: 'began', x: 0.5, y: 0.5, force: 0.15 }
  const edge = { id: 'p2', phase: 'began', x: 0.1, y: 0.1, force: 0.6 }
  send(soft, edge)
  await markers.nth(1).waitFor()
  assert.deepEqual(await hits(), [1, 0, 0, 0, 0, 0, 0, 0, 1])
  const initial = Number(await center.getAttribute('data-velocity'))
  assert.ok(initial > 0 && initial < 0.25)

  // A stronger onset updates the same voice even if that finger moves.
  send({ ...soft, phase: 'moved', x: 0.9, force: 0.85 }, { ...edge, phase: 'ended' })
  await markers.nth(1).waitFor({ state: 'detached' })
  assert.ok(Number(await center.getAttribute('data-velocity')) > 0.8)
  assert.equal(await page.textContent('#tap-value'), 'D3 · 85%')
  assert.equal(await markers.count(), 1)
  // macOS Tap to Click can also send mouse input at the current cursor.
  const box = await center.boundingBox()
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  assert.deepEqual(await hits(), [1, 0, 0, 0, 0, 0, 0, 0, 1])
  send({ ...soft, phase: 'ended' })
  await markers.first().waitFor({ state: 'detached' })
  send(soft)
  await markers.first().waitFor()
  assert.equal(await center.getAttribute('data-hit'), '2')
  await release(() => page.keyboard.press('Escape'))
  await arm()
  send(edge)
  await markers.first().waitFor()
  await release(() => page.evaluate(() => window.dispatchEvent(new Event('blur'))))
  await arm()
  await release(() => send({ ...soft, force: 1.5 }))
  assert.deepEqual(await hits(), [2, 0, 0, 0, 0, 0, 0, 0, 2])
  await arm()
  await socket.close({ code: 1011, reason: 'Helper stopped' })
  await released()
  assert.deepEqual(errors, [])
})
