import { temporal } from 'zundo'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { immer } from 'zustand/middleware/immer'
import type { CatalogItem, ClosetDesign, ClosetModule, House, Id, Opening, PlacedItem, Project, Vec2, Wall } from '../core/types'
import { uid } from '../core/units'
import { seedCloset, seedProject } from './seed'

/**
 * ALMACÉN DEL PROYECTO (persistido en localStorage + deshacer/rehacer).
 * ---------------------------------------------------------------------------
 * Leer:      const walls = useProject((s) => s.project.house.walls)
 * Escribir:  useProject.getState().mutate((p) => { p.house.walls.push(...) })
 *            (immer: se muta el borrador directamente; cada mutate = 1 paso de deshacer)
 *
 * Arrastres (muchas actualizaciones seguidas = 1 solo paso de deshacer):
 *   beginGesture()  → en pointerdown
 *   mutate(...)     → en cada pointermove
 *   endGesture()    → en pointerup
 */
export interface ProjectState {
  project: Project
  /** Mutación genérica con immer. Un paso de deshacer. */
  mutate: (recipe: (p: Project) => void) => void

  addWall: (a: Vec2, b: Vec2, partial?: Partial<Wall>) => Id
  updateWall: (id: Id, patch: Partial<Wall>) => void
  /** Elimina la pared y sus huecos. */
  removeWall: (id: Id) => void

  addOpening: (o: Omit<Opening, 'id'>) => Id
  updateOpening: (id: Id, patch: Partial<Opening>) => void
  removeOpening: (id: Id) => void

  /** Coloca un objeto del catálogo. Devuelve el id del objeto colocado. */
  addItemFromCatalog: (c: CatalogItem, at: Vec2, patch?: Partial<PlacedItem>) => Id
  addItem: (item: Omit<PlacedItem, 'id'>) => Id
  updateItem: (id: Id, patch: Partial<PlacedItem>) => void
  removeItem: (id: Id) => void
  duplicateItem: (id: Id) => Id | null

  addCloset: (partial?: Partial<ClosetDesign>) => Id
  updateCloset: (id: Id, patch: Partial<ClosetDesign>) => void
  removeCloset: (id: Id) => void
  addClosetModule: (closetId: Id, m: Omit<ClosetModule, 'id'>) => Id
  updateClosetModule: (closetId: Id, moduleId: Id, patch: Partial<ClosetModule>) => void
  removeClosetModule: (closetId: Id, moduleId: Id) => void

  addCustomCatalogItem: (c: Omit<CatalogItem, 'id'> & { id?: Id }) => Id

  /** Cambia hora/norte/luces SIN crear paso de deshacer (apto para sliders y animación). */
  setEnvironment: (patch: Partial<Project['environment']>) => void

  loadProject: (p: Project) => void
  resetProject: () => void
}

let gesture: 'idle' | 'armed' | 'paused' = 'idle'

