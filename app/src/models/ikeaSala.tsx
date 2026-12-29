import { useMemo } from 'react'
import { CatmullRomCurve3, Shape, Vector3, type BufferGeometry } from 'three'
import { clamp } from '../core/units'
import { box, extrude, fitTo, fuse, hoop, lathe, move, pipe, rod, rrect, slab, tint } from './geo'
import { Cy, Geo, Glow, isWoodColor, pInt } from './kit'
import type { MP, Vec3 } from './kit'

/** Más productos de IKEA con forma propia (ver ikea.tsx): asientos, mesa auxiliar, lámpara y muebles sueltos. */
const O: Vec3 = [0, 0, 0]
type R2 = [number, number]
type ZY = [z: number, y: number]

/**
 * Lámina curvada: sigue la curva `path` del perfil (z, y) con grosor `t` (fijo o según el avance 0..1) y ocupa `x` a lo
 * ancho. `off` la separa de la curva hacia su izquierda (arriba si la curva va hacia atrás).
 */
function band(path: ZY[], x: R2, t: number | ((s: number) => number), o: { off?: number; bevel?: number; n?: number } = {}): BufferGeometry {
  const n = o.n ?? 40
  const curve = new CatmullRomCurve3(path.map(([z, y]) => new Vector3(z, y, 0)), false, 'centripetal')
  const [up, down]: [ZY[], ZY[]] = [[], []]
  for (let i = 0; i <= n; i++) {
    const p = curve.getPointAt(i / n)
    const q = curve.getTangentAt(i / n)
    const [nx, ny] = [q.y, -q.x] // a la derecha del avance: yendo hacia atrás, arriba
    const half = (typeof t === 'number' ? t : t(i / n)) / 2
    const off = o.off ?? 0
    up.push([p.x + nx * (off + half), p.y + ny * (off + half)])
    down.push([p.x + nx * (off - half), p.y + ny * (off - half)])
  }
  const s = new Shape()
  ;[...up, ...down.reverse()].forEach(([z, y], i) => (i ? s.lineTo(z, y) : s.moveTo(z, y)))
  s.closePath()
  return move(extrude(s, -x[1], -x[0], o.bevel ?? 0.3, { crease: 0.6 }), O, [0, -Math.PI / 2, 0])
}

/* --------------------------------------------------------------- POÄNG */
/** Butaca de láminas curvadas (`armchair`, style 'bentwood'), tipo POÄNG; `rocker: true` = mecedora. Cojín en `c`, madera en `a`. */
export function BentwoodChair({ w, d, h, c, a, params }: MP) {
  const rocker = params?.rocker === true
  const g = useMemo(() => {
    const [kz, ky, X] = [d / 94, h / 95, w / 2]
    const at = (p: ZY[]): ZY[] => p.map(([z, y]) => [z * kz, y * ky])
    const arm = Math.min(5.6, w * 0.085)
    const wood: BufferGeometry[] = []
    for (const s of [-1, 1]) {
      const x: R2 = s < 0 ? [-X, -X + arm] : [X - arm, X]
      // brazo que dobla al frente y baja como pata
      wood.push(band(at(rocker ? [[-33, 57], [-16, 58.5], [6, 58], [24, 55.5], [33, 49], [33.5, 40], [29, 24], [23.5, 9], [16, 3.6]] : [[-33, 57], [-16, 58.5], [6, 58], [26, 55.5], [36, 49], [37, 40], [35, 22], [33, 7], [26, 1.6], [0, 1.2], [-40, 1.2]]), x, 2.3))
      if (rocker) wood.push(band(at([[33, 8], [20, 3.4], [4, 1.5], [-14, 2.2], [-31, 6], [-45.5, 12.5]]), x, 2.3))
      wood.push(band(at([[-20, 57], [-24, 40], [-26, 20], [-27, rocker ? 5.4 : 2]]), x, 2.1))
    }
    const seat = at([[33, 40.5], [22, 40.5], [6, 36], [-9, 34.5], [-17.5, 40], [-24, 55], [-31, 73], [-37, 89]])
    const half = X - arm - 0.6
    for (const s of [-1, 1]) wood.push(band(seat, s < 0 ? [-half, -half + 4.5] : [half - 4.5, half], 2, { off: -5.6 }))
    for (const [z, y] of at([[24, 33.5], [-15, 30], [-38, 78]])) wood.push(box([-X + 1, X - 1], [y - 1.6, y + 1.6], [z - 1, z + 1], 0.4))
    // cojín con canales y almohadilla de cabeza
    const puff = (s: number) => 8.2 - 2.4 * Math.abs(Math.cos(s * Math.PI * 7)) ** 7
    const cushion = band(seat, [-half, half], puff, { bevel: 2, n: 84 })
    const head = band(at([[-31.5, 74], [-34, 81], [-36.8, 88.5]]), [-half + 1.5, half - 1.5], (s) => 4 + 4.6 * Math.sin(Math.PI * clamp(s, 0.02, 0.98)) ** 0.6, { off: 5.2, bevel: 1.6, n: 22 })
    const buttons: BufferGeometry[] = []
    for (const [z, y] of at([[-13, 41.2], [-19.8, 56], [-26, 71], [14, 42.4]]))
      for (const x of [-half * 0.42, half * 0.42]) buttons.push(move(lathe([[0, 0], [1, 0], [1, 0.5, 0.3], [0, 0.8]], { seg: 14 }), [x, y, z + 3.2], [y > 43 ? Math.PI / 2.6 : 0, 0, 0]))
    return { wood: fitTo(fuse(wood), { x: [-X, X], y: [0, 89 * ky] }), soft: fuse([cushion, head]), buttons: fuse(buttons) }
  }, [w, d, h, rocker])
  return (
    <>
      <Geo geometry={g.wood} at={O} c={a} grain={2} />
      <Geo geometry={g.soft} at={O} c={c} m="leather" />
      <Geo geometry={g.buttons} at={O} c={tint(c, 0.86)} m="leather" shadow={false} />
    </>
  )
}

