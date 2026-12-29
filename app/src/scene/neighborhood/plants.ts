import { CatmullRomCurve3, Color, Vector3, type BufferGeometry } from 'three'
import { random } from '../../look/noise'
import { TILE, type Tile } from './leafAtlas'
import { LAWN } from './materials'
import { mix, mix3, paint, Shape, unit, vec, type Paint, type V3 } from './shape'

/**
 * Vegetación. Un árbol es UNA malla: tronco y ramas (con la corteza del atlas), un relleno oscuro dentro de la copa y
 * tarjetas con dibujo de ramillete cuyas normales salen del centro de la copa: por eso la luz es suave.
 */

type Rnd = () => number

/** Dirección al azar repartida por igual en la esfera. */
const anyDir = (rnd: Rnd): V3 => {
  const y = rnd() * 2 - 1
  const a = rnd() * Math.PI * 2
  const r = Math.sqrt(1 - y * y)
  return [Math.cos(a) * r, y, Math.sin(a) * r]
}

const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
const leafPaint = (hex: string) => paint(hex)

const [B0, B1, B2, B3] = TILE.bark
/** Punto liso de la corteza, para rellenos. */
const PLAIN: [number, number] = [(B0 + B2) / 2, (B1 + B3) / 2]
/** Envuelve la corteza en un tubo: ida y vuelta por el ancho, y arriba y abajo por anillos, sin costura. */
const barkMap = (a: number, i: number): [number, number] => [mix(B0, B2, a < 0.5 ? a * 2 : 2 - a * 2), i % 2 ? B3 : B1]

/** Tarjeta de hojas mirando hacia `face`, con normales que se abren desde `n`. */
function card(s: Shape, c: V3, face: V3, roll: number, size: number, tile: Tile, p: Paint, n: V3, k: number, tall = 1) {
  const f = unit(face)
  const ref: V3 = Math.abs(f[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]
  const u0 = unit(vec.cross(ref, f))
  const v0 = vec.cross(f, u0)
  const cs = Math.cos(roll)
  const sn = Math.sin(roll)
  const h = size / 2
  const [a0, b0, a1, b1] = TILE[tile]
  const ids = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([x, y]) => {
    const du = (x * cs - y * tall * sn) * h
    const dv = (x * sn + y * tall * cs) * h
    const o: V3 = [u0[0] * du + v0[0] * dv, u0[1] * du + v0[1] * dv, u0[2] * du + v0[2] * dv]
    const lift = vec.dot(o, n) / size
    return s.v(add(c, o), unit(add(n, o, 0.7 / size)), p, k * (1 + 0.35 * lift), x < 0 ? a0 : a1, y < 0 ? b0 : b1)
  })
  s.quad(ids[0], ids[1], ids[2], ids[3])
}

interface Lump {
  c: V3
  r: number
  /** Aplastado vertical. */
  flat: number
}

const inLump = (p: V3, l: Lump) => Math.hypot(p[0] - l.c[0], (p[1] - l.c[1]) / l.flat, p[2] - l.c[2]) / l.r

