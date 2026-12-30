# Handpan

Turn a Mac trackpad into a nine-note handpan. Tap the center for the bass, play the eight notes around it, or use both hands. Your finger position chooses the note. On supported Force Touch trackpads, a firmer tap plays louder.

[Play in your browser](https://handpan.pumpit.app/) · [Download the source ZIP](https://github.com/tarkanlar/handpan/archive/refs/tags/v1.4.0.zip) · [Build on a Mac](#build-on-a-mac)

![The D Kurd instrument showing the nine trackpad zones and a strike on the center note](docs/handpan.png)

## Build on a Mac

The ZIP contains the source code. The build creates a standalone **Handpan.app** on your Mac. Once built, it works offline and needs no browser, account or server.

You need macOS 13 or later, [Node.js 24 or newer](https://nodejs.org/en/download) with npm, and Apple’s Xcode Command Line Tools. If the tools are missing, run `xcode-select --install` in Terminal and let the installer finish.

1. [Download v1.4.0](https://github.com/tarkanlar/handpan/archive/refs/tags/v1.4.0.zip) and unzip it.
2. Open Terminal. Type `cd ` with a space after it, drag the extracted folder into Terminal, and press Return.
3. Run this command.

```sh
npm ci && npm run mac && open Handpan.app
```

4. Press **T** in Handpan. Tap two different parts of your trackpad without clicking. Press **Esc** to release it.

You can move **Handpan.app** to Applications and open it directly next time. The default build targets your Mac’s CPU and signs the bundle locally. It requires no Apple Developer account. Quit Handpan before rebuilding.

<details>
<summary>Use Git instead of the ZIP</summary>

```sh
git clone --branch v1.4.0 --depth 1 https://github.com/tarkanlar/handpan.git
cd handpan
npm ci
npm run mac
open Handpan.app
```

</details>

## Play

Choose **D Kurd**, **F Low Pygmy**, **C Aegean** or **E Equinox**. Each has its own tuning and resonance. Raise **Sensitivity** for a lighter touch. Lift your finger between notes to strike again.

The [web instrument](https://handpan.pumpit.app/) works on a touchscreen, with a keyboard, or with a pointer. Press **G** to glide over notes without clicking. A browser by itself only knows where the cursor is on screen. To tap physical trackpad zones independently of the cursor, use Handpan.app.

| Control | Action |
| --- | --- |
| T in the Mac app | Start or stop trackpad input |
| Esc | Release the trackpad or leave glide mode |
| 1–4 | Select a handpan |
| Q W E / A S D / Z X C | Play the top, middle and bottom rows. S is the center |
| Shift + note | Play softly |
| Space | Dampen ringing notes |
| R | Arm recording or stop the take |
| P | Play or pause the take |
| L | Toggle looping |
| ? | Open the playing guide |

Recording begins on the first strike. Stop on the next downbeat, turn on looping, and play another handpan over the take. The recorder holds notes, instruments, timing and dynamics in memory until you clear it or close the window.

## How it works

- **Trackpad.** [ForcePad.swift](mac/ForcePad.swift) reads touch frames from the default trackpad using Apple’s private MultitouchSupport framework. Each new finger starts one note. Contact size and pressure over the first 32 ms refine its volume. Strength is a musical estimate. It can vary by finger, hardware and simultaneous touches. Switching apps or pressing Esc releases the pad.
- **Compatibility.** Private macOS interfaces may change. If the driver is unavailable, [Trackpad.swift](mac/Trackpad.swift) can fall back to [AppKit touch positions](https://developer.apple.com/documentation/appkit/nstouch) with fixed dynamics. The [OpenMultitouchSupport field definitions](https://github.com/Kyome22/OpenMultitouchSupport/blob/main/Framework/OpenMultitouchSupportXCF/OpenMTInternal.h) and [sensor observations](https://github.com/MatMercer/mactic/blob/main/docs/implementation.md#pressure-fields) informed the mapping.
- **Sound.** [Web Audio](src/audio.ts) synthesizes each strike from decaying resonances. Four note sets use A4 at 440 Hz. Pitch references include [D Kurd](https://numeninstruments.com/D-Kurd-9-nitrided/), [F Low Pygmy](https://kitapantam.com/low-pygmy-handpan/), [C Aegean](https://zendosounds.bg/en/product/handpan-c-aegean-9-notes-zendo-flow-series/) and [E Equinox](https://mercuryharmonics.com/product/e-equinox-9-pre-order/).
- **Visuals.** [Three.js](src/pan.ts) renders the steel shell, tuned fields and strike lighting. Devices without WebGL 2 use still renders of the same geometry with interactive note feedback.

Neither version needs microphone or camera access. The app runs the instrument locally in a WebKit view. The trackpad is inactive until you enable it.

<details>
<summary>Optional browser integration</summary>

For development or playing in a Chromium tab, **Handpan → Play in Browser** opens the live site. Press T in that tab to start receiving taps. This is optional and the app works on its own.

The app creates a temporary WebSocket listener on `127.0.0.1` restricted to the hosted site’s origin. The page removes the pairing value from the URL fragment and retains it in memory. Only the active paired tab receives contact events. Loss of focus, disconnection or missed heartbeats stop the sensor. Select **Disconnect Browser** to revoke the link.

</details>

## Develop and test

After `npm ci`, run `npm run dev` for the local web server, or `npm run build` to produce a standalone `dist/index.html`. For browser tests, install the test browser once.

```sh
npx playwright install chromium --only-shell
npm run build
npm test
```

On macOS, run `bash mac/check.sh` for the WebKit, contact tracking and browser integration tests. The checks use simulated contacts without reading a physical trackpad. To package both arm64 and x86_64 locally, run `npm run release:mac` with a toolchain that supports both targets. The package script verifies the resulting ZIP and writes a SHA-256 checksum.

With the dev server on port 5173, `node scripts/renders.mjs` regenerates the shell images, thumbnails and app artwork. Run `bash scripts/icon.sh` to regenerate the Mac icon.

## License

[MIT](LICENSE) © 2026 Tarkan Anlar. The build bundles third-party notices in the HTML and in Handpan.app. The hosted site uses separate Pumpit brand artwork. The public source uses a text credit and includes no Pumpit logo or brand font files.
