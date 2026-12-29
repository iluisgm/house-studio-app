import {
  Box3,
  BoxGeometry,
  BufferGeometry,
  CapsuleGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  Euler,
  ExtrudeGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  Matrix4,
  Quaternion,
  Shape,
  SRGBColorSpace,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { clamp } from '../core/units'
import type { Vec3 } from './kit'
import { roundedBox } from './shapes'

/**
 * TALLER DE GEOMETRÍA (cm) — piezas sueltas que cada mueble funde en unas pocas mallas.
 * Todas devuelven geometrías nuevas con posición + normal + índice: se pueden mover y fundir sin tocar las del kit.
 */

/* --------------------------------------------------------- fundir y mover */
/** Copia con sólo posición, normal e índice (así cualquier pieza se funde con cualquier otra). */
function bare(g: BufferGeometry): BufferGeometry {
  const o = new BufferGeometry()
  o.setAttribute('position', g.getAttribute('position').clone())
  o.setAttribute('normal', g.getAttribute('normal').clone())
  const n = g.getAttribute('position').count
  o.setIndex(g.index ? Array.from(g.index.array) : Array.from({ length: n }, (_, i) => i))
  return o
}
/** Funde varias piezas del mismo material en una malla. */
export function fuse(parts: BufferGeometry[]): BufferGeometry {
  if (!parts.length) {
    const e = new BufferGeometry()
    e.setAttribute('position', new Float32BufferAttribute([], 3))
    e.setAttribute('normal', new Float32BufferAttribute([], 3))
    return e
  }
  return parts.length === 1 ? bare(parts[0]) : mergeGeometries(parts.map(bare))
}
/** Copia girada (rot, radianes XYZ) y luego movida. */
export function move(g: BufferGeometry, at: Vec3, rot?: Vec3, scale?: Vec3): BufferGeometry {
  const m = new Matrix4().compose(
    new Vector3(...at),
    rot ? new Quaternion().setFromEuler(new Euler(...rot)) : new Quaternion(),
    scale ? new Vector3(...scale) : new Vector3(1, 1, 1),
  )
  return bare(g).applyMatrix4(m)
}
type Span = { x?: [number, number]; y?: [number, number]; z?: [number, number] }
/** Estira varias piezas a la vez para que JUNTAS ocupen exactamente los rangos dados (los ejes omitidos no cambian). */
export function fitAll<T extends BufferGeometry[]>(gs: T, to: Span): T {
  const b = new Box3()
  for (const g of gs) {
    g.computeBoundingBox()
    b.union(g.boundingBox!)
  }
  const s = new Vector3(1, 1, 1)
  const t = new Vector3()
  for (const k of ['x', 'y', 'z'] as const) {
    const r = to[k]
    if (!r) continue
    const len = b.max[k] - b.min[k]
    s[k] = len > 1e-6 ? Math.max(1e-4, r[1] - r[0]) / len : 1
    t[k] = r[0] - b.min[k] * s[k]
  }
  const m = new Matrix4().makeScale(s.x, s.y, s.z).setPosition(t)
  for (const g of gs) g.applyMatrix4(m)
  return gs
}
export const fitTo = (g: BufferGeometry, to: Span): BufferGeometry => fitAll([g], to)[0]
/** Aplana contra el piso lo que baje de y = 0 (pies de patas inclinadas). */
export function onFloor(g: BufferGeometry): BufferGeometry {
  const p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) p.setY(i, 0)
  return g
}
/**
 * Rehace las normales: suaves salvo en las aristas de más de `crease` radianes. Pesan según el área de cada
 * cara, así las caras grandes y planas quedan planas aunque terminen en un canto redondeado.
 */
