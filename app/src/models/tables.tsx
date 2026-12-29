import { useMemo } from 'react'
import type { ReactElement } from 'react'
import type { BufferGeometry } from 'three'
import { clamp } from '../core/units'
import { Chest, drawerPulls, Body, Fronts, Handles, hardware, Top } from './carcass'
import { CornerDesk } from './extras'
import { box, fuse, hslOf, isLeather, isSteel, lathe, loft, move, rod, tint } from './geo'
import { DARK, Geo, isWoodColor, mix, pBool, pInt, pNum } from './kit'
import type { MP, Vec3 } from './kit'
import { bars, corners, grid, legs } from './parts'
import { boxCushion, channelPanel, duvet, pillow, placeSoft } from './soft'

const O: Vec3 = [0, 0, 0]

/* ------------------------------------------------------------------ mesas */
function tableLike({ w, d, h, c, a, params }: MP, coffee: boolean): ReactElement {
  const round = pBool(params, 'round', false) || params?.shape === 'round'
  return round ? <RoundTable w={w} d={d} h={h} c={c} a={a} coffee={coffee} /> : <RectTable w={w} d={d} h={h} c={c} a={a} coffee={coffee} />
}
type TableP = Pick<MP, 'w' | 'd' | 'h' | 'c' | 'a'> & { coffee: boolean }

/** Tablero de canto fino sobre pie torneado en trompeta. */
function RoundTable({ w, d, h, c, a, coffee }: TableP) {
  const g = useMemo(() => {
    const R = w / 2
    const sz = d / w
    const t = clamp(h * (coffee ? 0.08 : 0.045), Math.min(2.4, h * 0.2), 4)
    const k = Math.min(1, sz)
    const n = Math.max(0.3, R * (coffee ? 0.1 : 0.085) * k) // talle del pie
    return {
      // canto en bisel por debajo: el tablero parece más fino
      top: lathe([[0, h - t], [R * 0.93, h - t, 0.8], [R, h - t * 0.42, 0.4], [R, h, 0.35], [0, h]], { seg: 80, sz }),
      stem: move(lathe([[0, 0], [R * 0.52 * k, 0, 0.4], [R * 0.52 * k, h * 0.018, 0.5], [n * 1.5, h * 0.09, R * 0.2 * k], [n, h * 0.4, h * 0.2], [n * 1.15, h * 0.72, h * 0.15], [R * 0.3 * k, h - t - 0.1, R * 0.1 * k], [0, h - t]], { seg: 56, round: 8 }), O),
      shelf: coffee ? lathe([[0, h * 0.3], [R * 0.66, h * 0.3, 0.5], [R * 0.7, h * 0.3 + 1.1, 0.5], [R * 0.68, h * 0.3 + 1.9, 0.4], [0, h * 0.3 + 1.9]], { seg: 64, sz }) : null,
    }
  }, [w, d, h, coffee])
  return (
    <>
      <Geo geometry={g.top} at={O} c={c} m="wood" grain={0} />
      <Geo geometry={g.stem} at={O} c={tint(c, 0.86)} m="wood" grain={1} />
      {g.shelf && <Geo geometry={g.shelf} at={O} c={a} m="wood" grain={0} />}
    </>
  )
}

