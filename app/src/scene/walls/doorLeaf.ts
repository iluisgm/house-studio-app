import { BufferGeometry, ExtrudeGeometry, Path, Shape } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { cached } from '../../models/shapes'

/**
 * Hoja de puerta moldurada como las de la casa: arriba un tablero con arco, en medio dos apaisados pequeños y abajo
 * dos verticales. Centrada en x y z, con la base en y = 0. Un bastidor con los huecos y, dentro, tableros realzados.
 */
interface Panel {
  x0: number
  x1: number
  y0: number
  y1: number
  /** Flecha del arco superior (0 = recto). */
  arch: number
}

function outline<T extends Path>(path: T, p: Panel, inset: number): T {
  const x0 = p.x0 + inset
  const x1 = p.x1 - inset
  const y0 = p.y0 + inset
  const top = p.y1 - inset
  const spring = top - p.arch
  path.moveTo(x0, y0)
  path.lineTo(x1, y0)
  path.lineTo(x1, spring)
  if (p.arch > 0) {
    const N = 14
    const mid = (x0 + x1) / 2
    const half = (x1 - x0) / 2
    // hombros rectos y arco rebajado en el centro
    const shoulder = half * 0.22
    path.lineTo(x1 - shoulder, spring)
    for (let i = 1; i < N; i++) {
      const t = (i / N) * Math.PI
      path.lineTo(mid + Math.cos(t) * (half - shoulder), spring + Math.pow(Math.sin(t), 0.8) * p.arch)
    }
    path.lineTo(x0 + shoulder, spring)
  }
  path.lineTo(x0, spring)
  path.closePath()
  return path
}

function layout(w: number, h: number): Panel[] {
  const k = h / 205
  const stile = Math.min(12, w * 0.16)
  const X = w / 2 - stile
  const mid = Math.min(9, w * 0.11) / 2
  const pairs = w > 46 ? [[-X, -mid], [mid, X]] : [[-X, X]]
  const row = (y0: number, y1: number): Panel[] => pairs.map(([x0, x1]) => ({ x0, x1, y0: y0 * k, y1: y1 * k, arch: 0 }))
  return [...row(20, 78), ...row(88, 106), { x0: -X, x1: X, y0: 116 * k, y1: h - stile * 1.05, arch: Math.min(13, X * 0.42) }]
}

export function doorLeafGeometry(w: number, h: number, t: number): BufferGeometry {
  return cached(`door${w.toFixed(1)}|${h.toFixed(1)}|${t}`, () => {
    const panels = layout(w, h)
    const bevel = 0.5
    const frame = new Shape()
    frame.moveTo(-w / 2, 0)
    frame.lineTo(w / 2, 0)
    frame.lineTo(w / 2, h)
    frame.lineTo(-w / 2, h)
    frame.closePath()
    for (const p of panels) frame.holes.push(outline(new Path(), p, 0))
    const parts: BufferGeometry[] = [
      new ExtrudeGeometry(frame, { depth: t - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 2 }).translate(0, 0, -t / 2 + bevel),
    ]
    const thin = t - 2.4
    for (const p of panels) {
      // fondo del tablero y campo realzado con chaflán ancho
      parts.push(new ExtrudeGeometry(outline(new Shape(), p, -0.6), { depth: thin, bevelEnabled: false }).translate(0, 0, -thin / 2))
      const slope = 1.7
      const rise = 0.75
      parts.push(new ExtrudeGeometry(outline(new Shape(), p, 2.4), { depth: thin, bevelEnabled: true, bevelSize: slope, bevelThickness: rise, bevelOffset: -slope, bevelSegments: 1 }).translate(0, 0, -thin / 2))
    }
    const g = mergeGeometries(parts)
    for (const p of parts) p.dispose()
    return g
  })
}
