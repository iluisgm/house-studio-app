import { useEffect, useState } from 'react'
import type { RefObject } from 'react'
import type { Bounds } from './geom'

/** Vista: pantalla = plano * k + (tx, ty). k = píxeles por cm. */
export interface View {
  tx: number
  ty: number
  k: number
}

export const K_MIN = 0.04
export const K_MAX = 14

export const clampK = (k: number) => Math.min(K_MAX, Math.max(K_MIN, k))

/** Zoom manteniendo fijo el punto de pantalla (sx, sy). */
export function zoomAt(v: View, sx: number, sy: number, factor: number): View {
  const k = clampK(v.k * factor)
  const f = k / v.k
  return { k, tx: sx - (sx - v.tx) * f, ty: sy - (sy - v.ty) * f }
}

/** Encuadra unos límites dentro de w×h con margen. */
export function fitView(b: Bounds | null, w: number, h: number, pad = 70): View {
  const bb = b ?? { minX: 0, minY: 0, maxX: 1000, maxY: 700 }
  const bw = Math.max(40, bb.maxX - bb.minX)
  const bh = Math.max(40, bb.maxY - bb.minY)
  const aw = Math.max(40, w - pad * 2)
  const ah = Math.max(40, h - pad * 2)
  const k = clampK(Math.min(aw / bw, ah / bh, 4))
  const cx = (bb.minX + bb.maxX) / 2
  const cy = (bb.minY + bb.maxY) / 2
  return { k, tx: w / 2 - cx * k, ty: h / 2 - cy * k }
}

/** Observa el tamaño del elemento. */
export function useElementSize(ref: RefObject<HTMLElement | null>): { w: number; h: number } {
  const [size, setSize] = useState({ w: 0, h: 0 })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => {
      const r = el.getBoundingClientRect()
      setSize((s) => (s.w === Math.round(r.width) && s.h === Math.round(r.height) ? s : { w: Math.round(r.width), h: Math.round(r.height) }))
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return size
}

/* ------------------------------------------------------------- rejilla */

const STEPS = [10, 100, 1000, 10000, 100000]

export interface GridPaths {
  minor: string
  major: string
}

/** Rejilla adaptativa en coordenadas de pantalla (menor 10 cm, mayor 100 cm al hacer zoom). */
export function gridPaths(v: View, w: number, h: number): GridPaths {
  let i = 0
  while (i < STEPS.length - 2 && STEPS[i] * v.k < 8) i++
  const minorStep = STEPS[i]
  const majorStep = STEPS[i + 1]
  const lines = (step: number, skip?: number) => {
    let d = ''
    const x0 = Math.floor(-v.tx / v.k / step) * step
    const x1 = (w - v.tx) / v.k
    for (let x = x0; x <= x1; x += step) {
      if (skip && Math.abs(x / skip - Math.round(x / skip)) < 1e-9) continue
      const sx = Math.round(x * v.k + v.tx) + 0.5
      d += `M${sx} 0V${h}`
    }
    const y0 = Math.floor(-v.ty / v.k / step) * step
    const y1 = (h - v.ty) / v.k
    for (let y = y0; y <= y1; y += step) {
      if (skip && Math.abs(y / skip - Math.round(y / skip)) < 1e-9) continue
      const sy = Math.round(y * v.k + v.ty) + 0.5
      d += `M0 ${sy}H${w}`
    }
    return d
  }
  return { minor: lines(minorStep, majorStep), major: lines(majorStep) }
}

/* ------------------------------------------------------------- escala */

const NICE = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000]

export function niceScale(k: number): { px: number; label: string } {
  let cm = NICE[0]
  for (const n of NICE) {
    cm = n
    if (n * k >= 70) break
  }
  const label = cm >= 100 ? `${cm / 100} m` : `${cm} cm`
  return { px: cm * k, label }
}
