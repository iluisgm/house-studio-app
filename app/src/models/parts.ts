import type { BufferGeometry } from 'three'
import { Float32BufferAttribute, BufferGeometry as Buffer, Matrix4 } from 'three'
import { clamp } from '../core/units'
import { box, fuse, lathe, loft, move, rod, smooth, tube } from './geo'
import { rng, shade } from './kit'
import type { Vec3 } from './kit'

/** PIEZAS COMUNES de los muebles de almacenaje y mesas (cm): patas, frentes, tiradores, libros y zapatos. */

type R2 = [number, number]

/* ------------------------------------------------------------------ patas */
export interface LegOptions {
  /** Radio (o semilado) arriba y abajo. */
  rt: number
  rb: number
  /** Cuánto se abre el pie hacia fuera (cm). */
  splay?: number
  square?: boolean
  y0?: number
}
/** Patas cónicas en cada punto (x, z del pie arriba), de `y0` a `y1`. Con `splay` se abren hacia su esquina. */
export function legs(points: [number, number][], y1: number, o: LegOptions): BufferGeometry {
  const y0 = o.y0 ?? 0
  const H = Math.max(0.1, y1 - y0)
  const e = Math.min(0.25, o.rb * 0.3, H * 0.2)
  const proto = o.square
    ? loft([[0, o.rb - e], [e, o.rb], [H * 0.97, o.rt], [H, o.rt]].map(([y, a]) => ({ y, a, b: a, n: 9 })), { count: 24 })
    : lathe([[0, 0], [o.rb, 0, e], [o.rt, H], [0, H]], { seg: 20, round: 2 })
  return fuse(
    points.map(([x, z]) => {
      const g = move(proto, [x, y0, z])
      if (!o.splay) return g
      // cizalla: el pie sale y la suela sigue plana
      const [kx, kz] = [(Math.sign(x) * o.splay) / H, (Math.sign(z) * o.splay) / H]
      return g.applyMatrix4(new Matrix4().set(1, -kx, 0, kx * y1, 0, 1, 0, 0, 0, -kz, 1, kz * y1, 0, 0, 0, 1))
    }),
  )
}
export const corners = (x: number, z: number): [number, number][] => [[-x, -z], [x, -z], [-x, z], [x, z]]

/* ---------------------------------------------------------------- frentes */
export interface Front {
  x: R2
  y: R2
}
/** Holgura entre frentes vecinos: por ahí se ve la sombra del interior. */
export const GAP = 0.3

/** Frentes de marco y tablero (shaker fino). `v`: largueros y tablero (veta vertical); `h`: travesaños (`mid` = altura 0–1 de uno intermedio). */
export function framed(list: Front[], z0: number, z1: number, stile = 5.5, mid = 0): { v: BufferGeometry; h: BufferGeometry } {
  const v: BufferGeometry[] = []
  const h: BufferGeometry[] = []
  const sink = Math.min(0.75, (z1 - z0) * 0.45)
  for (const { x, y } of list) {
    const [w, t] = [x[1] - x[0], y[1] - y[0]]
    const s = Math.min(stile, w * 0.2, t * 0.24)
    if (s < 1.2) {
      v.push(box(x, y, [z0, z1], 0.3))
      continue
    }
    v.push(box([x[0], x[0] + s], y, [z0, z1], 0.18), box([x[1] - s, x[1]], y, [z0, z1], 0.18))
    v.push(box([x[0] + s - 0.4, x[1] - s + 0.4], [y[0] + s - 0.4, y[1] - s + 0.4], [z0 + 0.1, z1 - sink], 0))
    h.push(box([x[0] + s, x[1] - s], [y[0], y[0] + s], [z0, z1], 0.18), box([x[0] + s, x[1] - s], [y[1] - s, y[1]], [z0, z1], 0.18))
    if (mid > 0) h.push(box([x[0] + s, x[1] - s], [y[0] + t * mid - s / 2, y[0] + t * mid + s / 2], [z0, z1], 0.18))
  }
  return { v: fuse(v), h: fuse(h) }
}
/** Frentes lisos de canto matado. */
export const flat = (list: Front[], z0: number, z1: number, r = 0.35): BufferGeometry => fuse(list.map(({ x, y }) => box(x, y, [z0, z1], Math.min(r, (z1 - z0) / 2.2))))

