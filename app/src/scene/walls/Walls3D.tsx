import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { memo, useEffect, useMemo, useRef } from 'react'
import { MeshStandardMaterial, type Group } from 'three'
import type { Opening, Room, RoomSettings, Selection, Vec2, Wall, WallView } from '../../core/types'
import { CM, rotationToY, wallAngle, wallLength } from '../../core/units'
import { applySurface } from '../../look/surfaceMaterial'
import { useUI } from '../../store/useUI'
import { loweredWalls, pointedWalls, sunkWalls } from '../sceneStore'
import { isClick, isShown, useDisposable } from '../util'
import { Baseboards } from './Baseboards'
import { faceSpans, type FaceSpan } from './faceSpans'
import { Opening3D } from './Openings3D'
import { buildWallGeometry, computeWallJoins, type WallJoin } from './wallGeometry'
import { bathTileTexture, buildTileGeometry, tileSpans } from './wallTiles'

/** Modo efectivo de paredes (cutaway se trata como full en walk/top). */
export type WallMode = WallView

export const CUTAWAY_HEIGHT = 12
export const LOW_HEIGHT = 60
/** Modo Al pasar: segundos que tarda la pared en hundirse o volver a subir. */
const SINK_SECONDS = 0.24
const STILL = window.matchMedia('(prefers-reduced-motion: reduce)').matches

interface WallsProps {
  walls: Wall[]
  openings: Opening[]
  wallColor: string
  mode: WallMode
  selection: Selection
  /** Centro de la casa (cm del plano) para decidir que paredes tapan. */
  center: Vec2
  rooms: Room[]
  roomSettings: Record<string, RoomSettings>
}

const EMPTY: Opening[] = []

export default function Walls3D({ walls, openings, wallColor, mode, selection, center, rooms, roomSettings }: WallsProps) {
  const joins = useMemo(() => computeWallJoins(walls), [walls])
  const tiles = useMemo(() => tileSpans(rooms, walls, roomSettings), [rooms, walls, roomSettings])
  const skirts = useMemo(() => faceSpans(rooms, walls, (r) => roomSettings[r.id]?.wallFinish !== 'bathTile'), [rooms, walls, roomSettings])
  const byWall = useMemo(() => {
    const m = new Map<string, Opening[]>()
    for (const o of openings) {
      const arr = m.get(o.wallId)
      if (arr) arr.push(o)
      else m.set(o.wallId, [o])
    }
    return m
  }, [openings])

  return (
    <group>
      {walls.map((w) => {
        if (!(wallLength(w) > 1)) return null
        const j = joins.get(w.id)
        return (
          <Wall3D
            key={w.id}
            wall={w}
            openings={byWall.get(w.id) ?? EMPTY}
            tiles={tiles.get(w.id)}
            skirts={skirts.get(w.id)}
            sPos={j?.sPos ?? 0}
            sNeg={j?.sNeg ?? 0}
            ePos={j?.ePos ?? wallLength(w)}
            eNeg={j?.eNeg ?? wallLength(w)}
            color={w.color ?? wallColor}
            mode={mode}
            selected={selection?.type === 'wall' && selection.id === w.id}
            selectedOpening={selection?.type === 'opening' ? selection.id : null}
            cx={center.x}
            cy={center.y}
          />
        )
      })}
    </group>
  )
}

interface WallProps {
  wall: Wall
  openings: Opening[]
  tiles?: FaceSpan[]
  skirts?: FaceSpan[]
  sPos: number
  sNeg: number
  ePos: number
  eNeg: number
  color: string
  mode: WallMode
  selected: boolean
  selectedOpening: string | null
  cx: number
  cy: number
}

