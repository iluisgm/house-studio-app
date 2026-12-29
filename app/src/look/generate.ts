import { cells, fbm, hash2, noise, smooth } from './noise'

/**
 * Cálculo de las texturas procedurales. Funciones puras, sin three.js: corren en un Web Worker (texture.worker.ts)
 * para que la app no se congele al abrir.
 */
export type SurfaceId =
  | 'wood'
  | 'weave'
  | 'cotton'
  | 'leather'
  | 'pile'
  | 'cord'
  | 'chenille'
  | 'brushed'
  | 'lacquer'
  | 'plaster'
  | 'stone'
  | 'terracotta'
  | 'foliage'
  | 'bark'
  | 'stucco'
  | 'asphalt'
  | 'concrete'
  | 'grass'

interface Sample {
  /** tono, 0..1 (0.5 neutro) */
  t: number
  /** aspereza, 0..1 (0.5 neutra) */
  r?: number
  /** altura en cm */
  h: number
}

interface SurfaceDef {
  /** cm que cubre la textura (a través, a lo largo) */
  period: [number, number]
  size: number
  at: (u: number, v: number) => Sample
}

const TAU = Math.PI * 2

export const DEFS: Record<SurfaceId, SurfaceDef> = {
  wood: {
    period: [44, 176],
    size: 1024,
    at: (u, v) => {
      // anillos cortados a lo largo: bandas que ondulan despacio y se abren en "catedrales"
      const warp = fbm(u, v, 3, 2, 3, 3) * 0.55 + noise(u, v, 6, 3, 9) * 0.1
      const rings = 0.5 + 0.5 * Math.sin(TAU * (u * 9 + warp * 5.5))
      const early = Math.pow(rings, 2.4)
      const fibre = fbm(u, v, 180, 5, 21, 2)
      const pore = smooth(0.34, 0.62, noise(u, v, 230, 14, 33)) * (0.4 + 0.6 * early)
      const patch = fbm(u, v, 3, 1, 41, 2)
      const t = 0.56 - early * 0.2 + fibre * 0.11 - pore * 0.26 + patch * 0.12
      return { t, r: 0.5 + pore * 0.25 - early * 0.06, h: -pore * 0.012 - early * 0.003 + fibre * 0.002 }
    },
  },
  weave: {
    period: [13, 13],
    size: 512,
    at: (u, v) => {
      const n = 44
      const x = u * n
      const y = v * n
      const i = Math.floor(x)
      const j = Math.floor(y)
      const fx = x - i - 0.5
      const fy = y - j - 0.5
      const over = (i + j) % 2 === 0
      const across = over ? fx : fy
      const along = over ? fy : fx
      const round = Math.sqrt(Math.max(0, 1 - Math.pow(across * 2.05, 2)))
      const arch = Math.cos(along * Math.PI * 0.9)
      const thread = over ? hash2(i, 0, 5) : hash2(0, j, 6)
      const h = round * (0.45 + 0.55 * arch)
      const fuzz = noise(u, v, 170, 170, 8) * 0.5
      return { t: 0.36 + h * 0.24 + (thread - 0.5) * 0.07 + fuzz * 0.1, r: 0.55 - h * 0.05, h: h * 0.055 + fuzz * 0.006 }
    },
  },
  cotton: {
    period: [56, 56],
    size: 512,
    at: (u, v) => {
      // sábana: tejido finísimo y arrugas suaves
      const w = fbm(u + 0.03 * noise(u, v, 5, 5, 4), v, 4, 5, 2, 4)
      const crease = 1 - Math.abs(fbm(u, v, 3, 4, 12, 3)) * 2.6
      const fine = noise(u, v, 200, 200, 7)
      return { t: 0.5 + w * 0.05 + fine * 0.05, h: w * 0.28 + Math.max(0, crease) * 0.16 + fine * 0.004 }
    },
  },
  leather: {
    period: [22, 22],
    size: 512,
    at: (u, v) => {
      const wu = u + noise(u, v, 9, 9, 5) * 0.012
      const [f1, f2] = cells(wu, v, 46, 46, 3)
      const crease = smooth(0.02, 0.2, f2 - f1)
      const big = fbm(u, v, 3, 3, 9, 3)
      const fold = Math.max(0, 1 - Math.abs(fbm(u, v, 2, 3, 19, 3)) * 7)
      return { t: 0.36 + crease * 0.16 + big * 0.12 - fold * 0.05, r: 0.62 - crease * 0.14 + big * 0.1, h: crease * 0.024 + big * 0.05 - fold * 0.03 }
    },
  },
  pile: {
    period: [18, 18],
    size: 512,
    at: (u, v) => {
      const [f1, , id] = cells(u, v, 52, 52, 4)
      const tuft = Math.max(0, 1 - f1 * 1.25)
      const lay = fbm(u, v, 3, 3, 8, 2)
      return { t: 0.24 + tuft * 0.36 + (id - 0.5) * 0.22 + lay * 0.08, r: 0.6, h: tuft * 0.16 + id * 0.04 }
    },
  },
  cord: {
    // pana: canales a lo largo, con hilos sueltos más claros y más oscuros
    period: [14, 28],
    size: 512,
    at: (u, v) => {
      const n = 16
      const x = u * n + noise(u, v, 8, 6, 4) * 0.06
      const f = x - Math.floor(x) - 0.5
      const rib = Math.sqrt(Math.max(0, 1 - 4 * f * f))
      const slub = noise(u, v, 48, 90, 11)
      const fleck = smooth(0.45, 0.8, noise(u, v, 32, 40, 23))
      return { t: 0.3 + rib * 0.24 + slub * 0.09 - fleck * 0.12, r: 0.6, h: rib * 0.13 + slub * 0.012 }
    },
  },
  chenille: {
    // hilo grueso y corto, jaspeado de claro y oscuro
    period: [15, 15],
    size: 512,
    at: (u, v) => {
      const n = 34
      const j = Math.floor(v * n)
      const x = u * n * 0.62 + hash2(j, 0, 3) * 3
      const m = Math.round(n * 0.62)
      const i = Math.floor(x)
      const [fx, fy] = [x - i - 0.5, v * n - j - 0.5]
      const yarn = Math.sqrt(Math.max(0, 1 - 4 * fy * fy)) * (0.6 + 0.4 * Math.cos(fx * Math.PI))
      const id = hash2(((i % m) + m) % m, j, 7)
      const fuzz = noise(u, v, 120, 120, 5)
      return { t: 0.26 + yarn * 0.16 + (id > 0.62 ? 0.24 : id * 0.12) + fuzz * 0.12, r: 0.6, h: yarn * 0.1 + fuzz * 0.02 }
    },
  },
  brushed: {
    period: [20, 60],
    size: 512,
    at: (u, v) => {
      const s = fbm(u, v, 190, 2, 3, 2) * 0.6 + noise(u, v, 90, 3, 5) * 0.4
      return { t: 0.5 + s * 0.09, r: 0.5 + s * 0.28, h: s * 0.0016 }
    },
  },
  lacquer: {
    period: [30, 30],
    size: 256,
    at: (u, v) => {
      const n = fbm(u, v, 26, 26, 3, 2)
      const big = fbm(u, v, 3, 3, 5, 2)
      return { t: 0.5 + big * 0.012, r: 0.5 + big * 0.03, h: n * 0.0016 }
    },
  },
  plaster: {
    period: [90, 90],
    size: 512,
    at: (u, v) => {
      const peel = fbm(u, v, 90, 90, 3, 2)
      const trowel = fbm(u, v, 4, 3, 5, 4)
      return { t: 0.5 + trowel * 0.05 + peel * 0.025, r: 0.5 + trowel * 0.05, h: peel * 0.022 + trowel * 0.1 }
    },
  },
  stone: {
    period: [70, 70],
    size: 512,
    at: (u, v) => {
      const [f1, , id] = cells(u, v, 90, 90, 3)
      const speck = id > 0.72 ? smooth(0.5, 0.2, f1) : 0
      const dark = id < 0.16 ? smooth(0.5, 0.2, f1) : 0
      const cloud = fbm(u, v, 5, 5, 7, 4)
      return { t: 0.5 + speck * 0.24 - dark * 0.34 + cloud * 0.14, r: 0.5 + cloud * 0.1, h: 0 }
    },
  },
  terracotta: {
    period: [40, 40],
    size: 512,
    at: (u, v) => {
      const lines = noise(u, v, 2, 70, 3)
      const cloud = fbm(u, v, 4, 4, 7, 4)
      const pit = smooth(0.45, 0.7, noise(u, v, 90, 90, 9))
      return { t: 0.5 + cloud * 0.16 + lines * 0.05 - pit * 0.12, h: lines * 0.012 - pit * 0.03 + cloud * 0.03 }
    },
  },
  foliage: {
    period: [90, 90],
    size: 512,
    at: (u, v) => {
      // masa de hojitas: cada celda es una hoja con su tono y su inclinación
      const [f1, f2, id] = cells(u, v, 22, 22, 3)
      const [g1, , jd] = cells(u, v, 40, 40, 8)
      const leaf = smooth(0, 0.22, f2 - f1)
      return { t: 0.2 + leaf * 0.24 + (id - 0.5) * 0.34 + (1 - g1) * 0.1 + (jd - 0.5) * 0.14, r: 0.5 + (id - 0.5) * 0.3, h: leaf * 1.3 + id * 1.6 + (1 - g1) * 0.7 }
    },
  },
  bark: {
    period: [50, 110],
    size: 512,
    at: (u, v) => {
      const w = u + fbm(u, v, 4, 3, 2, 3) * 0.05
      const ridge = 1 - Math.abs(fbm(w, v, 11, 3, 5, 3)) * 2.4
      const fine = fbm(u, v, 50, 20, 7, 2)
      return { t: 0.42 + ridge * 0.16 + fine * 0.12, h: ridge * 1.3 + fine * 0.3 }
    },
  },
  stucco: {
    period: [160, 160],
    size: 512,
    at: (u, v) => {
      const grain = fbm(u, v, 70, 70, 3, 3)
      const wash = fbm(u, v, 3, 4, 5, 4)
      return { t: 0.5 + wash * 0.14 + grain * 0.07, h: grain * 0.32 }
    },
  },
  asphalt: {
    period: [180, 180],
    size: 512,
    at: (u, v) => {
      const [f1, , id] = cells(u, v, 120, 120, 3)
      const cloud = fbm(u, v, 3, 3, 5, 4)
      return { t: 0.45 + (id - 0.5) * 0.3 + cloud * 0.24, r: 0.5 + cloud * 0.16, h: (1 - f1) * 0.5 * id }
    },
  },
  concrete: {
    period: [200, 200],
    size: 512,
    at: (u, v) => {
      const cloud = fbm(u, v, 4, 4, 5, 5)
      const pit = smooth(0.5, 0.75, noise(u, v, 90, 90, 9))
      const fine = noise(u, v, 200, 200, 11)
      return { t: 0.52 + cloud * 0.2 - pit * 0.16 + fine * 0.05, h: cloud * 0.12 - pit * 0.3 }
    },
  },
  grass: {
    period: [260, 260],
    size: 1024,
    at: (u, v) => {
      // briznas cortas en todas direcciones, con claros y matas
      const a = noise(u + noise(u, v, 40, 40, 3) * 0.006, v, 260, 90, 5)
      const b = noise(u, v + noise(u, v, 40, 40, 4) * 0.006, 90, 260, 6)
      const blade = Math.max(a, b)
      const clump = fbm(u, v, 9, 9, 9, 4)
      return { t: 0.4 + blade * 0.34 + clump * 0.26, r: 0.55, h: blade * 2.2 + clump * 2.4 }
    },
  },
}


