import type { BufferGeometry } from 'three'
import { fuse, rod, surface, tube } from './geo'
import { rng } from './kit'
import type { Vec3 } from './kit'

/** FOLLAJE (cm): hojas de lámina curva con nervio central, repartidas con el ángulo áureo y fundidas en tres tonos. */

const GOLDEN = Math.PI * (3 - Math.sqrt(5))

type LeafShape = 'round' | 'ellip' | 'blade'
const OUTLINE: Record<LeafShape, (t: number) => number> = {
  round: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 1.25)), 0.6),
  ellip: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.86)), 0.85),
  blade: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.6)), 0.7),
}
interface Leaf {
  at: Vec3
  /** Rumbo en planta y elevación inicial sobre el horizonte (radianes). */
  az: number
  pitch: number
  len: number
  wide: number
  /** Cuánto cae la punta (radianes) y cuánto se pliega por el nervio. */
  curl: number
  fold: number
  roll?: number
}

/** Acumula hojas y las convierte en una sola malla. */
class LeafMesh {
  pos: number[] = []
  idx: number[] = []
  add(l: Leaf, shape: LeafShape, m = 6, half = 2) {
    const base = this.pos.length / 3
    const [ca, sa] = [Math.cos(l.az), Math.sin(l.az)]
    const [cr, sr] = [Math.cos(l.roll ?? 0), Math.sin(l.roll ?? 0)]
    let [out, up] = [0, 0]
    for (let j = 0; j <= m; j++) {
      const t = j / m
      const phi = l.pitch - l.curl * t * t
      if (j) {
        out += (Math.cos(phi) * l.len) / m
        up += (Math.sin(phi) * l.len) / m
      }
      const hw = Math.max(0.03, OUTLINE[shape](Math.min(0.999, Math.max(0.001, t)))) * l.wide * 0.5
      for (let i = -half; i <= half; i++) {
        const s = i / half
        const across = s * hw
        // los dos lados suben desde el nervio y se vuelven a tumbar en el borde
        const lift = l.fold * hw * (Math.abs(s) - 0.45 * s * s)
        const [nx, ny] = [across * cr - lift * sr, across * sr + lift * cr]
        const o = out - Math.sin(phi) * ny
        this.pos.push(l.at[0] + ca * o - sa * nx, l.at[1] + up + Math.cos(phi) * ny, l.at[2] + sa * o + ca * nx)
      }
    }
    const w = half * 2 + 1
    for (let j = 0; j < m; j++)
      for (let i = 0; i < w - 1; i++) {
        const a = base + j * w + i
        this.idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1)
      }
  }
  build = () => surface(this.pos, this.idx, false)
}

export type PlantHabit = 'bushy' | 'ficus' | 'palm'
export interface Foliage {
  /** Tres tonos de hoja. */
  leaves: BufferGeometry[]
  stems: BufferGeometry
}

