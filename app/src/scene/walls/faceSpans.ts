import type { Room, Wall } from '../../core/types'
import { runsAlong } from '../../core/geometry/wallFaces'
import { dot, projectOnWall, sub, wallLength, wallNormal, pointOnWall, norm } from '../../core/units'

/**
 * Tramo de la cara INTERIOR de una pared que da a una habitación, para revestirla (azulejo, zócalo).
 * Coordenadas locales de la pared, como wallGeometry: x a lo largo de a→b, y altura, z sobre wallNormal.
 */
export interface FaceSpan {
  /** Cara de la pared: +1 = lado de wallNormal, −1 = el opuesto. */
  side: 1 | -1
  /** Tramo sobre el eje de la pared (cm). */
  s0: number
  s1: number
  /** Posición a lo largo del lado de la habitación = u0 + k·s, para que las juntas sigan entre paredes contiguas. */
  u0: number
  k: number
}

export function faceSpans(rooms: Room[], walls: Wall[], want: (r: Room) => boolean): Map<string, FaceSpan[]> {
  const out = new Map<string, FaceSpan[]>()
  for (const r of rooms) {
    if (!want(r)) continue
    const own = walls.filter((w) => r.wallIds.includes(w.id))
    const n = r.polygon.length
    const sides = r.polygon.map((a, i) => {
      const b = r.polygon[(i + 1) % n]
      const along = own.filter((w) => runsAlong(w, a, b))
      return { a, b, dir: norm(sub(b, a)), along, half: along.reduce((t, w) => Math.max(t, w.thickness / 2), 0) }
    })
    sides.forEach(({ a, b, dir, along }, i) => {
      // interior a la derecha de a→b
      const inward = { x: -dir.y, y: dir.x }
      // el contorno va por los ejes: en una esquina entrante la pared vecina quita medio grosor, en una saliente lo añade
      const prev = sides[(i - 1 + n) % n]
      const next = sides[(i + 1) % n]
      const turnA = -dot(prev.dir, inward)
      const turnB = dot(next.dir, inward)
      const trim = (turn: number, half: number) => (Math.abs(turn) < 0.1 ? 0 : turn > 0 ? half : -half)
      const trimA = trim(turnA, prev.half)
      const trimB = trim(turnB, next.half)
      for (const w of along) {
        const L = wallLength(w)
        const pa = projectOnWall(w, a).offset
        const pb = projectOnWall(w, b).offset
        const forward = pb > pa
        const [trimLo, trimHi] = forward ? [trimA, trimB] : [trimB, trimA]
        const s0 = Math.max(Math.min(0, trimLo), Math.min(pa, pb) + trimLo)
        const s1 = Math.min(L + Math.max(0, -trimHi), Math.max(pa, pb) - trimHi)
        if (s1 - s0 < 1) continue
        const span: FaceSpan = {
          side: dot(inward, wallNormal(w)) > 0 ? 1 : -1,
          s0,
          s1,
          u0: dot(sub(pointOnWall(w, 0), a), dir),
          k: forward ? 1 : -1,
        }
        const arr = out.get(w.id)
        if (arr) arr.push(span)
        else out.set(w.id, [span])
      }
    })
  }
  return out
}
