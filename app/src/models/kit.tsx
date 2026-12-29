import { createContext, useContext, useMemo } from 'react'
import type { ReactElement } from 'react'
import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  IcosahedronGeometry,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Quaternion,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three'
import { clamp } from '../core/units'
import { glassMaterial } from '../look/glass'
import { reflect } from '../look/reflect'
import { applySurface, type SurfaceOptions } from '../look/surfaceMaterial'
import type { SurfaceId } from '../look/surfaces'
import { roundedBox, roundedCylinder } from './shapes'

/**
 * KIT DE PRIMITIVAS — todo en cm. Geometrías unitarias compartidas (se escalan por malla)
 * y materiales cacheados por (tipo, color, resaltado) para que cientos de muebles cuesten poco.
 */

export type Vec3 = [number, number, number]
export type Quat4 = [number, number, number, number]
export type Params = Record<string, number | string | boolean> | undefined
export type HL = 'selected' | 'collision' | 'ghost' | null | undefined

/** Props que reciben todos los modelos procedurales. */
export interface MP {
  w: number
  d: number
  h: number
  c: string
  a: string
  params?: Params
  on: boolean
}

export const HLCtx = createContext<HL>(null)

/* ------------------------------------------------------------ parámetros */
export const pNum = (p: Params, k: string, def: number): number => {
  const v = p?.[k]
  return typeof v === 'number' && Number.isFinite(v) ? v : def
}
export const pInt = (p: Params, k: string, def: number, lo: number, hi: number): number =>
  Math.round(clamp(pNum(p, k, def), lo, hi))
export const pStr = (p: Params, k: string, def: string): string => {
  const v = p?.[k]
  return typeof v === 'string' ? v : def
}
export const pBool = (p: Params, k: string, def: boolean): boolean => {
  const v = p?.[k]
  return typeof v === 'boolean' ? v : def
}

/* --------------------------------------------------------------- colores */
const _hsl = { h: 0, s: 0, l: 0 }
export function shade(hex: string, dl: number, ds = 0): string {
  const c = new Color(hex)
  c.getHSL(_hsl)
  c.setHSL(_hsl.h, clamp(_hsl.s + ds, 0, 1), clamp(_hsl.l + dl, 0, 1))
  return '#' + c.getHexString()
}
export function mix(a: string, b: string, t: number): string {
  return '#' + new Color(a).lerp(new Color(b), t).getHexString()
}
export function deriveAccent(color: string): string {
  new Color(color).getHSL(_hsl)
  return shade(color, _hsl.l > 0.55 ? -0.2 : 0.22, -0.05)
}
export function rng(seed: number): () => number {
  let s = (seed >>> 0) || 1
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}

export const CHROME = '#c3c8cf'
export const DARK = '#23262b'
export const WARM = '#ffb873'

/* ------------------------------------------------------------- materiales */
export type MatKind =
  | 'wood'
  | 'fabric'
  | 'metal'
  | 'steel'
  | 'chrome'
  | 'glass'
  | 'plastic'
  | 'ceramic'
  | 'screen'
  | 'paint'
  | 'leaf'
  | 'mirror'
  | 'emit'
  | 'lacquer'
  | 'leather'
  | 'cotton'
  | 'pile'
  | 'cord'
  | 'chenille'
  | 'stone'
  | 'terracotta'