const byte = (x: number) => Math.max(0, Math.min(255, Math.round(x * 255)))

/** Pendiente en (i, j), en cm de alto por cm de ancho. */
function slopes(height: Float32Array, n: number, i: number, j: number, cmU: number, cmV: number): [number, number] {
  const hx = height[j * n + ((i + 1) % n)] - height[j * n + ((i + n - 1) % n)]
  const hy = height[((j + 1) % n) * n + i] - height[((j + n - 1) % n) * n + i]
  return [(hx * n) / (2 * cmU), (hy * n) / (2 * cmV)]
}

/** RGBA empaquetado: tono, aspereza y relieve (0.5 = neutro en todos). */
export function surfacePixels(id: SurfaceId): { data: Uint8Array; size: number } {
  const { period, size: n, at } = DEFS[id]
  const height = new Float32Array(n * n)
  const data = new Uint8Array(n * n * 4)
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const s = at(i / n, j / n)
      const k = j * n + i
      height[k] = s.h
      data[k * 4] = byte(s.t)
      data[k * 4 + 1] = byte(s.r ?? 0.5)
    }
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const [sx, sy] = slopes(height, n, i, j, period[0], period[1])
      const k = (j * n + i) * 4
      data[k + 2] = byte(0.5 - 0.5 * Math.tanh(sx))
      data[k + 3] = byte(0.5 - 0.5 * Math.tanh(sy))
    }
  return { data, size: n }
}

