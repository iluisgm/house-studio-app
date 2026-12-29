import { BufferGeometry, Color, Euler, Float32BufferAttribute, Matrix3, Matrix4, Quaternion, Uint32BufferAttribute, Vector3 } from 'three'

/** Constructor de geometría del vecindario: todo procedural, una sola malla por modelo. Metros. */

export type V3 = [number, number, number]

/** Acabado de una pieza. Viaja en los vértices, así un modelo entero se dibuja en una sola llamada. */
export interface Paint {
  c: Color
  rough: number
  metal: number
  /** Cuánto grano de superficie lleva (0 = liso). */
  surf: number
  /** Cuánto lo tiñe el color de la instancia (0–1). */
  tint: number
  /** Luz propia de noche: 0–1 = luz fija; ≥ 1 = número de ventana (cada una se enciende a su hora). */
  glow: number
}

export const paint = (c: string | Color, o: Partial<Omit<Paint, 'c'>> = {}): Paint => ({
  c: new Color(c),
  rough: 0.8,
  metal: 0,
  surf: 0,
  tint: 0,
  glow: 0,
  ...o,
})

export const shade = (p: Paint, k: number): Paint => ({ ...p, c: p.c.clone().multiplyScalar(k) })

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const mix3 = (a: V3, b: V3, t: number): V3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]
export const vec = { sub, cross, dot }

const tmpV = new Vector3()

export class Shape {
  /** Peso del viento de lo que se dibuje a continuación: [vaivén, aleteo, tinte de la instancia]. */
  wind: V3 = [0, 0, 0]
  private pos: number[] = []
  private nor: number[] = []
  private uv: number[] = []
  private col: number[] = []
  private mat: number[] = []
  private glow: number[] = []
  private sway: number[] = []
  private idx: number[] = []
  private m = new Matrix4()
  private nm = new Matrix3()

  get triangles() {
    return this.idx.length / 3
  }

  /** Dibuja dentro de un marco movido, girado y escalado. */
  at(pos: V3, rot: V3 | number, draw: () => void, scale: V3 | number = 1) {
    const before = this.m.clone()
    const e = typeof rot === 'number' ? new Euler(0, rot, 0) : new Euler(...rot)
    const s = typeof scale === 'number' ? new Vector3(scale, scale, scale) : new Vector3(...scale)
    this.m.multiply(new Matrix4().compose(new Vector3(...pos), new Quaternion().setFromEuler(e), s))
    this.nm.getNormalMatrix(this.m)
    draw()
    this.m.copy(before)
    this.nm.getNormalMatrix(this.m)
  }

  v(p: V3, n: V3, a: Paint, k = 1, u = 0, w = 0): number {
    tmpV.set(...p).applyMatrix4(this.m)
    this.pos.push(tmpV.x, tmpV.y, tmpV.z)
    tmpV.set(...n).applyMatrix3(this.nm).normalize()
    this.nor.push(tmpV.x, tmpV.y, tmpV.z)
    this.uv.push(u, w)
    this.col.push(a.c.r * k, a.c.g * k, a.c.b * k)
    this.mat.push(a.rough, a.metal, a.surf, a.tint)
    this.glow.push(a.glow)
    this.sway.push(...this.wind)
    return this.pos.length / 3 - 1
  }