function RectTable({ w, d, h, c, a, coffee }: TableP) {
  const X = w / 2
  const Z = d / 2
  const t = clamp(h * (coffee ? 0.075 : 0.045), Math.min(2.2, h * 0.2), 4)
  const g = useMemo(() => {
    const small = coffee || Math.max(w, d) <= 60 // mesas bajas o auxiliares: patas torneadas y abiertas
    const rt = clamp(Math.min(w, d) * (small ? 0.036 : 0.042), 0.2, small ? 2.6 : 4)
    const y1 = h - t
    const s = small ? Math.min(h * 0.09, X * 0.12, Z * 0.12, 5) : 0
    const ins = small ? rt * 0.6 + 0.4 : Math.min(2.2, X * 0.05)
    const at = corners(X - ins - s - rt, Z - ins - s - rt)
    const wood: BufferGeometry[] = [legs(at, y1 + 0.2, { rt, rb: rt * (small ? 0.52 : 0.62), splay: s, square: !small })]
    // faldón metido entre las patas
    const ah = small ? Math.min(4.5, h * 0.1) : Math.min(8, h * 0.12)
    const [lx, lz] = [at[3][0], at[3][1]]
    const f = Math.min(1.1, rt * 0.45)
    for (const k of [-1, 1]) {
      wood.push(box([-lx, lx], [y1 - ah, y1 + 0.1], [k * lz - f, k * lz + f], 0.25))
      wood.push(box([k * lx - f, k * lx + f], [y1 - ah, y1 + 0.1], [-lz, lz], 0.25))
    }
    let shelf: BufferGeometry | null = null
    if (coffee) {
      const y = h * 0.27
      const k = s * (1 - y / y1) // la balda llega hasta las patas a su altura
      shelf = box([-lx - k * 0.7, lx + k * 0.7], [y, y + Math.min(1.8, h * 0.06)], [-lz - k * 0.7, lz + k * 0.7], 0.5)
    }
    return { wood: fuse(wood), shelf }
  }, [w, d, h, t, X, Z, coffee])
  return (
    <>
      <Geo geometry={g.wood} at={O} c={tint(c, 0.9)} m="wood" grain={1} />
      {g.shelf && <Geo geometry={g.shelf} at={O} c={a} grain={w >= d ? 0 : 2} />}
      <Top x={[-X, X]} z={[-Z, Z]} y={[h - t, h]} c={c} r={coffee ? 1.2 : 0.9} corner={Math.min(coffee ? 4 : 2, X * 0.3, Z * 0.3)} />
    </>
  )
}
export const Table = (p: MP) => tableLike(p, false)
export const CoffeeTable = (p: MP) => tableLike(p, true)

/* ------------------------------------------------------------ escritorios */
/** Perfil rectangular recto entre dos puntos del plano lateral (misma x). */
function beam(x: number, a: [y: number, z: number], b: [y: number, z: number], wide: number, deep: number): BufferGeometry {
  const [dy, dz] = [b[0] - a[0], b[1] - a[1]]
  const len = Math.max(0.1, Math.hypot(dy, dz))
  return move(box([-wide / 2, wide / 2], [-len / 2, len / 2], [-deep / 2, deep / 2], 0.6), [x, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2], [Math.atan2(dz, dy), 0, 0])
}

/**
 * Escritorio sentado/de pie con patas en A (tipo TROTTEN). En cada extremo: poste telescópico atrás y pata
 * inclinada que baja hacia el frente. `legSpan` = separación exterior entre las dos patas (cm, a lo ancho);
 * `footSpan` = separación exterior de los pies de cada pata (cm, a lo hondo). Tablero `c`, estructura `a`.
 */
function AFrameDesk({ w, d, h, c, a, params }: MP) {
  const X = w / 2
  const Z = d / 2
  const t = Math.min(2, h * 0.2)
  const yTop = h - t
  const g = useMemo(() => {
    const s = Math.min(4.5, X * 0.4, Z * 0.4) // sección del tubo
    const legX = Math.max(0, Math.min(X - s, pNum(params, 'legSpan', w * 0.75) / 2 - s / 2))
    const footZ = Math.max(0, Math.min(Z - s / 2 - 0.6, pNum(params, 'footSpan', d - 10) / 2 - s / 2))
    const zPost = -footZ
    const outerTop = Math.max(yTop * 0.3, Math.min(yTop - 8, 60)) // el tubo exterior es fijo; sube el interior
    const yJoin = Math.max(yTop * 0.2, Math.min(48, outerTop - 6))
    const kneeZ = Math.min(zPost + 9, footZ)
    const frame: BufferGeometry[] = []
    const pads: BufferGeometry[] = []
    for (const x of [-legX, legX]) {
      const o = (s + 1) / 2
      frame.push(box([x - o, x + o], [0.7, outerTop], [zPost - o, zPost + o], 0.7), box([x - s / 2 + 0.2, x + s / 2 - 0.2], [outerTop - 0.5, yTop], [zPost - s / 2 + 0.2, zPost + s / 2 - 0.2], 0.6))
      // pata inclinada: codo corto y bajada hasta el pie delantero
      frame.push(beam(x, [yJoin, zPost], [yJoin - 3, kneeZ + 1], s * 0.86, s * 0.86), beam(x, [yJoin - 1.6, kneeZ - 0.6], [0.9, footZ], s * 0.86, s * 0.86))
      // soporte bajo el tablero, de fondo a frente
      frame.push(box([x - 2, x + 2], [yTop - 2.6, yTop - 0.05], [-Z + Math.min(3, Z * 0.2), Z - Math.min(3, Z * 0.2)], 0.5))
      pads.push(box([x - s / 2 - 0.7, x + s / 2 + 0.7], [0, 0.8], [zPost - s / 2 - 0.7, zPost + s / 2 + 0.7], 0.3), box([x - s / 2, x + s / 2], [0, 1], [footZ - s / 2 - 0.3, footZ + s / 2 + 0.3], 0.3))
    }
    if (legX > 4) frame.push(box([-legX, legX], [yTop - 5, yTop - 0.5], [zPost - 1.6, zPost + 1.6], 0.5)) // viga central
    const tray = legX > 8 && Z > 14 ? fuse([box([-legX + 4, legX - 4], [yTop - 7.4, yTop - 6.8], [zPost + 2, zPost + 14], 0), box([-legX + 4, legX - 4], [yTop - 7.4, yTop - 1], [zPost + 13.6, zPost + 14.2], 0.2)]) : null
    // caja de mando con su manivela, bajo el borde delantero derecho
    const box1 = legX > 12 ? fuse([box([legX - 10, legX - 2], [yTop - 4.4, yTop - 0.1], [Z - 7, Z - 1.2], 0.9), rod([legX - 6, yTop - 2.4, Z - 1.4], [legX - 6, yTop - 2.4, Z - 0.4], 0.9, { seg: 16 })]) : null
    return { frame: fuse(frame), pads: fuse(pads), tray, box1 }
  }, [X, Z, w, d, yTop, params])
  return (
    <>
      <Top x={[-X, X]} z={[-Z, Z]} y={[yTop, h]} c={c} corner={Math.min(2.5, X * 0.3, Z * 0.3)} r={0.5} />
      <Geo geometry={g.frame} at={O} c={a} m="paint" />
      {g.tray && <Geo geometry={g.tray} at={O} c={tint(a, 0.8)} m="paint" />}
      {g.box1 && <Geo geometry={g.box1} at={O} c={tint(a, 0.7)} m="plastic" />}
      <Geo geometry={g.pads} at={O} c="#2a2a2e" m="plastic" />
    </>
  )
}

