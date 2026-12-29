import { Color, InstancedMesh, Mesh, Object3D, type BufferGeometry, type Material } from 'three'
import { pointInPolygon } from '../../core/geometry/collision'
import type { Opening, Room, Vec2, Wall } from '../../core/types'
import { CM, wallDir, wallLength, wallNormal } from '../../core/units'
import { hash2, noise, random, smooth } from '../../look/noise'
import type { FlowerSpot, Spot } from './fauna'
import { doorPath, GROUND_Y, toLocal, type FrontDoor, type Layout, type Rect } from './layout'
import { flower, grassTuft } from './plants'
import { paint, Shape, type V3 } from './shape'
import { streetIron } from './street'

/**
 * El jardín de TU casa: césped de briznas, flores sueltas, arriates junto a las paredes y el camino de losas.
 * Depende de la planta: se vuelve a sembrar sólo cuando cambia (`setPlan`). Nada crece dentro de la casa.
 */
export interface Plan {
  walls: Wall[]
  openings: Opening[]
  rooms: Room[]
  door: FrontDoor | null
  /** Centro de la casa (cm del plano) y rumbo de la calle: definen el marco local. */
  center: Vec2
  out: Vec2
  /** Caja de la casa (cm), por si aún no hay habitaciones cerradas. */
  bounds: { minX: number; minY: number; maxX: number; maxY: number }
}

export interface Garden {
  meshes: (InstancedMesh | Mesh)[]
  /** Devuelve los sitios con flores, para las mariposas. */
  setPlan: (plan: Plan) => FlowerSpot[]
  grass: InstancedMesh
  dispose: () => void
}

const TUFTS = 14000
const FLOWERS = 640
/** Separación del césped a la cara de las paredes (m). */
const CLEAR = 0.25
const PETALS = ['#ffffff', '#ffd84d', '#ff8fb5', '#c9a3ff', '#ff9a4d', '#ff6f6f']

interface Seg {
  ax: number
  az: number
  bx: number
  bz: number
  /** Medio grosor + separación. */
  r: number
}

interface Bed {
  /** Centro del borde pegado a la pared, eje a lo largo y hacia fuera. */
  c: Spot
  u: Spot
  n: Spot
  L: number
  D: number
}

const inRect = (x: number, z: number, q: Rect, r: number) => x > q.x0 - r && x < q.x1 + r && z > q.z0 - r && z < q.z1 + r

/** Tramos de pared exterior sin puertas donde cabe un arriate (las ventanas altas no estorban: las flores no llegan). */
function findBeds(plan: Plan, local: (p: Vec2) => Spot): Bed[] {
  const found: (Bed & { wall: string })[] = []
  const outside = (p: Vec2) => !plan.rooms.some((r) => pointInPolygon(p, r.polygon))
  if (!plan.rooms.length) return []
  for (const w of plan.walls) {
    const L = wallLength(w)
    if (L < 150) continue
    const d = wallDir(w)
    const n0 = wallNormal(w)
    for (const s of [1, -1]) {
      const n = { x: n0.x * s, y: n0.y * s }
      const at = (o: number, h: number): Vec2 => ({ x: w.a.x + d.x * o + n.x * h, y: w.a.y + d.y * o + n.y * h })
      // recorre la pared en pasos de 10 cm buscando el tramo libre más largo
      let start = -1
      let best: [number, number] = [0, 0]
      for (let o = 30; o <= L - 20; o += 10) {
        const door = plan.openings.some((q) => q.wallId === w.id && (q.type === 'door' || q.sill < 48) && Math.abs(q.offset - o) < q.width / 2 + 45)
        const free = !door && outside(at(o, w.thickness / 2 + 8)) && outside(at(o, w.thickness / 2 + 75)) && !outside(at(o, -w.thickness / 2 - 20))
        const clear = plan.walls.every((q) => q === w || segDist(at(o, w.thickness / 2 + 40), q.a, q.b) > q.thickness / 2 + 34)
        if (free && clear) {
          if (start < 0) start = o
          if (o - start > best[1] - best[0]) best = [start, o]
        } else start = -1
      }
      const len = Math.min(320, best[1] - best[0])
      if (len < 110) continue
      const mid = (best[0] + best[1]) / 2
      const c = local(at(mid, w.thickness / 2 + 5))
      const a = local(at(mid + 100, w.thickness / 2 + 5))
      const b = local(at(mid, w.thickness / 2 + 105))
      found.push({ wall: w.id, c, u: { x: a.x - c.x, z: a.z - c.z }, n: { x: b.x - c.x, z: b.z - c.z }, L: len * CM, D: 0.56 })
    }
  }
  return found.sort((a, b) => b.L - a.L || (a.wall < b.wall ? -1 : 1)).slice(0, 3)
}

