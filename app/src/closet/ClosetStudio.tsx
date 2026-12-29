import { useCallback, useEffect, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { NeutralToneMapping } from 'three'
import { OrbitControls } from '@react-three/drei'
import { DoorClosed, DoorOpen, Eye, EyeOff, Luggage, Plus, Rows3, Box as BoxIcon } from 'lucide-react'
import SceneCm from '../scene/SceneCm'
import { useProject } from '../store/useProject'
import { useUI } from '../store/useUI'
import ClosetElevation from './ClosetElevation'
import ClosetLeftPanel, { setActiveCloset } from './ClosetLeftPanel'
import '../scene/lighting/softShadows'
import StudioEnvironment from '../scene/lighting/StudioEnvironment'
import { CaptureProbe } from '../scene/capture'
import PostFX from '../scene/post/PostFX'
import ClosetModel3D from './ClosetModel3D'
import ClosetRightPanel from './ClosetRightPanel'
import { duplicateModule, nudgeModule, removeModuleOrGroup } from './actions'
import './closet.css'

type CenterView = 'front' | '3d' | 'both'
type DoorState = 'closed' | 'open' | 'hidden'

const isTypingTarget = (t: EventTarget | null) => {
  const el = t as HTMLElement | null
  if (!el || !el.tagName) return false
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable
}

export default function ClosetStudio() {
  const closets = useProject((s) => s.project.closets)
  const activeId = useUI((s) => s.activeClosetId)
  const selection = useUI((s) => s.selection)
  const [view, setView] = useState<CenterView>('both')
  const [doorState, setDoorState] = useState<DoorState>('closed')
  const [ceiling, setCeiling] = useState(false)
  const [loftStuff, setLoftStuff] = useState(true)

  const closet = closets.find((c) => c.id === activeId) ?? closets[0] ?? null
  const selectedId = closet && selection?.type === 'closetModule' && closet.modules.some((m) => m.id === selection.id) ? selection.id : null

  const select = useCallback((id: string | null) => {
    useUI.getState().select(id ? { type: 'closetModule', id } : null)
  }, [])

  // Atajos (sólo con el foco fuera de campos de texto). Ctrl+Z / Ctrl+Y los maneja el shell.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return
      const ui = useUI.getState()
      const proj = useProject.getState().project
      const c = proj.closets.find((x) => x.id === ui.activeClosetId) ?? proj.closets[0]
      if (!c) return
      const sel = ui.selection
      const id = sel?.type === 'closetModule' && c.modules.some((m) => m.id === sel.id) ? sel.id : null
      if (e.key === 'Escape') {
        if (id) ui.select(null)
        return
      }
      if (!id) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault()
        duplicateModule(c, id)
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        removeModuleOrGroup(c, id)
      } else if (e.key.startsWith('Arrow') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault()
        const step = e.shiftKey ? 10 : 1
        nudgeModule(c, id, e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0, e.key === 'ArrowDown' ? -step : e.key === 'ArrowUp' ? step : 0)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const cycleDoors = () => setDoorState((s) => (s === 'closed' ? 'open' : s === 'open' ? 'hidden' : 'closed'))

  return (
    <div className="clo-root">
      <ClosetLeftPanel closets={closets} closet={closet} />

      <main className="clo-center">
        <div className="clo-toolbar panel">
          <div className="segmented">
            {(
              [
                ['front', 'Frente'],
                ['3d', '3D'],
                ['both', 'Ambas'],
              ] as const
            ).map(([k, l]) => (
              <button key={k} className={view === k ? 'active' : ''} onClick={() => setView(k)}>
                {l}
              </button>
            ))}
          </div>
          <span className="clo-title">{closet ? closet.name : 'Sin closet'}</span>
          {closet && (view === '3d' || view === 'both') && (
            <div className="row">
              {closet.doors !== 'none' && (
                <button className="chip active" onClick={cycleDoors} title="Puertas: cerradas → abiertas → ocultas">
                  {doorState === 'closed' ? <DoorClosed size={13} /> : doorState === 'open' ? <DoorOpen size={13} /> : <EyeOff size={13} />}
                  {doorState === 'closed' ? 'Puertas cerradas' : doorState === 'open' ? 'Puertas abiertas' : 'Puertas ocultas'}
                </button>
              )}
              <button className={`chip${ceiling ? ' active' : ''}`} onClick={() => setCeiling((v) => !v)}>
                {ceiling ? <Eye size={13} /> : <EyeOff size={13} />} Techo
              </button>
              {closet.loftHeight != null && (
                <button className={`chip${loftStuff ? ' active' : ''}`} onClick={() => setLoftStuff((v) => !v)}>
                  <Luggage size={13} /> Maletas
                </button>
              )}
            </div>
          )}
        </div>

        {closet ? (
          <div className={`clo-views v-${view}`}>
            {view !== '3d' && (
              <div className="clo-view panel">
                <ClosetElevation closet={closet} selectedId={selectedId} onSelect={select} />
              </div>
            )}
            {view !== 'front' && (
              <div className="clo-view panel">
                <Closet3DView closet={closet} selectedId={selectedId} onSelect={select} doorState={doorState} ceiling={ceiling} loftStuff={loftStuff} />
              </div>
            )}
          </div>
        ) : (
          <div className="clo-empty panel">
            <Rows3 size={36} />
            <h3>Aún no tienes un closet</h3>
            <p className="hint">Crea uno con tus medidas reales para ir probando tubos, tablillas, gavetas y zapateras.</p>
            <button
              className="btn btn-primary"
              onClick={() => {
                const id = useProject.getState().addCloset()
                setActiveCloset(id)
              }}
            >
              <Plus size={15} /> Crear closet
            </button>
          </div>
        )}
      </main>

      <ClosetRightPanel closet={closet} selectedId={selectedId} />
    </div>
  )
}

function Closet3DView({
  closet,
  selectedId,
  onSelect,
  doorState,
  ceiling,
  loftStuff,
}: {
  closet: NonNullable<ReturnType<typeof useProject.getState>['project']['closets'][number]>
  selectedId: string | null
  onSelect: (id: string | null) => void
  doorState: DoorState
  ceiling: boolean
  loftStuff: boolean
}) {
  const W = closet.width * 0.01
  const H = closet.height * 0.01
  const D = closet.depth * 0.01
  const target: [number, number, number] = [W / 2, H * 0.45, D / 2]
  const camDist = Math.max(W, H) * 1.35 + 0.8
  return (
    <div className="clo-3d">
      <Canvas shadows="percentage" dpr={[1, 2]} gl={{ toneMapping: NeutralToneMapping, toneMappingExposure: 1 }} camera={{ position: [target[0] + camDist * 0.35, target[1] + camDist * 0.18, D + camDist], fov: 38, near: 0.05, far: 60 }}>
        <StudioEnvironment intensity={0.62} backdrop />
        <PostFX indoor />
        <CaptureProbe />
        <hemisphereLight args={['#ffffff', '#d9cfbd', 0.35]} />
        <directionalLight
          castShadow
          position={[W / 2 + 1.5, 3.6, D + 3]}
          intensity={2.2}
          shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-2.5}
          shadow-camera-right={2.5}
          shadow-camera-top={3}
          shadow-camera-bottom={-1}
          shadow-camera-near={0.5}
          shadow-camera-far={14}
          shadow-bias={-0.0003}
          shadow-normalBias={0.012}
          shadow-radius={4}
        />
        <pointLight position={[W / 2, Math.max(0.5, H - 0.2), D * 0.7]} intensity={5} distance={4} color="#fff1d6" />
        <SceneCm>
          <ClosetModel3D closet={closet} selectedId={selectedId} onSelect={onSelect} doorsOpen={doorState === 'open'} showDoors={doorState !== 'hidden'} showCeiling={ceiling} showLoftContents={loftStuff} />
        </SceneCm>
        <OrbitControls makeDefault target={target} enableDamping dampingFactor={0.12} minDistance={0.8} maxDistance={9} maxPolarAngle={Math.PI * 0.52} />
      </Canvas>
      <div className="clo-viewtag">
        <BoxIcon size={12} /> Vista 3D · arrastra para girar, rueda para acercar, clic en un módulo para seleccionarlo
      </div>
    </div>
  )
}
