import { randomUUID, timingSafeEqual, createHash } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { toNodeHandler } from '@modelcontextprotocol/node'
import type { CallToolResult } from '@modelcontextprotocol/server'
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server'
import type { Plugin } from 'vite'
import type { McpEvent, McpResult, McpStatus } from '../src/mcp/protocol'
import type { ToolName } from '../src/mcp/tools'
import { INSTRUCTIONS, TOOLS } from '../src/mcp/tools'
import { HttpError, isRecord, readJson, sameOrigin, sendJson } from './http'
import { newKey, readMcpConfig, writeMcpConfig } from './mcpConfig'

/**
 * Servidor MCP: deja que la IA de cada persona (Claude Code, Codex…) diseñe en la app.
 *
 *   IA  --POST /mcp (con clave)-->  este servidor  --SSE-->  pestaña abierta  --POST /api/mcp/result-->  IA
 *
 * El proyecto vive en el navegador, así que aquí no se cambia nada: cada llamada se reenvía a UNA pestaña (la última
 * que tuvo el foco; todas comparten localStorage y se pisarían) y se espera su respuesta. No hay sesiones, de modo
 * que reiniciar el servidor no corta la conversación de la IA.
 */

const CALL_TIMEOUT_MS = 25_000
const PING_MS = 20_000
const MAX_MCP_BODY = 2 * 1024 * 1024
const MAX_RESULT_BODY = 16 * 1024 * 1024

interface Tab {
  res: ServerResponse
  /** Última vez que tuvo el foco; 0 = todavía no se ha presentado y no recibe llamadas. */
  focusedAt: number
}
interface Pending {
  tab: string
  done: (r: CallToolResult) => void
}

const tabs = new Map<string, Tab>()
const pending = new Map<string, Pending>()
let client: McpStatus['client'] = null

const failure = (text: string): CallToolResult => ({ isError: true, content: [{ type: 'text', text }] })
const emit = (res: ServerResponse, ev: McpEvent) => void res.write(`data: ${JSON.stringify(ev)}\n\n`)

async function status(): Promise<McpStatus> {
  return { enabled: (await readMcpConfig()).enabled, client }
}
async function broadcastStatus(): Promise<void> {
  const s = await status()
  for (const t of tabs.values()) emit(t.res, { type: 'status', status: s })
}

/* ------------------------------------------------------------ llamadas a la pestaña */

function callTab(tool: ToolName, args: unknown, origin: string): Promise<CallToolResult> {
  let best: [string, Tab] | null = null
  for (const e of tabs) if (e[1].focusedAt > (best?.[1].focusedAt ?? 0)) best = e
  if (!best) return Promise.resolve(failure(`House Studio no está abierto. Pide a la persona que abra ${origin} en su navegador y vuelve a intentarlo.`))
  const [tabId, tab] = best
  return new Promise((resolve) => {
    const id = randomUUID()
    const timer = setTimeout(() => {
      finish(failure('La pestaña de House Studio no respondió. Puede que el navegador la haya dormido: pide a la persona que la muestre. No se sabe si el cambio se aplicó: compruébalo con get_project antes de repetirlo.'))
    }, CALL_TIMEOUT_MS)
    const finish = (r: CallToolResult) => {
      clearTimeout(timer)
      pending.delete(id)
      resolve(r)
    }
    pending.set(id, { tab: tabId, done: finish })
    emit(tab.res, { type: 'call', id, tool, args })
  })
}

function openEvents(req: IncomingMessage, res: ServerResponse, tabId: string): void {
  res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store, no-transform', Connection: 'keep-alive' })
  res.write('retry: 1500\n\n')
  tabs.get(tabId)?.res.end()
  const tab: Tab = { res, focusedAt: 0 }
  tabs.set(tabId, tab)
  const ping = setInterval(() => res.write(': ping\n\n'), PING_MS)
  req.on('close', () => {
    clearInterval(ping)
    if (tabs.get(tabId) !== tab) return
    tabs.delete(tabId)
    for (const p of [...pending.values()]) {
      if (p.tab === tabId) p.done(failure('La pestaña de House Studio se cerró o se recargó a mitad de la orden. Comprueba con get_project si el cambio se aplicó.'))
    }
  })
  void status().then((s) => emit(res, { type: 'status', status: s }))
}

function receiveResult(body: unknown): void {
  if (!isRecord(body) || typeof body.id !== 'string') throw new HttpError(400, 'Respuesta inválida.')
  const p = pending.get(body.id)
  if (!p) return // llegó tarde
  const r = body as unknown as McpResult
  if (!r.ok) return p.done(failure(String(r.error)))
  const content: CallToolResult['content'] = [{ type: 'text', text: JSON.stringify(r.result) }]
  if (r.image) content.push({ type: 'image', data: r.image.data, mimeType: r.image.mimeType })
  p.done({ content })
}

/* ------------------------------------------------------------ servidor MCP */

function buildServer(origin: string): McpServer {
  const server = new McpServer({ name: 'house-studio', title: 'House Studio', version: '1.0.0' }, { instructions: INSTRUCTIONS })
  for (const [name, t] of Object.entries(TOOLS)) {
    const readOnly = 'readOnly' in t
    server.registerTool(
      name,
      {
        title: t.title,
        description: t.description,
        inputSchema: t.input,
        annotations: { title: t.title, readOnlyHint: readOnly, destructiveHint: 'destructive' in t, openWorldHint: false },
      },
      (args: unknown) => callTab(name as ToolName, args, origin),
    )
  }
  return server
}

