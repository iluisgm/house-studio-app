import { findCollisions, itemsOverlap, wallsHitByItem } from '../core/geometry/collision'
import { detectRooms } from '../core/geometry/rooms'
import { runsAlong } from '../core/geometry/wallFaces'
import type { ClosetDesign, House, Opening, PlacedItem, Project, Room, Wall } from '../core/types'
import { dist, pointOnWall, wallLength } from '../core/units'
import { closetStats, validateCloset } from '../closet/logic'
import { pointInPolygon } from '../plan2d/geom'

/** Cómo se le cuenta el proyecto a la IA: medidas redondeadas al milímetro y sólo lo que le sirve. */

export const r1 = (n: number) => Math.round(n * 10) / 10
const pt = (p: { x: number; y: number }) => ({ x: r1(p.x), y: r1(p.y) })

export interface NamedRoom {
  room: Room
  name: string
}
export const namedRooms = (house: House): NamedRoom[] =>
  detectRooms(house.walls).map((room, i) => ({ room, name: house.roomSettings[room.id]?.name?.trim() || `Habitación ${i + 1}` }))

export interface Rect {
  minX: number
  minY: number
  maxX: number
  maxY: number
}
export function polygonBounds(room: Room): Rect {
  const xs = room.polygon.map((p) => p.x)
  const ys = room.polygon.map((p) => p.y)
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) }
}

/** Rectángulo de los EJES y de las caras interiores; null si la habitación no es un rectángulo recto. */
export function roomRect(room: Room, walls: Wall[]): { axis: Rect; inner: Rect } | null {
  const axis = polygonBounds(room)
  const poly = room.polygon
  if (poly.length !== 4 || poly.some((p, i) => Math.min(Math.abs(p.x - poly[(i + 1) % 4].x), Math.abs(p.y - poly[(i + 1) % 4].y)) > 0.5)) return null
  const half = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.max(0, ...walls.filter((w) => room.wallIds.includes(w.id) && runsAlong(w, a, b)).map((w) => w.thickness / 2))
  const tl = { x: axis.minX, y: axis.minY }
  const tr = { x: axis.maxX, y: axis.minY }
  const br = { x: axis.maxX, y: axis.maxY }
  const bl = { x: axis.minX, y: axis.maxY }
  return { axis, inner: { minX: axis.minX + half(tl, bl), minY: axis.minY + half(tl, tr), maxX: axis.maxX - half(tr, br), maxY: axis.maxY - half(bl, br) } }
}

export function describeRoom({ room, name }: NamedRoom, house: House) {
  const s = house.roomSettings[room.id]
  const rect = roomRect(room, house.walls)
  return {
    id: room.id,
    name,
    ...(rect
      ? { interior: { x: r1(rect.inner.minX), y: r1(rect.inner.minY), width: r1(rect.inner.maxX - rect.inner.minX), length: r1(rect.inner.maxY - rect.inner.minY) } }
      : { axis_polygon: room.polygon.map(pt) }),
    area_m2: r1(rect ? ((rect.inner.maxX - rect.inner.minX) * (rect.inner.maxY - rect.inner.minY)) / 10000 : room.area),
    wall_ids: room.wallIds,
    floor: s?.floor ?? house.defaultFloor,
    ...(s?.floorColor ? { floor_color: s.floorColor } : {}),
    ...(s?.wallFinish ? { wall_finish: s.wallFinish } : {}),
  }
}

export const describeWall = (w: Wall) => ({ id: w.id, a: pt(w.a), b: pt(w.b), length: r1(wallLength(w)), thickness: w.thickness, height: w.height, ...(w.color ? { color: w.color } : {}) })

export function describeOpening(o: Opening, house: House) {
  const w = house.walls.find((x) => x.id === o.wallId)
  return {
    id: o.id,
    type: o.type,
    wall_id: o.wallId,
    offset: r1(o.offset),
    ...(w ? { at: pt(pointOnWall(w, o.offset)) } : {}),
    width: o.width,
    height: o.height,
    sill: o.sill,
    ...(o.style ? { style: o.style } : {}),
    ...(o.color ? { color: o.color } : {}),
  }
}

