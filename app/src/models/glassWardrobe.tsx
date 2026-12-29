import { useFrame } from '@react-three/fiber'
import { useMemo, useRef, useState } from 'react'
import type { BufferGeometry, Group } from 'three'
import { clamp } from '../core/units'
import { hardware, Top } from './carcass'
import { box, fuse, isSteel, rod, tint } from './geo'
import { DARK, Geo, isWoodColor, pInt } from './kit'
import type { MP, Vec3 } from './kit'
import { bars, shoes, type Shoe } from './parts'
import { CLOTHES, wear } from './wear'

const O: Vec3 = [0, 0, 0]
const BOARD = 1.8
/** Lo que monta una lámina sobre la otra en el centro. */
const OVERLAP = 3

/**
 * Armario corredizo de cristal (`wardrobe`, style 'glassSliding'): mismo cuerpo y mismo tirador que el armario corredizo de
 * puertas, pero al frente lleva dos láminas de cristal enteras que corren por rieles, una delante de la otra, y dejan ver
 * lo de adentro. El vidrio toma el tono del color de detalle (`a`).
 * `slide`: 0 cerrado · 1 abierto a la derecha · -1 abierto a la izquierda. Los tiradores van en los extremos: en el centro
 * chocarían con la otra lámina al correr.
 */
