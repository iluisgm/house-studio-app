import { OrbitControls } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { MOUSE, TOUCH, Vector3, type PerspectiveCamera } from 'three'
import { pointInPolygon } from '../../core/geometry/collision'
import type { Opening, PlacedItem, Room, Wall } from '../../core/types'
import { CM } from '../../core/units'
import { useUI } from '../../store/useUI'
import { isSettling } from '../capture'
import { useScene3D } from '../sceneStore'
import { lastWalk } from './walkShared'
import WalkControls, { type WalkStart } from './WalkControls'

/**
 * Camaras del visor 3D (Fase C), segun `useUI().cameraMode`:
 *  - orbit: orbita libre (como en la Fase A).
 *  - top:   perspectiva casi vertical (fov estrecho), pan con clic izquierdo, zoom con la rueda,
 *           clic derecho gira SOLO en el plano (la inclinacion queda bloqueada).
 *  - walk:  primera persona (WalkControls) con colision contra paredes.
 * Al cambiar de modo, o al reencuadrar (F / boton), la camara se interpola ~0.5 s.
 */

export interface Bounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
  height: number
  empty: boolean
}

interface Props {
  bounds: Bounds
  rooms: Room[]
  walls: Wall[]
  openings: Opening[]
  items: PlacedItem[]
}

interface Ctl {
  target: Vector3
  update: () => boolean | void
  minPolarAngle: number
  maxPolarAngle: number
  minDistance: number
  maxDistance: number
  screenSpacePanning: boolean
  mouseButtons: { LEFT: number; MIDDLE: number; RIGHT: number }
  touches: { ONE: number; TWO: number }
}

const FOV = { orbit: 45, top: 28, walk: 72 } as const
const ORBIT_MAX_POLAR = Math.PI * 0.495
/** Inclinacion (rad desde la vertical) de la vista "desde arriba": casi cenital pero sin degenerar. */
const TOP_POLAR = 0.04
const ANIM_S = 0.5

interface Anim {
  t: number
  fromPos: Vector3
  fromTarget: Vector3
  toPos: Vector3
  toTarget: Vector3
  lockTop: boolean
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

export default function CameraRig({ bounds, rooms, walls, openings, items }: Props) {
  const mode = useUI((s) => s.cameraMode)
  return (
    <>
      {mode !== 'walk' && <OrbitRig mode={mode} bounds={bounds} />}
      {mode === 'walk' && <WalkRig bounds={bounds} rooms={rooms} walls={walls} openings={openings} items={items} />}
    </>
  )
}

/** Punto y orientacion iniciales al caminar: centro de la habitacion mas grande (o de la casa). */
export function computeWalkStart(bounds: Bounds, rooms: Room[]): WalkStart {
  const cx = (bounds.minX + bounds.maxX) / 2
  const cy = (bounds.minY + bounds.maxY) / 2
  let best: Room | null = null
  for (const r of rooms) if (!best || r.area > best.area) best = r
  let x = cx
  let y = cy
  if (best) {
    if (pointInPolygon(best.centroid, best.polygon)) {
      x = best.centroid.x
      y = best.centroid.y
    } else {
      // centroide fuera (habitacion en L): usar el centro del primer lado hacia dentro
      const p = best.polygon
      x = p.reduce((a, q) => a + q.x, 0) / p.length
      y = p.reduce((a, q) => a + q.y, 0) / p.length
    }
  }
  // mirar hacia el centro de la casa; si ya esta ahi, hacia -y del plano (arriba en el editor 2D)
  const dx = cx - x
  const dy = cy - y
  const yaw = Math.hypot(dx, dy) > 60 ? Math.atan2(-dx, -dy) : 0
  return { x, y, yaw }
}

function WalkRig({ bounds, rooms, walls, openings, items }: Props) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera
  const start = useMemo(() => computeWalkStart(bounds, rooms), [bounds, rooms])
  useEffect(() => {
    camera.fov = FOV.walk
    camera.updateProjectionMatrix()
  }, [camera])
  return <WalkControls walls={walls} openings={openings} items={items} start={start} />
}