/** Reparte tarjetas por la piel de los bultos de la copa; las que quedarían enterradas no se dibujan. */
function foliage(
  s: Shape,
  lumps: Lump[],
  rnd: Rnd,
  o: { count: number; size: [number, number]; bend: (y: number) => number; core: V3; pick: (up: number, y: number) => { tile: Tile; p: Paint; k?: number; tint?: number } },
) {
  const area = lumps.map((l) => l.r * l.r)
  const total = area.reduce((a, b) => a + b, 0)
  const ys = lumps.flatMap((l) => [l.c[1] - l.r * l.flat, l.c[1] + l.r * l.flat])
  const y0 = Math.min(...ys)
  const y1 = Math.max(...ys)
  lumps.forEach((l, q) => {
    const n = Math.round((o.count * area[q]) / total)
    for (let i = 0; i < n; i++) {
      const d = anyDir(rnd)
      const deep = 0.78 + rnd() * 0.26
      const p: V3 = [l.c[0] + d[0] * l.r * deep, l.c[1] + d[1] * l.r * l.flat * deep, l.c[2] + d[2] * l.r * deep]
      let crease = 1
      let buried = false
      for (const other of lumps) {
        if (other === l) continue
        const t = inLump(p, other)
        if (t < 0.74) buried = true
        else if (t < 1.2) crease = Math.min(crease, 0.58 + 0.42 * ((t - 0.74) / 0.46))
      }
      if (buried) continue
      const out = unit(vec.sub(p, o.core))
      const nrm = unit(add([d[0] * 0.55, d[1] * 0.55, d[2] * 0.55], out, 0.6))
      const t = Math.max(0, (p[1] - y0) / (y1 - y0))
      const look = o.pick(d[1], t)
      // más oscuro abajo, hacia dentro y en los pliegues entre bultos
      const k = (0.5 + 0.56 * Math.pow(t, 0.8)) * crease * (0.72 + 0.28 * ((deep - 0.78) / 0.26)) * (0.82 + rnd() * 0.36) * (look.k ?? 1)
      s.wind = [o.bend(p[1]), 0.016, look.tint ?? 1]
      const face = add(nrm, anyDir(rnd), 0.75)
      card(s, p, face, rnd() * 6.28, mix(o.size[0], o.size[1], rnd()), look.tile, look.p, nrm, k)
    }
  })
}

const DARK = paint('#2c4222')

/** Relleno oscuro para que la copa no se transparente. */
function fill(s: Shape, lumps: Lump[], bend: (y: number) => number, p = DARK, k = 0.7) {
  for (const l of lumps) {
    s.wind = [bend(l.c[1]), 0, 0]
    s.ball(l.r * k, l.r * l.flat * k, l.r * k, l.c[0], l.c[1], l.c[2], p, 8, 5, (y) => 0.7 + 0.4 * y, PLAIN)
  }
}

/** Rama que sale de `a` y llega a `b` con una curva hacia arriba. */
function limb(s: Shape, a: V3, b: V3, r0: number, r1: number, p: Paint, bend: (y: number) => number, lift = 0.35, seg = 6) {
  const mid = mix3(a, b, 0.45)
  mid[1] += lift
  const pts = Array.from({ length: 6 }, (_, i) => {
    const t = i / 5
    return mix3(mix3(a, mid, t), mix3(mid, b, t), t)
  })
  s.tube(pts, (i) => mix(r0, r1, i / 5), seg, p, { each: (i) => (s.wind = [bend(pts[i][1]), 0, 0]), k: (i) => 1 - i * 0.06, cap: false, map: barkMap })
}

const greens = (list: string[]) => list.map(leafPaint)
const from = <T,>(list: T[], rnd: Rnd) => list[Math.floor(rnd() * list.length)]

/** Tronco con curva suave por los puntos dados y ensanche al pie; acaba en una horqueta redondeada. */
function trunkTo(s: Shape, path: V3[], radii: number[], p: Paint, bend: (y: number) => number) {
  const curve = new CatmullRomCurve3(path.map((q) => new Vector3(...q)))
  const n = 12
  const pts = curve.getPoints(n).map((q): V3 => [q.x, q.y, q.z])
  const radius = (i: number) => {
    const f = Math.min(radii.length - 1 - 1e-6, (i / n) * (radii.length - 1))
    const k = Math.floor(f)
    return mix(radii[k], radii[k + 1], f - k)
  }
  s.tube(pts, radius, 10, p, { each: (i) => (s.wind = [bend(pts[i][1]), 0, 0]), cap: false, map: barkMap })
  const r = radii[radii.length - 1]
  const top = pts[n]
  s.wind = [bend(top[1]), 0, 0]
  s.ball(r * 1.04, r * 0.9, r * 1.04, top[0], top[1], top[2], p, 10, 6, () => 1, PLAIN)
}

