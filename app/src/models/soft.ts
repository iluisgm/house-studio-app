import type { BufferGeometry } from 'three'
import { Vector3 } from 'three'
import { clamp } from '../core/units'
import { noise } from '../look/noise'
import { fuse, move, surface, tube } from './geo'
import type { Vec3 } from './kit'
import { softBox } from './shapes'

/**
 * TELAS Y RELLENOS (cm): cortinas, cojines con vivo, almohadas, edredones. Todo con formas deterministas
 * (misma medida → mismas arrugas).
 */

const TAU = Math.PI * 2
const ease = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/* ---------------------------------------------------------------- cortina */
/** Desfase de cada pliegue: ninguno mide lo mismo. Es 0 en los dos bordes del paño. */
const foldShift = (u: number, seed: number) => Math.sin(Math.PI * u) * (0.02 * Math.sin(TAU * 1.7 * u + seed) + 0.013 * Math.sin(TAU * 3.3 * u + seed * 2.1))

export const curtainFolds = (width: number, amp: number) => clamp(Math.round(width / (amp * 2.45)), 3, 16)

/**
 * Paño de cortina de x0 a x1 y de y0 (dobladillo) a y1 (cabecilla): una sola superficie. Arriba los pliegues van
 * pinzados y estrechos; al bajar se abren en ondas profundas y desiguales. Nunca sale de ±amp en z.
 */
export function curtainPanel(x0: number, x1: number, y0: number, y1: number, amp: number, seed: number): BufferGeometry {
  const W = x1 - x0
  const H = y1 - y0
  const n = curtainFolds(W, amp)
  const nu = clamp(n * 14, 56, 168)
  const k = Math.min(1, H / 70)
  // filas: juntas en la cabecilla y en el dobladillo, sueltas en la caída
  const rows = [0, 1.2, 2.4, 3.8, 5.2, 6.6, 8, 9.5, 11, 12.5, 14, 15.6, 17.4, 19.4, 21.6, 24, 26.5, 29].map((s) => s * k)
  const free = 7
  for (let i = 1; i <= free; i++) rows.push(lerp(29 * k, H - 9 * k, i / free))
  rows.push(...[7.4, 7, 6.6, 6.2, 3.5, 1.2, 0].map((s) => H - s * k))
  const pos: number[] = []
  const idx: number[] = []
  for (const s of rows) {
    const t = s / H
    const loose = ease(2 * k, 30 * k, s) // 0 = pinzado, 1 = suelto
    const open = lerp(0.62, 1, ease(0, 1, t))
    const low = ease(H - 20 * k, H, s)
    const hem = s > H - 6.8 * k ? 1 : 0
    for (let i = 0; i <= nu; i++) {
      const u = i / nu
      const p = TAU * n * (u + foldShift(u, seed) + 0.006 * loose * Math.sin(Math.PI * u) * Math.sin(5 * t + 9 * u + seed))
      const crest = (1 + Math.cos(p)) / 2
      const pinch = 0.9 * crest * crest * crest * crest - 0.3
      const gain = 0.8 + 0.2 * Math.sin(TAU * 2.3 * u + seed * 1.7 + 1.2 * t)
      const wave = (Math.cos(p) + 0.13 * Math.cos(2 * p + 0.9 + 1.6 * t) + 0.035 * Math.cos(3 * p + seed + 2.2 * t)) / 1.165
      const z = lerp(pinch * 0.72, wave * gain * open, loose) * amp * (hem ? 1 : 0.955)
      const x = x0 + W * u + loose * open * 0.078 * (W / n) * Math.sin(2 * p)
      const y = y1 - s - (1 - loose) * (1 - crest) * 0.9 * k * (1 - ease(0, 6 * k, s)) + low * (1 - crest) * 0.7 * k
      pos.push(clamp(x, x0, x1), Math.max(y0, y), clamp(z, -amp, amp))
    }
  }
  const w = nu + 1
  for (let j = 0; j + 1 < rows.length; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * w + i
      idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1)
    }
  return surface(pos, idx, false)
}
/** Abscisas de las crestas de la cabecilla (donde va cada argolla). */
export function curtainHooks(x0: number, x1: number, amp: number, seed: number): number[] {
  const n = curtainFolds(x1 - x0, amp)
  return Array.from({ length: n + 1 }, (_, i) => {
    const u = i / n
    return x0 + (x1 - x0) * clamp(u - foldShift(u, seed), 0, 1)
  })
}

