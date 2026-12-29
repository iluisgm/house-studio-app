import { prepareCloset } from '../ai/applyProposal'
import type { ClosetProposalInput } from '../ai/protocol'
import { allCatalogItems, CATEGORIES, getCatalogItem } from '../catalog'
import { useSharedCatalog } from '../catalog/shared'
import { sanitizeCatalogDraft } from '../catalog/sanitize'
import { buildNewModule, generatePreset } from '../closet/logic'
import { rotationFacing, snapToWall } from '../core/geometry/collision'
import { detectRooms } from '../core/geometry/rooms'
import { wallFaces } from '../core/geometry/wallFaces'
import type { ClosetDesign, ClosetModule, Opening, PlacedItem, Project, Selection, Vec2, Wall } from '../core/types'
import { add, clamp, cross, dist, dot, mul, pointOnWall, projectOnWall, rotate, sub, uid, wallDir, wallLength } from '../core/units'
import { KIND_LABELS } from '../models/kindMeta'
import { fitOpening, membersAt, pointInPolygon } from '../plan2d/geom'
import { clampOpenings } from '../plan2d/ops'
import { captureScene } from '../scene/capture'
import { fitCamera3D } from '../scene/sceneStore'
import { emptyHouse, seedCloset } from '../store/seed'
import { getProject, redo, undo, useProject } from '../store/useProject'
import { useUI } from '../store/useUI'
import type { NamedRoom } from './describe'
import { describeCloset, describeItem, describeOpening, describeProject, describeRoom, describeWall, houseProblems, namedRooms, polygonBounds, r1, roomRect } from './describe'
import type { McpImage } from './protocol'
import type { ToolArgs, ToolName } from './tools'

/**
 * Ejecuta en la pestaña las herramientas de mcp/tools.ts. Los parámetros llegan ya validados por el servidor.
 *
 * Cada herramienta que cambia algo hace UN solo `mutate`: es un paso de Ctrl+Z y, si algo falla a la mitad (se lanza
 * un ToolError dentro de la receta), immer descarta el borrador y el proyecto queda como estaba.
 * Nada de confirm/alert, temporizadores ni requestAnimationFrame: la pestaña suele estar oculta mientras la persona
 * habla con su IA en otra ventana.
 */

/** Error que se le explica a la IA para que corrija la llamada. */
export class ToolError extends Error {}

/** Resultado con imagen. */
export class WithImage {
  result: unknown
  image: McpImage
  constructor(result: unknown, image: McpImage) {
    this.result = result
    this.image = image
  }
}

type Handlers = { [K in ToolName]: (a: ToolArgs[K]) => unknown }

/** Un paso de deshacer; devuelve lo que devuelva la receta (sólo datos sueltos: el borrador deja de valer al salir). */
function edit<T>(recipe: (p: Project) => T): T {
  let out!: T
  useProject.getState().mutate((p) => {
    out = recipe(p)
  })
  return out
}

/* ------------------------------------------------------------ búsquedas */

function must<T>(x: T | undefined | null, what: string): T {
  if (x === undefined || x === null) throw new ToolError(`${what}. Mira los ids actuales con get_project.`)
  return x
}
const wallOf = (p: Project, id: string) => must(p.house.walls.find((w) => w.id === id), `No existe la pared ${id}`)
const itemOf = (p: Project, id: string) => must(p.house.items.find((i) => i.id === id), `No existe el objeto ${id}`)
const closetOf = (p: Project, id: string) => must(p.closets.find((c) => c.id === id), `No existe el closet ${id}`)

function roomOf(p: Project, ref: string): NamedRoom {
  const rooms = namedRooms(p.house)
  const byId = rooms.find((r) => r.room.id === ref)
  if (byId) return byId
  const wanted = ref.trim().toLowerCase()
  const byName = rooms.filter((r) => r.name.toLowerCase() === wanted)
  if (byName.length > 1) throw new ToolError(`Hay ${byName.length} habitaciones llamadas "${ref}": usa el id.`)
  if (!byName.length) throw new ToolError(`No existe la habitación "${ref}". Hay: ${rooms.map((r) => r.name).join(', ') || 'ninguna'}.`)
  return byName[0]
}

/* ------------------------------------------------------------ paredes y habitaciones */

/**
 * El id de una habitación sale de sus paredes, así que cambia al añadir o quitar una. Se ejecuta el cambio y se pasan
 * nombre, piso y acabado a la habitación que ocupa el mismo sitio (al dividir una, las dos partes heredan el piso).
 */
