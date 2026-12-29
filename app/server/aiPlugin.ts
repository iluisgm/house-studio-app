import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'
import { DEFAULT_ANTHROPIC_MODEL, MODEL_ID_PATTERN } from '../src/ai/models'
import type { ProviderInfo } from '../src/ai/providers'
import { getProvider } from '../src/ai/providers'
import type { ApiErrorBody, CatalogItemDraft, ChatRequestBody, ProposalTool, StatusResponse, StreamEvent, WireMessage, WirePart } from '../src/ai/protocol'
import { sanitizeCatalogDraft } from '../src/catalog/sanitize'
import { anthropicAdapter } from './ai/anthropic'
import type { AiConfig } from './ai/config'
import { checkBaseUrl, deleteConfig, readConfig, writeConfig } from './ai/config'
import { openaiCompatibleAdapter, verifyKey } from './ai/openaiCompatible'
import type { ContentBlock, ModelInfo, ProviderAdapter } from './ai/types'
import { AiError, ERR } from './ai/types'
import { SYSTEM_PROMPT } from './aiPrompt'
import { CATALOG_ITEM_SCHEMA, PROPOSE_CLOSET_TOOL, PROPOSE_HOUSE_TOOL } from './aiTools'
import { correctionMessage, reviewClosetProposal } from './closetReview'
import { fetchImageFromUrl } from './fetchImage'
import { HttpError, isRecord, readJson as readJsonBase, sameOrigin, sendJson } from './http'
import { readLinks } from './linkReader'
import { FetchError } from './netSafe'

/**
 * Plugin de Vite que expone /api/ai/* en el servidor de desarrollo (lado Node).
 *  GET    /api/ai/status       -> { configured, provider, hasKey, model, models, reason? }
 *  POST   /api/ai/provider     -> { provider, baseUrl?, apiKey? }: comprueba la conexión y la guarda
 *  DELETE /api/ai/provider     -> olvida la conexión y borra la clave
 *  POST   /api/ai/model        -> { model }: cambia el modelo
 *  POST   /api/ai/chat         -> SSE con deltas de texto y la propuesta estructurada final
 *  POST   /api/ai/fetch-image  -> { dataUrl, title?, sourceUrl } a partir de un enlace
 * Cada persona conecta su propio proveedor de IA. La clave se guarda en su equipo (ai/config.ts) y nunca se
 * devuelve al navegador.
 */

const CHAT_TIMEOUT_MS = 10 * 60_000
const CONNECT_TIMEOUT_MS = 15_000
const MAX_BODY_BYTES = 48 * 1024 * 1024
const MAX_CONTEXT_CHARS = 150_000
const MAX_MESSAGES = 60
const MAX_IMAGES = 20
const MAX_IMAGE_B64 = 7 * 1024 * 1024 // ~5 MB binarios
const MAX_TEXT_CHARS = 40_000
const IMAGE_TYPES: readonly string[] = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']

/* ------------------------------------------------------------ proveedor conectado */

const adapterOf = (p: ProviderInfo): ProviderAdapter => (p.api === 'anthropic' ? anthropicAdapter : openaiCompatibleAdapter)

/** Última lista de modelos leída de la conexión actual (evita consultarla cada vez que se abre el panel). */
let modelsCache: { key: string; models: ModelInfo[] } | null = null
const cacheKey = (c: AiConfig) => `${c.provider}\n${c.baseUrl}\n${c.apiKey}`