/* ---------------------------------------------------------------- cojines */
export interface Soft {
  body: BufferGeometry
  /** Vivo o costura del borde (otra malla: suele ir un punto más oscuro). */
  trim: BufferGeometry
  /** Pespuntes a la vista (capitoné). */
  stitch?: BufferGeometry
}
/** Cordón cerrado y casi horizontal que pasa exactamente por los puntos dados (vivo de un cojín). */
function cord(pts: Vector3[], r: number, sides = 5): BufferGeometry {
  const pos: number[] = []
  const idx: number[] = []
  const n = pts.length
  const [t, out] = [new Vector3(), new Vector3()]
  pts.forEach((p, i) => {
    t.subVectors(pts[(i + 1) % n], pts[(i + n - 1) % n])
    out.set(t.z, 0, -t.x).normalize()
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * Math.PI * 2
      pos.push(p.x + out.x * r * Math.cos(a), p.y + r * Math.sin(a), p.z + out.z * r * Math.cos(a))
      const [k, q] = [((i + 1) % n) * sides, (j + 1) % sides]
      idx.push(i * sides + j, k + j, i * sides + q, i * sides + q, k + j, k + q)
    }
  })
  return surface(pos, idx, true)
}

export interface BoxCushionOptions {
  /** Radio del canto. */
  r?: number
  /** Cuánto se levanta el centro de cada cara. */
  crown?: number
  /** Cuánto se recogen las esquinas en planta (0–0.05). */
  bow?: number
  /** Hundimiento del centro de arriba, como de usado. */
  sag?: number
  /** Arrugas (cm). */
  crease?: number
  seed?: number
  /** Radio del vivo; 0 = sin él. */
  piping?: number
  /** Esquinas en planta más redondas (cm que se recogen). */
  nose?: number
  /** Capitoné en la cara de arriba: tantos puntos hundidos, con una costura a lo largo y otra por cada punto. */
  tufts?: number
  div?: [number, number, number]
}
/**
 * Cojín de caja centrado, w (x) × t (y) × d (z): abombado, con las esquinas recogidas y el vivo pegado a la silueta
 * (pasa por la misma deformación que el cuerpo). Nunca sale de w × t × d.
 */
