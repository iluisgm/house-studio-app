import { Color, type BufferGeometry } from 'three'
import { hash2 } from '../../look/noise'
import { DRIVE_X, HOUSE_DOOR_X } from './layout'
import { mix, paint, shade, Shape, unit, vec, type Paint, type V3 } from './shape'

/**
 * Casas vecinas: 6 diseños caribeños, cada uno en una sola malla. Frente = +Z, suelo del jardín en y = 0. Metros.
 * Las paredes van en blanco y las tiñe la instancia, así el mismo diseño aparece en varios colores.
 */
const WALL = paint('#ffffff', { surf: 1, tint: 1, rough: 0.92 })
const TRIM = paint('#f8f4ea', { surf: 0.12, rough: 0.55 })
const PLINTH = paint('#b7ab9a', { surf: 0.9, rough: 0.95 })
const SLAB = paint('#cfc6b6', { surf: 0.6, rough: 0.9 })
const WOOD = paint('#8a5a38', { surf: 0.25, rough: 0.6 })
const IRON = paint('#2c3138', { rough: 0.5, metal: 0.4 })
const STEEL = paint('#c9ced3', { rough: 0.35, metal: 0.7 })
const GLASS = paint('#4d6a7a', { rough: 0.07, metal: 0.55 })
const CURTAIN = paint('#e6dccb', { rough: 0.35 })
const LAMP = paint('#ffe2ad', { rough: 0.4, glow: 0.9 })
const LEAF = paint('#5f9440', { surf: 1, rough: 0.8 })
const CLAY = paint('#b5623f', { surf: 0.8, rough: 0.85 })

const W = 9 // ancho y fondo de la planta
const D = 7
const HX = W / 2
const HZ = D / 2

/* ------------------------------------------------------------------ piezas */
class House extends Shape {
  private windows = 0

  /** Ventana en la cara z = 0 del marco actual, centrada en (x, y). */
  window(x: number, y: number, z: number, ry: number, w: number, h: number, o: { shutters?: Paint; sill?: boolean; grid?: [number, number]; frame?: Paint } = {}) {
    const id = 1 + this.windows++
    const { grid = [2, 2], frame = TRIM } = o
    this.at([x, y, z], ry, () => {
      const f = 0.085
      const lit = { glow: id }
      this.flat([-w / 2, -h / 2, 0.012], [w / 2, -h / 2, 0.012], [w / 2, h / 2, 0.012], [-w / 2, h / 2, 0.012], [0, 0, 1], { ...GLASS, ...lit })
      // cortinas plegadas a los lados, detrás del brillo del vidrio
      const cw = w * 0.27
      for (const side of [-1, 1])
        for (let i = 0; i < 5; i++) {
          const x0 = side * (w / 2 - (cw * i) / 5)
          const x1 = side * (w / 2 - (cw * (i + 1)) / 5)
          const n = unit([side * (i % 2 ? 0.5 : -0.5), 0, 1])
          this.flat([x0, -h / 2 + 0.05, 0.016], [x1, -h / 2 + 0.05, 0.016], [x1, h / 2, 0.016], [x0, h / 2, 0.016], n, { ...CURTAIN, ...lit }, i % 2 ? 0.95 : 0.7)
        }
      for (const s of [-1, 1]) {
        this.box(f, h + 2 * f, 0.09, s * (w / 2 + f / 2), 0, 0.04, frame, 0.014)
        this.box(w, f, 0.09, 0, s * (h / 2 + f / 2), 0.04, frame, 0.014)
      }
      for (let i = 1; i < grid[0]; i++) this.box(0.04, h, 0.035, -w / 2 + (w * i) / grid[0], 0, 0.03, frame, 0)
      for (let i = 1; i < grid[1]; i++) this.box(w, 0.035, 0.03, 0, -h / 2 + (h * i) / grid[1], 0.028, frame, 0)
      if (o.sill !== false) this.box(w + 0.36, 0.07, 0.2, 0, -h / 2 - f - 0.03, 0.09, TRIM, 0.018)
      if (o.shutters)
        for (const s of [-1, 1]) {
          const sw = w * 0.46
          this.at([s * (w / 2 + f + sw / 2 + 0.02), 0, 0.03], 0, () => {
            const p = o.shutters!
            for (const q of [-1, 1]) {
              this.box(0.06, h + 0.1, 0.05, q * (sw / 2 - 0.03), 0, 0, p, 0.008)
              this.box(sw - 0.1, 0.07, 0.05, 0, q * (h / 2 + 0.015), 0, p, 0)
            }
            const n = 9
            for (let i = 0; i < n; i++) {
              const yy = -h / 2 + 0.05 + ((h - 0.1) * i) / n
              const dy = (h - 0.1) / n
              this.flat([-sw / 2 + 0.05, yy, 0.02], [sw / 2 - 0.05, yy, 0.02], [sw / 2 - 0.05, yy + dy, -0.012], [-sw / 2 + 0.05, yy + dy, -0.012], unit([0, 0.35, 1]), p, 0.92)
            }
          })
        }
    })
  }

