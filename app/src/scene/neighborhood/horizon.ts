import { Color, type BufferGeometry } from 'three'
import { fbm, smooth } from '../../look/noise'
import type { Layout } from './layout'
import { paint, Shape, vec, unit, type V3 } from './shape'

/**
 * Colinas arboladas alrededor del barrio. Dejan un valle por donde salen las calles y se cierran al fondo, así el
 * asfalto termina bajo la ladera y no en un corte. El color se aclara y se enfría con la distancia.
 */
export function hillGeometry(l: Layout): BufferGeometry {
  const s = new Shape()
  const NA = 300
  const radii = [150, 172, 186, 198, 210, 222, 234, 247, 260, 274, 288, 303, 318, 334, 350, 368, 388, 410, 436, 470]
  const mainZ = (l.zRoad + l.zFar) / 2
  const crossX = (l.cross.x0 + l.cross.x1) / 2
  const height = (a: number, r: number) => {
    const x = Math.cos(a) * r
    const z = Math.sin(a) * r
    const u = a / (Math.PI * 2)
    const rise = smooth(176, 330, r)
    const big = 0.5 + 0.5 * fbm(u, r / 640, 7, 3, 11, 3)
    const ridge = 1 - Math.abs(fbm(u, r / 640, 15, 6, 23, 3))
    let h = rise * (9 + 40 * big * big + 16 * ridge * big)
    // valle de cada calle
    const main = Math.abs(z - mainZ)
    const side = z < 0 ? Math.abs(x - crossX) : 999
    const open = Math.min(smooth(10, 62, main), smooth(10, 62, side))
    h *= open + (1 - open) * smooth(296, 380, r)
    // copas: rugosidad menuda de la arboleda
    h += (1.1 * fbm(u, r / 640, 150, 60, 31, 2) + 1.1) * rise * Math.min(1, h / 5)
    return h * (1 - smooth(430, 475, r)) - 0.6 * (1 - smooth(150, 186, r)) - 0.35
  }
  const P: V3[][] = radii.map((r, k) =>
    Array.from({ length: NA + 1 }, (_, i) => {
      const a = ((i % NA) / NA + (k % 2 ? 0.5 / NA : 0)) * Math.PI * 2
      return [Math.cos(a) * r, height(a, r), Math.sin(a) * r]
    }),
  )
  const meadow = new Color('#86a955')
  const forest = new Color('#4f7a3c')
  const dry = new Color('#93a553')
  const haze = new Color('#a9c4c6')
  const c = new Color()
  const ids = P.map((row, k) =>
    row.map((p, i) => {
      const du = vec.sub(row[Math.min(i + 1, NA)], row[Math.max(i - 1, 0)])
      const dv = vec.sub(P[Math.min(k + 1, P.length - 1)][i], P[Math.max(k - 1, 0)][i])
      let n = vec.cross(du, dv)
      if (n[1] < 0) n = [-n[0], -n[1], -n[2]]
      const u = (i % NA) / NA
      const wood = smooth(-0.2, 0.35, fbm(u, k / 20, 34, 6, 41, 3) + 0.2)
      c.copy(meadow).lerp(dry, 0.5 + 0.5 * fbm(u, k / 20, 12, 4, 47, 2)).lerp(forest, wood * smooth(168, 205, radii[k]))
      c.lerp(haze, 0.62 * smooth(200, 420, radii[k]))
      return s.v(p, unit(n), paint(c), 0.92 + 0.16 * fbm(u, k / 20, 60, 10, 53, 2))
    }),
  )
  for (let k = 0; k + 1 < ids.length; k++) for (let i = 0; i < NA; i++) s.quad(ids[k][i], ids[k][i + 1], ids[k + 1][i + 1], ids[k + 1][i])
  return s.build('solid')
}
