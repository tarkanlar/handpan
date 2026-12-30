import {
  Keyboard,
  CircleHelp,
  Maximize,
  Minimize,
  Volume2,
  VolumeX,
  Waves,
  Play,
  Pause,
  Repeat2,
  Trash2,
  Square,
  Music2,
  Gauge,
  RotateCcw,
  SlidersHorizontal,
  X,
  Timer,
  Touchpad,
  ArrowUpRight,
  MousePointer2,
  Download,
  type IconNode,
} from 'lucide'
import { version } from '../package.json'
import { keys, instruments, layout } from './instruments'
import { labelPositions } from './pan'
// The public source builds offline with a text credit. The hosted edition
// can supply its own artwork without distributing brand files in this repo.
const artwork = import.meta.glob<string>('../assets/pumpit-*.svg', {
  eager: true,
  query: '?inline',
  import: 'default',
})
const pumpitMotion = artwork['../assets/pumpit-motion.svg']
const pumpitLogo = artwork['../assets/pumpit-lockup.svg']
const credit =
  pumpitMotion && pumpitLogo
    ? `<img class="pumpit-emblem" src="${pumpitMotion}" alt="" draggable="false">
     <span class="pumpit-name"><img src="${pumpitLogo}" alt="pumpit.app" draggable="false"></span>`
    : '<span class="pumpit-credit">pumpit.app</span>'

export function svg(icon: IconNode, size = 20, fill = 'none') {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill}" stroke="currentColor"
    stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icon
      .map(
        ([tag, attr]) =>
          `<${tag} ${Object.entries(attr)
            .map(([k, v]) => `${k}="${v}"`)
            .join(' ')} />`,
      )
      .join('')}</svg>`
}
export const $ = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!
export const icons = {
  play: svg(Play, 17, 'currentColor'),
  pause: svg(Pause, 17, 'currentColor'),
  stop: svg(Square, 15, 'currentColor'),
  volume: svg(Volume2),
  muted: svg(VolumeX),
  full: svg(Maximize, 18),
  exit: svg(Minimize, 18),
  pad: svg(Touchpad, 19),
  cursor: svg(MousePointer2, 18),
}
const logo = `<svg viewBox="0 0 50 42" width="46" height="40" fill="none" stroke="currentColor" stroke-width="2.45" stroke-linecap="round" aria-hidden="true">
  <path d="M3 24C6 13 14 6 25 6s19 7 22 18M9 24c3-8 9-12 16-12s13 4 16 12M15 24c2-4 5-6 10-6s8 2 10 6"/>
  <circle cx="25" cy="24" r="2.55" fill="currentColor" stroke="none"/>
  <path d="M3 29q22 4 44 0M11 35q14 2 28 0"/>
</svg>`
const thumbs = import.meta.glob<string>('../assets/thumb-*.webp', {
  query: '?inline',
  import: 'default',
  eager: true,
})
export const shells = import.meta.glob<string>('../assets/shell-*.webp', {
  query: '?inline',
  import: 'default',
  eager: true,
})
export const defaults = { volume: 80, reverb: 30, sustain: 65, sensitivity: 60 }
export type Param = keyof typeof defaults
const range = (key: Param, name: string) =>
  `<input type="range" id="${key}" aria-label="${name}" min="0" max="100" step="1" value="${defaults[key]}">`
const adjust = (key: Param, name: string, icon: IconNode) => `<div class="parameter">
  <label for="${key}">${svg(icon, 17)}${name}<output id="${key}-value" for="${key}">${defaults[key]}%</output></label>
  ${range(key, name)}
</div>`
const toggle = (key: string, name: string, icon: IconNode, on: boolean) => `<label class="toggle">
  ${svg(icon, 17)}${name}<input type="checkbox" id="${key}" role="switch" ${on ? 'checked' : ''}><i></i>
</label>`
function control(id: string, name: string, contents: string, extra = '') {
  return `<button id="${id}" type="button" aria-label="${name}" title="${name}" ${extra}>${contents}</button>`
}
// A continuous double-period path keeps the waves seamless at the loop point.
const wavePath = 'M0 25 q40 -33 80 0 t80 0 t80 0 t80 0 t80 0 t80 0 t80 0 t80 0 t80 0 t80 0 t80 0 t80 0'
const ribbons = `<svg class="ribbons" aria-hidden="true" viewBox="0 0 640 50" preserveAspectRatio="none">
  ${Array.from(
    { length: 6 },
    (_, i) => `<path style="--i:${i}" d="${wavePath}" vector-effect="non-scaling-stroke" />`,
  ).join('')}