/** Rejilla de frentes con la holgura descontada. y crece hacia arriba. */
export function grid(x: R2, y: R2, cols: number, rows: number, gap = GAP): Front[] {
  const [cw, rh] = [(x[1] - x[0]) / cols, (y[1] - y[0]) / rows]
  const g = Math.min(gap, cw * 0.1, rh * 0.1) / 2
  const out: Front[] = []
  for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) out.push({ x: [x[0] + k * cw + g, x[0] + (k + 1) * cw - g], y: [y[0] + r * rh + g, y[0] + (r + 1) * rh - g] })
  return out
}

/* -------------------------------------------------------------- tiradores */
export interface Handle {
  x: number
  y: number
  len: number
  vertical?: boolean
}
/** Tiradores de barra cilíndrica con dos postes. Sobresalen `reach` cm del plano `zf`. */
export function bars(list: Handle[], zf: number, reach = 1.8, r = 0.5): BufferGeometry {
  return fuse(
    list.flatMap(({ x, y, len, vertical }) => {
      const z = zf + reach - r
      const half = Math.max(r * 1.5, len / 2)
      const at = (t: number, zz: number): Vec3 => (vertical ? [x, y + t, zz] : [x + t, y, zz])
      const k = Math.max(half * 0.5, half - Math.min(2.2, len * 0.16))
      return [rod(at(-half, z), at(half, z), r, { round: true, seg: 14 }), rod(at(-k, zf - 0.2), at(-k, z), r * 0.72, { seg: 10 }), rod(at(k, zf - 0.2), at(k, z), r * 0.72, { seg: 10 })]
    }),
  )
}
/** Pomos torneados que sobresalen `reach` cm del plano `zf`. */
export function knobs(list: [x: number, y: number][], zf: number, reach = 1.8, r = 1.25): BufferGeometry {
  const proto = move(lathe([[0, -0.2], [r * 0.62, -0.2], [r * 0.62, 0.12, 0.1], [r * 0.42, reach * 0.4, 0.4], [r, reach * 0.66, 0.4], [r * 0.9, reach, 0.35], [0, reach]], { seg: 24 }), [0, 0, 0], [Math.PI / 2, 0, 0])
  return fuse(list.map(([x, y]) => move(proto, [x, y, zf])))
}

/* ----------------------------------------------------------------- libros */
/**
 * Libro unidad (1 × 1 × 1, base en y = 0, lomo curvo hacia +z): tapas, hojas y tejuelos. `cut` es la misma tapa con
 * el hueco de los tejuelos, que ocupan su sitio: así no hay dos superficies casi en el mismo plano.
 */