function changingWalls<T>(p: Project, change: () => T): T {
  const settings = p.house.roomSettings
  const before = detectRooms(p.house.walls)
  const out = change()
  const after = detectRooms(p.house.walls)
  const alive = new Set(after.map((r) => r.id))
  const named = new Set<string>()
  for (const room of after) {
    if (settings[room.id]) continue
    const old = before.find((b) => !alive.has(b.id) && settings[b.id] && pointInPolygon(room.centroid, b.polygon)) ?? before.find((b) => !alive.has(b.id) && settings[b.id] && pointInPolygon(b.centroid, room.polygon))
    if (!old) continue
    const next = { ...settings[old.id] }
    if (named.has(old.id) || !pointInPolygon(old.centroid, room.polygon)) delete next.name
    else named.add(old.id)
    settings[room.id] = next
  }
  return out
}

/** Añade la pared a→b salvo los tramos donde ya hay una pared encima (así dos habitaciones comparten la suya). */
function addMissingWall(p: Project, a: Vec2, b: Vec2, extra: Pick<Wall, 'thickness' | 'height' | 'color'>): void {
  const L = dist(a, b)
  const d = mul(sub(b, a), 1 / L)
  let gaps: [number, number][] = [[0, L]]
  for (const w of p.house.walls) {
    if (wallLength(w) < 1 || Math.abs(cross(d, wallDir(w))) > 0.01 || Math.abs(cross(d, sub(w.a, a))) > 3) continue
    const [s0, s1] = [dot(sub(w.a, a), d), dot(sub(w.b, a), d)].sort((x, y) => x - y)
    gaps = gaps.flatMap(([g0, g1]): [number, number][] => (s1 <= g0 || s0 >= g1 ? [[g0, g1]] : [[g0, s0], [s1, g1]]))
  }
  for (const [g0, g1] of gaps) {
    if (g1 - g0 <= 6) continue // menos que la tolerancia con que se unen las paredes
    const at = (s: number) => ({ x: r1(a.x + d.x * s), y: r1(a.y + d.y * s) })
    p.house.walls.push({ id: uid('w'), a: at(g0), b: at(g1), ...extra })
  }
}

type NewRoom = ToolArgs['create_rooms']['rooms'][number]

/** Ejes (centro de las paredes) de una habitación nueva a partir de sus medidas interiores. */
function newRoomAxis(p: Project, r: NewRoom, t: number): { minX: number; minY: number; maxX: number; maxY: number } {
  const h = t / 2
  if (r.x !== undefined && r.y !== undefined) return { minX: r.x - h, minY: r.y - h, maxX: r.x + r.width + h, maxY: r.y + r.length + h }
  if (r.x !== undefined || r.y !== undefined) throw new ToolError('Para fijar la posición hacen falta x e y.')
  let from
  let half = h
  if (r.next_to) {
    const { room } = roomOf(p, r.next_to)
    from = polygonBounds(room)
    const outward = { right: { x: 1, y: 0 }, left: { x: -1, y: 0 }, below: { x: 0, y: 1 }, above: { x: 0, y: -1 } }[r.side]
    const face = wallFaces([room], p.house.walls).find((f) => dot(f.outward, outward) > 0.9)
    if (face) half = face.thickness / 2
  } else if (p.house.walls.length) {
    const pts = p.house.walls.flatMap((w) => [w.a, w.b])
    from = { minX: Math.min(...pts.map((q) => q.x)), minY: Math.min(...pts.map((q) => q.y)), maxX: Math.max(...pts.map((q) => q.x)), maxY: Math.max(...pts.map((q) => q.y)) }
  } else return { minX: -h, minY: -h, maxX: r.width + h, maxY: r.length + h }

  const across = r.side === 'right' || r.side === 'left'
  // a lo largo del lado compartido: dos paredes propias; en el otro sentido: la compartida y una propia
  const w = r.width + (across ? half + h : t)
  const l = r.length + (across ? t : half + h)
  const place = (lo: number, hi: number, size: number) => (r.align === 'start' ? lo : r.align === 'end' ? hi - size : (lo + hi - size) / 2)
  const minX = r.side === 'right' ? from.maxX : r.side === 'left' ? from.minX - w : place(from.minX, from.maxX, w)
  const minY = r.side === 'below' ? from.maxY : r.side === 'above' ? from.minY - l : place(from.minY, from.maxY, l)
  return { minX, minY, maxX: minX + w, maxY: minY + l }
}

