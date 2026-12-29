import type { PlacedItem } from './types'
import { clamp } from './units'

/** Medidas de la ducha de obra (`shower`, params.style 'walkin'); las usan el modelo 3D y las colisiones. */
export interface WalkInShowerDims {
  /** Murete del frente (alto y grosor). */
  curbH: number
  curbW: number
  /** Ancho del cristal fijo: nace en el lado −X. */
  glassW: number
  /** Centro del cristal en Z local (centrado sobre el murete). */
  glassZ: number
}

/** Alto del piso de la ducha sobre el piso del baño. */
export const SHOWER_FLOOR_H = 3

export function walkInShowerDims(item: Pick<PlacedItem, 'width' | 'depth' | 'params'>): WalkInShowerDims {
  const num = (k: string, def: number) => {
    const v = item.params?.[k]
    return typeof v === 'number' && Number.isFinite(v) ? v : def
  }
  const curbW = Math.min(num('curbW', 12), item.depth * 0.4)
  return {
    curbH: num('curbH', 12),
    curbW,
    glassW: clamp(num('glassW', item.width * 0.55), 10, Math.max(10, item.width)),
    glassZ: item.depth / 2 - curbW / 2,
  }
}
