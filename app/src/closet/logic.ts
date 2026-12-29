import type { ClosetDesign, ClosetFill, ClosetMaterial, ClosetModule, ClosetModuleType } from '../core/types'
import { formatLength } from '../core/format'
import { uid } from '../core/units'
import type { Units } from '../core/format'
import type { ClosetProduct } from './products'
import { getClosetProduct } from './products'

/* ------------------------------------------------------------------
 * LÓGICA DEL CLOSET (pura, sin React). Firmas estables: las usa el asistente IA.
 * Todo en centímetros. Convención de ClosetModule: ver core/types.ts.
 * ------------------------------------------------------------------ */

/** Distancia del centro del tubo al borde superior de la caja de un `rod`. */
export const ROD_DROP = 3
/** Espacio libre entre la caja del tubo y la cara inferior del maletero / techo. */
export const ROD_GAP = 5
/** Ancho aproximado que ocupa un par de zapatos por nivel. */
export const SHOE_PAIR_CM = 22
/** Separación entre prendas colgadas. */
export const HANGER_CM = 2.5
/** Libre mínimo bajo el tubo según contenido. */
export const CLEARANCE_SHIRTS = 100
export const CLEARANCE_LONG = 150
export const CLEARANCE_PANTS = 70

export const MODULE_DEFAULTS: Record<
  ClosetModuleType,
  { label: string; description: string; width: number; height: number; count?: number; fill?: ClosetFill }
> = {
  rod: { label: 'Tubo de colgado', description: 'Perchas con camisas, vestidos o pantalones.', width: 80, height: 110, fill: 'shirts' },
  shelf: { label: 'Tablilla', description: 'Repisa horizontal para ropa doblada, cajas o bolsos.', width: 80, height: 1.8, fill: 'folded' },
  drawers: { label: 'Gavetero', description: 'Gavetas con frentes y tiradores.', width: 60, height: 75, count: 3, fill: 'none' },
  shoeRack: { label: 'Zapatera', description: 'Niveles para pares de zapatos.', width: 80, height: 60, count: 3, fill: 'shoes' },
  divider: { label: 'Divisor', description: 'Panel vertical que separa zonas.', width: 1.8, height: 120 },
  basket: { label: 'Canasta', description: 'Cesta extraíble para accesorios o ropa interior.', width: 40, height: 25, fill: 'folded' },
  cubby: { label: 'Cubos', description: 'Nichos en cuadrícula para bolsos o ropa doblada.', width: 60, height: 60, count: 2, fill: 'folded' },
}

export const FILL_LABELS: Record<ClosetFill, string> = {
  none: 'Vacío',
  shirts: 'Camisas',
  long: 'Prendas largas',
  pants: 'Pantalones',
  folded: 'Ropa doblada',
  shoes: 'Zapatos',
  boxes: 'Cajas',
  suitcases: 'Maletas',
  bags: 'Bolsos',
}

/** Contenidos que tienen sentido por tipo de módulo. */
export const FILLS_BY_TYPE: Record<ClosetModuleType, ClosetFill[]> = {
  rod: ['none', 'shirts', 'long', 'pants'],
  shelf: ['none', 'folded', 'shoes', 'boxes', 'bags', 'suitcases'],
  drawers: ['none'],
  shoeRack: ['none', 'shoes'],
  divider: ['none'],
  basket: ['none', 'folded', 'bags'],
  cubby: ['none', 'folded', 'shoes', 'boxes', 'bags'],
}

/* ---------------------------------------------------------------- materiales */

export const MATERIAL_LABELS: Record<ClosetMaterial, string> = { board: 'Tablero', wire: 'Rejilla', fabric: 'Tela', plastic: 'Plástico' }
/** Color por defecto de cada material (el tablero usa el color del closet). */
export const MATERIAL_COLORS: Record<Exclude<ClosetMaterial, 'board'>, string> = { wire: '#f4f4f2', fabric: '#b9b4aa', plastic: '#f4f4f2' }
export const COLOR_SWATCHES: { label: string; value: string }[] = [
  { label: 'Blanco', value: '#f4f4f2' },
  { label: 'Negro', value: '#26262a' },
  { label: 'Gris', value: '#8a8f98' },
  { label: 'Madera', value: '#c8a97e' },
]