/* ---------------------------------------------------------------- STIG */
/** Taburete de bar de tubo (`chair`, style 'barStool'), tipo STIG: asiento y respaldo de plástico y aro para los pies. */
export function BarStool({ w, d, h, c, a, params }: MP) {
  const sy = clamp(h * 0.7, 20, pInt(params, 'seatH', 63, 30, 90))
  const g = useMemo(() => {
    const [X, Z] = [w / 2 - 1.2, d / 2 - 1.2]
    const r = 1.05
    const [tx, tz] = [Math.min(X * 0.72, 17.5), Math.min(Z * 0.78, 16)] // arriba las patas se juntan
    const metal: BufferGeometry[] = []
    const leg = (s: number, q: number, y: number): Vec3 => {
      const k = 1 - y / sy
      return [s * (tx + (X - tx) * k), y, q * (tz + (Z - tz) * k)]
    }
    for (const s of [-1, 1]) {
      metal.push(rod(leg(s, 1, 0.8), leg(s, 1, sy - 2.4), r, { seg: 14 }))
      // la pata de atrás sigue hacia arriba y sostiene el respaldo
      metal.push(pipe([leg(s, -1, 0.8), leg(s, -1, sy - 1), [s * tx, h - 5, -tz - 2.6]], r, 10, { sides: 14 }))
      for (const q of [-1, 1]) metal.push(move(lathe([[0, 0], [r * 1.35, 0, 0.2], [r * 1.35, 1.8, 0.3], [0, 1.8]], { seg: 16 }), [leg(s, q, 0)[0], 0, leg(s, q, 0)[2]]))
    }
    const ring = (y: number, rr: number, sides: number[]) => {
      const p = [leg(-1, 1, y), leg(1, 1, y), leg(1, -1, y), leg(-1, -1, y)]
      for (const i of sides) metal.push(rod(p[i], p[(i + 1) % 4], rr, { seg: 12 }))
    }
    ring(h * 0.23, 0.9, [0, 1, 2, 3])
    ring(sy - 3.6, 0.8, [0, 1, 2, 3])
    const seat = slab(rrect(tx * 2 + 4.5, tz * 2 + 4.5, 6, 0, 0.6), sy - 2.4, sy, 0.9)
    // respaldo algo curvo que abraza los tubos
    const bw = tx * 2 + 3
    const by: R2 = [h - Math.min(19, (h - sy) * 0.72), h]
    const n = 10
    const s = new Shape()
    const zc = (x: number) => -tz - 1.2 - 2.2 * Math.cos((x / bw) * Math.PI)
    for (let i = 0; i <= n; i++) s[i ? 'lineTo' : 'moveTo'](-bw / 2 + (bw * i) / n, zc(-bw / 2 + (bw * i) / n) + 0.7)
    for (let i = n; i >= 0; i--) s.lineTo(-bw / 2 + (bw * i) / n, zc(-bw / 2 + (bw * i) / n) - 0.7)
    s.closePath()
    return { metal: fuse(metal), plastic: fuse([seat, slab(s, by[0], by[1], 0.5)]) }
  }, [w, d, h, sy])
  return (
    <>
      <Geo geometry={g.metal} at={O} c={a} m="metal" />
      <Geo geometry={g.plastic} at={O} c={c} m="plastic" />
    </>
  )
}

