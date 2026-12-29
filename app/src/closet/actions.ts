import type { ClosetDesign, ClosetModule } from '../core/types'
import { uid } from '../core/units'
import { useProject } from '../store/useProject'
import { useUI } from '../store/useUI'
import { boundsOf, findFreeSpot, groupMembers } from './logic'

const r1 = (n: number) => Math.round(n * 10) / 10

/**
 * Duplica un módulo (o todo su grupo, con un groupId nuevo) en el primer hueco libre
 * (o desplazado 6 cm si no hay) y lo selecciona. Un solo paso de deshacer.
 */
export function duplicateModule(closet: ClosetDesign, moduleId: string) {
  const members = groupMembers(closet, moduleId)
  if (!members.length) return
  const b = boundsOf(members)
  const spot = findFreeSpot(closet, b.width, b.height, members.length === 1 && members[0].type === 'rod')
  // findFreeSpot puede encoger el tamaño: sólo se acepta si el bloque entra completo
  const fits = spot.ok && spot.width >= Math.round(b.width) - 0.5 && (b.height <= 3 || spot.height >= Math.round(b.height) - 0.5)
  let ox = 0
  let oy = 0
  if (fits) {
    ox = spot.x - b.x0
    oy = spot.y - b.y0
  } else {
    ox = Math.min(6, Math.max(0, closet.width - b.x1))
    oy = Math.min(6, Math.max(0, closet.height - b.y1))
  }
  const newGroup = members.length > 1 || members[0].groupId ? uid('g') : undefined
  const copies: ClosetModule[] = members.map((src) => {
    const { groupId: _g, ...rest } = src
    void _g
    const base = { ...rest, id: uid('m'), ...(newGroup ? { groupId: newGroup } : {}) }
    // módulo suelto: comportamiento original (el hueco puede encoger la copia)
    if (members.length === 1 && spot.ok) return { ...base, x: spot.x, y: spot.y, width: spot.width, height: spot.height }
    return { ...base, x: r1(src.x + ox), y: r1(src.y + oy) }
  })
  useProject.getState().mutate((p) => {
    p.closets.find((c) => c.id === closet.id)?.modules.push(...copies)
  })
  useUI.getState().select({ type: 'closetModule', id: copies[0].id })
}

/** Mueve un módulo (o su grupo como bloque) dentro del interior del closet. */
export function nudgeModule(closet: ClosetDesign, moduleId: string, dx: number, dy: number) {
  const members = groupMembers(closet, moduleId)
  if (!members.length) return
  const b = boundsOf(members)
  const x = Math.min(Math.max(-b.x0, dx), Math.max(-b.x0, closet.width - b.x1))
  const y = Math.min(Math.max(-b.y0, dy), Math.max(-b.y0, closet.height - b.y1))
  if (Math.abs(x) < 1e-6 && Math.abs(y) < 1e-6) return
  const ids = new Set(members.map((m) => m.id))
  useProject.getState().mutate((p) => {
    const c = p.closets.find((cc) => cc.id === closet.id)
    if (!c) return
    for (const m of c.modules) {
      if (!ids.has(m.id)) continue
      m.x = r1(m.x + x)
      m.y = r1(m.y + y)
    }
  })
}

/** Elimina un módulo (o todo su grupo) y limpia la selección. Un solo paso de deshacer. */
export function removeModuleOrGroup(closet: ClosetDesign, moduleId: string) {
  const ids = new Set(groupMembers(closet, moduleId).map((m) => m.id))
  if (!ids.size) return
  useProject.getState().mutate((p) => {
    const c = p.closets.find((cc) => cc.id === closet.id)
    if (c) c.modules = c.modules.filter((m) => !ids.has(m.id))
  })
  useUI.getState().select(null)
}

/** Quita el groupId de todo el grupo (los módulos quedan sueltos). */
export function ungroup(closet: ClosetDesign, groupId: string) {
  useProject.getState().mutate((p) => {
    const c = p.closets.find((cc) => cc.id === closet.id)
    if (!c) return
    for (const m of c.modules) if (m.groupId === groupId) delete m.groupId
  })
}
