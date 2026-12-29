import type { Room, Vec2, Wall } from '../types'
import { cross, dist, dot, lerp, projectOnWall, sub, wallDir, wallLength } from '../units'

/**
 * Caras interiores de cada habitación: un lado de su contorno = una cara. Una pared compartida por dos
 * habitaciones da dos caras con orientación opuesta (la misma pared es "este" en una y "oeste" en la otra).
 */
export interface WallFace {
  key: string
  roomId: string
  wallIds: string[]
  /** Punto medio del lado, sobre el eje de la pared (cm). */
  mid: Vec2
  /** Unitario de la habitación hacia la pared: su rumbo da nombre a la pared. */
  outward: Vec2
  length: number
  /** Grosor de la pared más gruesa del lado (cm). */
  thickness: number
}

const MAX_OFFSET = 7 // algo más que la tolerancia de unión de detectRooms
const MIN_OVERLAP = 10

/** ¿La pared corre sobre el lado a→b (paralela, encima y con solape real)? */
export function runsAlong(w: Wall, a: Vec2, b: Vec2): boolean {
  const L = wallLength(w)
  const side = dist(a, b)
  if (L < 1 || side < 1) return false
  if (Math.abs(cross(wallDir(w), sub(b, a))) / side > 0.05) return false
  const pa = projectOnWall(w, a)
  const pb = projectOnWall(w, b)
  if (Math.min(Math.abs(pa.distance), Math.abs(pb.distance)) > MAX_OFFSET) return false
  return Math.min(L, Math.max(pa.offset, pb.offset)) - Math.max(0, Math.min(pa.offset, pb.offset)) > MIN_OVERLAP
}

export function wallFaces(rooms: Room[], walls: Wall[]): WallFace[] {
  const out: WallFace[] = []
  for (const r of rooms) {
    const own = walls.filter((w) => r.wallIds.includes(w.id))
    r.polygon.forEach((a, i) => {
      const b = r.polygon[(i + 1) % r.polygon.length]
      const length = dist(a, b)
      if (length < 1) return
      const along = own.filter((w) => runsAlong(w, a, b))
      // detectRooms recorre el contorno con el interior a la derecha: hacia fuera es la izquierda.
      const outward = { x: (b.y - a.y) / length, y: -(b.x - a.x) / length }
      out.push({
        key: `${r.id}:${i}`,
        roomId: r.id,
        wallIds: along.map((w) => w.id),
        mid: lerp(a, b, 0.5),
        outward,
        length,
        thickness: along.reduce((t, w) => Math.max(t, w.thickness), 0),
      })
    })
  }
  return out
}

/** Parámetro 0–1 donde el segmento p→q cruza el eje de la pared, o null si no la cruza. */
export function crossesWall(p: Vec2, q: Vec2, w: Wall): number | null {
  const d = sub(q, p)
  const e = sub(w.b, w.a)
  const den = cross(d, e)
  if (Math.abs(den) < 1e-9 * (dot(d, d) + 1)) return null
  const ap = sub(w.a, p)
  const t = cross(ap, e) / den
  const u = cross(ap, d) / den
  return t > 0 && t < 1 && u >= 0 && u <= 1 ? t : null
}
