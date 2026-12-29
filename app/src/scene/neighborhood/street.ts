import { ShapeUtils, Vector2, type BufferGeometry } from 'three'
import { hash2 } from '../../look/noise'
import { GROUND_Y, ROAD, ROAD_Y, REACH, WALK, WALK_Y, type Layout, type Rect } from './layout'
import { mix, paint, Shape, unit, type Paint, type V3 } from './shape'

/** Calle: asfalto con huella de rodadas, aceras de losas con bordillo, pintura y herrajes. Marco local, metros. */

const UP: V3 = [0, 1, 0]
const CORNER = 2.6

const bump = (d: number, w: number) => Math.exp(-((d / w) ** 2))

/** Tono del asfalto a lo ancho: cuneta sucia, rodadas pulidas y eje más claro. `t` = metros desde el bordillo. */
const wear = (t: number) => {
  const m = Math.abs(t - ROAD / 2)
  const gutter = Math.min(t, ROAD - t)
  return 1.02 - 0.24 * bump(Math.max(0, gutter), 0.3) - 0.09 * (bump(m - 0.55, 0.22) + bump(m - 2.05, 0.22)) - 0.06 * bump(m - 3.4, 0.6)
}

export function roadGeometry(l: Layout): BufferGeometry {
  const s = new Shape()
  const p = paint('#6d7076')
  const strip = (at: (t: number, along: number) => V3, a0: number, a1: number) => {
    const nT = 36
    const nA = Math.max(1, Math.round((a1 - a0) / 22))
    const ids: number[][] = []
    for (let i = 0; i <= nA; i++) {
      const a = mix(a0, a1, i / nA)
      ids.push(Array.from({ length: nT + 1 }, (_, j) => {
        const t = mix(-0.35, ROAD + 0.35, j / nT)
        return s.v(at(t, a), UP, p, wear(t) * (0.94 + 0.12 * hash2(i, Math.floor(j / 9), 21)))
      }))
    }
    for (let i = 0; i < nA; i++) for (let j = 0; j < nT; j++) s.quad(ids[i][j], ids[i + 1][j], ids[i + 1][j + 1], ids[i][j + 1])
  }
  strip((t, a) => [a, ROAD_Y, l.zRoad + t], -REACH, REACH)
  strip((t, a) => [l.cross.x0 + t, ROAD_Y, a], -REACH, l.zRoad - 0.35)
  // relleno bajo las dos esquinas redondeadas
  for (const [x, q] of [[l.cross.x0, -1], [l.cross.x1, 1]]) s.face([x, ROAD_Y, l.zRoad], [x + q * CORNER, ROAD_Y, l.zRoad], [x, ROAD_Y, l.zRoad - CORNER], UP, p, 0.9)
  return s.build('solid')
}

type P2 = [number, number]

/** Contorno metido `d` metros hacia dentro (polígono recorrido con el interior a la izquierda de (x, z)). */
function inset(poly: P2[], d: number): { at: P2[]; out: P2[] } {
  const area = poly.reduce((a, [x, z], i) => a + x * poly[(i + 1) % poly.length][1] - poly[(i + 1) % poly.length][0] * z, 0)
  const sign = area > 0 ? 1 : -1
  const n = poly.length
  const normal = (i: number): P2 => {
    const [x0, z0] = poly[i]
    const [x1, z1] = poly[(i + 1) % n]
    const L = Math.hypot(x1 - x0, z1 - z0) || 1
    return [(sign * (z1 - z0)) / L, (-sign * (x1 - x0)) / L]
  }
  const at: P2[] = []
  const out: P2[] = []
  for (let i = 0; i < n; i++) {
    const a = normal((i + n - 1) % n)
    const b = normal(i)
    const m: P2 = [a[0] + b[0], a[1] + b[1]]
    const k = 1 / Math.max(0.25, 1 + a[0] * b[0] + a[1] * b[1])
    at.push([poly[i][0] - m[0] * k * d, poly[i][1] - m[1] * k * d])
    const L = Math.hypot(...m) || 1
    out.push([m[0] / L, m[1] / L])
  }
  return { at, out }
}

/** Losa con canto redondeado; `curb` = ancho del bordillo, de otro tono. `uv` da la posición de las juntas. */
function slab(s: Shape, poly: P2[], y0: number, y1: number, p: Paint, uv: (x: number, z: number) => P2, curb = 0, edge = p) {
  const h = y1 - y0
  const e = Math.min(0.03, h * 0.45)
  const rings: [number, number, number, number, Paint][] = [
    [0, y0, 0, 0.72, edge],
    [0, y1 - e, 0.2, 0.95, edge],
    [e * 0.3, y1 - e * 0.3, 0.75, 1.04, edge],
    [e, y1, 1, 1.04, edge],
  ]
  if (curb) rings.push([curb, y1, 1, 1, edge])
  let last: number[] = []
  let inner: P2[] = poly
  rings.forEach(([d, y, up, k, q], r) => {
    const { at, out } = inset(poly, d)
    const ids = at.map(([x, z], i) => s.v([x, y, z], unit([out[i][0] * (1 - up), up, out[i][1] * (1 - up)]), q, k, ...uv(x, z)))
    if (r) ids.forEach((_, i) => s.quad(last[i], last[(i + 1) % ids.length], ids[(i + 1) % ids.length], ids[i]))
    last = ids
    inner = at
  })
  const ids = inner.map(([x, z]) => s.v([x, y1, z], UP, p, 1, ...uv(x, z)))
  for (const [a, b, c] of ShapeUtils.triangulateShape(inner.map(([x, z]) => new Vector2(x, z)), [])) s.tri(ids[a], ids[b], ids[c])
}

