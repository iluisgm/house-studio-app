import { PerformanceMonitor } from '@react-three/drei'
import { Canvas } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import { NeutralToneMapping } from 'three'
import { detectRooms } from '../core/geometry/rooms'
import { useProject } from '../store/useProject'
import { useUI } from '../store/useUI'
import CameraRig from './cameras/CameraRig'
import WalkHud from './cameras/WalkHud'
import { CaptureProbe } from './capture'
import Compass from './compass/Compass'
import HeadingProbe from './compass/HeadingProbe'
import WallLabels from './compass/WallLabels'
import Floors3D, { Ceiling3D } from './floors/Floors3D'
import Items3D from './items/Items3D'
import Lighting from './lighting/Lighting'
import Neighborhood from './neighborhood/Neighborhood'
import PostFX from './post/PostFX'
import SceneCm from './SceneCm'
import { useScene3D } from './sceneStore'
import { isTypingTarget } from './util'
import PointerWallsProbe from './walls/PointerWallsProbe'
import Walls3D from './walls/Walls3D'

const FULL_DPR = Math.min(2, Math.max(1, window.devicePixelRatio || 1))

/** Caja de la casa en cm del plano usada si todavia no hay paredes. */
const DEFAULT_BOX = { minX: 0, minY: 0, maxX: 600, maxY: 400 }

/**
 * Visor 3D de la casa (modo Casa). Llena su contenedor.
 * Fase A: paredes + huecos, pisos por habitacion, techo opcional, sol/cielo y camara de orbita.
 */
export default function Scene3D() {
  const house = useProject((s) => s.project.house)
  const wallView = useUI((s) => s.wallView)
  const cameraMode = useUI((s) => s.cameraMode)
  const showCeiling = useUI((s) => s.showCeiling)
  const showWallLabels = useUI((s) => s.showWallLabels)
  const selection = useUI((s) => s.selection)

  // 'Corte' y 'Al pasar' solo tienen sentido en orbita: caminando o desde arriba las paredes se ven completas.
  const effectiveWallView = cameraMode !== 'orbit' && wallView !== 'low' ? 'full' : wallView

  const rooms = useMemo(() => detectRooms(house.walls), [house.walls])

  const bounds = useMemo(() => {
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    let height = 0
    for (const w of house.walls) {
      if (![w.a.x, w.a.y, w.b.x, w.b.y].every(Number.isFinite)) continue
      const t = (w.thickness || 0) / 2
      minX = Math.min(minX, w.a.x - t, w.b.x - t)
      maxX = Math.max(maxX, w.a.x + t, w.b.x + t)
      minY = Math.min(minY, w.a.y - t, w.b.y - t)
      maxY = Math.max(maxY, w.a.y + t, w.b.y + t)
      height = Math.max(height, w.height || 0)
    }
    if (!Number.isFinite(minX)) return { ...DEFAULT_BOX, height: house.wallHeight || 250, empty: true }
    return { minX, minY, maxX, maxY, height: height || house.wallHeight || 250, empty: false }
  }, [house.walls, house.wallHeight])

  const center = useMemo(() => ({ x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 }), [bounds])
  // caja estable para los pisos (solo cambia si cambian los valores)
  const box = useMemo(
    () => ({ minX: bounds.minX, minY: bounds.minY, maxX: bounds.maxX, maxY: bounds.maxY }),
    [bounds.minX, bounds.minY, bounds.maxX, bounds.maxY],
  )

  // Atajo F: reencuadrar (solo con el puntero sobre el visor)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.key.toLowerCase() !== 'f') return
      if (isTypingTarget(e.target) || !useScene3D.getState().pointerInside) return
      useScene3D.setState((s) => ({ fitNonce: s.fitNonce + 1 }))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // el Canvas repone su `dpr` cada vez que este componente se dibuja: la escala vive aquí y no dentro
  const [scale, setScale] = useState(1)

  // Un clic en el vacio deselecciona (pero no el final de un arrastre de camara).
  const down = useRef<{ x: number; y: number } | null>(null)

  return (
    <div
      style={{ position: 'relative', width: '100%', height: '100%', minHeight: 0, overflow: 'hidden' }}
      onPointerEnter={() => useScene3D.setState({ pointerInside: true })}
      onPointerLeave={() => useScene3D.setState({ pointerInside: false })}
      onPointerDown={(e) => {
        down.current = { x: e.clientX, y: e.clientY }
      }}
    >
      <Canvas
        shadows="percentage"
        dpr={FULL_DPR * scale}
        gl={{ toneMapping: NeutralToneMapping, toneMappingExposure: 1, powerPreference: 'high-performance' }}
        camera={{ position: [8, 7, 10], fov: 45, near: 0.1, far: 1200 }}
        onPointerMissed={(e) => {
          const d = down.current
          if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) return
          if (useUI.getState().placingCatalogId) return
          useUI.getState().select(null)
        }}
      >
        <Lighting bounds={bounds} />

        <Neighborhood bounds={bounds} rooms={rooms} walls={house.walls} openings={house.openings} />

        <SceneCm>
          <Floors3D rooms={rooms} bounds={box} roomSettings={house.roomSettings} defaultFloor={house.defaultFloor} />
          <Walls3D
            walls={house.walls}
            openings={house.openings}
            wallColor={house.wallColor}
            mode={effectiveWallView}
            selection={selection}
            center={center}
            rooms={rooms}
            roomSettings={house.roomSettings}
          />
          {effectiveWallView === 'pointer' && <PointerWallsProbe rooms={rooms} />}
          <Items3D />
          {showCeiling && cameraMode !== 'top' && <Ceiling3D rooms={rooms} bounds={box} height={bounds.height} />}
        </SceneCm>

        <CameraRig bounds={bounds} rooms={rooms} walls={house.walls} openings={house.openings} items={house.items} />
        <HeadingProbe />
        <PostFX />
        <CaptureProbe />
        {/* si el equipo va justo (otro programa pesado abierto) baja la resolución del dibujo y la recupera después */}
        <PerformanceMonitor factor={1} step={0.25} bounds={() => [36, 54]} onChange={({ factor }) => setScale(0.6 + 0.4 * factor)} />
        {showWallLabels && cameraMode !== 'walk' && <WallLabels rooms={rooms} walls={house.walls} occlude={cameraMode === 'orbit' && wallView !== 'low'} />}
      </Canvas>
      <Compass />
      {cameraMode === 'walk' && <WalkHud />}
    </div>
  )
}
