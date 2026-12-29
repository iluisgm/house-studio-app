import { createRoot, useThree } from '@react-three/fiber'
import type { ReconcilerRoot, RootState } from '@react-three/fiber'
import { useEffect } from 'react'
import { NeutralToneMapping, Vector3 } from 'three'
import type { OrthographicCamera } from 'three'
import type { ModelKind } from '../../core/types'
import { CM } from '../../core/units'
import { texturesReady } from '../../look/surfaces'
import StudioEnvironment from '../../scene/lighting/StudioEnvironment'
import FurnitureModel from '../FurnitureModel'

/**
 * Generador de miniaturas con los modelos 3D reales.
 *  - UN solo contexto WebGL (canvas fuera del DOM, root de R3F con frameloop "never").
 *  - Cola: un objeto por turno (requestIdleCallback), sin bloquear la interfaz.
 *  - Cache en memoria por kind + medidas + colores + params + lightOn.
 *  - Si WebGL falla, nunca llama al callback: quien pide conserva su IsoBox.
 * Unidades: cm (se monta dentro de un grupo escalado por CM, igual que <SceneCm>).
 */

export interface ThumbSpec {
  kind: ModelKind
  /** cm */
  width: number
  depth: number
  height: number
  color: string
  accent?: string
  params?: Record<string, number | string | boolean>
  lightOn?: boolean
}

/** Lado en px de la imagen generada (se muestra a ~60-72 px CSS: sobra para pantallas retina). */
const PX = 160
const MARGIN = 0.07

export const thumbKey = (s: ThumbSpec) =>
  [s.kind, s.width, s.depth, s.height, s.color, s.accent ?? '', s.params ? JSON.stringify(s.params) : '', s.lightOn ? 1 : 0].join('|')

/* ---------------------------------------------------------------- escena */
const _dir = new Vector3(0.612, 0.5, 0.612).normalize() // isometrica 3/4 (el frente +Z y el costado +X a la vista)
const _c = new Vector3()
const _r = new Vector3()
const _u = new Vector3()

function shoot(state: RootState, spec: ThumbSpec): string {
  const { gl, scene } = state
  const camera = state.camera as OrthographicCamera
  const w = Math.max(1, spec.width) * CM
  const d = Math.max(1, spec.depth) * CM
  const h = Math.max(1, spec.height) * CM
  const center = new Vector3(0, h / 2, 0)
  camera.position.copy(center).addScaledVector(_dir, 10)
  camera.near = 0.01
  camera.far = 100
  camera.up.set(0, 1, 0)
  camera.lookAt(center)
  camera.updateMatrixWorld(true)
  _r.setFromMatrixColumn(camera.matrixWorld, 0)
  _u.setFromMatrixColumn(camera.matrixWorld, 1)
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const sx of [-1, 1])
    for (const sy of [0, 1])
      for (const sz of [-1, 1]) {
        _c.set((sx * w) / 2, sy * h, (sz * d) / 2).sub(center)
        const px = _c.dot(_r)
        const py = _c.dot(_u)
        if (px < minX) minX = px
        if (px > maxX) maxX = px
        if (py < minY) minY = py
        if (py > maxY) maxY = py
      }
  const half = (Math.max(maxX - minX, maxY - minY, 1e-4) / 2) * (1 + MARGIN * 2)
  const mx = (minX + maxX) / 2
  const my = (minY + maxY) / 2
  camera.left = mx - half
  camera.right = mx + half
  camera.top = my + half
  camera.bottom = my - half
  camera.zoom = 1
  camera.updateProjectionMatrix()
  gl.setClearColor(0x000000, 0)
  gl.clear()
  gl.render(scene, camera)
  return gl.domElement.toDataURL('image/png')
}

