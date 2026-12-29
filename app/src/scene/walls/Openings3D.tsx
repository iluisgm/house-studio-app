import type { ThreeEvent } from '@react-three/fiber'
import { createContext, memo, useContext, useMemo } from 'react'
import { MeshStandardMaterial, SphereGeometry } from 'three'
import type { Opening } from '../../core/types'
import { deg2rad } from '../../core/units'
import { glassMaterial } from '../../look/glass'
import { applySurface } from '../../look/surfaceMaterial'
import { isWoodColor } from '../../models/kit'
import { roundedBox, roundedCylinder } from '../../models/shapes'
import { useUI } from '../../store/useUI'
import { isClick, isShown } from '../util'
import { doorLeafGeometry } from './doorLeaf'

interface OpeningProps {
  opening: Opening
  /** Largo y grosor de la pared (cm). */
  wallLength: number
  thickness: number
  /** Altura de la pared (para recortar). */
  wallHeight: number
  selected: boolean
}

const FW = 5 // ancho del marco (cm)
const DOOR_OPEN_DEG = 25
const SASH = 4 // ancho del perfil de cada hoja de ventana

type V3 = [number, number, number]

/* -------------------------------------------------------------- materiales */
const mats = new Map<string, MeshStandardMaterial>()
/** Marcos y hojas: madera con veta si el color es de madera; si no, laca (puertas) o aluminio lacado (ventanas). */
function paint(color: string, finish: 'door' | 'alu', selected: boolean): MeshStandardMaterial {
  const key = `${color}|${finish}|${selected}`
  let m = mats.get(key)
  if (m) return m
  if (mats.size > 60) mats.clear()
  const wood = finish === 'door' && isWoodColor(color)
  m = new MeshStandardMaterial({ color, roughness: wood ? 0.4 : finish === 'alu' ? 0.38 : 0.36, metalness: finish === 'alu' ? 0.25 : 0 })
  if (selected) {
    m.emissive.set('#1f7cf2')
    m.emissiveIntensity = 0.45
  }
  applySurface(m, wood ? 'wood' : 'lacquer', wood ? { tint: 0.9, relief: 0.7, warm: 0.6 } : { macro: 0.02 })
  mats.set(key, m)
  return m
}
const GLASS = glassMaterial()
const STEEL = new MeshStandardMaterial({ color: '#c9ccd1', metalness: 1, roughness: 0.22 })
const SILL = applySurface(new MeshStandardMaterial({ color: '#f4f3ef', roughness: 0.25 }), 'stone', { tint: 0.35, relief: 0.3 })
const BALL = new SphereGeometry(1, 28, 20)

const Mat = createContext<MeshStandardMaterial>(STEEL)
/** Pieza de marco u hoja, con el canto matado. */
function Bar({ at, size, r = 0.4 }: { at: V3; size: V3; r?: number }) {
  return <mesh geometry={roundedBox(size[0], size[1], size[2], r)} material={useContext(Mat)} position={at} castShadow receiveShadow />
}

/**
 * Marco, vidrio y hoja de un hueco, en coordenadas LOCALES de la pared
 * (x a lo largo de a→b, y altura, z sobre wallNormal).
 * Convencion de puertas (igual que el editor 2D): sin `flip` la hoja abre hacia +wallNormal;
 * `hingeLeft` = bisagra del lado de wall.a.
 */
function Opening3DImpl({ opening: o, wallLength, thickness, wallHeight, selected }: OpeningProps) {
  const isDoor = o.type === 'door'
  const color = o.color ?? (isDoor ? '#f4f4f2' : '#1c1c1e')
  const mat = useMemo(() => paint(color, isDoor ? 'door' : 'alu', selected), [color, isDoor, selected])
  const x0 = Math.max(2, o.offset - o.width / 2)
  const x1 = Math.min(wallLength - 2, o.offset + o.width / 2)
  const w = x1 - x0
  const sill = Math.max(0, o.sill || 0)
  const h = Math.min(wallHeight - sill, o.height)
  if (!(w > 4) || !(h > 4)) return null
  const style = o.style ?? (isDoor ? 'hinged' : 'sliding')
  if (isDoor && style === 'open') return null

  const cx = (x0 + x1) / 2
  // el marco sobresale un poco mas que el zocalo y el azulejo
  const depth = thickness + 3

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (!isClick(e) || !isShown(e.object) || useUI.getState().placingCatalogId) return
    e.stopPropagation()
    useUI.getState().select({ type: 'opening', id: o.id })
  }

  const innerW = w - 2 * FW
  const innerH = isDoor ? h - FW : h - 2 * FW

  return (
    <Mat.Provider value={mat}>
      <group onClick={onClick}>
        {/* jambas y cabezal */}
        <Bar at={[x0 + FW / 2, sill + h / 2, 0]} size={[FW, h, depth]} r={0.6} />
        <Bar at={[x1 - FW / 2, sill + h / 2, 0]} size={[FW, h, depth]} r={0.6} />
        <Bar at={[cx, sill + h - FW / 2, 0]} size={[w, FW, depth]} r={0.6} />
        {!isDoor && (
          <>
            <Bar at={[cx, sill + FW / 2, 0]} size={[w, FW, depth]} r={0.6} />
            {/* repisa de piedra */}
            <mesh geometry={roundedBox(w + 6, 2.4, thickness + 5, 0.9)} material={SILL} position={[cx, sill - 0.8, 0]} castShadow receiveShadow />
            {innerW > 12 && innerH > 12 && <Sashes sliding={style === 'sliding'} x0={x0 + FW} x1={x1 - FW} y0={sill + FW} h={innerH} />}
          </>
        )}
        {isDoor && innerW > 4 && innerH > 4 && <DoorLeaf opening={o} style={style} x0={x0 + FW} x1={x1 - FW} y0={sill} height={innerH} thickness={thickness} wood={isWoodColor(color)} />}
      </group>
    </Mat.Provider>
  )
}

