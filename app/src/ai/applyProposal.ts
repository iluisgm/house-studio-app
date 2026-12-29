import { allCatalogItems } from '../catalog'
import { findCollisions } from '../core/geometry/collision'
import type { CatalogItem, ClosetDesign, ClosetFill, ClosetMaterial, ClosetModule, FloorMaterialId, Mount, PlacedItem, Project } from '../core/types'
import { CLOSET_MODULE_TYPES, MODEL_KINDS } from '../core/types'
import { uid } from '../core/units'
import { getProject, useProject } from '../store/useProject'
import { useUI } from '../store/useUI'
import { activeCloset, houseBounds } from './context'
import type { ClosetProposalInput, HouseProposalInput } from './protocol'

/**
 * Validación y aplicación de propuestas. Nada de lo que devuelve el modelo se confía:
 * se acota, se corrige y se informa de cada corrección en `notes`.
 */

const FLOORS: readonly FloorMaterialId[] = ['marble', 'wood', 'tile', 'concrete', 'carpet', 'vinyl']
const MOUNTS: readonly Mount[] = ['floor', 'wall', 'ceiling']
const FILLS: readonly ClosetFill[] = ['none', 'shirts', 'long', 'pants', 'folded', 'shoes', 'boxes', 'suitcases', 'bags']
const MATERIALS: readonly ClosetMaterial[] = ['board', 'wire', 'fabric', 'plastic']
const MAX_HOUSE_ITEMS = 60
const MAX_CLOSET_MODULES = 40

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
const round1 = (n: number) => Math.round(n * 10) / 10
// eslint-disable-next-line no-control-regex
const str = (x: unknown, max: number): string => (typeof x === 'string' ? x.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max) : '')

