import './style.css'
import { HandpanAudio } from './audio'
import { browserPad, type Contact } from './browserPad'
import { ambience } from './ambience'
import { instruments, layout, keys, dynamic, pitchName, trackpadZone } from './instruments'
import { createPan, hitTest } from './pan'
import { transport } from './transport'
import { $, defaults, icons, shells, template, type Param } from './ui'

type Channel = { postMessage: (active: boolean) => void }
declare global {
  interface Window {
    webkit?: { messageHandlers?: { trackpad?: Channel; fullscreen?: Channel } }
    handpanNativeMode?: (active: boolean, sensor?: boolean) => void
    handpanTouches?: (touches: Contact[]) => void
    handpanNativeFullscreen?: (active: boolean) => void
  }
}
const bridge = window.webkit?.messageHandlers
const native = !!bridge?.trackpad
const link = browserPad({
  active: () => showMode(true, true),
  contacts: (batch) => window.handpanTouches?.(batch),
  released: (error) => {
    showMode(false)
    if (error) {
      $('#instructions').textContent = 'Mac link unavailable  ·  Press T to retry or G to glide'
      notice(error)
    }
  },
})
const offerMac = !native && !link && location.protocol !== 'file:'
const touchOnly = offerMac && navigator.maxTouchPoints > 0 && !matchMedia('(any-pointer: fine)').matches
const studio = $('#studio')
studio.innerHTML = template(native, !!link, offerMac, touchOnly)
const audio = new HandpanAudio()
const face = $('#pan')
const notes = [...document.querySelectorAll<HTMLButtonElement>('.note')]
const choices = [...document.querySelectorAll<HTMLButtonElement>('.choice')]
const mapNotes = [...document.querySelectorAll<HTMLElement>('#map-panel .map span')]
const previewNotes = [...document.querySelectorAll<HTMLElement>('#pad-options .map span')]
const help = $<HTMLDialogElement>('#guide')
const options = document.querySelector<HTMLDialogElement>('#pad-options')
const trackpad = $<HTMLButtonElement>('#trackpad')
const fallback = $<HTMLImageElement>('#fallback')
let mode = false,
  tapping = false,
  model = 0,
  snackTimeout = 0
let pan: ReturnType<typeof createPan> | undefined

function notice(message: string) {
  const snack = $('#snack')
  clearTimeout(snackTimeout)
  snack.textContent = message
  snack.hidden = !message
  snackTimeout = window.setTimeout(() => (snack.hidden = true), message.length > 65 ? 7000 : 2250)
}
const unlock = () => {
  void audio.unlock().catch(() => notice('Audio paused. Tap the handpan to enable it.'))
}
window.addEventListener('pointerdown', unlock, { capture: true })
window.addEventListener('keydown', unlock, { capture: true })
const values = { ...defaults }
let beforeMute = 80
function setting(key: Param, value: number) {
  const input = $<HTMLInputElement>('#' + key)
  input.value = String(value)
  input.setAttribute('aria-valuetext', value + '%')
  input.style.setProperty('--value', value + '%')
  values[key] = value
  if (key !== 'volume') $('#' + key + '-value').textContent = value + '%'
  switch (key) {
    case 'volume': {
      if (value > 0) beforeMute = value
      audio.setVolume(value / 100)
      const mute = $('#mute')
      mute.innerHTML = value ? icons.volume : icons.muted
      mute.title = value ? 'Mute' : 'Unmute'
      mute.setAttribute('aria-label', mute.title)
      break
    }
    case 'reverb':
      audio.setReverb(value / 100)
      break
    case 'sustain':
      audio.setSustain(value / 100)
      break
  }
}
for (const param of Object.keys(defaults) as Param[]) {
  const input = $<HTMLInputElement>('#' + param)
  setting(param, defaults[param])
  input.oninput = () => setting(param, input.valueAsNumber)
  input.ondblclick = () => setting(param, defaults[param])
}
$('#mute').onclick = () => setting('volume', values.volume ? 0 : beforeMute)
$('#reset').onclick = () => {
  for (const key of ['reverb', 'sustain', 'sensitivity'] as const) setting(key, defaults[key])
  notice('Sound settings reset')
}
function soundPanel(show: boolean) {
  $('.sound').classList.toggle('open', show)
  $('#open-sound').setAttribute('aria-expanded', String(show))
}
$('#open-sound').onclick = () => soundPanel(!$('.sound').classList.contains('open'))
$('#close-sound').onclick = () => soundPanel(false)
document.addEventListener('pointerdown', (event) => {
  if (!(event.target as Element).closest('.sound, #open-sound')) soundPanel(false)
})
$('#names').onchange = () => face.classList.toggle('hide-names', !$<HTMLInputElement>('#names').checked)
$('#hints').onchange = () => face.classList.toggle('show-keys', $<HTMLInputElement>('#hints').checked)

