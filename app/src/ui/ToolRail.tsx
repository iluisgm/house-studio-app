import { AppWindow, DoorOpen, Magnet, MousePointer2, PenLine, Ruler, RulerDimensionLine } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Tool } from '../core/types'
import { formatLength } from '../core/format'
import { useUnits } from '../store/useSettings'
import { useUI } from '../store/useUI'

const TOOLS: { id: Tool; label: string; icon: ReactNode; key: string }[] = [
  { id: 'select', label: 'Seleccionar y mover', icon: <MousePointer2 size={19} />, key: 'V' },
  { id: 'wall', label: 'Dibujar paredes', icon: <PenLine size={19} />, key: 'W' },
  { id: 'door', label: 'Puerta', icon: <DoorOpen size={19} />, key: 'D' },
  { id: 'window', label: 'Ventana', icon: <AppWindow size={19} />, key: 'N' },
  { id: 'measure', label: 'Medir', icon: <Ruler size={19} />, key: 'M' },
]

const SNAPS_METRIC = [0, 1, 5, 10, 25]
/** Imperial: libre, 1″, 6″, 1′ (guardados como su equivalente en cm). */
const SNAPS_IMPERIAL = [0, 2.54, 15.24, 30.48]

/** Barra flotante de herramientas de construcción (sobre el visor). */
export default function ToolRail() {
  const tool = useUI((s) => s.tool)
  const view = useUI((s) => s.view)
  const showDimensions = useUI((s) => s.showDimensions)
  const gridSnap = useUI((s) => s.gridSnap)
  const setUI = useUI((s) => s.set)
  const units = useUnits()
  const SNAPS = units === 'metric' ? SNAPS_METRIC : SNAPS_IMPERIAL
  const snapText = (g: number) => (g === 0 ? 'libre' : units === 'metric' ? String(g) : formatLength(g, units).replace(/\s/g, ''))
  const snapIdx = SNAPS.findIndex((g) => Math.abs(g - gridSnap) < 0.01)

  const pick = (t: Tool) => {
    // Las herramientas de dibujo viven en el plano: si estás en 3D puro, abrimos ambas vistas.
    const needsPlan = t !== 'select'
    setUI({ tool: t, placingCatalogId: null, view: needsPlan && view === '3d' ? 'split' : view })
  }

  return (
    <div className="toolrail panel pop-in">
      {TOOLS.map((t) => (
        <button key={t.id} className={`icon-btn ${tool === t.id ? 'active' : ''}`} title={t.label} aria-label={t.label} onClick={() => pick(t.id)}>
          {t.icon}
        </button>
      ))}
      <span className="toolrail-sep" />
      <button
        className={`icon-btn ${showDimensions ? 'active' : ''}`}
        title="Mostrar cotas"
        aria-label="Mostrar cotas"
        onClick={() => setUI({ showDimensions: !showDimensions })}
      >
        <RulerDimensionLine size={19} />
      </button>
      <button
        className="icon-btn toolrail-snap"
        title={`Ajuste a rejilla: ${gridSnap === 0 ? 'libre' : formatLength(gridSnap, units)} (clic para cambiar)`}
        aria-label="Ajuste a rejilla"
        onClick={() => setUI({ gridSnap: SNAPS[(snapIdx + 1) % SNAPS.length] })}
      >
        <Magnet size={17} />
        <small>{snapText(gridSnap)}</small>
      </button>
    </div>
  )
}