/* ------------------------------------------------------------------ árbol redondo (almendro, mango) */
export function roundTree(variant: number): BufferGeometry {
  const rnd = random(311 + variant * 77)
  const s = new Shape()
  const H = variant ? 5.6 : 4.9
  const R = variant ? 1.75 : 2.05
  const mid = variant ? 3.75 : 3.25
  const bend = (y: number) => 0.13 * Math.pow(Math.max(0, y - 0.4) / H, 1.7)
  const bark = paint(variant ? '#8b7058' : '#7c6450')

  const lumps: Lump[] = [{ c: [0.1, mid + 0.35, 0], r: R * 0.72, flat: 0.95 }]
  const around = variant ? 7 : 8
  for (let i = 0; i < around; i++) {
    const a = ((i + rnd() * 0.5) / around) * Math.PI * 2
    const d = R * (0.5 + rnd() * 0.16)
    lumps.push({ c: [Math.cos(a) * d, mid - 0.45 + rnd() * 0.75, Math.sin(a) * d], r: R * (0.42 + rnd() * 0.13), flat: 0.84 })
  }
  for (let i = 0; i < 3; i++) {
    const a = (i / 3 + rnd() * 0.2) * Math.PI * 2 + 0.6
    lumps.push({ c: [Math.cos(a) * R * 0.36, mid + (variant ? 1.15 : 0.92) + rnd() * 0.2, Math.sin(a) * R * 0.36], r: R * 0.42, flat: 0.86 })
  }

  const fork: V3 = [0.08, mid - 1.55, 0.05]
  const trunk: V3[] = [[0, -0.15, 0], [0.01, 0.1, 0], [-0.03, 0.55, 0.02], [0.02, (0.55 + fork[1]) / 2, 0.05], fork]
  trunkTo(s, trunk, [0.33, 0.235, 0.18, 0.16, 0.15], bark, bend)
  lumps.forEach((l, i) => {
    if (i % 2 === 0 || i > around) limb(s, fork, l.c, 0.1, 0.03, bark, bend, 0.2)
  })
  fill(s, lumps, bend)

  const tones = greens(variant ? ['#8fbf52', '#7cb04a', '#a5cc62', '#6da043'] : ['#7fb34a', '#6aa040', '#96c158', '#5d9140'])
  foliage(s, lumps, rnd, {
    count: 1150,
    size: [0.46, 0.74],
    bend,
    core: [0, mid - 0.4, 0],
    pick: () => ({ tile: 'sprig', p: from(tones, rnd) }),
  })
  return s.build('leaf')
}

/* ------------------------------------------------------------------ flamboyán */
export function flameTree(variant: number): BufferGeometry {
  const rnd = random(907 + variant * 131)
  const s = new Shape()
  const H = 4.7
  const bend = (y: number) => 0.12 * Math.pow(Math.max(0, y - 0.4) / H, 1.6)
  const bark = paint('#97836d')
  const fork: V3 = [variant ? -0.12 : 0.14, 1.35, 0.06]
  const trunk: V3[] = [[0, -0.15, 0], [0, 0.08, 0], [fork[0] * -0.5, 0.5, 0], [fork[0] * 0.3, 0.95, 0.05], fork]
  trunkTo(s, trunk, [0.42, 0.29, 0.225, 0.2, 0.185], bark, bend)

  // copa en sombrilla: bultos muy planos sobre ramas abiertas
  const lumps: Lump[] = [{ c: [0, 3.95, 0], r: 1.35, flat: 0.42 }]
  const n = variant ? 7 : 6
  for (let i = 0; i < n; i++) {
    const a = ((i + rnd() * 0.4) / n) * Math.PI * 2
    const d = 1.6 + rnd() * 0.35
    lumps.push({ c: [Math.cos(a) * d, 3.35 + rnd() * 0.4, Math.sin(a) * d], r: 1 + rnd() * 0.22, flat: 0.42 })
  }
  for (const l of lumps) limb(s, fork, [l.c[0], l.c[1] - 0.1, l.c[2]], 0.13, 0.035, bark, bend, 0.25)
  fill(s, lumps, bend, paint('#3d4a22'), 0.72)

  const fern = greens(['#8fb04a', '#7a9f3e', '#a3bd5a'])
  const red = ['#ff5a26', '#fb4a22', '#ff7a30', '#e63a1e', '#ff9440'].map(leafPaint)
  foliage(s, lumps, rnd, {
    count: 1500,
    size: [0.42, 0.68],
    bend,
    core: [0, 2.4, 0],
    pick: (up) => {
      const flower = rnd() < (up > 0.15 ? 0.8 : up > -0.25 ? 0.5 : 0.12)
      return flower ? { tile: 'bloom', p: from(red, rnd), k: 1.12 } : { tile: 'fern', p: from(fern, rnd), k: 0.95 }
    },
  })
  return s.build('leaf')
}