  /** Puerta con marco, cuatro paneles, tirador y luz al lado. `y` = piso. */
  door(x: number, y: number, z: number, p: Paint, o: { w?: number; h?: number; glass?: boolean } = {}) {
    const w = o.w ?? 0.98
    const h = o.h ?? 2.15
    this.at([x, y, z], 0, () => {
      for (const s of [-1, 1]) this.box(0.1, h + 0.1, 0.12, s * (w / 2 + 0.05), h / 2, 0.05, TRIM, 0.016)
      this.box(w + 0.2, 0.12, 0.13, 0, h + 0.05, 0.055, TRIM, 0.016)
      this.box(w + 0.3, 0.05, 0.17, 0, h + 0.135, 0.07, TRIM, 0.012)
      this.box(w, h, 0.05, 0, h / 2, 0.02, p, 0.006)
      const pane = o.glass ? { ...GLASS, glow: 1 + this.windows++ } : shade(p, 0.9)
      for (const sx of [-1, 1])
        for (const [cy, ph] of [[h * 0.26, h * 0.34], [h * 0.7, h * 0.42]] as const) {
          this.box(w * 0.36, ph, 0.03, sx * w * 0.225, cy, 0.05, shade(p, 1.06), 0.02)
          this.box(w * 0.26, ph - 0.12, 0.02, sx * w * 0.225, cy, 0.062, cy > h / 2 ? pane : shade(p, 0.94), 0.012)
        }
      this.box(0.035, 0.24, 0.02, w / 2 - 0.09, h * 0.47, 0.055, STEEL, 0.006)
      this.ball(0.03, 0.03, 0.03, w / 2 - 0.09, h * 0.49, 0.095, STEEL, 8, 5)
      this.sconce(w / 2 + 0.34, h * 0.86, 0)
    })
  }

  sconce(x: number, y: number, z: number) {
    this.box(0.08, 0.16, 0.03, x, y, z + 0.015, IRON, 0.006)
    this.lathe([[0.03, 0], [0.055, 0.03], [0.05, 0.16], [0, 0.17]], 8, x, y - 0.09, z + 0.1, LAMP)
    this.lathe([[0.075, 0], [0.02, 0.06], [0, 0.065]], 8, x, y + 0.075, z + 0.1, IRON)
  }

  /** Superficie de tejas curvas por hiladas. `o` = esquina del alero, `u` a lo largo, `up` ladera arriba. */
  tiles(o: V3, u: V3, up: V3, width: number, reach: (x: number) => number, top: number, p: Paint, metal = false) {
    let n = vec.cross(up, u)
    if (n[1] < 0) n = [-n[0], -n[1], -n[2]]
    const seg = metal ? 4 : 5
    const waves = Math.max(1, Math.round(width / (metal ? 0.24 : 0.33)))
    const cols = waves * seg
    const amp = metal ? 0.026 : 0.058
    const course = metal ? 1.6 : 0.47
    const drop = metal ? 0.008 : 0.028
    const rows = Math.ceil(top / course - 0.01)
    const at = (x: number, s: number, h: number): V3 => [o[0] + u[0] * x + up[0] * s + n[0] * h, o[1] + u[1] * x + up[1] * s + n[1] * h, o[2] + u[2] * x + up[2] * s + n[2] * h]
    const wave = Array.from({ length: seg }, (_, i) => {
      const a = (i / seg) * Math.PI * 2
      return { h: amp * Math.pow(0.5 + 0.5 * Math.cos(a), 0.8), slope: -Math.sin(a) * amp * Math.PI / (width / waves), shade: 0.62 + 0.42 * (0.5 + 0.5 * Math.cos(a)) }
    })
    const lip = unit([n[0] * 0.5 - up[0], n[1] * 0.5 - up[1], n[2] * 0.5 - up[2]])
    const row = (list: ((c: number, x: number, lim: number) => number)[]) =>
      list.map((fn) => Array.from({ length: cols + 1 }, (_, c) => fn(c, (c / cols) * width, reach((c / cols) * width))))
    for (let k = 0; k < rows; k++) {
      const tone = (c: number) => (metal ? 0.96 + 0.08 * hash2(Math.floor((c + 2) / (seg * 3)), 3, 5) : 0.78 + 0.4 * hash2(Math.floor((c + seg / 2) / seg), k, 9))
      const s0 = k * course
      const s1 = Math.min(top, s0 + course)
      const nrm = (w: { slope: number }) => unit([n[0] - u[0] * w.slope, n[1] - u[1] * w.slope, n[2] - u[2] * w.slope])
      const [a, b, r0, r1] = row([
        (c, x, lim) => this.v(at(x, Math.min(s0, lim), wave[c % seg].h + drop), nrm(wave[c % seg]), p, tone(c) * wave[c % seg].shade * 1.08),
        (c, x, lim) => this.v(at(x, Math.min(s1, lim), wave[c % seg].h), nrm(wave[c % seg]), p, tone(c) * wave[c % seg].shade * 0.86),
        (c, x, lim) => this.v(at(x, Math.min(s0, lim), wave[c % seg].h + drop), lip, p, tone(c) * 0.75),
        (c, x, lim) => this.v(at(x, Math.min(s0, lim), k ? wave[c % seg].h : -0.03), lip, p, 0.5),
      ])
      for (let c = 0; c < cols; c++) {
        this.quad(a[c], a[c + 1], b[c + 1], b[c])
        this.quad(r0[c], r0[c + 1], r1[c + 1], r1[c])
      }
    }
  }

  /** Cumbrera de tejas, solapadas de `a` a `b`. */
  ridge(a: V3, b: V3, r: number, p: Paint) {
    const L = Math.hypot(...vec.sub(b, a))
    const n = Math.max(1, Math.round(L / 0.42))
    const d = unit(vec.sub(b, a))
    const side = unit(vec.cross(d, [0, 1, 0]))
    const up = vec.cross(side, d)
    const seg = 6
    for (let i = 0; i < n; i++) {
      const tone = 0.82 + 0.34 * hash2(i, 7, 3)
      const ring = (t: number, rr: number, k: number, nn?: V3) =>
        Array.from({ length: seg + 1 }, (_, q) => {
          const g = mix(-0.25, Math.PI + 0.25, q / seg)
          const m: V3 = [side[0] * Math.cos(g) + up[0] * Math.sin(g), side[1] * Math.cos(g) + up[1] * Math.sin(g), side[2] * Math.cos(g) + up[2] * Math.sin(g)]
          const c: V3 = [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t]
          return this.v([c[0] + m[0] * rr, c[1] + m[1] * rr, c[2] + m[2] * rr], nn ?? m, p, k)
        })
      const t0 = (i / n) * L
      const t1 = ((i + 1) / n) * L + 0.03
      const x = ring(t0, r, tone * 1.05)
      const y = ring(t1, r * 0.84, tone * 0.9)
      const lip = ring(t0, r, tone * 0.6, [-d[0], -d[1], -d[2]])
      const low = ring(t0, r * 0.7, 0.4, [-d[0], -d[1], -d[2]])
      for (let q = 0; q < seg; q++) {
        this.quad(x[q], x[q + 1], y[q + 1], y[q])
        this.quad(lip[q], lip[q + 1], low[q + 1], low[q])
      }
    }
  }

