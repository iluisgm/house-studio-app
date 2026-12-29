import { useMemo } from 'react'
import { BoxGeometry, type BufferGeometry } from 'three'
import { clamp } from '../core/units'
import { box, extrude, fuse, hoop, lathe, move, pipe, rod, rrect, slab, smooth, tint } from './geo'
import { Cy, Geo, Glow, isWoodColor, pBool, pInt, pNum, roundedPlan } from './kit'
import type { MP, Vec3 } from './kit'
import { CLOTHES, wear } from './wear'

/**
 * Productos de IKEA con forma propia, calcados (a mano, sin fotos ni mallas de la tienda) de la ficha de ikea.com.do.
 * Se eligen con `params.style` del artículo del catálogo; los muebles ya colocados los reciben por
 * scene/items (los params del catálogo se suman debajo de los del mueble).
 */
const O: Vec3 = [0, 0, 0]
const SHADE_GLOW = '#ffcf8f'
type R2 = [number, number]

/* -------------------------------------------------------------- TRONES */
/**
 * Zapatero TRONES (`shoeRack`, style 'trones'): cajas de plástico apiladas (`shelves`). Cada frente es una sola pieza
 * que se hunde en una curva ancha en el centro de su borde de arriba, para agarrarla; la caja de más arriba termina en
 * una bandeja de 2 cm.
 */
export function Trones({ w, d, h, c, params }: MP) {
  const X = w / 2
  const Z = d / 2
  const n = pInt(params, 'shelves', Math.max(1, Math.round(h / 39)), 1, 8)
  const g = useMemo(() => {
    const uh = h / n
    const t = 1.3
    const zs = Z - 1.5 // canto de la caja; el frente va por delante
    const shell: BufferGeometry[] = []
    const fronts: BufferGeometry[] = []
    const dark: BufferGeometry[] = []
    for (let i = 0; i < n; i++) {
      const [y0, y1] = [i * uh, (i + 1) * uh]
      const top = i === n - 1 ? y1 : y1 - 0.15
      for (const s of [-1, 1]) shell.push(box(s < 0 ? [-X, -X + t] : [X - t, X], [y0, top], [-Z, zs], 0.35))
      shell.push(box([-X + t, X - t], [y0 + 1.2, y0 + 2.2], [-Z, zs], 0.2), box([-X + t, X - t], [top - 3, top - 2], [-Z, zs - 1], 0.2))
      shell.push(box([-X + t, X - t], [y0, top], [-Z, -Z + 1], 0.2), box([-X + t, X - t], [top - 3, top], [zs - 1.1, zs], 0.3))
      dark.push(box([-X + t, X - t], [y0 + 2.2, top - 3], [zs - 5, zs - 4.6], 0))
      fronts.push(lipFront([-X + 0.15, X - 0.15], [y0 + (i ? 0.35 : 1.6), top - 0.35], [zs + 0.1, Z]))
    }
    return { shell: fuse(shell), fronts: fuse(fronts), dark: fuse(dark) }
  }, [X, Z, h, n])
  return (
    <>
      <Geo geometry={g.shell} at={O} c={c} m="plastic" />
      <Geo geometry={g.dark} at={O} c="#101112" m="paint" />
      <Geo geometry={g.fronts} at={O} c={tint(c, 1.05)} m="plastic" />
    </>
  )
}
/** Frente con el borde superior hundido en curva hacia adentro y hacia abajo. */
function lipFront(x: R2, y: R2, z: R2): BufferGeometry {
  const [w, h, t] = [x[1] - x[0], y[1] - y[0], z[1] - z[0]]
  const g = new BoxGeometry(w, h, t, 44, 26, 2)
  const p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const u = Math.abs(p.getX(i)) / (w * 0.43) // 0 en el centro, 1 donde acaba la curva
    const across = u < 1 ? 0.5 + 0.5 * Math.cos(Math.PI * u) : 0
    const v = p.getY(i) / h + 0.5
    const reach = 0.23 * across // lo que baja el hundido
    const k = v > 1 - reach ? (v - (1 - reach)) / Math.max(0.001, reach) : 0
    const dip = across * k * k * (3 - 2 * k)
    p.setY(i, p.getY(i) - v ** 8 * across * h * 0.025)
    p.setZ(i, p.getZ(i) - dip * Math.min(3.2, h * 0.08))
  }
  return move(smooth(g, 0.6), [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2])
}

/* ----------------------------------------------------------- VARPTROSS */
/**
 * Lámpara de varas de bambú (`floorLamp`, `slats` = número de varas): cilindro abierto de tiras verticales que se
 * doblan sobre el aro de arriba, `rings` aros intermedios, orilla amarrada con fibra y pie redondo de madera.
 */
