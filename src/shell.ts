import {
  BufferGeometry,
  Float32BufferAttribute,
  DataTexture,
  RepeatWrapping,
  LinearFilter,
  LinearMipmapLinearFilter,
  RGBAFormat,
  UnsignedByteType,
} from 'three'
import { TAU, layout, zoneAt } from './instruments'

// Hand-raised steel: a spherical cap, flattened note shoulders, concave basins
// and a separate central dome. The lower lip turns back under the rim.
function blend(a: number, b: number, x: number) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const bell = (d: number, w: number) => Math.exp(-((d / w) ** 2))
const dome = (r: number) => 0.67 * (Math.sqrt(1.33 - r * r) - Math.sqrt(0.33))
function hammer(d: number, center: boolean) {
  return center
    ? -0.044 * bell(d - 0.7, 0.31) +
        0.093 * bell(d, 0.435) -
        0.014 * bell(d - 0.53, 0.06) +
        0.007 * bell(d - 0.825, 0.054)
    : -0.069 * bell(d, 0.99) -
        0.047 * bell(d, 0.414) +
        0.009 * bell(d - 0.45, 0.11) -
        0.005 * bell(d - 0.865, 0.056)
}
export function local(x: number, y: number) {
  const i = zoneAt(x, y)
  const { x: cx, y: cy, size, phi } = layout[i]
  const u = ((x - cx) * Math.cos(phi) + (y - cy) * Math.sin(phi)) / size
  const v = (-(x - cx) * Math.sin(phi) + (y - cy) * Math.cos(phi)) / (i === 0 ? size : size * 1.1)
  const radius = Math.hypot(x, y),
    d = Math.hypot(u, v)
  let z = dome(radius)
  if (d < 1.17) {
    // Flatten the tonal field slightly, retaining the curve at its edge.
    const tangent = i === 0 ? dome(0) : dome(0.64) + v * size * 1.1 * 0.34
    z += (hammer(d, i === 0) + (tangent - z) * 0.53) * (1 - blend(0.84, i === 0 ? 1.075 : 1.115, d))
  }
  z += 0.007 * bell(radius - 0.917, 0.011) - 0.01 * bell(radius - 0.935, 0.009)
  z += 0.006 * bell(radius - 0.949, 0.007) - 0.03 * blend(0.952, 0.99, radius)
  return { z }
}

export function makeShell() {
  const rings = 300,
    segments = 704
  const position: number[] = [],
    indices: number[] = []
  for (let j = 0; j <= rings; j++)
    for (let k = 0; k < segments; k++) {
      const r = j / rings,
        phi = (k / segments) * TAU
      const x = r * Math.sin(phi),
        y = -r * Math.cos(phi)
      const { z } = local(x, y)
      position.push(x, -y, z)
      if (j > 0) {
        const a = j * segments + k,
          b = j * segments + ((k + 1) % segments)
        indices.push(a - segments, b - segments, a, b - segments, b, a)
      }
    }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(position, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

// Three independent scales of metal grain and a fine layer of pitting.
// Tileable, stable between frames, and inexpensive on integrated GPUs.
export function makeNoise() {
  const width = 512,
    pixels = new Uint8Array(width * width * 4)
  let seed = 90323
  const rand = () => {
    seed ^= seed << 13
    seed ^= seed >>> 17
    seed ^= seed << 5
    return (seed >>> 0) / 4294967296
  }
  const sizes = [13, 48, 130, 512]
  sizes.forEach((s, c) => {
    const table = Float32Array.from({ length: s * s }, rand)
    for (let j = 0; j < width; j++)
      for (let i = 0; i < width; i++) {
        const x = (i * s) / width,
          y = (j * s) / width,
          ix = Math.floor(x),
          iy = Math.floor(y)
        const fx = blend(0, 1, x - ix),
          fy = blend(0, 1, y - iy)
        const a = iy * s,
          b = ((iy + 1) % s) * s
        const val =
          (1 - fy) * ((1 - fx) * table[a + ix] + fx * table[a + ((ix + 1) % s)]) +
          fy * ((1 - fx) * table[b + ix] + fx * table[b + ((ix + 1) % s)])
        pixels[(j * width + i) * 4 + c] = val * 255
      }
  })
  const tex = new DataTexture(pixels, width, width, RGBAFormat, UnsignedByteType)
  tex.wrapS = tex.wrapT = RepeatWrapping
  tex.minFilter = LinearMipmapLinearFilter
  tex.magFilter = LinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}