export function boxCushion(w: number, t: number, d: number, o: BoxCushionOptions = {}): Soft {
  const { r = Math.min(3, t * 0.24), crown = t * 0.16, bow = 0.018, sag = 0, crease = 0.15, seed = 1, piping = 0.32, div = [9, 2, 9], nose = 0, tufts = 0 } = o
  const [hw, ht, hd] = [w / 2, t / 2, d / 2]
  const rad = Math.max(0.06, Math.min(r, hw - 0.05, ht - 0.05, hd - 0.05))
  const cr = Math.min(crown, ht * 0.6)
  const pulls = Array.from({ length: tufts }, (_, i) => -w / 2 + (w * (i + 1)) / (tufts + 1))
  const seamZ = -d * 0.04
  /** Cuánto hunde el capitoné la cara de arriba en (x, z). */
  const sink = (x: number, z: number) => {
    let s = 0
    const near = (v: number, wide: number) => Math.exp(-(v * v) / (wide * wide))
    const rim = Math.min(1, (1 - Math.abs(x) / hw) * 5) * Math.min(1, (1 - Math.abs(z) / hd) * 5)
    s = Math.max(s, near(z - seamZ, 2.6) * 0.9)
    for (const q of pulls) {
      const r = Math.hypot(x - q, z - seamZ)
      const a = Math.atan2(z - seamZ, x - q)
      s = Math.max(s, near(x - q, 2.6) * 0.8, near(r, 6) * 2.6 + near(r, 13) * (0.7 + 0.45 * Math.cos(a * 8 + q)))
    }
    return s * Math.max(0, rim)
  }
  const warp = (p: Vector3) => {
    const [ux, uy, uz] = [clamp(p.x / hw, -1, 1), clamp(p.y / ht, -1, 1), clamp(p.z / hd, -1, 1)]
    const dome = Math.pow((1 - ux * ux) * (1 - uz * uz), 0.5)
    const wr = crease * (noise(ux * 0.5 + 0.5, uz * 0.5 + 0.5, 5, 4, seed) - 0.6)
    let y = p.y * ((ht - cr + cr * dome) / ht) + (Math.abs(uy) > 0.6 ? Math.sign(uy) * Math.min(0, wr) * (0.35 + dome) : 0)
    if (uy > 0) y -= sag * dome * dome
    if (tufts && uy > 0.6) y -= sink(p.x, p.z)
    p.set(p.x * (1 - bow * uz * uz - 0.012 * uy * uy - (nose / hw) * Math.pow(Math.abs(uz), 14)), y, p.z * (1 - bow * ux * ux - 0.012 * uy * uy - (nose / hd) * Math.pow(Math.abs(ux), 14)))
  }
  const body = softBox(w, t, d, { r: rad, div, warp })
  let stitch: BufferGeometry | undefined
  if (tufts) {
    // doble pespunte a cada lado de las costuras, sobre la superficie ya hundida
    const run = (at: (k: number) => [number, number]) => {
      const pts = Array.from({ length: 27 }, (_, i) => {
        const [x, z] = at(lerp(-0.955, 0.955, i / 26))
        const p = new Vector3(x, ht, z)
        warp(p)
        return [p.x, p.y + 0.1, p.z] as Vec3
      })
      return tube(pts, 0.13, { seg: 52, sides: 4 })
    }
    stitch = fuse([-0.8, 0.8].flatMap((o) => [run((k) => [k * hw, seamZ + o]), ...pulls.map((q) => run((k) => [q + o, k * hd]))]))
  }
  if (piping <= 0) return { body, trim: fuse([]), stitch }
  // el vivo corre por el medio del canto, asomado algo más de la mitad, y dobla con el mismo centro que la esquina
  const rho = (rad + piping * 0.6) * Math.SQRT1_2
  const [cx, cz] = [hw - rad, hd - rad]
  const many = div[0] <= 4 ? 4 : 6
  const parts = [1, -1].map((s) => {
    const y = s * (ht - rad + rho)
    const pts: Vector3[] = []
    const line = (ax: number, az: number, bx: number, bz: number) => {
      for (let i = 1; i < many; i++) pts.push(new Vector3(lerp(ax, bx, i / many), y, lerp(az, bz, i / many)))
    }
    const arc = (x: number, z: number, from: number) => {
      for (let i = 0; i <= 4; i++) {
        const t = from + (i / 4) * (Math.PI / 2)
        pts.push(new Vector3(x + rho * Math.cos(t), y, z + rho * Math.sin(t)))
      }
    }
    arc(cx, cz, 0)
    line(cx, cz + rho, -cx, cz + rho)
    arc(-cx, cz, Math.PI / 2)
    line(-cx - rho, cz, -cx - rho, -cz)
    arc(-cx, -cz, Math.PI)
    line(-cx, -cz - rho, cx, -cz - rho)
    arc(cx, -cz, Math.PI * 1.5)
    line(cx + rho, -cz, cx + rho, cz)
    pts.forEach(warp)
    return cord(pts, piping)
  })
  return { body, trim: fuse(parts), stitch }
}