interface MatSpec {
  rough: number
  metal: number
  opacity?: number
  /** Textura y relieve (look/surfaces). */
  surf?: [SurfaceId, SurfaceOptions]
  /** Barniz transparente encima (cerámica, laca, pantallas). */
  coat?: number
  coatRough?: number
  /** Pelusa que aclara los bordes de las telas. */
  sheen?: number
  /** Cuánto reflejan el entorno. */
  env?: number
}
const PRESETS: Record<MatKind, MatSpec> = {
  wood: { rough: 0.56, metal: 0, surf: ['wood', { tint: 1, relief: 1, warm: 0.7, macro: 0.12 }], env: 0.85 },
  lacquer: { rough: 0.42, metal: 0, surf: ['lacquer', { macro: 0.02 }] },
  fabric: { rough: 0.94, metal: 0, surf: ['weave', { relief: 0.9, macro: 0.14 }], sheen: 0.45, env: 0.8 },
  cotton: { rough: 0.92, metal: 0, surf: ['cotton', { relief: 1, macro: 0.06 }], sheen: 0.3, env: 0.9 },
  pile: { rough: 1, metal: 0, surf: ['pile', { relief: 0.9, macro: 0.16 }], sheen: 0.4, env: 0.75 },
  cord: { rough: 0.96, metal: 0, surf: ['cord', { relief: 1, macro: 0.12 }], sheen: 0.4, env: 0.8 },
  chenille: { rough: 0.98, metal: 0, surf: ['chenille', { relief: 1, macro: 0.12 }], sheen: 0.35, env: 0.8 },
  leather: { rough: 0.52, metal: 0, surf: ['leather', { relief: 1, macro: 0.2 }], env: 1 },
  metal: { rough: 0.42, metal: 0.8, surf: ['lacquer', { relief: 0.6, macro: 0.05 }] },
  steel: { rough: 0.34, metal: 0.95, surf: ['brushed', { relief: 1, macro: 0.04 }], env: 1.1 },
  chrome: { rough: 0.1, metal: 1, env: 1.25 },
  glass: { rough: 0.03, metal: 0, opacity: 0.18 },
  plastic: { rough: 0.44, metal: 0, surf: ['lacquer', { relief: 0.7, macro: 0.03 }] },
  ceramic: { rough: 0.32, metal: 0, coat: 0.9, coatRough: 0.07 },
  screen: { rough: 0.3, metal: 0, coat: 1, coatRough: 0.05 },
  paint: { rough: 0.5, metal: 0, surf: ['lacquer', { relief: 0.8, macro: 0.05 }] },
  stone: { rough: 0.3, metal: 0, surf: ['stone', { tint: 0.8, macro: 0.08 }], coat: 0.4, coatRough: 0.12 },
  terracotta: { rough: 0.9, metal: 0, surf: ['terracotta', { macro: 0.14 }] },
  leaf: { rough: 0.5, metal: 0, env: 0.8 },
  mirror: { rough: 0.02, metal: 1, env: 1.15 },
  emit: { rough: 0.6, metal: 0 },
}

/**
 * ¿Es un color de madera? `wood` es el material por defecto del kit, y casi todo lo blanco, negro o de color
 * intenso (armarios, escritorios, perfiles) es en realidad laca o melamina: sin veta.
 */
export function isWoodColor(hex: string): boolean {
  new Color(hex).getHSL(_hsl)
  const { h, s, l } = _hsl
  return h > 0.03 && h < 0.13 && s > 0.12 && l > 0.05 && l < 0.8 && (s < 0.86 || l < 0.36)
}
const RED = new Color('#ff5d5d')
const matCache = new Map<string, MeshStandardMaterial>()
/** Eje del objeto por el que corre la veta. */
export type Grain = 0 | 1 | 2

function getMat(asked: MatKind, color: string, hl: HL, glow: number, gc: string | undefined, two: boolean, axis: Grain): MeshStandardMaterial {
  const kind = asked === 'wood' && !isWoodColor(color) ? 'lacquer' : asked
  const grain = kind === 'wood' || kind === 'steel' ? axis : 1
  const key = `${kind}|${color}|${hl ?? ''}|${glow}|${gc ?? ''}|${two ? 1 : 0}|${grain}`
  let m = matCache.get(key)
  if (m) return m
  if (matCache.size > 900) matCache.clear()
  const pre = PRESETS[kind]
  const col = new Color(color)
  if (hl === 'collision') col.lerp(RED, 0.55)
  // el metal oscuro de los muebles va pintado al horno: refleja poco
  const dark = kind === 'metal' && 0.3 * col.r + 0.59 * col.g + 0.11 * col.b < 0.06
  const base = { color: col, roughness: pre.rough, metalness: dark ? 0.25 : pre.metal }
  if (kind === 'glass') m = glassMaterial({ color: col, roughness: pre.rough })
  else if (pre.coat || pre.sheen) {
    const p = new MeshPhysicalMaterial(base)
    if (pre.coat) {
      p.clearcoat = pre.coat
      p.clearcoatRoughness = pre.coatRough ?? 0.1
    }
    if (pre.sheen) {
      p.sheen = pre.sheen
      p.sheenRoughness = 0.55
      p.sheenColor = col.clone().lerp(new Color('#ffffff'), 0.35)
    }
    m = p
  } else m = new MeshStandardMaterial(base)
  if (kind !== 'glass') reflect(m, pre.env ?? 1)
  if (pre.surf) applySurface(m, pre.surf[0], { ...pre.surf[1], grain })
  if (two) m.side = DoubleSide
  let opacity = pre.opacity ?? 1
  if (hl === 'ghost') opacity *= 0.5
  if (opacity < 1) {
    m.transparent = true
    m.opacity = opacity
    m.depthWrite = kind !== 'glass' && opacity >= 0.45
  }
  if (glow > 0) {
    m.emissive = new Color(hl === 'collision' ? mix(gc ?? color, '#ff5d5d', 0.5) : (gc ?? color))
    m.emissiveIntensity = glow
  } else if (hl === 'collision') {
    m.emissive = new Color('#ff5d5d')
    m.emissiveIntensity = 0.18
  } else if (hl === 'selected') {
    m.emissive = new Color('#1f7cf2')
    m.emissiveIntensity = 0.01 // más, y un sofá marrón se ve azul justo cuando se le elige el color
  }
  matCache.set(key, m)
  return m
}