const MATERIAL_NAMES: Record<Exclude<ClosetMaterial, 'board'>, Partial<Record<ClosetModuleType, string>>> = {
  wire: {
    shelf: 'Repisa de rejilla',
    rod: 'Rejilla con tubo',
    shoeRack: 'Zapatera de rejilla',
    basket: 'Canasta de alambre',
    cubby: 'Canastas de alambre',
    drawers: 'Gavetero de canastas',
    divider: 'Postes',
  },
  fabric: { shelf: 'Organizador de tela', basket: 'Organizador de tela', cubby: 'Organizador de tela' },
  plastic: { drawers: 'Cajas apilables', cubby: 'Cajas apilables', basket: 'Caja plástica' },
}

export const moduleMaterial = (m: { material?: ClosetMaterial }): ClosetMaterial => m.material ?? 'board'
/** Nombre de un tipo de módulo según su material. */
export function typeLabel(type: ClosetModuleType, material?: ClosetMaterial): string {
  return (material && material !== 'board' ? MATERIAL_NAMES[material][type] : undefined) ?? MODULE_DEFAULTS[type].label
}
/** Color efectivo con que se dibuja un módulo. */
export function materialColor(m: ClosetModule, boardColor: string): string {
  const mat = moduleMaterial(m)
  return m.color ?? (mat === 'board' ? boardColor : MATERIAL_COLORS[mat])
}
/** Organizador de tela que debe colgar de un tubo. */
export const isHangingOrganizer = (m: ClosetModule) => m.material === 'fabric' && (m.type === 'cubby' || m.type === 'basket' || m.type === 'shelf')

/** Aclara (amt > 0) u oscurece (amt < 0) un color #rrggbb. */
export function shadeHex(hex: string, amt: number): string {
  const mm = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!mm) return hex
  const n = parseInt(mm[1], 16)
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(clampN(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt, 0, 255)))
  return `#${ch.map((c) => c.toString(16).padStart(2, '0')).join('')}`
}

/* ---------------------------------------------------------------- estilos (UI) */

export interface ClosetStyle {
  material?: ClosetMaterial
  color?: string
}
export const CLOSET_STYLES: { id: string; label: string; style: ClosetStyle }[] = [
  { id: 'board', label: 'Tablero', style: {} },
  { id: 'white', label: 'Rejilla blanca', style: { material: 'wire', color: '#f4f4f2' } },
  { id: 'black', label: 'Metal negro', style: { material: 'wire', color: '#26262a' } },
]

/** Datos de estilo a mezclar en un módulo nuevo (vacío = tablero). */
export const styleExtra = (style?: ClosetStyle): Partial<ClosetModule> => ({
  ...(style?.material && style.material !== 'board' ? { material: style.material } : {}),
  ...(style?.color ? { color: style.color } : {}),
})

/* ---------------------------------------------------------------- utilidades */

const r1 = (n: number) => Math.round(n * 10) / 10
const clampN = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

/** Altura máxima útil de los módulos (maletero o techo). */
export const usableTop = (c: ClosetDesign) => (c.loftHeight != null ? c.loftHeight : c.height)
export const moduleDepth = (c: ClosetDesign, m: ClosetModule) => m.depth ?? c.depth
export const moduleName = (m: ClosetModule) => m.label?.trim() || typeLabel(m.type, m.material)
export const shelfCount = (m: ClosetModule) => Math.max(1, Math.round(m.count ?? MODULE_DEFAULTS[m.type].count ?? 1))

const overlapLen = (a1: number, a2: number, b1: number, b2: number) => Math.min(a2, b2) - Math.max(a1, b1)