const rect = (q: Rect): P2[] => [[q.x0, q.z0], [q.x1, q.z0], [q.x1, q.z1], [q.x0, q.z1]]

const CONCRETE = paint('#cbc3b4')
const CURB = paint('#dcd6ca')

export function walkGeometry(l: Layout): BufferGeometry {
  const s = new Shape()
  const grid = (x: number, z: number): P2 => [x - l.cross.x0, z - l.zWalk]
  const { x0, x1 } = l.cross
  const arc = (cx: number, cz: number, a0: number, a1: number): P2[] =>
    Array.from({ length: 11 }, (_, i) => {
      const a = mix(a0, a1, i / 10)
      return [cx + Math.cos(a) * CORNER, cz + Math.sin(a) * CORNER]
    })
  const Q = Math.PI / 2
  const y0 = GROUND_Y - 0.06
  slab(s, [[-REACH, l.zWalk], [x0 - WALK, l.zWalk], [x0 - WALK, -REACH], [x0, -REACH], ...arc(x0 - CORNER, l.zRoad - CORNER, 0, Q), [-REACH, l.zRoad]], y0, WALK_Y, CONCRETE, grid, 0.15, CURB)
  slab(s, [[x1, -REACH], [x1 + WALK, -REACH], [x1 + WALK, l.zWalk], [REACH, l.zWalk], [REACH, l.zRoad], ...arc(x1 + CORNER, l.zRoad - CORNER, Q, 2 * Q)], y0, WALK_Y, CONCRETE, grid, 0.15, CURB)
  slab(s, rect({ x0: -REACH, x1: REACH, z0: l.zFar, z1: l.zFar + WALK }), y0, WALK_Y, CONCRETE, grid, 0.15, CURB)

  const low = GROUND_Y + 0.03
  const drive = paint('#c3bbad')
  for (const q of l.drives) {
    const far = q.z0 > l.zFar // la entrada baja hacia −Z
    slab(s, rect(q), y0, low, drive, (x, z) => [x - q.x0, z - q.z0])
    // rampa hasta la acera y vado sobre la cuneta
    const f = far ? -1 : 1
    const edge = far ? q.z0 : q.z1
    const street = far ? l.zFar : l.zRoad
    const ramp = (za: number, ya: number, zb: number, yb: number) => {
      const n = unit([0, Math.abs(zb - za), (-(yb - ya) * (zb - za)) / Math.abs(zb - za)])
      // uv en el centro de una losa: la rampa no lleva juntas
      const e = ([[q.x0, ya, za], [q.x1, ya, za], [q.x1, yb, zb], [q.x0, yb, zb]] as V3[]).map((p) => s.v(p, n, drive, 0.98, 0.45, 0.45))
      s.quad(e[0], e[1], e[2], e[3])
      for (const x of [q.x0, q.x1]) {
        const nx: V3 = [x === q.x0 ? -1 : 1, 0, 0]
        const t = ([[x, ya, za], [x, yb, zb], [x, Math.min(ya, yb), ya > yb ? za : zb]] as V3[]).map((p) => s.v(p, nx, drive, 0.8, 0.45, 0.45))
        s.tri(t[0], t[1], t[2])
      }
    }
    ramp(edge - f * 0.85, low, edge, WALK_Y + 0.004)
    ramp(street, WALK_Y + 0.004, street + f * 0.5, ROAD_Y + 0.004)
  }
  for (const q of l.paths) slab(s, rect(q), y0, low, CONCRETE, (_, z) => [0.45, z - q.z0])
  return s.build('solid')
}

export function lineGeometry(l: Layout): BufferGeometry {
  const s = new Shape()
  const white = paint('#ece8dc')
  for (const { x0, z0, x1, z1 } of l.lines) s.flat([x0, ROAD_Y + 0.004, z0], [x0, ROAD_Y + 0.004, z1], [x1, ROAD_Y + 0.004, z1], [x1, ROAD_Y + 0.004, z0], UP, white, 0.86 + 0.14 * hash2(Math.round(x0 * 7), Math.round(z0 * 7), 3))
  return s.build('solid')
}

/** Tapas de alcantarilla y sumideros. */
export function streetIron(s: Shape, l: Layout) {
  const iron = paint('#5b5a58', { rough: 0.55, metal: 0.45, surf: 0.5 })
  const dark = paint('#1d1e20', { rough: 0.9 })
  const mid = (l.zRoad + l.zFar) / 2
  for (const [x, z] of [[-7.5, mid - 1.1], [24, mid + 1.4], [(l.cross.x0 + l.cross.x1) / 2 + 1.6, l.zRoad - 14], [-52, mid + 1.2]]) {
    s.lathe([[0.42, 0], [0.42, 0.006], [0.36, 0.006], [0.36, 0.002], [0.34, 0.002], [0.34, 0.006], [0.2, 0.006], [0.2, 0.002], [0.17, 0.002], [0.17, 0.006], [0, 0.006]], 24, x, ROAD_Y + 0.003, z, iron)
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2
      s.at([x + Math.cos(a) * 0.27, ROAD_Y + 0.01, z + Math.sin(a) * 0.27], -a, () => s.box(0.11, 0.005, 0.02, 0, 0, 0, dark, 0))
    }
  }
  for (const [x, z] of [[3, l.zRoad + 0.24], [-34, l.zRoad + 0.24], [-14, l.zFar - 0.24], [18, l.zFar - 0.24]]) {
    s.box(0.8, 0.01, 0.4, x, ROAD_Y + 0.004, z, iron, 0)
    for (let i = 0; i < 9; i++) s.box(0.045, 0.006, 0.32, x - 0.34 + i * 0.085, ROAD_Y + 0.008, z, dark, 0)
  }
}