function createRoom(p: Project, r: NewRoom): { center: Vec2; area: number } {
  const thickness = r.wall_thickness ?? p.house.wallThickness
  const ax = newRoomAxis(p, r, thickness)
  const center = { x: (ax.minX + ax.maxX) / 2, y: (ax.minY + ax.maxY) / 2 }
  const inside = (q: Vec2) => q.x > ax.minX + 5 && q.x < ax.maxX - 5 && q.y > ax.minY + 5 && q.y < ax.maxY - 5
  const clash = namedRooms(p.house).find(({ room }) => pointInPolygon(center, room.polygon) || inside(room.centroid))
  if (clash) throw new ToolError(`"${r.name}" quedaría encima de "${clash.name}". Usa otra posición, o add_walls para dividir una habitación.`)
  const c = [
    { x: ax.minX, y: ax.minY },
    { x: ax.maxX, y: ax.minY },
    { x: ax.maxX, y: ax.maxY },
    { x: ax.minX, y: ax.maxY },
  ]
  changingWalls(p, () => c.forEach((q, i) => addMissingWall(p, q, c[(i + 1) % 4], { thickness, height: r.wall_height ?? p.house.wallHeight, color: r.wall_color })))
  const made = detectRooms(p.house.walls).find((x) => pointInPolygon(center, x.polygon))
  if (!made) throw new ToolError(`Las paredes de "${r.name}" no cierran una habitación. Prueba otra posición.`)
  p.house.roomSettings[made.id] = { ...p.house.roomSettings[made.id], name: r.name, ...(r.floor ? { floor: r.floor } : {}) }
  return { center, area: ((ax.maxX - ax.minX) * (ax.maxY - ax.minY)) / 10000 }
}

/** Alarga o acorta: todo lo que está en `line` o más allá se desplaza `delta` cm por el eje dado. */
function stretch(p: Project, k: 'x' | 'y', line: number, delta: number): void {
  const { walls, openings, items } = p.house
  const beyond = (v: number) => v >= line - 1
  if (delta < 0 && walls.some((w) => [w.a, w.b].some((q) => !beyond(q[k]) && q[k] > line + delta - 1))) {
    throw new ToolError('No se puede reducir tanto: hay otra pared en medio. Mueve antes esa pared con update_walls.')
  }
  const centers = openings.map((o) => {
    const w = walls.find((x) => x.id === o.wallId)
    return w ? pointOnWall(w, o.offset) : null
  })
  for (const w of walls) for (const q of [w.a, w.b]) if (beyond(q[k])) q[k] = r1(q[k] + delta)
  openings.forEach((o, i) => {
    const c = centers[i]
    const w = walls.find((x) => x.id === o.wallId)
    if (!c || !w) return
    if (beyond(c[k])) c[k] += delta
    o.offset = r1(projectOnWall(w, c).offset)
  })
  for (const it of items) if (beyond(it[k])) it[k] = r1(it[k] + delta)
  clampOpenings(p, new Set(walls.map((w) => w.id)))
}

/** Mueve un extremo de pared y todos los que estén unidos a él. */
function moveEnd(p: Project, w: Wall, end: 'a' | 'b', to: Vec2, touched: Set<string>): void {
  for (const m of membersAt(p.house.walls, [{ ...w[end] }])) {
    wallOf(p, m.id)[m.end] = { x: r1(to.x), y: r1(to.y) }
    touched.add(m.id)
  }
}

const houseReport = (wallIds?: Iterable<string>) => {
  const { house } = getProject()
  const ids = wallIds && new Set(wallIds)
  return {
    ...(ids ? { walls: house.walls.filter((w) => ids.has(w.id)).map(describeWall) } : {}),
    rooms: namedRooms(house).map((r) => describeRoom(r, house)),
    problems: houseProblems(house),
  }
}

/* ------------------------------------------------------------ puertas y ventanas */

const OPENING_DEFAULTS = {
  door: { width: 80, height: 205, sill: 0, style: 'hinged' },
  window: { width: 120, height: 110, sill: 95, style: 'sliding' },
} as const

type OpeningPatch = Omit<ToolArgs['update_openings']['openings'][number], 'id'>

function setOpening(p: Project, o: Opening, spec: OpeningPatch, isNew: boolean, notes: string[]): void {
  const w = wallOf(p, spec.wall_id ?? o.wallId)
  const moved = isNew || w.id !== o.wallId
  o.wallId = w.id
  if (spec.width !== undefined) o.width = spec.width
  if (spec.height !== undefined) o.height = spec.height
  if (spec.sill !== undefined) o.sill = spec.sill
  if (spec.style) o.style = spec.style
  if (spec.flip !== undefined) o.flip = spec.flip
  if (spec.hinge_left !== undefined) o.hingeLeft = spec.hinge_left
  if (spec.color) o.color = spec.color
  const what = o.type === 'door' ? 'La puerta' : 'La ventana'
  if (o.sill + o.height > w.height) throw new ToolError(`${what} llega a ${o.sill + o.height} cm y la pared ${w.id} mide ${w.height} cm de alto.`)
  const wanted = spec.offset ?? (spec.at ? projectOnWall(w, spec.at).offset : moved ? wallLength(w) / 2 : o.offset)
  const fit = fitOpening(w, p.house.openings.filter((x) => x.id !== o.id), wanted, o.width)
  if (fit === null) throw new ToolError(`${what} de ${o.width} cm no cabe en la pared ${w.id} (${r1(wallLength(w))} cm) cerca de ${r1(wanted)}: se sale o pisa otro hueco.`)
  if (Math.abs(fit - wanted) > 0.5) notes.push(`${what} ${o.id} se movió a offset ${r1(fit)} para que quepa.`)
  o.offset = r1(fit)
}

