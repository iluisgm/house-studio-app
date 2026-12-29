import type { House, Id, Opening, PlacedItem, Vec2, Wall } from '../types'
import { rotate } from '../units'
import { SHOWER_FLOOR_H, walkInShowerDims } from '../walkInShower'

/**
 * Colisiones en planta (+ rango vertical). Todo en cm del plano.
 *
 * Reglas:
 *  - kind 'rug' nunca choca.
 *  - Objeto vs objeto: SAT entre rectangulos orientados; se ignoran solapes < 0.5 cm (objetos al ras).
 *  - Objeto vs pared: la pared se trata como "solidos" (tramos sin huecos + antepecho y dintel de cada hueco),
 *    con tolerancia de 1 cm. Un objeto dentro del vano de una puerta no choca con la pared.
 *  - La ducha de obra ('walkin') es un espacio abierto: sólo son sólidos su piso, el murete y el cristal, así que
 *    dentro caben repisas y toalleros, y por encima del murete puede asomar algo colgado.
 *  - Objetos mount 'wall' pueden estar embebidos hasta la mitad del grosor: se prueban contra el eje de la pared.
 */

const ITEM_TOL = 0.5
const WALL_TOL = 1
const V_TOL = 0.5

type FootprintInput = Pick<PlacedItem, 'x' | 'y' | 'width' | 'depth' | 'rotation'> & { params?: PlacedItem['params'] }

/**
 * Sofá cama: `params.openDepth` = fondo total abierto (de la espalda al final del colchón) y `params.open`.
 * Devuelve cuánto crece la huella hacia el FRENTE (+y local) cuando está abierto; 0 si no aplica.
 */
export function openFrontExtension(item: Pick<PlacedItem, 'depth'> & { params?: PlacedItem['params'] }): number {
  const od = item.params?.openDepth
  if (item.params?.open !== true || typeof od !== 'number') return 0
  return Math.max(0, od - (item.depth || 0))
}

/** 4 esquinas de la huella del objeto (rectangulo rotado) en cm del plano. Incluye el sofá cama abierto. */
export function itemFootprint(item: FootprintInput): Vec2[] {
  const hw = (item.width || 0) / 2
  const hd = (item.depth || 0) / 2
  const front = hd + openFrontExtension(item)
  const r = item.rotation || 0
  const local: Vec2[] = [
    { x: -hw, y: -hd },
    { x: hw, y: -hd },
    { x: hw, y: front },
    { x: -hw, y: front },
  ]
  return local.map((p) => {
    const q = rotate(p, r)
    return { x: item.x + q.x, y: item.y + q.y }
  })
}

const wallFrame = (w: Wall) => {
  const dx = w.b.x - w.a.x
  const dy = w.b.y - w.a.y
  const L = Math.hypot(dx, dy)
  const d = L > 1e-9 ? { x: dx / L, y: dy / L } : { x: 1, y: 0 }
  return { L, d, n: { x: -d.y, y: d.x } }
}

/** Rectangulo [s0,s1] a lo largo de la pared, con semigrosor h. */
function wallRect(w: Wall, s0: number, s1: number, h: number): Vec2[] {
  const { d, n } = wallFrame(w)
  const p = (s: number, o: number): Vec2 => ({ x: w.a.x + d.x * s + n.x * o, y: w.a.y + d.y * s + n.y * o })
  return [p(s0, -h), p(s1, -h), p(s1, h), p(s0, h)]
}

/** 4 esquinas del rectangulo de la pared (eje +- grosor/2). */
export function wallFootprint(wall: Wall): Vec2[] {
  const { L } = wallFrame(wall)
  return wallRect(wall, 0, L, (wall.thickness || 0) / 2)
}

/* ------------------------------------------------------------------ SAT */

function axesOf(poly: Vec2[]): Vec2[] {
  const out: Vec2[] = []
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]
    const q = poly[(i + 1) % poly.length]
    const ex = q.x - p.x
    const ey = q.y - p.y
    const l = Math.hypot(ex, ey)
    if (l < 1e-6) continue
    out.push({ x: -ey / l, y: ex / l })
  }
  return out
}