  /** Techo a dos aguas con la cumbrera a lo largo de X. (x, z) = centro; `y` = alero. */
  gable(x: number, y: number, z: number, w: number, d: number, h: number, p: Paint, o: { ry?: number; metal?: boolean; wallW?: number; gutter?: boolean } = {}) {
    this.at([x, y, z], o.ry ?? 0, () => {
      const L = Math.hypot(h, d / 2)
      const up = (s: number): V3 => [0, h / L, (-s * d) / 2 / L]
      const ww = o.wallW ?? w - 0.9
      for (const s of [-1, 1]) {
        this.tiles([-w / 2, 0, (s * d) / 2], [1, 0, 0], up(s), w, () => L, L, p, o.metal)
        const n = unit([0, -d / 2, -s * h])
        this.flat([-w / 2, -0.05, (s * d) / 2], [w / 2, -0.05, (s * d) / 2], [w / 2, h - 0.05, 0], [-w / 2, h - 0.05, 0], n, TRIM, 0.8)
        // tabica del alero y canaleta
        this.box(w, 0.16, 0.04, 0, -0.06, s * (d / 2 - 0.02), TRIM, 0.008)
        if (o.gutter !== false) this.tube([[-w / 2, -0.03, s * (d / 2 + 0.06)], [w / 2, -0.05, s * (d / 2 + 0.06)]], 0.055, 6, shade(TRIM, 0.92))
        // hastial y tablas inclinadas del borde
        const wallH = h * (1 - 0.45 / (d / 2)) // el muro queda metido bajo el alero
        this.face([(s * ww) / 2, -0.02, d / 2 - 0.45], [(s * ww) / 2, -0.02, -d / 2 + 0.45], [(s * ww) / 2, wallH, 0], [s, 0, 0], WALL)
        for (const q of [-1, 1])
          this.at([s * (w / 2 - 0.02), h / 2 - 0.05, (q * d) / 4], [Math.atan2(q * h, d / 2), 0, 0], () => this.box(0.05, 0.17, L + 0.05, 0, 0, 0, TRIM, 0.008))
      }
      this.ridge([-w / 2 - 0.02, h + 0.02, 0], [w / 2 + 0.02, h + 0.02, 0], o.metal ? 0.09 : 0.13, o.metal ? shade(p, 0.9) : p)
    })
  }

  /** Techo a cuatro aguas; la cumbrera corre por el lado largo (X). */
  hip(y: number, w: number, d: number, h: number, p: Paint) {
    const half = d / 2
    const L = Math.hypot(h, half)
    const k = L / half
    const r = w / 2 - half
    for (const s of [-1, 1]) {
      this.tiles([-w / 2, y, s * half], [1, 0, 0], [0, h / L, (-s * half) / L], w, (x) => Math.min(L, Math.min(x, w - x) * k), L, p)
      this.tiles([(s * w) / 2, y, -half], [0, 0, 1], [(-s * half) / L, h / L, 0], d, (x) => Math.min(x, d - x) * k, L, p)
      for (const q of [-1, 1]) this.ridge([(s * w) / 2, y + 0.04, q * half], [s * r, y + h + 0.03, 0], 0.12, p)
      this.box(w, 0.16, 0.04, 0, y - 0.06, s * (half - 0.02), TRIM, 0.008)
      this.box(0.04, 0.16, d, s * (w / 2 - 0.02), y - 0.06, 0, TRIM, 0.008)
      this.tube([[-w / 2, y - 0.03, s * (half + 0.06)], [w / 2, y - 0.05, s * (half + 0.06)]], 0.055, 6, shade(TRIM, 0.92))
    }
    this.box(w - 0.08, 0.06, d - 0.08, 0, y - 0.09, 0, shade(TRIM, 0.85), 0)
    this.ridge([-r, y + h + 0.03, 0], [r, y + h + 0.03, 0], 0.13, p)
  }

  /** Columna con basa y capitel. */
  column(x: number, z: number, y0: number, y1: number, p = TRIM, r = 0.09) {
    const h = y1 - y0
    this.box(r * 3, 0.1, r * 3, x, y0 + 0.05, z, p, 0.015)
    this.lathe([[r * 1.35, 0.1], [r * 1.2, 0.17], [r, 0.2], [r * 0.86, h - 0.24], [r * 1.2, h - 0.17], [r * 1.35, h - 0.1]], 10, x, y0, z, p)
    this.box(r * 3, 0.1, r * 3, x, y1 - 0.05, z, p, 0.015)
  }

