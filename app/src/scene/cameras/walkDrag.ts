import type { PlacedItem, Vec2 } from '../../core/types'
import { snap } from '../../core/units'
import { BODY_RADIUS, type Obstacle } from './walkCollision'
import { EYE_HEIGHT_CM } from './walkShared'

/**
 * Mover un objeto en el modo "Caminar" (cm del plano). A la altura de los ojos el rayo del mouse casi no toca el piso,
 * así que se trabaja con ángulos: el lado del mouse gira el objeto alrededor de quien camina y el alto lo acerca o lo
 * aleja (en los de pared, lo sube o lo baja). Así nunca sale disparado, y si uno camina se lo lleva consigo.
 */

/** Dirección de la mirada hacia el puntero: `az` = rumbo en el plano, `pitch` = inclinación (rad). */
export interface Aim {
  az: number
  pitch: number
}

export interface WalkGrab {
  aim: Aim
  base: Aim
  elevation: number
  /** false = al agarrarlo ya había una pared en medio (visto por una puerta): no se usa la pared como tope. */
  walls: boolean
}

export interface WalkSpot {
  x: number
  y: number
  /** Sólo en los de pared. */
  elevation?: number
  /** Pared en la que cae un objeto de pared. */
  wallId?: string
}

const MAX_DIST = 1200
const MAX_PITCH = 1.4
const MIN_PITCH = 0.02
/** Los de pared conservan su altura mientras el mouse no suba o baje más que esto (cm). */
const KEEP_HEIGHT = 6

const dirOf = (az: number): Vec2 => ({ x: Math.sin(az), y: Math.cos(az) })
const frontOf = (deg: number): Vec2 => {
  const r = (deg * Math.PI) / 180
  return { x: -Math.sin(r), y: Math.cos(r) }
}
const clampN = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/** Primer sólido de pared en una dirección. */
function firstWall(o: Vec2, dir: Vec2, walls: Obstacle[]): { t: number; n: Vec2; wallId?: string } | null {
  let best: { t: number; n: Vec2; wallId?: string } | null = null
  for (const w of walls)
    for (let i = 0; i < w.poly.length; i++) {
      const a = w.poly[i]
      const b = w.poly[(i + 1) % w.poly.length]
      const ex = b.x - a.x
      const ey = b.y - a.y
      const den = dir.x * ey - dir.y * ex
      if (Math.abs(den) < 1e-9) continue
      const t = ((a.x - o.x) * ey - (a.y - o.y) * ex) / den
      const u = ((a.x - o.x) * dir.y - (a.y - o.y) * dir.x) / den
      if (t < 0.5 || u < 0 || u > 1 || (best && t >= best.t)) continue
      const l = Math.hypot(ex, ey) || 1
      const s = -ey * dir.x + ex * dir.y > 0 ? -1 : 1 // normal hacia quien mira
      best = { t, n: { x: (-ey / l) * s, y: (ex / l) * s }, wallId: w.wallId }
    }
  return best
}

/** Medio ancho del objeto en una dirección. */
function extent(it: Pick<PlacedItem, 'width' | 'depth' | 'rotation'>, n: Vec2): number {
  const f = frontOf(it.rotation)
  return (Math.abs(n.x * f.y - n.y * f.x) * it.width + Math.abs(n.x * f.x + n.y * f.y) * it.depth) / 2
}

/** Cuánto le falta al objeto, centrado en `c`, para no meterse en la pared que se ve en esa dirección (<= 0 = cabe). */
function overlap(eye: Vec2, c: Vec2, it: PlacedItem, walls: Obstacle[]): { by: number; n: Vec2 } | null {
  const l = Math.hypot(c.x - eye.x, c.y - eye.y) || 1
  const dir = { x: (c.x - eye.x) / l, y: (c.y - eye.y) / l }
  const hit = firstWall(eye, dir, walls)
  if (!hit) return null
  const gap = (c.x - eye.x - dir.x * hit.t) * hit.n.x + (c.y - eye.y - dir.y * hit.t) * hit.n.y
  return { by: extent(it, hit.n) - gap, n: hit.n }
}

