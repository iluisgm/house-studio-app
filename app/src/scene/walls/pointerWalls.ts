import { nearestWallFace, pointInPolygon } from '../../core/geometry/collision'
import type { Id, PlacedItem, Room, Vec2, Wall } from '../../core/types'
import { rotate } from '../../core/units'

/**
 * Modo "Al pasar" (como The Sims): qué paredes hay que bajar según lo que señala el puntero.
 * Se calcula contra la caja COMPLETA de cada pared, esté bajada o no: así una pared bajada sigue "señalada"
 * mientras el puntero no salga de donde estaba, y no parpadea.
 */

/** Rayo en cm: x, y del plano y h = altura. */
export interface PlanRay {
  o: { x: number; y: number; h: number }
  d: { x: number; y: number; h: number }
}

/** Distancia (parámetro t) a la que el rayo entra en una caja orientada, o null. `u` = eje largo unitario. */
function rayBox(ray: PlanRay, c: Vec2, u: Vec2, hu: number, hv: number, h0: number, h1: number): number | null {
  const ox = ray.o.x - c.x
  const oy = ray.o.y - c.y
  let t0 = 0
  let t1 = Infinity
  const slab = (o: number, d: number, lo: number, hi: number) => {
    if (Math.abs(d) < 1e-9) return o >= lo && o <= hi
    const a = (lo - o) / d
    const b = (hi - o) / d
    t0 = Math.max(t0, Math.min(a, b))
    t1 = Math.min(t1, Math.max(a, b))
    return t0 <= t1
  }
  const ok =
    slab(ox * u.x + oy * u.y, ray.d.x * u.x + ray.d.y * u.y, -hu, hu) &&
    slab(-ox * u.y + oy * u.x, -ray.d.x * u.y + ray.d.y * u.x, -hv, hv) &&
    slab(ray.o.h, ray.d.h, h0, h1)
  return ok ? t0 : null
}

/** Pared de la que cuelga cada objeto de pared (id del objeto → id de la pared). */
export function hostWalls(items: PlacedItem[], walls: Wall[]): Map<Id, Id> {
  const out = new Map<Id, Id>()
  for (const i of items) {
    if (i.mount !== 'wall') continue
    const front = rotate({ x: 0, y: 1 }, i.rotation || 0)
    const back = { x: i.x - (front.x * i.depth) / 2, y: i.y - (front.y * i.depth) / 2 }
    const f = nearestWallFace(back, walls, 5)
    if (f && Math.abs(f.faceDistance) < 8 && f.normal.x * front.x + f.normal.y * front.y > 0.7) out.set(i.id, f.wall.id)
  }
  return out
}

/**
 * - Si señala un objeto o el piso de una habitación, se bajan todas las paredes que lo tapan.
 * - Si detrás no hay nada de la casa (pared del fondo), sólo se baja la pared señalada.
 *
 * `items` = null mientras se arrastra o coloca un objeto: cuenta sólo el piso, y las paredes del fondo se
 * quedan en pie para poder colgar cosas en ellas.
 */
export function wallsUnderPointer(ray: PlanRay, walls: Wall[], rooms: Room[], items: PlacedItem[] | null): Id[] {
  const tFloor = ray.d.h < -1e-6 ? -ray.o.h / ray.d.h : Infinity
  let end = tFloor
  let inside = false
  for (const i of items ?? []) {
    if (i.kind === 'rug') continue
    const t = rayBox(ray, i, rotate({ x: 1, y: 0 }, i.rotation || 0), i.width / 2, i.depth / 2, i.elevation || 0, (i.elevation || 0) + i.height)
    if (t !== null && t < end) {
      end = t
      inside = true
    }
  }
  const hits: { id: Id; t: number }[] = []
  for (const w of walls) {
    const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y)
    if (!(L > 1)) continue
    const u = { x: (w.b.x - w.a.x) / L, y: (w.b.y - w.a.y) / L }
    const half = (w.thickness || 0) / 2
    const t = rayBox(ray, { x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 }, u, L / 2 + half, half, 0, w.height || 0)
    if (t !== null && t < end) hits.push({ id: w.id, t })
  }
  if (!hits.length) return []
  if (!inside && Number.isFinite(tFloor)) {
    const p = { x: ray.o.x + ray.d.x * tFloor, y: ray.o.y + ray.d.y * tFloor }
    inside = rooms.some((r) => pointInPolygon(p, r.polygon))
  }
  if (inside) return hits.map((h) => h.id)
  return items ? [hits.reduce((a, b) => (b.t < a.t ? b : a)).id] : []
}