export function describeItem(it: PlacedItem, rooms: NamedRoom[]) {
  const inRoom = rooms.find(({ room }) => pointInPolygon(it, room.polygon))
  return {
    id: it.id,
    name: it.name,
    kind: it.kind,
    ...(it.catalogId ? { catalog_id: it.catalogId } : {}),
    x: r1(it.x),
    y: r1(it.y),
    rotation: r1(it.rotation),
    width: r1(it.width),
    depth: r1(it.depth),
    height: r1(it.height),
    ...(it.mount !== 'floor' ? { mount: it.mount } : {}),
    ...(it.elevation ? { elevation: r1(it.elevation) } : {}),
    color: it.color,
    ...(it.accent ? { accent: it.accent } : {}),
    ...(it.locked ? { locked: true } : {}),
    ...(it.lightOn !== undefined ? { light_on: it.lightOn } : {}),
    ...(it.params && Object.keys(it.params).length ? { params: it.params } : {}),
    room: inRoom?.name ?? null,
  }
}

export const describeCloset = (c: ClosetDesign) => ({
  id: c.id,
  name: c.name,
  width: c.width,
  depth: c.depth,
  height: c.height,
  loft_height: c.loftHeight,
  column_width: c.columnWidth,
  column_side: c.columnSide ?? 'left',
  doors: c.doors,
  frame_color: c.frameColor,
  board_color: c.boardColor,
  modules: c.modules,
  capacity: closetStats(c),
  problems: validateCloset(c).map((p) => ({ ...(p.moduleId ? { module_id: p.moduleId } : {}), level: p.level, message: p.message })),
})

/** Choques entre objetos, objetos fuera de la casa y huecos que no caben. `only` limita la lista a esos ids. */
export function houseProblems(house: House, only?: ReadonlySet<string>): string[] {
  const out: string[] = []
  const rooms = detectRooms(house.walls)
  const wanted = (id: string) => !only || only.has(id)
  const hit = new Set(findCollisions(house))
  const label = (i: PlacedItem) => `"${i.name}" (${i.id})`
  const seen = new Set<string>()
  for (const it of house.items) {
    if (!wanted(it.id)) continue
    if (hit.has(it.id)) {
      const walls = wallsHitByItem(it, house.walls, house.openings)
      if (walls.length) out.push(`${label(it)} atraviesa la pared ${walls.join(', ')}.`)
      for (const o of house.items) {
        const pair = [it.id, o.id].sort().join()
        if (o.id === it.id || o.kind === 'rug' || seen.has(pair) || !itemsOverlap(it, o)) continue
        seen.add(pair)
        out.push(`${label(it)} choca con ${label(o)}.`)
      }
    }
    if (rooms.length && !rooms.some((r) => pointInPolygon(it, r.polygon))) out.push(`${label(it)} queda fuera de las habitaciones.`)
  }
  for (const o of house.openings) {
    if (!wanted(o.id) && !wanted(o.wallId)) continue
    const w = house.walls.find((x) => x.id === o.wallId)
    if (!w) continue
    const what = `${o.type === 'door' ? 'La puerta' : 'La ventana'} ${o.id}`
    if (o.offset - o.width / 2 < -0.5 || o.offset + o.width / 2 > dist(w.a, w.b) + 0.5) out.push(`${what} no cabe en su pared.`)
    if (o.sill + o.height > w.height + 0.5) out.push(`${what} es más alta que su pared (${w.height} cm).`)
    if (house.openings.some((q) => q.wallId === o.wallId && q.id > o.id && Math.abs(q.offset - o.offset) < (q.width + o.width) / 2 - 0.5)) out.push(`${what} se solapa con otro hueco de la misma pared.`)
  }
  return out
}

export function describeProject(project: Project) {
  const { house } = project
  const rooms = namedRooms(house)
  return {
    name: project.name,
    units: 'cm',
    house: { wall_color: house.wallColor, floor: house.defaultFloor, wall_height: house.wallHeight, wall_thickness: house.wallThickness },
    rooms: rooms.map((r) => describeRoom(r, house)),
    walls: house.walls.map(describeWall),
    openings: house.openings.map((o) => describeOpening(o, house)),
    items: house.items.map((i) => describeItem(i, rooms)),
    closets: project.closets.map(describeCloset),
    environment: { time_of_day: project.environment.timeOfDay, lights: project.environment.lights, north_deg: project.environment.northDeg },
    problems: houseProblems(house),
  }
}
