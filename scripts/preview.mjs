import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--mute-audio'] })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.on('pageerror', (m) => console.log('Error', m))
  page.on('console', (m) => {
    if (m.type() !== 'debug') console.log(m.text().slice(0, 600))
  })
  await page.goto(pathToFileURL('dist/index.html').href)
  await page.waitForSelector('#trackpad')
  await page.evaluate(() => document.fonts.ready)
  for (const [w, h] of [
    [1440, 900],
    [1240, 800],
    [390, 844],
    [768, 590],
    [1024, 768],
    [320, 568],
  ]) {
    await page.setViewportSize({ width: w, height: h })
    await page.waitForTimeout(330)
    console.log(
      w,
      h,
      await page.evaluate(() => [
        document.body.scrollWidth,
        document.body.scrollHeight,
        document.querySelector('#pan').getBoundingClientRect().width,
        document.querySelector('#fallback').hidden,
        document.querySelector('.workspace').getBoundingClientRect().height,
      ]),
    )
    await page.screenshot({ path: '/tmp/handpan-' + w + '.png' })
  }
  await page.setViewportSize({ width: 1240, height: 800 })
  await page.locator('.choice').nth(1).click()
  await page.locator('.toggle').nth(1).click()
  await page.waitForTimeout(500)
  await page.screenshot({ path: '/tmp/handpan-bronze.png' })
} finally {
  await browser.close()
}