/* ------------------------------------------------------------ geometrías */
const UNIT_BOX = new BoxGeometry(1, 1, 1)
const SPHERE = new SphereGeometry(1, 36, 24)
const ICO = new IcosahedronGeometry(1, 3)
const cylCache = new Map<string, CylinderGeometry>()
function cylGeo(ratio: number, seg: number, open: boolean) {
  const key = `${ratio.toFixed(3)}|${seg}|${open ? 1 : 0}`
  let g = cylCache.get(key)
  if (!g) {
    g = new CylinderGeometry(ratio, 1, 1, seg, 1, open)
    cylCache.set(key, g)
  }
  return g
}
const torCache = new Map<string, TorusGeometry>()
function torGeo(ratio: number, seg: number) {
  const key = `${ratio.toFixed(3)}|${seg}`
  let g = torCache.get(key)
  if (!g) {
    g = new TorusGeometry(1, ratio, 12, seg)
    torCache.set(key, g)
  }
  return g
}

const NOOP = () => {}
const GHOST_RC = { raycast: NOOP }
const EMPTY = {}
const ZERO: Vec3 = [0, 0, 0]

/* ------------------------------------------------------------ primitivas */
export interface Look {
  /** color */
  c: string
  m?: MatKind
  /** intensidad emisiva y su color */
  glow?: number
  gc?: string
  shadow?: boolean
  /** doble cara (conos abiertos) */
  two?: boolean
  /** Eje de la veta. Por defecto, el lado más largo de la pieza. */
  grain?: Grain
}

function useLook(l: Look, axis: Grain = 1) {
  const hl = useContext(HLCtx)
  const kind = l.m ?? 'wood'
  const material = getMat(kind, l.c, hl, l.glow ?? 0, l.gc, !!l.two, l.grain ?? axis)
  const noShadow = hl === 'ghost' || kind === 'glass' || l.shadow === false
  return {
    material,
    castShadow: !noShadow,
    receiveShadow: hl !== 'ghost',
    rc: hl === 'ghost' ? GHOST_RC : EMPTY,
  }
}

interface BxP extends Look {
  at: Vec3
  size: Vec3
  rot?: Vec3
  /** radio de redondeo */
  r?: number
}
/** Caja por centro y tamaño. Sin `r` lleva igualmente un canto matado de unos milímetros. */
export function Bx(p: BxP): ReactElement {
  const sx = Math.max(0.02, p.size[0])
  const sy = Math.max(0.02, p.size[1])
  const sz = Math.max(0.02, p.size[2])
  const L = useLook(p, sy >= sx && sy >= sz ? 1 : sx >= sz ? 0 : 2)
  const thin = Math.min(sx, sy, sz)
  const rad = Math.min(p.r ?? clamp(thin * 0.16, 0, 0.45), thin / 2 - 0.05)
  const rounded = rad > 0.08
  return (
    <mesh
      geometry={rounded ? roundedBox(sx, sy, sz, rad) : UNIT_BOX}
      material={L.material}
      position={p.at}
      rotation={p.rot ?? ZERO}
      scale={rounded ? 1 : [sx, sy, sz]}
      castShadow={L.castShadow}
      receiveShadow={L.receiveShadow}
      {...L.rc}
    />
  )
}

