import { BufferGeometry, Float32BufferAttribute, LatheGeometry, Vector2, Vector3 } from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'

/**
 * FORMAS del kit, en cm y con los cantos matados: nada en una casa real tiene aristas perfectas, y es el brillo de
 * ese canto lo que hace creíble a un mueble. Geometrías cacheadas por medida; no hace falta UV (ver look/).
 */

const AXES = [
  [0, 1, 2],
  [1, 2, 0],
  [2, 0, 1],
] as const

/** Posiciones de la rejilla de una cara: arco de la esquina, plano (con `div` cortes) y arco. */
function stops(half: number, r: number, seg: number, div: number): { p: number; n: number }[] {
  const out: { p: number; n: number }[] = []
  const flat = half - r
  for (let i = 0; i <= seg; i++) out.push({ p: -flat, n: -Math.tan((Math.PI / 4) * (1 - i / seg)) })
  for (let i = 1; i < div; i++) out.push({ p: -flat + (2 * flat * i) / div, n: 0 })
  for (let i = 0; i <= seg; i++) out.push({ p: flat, n: Math.tan((Math.PI / 4) * (i / seg)) })
  return out
}

function boxGrid(size: [number, number, number], r: number, seg: number, div: [number, number, number]): BufferGeometry {
  const half = size.map((s) => s / 2)
  const pos: number[] = []
  const nor: number[] = []
  const idx: number[] = []
  const n = new Vector3()
  for (const [main, ua, va] of AXES)
    for (const side of [1, -1]) {
      const us = stops(half[ua], r, seg, div[ua])
      const vs = stops(half[va], r, seg, div[va])
      const base = pos.length / 3
      for (const v of vs)
        for (const u of us) {
          const c = [0, 0, 0]
          c[main] = side
          c[ua] = u.n
          c[va] = v.n
          n.fromArray(c).normalize()
          const q = [n.x * r, n.y * r, n.z * r]
          q[main] += side * (half[main] - r)
          q[ua] += u.p
          q[va] += v.p
          pos.push(...q)
          nor.push(n.x, n.y, n.z)
        }
      const w = us.length
      for (let j = 0; j + 1 < vs.length; j++)
        for (let i = 0; i + 1 < w; i++) {
          const a = base + j * w + i
          if (side > 0) idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w)
          else idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1)
        }
    }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3))
  g.setIndex(idx)
  return g
}

const cache = new Map<string, BufferGeometry>()
export function cached(key: string, make: () => BufferGeometry): BufferGeometry {
  let g = cache.get(key)
  if (g) return g
  if (cache.size > 3000) cache.clear()
  g = make()
  g.computeBoundingSphere()
  cache.set(key, g)
  return g
}
const k = (n: number) => n.toFixed(2)

/** Caja centrada en el origen con los cantos redondeados. */
export function roundedBox(w: number, h: number, d: number, r: number): BufferGeometry {
  const seg = r < 0.7 ? 1 : r < 2 ? 2 : r < 5 ? 4 : 6
  return cached(`b${k(w)}|${k(h)}|${k(d)}|${k(r)}`, () => boxGrid([w, h, d], r, seg, [1, 1, 1]))
}

/** Cilindro o cono truncado centrado, con el canto matado arriba y abajo. */
export function roundedCylinder(r: number, rt: number, h: number, seg: number, bevel: number): BufferGeometry {
  return cached(`c${k(r)}|${k(rt)}|${k(h)}|${seg}|${k(bevel)}`, () => {
    const b = Math.min(bevel, h / 2.01, r * 0.45, rt * 0.45)
    const e = b * 0.08 // anillo de apoyo: deja plana la tapa y recto el costado
    const pts: Vector2[] = [new Vector2(0, -h / 2), new Vector2(r - b - e, -h / 2)]
    for (let i = 0; i <= 3; i++) {
      const a = (i / 3) * (Math.PI / 2)
      pts.push(new Vector2(r - b + Math.sin(a) * b, -h / 2 + b - Math.cos(a) * b))
    }
    const lean = (rt - r) / h
    pts.push(new Vector2(r + lean * (b + e), -h / 2 + b + e), new Vector2(rt - lean * (b + e), h / 2 - b - e))
    for (let i = 3; i >= 0; i--) {
      const a = (i / 3) * (Math.PI / 2)
      pts.push(new Vector2(rt - b + Math.sin(a) * b, h / 2 - b + Math.cos(a) * b))
    }
    pts.push(new Vector2(rt - b - e, h / 2), new Vector2(0, h / 2))
    return new LatheGeometry(pts, seg)
  })
}