export function smooth(g: BufferGeometry, crease = 0.7): BufferGeometry {
  const src = g.index ? g.toNonIndexed() : g
  const p = src.getAttribute('position')
  const n = p.count
  const cut = Math.cos(crease)
  const pos = new Float32Array(n * 3)
  let max = 1e-3
  for (let i = 0; i < n; i++) {
    pos[3 * i] = p.getX(i)
    pos[3 * i + 1] = p.getY(i)
    pos[3 * i + 2] = p.getZ(i)
    max = Math.max(max, Math.abs(pos[3 * i]), Math.abs(pos[3 * i + 1]), Math.abs(pos[3 * i + 2]))
  }
  const face = new Float64Array(n) // producto vectorial de cada triángulo (su largo es el doble del área)
  for (let t = 0; t + 2 < n; t += 3) {
    const k = 3 * t
    const [ux, uy, uz] = [pos[k + 3] - pos[k], pos[k + 4] - pos[k + 1], pos[k + 5] - pos[k + 2]]
    const [vx, vy, vz] = [pos[k + 6] - pos[k], pos[k + 7] - pos[k + 1], pos[k + 8] - pos[k + 2]]
    face[t] = uy * vz - uz * vy
    face[t + 1] = uz * vx - ux * vz
    face[t + 2] = ux * vy - uy * vx
  }
  // vértices en el mismo punto, encadenados
  const q = Math.min(2000, 60000 / max)
  const head = new Map<number, number>()
  const next = new Int32Array(n)
  const key = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const at = (j: number) => Math.round(pos[3 * i + j] * q) + 65536
    key[i] = (at(0) * 131072 + at(1)) * 131072 + at(2)
    next[i] = head.get(key[i]) ?? -1
    head.set(key[i], i)
  }
  const nor = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    const t = i - (i % 3)
    const [fx, fy, fz] = [face[t], face[t + 1], face[t + 2]]
    const fl = Math.hypot(fx, fy, fz)
    let [x, y, z] = [0, 0, 0]
    for (let j = head.get(key[i])!; j >= 0; j = next[j]) {
      const u = j - (j % 3)
      const [gx, gy, gz] = [face[u], face[u + 1], face[u + 2]]
      const gl = Math.hypot(gx, gy, gz)
      if (fl < 1e-12 || fx * gx + fy * gy + fz * gz >= cut * fl * gl) {
        x += gx
        y += gy
        z += gz
      }
    }
    const l = Math.hypot(x, y, z) || 1
    nor[3 * i] = x / l
    nor[3 * i + 1] = l === 1 && x === 0 && y === 0 && z === 0 ? 1 : y / l
    nor[3 * i + 2] = z / l
  }
  const out = new BufferGeometry()
  out.setAttribute('position', new Float32BufferAttribute(pos, 3))
  out.setAttribute('normal', new Float32BufferAttribute(nor, 3))
  return out
}
/** Superficie propia a partir de vértices e índices. `closed`: es un volumen, y se orienta hacia fuera sola. */
export function surface(pos: number[], idx: number[], closed: boolean): BufferGeometry {
  const raw = new BufferGeometry()
  raw.setAttribute('position', new Float32BufferAttribute(pos, 3))
  raw.setIndex(idx)
  const g = mergeVertices(raw, 1e-4)
  if (closed) {
    const p = g.getAttribute('position')
    const ix = g.index!
    const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()]
    let vol = 0
    for (let i = 0; i < ix.count; i += 3) {
      a.fromBufferAttribute(p, ix.getX(i))
      b.fromBufferAttribute(p, ix.getX(i + 1))
      c.fromBufferAttribute(p, ix.getX(i + 2))
      vol += a.dot(b.cross(c))
    }
    if (vol < 0)
      for (let i = 0; i < ix.count; i += 3) {
        const t = ix.getX(i)
        ix.setX(i, ix.getX(i + 2))
        ix.setX(i + 2, t)
      }
  }
  g.computeVertexNormals()
  return g
}