/* ----------------------------------------------------------------- pisos */
export type FloorId = 'marble' | 'wood' | 'tile' | 'concrete' | 'carpet' | 'vinyl'

type RGB = [number, number, number]
interface FloorSample {
  c: RGB
  /** aspereza 0..1 */
  r: number
  /** altura, cm */
  h: number
}
interface FloorDef {
  /** cm que cubre la textura */
  period: number
  size: number
  at: (x: number, y: number) => FloorSample
}

const blend = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const scale = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k]

/** Baldosa: coordenadas dentro de la pieza (cm), su índice y la distancia a la junta más cercana. */
function tileOf(x: number, y: number, size: number, count: number) {
  const tx = Math.floor(x / size)
  const ty = Math.floor(y / size)
  const fx = x - tx * size
  const fy = y - ty * size
  return { tx: tx % count, ty: ty % count, fx, fy, edge: Math.min(fx, fy, size - fx, size - fy) }
}

/** Porcelanato blanco con vetas grises en diagonal, como el de la casa: cada losa con su propio corte. */
export function marbleAt(tx: number, ty: number, fx: number, fy: number): RGB {
  const turn = Math.floor(hash2(tx, ty, 3) * 4)
  const [a, b] = turn === 0 ? [fx, fy] : turn === 1 ? [fy, 60 - fx] : turn === 2 ? [60 - fx, 60 - fy] : [60 - fy, fx]
  const ox = hash2(tx, ty, 5) * 50
  const oy = hash2(tx, ty, 7) * 50
  // eje a lo largo de la veta y eje que la cruza
  const p = (a + b) * 0.0118 + ox
  const q = (a - b) * 0.026 + oy
  const P = 64
  const n = (x: number, y: number, s: number, o = 3) => fbm(x / P, y / P, P, P, s, o)
  const warp = n(p * 1.3, q * 0.9, 11, 4)
  const main = 1 - Math.abs(n(p + warp * 0.35, q + warp * 1.5, 23, 2)) * 1.9
  const thin = 1 - Math.abs(n(p * 2.3 + warp, q * 2.1 + warp * 2.2, 31, 2)) * 1.9
  const where = smooth(-0.12, 0.42, n(p * 0.9, q * 0.6, 41, 2))
  const cloud = smooth(-0.35, 0.65, n(p * 1.1, q * 0.7, 53, 4))
  const v1 = Math.pow(Math.max(0, main), 26) * where
  const v2 = Math.pow(Math.max(0, thin), 34) * 0.42 * where
  const halo = Math.pow(Math.max(0, main), 5) * where
  let c: RGB = blend([241, 240, 237], [226, 227, 228], cloud * 0.75)
  c = blend(c, [196, 199, 203], halo * 0.5)
  c = blend(c, [138, 142, 148], Math.min(1, v1 * 0.8 + v2))
  return c
}