/** Follaje que nace en (0, y0, 0) y ocupa más o menos un radio R y una altura H (luego se ajusta a la caja). */
export function foliage(habit: PlantHabit, R: number, y0: number, H: number, density: number, seed: number): Foliage {
  const rnd = rng(seed)
  const tones = [new LeafMesh(), new LeafMesh(), new LeafMesh()]
  const stems: BufferGeometry[] = []
  const tone = (i: number) => tones[(i * 7 + Math.floor(rnd() * 2)) % 3]

  if (habit === 'bushy') {
    // mata baja: hojas gruesas y redondeadas sobre pecíolos cortos, más tumbadas cuanto más afuera
    const n = Math.round(80 * density)
    for (let i = 0; i < n; i++) {
      const f = (i + 0.5) / n
      const az = i * GOLDEN + (rnd() - 0.5) * 0.3
      const tilt = 0.08 + 1.5 * Math.pow(f, 0.7)
      const reach = 0.22 + 0.46 * Math.pow(rnd(), 0.6) // unas nacen dentro de la mata y otras asoman
      const at: Vec3 = [Math.cos(az) * Math.sin(tilt) * R * reach, y0 + Math.cos(tilt) * H * reach + H * 0.06, Math.sin(az) * Math.sin(tilt) * R * reach]
      const len = R * (0.5 + 0.16 * rnd()) * (0.85 + 0.25 * f)
      if (i % 3 === 0) stems.push(rod([at[0] * 0.3, y0 - 0.4, at[2] * 0.3], at, Math.max(0.1, R * 0.022), { seg: 5 }))
      tone(i).add({ at, az, pitch: 1.2 - tilt * 0.8, len, wide: len * 0.84, curl: 0.35 + 0.35 * rnd(), fold: 0.26, roll: (rnd() - 0.5) * 0.7 }, 'round')
    }
  } else if (habit === 'ficus') {
    const canes = R > 12 ? 4 : 3
    const per = Math.round((H > 90 ? 24 : 19) * density)
    for (let k = 0; k < canes; k++) {
      const dir = (k / canes) * Math.PI * 2 + 0.6
      const lean = R * (k === 0 ? 0.08 : 0.34 + 0.12 * rnd())
      const top = H * (k === 0 ? 0.92 : 0.58 + 0.24 * rnd())
      const cane = (t: number): Vec3 => {
        const s = lean * (0.12 + 0.88 * t * t)
        return [Math.cos(dir) * s + Math.sin(t * 5 + k) * R * 0.03, y0 + top * t, Math.sin(dir) * s + Math.cos(t * 4 + k) * R * 0.03]
      }
      stems.push(tube([0, 0.25, 0.5, 0.75, 1].map((t) => (t ? cane(t) : [cane(0)[0], y0 - 1, cane(0)[2]])), Math.max(0.25, R * 0.032), { seg: 12, sides: 6 }))
      for (let i = 0; i < per; i++) {
        const t = 0.2 + 0.8 * ((i + 0.5) / per)
        const len = Math.min(24, R * (0.72 - 0.26 * t + 0.1 * rnd()))
        tone(i + k).add({ at: cane(t), az: i * GOLDEN + k, pitch: 0.15 + 1.05 * t * t + 0.25 * rnd(), len, wide: len * 0.46, curl: 0.75 + 0.4 * rnd(), fold: 0.3, roll: (rnd() - 0.5) * 0.6 }, 'ellip')
      }
    }
  } else {
    // palma: hojas pinnadas que arquean desde la base, unas altas y otras abiertas
    const fronds = Math.round(11 * density)
    for (let k = 0; k < fronds; k++) {
      const az = k * GOLDEN
      const f = (k + 0.5) / fronds
      const top = H * (0.98 - 0.42 * f)
      const reach = R * (0.35 + 0.62 * f)
      const P = (t: number): Vec3 => {
        const o = reach * (0.1 * t + 0.9 * t * t * t)
        return [Math.cos(az) * (o + R * 0.05), y0 + top * (1.18 * t - 0.2 * t * t * t * t), Math.sin(az) * (o + R * 0.05)]
      }
      stems.push(tube([0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => (t ? P(t) : [P(0)[0], y0 - 1, P(0)[2]])), Math.max(0.2, R * 0.016), { seg: 14, sides: 5 }))
      const pairs = 15
      for (let i = 0; i < pairs; i++) {
        const t = 0.36 + (0.64 * i) / (pairs - 1)
        const [a, b] = [P(t), P(Math.min(1, t + 0.03))]
        const climb = Math.atan2(b[1] - a[1], Math.hypot(b[0] - a[0], b[2] - a[2]) + 0.01)
        const len = R * 0.82 * Math.sin(Math.PI * (0.18 + 0.72 * ((i + 0.5) / pairs)))
        for (const s of [-1, 1])
          tone(i + k).add({ at: a, az: az + s * (1.05 - 0.6 * (i / pairs)), pitch: climb * 0.5 + 0.1, len, wide: Math.max(0.6, len * 0.15), curl: 0.8 + 0.3 * rnd(), fold: 0.5 }, 'blade', 4, 1)
      }
    }
  }
  return { leaves: tones.map((t) => t.build()), stems: fuse(stems) }
}