interface ExP extends Look {
  x: [number, number]
  y: [number, number]
  z: [number, number]
  r?: number
}
/** Caja por rangos [min,max] en cada eje. */
export function Ex({ x, y, z, ...rest }: ExP): ReactElement {
  return (
    <Bx
      at={[(x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2]}
      size={[x[1] - x[0], y[1] - y[0], z[1] - z[0]]}
      {...rest}
    />
  )
}

interface CyP extends Look {
  at: Vec3
  /** radio inferior (y, por defecto, superior) */
  r: number
  rt?: number
  h: number
  rot?: Vec3
  quat?: Quat4
  /** factor de escala en Z (elipse) */
  sz?: number
  seg?: number
  open?: boolean
  /** Radio del canto (cm). */
  edge?: number
}
/** Cilindro / cono truncado centrado en `at`, eje Y. Los de cierto tamaño llevan el canto redondeado (`edge`, cm). */
export function Cy(p: CyP): ReactElement {
  const r = Math.max(0.01, p.r)
  const rt = p.rt ?? r
  const h = Math.max(0.02, p.h)
  const L = useLook({ ...p, two: p.two ?? p.open }, h > r * 1.2 ? 1 : 0)
  const bevel = p.edge ?? clamp(Math.min(h, r * 2, rt * 2) * 0.14, 0, 0.5)
  const solid = !p.open && bevel > 0.1 && rt > 0.5 && r > 0.5
  const geo = solid ? roundedCylinder(r, rt, h, Math.max(p.seg ?? 0, r > 12 ? 56 : r > 4 ? 36 : 20), bevel) : cylGeo(rt / r, p.seg ?? 28, !!p.open)
  const extra = p.quat ? { quaternion: p.quat } : { rotation: p.rot ?? ZERO }
  return (
    <mesh
      geometry={geo}
      material={L.material}
      position={p.at}
      scale={solid ? [1, 1, p.sz ?? 1] : [r, h, r * (p.sz ?? 1)]}
      castShadow={L.castShadow}
      receiveShadow={L.receiveShadow}
      {...extra}
      {...L.rc}
    />
  )
}

/** Cilindro vertical entre y0 e y1 sobre (x, z). */
export function Post({ x, z, y0, y1, ...rest }: Look & { x: number; z: number; y0: number; y1: number; r: number; rt?: number; seg?: number }) {
  return <Cy at={[x, (y0 + y1) / 2, z]} h={y1 - y0} {...rest} />
}

interface SpP extends Look {
  at: Vec3
  /** radio, o radios por eje (elipsoide) */
  r: number | Vec3
  lowpoly?: boolean
  rot?: Vec3
}
export function Sp(p: SpP): ReactElement {
  const L = useLook(p)
  const s: Vec3 = typeof p.r === 'number' ? [p.r, p.r, p.r] : p.r
  return (
    <mesh
      geometry={p.lowpoly ? ICO : SPHERE}
      material={L.material}
      position={p.at}
      rotation={p.rot ?? ZERO}
      scale={s}
      castShadow={L.castShadow}
      receiveShadow={L.receiveShadow}
      {...L.rc}
    />
  )
}

/** Toro (aro). Por defecto en el plano XY; rot lo orienta. */
export function Tor(p: Look & { at: Vec3; r: number; tube: number; rot?: Vec3; seg?: number }): ReactElement {
  const L = useLook(p)
  return (
    <mesh
      geometry={torGeo(p.tube / p.r, p.seg ?? 28)}
      material={L.material}
      position={p.at}
      rotation={p.rot ?? ZERO}
      scale={[p.r, p.r, p.r]}
      castShadow={L.castShadow}
      receiveShadow={L.receiveShadow}
      {...L.rc}
    />
  )
}

/** Malla con geometría propia (en cm, creada y memorizada por el modelo). */
export function Geo({ geometry, at, rot, ...look }: Look & { geometry: BufferGeometry; at: Vec3; rot?: Vec3 }): ReactElement {
  const L = useLook(look, 0)
  return <mesh geometry={geometry} material={L.material} position={at} rotation={rot ?? ZERO} castShadow={L.castShadow} receiveShadow={L.receiveShadow} {...L.rc} />
}

/** Varilla cilíndrica entre dos puntos. */
export function Rod(p: Look & { a: Vec3; b: Vec3; r: number; rt?: number; seg?: number }): ReactElement {
  const [ax, ay, az] = p.a
  const [bx, by, bz] = p.b
  const g = useMemo(() => {
    const dir = new Vector3(bx - ax, by - ay, bz - az)
    const h = dir.length() || 0.01
    dir.normalize()
    const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir)
    return {
      at: [(ax + bx) / 2, (ay + by) / 2, (az + bz) / 2] as Vec3,
      h,
      quat: [q.x, q.y, q.z, q.w] as Quat4,
    }
  }, [ax, ay, az, bx, by, bz])
  return <Cy {...p} at={g.at} h={g.h} quat={g.quat} seg={p.seg ?? 14} />
}