function Capture({ spec, onDone }: { spec: ThumbSpec; onDone: (url: string | null) => void }) {
  const get = useThree((s) => s.get)
  useEffect(() => {
    let live = true
    // las texturas de los materiales se calculan en segundo plano
    void texturesReady().then(() => {
      if (!live) return
      let url: string | null = null
      try {
        url = shoot(get(), spec)
      } catch {
        url = null
      }
      onDone(url)
    })
    return () => {
      live = false
    }
    // se dispara una sola vez por trabajo (cada trabajo monta su propio <Capture>)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return null
}

function ThumbScene({ spec, onDone }: { spec: ThumbSpec; onDone: (url: string | null) => void }) {
  return (
    <>
      <StudioEnvironment intensity={0.85} />
      <hemisphereLight args={['#ffffff', '#b9b3a8', 0.5]} />
      <directionalLight position={[-0.4, 1.2, 1]} intensity={1.9} />
      <directionalLight position={[1, 0.5, 0.2]} intensity={0.5} />
      <group scale={CM}>
        <FurnitureModel
          kind={spec.kind}
          width={spec.width}
          depth={spec.depth}
          height={spec.height}
          color={spec.color}
          accent={spec.accent}
          params={spec.params}
          lightOn={spec.lightOn}
        />
      </group>
      <Capture spec={spec} onDone={onDone} />
    </>
  )
}

/* --------------------------------------------------------------- motor */
let root: ReconcilerRoot<HTMLCanvasElement> | null = null
let failed = false

function ensureRoot(): ReconcilerRoot<HTMLCanvasElement> | null {
  if (failed) return null
  if (root) return root
  try {
    const canvas = document.createElement('canvas')
    canvas.width = PX
    canvas.height = PX
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault()
      root = null // se recrea en el siguiente trabajo
    })
    const r = createRoot(canvas)
    r.configure({
      frameloop: 'never',
      orthographic: true,
      dpr: 1,
      flat: false,
      size: { width: PX, height: PX, top: 0, left: 0 },
      gl: { preserveDrawingBuffer: true, alpha: true, antialias: true, toneMapping: NeutralToneMapping, toneMappingExposure: 1 },
      camera: { position: [5, 5, 5], near: 0.01, far: 100 },
      events: undefined,
    })
    root = r
    return r
  } catch {
    failed = true
    return null
  }
}

function renderOne(spec: ThumbSpec): Promise<string | null> {
  const r = ensureRoot()
  if (!r) return Promise.resolve(null)
  return new Promise((resolve) => {
    let done = false
    const finish = (url: string | null) => {
      if (done) return
      done = true
      clearTimeout(timer)
      resolve(url)
    }
    const timer = setTimeout(() => finish(null), 15000)
    try {
      r.render(<ThumbScene key={thumbKey(spec)} spec={spec} onDone={finish} />)
    } catch {
      finish(null)
    }
  })
}

/* ---------------------------------------------------------- cola + cache */
const cache = new Map<string, string>()

interface Job {
  key: string
  spec: ThumbSpec
  subs: Set<(url: string) => void>
}
const queue: Job[] = []
let running = false
let scheduled = false
let consecutiveFails = 0

const idle = (fn: () => void) => {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(() => fn(), { timeout: 300 })
  else setTimeout(fn, 16)
}

function pump() {
  if (running || scheduled || failed || queue.length === 0) return
  scheduled = true
  idle(async () => {
    scheduled = false
    const job = queue.shift()
    if (!job) return
    running = true
    let url: string | null = null
    try {
      url = await renderOne(job.spec)
    } finally {
      running = false
    }
    if (url) {
      consecutiveFails = 0
      cache.set(job.key, url)
      job.subs.forEach((cb) => cb(url))
    } else if (++consecutiveFails >= 3) {
      failed = true // WebGL no disponible: se deja la IsoBox
      queue.length = 0
    }
    pump()
  })
}

export const getCachedThumb = (spec: ThumbSpec): string | undefined => cache.get(thumbKey(spec))

/** Pide una miniatura. Devuelve la funcion para cancelar (si aun no empezo, sale de la cola). */
export function requestThumb(spec: ThumbSpec, cb: (url: string) => void): () => void {
  const key = thumbKey(spec)
  const hit = cache.get(key)
  if (hit) {
    cb(hit)
    return () => {}
  }
  if (failed) return () => {}
  let job = queue.find((j) => j.key === key)
  if (!job) {
    job = { key, spec, subs: new Set() }
    queue.push(job)
  }
  job.subs.add(cb)
  pump()
  const mine = job
  return () => {
    mine.subs.delete(cb)
    if (mine.subs.size === 0) {
      const i = queue.indexOf(mine)
      if (i >= 0) queue.splice(i, 1)
    }
  }
}