/**
 * Penetracion minima (cm) entre dos poligonos convexos por SAT.
 * <= 0 significa separados (o tocandose). Soporta poligonos degenerados (segmentos).
 */
export function polygonPenetration(a: Vec2[], b: Vec2[]): number {
  if (a.length < 2 || b.length < 2) return 0
  let axes = [...axesOf(a), ...axesOf(b)]
  if (axes.length === 0) return 0
  let min = Infinity
  for (const ax of axes) {
    let a0 = Infinity
    let a1 = -Infinity
    let b0 = Infinity
    let b1 = -Infinity
    for (const p of a) {
      const t = p.x * ax.x + p.y * ax.y
      if (t < a0) a0 = t
      if (t > a1) a1 = t
    }
    for (const p of b) {
      const t = p.x * ax.x + p.y * ax.y
      if (t < b0) b0 = t
      if (t > b1) b1 = t
    }
    const o = Math.min(a1, b1) - Math.max(a0, b0)
    if (o <= 0) return o
    if (o < min) min = o
  }
  axes = []
  return min
}

const verticalOverlap = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0)

/** Se solapan dos objetos? Considera tambien el rango vertical (elevation..elevation+height). */
export function itemsOverlap(a: PlacedItem, b: PlacedItem): boolean {
  if (a.kind === 'rug' || b.kind === 'rug') return false
  const ae = a.elevation || 0
  const be = b.elevation || 0
  if (verticalOverlap(ae, ae + (a.height || 0), be, be + (b.height || 0)) <= V_TOL) return false
  if (polygonPenetration(itemFootprint(a), itemFootprint(b)) <= ITEM_TOL) return false
  if (!isWalkInShower(a) && !isWalkInShower(b)) return true
  const bs = itemSolids(b)
  return itemSolids(a).some((p) =>
    bs.some((q) => verticalOverlap(p.z0, p.z1, q.z0, q.z1) > V_TOL && polygonPenetration(p.poly, q.poly) > ITEM_TOL),
  )
}

const isWalkInShower = (i: Pick<PlacedItem, 'kind' | 'params'>) => i.kind === 'shower' && i.params?.style === 'walkin'

/** Partes macizas de un objeto: casi siempre su caja completa; la ducha de obra se descompone. */
function itemSolids(item: PlacedItem): { poly: Vec2[]; z0: number; z1: number }[] {
  const e = item.elevation || 0
  if (!isWalkInShower(item)) return [{ poly: itemFootprint(item), z0: e, z1: e + (item.height || 0) }]
  const X = item.width / 2
  const Z = item.depth / 2
  const { curbH, curbW, glassW, glassZ } = walkInShowerDims(item)
  const rect = (x0: number, x1: number, y0: number, y1: number) =>
    [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }].map((p) => {
      const q = rotate(p, item.rotation || 0)
      return { x: item.x + q.x, y: item.y + q.y }
    })
  return [
    { poly: rect(-X, X, -Z, Z - curbW), z0: e, z1: e + SHOWER_FLOOR_H },
    { poly: rect(-X, X, Z - curbW, Z), z0: e, z1: e + curbH },
    { poly: rect(-X, -X + glassW, glassZ - 0.5, glassZ + 0.5), z0: e + curbH, z1: e + item.height },
  ]
}

/* --------------------------------------------------------- solidos de pared */

export interface WallSolid {
  wallId: Id
  /** Poligono en planta. */
  poly: Vec2[]
  /** Rango vertical (cm). */
  z0: number
  z1: number
}