/* ------------------------------------------------------- piezas comunes */
/** Tirador de barra en la cara frontal (zf = plano del frente; sobresale 1.8 cm). */
export function Pull({ x, y, zf, len = 10, vertical = false, c = CHROME }: { x: number; y: number; zf: number; len?: number; vertical?: boolean; c?: string }) {
  const half = len / 2 - 0.6
  return (
    <>
      <Bx at={[x, y, zf + 1.3]} size={vertical ? [1, len, 1] : [len, 1, 1]} c={c} m="chrome" />
      <Bx at={vertical ? [x, y + half, zf + 0.4] : [x + half, y, zf + 0.4]} size={[0.9, 0.9, 0.8]} c={c} m="chrome" />
      <Bx at={vertical ? [x, y - half, zf + 0.4] : [x - half, y, zf + 0.4]} size={[0.9, 0.9, 0.8]} c={c} m="chrome" />
    </>
  )
}
export function Knob({ x, y, zf, r = 1.1, c = CHROME }: { x: number; y: number; zf: number; r?: number; c?: string }) {
  return <Sp at={[x, y, zf + r * 0.8]} r={r} c={c} m="chrome" />
}

/** Rejilla de frentes de gaveta con tiradores. y0 → y1 desde abajo. */
export function DrawerGrid({
  x0, x1, y0, y1, zf, rows, cols = 1, c, hc = CHROME, gap = 0.6, knobs = false,
}: {
  x0: number; x1: number; y0: number; y1: number; zf: number; rows: number; cols?: number
  c: string; hc?: string; gap?: number; knobs?: boolean
}) {
  const cw = (x1 - x0) / cols
  const rh = (y1 - y0) / rows
  const out: ReactElement[] = []
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < cols; k++) {
      const xa = x0 + k * cw + gap
      const xb = x0 + (k + 1) * cw - gap
      const ya = y0 + r * rh + gap
      const yb = y0 + (r + 1) * rh - gap
      const key = `${r}-${k}`
      out.push(<Ex key={key} x={[xa, xb]} y={[ya, yb]} z={[zf - 2, zf]} c={c} r={0.7} />)
      const hx = (xa + xb) / 2
      const hy = yb - Math.min(4.5, (yb - ya) * 0.3)
      out.push(
        knobs || cw < 22 ? (
          <Knob key={key + 'h'} x={hx} y={(ya + yb) / 2} zf={zf} c={hc} />
        ) : (
          <Pull key={key + 'h'} x={hx} y={hy} zf={zf} len={clamp(cw * 0.32, 6, 14)} c={hc} />
        ),
      )
    }
  }
  return <>{out}</>
}

/** Cuatro patas cuadradas (centros en rangos x,z). */
export function Legs4({ x, z, y0 = 0, y1, s, c, m = 'wood' }: { x: [number, number]; z: [number, number]; y0?: number; y1: number; s: number; c: string; m?: MatKind }) {
  const pts: [number, number][] = [[x[0], z[0]], [x[1], z[0]], [x[0], z[1]], [x[1], z[1]]]
  return (
    <>
      {pts.map(([px, pz], i) => (
        <Ex key={i} x={[px - s / 2, px + s / 2]} y={[y0, y1]} z={[pz - s / 2, pz + s / 2]} c={c} m={m} />
      ))}
    </>
  )
}

/** Hilera de libros de pie sobre una tabla (deterministas). */
export function Books({ x0, x1, y, z0, z1, maxH, seed, colors, fill = 0.75 }: { x0: number; x1: number; y: number; z0: number; z1: number; maxH: number; seed: number; colors: string[]; fill?: number }) {
  const items = useMemo(() => {
    const rnd = rng(seed)
    const out: { x0: number; x1: number; h: number; col: string; lean: number }[] = []
    let x = x0 + 0.5 + rnd() * 2
    const end = x0 + (x1 - x0) * fill
    while (x < end - 2) {
      const bw = 2.6 + rnd() * 3.4
      if (x + bw > x1 - 0.5) break
      out.push({ x0: x, x1: x + bw, h: maxH * (0.62 + rnd() * 0.36), col: colors[Math.floor(rnd() * colors.length)] ?? '#888', lean: 0 })
      x += bw + 0.15
    }
    return out
  }, [x0, x1, seed, maxH, fill, colors])
  const dz = (z1 - z0) * 0.82
  const zc = (z0 + z1) / 2
  return (
    <>
      {items.map((b, i) => (
        <Ex key={i} x={[b.x0, b.x1]} y={[y, y + b.h]} z={[zc - dz / 2, zc + dz / 2]} c={b.col} m="paint" />
      ))}
    </>
  )
}

