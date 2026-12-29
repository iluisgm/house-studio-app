import type { Vec2, Wall } from '../core/types'
import { dist, rad2deg, snap as snapN } from '../core/units'
import { closestOnSegment } from './geom'

export type SnapKind = 'end' | 'wall' | 'axis' | 'angle' | 'grid' | 'free'

export interface Guide {
  a: Vec2
  b: Vec2
}

export interface SnapResult {
  p: Vec2
  kind: SnapKind
  guides: Guide[]
}

export interface SnapOpts {
  /** Escala de la vista (px por cm): las tolerancias se miden en píxeles. */
  k: number
  /** Paso de rejilla en cm (0 = sin rejilla). */
  grid: number
  walls: Wall[]
  excludeWalls?: ReadonlySet<string>
  /** Punto previo: activa ajuste angular (ortogonal) y longitud a rejilla. */
  from?: Vec2
  /** Puntos de referencia para alineación horizontal/vertical. */
  refs?: Vec2[]
  /** Puntos extra a los que imantar (p.ej. inicio de la cadena). */
  extraPoints?: Vec2[]
  /** Esquinas de los polígonos de pared (medición). */
  polyPoints?: Vec2[]
  /** Aristas de los polígonos de pared (medición). */
  edges?: [Vec2, Vec2][]
  /** Shift: pasos de 45° estrictos. */
  shift?: boolean
  /** Alt: sin ajustes. */
  alt?: boolean
  /** Desactiva el ajuste angular suave (0/90°) cuando no hay Shift. */
  noSoftOrtho?: boolean
  /** No imantar a puntos sobre el eje de las paredes. */
  noOnWall?: boolean
}

const round1 = (n: number) => Math.round(n * 10) / 10

export function snapPoint(raw: Vec2, o: SnapOpts): SnapResult {
  const free: SnapResult = { p: raw, kind: 'free', guides: [] }
  if (o.alt) return free
  const px = 1 / o.k
  const tolEnd = 12 * px
  const excl = o.excludeWalls

  /* 1) extremos de pared / puntos extra / esquinas */
  let best = null as Vec2 | null
  let bestD = tolEnd
  const consider = (p: Vec2) => {
    const d = dist(p, raw)
    if (d < bestD) {
      bestD = d
      best = p
    }
  }
  for (const w of o.walls) {
    if (excl?.has(w.id)) continue
    consider(w.a)
    consider(w.b)
  }
  o.extraPoints?.forEach(consider)
  o.polyPoints?.forEach(consider)
  if (best) return { p: best as Vec2, kind: "end", guides: [] }

  /* 2) puntos sobre paredes (ejes o aristas) */
  if (!o.noOnWall) {
    let bq: Vec2 | null = null
    let bd = 10 * px
    for (const w of o.walls) {
      if (excl?.has(w.id)) continue
      const c = closestOnSegment(raw, w.a, w.b)
      if (c.d < bd) {
        bd = c.d
        bq = c.q
      }
    }
    for (const [a, b] of o.edges ?? []) {
      const c = closestOnSegment(raw, a, b)
      if (c.d < bd) {
        bd = c.d
        bq = c.q
      }
    }
    if (bq) return { p: { x: round1(bq.x), y: round1(bq.y) }, kind: 'wall', guides: [] }
  }

  /* 3) ajuste angular respecto al punto previo */
  if (o.from) {
    const vx = raw.x - o.from.x
    const vy = raw.y - o.from.y
    const L = Math.hypot(vx, vy)
    if (L > 1e-6) {
      const ang = rad2deg(Math.atan2(vy, vx))
      const step = o.shift ? 45 : 90
      const nearest = Math.round(ang / step) * step
      if (o.shift || (!o.noSoftOrtho && Math.abs(ang - nearest) < 7)) {
        const L2 = o.grid > 0 ? Math.max(o.grid, snapN(L, o.grid)) : L
        const r = (nearest * Math.PI) / 180
        const p = { x: round1(o.from.x + Math.cos(r) * L2), y: round1(o.from.y + Math.sin(r) * L2) }
        return { p, kind: 'angle', guides: [{ a: o.from, b: p }] }
      }
    }
  }

  /* 4) alineación con otros puntos + rejilla */
  const refs = o.refs ?? []
  const tolAxis = 8 * px
  const guides: Guide[] = []
  let x = raw.x
  let y = raw.y
  let ax: Vec2 | null = null
  let ay: Vec2 | null = null
  let bdx = tolAxis
  let bdy = tolAxis
  for (const r of refs) {
    const dx = Math.abs(r.x - raw.x)
    const dy = Math.abs(r.y - raw.y)
    if (dx < bdx) {
      bdx = dx
      ax = r
    }
    if (dy < bdy) {
      bdy = dy
      ay = r
    }
  }
  if (ax) x = (ax as Vec2).x
  else if (o.grid > 0) x = snapN(raw.x, o.grid)
  if (ay) y = (ay as Vec2).y
  else if (o.grid > 0) y = snapN(raw.y, o.grid)
  const p = { x: round1(x), y: round1(y) }
  if (ax) guides.push({ a: ax, b: p })
  if (ay) guides.push({ a: ay, b: p })
  const kind: SnapKind = ax || ay ? 'axis' : o.grid > 0 ? 'grid' : 'free'
  return { p, kind, guides }
}
