import type { CatalogItem, CategoryId, ModelKind, Mount } from '../core/types'
import { CATEGORY_IDS, MODEL_KINDS } from '../core/types'
import type { CatalogItemDraft } from '../ai/protocol'

/**
 * Saneado de artículos para el catálogo compartido. Lo usan el servidor (al recibir la salida del modelo y al
 * guardar) y el cliente (antes de mostrar o enviar). Nada de lo que llega se confía: se acota y se corrige.
 * Devuelve null si el artículo no se puede salvar (sin nombre, tipo desconocido, medidas absurdas).
 */

const MOUNTS: readonly Mount[] = ['floor', 'wall', 'ceiling']
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
const round1 = (n: number) => Math.round(n * 10) / 10
// eslint-disable-next-line no-control-regex
const str = (x: unknown, max: number): string => (typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '')

function hex(x: unknown): string | undefined {
  if (typeof x !== 'string') return undefined
  const s = x.trim()
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.toLowerCase()
  if (/^#[0-9a-fA-F]{3}$/.test(s)) return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`.toLowerCase()
  return undefined
}

function httpUrl(x: unknown): string | undefined {
  const s = str(x, 1000)
  if (!s) return undefined
  try {
    const u = new URL(s)
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : undefined
  } catch {
    return undefined
  }
}

/** Medida en cm: 1 cm … 1000 cm (10 m). */
function dim(x: unknown): number | null {
  if (!isNum(x) || x <= 0) return null
  return round1(clamp(x, 1, 1000))
}

const MAX_PARAMS = 16

function cleanParams(x: unknown): Record<string, number | string | boolean> | undefined {
  if (typeof x !== 'object' || x === null || Array.isArray(x)) return undefined
  const out: Record<string, number | string | boolean> = {}
  let n = 0
  for (const [k, v] of Object.entries(x as Record<string, unknown>)) {
    if (n >= MAX_PARAMS) break
    if (!/^[a-zA-Z][a-zA-Z0-9_]{0,31}$/.test(k)) continue
    if (typeof v === 'boolean') out[k] = v
    else if (isNum(v)) out[k] = round1(clamp(v, -10000, 10000))
    else if (typeof v === 'string') {
      const s = str(v, 200)
      if (s) out[k] = s
    } else continue
    n++
  }
  return n ? out : undefined
}

export function sanitizeCatalogDraft(raw: unknown): CatalogItemDraft | null {
  if (typeof raw !== 'object' || raw === null) return null
  const r = raw as Record<string, unknown>
  const name = str(r.name, 120)
  if (!name) return null
  if (!(MODEL_KINDS as readonly string[]).includes(r.kind as string)) return null
  const kind = r.kind as ModelKind
  const width = dim(r.width)
  const depth = dim(r.depth)
  const height = dim(r.height)
  if (width === null || depth === null || height === null) return null
  const category: CategoryId = (CATEGORY_IDS as readonly string[]).includes(r.category as string) && r.category !== 'custom' ? (r.category as CategoryId) : 'decor'
  const mount: Mount = MOUNTS.includes(r.mount as Mount) ? (r.mount as Mount) : 'floor'

  const out: CatalogItemDraft = {
    name,
    category,
    kind,
    width,
    depth,
    height,
    color: hex(r.color) ?? '#c8c2b8',
    mount,
  }
  const accent = hex(r.accent)
  if (accent) out.accent = accent
  if (mount !== 'floor' && isNum(r.elevation)) out.elevation = round1(clamp(r.elevation, 0, 400))
  if (r.emitsLight === true) out.emitsLight = true
  const brand = str(r.brand, 60)
  if (brand) out.brand = brand
  const url = httpUrl(r.url)
  if (url) out.url = url
  if (isNum(r.price) && r.price > 0) out.price = round1(Math.min(r.price, 100_000_000))
  if (r.approx === true) out.approx = true
  if (r.needsReview === true) out.needsReview = true
  const note = str(r.note, 300)
  if (note) out.note = note
  if (Array.isArray(r.tags)) {
    const tags = [...new Set(r.tags.map((t) => str(t, 40).toLowerCase()).filter(Boolean))].slice(0, 16)
    if (tags.length) out.tags = tags
  }
  const params = cleanParams(r.params)
  if (params) out.params = params
  return out
}

/** Igual que sanitizeCatalogDraft pero conserva id y addedAt (para leer el archivo guardado). */
export function sanitizeStoredItem(raw: unknown): CatalogItem | null {
  const d = sanitizeCatalogDraft(raw)
  if (!d) return null
  const r = raw as Record<string, unknown>
  const id = str(r.id, 80)
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) return null
  const item: CatalogItem = { ...d, id }
  const addedAt = str(r.addedAt, 40)
  if (addedAt) item.addedAt = addedAt
  return item
}