export interface SoftOptions {
  /** Radio de los cantos. */
  r: number
  /** Cortes por eje: más cortes = la deformación se ve más suave. */
  div?: [number, number, number]
  /** Mueve cada vértice (cm). Recibe la posición y su normal de partida; se modifica `p` en el sitio. */
  warp: (p: Vector3, n: Vector3) => void
}
/** Volumen blando: caja redondeada y subdividida que `warp` deforma. Las normales se recalculan. Sin caché: usar `cached`. */
export function softBox(w: number, h: number, d: number, { r, div = [10, 3, 10], warp }: SoftOptions): BufferGeometry {
  const rad = Math.min(r, w / 2 - 0.05, h / 2 - 0.05, d / 2 - 0.05)
  const raw = boxGrid([w, h, d], rad, 5, div)
  const p = raw.getAttribute('position')
  const n = raw.getAttribute('normal')
  const vp = new Vector3()
  const vn = new Vector3()
  for (let i = 0; i < p.count; i++) {
    warp(vp.fromBufferAttribute(p, i), vn.fromBufferAttribute(n, i))
    p.setXYZ(i, vp.x, vp.y, vp.z)
  }
  raw.deleteAttribute('normal') // para que los vértices del borde de dos caras se fundan en uno
  const g = mergeVertices(raw, 0.001)
  raw.dispose()
  g.computeVertexNormals()
  return g
}

/** Cojín: abombado en el centro de cada cara y con las esquinas algo recogidas. Nunca sale de w × h × d. */
export function cushion(w: number, h: number, d: number, o: { r?: number; puff?: number; pinch?: number; seed?: number } = {}): BufferGeometry {
  const { r = Math.min(w, h, d) * 0.36, puff = 0.16, pinch = 0.02, seed = 1 } = o
  return cached(`k${k(w)}|${k(h)}|${k(d)}|${k(r)}|${puff}|${pinch}|${seed}`, () => {
    const s = 1 - puff
    // el eje delgado es el que se abomba
    const thin = h <= w && h <= d ? 1 : d <= w ? 2 : 0
    const half = [w / 2, h / 2, d / 2]
    return softBox(w, h, d, {
      r: r * s,
      div: [thin === 0 ? 2 : 12, thin === 1 ? 2 : 12, thin === 2 ? 2 : 12],
      warp: (p) => {
        const q = [p.x, p.y, p.z]
        const [a, b] = [0, 1, 2].filter((i) => i !== thin)
        const ua = q[a] / half[a]
        const ub = q[b] / half[b]
        const dome = Math.max(0, 1 - ua * ua) * Math.max(0, 1 - ub * ub)
        const wave = 1 + 0.035 * Math.sin(ua * 5.1 + seed * 2.3) * Math.cos(ub * 4.3 + seed)
        q[thin] *= (s + puff * Math.pow(dome, 0.6)) * (thin >= 0 ? wave / 1.035 : 1)
        q[a] *= 1 - pinch * (1 - Math.abs(ub)) - pinch * 0.4
        q[b] *= 1 - pinch * (1 - Math.abs(ua)) - pinch * 0.4
        p.set(q[0], q[1], q[2])
      },
    })
  })
}