const Wall3D = memo(function Wall3D({ wall, openings, tiles, skirts, sPos, sNeg, ePos, eNeg, color, mode, selected, selectedOpening, cx, cy }: WallProps) {
  const join: WallJoin = useMemo(() => ({ sPos, sNeg, ePos, eNeg }), [sPos, sNeg, ePos, eNeg])
  const L = wallLength(wall)
  const fullGeo = useDisposable(() => buildWallGeometry(wall, openings, join, mode === 'low' ? LOW_HEIGHT : undefined), [wall, openings, join, mode === 'low'])
  const cutGeo = useDisposable(() => buildWallGeometry(wall, EMPTY, join, CUTAWAY_HEIGHT), [wall, join])

  const fullRef = useRef<Group>(null)
  const cutRef = useRef<Group>(null)
  const lowered = useRef(false)
  /** Modo Al pasar: 0 = en pie, 1 = hundida hasta CUTAWAY_HEIGHT. */
  const sink = useRef(0)

  // Normal "hacia fuera" respecto del centro de la casa.
  const outward = useMemo(() => {
    const dx = (wall.b.x - wall.a.x) / (L || 1)
    const dy = (wall.b.y - wall.a.y) / (L || 1)
    const n = { x: -dy, y: dx }
    const mx = (wall.a.x + wall.b.x) / 2 - cx
    const my = (wall.a.y + wall.b.y) / 2 - cy
    const s = n.x * mx + n.y * my
    return { n, s, mx: mx + cx, my: my + cy }
  }, [wall, L, cx, cy])

  useEffect(
    () => () => {
      loweredWalls.delete(wall.id)
      sunkWalls.delete(wall.id)
    },
    [wall.id],
  )

  useFrame(({ camera }, dt) => {
    const full = fullRef.current
    const cut = cutRef.current
    if (!full || !cut) return
    const setLowered = (now: boolean) => {
      lowered.current = now
      full.visible = !now
      cut.visible = now
      if (now) loweredWalls.add(wall.id)
      else loweredWalls.delete(wall.id)
    }
    if (mode === 'pointer') {
      // viniendo de Corte, las que estaban bajadas suben con la misma animacion
      if (lowered.current && sink.current === 0) sink.current = 1
      const target = pointedWalls.has(wall.id) ? 1 : 0
      if (sink.current !== target) {
        const step = STILL ? 1 : Math.min(dt, 0.05) / SINK_SECONDS
        const k = target ? Math.min(1, sink.current + step) : Math.max(0, sink.current - step)
        sink.current = k
        // la pared se hunde entera en el piso: abajo del todo se ve igual que la tira de Corte
        const y = -Math.max(0, wall.height - CUTAWAY_HEIGHT) * k * k * (3 - 2 * k)
        full.position.y = y
        if (k > 0) sunkWalls.set(wall.id, y)
        else sunkWalls.delete(wall.id)
        if ((k === 1) !== lowered.current) setLowered(k === 1)
      }
      return
    }
    if (sink.current !== 0) {
      sink.current = 0
      full.position.y = 0
      sunkWalls.delete(wall.id)
    }
    if (mode !== 'cutaway') {
      if (lowered.current) setLowered(false)
      return
    }
    const camX = camera.position.x / CM
    const camY = camera.position.z / CM
    let vx = camX - cx
    let vy = camY - cy
    const vl = Math.hypot(vx, vy)
    let score = 0
    if (vl > 1) {
      vx /= vl
      vy /= vl
      let { n } = outward
      const { s } = outward
      if (Math.abs(s) < 5) {
        // pared que pasa por el centro: su cara "de fuera" es la que mira a la camara
        const sc = n.x * (camX - outward.mx) + n.y * (camY - outward.my)
        if (sc < 0) n = { x: -n.x, y: -n.y }
      } else if (s < 0) n = { x: -n.x, y: -n.y }
      score = n.x * vx + n.y * vy
      // ademas, si la camara esta casi encima, nada se baja
      const elev = camera.position.y / CM
      if (elev > vl * 3.5) score = 0
    }
    const was = lowered.current
    const now = was ? score > 0.15 : score > 0.3
    if (now !== was) setLowered(now)
  })

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (!isClick(e) || !isShown(e.object) || useUI.getState().placingCatalogId) return
    e.stopPropagation()
    useUI.getState().select({ type: 'wall', id: wall.id })
  }

  const material = useDisposable(() => {
    const m = new MeshStandardMaterial({ color, roughness: 0.9 })
    if (selected) {
      m.emissive.set('#1f7cf2')
      m.emissiveIntensity = 0.28
    }
    return applySurface(m, 'plaster', { tint: 0.5, macro: 0.012 })
  }, [color, selected])

  return (
    <group position={[wall.a.x, 0, wall.a.y]} rotation={[0, rotationToY(wallAngle(wall)), 0]}>
      <group ref={fullRef}>
        <mesh geometry={fullGeo} material={material} castShadow receiveShadow onClick={onClick} />
        {skirts && <Baseboards wall={wall} openings={openings} spans={skirts} onClick={onClick} />}
        {tiles && <Tiles wall={wall} openings={openings} spans={tiles} maxHeight={mode === 'low' ? LOW_HEIGHT : undefined} selected={selected} onClick={onClick} />}
        {mode !== 'low' &&
          openings.map((o) => (
            <Opening3D
              key={o.id}
              opening={o}
              wallLength={L}
              thickness={wall.thickness}
              wallHeight={wall.height}
              selected={selectedOpening === o.id}
            />
          ))}
      </group>
      <group ref={cutRef} visible={false}>
        <mesh geometry={cutGeo} material={material} castShadow receiveShadow onClick={onClick} />
        {/* en Al pasar la tira es la pared hundida: su zocalo ya quedo bajo el piso */}
        {skirts && mode === 'cutaway' && <Baseboards wall={wall} openings={EMPTY} spans={skirts} onClick={onClick} />}
      </group>
    </group>
  )
})

/** Azulejo sobre las caras de la pared que dan a una habitacion alicatada. */
function Tiles({ wall, openings, spans, maxHeight, selected, onClick }: { wall: Wall; openings: Opening[]; spans: FaceSpan[]; maxHeight?: number; selected: boolean; onClick: (e: ThreeEvent<MouseEvent>) => void }) {
  const geo = useDisposable(() => buildTileGeometry(wall, openings, spans, maxHeight), [wall, openings, spans, maxHeight])
  return (
    <mesh geometry={geo} receiveShadow onClick={onClick}>
      <meshPhysicalMaterial map={bathTileTexture()} bumpMap={bathTileTexture()} bumpScale={-1.2} roughness={0.36} clearcoat={0.6} clearcoatRoughness={0.12} emissive={selected ? '#1f7cf2' : '#000000'} emissiveIntensity={selected ? 0.28 : 0} />
    </mesh>
  )
}