/* ------------------------------------------------------------------ palmas */
/** Fronda arqueada con foliolos a los dos lados. `rise` = ángulo con que nace; `fall` = cuánto la vence el peso. */
function frond(s: Shape, base: V3, yaw: number, rise: number, L: number, fall: number, p: Paint, k: number, rnd: Rnd, trunkBend: number, pairs: number, plume: number) {
  const steps = 9
  const dir = (t: number) => rise - fall * Math.pow(t, 1.35)
  const pts: V3[] = [base]
  for (let i = 1; i <= steps; i++) {
    const a = dir((i - 0.5) / steps)
    const q = pts[i - 1]
    pts.push([q[0] + (Math.cos(yaw) * Math.cos(a) * L) / steps, q[1] + (Math.sin(a) * L) / steps, q[2] + (Math.sin(yaw) * Math.cos(a) * L) / steps])
  }
  const at = (t: number): V3 => {
    const f = Math.min(steps - 1e-6, t * steps)
    const i = Math.floor(f)
    return mix3(pts[i], pts[i + 1], f - i)
  }
  const swing = (t: number) => trunkBend + 0.26 * t * t
  s.tube(pts, (i) => mix(0.034, 0.006, i / steps), 3, paint('#a9b85e'), { k: (i) => k * mix(0.8, 1, i / steps), each: (i) => (s.wind = [swing(i / steps), 0, 1]), cap: false, map: () => PLAIN })
  const side: V3 = [-Math.sin(yaw), 0, Math.cos(yaw)]
  const [u0, v0, u1, v1] = TILE.blade
  for (let i = 0; i < pairs; i++) {
    const t = mix(0.13, 0.995, i / (pairs - 1))
    const c = at(t)
    const a = dir(t)
    const fwd: V3 = [Math.cos(yaw) * Math.cos(a), Math.sin(a), Math.sin(yaw) * Math.cos(a)]
    const up = unit(vec.cross(side, fwd))
    const up1: V3 = up[1] < 0 ? [-up[0], -up[1], -up[2]] : up
    const len = L * 0.27 * Math.pow(Math.sin(Math.PI * mix(0.16, 0.93, t)), 0.75) * (0.92 + rnd() * 0.16)
    const sweep = mix(0.3, 1.5, t * t)
    const w = 0.036 + 0.018 * Math.sin(Math.PI * t)
    for (const q of [1, -1]) {
      const lift = 0.3 + (rnd() - 0.5) * plume
      const d = unit([side[0] * q + fwd[0] * sweep + up1[0] * lift, side[1] * q + fwd[1] * sweep + up1[1] * lift, side[2] * q + fwd[2] * sweep + up1[2] * lift])
      const m = add(c, d, len * 0.5)
      const tip = add(add(c, d, len * 0.95), [0, -1, 0], len * (0.26 + rnd() * 0.16))
      const across = unit(add(fwd, d, -vec.dot(fwd, d)))
      const nrm = unit(add(add(up1, [0, 1, 0], 0.5), d, 0.35))
      const kk = k * (0.84 + rnd() * 0.3)
      const rows = ([[c, 0, 0.75], [m, 0.5, 1], [tip, 1, 0.5]] as [V3, number, number][]).map(([x, h, ww]) => {
        s.wind = [swing(t) + 0.03 * h, 0.012 * h, 1]
        const v = mix(v0, v1, h)
        return [s.v(add(x, across, -w * ww), nrm, p, kk * mix(0.8, 1.08, h), u0, v), s.v(add(x, across, w * ww), nrm, p, kk * mix(0.8, 1.08, h), u1, v)]
      })
      for (let r = 0; r < 2; r++) s.quad(rows[r][0], rows[r][1], rows[r + 1][1], rows[r + 1][0])
    }
  }
}

