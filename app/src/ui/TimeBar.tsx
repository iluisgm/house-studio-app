import { Eye, Footprints, Layers, Lightbulb, LightbulbOff, Moon, Pause, Play, Rotate3d, Square, Sun, Sunrise, Sunset } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { CameraMode, LightsMode, WallView } from '../core/types'
import { fmtTime, isNight } from '../core/units'
import { useProject } from '../store/useProject'
import { useUI } from '../store/useUI'

const CAMERAS: { id: CameraMode; label: string; icon: React.ReactNode }[] = [
  { id: 'orbit', label: 'Órbita', icon: <Rotate3d size={16} /> },
  { id: 'top', label: 'Desde arriba', icon: <Square size={16} /> },
  { id: 'walk', label: 'Caminar', icon: <Footprints size={16} /> },
]
const WALLS: { id: WallView; label: string; title: string }[] = [
  { id: 'cutaway', label: 'Corte', title: 'Se bajan solas las paredes que tapan la cámara' },
  { id: 'pointer', label: 'Al pasar', title: 'Se baja la pared por la que pasas el mouse. Mantén Ctrl para que se queden abajo y sumar varias' },
  { id: 'full', label: 'Completas', title: 'Todas las paredes en pie' },
  { id: 'low', label: 'Bajas', title: 'Todas las paredes a 60 cm' },
]
const LIGHTS: Record<LightsMode, string> = { auto: 'Luces: auto', on: 'Luces: encendidas', off: 'Luces: apagadas' }
const NEXT_LIGHT: Record<LightsMode, LightsMode> = { auto: 'on', on: 'off', off: 'auto' }

/** Controles flotantes de la vista 3D: cámara, paredes, y el reloj de día/noche. */
export default function TimeBar() {
  const env = useProject((s) => s.project.environment)
  const setEnv = useProject((s) => s.setEnvironment)
  const cameraMode = useUI((s) => s.cameraMode)
  const wallView = useUI((s) => s.wallView)
  const showCeiling = useUI((s) => s.showCeiling)
  const setUI = useUI((s) => s.set)
  const [playing, setPlaying] = useState(false)
  const raf = useRef(0)

  // Animación del día: 24 h en ~40 s.
  useEffect(() => {
    if (!playing) return
    let last = performance.now()
    const tick = (now: number) => {
      const dt = (now - last) / 1000
      last = now
      const t = (useProject.getState().project.environment.timeOfDay + dt * 0.6) % 24
      useProject.getState().setEnvironment({ timeOfDay: t })
      raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf.current)
  }, [playing])

  const night = isNight(env)

  return (
    <>
      <div className="viewopts panel pop-in">
        <div className="segmented">
          {CAMERAS.map((c) => (
            <button key={c.id} className={cameraMode === c.id ? 'active' : ''} title={c.label} onClick={() => setUI({ cameraMode: c.id })}>
              {c.icon}
              <span className="viewopts-label">{c.label}</span>
            </button>
          ))}
        </div>
        <div className="segmented" title="Cómo se ven las paredes">
          <span className="viewopts-icon">
            <Layers size={15} />
          </span>
          {WALLS.map((w) => (
            <button key={w.id} className={wallView === w.id ? 'active' : ''} title={w.title} onClick={() => setUI({ wallView: w.id })}>
              {w.label}
            </button>
          ))}
        </div>
        <button className={`chip ${showCeiling ? 'active' : ''}`} onClick={() => setUI({ showCeiling: !showCeiling })}>
          <Eye size={14} /> Techo
        </button>
      </div>

      <div className={`timebar panel pop-in ${night ? 'is-night' : ''}`}>
        <button className="icon-btn" title={playing ? 'Pausar' : 'Reproducir el día'} onClick={() => setPlaying((p) => !p)}>
          {playing ? <Pause size={18} /> : <Play size={18} />}
        </button>
        <span className="timebar-orb" aria-hidden>
          {night ? <Moon size={18} /> : <Sun size={18} />}
        </span>
        <div className="timebar-main">
          <div className="timebar-head">
            <strong>{fmtTime(env.timeOfDay)}</strong>
            <span className="timebar-quick">
              <button className="chip" title="Amanecer" onClick={() => setEnv({ timeOfDay: 6.75 })}>
                <Sunrise size={13} />
              </button>
              <button className="chip" title="Mediodía" onClick={() => setEnv({ timeOfDay: 12 })}>
                <Sun size={13} />
              </button>
              <button className="chip" title="Atardecer" onClick={() => setEnv({ timeOfDay: 18 })}>
                <Sunset size={13} />
              </button>
              <button className="chip" title="Noche" onClick={() => setEnv({ timeOfDay: 21.5 })}>
                <Moon size={13} />
              </button>
            </span>
          </div>
          <input
            className="timebar-slider"
            type="range"
            min={0}
            max={24}
            step={0.25}
            value={env.timeOfDay}
            aria-label="Hora del día"
            onChange={(e) => setEnv({ timeOfDay: Number(e.target.value) })}
          />
        </div>
        <button className="icon-btn" title={`${LIGHTS[env.lights]} (clic para cambiar)`} onClick={() => setEnv({ lights: NEXT_LIGHT[env.lights] })}>
          {env.lights === 'off' ? <LightbulbOff size={18} /> : <Lightbulb size={18} />}
          <small className="timebar-lightmode">{env.lights === 'auto' ? 'auto' : env.lights === 'on' ? 'on' : 'off'}</small>
        </button>
      </div>
    </>
  )
}