async function buildStatus(): Promise<StatusResponse> {
  const cfg = await readConfig()
  if (!cfg) return { configured: false, provider: null, hasKey: false, model: '', models: [], reason: 'not_connected' }
  let models = modelsCache?.key === cacheKey(cfg) ? modelsCache.models : null
  if (!models) {
    try {
      models = await adapterOf(getProvider(cfg.provider)!).listModels(cfg, AbortSignal.timeout(CONNECT_TIMEOUT_MS))
      modelsCache = { key: cacheKey(cfg), models }
    } catch {
      models = [] // sin lista se puede escribir el id a mano; el error real saldrá al chatear
    }
  }
  return {
    configured: cfg.model !== '',
    provider: { id: cfg.provider, baseUrl: cfg.baseUrl },
    hasKey: cfg.apiKey !== '',
    model: cfg.model,
    models,
    reason: cfg.model ? undefined : 'no_model',
  }
}

async function connect(body: unknown): Promise<void> {
  if (!isRecord(body)) throw new HttpError(400, 'Solicitud inválida.')
  const p = getProvider(body.provider)
  if (!p) throw new HttpError(400, 'Proveedor desconocido.')
  const baseUrl = p.editableUrl ? checkBaseUrl(body.baseUrl) : p.baseUrl
  const prev = await readConfig()
  const samePlace = prev?.provider === p.id && new URL(prev.baseUrl).origin === new URL(baseUrl).origin
  let apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : ''
  // La clave guardada sólo se reutiliza en el mismo sitio: nunca se envía a una dirección nueva.
  if (!apiKey && samePlace) apiKey = prev.apiKey
  if (!apiKey && p.key === 'required') throw new HttpError(400, 'Falta la clave de API.')
  if (!/^[\x21-\x7e]{0,500}$/.test(apiKey)) throw new HttpError(400, 'La clave tiene espacios o caracteres no válidos. Cópiala de nuevo.')

  const signal = AbortSignal.timeout(CONNECT_TIMEOUT_MS)
  let models: ModelInfo[]
  try {
    if (p.verifyPath) await verifyKey({ baseUrl, apiKey }, p.verifyPath, signal)
    models = await adapterOf(p).listModels({ baseUrl, apiKey }, signal)
  } catch (e) {
    throw signal.aborted ? ERR.unreachable() : e
  }
  const has = (id: string) => models.some((m) => m.id === id)
  let model = ''
  if (samePlace && prev.model && (has(prev.model) || models.length === 0)) model = prev.model
  else if (p.id === 'anthropic' && has(DEFAULT_ANTHROPIC_MODEL)) model = DEFAULT_ANTHROPIC_MODEL
  else if (models.length === 1) model = models[0].id
  const cfg: AiConfig = { provider: p.id, baseUrl, apiKey, model }
  await writeConfig(cfg)
  modelsCache = { key: cacheKey(cfg), models }
}

function sendError(res: ServerResponse, status: number, body: ApiErrorBody): void {
  sendJson(res, status, body)
}

const TOO_BIG = 'La solicitud es demasiado grande. Prueba con menos o más pequeñas imágenes.'
const readJson = (req: IncomingMessage, limit: number) => readJsonBase(req, limit, TOO_BIG)

/* ------------------------------------------------------------ validación del chat */

interface ParsedMessage {
  role: 'user' | 'assistant'
  blocks: ContentBlock[]
}