let unit: { cover: BufferGeometry; cut: BufferGeometry; pages: BufferGeometry; label: BufferGeometry } | null = null
function unitBook() {
  if (unit) return unit
  const contour = (t: number, bulge: number): R2[] => {
    const out: R2[] = [[-0.5 + t, -0.5]]
    for (let i = 0; i <= 6; i++) {
      const a = Math.PI * (1 - i / 6)
      out.push([Math.cos(a) * (0.5 - t), 0.5 - bulge - t * 0.3 + bulge * Math.sin(a)])
    }
    out.push([0.5 - t, -0.5])
    return out
  }
  const strip = (pos: number[], idx: number[], a: R2[], ya: number, b: R2[], yb: number) => {
    const k = pos.length / 3
    a.forEach(([x, z], i) => pos.push(x, ya, z, b[i][0], yb, b[i][1]))
    for (let i = 0; i + 1 < a.length; i++) idx.push(k + 2 * i, k + 2 * i + 2, k + 2 * i + 1, k + 2 * i + 1, k + 2 * i + 2, k + 2 * i + 3)
  }
  const make = (fill: (pos: number[], idx: number[]) => void) => {
    const pos: number[] = []
    const idx: number[] = []
    fill(pos, idx)
    const g = new Buffer()
    g.setAttribute('position', new Float32BufferAttribute(pos, 3))
    g.setIndex(idx)
    return smooth(g, 0.75)
  }
  const [out, inn] = [contour(0, 0.06), contour(0.07, 0.05)]
  const bands: R2[] = [[0.12, 0.132], [0.66, 0.8], [0.86, 0.872]]
  const rim = (p: number[], i: number[]) => {
    strip(p, i, out, 1, inn, 1)
    strip(p, i, inn, 1, inn, 0.9)
  }
  unit = {
    cover: make((p, i) => {
      strip(p, i, out, 0, out, 1)
      rim(p, i)
    }),
    cut: make((p, i) => {
      const ys = [0, ...bands.flat(), 1]
      for (let j = 0; j + 1 < ys.length; j++) {
        if (j % 2 === 0) strip(p, i, out, ys[j], out, ys[j + 1])
        else for (const side of [out.slice(0, 2), out.slice(-2)]) strip(p, i, side, ys[j], side, ys[j + 1])
      }
      rim(p, i)
    }),
    // del bloque de hojas sólo se ven el corte de arriba y el del fondo
    pages: make((p, i) => {
      const cut: R2[] = [[-0.44, -0.48], [-0.44, 0.42], [0.44, 0.42], [0.44, -0.48]]
      for (const [x, z] of cut) p.push(x, 0.978, z)
      for (const [x, y] of [[-0.44, 0.01], [-0.44, 0.978], [0.44, 0.978], [0.44, 0.01]]) p.push(x, y, -0.48)
      i.push(0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7)
    }),
    label: make((p, i) => {
      const l = out.slice(1, -1)
      for (const [a, b] of bands) strip(p, i, l, a, l, b)
    }),
  }
  return unit
}

export interface ShelfRun {
  x: R2
  /** Tabla donde se apoyan. */
  y: number
  z: R2
  maxH: number
  seed: number
  /** Parte del ancho con libros (0–1). */
  fill: number
}
export interface Library {
  covers: { color: string; geometry: BufferGeometry }[]
  pages: BufferGeometry
  labels: BufferGeometry
  /** Jarrones y cuencos sueltos en los huecos libres. */
  deco: BufferGeometry | null
}
export const bookColors = (c: string, a: string) => [a, shade(a, 0.16), shade(c, 0.12), '#d8d0bf', '#5d7f8d', '#b05a4c', '#3f4a68', '#7c9a63']

