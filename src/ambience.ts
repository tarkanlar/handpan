// Light catches scattered flecks around the edge of the instrument.
// This layer only redraws on resize, leaving the GPU idle between strikes.
export function ambience(canvas: HTMLCanvasElement, pan: HTMLElement) {
  const ctx = canvas.getContext('2d')!
  function draw() {
    const ratio = Math.min(devicePixelRatio, 2)
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    canvas.width = w * ratio
    canvas.height = h * ratio
    ctx.scale(ratio, ratio)
    const rect = pan.getBoundingClientRect()
    const cx = rect.x + rect.width / 2,
      cy = rect.y + rect.height / 2,
      rad = rect.width * 0.5
    let seed = 826113
    const random = () => {
      seed ^= seed << 13
      seed ^= seed >>> 17
      seed ^= seed << 5
      return (seed >>> 0) / 4294967296
    }
    ctx.save()
    ctx.translate(cx, cy)
    ctx.scale(1, 0.97)
    for (let i = 0; i < 470; i++) {
      const angle = Math.PI * 2 * random()
      const t = random(),
        distance = rad * (0.97 + 0.6 * t * t)
      const x = Math.cos(angle) * distance,
        y = Math.sin(angle) * distance
      const size = 0.25 + 0.92 * random() ** 3
      const intensity = (0.16 + 0.56 * random()) * (1 - t) * Math.min(1, rad / 240)
      ctx.fillStyle = `rgba(247,203,139,${intensity})`
      ctx.beginPath()
      ctx.arc(x, y, size, 0, Math.PI * 2)
      ctx.fill()
      if (size > 0.72) {
        const flare = ctx.createRadialGradient(x, y, 0, x, y, size * 6)
        flare.addColorStop(0, `rgba(252,189,87,${intensity * 0.36})`)
        flare.addColorStop(1, 'rgba(239,184,100,0)')
        ctx.fillStyle = flare
        ctx.fillRect(x - 8, y - 8, 16, 16)
      }
    }
    ctx.restore()
  }
  const observer = new ResizeObserver(draw)
  observer.observe(canvas)
  observer.observe(pan)
}