/** Saca el objeto de las paredes empujándolo de lado: contra una pared resbala, no se frena. */
function keepInside(eye: Vec2, c: Vec2, it: PlacedItem, walls: Obstacle[]): Vec2 {
  let p = c
  for (let i = 0; i < 3; i++) {
    const o = overlap(eye, p, it, walls)
    if (!o || o.by <= 0.1) break
    p = { x: p.x + o.n.x * o.by, y: p.y + o.n.y * o.by }
  }
  // las paredes que quedan a los costados no están en la línea de la mirada
  const f = frontOf(it.rotation)
  const axes: [Vec2, number][] = [[{ x: f.y, y: -f.x }, it.width / 2], [f, it.depth / 2]]
  for (const [v, half] of axes) {
    const a = half - (firstWall(p, v, walls)?.t ?? Infinity)
    const b = half - (firstWall(p, { x: -v.x, y: -v.y }, walls)?.t ?? Infinity)
    if (a > 0 === b > 0) continue // cabe, o no cabe por ningún lado
    const k = a > 0 ? -a : b
    p = { x: p.x + v.x * k, y: p.y + v.y * k }
  }
  return p
}

export function grabInWalk(it: PlacedItem, eye: Vec2, aim: Aim, walls: Obstacle[]): WalkGrab {
  const f = frontOf(it.rotation)
  // los de pared se llevan por su espalda, que es lo que toca la pared
  const k = it.mount === 'wall' ? it.depth / 2 : 0
  const [dx, dy] = [it.x - f.x * k - eye.x, it.y - f.y * k - eye.y]
  const dist = Math.max(1, Math.hypot(dx, dy))
  const az = Math.atan2(dx, dy)
  const refY = it.mount === 'floor' ? 0 : it.elevation
  return {
    aim,
    base: { az, pitch: Math.atan2(refY - EYE_HEIGHT_CM, dist) },
    elevation: it.elevation,
    walls: it.mount === 'wall' || (overlap(eye, it, it, walls)?.by ?? 0) < 8,
  }
}

export function dragInWalk(g: WalkGrab, it: PlacedItem, eye: Vec2, aim: Aim, walls: Obstacle[], ceiling: number, grid: number): WalkSpot | null {
  const az = g.base.az + aim.az - g.aim.az
  const pitch = g.base.pitch + aim.pitch - g.aim.pitch
  const dir = dirOf(az)

  if (it.mount === 'wall') {
    const hit = firstWall(eye, dir, walls)
    if (!hit) return null
    const raw = EYE_HEIGHT_CM + Math.tan(clampN(pitch, -MAX_PITCH, MAX_PITCH)) * hit.t
    const elevation = Math.abs(raw - g.elevation) < KEEP_HEIGHT ? g.elevation : snap(raw, grid)
    return {
      x: eye.x + dir.x * hit.t + (hit.n.x * it.depth) / 2,
      y: eye.y + dir.y * hit.t + (hit.n.y * it.depth) / 2,
      elevation: Math.round(clampN(elevation, 0, Math.max(0, ceiling - it.height)) * 10) / 10,
      wallId: hit.wallId,
    }
  }

  // altura de la superficie por la que corre: el piso o el techo
  const rise = it.mount === 'ceiling' ? Math.max(20, g.elevation - EYE_HEIGHT_CM) : -EYE_HEIGHT_CM
  const p = clampN(Math.abs(rise > 0 ? Math.max(pitch, 0) : Math.min(pitch, 0)), MIN_PITCH, MAX_PITCH)
  const near = it.mount === 'ceiling' ? 0 : extent(it, dir) + BODY_RADIUS + 6
  const dist = clampN(Math.abs(rise) / Math.tan(p), near, MAX_DIST)
  const spot = { x: eye.x + dir.x * dist, y: eye.y + dir.y * dist }
  return g.walls ? keepInside(eye, spot, it, walls) : spot
}