export const modulesOverlap = (a: ClosetModule, b: ClosetModule, eps = 0.2) =>
  overlapLen(a.x, a.x + a.width, b.x, b.x + b.width) > eps && overlapLen(a.y, a.y + a.height, b.y, b.y + b.height) > eps

/** Altura libre para colgar bajo el tubo de un `rod` (descontando lo que invade su zona). */
export function rodClearance(c: ClosetDesign, m: ClosetModule): number {
  const tubeY = m.y + m.height - ROD_DROP
  let base = m.y
  for (const o of c.modules) {
    if (o.id === m.id || o.type === 'rod') continue
    if (overlapLen(m.x, m.x + m.width, o.x, o.x + o.width) <= 1) continue
    const top = o.y + o.height
    if (o.y < tubeY - 5 && top > base) base = top
  }
  return r1(Math.max(0, tubeY - base))
}

/** Tubo (de un `rod`) más cercano por encima de un módulo, del que podría colgar. */
export function tubeAbove(c: ClosetDesign, m: ClosetModule): { y: number; rod: ClosetModule } | null {
  let best: { y: number; rod: ClosetModule } | null = null
  for (const o of c.modules) {
    if (o.type !== 'rod' || o.id === m.id) continue
    if (overlapLen(m.x, m.x + m.width, o.x, o.x + o.width) <= 1) continue
    const ty = o.y + o.height - ROD_DROP
    if (ty < m.y + m.height - 0.5) continue
    if (!best || ty < best.y) best = { y: ty, rod: o }
  }
  return best
}

/* ---------------------------------------------------------------- grupos */

/** Módulos que se mueven juntos con `id` (su grupo, o sólo él). */
export function groupMembers(c: ClosetDesign, id: string): ClosetModule[] {
  const m = c.modules.find((x) => x.id === id)
  if (!m) return []
  return m.groupId ? c.modules.filter((x) => x.groupId === m.groupId) : [m]
}
export function boundsOf(ms: { x: number; y: number; width: number; height: number }[]) {
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const m of ms) {
    x0 = Math.min(x0, m.x)
    y0 = Math.min(y0, m.y)
    x1 = Math.max(x1, m.x + m.width)
    y1 = Math.max(y1, m.y + m.height)
  }
  return { x0, y0, x1, y1, width: x1 - x0, height: y1 - y0 }
}

const hangsFromRod = (m: ClosetModule) => isHangingOrganizer(m) || (m.productId != null && getClosetProduct(m.productId)?.mount === 'rod')

/* ---------------------------------------------------------------- validación */