const openingReport = (ids: string[], notes: string[]) => {
  const { house } = getProject()
  return { openings: house.openings.filter((o) => ids.includes(o.id)).map((o) => describeOpening(o, house)), notes, problems: houseProblems(house) }
}

/* ------------------------------------------------------------ objetos */

type ItemPatch = Omit<ToolArgs['update_items']['items'][number], 'id'>

/** Centro y giro de un objeto con la espalda contra una pared, por el lado de una habitación. */
function againstWall(p: Project, it: PlacedItem, spec: ItemPatch): { x: number; y: number; rotation: number } {
  const w = wallOf(p, spec.wall_id!)
  let faces = wallFaces(spec.room ? [roomOf(p, spec.room).room] : detectRooms(p.house.walls), p.house.walls).filter((f) => f.wallIds.includes(w.id))
  if (spec.wall_offset !== undefined && faces.length > 1) {
    const q = pointOnWall(w, spec.wall_offset)
    const here = faces.filter((f) => dist(q, f.mid) <= f.length / 2 + 1)
    if (here.length) faces = here
  }
  if (!faces.length) throw new ToolError(spec.room ? `La pared ${w.id} no es de la habitación "${spec.room}".` : `La pared ${w.id} no cierra ninguna habitación: usa x, y y rotation.`)
  if (new Set(faces.map((f) => f.roomId)).size > 1) {
    const names = namedRooms(p.house).filter((r) => faces.some((f) => f.roomId === r.room.id)).map((r) => r.name)
    throw new ToolError(`La pared ${w.id} da a varias habitaciones (${names.join(', ')}): indica room.`)
  }
  const n = mul(faces[0].outward, -1)
  const L = wallLength(w)
  const s = spec.wall_offset ?? clamp(projectOnWall(w, faces[0].mid).offset, 0, L)
  if (s > L) throw new ToolError(`wall_offset ${s} se pasa del largo de la pared ${w.id} (${r1(L)} cm).`)
  const c = add(pointOnWall(w, s), mul(n, w.thickness / 2 + it.depth / 2))
  return { x: r1(c.x), y: r1(c.y), rotation: r1(rotationFacing(n)) }
}

function setItem(p: Project, it: PlacedItem, spec: ItemPatch, isNew: boolean): void {
  const moves = [spec.x, spec.y, spec.wall_id, spec.room, spec.rotation, spec.elevation, spec.width, spec.depth, spec.height].some((v) => v !== undefined)
  if (it.locked && moves && spec.locked !== false) throw new ToolError(`"${it.name}" (${it.id}) está bloqueado para no moverlo. Pregunta a la persona; se desbloquea con locked: false.`)

  // ¿Tenía la espalda pegada a una pared? Entonces sigue pegado aunque cambie el fondo.
  const back = !isNew && spec.depth !== undefined ? snapToWall(it, it, p.house.walls, 1.5) : null
  const flush = back !== null && Math.abs(((back.rotation - it.rotation + 540) % 360) - 180) < 1
  const growth = (spec.depth ?? it.depth) - it.depth

  if (spec.name) it.name = spec.name
  if (spec.width !== undefined) it.width = spec.width
  if (spec.depth !== undefined) it.depth = spec.depth
  if (spec.height !== undefined) it.height = spec.height
  if (spec.color) it.color = spec.color
  if (spec.accent) it.accent = spec.accent
  if (spec.light_on !== undefined) it.lightOn = spec.light_on
  if (spec.locked !== undefined) it.locked = spec.locked
  if (spec.params) it.params = { ...it.params, ...spec.params }
  if (spec.rotation !== undefined) it.rotation = r1(((spec.rotation % 360) + 360) % 360)

  if (spec.wall_id) Object.assign(it, againstWall(p, it, spec))
  else if (spec.x !== undefined || spec.y !== undefined) {
    if (isNew && (spec.x === undefined || spec.y === undefined)) throw new ToolError(`Para colocar "${it.name}" hacen falta x e y.`)
    it.x = r1(spec.x ?? it.x)
    it.y = r1(spec.y ?? it.y)
    // Como al colocarlo a mano: lo de pared va siempre a la pared más cercana.
    const snap = it.mount === 'wall' ? snapToWall(it, it, p.house.walls, Infinity) : null
    if (snap) Object.assign(it, { x: r1(snap.x), y: r1(snap.y), rotation: r1(snap.rotation) })
  } else if (spec.room) {
    if (it.mount === 'wall') throw new ToolError(`"${it.name}" va en la pared: indica wall_id.`)
    const { room } = roomOf(p, spec.room)
    it.x = r1(room.centroid.x)
    it.y = r1(room.centroid.y)
  } else if (isNew) throw new ToolError(`Falta dónde colocar "${it.name}": usa wall_id, x e y, o room.`)
  else if (flush && growth) {
    const front = rotate({ x: 0, y: 1 }, it.rotation)
    it.x = r1(it.x + (front.x * growth) / 2)
    it.y = r1(it.y + (front.y * growth) / 2)
  }

  if (spec.elevation !== undefined) it.elevation = spec.elevation
  else if (it.mount === 'ceiling' && (isNew || spec.height !== undefined)) it.elevation = Math.max(0, p.house.wallHeight - it.height)
}

