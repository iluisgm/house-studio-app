import type { Opening, Vec2, Wall } from '../core/types'
import { add, clamp, cross, dist, dot, mul, rotate, sub, wallDir } from '../core/units'

/** Tolerancia (cm) para considerar que dos extremos de pared son el mismo nodo. */
export const NODE_TOL = 2

export interface Placed {
  x: number
  y: number
  rotation: number
}

/** Punto local del objeto (origen en su centro) → plano. */
export function localToWorld(c: Placed, p: Vec2): Vec2 {
  const r = rotate(p, c.rotation)
  return { x: c.x + r.x, y: c.y + r.y }
}

/** Punto del plano → local del objeto. */
export function worldToLocal(c: Placed, p: Vec2): Vec2 {
  return rotate({ x: p.x - c.x, y: p.y - c.y }, -c.rotation)
}

/** Esquinas de la huella (rectángulo rotado). */
export function rectCorners(c: Placed & { width: number; depth: number }): Vec2[] {
  const hw = c.width / 2
  const hd = c.depth / 2
  return [
    { x: -hw, y: -hd },
    { x: hw, y: -hd },
    { x: hw, y: hd },
    { x: -hw, y: hd },
  ].map((p) => localToWorld(c, p))
}

export function closestOnSegment(p: Vec2, a: Vec2, b: Vec2): { q: Vec2; t: number; d: number } {
  const ab = sub(b, a)
  const l2 = dot(ab, ab)
  const t = l2 === 0 ? 0 : clamp(dot(sub(p, a), ab) / l2, 0, 1)
  const q = add(a, mul(ab, t))
  return { q, t, d: dist(p, q) }
}

/** Intersección de dos rectas (punto + dirección). */
export function lineIntersect(p1: Vec2, d1: Vec2, p2: Vec2, d2: Vec2): Vec2 | null {
  const den = cross(d1, d2)
  if (Math.abs(den) < 1e-9) return null
  const t = cross(sub(p2, p1), d2) / den
  return add(p1, mul(d1, t))
}

export function pointInPolygon(p: Vec2, poly: Vec2[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]
    const b = poly[j]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

export interface Bounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export function boundsOf(points: Vec2[]): Bounds | null {
  if (!points.length) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const p of points) {
    if (p.x < minX) minX = p.x
    if (p.y < minY) minY = p.y
    if (p.x > maxX) maxX = p.x
    if (p.y > maxY) maxY = p.y
  }
  return { minX, minY, maxX, maxY }
}

/* ------------------------------------------------------ polígonos de pared */

interface EndInfo {
  p: Vec2
  /** Dirección saliendo del nodo hacia el interior de la pared. */
  d: Vec2
  /** Normal "izquierda" de d. */
  dl: Vec2
  h: number
  wallId: string
}

function endInfo(w: Wall, end: 'a' | 'b'): EndInfo {
  const D = wallDir(w)
  const n = { x: D.y, y: -D.x }
  return end === 'a'
    ? { p: w.a, d: D, dl: n, h: w.thickness / 2, wallId: w.id }
    : { p: w.b, d: mul(D, -1), dl: mul(n, -1), h: w.thickness / 2, wallId: w.id }
}

/**
 * Polígono (4 puntos) de cada pared con uniones limpias:
 *  - esquina entre dos paredes → inglete (mitre);
 *  - nodo con 3+ paredes → extremos cuadrados prolongados medio grosor;
 *  - extremo libre o T → extremo recto.
 */
export function computeWallPolys(walls: Wall[]): Map<string, Vec2[]> {
  const ends = walls.flatMap((w) => [endInfo(w, 'a'), endInfo(w, 'b')])
  const corners = (e: EndInfo): [Vec2, Vec2] => {
    const left = add(e.p, mul(e.dl, e.h))
    const right = sub(e.p, mul(e.dl, e.h))
    const others = ends.filter((o) => o.wallId !== e.wallId && dist(o.p, e.p) <= NODE_TOL)
    if (others.length === 1) {
      const o = others[0]
      if (Math.abs(cross(e.d, o.d)) > 0.12) {
        const l = lineIntersect(left, e.d, sub(e.p, mul(o.dl, o.h)), o.d)
        const r = lineIntersect(right, e.d, add(e.p, mul(o.dl, o.h)), o.d)
        const lim = 4.5 * Math.max(e.h, o.h)
        if (l && r && dist(l, e.p) <= lim && dist(r, e.p) <= lim) return [l, r]
      }
    } else if (others.length > 1) {
      const ext = Math.max(e.h, ...others.map((o) => o.h))
      const back = mul(e.d, -ext)
      return [add(left, back), add(right, back)]
    }
    return [left, right]
  }
  const out = new Map<string, Vec2[]>()
  for (const w of walls) {
    if (dist(w.a, w.b) < 0.01) continue
    const [aL, aR] = corners(endInfo(w, 'a'))
    const [bL, bR] = corners(endInfo(w, 'b'))
    out.set(w.id, [aL, bR, bL, aR])
  }
  return out
}

/* ------------------------------------------------- extremos compartidos */

export interface Member {
  id: string
  end: 'a' | 'b'
  orig: Vec2
}

/** Todos los extremos de pared que coinciden con alguno de los puntos dados. */
export function membersAt(walls: Wall[], points: Vec2[], tol = NODE_TOL): Member[] {
  const out: Member[] = []
  for (const w of walls) {
    for (const end of ['a', 'b'] as const) {
      const p = w[end]
      if (points.some((q) => dist(p, q) <= tol)) out.push({ id: w.id, end, orig: { x: p.x, y: p.y } })
    }
  }
  return out
}

/* ---------------------------------------------------------------- huecos */

const GAP = 0.5

/** Rango [min, max] del centro del hueco `selfId` sin salirse de la pared ni pisar vecinos (según su posición actual). */
export function freeRange(wall: Wall, openings: Opening[], selfId: string | null, ref: number, width: number): [number, number] {
  const L = dist(wall.a, wall.b)
  let lo = width / 2
  let hi = L - width / 2
  for (const o of openings) {
    if (o.wallId !== wall.id || o.id === selfId) continue
    if (o.offset < ref) lo = Math.max(lo, o.offset + o.width / 2 + width / 2 + GAP)
    else hi = Math.min(hi, o.offset - o.width / 2 - width / 2 - GAP)
  }
  return [lo, Math.max(lo, hi)]
}

/** Mejor offset válido (sin solapar ni salirse) cercano al deseado; null si no cabe. */
export function fitOpening(wall: Wall, openings: Opening[], desired: number, width: number): number | null {
  const L = dist(wall.a, wall.b)
  const lo = width / 2 + 2
  const hi = L - width / 2 - 2
  if (hi < lo) return null
  const others = openings.filter((o) => o.wallId === wall.id)
  const valid = (c: number) =>
    c >= lo - 1e-6 && c <= hi + 1e-6 && others.every((o) => c + width / 2 <= o.offset - o.width / 2 + 1e-6 || c - width / 2 >= o.offset + o.width / 2 - 1e-6)
  const cands = [clamp(desired, lo, hi)]
  for (const o of others) {
    cands.push(o.offset - o.width / 2 - width / 2 - GAP, o.offset + o.width / 2 + width / 2 + GAP)
  }
  let best: number | null = null
  for (const c of cands) {
    if (!valid(c)) continue
    if (best === null || Math.abs(c - desired) < Math.abs(best - desired)) best = c
  }
  if (best === null || Math.abs(best - desired) > width) return null
  return best
}
