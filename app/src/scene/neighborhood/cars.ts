import type { BufferGeometry } from 'three'
import { mix, paint, Shape, type Paint, type V3 } from './shape'

/**
 * Coches: carrocería por secciones interpoladas (aletas, pasos de rueda y juntas de puerta de verdad), cabina de
 * vidrio y ruedas aparte para que giren. Frente = +Z, ruedas en y = 0. La pintura la tiñe la instancia. Metros.
 */
interface CarSpec {
  /** Largo, media anchura, bajos, línea de cintura y techo. */
  L: number
  W: number
  y0: number
  belt: number
  roof: number
  /** Altura del capó en el morro y de la cola. */
  nose: number
  tail: number
  /** Cabina de delante a atrás: base y techo del parabrisas, techo y base de la luneta. */
  cab: [number, number, number, number]
  /** Junta entre puertas (z) y número de ventanillas por lado. */
  pillar: number
  wheelR: number
  axles: [front: number, rear: number]
  /** Ruedas marcadas con protector de plástico (jeepeta, camioneta). */
  cladding?: boolean
  /** Caja abierta de la camioneta: [delante, detrás]. */
  bed?: [number, number]
}

export const CAR_SPECS: CarSpec[] = [
  // sedán
  { L: 4.45, W: 0.89, y0: 0.2, belt: 0.93, roof: 1.43, nose: 0.72, tail: 0.95, cab: [0.98, 0.22, -0.92, -1.62], pillar: -0.24, wheelR: 0.32, axles: [1.38, -1.3] },
  // jeepeta
  { L: 4.4, W: 0.93, y0: 0.27, belt: 1.06, roof: 1.69, nose: 0.92, tail: 1.06, cab: [0.98, 0.36, -1.66, -2.04], pillar: -0.2, wheelR: 0.37, axles: [1.37, -1.3], cladding: true },
  // compacto
  { L: 3.85, W: 0.86, y0: 0.2, belt: 0.95, roof: 1.5, nose: 0.76, tail: 0.96, cab: [0.95, 0.22, -1.18, -1.74], pillar: -0.22, wheelR: 0.31, axles: [1.22, -1.2] },
  // camioneta
  { L: 5.1, W: 0.94, y0: 0.33, belt: 1.1, roof: 1.75, nose: 1, tail: 1.08, cab: [1.05, 0.5, -0.62, -0.84], pillar: -0.05, wheelR: 0.39, axles: [1.6, -1.55], cladding: true, bed: [-0.98, -2.42] },
]

const PAINT = paint('#ffffff', { tint: 1, rough: 0.34, metal: 0.18 })
const BLACK = paint('#15181c', { rough: 0.75 })
const PLASTIC = paint('#24282d', { rough: 0.6 })
const GLASS = paint('#1b262e', { rough: 0.05, metal: 0.35 })
const CHROME = paint('#dfe4e8', { rough: 0.16, metal: 0.9 })
const HEAD = paint('#f4f7fa', { rough: 0.12, glow: 0.95 })
const TAIL = paint('#d1171b', { rough: 0.2, glow: 0.55 })
const AMBER = paint('#f08a1c', { rough: 0.25 })

const sstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

