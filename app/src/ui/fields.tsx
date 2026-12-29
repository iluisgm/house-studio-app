import { useEffect, useState } from 'react'
import { CM_PER_IN, formatLength, parseLength } from '../core/format'
import { useUnits } from '../store/useSettings'

/** Miniatura isométrica proporcional a las medidas reales del objeto. */
export function IsoBox({ w, d, h, color, size = 60 }: { w: number; d: number; h: number; color: string; size?: number }) {
  const c = Math.cos(Math.PI / 6)
  const s = Math.sin(Math.PI / 6)
  const hh = Math.max(h, 2)
  const P = (x: number, y: number, z: number): [number, number] => [(x - z) * c, (x + z) * s - y]
  const pts = {
    a: P(0, 0, 0),
    b: P(w, 0, 0),
    c: P(w, 0, d),
    d: P(0, 0, d),
    e: P(0, hh, 0),
    f: P(w, hh, 0),
    g: P(w, hh, d),
    h: P(0, hh, d),
  }
  const all = Object.values(pts)
  const minX = Math.min(...all.map((p) => p[0]))
  const maxX = Math.max(...all.map((p) => p[0]))
  const minY = Math.min(...all.map((p) => p[1]))
  const maxY = Math.max(...all.map((p) => p[1]))
  const k = (size - 6) / Math.max(maxX - minX, maxY - minY, 1)
  const ox = (size - (maxX - minX) * k) / 2 - minX * k
  const oy = (size - (maxY - minY) * k) / 2 - minY * k
  const poly = (...ps: [number, number][]) => ps.map((p) => `${(p[0] * k + ox).toFixed(1)},${(p[1] * k + oy).toFixed(1)}`).join(' ')
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
      <polygon points={poly(pts.d, pts.c, pts.g, pts.h)} fill={color} />
      <polygon points={poly(pts.d, pts.c, pts.g, pts.h)} fill="#000" opacity={0.16} />
      <polygon points={poly(pts.b, pts.c, pts.g, pts.f)} fill={color} />
      <polygon points={poly(pts.b, pts.c, pts.g, pts.f)} fill="#000" opacity={0.3} />
      <polygon points={poly(pts.e, pts.f, pts.g, pts.h)} fill={color} />
      <polygon points={poly(pts.e, pts.f, pts.g, pts.h)} fill="#fff" opacity={0.18} />
      <polygon points={poly(pts.d, pts.c, pts.b, pts.f, pts.e, pts.h)} fill="none" stroke="rgba(23,35,61,.35)" strokeWidth={1} strokeLinejoin="round" />
    </svg>
  )
}

interface NumFieldProps {
  label?: string
  value: number
  onCommit: (n: number) => void
  min?: number
  max?: number
  step?: number
  unit?: string
  disabled?: boolean
}

/**
 * Campo numérico que confirma con Enter o al salir (no ensucia el historial al teclear).
 * Si `unit` es 'cm' es una LONGITUD: se muestra y se escribe según la preferencia (cm / pies y pulgadas)
 * y siempre entrega cm. Con otras unidades (°, %, …) es un número plano.
 */
export function NumField({ label, value, onCommit, min = -1e6, max = 1e6, step = 1, unit = 'cm', disabled }: NumFieldProps) {
  const units = useUnits()
  const isLen = unit === 'cm'
  const imp = isLen && units === 'imperial'
  const show = (v: number) => (imp ? formatLength(v, 'imperial', { frac: 4 }) : String(Math.round(v * 10) / 10))
  const shown = show(value)
  const [text, setText] = useState(shown)
  useEffect(() => setText(shown), [shown])

  const commit = () => {
    if (text === shown) return
    const n = isLen ? parseLength(text, units) : Number(text.replace(',', '.'))
    if (n == null || !Number.isFinite(n)) return setText(shown)
    const clamped = Math.min(max, Math.max(min, n))
    if (show(clamped) !== shown) onCommit(clamped)
    setText(show(clamped))
  }
  // En imperial las flechas mueven 1″ (o ⅛″ si el paso es fino).
  const stepEff = imp ? (step >= 1 ? CM_PER_IN : CM_PER_IN / 8) : step

  return (
    <label className="numfield">
      {label && <span className="label">{label}</span>}
      <span className="numfield-wrap">
        <input
          className="field"
          inputMode={imp ? 'text' : 'decimal'}
          value={text}
          disabled={disabled}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
            else if (e.key === 'Escape') {
              setText(shown)
              ;(e.target as HTMLInputElement).blur()
            } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault()
              const n = Math.min(max, Math.max(min, value + (e.key === 'ArrowUp' ? 1 : -1) * stepEff * (e.shiftKey ? 10 : 1)))
              onCommit(n)
            }
          }}
        />
        {unit && !imp && <span className="numfield-unit">{unit}</span>}
      </span>
    </label>
  )
}

export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (c: string) => void }) {
  return (
    <label className="colorfield">
      <span className="label">{label}</span>
      <span className="colorfield-wrap">
        <input type="color" value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#cccccc'} onChange={(e) => onChange(e.target.value)} />
        <span>{value}</span>
      </span>
    </label>
  )
}

export const PAINTS = ['#f3ead2', '#ffffff', '#f4f1ea', '#e8e3d6', '#dfe8ef', '#cfe3d4', '#f1d9cf', '#f6e3a1', '#b9c7d8', '#8fa998', '#c98f73', '#4a5568']
