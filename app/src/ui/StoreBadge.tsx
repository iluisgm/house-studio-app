import type { CatalogItem } from '../core/types'

/** Tiendas con distintivo propio. Sólo texto y colores, sin logotipos (criterio acordado). */
export const KNOWN_STORES = {
  ikea: { label: 'IKEA', hosts: ['ikea.'] },
  amazon: { label: 'Amazon', hosts: ['amazon.', 'amzn.'] },
  ashley: { label: 'Ashley', hosts: ['ashley.'] },
  ilumel: { label: 'Ilumel', hosts: ['ilumel'] },
} as const
export type KnownStore = keyof typeof KNOWN_STORES

export interface StoreInfo {
  /** 'ikea' | 'amazon' para tiendas conocidas; 'other' para cualquier otra marca. */
  id: KnownStore | 'other'
  label: string
}

const host = (url?: string) => {
  if (!url) return ''
  try {
    return new URL(url).hostname.toLowerCase()
  } catch {
    return ''
  }
}

/** Tienda de un artículo, deducida de la marca o, si no hay, del dominio del enlace. */
export function storeOf(item: Pick<CatalogItem, 'brand' | 'url'>): StoreInfo | null {
  const brand = item.brand?.trim().toLowerCase() ?? ''
  const h = host(item.url)
  for (const [id, s] of Object.entries(KNOWN_STORES) as [KnownStore, (typeof KNOWN_STORES)[KnownStore]][]) {
    if (brand === id || brand === s.label.toLowerCase() || s.hosts.some((x) => h.includes(x))) return { id, label: s.label }
  }
  return item.brand?.trim() ? { id: 'other', label: item.brand.trim() } : null
}

export default function StoreBadge({ item, className = '' }: { item: Pick<CatalogItem, 'brand' | 'url'>; className?: string }) {
  const s = storeOf(item)
  if (!s) return null
  return (
    <span className={`store-badge store-${s.id} ${className}`} title={`Artículo de ${s.label}`}>
      {s.label}
    </span>
  )
}
