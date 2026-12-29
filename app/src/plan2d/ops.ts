import type { Id, Project, Vec2 } from '../core/types'
import { clamp, dist } from '../core/units'
import type { Member } from './geom'
import { NODE_TOL } from './geom'
import { useProject } from '../store/useProject'

/** Mantiene los huecos dentro de sus paredes tras cambiar su longitud. */
export function clampOpenings(p: Project, wallIds: Set<Id>) {
  for (const id of wallIds) {
    const w = p.house.walls.find((x) => x.id === id)
    if (!w) continue
    const L = dist(w.a, w.b)
    for (const o of p.house.openings) {
      if (o.wallId !== id) continue
      const lo = o.width / 2
      const hi = L - o.width / 2
      if (hi >= lo) o.offset = clamp(o.offset, lo, hi)
    }
  }
}

/** Mueve un conjunto de extremos de pared (un solo mutate). */
export function moveMembers(members: Member[], at: (m: Member) => Vec2) {
  useProject.getState().mutate((p) => {
    const touched = new Set<Id>()
    for (const m of members) {
      const w = p.house.walls.find((x) => x.id === m.id)
      if (!w) continue
      const np = at(m)
      w[m.end] = { x: np.x, y: np.y }
      touched.add(w.id)
    }
    clampOpenings(p, touched)
  })
}

/** Fija la longitud exacta de una pared moviendo su extremo `b` (y los extremos conectados a él). */
export function setWallLength(wallId: Id, length: number) {
  if (!(length > 0.5)) return
  useProject.getState().mutate((p) => {
    const w = p.house.walls.find((x) => x.id === wallId)
    if (!w) return
    const oldB = { x: w.b.x, y: w.b.y }
    let dx = w.b.x - w.a.x
    let dy = w.b.y - w.a.y
    const l = Math.hypot(dx, dy)
    if (l < 1e-6) {
      dx = 1
      dy = 0
    } else {
      dx /= l
      dy /= l
    }
    const nb = { x: Math.round((w.a.x + dx * length) * 10) / 10, y: Math.round((w.a.y + dy * length) * 10) / 10 }
    const touched = new Set<Id>([w.id])
    for (const o of p.house.walls) {
      if (o.id === w.id) continue
      if (dist(o.a, oldB) <= NODE_TOL) {
        o.a = { ...nb }
        touched.add(o.id)
      }
      if (dist(o.b, oldB) <= NODE_TOL) {
        o.b = { ...nb }
        touched.add(o.id)
      }
    }
    w.b = nb
    clampOpenings(p, touched)
  })
}