/* ----------------------------------------------------------------- piezas */
type R2 = [number, number]
/** Caja por rangos, con el canto matado (igual criterio que `Ex` del kit). */
export function box(x: R2, y: R2, z: R2, r?: number): BufferGeometry {
  const sx = Math.max(0.02, x[1] - x[0])
  const sy = Math.max(0.02, y[1] - y[0])
  const sz = Math.max(0.02, z[1] - z[0])
  const thin = Math.min(sx, sy, sz)
  const rad = Math.min(r ?? clamp(thin * 0.16, 0, 0.45), thin / 2 - 0.05)
  const g = rad > 0.08 ? roundedBox(sx, sy, sz, rad) : new BoxGeometry(sx, sy, sz)
  return move(g, [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2])
}
const UP = new Vector3(0, 1, 0)
/** Varilla (o cono) entre dos puntos; `round` remata las puntas en media esfera. */
export function rod(a: Vec3, b: Vec3, r: number, o: { rt?: number; seg?: number; round?: boolean } = {}): BufferGeometry {
  const from = new Vector3(...a)
  const dir = new Vector3(...b).sub(from)
  const len = Math.max(0.02, dir.length())
  const seg = o.seg ?? 12
  const g = o.round ? new CapsuleGeometry(r, Math.max(0.01, len - 2 * r), 4, seg) : new CylinderGeometry(o.rt ?? r, r, len, seg)
  g.applyQuaternion(new Quaternion().setFromUnitVectors(UP, dir.lengthSq() > 1e-9 ? dir.normalize() : UP))
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2)
  return g
}
/** Tubo que pasa por los puntos. */
export function tube(pts: Vec3[], r: number, o: { closed?: boolean; seg?: number; sides?: number } = {}): BufferGeometry {
  const path = new CatmullRomCurve3(pts.map((p) => new Vector3(...p)), !!o.closed, 'centripetal')
  return new TubeGeometry(path, o.seg ?? pts.length * 6, r, o.sides ?? 8, !!o.closed)
}
/** Tubo doblado: sigue la línea quebrada redondeando cada esquina con radio `bend` (los tramos quedan rectos). */
export function pipe(pts: Vec3[], r: number, bend: number, o: { closed?: boolean; sides?: number; arc?: number } = {}): BufferGeometry {
  const n = pts.length
  const V = pts.map((p) => new Vector3(...p))
  const cut = (i: number): [Vector3, Vector3] => {
    const p = V[i]
    if (!o.closed && (i === 0 || i === n - 1)) return [p, p]
    const da = V[(i + n - 1) % n].clone().sub(p)
    const db = V[(i + 1) % n].clone().sub(p)
    const k = Math.min(bend, da.length() * 0.49, db.length() * 0.49)
    return [p.clone().add(da.setLength(k)), p.clone().add(db.setLength(k))]
  }
  const arc = o.arc ?? 6
  const out: Vector3[] = []
  for (let i = 0; i < n; i++) {
    const [s, e] = cut(i)
    if (s === e) out.push(s.clone())
    // cónica de peso cos(45°): en una esquina recta es un cuarto de círculo
    else
      for (let j = 0; j <= arc; j++) {
        const t = j / arc
        const [q0, q1, q2] = [(1 - t) * (1 - t), 2 * t * (1 - t) * Math.SQRT1_2, t * t]
        out.push(new Vector3().addScaledVector(s, q0).addScaledVector(V[i], q1).addScaledVector(e, q2).divideScalar(q0 + q1 + q2))
      }
  }
  if (o.closed) out.push(out[0].clone())
  return sweep(out.filter((p, i) => !i || p.distanceToSquared(out[i - 1]) > 1e-6), r, o.sides ?? 10, !!o.closed)
}
/** Sección circular llevada por los puntos, con las uniones en inglete. */
function sweep(p: Vector3[], r: number, sides: number, closed: boolean): BufferGeometry {
  const pos: number[] = []
  const nor: number[] = []
  const idx: number[] = []
  const m = p.length
  const dir = (i: number) => p[Math.min(m - 1, i + 1)].clone().sub(p[Math.min(m - 2, i)]).normalize()
  const first = dir(0)
  let u = Math.abs(first.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0)
  let prev = closed ? dir(m - 2) : first
  for (let i = 0; i < m; i++) {
    const next = i < m - 1 ? dir(i) : closed ? first : prev
    const t = prev.clone().add(next).normalize()
    u = u.clone().addScaledVector(t, -u.dot(t)).normalize()
    const v = t.clone().cross(u)
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2
      const q = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a))
      nor.push(q.x, q.y, q.z)
      pos.push(p[i].x + q.x * r, p[i].y + q.y * r, p[i].z + q.z * r)
      if (i && k) {
        const b = i * (sides + 1) + k
        const c = b - sides - 1
        idx.push(c - 1, c, b - 1, c, b, b - 1)
      }
    }
    prev = next
  }
  if (!closed)
    for (const [i, s] of [[0, -1], [m - 1, 1]] as const) {
      const base = pos.length / 3
      const t = (i ? dir(m - 2) : first).clone().multiplyScalar(s)
      pos.push(p[i].x, p[i].y, p[i].z)
      nor.push(t.x, t.y, t.z)
      for (let k = 0; k <= sides; k++) {
        const j = (i * (sides + 1) + k) * 3
        pos.push(pos[j], pos[j + 1], pos[j + 2])
        nor.push(t.x, t.y, t.z)
        if (k) idx.push(...(s > 0 ? [base, base + k, base + k + 1] : [base, base + k + 1, base + k]))
      }
    }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3))
  g.setIndex(idx)
  return g
}
/** Aro horizontal (eje Y), elíptico si `rz` es distinto. */
export function hoop(at: Vec3, r: number, t: number, o: { rz?: number; seg?: number; sides?: number } = {}): BufferGeometry {
  return move(new TorusGeometry(r, t, o.sides ?? 8, o.seg ?? 40), at, [Math.PI / 2, 0, 0], [1, (o.rz ?? r) / r, 1])
}
/** Punto de perfil: [radio, altura, radio de redondeo de la esquina]. */
export type PP = [number, number, number?]
/** Redondea las esquinas de un perfil quebrado. */
export function fillet(pts: PP[], seg = 4): Vector2[] {
  const out: Vector2[] = []
  pts.forEach(([x, y, r], i) => {
    const p = new Vector2(x, y)
    const a = pts[i - 1]
    const b = pts[i + 1]
    if (!r || !a || !b) {
      out.push(p)
      return
    }
    const da = new Vector2(a[0] - x, a[1] - y)
    const db = new Vector2(b[0] - x, b[1] - y)
    const k = Math.min(r, da.length() * 0.48, db.length() * 0.48)
    const s = p.clone().add(da.setLength(k))
    const e = p.clone().add(db.setLength(k))
    for (let j = 0; j <= seg; j++) {
      const t = j / seg
      const u = 1 - t
      out.push(new Vector2(u * u * s.x + 2 * u * t * p.x + t * t * e.x, u * u * s.y + 2 * u * t * p.y + t * t * e.y))
    }
  })
  return out
}
/** Torneado alrededor de Y. El perfil va de abajo arriba por fuera (y baja por dentro si es hueco). `sz` lo hace elíptico. */
export function lathe(profile: PP[], o: { seg?: number; sz?: number; round?: number } = {}): BufferGeometry {
  const pts = fillet(profile, o.round ?? 4)
  for (const p of pts) p.x = Math.max(0, p.x)
  const g = new LatheGeometry(pts, o.seg ?? 40)
  return o.sz && o.sz !== 1 ? g.scale(1, 1, o.sz) : g
}
/** Contorno en XY extruido en Z (de z0 a z1), canto redondeado y normales suaves en las curvas. */
export function extrude(shape: Shape, z0: number, z1: number, bevel = 0, o: { curve?: number; crease?: number; steps?: number } = {}): BufferGeometry {
  const len = Math.max(0.05, z1 - z0)
  const b = Math.min(bevel, len / 2 - 0.02)
  const on = b > 0.02
  const g = new ExtrudeGeometry(shape, {
    depth: on ? len - 2 * b : len,
    bevelEnabled: on,
    bevelSize: b,
    bevelThickness: b,
    bevelOffset: -b,
    bevelSegments: b > 1.2 ? 4 : 2,
    curveSegments: o.curve ?? 12,
    steps: o.steps ?? 1,
  })
  g.translate(0, 0, on ? z0 + b : z0)
  return smooth(g, o.crease ?? 0.75)
}
/** Rectángulo de esquinas redondeadas, centrado. */
export function rrect(w: number, h: number, r: number, cx = 0, cy = 0): Shape {
  const [x, y] = [w / 2, h / 2]
  const k = clamp(r, 0.01, Math.min(x, y) * 0.999)
  const s = new Shape()
  s.moveTo(cx - x + k, cy - y)
  s.lineTo(cx + x - k, cy - y)
  s.absarc(cx + x - k, cy - y + k, k, -Math.PI / 2, 0, false)
  s.lineTo(cx + x, cy + y - k)
  s.absarc(cx + x - k, cy + y - k, k, 0, Math.PI / 2, false)
  s.lineTo(cx - x + k, cy + y)
  s.absarc(cx - x + k, cy + y - k, k, Math.PI / 2, Math.PI, false)
  s.lineTo(cx - x, cy - y + k)
  s.absarc(cx - x + k, cy - y + k, k, Math.PI, Math.PI * 1.5, false)
  return s
}
/** Contorno en planta (y del contorno = z) extruido hacia arriba, de y0 a y1. */
export function slab(shape: Shape, y0: number, y1: number, bevel = 0, curve = 16): BufferGeometry {
  return move(extrude(shape, -y1, -y0, bevel, { curve }), [0, 0, 0], [Math.PI / 2, 0, 0])
}