/* --------------------------------------------------------------- KJUGE */
/** Puf hexagonal con tapa acolchada (`ottoman`, style 'hex'), tipo KJUGE. */
export function HexPouf({ w, d, h, c }: MP) {
  const g = useMemo(() => {
    const hex = (k: number, r: number) => {
      const s = new Shape()
      const p = Array.from({ length: 6 }, (_, i) => [Math.cos((i * Math.PI) / 3) * (w / 2) * k, (Math.sin((i * Math.PI) / 3) * (d / 2) * k) / 0.866] as const)
      p.forEach(([x, y], i) => {
        const [ax, ay] = p[(i + 5) % 6]
        const [bx, by] = p[(i + 1) % 6]
        const q = (ox: number, oy: number): [number, number] => [x + (ox - x) * r, y + (oy - y) * r]
        s[i ? 'lineTo' : 'moveTo'](...q(ax, ay))
        s.quadraticCurveTo(x, y, ...q(bx, by))
      })
      s.closePath()
      return s
    }
    const lid = Math.min(6.5, h * 0.2)
    const body = slab(hex(0.93, 0.05), 0, h - lid, 0.4)
    const top = slab(hex(1, 0.12), h - lid + 0.25, h, Math.min(2.4, lid * 0.42))
    const seams = fuse([1, 2, 4, 5, 0, 3].map((i) => {
      const [x, z] = [Math.cos((i * Math.PI) / 3) * (w / 2) * 0.925, (Math.sin((i * Math.PI) / 3) * (d / 2) * 0.925) / 0.866]
      return rod([x, 0.4, z], [x, h - lid, z], 0.28, { seg: 8 })
    }))
    const tab = box([-w * 0.03, w * 0.03], [h - lid - 9, h - lid - 3], [d * 0.462, d * 0.462 + 0.7], 0.25)
    return { cover: fuse([body, top]), seams, tab }
  }, [w, d, h])
  return (
    <>
      <Geo geometry={g.cover} at={O} c={c} m="fabric" />
      <Geo geometry={g.seams} at={O} c={tint(c, 0.8)} m="fabric" shadow={false} />
      <Geo geometry={g.tab} at={O} c="#1b1c1d" m="leather" shadow={false} />
    </>
  )
}

/* -------------------------------------------------------------- GLADOM */
/** Mesa con bandeja suelta (`table`, style 'tray'), tipo GLADOM: cuatro patas de tubo, aro y cruz abajo. */
export function TrayTable({ w, d, h, c }: MP) {
  const g = useMemo(() => {
    const R = Math.min(w, d) / 2
    const r = 0.75
    const rim = Math.min(4, h * 0.08)
    const rl = R - r
    const parts: BufferGeometry[] = [
      lathe([[0, h - rim - 0.1], [R - 2.4, h - rim - 0.1, 0.8], [R - 1.55, h - 0.2, 0.2], [R - 1.75, h, 0.1], [R - 2, h - 0.2, 0.2], [R - 2.7, h - rim + 0.35, 0.8], [0, h - rim + 0.35]], { seg: 56 }),
      hoop([0, h - rim - 1.2, 0], rl - r, 0.45, { seg: 56 }),
    ]
    const y = Math.min(7, h * 0.13)
    for (let i = 0; i < 4; i++) {
      const t = (i * Math.PI) / 2 + Math.PI / 4
      const [x, z] = [Math.cos(t) * rl, Math.sin(t) * rl]
      parts.push(rod([x, 0, z], [x, h - 1, z], r, { seg: 14, round: true }))
      if (i < 2) parts.push(rod([x, y + i * 0.3, z], [-x, y + i * 0.3, -z], 0.55, { seg: 10 }))
    }
    parts.push(rod([0, y - 0.6, 0], [0, y + 0.9, 0], 1, { seg: 14 }))
    return fuse(parts)
  }, [w, d, h])
  return <Geo geometry={g} at={O} c={c} m="metal" />
}

