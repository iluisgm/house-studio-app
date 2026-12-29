import type { BufferGeometry } from 'three'
import { garmentGeometry } from '../closet/clothes'
import { box, fuse, move, rod } from './geo'
import { rng } from './kit'

/** Ropa para armarios abiertos o de cristal: colgada en un tubo y doblada en pilas. Una malla por color. */
export const CLOTHES = ['#f1ede4', '#2f3d57', '#a9b8c4', '#8a4b3c', '#6f7d63', '#d3b98f', '#3a3a3f']

export interface Rail {
  x: [number, number]
  /** Altura del tubo y, bajo él, hasta dónde puede llegar la ropa. */
  y: number
  floor: number
  z?: number
  /** Ancho de las prendas (a lo largo del fondo). */
  wide: number
}
export interface Pile {
  x: [number, number]
  y: number
  z: [number, number]
  n: number
}

export function wear(rails: Rail[], piles: Pile[], seed: number): { cloth: (BufferGeometry | null)[]; hooks: BufferGeometry[] } {
  const rnd = rng(Math.round(seed))
  const by: BufferGeometry[][] = CLOTHES.map(() => [])
  const hooks: BufferGeometry[] = []
  const tone = () => by[Math.floor(rnd() * CLOTHES.length)]
  for (const r of rails) {
    const drop = r.y - r.floor
    if (r.wide < 20 || drop < 45) continue
    for (let x = r.x[0], i = 0; x < r.x[1]; x += 4.1 + rnd() * 1.5, i++) {
      const long = rnd() < 0.22
      const len = Math.min(drop - 8, long ? 112 : 66 + rnd() * 12)
      tone().push(move(garmentGeometry(long ? 'long' : 'shirt', r.wide, len, 2.8, i % 3).clone(), [x, r.y - 4.5, r.z ?? 0]))
      hooks.push(rod([x, r.y - 5, r.z ?? 0], [x, r.y + 1.4, r.z ?? 0], 0.16, { seg: 8 }))
    }
  }
  for (const p of piles)
    for (let j = 0; j < p.n; j++) {
      const s = rnd() * 1.2
      tone().push(box([p.x[0] + s, p.x[1] - s], [p.y + j * 4.4, p.y + j * 4.4 + 4.2], [p.z[0], p.z[1] - s], 1.7))
    }
  return { cloth: by.map((k) => (k.length ? fuse(k) : null)), hooks }
}