/** `units` sólo cambia cómo se escriben las medidas en los avisos (el cálculo es en cm). */
export function validateCloset(closet: ClosetDesign, units: Units = 'metric'): { moduleId?: string; level: 'error' | 'warn'; message: string }[] {
  const out: { moduleId?: string; level: 'error' | 'warn'; message: string }[] = []
  const fmtCm = (n: number) => formatLength(n, units, { frac: 4 })
  const W = closet.width
  const H = closet.height
  const loft = closet.loftHeight
  const t = closet.panelThickness

  if (loft != null && loft >= H - 10) out.push({ level: 'error', message: `El subtecho (${loft} cm) debe ser menor que la altura total (${H} cm).` })
  if (loft != null && loft < 60) out.push({ level: 'warn', message: `El subtecho (${loft} cm) es muy bajo.` })

  const mods = closet.modules
  for (const m of mods) {
    const n = moduleName(m)
    const eps = 0.05
    if (m.x < -eps || m.x + m.width > W + eps || m.y < -eps || m.y + m.height > H + eps) {
      out.push({ moduleId: m.id, level: 'error', message: `${n} se sale de los límites del closet.` })
    }
    if (loft != null && m.y < loft + t - 0.5 && m.y + m.height > loft + 0.5) {
      out.push({ moduleId: m.id, level: 'error', message: `${n} cruza el tablero del maletero.` })
    }
    if (m.depth != null && m.depth > closet.depth + 0.01 && !m.productId) {
      out.push({ moduleId: m.id, level: 'error', message: `${n}: el fondo (${m.depth} cm) es mayor que el del closet (${closet.depth} cm).` })
    }
    if (m.type === 'rod') {
      const clr = rodClearance(closet, m)
      const need = m.fill === 'long' ? CLEARANCE_LONG : m.fill === 'pants' ? CLEARANCE_PANTS : CLEARANCE_SHIRTS
      if (m.fill !== 'none' && clr < need) {
        const what = m.fill === 'long' ? 'prendas largas' : m.fill === 'pants' ? 'pantalones' : 'camisas'
        out.push({ moduleId: m.id, level: 'warn', message: `${n}: solo ${clr} cm libres bajo el tubo; para ${what} se necesitan ${need} cm.` })
      }
    }
    if (m.type === 'drawers') {
      const ins = columnInsets(closet)
      if (m.x < ins.left - 0.5 || m.x + m.width > W - ins.right + 0.5) {
        out.push({ moduleId: m.id, level: 'warn', message: `${n}: las gavetas no abrirían del todo por la columna del marco (${closet.columnWidth} cm).` })
      }
    }
  }
  // grupos / productos: ¿caben?
  const seenGroups = new Set<string>()
  const seenFabric = new Set<string>()
  const topLimit = usableTop(closet)
  for (const m of mods) {
    if (m.groupId && !seenGroups.has(m.groupId)) {
      seenGroups.add(m.groupId)
      const g = mods.filter((x) => x.groupId === m.groupId)
      const b = boundsOf(g)
      const prod = m.productId ? getClosetProduct(m.productId) : undefined
      const gn = prod?.name ?? 'El grupo de módulos'
      if (b.width > W + 0.05) out.push({ moduleId: m.id, level: 'warn', message: `${gn} no cabe de ancho: mide ${fmtCm(b.width)} y el closet ${fmtCm(W)} (se pasa ${fmtCm(b.width - W)}).` })
      if (b.y1 > topLimit + 0.05)
        out.push({ moduleId: m.id, level: 'warn', message: `${gn} no cabe de alto: llega a ${fmtCm(b.y1)} y el límite ${loft != null ? 'bajo el maletero' : 'del techo'} es ${fmtCm(topLimit)} (se pasa ${fmtCm(b.y1 - topLimit)}).` })
      const gd = Math.max(prod?.depth ?? 0, ...g.map((x) => x.depth ?? 0))
      if (gd > closet.depth + 0.01) out.push({ moduleId: m.id, level: 'warn', message: `${gn} no cabe de fondo: mide ${fmtCm(gd)} y el closet ${fmtCm(closet.depth)} (se pasa ${fmtCm(gd - closet.depth)}).` })
    }
    if (isHangingOrganizer(m) && !tubeAbove(closet, m)) {
      const key = m.groupId ?? m.id
      if (!seenFabric.has(key)) {
        seenFabric.add(key)
        out.push({ moduleId: m.id, level: 'warn', message: `${moduleName(m)}: el organizador de tela no tiene un tubo encima del que colgar.` })
      }
    }
  }
  for (let i = 0; i < mods.length; i++) {
    for (let j = i + 1; j < mods.length; j++) {
      const a = mods[i]
      const b = mods[j]
      if (a.groupId && a.groupId === b.groupId) continue
      if ((a.type === 'rod' && hangsFromRod(b)) || (b.type === 'rod' && hangsFromRod(a))) continue
      if (modulesOverlap(mods[i], mods[j])) {
        out.push({ moduleId: mods[i].id, level: 'error', message: `${moduleName(mods[i])} se solapa con ${moduleName(mods[j])}.` })
      }
    }
  }
  return out
}

/* ---------------------------------------------------------------- estadísticas */

