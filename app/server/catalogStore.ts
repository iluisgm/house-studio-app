import { randomBytes } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { CatalogItemDraft } from '../src/ai/protocol'
import { sanitizeCatalogDraft, sanitizeStoredItem } from '../src/catalog/sanitize'
import type { CatalogItem } from '../src/core/types'

/**
 * Catálogo compartido de la casa: un JSON en `app/data/catalogo-compartido.json` que leen todos los navegadores.
 * Las escrituras se serializan en una cola de promesas y son atómicas (archivo temporal + renombrar).
 */

export const MAX_ITEMS = 2000
export const MAX_PER_REQUEST = 12

export interface CatalogFile {
  version: 1
  updatedAt: string | null
  items: CatalogItem[]
}

export class StoreError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = 'StoreError'
    this.status = status
  }
}

/* ------------------------------------------------------------ lógica pura (probada aparte) */

/** Clave de enlace: origen + ruta, sin parámetros ni ancla, en minúsculas y sin "/" final. */
export function urlKey(url: string | undefined): string | null {
  if (!url) return null
  try {
    const u = new URL(url)
    return `${u.origin}${u.pathname.replace(/\/+$/, '')}`.toLowerCase()
  } catch {
    return null
  }
}

function slug(name: string): string {
  const s = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 30)
    .replace(/_+$/, '')
  return s || 'item'
}

export function newId(name: string, taken: ReadonlySet<string>): string {
  for (;;) {
    const id = `shared_${slug(name)}_${randomBytes(4).readUInt32BE(0).toString(36).padStart(6, '0').slice(0, 6)}`
    if (!taken.has(id)) return id
  }
}

function findMatch(items: CatalogItem[], d: CatalogItemDraft): number {
  const key = urlKey(d.url)
  if (key) return items.findIndex((it) => urlKey(it.url) === key)
  const name = d.name.toLowerCase()
  return items.findIndex((it) => !it.url && it.name.toLowerCase() === name)
}

/** Agrega o actualiza (mismo enlace; o sin enlace y mismo nombre). Devuelve la lista nueva y lo guardado en orden. */
export function upsertItems(
  current: CatalogItem[],
  drafts: CatalogItemDraft[],
  nowIso: string,
): { items: CatalogItem[]; saved: CatalogItem[] } {
  const items = current.slice()
  const ids = new Set(items.map((i) => i.id))
  const saved: CatalogItem[] = []
  for (const d of drafts) {
    const at = findMatch(items, d)
    if (at >= 0) {
      const old = items[at]
      const next: CatalogItem = { ...d, id: old.id, addedAt: old.addedAt ?? nowIso }
      items[at] = next
      saved.push(next)
    } else {
      if (items.length >= MAX_ITEMS) throw new StoreError(409, `El catálogo compartido está lleno (máximo ${MAX_ITEMS} artículos).`)
      const id = newId(d.name, ids)
      ids.add(id)
      const next: CatalogItem = { ...d, id, addedAt: nowIso }
      items.push(next)
      saved.push(next)
    }
  }
  return { items, saved }
}

/* ------------------------------------------------------------ almacén en disco */

const RETRYABLE = new Set(['EPERM', 'EBUSY', 'EACCES'])
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function writeAtomic(file: string, data: string): Promise<void> {
  const tmp = `${file}.${process.pid}.tmp`
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(tmp, data, 'utf8')
  try {
    for (let attempt = 0; ; attempt++) {
      try {
        await fs.rename(tmp, file)
        return
      } catch (e) {
        const code = (e as NodeJS.ErrnoException).code ?? ''
        if (!RETRYABLE.has(code)) throw e
        if (attempt >= 5) {
          // En Windows, renombrar sobre un archivo abierto puede fallar: se copia encima y se borra el temporal.
          await fs.copyFile(tmp, file)
          await fs.rm(tmp, { force: true })
          return
        }
        await sleep(40 * (attempt + 1))
      }
    }
  } catch (e) {
    await fs.rm(tmp, { force: true }).catch(() => undefined)
    throw e
  }
}

export interface CatalogStore {
  read(): Promise<CatalogFile>
  add(drafts: unknown[]): Promise<{ file: CatalogFile; saved: CatalogItem[] }>
  remove(id: string): Promise<CatalogFile | null>
}

export function createCatalogStore(file: string): CatalogStore {
  let queue: Promise<unknown> = Promise.resolve()
  const enqueue = <T>(job: () => Promise<T>): Promise<T> => {
    const run = queue.then(job, job)
    queue = run.catch(() => undefined)
    return run
  }

  async function load(): Promise<CatalogFile> {
    let raw: string
    try {
      raw = await fs.readFile(file, 'utf8')
    } catch {
      return { version: 1, updatedAt: null, items: [] }
    }
    try {
      const j = JSON.parse(raw.replace(/^﻿/, '')) as { updatedAt?: unknown; items?: unknown }
      const items = (Array.isArray(j.items) ? j.items : []).map((r) => sanitizeStoredItem(r)).filter((x): x is CatalogItem => x !== null)
      return { version: 1, updatedAt: typeof j.updatedAt === 'string' ? j.updatedAt : null, items: items.slice(0, MAX_ITEMS) }
    } catch {
      console.warn('[catalogo] el archivo del catálogo compartido no es JSON válido; se lee como vacío')
      return { version: 1, updatedAt: null, items: [] }
    }
  }

  async function save(items: CatalogItem[]): Promise<CatalogFile> {
    const out: CatalogFile = { version: 1, updatedAt: new Date().toISOString(), items }
    await writeAtomic(file, JSON.stringify(out, null, 2) + '\n')
    return out
  }

  return {
    read: () => enqueue(load),
    add: (drafts) =>
      enqueue(async () => {
        const clean = drafts.slice(0, MAX_PER_REQUEST).map((d) => sanitizeCatalogDraft(d)).filter((d): d is CatalogItemDraft => d !== null)
        if (!clean.length) throw new StoreError(400, 'Ningún artículo es válido (revisa nombre, tipo y medidas).')
        const cur = await load()
        const { items, saved } = upsertItems(cur.items, clean, new Date().toISOString())
        return { file: await save(items), saved }
      }),
    remove: (id) =>
      enqueue(async () => {
        const cur = await load()
        if (!cur.items.some((i) => i.id === id)) return null
        return save(cur.items.filter((i) => i.id !== id))
      }),
  }
}
