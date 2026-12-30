export type Instrument = {
  name: string
  finish: string
  notes: number[]
  color: [number, number, number]
  gleam: [number, number, number]
}

// The ding is first. Outer notes run clockwise from the top of the shell.
// Variations use alternating hands for ascending pitches.
export const instruments: Instrument[] = [
  {
    name: 'D Kurd',
    finish: 'Midnight steel',
    notes: [50, 69, 65, 62, 58, 57, 60, 64, 67],
    color: [0.18, 0.305, 0.405],
    gleam: [0.74, 0.865, 1],
  },
  {
    name: 'F Low Pygmy',
    finish: 'Amber bronze',
    notes: [41, 67, 63, 56, 53, 48, 55, 60, 65],
    color: [0.57, 0.307, 0.143],
    gleam: [1, 0.75, 0.51],
  },
  {
    name: 'C Aegean',
    finish: 'Lunar silver',
    notes: [48, 71, 66, 60, 55, 52, 59, 64, 67],
    color: [0.435, 0.465, 0.5],
    gleam: [1, 0.975, 0.955],
  },
  {
    name: 'E Equinox',
    finish: 'Verdigris',
    notes: [52, 71, 66, 62, 59, 55, 60, 64, 67],
    color: [0.128, 0.37, 0.315],
    gleam: [0.69, 0.96, 0.835],
  },
]
export const keys = ['S', 'W', 'E', 'D', 'C', 'X', 'Z', 'A', 'Q']
export const pitchName = (n: number) =>
  ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'][n % 12] + (Math.floor(n / 12) - 1)
export const TAU = Math.PI * 2
export const layout = Array.from({ length: 9 }, (_, i) => {
  const phi = ((i - 1) * TAU) / 8,
    r = i === 0 ? 0 : 0.64
  const size = i === 0 ? 0.31 : 0.211 + 0.022 * Math.pow(Math.sin(phi / 2), 2)
  return { x: r * Math.sin(phi), y: -r * Math.cos(phi), size, phi }
})
export function zoneAt(x: number, y: number) {
  if (Math.hypot(x, y) < 0.335) return 0
  return 1 + ((Math.round((Math.atan2(x, -y) * 8) / TAU) + 8) % 8)
}
// A rectangular trackpad is divided into a central ellipse and eight sectors.
// x,y are normalized to the whole pad, including its corners.
export const trackpadZone = (x: number, y: number) => zoneAt(x * 2 - 1, y * 2 - 1)

export function dynamic(raw: number, sensitivity: number) {
  return Math.min(1, Math.max(0.08, raw * (0.46 + 1.04 * sensitivity)))
}