/** 0 = cocotero inclinado · 1 = palma real, recta y con capitel verde. */
export function palmTree(variant: number): BufferGeometry {
  const rnd = random(1501 + variant * 59)
  const s = new Shape()
  const royal = variant === 1
  const H = royal ? 6.3 : 5.5
  const lean = (y: number): V3 => (royal ? [0.05 * Math.sin(y * 0.5), y, 0] : [1.05 * Math.pow(Math.max(0, y) / H, 1.8), y, 0.18 * Math.sin((Math.max(0, y) / H) * 2.6)])
  const bend = (y: number) => 0.24 * Math.pow(Math.max(0, y) / H, 2)
  const bark = paint(royal ? '#c4bbaa' : '#a08b70')
  // anillos del tronco: cada cicatriz sobresale un poco
  const rings = royal ? 30 : 34
  const pts = Array.from({ length: rings * 2 + 1 }, (_, i) => lean(-0.15 + ((H + 0.15) * i) / (rings * 2)))
  const radius = (i: number) => {
    const t = i / (rings * 2)
    const body = royal ? 0.16 + 0.05 * Math.sin(Math.PI * Math.min(1, t * 1.25)) - 0.05 * t : mix(0.165, 0.095, Math.pow(t, 0.7))
    return body + 0.16 * Math.exp(-t * 26) + (i % 2 ? 0.008 : 0)
  }
  s.tube(pts, radius, 9, bark, { each: (i) => (s.wind = [bend(pts[i][1]), 0, 0]), k: (i) => (i % 2 ? 1.04 : 0.78), cap: false, map: (a) => [mix(B0, B2, a < 0.5 ? a * 2 : 2 - a * 2), PLAIN[1]] })
  let top = lean(H)
  if (royal) {
    s.wind = [bend(H), 0, 0]
    const crown = [top, add(top, [0, 0.35, 0]), add(top, [0.01, 0.75, 0]), add(top, [0.01, 1.05, 0])]
    s.tube(crown, (i) => [0.125, 0.135, 0.1, 0.06][i], 9, paint('#8fb45f'), { map: () => PLAIN })
    top = add(top, [0, 0.92, 0])
  } else {
    s.wind = [bend(H), 0, 0]
    s.ball(0.16, 0.24, 0.16, top[0], top[1] + 0.02, top[2], paint('#8a6f45'), 8, 6, () => 1, PLAIN)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + rnd()
      const p = paint(rnd() < 0.5 ? '#7d8f3a' : '#8c6a3a')
      s.ball(0.105, 0.135, 0.105, top[0] + Math.cos(a) * 0.21, top[1] - 0.14 - rnd() * 0.08, top[2] + Math.sin(a) * 0.21, p, 8, 6, (y) => 0.85 + 0.2 * y, PLAIN)
    }
  }
  const tones = greens(royal ? ['#6f9f45', '#7eab4e'] : ['#86b04a', '#94ba55', '#7aa444'])
  const old = greens(['#a9a653', '#b59a55'])
  const n = royal ? 15 : 17
  for (let i = 0; i < n; i++) {
    // de las nuevas, casi verticales, a las viejas que cuelgan
    const age = i / (n - 1)
    const yaw = i * 2.399 + rnd() * 0.25
    const rise = mix(1.25, royal ? -0.05 : -0.42, Math.pow(age, 0.85)) + (rnd() - 0.5) * 0.12
    const L = (royal ? 2.35 : 2.6) * mix(0.82, 1, Math.min(1, age * 2.2)) * (0.93 + rnd() * 0.14)
    const p = age > 0.9 ? from(old, rnd) : from(tones, rnd)
    frond(s, add(top, [Math.cos(yaw) * 0.06, 0, Math.sin(yaw) * 0.06]), yaw, rise, L, royal ? 1.75 : 1.55, p, mix(1.12, 0.8, age), rnd, bend(H), 25, royal ? 1.1 : 0.35)
  }
  return s.build('leaf')
}