function select(index: number) {
  const instrument = instruments[index]
  choices.forEach((choice, i) => choice.setAttribute('aria-pressed', String(i === index)))
  notes.forEach((note, i) => {
    const pitch = pitchName(instrument.notes[i])
    note.querySelector('.pitch')!.innerHTML = pitch.replace(
      /([♭♯])/,
      '<span class="accidental">$1</span>',
    )
    note.setAttribute('aria-label', pitch + ' (' + keys[i] + ')')
    mapNotes[i].textContent = pitch
    if (previewNotes[i]) previewNotes[i].textContent = pitch
  })
  face.setAttribute('aria-label', instrument.name + ' handpan')
  if (index !== model) {
    model = index
    fallback.src = shells['../assets/shell-' + index + '.webp']
    pan?.select(model)
    const art = $('.art')
    art.classList.remove('switching')
    void art.offsetWidth
    art.classList.add('switching')
  }
}
choices.forEach((choice, i) => (choice.onclick = () => select(i)))
select(0)

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
const banner = $('.pumpit')
let glow: Animation | undefined
const hits = Array(9).fill(0)
const pulses = Array(9).fill(0)
function perform(zone: number, velocity: number, index: number) {
  const raise = audio.hit(instruments[index].notes[zone], velocity, index, layout[zone].x * 0.48)
  recorder.sound()
  if (!reducedMotion.matches) {
    glow?.cancel()
    glow = banner.animate(
      [{ filter: `brightness(${1.12 + velocity * 0.44})` }, { filter: 'brightness(1)' }],
      { duration: 640, easing: 'ease-out' },
    )
  }
  pan?.hit(zone, velocity)
  const note = notes[zone]
  note.dataset.hit = String(++hits[zone])
  note.dataset.velocity = velocity.toFixed(3)
  note.classList.remove('pulse')
  void note.offsetWidth
  note.classList.add('pulse')
  clearTimeout(pulses[zone])
  pulses[zone] = window.setTimeout(() => note.classList.remove('pulse'), 740)
  return raise
}
const recorder = transport(audio, perform, notice)
function play(zone: number, force: number) {
  if (zone < 0 || zone >= 9) return
  const velocity = dynamic(force, values.sensitivity / 100)
  const write = recorder.add(zone, velocity, model)
  const raise = perform(zone, velocity, model)
  const sequence = hits[zone]
  let peak = velocity
  return (value: number) => {
    const next = dynamic(value, values.sensitivity / 100)
    if (next <= peak) return
    peak = next
    write?.(next)
    if (hits[zone] !== sequence) return
    raise?.(next)
    pan?.hit(zone, next)
    notes[zone].dataset.velocity = next.toFixed(3)
  }
}