export function closetStats(closet: ClosetDesign): {
  hangShortCm: number
  hangLongCm: number
  shelfCm: number
  drawers: number
  shoePairs: number
  hangingGarments: number
} {
  let hangShortCm = 0
  let hangLongCm = 0
  let shelfCm = 0
  let drawers = 0
  let shoePairs = 0
  for (const m of closet.modules) {
    if (m.type === 'rod') {
      if (rodClearance(closet, m) >= CLEARANCE_LONG) hangLongCm += m.width
      else hangShortCm += m.width
      if (m.material === 'wire') shelfCm += m.width // su repisa de rejilla superior
    } else if (m.type === 'shelf') shelfCm += m.width
    else if (m.type === 'drawers') drawers += shelfCount(m)
    else if (m.type === 'shoeRack') shoePairs += Math.floor(m.width / SHOE_PAIR_CM) * shelfCount(m)
  }
  const hangingGarments = Math.floor((hangShortCm + hangLongCm) / HANGER_CM)
  return { hangShortCm: r1(hangShortCm), hangLongCm: r1(hangLongCm), shelfCm: r1(shelfCm), drawers, shoePairs, hangingGarments }
}

/* ---------------------------------------------------------------- colocación */

/** Módulo nuevo con tamaño por defecto adaptado al closet (sin posición definitiva). */
export function newModuleSize(closet: ClosetDesign, type: ClosetModuleType): { width: number; height: number } {
  const d = MODULE_DEFAULTS[type]
  const top = usableTop(closet)
  if (type === 'shelf') return { width: Math.min(d.width, closet.width), height: closet.panelThickness }
  if (type === 'divider') return { width: closet.panelThickness, height: Math.min(d.height, top) }
  return { width: Math.min(d.width, closet.width), height: Math.min(d.height, top) }
}

/** Busca un hueco libre razonable (primero abajo-izquierda; los tubos prefieren arriba). Puede reducir el ancho. */
export function findFreeSpot(
  closet: ClosetDesign,
  width: number,
  height: number,
  preferTop = false,
): { x: number; y: number; width: number; height: number; ok: boolean } {
  const W = closet.width
  const top = usableTop(closet)
  const fits = (x: number, y: number, w: number, h: number) => {
    if (x < -0.01 || y < -0.01 || x + w > W + 0.01 || y + h > top + 0.01) return false
    const probe = { x, y, width: w, height: h } as ClosetModule
    return !closet.modules.some((m) => modulesOverlap(probe, m, 0.2))
  }
  const tries: [number, number][] = [
    [width, height],
    [width * 0.75, height],
    [width * 0.5, height],
    [width * 0.5, height * 0.7],
  ]
  for (const [w0, h0] of tries) {
    const w = Math.max(1.8, Math.round(w0))
    const h = height <= 3 ? height : Math.max(3, Math.round(h0))
    const xs = new Set<number>([0, W - w])
    const ys = new Set<number>([0, top - h])
    if (preferTop) ys.add(top - ROD_GAP - h)
    for (const m of closet.modules) {
      xs.add(m.x + m.width)
      xs.add(m.x - w)
      ys.add(m.y + m.height)
      ys.add(m.y - h)
    }
    const cands: { x: number; y: number }[] = []
    for (const x of xs) for (const y of ys) if (fits(x, y, w, h)) cands.push({ x: r1(x), y: r1(y) })
    if (cands.length) {
      cands.sort((a, b) => (preferTop ? b.y - a.y : a.y - b.y) || a.x - b.x)
      return { ...cands[0], width: w, height: h, ok: true }
    }
  }
  const w = Math.max(1.8, Math.round(width))
  return { x: clampN(0, 0, Math.max(0, W - w)), y: 0, width: w, height, ok: false }
}

/** Datos para crear un módulo nuevo del tipo dado en el primer hueco libre. */
export function buildNewModule(closet: ClosetDesign, type: ClosetModuleType, style?: ClosetStyle): Omit<ClosetModule, 'id'> {
  const d = MODULE_DEFAULTS[type]
  const size = newModuleSize(closet, type)
  const spot = findFreeSpot(closet, size.width, size.height, type === 'rod')
  const m: Omit<ClosetModule, 'id'> = { type, x: spot.x, y: spot.y, width: spot.width, height: spot.height }
  if (d.count != null) m.count = d.count
  if (d.fill) m.fill = d.fill
  if (type === 'cubby') m.columns = 3
  Object.assign(m, styleExtra(style))
  return m
}