export interface PillowOptions {
  /** Cuánto se meten los lados entre las cuatro puntas. */
  pinch?: number
  /** 0.35 = muy inflada, 0.7 = afilada hacia la costura. */
  edge?: number
  crease?: number
  seed?: number
  /** Radio de la costura del borde; 0 = sin ella. */
  seam?: number
  /** Aplasta la cara de atrás (z−), la que apoya. */
  flat?: number
  n?: number
}
/** Almohada o cojín decorativo centrado: w (x) × h (y) × t (z), dos telas cosidas por el borde y las esquinas en punta. */
export function pillow(w: number, h: number, t: number, o: PillowOptions = {}): Soft {
  const { pinch = 0.07, edge = 0.5, crease = 0.06, seed = 1, seam = 0.3, flat = 0, n = 20 } = o
  const [hw, hh, ht] = [w / 2, h / 2, t / 2]
  const at = (u: number, v: number, s: number): Vec3 => {
    const fat = Math.pow(Math.max(0, (1 - u * u) * (1 - v * v)), edge)
    // pliegues que nacen en la costura y mueren en el centro
    const ang = Math.atan2(v, u)
    const rim = Math.pow(Math.max(Math.abs(u), Math.abs(v)), 3) * fat
    const wr = crease * (rim * Math.sin(ang * 11 + seed * 3 + s) + 0.7 * fat * noise(u * 0.5 + 0.5, v * 0.5 + 0.5, 4, 3, seed + (s > 0 ? 0 : 5)))
    const z = s * ht * clamp(fat * (1 - 0.06) + wr, 0, 1) * (s < 0 ? 1 - flat : 1)
    return [hw * u * (1 - pinch * (1 - v * v) * u * u), hh * v * (1 - pinch * (1 - u * u) * v * v), z]
  }
  const pos: number[] = []
  const idx: number[] = []
  const g = (i: number) => Math.sin((Math.PI / 2) * ((2 * i) / n - 1))
  for (const s of [1, -1]) {
    const base = pos.length / 3
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) pos.push(...at(g(i), g(j), s))
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const a = base + j * (n + 1) + i
        const q = [a, a + 1, a + n + 2, a, a + n + 2, a + n + 1]
        idx.push(...(s > 0 ? q : q.reverse()))
      }
  }
  const body = surface(pos, idx, true)
  if (seam <= 0) return { body, trim: fuse([]) }
  const pts: Vec3[] = []
  const m = 9
  for (let i = 0; i < m; i++) pts.push(at(-1 + (2 * i) / m, -1, 1))
  for (let i = 0; i < m; i++) pts.push(at(1, -1 + (2 * i) / m, 1))
  for (let i = 0; i < m; i++) pts.push(at(1 - (2 * i) / m, 1, 1))
  for (let i = 0; i < m; i++) pts.push(at(-1, 1 - (2 * i) / m, 1))
  const kx = (hw - seam) / hw
  const ky = (hh - seam) / hh
  return { body, trim: tube(pts.map(([x, y]) => [x * kx, y * ky, 0] as Vec3), seam, { closed: true, seg: 72, sides: 5 }) }
}

/**
 * Funda estampada para la cara de delante de un `pillow` con las mismas medidas y opciones: cuadros encajados unos en
 * otros. Una malla por color; va un pelo por encima de la tela.
 */
export function pillowSquares(w: number, h: number, t: number, o: PillowOptions = {}): { c: string; g: BufferGeometry }[] {
  const { pinch = 0.07, edge = 0.5, crease = 0.06, seed = 1 } = o
  const [hw, hh, ht] = [w / 2, h / 2, t / 2]
  const [cell, tiles] = [9, 4]
  const n = cell * tiles
  const inks = ['#315a72', '#c5733c', '#2b2725', '#b59c80', '#8f3f2c']
  const at = (u: number, v: number): Vec3 => {
    const fat = Math.pow(Math.max(0, (1 - u * u) * (1 - v * v)), edge)
    const rim = Math.pow(Math.max(Math.abs(u), Math.abs(v)), 3) * fat
    const wr = crease * (rim * Math.sin(Math.atan2(v, u) * 11 + seed * 3 + 1) + 0.7 * fat * noise(u * 0.5 + 0.5, v * 0.5 + 0.5, 4, 3, seed))
    return [hw * u * (1 - pinch * (1 - v * v) * u * u), hh * v * (1 - pinch * (1 - u * u) * v * v), ht * clamp(fat * 0.94 + wr, 0, 1) + 0.12]
  }
  const faces = new Map<string, number[]>()
  const g = (i: number) => 0.985 * ((2 * i) / n - 1)
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const col = Math.floor(i / cell)
      const jj = j + (col % 2) * Math.floor(cell / 2)
      const ring = Math.max(i % cell, jj % cell)
      const row = Math.floor(jj / cell)
      if (ring !== 3 && ring !== 5 && ring !== 8) continue // se ve la tela clara
      const c = inks[(col * 2 + row * 3 + (ring === 3 ? 1 : ring === 5 ? 3 : 0)) % inks.length]
      const q = [at(g(i), g(j)), at(g(i + 1), g(j)), at(g(i + 1), g(j + 1)), at(g(i), g(j + 1))]
      const list = faces.get(c) ?? []
      list.push(...[0, 1, 2, 0, 2, 3].flatMap((k) => q[k]))
      faces.set(c, list)
    }
  return [...faces].map(([c, pos]) => ({ c, g: surface(pos, Array.from({ length: pos.length / 3 }, (_, i) => i), true) }))
}