export function carBody(model: number): BufferGeometry {
  const c = CAR_SPECS[model]
  const s = new Shape()
  const half = c.L / 2
  const [ws, wt, rt, rb] = c.cab
  const Ra = c.wheelR + 0.055

  /** Altura del centro de la chapa: morro, capó, cintura bajo la cabina y maletero. */
  const top = (z: number) => {
    if (z > ws) return mix(c.belt + 0.015, c.nose, Math.pow((z - ws) / (half - ws), 1.7))
    if (z < rb) return mix(c.belt + 0.015, c.tail - 0.03, sstep(rb, -half, z))
    return c.belt
  }
  /** 0 en la punta, 1 a 34 cm: redondea morro y cola. */
  const round = (z: number) => {
    const d = Math.min(1, (half - Math.abs(z)) / 0.34)
    return Math.sqrt(Math.max(0, 1 - (1 - d) * (1 - d)))
  }
  const arch = (z: number) => {
    let y = 0
    for (const a of c.axles) {
      const d = Math.abs(z - a)
      if (d < Ra) y = Math.max(y, c.wheelR + Math.sqrt(Ra * Ra - d * d))
    }
    return y
  }

  // ---- secciones: repartidas, más juntas en las puntas, en los pasos de rueda y en las juntas de puerta
  const zs = new Set<number>()
  const put = (z: number) => zs.add(Math.round(z * 1e4) / 1e4)
  for (let i = 0; i <= 18; i++) put(mix(-half + 0.34, half - 0.34, i / 18))
  for (const d of [0, 0.012, 0.04, 0.09, 0.16, 0.24]) for (const q of [1, -1]) put(q * (half - d))
  for (const a of c.axles) for (let i = 0; i <= 12; i++) put(a - Math.cos((i / 12) * Math.PI) * (Ra - 1e-3))
  for (const a of c.axles) for (const q of [1, -1]) put(a + q * (Ra + 1e-3))
  const doors = [ws - 0.12, c.pillar, c.bed ? rb + 0.02 : Math.max(rt - 0.05, c.axles[1] + 0.36)]
  for (const d of doors) for (const q of [1, -1]) put(d + q * 0.005)
  if (c.bed) for (const b of c.bed) for (const q of [1, -1]) put(b + q * 0.002)
  const Z = [...zs].sort((a, b) => a - b)

  const J = 11
  const ring = (z: number): [number, number][] => {
    const k = round(z)
    const T = top(z) - 0.11 * (1 - k)
    const B = c.y0 + 0.13 * (1 - k)
    const w = c.W * (0.76 + 0.24 * k)
    const H = T - B
    const ay = arch(z)
    // aletas: la chapa se ensancha un poco sobre las ruedas
    let flare = 0
    for (const a of c.axles) flare = Math.max(flare, Math.exp(-(((z - a) / 0.42) ** 2)))
    const wide = w * (0.975 + 0.025 * flare)
    const pts: [number, number][] = [
      [0, B],
      [w * 0.78, B],
      [w * 0.93, B + 0.045],
      [wide * 0.985, B + H * 0.2],
      [wide, B + H * 0.46],
      [wide * 0.985, B + H * 0.62],
      [w * 0.985, B + H * 0.78],
      [w * 0.955, T - 0.055],
      [w * 0.9, T - 0.012],
      [w * 0.78, T + 0.008],
      [w * 0.42, T + 0.03],
      [0, T + 0.038],
    ]
    if (c.bed && z < c.bed[0] && z > c.bed[1]) {
      pts[9] = [w * 0.84, T - 0.02]
      pts[10] = [w * 0.82, B + 0.42]
      pts[11] = [0, B + 0.42]
    }
    for (let j = 0; j <= 6; j++) if (pts[j][1] < ay) pts[j] = [pts[j][0], ay]
    return pts
  }
  const rings = Z.map(ring)
  const inGap = (i: number) => doors.some((d) => Math.abs((Z[i] + Z[i + 1]) / 2 - d) < 0.004)
  const mid = (c.y0 + c.belt) / 2
  const lampJ = 5
  for (const side of [1, -1])
    s.patch(
      Z.length - 1,
      J,
      (i, j) => [side * rings[i][j][0], rings[i][j][1], Z[i]],
      (i, j) => {
        const z = (Z[i] + Z[i + 1]) / 2
        if (j < 2) return BLACK
        if (c.bed && z < c.bed[0] && z > c.bed[1] && j >= 9) return PLASTIC
        const y = (rings[i][j][1] + rings[i][j + 1][1]) / 2
        if (c.cladding && y < c.y0 + 0.2 + 0.08 * (arch(z) ? 1 : 0)) return PLASTIC
        if (j === 2) return PLASTIC
        // faros y pilotos envuelven la esquina
        if (j >= lampJ && j < 7 && z > half - 0.24) return HEAD
        if (j >= (c.cladding ? 4 : lampJ) && j < 7 && z < -half + 0.2) return TAIL
        if (inGap(i) && j >= 3 && j < 8) return BLACK
        return PAINT
      },
      (p) => [0, mid, p[2] * 0.86],
    )
  // tapas del morro y la cola
  for (const end of [0, Z.length - 1]) {
    const n: V3 = [0, 0, end ? 1 : -1]
    const r = rings[end]
    const all: V3[] = [...r.map(([x, y]): V3 => [x, y, Z[end]]), ...r.slice(1, -1).reverse().map(([x, y]): V3 => [-x, y, Z[end]])]
    const hub: V3 = [0, (r[0][1] + r[J][1]) / 2, Z[end]]
    all.forEach((p, i) => s.face(hub, p, all[(i + 1) % all.length], n, PAINT))
    // la misma franja de luz sigue por el frente
    const [lo, hi] = [r[!end && c.cladding ? 4 : lampJ], r[7]]
    for (const q of [1, -1]) {
      const z = Z[end] + n[2] * 0.004
      const inner = c.W * (end ? 0.46 : c.cladding ? 0.56 : 0.4)
      s.flat([q * inner, lo[1] + (end ? 0.02 : 0), z], [q * lo[0], lo[1], z], [q * hi[0], hi[1], z], [q * inner, hi[1], z], n, end ? HEAD : TAIL)
      if (end) s.box(0.11, 0.045, 0.02, q * c.W * 0.6, c.y0 + 0.2, half + 0.004, HEAD, 0.006)
      else s.box(0.1, 0.035, 0.012, q * c.W * 0.6, lo[1] + 0.03, -half - 0.004, AMBER, 0)
    }
  }
  // forro del paso de rueda: sin él se vería el otro lado por el hueco
  for (const a of c.axles) {
    const xi = c.W * 0.52
    for (let i = 0; i < 12; i++) {
      const [g0, g1] = [(i / 12) * Math.PI, ((i + 1) / 12) * Math.PI]
      const p = (g: number, x: number): V3 => [x, c.wheelR + Math.sin(g) * Ra, a + Math.cos(g) * Ra]
      const g = (g0 + g1) / 2
      s.flat(p(g0, -c.W * 0.985), p(g1, -c.W * 0.985), p(g1, c.W * 0.985), p(g0, c.W * 0.985), [0, -Math.sin(g), -Math.cos(g)], BLACK, 0.7)
      for (const q of [1, -1]) s.face([q * xi, c.wheelR - 0.1, a], p(g0, q * xi), p(g1, q * xi), [q, 0, 0], BLACK, 0.7)
    }
    for (const q of [1, -1]) s.flat([q * xi, c.y0, a - Ra], [q * xi, c.y0, a + Ra], [q * xi, c.wheelR, a + Ra], [q * xi, c.wheelR, a - Ra], [q, 0, 0], BLACK, 0.7)
    for (const q of [1, -1]) {
      const z = a + q * Ra
      s.flat([-c.W * 0.97, c.y0, z], [c.W * 0.97, c.y0, z], [c.W * 0.985, c.wheelR, z], [-c.W * 0.985, c.wheelR, z], [0, 0, -q], BLACK, 0.7)
    }
  }
  // aro del paso de rueda
  for (const a of c.axles)
    for (const side of [1, -1]) {
      const pts = Array.from({ length: 13 }, (_, i): V3 => {
        const g = mix(0.02, Math.PI - 0.02, i / 12)
        const z = a + Math.cos(g) * (Ra + 0.012)
        return [side * c.W * 0.985, c.wheelR + Math.sin(g) * (Ra + 0.012), z]
      })
      s.tube(pts, 0.022, 5, c.cladding ? PLASTIC : PAINT, { cap: false })
    }

  // ---- cabina
  const cz = new Set<number>([ws, wt, rt, rb, c.pillar - 0.035, c.pillar + 0.035])
  for (let i = 1; i < 5; i++) cz.add(mix(wt, ws, i / 5)).add(mix(rt, rb, i / 5)).add(mix(rt, wt, i / 5))
  const CZ = [...cz].sort((a, b) => a - b)
  const roofAt = (z: number) => {
    if (z >= wt) return mix(c.roof - 0.035, c.belt - 0.005, Math.pow((z - wt) / (ws - wt), 1.08))
    if (z <= rt) return mix(c.roof - 0.045, c.belt - 0.005, Math.pow((rt - z) / (rt - rb), 1.5))
    const t = (z - rt) / (wt - rt)
    return c.roof - 0.04 * (1 - Math.sin(Math.PI * mix(0.12, 0.9, t)))
  }
  const wb = c.W * 0.905
  const wr = c.W * 0.69
  const cab = (z: number): [number, number][] => {
    const H = roofAt(z)
    const at = (y: number) => mix(wb, wr, Math.min(1, Math.max(0, (y - c.belt) / (c.roof - c.belt))))
    const h = H - c.belt
    const y1 = c.belt + h * 0.45
    const y2 = c.belt + h * 0.86
    return [[wb, c.belt - 0.03], [at(y1) + 0.015 * h, y1], [at(y2) + 0.01 * h, y2], [at(H) - 0.07, H - 0.004], [at(H) * 0.5, H + 0.03 * Math.min(1, h * 2)], [0, H + 0.038 * Math.min(1, h * 2)]]
  }
  const cr = CZ.map(cab)
  for (const side of [1, -1])
    s.patch(
      CZ.length - 1,
      5,
      (i, j) => [side * cr[i][j][0], cr[i][j][1], CZ[i]],
      (i, j) => {
        const z = (CZ[i] + CZ[i + 1]) / 2
        const front = z > wt
        const back = z < rt
        if (j < 2) {
          if (front) return z > mix(wt, ws, 0.62) ? BLACK : GLASS
          if (back) return c.cladding && !c.bed ? (z > mix(rt, rb, 0.15) ? GLASS : PAINT) : PAINT
          return Math.abs(z - c.pillar) < 0.036 ? BLACK : GLASS
        }
        if (j === 2) return PAINT
        if (front || back) return GLASS
        return PAINT
      },
      (p) => [0, c.belt - 0.3, p[2] * 0.55],
    )

  // ---- detalles
  for (const side of [1, -1]) {
    // espejo, manija y moldura
    s.ball(0.1, 0.07, 0.055, side * (c.W + 0.06), c.belt + 0.09, ws - 0.3, PAINT, 10, 7)
    s.box(0.14, 0.03, 0.05, side * (c.W - 0.04), c.belt + 0.03, ws - 0.29, BLACK, 0)
    for (const z of [c.pillar + 0.2, ...(c.bed ? [] : [doors[2] + 0.22])]) s.box(0.02, 0.028, 0.15, side * c.W * 0.985, c.belt - 0.15, z, c.cladding ? PLASTIC : CHROME, 0.008)
    if (c.cladding && !c.bed) s.tube([[side * wr * 0.86, c.roof + 0.0, wt - 0.05], [side * wr * 0.88, c.roof + 0.055, wt - 0.2], [side * wr * 0.88, c.roof + 0.055, rt + 0.2], [side * wr * 0.86, c.roof - 0.01, rt + 0.05]], 0.017, 6, CHROME)
  }
  // parrilla, tomas, placa y emblema
  s.box(c.W * 0.86, 0.13, 0.05, 0, c.nose - 0.17, half - 0.012, BLACK, 0.02)
  for (let i = 0; i < 3; i++) s.box(c.W * 0.8, 0.012, 0.03, 0, c.nose - 0.21 + i * 0.04, half + 0.006, CHROME, 0)
  s.box(c.W * 0.95, 0.1, 0.05, 0, c.y0 + 0.2, half - 0.014, BLACK, 0.02)
  s.box(c.W * 1.5, 0.05, 0.12, 0, c.y0 + 0.11, half - 0.045, PLASTIC, 0.02)
  s.box(c.W * 1.5, 0.12, 0.1, 0, c.y0 + 0.14, -half + 0.035, PLASTIC, 0.03)
  const plate = paint('#f3f4f0', { rough: 0.5 })
  s.box(0.32, 0.16, 0.015, 0, c.y0 + 0.31, half + 0.008, plate, 0.004)
  s.box(0.32, 0.16, 0.015, 0, c.tail - 0.24, -half - 0.006, plate, 0.004)
  s.ball(0.045, 0.045, 0.012, 0, c.nose - 0.17, half + 0.02, CHROME, 10, 5)
  s.tube([[0.42, c.y0 + 0.06, -half + 0.16], [0.42, c.y0 + 0.06, -half - 0.03]], 0.028, 8, CHROME)
  // limpiaparabrisas y suelo oscuro del habitáculo de las ruedas
  for (const x of [-0.42, 0.12]) s.at([x, c.belt + 0.035, ws - 0.05], [0, 0, 0.08], () => s.box(0.46, 0.012, 0.02, 0, 0, 0, BLACK, 0))
  return s.build('solid')
}

