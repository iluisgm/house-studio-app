import { BufferGeometry, ExtrudeGeometry, Shape, Vector3 } from 'three'
import { cached, softBox } from '../models/shapes'

/**
 * Prendas y objetos del closet con su silueta. En cm; geometrías cacheadas por medida.
 */

export type Garment = 'shirt' | 'long' | 'pants'

/**
 * Prenda colgada, vista de perfil (el closet las enseña de canto): x = grosor, y = 0 en el cuello y negativo hacia
 * abajo, z = ancho de la prenda. `v` cambia un poco la caída para que no haya dos iguales seguidas.
 */
export function garmentGeometry(kind: Garment, width: number, length: number, thick: number, v: number): BufferGeometry {
  const w = Math.round(width)
  const len = Math.round(length / 3) * 3
  return cached(`garment|${kind}|${w}|${len}|${thick}|${v}`, () => {
    const s = new Shape()
    const X = w / 2
    if (kind === 'pants') {
      // doblado sobre la percha: canto redondo arriba y bajo recto
      s.moveTo(-X, -len)
      s.lineTo(X * 0.92, -len - 0.6)
      s.lineTo(X, -2.5)
      s.quadraticCurveTo(X, 0, X - 3, 0)
      s.lineTo(-X + 3, 0)
      s.quadraticCurveTo(-X, 0, -X, -2.5)
    } else {
      const drop = Math.min(5.5, len * 0.16) // caída del hombro
      const sleeve = kind === 'long' ? 0 : Math.min(len * 0.34, 20)
      const waist = X * (kind === 'long' ? 0.62 : 0.78)
      const hem = X * (kind === 'long' ? 0.95 : 0.8)
      s.moveTo(-4, 0)
      s.quadraticCurveTo(0, -2.6, 4, 0)
      s.quadraticCurveTo(X * 0.7, -drop * 0.55, X, -drop - 1)
      if (sleeve) {
        s.lineTo(X * 0.98, -drop - sleeve)
        s.lineTo(waist + 1.2, -drop - sleeve * 0.96)
      }
      s.quadraticCurveTo(waist * 0.94, -len * 0.6, hem, -len + 1)
      s.quadraticCurveTo(0, -len - 1.4, -hem, -len + 1)
      s.quadraticCurveTo(-waist * 0.94, -len * 0.6, -waist - (sleeve ? 1.2 : 0), -drop - sleeve * 0.96)
      if (sleeve) s.lineTo(-X * 0.98, -drop - sleeve)
      s.lineTo(-X, -drop - 1)
      s.quadraticCurveTo(-X * 0.7, -drop * 0.55, -4, 0)
    }
    const b = thick * 0.3
    const g = new ExtrudeGeometry(s, { depth: thick - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 2, curveSegments: 8, steps: 1 })
    g.translate(0, 0, -(thick - 2 * b) / 2)
    g.rotateY(-Math.PI / 2)
    // pliegues: la tela ondula más cuanto más abajo
    const p = g.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      const k = Math.min(1, -p.getY(i) / 40)
      p.setX(i, p.getX(i) + Math.sin(p.getZ(i) * 0.42 + v * 1.9) * 0.34 * k)
    }
    g.computeVertexNormals()
    return g
  })
}

/** Zapato: puntera baja, empeine y talón altos. Base en y = 0, centrado en x y z, la punta hacia +z. */
export function shoeGeometry(w: number, h: number, d: number): BufferGeometry {
  return cached(`shoe|${w.toFixed(1)}|${h.toFixed(1)}|${d.toFixed(1)}`, () =>
    softBox(w, h, d, {
      r: Math.min(w, h) * 0.42,
      div: [4, 5, 14],
      warp: (p: Vector3) => {
        const t = p.z / d + 0.5 // 0 talón, 1 punta
        const up = p.y / h + 0.5
        const top = t < 0.42 ? 1 : 1 - 0.56 * Math.min(1, (t - 0.42) / 0.34)
        const waist = 1 - 0.16 * Math.sin(Math.PI * Math.min(1, Math.max(0, (t - 0.1) / 0.55))) - 0.14 * up
        p.x *= waist
        // boca del zapato
        const mouth = t > 0.08 && t < 0.42 && up > 0.9 ? 0.22 * h * Math.cos((p.x / w) * Math.PI) : 0
        p.y = up * h * top - mouth
      },
    }),
  )
}