/* -------------------------------------------------------------- TÅGARP */
/** Lámpara de pie con luz hacia arriba (`floorLamp`, style 'uplight'), tipo TÅGARP: cuenco en `a` sobre un cono en `c`. */
export function Uplight({ w, d, h, c, a, on }: MP) {
  const g = useMemo(() => {
    const R = Math.min(w, d) / 2
    const bowl = Math.min(11, h * 0.09)
    const y0 = h - bowl
    const stand = fuse([
      lathe([[0, 0], [R * 0.98, 0, 0.6], [R * 0.98, 1.6, 0.9], [R * 0.3, 2.6, 1], [1.5, 4.4, 0.8], [1, 6, 0.4], [1, y0 - 9], [0, y0 - 9]], { seg: 48 }),
      lathe([[0, h * 0.5], [1.45, h * 0.5, 0.3], [1.45, h * 0.5 + 3.4, 0.3], [0, h * 0.5 + 3.4]], { seg: 20 }),
      lathe([[0, y0 - 9.5], [1.5, y0 - 9.5, 0.4], [2.9, y0 + 1.4, 0.3], [0, y0 + 1.4]], { seg: 32 }),
    ])
    const shade = lathe([[2.6, y0 + 0.6], [R * 0.72, y0 + bowl * 0.24, 4], [R - 0.2, h - bowl * 0.2, 2.5], [R, h], [R - 0.35, h], [R - 0.6, h - bowl * 0.2, 2.4], [R * 0.68, y0 + bowl * 0.34, 4], [0, y0 + 1.2]], { seg: 48, round: 6 })
    return { stand, shade }
  }, [w, d, h])
  return (
    <>
      <Geo geometry={g.stand} at={O} c={c} m="metal" />
      <Geo geometry={g.shade} at={O} c={a} m="plastic" two glow={on ? 1.1 : 0} gc="#ffe2b8" shadow={false} />
      <Cy at={[0, h - 5, 0]} r={1.6} h={5} c="#fff4da" m="emit" glow={on ? 2.2 : 0.05} gc="#ffe2b8" shadow={false} />
      <Glow at={[0, h + 8, 0]} on={on} intensity={15} distance={7} />
    </>
  )
}

/* ------------------------------------------------- BOAXEL, EKET, BRIMNES */
/**
 * Combinación de rieles y baldas de metal (`shelving`, style 'railSystem'), tipo BOAXEL. `bays` = lo que lleva cada tramo,
 * separado por "/": alturas de balda en % del alto; con "r" además cuelga un tubo debajo.
 */