</svg>`
const padMap = `<div class="map" aria-hidden="true">
            <svg viewBox="-100 -100 200 200" preserveAspectRatio="none">
              <ellipse cx="0" cy="0" rx="33.5" ry="33.5" />
              ${[1, 3, 5, 7, 9, 11, 13, 15]
                .map((n) => {
                  const x = Math.cos((n * Math.PI) / 8),
                    y = Math.sin((n * Math.PI) / 8)
                  return `<line x1="${x * 33.5}" x2="${x * 160}" y1="${y * 33.5}" y2="${y * 160}" />`
                })
                .join('')}
            </svg>
            ${layout.map(({ x, y }) => `<span style="left:${50 + x * 55}%;top:${50 + y * 55}%"></span>`).join('')}
          </div>`
const repo = 'https://github.com/tarkanlar/handpan'
const tag = 'v' + version
const downloads = `${repo}/releases/download/${tag}`
function macDownload(touchOnly: boolean) {
  return `<dialog id="pad-options" aria-labelledby="pad-title">
    <div class="dialog-top"><h2 id="pad-title">Handpan for Mac</h2>${control('pad-close', 'Close', svg(X))}</div>
    <p>Tap nine zones without clicking. The app works offline.</p>
    <div class="pad-preview">
      ${padMap}
      <div>
        <p>Tap the center for bass. Use two fingers to play two notes together.</p>
        <p>On supported trackpads, firmer taps play louder.</p>
      </div>
    </div>
    <a id="download-mac" href="${downloads}/Handpan.dmg" aria-describedby="mac-version">${svg(Download, 18)} Download for Mac</a>
    <p id="mac-version">macOS 13+ · Apple silicon &amp; Intel · DMG · ${tag}</p>
    <ol class="mac-steps">
      <li>Open <strong>Handpan.dmg</strong> and drag the app to <strong>Applications</strong>.</li>
      <li>Open <strong>Handpan</strong> from Applications.</li>
      <li>Press <kbd>T</kbd> to play and <kbd>Esc</kbd> to release the trackpad.</li>
    </ol>
    <details class="mac-help">
      <summary>If macOS can’t verify Handpan</summary>
      <p>Apple hasn’t notarized this app. Only continue if you trust this download. Stop if macOS reports damage or malware.</p>
      <p>After trying to open Handpan, go to <strong>System Settings → Privacy &amp; Security</strong>. Find Handpan, choose <strong>Open Anyway</strong> if available and confirm.</p>
      <a href="https://support.apple.com/en-us/102445" target="_blank" rel="noopener noreferrer">Apple’s guide to opening apps ${svg(ArrowUpRight, 15)}</a>
    </details>
    <div class="mac-links">
      <a id="mac-zip" href="${downloads}/Handpan-${version}-macOS.zip">Download app ZIP</a>
      <a id="github-mac" href="${repo}#build-on-a-mac" target="_blank" rel="noopener noreferrer">Build from source ${svg(ArrowUpRight, 15)}</a>
    </div>
    <button id="glide" type="button">${touchOnly ? 'Play on screen' : `${icons.cursor} Glide in this browser <kbd>G</kbd>`}</button>
  </dialog>`
}
export function template(native: boolean, offerMac: boolean, touchOnly: boolean) {
  return `
    <div id="atmosphere" aria-hidden="true"><canvas id="dust"></canvas></div>
    <header>
      <div class="brand">${logo}<h1>Handpan</h1></div>
      <div class="tools">
        ${offerMac ? `<button id="get-mac" type="button" title="Play nine trackpad zones without clicking (T)" aria-label="Get Mac app" aria-haspopup="dialog" aria-controls="pad-options">${svg(Download, 17)}<span>Get Mac app</span></button>` : ''}
        <button id="trackpad" aria-pressed="false" ${touchOnly ? 'hidden' : ''}></button>
        <div class="level">${control('mute', 'Mute', icons.volume)}${range('volume', 'Master volume')}</div>
        <div class="utility">
          ${control('open-sound', 'Sound settings', svg(SlidersHorizontal))}
          ${control('help', 'How to play', svg(CircleHelp, 21))}
          ${control('fullscreen', 'Enter full screen', icons.full)}
        </div>
      </div>
    </header>
    <section class="workspace" aria-label="Handpan studio">
      <aside class="library">
        <h2>Handpans</h2>
        <div id="choices" role="group" aria-label="Select a handpan">
          ${instruments
            .map(
              (
                inst,
                i,
              ) => `<button class="choice" type="button" aria-pressed="${!i}" title="${inst.name} · ${inst.finish} (${i + 1})">
            <img src="${thumbs['../assets/thumb-' + i + '.webp']}" alt="" draggable="false">
            <span class="choice-copy"><b>${inst.name}</b><small>${inst.finish}</small></span><i></i>
          </button>`,
            )
            .join('')}
        </div>
      </aside>
      <div class="stage">
        <div id="pan" role="group" aria-label="Play the handpan">
          <div class="art"><img id="fallback" src="${shells['../assets/shell-0.webp']}" alt="" draggable="false">
            <canvas id="metal" aria-hidden="true"></canvas></div>
          ${labelPositions
            .map(
              (
                { x, y },
                i,
              ) => `<button class="note" style="left:${x}%;top:${y}%;--size:${(layout[i].size * 91).toFixed(2)}%" aria-keyshortcuts="${keys[i]}">
            <span class="pitch"></span><kbd>${keys[i]}</kbd></button>`,
            )
            .join('')}
        </div>
        <div id="instructions" role="status"></div>
      </div>
      <aside class="sound">
        <div id="settings">
          <div class="heading"><h2>Sound</h2>${control('reset', 'Reset sound settings', svg(RotateCcw, 15))}
            ${control('close-sound', 'Close sound settings', svg(X, 19))}</div>
          <div class="parameters">
            ${adjust('reverb', 'Reverb', Waves)}
            ${adjust('sustain', 'Sustain', Timer)}
            ${adjust('sensitivity', 'Sensitivity', Gauge)}
          </div>
          <div class="display">
            ${toggle('names', 'Note names', Music2, true)}
            ${toggle('hints', 'Key hints', Keyboard, false)}
          </div>
        </div>
        <div id="map-panel" hidden>
          <h2>Trackpad</h2>
          ${padMap}
          <div id="tap-response">
            <div>Strength <output id="tap-value">–</output></div>
            <div class="meter"><div id="tap-strength"></div></div>
          </div>
          <p id="sensor-info"></p>
          <p><kbd>Esc</kbd> Release trackpad</p>
        </div>
      </aside>
    </section>
    <footer>
      <div class="transport" role="group" aria-label="Phrase recorder">
        <button id="record" title="Record (R)" aria-label="Record" aria-pressed="false">
          <i></i><span>Record</span>
        </button>
        <div class="monitor"><canvas id="wave" role="img" aria-label="Sound waveform"></canvas>
          <span id="clock">00:00</span></div>
        ${control('play', 'Play recording', icons.play, 'disabled')}
        ${control('loop', 'Loop recording', svg(Repeat2, 21), 'aria-pressed="false"')}
        ${control('erase', 'Clear recording', svg(Trash2, 17), 'disabled')}
      </div>
    </footer>
    <a class="pumpit" href="https://pumpit.app/" target="_blank" rel="noopener noreferrer" aria-label="Visit pumpit.app (opens in a new tab)">
      ${ribbons}
      <span class="pumpit-brand">
        ${credit}
        ${svg(ArrowUpRight, 16)}
      </span>
      ${ribbons}
    </a>
    <div id="snack" role="status" hidden></div>
    ${offerMac ? macDownload(touchOnly) : ''}
    <dialog aria-labelledby="how-title" id="guide">
      <div class="dialog-top"><h2 id="how-title">How to play</h2>${control('close', 'Close', svg(X))}</div>
      <p>Choose a handpan, then tap a note or drag across the metal. The golden center plays the lowest note.</p>
      <h3>${icons.pad} Trackpad mode</h3>
      <p>${native ? 'Press T once. Tap the trackpad with one or more fingers, without clicking. Position selects the note. On supported trackpads, a firmer tap plays louder. Press Esc to release the pointer.' : touchOnly ? 'Tap notes on this screen to play. To turn a Mac trackpad into nine separate notes, choose Get Mac app on your Mac.' : offerMac ? 'Press G to glide the pointer over notes without clicking. Choose Get Mac app or press T to download the open-source app for nine trackpad zones. In the app, press T to play. It works offline.' : 'Press G, then glide over the notes to play without clicking. Press Esc to exit.'}</p>
      <h3>${svg(Keyboard, 19)} Keyboard</h3>
      <div class="guide-keys">
        <div class="key-grid">${['Q', 'W', 'E', 'A', 'S', 'D', 'Z', 'X', 'C'].map((k) => `<kbd>${k}</kbd>`).join('')}</div>
        <p>Keys follow the layout of the pan. Hold Shift to play softly. Switch on Key hints to see the mapping.</p>
      </div>
      <dl>
        <div><dt>Switch handpans</dt><dd><kbd>1</kbd> – <kbd>4</kbd></dd></div>
        <div><dt>Damp ringing notes</dt><dd><kbd>Space</kbd></dd></div>
        <div><dt>Record or stop</dt><dd><kbd>R</kbd></dd></div>
        <div><dt>Play or pause</dt><dd><kbd>P</kbd></dd></div>
        <div><dt>Loop on or off</dt><dd><kbd>L</kbd></dd></div>
      </dl>
      <p class="fine">Recording starts on the first strike and stays in this session. Play along with your loop or clear it for a new take.</p>
    </dialog>
  `
}