export function SlatLamp({ w, d, h, c, a, on, params }: MP) {
  const R = Math.min(w, d) / 2
  const n = pInt(params, 'slats', 28, 8, 60)
  const rings = pInt(params, 'rings', 3, 0, 8)
  const foot = Math.min(5, h * 0.06)
  const g = useMemo(() => {
    const slats: [BufferGeometry[], BufferGeometry[]] = [[], []]
    const ro = R - 0.2
    const wide = ((Math.PI * 2 * ro) / n) * 0.66
    const th = 0.36
    const [y0, y1] = [foot * 0.72, h - 0.35]
    const bend = Math.min(3.2, R * 0.32)
    for (let i = 0; i < n; i++) {
      // tira plana: tramo recto y remate curvo hacia el aro
      const parts = [box([-wide / 2, wide / 2], [y0, y1 - bend], [ro - th, ro], 0.12)]
      for (let k = 0; k < 4; k++) {
        const [p, q] = [(k / 4) * (Math.PI / 2), ((k + 1) / 4) * (Math.PI / 2)]
        const m = (p + q) / 2
        const len = (bend - th / 2) * (q - p) * 1.12
        const cy = y1 - bend + Math.sin(m) * (bend - th / 2)
        const cz = ro - bend + Math.cos(m) * (bend - th / 2)
        parts.push(move(box([-wide / 2, wide / 2], [-len / 2, len / 2], [-th / 2, th / 2], 0.1), [0, cy, cz], [-m, 0, 0]))
      }
      slats[(i * 5) % 7 < 3 ? 1 : 0].push(move(fuse(parts), O, [0, (i / n) * Math.PI * 2, 0]))
    }
    const hoops: BufferGeometry[] = []
    for (let i = 0; i < rings; i++) {
      const y = foot + ((h - foot) * (i + 1)) / (rings + 1)
      hoops.push(hoop([0, y, 0], ro - th - 0.35, 0.42, { seg: 48 }), hoop([0, y, 0], ro + 0.02, 0.17, { seg: 48, sides: 6 }))
    }
    hoops.push(hoop([0, y1 - 0.25, 0], ro - bend, 0.45, { seg: 40 }), hoop([0, y0 + 0.5, 0], ro - th - 0.35, 0.42, { seg: 48 }))
    // amarre en diagonal alrededor de la orilla de arriba
    const wrap = Array.from({ length: n }, (_, i) => {
      const t = ((i + 0.5) / n) * Math.PI * 2
      const at = (r: number, y: number, dt: number): Vec3 => [Math.sin(t + dt) * r, y, Math.cos(t + dt) * r]
      return rod(at(ro - bend + 1, y1 + 0.05, -0.05), at(ro - bend - 0.6, y1 - 0.1, 0.05), 0.2, { seg: 6 })
    })
    const base = lathe([[0, 0], [R * 0.74, 0, 0.4], [R * 0.74, foot, 0.5], [0, foot]], { seg: 48 })
    return { a: fuse(slats[0]), b: fuse(slats[1]), hoops: fuse([...hoops, ...wrap]), base }
  }, [R, h, n, rings, foot])
  return (
    <>
      <Geo geometry={g.base} at={O} c={tint(c, 1.02)} grain={0} />
      <Geo geometry={g.a} at={O} c={c} grain={1} glow={on ? 0.22 : 0} gc={SHADE_GLOW} />
      <Geo geometry={g.b} at={O} c={tint(c, 1.05)} grain={1} glow={on ? 0.22 : 0} gc={SHADE_GLOW} />
      <Geo geometry={g.hoops} at={O} c={a} grain={0} />
      {on && <Cy at={[0, h * 0.5, 0]} r={R * 0.5} h={h * 0.62} c="#fff3d8" m="emit" glow={1.9} gc={SHADE_GLOW} shadow={false} />}
      <Glow at={[0, h * 0.55, 0]} on={on} intensity={9} distance={6} />
    </>
  )
}

/* ---------------------------------------------------------- GRÅFJÄLLET */
/**
 * Tocador GRÅFJÄLLET (`desk`, style 'pipe'): tablero y faldón de esquinas redondeadas, gaveta al centro, patas de tubo
 * con regatón y un tubo en U que las une por detrás. `mirror: true` = trae su espejo (el alto incluye los dos).
 */
