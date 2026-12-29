import { create } from 'zustand'
import type { AppMode, CameraMode, Id, Selection, Tool, ViewMode, WallView } from '../core/types'

/**
 * ESTADO DE INTERFAZ (no se persiste ni entra en deshacer).
 * Leer: useUI((s) => s.tool) · Escribir: useUI.getState().set({ tool: 'wall' })
 */
export interface UIState {
  mode: AppMode
  view: ViewMode
  tool: Tool
  selection: Selection
  /** Id de catálogo que se está colocando (clic en plano/3D lo suelta). null = nada. */
  placingCatalogId: Id | null
  /** Closet activo en modo closet. */
  activeClosetId: Id | null
  cameraMode: CameraMode
  /** full = paredes completas · cutaway = oculta las que tapan la cámara · low = paredes bajas (60 cm) ·
   *  pointer = se baja la que señala el mouse. */
  wallView: WallView
  showCeiling: boolean
  showDimensions: boolean
  /** Letras N/E/S/O en las paredes del visor 3D (se cambia tocando la brújula). */
  showWallLabels: boolean
  /** Paso de la rejilla de ajuste en cm (0 = sin ajuste). */
  gridSnap: number
  assistantOpen: boolean
  /** true = el asistente vive en una ventana aparte (ai/chatWindow.ts) en vez del cajón lateral. */
  assistantPopout: boolean
  /** Ids de objetos en colisión (los calcula la escena/editor; para pintarlos en rojo). */
  collisions: Id[]
  set: (patch: Partial<Omit<UIState, 'set' | 'select'>>) => void
  select: (sel: Selection) => void
}

export const useUI = create<UIState>()((set) => ({
  mode: 'house',
  view: '3d',
  tool: 'select',
  selection: null,
  placingCatalogId: null,
  activeClosetId: null,
  cameraMode: 'orbit',
  wallView: 'cutaway',
  showCeiling: false,
  showDimensions: true,
  showWallLabels: true,
  gridSnap: 5,
  assistantOpen: false,
  assistantPopout: false,
  collisions: [],
  set: (patch) => set(patch),
  select: (selection) => set({ selection }),
}))
