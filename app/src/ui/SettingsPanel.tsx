import { Moon, Palette, Ruler, Settings2, Sun, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { formatArea, formatLength } from '../core/format'
import { useSettings } from '../store/useSettings'
import type { Units } from '../store/useSettings'

const OPTIONS: { id: Units; title: string; sub: string }[] = [
  { id: 'metric', title: 'Métrico', sub: 'cm, m' },
  { id: 'imperial', title: 'Imperial', sub: 'pies y pulgadas' },
]

/** Panel de Ajustes (popover bajo el logo). Preferencias de la persona, no del proyecto. */
export default function SettingsPanel({ onClose }: { onClose: () => void }) {
  const units = useSettings((s) => s.units)
  const setUnits = useSettings((s) => s.setUnits)
  const theme = useSettings((s) => s.theme)
  const setTheme = useSettings((s) => s.setTheme)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node | null
      if (!t || ref.current?.contains(t)) return
      // el clic en el logo (que ya alterna el panel) lo gestiona su propio botón
      if ((t as HTMLElement).closest?.('[data-settings-toggle]')) return
      onClose()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onDown)
    }
  }, [onClose])

  return (
    <div className="settings-pop panel" ref={ref} role="dialog" aria-label="Ajustes">
      <div className="settings-head">
        <span className="settings-badge" aria-hidden>
          <Settings2 size={16} strokeWidth={2.6} />
        </span>
        <b>Ajustes</b>
        <button className="icon-btn" onClick={onClose} title="Cerrar (Esc)" aria-label="Cerrar ajustes">
          <X size={16} />
        </button>
      </div>

      <section className="settings-group">
        <div className="settings-label">
          <Palette size={14} strokeWidth={2.6} /> Apariencia
        </div>
        <div className="settings-units" role="radiogroup" aria-label="Apariencia">
          <button role="radio" aria-checked={theme === 'light'} className={`settings-theme is-light${theme === 'light' ? ' active' : ''}`} onClick={() => setTheme('light')}>
            <Sun size={18} strokeWidth={2.6} /> Claro
          </button>
          <button role="radio" aria-checked={theme === 'dark'} className={`settings-theme is-dark${theme === 'dark' ? ' active' : ''}`} onClick={() => setTheme('dark')}>
            <Moon size={18} strokeWidth={2.6} /> Oscuro
          </button>
        </div>
      </section>

      <section className="settings-group">
        <div className="settings-label">
          <Ruler size={14} strokeWidth={2.6} /> Sistema de medida
        </div>
        <div className="settings-units" role="radiogroup" aria-label="Sistema de medida">
          {OPTIONS.map((o) => (
            <button key={o.id} role="radio" aria-checked={units === o.id} className={`settings-unit${units === o.id ? ' active' : ''}`} onClick={() => setUnits(o.id)}>
              <span className="settings-unit-title">{o.title}</span>
              <span className="settings-unit-sub">{o.sub}</span>
              <span className="settings-unit-ex">{formatLength(150, o.id)}</span>
              <span className="settings-unit-ex2">{formatArea(33.6, o.id)}</span>
            </button>
          ))}
        </div>
        <p className="hint">Sólo cambia cómo se ven y se escriben las medidas; el proyecto se guarda igual. Puedes escribir <b>4′ 10″</b>, <b>285 cm</b> o <b>2.85 m</b> en cualquier campo.</p>
      </section>

      <p className="settings-more">Más ajustes llegarán pronto.</p>
    </div>
  )
}