function newItem(p: Project, spec: ToolArgs['add_items']['items'][number]): PlacedItem {
  const id = uid('i')
  const at = { x: 0, y: 0, rotation: 0 }
  if (spec.copy_of) {
    const src = itemOf(p, spec.copy_of)
    return { ...src, params: src.params && { ...src.params }, id, locked: undefined }
  }
  if (spec.catalog_id) {
    const c = must(getCatalogItem(spec.catalog_id), `No existe "${spec.catalog_id}" en el catálogo; búscalo con search_catalog`)
    return {
      id,
      catalogId: c.id,
      name: c.name,
      kind: c.kind,
      width: c.width,
      depth: c.depth,
      height: c.height,
      ...at,
      elevation: c.mount === 'floor' ? 0 : (c.elevation ?? 100),
      color: c.color,
      accent: c.accent,
      mount: c.mount,
      emitsLight: c.emitsLight,
      params: c.params && { ...c.params },
    }
  }
  if (!spec.kind || spec.width === undefined || spec.depth === undefined || spec.height === undefined) {
    throw new ToolError('Cada objeto necesita catalog_id, copy_of, o bien kind con width, depth y height.')
  }
  const mount = spec.mount ?? 'floor'
  const { kind, width, depth, height } = spec
  const emitsLight = kind === 'floorLamp' || kind === 'tableLamp' || kind === 'ceilingLamp' || undefined
  return { id, name: KIND_LABELS[kind], kind, width, depth, height, ...at, elevation: mount === 'floor' ? 0 : 100, color: '#c8c2b8', mount, emitsLight }
}

const itemReport = (ids: string[]) => {
  const { house } = getProject()
  const rooms = namedRooms(house)
  return { items: house.items.filter((i) => ids.includes(i.id)).map((i) => describeItem(i, rooms)), problems: houseProblems(house, new Set(ids)) }
}

/* ------------------------------------------------------------ closets */

const moduleBits = (m: Partial<ClosetModule>): Partial<ClosetModule> => Object.fromEntries(Object.entries(m).filter(([k, v]) => v !== undefined && k !== 'id'))

/** Reemplaza el interior con la misma limpieza que las propuestas del asistente. */
function replaceModules(p: Project, c: ClosetDesign, modules: ToolArgs['save_closet']['modules']): string[] {
  const prepared = prepareCloset({ modules } as ClosetProposalInput, p, c.id)
  if (!prepared) return []
  c.modules = prepared.modules.map((m) => ({ ...m, id: uid('m') }))
  return prepared.notes
}

/* ------------------------------------------------------------ catálogo */

const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

/* ------------------------------------------------------------ herramientas */