/** Sección horizontal: superelipse de semiejes a × b (`n` = 2 elipse, 5+ rectángulo redondeado); `bf` semieje del frente. */
export interface Ring {
  y: number
  a: number
  b: number
  bf?: number
  cx?: number
  cz?: number
  n?: number
  nf?: number
}
/** Intercala `n` secciones entre cada dos con una curva suave (Catmull-Rom centrípeta): la silueta queda continua. */
export function flow(rings: Ring[], n = 4): Ring[] {
  const v = rings.map((r) => [r.y, r.a, r.b, r.bf ?? r.b, r.cx ?? 0, r.cz ?? 0, r.n ?? 2, r.nf ?? r.n ?? 2])
  const gap = (a: number[], b: number[]) => Math.max(1e-3, Math.sqrt(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])))
  // la curva puede pasarse un poco: no se sale de las medidas de las secciones dadas
  const lim = v[0].map((_, k) => [Math.min(...v.map((q) => q[k])), Math.max(...v.map((q) => q[k]))])
  const out: Ring[] = []
  const put = (raw: number[]) => {
    const q = raw.map((x, k) => clamp(x, lim[k][0], lim[k][1]))
    out.push({ y: q[0], a: q[1], b: q[2], bf: q[3], cx: q[4], cz: q[5], n: q[6], nf: q[7] })
  }
  const mix = (a: number[], b: number[], t0: number, t1: number, t: number) => a.map((x, i) => (x * (t1 - t) + b[i] * (t - t0)) / (t1 - t0))
  for (let i = 0; i + 1 < v.length; i++) {
    const [p1, p2] = [v[i], v[i + 1]]
    const p0 = v[i - 1] ?? p1.map((x, k) => 2 * x - p2[k])
    const p3 = v[i + 2] ?? p2.map((x, k) => 2 * x - p1[k])
    const t1 = gap(p0, p1)
    const t2 = t1 + gap(p1, p2)
    const t3 = t2 + gap(p2, p3)
    put(p1)
    for (let j = 1; j < n; j++) {
      const t = t1 + ((t2 - t1) * j) / n
      const [a1, a2, a3] = [mix(p0, p1, 0, t1, t), mix(p1, p2, t1, t2, t), mix(p2, p3, t2, t3, t)]
      put(mix(mix(a1, a2, 0, t2, t), mix(a2, a3, t1, t3, t), t1, t2, t))
    }
  }
  put(v[v.length - 1])
  return out
}
/** Volumen liso que pasa por varias secciones horizontales. `caps`: tapa la primera y la última. */
export function loft(rings: Ring[], o: { count?: number; caps?: [boolean, boolean]; closed?: boolean } = {}): BufferGeometry {
  const N = o.count ?? 48
  const [ca, cb] = o.caps ?? [true, true]
  const pos: number[] = []
  const idx: number[] = []
  for (const r of rings)
    for (let i = 0; i < N; i++) {
      const t = (i / N) * Math.PI * 2
      const [c, s] = [Math.cos(t), Math.sin(t)]
      const n = s > 0 ? (r.nf ?? r.n ?? 2) : (r.n ?? 2)
      const k = Math.pow(Math.pow(Math.abs(c), n) + Math.pow(Math.abs(s), n), -1 / n)
      pos.push((r.cx ?? 0) + r.a * k * c, r.y, (r.cz ?? 0) + (s > 0 ? (r.bf ?? r.b) : r.b) * k * s)
    }
  for (let j = 0; j + 1 < rings.length; j++)
    for (let i = 0; i < N; i++) {
      const [a, b] = [j * N + i, j * N + ((i + 1) % N)]
      idx.push(a, a + N, b, b, a + N, b + N)
    }
  const cap = (j: number, up: boolean) => {
    const r = rings[j]
    const c = pos.length / 3
    pos.push(r.cx ?? 0, r.y, (r.cz ?? 0) + ((r.bf ?? r.b) - r.b) / 2)
    for (let i = 0; i < N; i++) {
      const [a, b] = [j * N + i, j * N + ((i + 1) % N)]
      if (up) idx.push(a, c, b)
      else idx.push(a, b, c)
    }
  }
  if (ca) cap(0, false)
  if (cb) cap(rings.length - 1, true)
  return surface(pos, idx, o.closed ?? true)
}