/* ---------------------------------------------------------------- plantillas */

export const CLOSET_PRESETS: { id: string; name: string; description: string }[] = [
  { id: 'wireClassic', name: 'Rejilla clásica', description: 'Rejilla blanca: tubo arriba, torre central de repisas, doble colgado a la izquierda y colgado largo a la derecha.' },
  { id: 'couple', name: 'Pareja', description: 'Dos zonas: doble colgado a un lado y prendas largas con zapatera al otro.' },
  { id: 'double', name: 'Doble colgado', description: 'Dos tubos superpuestos a todo el ancho: máxima cantidad de camisas y pantalones.' },
  { id: 'centerDrawers', name: 'Colgado + gavetero central', description: 'Gavetero con repisas al centro y tubos a los lados.' },
  { id: 'shoesXL', name: 'Zapatero XL', description: 'Columna alta de zapatera y doble colgado para el resto.' },
  { id: 'allShelves', name: 'Todo repisas', description: 'Columnas con tablillas cada ~32 cm y zapatera/canastas abajo.' },
  { id: 'mixed', name: 'Mixto', description: 'Doble colgado a la izquierda; gavetas y repisas a la derecha.' },
]

/** Franja (cm) que ocupa la columna del marco frontal en cada lado. */
export function columnInsets(closet: ClosetDesign): { left: number; right: number } {
  const side = closet.columnSide ?? 'left'
  const c = Math.max(0, closet.columnWidth)
  return { left: side === 'left' || side === 'both' ? c : 0, right: side === 'right' || side === 'both' ? c : 0 }
}