  /** Baranda entre dos puntos (a la misma altura). */
  rail(a: [number, number], b: [number, number], y: number, p = TRIM, h = 0.86, gap = 0.17) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1])
    const ry = Math.atan2(-(b[1] - a[1]), b[0] - a[0])
    this.at([(a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2], ry, () => {
      this.box(L, 0.055, 0.09, 0, h, 0, p, 0.014)
      this.box(L, 0.04, 0.05, 0, 0.1, 0, p, 0)
      const n = Math.max(2, Math.round(L / gap))
      for (let i = 0; i < n; i++) this.box(0.028, h - 0.12, 0.028, -L / 2 + (L * (i + 0.5)) / n, h / 2 + 0.05, 0, p, 0)
    })
  }

  /** Escalones que bajan hacia +Z desde el piso `y`. */
  steps(x: number, y: number, z: number, w: number) {
    const n = Math.max(1, Math.round(y / 0.15) - 1)
    for (let i = 0; i < n; i++) {
      const h = y - (y / (n + 1)) * (i + 1)
      this.box(w, h, 0.32, x, h / 2, z + 0.16 + i * 0.3, SLAB, 0.02)
    }
  }

  pot(x: number, z: number, y: number, s = 1, tall = false) {
    this.at([x, y, z], x * 3, () => {
      this.lathe([[0.11, 0], [0.17, 0.26], [0.19, 0.27], [0.19, 0.32], [0.16, 0.32], [0.155, 0.27], [0, 0.27]], 10, 0, 0, 0, CLAY)
      const n = tall ? 11 : 13
      for (let i = 0; i < n; i++) {
        // hojas anchas que se abren desde el centro
        const a = i * 2.4
        const len = (tall ? 0.62 : 0.36) * (0.8 + 0.3 * hash2(i, 2, 4))
        const out = tall ? 0.45 : 0.85
        const d: V3 = [Math.cos(a), 0, Math.sin(a)]
        const side: V3 = [-d[2], 0, d[0]]
        const w = tall ? 0.05 : 0.085
        const at = (t: number, q: number): V3 => [d[0] * len * out * t + side[0] * q, 0.28 + len * (t * 1.15 - t * t * 0.55), d[2] * len * out * t + side[2] * q]
        for (const flip of [1, -1]) {
          const nn = unit([-d[0] * 0.5 * flip, 1 * flip, -d[2] * 0.5 * flip])
          const k = flip > 0 ? 0.9 + 0.3 * hash2(i, 1, 1) : 0.6
          const b = this.v(at(0, 0), nn, LEAF, k * 0.7)
          const l = this.v(at(0.55, -w), nn, LEAF, k)
          const r = this.v(at(0.55, w), nn, LEAF, k * 1.1)
          const t = this.v(at(1, 0), nn, LEAF, k * 1.15)
          this.tri(b, l, r)
          this.tri(l, t, r)
        }
      }
    }, s)
  }

  /** Aire acondicionado en la cara +Z del marco. */
  ac(x: number, y: number, z: number, ry: number) {
    this.at([x, y, z], ry, () => {
      this.box(0.86, 0.58, 0.32, 0, 0, 0.24, paint('#e9e8e2', { rough: 0.5 }), 0.03)
      this.at([-0.12, 0, 0.4], [Math.PI / 2, 0, 0], () => {
        this.lathe([[0.23, 0], [0.23, 0.02], [0.19, 0.02], [0.19, 0.006], [0, 0.006]], 16, 0, 0, 0, paint('#50565c', { rough: 0.7 }))
        for (let i = 0; i < 3; i++) this.lathe([[0.05 + i * 0.05, 0.012], [0.05 + i * 0.05, 0.026], [0.062 + i * 0.05, 0.026], [0.062 + i * 0.05, 0.012]], 14, 0, 0, 0, paint('#d3d4d0', { rough: 0.5 }))
      })
      for (let i = 0; i < 6; i++) this.box(0.16, 0.012, 0.01, 0.29, -0.15 + i * 0.06, 0.402, paint('#8f9396'), 0)
      for (const s of [-1, 1]) this.box(0.04, 0.05, 0.36, s * 0.3, -0.31, 0.2, IRON, 0)
      this.tube([[0.36, -0.1, 0.1], [0.5, -0.12, 0.05], [0.5, -y + 0.1, 0.05]], 0.02, 5, TRIM)
    })
  }

  /** Tinaco con nervios y tapa. */
  tank(x: number, y: number, z: number, color: string) {
    const p = paint(color, { rough: 0.45 })
    this.box(1.15, 0.1, 1.15, x, y + 0.05, z, SLAB, 0.02)
    const prof: [number, number][] = [[0.48, 0]]
    for (let i = 0; i < 6; i++) prof.push([0.5, 0.04 + i * 0.16], [0.52, 0.09 + i * 0.16], [0.5, 0.14 + i * 0.16])
    prof.push([0.47, 1.02], [0.3, 1.16], [0.2, 1.19], [0.2, 1.24], [0, 1.25])
    this.lathe(prof, 18, x, y + 0.1, z, p)
    this.tube([[x + 0.45, y + 0.2, z], [x + 0.62, y + 0.2, z], [x + 0.62, y - 0.2, z]], 0.022, 5, STEEL)
  }

  downspout(x: number, z: number, y: number) {
    this.tube([[x, y - 0.06, z + Math.sign(z) * 0.42], [x, y - 0.28, z + Math.sign(z) * 0.05], [x, 0.2, z + Math.sign(z) * 0.05], [x, 0.08, z + Math.sign(z) * 0.2]], 0.038, 6, shade(TRIM, 0.92))
  }

  /** Cuerpo de la casa con zócalo. */
  body(h: number, w = W, d = D, x = 0, z = 0, y0 = 0) {
    this.box(w, h, d, x, y0 + h / 2, z, WALL, 0.05)
    if (!y0) this.box(w + 0.07, 0.42, d + 0.07, x, 0.17, z, PLINTH, 0.025)
  }

  sideAndBack(y: number, o: Parameters<House['window']>[6] = {}) {
    for (const s of [-1, 1]) {
      this.window(s * HX, y, 1.5, (s * Math.PI) / 2, 1.35, 1.15, o)
      this.window(s * HX, y, -1.7, (s * Math.PI) / 2, 1.05, 1.15, o)
    }
    this.window(-2.7, y, -HZ, Math.PI, 1.5, 1.15, o)
    this.window(0.3, y + 0.25, -HZ, Math.PI, 0.7, 0.6, o)
    this.window(2.8, y, -HZ, Math.PI, 1.5, 1.15, o)
  }
}