/* ------------------------------------------------------------------ versiones ligeras (> 45 m) */
/** Árbol lejano en una sola malla de follaje: tronco y relleno usan la zona opaca del atlas. */
export function farTree(kind: 'round' | 'flame' | 'palm'): BufferGeometry {
  const s = new Shape()
  const rnd = random(77)
  const still = () => 0
  if (kind === 'palm') {
    const top: V3 = [0.5, 5.6, 0]
    s.tube([[0, -0.2, 0], [0.1, 2.6, 0], top], (i) => [0.2, 0.14, 0.11][i], 5, paint('#a08b70'), { cap: false, map: barkMap })
    const [u0, v0, u1, v1] = TILE.fern
    for (let i = 0; i < 12; i++) {
      // cada fronda es una tira de tres tramos con el dibujo de hojita menuda
      const yaw = i * 2.399
      const rise = mix(0.95, -0.35, i / 11)
      const p = leafPaint(i % 3 ? '#7ca548' : '#8fb455')
      const side: V3 = [-Math.sin(yaw), 0, Math.cos(yaw)]
      let c = top
      const rows: number[][] = []
      for (let q = 0; q <= 3; q++) {
        const w = [0.16, 0.46, 0.42, 0.06][q]
        const k = mix(1.05, 0.72, i / 11)
        const n = unit([Math.cos(yaw) * 0.4, 1, Math.sin(yaw) * 0.4])
        s.wind = [0.2 + 0.08 * q, 0, 1]
        rows.push([-1, 1].map((x) => s.v(add(add(c, side, x * w), [0, -Math.abs(w) * 0.35, 0]), n, p, k, x < 0 ? mix(u0, u1, 0.3) : mix(u0, u1, 0.7), mix(v0, v1, 0.5 + q * 0.155))))
        const a = rise - q * 0.55
        c = add(c, [Math.cos(yaw) * Math.cos(a), Math.sin(a), Math.sin(yaw) * Math.cos(a)], 0.82)
      }
      for (let q = 0; q < 3; q++) s.quad(rows[q][0], rows[q][1], rows[q + 1][1], rows[q + 1][0])
    }
    return s.build('leaf')
  }
  const flame = kind === 'flame'
  s.tube([[0, -0.2, 0], [0.03, 1.4, 0], [0.05, 3.1, 0]], (i) => [0.27, 0.18, 0.13][i], 5, paint('#7c6450'), { cap: false, map: barkMap })
  const lumps: Lump[] = flame
    ? [{ c: [0, 3.7, 0], r: 1.5, flat: 0.45 }, { c: [1.4, 3.35, 0.5], r: 1.15, flat: 0.45 }, { c: [-1.2, 3.35, 0.9], r: 1.15, flat: 0.45 }, { c: [-0.1, 3.3, -1.5], r: 1.2, flat: 0.45 }]
    : [{ c: [0, 3.7, 0], r: 1.45, flat: 0.95 }, { c: [0.95, 3, 0.5], r: 1.1, flat: 0.85 }, { c: [-0.95, 3.1, 0.45], r: 1.1, flat: 0.85 }, { c: [0.1, 2.95, -1], r: 1.1, flat: 0.85 }]
  const core = paint(flame ? '#6a4a24' : '#3f5a2c')
  s.wind = [0, 0, 0]
  for (const l of lumps) s.ball(l.r * 0.8, l.r * l.flat * 0.8, l.r * 0.8, l.c[0], l.c[1], l.c[2], core, 6, 4, (y) => 0.8 + 0.35 * y, PLAIN)
  const tones = greens(['#7fb34a', '#6aa040', '#96c158'])
  const red = ['#ff5a26', '#ff7a30'].map(leafPaint)
  foliage(s, lumps, rnd, {
    count: 170,
    size: [0.8, 1.25],
    bend: still,
    core: [0, flame ? 2.2 : 2.6, 0],
    pick: (up) => (flame && up > -0.1 && rnd() < 0.75 ? { tile: 'bloom', p: from(red, rnd), k: 1.1 } : { tile: 'sprig', p: from(tones, rnd) }),
  })
  return s.build('leaf')
}

