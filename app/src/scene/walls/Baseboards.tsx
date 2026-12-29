import type { ThreeEvent } from '@react-three/fiber'
import { MeshStandardMaterial } from 'three'
import type { Opening, Wall } from '../../core/types'
import { applySurface } from '../../look/surfaceMaterial'
import { roundedBox } from '../../models/shapes'
import type { FaceSpan } from './faceSpans'

/** Zócalo: rodapié claro al pie de las caras interiores, cortado en las puertas. Va en el espacio local de la pared (cm). */
const HEIGHT = 8
const DEPTH = 1.1

let mat: MeshStandardMaterial | undefined
const material = () => (mat ??= applySurface(new MeshStandardMaterial({ color: '#f3f1ec', roughness: 0.34 }), 'lacquer', { macro: 0.03 }))

export function Baseboards({ wall, openings, spans, onClick }: { wall: Wall; openings: Opening[]; spans: FaceSpan[]; onClick: (e: ThreeEvent<MouseEvent>) => void }) {
  const doors = openings
    .filter((o) => (o.sill || 0) < HEIGHT)
    .map((o) => [o.offset - o.width / 2, o.offset + o.width / 2])
    .sort((a, b) => a[0] - b[0])
  const runs: { x0: number; x1: number; side: number }[] = []
  for (const sp of spans) {
    let x = sp.s0
    for (const [d0, d1] of doors) {
      if (d0 - x > 1 && d0 < sp.s1) runs.push({ x0: x, x1: d0, side: sp.side })
      if (d1 > x) x = d1
    }
    if (sp.s1 - x > 1) runs.push({ x0: x, x1: sp.s1, side: sp.side })
  }
  return (
    <>
      {runs.map((r, i) => (
        <mesh
          key={i}
          geometry={roundedBox(r.x1 - r.x0, HEIGHT, DEPTH * 2, 0.5)}
          material={material()}
          position={[(r.x0 + r.x1) / 2, HEIGHT / 2, (r.side * wall.thickness) / 2]}
          receiveShadow
          onClick={onClick}
        />
      ))}
    </>
  )
}