/* ------------------------------------------------------------------ diseños */
const FLOOR = 0.3

const DESIGNS: ((h: House) => void)[] = [
  // 0 · galería corrida con tejado a dos aguas
  (h) => {
    const roof = paint('#c0613c', { surf: 0.7, rough: 0.82 })
    const dx = HOUSE_DOOR_X[0]
    h.body(3.1)
    h.gable(0, 3.12, 0, W + 1.1, D + 1.1, 2.15, roof, { wallW: W - 0.02 })
    h.window(-3, 1.75, HZ, 0, 1.5, 1.25, { shutters: paint('#4f7f86', { rough: 0.6, surf: 0.1 }) })
    h.window(3, 1.75, HZ, 0, 1.35, 1.25)
    h.door(dx, FLOOR, HZ, WOOD)
    h.box(5.7, FLOOR, 1.95, 1.65, FLOOR / 2, HZ + 0.95, SLAB, 0.025)
    h.steps(dx, FLOOR, HZ + 1.9, 1.7)
    const cols = [-1.1, dx - 0.85, dx + 0.85, 2.95, 4.4]
    for (const x of cols) h.column(x, HZ + 1.75, FLOOR, 2.72)
    h.box(5.85, 0.16, 0.16, 1.65, 2.76, HZ + 1.75, TRIM, 0.015)
    h.rail([-1.1, HZ + 1.75], [dx - 0.85, HZ + 1.75], FLOOR)
    h.rail([dx + 0.85, HZ + 1.75], [2.95, HZ + 1.75], FLOOR)
    h.rail([2.95, HZ + 1.75], [4.4, HZ + 1.75], FLOOR)
    h.rail([4.4, HZ + 1.75], [4.4, HZ + 0.1], FLOOR)
    const L = Math.hypot(2.3, 0.55)
    h.tiles([-1.4, 2.84, HZ + 2.15], [1, 0, 0], [0, 0.55 / L, -2.3 / L], 6.1, () => L, L, roof)
    h.flat([-1.4, 2.8, HZ + 2.15], [4.7, 2.8, HZ + 2.15], [4.7, 3.3, HZ], [-1.4, 3.3, HZ], [0, -1, 0], TRIM, 0.82)
    h.box(6.1, 0.13, 0.04, 1.65, 2.8, HZ + 2.13, TRIM, 0.006)
    h.sideAndBack(1.75)
    h.downspout(-HX + 0.1, HZ, 3.1)
    h.downspout(HX - 0.1, -HZ, 3.1)
    h.pot(-0.75, HZ + 1.35, FLOOR)
    h.pot(3.9, HZ + 0.45, FLOOR, 1.15, true)
    h.ac(-HX, 2.35, 0, -Math.PI / 2)
    // mecedora
    h.at([2.3, FLOOR, HZ + 0.95], 0.3, () => {
      h.box(0.55, 0.05, 0.5, 0, 0.42, 0, WOOD, 0.012)
      h.at([0, 0.75, -0.24], [-0.22, 0, 0], () => h.box(0.55, 0.65, 0.04, 0, 0, 0, WOOD, 0.012))
      for (const s of [-1, 1]) {
        h.tube([[s * 0.27, 0.06, -0.42], [s * 0.27, 0.02, -0.15], [s * 0.27, 0.02, 0.15], [s * 0.27, 0.07, 0.42]], 0.022, 5, WOOD)
        for (const z of [-0.2, 0.2]) h.box(0.035, 0.42, 0.035, s * 0.27, 0.22, z, WOOD, 0)
        h.box(0.05, 0.03, 0.5, s * 0.29, 0.62, 0, WOOD, 0.008)
      }
    })
  },

  // 1 · cuatro aguas con pórtico y postigos
  (h) => {
    const roof = paint('#a8513a', { surf: 0.7, rough: 0.82 })
    const shut = paint('#f3efe4', { rough: 0.55, surf: 0.1 })
    const dx = HOUSE_DOOR_X[1]
    h.body(3.05)
    h.hip(3.1, W + 1.1, D + 1.1, 1.95, roof)
    h.window(-3, 1.7, HZ, 0, 1.15, 1.35, { shutters: shut, grid: [2, 3] })
    h.window(2.75, 1.7, HZ, 0, 1.15, 1.35, { shutters: shut, grid: [2, 3] })
    h.door(dx, FLOOR, HZ, paint('#c8553d', { rough: 0.45, surf: 0.1 }))
    h.box(2.9, FLOOR, 1.7, dx, FLOOR / 2, HZ + 0.84, SLAB, 0.025)
    h.steps(dx, FLOOR, HZ + 1.66, 1.6)
    for (const s of [-1, 1]) {
      h.column(dx + s * 1.2, HZ + 1.45, FLOOR, 2.7, TRIM, 0.11)
      h.rail([dx + s * 1.2, HZ + 0.1], [dx + s * 1.2, HZ + 1.35], FLOOR)
      h.pot(dx + s * 0.92, HZ + 1.15, FLOOR, 0.95)
    }
    h.box(2.75, 0.2, 0.18, dx, 2.78, HZ + 1.45, TRIM, 0.015)
    h.gable(dx, 2.92, HZ + 0.55, 2.6, 3.3, 0.95, roof, { ry: Math.PI / 2, wallW: 2.1, gutter: false })
    h.sideAndBack(1.7, { shutters: shut })
    h.ac(HX, 0.75, -0.2, Math.PI / 2)
    h.downspout(HX - 0.1, HZ, 3.1)
    h.tank(-3.4, 0, -HZ - 1.1, '#2b2e33')
  },

  // 2 · moderna de dos plantas con marquesina
  (h) => {
    const cap = paint('#e4ddcf', { surf: 0.4, rough: 0.8 })
    const dark = paint('#3a3f46', { rough: 0.5, metal: 0.2 })
    const wood = paint('#a06a3f', { surf: 0.25, rough: 0.55 })
    const dx = HOUSE_DOOR_X[2]
    h.body(3)
    h.box(W + 0.3, 0.22, D + 0.3, 0, 3.08, 0, cap, 0.02)
    h.body(2.75, 6.4, 6, -0.9, 0.35, 3.15)
    h.box(6.8, 0.2, 6.4, -0.9, 5.98, 0.35, cap, 0.02)
    for (const s of [-1, 1]) {
      h.box(6.8, 0.28, 0.14, -0.9, 6.2, 0.35 + s * 3.13, cap, 0.02)
      h.box(0.14, 0.28, 6.4, -0.9 + s * 3.33, 6.2, 0.35, cap, 0.02)
    }
    // volumen de madera alrededor de la puerta
    for (let i = 0; i < 13; i++) h.box(0.165, 2.62, 0.06, dx - 1.08 + i * 0.18, 1.62, HZ + 0.03, shade(wood, 0.88 + 0.22 * hash2(i, 1, 7)), 0.012)
    h.door(dx, 0.2, HZ + 0.05, paint('#2f3a44', { rough: 0.4 }), { glass: true, w: 1.05, h: 2.25 })
    h.box(3.1, 0.2, 1.5, dx, 0.1, HZ + 0.75, SLAB, 0.02)
    h.box(2.8, 0.14, 1.45, dx, 2.92, HZ + 0.72, cap, 0.02)
    h.window(2.4, 1.6, HZ, 0, 2.5, 1.7, { frame: dark, grid: [3, 1], sill: false })
    h.window(-3.6, 1.7, HZ, 0, 0.9, 1.9, { frame: dark, grid: [1, 2], sill: false })
    // balcón
    h.box(4, 0.16, 1.2, -1.2, 3.22, HZ + 0.4, cap, 0.02)
    h.window(-1.2, 4.42, 3.35, 0, 2.6, 2.1, { frame: dark, grid: [3, 1], sill: false })
    h.window(1.4, 4.7, 3.35, 0, 0.8, 1.2, { frame: dark, grid: [1, 2], sill: false })
    h.rail([-3.15, HZ + 0.95], [0.75, HZ + 0.95], 3.3, dark, 0.95, 0.12)
    for (const x of [-3.15, 0.75]) h.rail([x, HZ - 0.1], [x, HZ + 0.95], 3.3, dark, 0.95, 0.12)
    for (const s of [-1, 1]) h.window(-0.9 + s * 3.2, 4.6, 0.6, (s * Math.PI) / 2, 1.5, 1.2, { frame: dark, sill: false })
    h.window(-0.9, 4.6, -2.65, Math.PI, 2, 1.2, { frame: dark, sill: false })
    h.sideAndBack(1.7, { frame: dark })
    // marquesina
    h.box(3.5, 0.18, 5.6, DRIVE_X, 2.72, 1, cap, 0.02)
    for (const z of [-1.5, 3.5]) h.box(0.14, 2.65, 0.14, DRIVE_X + 1.5, 1.32, z, dark, 0.012)
    h.box(0.5, 0.03, 0.12, DRIVE_X, 2.615, 1, LAMP, 0)
    h.tank(2.9, 3.18, -2.3, '#3f74ad')
    h.ac(3.6, 3.75, -0.6, 0)
    h.pot(dx + 1.25, HZ + 1.1, 0.2, 1.3, true)
  },

  // 3 · ala frontal con piñón, y galería lateral
  (h) => {
    const roof = paint('#b9583a', { surf: 0.7, rough: 0.82 })
    const dx = HOUSE_DOOR_X[3]
    h.body(3.05)
    h.hip(3.1, W + 1, D + 1, 1.8, roof)
    h.body(3.05, 3.7, 2.4, -2.45, HZ + 0.6)
    h.gable(-2.45, 3.12, HZ - 0.4, 5.6, 4.7, 1.55, roof, { ry: Math.PI / 2, wallW: 4.7 })
    h.window(-2.45, 1.7, HZ + 1.8, 0, 1.9, 1.35, { grid: [3, 2] })
    h.at([-2.45, 3.95, HZ + 1.86], [Math.PI / 2, 0, 0], () => {
      h.lathe([[0.3, 0], [0.3, 0.06], [0.22, 0.06], [0.22, 0.02]], 16, 0, 0, 0, TRIM)
      h.lathe([[0.22, 0.02], [0, 0.02]], 16, 0, 0, 0, GLASS)
      h.box(0.44, 0.03, 0.035, 0, 0.03, 0, TRIM, 0)
      h.box(0.035, 0.03, 0.44, 0, 0.03, 0, TRIM, 0)
    })
    h.door(dx, FLOOR, HZ, paint('#3f6d7c', { rough: 0.45, surf: 0.1 }))
    h.window(3.35, 1.7, HZ, 0, 1.3, 1.25)
    h.box(5, FLOOR, 1.85, 1.95, FLOOR / 2, HZ + 0.9, SLAB, 0.025)
    h.steps(dx, FLOOR, HZ + 1.8, 1.7)
    for (const x of [dx - 0.9, dx + 0.9, 4.3]) h.column(x, HZ + 1.65, FLOOR, 2.75, TRIM, 0.1)
    h.rail([-0.55, HZ + 1.65], [dx - 0.9, HZ + 1.65], FLOOR)
    h.rail([dx + 0.9, HZ + 1.65], [4.3, HZ + 1.65], FLOOR)
    h.rail([4.3, HZ + 1.65], [4.3, HZ + 0.1], FLOOR)
    h.box(5.1, 0.16, 0.16, 1.95, 2.8, HZ + 1.65, TRIM, 0.015)
    const L = Math.hypot(2.1, 0.42)
    h.tiles([-0.6, 2.88, HZ + 2], [1, 0, 0], [0, 0.42 / L, -2.1 / L], 5.2, () => L, L, roof)
    h.flat([-0.6, 2.85, HZ + 2], [4.6, 2.85, HZ + 2], [4.6, 3.2, HZ], [-0.6, 3.2, HZ], [0, -1, 0], TRIM, 0.82)
    h.sideAndBack(1.7)
    h.pot(0.3, HZ + 1.2, FLOOR)
    h.pot(3.9, HZ + 0.4, FLOOR, 1.1, true)
    h.ac(HX, 2.3, 0, Math.PI / 2)
    h.downspout(HX - 0.1, -HZ, 3.1)
  },

  // 4 · casita de madera con porche y techo de zinc
  (h) => {
    const zinc = paint('#a9b4b8', { rough: 0.42, metal: 0.45, surf: 0.3 })
    const shut = paint('#e9b44c', { rough: 0.55, surf: 0.15 })
    const dx = HOUSE_DOOR_X[4]
    const f = 0.45
    h.box(W + 0.05, f, D + 0.05, 0, f / 2, 0, PLINTH, 0.02)
    h.box(W, 2.8, D, 0, f + 1.4, 0, WALL, 0.02)
    // tablas horizontales solapadas
    const n = 15
    for (let i = 0; i < n; i++) {
      const y0 = f + (2.8 * i) / n
      const y1 = f + (2.8 * (i + 1)) / n
      for (const s of [-1, 1]) {
        const a = 0.024
        h.flat([-HX - a, y0, s * (HZ + a)], [HX + a, y0, s * (HZ + a)], [HX + a, y1, s * (HZ + 0.005)], [-HX - a, y1, s * (HZ + 0.005)], unit([0, 0.12, s]), WALL, 0.94 + 0.08 * hash2(i, s + 2, 1))
        h.flat([-HX - a, y0, s * (HZ + a)], [HX + a, y0, s * (HZ + a)], [HX + a, y0, s * HZ], [-HX - a, y0, s * HZ], [0, -1, 0], WALL, 0.5)
        h.flat([s * (HX + a), y0, -HZ - a], [s * (HX + a), y0, HZ + a], [s * (HX + 0.005), y1, HZ + a], [s * (HX + 0.005), y1, -HZ - a], unit([s, 0.12, 0]), WALL, 0.94 + 0.08 * hash2(i, s + 5, 1))
        h.flat([s * (HX + a), y0, -HZ - a], [s * (HX + a), y0, HZ + a], [s * HX, y0, HZ + a], [s * HX, y0, -HZ - a], [0, -1, 0], WALL, 0.5)
      }
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) h.box(0.16, 2.8, 0.16, sx * HX, f + 1.4, sz * HZ, TRIM, 0.012)
    h.gable(0, 3.28, 0, D + 1.1, W + 1.2, 2.6, zinc, { ry: Math.PI / 2, metal: true, wallW: D - 0.02, gutter: false })
    h.window(0, 4.45, HZ, 0, 0.9, 1, { shutters: shut, sill: true })
    for (const s of [-1, 1]) h.window(s * 2.6, 1.95, HZ + 0.03, 0, 1.05, 1.5, { shutters: shut, grid: [2, 3] })
    h.door(dx, f, HZ + 0.03, shut, { w: 1.05, h: 2.2 })
    // porche de lado a lado
    h.box(W, f, 1.95, 0, f / 2, HZ + 0.97, SLAB, 0.02)
    for (let i = 0; i < 12; i++) h.box(W - 0.04, 0.03, 0.15, 0, f + 0.015, HZ + 0.1 + i * 0.158, shade(paint('#a98c6c', { surf: 0.3 }), 0.9 + 0.2 * hash2(i, 4, 4)), 0)
    h.steps(dx, f, HZ + 1.95, 1.7)
    const px = [-4.35, -2.6, -0.9, 0.9, 2.6, 4.35]
    for (const x of px) h.column(x, HZ + 1.75, f, 2.85, TRIM, 0.065)
    for (const [a, b] of [[0, 1], [1, 2], [3, 4], [4, 5]]) h.rail([px[a], HZ + 1.75], [px[b], HZ + 1.75], f, TRIM, 0.8)
    for (const s of [-1, 1]) h.rail([s * 4.35, HZ + 0.1], [s * 4.35, HZ + 1.75], f, TRIM, 0.8)
    // encaje de madera bajo el alero
    h.box(W, 0.1, 0.1, 0, 2.9, HZ + 1.75, TRIM, 0.01)
    for (let i = 0; i < 48; i++) {
      const x = -HX + 0.1 + (i * (W - 0.2)) / 47
      h.box(0.03, 0.2, 0.03, x, 2.74, HZ + 1.75, TRIM, 0)
      if (i % 2) h.ball(0.045, 0.045, 0.02, x, 2.62, HZ + 1.75, TRIM, 6, 4)
    }
    h.box(W, 0.035, 0.05, 0, 2.63, HZ + 1.75, TRIM, 0)
    const L = Math.hypot(2.3, 0.5)
    h.tiles([-HX - 0.25, 2.98, HZ + 2.15], [1, 0, 0], [0, 0.5 / L, -2.3 / L], W + 0.5, () => L, L, zinc, true)
    h.flat([-HX - 0.25, 2.95, HZ + 2.15], [HX + 0.25, 2.95, HZ + 2.15], [HX + 0.25, 3.42, HZ], [-HX - 0.25, 3.42, HZ], [0, -1, 0], TRIM, 0.82)
    h.sideAndBack(1.95, { shutters: shut })
    h.pot(-1.35, HZ + 1.35, f)
    h.pot(1.35, HZ + 1.35, f)
    h.pot(-3.9, HZ + 0.5, f, 1.1, true)
  },

  // 5 · una planta con celosía y pérgola
  (h) => {
    const cap = paint('#ece5d6', { surf: 0.4, rough: 0.8 })
    const accent = paint('#c26a3d', { surf: 0.9, rough: 0.9 })
    const wood = paint('#8f5e3a', { surf: 0.25, rough: 0.6 })
    const dx = HOUSE_DOOR_X[5]
    h.body(3.15)
    h.box(W + 0.7, 0.2, D + 0.7, 0, 3.2, 0, cap, 0.02)
    for (const s of [-1, 1]) {
      h.box(W + 0.1, 0.36, 0.14, 0, 3.46, s * (HZ - 0.02), cap, 0.02)
      h.box(0.14, 0.36, D + 0.1, s * (HX - 0.02), 3.46, 0, cap, 0.02)
    }
    // muro de acento con celosía de bloques calados
    h.box(3.4, 3.5, 0.3, -2.7, 1.75, HZ + 0.16, accent, 0.03)
    const cell = 0.34
    for (let i = 0; i < 7; i++)
      for (let j = 0; j < 5; j++) {
        const x = -2.7 + (i - 3) * cell
        const y = 0.95 + j * cell
        h.at([x, y, HZ + 0.3], 0, () => {
          h.flat([-cell / 2, -cell / 2, 0.012], [cell / 2, -cell / 2, 0.012], [cell / 2, cell / 2, 0.012], [-cell / 2, cell / 2, 0.012], [0, 0, 1], paint('#3a2f2a', { glow: 40 }))
          for (const s of [-1, 1]) {
            h.box(0.045, cell, 0.1, s * (cell / 2 - 0.02), 0, 0.05, cap, 0)
            h.box(cell, 0.045, 0.1, 0, s * (cell / 2 - 0.02), 0.05, cap, 0)
          }
          h.at([0, 0, 0.05], [0, 0, Math.PI / 4], () => {
            h.box(cell * 1.05, 0.035, 0.09, 0, 0, 0, cap, 0)
            h.box(0.035, cell * 1.05, 0.09, 0, 0, 0, cap, 0)
          })
        })
      }
    h.door(dx, 0.2, HZ, wood, { w: 1.05, h: 2.25 })
    h.box(3, 0.2, 1.9, dx + 0.1, 0.1, HZ + 0.95, SLAB, 0.02)
    h.box(3.2, 0.14, 1.9, dx + 0.1, 2.85, HZ + 0.95, cap, 0.02)
    h.box(0.12, 2.7, 0.12, dx + 1.5, 1.45, HZ + 1.75, wood, 0.012)
    h.window(3, 1.7, HZ, 0, 2.1, 1.4, { grid: [3, 1] })
    h.sideAndBack(1.75)
    // pérgola sobre la entrada de coches
    for (const x of [DRIVE_X - 1.4, DRIVE_X + 1.45]) for (const z of [-1.6, 3.3]) if (x > HX + 0.3) h.box(0.13, 2.6, 0.13, x, 1.3, z, wood, 0.012)
    for (const x of [DRIVE_X - 1.4, DRIVE_X + 1.45]) h.box(0.1, 0.2, 5.6, x, 2.65, 0.85, wood, 0.012)
    for (let i = 0; i < 13; i++) h.box(3.4, 0.14, 0.055, DRIVE_X, 2.8, -1.75 + i * 0.44, wood, 0.008)
    h.tank(-2.6, 3.3, -1.6, '#2b2e33')
    h.tank(-1.2, 3.3, -1.6, '#2b2e33')
    h.ac(1.8, 3.75, -1.2, 0)
    h.pot(dx + 1.05, HZ + 0.5, 0.2, 1.2, true)
    h.pot(dx - 0.95, HZ + 1.5, 0.2)
  },
]