/** Llena varias baldas con libros de pie, inclinados y tumbados, más algún objeto. Una malla por color de tapa. */
export function library(runs: ShelfRun[], colors: string[], deco = true): Library {
  const B = unitBook()
  const covers = colors.map(() => [] as BufferGeometry[])
  const pages: BufferGeometry[] = []
  const labels: BufferGeometry[] = []
  const objects: BufferGeometry[] = []
  runs.forEach(({ x: [x0, x1], y, z: [z0, z1], maxH, seed, fill }, row) => {
    const rnd = rng(seed * 7919 + 13)
    for (let i = 0; i < 4; i++) rnd()
    const depth = z1 - z0
    if (maxH < 7 || depth < 5 || x1 - x0 < 8) return
    const put = (at: Vec3, rot: Vec3, t: number, h: number, d: number) => {
      const s: Vec3 = [t, h, d]
      const color = Math.floor(rnd() * colors.length)
      const titled = rnd() < 0.6 && t > 2
      covers[color].push(move(titled ? B.cut : B.cover, at, rot, s))
      pages.push(move(B.pages, at, rot, s))
      if (titled) labels.push(move(B.label, at, rot, s))
    }
    const tall = Math.min(maxH, 31)
    const flip = row % 2 === 1 // las filas alternan el lado por el que empiezan
    const X = (u: number) => (flip ? x1 - u : x0 + u)
    const dir = flip ? -1 : 1
    const span = x1 - x0
    const end = span * fill
    let u = 0.3
    let last = 0
    while (u < end) {
      const t = 1.7 + rnd() * rnd() * 3.6
      if (u + t > span - 0.4) break
      const h = tall * (0.64 + 0.33 * rnd())
      const d = Math.min(depth - 0.6, depth * (0.6 + 0.22 * rnd()) + 1)
      put([X(u + t / 2), y, z1 - 0.7 - rnd() * 1.1 - d / 2], [0, 0, 0], t, h, d)
      last = h
      u += t + 0.06
    }
    // el último se recuesta sobre la fila
    if (last && span - u > 9) {
      const h = Math.min(last * 0.98, tall * 0.9)
      const lean = 0.16 + rnd() * 0.12
      const t = 2 + rnd() * 1.4
      const d = depth * 0.66
      const foot = u + h * Math.sin(lean) + 0.05
      if (foot + t < span - 0.5) {
        const a = dir * lean
        // gira alrededor de la esquina que toca la tabla
        put([X(foot) + (dir * t * Math.cos(lean)) / 2, y + (t * Math.sin(lean)) / 2, z1 - 1.2 - d / 2], [0, 0, a], t, h, d)
        u = foot + t + 0.6
      }
    }
    // en lo que queda: una pila tumbada o un objeto
    const free = span - u
    if (free > 24 && rnd() < 0.7) {
      const n = 2 + Math.floor(rnd() * 3)
      let yy = y
      const cx = X(span - Math.min(12.5, free / 2 + 0.5))
      for (let i = 0; i < n; i++) {
        const t = 2 + rnd() * 1.8
        const h = Math.min(free - 2, 21 - i * 1.4 - rnd() * 2)
        const d = Math.min(depth - 1, 15 - i * 0.8)
        if (yy + t > y + maxH) break
        put([cx + h / 2, yy + t / 2, z1 - 1.5 - d / 2], [0, 0, Math.PI / 2], t, h, d)
        yy += t + 0.04
      }
    } else if (deco && free > 11) {
      const r = Math.min(5.2, free * 0.3, depth * 0.3)
      const H = Math.min(maxH * 0.8, r * (2.2 + rnd() * 1.4))
      const vase = lathe([[0, 0], [r * 0.55, 0, 0.4], [r, H * 0.42, H * 0.3], [r * 0.36, H * 0.82, H * 0.14], [r * 0.52, H, 0.2], [r * 0.4, H, 0.2], [r * 0.24, H * 0.82]], { seg: 28, round: 6 })
      objects.push(move(vase, [X(span - free / 2), y, (z0 + z1) / 2 + 1]))
    }
  })
  return {
    covers: covers.flatMap((g, i) => (g.length ? [{ color: colors[i], geometry: fuse(g) }] : [])),
    pages: fuse(pages),
    labels: fuse(labels),
    deco: objects.length ? fuse(objects) : null,
  }
}

