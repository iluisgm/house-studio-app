import path from 'node:path'
import type { Plugin } from 'vite'
import type { AddCatalogItemsResponse, ApiErrorBody, SharedCatalogResponse } from '../src/ai/protocol'
import { MAX_PER_REQUEST, StoreError, createCatalogStore } from './catalogStore'
import { HttpError, isRecord, readJson, sameOrigin, sendJson } from './http'

/**
 * Plugin de Vite: catálogo compartido de la casa (lo leen todos los navegadores de la red).
 *  GET    /api/catalog/shared        -> { items, updatedAt }
 *  POST   /api/catalog/shared        -> agrega/actualiza { items: CatalogItemDraft[] } (máx. 12 por solicitud)
 *  DELETE /api/catalog/shared/<id>   -> quita un artículo
 * Archivo: app/data/catalogo-compartido.json (no se sube a git; Vite lo ignora para no recargar la página).
 */

const MAX_BODY_BYTES = 256 * 1024
const FILE_REL = path.join('data', 'catalogo-compartido.json')

function fail(res: Parameters<typeof sendJson>[0], status: number, body: ApiErrorBody): void {
  sendJson(res, status, body)
}

export default function catalogPlugin(): Plugin {
  return {
    name: 'house-studio-catalog',
    configureServer(server) {
      const store = createCatalogStore(path.resolve(server.config.root, FILE_REL))
      const snapshot = (f: { items: SharedCatalogResponse['items']; updatedAt: string | null }): SharedCatalogResponse => ({ items: f.items, updatedAt: f.updatedAt })

      server.middlewares.use('/api/catalog/shared', (req, res) => {
        const route = async () => {
          if (!sameOrigin(req)) {
            fail(res, 403, { error: 'Origen no permitido.' })
            return
          }
          const rest = (req.url ?? '/').split('?')[0].replace(/^\/+|\/+$/g, '')
          if (rest === '') {
            if (req.method === 'GET') {
              sendJson(res, 200, snapshot(await store.read()))
              return
            }
            if (req.method === 'POST') {
              const body = await readJson(req, MAX_BODY_BYTES, 'La solicitud es demasiado grande.')
              if (!isRecord(body) || !Array.isArray(body.items) || body.items.length === 0) throw new HttpError(400, 'Falta la lista de artículos.')
              if (body.items.length > MAX_PER_REQUEST) throw new HttpError(400, `Máximo ${MAX_PER_REQUEST} artículos por solicitud.`)
              const { file, saved } = await store.add(body.items)
              const out: AddCatalogItemsResponse = { ...snapshot(file), saved }
              sendJson(res, 200, out)
              return
            }
            res.setHeader('Allow', 'GET, POST')
            fail(res, 405, { error: 'Método no permitido.' })
            return
          }
          let id: string
          try {
            id = decodeURIComponent(rest)
          } catch {
            throw new HttpError(400, 'Identificador inválido.')
          }
          if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id)) throw new HttpError(400, 'Identificador inválido.')
          if (req.method === 'DELETE') {
            const file = await store.remove(id)
            if (!file) throw new HttpError(404, 'Ese artículo no está en el catálogo compartido.')
            sendJson(res, 200, snapshot(file))
            return
          }
          res.setHeader('Allow', 'DELETE')
          fail(res, 405, { error: 'Método no permitido.' })
        }
        route().catch((e: unknown) => {
          if (e instanceof HttpError) fail(res, e.status, { error: e.message, code: e.code })
          else if (e instanceof StoreError) fail(res, e.status, { error: e.message })
          else {
            console.warn(`[catalogo] error interno (${e instanceof Error ? e.name : 'desconocido'})`)
            if (res.headersSent) res.end()
            else fail(res, 500, { error: 'No pude leer o guardar el catálogo compartido.' })
          }
        })
      })
    },
  }
}
