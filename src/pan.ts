import {
  WebGLRenderer,
  Scene,
  OrthographicCamera,
  Vector3,
  Vector2,
  Group,
  Mesh,
  ShaderMaterial,
  LatheGeometry,
  TorusGeometry,
  DoubleSide,
  type BufferGeometry,
} from 'three'
import fragmentShader from './metal.frag.glsl?raw'
import vertexShader from './metal.vert.glsl?raw'
import { makeShell, makeNoise, local } from './shell'
import { layout, instruments, zoneAt } from './instruments'

const frame = 1.044,
  tilt = 0.285
const c = Math.cos(tilt),
  s = Math.sin(tilt)
export const labelPositions = layout.map(({ x, y }) => ({
  x: 50 + (x * 50) / frame,
  y: 50 + ((y * c - (local(x, y).z + (x || y ? 0.034 : -0.07)) * s) * 50) / frame,
}))
export function hitTest(x: number, y: number) {
  const px = (x * 2 - 1) * frame,
    py = (y * 2 - 1) * frame
  if (Math.hypot(px, py / c) > 0.995) return -1
  let uy = py / c
  for (let i = 0; i < 3; i++) uy = (py + local(px, uy).z * s) / c
  return zoneAt(px, uy)
}

export function createPan(canvas: HTMLCanvasElement, capture = false) {
  const renderer = new WebGLRenderer({
    canvas,
    preserveDrawingBuffer: capture,
    antialias: true,
    alpha: true,
    powerPreference: 'low-power',
  })
  const scene = new Scene()
  const camera = new OrthographicCamera(-frame, frame, frame, -frame, 0.1, 10)
  camera.position.z = 4
  const body = new Group()
  const pigment = new Vector3(),
    reflection = new Vector3()
  const struck = new Float32Array(9)
  const uniforms = {
    pigment: { value: pigment },
    reflection: { value: reflection },
    struck: { value: struck },
    hovered: { value: -1 },
    grain: { value: makeNoise() },
  }
  function add(geometry: BufferGeometry, part: number) {
    const material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: { ...uniforms, part: { value: part } },
      side: DoubleSide,
    })
    const mesh = new Mesh(geometry, material)
    body.add(mesh)
    return mesh
  }
  add(makeShell(), 0)
  const bowl = new LatheGeometry(
    [
      new Vector2(0, -0.353),
      new Vector2(0.51, -0.323),
      new Vector2(0.72, -0.26),
      new Vector2(0.845, -0.198),
      new Vector2(0.93, -0.124),
      new Vector2(0.992, -0.044),
      new Vector2(0.996, -0.022),
    ],
    256,
  )
  bowl.rotateX(Math.PI / 2)
  add(bowl, 1)
  add(new TorusGeometry(0.991, 0.026, 28, 384), 3).position.z = -0.034
  add(new TorusGeometry(1.013, 0.005, 16, 384), 2).position.z = -0.038
  add(new TorusGeometry(0.99, 0.006, 16, 384), 2).position.z = -0.008
  scene.add(body)
  function finish(index: number) {
    pigment.fromArray(instruments[index].color)
    reflection.fromArray(instruments[index].gleam)
  }
  body.rotation.x = -0.84
  renderer.setSize(300, 300, false)
  const thumbnails = !capture
    ? []
    : instruments.map((_, i) => {
        finish(i)
        renderer.render(scene, camera)
        return canvas.toDataURL('image/png')
      })
  body.rotation.x = -tilt
  finish(0)
  function render() {
    renderer.render(scene, camera)
  }
  let width = 0
  function resize() {
    const next = Math.min(
      2100,
      Math.ceil(canvas.clientWidth * Math.max(1.35, Math.min(devicePixelRatio, 2.25))),
    )
    if (!next || next === width) return
    width = next
    renderer.setSize(width, width, false)
    render()
  }
  new ResizeObserver(resize).observe(canvas)
  canvas.addEventListener('webglcontextrestored', render)
  resize()
  let last = 0,
    raf = 0
  function decay(now: number) {
    const delta = Math.max(0, now - last)
    let ringing = false
    for (let i = 0; i < 9; i++) {
      struck[i] *= Math.exp(-delta * 0.0058)
      if (struck[i] < 0.006) struck[i] = 0
      else ringing = true
    }
    last = now
    render()
    raf = ringing ? requestAnimationFrame(decay) : 0
  }
  return {
    thumbnails,
    select(index: number) {
      finish(index)
      struck.fill(0)
      uniforms.hovered.value = -1
      render()
    },
    hit(i: number, v: number) {
      struck[i] = 0.38 + 0.78 * v
      if (!raf) {
        last = performance.now()
        raf = requestAnimationFrame(decay)
      }
    },
    hover(i: number) {
      if (uniforms.hovered.value !== i) {
        uniforms.hovered.value = i
        if (!raf) render()
      }
    },
  }
}
