import { BufferGeometry, Float32BufferAttribute } from 'three'
import type { Opening, Vec2, Wall } from '../../core/types'

/**
 * Geometria de paredes en espacio LOCAL de la pared (cm):
 *   x ∈ [0, L] a lo largo de a→b, y = altura, z = desplazamiento sobre wallNormal (−t/2..t/2).
 * El grupo que la contiene va en wall.a con rotation.y = rotationToY(wallAngle(wall)).
 *
 * Se construye con "columnas" (cajas) entre huecos: robusto para puertas que tocan el piso y para
 * alturas recortadas (cutaway / low). Los extremos se ingletan segun las uniones con otras paredes.
 */

export interface WallJoin {
  /** x local donde termina cada cara en el extremo a (cara +normal / −normal). */
  sPos: number
  sNeg: number
  /** x local donde termina cada cara en el extremo b. */
  ePos: number
  eNeg: number
}

const JOIN_TOL = 6

interface Ray {
  wallId: string
  /** Direccion saliente desde el nodo (unitaria). */
  d: Vec2
  /** Semigrosor. */
  h: number
  /** Extremo al que pertenece (null = pared que pasa por el nodo, uniones en T). */
  end: 'a' | 'b' | null
  ang: number
  /** Un punto del eje de la pared respecto del nodo: los extremos pueden no coincidir exactamente. */
  at: Vec2
}

const cross = (a: Vec2, b: Vec2) => a.x * b.y - a.y * b.x

function frame(w: Wall) {
  const dx = w.b.x - w.a.x
  const dy = w.b.y - w.a.y
  const L = Math.hypot(dx, dy)
  const d = L > 1e-9 ? { x: dx / L, y: dy / L } : { x: 1, y: 0 }
  return { L, d }
}

/** Calcula los ingletes de todos los extremos de pared (esquinas en L, T, cruces de varias paredes). */
export function computeWallJoins(walls: Wall[]): Map<string, WallJoin> {
  const out = new Map<string, WallJoin>()
  const valid = walls.filter((w) => w && Number.isFinite(w.a?.x) && Number.isFinite(w.a?.y) && Number.isFinite(w.b?.x) && Number.isFinite(w.b?.y) && frame(w).L > 1)
  for (const w of valid) {
    const { L } = frame(w)
    out.set(w.id, { sPos: 0, sNeg: 0, ePos: L, eNeg: L })
  }
  for (const w of valid) {
    for (const end of ['a', 'b'] as const) {
      try {
        const P = w[end]
        const rays: Ray[] = []
        for (const o of valid) {
          const { L, d } = frame(o)
          const h = Math.max(0.1, (o.thickness || 0) / 2)
          const at = { x: o.a.x - P.x, y: o.a.y - P.y }
          if (Math.hypot(o.a.x - P.x, o.a.y - P.y) <= JOIN_TOL) rays.push({ wallId: o.id, d, h, end: 'a', ang: 0, at })
          else if (Math.hypot(o.b.x - P.x, o.b.y - P.y) <= JOIN_TOL) rays.push({ wallId: o.id, d: { x: -d.x, y: -d.y }, h, end: 'b', ang: 0, at })
          else if (o.id !== w.id) {
            const s = (P.x - o.a.x) * d.x + (P.y - o.a.y) * d.y
            const dist = Math.abs(d.x * (P.y - o.a.y) - d.y * (P.x - o.a.x))
            if (s > JOIN_TOL && s < L - JOIN_TOL && dist <= JOIN_TOL) {
              rays.push({ wallId: o.id, d, h, end: null, ang: 0, at })
              rays.push({ wallId: o.id, d: { x: -d.x, y: -d.y }, h, end: null, ang: 0, at })
            }
          }
        }
        if (rays.length < 2) continue
        for (const r of rays) r.ang = Math.atan2(r.d.y, r.d.x)
        rays.sort((p, q) => p.ang - q.ang)
        const k = rays.findIndex((r) => r.wallId === w.id && r.end === end)
        if (k < 0) continue
        const me = rays[k]
        const next = rays[(k + 1) % rays.length]
        const prev = rays[(k - 1 + rays.length) % rays.length]
        const pMe = { x: -me.d.y, y: me.d.x }
        const lim = (me.h + Math.max(next.h, prev.h)) * 3
        // lado +p (hacia el vecino siguiente en angulo) contra el lado −p del vecino
        const solve = (nb: Ray, sign: 1 | -1): number => {
          const pNb = { x: -nb.d.y, y: nb.d.x }
          const den = cross(me.d, nb.d)
          if (Math.abs(den) < 0.05) return 0
          const r = { x: nb.at.x - sign * (pNb.x * nb.h + pMe.x * me.h), y: nb.at.y - sign * (pNb.y * nb.h + pMe.y * me.h) }
          const s = cross(r, nb.d) / den
          return Math.max(-lim, Math.min(lim, s))
        }
        const sPlus = solve(next, 1)
        const sMinus = solve(prev, -1)
        const j = out.get(w.id)!
        const { L } = frame(w)
        if (end === 'a') {
          // +p = +normal
          j.sPos = sPlus
          j.sNeg = sMinus
        } else {
          // +p = −normal; x local = L − s
          j.eNeg = L - sPlus
          j.ePos = L - sMinus
        }
      } catch {
        /* union degenerada: se deja plana */
      }
    }
  }
  return out
}