function parseChat(body: unknown): { messages: ParsedMessage[]; context: string; mode: 'house' | 'closet' } {
  if (!isRecord(body)) throw new HttpError(400, 'Solicitud inválida.')
  const b = body as Partial<ChatRequestBody> & Record<string, unknown>
  const mode = b.mode === 'closet' ? 'closet' : 'house'
  if (!Array.isArray(b.messages) || b.messages.length === 0) throw new HttpError(400, 'Falta el historial de mensajes.')
  if (b.messages.length > MAX_MESSAGES) throw new HttpError(400, 'La conversación es demasiado larga. Inicia una nueva conversación.')

  let images = 0
  const out: ParsedMessage[] = []
  for (const m of b.messages as unknown[]) {
    if (!isRecord(m) || (m.role !== 'user' && m.role !== 'assistant')) throw new HttpError(400, 'Mensaje inválido.')
    const wire = m as unknown as WireMessage
    const blocks: ContentBlock[] = []
    const parts: WirePart[] = typeof wire.content === 'string' ? [{ type: 'text', text: wire.content }] : Array.isArray(wire.content) ? wire.content : []
    for (const part of parts) {
      if (!isRecord(part)) throw new HttpError(400, 'Contenido de mensaje inválido.')
      if (part.type === 'text') {
        const text = typeof part.text === 'string' ? part.text.slice(0, MAX_TEXT_CHARS) : ''
        if (text.trim()) blocks.push({ type: 'text', text })
      } else if (part.type === 'image') {
        if (wire.role !== 'user') throw new HttpError(400, 'Sólo los mensajes del usuario pueden llevar imágenes.')
        const mediaType = part.mediaType
        const data = part.data
        if (typeof mediaType !== 'string' || !IMAGE_TYPES.includes(mediaType) || typeof data !== 'string') {
          throw new HttpError(400, 'Imagen inválida: usa JPG, PNG, WebP o GIF.')
        }
        if (data.length > MAX_IMAGE_B64) throw new HttpError(413, 'Una de las imágenes pesa demasiado (máx. ~5 MB).')
        if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw new HttpError(400, 'Imagen inválida (base64 mal formado).')
        if (++images > MAX_IMAGES) throw new HttpError(400, `Demasiadas imágenes (máximo ${MAX_IMAGES}).`)
        blocks.push({ type: 'image', source: { type: 'base64', media_type: mediaType, data } })
      } else {
        throw new HttpError(400, 'Tipo de contenido no soportado.')
      }
    }
    if (blocks.length === 0) continue
    out.push({ role: wire.role, blocks })
  }
  while (out.length && out[0].role !== 'user') out.shift()
  if (out.length === 0 || out[out.length - 1].role !== 'user') throw new HttpError(400, 'El último mensaje debe ser del usuario.')

  let context = ''
  try {
    context = JSON.stringify(b.context ?? {})
  } catch {
    throw new HttpError(400, 'Contexto inválido.')
  }
  if (context.length > MAX_CONTEXT_CHARS) throw new HttpError(413, 'El proyecto es demasiado grande para enviarlo al asistente.')

  return { messages: out, context, mode }
}

/**
 * Las propuestas anteriores viajan como texto, así que la conversación previa se aplana en un único mensaje (como
 * turnos reales, el modelo podría imitar ese texto en vez de entregar la propuesta): primero el historial (con sus imágenes) y al final el mensaje actual.
 */
function flattenConversation(messages: ParsedMessage[]): ContentBlock[] {
  const last = messages[messages.length - 1]
  const history = messages.slice(0, -1)
  const out: ContentBlock[] = []
  if (history.length) {
    out.push({ type: 'text', text: '<historial>\nConversación previa con la persona (sólo como contexto; ya está respondida):' })
    for (const m of history) {
      const who = m.role === 'user' ? 'PERSONA' : 'ASISTENTE (tú)'
      out.push({ type: 'text', text: `\n[${who}]` })
      out.push(...m.blocks)
    }
    out.push({ type: 'text', text: '</historial>\n\n<mensaje_actual>\nResponde a este mensaje de la persona:' })
  }
  out.push(...last.blocks)
  if (history.length) out.push({ type: 'text', text: '</mensaje_actual>' })
  return out
}

/** Esquema de la salida estructurada: texto libre en streaming + `proposal` (o null) al final. */
function outputSchema(mode: 'house' | 'closet'): Record<string, unknown> {
  const tool = mode === 'closet' ? PROPOSE_CLOSET_TOOL : PROPOSE_HOUSE_TOOL
  return {
    type: 'object',
    properties: {
      proposal: {
        description:
          mode === 'closet'
            ? 'Propuesta de diseño del CLOSET (lista completa de módulos) o null si sólo respondiste con texto.'
            : 'Propuesta de cambios a la CASA o null si sólo respondiste con texto.',
        anyOf: [{ type: 'null' }, tool.input_schema],
      },
      catalog_items: {
        description:
          'Muebles leídos de enlaces de tiendas o capturas para AGREGAR al catálogo compartido (uno por producto/variante de tamaño), o null si no hay nada que agregar.',
        anyOf: [{ type: 'null' }, { type: 'array', maxItems: 12, items: CATALOG_ITEM_SCHEMA }],
      },
    },
    required: ['proposal', 'catalog_items'],
    additionalProperties: false,
  }
}

