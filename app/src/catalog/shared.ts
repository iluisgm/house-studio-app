import { create } from 'zustand'
import type { AddCatalogItemsResponse, CatalogItemDraft, SharedCatalogResponse } from '../ai/protocol'
import type { CatalogItem } from '../core/types'
import { sanitizeStoredItem } from './sanitize'

/**
 * Catálogo compartido: lo guarda el servidor (/api/catalog/shared) y lo leen todos los navegadores.
 * Falla en silencio: si el endpoint no existe, la app funciona con el catálogo integrado.
 */

const URL = '/api/catalog/shared'
const REFRESH_MS = 45_000

interface SharedState {
  items: CatalogItem[]
  updatedAt: string | null
  loaded: boolean
  error: string | null
  load: () => Promise<void>
  add: (drafts: CatalogItemDraft[]) => Promise<CatalogItem[]>
  remove: (id: string) => Promise<void>
}

async function errorOf(res: Response): Promise<string> {
  try {
    const b = (await res.json()) as { error?: string }
    if (b.error) return b.error
  } catch {
    /* sin cuerpo JSON */
  }
  return `Error del servidor (${res.status}).`
}

function cleanList(raw: unknown): CatalogItem[] {
  if (!Array.isArray(raw)) return []
  return raw.map(sanitizeStoredItem).filter((x): x is CatalogItem => !!x)
}

export const useSharedCatalog = create<SharedState>()((set, get) => {
  const apply = (res: SharedCatalogResponse) => {
    if (get().loaded && res.updatedAt === get().updatedAt) return
    set({ items: cleanList(res.items), updatedAt: res.updatedAt ?? null, loaded: true, error: null })
  }

  return {
    items: [],
    updatedAt: null,
    loaded: false,
    error: null,

    load: async () => {
      try {
        const res = await fetch(URL, { cache: 'no-store' })
        if (!res.ok) throw new Error(await errorOf(res))
        apply((await res.json()) as SharedCatalogResponse)
      } catch (e) {
        set({ loaded: true, error: e instanceof Error ? e.message : 'No se pudo leer el catálogo compartido.' })
      }
    },

    add: async (drafts) => {
      let res: Response
      try {
        res = await fetch(URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: drafts }) })
      } catch {
        throw new Error('No pude comunicarme con el servidor para guardar el catálogo.')
      }
      if (!res.ok) throw new Error(await errorOf(res))
      const body = (await res.json()) as AddCatalogItemsResponse
      set({ items: cleanList(body.items), updatedAt: body.updatedAt ?? null, loaded: true, error: null })
      return cleanList(body.saved)
    },

    remove: async (id) => {
      let res: Response
      try {
        res = await fetch(`${URL}/${encodeURIComponent(id)}`, { method: 'DELETE' })
      } catch {
        throw new Error('No pude comunicarme con el servidor para quitar el artículo.')
      }
      if (!res.ok) throw new Error(await errorOf(res))
      const body = (await res.json()) as SharedCatalogResponse
      set({ items: cleanList(body.items), updatedAt: body.updatedAt ?? null, loaded: true, error: null })
    },
  }
})

/** Carga inicial + refresco al volver a la pestaña y cada 45 s. Se llama una vez al arrancar. */
let started = false
export function startSharedCatalogSync(): void {
  if (started || typeof window === 'undefined') return
  started = true
  const refresh = () => {
    if (!document.hidden) void useSharedCatalog.getState().load()
  }
  refresh()
  window.addEventListener('focus', refresh)
  document.addEventListener('visibilitychange', refresh)
  window.setInterval(refresh, REFRESH_MS)
}