/* ------------------------------------------------------------------ arbustos, césped y flores */
/** Arbusto redondeado; `flowers` lo cubre de racimos teñidos por la instancia (trinitaria). */
export function bush(flowers: boolean): BufferGeometry {
  const s = new Shape()
  const rnd = random(flowers ? 61 : 60)
  const lumps: Lump[] = [
    { c: [0, 0.36, 0], r: 0.46, flat: 0.86 },
    { c: [0.36, 0.28, 0.1], r: 0.34, flat: 0.86 },
    { c: [-0.34, 0.27, -0.06], r: 0.34, flat: 0.86 },
    { c: [0.02, 0.26, 0.3], r: 0.3, flat: 0.86 },
  ]
  const inner = paint('#2f4724')
  for (const l of lumps) s.ball(l.r * 0.8, l.r * l.flat * 0.8, l.r * 0.8, l.c[0], l.c[1], l.c[2], inner, 7, 4, (y) => 0.8 + 0.3 * y, PLAIN)
  const tones = greens(['#7cb04a', '#6b9f42', '#8fbd58'])
  const petal = paint('#ffffff')
  foliage(s, lumps, rnd, {
    count: flowers ? 300 : 260,
    size: [0.2, 0.33],
    bend: (y) => 0.05 * y,
    core: [0, 0, 0],
    pick: (up) => (flowers && rnd() < (up > 0 ? 0.62 : 0.3) ? { tile: 'bloom', p: petal, k: 1.1, tint: 1 } : { tile: 'sprig', p: from(tones, rnd), tint: 0 }),
  })
  return s.build('leaf')
}

/** Mata de césped: 7 hojas curvas que se abren ~16 cm. La luz les llega como al suelo (normal hacia arriba). */
export function grassTuft(): BufferGeometry {
  const s = new Shape()
  const rnd = random(5)
  const base = new Color(LAWN)
  const tip = new Color('#b9d874')
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + rnd() * 0.7
    const h = 0.055 + rnd() * 0.045
    const r0 = 0.012 + rnd() * 0.04
    const reach = 0.025 + rnd() * 0.045
    const d: V3 = [Math.cos(a), 0, Math.sin(a)]
    const turn = a + 1.57 + (rnd() - 0.5) * 1.2
    const side: V3 = [Math.cos(turn), 0, Math.sin(turn)]
    const w = 0.0042 + rnd() * 0.0016
    const at = (t: number): V3 => [d[0] * (r0 + reach * t * t), -0.006 + h * (t - 0.18 * t * t), d[2] * (r0 + reach * t * t)]
    const n = unit([d[0] * 0.22, 1, d[2] * 0.22])
    const tone = 0.9 + rnd() * 0.2
    const row = (t: number, ww: number) => {
      s.wind = [0.045 * t * t, 0.003 * t, 1]
      const p = paint(base.clone().multiplyScalar(0.74).lerp(tip, Math.pow(t, 1.3) * 0.8))
      const c = at(t)
      return ww ? [s.v(add(c, side, -ww), n, p, tone), s.v(add(c, side, ww), n, p, tone)] : [s.v(c, n, p, tone)]
    }
    const r = [row(0, w), row(0.52, w * 0.85), row(1, 0)]
    s.quad(r[0][0], r[0][1], r[1][1], r[1][0])
    s.tri(r[1][0], r[1][1], r[2][0])
  }
  return s.build('plant')
}