  /** Triángulo que mira hacia donde apuntan sus normales; los degenerados se descartan. */
  tri(a: number, b: number, c: number) {
    const P = this.pos
    const N = this.nor
    const ux = P[b * 3] - P[a * 3]
    const uy = P[b * 3 + 1] - P[a * 3 + 1]
    const uz = P[b * 3 + 2] - P[a * 3 + 2]
    const vx = P[c * 3] - P[a * 3]
    const vy = P[c * 3 + 1] - P[a * 3 + 1]
    const vz = P[c * 3 + 2] - P[a * 3 + 2]
    const nx = uy * vz - uz * vy
    const ny = uz * vx - ux * vz
    const nz = ux * vy - uy * vx
    if (nx * nx + ny * ny + nz * nz < 1e-14) return
    const s =
      nx * (N[a * 3] + N[b * 3] + N[c * 3]) + ny * (N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1]) + nz * (N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2])
    if (s >= 0) this.idx.push(a, b, c)
    else this.idx.push(a, c, b)
  }

  quad(a: number, b: number, c: number, d: number) {
    this.tri(a, b, c)
    this.tri(a, c, d)
  }

  /** Cuadrilátero plano (a→b→c→d en orden) con la normal `n`. */
  flat(a: V3, b: V3, c: V3, d: V3, n: V3, p: Paint, k = 1) {
    this.quad(this.v(a, n, p, k), this.v(b, n, p, k), this.v(c, n, p, k), this.v(d, n, p, k))
  }

  face(a: V3, b: V3, c: V3, n: V3, p: Paint, k = 1) {
    this.tri(this.v(a, n, p, k), this.v(b, n, p, k), this.v(c, n, p, k))
  }

  /** Caja de cantos suavizados (44 triángulos); con `b = 0`, caja simple (12). Centrada en (x, y, z). */
  box(w: number, h: number, d: number, x: number, y: number, z: number, p: Paint, b = 0.012) {
    const H: V3 = [w / 2, h / 2, d / 2]
    const e = Math.min(b, w * 0.45, h * 0.45, d * 0.45)
    const id: number[] = []
    const at = (sx: number, sy: number, sz: number, axis: number) => id[((sx + 1) * 2 + (sy + 1) + (sz + 1) / 2) * 3 + axis]
    for (const sx of [-1, 1])
      for (const sy of [-1, 1])
        for (const sz of [-1, 1]) {
          const s = [sx, sy, sz]
          for (let axis = 0; axis < 3; axis++) {
            const q = [0, 1, 2].map((k) => s[k] * (H[k] - (k === axis ? 0 : e))) as V3
            const n: V3 = [0, 0, 0]
            n[axis] = s[axis]
            id[((sx + 1) * 2 + (sy + 1) + (sz + 1) / 2) * 3 + axis] = this.v([q[0] + x, q[1] + y, q[2] + z], n, p)
          }
        }
    for (const s of [-1, 1]) {
      this.quad(at(s, -1, -1, 0), at(s, 1, -1, 0), at(s, 1, 1, 0), at(s, -1, 1, 0))
      this.quad(at(-1, s, -1, 1), at(1, s, -1, 1), at(1, s, 1, 1), at(-1, s, 1, 1))
      this.quad(at(-1, -1, s, 2), at(1, -1, s, 2), at(1, 1, s, 2), at(-1, 1, s, 2))
    }
    if (e <= 0) return
    for (const s of [-1, 1])
      for (const t of [-1, 1]) {
        this.quad(at(s, t, -1, 0), at(s, t, 1, 0), at(s, t, 1, 1), at(s, t, -1, 1))
        this.quad(at(s, -1, t, 0), at(s, 1, t, 0), at(s, 1, t, 2), at(s, -1, t, 2))
        this.quad(at(-1, s, t, 1), at(1, s, t, 1), at(1, s, t, 2), at(-1, s, t, 2))
        for (const r of [-1, 1]) this.tri(at(s, t, r, 0), at(s, t, r, 1), at(s, t, r, 2))
      }
  }

  /** Cuerpo de revolución alrededor de Y: perfil [radio, altura] de abajo arriba. Los quiebros marcados quedan vivos. */
  lathe(profile: [number, number][], seg: number, x: number, y: number, z: number, p: Paint, k: (t: number) => number = () => 1) {
    const n = profile.length - 1
    const segN = profile.slice(0, n).map(([r, h], i) => {
      const dr = profile[i + 1][0] - r
      const dh = profile[i + 1][1] - h
      const l = Math.hypot(dr, dh) || 1
      return [dh / l, -dr / l] as const
    })
    for (let i = 0; i < n; i++) {
      const rings = [i, i + 1].map((j) => {
        const other = segN[j === i ? i - 1 : i + 1]
        const own = segN[i]
        const soft = other && other[0] * own[0] + other[1] * own[1] > 0.6
        const nr = soft ? own[0] + other[0] : own[0]
        const ny = soft ? own[1] + other[1] : own[1]
        const [r, h] = profile[j]
        return Array.from({ length: seg + 1 }, (_, q) => {
          const a = (q / seg) * Math.PI * 2
          const c = Math.cos(a)
          const s = Math.sin(a)
          return this.v([x + c * r, y + h, z + s * r], unit([c * nr, ny, s * nr]), p, k(j / n))
        })
      })
      for (let q = 0; q < seg; q++) this.quad(rings[0][q], rings[0][q + 1], rings[1][q + 1], rings[1][q])
    }
  }

  cyl(r0: number, r1: number, h: number, seg: number, x: number, y: number, z: number, p: Paint) {
    this.lathe([[r0, 0], [r1, h], [0, h]], seg, x, y, z, p)
  }

  ball(rx: number, ry: number, rz: number, x: number, y: number, z: number, p: Paint, seg = 10, rings = 7, k: (y: number) => number = () => 1, uv: [number, number] = [0, 0]) {
    const id: number[][] = []
    for (let j = 0; j <= rings; j++) {
      const b = (j / rings) * Math.PI - Math.PI / 2
      id.push(
        Array.from({ length: seg + 1 }, (_, i) => {
          const a = (i / seg) * Math.PI * 2
          const d: V3 = [Math.cos(b) * Math.cos(a), Math.sin(b), Math.cos(b) * Math.sin(a)]
          return this.v([x + d[0] * rx, y + d[1] * ry, z + d[2] * rz], unit([d[0] / rx, d[1] / ry, d[2] / rz]), p, k(d[1]), ...uv)
        }),
      )
    }
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) this.quad(id[j][i], id[j][i + 1], id[j + 1][i + 1], id[j + 1][i])
  }

  /** Tubo por una línea de puntos, sin torsión. `each` permite cambiar el viento por anillo. */
  tube(
    path: V3[],
    radius: number | ((i: number) => number),
    seg: number,
    p: Paint,
    o: { k?: (i: number) => number; each?: (i: number) => void; cap?: boolean; /** Coordenada de textura de cada anillo: (vuelta 0–1, anillo). */ map?: (a: number, i: number) => [number, number] } = {},
  ) {
    const rOf = typeof radius === 'number' ? () => radius : radius
    let side: V3 | null = null
    const rings = path.map((c, i) => {
      const t = unit(sub(path[Math.min(i + 1, path.length - 1)], path[Math.max(i - 1, 0)]))
      const ref: V3 = side ?? (Math.abs(t[0]) < 0.8 ? [1, 0, 0] : [0, 0, 1])
      const k = dot(ref, t)
      side = unit([ref[0] - t[0] * k, ref[1] - t[1] * k, ref[2] - t[2] * k])
      const up = cross(t, side)
      o.each?.(i)
      const r = rOf(i)
      const ring = Array.from({ length: seg + 1 }, (_, q) => {
        const a = (q / seg) * Math.PI * 2
        const c0 = Math.cos(a)
        const s0 = Math.sin(a)
        const n: V3 = [side![0] * c0 + up[0] * s0, side![1] * c0 + up[1] * s0, side![2] * c0 + up[2] * s0]
        return this.v([c[0] + n[0] * r, c[1] + n[1] * r, c[2] + n[2] * r], n, p, o.k?.(i) ?? 1, ...(o.map?.(q / seg, i) ?? [0, 0]))
      })
      return { ring, c, t }
    })
    for (let i = 0; i + 1 < rings.length; i++)
      for (let q = 0; q < seg; q++) this.quad(rings[i].ring[q], rings[i].ring[q + 1], rings[i + 1].ring[q + 1], rings[i + 1].ring[q])
    if (o.cap === false) return
    for (const end of [0, rings.length - 1]) {
      const { ring, c, t } = rings[end]
      const n: V3 = end ? t : [-t[0], -t[1], -t[2]]
      const mid = this.v(c, n, p, o.k?.(end) ?? 1, ...(o.map?.(0, end) ?? [0, 0]))
      for (let q = 0; q < seg; q++) this.tri(mid, ring[q], ring[q + 1])
    }
  }

  /**
   * Superficie por rejilla de puntos con normales suaves; el acabado va por CARA, así dos materiales se tocan con
   * borde nítido (vidrio y chapa). `out` = un punto interior desde el que la superficie mira hacia fuera.
   */
  patch(ni: number, nj: number, at: (i: number, j: number) => V3, finish: (i: number, j: number) => Paint | null, out: (p: V3) => V3) {
    const P: V3[][] = []
    for (let i = 0; i <= ni; i++) {
      P.push([])
      for (let j = 0; j <= nj; j++) P[i].push(at(i, j))
    }
    const N = P.map((row, i) =>
      row.map((p, j) => {
        const du = sub(P[Math.min(i + 1, ni)][j], P[Math.max(i - 1, 0)][j])
        const dv = sub(P[i][Math.min(j + 1, nj)], P[i][Math.max(j - 1, 0)])
        let n = cross(du, dv)
        const o = sub(p, out(p))
        if (Math.hypot(...n) < 1e-9) n = o
        return dot(n, o) < 0 ? unit([-n[0], -n[1], -n[2]]) : unit(n)
      }),
    )
    const cache = new Map<Paint, Int32Array>()
    const vert = (i: number, j: number, p: Paint) => {
      let ids = cache.get(p)
      if (!ids) cache.set(p, (ids = new Int32Array((ni + 1) * (nj + 1)).fill(-1)))
      const k = i * (nj + 1) + j
      if (ids[k] < 0) ids[k] = this.v(P[i][j], N[i][j], p)
      return ids[k]
    }
    for (let i = 0; i < ni; i++)
      for (let j = 0; j < nj; j++) {
        const p = finish(i, j)
        if (p) this.quad(vert(i, j, p), vert(i + 1, j, p), vert(i + 1, j + 1, p), vert(i, j + 1, p))
      }
  }

  /** `solid` = casas, coches y calle · `plant` = briznas y corteza · `leaf` = follaje con textura. */
  build(kind: 'solid' | 'plant' | 'leaf'): BufferGeometry {
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new Float32BufferAttribute(this.nor, 3))
    g.setAttribute('color', new Float32BufferAttribute(this.col, 3))
    if (kind === 'solid') {
      g.setAttribute('aMat', new Float32BufferAttribute(this.mat, 4))
      g.setAttribute('aGlow', new Float32BufferAttribute(this.glow, 1))
      g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2))
    } else {
      g.setAttribute('aWind', new Float32BufferAttribute(this.sway, 3))
      if (kind === 'leaf') g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2))
    }
    g.setIndex(new Uint32BufferAttribute(this.idx, 1))
    g.computeBoundingBox()
    g.computeBoundingSphere()
    return g
  }
}