export function houseGeometry(index: number): BufferGeometry {
  const h = new House()
  DESIGNS[index](h)
  return h.build('solid')
}

/* ------------------------------------------------------------------ farola */
/** Farola esbelta: base torneada, poste que se afina y brazo en curva. La luz cae hacia +Z. */
export const LAMP_REACH = 1.15
export function lampPost(): BufferGeometry {
  const s = new Shape()
  const metal = paint('#39434d', { rough: 0.45, metal: 0.35 })
  s.lathe([[0.17, -0.02], [0.17, 0.05], [0.12, 0.08], [0.1, 0.34], [0.115, 0.37], [0.075, 0.42], [0.06, 0.6]], 12, 0, 0, 0, metal)
  const path: V3[] = [[0, 0.55, 0], [0, 1.6, 0], [0, 2.8, 0], [0, 3.7, 0], [0, 4.2, 0.03], [0, 4.62, 0.16], [0, 4.88, 0.42], [0, 4.95, 0.74], [0, 4.93, LAMP_REACH - 0.18]]
  s.tube(path, (i) => mix(0.058, 0.03, i / 8), 10, metal)
  s.lathe([[0.075, 0], [0.085, 0.03], [0.075, 0.06]], 12, 0, 2.75, 0, metal)
  // cabeza plana y difusor
  s.ball(0.12, 0.055, 0.32, 0, 4.92, LAMP_REACH, metal, 14, 8)
  s.at([0, 4.885, LAMP_REACH + 0.02], [Math.PI, 0, 0], () => s.lathe([[0.1, 0], [0.085, 0.02], [0, 0.028]], 14, 0, 0, 0, paint(new Color('#fff0cf'), { rough: 0.3, glow: 1 - 1e-3 })), [1, 1, 2.4])
  return s.build('solid')
}