function segDist(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t)
}

export function buildGarden(l: Layout, houseR: number, mats: { grass: Material; flower: Material; solid: Material }): Garden {
  const tuft = grassTuft()
  const bloom = flower()
  const grass = new InstancedMesh(tuft, mats.grass, TUFTS)
  const flowers = new InstancedMesh(bloom, mats.flower, FLOWERS)
  const statics = new Mesh<BufferGeometry, Material>(new Shape().build('solid'), mats.solid)
  grass.renderOrder = 1 // tras lo demás: no escribe profundidad (ver grassMaterial)
  grass.receiveShadow = flowers.receiveShadow = statics.receiveShadow = true
  statics.castShadow = true
  grass.frustumCulled = flowers.frustumCulled = statics.frustumCulled = false // rodean la casa: siempre a la vista
  const R = Math.max(14, houseR + 9)
  let key = ''

  const setPlan = (plan: Plan): FlowerSpot[] => {
    const local = (p: Vec2) => toLocal(p, plan.center, plan.out)
    const segs: Seg[] = plan.walls.map((w) => {
      const a = local(w.a)
      const b = local(w.b)
      return { ax: a.x, az: a.z, bx: b.x, bz: b.z, r: (w.thickness / 2) * CM + CLEAR }
    })
    const polys = plan.rooms.map((r) => r.polygon.map((p) => ({ x: local(p).x, y: local(p).z })))
    const c0 = local({ x: plan.bounds.minX, y: plan.bounds.minY })
    const c1 = local({ x: plan.bounds.maxX, y: plan.bounds.maxY })
    const box: Rect = { x0: Math.min(c0.x, c1.x), x1: Math.max(c0.x, c1.x), z0: Math.min(c0.z, c1.z), z1: Math.max(c0.z, c1.z) }
    const path = plan.door ? doorPath(plan.door, plan.center, l.zWalk - 4) : null
    const beds = findBeds(plan, local).filter((b) => !path || !inRect(b.c.x + b.n.x * 0.3, b.c.z + b.n.z * 0.3, path, b.L / 2))
    const probe = { x: 0, y: 0 }

    /** ¿Se puede plantar aquí? `r` = radio de la planta. */
    const free = (x: number, z: number, r: number): boolean => {
      if (z > l.zWalk - 0.05 - r) return false
      if (path && inRect(x, z, path, 0.02 + r)) return false
      if (inRect(x, z, box, CLEAR + 0.1 + r)) {
        if (!polys.length) return false
        probe.x = x
        probe.y = z
        for (const p of polys) if (pointInPolygon(probe, p)) return false
        for (const s of segs) {
          const dx = s.bx - s.ax
          const dz = s.bz - s.az
          const t = Math.min(1, Math.max(0, ((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz || 1)))
          if (Math.hypot(x - s.ax - dx * t, z - s.az - dz * t) < s.r + r) return false
        }
      }
      for (const q of l.drives) if (inRect(x, z, q, r)) return false
      for (const q of l.paths) if (inRect(x, z, q, r)) return false
      for (const b of beds) {
        const dx = x - b.c.x
        const dz = z - b.c.z
        const a = Math.abs(dx * b.u.x + dz * b.u.z)
        const n = dx * b.n.x + dz * b.n.z
        if (a < b.L / 2 + 0.1 + r && n > -0.1 && n < b.D + 0.1 + r) return false
      }
      return true
    }

    // ---- césped: sucesión de baja discrepancia, así cualquier cantidad queda repartida por igual
    const o = new Object3D()
    let n = 0
    for (let i = 0; i < 30000 && n < TUFTS; i++) {
      const r = R * Math.pow((0.5 + i * 0.7548776662466927) % 1, 0.56)
      const a = ((0.5 + i * 0.5698402909980532) % 1) * Math.PI * 2
      const x = Math.cos(a) * r
      const z = Math.sin(a) * r
      if (!free(x, z, 0.03)) continue
      const h = hash2(i, 3, 8)
      const patchy = noise(x / 40 + 0.5, z / 40 + 0.5, 22, 22, 6)
      const s = (0.86 + 0.42 * h + 0.3 * patchy) * smooth(R, R - 4, r)
      if (s < 0.2) continue
      o.position.set(x, GROUND_Y, z)
      o.rotation.set((hash2(i, 5, 2) - 0.5) * 0.3, h * 40, (hash2(i, 7, 2) - 0.5) * 0.3)
      o.scale.set(s, s, s)
      o.updateMatrix()
      grass.setMatrixAt(n++, o.matrix)
    }
    grass.count = n
    grass.instanceMatrix.needsUpdate = true

    // ---- flores: arriates y macizos sueltos
    const rnd = random(515)
    const col = new Color()
    const spots: FlowerSpot[] = []
    let f = 0
    const plant = (x: number, z: number, y: number, s: number, hex: string) => {
      if (f >= FLOWERS) return
      o.position.set(x, y, z)
      o.rotation.set((rnd() - 0.5) * 0.25, rnd() * 6.28, (rnd() - 0.5) * 0.25)
      o.scale.setScalar(s)
      o.updateMatrix()
      flowers.setMatrixAt(f, o.matrix)
      flowers.setColorAt(f++, col.set(hex).multiplyScalar(0.9 + rnd() * 0.1))
    }
    for (const b of beds) {
      const kinds = [PETALS[Math.floor(rnd() * 3)], PETALS[2 + Math.floor(rnd() * 4)], PETALS[Math.floor(rnd() * PETALS.length)]]
      const cols = Math.floor(b.L / 0.17)
      for (let i = 0; i < cols; i++)
        for (let q = 0; q < 3; q++) {
          const a = -b.L / 2 + 0.1 + ((b.L - 0.2) * (i + (q % 2) * 0.5)) / cols + (rnd() - 0.5) * 0.06
          const d = 0.12 + q * 0.155 + (rnd() - 0.5) * 0.05
          // más altas junto a la pared; las ventanas quedan libres (< 45 cm)
          plant(b.c.x + b.u.x * a + b.n.x * d, b.c.z + b.u.z * a + b.n.z * d, GROUND_Y + 0.05, [1.6, 1.25, 0.95][q] * (0.88 + rnd() * 0.2), kinds[q])
        }
      for (const a of [-0.25, 0.25]) spots.push({ x: b.c.x + b.u.x * a * b.L + b.n.x * 0.6, z: b.c.z + b.u.z * a * b.L + b.n.z * 0.6, r: 0.38 })
    }
    for (let i = 0; i < 90 && f < FLOWERS - 24; i++) {
      const a = rnd() * Math.PI * 2
      const r = (box.x1 - box.x0) * 0.3 + rnd() * (R - 5)
      const x = Math.cos(a) * r
      const z = Math.sin(a) * r
      if (!free(x, z, 0.7)) continue
      const hex = PETALS[Math.floor(rnd() * PETALS.length)]
      const many = 7 + Math.floor(rnd() * 11)
      for (let q = 0; q < many; q++) {
        const g = rnd() * Math.PI * 2
        const d = Math.sqrt(rnd()) * 0.6
        if (free(x + Math.cos(g) * d, z + Math.sin(g) * d, 0.05)) plant(x + Math.cos(g) * d, z + Math.sin(g) * d, GROUND_Y, 0.6 + rnd() * 0.45, hex)
      }
      spots.push({ x, z, r: 0.62 })
    }
    flowers.count = f
    flowers.instanceMatrix.needsUpdate = true
    if (flowers.instanceColor) flowers.instanceColor.needsUpdate = true

    // ---- obra: camino de losas, piedras y tierra de los arriates, luces de jardín y herrajes de la calle
    const next = [plan.out.x, plan.out.y, path && [path.x0, path.z0, path.z1], beds.map((b) => [b.c.x, b.c.z, b.u.x, b.u.z, b.L])]
    const k = JSON.stringify(next)
    if (k !== key) {
      key = k
      const s = new Shape()
      streetIron(s, l)
      if (path) pathSlabs(s, path)
      beds.forEach((b, i) => bedWork(s, b, i))
      statics.geometry.dispose()
      statics.geometry = s.build('solid')
    }
    return spots
  }

  return {
    meshes: [grass, flowers, statics],
    grass,
    setPlan,
    dispose() {
      tuft.dispose()
      bloom.dispose()
      statics.geometry.dispose()
      grass.dispose()
      flowers.dispose()
    },
  }
}

/** Losas sueltas con césped entre ellas y lucecitas a los lados. Todo queda por debajo del piso de la casa. */
function pathSlabs(s: Shape, q: Rect) {
  const stone = paint('#cdc4b4', { surf: 1, rough: 0.92 })
  const x = (q.x0 + q.x1) / 2
  const z0 = q.z0 + 0.1 // desde la cara exterior de la pared
  const n = Math.max(1, Math.round((q.z1 - z0) / 0.78))
  const step = (q.z1 - z0) / n
  for (let i = 0; i < n; i++) {
    const h = hash2(i, 2, 77)
    s.at([x + (h - 0.5) * 0.03, GROUND_Y - 0.005, z0 + step * (i + 0.5)], (h - 0.5) * 0.03, () =>
      s.box(q.x1 - q.x0, 0.07, step - 0.055, 0, 0, 0, { ...stone, c: stone.c.clone().multiplyScalar(0.92 + 0.14 * h) }, 0.016),
    )
  }
  const metal = paint('#3b4148', { rough: 0.5, metal: 0.3 })
  const glow = paint('#ffe0a6', { rough: 0.4, glow: 0.7 })
  for (let z = z0 + 1; z < q.z1 - 0.3; z += 1.7)
    for (const e of [q.x0 - 0.24, q.x1 + 0.24]) {
      s.cyl(0.018, 0.018, 0.3, 8, e, GROUND_Y, z, metal)
      s.lathe([[0.03, 0], [0.038, 0.05], [0.03, 0.06]], 10, e, GROUND_Y + 0.28, z, glow)
      s.lathe([[0.075, 0], [0.07, 0.012], [0, 0.03]], 12, e, GROUND_Y + 0.34, z, metal)
    }
  // buzón junto a la acera
  const bx = q.x1 + 0.55
  const bz = q.z1 - 0.35
  s.box(0.07, 1.05, 0.07, bx, GROUND_Y + 0.5, bz, paint('#8a5a38', { rough: 0.7, surf: 0.2 }), 0.01)
  const tin = paint('#c94f3d', { rough: 0.4 })
  s.box(0.2, 0.14, 0.42, bx, GROUND_Y + 1.09, bz, tin, 0.02)
  s.at([bx, GROUND_Y + 1.16, bz - 0.21], [Math.PI / 2, 0, 0], () => s.lathe([[0, 0], [0.098, 0], [0.098, 0.42], [0, 0.42]], 16, 0, 0, 0, tin))
  s.box(0.012, 0.14, 0.05, bx + 0.115, GROUND_Y + 1.24, bz - 0.05, paint('#f0c64a', { rough: 0.5 }), 0.003)
}

/** Tierra abombada y borde de cantos rodados. */
function bedWork(s: Shape, b: Bed, seed: number) {
  const soil = paint('#5a4030', { surf: 1, rough: 1 })
  const ry = Math.atan2(-b.u.z, b.u.x)
  const flip = b.n.x * Math.sin(ry) + b.n.z * Math.cos(ry) > 0 ? 1 : -1
  s.at([b.c.x, GROUND_Y, b.c.z], ry, () => {
    const nu = 12
    const nv = 4
    const P: number[][] = []
    for (let i = 0; i <= nu; i++)
      P.push(
        Array.from({ length: nv + 1 }, (_, j) => {
          const x = -b.L / 2 + (b.L * i) / nu
          const z = flip * b.D * (j / nv)
          const edge = Math.min(1, Math.min(i, nu - i) * 1.2, j === nv ? 0 : 1)
          return s.v([x, -0.01 + 0.045 * edge * (0.7 + 0.5 * hash2(i, j, seed)), z], [(hash2(i, j, 5) - 0.5) * 0.5, 1, (hash2(j, i, 6) - 0.5) * 0.5], soil, 0.8 + 0.35 * hash2(i, j, 9))
        }),
      )
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) s.quad(P[i][j], P[i + 1][j], P[i + 1][j + 1], P[i][j + 1])
    const stone = (x: number, z: number, i: number) => {
      const h = hash2(i, seed, 31)
      const g = 0.72 + 0.34 * hash2(i, seed, 32)
      const p = paint('#c2b8a8', { surf: 1, rough: 0.92 })
      p.c.multiplyScalar(g)
      const r: V3 = [0.075 + 0.025 * h, 0.05 + 0.02 * hash2(i, seed, 33), 0.06 + 0.02 * hash2(i, seed, 34)]
      s.at([x, 0.012, z], h * 6, () => s.ball(r[0], r[1], r[2], 0, 0, 0, p, 8, 6))
    }
    const n = Math.round(b.L / 0.145)
    let i = 0
    for (let q = 0; q <= n; q++) stone(-b.L / 2 + (b.L * q) / n, flip * b.D, i++)
    const m = Math.round(b.D / 0.145)
    for (let q = 0; q < m; q++) for (const e of [-1, 1]) stone((e * b.L) / 2, flip * (0.04 + (b.D * q) / m), i++)
  })
}
