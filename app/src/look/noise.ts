/**
 * Ruido que encaja consigo mismo (se repite sin costuras) para las texturas procedurales.
 * Coordenadas en [0, 1): `px`/`py` = cuántas celdas caben en la textura (enteros), y por eso repite.
 */

export function random(seed: number): () => number {
  let a = seed | 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const mod = (n: number, m: number) => ((n % m) + m) % m

// tablas: las texturas evalúan el ruido decenas de millones de veces
const N = 256
const PERM = new Uint8Array(N * 2)
const VAL = new Float32Array(N)
const GX = new Float32Array(N)
const GY = new Float32Array(N)
{
  const rnd = random(20261227)
  for (let i = 0; i < N; i++) {
    PERM[i] = i
    VAL[i] = rnd()
    const a = rnd() * Math.PI * 2
    GX[i] = Math.cos(a)
    GY[i] = Math.sin(a)
  }
  for (let i = N - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    const t = PERM[i]
    PERM[i] = PERM[j]
    PERM[j] = t
  }
  PERM.copyWithin(N, 0, N)
}
const slot = (x: number, y: number, seed: number) => PERM[(PERM[(PERM[seed & 255] + x) & 255] + y) & 255]

/** Valor fijo 0..1 para una celda. */
export const hash2 = (x: number, y: number, seed: number): number => VAL[slot(x, y, seed)]

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)

/** Ruido de gradiente en −1..1, periódico cada (px, py) celdas. */
export function noise(u: number, v: number, px: number, py: number, seed: number): number {
  const x = u * px
  const y = v * py
  const xf = Math.floor(x)
  const yf = Math.floor(y)
  const fx = x - xf
  const fy = y - yf
  const x0 = mod(xf, px)
  const y0 = mod(yf, py)
  const x1 = x0 + 1 === px ? 0 : x0 + 1
  const y1 = y0 + 1 === py ? 0 : y0 + 1
  const a = slot(x0, y0, seed)
  const b = slot(x1, y0, seed)
  const c = slot(x0, y1, seed)
  const d = slot(x1, y1, seed)
  const sx = fade(fx)
  const n0 = (GX[a] * fx + GY[a] * fy) * (1 - sx) + (GX[b] * (fx - 1) + GY[b] * fy) * sx
  const n1 = (GX[c] * fx + GY[c] * (fy - 1)) * (1 - sx) + (GX[d] * (fx - 1) + GY[d] * (fy - 1)) * sx
  const sy = fade(fy)
  return (n0 * (1 - sy) + n1 * sy) * 1.5
}

/** Suma de octavas, aproximadamente −1..1. */
export function fbm(u: number, v: number, px: number, py: number, seed: number, octaves = 4, gain = 0.5): number {
  let a = 1
  let sum = 0
  let norm = 0
  for (let o = 0; o < octaves; o++) {
    sum += a * noise(u, v, px << o, py << o, seed + o * 17)
    norm += a
    a *= gain
  }
  return sum / norm
}

/** Celdas (Worley) periódicas: distancias a los dos puntos más cercanos y un valor propio de la celda. */
export function cells(u: number, v: number, px: number, py: number, seed: number): [f1: number, f2: number, id: number] {
  const x = u * px
  const y = v * py
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  let f1 = 9
  let f2 = 9
  let id = 0
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      const cx = mod(xi + i, px)
      const cy = mod(yi + j, py)
      const d = Math.hypot(xi + i + hash2(cx, cy, seed) - x, yi + j + hash2(cx, cy, seed + 7) - y)
      if (d < f1) {
        f2 = f1
        f1 = d
        id = hash2(cx, cy, seed + 13)
      } else if (d < f2) f2 = d
    }
  return [f1, f2, id]
}

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