/** Flor de jardín: tallo, dos hojas y una corola de seis pétalos que tiñe la instancia. Alto 1 → se escala. */
export function flower(): BufferGeometry {
  const s = new Shape()
  const green = paint('#6c9a3c')
  const petal = paint('#ffffff')
  const heart = paint('#f6c431')
  const heads: [V3, number][] = [[[0.02, 0.26, 0], 1], [[-0.075, 0.2, 0.04], 0.8], [[0.06, 0.18, 0.075], 0.75], [[-0.02, 0.155, -0.08], 0.7]]
  for (const [c, k] of heads) {
    const bend = (t: number) => 0.05 * t * t
    const pts: V3[] = [[c[0] * 0.15, -0.02, c[2] * 0.15], [c[0] * 0.5, c[1] * 0.55, c[2] * 0.5], c]
    s.tube(pts, 0.0032, 3, green, { cap: false, each: (i) => (s.wind = [bend(i / 2), 0, 0]) })
    s.wind = [bend(1), 0.002, 1]
    const mid = s.v(c, [0, 1, 0], petal, 0.72)
    const n = 6
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      const R = 0.046 * k
      const q = (da: number, r: number, y: number): V3 => [c[0] + Math.cos(a + da) * r, c[1] + y, c[2] + Math.sin(a + da) * r]
      const l = s.v(q(-0.42, R * 0.7, 0.008), [0, 1, 0], petal, 0.92)
      const r = s.v(q(0.42, R * 0.7, 0.008), [0, 1, 0], petal, 1)
      const t = s.v(q(0, R, 0.004), [0, 1, 0], petal, 1.05)
      s.tri(mid, l, r)
      s.tri(l, t, r)
    }
    s.wind = [bend(1), 0.002, 0]
    s.ball(0.011 * k, 0.008, 0.011 * k, c[0], c[1] + 0.006, c[2], heart, 5, 3)
  }
  // mata de hojas al pie
  for (let i = 0; i < 7; i++) {
    const a = i * 0.9 + 0.3
    const L = 0.07 + (i % 3) * 0.022
    const d: V3 = [Math.cos(a), 0, Math.sin(a)]
    const side: V3 = [-d[2], 0, d[0]]
    const n = unit([d[0] * 0.3, 1, d[2] * 0.3])
    s.wind = [0, 0, 0]
    const b = s.v([d[0] * 0.008, 0, d[2] * 0.008], n, green, 0.7)
    s.wind = [0.012, 0.002, 0]
    const m0 = s.v([d[0] * L * 0.5 - side[0] * 0.016, 0.045, d[2] * L * 0.5 - side[2] * 0.016], n, green, 0.95)
    const m1 = s.v([d[0] * L * 0.5 + side[0] * 0.016, 0.045, d[2] * L * 0.5 + side[2] * 0.016], n, green, 1.08)
    const t = s.v([d[0] * L, 0.04, d[2] * L], n, green, 1.2)
    s.tri(b, m0, m1)
    s.tri(m0, t, m1)
  }
  return s.build('plant')
}