/** Valida la propuesta de closet como lo hace la app; si hay fallos, devuelve el mensaje para que el modelo corrija. */
function closetReviewer(contextJson: string): (structured: unknown) => { message: string; notice: string } | null {
  let context: unknown = null
  try {
    context = JSON.parse(contextJson)
  } catch {
    context = null
  }
  return (structured) => {
    const proposal = isRecord(structured) ? structured.proposal : null
    if (!isRecord(proposal)) return null
    const problems = reviewClosetProposal(context, proposal)
    if (problems.length) console.info(`[ai] la propuesta de closet tiene ${problems.length} problema(s); se pide corrección`)
    if (!problems.length) return null
    const n = problems.length
    return {
      message: correctionMessage(problems),
      notice: `🔧 Revisé la propuesta con las reglas de la app y estoy corrigiendo ${n === 1 ? '1 detalle' : `${n} detalles`} de medidas; la propuesta de abajo ya va corregida.`,
    }
  }
}

/* ------------------------------------------------------------ chat (streaming SSE) */

async function handleChat(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const parsed = parseChat(await readJson(req, MAX_BODY_BYTES))
  const cfg = await readConfig()
  if (!cfg) {
    sendError(res, 401, { error: 'Conecta tu proveedor de IA para usar el asistente.', code: 'not_connected' })
    return
  }
  if (!cfg.model) {
    sendError(res, 400, { error: 'Elige un modelo para usar el asistente.', code: 'no_model' })
    return
  }
  const tool: ProposalTool = parsed.mode === 'closet' ? 'propose_closet_design' : 'propose_house_design'

  let started = false
  const send = (ev: StreamEvent) => {
    if (res.writableEnded) return
    if (!started) {
      started = true
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      })
    }
    res.write(`data: ${JSON.stringify(ev)}\n\n`)
  }

  const ctl = new AbortController()
  res.on('close', () => {
    if (!res.writableFinished) ctl.abort()
  })
  const timeout = AbortSignal.timeout(CHAT_TIMEOUT_MS)

  try {
    // Enlaces pegados en el ÚLTIMO mensaje: se leen aquí y se anexan a ese mensaje (el historial no se vuelve a leer).
    const lastMsg = parsed.messages[parsed.messages.length - 1]
    const lastText = lastMsg.blocks.map((b) => (b.type === 'text' ? b.text : '')).join('\n')
    if (/https?:\/\//i.test(lastText)) {
      const linked = await readLinks(lastText)
      if (linked.length) lastMsg.blocks.push(...linked)
    }
    if (ctl.signal.aborted) return

    const result = await adapterOf(getProvider(cfg.provider)!).run(cfg, {
      model: cfg.model,
      systemPrompt: SYSTEM_PROMPT,
      context: `# Contexto actual del proyecto (datos JSON; modo actual: ${parsed.mode === 'closet' ? 'CLOSET' : 'CASA'})\n${parsed.context}`,
      content: flattenConversation(parsed.messages),
      jsonSchema: outputSchema(parsed.mode),
      onText: (delta) => send({ type: 'text', text: delta }),
      signal: AbortSignal.any([ctl.signal, timeout]),
      review: parsed.mode === 'closet' ? closetReviewer(parsed.context) : undefined,
    })
    const structured = result.structured
    const proposal = isRecord(structured) ? structured.proposal : undefined
    if (isRecord(proposal)) send({ type: 'proposal', tool, input: proposal })
    const rawItems = isRecord(structured) && Array.isArray(structured.catalog_items) ? structured.catalog_items : []
    const items = rawItems.slice(0, 12).map((r) => sanitizeCatalogDraft(r)).filter((x): x is CatalogItemDraft => x !== null)
    if (items.length) send({ type: 'catalog_items', items })
    send({ type: 'done', stopReason: result.stopReason, model: result.model, usage: result.usage })
    if (!res.writableEnded) res.end()
  } catch (e) {
    if (res.destroyed || res.writableEnded) return
    const err = timeout.aborted ? ERR.timeout() : e instanceof AiError ? e : new AiError(500, 'Ocurrió un error inesperado en el asistente.')
    if (!(e instanceof AiError)) console.warn(`[ai] error en chat (${e instanceof Error ? e.name : 'desconocido'})`)
    if (!started) sendError(res, err.status, { error: err.message, code: err.code })
    else {
      send({ type: 'error', message: err.message })
      res.end()
    }
  }
}

