import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat } from 'three'
import { fbm, random } from '../../look/noise'

/**
 * Atlas de follaje dibujado aquí mismo (nada se descarga): 4 dibujos de 256 px en una textura de 512.
 * Son tonos casi neutros; el color lo pone cada tarjeta. Los niveles reducidos conservan la proporción de hoja
 * visible: sin eso, las copas se quedan calvas al alejarse.
 */
export type Tile = 'sprig' | 'bloom' | 'fern' | 'blade' | 'bark'

const N = 512
const T = 256
const pad = 3 / N

/** Caja [u0, v0, u1, v1] de cada dibujo. `bark` es opaca: troncos y rellenos. */
export const TILE: Record<Tile, [number, number, number, number]> = {
  sprig: [pad, pad, 0.5 - pad, 0.5 - pad],
  bloom: [0.5 + pad, pad, 1 - pad, 0.5 - pad],
  fern: [pad, 0.5 + pad, 0.5 - pad, 1 - pad],
  blade: [0.5 + pad, 0.5 + pad, 0.75 - pad, 1 - pad],
  bark: [0.77, 0.51, 0.99, 0.99],
}

type Rgb = [number, number, number]

export function leafAtlas(): DataTexture {
  const col = new Float32Array(N * N * 3).fill(0.66)
  const alpha = new Float32Array(N * N)
  const rnd = random(4242)

  const plot = (i: number, j: number, c: Rgb, a: number) => {
    const k = j * N + i
    for (let q = 0; q < 3; q++) col[k * 3 + q] += (c[q] - col[k * 3 + q]) * a
    alpha[k] = a + alpha[k] * (1 - a)
  }

  /** Hoja en px del dibujo: base (x, y), rumbo, largo, ancho. `belly` = dónde está lo más ancho (0–1). */
  const leaf = (tx: number, ty: number, x: number, y: number, dir: number, len: number, wide: number, c: Rgb, o: { belly?: number; vein?: number; round?: number } = {}) => {
    const { belly = 0.42, vein = 0.16, round = 0.75 } = o
    const cs = Math.cos(dir)
    const sn = Math.sin(dir)
    const r = len + wide
    const i0 = Math.max(1, Math.floor(x + Math.min(0, cs * len) - wide - 2))
    const i1 = Math.min(T - 2, Math.ceil(x + Math.max(0, cs * len) + wide + 2))
    const j0 = Math.max(1, Math.floor(y + Math.min(0, sn * len) - wide - 2))
    const j1 = Math.min(T - 2, Math.ceil(y + Math.max(0, sn * len) + wide + 2))
    if (r <= 0) return
    const pw = Math.log(0.5) / Math.log(belly)
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const dx = i - x
        const dy = j - y
        const s = (dx * cs + dy * sn) / len
        if (s <= 0 || s >= 1) continue
        const t = -dx * sn + dy * cs
        const w = (Math.pow(Math.sin(Math.PI * Math.pow(s, pw)), round) * wide) / 2
        const a = Math.min(1, Math.max(0, w - Math.abs(t) + 0.5))
        if (a <= 0) continue
        const e = Math.min(1, Math.abs(t) / Math.max(w, 0.5))
        // un lado en sombra, nervio claro y borde más oscuro: separa cada hoja de la de al lado
        let k = (t > 0 ? 1.05 : 0.86) * (1 - 0.34 * Math.pow(e, 3)) * (0.86 + 0.18 * s)
        k += vein * Math.exp(-((t / 0.9) ** 2))
        k += 0.05 * Math.sin(s * len * 0.55 - Math.abs(t) * 0.6)
        plot(tx + i, ty + j, [c[0] * k, c[1] * k, c[2] * k], a)
      }
  }
  const twig = (tx: number, ty: number, pts: [number, number][], w: number, c: Rgb) => {
    for (let q = 0; q + 1 < pts.length; q++) {
      const [x0, y0] = pts[q]
      const [x1, y1] = pts[q + 1]
      const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2)
      for (let s = 0; s <= n; s++) {
        const x = x0 + ((x1 - x0) * s) / n
        const y = y0 + ((y1 - y0) * s) / n
        for (let j = Math.floor(y - w); j <= y + w; j++)
          for (let i = Math.floor(x - w); i <= x + w; i++) {
            if (i < 1 || j < 1 || i > T - 2 || j > T - 2) continue
            const a = Math.min(1, Math.max(0, w / 2 + 0.5 - Math.hypot(i - x, j - y)))
            if (a > 0) plot(tx + i, ty + j, c, a)
          }
      }
    }
  }
  const grey = (k: number, warm = 0): Rgb => [k * (1 + warm), k, k * (1 - warm * 1.6)]

  // ---- ramillete de hoja ancha
  for (let ring = 0; ring < 3; ring++) {
    const n = [13, 10, 6][ring]
    for (let i = 0; i < n; i++) {
      const a = ((i + ring * 0.5 + (rnd() - 0.5) * 0.7) / n) * Math.PI * 2
      const from = [44, 20, 3][ring] + rnd() * 10
      leaf(0, 0, 128 + Math.cos(a) * from, 128 + Math.sin(a) * from, a + (rnd() - 0.5) * 0.7, 66 + rnd() * 18, 27 + rnd() * 9, grey(0.62 + ring * 0.1 + rnd() * 0.14, (rnd() - 0.4) * 0.12))
    }
  }

  // ---- racimo de flores: cinco pétalos redondos
  for (let i = 0; i < 26; i++) {
    const a = rnd() * Math.PI * 2
    const d = Math.sqrt(rnd()) * 92
    const x = 128 + Math.cos(a) * d
    const y = 128 + Math.sin(a) * d
    const turn = rnd() * 6
    const k = 0.72 + (i / 26) * 0.24
    for (let q = 0; q < 5; q++) leaf(T, 0, x, y, turn + (q / 5) * Math.PI * 2, 25 + rnd() * 5, 21, [k, k * (0.82 + rnd() * 0.16), k * 0.86], { belly: 0.62, vein: 0.02, round: 0.55 })
    leaf(T, 0, x - 4, y, 0, 9, 8, [1, 0.95, 0.55], { belly: 0.5, vein: 0 })
  }

  // ---- fronda de hojita menuda (flamboyán)
  for (let i = 0; i < 11; i++) {
    const a = ((i + (rnd() - 0.5) * 0.6) / 11) * Math.PI * 2
    const L = 104 + rnd() * 14
    const bend = (rnd() - 0.5) * 0.7
    const k = 0.62 + (i / 11) * 0.26
    let x = 128 + Math.cos(a) * 6
    let y = 128 + Math.sin(a) * 6
    const spine: [number, number][] = [[x, y]]
    const steps = 17
    for (let s = 1; s <= steps; s++) {
      const dir = a + bend * (s / steps)
      x += (Math.cos(dir) * L) / steps
      y += (Math.sin(dir) * L) / steps
      spine.push([x, y])
      const w = 23 * Math.pow(Math.sin(Math.PI * Math.min(0.97, 0.16 + (s / steps) * 0.8)), 0.8)
      for (const side of [1, -1]) leaf(0, T, x, y, dir + side * 1.12, w, 7.4, grey(k * (0.92 + rnd() * 0.18), 0.02), { belly: 0.55, vein: 0.05, round: 0.5 })
    }
    twig(0, T, spine, 1.5, grey(k * 0.8, 0.1))
  }

  // ---- foliolo de palma (vertical: v = 0 en la base)
  for (let j = 1; j < T - 1; j++)
    for (let i = 1; i < 127; i++) {
      const s = j / T
      const w = 58 * Math.min(1, Math.pow(s / 0.1, 0.5) * 0.55 + 0.45) * Math.pow(Math.max(0, 1 - Math.pow(s, 2.6)), 0.7)
      const t = i - 63.5
      const a = Math.min(1, Math.max(0, w - Math.abs(t) + 0.5))
      if (a <= 0) continue
      const k = (t > 0 ? 0.9 : 0.74) + 0.22 * Math.exp(-((t / 5) ** 2)) + 0.05 * Math.sin(t * 0.7) - 0.12 * Math.pow(Math.abs(t) / Math.max(w, 1), 4)
      plot(T + i, T + j, [k, k, k * 0.92], a)
    }

  // ---- corteza: opaca, con surcos verticales; también sirve de relleno liso
  for (let j = 0; j < T; j++)
    for (let i = 130; i < T; i++) {
      const u = (i - 130) / (T - 130)
      const v = j / T
      const w = u + fbm(u, v, 3, 2, 3, 3) * 0.09
      const ridge = 1 - Math.abs(fbm(w, v, 9, 3, 5, 3)) * 2.6
      const k = Math.max(0.36, Math.min(1, 0.7 + ridge * 0.24 + fbm(u, v, 22, 14, 7, 2) * 0.14))
      plot(T + i, T + j, [k, k * 0.98, k * 0.95], 1)
    }

  return pack(col, alpha)
}

