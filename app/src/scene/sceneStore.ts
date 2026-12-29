import { create } from 'zustand'
import type { PlacedItem, Vec2, Wall } from '../core/types'
import { snap } from '../core/units'
import { snapToWall } from '../core/geometry/collision'

/** Estado local del visor 3D (no persistido). */
interface SceneState {
  /** true mientras se arrastra un objeto (desactiva controles de camara). */
  dragging: boolean
  /** Id del objeto que se esta arrastrando (se "levanta" un poco). */
  dragId: string | null
  /** Incrementar para reencuadrar la camara. */
  fitNonce: number
  /** El puntero esta sobre el visor 3D (para atajos en vista dividida). */
  pointerInside: boolean
  /** Hacia donde mira la camara: grados horarios desde "arriba" del plano (ver core/orientation.ts). */
  viewBearing: number
  /** Caminando: true = arrastrar el objeto seleccionado lo mueve; false = arrastrar siempre mira. */
  walkMove: boolean
}

export const useScene3D = create<SceneState>()(() => ({
  dragging: false,
  dragId: null,
  fitNonce: 0,
  pointerInside: false,
  viewBearing: 0,
  walkMove: true,
}))

/** Ids de las paredes bajadas ahora en los modos Corte y Al pasar (lo mantiene Walls3D en cada cuadro). */
export const loweredWalls = new Set<string>()

/** Modo Al pasar: ids de las paredes que senala el puntero (lo mantiene PointerWallsProbe). */
export const pointedWalls = new Set<string>()

/** Modo Al pasar: cuanto se ha hundido cada pared (cm, <= 0). Sin entrada = en pie. Lo que cuelga de ella la sigue. */
export const sunkWalls = new Map<string, number>()

/** Reencuadra la camara 3D (equivalente a la tecla F). */
export const fitCamera3D = () => useScene3D.setState((s) => ({ fitNonce: s.fitNonce + 1 }))

export const WALL_SNAP_CM = 15

/**
 * Posicion final de un objeto que se mueve/coloca en `target` (cm):
 * ajuste a rejilla + ajuste a pared (<15 cm; objetos de pared siempre a la mas cercana).
 */
export function placeItemAt(
  target: Vec2,
  item: Pick<PlacedItem, 'width' | 'depth' | 'rotation' | 'mount'>,
  walls: Wall[],
  gridSnap: number,
): { x: number; y: number; rotation: number } {
  const x = snap(target.x, gridSnap)
  const y = snap(target.y, gridSnap)
  const threshold = item.mount === 'wall' ? Infinity : WALL_SNAP_CM
  const ws = walls.length ? snapToWall({ x, y }, item, walls, threshold) : null
  if (ws) return { x: round1(ws.x), y: round1(ws.y), rotation: ws.rotation }
  return { x, y, rotation: item.rotation }
}

const round1 = (n: number) => Math.round(n * 10) / 10
