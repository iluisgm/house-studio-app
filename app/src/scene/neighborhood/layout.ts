import { pointInPolygon } from '../../core/geometry/collision'
import type { Opening, Room, Vec2, Wall } from '../../core/types'
import { add, CM, mul, pointOnWall, wallNormal } from '../../core/units'
import { random } from '../../look/noise'

/**
 * Vecindario decorativo alrededor de la casa. Función pura y determinista (misma casa → mismo barrio).
 * Unidades: METROS, en un marco local centrado en la casa donde la calle principal queda en +Z
 * (Neighborhood.tsx lo gira hacia el lado de la puerta principal).
 */
export type PropKind =
  | 'round0' | 'round1' | 'palm0' | 'palm1' | 'flame0' | 'flame1' // árboles de detalle
  | 'roundFar' | 'palmFar' | 'flameFar' // versión ligera, a más de 45 m
  | 'bush' | 'bloom' | 'lamp'
  | `house${number}`

export interface Prop {
  kind: PropKind
  x: number
  z: number
  /** Giro en Y (rad); 0 = de frente a +Z. */
  rot: number
  s: number
  /** Color con que se tiñe (pared de la casa, flores de la trinitaria, matiz del árbol). */
  tint: string
}

export interface ParkedCar {
  model: number
  x: number
  z: number
  rot: number
  tint: string
}

export interface Rect {
  x0: number
  z0: number
  x1: number
  z1: number
}

/** Un sentido de la calle principal. */
export interface Lane {
  z: number
  dir: 1 | -1
  /** m/s: todos los de un carril van igual, así nunca se alcanzan. */
  speed: number
  cars: { at: number; model: number; tint: string }[]
}

export interface Layout {
  props: Prop[]
  parked: ParkedCar[]
  lanes: Lane[]
  roads: Rect[]
  walks: Rect[]
  lines: Rect[]
  /** Entradas de coche y caminos de las casas vecinas. */
  drives: Rect[]
  paths: Rect[]
  /** Calle transversal: esquinas interiores de la acera. */
  cross: { x0: number; x1: number }
  zWalk: number
  zRoad: number
  zFar: number
}

export const HOUSE_DESIGNS = 6
export const CAR_MODELS = 4
/** Alturas (m). El piso de la casa está en 0. */
export const GROUND_Y = -0.05
export const ROAD_Y = -0.042
export const WALK_Y = 0.08
/** Puerta de cada diseño de casa vecina, en su marco (frente = +Z). */
export const HOUSE_DOOR_X = [0.7, -0.3, -1.3, 1.7, 0, 0.3]
/** Eje de la entrada de coches de las casas vecinas. */
export const DRIVE_X = 6.35

const YARD = 4 // jardín delantero hasta la acera
export const WALK = 1.8 // dos losas de 90 cm
export const ROAD = 9.6 // aparcados a los lados y dos carriles libres
const LOT = 20
export const REACH = 330 // hasta donde llegan las calles (se pierden en la bruma)
/** Los coches aparecen y desaparecen entre estas dos distancias al centro. */
export const TRAFFIC_FADE: [number, number] = [160, 198]
const NEAR = 45

const WALLS = ['#f3d9a0', '#bfe0d0', '#f6f1e6', '#f2bda6', '#b9d3ec', '#e3d3ea', '#f5e6c8', '#cfe3b8', '#f0c9c0', '#fbf6ea']
const CARS = ['#c8352e', '#e9ecef', '#2f5f9e', '#30363f', '#9fb0bd', '#e0a52d', '#3e7d6c', '#f4f1ea']
const PETALS = ['#e0307f', '#d9409a', '#f0642f', '#f3e3ee', '#c22fa0']