export function normalizeHex(x: unknown): string | undefined {
  if (typeof x !== 'string') return undefined
  const s = x.trim()
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.toLowerCase()
  if (/^#[0-9a-fA-F]{3}$/.test(s)) return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`.toLowerCase()
  return undefined
}

export function cleanPalette(p: unknown): string[] {
  if (!Array.isArray(p)) return []
  return p.map(normalizeHex).filter((c): c is string => !!c).slice(0, 8)
}

export interface PreparedItem {
  item: Omit<PlacedItem, 'id'>
  reason: string
}

export interface PreparedHouse {
  items: PreparedItem[]
  removeIds: string[]
  removeNames: string[]
  wallColor?: string
  floor?: FloorMaterialId
  notes: string[]
}

function findCatalog(id: string | undefined, custom: CatalogItem[]): CatalogItem | undefined {
  if (!id) return undefined
  return allCatalogItems().find((c) => c.id === id) ?? custom.find((c) => c.id === id)
}

export function prepareHouse(raw: HouseProposalInput, project: Project = getProject()): PreparedHouse {
  const notes: string[] = []
  const { house } = project
  const bounds = houseBounds(house)
  const wallH = house.wallHeight || 235
  const list = Array.isArray(raw.items) ? raw.items : []
  if (list.length > MAX_HOUSE_ITEMS) notes.push(`Se limitó a ${MAX_HOUSE_ITEMS} objetos (la propuesta traía ${list.length}).`)

  let clamped = 0
  let moved = 0
  let skipped = 0
  const items: PreparedItem[] = []
  for (const it of list.slice(0, MAX_HOUSE_ITEMS)) {
    if (typeof it !== 'object' || it === null) {
      skipped++
      continue
    }
    const cat = findCatalog(typeof it.catalogId === 'string' ? it.catalogId : undefined, project.customCatalog)
    const kind = (MODEL_KINDS as readonly string[]).includes(it.kind ?? '') ? (it.kind as PlacedItem['kind']) : cat?.kind
    if (!kind) {
      skipped++
      continue
    }
    const dim = (v: unknown, fallback: number | undefined, lo: number, hi: number): number => {
      const base = isNum(v) ? v : (fallback ?? (lo + hi) / 4)
      const out = clamp(base, lo, hi)
      if (out !== base) clamped++
      return round1(out)
    }
    const width = dim(it.width, cat?.width, 3, 600)
    const depth = dim(it.depth, cat?.depth, 1, 600)
    const height = dim(it.height, cat?.height, 1, 400)
    const mount: Mount = (MOUNTS as readonly string[]).includes(it.mount ?? '') ? (it.mount as Mount) : (cat?.mount ?? 'floor')
    const rotation = isNum(it.rotation) ? ((Math.round(it.rotation) % 360) + 360) % 360 : 0

    let elevation = isNum(it.elevation) ? it.elevation : (cat?.elevation ?? (mount === 'wall' ? 100 : 0))
    if (mount === 'floor') elevation = 0
    else if (mount === 'ceiling') elevation = wallH - height
    elevation = round1(clamp(elevation, 0, Math.max(0, wallH + 100 - height)))

    // Caja envolvente rotada de la huella
    const rad = (rotation * Math.PI) / 180
    const hx = (Math.abs(Math.cos(rad)) * width + Math.abs(Math.sin(rad)) * depth) / 2
    const hy = (Math.abs(Math.sin(rad)) * width + Math.abs(Math.cos(rad)) * depth) / 2
    const x = isNum(it.x) ? it.x : bounds ? (bounds.minX + bounds.maxX) / 2 : 0
    const y = isNum(it.y) ? it.y : bounds ? (bounds.minY + bounds.maxY) / 2 : 0
    const place = (v: number, lo: number, hi: number, half: number) => (hi - lo >= 2 * half ? clamp(v, lo + half, hi - half) : (lo + hi) / 2)
    const lim = bounds ?? { minX: -5000, minY: -5000, maxX: 5000, maxY: 5000 }
    const nx = place(x, lim.minX, lim.maxX, hx)
    const ny = place(y, lim.minY, lim.maxY, hy)
    if (Math.abs(nx - x) > 0.5 || Math.abs(ny - y) > 0.5) moved++

    const name = str(it.name, 60) || cat?.name || 'Objeto'
    items.push({
      item: {
        catalogId: cat?.id,
        name,
        kind,
        width,
        depth,
        height,
        x: round1(nx),
        y: round1(ny),
        elevation,
        rotation,
        color: normalizeHex(it.color) ?? cat?.color ?? '#9aa0a6',
        accent: normalizeHex(it.accent) ?? cat?.accent,
        mount,
        emitsLight: cat?.emitsLight,
        params: cat?.params ? { ...cat.params } : undefined,
      },
      reason: str(it.reason, 200),
    })
  }
  if (skipped) notes.push(`Se descartaron ${skipped} objeto(s) sin tipo válido.`)
  if (clamped) notes.push(`Se corrigieron medidas fuera de rango en ${clamped} valor(es).`)
  if (moved) notes.push(`${moved} objeto(s) se movieron para quedar dentro de la casa.`)

  const existing = new Map(house.items.map((i) => [i.id, i.name]))
  const requested = Array.isArray(raw.remove_item_ids) ? raw.remove_item_ids.filter((i): i is string => typeof i === 'string') : []
  const removeIds = [...new Set(requested)].filter((i) => existing.has(i))
  const ignored = new Set(requested).size - removeIds.length
  if (ignored > 0) notes.push(`Se ignoraron ${ignored} id(s) a quitar que no existen.`)

  const floor = (FLOORS as readonly string[]).includes(raw.floor ?? '') ? (raw.floor as FloorMaterialId) : undefined
  return { items, removeIds, removeNames: removeIds.map((i) => existing.get(i) ?? i), wallColor: normalizeHex(raw.wallColor), floor, notes }
}

export interface ApplyResult {
  message: string
  warnings: string[]
}

export function applyHouse(raw: HouseProposalInput): ApplyResult {
  const prepared = prepareHouse(raw)
  if (prepared.items.length === 0 && prepared.removeIds.length === 0 && !prepared.wallColor && !prepared.floor) {
    return { message: 'La propuesta no tenía cambios válidos, no se aplicó nada.', warnings: prepared.notes }
  }
  const newIds: string[] = prepared.items.map(() => uid('i'))
  useProject.getState().mutate((p) => {
    if (prepared.removeIds.length) {
      const rm = new Set(prepared.removeIds)
      p.house.items = p.house.items.filter((i) => !rm.has(i.id))
    }
    prepared.items.forEach((pi, idx) => {
      p.house.items.push({ ...pi.item, id: newIds[idx] })
    })
    if (prepared.wallColor) {
      p.house.wallColor = prepared.wallColor
      for (const w of p.house.walls) if (w.color) w.color = undefined
    }
    if (prepared.floor) {
      p.house.defaultFloor = prepared.floor
      for (const rs of Object.values(p.house.roomSettings)) if (rs.floor) rs.floor = prepared.floor
    }
  })
  const warnings = [...prepared.notes]
  try {
    const hit = new Set(findCollisions(getProject().house))
    const n = newIds.filter((i) => hit.has(i)).length
    if (n > 0) warnings.push(`${n} objeto(s) nuevos chocan con algo (se ven en rojo); muévelos a mano si hace falta.`)
  } catch {
    /* sin colisiones disponibles */
  }
  useUI.getState().set({ selection: null })
  const parts: string[] = []
  if (prepared.items.length) parts.push(`${prepared.items.length} objeto(s) añadidos`)
  if (prepared.removeIds.length) parts.push(`${prepared.removeIds.length} quitado(s)`)
  if (prepared.wallColor) parts.push('color de paredes')
  if (prepared.floor) parts.push('piso')
  return { message: `Listo: ${parts.join(', ')}. Si no te gusta, Ctrl+Z lo deshace todo de una vez.`, warnings }
}

/* ------------------------------------------------------------------ closet */

export interface PreparedCloset {
  closetId: string
  closetName: string
  modules: Omit<ClosetModule, 'id'>[]
  frameColor?: string
  boardColor?: string
  notes: string[]
}

export function prepareCloset(
  raw: ClosetProposalInput,
  project: Project = getProject(),
  activeId: string | null = useUI.getState().activeClosetId,
): PreparedCloset | null {
  const closet: ClosetDesign | null = activeCloset(project, activeId)
  if (!closet) return null
  const notes: string[] = []
  const W = closet.width
  const H = closet.height
  const list = Array.isArray(raw.modules) ? raw.modules : []
  if (list.length > MAX_CLOSET_MODULES) notes.push(`Se limitó a ${MAX_CLOSET_MODULES} módulos (la propuesta traía ${list.length}).`)
  let adjusted = 0
  let skipped = 0
  const modules: Omit<ClosetModule, 'id'>[] = []
  for (const m of list.slice(0, MAX_CLOSET_MODULES)) {
    if (typeof m !== 'object' || m === null || !(CLOSET_MODULE_TYPES as readonly string[]).includes(m.type ?? '')) {
      skipped++
      continue
    }
    const type = m.type as ClosetModule['type']
    const thin = type === 'shelf' ? 'h' : type === 'divider' ? 'w' : null
    const num = (v: unknown, fb: number) => (isNum(v) ? v : fb)
    let x = clamp(num(m.x, 0), 0, W - 1)
    let y = clamp(num(m.y, 0), 0, H - 1)
    let width = num(m.width, thin === 'w' ? closet.panelThickness : W)
    let height = num(m.height, thin === 'h' ? closet.panelThickness : 30)
    width = thin === 'w' ? clamp(width, 0.8, 6) : clamp(width, 5, W)
    height = thin === 'h' ? clamp(height, 0.8, 6) : clamp(height, 2, H)
    if (x + width > W) x = Math.max(0, W - width)
    if (y + height > H) {
      if (thin === 'h') y = H - height
      else height = H - y
    }
    // El maletero: nada, salvo la propia tablilla, cruza la altura del subtecho.
    const loft = closet.loftHeight
    if (loft !== null && thin !== 'h' && y < loft && y + height > loft) height = Math.max(2, loft - y)
    const before = [m.x, m.y, m.width, m.height]
    if ([x, y, width, height].some((v, i) => !isNum(before[i]) || Math.abs((before[i] as number) - v) > 0.5)) adjusted++

    const out: Omit<ClosetModule, 'id'> = { type, x: round1(x), y: round1(y), width: round1(width), height: round1(height) }
    if (isNum(m.depth)) out.depth = round1(clamp(m.depth, 5, closet.depth))
    if (isNum(m.count)) out.count = Math.round(clamp(m.count, 1, 12))
    if (isNum(m.columns)) out.columns = Math.round(clamp(m.columns, 1, 12))
    if ((FILLS as readonly string[]).includes(m.fill ?? '')) out.fill = m.fill as ClosetFill
    const material = (m as { material?: unknown }).material
    if (typeof material === 'string' && material !== 'board' && (MATERIALS as readonly string[]).includes(material)) out.material = material as ClosetMaterial
    const color = normalizeHex(m.color)
    if (color) out.color = color
    const label = str(m.label, 40)
    if (label) out.label = label
    modules.push(out)
  }
  if (skipped) notes.push(`Se descartaron ${skipped} módulo(s) con tipo inválido.`)
  if (adjusted) notes.push(`Se ajustaron medidas o posición de ${adjusted} módulo(s) para que quepan en el interior${closet.loftHeight !== null ? ' y respeten el maletero' : ''}.`)
  return { closetId: closet.id, closetName: closet.name, modules, frameColor: normalizeHex(raw.frameColor), boardColor: normalizeHex(raw.boardColor), notes }
}

export function applyCloset(raw: ClosetProposalInput): ApplyResult {
  const prepared = prepareCloset(raw)
  if (!prepared) return { message: 'No hay un closet activo para aplicar la propuesta.', warnings: [] }
  if (prepared.modules.length === 0) return { message: 'La propuesta no tenía módulos válidos, no se aplicó nada.', warnings: prepared.notes }
  useProject.getState().mutate((p) => {
    const c = p.closets.find((x) => x.id === prepared.closetId)
    if (!c) return
    c.modules = prepared.modules.map((m) => ({ ...m, id: uid('m') }))
    if (prepared.frameColor) c.frameColor = prepared.frameColor
    if (prepared.boardColor) c.boardColor = prepared.boardColor
  })
  useUI.getState().set({ selection: null })
  return {
    message: `Listo: el closet "${prepared.closetName}" ahora tiene ${prepared.modules.length} módulo(s). Si no te gusta, Ctrl+Z lo deshace de una vez.`,
    warnings: prepared.notes,
  }
}

export const MODULE_LABELS: Record<string, string> = {
  shelf: 'Tablilla',
  rod: 'Zona de colgado',
  drawers: 'Gavetero',
  shoeRack: 'Zapatera',
  divider: 'Divisor',
  basket: 'Canasta',
  cubby: 'Nichos',
}