/** Un servidor nuevo por petición: sin sesiones que se pierdan al reiniciar. */
const mcp = toNodeHandler(createMcpHandler(({ requestInfo }) => buildServer(`http://${requestInfo?.headers.get('host') ?? 'localhost'}`)))

const digest = (s: string) => createHash('sha256').update(s).digest()
function hasKey(req: IncomingMessage, key: string): boolean {
  const given = /^Bearer (.+)$/i.exec(req.headers.authorization ?? '')?.[1] ?? ''
  return key !== '' && timingSafeEqual(digest(given.trim()), digest(key))
}

/** Nombre con que se presenta la IA: en `initialize` o, en el protocolo sin sesión, en los metadatos de cada petición. */
function clientName(body: unknown): string | null {
  const params = isRecord(body) && isRecord(body.params) ? body.params : {}
  const meta = isRecord(params._meta) ? params._meta : {}
  const info = params.clientInfo ?? meta['io.modelcontextprotocol/clientInfo']
  const raw = isRecord(info) ? (info.title ?? info.name) : null
  return typeof raw === 'string' && raw.trim() ? raw.trim().slice(0, 60) : null
}

function noteClient(body: unknown): void {
  const name = clientName(body) ?? client?.name ?? 'tu IA'
  const now = Date.now()
  const changed = !client || client.name !== name || now - client.at > 5_000
  if (!changed) return
  client = { name, at: now }
  void broadcastStatus()
}

const rpcError = (res: ServerResponse, code: number, message: string) => sendJson(res, code, { jsonrpc: '2.0', id: null, error: { code: -32000, message } })

async function handleMcp(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!sameOrigin(req)) return rpcError(res, 403, 'Origen no permitido.')
  const cfg = await readMcpConfig()
  if (!hasKey(req, cfg.key)) return rpcError(res, 401, 'Clave incorrecta. Copia de nuevo la conexión en House Studio: Asistente IA → Conecta tu IA.')
  if (!cfg.enabled) return rpcError(res, 403, 'La persona tiene apagada la conexión. Se enciende en House Studio: Asistente IA → Conecta tu IA.')
  const body = req.method === 'POST' ? await readJson(req, MAX_MCP_BODY) : undefined
  if (body !== undefined) noteClient(body)
  await mcp(req, res, body)
}

/* ------------------------------------------------------------ API para la app */

async function handleApi(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!sameOrigin(req)) throw new HttpError(403, 'Origen no permitido.')
  const url = new URL(req.url ?? '/', 'http://localhost')
  const post = req.method === 'POST'
  if (url.pathname === '/events' && req.method === 'GET') {
    const tab = url.searchParams.get('tab') ?? ''
    if (!/^[\w-]{8,64}$/.test(tab)) throw new HttpError(400, 'Pestaña inválida.')
    return openEvents(req, res, tab)
  }
  if (url.pathname === '/result' && post) {
    receiveResult(await readJson(req, MAX_RESULT_BODY))
    return sendJson(res, 200, { ok: true })
  }
  if (!post) throw new HttpError(405, 'Método no permitido.')
  const body = await readJson(req, 4096)
  if (!isRecord(body)) throw new HttpError(400, 'Solicitud inválida.')
  switch (url.pathname) {
    case '/tab': {
      const t = tabs.get(String(body.tab))
      if (t && typeof body.focusedAt === 'number' && Number.isFinite(body.focusedAt)) t.focusedAt = Math.max(1, Math.min(body.focusedAt, Date.now()))
      return sendJson(res, 200, { ok: !!t })
    }
    case '/enabled': {
      const cfg = await readMcpConfig()
      await writeMcpConfig({ enabled: body.enabled === true, key: cfg.key || newKey() })
      break
    }
    // La clave sólo se entrega a la propia app y cuando la persona pulsa Copiar.
    case '/key':
      return sendJson(res, 200, { key: (await readMcpConfig()).key })
    case '/new-key':
      await writeMcpConfig({ ...(await readMcpConfig()), key: newKey() })
      client = null
      break
    default:
      throw new HttpError(404, 'No existe.')
  }
  await broadcastStatus()
  sendJson(res, 200, await status())
}

export default function mcpPlugin(): Plugin {
  return {
    name: 'house-studio-mcp',
    configureServer(server) {
      const guard = (job: (req: IncomingMessage, res: ServerResponse) => Promise<void>) => (req: IncomingMessage, res: ServerResponse) =>
        void job(req, res).catch((e: unknown) => {
          if (e instanceof HttpError) sendJson(res, e.status, { error: e.message })
          else {
            console.warn(`[mcp] error interno (${e instanceof Error ? e.message : 'desconocido'})`)
            if (res.headersSent) res.end()
            else sendJson(res, 500, { error: 'Error interno.' })
          }
        })
      server.middlewares.use('/mcp', guard(handleMcp))
      server.middlewares.use('/api/mcp', guard(handleApi))
      // Sin esto Vite contesta con la página de la app y algunos clientes creen que hay inicio de sesión OAuth.
      server.middlewares.use('/.well-known', (_req, res) => sendJson(res, 404, { error: 'No existe.' }))
    },
  }
}