function planks(x: number, y: number, o: { w: number; len: number; rows: number; base: RGB; vary: number; grain: number }): FloorSample {
  const row = Math.floor(y / o.w) % o.rows
  const shift = hash2(row, 9, 2) * o.len
  const sx = x + shift
  const col = Math.floor(sx / o.len)
  const fx = sx - col * o.len
  const fy = y - Math.floor(y / o.w) * o.w
  const id = hash2(row, ((col % 2) + 2) % 2, 4)
  const id2 = hash2(row, ((col % 2) + 2) % 2, 14)
  const g = DEFS.wood.at((fy / 44 + id * 7.3) % 1, (fx / 176 + id2 * 3.1) % 1)
  const edge = Math.min(fx, o.len - fx, fy, o.w - fy)
  const gap = smooth(0.22, 0.05, edge)
  const k = 1 + (g.t - 0.5) * 1.5 * o.grain + (id - 0.5) * o.vary
  const warm: RGB = [Math.pow(k, 0.8), k, Math.pow(k, 1.25)]
  let c: RGB = [o.base[0] * warm[0], o.base[1] * warm[1], o.base[2] * warm[2]]
  c = scale(c, 1 - gap * 0.62)
  return { c, r: 0.46 + (g.r! - 0.5) * 0.5 + gap * 0.3, h: g.h * 1.2 - smooth(0.4, 0, edge) * 0.05 }
}