/**
 * Marco en inglete: `profile` = [hundimiento desde el borde exterior, z] de fuera a dentro. Devuelve los largueros
 * horizontales y los verticales por separado, para que la veta siga cada listón.
 */
export function miterFrame(w: number, h: number, profile: [number, number][], cy = 0): [BufferGeometry, BufferGeometry] {
  const make = (horizontal: boolean) => {
    const pos: number[] = []
    const idx: number[] = []
    const quad = (a: Vec3, b: Vec3, c: Vec3, d: Vec3) => {
      const k = pos.length / 3
      pos.push(...a, ...b, ...c, ...d)
      idx.push(k, k + 1, k + 2, k, k + 2, k + 3)
    }
    for (const s of [-1, 1])
      for (let i = 0; i + 1 < profile.length; i++) {
        const [i0, z0] = profile[i]
        const [i1, z1] = profile[i + 1]
        const [X0, X1, Y0, Y1] = [w / 2 - i0, w / 2 - i1, h / 2 - i0, h / 2 - i1]
        if (horizontal) quad([-s * X0, cy - s * Y0, z0], [s * X0, cy - s * Y0, z0], [s * X1, cy - s * Y1, z1], [-s * X1, cy - s * Y1, z1])
        else quad([s * X0, cy - s * Y0, z0], [s * X0, cy + s * Y0, z0], [s * X1, cy + s * Y1, z1], [s * X1, cy - s * Y1, z1])
      }
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(pos, 3))
    g.setIndex(idx)
    return smooth(g, 0.5)
  }
  return [make(true), make(false)]
}