export function generatePreset(closet: ClosetDesign, presetId: string, style?: { material?: ClosetMaterial; color?: string }): ClosetModule[] {
  const st: ClosetStyle | undefined = presetId === 'wireClassic' && !style ? { material: 'wire', color: '#f4f4f2' } : style
  const wire = st?.material === 'wire'
  const styleBits = styleExtra(wire && !st?.color ? { ...st, color: MATERIAL_COLORS.wire } : st)
  const W = closet.width
  const t = closet.panelThickness
  const ins = columnInsets(closet)
  const top = usableTop(closet)
  const rodTop = top - ROD_GAP
  const mk = (type: ClosetModuleType, x: number, y: number, width: number, height: number, extra: Partial<ClosetModule> = {}): ClosetModule => ({
    id: uid('m'),
    type,
    x: r1(x),
    y: r1(y),
    width: r1(width),
    height: r1(height),
    ...styleBits,
    ...extra,
  })
  // con rejilla el divisor es un par de postes (divider wire), nunca un panel de tablero
  const divider = (x: number) => mk('divider', x, 0, t, top)

  const singleRod = (x: number, w: number): ClosetModule[] => [mk('rod', x, 8, w, rodTop - 8, { fill: rodTop - 8 - ROD_DROP >= CLEARANCE_LONG ? 'long' : 'shirts' })]

  const doubleHang = (x: number, w: number): ClosetModule[] => {
    const base = 6
    const avail = rodTop - base
    const upperH = Math.max(CLEARANCE_SHIRTS + ROD_DROP, Math.round(avail * 0.57))
    const lowerH = avail - upperH - 4
    if (lowerH - ROD_DROP < CLEARANCE_PANTS) return singleRod(x, w)
    return [mk('rod', x, rodTop - upperH, w, upperH, { fill: 'shirts' }), mk('rod', x, base, w, lowerH, { fill: 'pants' })]
  }

  const rackLevels = (h: number) => Math.max(1, Math.floor(h / 19))

  const longHang = (x: number, w: number, shoes: boolean): ClosetModule[] => {
    const shoeH = clampN(rodTop - (CLEARANCE_LONG + ROD_DROP + 3), 0, 36)
    if (!shoes || shoeH < 18) return singleRod(x, w)
    const rodY = shoeH + 3
    return [mk('shoeRack', x, 0, w, shoeH, { count: rackLevels(shoeH), fill: 'shoes' }), mk('rod', x, rodY, w, rodTop - rodY, { fill: 'long' })]
  }

  const shelves = (x: number, w: number, yFrom: number, yTo: number, spacing = 32): ClosetModule[] => {
    const span = yTo - yFrom
    if (span < t + 8 || w < 8) return []
    const n = Math.max(1, Math.floor(span / spacing))
    const out: ClosetModule[] = []
    const sp = n > 1 ? (span - t) / (n - 1) : 0
    for (let i = 0; i < n; i++) out.push(mk('shelf', x, yFrom + i * sp, w, t, { fill: i % 2 === 0 ? 'folded' : 'bags' }))
    return out
  }

  /** Gavetero recortado al hueco entre columnas. */
  const drawersIn = (x: number, w: number): ClosetModule | null => {
    const x1 = Math.max(x, ins.left)
    const x2 = Math.min(x + w, W - ins.right)
    if (x2 - x1 < 30) return null
    return mk('drawers', x1, 0, x2 - x1, Math.min(75, rodTop * 0.4), { count: 3, fill: 'none' })
  }

  let mods: ClosetModule[] = []
  switch (presetId) {
    case 'couple': {
      const mid = Math.round((W - t) / 2)
      mods = [...doubleHang(0, mid), divider(mid), ...longHang(mid + t, W - mid - t, true)]
      break
    }
    case 'double':
      mods = doubleHang(0, W)
      break
    case 'centerDrawers': {
      const dw = Math.min(60, Math.max(30, Math.round((W - ins.left - ins.right) * 0.45)))
      const side = Math.floor((W - dw - 2 * t) / 2)
      if (side < 25) {
        const d = drawersIn(0, W)
        mods = d ? [d, ...shelves(0, W, d.height, rodTop)] : singleRod(0, W)
        break
      }
      const cx = side + t
      mods = [
        ...longHang(0, side, true),
        divider(side),
        mk('drawers', cx, 0, dw, 75, { count: 3, fill: 'none' }),
        ...shelves(cx, dw, 75, rodTop),
        divider(cx + dw),
        ...doubleHang(cx + dw + t, W - (cx + dw + t)),
      ]
      break
    }
    case 'shoesXL': {
      const zw = clampN(Math.round(W * 0.42), 40, 75)
      const h = Math.min(top - 8, 190)
      mods = [mk('shoeRack', 0, 0, zw, h, { count: rackLevels(h), fill: 'shoes' }), divider(zw), ...doubleHang(zw + t, W - zw - t)]
      break
    }
    case 'allShelves': {
      const n = Math.max(1, Math.round(W / 45))
      const zw = (W - (n - 1) * t) / n
      const baseH = 36
      for (let i = 0; i < n; i++) {
        const x = i * (zw + t)
        if (i > 0) mods.push(divider(x - t))
        if (i % 2 === 0) mods.push(mk('shoeRack', x, 0, zw, baseH, { count: 2, fill: 'shoes' }))
        else mods.push(mk('basket', x, 0, zw, 25, { fill: 'folded' }), mk('basket', x, 26, zw, 10, { fill: 'none' }))
        mods.push(...shelves(x, zw, baseH, top - 2))
      }
      mods = mods.filter((m) => !(m.type === 'basket' && m.fill === 'none'))
      break
    }
    case 'mixed': {
      const lw = Math.round(W * 0.6)
      mods = [...doubleHang(0, lw), divider(lw)]
      const rx = lw + t
      const rw = W - rx
      const d = drawersIn(rx, rw)
      if (d) mods.push(d, ...shelves(rx, rw, d.height, rodTop))
      else mods.push(...shelves(rx, rw, 0, rodTop))
      break
    }
    case 'wireClassic': {
      const x0 = ins.left
      const U = W - ins.left - ins.right
      if (U < 70) {
        mods = doubleHang(x0, U)
        break
      }
      const tw = clampN(Math.round(U * 0.3), 40, 50)
      const rightW = Math.max(30, Math.round((U - tw - 2 * t) * 0.4))
      const leftW = U - tw - 2 * t - rightW
      const tx = x0 + leftW + t
      const n = rodTop > 185 ? 4 : 3
      const fills: ClosetFill[] = ['folded', 'folded', 'bags', 'shoes']
      const tower: ClosetModule[] = []
      for (let i = 0; i < n; i++) {
        const y = 22 + (i * (rodTop - t - 22)) / (n - 1)
        tower.push(mk('shelf', tx, y, tw, t, { fill: fills[(n - 1 - i) % fills.length] }))
      }
      mods = [...doubleHang(x0, leftW), divider(tx - t), ...tower, divider(tx + tw), ...singleRod(tx + tw + t, rightW)]
      break
    }
    default:
      mods = []
  }
  return mods.filter((m) => m.width > 0 && m.height > 0)
}