/** `hx`, `hz`: media anchura y medio fondo de la casa (m) en el marco local. */
export function buildLayout(hx: number, hz: number): Layout {
  const rnd = random(20261227)
  const any = <T,>(list: T[]) => list[Math.floor(rnd() * list.length)]
  const props: Prop[] = []
  const put = (kind: PropKind, x: number, z: number, rot = rnd() * Math.PI * 2, s = 0.85 + rnd() * 0.35, tint = '#ffffff') =>
    props.push({ kind, x, z, rot, s, tint })

  // ---- calles (la transversal pasa detrás del primer vecino de la derecha)
  const lotW = Math.max(LOT, 2 * hx + 12)
  const zWalk = hz + YARD
  const zRoad = zWalk + WALK
  const zFar = zRoad + ROAD
  const crossX0 = lotW / 2 + LOT + WALK
  const crossX1 = crossX0 + ROAD
  const roads: Rect[] = [
    { x0: -REACH, x1: REACH, z0: zRoad, z1: zFar },
    { x0: crossX0, x1: crossX1, z0: -REACH, z1: zRoad },
  ]
  const walks: Rect[] = [
    { x0: -REACH, x1: crossX0, z0: zWalk, z1: zRoad },
    { x0: crossX1, x1: REACH, z0: zWalk, z1: zRoad },
    { x0: -REACH, x1: REACH, z0: zFar, z1: zFar + WALK },
    { x0: crossX0 - WALK, x1: crossX0, z0: -REACH, z1: zWalk },
    { x0: crossX1, x1: crossX1 + WALK, z0: -REACH, z1: zWalk },
  ]

  // ---- pintura: eje discontinuo, líneas de borde del cruce y dos pasos de peatones
  const lines: Rect[] = []
  const mid = (zRoad + zFar) / 2
  const crossMid = (crossX0 + crossX1) / 2
  const zebraX = crossX0 - 5.6 // cruza la calle principal, a la izquierda de la esquina
  for (let x = -REACH; x < REACH; x += 6) if (x + 3 < zebraX - 1.2 || x > crossX1 + 1) lines.push({ x0: x, x1: x + 3, z0: mid - 0.06, z1: mid + 0.06 })
  for (let z = zRoad - 9; z > -REACH; z -= 6) lines.push({ x0: crossMid - 0.06, x1: crossMid + 0.06, z0: z - 3, z1: z })
  for (let z = zRoad + 0.45; z + 0.5 < zFar; z += 1) lines.push({ x0: zebraX, x1: zebraX + 2.8, z0: z, z1: z + 0.5 })
  for (let x = crossX0 + 0.45; x + 0.5 < crossX1; x += 1) lines.push({ x0: x, x1: x + 0.5, z0: zRoad - 6.2, z1: zRoad - 3.4 })
  lines.push({ x0: crossX0 + 0.3, x1: crossMid - 0.3, z0: zRoad - 7.3, z1: zRoad - 6.95 })
  lines.push({ x0: zebraX - 0.75, x1: zebraX - 0.4, z0: mid + 0.3, z1: zFar - 0.3 })

  // ---- casas vecinas, con su camino y su entrada de coches
  let count = 0
  const homes: { x: number; z: number; f: 1 | -1 }[] = []
  const drives: Rect[] = []
  const paths: Rect[] = []
  const parked: ParkedCar[] = []
  const home = (x: number, z: number, f: 1 | -1, street: number | null) => {
    const design = count % HOUSE_DESIGNS
    homes.push({ x, z, f })
    put(`house${design}`, x, z, f > 0 ? 0 : Math.PI, 1, WALLS[(count * 7) % WALLS.length])
    if (street !== null) {
      const dx = x + f * DRIVE_X
      const door = x + f * HOUSE_DOOR_X[design]
      const span = (a: number, b: number) => ({ z0: Math.min(a, b), z1: Math.max(a, b) })
      drives.push({ x0: dx - 1.35, x1: dx + 1.35, ...span(z - f * 1.6, street) })
      paths.push({ x0: door - 0.6, x1: door + 0.6, ...span(z + f * 6.05, street) })
      if (count % 5 !== 3) {
        const out = rnd() < 0.5
        parked.push({ model: (count * 3 + 1) % CAR_MODELS, x: dx, z: z + f * (1.4 + rnd() * 1.6), rot: (f > 0) === out ? 0 : Math.PI, tint: CARS[(count * 5 + 2) % CARS.length] })
      }
    }
    count++
  }
  const zSame = zWalk - 9
  const zOpp = zFar + WALK + 9
  const zBack = -Math.max(hz + 25, 31)
  for (const x of [-lotW / 2 - 10, -lotW / 2 - 30, -lotW / 2 - 50, lotW / 2 + 9, crossX1 + WALK + 9, crossX1 + WALK + 29]) home(x, zSame, 1, zWalk)
  for (let i = -4; i <= 3; i++) home(i * LOT + 9, zOpp, -1, zFar + WALK)
  for (const x of [-46, -26, -6, 14]) home(x, zBack, -1, null)

  // ---- mobiliario de la calle
  for (const x of [-lotW / 2 - 41, -lotW / 2 - 19.5, -lotW / 2 + 1, lotW / 2 - 1, crossX0 - 3.4, crossX1 + WALK + 20]) put('lamp', x, zWalk + 0.32, 0, 1)
  for (const x of [-lotW / 2 - 32, -11, 13, crossX1 + 12]) put('lamp', x, zFar + WALK - 0.32, Math.PI, 1)
  parked.push({ model: 0, x: -lotW / 2 - 8, z: zRoad + 1.12, rot: -Math.PI / 2, tint: '#2f5f9e' })
  parked.push({ model: 1, x: 5.5, z: zFar - 1.12, rot: Math.PI / 2, tint: '#e9ecef' })
  parked.push({ model: 2, x: crossX0 + 1.12, z: -hz - 9, rot: 0, tint: '#e0a52d' })

  // se conduce por la derecha: hacia +X por el lado de +Z
  const lanes: Lane[] = [
    { z: mid + 1.36, dir: 1, speed: 7.4, cars: [{ at: 0.42, model: 1, tint: '#c8352e' }, { at: 0.72, model: 2, tint: '#f4f1ea' }, { at: 0.06, model: 3, tint: '#3e7d6c' }] },
    { z: mid - 1.36, dir: -1, speed: 8.2, cars: [{ at: 0.55, model: 0, tint: '#e0a52d' }, { at: 0.08, model: 3, tint: '#9fb0bd' }] },
  ]

  // ---- vegetación
  const inRect = (x: number, z: number, r: number, q: Rect) => x > q.x0 - r && x < q.x1 + r && z > q.z0 - r && z < q.z1 + r
  const blocked = (x: number, z: number, r: number) =>
    (Math.abs(x) < hx + 3 + r && z > -hz - 3 - r && z < zWalk) ||
    homes.some((h) => Math.abs(h.x - x) < 4.9 + r && Math.abs(h.z - z) < 6 + r) ||
    roads.some((q) => inRect(x, z, r, q)) ||
    walks.some((q) => inRect(x, z, r * 0.4, q)) ||
    drives.some((q) => inRect(x, z, r * 0.6, q)) ||
    paths.some((q) => inRect(x, z, r * 0.5, q))
  const leafy = () => {
    // cada árbol con su verde: del amarillento al azulado
    const k = 0.86 + rnd() * 0.26
    const w = rnd() * 0.14 - 0.05
    return `rgb(${[k + w, k, k - w].map((c) => Math.round(Math.min(1, c) * 255)).join(',')})`
  }
  type Species = 'round' | 'palm' | 'flame'
  const tree = (sp: Species, x: number, z: number, s = 0.85 + rnd() * 0.35) => {
    if (blocked(x, z, 1.4)) return
    const far = Math.hypot(x, z) > NEAR
    put(far ? `${sp}Far` : `${sp}${rnd() < 0.5 ? 0 : 1}`, x, z, undefined, s, leafy())
  }
  const shrub = (kind: 'bush' | 'bloom', x: number, z: number, s = 0.85 + rnd() * 0.4) => {
    if (!blocked(x, z, 0.5)) put(kind, x, z, undefined, s, kind === 'bloom' ? any(PETALS) : '#ffffff')
  }
  const pick = (): Species => {
    const n = rnd()
    return n < 0.56 ? 'round' : n < 0.86 ? 'palm' : 'flame'
  }

  // tu propio terreno: unos pocos, lejos de las ventanas
  tree('palm', -hx - 5.5, -hz - 6, 1)
  tree('flame', hx + 5.8, -hz - 7.5, 1.05)
  tree('round', -hx - 6.2, zWalk - 2.6, 0.95)
  tree('palm', hx + 5.6, zWalk - 2, 0.92)
  for (let x = -lotW / 2; x <= lotW / 2; x += 1.05) shrub(rnd() < 0.3 ? 'bloom' : 'bush', x + rnd() * 0.3, -hz - 12 + rnd() * 0.3, 1.15 + rnd() * 0.35)
  for (const side of [-1, 1]) for (let i = 0; i < 4; i++) shrub(i % 2 ? 'bloom' : 'bush', side * (lotW / 2 - 0.4), zWalk - 1.4 - i * 1.15, 1 + rnd() * 0.3)

  // jardines vecinos y acera de enfrente
  for (const h of homes) {
    tree(pick(), h.x - h.f * (7.4 + rnd() * 1.2), h.z + (rnd() - 0.4) * 7 * h.f)
    tree(pick(), h.x - 5 + rnd() * 9, h.z - h.f * (8 + rnd() * 2))
    if (rnd() < 0.6) tree(rnd() < 0.6 ? 'palm' : 'round', h.x - h.f * (4.6 + rnd()), h.z + h.f * 7.6, 0.85 + rnd() * 0.2)
    for (const dx of [-4.2, -3.2, -2.3, 3.4, 4.3]) shrub(rnd() < 0.42 ? 'bloom' : 'bush', h.x + h.f * dx, h.z + h.f * 6.5)
  }

  // arboledas: dispersas entre las casas y cerradas al pie de las colinas
  for (let i = 0; i < 40; i++) {
    const a = rnd() * Math.PI * 2
    const d = 50 + Math.pow(rnd(), 0.8) * 108
    const main = pick()
    const many = 2 + Math.floor(rnd() * 8)
    for (let q = 0; q < many; q++) {
      const g = q * 2.4 + rnd()
      const r = q ? 2.6 * Math.sqrt(q) + rnd() * 2 : 0
      tree(rnd() < 0.72 ? main : pick(), Math.cos(a) * d + Math.cos(g) * r, Math.sin(a) * d + Math.sin(g) * r, 0.9 + rnd() * 0.6)
    }
  }
  for (let i = 0; i < 190; i++) {
    const a = rnd() * Math.PI * 2
    const d = 158 + rnd() * 44
    tree(rnd() < 0.85 ? 'round' : 'palm', Math.cos(a) * d, Math.sin(a) * d, 1.4 + rnd() * 0.8)
  }
  return { props, parked, lanes, roads, walks, lines, drives, paths, cross: { x0: crossX0, x1: crossX1 }, zWalk, zRoad, zFar }
}