/** Hojas de la ventana: cada una con su perfil y su vidrio. Las correderas van en dos carriles. */
function Sashes({ sliding, x0, x1, y0, h }: { sliding: boolean; x0: number; x1: number; y0: number; h: number }) {
  const W = x1 - x0
  const pw = sliding ? W / 2 + SASH / 2 : W
  const y = y0 + h / 2
  const leaves = sliding ? [{ cx: x0 + pw / 2, z: -1.7 }, { cx: x1 - pw / 2, z: 1.7 }] : [{ cx: (x0 + x1) / 2, z: 0 }]
  return (
    <>
      {leaves.map(({ cx, z }, i) => (
        <group key={i} position={[cx, y, z]}>
          <Bar at={[-(pw - SASH) / 2, 0, 0]} size={[SASH, h, 3]} />
          <Bar at={[(pw - SASH) / 2, 0, 0]} size={[SASH, h, 3]} />
          <Bar at={[0, (h - SASH) / 2, 0]} size={[pw - SASH, SASH, 2.8]} />
          <Bar at={[0, -(h - SASH) / 2, 0]} size={[pw - SASH, SASH, 2.8]} />
          <mesh geometry={roundedBox(pw - SASH, h - SASH, 0.6, 0)} material={GLASS} renderOrder={2} />
          {/* tirador embutido */}
          {sliding && <mesh geometry={roundedBox(1.2, Math.min(16, h * 0.3), 1, 0.3)} material={STEEL} position={[(i ? 1 : -1) * (pw - SASH) / 2, 0, i ? 1.7 : -1.7]} />}
        </group>
      ))}
      {/* carril */}
      {sliding && <Bar at={[(x0 + x1) / 2, y0 + 0.5, 0]} size={[W, 1, 1]} r={0.2} />}
    </>
  )
}

/** Manilla de palanca (interiores) o pomo redondo (puerta de madera), por las dos caras de la hoja. */
function Handle({ x, y, toHinge, half, knob }: { x: number; y: number; toHinge: number; half: number; knob: boolean }) {
  const disc: V3 = [Math.PI / 2, 0, 0]
  return (
    <>
      {[1, -1].map((s) => (
        <group key={s} position={[x, y, s * half]}>
          <mesh geometry={roundedCylinder(2.6, 2.6, 0.9, 32, 0.3)} material={STEEL} position={[0, 0, s * 0.4]} rotation={disc} castShadow />
          <mesh geometry={roundedCylinder(0.95, 0.95, 4.4, 20, 0.2)} material={STEEL} position={[0, 0, s * 2.4]} rotation={disc} castShadow />
          {knob ? (
            <mesh geometry={BALL} material={STEEL} position={[0, 0, s * 5]} scale={[2.9, 2.9, 2.3]} castShadow />
          ) : (
            <mesh geometry={roundedBox(12, 1.9, 1.5, 0.7)} material={STEEL} position={[toHinge * 5, 0, s * 4.6]} castShadow />
          )}
          <mesh geometry={roundedCylinder(1.7, 1.7, 0.7, 24, 0.2)} material={STEEL} position={[0, -9, s * 0.3]} rotation={disc} />
        </group>
      ))}
    </>
  )
}

function DoorLeaf({
  opening: o,
  style,
  x0,
  x1,
  y0,
  height,
  thickness,
  wood,
}: {
  opening: Opening
  style: string
  x0: number
  x1: number
  y0: number
  height: number
  thickness: number
  wood: boolean
}) {
  const mat = useContext(Mat)
  const lw = x1 - x0
  const lh = height - 1
  const LT = 4 // grosor de la hoja
  const side = o.flip ? -1 : 1
  const leaf = (w: number, t: number, at: V3) => <mesh geometry={doorLeafGeometry(w, lh, t)} material={mat} position={at} castShadow receiveShadow />
  if (style === 'sliding') {
    const pw = lw / 2 + 2
    return (
      <>
        {leaf(pw, 3.4, [x0 + pw / 2, y0 + 1, -2.2])}
        {leaf(pw, 3.4, [x1 - pw / 2, y0 + 1, 2.2])}
      </>
    )
  }
  if (style === 'fixed') return leaf(lw, LT, [(x0 + x1) / 2, y0 + 1, 0])
  // abatible
  const hingeLeft = !!o.hingeLeft
  const hx = hingeLeft ? x0 : x1
  const dir = hingeLeft ? 1 : -1
  const pz = side * (thickness / 2 - LT / 2)
  const rotY = -side * dir * deg2rad(DOOR_OPEN_DEG)
  return (
    <group position={[hx, y0 + 1, pz]} rotation={[0, rotY, 0]}>
      {leaf(lw - 0.5, LT, [(dir * lw) / 2, 0, 0])}
      <Handle x={dir * (lw - 6.5)} y={Math.min(98, lh * 0.5)} toHinge={-dir} half={LT / 2} knob={wood} />
      {[0.12, 0.5, 0.88].map((t) => (
        <mesh key={t} geometry={roundedCylinder(0.9, 0.9, 9, 16, 0.2)} material={STEEL} position={[0, lh * t, (side * LT) / 2]} />
      ))}
    </group>
  )
}

export const Opening3D = memo(Opening3DImpl)