/* ---------------------------------------------------------------- colores */
const hsl = { h: 0, s: 0, l: 0 }
/** Tono, saturación y luz del color tal como se ve (sRGB, no lineal). */
export const hslOf = (hex: string) => ({ ...new Color(hex).getHSL(hsl, SRGBColorSpace) })
/** Mismo color con `f` veces su luz (0.8 = un poco más oscuro). Al contrario que `shade`, no mata los colores oscuros. */
export function tint(hex: string, f: number): string {
  const c = new Color(hex)
  c.setRGB(Math.min(1, c.r * f), Math.min(1, c.g * f), Math.min(1, c.b * f))
  return '#' + c.getHexString()
}
/** Tapizados oscuros marrones o negros: se leen como cuero. */
export function isLeather(hex: string): boolean {
  const { h, s, l } = hslOf(hex)
  return l < 0.14 || (l < 0.36 && h > 0.01 && h < 0.13 && s > 0.08)
}
/** Grises neutros medios o claros: acero. */
export function isSteel(hex: string): boolean {
  const { s, l } = hslOf(hex)
  return s < 0.12 && l > 0.32 && l < 0.86
}
export function isTerracotta(hex: string): boolean {
  const { h, s, l } = hslOf(hex)
  return h > 0.015 && h < 0.085 && s > 0.26 && l > 0.26 && l < 0.68
}
