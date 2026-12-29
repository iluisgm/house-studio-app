import { allCatalogItems } from '../catalog'
import { detectRooms } from '../core/geometry/rooms'
import type { ClosetDesign, House, Project, Room, Selection, Vec2 } from '../core/types'
import { pointOnWall, wallLength } from '../core/units'
import { getProject } from '../store/useProject'
import { getUnits } from '../store/useSettings'
import { useUI } from '../store/useUI'
import type { AiMode } from './protocol'

/**
 * Contexto que se envía al asistente en CADA mensaje. Todo en cm. Se redondea para ahorrar tokens.
 */

const r = (n: number) => Math.round(n * 10) / 10
const pt = (p: Vec2) => [r(p.x), r(p.y)]

export function pointInPolygon(p: Vec2, poly: Vec2[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]
    const b = poly[j]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

export function houseBounds(house: House): { minX: number; minY: number; maxX: number; maxY: number } | null {
  if (house.walls.length === 0) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const w of house.walls) {
    const t = w.thickness / 2
    for (const p of [w.a, w.b]) {
      minX = Math.min(minX, p.x - t)
      minY = Math.min(minY, p.y - t)
      maxX = Math.max(maxX, p.x + t)
      maxY = Math.max(maxY, p.y + t)
    }
  }
  return { minX, minY, maxX, maxY }
}

function roomName(project: Project, room: Room, index: number): string {
  return project.house.roomSettings[room.id]?.name?.trim() || `Habitación ${index + 1}`
}

function describeSelection(sel: Selection, project: Project): unknown {
  if (!sel) return null
  switch (sel.type) {
    case 'item': {
      const it = project.house.items.find((i) => i.id === sel.id)
      return it ? { type: 'item', id: it.id, name: it.name } : null
    }
    case 'wall':
      return { type: 'wall', id: sel.id }
    case 'opening':
      return { type: 'opening', id: sel.id }
    case 'room':
      return { type: 'room', id: sel.id }
    case 'closetModule':
      return { type: 'closetModule', id: sel.id }
  }
}

export function buildHouseContext(project: Project, selection: Selection): unknown {
  const { house } = project
  const rooms = detectRooms(house.walls)
  const named = rooms.map((room, i) => ({ room, name: roomName(project, room, i) }))
  const wallById = new Map(house.walls.map((w) => [w.id, w]))
  const bounds = houseBounds(house)

  const catalog = allCatalogItems().map((c) => ({
    id: c.id,
    name: c.name,
    kind: c.kind,
    size: [r(c.width), r(c.depth), r(c.height)],
    mount: c.mount,
    ...(c.elevation !== undefined ? { elevation: c.elevation } : {}),
  }))

  return {
    units: 'cm',
    note: 'size = [ancho, fondo, alto]. Puntos = [x, y]. rotation en grados horarios; frente a +y con 0°.',
    bounds: bounds && { minX: r(bounds.minX), minY: r(bounds.minY), maxX: r(bounds.maxX), maxY: r(bounds.maxY) },
    wallHeight: house.wallHeight,
    wallColor: house.wallColor,
    defaultFloor: house.defaultFloor,
    rooms: named.map(({ room, name }) => ({
      name,
      areaM2: r(room.area),
      polygon: room.polygon.map(pt),
      floor: house.roomSettings[room.id]?.floor ?? house.defaultFloor,
    })),
    walls: house.walls.map((w) => ({ id: w.id, a: pt(w.a), b: pt(w.b), thickness: w.thickness, length: r(wallLength(w)) })),
    openings: house.openings.map((o) => {
      const w = wallById.get(o.wallId)
      return {
        id: o.id,
        type: o.type,
        wallId: o.wallId,
        at: w ? pt(pointOnWall(w, o.offset)) : null,
        width: o.width,
        height: o.height,
        sill: o.sill,
      }
    }),
    items: house.items.map((it) => {
      const inRoom = named.find(({ room }) => pointInPolygon({ x: it.x, y: it.y }, room.polygon))
      return {
        id: it.id,
        name: it.name,
        kind: it.kind,
        size: [r(it.width), r(it.depth), r(it.height)],
        at: [r(it.x), r(it.y)],
        rotation: r(it.rotation),
        elevation: r(it.elevation),
        mount: it.mount,
        ...(inRoom ? { room: inRoom.name } : {}),
      }
    }),
    selection: describeSelection(selection, project),
    catalog,
  }
}

export function activeCloset(project: Project, activeId: string | null): ClosetDesign | null {
  return project.closets.find((c) => c.id === activeId) ?? project.closets[0] ?? null
}

export function buildClosetContext(project: Project, activeId: string | null, selection: Selection): unknown {
  const closet = activeCloset(project, activeId)
  if (!closet) return { units: 'cm', closet: null }
  return {
    units: 'cm',
    note: 'Módulos: x desde la cara interior izquierda; y desde el piso al borde inferior.',
    closet,
    interior: {
      usableWidth: closet.width,
      usableHeight: closet.height,
      loftHeight: closet.loftHeight,
      interiorDepth: closet.depth,
    },
    selection: describeSelection(selection, project),
  }
}

export function currentMode(): AiMode {
  return useUI.getState().mode === 'closet' ? 'closet' : 'house'
}

/** Contexto del modo actual (lee los stores en el momento de llamar). */
export function buildContext(mode: AiMode = currentMode()): unknown {
  const project = getProject()
  const ui = useUI.getState()
  const base = (mode === 'closet' ? buildClosetContext(project, ui.activeClosetId, ui.selection) : buildHouseContext(project, ui.selection)) as Record<string, unknown>
  // Preferencia de medida de la persona: sólo afecta a cómo habla el modelo; los datos siguen en cm.
  if (getUnits() !== 'imperial') return base
  return {
    ...base,
    displayUnits: 'imperial',
    displayNote:
      'La persona usa pies y pulgadas: en tus respuestas de texto da las medidas en pies/pulgadas (puedes añadir cm entre paréntesis). Las propuestas estructuradas siguen en cm.',
  }
}