/** Intervalos [s0,s1] de los huecos de la pared, acotados a su largo. */
export function openingIntervals(wall: Wall, openings: Opening[]): { s0: number; s1: number; o: Opening }[] {
  const { L } = wallFrame(wall)
  const out: { s0: number; s1: number; o: Opening }[] = []
  for (const o of openings) {
    if (o.wallId !== wall.id || !Number.isFinite(o.offset) || !(o.width > 0)) continue
    const s0 = Math.max(0, o.offset - o.width / 2)
    const s1 = Math.min(L, o.offset + o.width / 2)
    if (s1 - s0 > 0.5) out.push({ s0, s1, o })
  }
  return out.sort((p, q) => p.s0 - q.s0)
}

/**
 * Descompone una pared en solidos (tramos llenos + antepechos + dinteles).
 * `halfThickness` permite usar un grosor distinto (p. ej. 0 = eje, para objetos de pared).
 */
export function wallSolids(wall: Wall, openings: Opening[] = [], halfThickness?: number): WallSolid[] {
  const { L } = wallFrame(wall)
  if (!(L > 0.5)) return []
  const h = halfThickness ?? (wall.thickness || 0) / 2
  const H = wall.height || 0
  const ivs = openingIntervals(wall, openings)
  const solids: WallSolid[] = []
  // tramos llenos entre huecos
  let cur = 0
  for (const iv of ivs) {
    if (iv.s0 > cur + 0.01) solids.push({ wallId: wall.id, poly: wallRect(wall, cur, iv.s0, h), z0: 0, z1: H })
    cur = Math.max(cur, iv.s1)
  }
  if (L > cur + 0.01) solids.push({ wallId: wall.id, poly: wallRect(wall, cur, L, h), z0: 0, z1: H })
  // antepecho y dintel
  for (const iv of ivs) {
    const sill = Math.max(0, iv.o.sill || 0)
    const head = sill + Math.max(0, iv.o.height || 0)
    const poly = wallRect(wall, iv.s0, iv.s1, h)
    if (sill > 0.01) solids.push({ wallId: wall.id, poly, z0: 0, z1: Math.min(sill, H) })
    if (head < H - 0.01) solids.push({ wallId: wall.id, poly, z0: head, z1: H })
  }
  return solids
}

/**
 * El objeto atraviesa alguna pared? (tolerancia de 1 cm para objetos pegados a la pared).
 * `openings` (opcional) hace que los vanos no bloqueen.
 */
export function itemHitsWall(item: PlacedItem, walls: Wall[], openings: Opening[] = []): boolean {
  return wallsHitByItem(item, walls, openings).length > 0
}

/** Ids de las paredes que atraviesa el objeto. */
export function wallsHitByItem(item: PlacedItem, walls: Wall[], openings: Opening[] = []): Id[] {
  if (item.kind === 'rug') return []
  const fp = itemFootprint(item)
  const e0 = item.elevation || 0
  const e1 = e0 + (item.height || 0)
  const embedded = item.mount === 'wall'
  const hit: Id[] = []
  for (const w of walls) {
    const solids = wallSolids(w, openings, embedded ? 0 : undefined)
    for (const s of solids) {
      if (verticalOverlap(e0, e1, s.z0, s.z1) <= V_TOL) continue
      if (polygonPenetration(fp, s.poly) > WALL_TOL) {
        hit.push(w.id)
        break
      }
    }
  }
  return hit
}

/** Ids de todos los objetos que chocan con otro objeto o con una pared. Las alfombras (kind 'rug') no chocan. */
export function findCollisions(house: House): Id[] {
  try {
    const items = (house.items ?? []).filter((i) => i && i.kind !== 'rug')
    const walls = house.walls ?? []
    const openings = house.openings ?? []
    const bad = new Set<Id>()
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        if (itemsOverlap(items[i], items[j])) {
          bad.add(items[i].id)
          bad.add(items[j].id)
        }
      }
      if (!bad.has(items[i].id) && itemHitsWall(items[i], walls, openings)) bad.add(items[i].id)
    }
    return (house.items ?? []).filter((i) => bad.has(i.id)).map((i) => i.id)
  } catch {
    return []
  }
}