export const useProject = create<ProjectState>()(
  persist(
    temporal(
      immer((set) => {
        const mutate: ProjectState['mutate'] = (recipe) => {
          set((s) => {
            recipe(s.project)
          })
          if (gesture === 'armed') {
            useProject.temporal.getState().pause()
            gesture = 'paused'
          }
        }
        return {
          project: seedProject(),
          mutate,

          addWall: (a, b, partial) => {
            const id = uid('w')
            mutate((p) => {
              p.house.walls.push({ id, a, b, thickness: p.house.wallThickness, height: p.house.wallHeight, ...partial })
            })
            return id
          },
          updateWall: (id, patch) =>
            mutate((p) => {
              const w = p.house.walls.find((x) => x.id === id)
              if (w) Object.assign(w, patch)
            }),
          removeWall: (id) =>
            mutate((p) => {
              p.house.walls = p.house.walls.filter((x) => x.id !== id)
              p.house.openings = p.house.openings.filter((o) => o.wallId !== id)
            }),

          addOpening: (o) => {
            const id = uid('o')
            mutate((p) => {
              p.house.openings.push({ ...o, id })
            })
            return id
          },
          updateOpening: (id, patch) =>
            mutate((p) => {
              const o = p.house.openings.find((x) => x.id === id)
              if (o) Object.assign(o, patch)
            }),
          removeOpening: (id) =>
            mutate((p) => {
              p.house.openings = p.house.openings.filter((x) => x.id !== id)
            }),

          addItemFromCatalog: (c, at, patch) => {
            const id = uid('i')
            mutate((p) => {
              p.house.items.push({
                id,
                catalogId: c.id,
                name: c.name,
                kind: c.kind,
                width: c.width,
                depth: c.depth,
                height: c.height,
                x: at.x,
                y: at.y,
                elevation: c.mount === 'floor' ? 0 : (c.elevation ?? (c.mount === 'ceiling' ? p.house.wallHeight - c.height : 100)),
                rotation: 0,
                color: c.color,
                accent: c.accent,
                mount: c.mount,
                emitsLight: c.emitsLight,
                params: c.params ? { ...c.params } : undefined,
                ...patch,
              })
            })
            return id
          },
          addItem: (item) => {
            const id = uid('i')
            mutate((p) => {
              p.house.items.push({ ...item, id })
            })
            return id
          },
          updateItem: (id, patch) =>
            mutate((p) => {
              const it = p.house.items.find((x) => x.id === id)
              if (it) Object.assign(it, patch)
            }),
          removeItem: (id) =>
            mutate((p) => {
              p.house.items = p.house.items.filter((x) => x.id !== id)
            }),
          duplicateItem: (id) => {
            const src = useProject.getState().project.house.items.find((x) => x.id === id)
            if (!src) return null
            const nid = uid('i')
            mutate((p) => {
              p.house.items.push({ ...structuredClone(src), id: nid, x: src.x + 30, y: src.y + 30 })
            })
            return nid
          },

          addCloset: (partial) => {
            const id = uid('closet')
            mutate((p) => {
              p.closets.push({ ...seedCloset(), modules: [], name: `Closet ${p.closets.length + 1}`, ...partial, id })
            })
            return id
          },
          updateCloset: (id, patch) =>
            mutate((p) => {
              const c = p.closets.find((x) => x.id === id)
              if (c) Object.assign(c, patch)
            }),
          removeCloset: (id) =>
            mutate((p) => {
              p.closets = p.closets.filter((x) => x.id !== id)
            }),
          addClosetModule: (closetId, m) => {
            const id = uid('m')
            mutate((p) => {
              p.closets.find((x) => x.id === closetId)?.modules.push({ ...m, id })
            })
            return id
          },
          updateClosetModule: (closetId, moduleId, patch) =>
            mutate((p) => {
              const m = p.closets.find((x) => x.id === closetId)?.modules.find((x) => x.id === moduleId)
              if (m) Object.assign(m, patch)
            }),
          removeClosetModule: (closetId, moduleId) =>
            mutate((p) => {
              const c = p.closets.find((x) => x.id === closetId)
              if (c) c.modules = c.modules.filter((x) => x.id !== moduleId)
            }),

          addCustomCatalogItem: (c) => {
            const id = c.id ?? uid('custom')
            mutate((p) => {
              p.customCatalog = p.customCatalog.filter((x) => x.id !== id)
              p.customCatalog.push({ ...c, id })
            })
            return id
          },

          setEnvironment: (patch) => {
            const t = useProject.temporal.getState()
            const wasTracking = t.isTracking
            if (wasTracking) t.pause()
            set((s) => {
              Object.assign(s.project.environment, patch)
            })
            if (wasTracking) t.resume()
          },

          loadProject: (proj) =>
            set((s) => {
              s.project = proj
            }),
          resetProject: () =>
            set((s) => {
              s.project = seedProject()
            }),
        }
      }),
      {
        limit: 100,
        partialize: (s) => ({ project: s.project }) as ProjectState,
        equality: (a, b) => a.project === b.project,
      },
    ),
    {
      name: 'house-studio-project-v1',
      partialize: (s) => ({ project: s.project }),
      version: 1,
    },
  ),
)

/** Inicia un gesto de arrastre: las mutaciones hasta endGesture() cuentan como 1 paso de deshacer. */
export const beginGesture = () => {
  if (gesture === 'idle') gesture = 'armed'
}
export const endGesture = () => {
  if (gesture === 'paused') useProject.temporal.getState().resume()
  gesture = 'idle'
}

export const undo = () => useProject.temporal.getState().undo()
export const redo = () => useProject.temporal.getState().redo()

/** Acceso no reactivo (para manejadores de eventos). */
export const getProject = () => useProject.getState().project
