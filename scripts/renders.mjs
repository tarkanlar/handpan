// Regenerate offline fallback renders, selector thumbnails and app artwork
// from the actual Three.js scene with "npm run dev" running.
import { chromium } from 'playwright'
import { writeFile } from 'node:fs/promises'
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 1200 } })
  page.on('pageerror', console.error)
  await page.goto('http://127.0.0.1:5173/')
  const pictures = await page.evaluate(async () => {
    const { createPan } = await import('/src/pan.ts')
    const canvas = document.createElement('canvas')
    canvas.style.cssText = 'position:fixed;top:0;left:0;width:880px;height:880px'
    document.body.append(canvas)
    const pan = createPan(canvas, true)
    const images = {}
    const thumb = document.createElement('canvas'),
      b = thumb.getContext('2d')
    thumb.width = thumb.height = 210
    const icon = document.createElement('canvas'),
      c = icon.getContext('2d')
    icon.width = icon.height = 1024
    for (let i = 0; i < 4; i++) {
      const t = new Image()
      t.src = pan.thumbnails[i]
      await t.decode()
      b.clearRect(0, 0, 210, 210)
      b.drawImage(t, 0, 0, 210, 210)
      images['thumb-' + i + '.webp'] = thumb.toDataURL('image/webp', 0.94)
      pan.select(i)
      images['shell-' + i + '.webp'] = canvas.toDataURL('image/webp', 0.85)
      if (!i) {
        const bg = c.createLinearGradient(0, 40, 0, 930)
        bg.addColorStop(0, '#2c393f')
        bg.addColorStop(1, '#0e1114')
        c.fillStyle = bg
        c.beginPath()
        c.roundRect(84, 84, 856, 856, 188)
        c.shadowBlur = 22
        c.shadowOffsetY = 10
        c.shadowColor = '#0009'
        c.fill()
        c.shadowBlur = 40
        c.shadowOffsetY = 25
        c.drawImage(canvas, 104, 104, 816, 816)
        images['Handpan.png'] = icon.toDataURL('image/png')
      }
    }
    return images
  })
  for (const [name, data] of Object.entries(pictures))
    await writeFile('assets/' + name, Buffer.from(data.split(',')[1], 'base64'))
} finally {
  await browser.close()
}