/* ------------------------------------------------------------ plugin */

export default function aiPlugin(): Plugin {
  return {
    name: 'house-studio-ai',
    configureServer(server) {
      server.middlewares.use('/api/ai', (req, res, next) => {
        const path = (req.url ?? '/').split('?')[0]
        const route = async () => {
          if (!sameOrigin(req)) {
            sendError(res, 403, { error: 'Origen no permitido.' })
            return
          }

          if (path === '/status' && req.method === 'GET') {
            sendJson(res, 200, await buildStatus())
            return
          }
          if (path === '/provider' && req.method === 'POST') {
            await connect(await readJson(req, 16 * 1024))
            sendJson(res, 200, await buildStatus())
            return
          }
          if (path === '/provider' && req.method === 'DELETE') {
            await deleteConfig()
            modelsCache = null
            sendJson(res, 200, await buildStatus())
            return
          }
          if (path === '/model' && req.method === 'POST') {
            const body = await readJson(req, 16 * 1024)
            const model = isRecord(body) ? body.model : undefined
            if (typeof model !== 'string' || !MODEL_ID_PATTERN.test(model)) throw new HttpError(400, 'Modelo inválido.')
            const cfg = await readConfig()
            if (!cfg) throw new HttpError(401, 'Conecta tu proveedor de IA para usar el asistente.', 'not_connected')
            await writeConfig({ ...cfg, model })
            sendJson(res, 200, await buildStatus())
            return
          }
          if (path === '/chat' && req.method === 'POST') {
            await handleChat(req, res)
            return
          }
          if (path === '/fetch-image' && req.method === 'POST') {
            const body = await readJson(req, 16 * 1024)
            const url = isRecord(body) ? body.url : undefined
            if (typeof url !== 'string') throw new HttpError(400, 'Falta el enlace.')
            sendJson(res, 200, await fetchImageFromUrl(url))
            return
          }
          const allow = { '/status': 'GET', '/provider': 'POST, DELETE', '/model': 'POST', '/chat': 'POST', '/fetch-image': 'POST' }[path]
          if (allow) {
            res.setHeader('Allow', allow)
            sendError(res, 405, { error: 'Método no permitido.' })
            return
          }
          next()
        }
        route().catch((e: unknown) => {
          if (e instanceof HttpError || e instanceof AiError) sendError(res, e.status, { error: e.message, code: e.code })
          else if (e instanceof FetchError) sendError(res, e.status, { error: e.message, code: e.code, suggestUpload: e.blocked || e.code === 'no_image' })
          else {
            console.warn(`[ai] error interno (${e instanceof Error ? e.name : 'desconocido'})`)
            if (res.headersSent) res.end()
            else sendError(res, 500, { error: 'Error interno del asistente.' })
          }
        })
      })
    },
  }
}