/* ------------------------------------------------------------- ayudantes */

/** Punto dentro de poligono (par-impar). */
export function pointInPolygon(p: Vec2, poly: Vec2[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]
    const b = poly[j]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y || 1e-12) + a.x) inside = !inside
  }
  return inside
}

export interface WallFaceHit {
  wall: Wall
  /** Normal unitaria de la cara, apuntando hacia el lado donde esta el punto. */
  normal: Vec2
  /** Distancia con signo del punto a la cara (negativa = dentro de la pared). */
  faceDistance: number
  /** Offset a lo largo del eje (cm desde wall.a). */
  offset: number
  /** Punto de la cara mas cercano (en el eje desplazado grosor/2). */
  facePoint: Vec2
}

/** Cara de pared mas cercana a un punto (solo si su proyeccion cae dentro de la pared +- margen). */
export function nearestWallFace(p: Vec2, walls: Wall[], margin = 0): WallFaceHit | null {
  let best: WallFaceHit | null = null
  for (const w of walls) {
    const { L, d, n } = wallFrame(w)
    if (!(L > 1)) continue
    const ax = p.x - w.a.x
    const ay = p.y - w.a.y
    const s = ax * d.x + ay * d.y
    if (s < -margin || s > L + margin) continue
    const dist = d.x * ay - d.y * ax // = dot(ap, n)
    const side = dist >= 0 ? 1 : -1
    const h = (w.thickness || 0) / 2
    const faceDistance = Math.abs(dist) - h
    const sc = Math.max(0, Math.min(L, s))
    const normal = { x: n.x * side, y: n.y * side }
    const facePoint = { x: w.a.x + d.x * sc + normal.x * h, y: w.a.y + d.y * sc + normal.y * h }
    if (!best || Math.abs(faceDistance) < Math.abs(best.faceDistance)) best = { wall: w, normal, faceDistance, offset: s, facePoint }
  }
  return best
}

/** Rotacion (grados) para que el FRENTE de un objeto mire en la direccion `n`. */
export const rotationFacing = (n: Vec2): number => {
  const r = (Math.atan2(-n.x, n.y) * 180) / Math.PI
  return Math.round(((r % 360) + 360) % 360 * 1000) / 1000
}

/**
 * Ajuste a pared: si la espalda del objeto queda a menos de `threshold` cm de una cara de pared,
 * devuelve el centro pegado al ras y la rotacion con el frente hacia fuera de la pared.
 */
export function snapToWall(
  center: Vec2,
  item: Pick<PlacedItem, 'width' | 'depth'>,
  walls: Wall[],
  threshold = 15,
): { x: number; y: number; rotation: number; wallId: Id } | null {
  let best: { x: number; y: number; rotation: number; wallId: Id; gap: number } | null = null
  const hd = (item.depth || 0) / 2
  for (const w of walls) {
    const { L, d, n } = wallFrame(w)
    if (!(L > 1)) continue
    const ax = center.x - w.a.x
    const ay = center.y - w.a.y
    const s = ax * d.x + ay * d.y
    const margin = (item.width || 0) / 2
    if (s < -margin || s > L + margin) continue
    const dist = d.x * ay - d.y * ax
    const side = dist >= 0 ? 1 : -1
    const h = (w.thickness || 0) / 2
    const gap = Math.abs(dist) - h - hd
    if (Math.abs(gap) > threshold) continue
    if (best && Math.abs(gap) >= Math.abs(best.gap)) continue
    const normal = { x: n.x * side, y: n.y * side }
    const off = h + hd
    best = {
      x: w.a.x + d.x * s + normal.x * off,
      y: w.a.y + d.y * s + normal.y * off,
      rotation: rotationFacing(normal),
      wallId: w.id,
      gap,
    }
  }
  if (!best) return null
  return { x: best.x, y: best.y, rotation: best.rotation, wallId: best.wallId }
}

/* ------------------------------------------------------------ distancias */