export const FLOORS: Record<FloorId, FloorDef> = {
  marble: {
    period: 180,
    size: 1536,
    at: (x, y) => {
      const t = tileOf(x, y, 60, 3)
      const joint = smooth(0.16, 0.09, t.edge)
      const c = blend(marbleAt(t.tx, t.ty, t.fx, t.fy), [176, 176, 173], joint)
      return { c, r: 0.16 + joint * 0.6, h: -smooth(0.24, 0.06, t.edge) * 0.04 }
    },
  },
  wood: { period: 240, size: 1536, at: (x, y) => planks(x, y, { w: 20, len: 120, rows: 12, base: [178, 130, 88], vary: 0.2, grain: 1 }) },
  vinyl: { period: 240, size: 1536, at: (x, y) => planks(x, y, { w: 240 / 13, len: 120, rows: 13, base: [196, 186, 170], vary: 0.1, grain: 0.6 }) },
  tile: {
    period: 120,
    size: 1024,
    at: (x, y) => {
      const t = tileOf(x, y, 30, 4)
      const joint = smooth(0.3, 0.2, t.edge)
      const cloud = fbm(x / 120, y / 120, 8, 8, 5, 4)
      const c = scale([226, 219, 206], 1 + (hash2(t.tx, t.ty, 3) - 0.5) * 0.05 + cloud * 0.035)
      return { c: blend(c, [168, 160, 148], joint), r: 0.3 + joint * 0.55 + cloud * 0.05, h: -smooth(0.55, 0.15, t.edge) * 0.14 }
    },
  },
  concrete: {
    period: 200,
    size: 1024,
    at: (x, y) => {
      const s = DEFS.concrete.at(x / 200, y / 200)
      return { c: scale([182, 181, 177], 1 + (s.t - 0.5) * 0.8), r: 0.62 + (s.t - 0.5) * 0.4, h: s.h * 0.25 }
    },
  },
  carpet: {
    period: 72,
    size: 1024,
    at: (x, y) => {
      const s = DEFS.pile.at((x / 18) % 1, (y / 18) % 1)
      const lay = fbm(x / 72, y / 72, 3, 3, 8, 3)
      return { c: scale([201, 195, 184], 1 + (s.t - 0.42) * 0.8 + lay * 0.08), r: 0.97, h: s.h }
    },
  },
}

export interface FloorPixels {
  size: number
  color: Uint8Array
  /** normal en RGB */
  normal: Uint8Array
  /** aspereza en G */
  rough: Uint8Array
}

export function floorPixels(id: FloorId): FloorPixels {
  const { period, size: n, at } = FLOORS[id]
  const color = new Uint8Array(n * n * 4)
  const normal = new Uint8Array(n * n * 4)
  const rough = new Uint8Array(n * n * 4)
  const height = new Float32Array(n * n)
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const s = at((i / n) * period, (j / n) * period)
      const k = j * n + i
      height[k] = s.h
      color[k * 4] = byte(s.c[0] / 255)
      color[k * 4 + 1] = byte(s.c[1] / 255)
      color[k * 4 + 2] = byte(s.c[2] / 255)
      color[k * 4 + 3] = 255
      rough[k * 4 + 1] = byte(s.r)
      rough[k * 4 + 3] = 255
    }
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const [sx, sy] = slopes(height, n, i, j, period, period)
      const l = Math.hypot(sx, sy, 1)
      const k = (j * n + i) * 4
      normal[k] = byte(0.5 - (0.5 * sx) / l)
      normal[k + 1] = byte(0.5 - (0.5 * sy) / l)
      normal[k + 2] = byte(0.5 + 0.5 / l)
      normal[k + 3] = 255
    }
  return { size: n, color, normal, rough }
}