interface Box {
  x0: number
  x1: number
  y0: number
  y1: number
}

/**
 * Construye la geometria de una pared con sus huecos, recortada a `maxHeight` (cm).
 * Nunca lanza: datos raros producen una caja simple o geometria vacia.
 */
export function buildWallGeometry(wall: Wall, openings: Opening[], join: WallJoin | undefined, maxHeight?: number): BufferGeometry {
  const geo = new BufferGeometry()
  const { L } = frame(wall)
  const H = Math.max(1, Math.min(wall.height || 0, maxHeight ?? Infinity))
  const h = Math.max(0.5, (wall.thickness || 0) / 2)
  if (!(L > 0.5) || !Number.isFinite(H)) return geo
  const j: WallJoin = join ?? { sPos: 0, sNeg: 0, ePos: L, eNeg: L }

  // rango util para huecos (no tocar los extremos ingletados)
  const xmin = Math.max(0, j.sPos, j.sNeg) + 2
  const xmax = Math.min(L, j.ePos, j.eNeg) - 2
  const holes: Box[] = []
  for (const o of openings) {
    if (o.wallId !== wall.id || !Number.isFinite(o.offset) || !(o.width > 0) || !(o.height > 0)) continue
    const x0 = Math.max(xmin, o.offset - o.width / 2)
    const x1 = Math.min(xmax, o.offset + o.width / 2)
    const y0 = Math.max(0, o.sill || 0)
    const y1 = Math.min(H, y0 + o.height)
    if (x1 - x0 < 1 || y1 - y0 < 0.5 || y0 >= H) continue
    holes.push({ x0, x1, y0, y1 })
  }

  // columnas
  const xs = new Set<number>([0, L])
  for (const b of holes) {
    xs.add(b.x0)
    xs.add(b.x1)
  }
  const cols = [...xs].sort((a, b) => a - b)
  const boxes: Box[] = []
  for (let i = 0; i + 1 < cols.length; i++) {
    const x0 = cols[i]
    const x1 = cols[i + 1]
    if (x1 - x0 < 1e-3) continue
    const mid = (x0 + x1) / 2
    const cuts = holes.filter((b) => b.x0 < mid && b.x1 > mid).sort((a, b) => a.y0 - b.y0)
    let y = 0
    for (const c of cuts) {
      if (c.y0 > y + 1e-3) boxes.push({ x0, x1, y0: y, y1: c.y0 })
      y = Math.max(y, c.y1)
    }
    if (H > y + 1e-3) boxes.push({ x0, x1, y0: y, y1: H })
  }

  const pos: number[] = []
  // x en extremos → inglete lineal en z
  const mapX = (x: number, z: number): number => {
    const t = (z + h) / (2 * h)
    if (x === 0) return j.sNeg + (j.sPos - j.sNeg) * t
    if (x === L) return j.eNeg + (j.ePos - j.eNeg) * t
    return x
  }
  const quad = (a: number[], b: number[], c: number[], d: number[]) => {
    pos.push(...a, ...b, ...c, ...a, ...c, ...d)
  }
  const V = (x: number, y: number, z: number) => [mapX(x, z), y, z]
  for (const b of boxes) {
    const { x0, x1, y0, y1 } = b
    // frente (+z)
    quad(V(x0, y0, h), V(x1, y0, h), V(x1, y1, h), V(x0, y1, h))
    // atras (−z)
    quad(V(x1, y0, -h), V(x0, y0, -h), V(x0, y1, -h), V(x1, y1, -h))
    // arriba
    quad(V(x0, y1, h), V(x1, y1, h), V(x1, y1, -h), V(x0, y1, -h))
    // abajo
    quad(V(x0, y0, -h), V(x1, y0, -h), V(x1, y0, h), V(x0, y0, h))
    // izquierda (−x)
    quad(V(x0, y0, -h), V(x0, y0, h), V(x0, y1, h), V(x0, y1, -h))
    // derecha (+x)
    quad(V(x1, y0, h), V(x1, y0, -h), V(x1, y1, -h), V(x1, y1, h))
  }
  // donde se juntan tres o mas paredes los ingletes dejan un triangulo sin tapar: cada una cubre su parte
  for (const [xe, xp, xn] of [[0, j.sPos, j.sNeg], [L, j.ePos, j.eNeg]]) {
    const tri = [[xp, H, h], [xn, H, -h], [xe, H, 0]]
    const area = (xn - xp) * -h - (xe - xp) * -2 * h // componente y (con signo) de (n−p)×(e−p), invertida
    if (Math.abs(area) < 0.5) continue
    pos.push(...(area > 0 ? [tri[0], tri[2], tri[1]] : tri).flat())
  }
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
  return geo
}