export interface FrontDoor {
  /** Centro de la puerta (cm del plano). */
  at: Vec2
  /** Unitario hacia la calle, alineado con los ejes del plano. */
  out: Vec2
}

const luminance = (hex = '#ffffff') => {
  const n = parseInt(hex.slice(1), 16)
  return Number.isFinite(n) ? 0.3 * (n >> 16) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255) : 255
}

/**
 * Puerta principal = la puerta exterior de color más oscuro (las interiores son blancas, y mientras falten
 * habitaciones por dibujar también dan "afuera").
 */
export function findFrontDoor(walls: Wall[], openings: Opening[], rooms: Room[]): FrontDoor | null {
  let best: (FrontDoor & { lum: number }) | null = null
  for (const o of openings) {
    if (o.type !== 'door') continue
    const w = walls.find((x) => x.id === o.wallId)
    if (!w) continue
    const at = pointOnWall(w, o.offset)
    const n = wallNormal(w)
    const inside = [1, -1].map((s) => {
      const p = add(at, mul(n, s * (w.thickness / 2 + 20)))
      return rooms.some((r) => pointInPolygon(p, r.polygon))
    })
    if (inside[0] === inside[1]) continue
    const v = mul(n, inside[0] ? -1 : 1)
    const out = Math.abs(v.x) > Math.abs(v.y) ? { x: Math.sign(v.x), y: 0 } : { x: 0, y: Math.sign(v.y) }
    const lum = luminance(o.color)
    if (!best || lum < best.lum - 1) best = { at, out, lum }
  }
  return best
}

/** Punto del plano (cm) en el marco local (m): +Z = hacia la calle, +X = a su izquierda visto desde arriba. */
export function toLocal(p: Vec2, center: Vec2, out: Vec2): { x: number; z: number } {
  const d = { x: (p.x - center.x) * CM, y: (p.y - center.y) * CM }
  return { x: d.x * out.y - d.y * out.x, z: d.x * out.x + d.y * out.y }
}

/** Camino de la puerta a la acera, en el marco local (m). */
export function doorPath(door: FrontDoor, center: Vec2, hz: number): Rect {
  const { x, z } = toLocal(door.at, center, door.out)
  return { x0: x - 0.6, x1: x + 0.6, z0: z, z1: hz + YARD }
}
