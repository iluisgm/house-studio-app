import { useMemo } from 'react'
import { BoxGeometry, CylinderGeometry } from 'three'
import type { BufferGeometry } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { clamp } from '../core/units'
import { Ex, Geo, pInt, pNum, shade } from './kit'
import type { MP } from './kit'

/** Color del vidrio acanalado: casi blanco, porque sus estrías recogen la luz. */
const FLUTED = '#dfe7e8'

/**
 * Vitrina de pared de perfil metálico con vidrio acanalado en la puerta y los costados (`wallCabinet`, style 'fluted'; MOSSJÖN).
 * `open` = alto libre del hueco abierto de abajo (cm, 0 = sin hueco) · `shelves` = estantes de vidrio.
 * El tirador sobresale 1,7 cm del fondo, igual que en las cotas de la ficha.
 */
export function GlassCabinet({ w, d, h, c, a, params }: MP) {
  const X = w / 2
  const Z = d / 2
  const t = clamp(Math.min(w, d) * 0.11, 1.2, 3) // perfil
  const open = clamp(pNum(params, 'open', 0), 0, h * 0.5)
  const n = pInt(params, 'shelves', 3, 0, 8)
  const y0 = open > 0 ? open + t : 0 // base de la vitrina
  const g0 = y0 + t // vidrio, de g0 a g1
  const g1 = h - t
  const dr = 0.9 // marco fino de la puerta y de los costados

  const [frame, ribs] = useMemo(() => {
    const box = (x: [number, number], y: [number, number], z: [number, number]): BufferGeometry => {
      const g = new BoxGeometry(x[1] - x[0], y[1] - y[0], z[1] - z[0])
      g.translate((x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2)
      return g
    }
    const f: BufferGeometry[] = []
    for (const s of [-1, 1]) {
      const px: [number, number] = s < 0 ? [-X, -X + t] : [X - t, X]
      for (const pz of [[-Z, -Z + t], [Z - t, Z]] as [number, number][]) f.push(box(px, [0, h - t], pz))
      // marco del vidrio lateral
      const sx: [number, number] = s < 0 ? [-X + 0.4, -X + 1.2] : [X - 1.2, X - 0.4]
      f.push(box(sx, [g0, g0 + dr], [-Z + t, Z - t]), box(sx, [g1 - dr, g1], [-Z + t, Z - t]))
      f.push(box(sx, [g0, g1], [-Z + t, -Z + t + dr]), box(sx, [g0, g1], [Z - t - dr, Z - t]))
    }
    f.push(box([-X, X], [h - t, h], [-Z, Z])) // tapa
    f.push(box([-X + t, X - t], [y0, g0], [-Z, Z])) // piso de la vitrina
    for (const s of [-1, 1]) f.push(box(s < 0 ? [-X, -X + t] : [X - t, X], [y0, g0], [-Z + t, Z - t]))
    if (open > 0) {
      f.push(box([-X + t, X - t], [0.2, t], [-Z, Z])) // bandeja de abajo
      for (const s of [-1, 1]) f.push(box(s < 0 ? [-X, -X + t] : [X - t, X], [0.2, t], [-Z + t, Z - t]))
    }
    // marco de la puerta, con una rendija alrededor
    const [dx, dz]: [number, [number, number]] = [X - t - 0.25, [Z - 1.4, Z - 0.1]]
    f.push(box([-dx, dx], [g0 + 0.25, g0 + 0.25 + dr], dz), box([-dx, dx], [g1 - 0.25 - dr, g1 - 0.25], dz))
    f.push(box([-dx, -dx + dr], [g0 + 0.25, g1 - 0.25], dz), box([dx - dr, dx], [g0 + 0.25, g1 - 0.25], dz))

    // estrías verticales del vidrio
    const r: BufferGeometry[] = []
    const len = g1 - g0 - 2 * dr - 0.5
    const rib = (x: number, z: number) => {
      const g = new CylinderGeometry(0.34, 0.34, len, 6, 1, true)
      g.translate(x, (g0 + g1) / 2, z)
      r.push(g)
    }
    const fx = dx - dr
    const nx = Math.max(4, Math.round((2 * fx) / 1.25))
    for (let i = 0; i < nx; i++) rib(-fx + ((i + 0.5) * 2 * fx) / nx, Z - 0.75)
    const fz = Z - t - dr
    const nz = Math.max(2, Math.round((2 * fz) / 1.25))
    for (let i = 0; i < nz; i++) for (const s of [-1, 1]) rib(s * (X - 0.8), -fz + ((i + 0.5) * 2 * fz) / nz)
    return [mergeGeometries(f), mergeGeometries(r)]
  }, [X, Z, h, t, open, y0, g0, g1])

  const hl = clamp(h * 0.118, 6, 20) // tirador
  const hy = h * 0.585
  return (
    <>
      <Geo geometry={frame} at={[0, 0, 0]} c={c} m="paint" />
      {/* respaldo sólo detrás de la vitrina: el hueco de abajo deja ver la pared */}
      <Ex x={[-X + t, X - t]} y={[g0, g1]} z={[-Z + 0.5, -Z + 1]} c={shade(c, 0.06)} m="paint" />
      {Array.from({ length: n }, (_, k) => {
        const y = g0 + ((g1 - g0) * (k + 1)) / (n + 1)
        return <Ex key={k} x={[-X + t, X - t]} y={[y - 0.25, y + 0.25]} z={[-Z + 1.2, Z - 2]} c={a} m="glass" />
      })}
      <Ex x={[-X + t + 1, X - t - 1]} y={[g0 + 1, g1 - 1]} z={[Z - 0.9, Z - 0.6]} c={FLUTED} m="glass" />
      {[-1, 1].map((s) => (
        <Ex key={s} x={s < 0 ? [-X + 0.65, -X + 0.95] : [X - 0.95, X - 0.65]} y={[g0 + dr, g1 - dr]} z={[-Z + t + dr, Z - t - dr]} c={FLUTED} m="glass" />
      ))}
      <Geo geometry={ribs} at={[0, 0, 0]} c={FLUTED} m="glass" />
      <Ex x={[X - t - 1.9, X - t - 0.1]} y={[hy - hl / 2, hy + hl / 2]} z={[Z - 0.1, Z + 1.7]} c={shade(c, 0.05)} m="paint" r={0.25} />
    </>
  )
}