export function GlassWardrobe({ w, d, h, c, a, params }: MP) {
  const X = w / 2
  const Z = d / 2
  const plinth = clamp(h * 0.03, h * 0.02, 8)
  const crown = clamp(h * 0.02, h * 0.01, 4.5)
  const front = Z - 1.8 // el tirador sobresale 1,8 y queda dentro del fondo, como en los demás armarios
  const y0 = plinth + BOARD
  const y1 = h - crown
  const slide = pInt(params, 'slide', 0, -1, 1)
  // plano de cada lámina: la izquierda corre por delante
  const zA: [number, number] = [front - 0.8, front]
  const zB: [number, number] = [front - 2.6, front - 1.8]
  const zIn = front - 4.2 // hasta donde llega lo de adentro

  const g = useMemo(() => {
    const vert: BufferGeometry[] = [box([-X + 0.4, -X + 0.4 + BOARD], [plinth, y1], [-Z, front], 0.3), box([X - 0.4 - BOARD, X - 0.4], [plinth, y1], [-Z, front], 0.3)]
    const xi: [number, number] = [-X + 0.4 + BOARD, X - 0.4 - BOARD]
    const mid = BOARD / 2
    vert.push(box([-mid, mid], [y0, y1], [-Z + 1, zIn], 0.2))
    const horiz: BufferGeometry[] = [box(xi, [plinth, y0], [-Z, front], 0.3)]
    const H = y1 - y0

    // izquierda: tubo con ropa, un estante arriba y zapatos abajo · derecha: estantes y dos gavetas
    const shelfTop = y1 - Math.min(34, H * 0.18)
    horiz.push(box([xi[0], -mid], [shelfTop - BOARD, shelfTop], [-Z + 1, zIn], 0.2))
    const drawerH = Math.min(18, H * 0.1)
    const drawersTop = y0 + 2 * drawerH + 1
    horiz.push(box([mid, xi[1]], [drawersTop, drawersTop + BOARD], [-Z + 1, zIn], 0.2))
    const bays = clamp(Math.round((y1 - drawersTop) / 36), 2, 6)
    const bay = (y1 - drawersTop - BOARD) / bays
    const levels = Array.from({ length: bays }, (_, i) => drawersTop + BOARD + i * bay)
    for (const y of levels.slice(1)) horiz.push(box([mid, xi[1]], [y - BOARD, y], [-Z + 1, zIn], 0.2))
    const drawers = [0, 1].map((i) => box([mid + 0.4, xi[1] - 0.4], [y0 + 0.4 + i * drawerH, y0 + (i + 1) * drawerH], [zIn - 2, zIn - 0.2], 0.3))

    const rodY = shelfTop - BOARD - 5
    const metal: BufferGeometry[] = [rod([xi[0], rodY, 0], [-mid, rodY, 0], 1.2, { seg: 18 })]
    for (const x of [xi[0], -mid - 0.8]) metal.push(box([x, x + 0.8], [rodY - 2.2, rodY + 2.2], [-2.2, 2.2], 0.3)) // soportes del tubo

    // ropa colgada y doblada
    const bw = Math.min(26, (xi[1] - mid) / 2 - 3)
    const piles = levels.flatMap((y, i) =>
      bw < 8 ? [] : [0, 1].map((k) => {
        const x = mid + ((k + 0.5) * (xi[1] - mid)) / 2
        return { x: [x - bw / 2, x + bw / 2] as [number, number], y, z: [zIn - 36, zIn - 4] as [number, number], n: Math.min((i === levels.length - 1 ? 2 : 4) - ((k + i) % 2), Math.max(0, Math.floor((bay - 8) / 4.4))) }
      }),
    )
    const clothes = wear([{ x: [xi[0] + 4, -mid - 3], y: rodY, floor: y0 + 18, wide: Math.min(46, d - 12) }], piles, w * 3 + h)
    metal.push(...clothes.hooks)
    const pairs: Shoe[] = []
    for (let x = xi[0] + 12; x < -mid - 10; x += 22) for (const q of [-1, 1]) pairs.push({ x: x + q * 4.9, y: y0, z: 4, len: Math.min(27, d - 20), high: 9, tone: pairs.length % 4 < 2 ? 0 : 1 })

    // rieles y láminas
    const rails = [box(xi, [y0, y0 + 0.9], [zB[0] - 0.4, front], 0.15), box(xi, [y1 - 3, y1], [zB[0] - 0.4, zB[0] - 0.1], 0), box(xi, [y1 - 3, y1], [front - 0.35, front], 0.1)]
    return {
      vert: fuse(vert), horiz: fuse(horiz), drawers: fuse(drawers), metal: fuse(metal), rails: fuse(rails),
      back: box(xi, [y0, y1], [-Z, -Z + 1], 0),
      kick: box([-X + 1.4, X - 1.4], [0, plinth + 0.1], [-Z + 1, front - 5], 0),
      cloth: clothes.cloth,
      shoes: pairs.length ? shoes(pairs, 2) : null,
    }
  }, [X, Z, w, d, h, plinth, y0, y1, front, zIn])

  const xi = X - 0.4 - BOARD
  const wide = xi + OVERLAP / 2 // ancho de cada lámina
  const [yb, yt] = [y0 + 0.7, y1 - 0.4]
  const hl = clamp((yt - yb) * 0.14, 4, 32)
  const hy = yb + (yt - yb) * 0.45
  const pane = (s: 1 | -1, z: [number, number]) => {
    const [x0, x1] = s < 0 ? [-xi, -xi + wide] : [xi - wide, xi]
    // canto pulido del vidrio: se ve verde y opaco de lado
    const edge = [box([x0, x0 + 0.35], [yb, yt], z, 0), box([x1 - 0.35, x1], [yb, yt], z, 0), box([x0, x1], [yb, yb + 1.6], z, 0.1), box([x0, x1], [yt - 1.6, yt], z, 0.1)]
    return { sheet: box([x0 + 0.35, x1 - 0.35], [yb + 1.6, yt - 1.6], z, 0), edge: fuse(edge.slice(0, 2)), clamp: fuse(edge.slice(2)), pull: bars([{ x: s < 0 ? x0 + 4.5 : x1 - 4.5, y: hy, len: hl, vertical: true }], z[1], 1.8) }
  }
  const panes = useMemo(() => [pane(-1, zA), pane(1, zB)], [xi, wide, yb, yt, hy, hl, front])

  const left = useRef<Group>(null)
  const right = useRef<Group>(null)
  const travel = wide - OVERLAP - 8 // el tirador de atrás se detiene antes de tocar la lámina de delante
  const [start] = useState(() => [slide < 0 ? travel : 0, slide > 0 ? -travel : 0]) // al montar aparece ya abierto; después corre
  useFrame((_, dt) => {
    const k = 1 - Math.exp(-Math.min(dt, 0.05) * 7)
    for (const [ref, to] of [[left, slide < 0 ? travel : 0], [right, slide > 0 ? -travel : 0]] as const) {
      const p = ref.current?.position
      if (p && p.x !== to) p.x = Math.abs(to - p.x) < 0.05 ? to : p.x + (to - p.x) * k
    }
  })

  const m = isWoodColor(c) ? 'wood' : 'lacquer'
  const steel = isSteel(c) ? DARK : hardware
  return (
    <>
      <Geo geometry={g.kick} at={O} c={DARK} m="paint" />
      <Geo geometry={g.back} at={O} c={tint(c, 0.94)} m={m} grain={1} />
      <Geo geometry={g.vert} at={O} c={c} m={m} grain={1} />
      <Geo geometry={g.horiz} at={O} c={c} m={m} grain={0} />
      <Geo geometry={g.drawers} at={O} c={tint(c, 1.04)} m={m} grain={0} />
      <Top x={[-X, X]} z={[-Z, Z]} y={[y1, h]} c={isWoodColor(c) ? c : tint(c, 0.98)} r={1} />
      <Geo geometry={g.metal} at={O} c={hardware} m="metal" />
      <Geo geometry={g.rails} at={O} c={steel} m="metal" />
      {g.cloth.map((k, i) => k && <Geo key={i} geometry={k} at={O} c={CLOTHES[i]} m="cotton" />)}
      {g.shoes && (
        <>
          <Geo geometry={g.shoes.soles} at={O} c="#e9e6df" m="plastic" />
          {g.shoes.uppers.map((u, i) => u && <Geo key={i} geometry={u} at={O} c={i ? '#7a4a34' : '#2d2f36'} m="leather" />)}
        </>
      )}
      {panes.map((p, i) => (
        <group key={i} ref={i ? right : left} position-x={start[i]}>
          <Geo geometry={p.sheet} at={O} c={a} m="glass" />
          <Geo geometry={p.edge} at={O} c={tint(a, 0.72)} m="plastic" shadow={false} />
          <Geo geometry={p.clamp} at={O} c={steel} m="metal" />
          <Geo geometry={p.pull} at={O} c={steel} m="metal" />
        </group>
      ))}
    </>
  )
}