/* ---------------------------------------------------------------- edredón */
/**
 * Edredón puesto: manto de w × h (caída) × d centrado, de canto grueso, con bultos y pliegues arriba y ondas
 * en la caída que crecen hacia abajo. Sólo se deforma hacia dentro: nunca sale de la caja.
 */
export function duvet(w: number, h: number, d: number, o: { r?: number; puff?: number; fold?: number; seed?: number; div?: [number, number, number] } = {}): BufferGeometry {
  const { r = 5, puff = 1.5, fold = 0.9, seed = 3, div = [26, 4, 32] } = o
  const [hw, hh, hd] = [w / 2, h / 2, d / 2]
  return softBox(w, h, d, {
    r,
    div,
    warp: (p, n) => {
      const down = clamp((hh - p.y) / h, 0, 1)
      const [u, v] = [p.x / w + 0.5, p.z / d + 0.5]
      // bultos anchos del relleno y algún pliegue suave que los cruza
      const lump = 0.5 + 0.5 * noise(u, v, 3, 4, seed)
      const line = Math.pow(1 - Math.min(1, Math.abs(noise(u, v, 4, 6, seed + 4))), 4)
      const top = Math.max(0, n.y)
      p.y -= top * puff * clamp(0.62 * (1 - lump) + 0.3 * line, 0, 1)
      const wave = (z: number, k: number) => 0.5 - 0.5 * Math.sin(z * k + 1.4 * Math.sin(z * 0.045 + seed))
      const amt = fold * (0.25 + 1.5 * down)
      const side = 1 - top
      p.x -= Math.sign(p.x) * Math.abs(n.x) * side * amt * wave(p.z, 0.33)
      p.z -= Math.sign(p.z) * Math.abs(n.z) * side * amt * wave(p.x, 0.29)
      if (down > 0.7) p.y += (down - 0.7) * 5 * (0.5 + 0.5 * noise(u, v, 3, 4, seed + 9)) * Math.min(1, h / 20)
      p.x = clamp(p.x, -hw, hw)
      p.z = clamp(p.z, -hd, hd)
    },
  })
}

/** Tablero tapizado en canales verticales: w × h × t centrado, frente a +z. */
export function channelPanel(w: number, h: number, t: number, channels: number): BufferGeometry {
  const depth = Math.min(1.5, t * 0.3)
  return softBox(w, h, t, {
    r: Math.min(2.4, t * 0.4),
    div: [channels * 6, 5, 1],
    warp: (p) => {
      if (p.z <= 0) return
      const s = Math.abs(Math.sin((Math.PI * channels * (p.x / w + 0.5)) % Math.PI))
      const rim = clamp((h / 2 - Math.abs(p.y)) / 3, 0, 1)
      p.z -= depth * (1 - Math.pow(s, 0.45)) * rim
    },
  })
}

/** Coloca un cojín hecho con `boxCushion` / `pillow`: gira y mueve cuerpo y vivo a la vez. */
export const placeSoft = (s: Soft, at: Vec3, rot?: Vec3): Soft => ({ body: move(s.body, at, rot), trim: move(s.trim, at, rot), stitch: s.stitch && move(s.stitch, at, rot) })