export function RailSystem({ w, d, h, c, params }: MP) {
  const spec = typeof params?.bays === 'string' ? params.bays : '81,57,24r/81,57,38r'
  const g = useMemo(() => {
    const bays = spec.split('/')
    const [X, Z] = [w / 2, d / 2]
    const p = 2.4
    const bw = (w - p) / bays.length
    const parts: BufferGeometry[] = [box([-X, X], [h - 3, h], [-Z, -Z + 1.4], 0.2)]
    for (let i = 0; i <= bays.length; i++) parts.push(box([-X + i * bw, -X + i * bw + p], [0, h - 0.4], [-Z + 0.2, -Z + 2.4], 0.25))
    bays.forEach((bay, i) => {
      const [x0, x1] = [-X + i * bw + p * 0.5 + 0.15, -X + (i + 1) * bw + p * 0.5 - 0.15]
      for (const t of bay.split(',')) {
        const y = (parseFloat(t) / 100) * h
        if (!(y > 2)) continue
        parts.push(box([x0, x1], [y - 1, y - 0.4], [-Z + 2.4, Z], 0.1), box([x0, x1], [y - 2.6, y], [Z - 0.7, Z], 0.25), box([x0, x1], [y - 2.2, y], [-Z + 2.4, -Z + 3.1], 0.2))
        for (const x of [x0 + 0.2, x1 - 1]) parts.push(box([x, x + 0.8], [y - 4.6, y - 0.8], [-Z + 2, Z - 1.2], 0.2)) // ménsulas
        if (t.includes('r')) {
          parts.push(rod([x0 + 0.6, y - 7, 2], [x1 - 0.6, y - 7, 2], 1.1, { seg: 16 }))
          for (const x of [x0 + 0.6, x1 - 1.2]) parts.push(box([x, x + 0.6], [y - 8.2, y - 1], [1, 3], 0.15))
        }
      }
    })
    return fuse(parts)
  }, [w, d, h, spec])
  return <Geo geometry={g} at={O} c={c} m="metal" />
}
/** Cajón de pared con gavetas lisas sin tirador (`shelving`, style 'drawerBox'), tipo EKET: `rows` frentes dentro del marco. */
export function DrawerBox({ w, d, h, c, params }: MP) {
  const rows = pInt(params, 'rows', 2, 1, 6)
  const g = useMemo(() => {
    const [X, Z] = [w / 2, d / 2]
    const t = 1.3
    const fh = (h - 2 * t) / rows
    return {
      up: fuse([box([-X, -X + t], [0, h], [-Z, Z], 0.12), box([X - t, X], [0, h], [-Z, Z], 0.12)]),
      flat: fuse([box([-X + t, X - t], [h - t, h], [-Z, Z], 0.12), box([-X + t, X - t], [0, t], [-Z, Z], 0.12)]),
      fronts: fuse(Array.from({ length: rows }, (_, i) => box([-X + t + 0.2, X - t - 0.2], [t + i * fh + 0.2, t + (i + 1) * fh - 0.2], [Z - 1.9, Z - 0.15], 0.15))),
      dark: box([-X + t, X - t], [t, h - t], [-Z + 0.5, Z - 2], 0),
    }
  }, [w, d, h, rows])
  const m = isWoodColor(c) ? 'wood' : 'lacquer'
  return (
    <>
      <Geo geometry={g.dark} at={O} c="#17181a" m="paint" />
      <Geo geometry={g.up} at={O} c={c} m={m} grain={1} />
      <Geo geometry={g.flat} at={O} c={c} m={m} grain={0} />
      <Geo geometry={g.fronts} at={O} c={tint(c, 1.04)} m={m} grain={0} />
    </>
  )
}
/** Tocador de paneles con dos frentes lisos (`desk`, style 'plain'), tipo BRIMNES: todo de un color y sin tiradores. */
export function PlainVanity({ w, d, h, c, params }: MP) {
  const n = pInt(params, 'fronts', 2, 1, 4)
  const g = useMemo(() => {
    const [X, Z] = [w / 2, d / 2]
    const t = 1.8
    const fh = Math.min(12, h * 0.17)
    const zf = Z - 0.6
    const fw = (w - 0.4) / n
    return {
      body: fuse([
        box([-X, X], [h - t, h], [-Z, Z], 0.25),
        box([-X, -X + t], [0, h - t], [-Z, zf - 1.7], 0.2), box([X - t, X], [0, h - t], [-Z, zf - 1.7], 0.2),
        box([-X + t, X - t], [h - t - fh - 9, h - t], [-Z + 0.4, -Z + 1.8], 0.2),
        box([-X + t, X - t], [h - t - fh + 0.6, h - t], [-Z + 1.8, zf - 1.7], 0.1),
      ]),
      fronts: fuse(Array.from({ length: n }, (_, i) => box([-X + 0.2 + i * fw + 0.12, -X + 0.2 + (i + 1) * fw - 0.12], [h - t - fh, h - t - 0.55], [zf - 1.6, zf], 0.2))),
    }
  }, [w, d, h, n])
  const m = isWoodColor(c) ? 'wood' : 'lacquer'
  return (
    <>
      <Geo geometry={g.body} at={O} c={c} m={m} />
      <Geo geometry={g.fronts} at={O} c={tint(c, 1.05)} m={m} />
    </>
  )
}