/* ---------------------------------------------------------------- productos de referencia */

/** Clona un producto como grupo de módulos y lo coloca según su tipo de montaje. */
export function placeProduct(closet: ClosetDesign, product: ClosetProduct): { modules: ClosetModule[]; groupId: string } {
  const W = closet.width
  const top = usableTop(closet)
  const ins = columnInsets(closet)
  const pw = product.width
  const ph = product.height
  const free = (x: number, y: number, ignore?: (o: ClosetModule) => boolean) => {
    const probe = { x, y, width: pw, height: ph } as ClosetModule
    return !closet.modules.some((o) => !(ignore && ignore(o)) && modulesOverlap(probe, o, 0.2))
  }
  const inside = (x: number, y: number) => x >= ins.left - 0.01 && x + pw <= W - ins.right + 0.01 && y >= -0.01 && y + ph <= top + 0.01
  const rowXs = () => [...new Set([ins.left, ...closet.modules.map((o) => o.x + o.width).filter((x) => x >= ins.left)])].sort((a, b) => a - b)
  const rowSpot = (y: number): { x: number; y: number } | null => {
    for (const x of rowXs()) if (inside(x, y) && free(x, y)) return { x, y }
    return null
  }
  const leftmost = (y: number) => ({ x: clampN(ins.left, 0, Math.max(0, W - pw)), y })

  let spot: { x: number; y: number } | null = null
  if (product.mount === 'rod') {
    const rods = closet.modules.filter((m) => m.type === 'rod').sort((a, b) => b.y + b.height - (a.y + a.height) || a.x - b.x)
    for (const rod of rods) {
      const y = rod.y + rod.height - ROD_DROP - ph
      if (y < -0.01 || rod.x + pw > W - ins.right + 0.01) continue
      if (free(rod.x, y, (o) => o.type === 'rod')) {
        spot = { x: rod.x, y }
        break
      }
    }
    if (!spot) {
      const y = Math.max(0, top - ph)
      spot = rowSpot(y) ?? leftmost(y)
    }
  } else if (product.mount === 'shelf') {
    const shelves = closet.modules.filter((m) => m.type === 'shelf').sort((a, b) => a.y - b.y || a.x - b.x)
    spot = rowSpot(0)
    for (const s of shelves) {
      if (spot) break
      const y = s.y + s.height
      if (s.x + pw <= s.x + s.width + 0.01 && inside(s.x, y) && free(s.x, y)) spot = { x: s.x, y }
    }
    spot ??= leftmost(0)
  } else {
    spot = rowSpot(0) ?? leftmost(0)
  }

  const groupId = uid('g')
  const modules: ClosetModule[] = product.modules.map((pm) => ({
    ...pm,
    id: uid('m'),
    x: r1(pm.x + spot.x),
    y: r1(pm.y + spot.y),
    groupId,
    productId: product.id,
  }))
  return { modules, groupId }
}
