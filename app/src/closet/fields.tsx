import { Minus, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { CM_PER_IN, formatLength, parseLength } from '../core/format'
import { useUnits } from '../store/useSettings'

const clampN = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

/**
 * Campo numérico: escribe libremente y confirma con Enter/blur; flechas ±1 (Shift ±10).
 * Por defecto es una LONGITUD en cm: se muestra/escribe según la preferencia (cm o pies y pulgadas) y entrega cm.
 * `plain` lo vuelve un número plano (cantidades, columnas…).
 */
export function NumField({
  label,
  value,
  onCommit,
  min = 0,
  max = 1000,
  step = 1,
  disabled,
  placeholder,
  optional,
  title,
  plain,
}: {
  label: string
  value: number | undefined
  onCommit: (v: number | undefined) => void
  min?: number
  max?: number
  step?: number
  disabled?: boolean
  placeholder?: string
  optional?: boolean
  title?: string
  plain?: boolean
}) {
  const units = useUnits()
  const imp = !plain && units === 'imperial'
  const show = (v: number) => (imp ? formatLength(v, 'imperial', { frac: 4 }) : String(Math.round(v * 10) / 10))
  const [txt, setTxt] = useState<string | null>(null)
  const shown = txt ?? (value == null ? '' : show(value))
  const phNum = Number.parseFloat(placeholder ?? '')
  const phShown = imp && Number.isFinite(phNum) ? formatLength(phNum, 'imperial', { frac: 4 }) : placeholder
  const stepEff = imp ? (step >= 1 ? CM_PER_IN : CM_PER_IN / 8) : step
  const commit = () => {
    if (txt == null) return
    const s = txt.trim()
    setTxt(null)
    if (s === '') {
      if (optional && value != null) onCommit(undefined)
      return
    }
    if (value != null && s === show(value)) return
    const n = plain ? parseFloat(s.replace(',', '.')) : parseLength(s, units)
    if (n == null || !Number.isFinite(n)) return
    const c = clampN(imp ? n : Math.round(n * 10) / 10, min, max)
    if (c !== value && !(value != null && show(c) === show(value))) onCommit(c)
  }
  return (
    <label title={title}>
      <span className="label">{label}</span>
      <input
        className="field"
        type="text"
        inputMode={imp ? 'text' : 'decimal'}
        value={shown}
        disabled={disabled}
        placeholder={phShown}
        onChange={(e) => setTxt(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commit()
            ;(e.target as HTMLInputElement).blur()
          } else if (e.key === 'Escape') {
            setTxt(null)
            ;(e.target as HTMLInputElement).blur()
          } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault()
            const base = value ?? (Number.isFinite(phNum) ? phNum : 0)
            const d = (e.key === 'ArrowUp' ? 1 : -1) * stepEff * (e.shiftKey ? 10 : 1)
            setTxt(null)
            onCommit(clampN(imp ? base + d : Math.round((base + d) * 10) / 10, min, max))
          }
        }}
      />
    </label>
  )
}

/** Selector de color con confirmación diferida (evita llenar el historial de deshacer). */
export function ColorField({ label, value, onCommit, onReset }: { label: string; value: string; onCommit: (v: string) => void; onReset?: () => void }) {
  const [local, setLocal] = useState<string | null>(null)
  const timer = useRef<number | null>(null)
  const latest = useRef<{ v: string; fn: (v: string) => void }>({ v: value, fn: onCommit })
  latest.current.fn = onCommit
  useEffect(
    () => () => {
      if (timer.current != null) {
        window.clearTimeout(timer.current)
        timer.current = null
        if (latest.current.v) latest.current.fn(latest.current.v)
      }
    },
    [],
  )
  useEffect(() => {
    setLocal(null)
  }, [value])
  return (
    <div className="clo-colorfield">
      <span className="label">{label}</span>
      <div className="row">
        <input
          type="color"
          className="clo-color"
          value={local ?? value}
          onChange={(e) => {
            const v = e.target.value
            setLocal(v)
            latest.current.v = v
            if (timer.current != null) window.clearTimeout(timer.current)
            timer.current = window.setTimeout(() => {
              timer.current = null
              latest.current.fn(v)
            }, 250)
          }}
        />
        {onReset && (
          <button className="btn btn-sm btn-ghost" onClick={onReset} title="Usar el color del closet">
            Restablecer
          </button>
        )}
      </div>
    </div>
  )
}

/* ---- Secciones plegables: el estado (abierta/cerrada) se recuerda por navegador. ---- */

const SECTIONS_KEY = 'house-studio-sections-v1'

function readCollapsed(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(SECTIONS_KEY)
    const o: unknown = raw ? JSON.parse(raw) : {}
    return typeof o === 'object' && o !== null ? (o as Record<string, boolean>) : {}
  } catch {
    return {}
  }
}

function writeCollapsed(id: string, collapsed: boolean): void {
  try {
    const all = readCollapsed()
    if (collapsed) all[id] = true
    else delete all[id]
    localStorage.setItem(SECTIONS_KEY, JSON.stringify(all))
  } catch {
    /* sin almacenamiento: sólo dura esta sesión */
  }
}

/**
 * Sección de panel con cabecera y botón [+]/[−] para plegarla. `id` (por defecto, el título) identifica la
 * sección para recordar su estado. `right` va a la derecha de la cabecera y no pliega al pulsarse.
 */
export function Section({ title, children, right, id }: { title: string; children: ReactNode; right?: ReactNode; id?: string }) {
  const key = id ?? title
  const [open, setOpen] = useState(() => !readCollapsed()[key])
  const toggle = () => {
    setOpen((o) => {
      writeCollapsed(key, o)
      return !o
    })
  }
  return (
    <section className={`clo-section${open ? '' : ' is-collapsed'}`}>
      <div className="clo-section-head">
        <button type="button" className="clo-section-toggle" onClick={toggle} aria-expanded={open} title={open ? 'Contraer sección' : 'Expandir sección'}>
          <span className="clo-section-box" aria-hidden="true">
            {open ? <Minus size={12} strokeWidth={3} /> : <Plus size={12} strokeWidth={3} />}
          </span>
          <span className="panel-title">{title}</span>
        </button>
        {right}
      </div>
      <div className="clo-section-body" inert={!open}>
        <div className="clo-section-inner">{children}</div>
      </div>
    </section>
  )
}