// Button activation from VoiceOver / keyboard. Pointer events use the larger
// hit map including the empty steel between adjacent note fields.
notes.forEach(
  (note, i) =>
    (note.onclick = (e) => {
      if (e.detail === 0 && !tapping) play(i, 0.74)
    }),
)
const pointers = new Map<number, number>()
let hovering = -1
function aim(zone: number) {
  if (hovering === zone) return
  hovering = zone
  pan?.hover(zone)
}
function where(e: PointerEvent) {
  const rect = face.getBoundingClientRect()
  return hitTest((e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height)
}
function pressure(e: PointerEvent, sliding = false) {
  if (e.pointerType !== 'mouse' && e.pressure && e.pressure !== 0.5) return 0.32 + e.pressure * 0.67
  return e.shiftKey ? 0.33 : sliding ? 0.58 : 0.76
}
face.onpointerdown = (e) => {
  if (e.button !== 0 || tapping) return
  const i = where(e)
  e.preventDefault()
  face.setPointerCapture(e.pointerId)
  pointers.set(e.pointerId, i)
  play(i, pressure(e))
}
face.onpointermove = (e) => {
  if (tapping) return
  const i = where(e)
  if (pointers.has(e.pointerId)) {
    if (i !== pointers.get(e.pointerId)) {
      pointers.set(e.pointerId, i)
      play(i, pressure(e, true))
    }
  } else if (e.pointerType === 'mouse' && mode && hovering !== i) {
    play(i, pressure(e, true))
  }
  if (e.pointerType === 'mouse') aim(i)
}
face.onpointerleave = () => aim(-1)
face.onlostpointercapture = face.onpointerup = face.onpointercancel = (e) => pointers.delete(e.pointerId)
face.oncontextmenu = (e) => e.preventDefault()

type Finger = { marker: HTMLElement; raise?: (strength: number) => void; zone: number; peak: number }
const contacts = new Map<string, Finger>()
function showMode(active: boolean, sensor = false) {
  mode = active
  tapping = active && (native || sensor)
  studio.classList.toggle('trackpad-on', active || !!link)
  studio.classList.toggle('tap', tapping)
  studio.classList.toggle('receiving', tapping && !native)
  pointers.clear()
  aim(-1)
  trackpad.setAttribute('aria-pressed', String(active))
  const direct = native || !!link
  const label = active ? (tapping ? 'Trackpad on' : 'Glide on') : direct ? 'Tap to play' : 'Glide'
  const shortcut = active ? 'Esc' : direct ? 'T' : 'G'
  trackpad.innerHTML =
    (direct ? icons.pad : icons.cursor) + '<span>' + label + '</span><kbd>' + shortcut + '</kbd>'
  trackpad.title = active
    ? 'Exit ' + (tapping ? 'trackpad' : 'glide') + ' mode (Esc)'
    : direct
      ? 'Tap anywhere on your trackpad (T)'
      : 'Glide over notes without clicking (G)'
  trackpad.setAttribute('aria-label', trackpad.title)
  $('#settings').hidden = tapping
  $('#map-panel').hidden = !tapping
  $('#tap-response').hidden = !sensor
  $('#sensor-info').textContent = sensor
    ? 'Tap lightly or firmly. Lift your finger to play again.'
    : 'Tap sensing only. Strength readings are unavailable.'
  $('#tap-value').textContent = '–'
  $('#tap-strength').style.width = '0%'
  $('#instructions').textContent = !active
    ? link
      ? 'Press T to play  ·  Allow local access if asked'
      : ''
    : tapping
      ? 'Tap anywhere on your trackpad  ·  Esc for controls'
      : 'Glide over the notes to play  ·  Esc to exit'
  if (tapping) {
    soundPanel(false)
    unlock()
  }
  for (const finger of contacts.values()) finger.marker.remove()
  contacts.clear()
}
function toggleMode() {
  if (bridge?.trackpad) bridge.trackpad.postMessage(!mode)
  else if (link?.busy) link.stop()
  else if (mode) showMode(false)
  else if (link) {
    notice('')
    trackpad.innerHTML = icons.pad + '<span>Connecting…</span><kbd>Esc</kbd>'
    $('#instructions').textContent = 'Allow local access to connect your Mac'
    link.start()
  } else showMode(true)
}
if (options) {
  $('#get-mac').onclick = () => {
    if (mode) showMode(false)
    options.showModal()
    $('#download-mac').focus({ preventScroll: true })
  }
  $('#pad-close').onclick = () => options.close()
  $('#glide').onclick = () => {
    options.close()
    if (!touchOnly) showMode(true)
  }
  const copy = $('#copy-command')
  const command = $('#build-command')
  const status = $('#copy-status')
  let copyTimeout = 0
  copy.onclick = async () => {
    clearTimeout(copyTimeout)
    try {
      await navigator.clipboard.writeText(command.textContent!)
      copy.innerHTML = icons.copied
      status.textContent = 'Copied'
    } catch {
      window.getSelection()?.selectAllChildren(command)
      status.textContent = 'Select the command and press ⌘C to copy it.'
    }
    status.hidden = false
    copyTimeout = window.setTimeout(() => {
      copy.innerHTML = icons.copy
      status.hidden = true
    }, 2400)
  }
  if (location.hash === '#mac') $('#get-mac').click()
}
// Tap to Click can generate mouse input anywhere, including over the recorder
// or sponsor link. Only keyboard controls stay live during a linked session.
function blockSyntheticMouse(event: Event) {
  if (!tapping || !event.isTrusted) return
  event.preventDefault()
  event.stopImmediatePropagation()
}
if (link) {
  for (const type of ['pointerdown', 'mousedown', 'click', 'auxclick', 'contextmenu', 'wheel']) {
    window.addEventListener(type, blockSyntheticMouse, { capture: true, passive: false })
  }
  window.addEventListener('pagehide', () => {
    if (link.busy) link.stop()
  })
}
trackpad.onclick = toggleMode
showMode(false)
window.handpanNativeMode = showMode
function showStrength(finger: Finger) {
  const percent = Math.round(finger.peak * 100) + '%'
  $('#tap-value').textContent = pitchName(instruments[model].notes[finger.zone]) + ' · ' + percent
  $('#tap-strength').style.width = percent
  finger.marker.style.setProperty('--diameter', 10 + 20 * finger.peak + 'px')
}
window.handpanTouches = (batch) => {
  if (!mode) return
  for (const t of batch) {
    let finger = contacts.get(t.id)
    if (t.phase === 'began' && !finger) {
      const zone = trackpadZone(t.x, t.y)
      const peak = t.force ?? 0.6
      const raise = play(zone, peak)
      const marker = document.createElement('i')
      finger = { marker, raise, zone, peak }
      contacts.set(t.id, finger)
      $('#map-panel .map').append(marker)
      showStrength(finger)
    }
    if (!finger) continue
    if (t.phase === 'ended' || t.phase === 'cancelled') {
      finger.marker.remove()
      contacts.delete(t.id)
      continue
    }
    if (t.force !== undefined && t.force > finger.peak) {
      finger.peak = t.force
      finger.raise?.(t.force)
      showStrength(finger)
    }
    finger.marker.style.left = t.x * 100 + '%'
    finger.marker.style.top = t.y * 100 + '%'
  }
}

function fullscreenState(active: boolean) {
  const button = $('#fullscreen')
  button.title = active ? 'Exit full screen' : 'Enter full screen'
  button.setAttribute('aria-label', button.title)
  button.innerHTML = active ? icons.exit : icons.full
}
window.handpanNativeFullscreen = fullscreenState
document.onfullscreenchange = () => fullscreenState(!!document.fullscreenElement)
$('#fullscreen').onclick = async () => {
  if (bridge?.fullscreen) {
    bridge.fullscreen.postMessage(true)
    return
  }
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    notice('Full screen is unavailable in this window.')
  }
}
if (!document.fullscreenEnabled && !native) $('#fullscreen').hidden = true
$('#help').onclick = () => {
  if (mode || link?.busy) toggleMode()
  help.showModal()
}
$('#close').onclick = () => help.close()
for (const dialog of [help, options]) {
  if (!dialog) continue
  dialog.onclick = (e) => {
    if (e.target !== dialog) return
    const r = dialog.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      dialog.close()
  }
}
window.addEventListener('keydown', (event) => {
  if (help.open || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return
  const key = event.code.replace(/^Key|^Digit/, '')
  if (options?.open) {
    if (key === 'G' && !touchOnly) $('#glide').click()
    return
  }
  const zone = keys.indexOf(key)
  if (zone !== -1) play(zone, event.shiftKey ? 0.32 : 0.74)
  else if (/^[1234]$/.test(key)) select(Number(key) - 1)
  else if (key === 'T' && options && !mode) $('#get-mac').click()
  else if (key === 'T') toggleMode()
  else if (key === 'G' && !native && !touchOnly && !link?.busy) {
    showMode(!mode)
  } else if (key === 'Escape') {
    if (mode || link?.busy) toggleMode()
    soundPanel(false)
  } else if (key === 'R') {
    if ($<HTMLButtonElement>('#record').disabled) notice('Clear the previous take to record again')
    else $('#record').click()
  } else if (key === 'P') $('#play').click()
  else if (key === 'L') $('#loop').click()
  else if (key === 'Space') {
    if (!mode && (event.target as HTMLElement)?.matches('button:focus-visible,input:focus-visible'))
      return
    audio.silence()
  } else if (key === 'Slash' && event.shiftKey) $('#help').click()
  else return
  event.preventDefault()
})
window.addEventListener('blur', () => {
  pointers.clear()
  if (link?.armed) return link.stop()
  if (mode) {
    bridge?.trackpad?.postMessage(false)
    showMode(false)
  }
})
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return
  if (link?.busy) link.stop()
  recorder.pause()
  if (recorder.recording) $('#record').click()
  audio.silence()
})
ambience($('#dust'), face)
const metal = $<HTMLCanvasElement>('#metal')
// Keep the instrument fully playable on systems without a WebGL 2 context.
if (metal.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' })) {
  try {
    pan = createPan(metal)
    fallback.hidden = true
    metal.addEventListener('webglcontextlost', () => {
      fallback.hidden = false
    })
    metal.addEventListener('webglcontextrestored', () => {
      fallback.hidden = true
    })
  } catch (error) {
    console.warn('Using the offline render', error)
  }
}