function OrbitRig({ mode, bounds }: { mode: 'orbit' | 'top'; bounds: Bounds }) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera
  const size = useThree((s) => s.size)
  const controls = useThree((s) => s.controls) as unknown as Ctl | null
  const fitNonce = useScene3D((s) => s.fitNonce)
  const dragging = useScene3D((s) => s.dragging)

  const latest = useRef({ bounds, size })
  useEffect(() => {
    latest.current = { bounds, size }
  })
  const anim = useRef<Anim | null>(null)
  const lastMode = useRef<string | null>(null)
  const lastWallsFlag = useRef<boolean | null>(null)

  const hasWalls = !bounds.empty

  useEffect(() => {
    if (!controls) return
    const { bounds: b, size: sz } = latest.current
    const prevMode = lastMode.current
    // la primera vez se salta directo; al volver de caminar (la rig se remonta) si se interpola
    const first = !lastWalk.valid && (prevMode === null || lastWallsFlag.current === null)
    const emptyToWalls = lastWallsFlag.current === false && hasWalls
    lastMode.current = mode
    lastWallsFlag.current = hasWalls

    // ---- configuracion de controles segun el modo
    controls.minDistance = 1
    controls.maxDistance = mode === 'top' ? 250 : 120
    if (mode === 'top') {
      controls.mouseButtons = { LEFT: MOUSE.PAN, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.ROTATE }
      controls.touches = { ONE: TOUCH.PAN, TWO: TOUCH.DOLLY_ROTATE }
      controls.screenSpacePanning = false
    } else {
      controls.mouseButtons = { LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN }
      controls.touches = { ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_PAN }
      controls.screenSpacePanning = true
    }
    // durante la interpolacion el rango de inclinacion queda libre (si no, update() la recorta)
    controls.minPolarAngle = 0
    controls.maxPolarAngle = ORBIT_MAX_POLAR

    // ---- objetivo
    camera.fov = FOV[mode]
    camera.updateProjectionMatrix()
    const sx = (b.maxX - b.minX) * CM
    const sz2 = (b.maxY - b.minY) * CM
    const hy = b.height * CM
    const cx = ((b.minX + b.maxX) / 2) * CM
    const cz = ((b.minY + b.maxY) / 2) * CM
    const vfov = (camera.fov * Math.PI) / 180
    const aspect = sz.width / Math.max(1, sz.height)
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect)
    const toPos = new Vector3()
    const toTarget = new Vector3()
    if (mode === 'top') {
      const dist = Math.max(sz2 / 2 / Math.tan(vfov / 2), sx / 2 / Math.tan(hfov / 2)) * 1.08 + hy
      const d = Math.max(4, Math.min(240, dist))
      toTarget.set(cx, 0, cz)
      toPos.set(cx, d * Math.cos(TOP_POLAR), cz + d * Math.sin(TOP_POLAR))
    } else {
      const radius = Math.max(2, Math.hypot(sx, sz2, hy) / 2)
      const cy = hy * 0.35
      const dist = (radius / Math.sin(Math.min(vfov, hfov) / 2)) * 0.95
      const dir = { x: 0.5, y: 0.62, z: 0.9 }
      const dl = Math.hypot(dir.x, dir.y, dir.z)
      toTarget.set(cx, cy, cz)
      toPos.set(cx + (dir.x / dl) * dist, cy + (dir.y / dl) * dist, cz + (dir.z / dl) * dist)
    }

    // ---- origen (desde donde se interpola)
    const fromPos = camera.position.clone()
    const fromTarget = controls.target.clone()
    if (lastWalk.valid) {
      fromPos.copy(lastWalk.pos)
      fromTarget.copy(lastWalk.pos).addScaledVector(lastWalk.dir, 2)
      lastWalk.valid = false
    }

    const lockTop = mode === 'top'
    if (first || emptyToWalls) {
      camera.position.copy(toPos)
      controls.target.copy(toTarget)
      controls.update()
      anim.current = null
      if (lockTop) {
        controls.minPolarAngle = TOP_POLAR
        controls.maxPolarAngle = TOP_POLAR
      }
    } else {
      camera.position.copy(fromPos)
      controls.target.copy(fromTarget)
      controls.update()
      anim.current = { t: 0, fromPos, fromTarget, toPos, toTarget, lockTop }
    }
  }, [controls, camera, mode, fitNonce, hasWalls])

  useFrame((_, dt) => {
    const a = anim.current
    if (!a || !controls) return
    a.t = isSettling() ? 1 : Math.min(1, a.t + Math.min(dt, 0.05) / ANIM_S)
    const k = ease(a.t)
    camera.position.lerpVectors(a.fromPos, a.toPos, k)
    controls.target.lerpVectors(a.fromTarget, a.toTarget, k)
    controls.update()
    if (a.t >= 1) {
      anim.current = null
      if (a.lockTop) {
        controls.minPolarAngle = TOP_POLAR
        controls.maxPolarAngle = TOP_POLAR
        controls.update()
      }
    }
  })

  return (
    <OrbitControls
      makeDefault
      enableDamping
      dampingFactor={0.12}
      enabled={!dragging}
    />
  )
}
