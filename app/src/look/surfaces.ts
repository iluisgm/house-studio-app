import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat, SRGBColorSpace, UnsignedByteType } from 'three'
import { DEFS, FLOORS, type FloorId, type SurfaceId } from './generate'
import type { TextureJob } from './texture.worker'

export type { FloorId, SurfaceId } from './generate'

/**
 * TEXTURAS DE SUPERFICIE compartidas. Se piden la primera vez que un material las usa, se calculan en segundo plano y
 * mientras tanto valen un píxel neutro (el material se ve liso y del color correcto, y gana el detalle al llegar).
 */
export interface Surface {
  texture: DataTexture
  /** cm que cubre la textura (a través, a lo largo de la veta) */
  period: [number, number]
}

export interface FloorMaps {
  color: DataTexture
  normal: DataTexture
  rough: DataTexture
}

/* ------------------------------------------------------ trabajo en segundo plano */
const POOL = Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 4) - 2))
const idle: Worker[] = []
let spawned = 0
interface Task {
  job: TextureJob
  done: (size: number, layers: Uint8Array<ArrayBuffer>[]) => void
}
const queue: Task[] = []
let pending = 0
let waiting: (() => void)[] = []

function next() {
  while (queue.length) {
    const worker = idle.pop() ?? (spawned < POOL ? (spawned++, new Worker(new URL('./texture.worker.ts', import.meta.url), { type: 'module' })) : null)
    if (!worker) return
    const task = queue.shift()!
    const settle = () => {
      pending--
      idle.push(worker)
      if (!pending) {
        waiting.forEach((f) => f())
        waiting = []
      }
      next()
    }
    worker.onmessage = ({ data }: MessageEvent<{ size: number; layers: Uint8Array<ArrayBuffer>[] }>) => {
      task.done(data.size, data.layers)
      settle()
    }
    worker.onerror = settle // sin la textura el material queda liso, pero sigue funcionando
    worker.postMessage(task.job)
  }
}

function request(job: TextureJob, done: Task['done']) {
  pending++
  queue.push({ job, done })
  next()
}

/** Se resuelve cuando no queda ninguna textura calculándose (lo usan las miniaturas antes de disparar). */
export const texturesReady = (): Promise<void> => (pending ? new Promise((r) => waiting.push(r)) : Promise.resolve())

/* ------------------------------------------------------------------ texturas */
function blank(rgba: [number, number, number, number], srgb = false): DataTexture {
  const t = new DataTexture(new Uint8Array(rgba), 1, 1, RGBAFormat, UnsignedByteType)
  t.wrapS = t.wrapT = RepeatWrapping
  t.magFilter = LinearFilter
  t.minFilter = LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 8
  t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace
  t.needsUpdate = true
  return t
}

function fill(t: DataTexture, data: Uint8Array<ArrayBuffer>, size: number) {
  t.dispose() // cambia de tamaño: la GPU necesita otra reserva
  t.image = { data, width: size, height: size }
  t.needsUpdate = true
}

const surfaces = new Map<SurfaceId, Surface>()
export function getSurface(id: SurfaceId): Surface {
  let s = surfaces.get(id)
  if (!s) {
    const texture = blank([128, 128, 128, 128])
    s = { texture, period: DEFS[id].period }
    surfaces.set(id, s)
    request({ kind: 'surface', id }, (size, [data]) => fill(texture, data, size))
  }
  return s
}

const floors = new Map<FloorId, FloorMaps>()
/** Texturas de un piso, con los UV en cm. */
export function getFloorMaps(id: FloorId): FloorMaps {
  let f = floors.get(id)
  if (!f) {
    const mid: [number, number, number] = id === 'marble' ? [234, 234, 232] : id === 'wood' ? [170, 124, 84] : [198, 192, 182]
    f = { color: blank([...mid, 255], true), normal: blank([128, 128, 255, 255]), rough: blank([0, 128, 0, 255]) }
    for (const t of [f.color, f.normal, f.rough]) t.repeat.setScalar(1 / FLOORS[id].period)
    floors.set(id, f)
    const maps = f
    request({ kind: 'floor', id }, (size, [color, normal, rough]) => {
      fill(maps.color, color, size)
      fill(maps.normal, normal, size)
      fill(maps.rough, rough, size)
    })
  }
  return f
}
