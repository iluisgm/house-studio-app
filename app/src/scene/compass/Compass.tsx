import { useEffect, useRef } from 'react'
import { cardinalAt, sectorOf } from '../../core/orientation'
import { useProject } from '../../store/useProject'
import { useUI } from '../../store/useUI'
import { useScene3D } from '../sceneStore'
import './compass.css'

const MARKS = [
  { deg: 0, letter: 'N' },
  { deg: 90, letter: 'E' },
  { deg: 180, letter: 'S' },
  { deg: 270, letter: 'O' },
]
const TICKS = Array.from({ length: 24 }, (_, i) => i * 15).filter((d) => d % 90 !== 0)

/**
 * Brújula del visor 3D: arriba queda hacia donde mira la cámara y la rosa gira con ella.
 * Clic: mostrar u ocultar las letras de las paredes (WallLabels).
 */
export default function Compass() {
  const northDeg = useProject((s) => s.project.environment.northDeg) || 0
  const facing = useScene3D((s) => sectorOf(s.viewBearing - northDeg))
  const walking = useUI((s) => s.cameraMode === 'walk')
  const showLabels = useUI((s) => s.showWallLabels)
  const dial = useRef<SVGGElement>(null)

  // Giro directo sobre el SVG: la cámara cambia en cada cuadro y no hace falta volver a renderizar.
  useEffect(() => {
    const paint = (viewBearing: number) => {
      const heading = viewBearing - northDeg
      dial.current?.setAttribute('transform', `rotate(${-heading})`)
      dial.current?.querySelectorAll<SVGTextElement>('[data-deg]').forEach((t) => {
        t.setAttribute('transform', `rotate(${heading - Number(t.dataset.deg)})`)
      })
    }
    paint(useScene3D.getState().viewBearing)
    return useScene3D.subscribe((s, prev) => {
      if (s.viewBearing !== prev.viewBearing) paint(s.viewBearing)
    })
  }, [northDeg])

  const text = `Mirando al ${cardinalAt(facing).name}`
  const action = showLabels ? 'Ocultar las letras de las paredes' : 'Mostrar las letras de las paredes'
  return (
    <button
      type="button"
      className="s3d-compass pop-in"
      disabled={walking}
      title={walking ? undefined : action}
      aria-label={walking ? text : `${text}. ${action}`}
      onClick={() => useUI.getState().set({ showWallLabels: !showLabels })}
    >
      <svg viewBox="-50 -50 100 100" aria-hidden>
        <circle r="45" className="s3d-compass-face" />
        <g ref={dial}>
          {TICKS.map((d) => (
            <line key={d} y1={-41} y2={d % 45 === 0 ? -34 : -37} transform={`rotate(${d})`} className="s3d-compass-tick" />
          ))}
          <path d="M0 -19 L6 0 L-6 0 Z" className="s3d-compass-north" />
          <path d="M0 19 L6 0 L-6 0 Z" className="s3d-compass-south" />
          {MARKS.map((m) => (
            <g key={m.deg} transform={`rotate(${m.deg}) translate(0 -29)`}>
              <text data-deg={m.deg} textAnchor="middle" dominantBaseline="central" className={m.deg === 0 ? 'is-north' : undefined}>
                {m.letter}
              </text>
            </g>
          ))}
        </g>
        <path d="M0 -37 L7.5 -50 L-7.5 -50 Z" className="s3d-compass-pointer" />
      </svg>
      <span className="s3d-compass-text">{text}</span>
    </button>
  )
}