/** Luz puntual cálida (sin sombras). `distance`/`decay` en metros de mundo. */
export function Glow({ at, on, intensity, color = WARM, distance = 7, decay = 2 }: { at: Vec3; on: boolean; intensity: number; color?: string; distance?: number; decay?: number }) {
  const hl = useContext(HLCtx)
  if (!on || hl === 'ghost') return null
  return <pointLight position={at} color={color} intensity={intensity} distance={distance} decay={decay} />
}

/* ------------------------------------------------------------- resaltado */
const EDGE_BLUE = new MeshBasicMaterial({ color: '#1f7cf2', toneMapped: false })
const EDGE_RED = new MeshBasicMaterial({ color: '#ff5d5d', toneMapped: false })
const FILL_BLUE = new MeshBasicMaterial({ color: '#1f7cf2', transparent: true, opacity: 0.014, depthWrite: false, toneMapped: false })
const FILL_RED = new MeshBasicMaterial({ color: '#ff5d5d', transparent: true, opacity: 0.12, depthWrite: false, toneMapped: false })

/** Caja envolvente: aristas gruesas + relleno translúcido (azul = seleccionado, rojo = colisión). */
export function HLBox({ w, h, d, mode }: { w: number; h: number; d: number; mode: 'selected' | 'collision' }) {
  const edges = useMemo(() => {
    const t = clamp(Math.min(w, h, d) * 0.04, 0.7, 2)
    const hw = w / 2 + t / 2
    const hd = d / 2 + t / 2
    const y0 = t / 2
    const y1 = h + t / 2
    const arr: { at: Vec3; size: Vec3 }[] = []
    for (const sy of [y0, y1]) for (const sz of [-hd, hd]) arr.push({ at: [0, sy, sz], size: [2 * hw + t, t, t] })
    for (const sx of [-hw, hw]) for (const sz of [-hd, hd]) arr.push({ at: [sx, (y0 + y1) / 2, sz], size: [t, y1 - y0 + t, t] })
    for (const sx of [-hw, hw]) for (const sy of [y0, y1]) arr.push({ at: [sx, sy, 0], size: [t, t, 2 * hd + t] })
    return arr
  }, [w, h, d])
  const em = mode === 'selected' ? EDGE_BLUE : EDGE_RED
  const fm = mode === 'selected' ? FILL_BLUE : FILL_RED
  return (
    <group>
      {edges.map((e, i) => (
        <mesh key={i} geometry={UNIT_BOX} material={em} position={e.at} scale={e.size} raycast={NOOP} />
      ))}
      <mesh geometry={UNIT_BOX} material={fm} position={[0, h / 2, 0]} scale={[w + 0.4, h + 0.4, d + 0.4]} raycast={NOOP} renderOrder={2} />
    </group>
  )
}

/* -------------------------------------------------- contornos en planta */
/** Contorno en planta (x, z) extruido en altura: base en y=0, tope en y=h. */
export function extrudeUp(shape: Shape, h: number, bevel = 0): ExtrudeGeometry {
  const g = new ExtrudeGeometry(shape, {
    depth: Math.max(0.1, h - 2 * bevel),
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelOffset: -bevel,
    bevelSegments: 3,
    curveSegments: 20,
  })
  // el plano XY del contorno pasa a XZ (y del contorno = z) y la profundidad a altura
  g.rotateX(Math.PI / 2)
  g.translate(0, h - bevel, 0)
  return g
}

/** Rectángulo con radios distintos atrás (z−) y al frente (z+). */
export function roundedPlan(w: number, d: number, rBack: number, rFront: number): Shape {
  const X = w / 2
  const Z = d / 2
  const s = new Shape()
  s.moveTo(-X + rBack, -Z)
  s.lineTo(X - rBack, -Z)
  s.quadraticCurveTo(X, -Z, X, -Z + rBack)
  s.lineTo(X, Z - rFront)
  s.quadraticCurveTo(X, Z, X - rFront, Z)
  s.lineTo(-X + rFront, Z)
  s.quadraticCurveTo(-X, Z, -X, Z - rFront)
  s.lineTo(-X, -Z + rBack)
  s.quadraticCurveTo(-X, -Z, -X + rBack, -Z)
  return s
}