/* ---------------------------------------------------------------- zapatos */
let shoe: { sole: BufferGeometry; upper: BufferGeometry } | null = null
/** Zapatilla unidad de 27 cm: suela y empeine, base en y = 0, punta hacia +z. */
function unitShoe() {
  shoe ??= {
    sole: loft(
      [
        { y: 0, a: 4, b: 5.6, bf: 19.4, cz: -7, n: 2.3, nf: 2.5 },
        { y: 0.5, a: 4.5, b: 6.2, bf: 20.2, cz: -7, n: 2.3, nf: 2.5 },
        { y: 2, a: 4.6, b: 6.3, bf: 20.4, cz: -7, n: 2.3, nf: 2.5 },
        { y: 2.4, a: 4.3, b: 6, bf: 20, cz: -7, n: 2.3, nf: 2.5 },
      ],
      { count: 28 },
    ),
    upper: loft(
      [
        { y: 1.7, a: 4.3, b: 6.05, bf: 19.9, cz: -7, n: 2.3, nf: 2.5 },
        { y: 3.4, a: 4.35, b: 6.2, bf: 19.7, cz: -7, n: 2.3, nf: 2.5 },
        { y: 4.8, a: 4.05, b: 6.15, bf: 18.6, cz: -7, n: 2.2, nf: 2.45 },
        { y: 5.7, a: 3.6, b: 6, bf: 16, cz: -7, n: 2.2, nf: 2.3 },
        { y: 6.6, a: 3.2, b: 5.85, bf: 11.5, cz: -7, n: 2.2 },
        { y: 7.8, a: 3, b: 5.75, bf: 7.6, cz: -7, n: 2.2 },
        { y: 9.1, a: 3, b: 5.7, bf: 5.6, cz: -7, n: 2.2 },
        { y: 9.5, a: 2.75, b: 5.45, bf: 5.2, cz: -7, n: 2.2 },
        { y: 9, a: 2.45, b: 5.1, bf: 4.9, cz: -7, n: 2.2 },
        { y: 6.4, a: 2.3, b: 4.8, bf: 4.7, cz: -7, n: 2.2 },
      ],
      { count: 28 },
    ),
  }
  return shoe
}
export interface Shoe {
  x: number
  y: number
  z: number
  len: number
  high: number
  tone: number
}
/** Zapatos sueltos (centro en x, z): una malla de suelas y una por color de empeine. */
export function shoes(list: Shoe[], tones: number): { soles: BufferGeometry; uppers: (BufferGeometry | null)[] } {
  const S = unitShoe()
  const lots = Array.from({ length: tones }, () => [] as BufferGeometry[])
  const soles: BufferGeometry[] = []
  for (const s of list) {
    const k: Vec3 = [clamp(s.len / 27, 0.6, 1.1), s.high / 9.5, s.len / 27]
    soles.push(move(S.sole, [s.x, s.y, s.z], undefined, k))
    lots[s.tone % tones].push(move(S.upper, [s.x, s.y, s.z], undefined, k))
  }
  return { soles: fuse(soles), uppers: lots.map((l) => (l.length ? fuse(l) : null)) }
}

/* -------------------------------------------------------------- grifería */
/** Desagüe con rejilla. */
export const drain = (at: Vec3, r: number) => move(lathe([[0, 0], [r, 0], [r, 0.42, 0.1], [r * 0.72, 0.46, 0.05], [r * 0.6, 0.34], [0, 0.34]], { seg: 28 }), at)

/** Grifo de cuello de cisne en una pieza: base en `at`, sube hasta `top` y cae `drop` cm más adelante, a `reach`. */
export function gooseneck([x, y, z]: Vec3, top: number, reach: number, drop: number, r: number): BufferGeometry {
  const R = reach / 2
  const yc = Math.max(y + 0.5, top - r - R)
  const flat = Math.min(1, (top - r - y) / (R + 0.5)) // con poco alto, el arco se aplana
  const arc: Vec3[] = Array.from({ length: 9 }, (_, i) => {
    const t = Math.PI * (1 - i / 8)
    return [x, (flat < 1 ? y + (top - r - y) * Math.sin(t) : yc + R * Math.sin(t)), z + R + R * Math.cos(t)]
  })
  const end = arc[arc.length - 1]
  const pts: Vec3[] = [[x, y, z], ...(flat < 1 ? [] : [[x, (y + yc) / 2, z] as Vec3]), ...arc.slice(flat < 1 ? 1 : 0, -1), [x, Math.max(end[1], y + drop), end[2]]]
  return fuse([
    tube(pts, r, { seg: 48, sides: 14 }),
    move(lathe([[0, 0], [r * 1.9, 0], [r * 1.9, 0.5, 0.2], [r * 1.35, 0.9, 0.3], [r * 1.2, 2.2, 0.3], [0, 2.2]], { seg: 24 }), [x, y - 0.05, z]),
  ])
}