/** Rueda de radio 1 con el eje en X y la llanta hacia +X. */
export function carWheel(): BufferGeometry {
  const s = new Shape()
  const rubber = paint('#1b1d20', { rough: 0.92, surf: 0.3 })
  const rim: Paint = paint('#c3c9cf', { rough: 0.24, metal: 0.75 })
  s.at([0, 0, 0], [0, 0, -Math.PI / 2], () => {
    const w = 0.3
    s.lathe([[0.62, -w], [0.9, -w], [0.975, -w * 0.8], [1, -w * 0.35], [1, w * 0.35], [0.975, w * 0.8], [0.9, w], [0.7, w], [0.66, w * 0.86], [0.62, w * 0.5]], 22, 0, 0, 0, rubber)
    s.lathe([[0.64, w * 0.5], [0.67, w * 0.82], [0.7, w * 0.88]], 22, 0, 0, 0, rim)
    s.lathe([[0.63, w * 0.52], [0.63, w * 0.12], [0, w * 0.12]], 18, 0, 0, 0, paint('#2a2d31', { rough: 0.6, metal: 0.4 }))
    s.lathe([[0.42, w * 0.13], [0.42, w * 0.24], [0.2, w * 0.24]], 16, 0, 0, 0, paint('#8e949a', { rough: 0.35, metal: 0.8 }))
    s.lathe([[0.15, w * 0.3], [0.14, w * 0.78], [0.08, w * 0.84], [0, w * 0.84]], 12, 0, 0, 0, rim)
    for (let i = 0; i < 5; i++)
      s.at([0, 0, 0], (i / 5) * Math.PI * 2, () => {
        for (const q of [-1, 1]) s.at([0.39, w * 0.62, q * 0.085], [0, q * 0.1, 0.03], () => s.box(0.56, w * 0.26, 0.085, 0, 0, 0, rim, 0.02))
      })
  })
  return s.build('solid')
}
