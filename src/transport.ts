import { $, icons } from './ui'
import type { HandpanAudio } from './audio'

type NoteEvent = { zone: number; velocity: number; model: number; at: number }
type State = 'idle' | 'armed' | 'recording' | 'playing' | 'paused'
type Perform = (zone: number, velocity: number, model: number) => void

export function transport(audio: HandpanAudio, perform: Perform, notice: (message: string) => void) {
  const record = $<HTMLButtonElement>('#record')
  const play = $<HTMLButtonElement>('#play')
  const loop = $<HTMLButtonElement>('#loop')
  const erase = $<HTMLButtonElement>('#erase')
  const clock = $('#clock')
  const canvas = $<HTMLCanvasElement>('#wave')
  const ctx = canvas.getContext('2d')!
  const signal = new Float32Array(2048)
  const events: NoteEvent[] = []
  let state: State = 'idle',
    duration = 0,
    offset = 0,
    start = 0,
    repeating = false
  let next = 0,
    timer = 0,
    anim = 0,
    lastSound = -10000
  const updating = () => state === 'playing' || state === 'recording'
  const capturing = () => state === 'armed' || state === 'recording'
  const elapsed = () => (updating() ? Math.max(0, performance.now() - start) : offset)
  function updateTime() {
    const seconds = Math.floor((state === 'idle' ? duration : elapsed()) / 1000)
    const value = [Math.floor(seconds / 60), seconds % 60]
      .map((n) => String(n).padStart(2, '0'))
      .join(':')
    if (value !== clock.textContent) clock.textContent = value
  }
  function draw() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    const live = performance.now() - lastSound < 5000
    const count = Math.floor(w / 4)
    ctx.clearRect(0, 0, w, h)
    if (live) audio.readWaveform(signal)
    const position = duration > 0 ? elapsed() / duration : 0
    for (let i = 0; i < count; i++) {
      const t = i / count
      let level = 0
      if (duration && events.length && !capturing()) {
        const bin = waveform[Math.min(waveform.length - 1, Math.floor(t * waveform.length))]
        level = bin || 0
      } else if (live) {
        for (let j = Math.floor(t * signal.length); j < ((i + 1) / count) * signal.length; j++)
          level = Math.max(level, Math.abs(signal[j]) * 0.97)
      }
      const height = Math.min(h, Math.max(2, level * h))
      ctx.fillStyle =
        duration > 0 ? (t < position ? '#f1c483' : '#939ba4') : level > 0.04 ? '#eec78f' : '#69717b'
      ctx.beginPath()
      ctx.roundRect((w - count * 4) / 2 + 1 + i * 4, (h - height) * 0.5, 2, height, 1)
      ctx.fill()
    }
    updateTime()
    anim = updating() || live ? requestAnimationFrame(draw) : 0
  }
  function refresh() {
    if (!anim) anim = requestAnimationFrame(draw)
  }
  const waveform = new Float32Array(128)
  function summarize() {
    waveform.fill(0)
    for (const ev of events) {
      const index = Math.max(0, Math.floor((ev.at / duration) * waveform.length) - 1)
      for (let j = 0; j < 20 && index + j < waveform.length; j++)
        waveform[index + j] = Math.max(waveform[index + j], ev.velocity * Math.exp(-j * 0.25))
    }
  }
  new ResizeObserver(() => {
    canvas.width = canvas.clientWidth * 2
    canvas.height = canvas.clientHeight * 2
    ctx.scale(2, 2)
    refresh()
  }).observe(canvas)
  function labels() {
    const busy = capturing()
    const running = state === 'playing'
    record.setAttribute('aria-pressed', String(busy))
    record.querySelector('span')!.textContent = busy ? 'Stop' : 'Record'
    record.title = busy
      ? 'Stop recording (R)'
      : duration
        ? 'Clear this take to record again'
        : 'Record (R)'
    record.setAttribute('aria-label', busy ? 'Stop recording' : 'Record')
    record.disabled = !busy && duration > 0
    play.disabled = !duration || busy
    erase.disabled = !duration || busy
    play.innerHTML = running ? icons.pause : icons.play
    play.title = running ? 'Pause (P)' : 'Play recording (P)'
    play.setAttribute('aria-label', running ? 'Pause' : 'Play recording')
    loop.setAttribute('aria-pressed', String(repeating))
    refresh()
  }
  function stop() {
    clearTimeout(timer)
    offset = next = 0
    state = 'idle'
    labels()
  }
  function schedule() {
    if (state !== 'playing') return
    const now = performance.now()
    const t = now - start
    if (t >= duration) {
      if (!repeating) {
        stop()
        return
      }
      start += duration * Math.floor(t / duration)
      next = 0
    }
    while (next < events.length && events[next].at <= now - start + 1) {
      const ev = events[next++]
      if (now - start - ev.at < 110) perform(ev.zone, ev.velocity, ev.model)
    }
    timer = window.setTimeout(
      schedule,
      Math.max(1, start + (events[next]?.at ?? duration) - performance.now()),
    )
  }
  record.onclick = () => {
    if (capturing()) {
      if (events.length) {
        duration = Math.max(elapsed(), events.at(-1)!.at + 60, 250)
        summarize()
      }
      stop()
    } else {
      state = 'armed'
      notice('Recording starts on your first note')
      labels()
    }
  }
  play.onclick = () => {
    if (state === 'playing') {
      offset = Math.min(duration - 1, elapsed())
      clearTimeout(timer)
      state = 'paused'
      audio.silence()
    } else {
      start = performance.now() - offset
      state = 'playing'
      schedule()
    }
    labels()
  }
  loop.onclick = () => {
    repeating = !repeating
    labels()
  }
  erase.onclick = () => {
    stop()
    audio.silence()
    events.length = 0
    duration = 0
    labels()
    notice('Recording cleared')
  }
  labels()
  return {
    add(zone: number, velocity: number, model: number) {
      if (!capturing()) return
      if (state === 'armed') {
        state = 'recording'
        start = performance.now()
        notice('')
        refresh()
      }
      const hit = { zone, velocity, model, at: events.length ? elapsed() : 0 }
      events.push(hit)
      return (strength: number) => {
        hit.velocity = strength
        if (!capturing()) summarize()
      }
    },
    sound() {
      lastSound = performance.now()
      refresh()
    },
    get recording() {
      return capturing()
    },
    get playing() {
      return state === 'playing'
    },
    pause() {
      if (state === 'playing') play.click()
    },
  }
}