const handlers: Handlers = {
  get_project: () => {
    const ui = useUI.getState()
    return {
      ...describeProject(getProject()),
      screen: { mode: ui.mode, view: ui.view, camera: ui.cameraMode, active_closet_id: ui.activeClosetId, selected: ui.selection },
    }
  },

  search_catalog: ({ query, category, kind, max_width, limit }) => {
    const words = plain(query ?? '').split(/[^a-z0-9]+/).filter((w) => w.length > 1)
    const found = allCatalogItems()
      .filter((c) => (!category || c.category === category) && (!kind || c.kind === kind) && (max_width === undefined || c.width <= max_width))
      .map((c) => {
        const title = plain(`${c.name} ${KIND_LABELS[c.kind]}`)
        const rest = plain([c.brand, CATEGORIES.find((x) => x.id === c.category)?.label, c.kind, ...(c.tags ?? [])].join(' '))
        // sin la "s" final: "lámparas" también encuentra "lámpara"
        const score = words.reduce((n, w) => {
          const stem = w.length > 3 ? w.replace(/s$/, '') : w
          return n + (title.includes(stem) ? 2 : rest.includes(stem) ? 1 : 0)
        }, 0)
        return { c, score }
      })
      .filter((x) => !words.length || x.score > 0)
      .sort((a, b) => b.score - a.score)
    return {
      total: found.length,
      items: found.slice(0, limit).map(({ c }) => ({
        catalog_id: c.id,
        name: c.name,
        kind: c.kind,
        category: c.category,
        width: c.width,
        depth: c.depth,
        height: c.height,
        color: c.color,
        mount: c.mount,
        ...(c.brand ? { brand: c.brand } : {}),
        ...(c.price ? { price: c.price } : {}),
        ...(c.approx ? { approx: true } : {}),
      })),
    }
  },

  create_rooms: ({ rooms }) => {
    const made = edit((p) => rooms.map((r) => createRoom(p, r)))
    if (useUI.getState().cameraMode !== 'walk') fitCamera3D()
    const report = houseReport()
    const now = detectRooms(getProject().house.walls)
    const notes = made.flatMap(({ center, area }, i) => {
      const room = now.find((x) => pointInPolygon(center, x.polygon))
      return room && Math.abs(room.area - area) > 0.3 ? [`"${rooms[i].name}" no quedó con la forma pedida: otra pared la cruza. Revisa sus medidas en rooms.`] : []
    })
    return { ...report, notes }
  },

  update_rooms: ({ rooms }) => {
    edit((p) => {
      for (const r of rooms) {
        const { room, name } = roomOf(p, r.room)
        const s = { ...p.house.roomSettings[room.id] }
        if (r.name) s.name = r.name
        if (r.floor) s.floor = r.floor
        if (r.floor_color !== undefined) s.floorColor = r.floor_color ?? undefined
        if (r.wall_finish) s.wallFinish = r.wall_finish === 'bathTile' ? 'bathTile' : undefined
        p.house.roomSettings[room.id] = s
        if (r.wall_color) for (const w of p.house.walls) if (room.wallIds.includes(w.id)) w.color = r.wall_color
        for (const [size, k] of [[r.width, 'x'], [r.length, 'y']] as const) {
          if (size === undefined) continue
          const rect = roomRect(must(detectRooms(p.house.walls).find((x) => x.id === room.id), `"${name}" ya no existe`), p.house.walls)
          if (!rect) throw new ToolError(`"${name}" no es rectangular: cambia sus paredes con update_walls.`)
          const [lo, hi, line] = k === 'x' ? [rect.inner.minX, rect.inner.maxX, rect.axis.maxX] : [rect.inner.minY, rect.inner.maxY, rect.axis.maxY]
          const delta = size - (hi - lo)
          if (Math.abs(delta) > 0.05) stretch(p, k, line, delta)
        }
      }
    })
    return houseReport()
  },

  add_walls: ({ walls }) => {
    const ids = edit((p) =>
      changingWalls(p, () =>
        walls.map((w) => {
          if (dist(w.from, w.to) < 5) throw new ToolError('Una pared debe medir al menos 5 cm.')
          const id = uid('w')
          p.house.walls.push({ id, a: { ...w.from }, b: { ...w.to }, thickness: w.thickness ?? p.house.wallThickness, height: w.height ?? p.house.wallHeight, color: w.color })
          return id
        }),
      ),
    )
    return houseReport(ids)
  },

  update_walls: ({ walls }) => {
    const touched = new Set<string>()
    edit((p) =>
      changingWalls(p, () => {
        for (const u of walls) {
          const w = wallOf(p, u.id)
          touched.add(w.id)
          if (u.from) moveEnd(p, w, 'a', u.from, touched)
          if (u.to) moveEnd(p, w, 'b', u.to, touched)
          if (u.length !== undefined) moveEnd(p, w, 'b', add(w.a, mul(wallDir(w), u.length)), touched)
          if (u.thickness !== undefined) w.thickness = u.thickness
          if (u.height !== undefined) w.height = u.height
          if (u.color !== undefined) w.color = u.color ?? undefined
        }
        const short = p.house.walls.find((w) => touched.has(w.id) && wallLength(w) < 5)
        if (short) throw new ToolError(`La pared ${short.id} quedaría de menos de 5 cm. Si sobra, bórrala con delete_elements.`)
        clampOpenings(p, touched)
      }),
    )
    return houseReport(touched)
  },

  add_openings: ({ openings }) => {
    const notes: string[] = []
    const ids = edit((p) =>
      openings.map((s) => {
        const o: Opening = { id: uid('o'), wallId: s.wall_id, type: s.type, offset: 0, ...OPENING_DEFAULTS[s.type] }
        setOpening(p, o, s, true, notes)
        p.house.openings.push(o)
        return o.id
      }),
    )
    return openingReport(ids, notes)
  },

  update_openings: ({ openings }) => {
    const notes: string[] = []
    edit((p) => {
      for (const s of openings) setOpening(p, must(p.house.openings.find((o) => o.id === s.id), `No existe la puerta o ventana ${s.id}`), s, false, notes)
    })
    return openingReport(openings.map((o) => o.id), notes)
  },

  add_items: ({ items }) => {
    const ids = edit((p) =>
      items.map((s) => {
        const it = newItem(p, s)
        // La copia sale al lado del original si no se dice dónde.
        const spec = s.copy_of && [s.x, s.y, s.wall_id, s.room].every((v) => v === undefined) ? { ...s, x: it.x + 30, y: it.y + 30 } : s
        setItem(p, it, spec, true)
        p.house.items.push(it)
        return it.id
      }),
    )
    return itemReport(ids)
  },

  update_items: ({ items }) => {
    edit((p) => {
      for (const s of items) setItem(p, itemOf(p, s.id), s, false)
    })
    return itemReport(items.map((i) => i.id))
  },

  delete_elements: ({ ids }) => {
    const gone = new Set(ids)
    const deleted = edit((p) => {
      const known = new Set([...p.house.walls, ...p.house.openings, ...p.house.items, ...p.closets].map((x) => x.id))
      const missing = ids.filter((x) => !known.has(x))
      if (missing.length) throw new ToolError(`No se borró nada: no existe ${missing.join(', ')}. Mira los ids actuales con get_project.`)
      return changingWalls(p, () => {
        const h = p.house
        const n = h.walls.length + h.openings.length + h.items.length + p.closets.length
        h.walls = h.walls.filter((w) => !gone.has(w.id))
        h.openings = h.openings.filter((o) => !gone.has(o.id) && !gone.has(o.wallId))
        h.items = h.items.filter((i) => !gone.has(i.id))
        p.closets = p.closets.filter((c) => !gone.has(c.id))
        return n - (h.walls.length + h.openings.length + h.items.length + p.closets.length)
      })
    })
    const ui = useUI.getState()
    ui.set({ selection: null, ...(ui.activeClosetId && gone.has(ui.activeClosetId) ? { activeClosetId: null } : {}) })
    return { deleted, ...houseReport() }
  },

  set_house_style: (a) => {
    edit((p) => {
      const h = p.house
      if (a.project_name) p.name = a.project_name
      if (a.wall_color) {
        h.wallColor = a.wall_color
        for (const w of h.walls) delete w.color
      }
      if (a.floor) {
        h.defaultFloor = a.floor
        for (const s of Object.values(h.roomSettings)) delete s.floor
      }
      if (a.wall_height !== undefined) {
        h.wallHeight = a.wall_height
        for (const w of h.walls) w.height = a.wall_height
      }
      if (a.wall_thickness !== undefined) h.wallThickness = a.wall_thickness
    })
    const p = getProject()
    return { name: p.name, wall_color: p.house.wallColor, floor: p.house.defaultFloor, wall_height: p.house.wallHeight, wall_thickness: p.house.wallThickness, problems: houseProblems(p.house) }
  },

  new_house: () => {
    edit((p) => {
      p.house = emptyHouse()
    })
    useUI.getState().set({ selection: null, placingCatalogId: null })
    return { ok: true, note: 'La casa está vacía. Si fue un error, undo la recupera.' }
  },

  save_closet: (a) => {
    const { id, notes } = edit((p) => {
      let c: ClosetDesign
      if (a.closet_id) c = closetOf(p, a.closet_id)
      else {
        p.closets.push({ ...seedCloset(), modules: [], name: `Closet ${p.closets.length + 1}`, id: uid('closet') })
        c = p.closets[p.closets.length - 1]
      }
      if (a.name) c.name = a.name
      if (a.width !== undefined) c.width = a.width
      if (a.depth !== undefined) c.depth = a.depth
      if (a.height !== undefined) c.height = a.height
      if (a.loft_height !== undefined) c.loftHeight = a.loft_height
      if (a.column_width !== undefined) c.columnWidth = a.column_width
      if (a.column_side) c.columnSide = a.column_side
      if (a.doors) c.doors = a.doors
      if (a.frame_color) c.frameColor = a.frame_color
      if (a.board_color) c.boardColor = a.board_color
      if (a.wall_color) c.wallColor = a.wall_color
      if (a.preset && a.modules) throw new ToolError('Usa preset o modules, no los dos.')
      if (a.preset) c.modules = generatePreset(c, a.preset)
      return { id: c.id, notes: a.modules ? replaceModules(p, c, a.modules) : [] }
    })
    if (!a.closet_id) useUI.getState().set({ activeClosetId: id, selection: null })
    return { closet: describeCloset(closetOf(getProject(), id)), notes }
  },

  edit_closet_modules: (a) => {
    edit((p) => {
      const c = closetOf(p, a.closet_id)
      const mod = (id: string) => must(c.modules.find((m) => m.id === id), `No existe el módulo ${id}`)
      for (const id of a.delete ?? []) mod(id)
      c.modules = c.modules.filter((m) => !a.delete?.includes(m.id))
      for (const u of a.update ?? []) Object.assign(mod(u.id), moduleBits(u))
      for (const n of a.add ?? []) c.modules.push({ ...buildNewModule(c, n.type), ...moduleBits(n), id: uid('m') } as ClosetModule)
    })
    return { closet: describeCloset(closetOf(getProject(), a.closet_id)) }
  },

  add_to_catalog: async ({ items }) => {
    const drafts = items.map((i) => {
      const d = sanitizeCatalogDraft(i)
      if (!d) throw new ToolError(`"${i.name}" no se pudo guardar: revisa sus datos.`)
      return d
    })
    const saved = await useSharedCatalog.getState().add(drafts)
    return { saved: saved.map((c) => ({ catalog_id: c.id, name: c.name })) }
  },

  set_environment: (a) => {
    useProject.getState().setEnvironment({
      ...(a.time_of_day !== undefined ? { timeOfDay: a.time_of_day } : {}),
      ...(a.lights ? { lights: a.lights } : {}),
      ...(a.north_deg !== undefined ? { northDeg: a.north_deg % 360 } : {}),
    })
    return getProject().environment
  },

  set_view: (a) => {
    const p = getProject()
    const ui = useUI.getState()
    let selection: Selection | undefined
    if (a.select === null) selection = null
    else if (a.select !== undefined) {
      const id = a.select
      const has = (l: { id: string }[]) => l.some((x) => x.id === id)
      selection = has(p.house.items) ? { type: 'item', id } : has(p.house.walls) ? { type: 'wall', id } : has(p.house.openings) ? { type: 'opening', id } : { type: 'room', id: roomOf(p, id).room.id }
    }
    if (a.closet_id) closetOf(p, a.closet_id)
    ui.set({
      ...(a.mode ? { mode: a.mode, placingCatalogId: null } : {}),
      ...(a.view ? { view: a.view } : {}),
      ...(a.camera ? { cameraMode: a.camera } : {}),
      ...(a.walls ? { wallView: a.walls } : {}),
      ...(a.ceiling !== undefined ? { showCeiling: a.ceiling } : {}),
      ...(a.closet_id ? { activeClosetId: a.closet_id } : {}),
      ...(selection !== undefined ? { selection } : {}),
    })
    const now = useUI.getState()
    return { mode: now.mode, view: now.view, camera: now.cameraMode, walls: now.wallView, ceiling: now.showCeiling, active_closet_id: now.activeClosetId, selected: now.selection }
  },

  take_screenshot: async () => {
    const data = await captureScene()
    if (!data) throw new ToolError('No hay una vista 3D abierta. Ábrela con set_view (view "3d" o mode "closet") y vuelve a pedirla; si sigue sin salir, la persona debe mostrar la pestaña.')
    return new WithImage({ ok: true }, { mimeType: 'image/jpeg', data })
  },

  undo: ({ steps }) => timeTravel(steps, undo, 'pastStates'),
  redo: ({ steps }) => timeTravel(steps, redo, 'futureStates'),
}

function timeTravel(steps: number, go: () => void, stack: 'pastStates' | 'futureStates') {
  let done = 0
  while (done < steps && useProject.temporal.getState()[stack].length > 0) {
    go()
    done++
  }
  return { steps_done: done, project: describeProject(getProject()) }
}

export async function runTool(tool: string, args: unknown): Promise<unknown> {
  if (!Object.hasOwn(handlers, tool)) throw new ToolError(`La herramienta ${tool} no existe en esta versión de la app: recarga la página.`)
  return await (handlers[tool as ToolName] as (a: unknown) => unknown)(args)
}