export function Desk(props: MP) {
  if (props.params?.shape === 'L') return <CornerDesk {...props} />
  return props.params?.style === 'aframe' ? <AFrameDesk {...props} /> : <PanelDesk {...props} />
}

/** Escritorio de paneles: con cajonera a la izquierda desde 110 cm; en los pequeños, `drawers` va bajo el tablero. */
function PanelDesk({ w, d, h, c, a, params }: MP) {
  const X = w / 2
  const Z = d / 2
  const t = clamp(h * 0.04, h * 0.02, 3)
  const ped = w >= 110
  const pw = clamp(w * 0.3, 35, 48)
  const y1 = h - t
  const zf = Z - 1.8
  const p = Math.min(2.6, X * 0.2) // grosor de los costados
  const side = tint(c, 0.92)
  const slim = ped || params?.drawers === undefined ? 0 : pInt(params, 'drawers', 1, 0, 3)
  const ah = Math.min(11, h * 0.16)
  const inner: [number, number] = [-X + p + 0.4, X - p - 0.4]
  const list = ped ? grid([-X + 0.4, -X + pw - 0.2], [4.4, y1 - 0.5], 1, pInt(params, 'drawers', 3, 1, 5), 0.4) : slim ? grid(inner, [y1 - ah, y1 - 0.4], slim, 1, 0.4) : []
  const g = useMemo(() => {
    const parts: BufferGeometry[] = [box([X - p - 0.2, X - 0.2], [0, y1], [-Z + 0.8, Z - 0.8], 0.35)]
    if (!ped) parts.push(box([-X + 0.2, -X + p + 0.2], [0, y1], [-Z + 0.8, Z - 0.8], 0.35))
    // faldón trasero
    parts.push(box([ped ? -X + pw - 1 : -X + p, X - p], [h * 0.42, y1], [-Z + 1.2, -Z + 2.8], 0.2))
    return fuse(parts)
  }, [X, Z, h, y1, p, ped, pw])
  const kick = useMemo(() => box([-X + 1.4, -X + pw - 1.4], [0, 4.4], [-Z + 3, Math.max(-Z + 4, zf - 5)], 0), [X, Z, pw, zf])
  return (
    <>
      <Top x={[-X, X]} z={[-Z, Z]} y={[y1, h]} c={c} corner={1} />
      <Geo geometry={g} at={O} c={side} grain={1} />
      {ped && (
        <>
          <Geo geometry={kick} at={O} c={DARK} m="paint" />
          <Body x={[-X + 0.2, -X + pw]} y={[4, y1 - 0.05]} zBack={-Z + 0.8} zf={zf} c={side} />
        </>
      )}
      {slim > 0 && <Body x={inner} y={[y1 - ah, y1 - 0.05]} zBack={-Z + 2.8} zf={zf} c={side} />}
      {list.length > 0 && (
        <>
          <Fronts list={list} zf={zf} c={a} style="flat" grain={0} />
          <Handles {...drawerPulls(list)} zf={zf} c={isSteel(a) ? DARK : hardware} />
        </>
      )}
    </>
  )
}

