import { useMemo } from 'react'
import type { CatalogItem, CategoryId, PlacedItem } from '../core/types'
import { useProject } from '../store/useProject'
import { appliances } from './data/appliances'
import { bathroom } from './data/bathroom'
import { bedroom } from './data/bedroom'
import { decor } from './data/decor'
import { kitchen } from './data/kitchen'
import { lighting } from './data/lighting'
import { living } from './data/living'
import { office } from './data/office'
import { storage } from './data/storage'
import { ikeaBano } from './data/ikea/bano'
import { ikeaEstantesPared } from './data/ikea/estantesPared'
import { startSharedCatalogSync, useSharedCatalog } from './shared'

export const CATEGORIES: { id: CategoryId; label: string; emoji: string }[] = [
  { id: 'living', label: 'Sala', emoji: '🛋️' },
  { id: 'bedroom', label: 'Dormitorio', emoji: '🛏️' },
  { id: 'kitchen', label: 'Cocina', emoji: '🍳' },
  { id: 'bathroom', label: 'Baño', emoji: '🚿' },
  { id: 'office', label: 'Oficina', emoji: '💻' },
  { id: 'storage', label: 'Almacenaje', emoji: '🗄️' },
  { id: 'lighting', label: 'Iluminación', emoji: '💡' },
  { id: 'decor', label: 'Decoración', emoji: '🪴' },
  { id: 'appliances', label: 'Electrodomésticos', emoji: '🔌' },
  { id: 'shelves', label: 'Estantes de pared', emoji: '📚' },
  { id: 'custom', label: 'Mis objetos', emoji: '✨' },
]

/** Catálogo integrado (sin los objetos a medida del usuario). */
export const CATALOG: CatalogItem[] = [
  ...living,
  ...bedroom,
  ...kitchen,
  ...bathroom,
  ...office,
  ...storage,
  ...lighting,
  ...decor,
  ...appliances,
  ...ikeaBano,
  ...ikeaEstantesPared,
]

/** Todo el catálogo sin hooks: integrado + compartido + objetos a medida del proyecto (en ese orden). */
export function allCatalogItems(): CatalogItem[] {
  return [...CATALOG, ...useSharedCatalog.getState().items, ...useProject.getState().project.customCatalog]
}

/** Busca en el catálogo integrado, el compartido y los objetos a medida del proyecto. */
export function getCatalogItem(id: string): CatalogItem | undefined {
  return (
    CATALOG.find((c) => c.id === id) ??
    useSharedCatalog.getState().items.find((c) => c.id === id) ??
    useProject.getState().project.customCatalog.find((c) => c.id === id)
  )
}

/** Hook: catálogo completo (integrado + compartido + a medida). */
export function useFullCatalog(): CatalogItem[] {
  const shared = useSharedCatalog((s) => s.items)
  const custom = useProject((s) => s.project.customCatalog)
  return useMemo(() => [...CATALOG, ...shared, ...custom], [shared, custom])
}

/**
 * Hook: params con los que se dibuja un mueble ya colocado. Los del artículo del catálogo van debajo de los suyos, así
 * que cuando se mejora la forma de un producto, los que ya están en la casa también la reciben. Sólo para dibujar:
 * lo que el mueble tenga guardado manda siempre, y las medidas y los choques no cambian.
 */
export function useItemParams(item: PlacedItem): PlacedItem['params'] {
  const shared = useSharedCatalog((s) => s.items)
  return useMemo(() => {
    const cat = item.catalogId ? getCatalogItem(item.catalogId) : undefined
    return cat?.params && cat.kind === item.kind ? { ...cat.params, ...item.params } : item.params
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.catalogId, item.kind, item.params, shared])
}

// El catálogo compartido se sincroniza solo al cargar la app (falla en silencio si no hay servidor).
startSharedCatalogSync()