/** Sube la textura con sus niveles reducidos, ajustando el alfa de cada dibujo para conservar su cobertura. */
function pack(col: Float32Array, alpha: Float32Array): DataTexture {
  const cut = 0.5
  const cover = (a: Float32Array, n: number, tx: number, ty: number, k: number) => {
    const h = n / 2
    let c = 0
    for (let j = 0; j < h; j++) for (let i = 0; i < h; i++) if (a[(ty * h + j) * n + tx * h + i] * k > cut) c++
    return c / (h * h)
  }
  const base = [0, 1].map((ty) => [0, 1].map((tx) => cover(alpha, N, tx, ty, 1)))
  const levels: { data: Uint8Array; width: number; height: number }[] = []
  let n = N
  for (;;) {
    const data = new Uint8Array(n * n * 4)
    const gain = [
      [1, 1],
      [1, 1],
    ]
    if (n < N && n >= 8)
      for (const ty of [0, 1])
        for (const tx of [0, 1]) {
          let lo = 0.5
          let hi = 4
          for (let q = 0; q < 9; q++) {
            const m = (lo + hi) / 2
            if (cover(alpha, n, tx, ty, m) < base[ty][tx]) lo = m
            else hi = m
          }
          gain[ty][tx] = (lo + hi) / 2
        }
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const k = j * n + i
        const g = gain[j * 2 < n ? 0 : 1][i * 2 < n ? 0 : 1]
        for (let q = 0; q < 3; q++) data[k * 4 + q] = Math.max(0, Math.min(255, Math.round(col[k * 3 + q] * 255)))
        data[k * 4 + 3] = Math.max(0, Math.min(255, Math.round(alpha[k] * g * 255)))
      }
    levels.push({ data, width: n, height: n })
    if (n === 1) break
    const h = n / 2
    const c2 = new Float32Array(h * h * 3)
    const a2 = new Float32Array(h * h)
    for (let j = 0; j < h; j++)
      for (let i = 0; i < h; i++) {
        let w = 0
        const o = j * h + i
        for (const [di, dj] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const k = (j * 2 + dj) * n + i * 2 + di
          const a = alpha[k] + 0.002
          w += a
          a2[o] += alpha[k] / 4
          for (let q = 0; q < 3; q++) c2[o * 3 + q] += col[k * 3 + q] * a
        }
        for (let q = 0; q < 3; q++) c2[o * 3 + q] /= w
      }
    col = c2
    alpha = a2
    n = h
  }
  const t = new DataTexture(levels[0].data, N, N, RGBAFormat)
  t.mipmaps = levels as unknown as typeof t.mipmaps
  t.generateMipmaps = false
  t.magFilter = LinearFilter
  t.minFilter = LinearMipmapLinearFilter
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}