/* --------------------------------------------------------- mueble de TV */
/** Cuerpo de tableros con hueco central de verdad (balda y fondo) y puertas lisas a los lados. */
export function TvStand({ w, d, h, c, a, params }: MP) {
  const X = w / 2
  const Z = d / 2
  // `noLegs`: mueble flotante colgado de la pared; el cuerpo ocupa todo el alto.
  const noLegs = pBool(params, 'noLegs', false)
  const lg = noLegs ? 0 : clamp(h * 0.22, h * 0.1, 14)
  const top = clamp(h * 0.06, h * 0.03, 2.6)
  const zf = Z - 1.8
  const doors = pInt(params, 'doors', 2, 0, 4)
  const bay = w * 0.38
  const y1 = h - top
  const b = Math.min(1.8, w * 0.03, (y1 - lg) * 0.1) // grosor de tablero
  const per = Math.max(1, Math.round(doors / 2)) // puertas por lado
  const g = useMemo(() => {
    const zi = zf - 2.3
    const boards: BufferGeometry[] = [
      box([-X + 0.4, X - 0.4], [lg, lg + b], [-Z, zi], 0.2),
      box([-X + 0.4 + b, X - 0.4 - b], [y1 - b, y1], [-Z, zi], 0.2),
      box([-X + 0.4, -X + 0.4 + b], [lg + b, y1], [-Z, zi], 0.2),
      box([X - 0.4 - b, X - 0.4], [lg + b, y1], [-Z, zi], 0.2),
    ]
    for (const s of [-1, 1]) boards.push(box([(s * bay) / 2 - b / 2, (s * bay) / 2 + b / 2], [lg + b, y1 - b], [-Z + 0.8, zf], 0.2))
    // canto que cierra el hueco al ras de las puertas
    boards.push(box([-bay / 2 + b / 2, bay / 2 - b / 2], [lg, lg + b], [zi - 0.5, zf], 0.2), box([-bay / 2 + b / 2, bay / 2 - b / 2], [y1 - b, y1], [zi - 0.5, zf], 0.2))
    const mid = (lg + y1) / 2
    const shelf = y1 - lg > 14 ? box([-bay / 2 + b / 2, bay / 2 - b / 2], [mid - b / 2, mid + b / 2], [-Z + 0.8, zf - 1.5], 0.2) : null
    const back = box([-X + 0.4 + b, X - 0.4 - b], [lg + b, y1 - b], [-Z + 0.1, -Z + 0.7], 0)
    const rt = Math.min(2.2, h * 0.05, Z * 0.2)
    const s = Math.min(2.6, h * 0.06, Z * 0.12)
    const feet = lg > 0.6 ? legs(corners(X - Math.min(9, X * 0.14) - s, Z - rt - s - Math.min(3, Z * 0.14)), lg + 0.2, { rt, rb: rt * 0.55, splay: s }) : null
    const dark = [-1, 1].map((k) => box(k < 0 ? [-X + 1, -bay / 2 - b / 2] : [bay / 2 + b / 2, X - 1], [lg + 0.6, y1 - 0.6], [zi - 0.4, zf - 1.85], 0))
    return { boards: fuse(boards), shelf, back, feet, dark: fuse(dark) }
  }, [X, Z, h, lg, y1, zf, b, bay])
  const list = doors > 0 ? [...grid([-X + 0.5, -bay / 2 - b / 2 - 0.2], [lg + 0.1, y1 - 0.3], per, 1), ...grid([bay / 2 + b / 2 + 0.2, X - 0.5], [lg + 0.1, y1 - 0.3], per, 1)] : []
  const hy = lg + (y1 - lg) * 0.5
  return (
    <>
      {g.feet && <Geo geometry={g.feet} at={O} c={isWoodColor(c) ? tint(c, 0.62) : isWoodColor(a) ? a : DARK} grain={1} />}
      <Geo geometry={g.boards} at={O} c={c} grain={0} />
      {g.shelf && <Geo geometry={g.shelf} at={O} c={c} grain={0} />}
      <Geo geometry={g.back} at={O} c={tint(c, 0.8)} grain={0} />
      <Top x={[-X, X]} z={[-Z, Z]} y={[y1, h]} c={a} />
      {list.length > 0 && (
        <>
          <Geo geometry={g.dark} at={O} c="#17181a" m="paint" shadow={false} />
          <Fronts list={list} zf={zf} c={tint(c, 1.05)} style="flat" grain={0} />
          <Handles bar={list.map(({ x }) => ({ x: (x[0] + x[1]) / 2 < 0 ? x[1] - 3.2 : x[0] + 3.2, y: hy, len: clamp(h * 0.34, 4, 16), vertical: true }))} zf={zf} c={isSteel(c) ? DARK : hardware} />
        </>
      )}
    </>
  )
}