export function PipeVanity({ w, d, h, c, a, params }: MP) {
  const mirror = pBool(params, 'mirror', false)
  const th = mirror ? h * (76 / 135) : h
  const g = useMemo(() => {
    const [X, Z] = [w / 2, d / 2]
    const y1 = th - 1.8
    const y0 = th - Math.min(12, th * 0.17)
    const rf = Math.min(9, d * 0.22)
    const top = slab(roundedPlan(w, d, rf * 0.75, rf), y1, th, 0.35)
    const apron = slab(roundedPlan(w - 2.4, d - 2.4, rf * 0.65, rf * 0.9), y0, y1 - 0.02, 0.25)
    const zf = Z - 1.2
    const half = Math.min(29, X * 0.6)
    const front = box([-half, half], [y0 + 0.3, y1 - 0.4], [zf - 1.2, zf + 0.12], 0.12)
    const gaps = fuse([box([-half - 0.35, -half], [y0 + 0.1, y1], [zf - 0.6, zf + 0.04], 0), box([half, half + 0.35], [y0 + 0.1, y1], [zf - 0.6, zf + 0.04], 0), box([-half * 0.36, half * 0.36], [y1 - 2.1, y1 - 0.5], [zf - 0.4, zf + 0.16], 0)])
    const lip = box([-half * 0.35, half * 0.35], [y1 - 0.95, y1 - 0.5], [zf, zf + 1.05], 0.15)
    // patas y tubo en U
    const r = 1.15
    const [lx, zFront, zBack] = [X - 7, Z - 6.5, -Z + 8]
    const metal: BufferGeometry[] = []
    for (const [x, z] of [[-lx, zFront], [lx, zFront], [-lx + 1, zBack], [lx - 1, zBack]]) {
      metal.push(rod([x, 0.8, z], [x, y0 + 0.2, z], r, { seg: 16 }))
      metal.push(move(lathe([[0, 0], [r * 1.75, 0, 0.25], [r * 1.75, 0.9, 0.3], [r, 1.7, 0.4], [0, 1.7]], { seg: 20 }), [x, 0, z]))
    }
    const uy = Math.min(17, th * 0.23)
    metal.push(pipe([[-lx, uy, zFront], [-lx - 3.4, uy, zFront - 9], [-lx - 3.4, uy, zBack - 2.2], [lx + 3.4, uy, zBack - 2.2], [lx + 3.4, uy, zFront - 9], [lx, uy, zFront]], 0.9, 11, { sides: 12, arc: 9 }))
    return { board: fuse([top, apron]), front, gaps, lip, metal: fuse(metal) }
  }, [w, d, th])
  const m = isWoodColor(c) ? 'wood' : 'lacquer'
  const mh = h - th - 11
  return (
    <>
      <Geo geometry={g.board} at={O} c={c} m={m} />
      <Geo geometry={g.front} at={O} c={tint(c, 1.03)} m={m} />
      <Geo geometry={g.gaps} at={O} c="#0d0e10" m="paint" shadow={false} />
      <Geo geometry={g.lip} at={O} c={a} m="metal" />
      <Geo geometry={g.metal} at={O} c={a} m="metal" />
      {mirror && mh > 10 && (
        <group position={[0, th + 11, -d / 2 + 7]}>
          <CapsuleMirror w={Math.min(36, w * 0.4)} d={3} h={mh} c={a} a={a} on={false} params={{ posts: 11 }} />
        </group>
      )}
    </>
  )
}
/**
 * Espejo en cápsula con marco de tubo (`mirror`, style 'capsule'). `posts` = cm que bajan sus dos brazos por debajo del
 * espejo hasta el tablero: salen del marco a media altura y doblan hacia abajo por fuera (sólo se dibujan).
 */
export function CapsuleMirror({ w, d, h, c, params }: MP) {
  const posts = clamp(pNum(params, 'posts', 0), 0, 60)
  const g = useMemo(() => {
    const [X, Z] = [w / 2, d / 2]
    const r = Math.min(0.95, d * 0.35, w * 0.05)
    const k = Math.min(w, h) / 2 - 0.01
    // el marco: tubo cerrado por el contorno
    const pts: Vec3[] = [[-X + r, h - r, 0], [X - r, h - r, 0], [X - r, r, 0], [-X + r, r, 0]]
    const metal = [pipe(pts, r, k - r, { closed: true, sides: 12, arc: 14 })]
    if (posts > 0)
      for (const s of [-1, 1]) {
        const x = s * (X + 13)
        metal.push(pipe([[s * (X - r), h * 0.5, 0], [x, h * 0.5, 0], [x, -posts, 0]], Math.min(1.15, d * 0.4), 11, { sides: 12, arc: 9 }))
        metal.push(rod([x, -posts, 0], [x, -posts + 0.6, 0], 1.9, { seg: 18 }))
      }
    const inner = rrect(w - 2 * r, h - 2 * r, k - r, 0, h / 2)
    return { metal: fuse(metal), glass: extrude(inner, -0.15, 0.25, 0, { curve: 24 }), back: extrude(inner, -Math.min(1, Z), -0.2, 0, { curve: 24 }) }
  }, [w, d, h, posts])
  return (
    <>
      <Geo geometry={g.metal} at={O} c={c} m="metal" />
      <Geo geometry={g.back} at={O} c={tint(c, 0.8)} m="paint" />
      <Geo geometry={g.glass} at={O} c="#eef2f3" m="mirror" shadow={false} />
    </>
  )
}

