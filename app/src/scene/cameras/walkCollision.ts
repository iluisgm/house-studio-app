import { itemFootprint, pointInPolygon, wallSolids } from '../../core/geometry/collision'
import type { Opening, PlacedItem, Vec2, Wall } from '../../core/types'

/**
 * Colision del modo "Caminar": circulo (el cuerpo) contra los poligonos de las paredes.
 * Todo en cm del plano. Las puertas dejan pasar (su vano no genera solido a la altura del cuerpo;
 * solo queda el dintel, que esta por encima de la cabeza); las ventanas bloquean por su antepecho.
 */

/** Radio del cuerpo (cm). */
export const BODY_RADIUS = 22
/** Franja vertical del cuerpo que choca con las paredes (cm). */
const BODY_Z0 = 25
const BODY_Z1 = 165
/** Altura minima (cm) para que un mueble de piso bloquee al caminar. */
const MIN_BLOCK_HEIGHT = 50

export interface Obstacle {
  poly: Vec2[]
  /** Pared a la que pertenece (los muebles no llevan). */
  wallId?: string
  /** Caja envolvente para descartar rapido. */
  minX: number
  minY: number
  maxX: number
  maxY: number
}

/** Poligonos de las paredes que bloquean el paso (la altura del cuerpo cruza el solido). */
export function buildObstacles(walls: Wall[], openings: Opening[], items: PlacedItem[] = []): Obstacle[] {
  const out: Obstacle[] = []
  // muebles de piso altos (> 50 cm): su huella bloquea el paso
  for (const it of items) {
    if (it.mount !== 'floor' || it.kind === 'rug' || (it.height || 0) <= MIN_BLOCK_HEIGHT) continue
    if ((it.elevation || 0) >= BODY_Z1) continue
    const poly = itemFootprint(it)
    if (!poly.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))) continue
    out.push({
      poly,
      minX: Math.min(...poly.map((p) => p.x)),
      minY: Math.min(...poly.map((p) => p.y)),
      maxX: Math.max(...poly.map((p) => p.x)),
      maxY: Math.max(...poly.map((p) => p.y)),
    })
  }
  for (const w of walls) {
    if (![w.a.x, w.a.y, w.b.x, w.b.y].every(Number.isFinite)) continue
    const ops = openings.filter((o) => o.wallId === w.id)
    for (const s of wallSolids(w, ops)) {
      if (Math.min(s.z1, BODY_Z1) - Math.max(s.z0, BODY_Z0) <= 0) continue
      let minX = Infinity
      let minY = Infinity
      let maxX = -Infinity
      let maxY = -Infinity
      for (const p of s.poly) {
        minX = Math.min(minX, p.x)
        maxX = Math.max(maxX, p.x)
        minY = Math.min(minY, p.y)
        maxY = Math.max(maxY, p.y)
      }
      out.push({ poly: s.poly, wallId: w.id, minX, minY, maxX, maxY })
    }
  }
  return out
}

/** Punto mas cercano de un segmento a p. */
function closestOnSegment(p: Vec2, a: Vec2, b: Vec2): Vec2 {
  const ex = b.x - a.x
  const ey = b.y - a.y
  const l2 = ex * ex + ey * ey
  const t = l2 < 1e-9 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.y - a.y) * ey) / l2))
  return { x: a.x + ex * t, y: a.y + ey * t }
}

/** Empuja el punto `p` fuera de los obstaculos (circulo de radio r). Devuelve la nueva posicion. */
export function resolveCircle(p: Vec2, r: number, obstacles: Obstacle[]): Vec2 {
  let x = p.x
  let y = p.y
  for (let iter = 0; iter < 4; iter++) {
    let moved = false
    for (const o of obstacles) {
      if (x < o.minX - r || x > o.maxX + r || y < o.minY - r || y > o.maxY + r) continue
      const poly = o.poly
      // punto mas cercano del borde
      let best: Vec2 | null = null
      let bestD = Infinity
      for (let i = 0; i < poly.length; i++) {
        const c = closestOnSegment({ x, y }, poly[i], poly[(i + 1) % poly.length])
        const d = Math.hypot(x - c.x, y - c.y)
        if (d < bestD) {
          bestD = d
          best = c
        }
      }
      if (!best) continue
      const inside = pointInPolygon({ x, y }, poly)
      if (inside) {
        // dentro del solido: salir por el borde mas cercano, mas el radio
        let nx = best.x - x
        let ny = best.y - y
        const nl = Math.hypot(nx, ny)
        if (nl < 1e-6) {
          nx = 1
          ny = 0
        } else {
          nx /= nl
          ny /= nl
        }
        x = best.x + nx * (r + 0.01)
        y = best.y + ny * (r + 0.01)
        moved = true
      } else if (bestD < r) {
        const nx = (x - best.x) / (bestD || 1)
        const ny = (y - best.y) / (bestD || 1)
        x = best.x + nx * (r + 0.01)
        y = best.y + ny * (r + 0.01)
        moved = true
      }
    }
    if (!moved) break
  }
  return { x, y }
}

/** Mueve de `from` a `to` en pasos cortos (no atraviesa paredes finas) resolviendo colisiones. */
export function moveWithCollision(from: Vec2, to: Vec2, r: number, obstacles: Obstacle[]): Vec2 {
  const dist = Math.hypot(to.x - from.x, to.y - from.y)
  const steps = Math.max(1, Math.ceil(dist / 4))
  const dx = (to.x - from.x) / steps
  const dy = (to.y - from.y) / steps
  let cur = from
  for (let i = 0; i < steps; i++) cur = resolveCircle({ x: cur.x + dx, y: cur.y + dy }, r, obstacles)
  return cur
}