/* ------------------------------------------------------------------- cama */
/**
 * Cama vestida. Madera: cabecero de marco con tablas y pie bajo; otros colores: cabecero acolchado en canales.
 * Los largueros van metidos para que la caída del edredón quede dentro del ancho. `pillows` = almohadas.
 */
export function Bed({ w, d, h, c, a, params }: MP) {
  const X = w / 2
  const Z = d / 2
  const wood = isWoodColor(c)
  const hb = clamp(d * 0.035, d * 0.015, 9)
  const lg = clamp(h * 0.08, h * 0.03, 9)
  const baseTop = h * 0.3
  const mt = h * 0.2
  const matTop = baseTop + mt
  const pillows = pInt(params, 'pillows', w > 130 ? 2 : 1, 0, 4)
  const g = useMemo(() => {
    const k = Math.min(1, X / 40, Z / 60, h / 60) // todo encoge en camas de muñecas
    const zh = -Z + hb
    const zfoot = Z - hb * 0.8
    const fb = h * (wood ? 0.38 : 0.36)
    const vert: BufferGeometry[] = []
    const horiz: BufferGeometry[] = []
    const padded: BufferGeometry[] = []
    if (wood) {
      const p = Math.min(8, w * 0.07) // postes
      const rail = Math.min(10, h * 0.09)
      for (const s of [-1, 1]) {
        vert.push(box(s < 0 ? [-X, -X + p] : [X - p, X], [0, h - 1.2 * k], [-Z, zh], 0.9 * k))
        vert.push(box(s < 0 ? [-X, -X + p] : [X - p, X], [0, fb - 1.2 * k], [zfoot, Z], 0.9 * k))
      }
      horiz.push(box([-X, X], [h - 3 * k, h], [-Z, zh], 1.1 * k)) // remate que corona los postes
      horiz.push(box([-X + p, X - p], [h - rail - 3 * k, h - 3 * k], [-Z + hb * 0.12, zh - hb * 0.12], 0.3))
      horiz.push(box([-X + p, X - p], [lg, baseTop + 5 * k], [-Z + hb * 0.12, zh - hb * 0.12], 0.3))
      // tablas verticales machihembradas
      const n = clamp(Math.round((w - 2 * p) / 13), 1, 18)
      const step = (w - 2 * p) / n
      for (let i = 0; i < n; i++) vert.push(box([-X + p + i * step + 0.12, -X + p + (i + 1) * step - 0.12], [baseTop, h - rail - 2 * k], [-Z + hb * 0.25, zh - hb * 0.32], 0.35 * k))
      horiz.push(box([-X + p, X - p], [lg, fb - 1.5 * k], [zfoot + hb * 0.12, Z - hb * 0.12], 0.4), box([-X, X], [fb - 2.4 * k, fb], [zfoot - 0.1, Z], 0.9 * k))
    } else {
      padded.push(move(channelPanel(w, h - lg, hb, clamp(Math.round(w / 15), 2, 14)), [0, (h + lg) / 2, -Z + hb / 2]))
      padded.push(move(channelPanel(w, fb - lg, hb * 0.8, 1), [0, (fb + lg) / 2, Z - hb * 0.4]))
      vert.push(legs(corners(X - 6 * k, Z - 4 * k), lg + 0.5, { rt: 2.6 * k, rb: 1.8 * k }))
    }
    const rx = X - 3.5 * k
    for (const s of [-1, 1]) (wood ? horiz : padded).push(box(s < 0 ? [-rx, -rx + 3 * k] : [rx - 3 * k, rx], [lg, baseTop], [zh - 0.5, zfoot + 0.5], wood ? 0.5 : 1.2 * k))
    const slats = box([-rx + 3 * k, rx - 3 * k], [baseTop - 5 * k, baseTop - 1 * k], [zh, zfoot], 0)

    const [mx, mz0, mz1] = [X - 3.7 * k, zh + 0.4 * k, zfoot - 0.6 * k]
    const mat = placeSoft(boxCushion(2 * mx, mt, mz1 - 2.4 * k - mz0, { r: Math.min(5, mt * 0.24), crown: 0.9 * k, bow: 0.003, crease: 0.25, piping: 0.4 * k, seed: 5, div: [10, 2, 14] }), [0, baseTop + mt / 2, (mz0 + mz1) / 2 - 1.2 * k])
    const top = matTop + clamp(h * 0.045, h * 0.02, 6)
    const y0 = Math.max(lg + 2 * k, baseTop - 7 * k)
    const z0 = zh + d * 0.3
    const dx = X - 1.4 * k
    const quilt = move(duvet(2 * dx, top - y0, mz1 - z0, { r: 6 * k, puff: 2.4 * k, fold: 0.9 * k }), [0, (top + y0) / 2, (mz1 + z0) / 2])
    // doblez: la vuelta del edredón, por encima y algo más corta de caída
    const [fx, fh] = [X - 0.35 * k, top + 1.6 * k - y0 - 3 * k]
    const turn = move(duvet(2 * fx, fh, d * 0.115, { r: 4 * k, puff: 1.4 * k, fold: 0.35 * k, seed: 11, div: [28, 4, 5] }), [0, top + 1.6 * k - fh / 2, z0 + d * 0.045])
    // almohadas: acostadas y recostadas en el cabecero
    const cw = (w - 8 * k) / Math.max(1, pillows)
    const pil = Array.from({ length: pillows }, (_, i) => {
      const p = placeSoft(pillow(Math.min(68, cw - 2 * k), Math.min(44, d * 0.21), Math.min(19, h * 0.17), { pinch: 0.03, edge: 0.42, crease: 0.07, seam: 0.25 * k, flat: 0.35, seed: i * 3 + 2 }), O, [-1.12, 0, (i % 2 ? -1 : 1) * 0.03])
      p.body.computeBoundingBox()
      const b = p.body.boundingBox!
      return placeSoft(p, [-X + 4 * k + cw * (i + 0.5), matTop - 1.6 * k - b.min.y, zh + 0.6 * k - b.min.z])
    })
    return {
      vert: vert.length ? fuse(vert) : null,
      horiz: horiz.length ? fuse(horiz) : null,
      padded: padded.length ? fuse(padded) : null,
      slats, mat, quilt, turn,
      pil: pil.length ? fuse(pil.flatMap((p) => [p.body, p.trim])) : null,
    }
  }, [X, Z, w, d, h, wood, hb, lg, baseTop, mt, matTop, pillows])
  const under = hslOf(a).l > 0.8 ? tint(a, 0.86) : mix(a, '#ffffff', 0.35)
  return (
    <>
      {g.vert && <Geo geometry={g.vert} at={O} c={wood ? c : '#4a3526'} grain={1} />}
      {g.horiz && <Geo geometry={g.horiz} at={O} c={c} grain={0} />}
      {g.padded && <Geo geometry={g.padded} at={O} c={c} m={isLeather(c) ? 'leather' : 'fabric'} />}
      <Geo geometry={g.slats} at={O} c="#8b7355" m="paint" />
      <Geo geometry={g.mat.body} at={O} c="#f2eee6" m="cotton" />
      <Geo geometry={g.mat.trim} at={O} c="#d9d3c6" m="cotton" shadow={false} />
      <Geo geometry={g.quilt} at={O} c={a} m="cotton" />
      <Geo geometry={g.turn} at={O} c={under} m="cotton" />
      {g.pil && <Geo geometry={g.pil} at={O} c="#faf8f3" m="cotton" />}
    </>
  )
}

export function Nightstand({ w, d, h, c, a, params }: MP) {
  const noLegs = pBool(params, 'noLegs', false)
  return (
    <Chest
      w={w} d={d} h={h} c={c} a={a}
      lg={noLegs ? 0 : clamp(h * 0.2, h * 0.05, 14)}
      top={clamp(h * 0.04, h * 0.02, 2.4)}
      rows={pInt(params, 'drawers', h >= 55 ? 2 : 1, 1, 4)}
      cols={1}
      knob
    />
  )
}