/* ------------------------------------------------------------ KRONÖREN */
/**
 * Armario abierto de listones (`shelving`, style 'openWardrobe'), tipo KRONÖREN: cuatro postes cuadrados, tabla arriba,
 * tubo de madera, amarre a media altura por detrás y los lados, y dos baldas abajo. Con ropa; `empty: true` = vacío.
 */
export function OpenWardrobe({ w, d, h, c, params }: MP) {
  const empty = pBool(params, 'empty', false)
  const g = useMemo(() => {
    const [X, Z] = [w / 2, d / 2]
    const s = 3.3 // poste
    const top = h - 1.4 // la tabla queda casi a ras de los postes: lo que se ponga encima se apoya bien
    const [xo, zo] = [X - 0.6, Z - 0.2]
    const up: BufferGeometry[] = []
    const along: BufferGeometry[] = [] // piezas a lo ancho
    const deep: BufferGeometry[] = [] // piezas a lo hondo
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) up.push(box(sx < 0 ? [-xo, -xo + s] : [xo - s, xo], [0, h], sz < 0 ? [-zo, -zo + s] : [zo - s, zo], 0.35))
    const side = (y0: number, y1: number, t = 1.8) => {
      for (const sx of [-1, 1]) deep.push(box(sx < 0 ? [-xo + s, -xo + s + t] : [xo - s - t, xo - s], [y0, y1], [-Z, Z], 0.3))
    }
    const back = (y0: number, y1: number) => along.push(box([-X, X], [y0, y1], [-zo + s, -zo + s + 1.8], 0.3))
    /** Balda de tres tablas que asoma entre los postes. */
    const shelf = (y: number) => {
      const z0 = -zo + s + 0.2
      const z1 = zo - s - 0.2
      const b = (z1 - z0) / 3
      for (let i = 0; i < 3; i++) along.push(box([-X, X], [y - 1.8, y], [z0 + i * b + 0.06, z0 + (i + 1) * b - 0.06], 0.25))
      side(y - 6.4, y - 1.85)
    }
    const [low, mid] = [h * 0.15, h * 0.268]
    shelf(top)
    along.push(box([-X, X], [top - 4.6, top - 0.2], [zo - s - 1.9, zo - s - 0.1], 0.3)) // listón del frente
    back(top - 6, top - 1.9)
    side(h * 0.618, h * 0.668)
    back(h * 0.618, h * 0.668)
    shelf(mid)
    back(mid - 6.4, mid - 1.85)
    shelf(low)
    const rodY = top - 10.5
    along.push(rod([-X + 1, rodY, 0], [X - 1, rodY, 0], 1.35, { seg: 18 }))
    side(rodY - 2.4, rodY + 2.4)
    const inX = xo - s - 3
    const bw = Math.min(30, inX - 3)
    const piles = [-1, 1].flatMap((q) => [
      { x: [q * inX * 0.5 - bw / 2, q * inX * 0.5 + bw / 2] as R2, y: low, z: [-13, 15] as R2, n: 3 },
      ...(q > 0 ? [{ x: [inX * 0.5 - bw / 2, inX * 0.5 + bw / 2] as R2, y: mid, z: [-13, 15] as R2, n: 3 }] : []),
    ])
    const clothes = empty ? null : wear([{ x: [-inX + 1, inX * 0.72], y: rodY, floor: mid + 24, wide: Math.min(42, d - 8) }], piles, w + h)
    const basket = empty ? null : slab(rrect(bw, 27, 4, -inX * 0.5, 1), mid, mid + 17, 0.6)
    return { up: fuse(up), along: fuse(along), deep: fuse(deep), cloth: clothes?.cloth ?? [], hooks: clothes?.hooks.length ? fuse(clothes.hooks) : null, basket }
  }, [w, d, h, empty])
  const m = isWoodColor(c) ? 'wood' : 'lacquer'
  return (
    <>
      <Geo geometry={g.up} at={O} c={c} m={m} grain={1} />
      <Geo geometry={g.along} at={O} c={tint(c, 1.03)} m={m} grain={0} />
      <Geo geometry={g.deep} at={O} c={tint(c, 0.97)} m={m} grain={2} />
      {g.cloth.map((k, i) => k && <Geo key={i} geometry={k} at={O} c={CLOTHES[i]} m="cotton" />)}
      {g.hooks && <Geo geometry={g.hooks} at={O} c="#d9dbde" m="metal" shadow={false} />}
      {g.basket && <Geo geometry={g.basket} at={O} c="#ece7dc" m="fabric" />}
    </>
  )
}