export type ItemSide = 'front' | 'back' | 'left' | 'right'

export interface Clearance {
  side: ItemSide
  /** Punto de partida en el lado del objeto. */
  from: Vec2
  /** Punto de impacto (pared/objeto). null si no hay nada en esa direccion. */
  to: Vec2 | null
  /** cm libres. null si no hay nada. */
  distance: number | null
}

function raySegment(o: Vec2, dir: Vec2, a: Vec2, b: Vec2): number | null {
  const ex = b.x - a.x
  const ey = b.y - a.y
  const den = dir.x * ey - dir.y * ex
  if (Math.abs(den) < 1e-12) return null
  const qx = a.x - o.x
  const qy = a.y - o.y
  const t = (qx * ey - qy * ex) / den
  const u = (qx * dir.y - qy * dir.x) / den
  if (t < -1e-6 || u < -1e-9 || u > 1 + 1e-9) return null
  return Math.max(0, t)
}

/**
 * Distancia libre desde cada uno de los 4 lados del objeto hasta la pared u objeto mas cercano
 * en esa direccion (considera solo obstaculos que se solapan en altura). Alcance maximo `maxRange`.
 */
export function itemClearances(item: PlacedItem, house: House, maxRange = 2000): Clearance[] {
  const e0 = item.elevation || 0
  const e1 = e0 + (item.height || 0)
  const obstacles: Vec2[][] = []
  for (const w of house.walls ?? []) {
    for (const s of wallSolids(w, house.openings ?? [])) {
      if (verticalOverlap(e0, e1, s.z0, s.z1) > V_TOL) obstacles.push(s.poly)
    }
  }
  for (const o of house.items ?? []) {
    if (o.id === item.id || o.kind === 'rug') continue
    const oe = o.elevation || 0
    if (verticalOverlap(e0, e1, oe, oe + (o.height || 0)) <= V_TOL) continue
    obstacles.push(itemFootprint(o))
  }
  const hw = (item.width || 0) / 2
  const hd = (item.depth || 0) / 2
  const r = item.rotation || 0
  const toPlan = (p: Vec2): Vec2 => {
    const q = rotate(p, r)
    return { x: item.x + q.x, y: item.y + q.y }
  }
  const sides: { side: ItemSide; dir: Vec2; pts: Vec2[] }[] = [
    { side: 'front', dir: { x: 0, y: 1 }, pts: [{ x: 0, y: hd }, { x: -hw + 1, y: hd }, { x: hw - 1, y: hd }] },
    { side: 'back', dir: { x: 0, y: -1 }, pts: [{ x: 0, y: -hd }, { x: -hw + 1, y: -hd }, { x: hw - 1, y: -hd }] },
    { side: 'right', dir: { x: 1, y: 0 }, pts: [{ x: hw, y: 0 }, { x: hw, y: -hd + 1 }, { x: hw, y: hd - 1 }] },
    { side: 'left', dir: { x: -1, y: 0 }, pts: [{ x: -hw, y: 0 }, { x: -hw, y: -hd + 1 }, { x: -hw, y: hd - 1 }] },
  ]
  return sides.map(({ side, dir, pts }) => {
    const wd = rotate(dir, r)
    let best: { t: number; from: Vec2 } | null = null
    for (const lp of pts) {
      const o = toPlan(lp)
      for (const poly of obstacles) {
        if (pointInPolygon(o, poly)) continue
        for (let i = 0; i < poly.length; i++) {
          const t = raySegment(o, wd, poly[i], poly[(i + 1) % poly.length])
          if (t !== null && t <= maxRange && (!best || t < best.t)) best = { t, from: o }
        }
      }
    }
    if (!best) return { side, from: toPlan(pts[0]), to: null, distance: null }
    return {
      side,
      from: best.from,
      to: { x: best.from.x + wd.x * best.t, y: best.from.y + wd.y * best.t },
      distance: Math.round(best.t * 10) / 10,
    }
  })
}
