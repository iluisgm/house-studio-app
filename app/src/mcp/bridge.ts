import { create } from 'zustand'
import type { McpEvent, McpResult, McpStatus } from './protocol'
import { runTool, WithImage } from './run'

/**
 * Lado navegador de la conexión MCP: esta pestaña escucha al servidor local (SSE), ejecuta cada orden y contesta.
 * El servidor elige la última pestaña que tuvo el foco, por eso se le avisa de cada cambio de foco.
 */

interface McpState {
  /** null = sin servidor local (por ejemplo, la versión compilada). */
  status: McpStatus | null
}
export const useMcp = create<McpState>()(() => ({ status: null }))

const API = '/api/mcp'

export async function mcpPost<T>(path: string, body: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${API}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  } catch {
    throw new Error('No pude comunicarme con el servidor de House Studio.')
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) throw new Error(data.error ?? `Error del servidor (${res.status}).`)
  return data
}

async function answer(id: string, tool: string, args: unknown): Promise<void> {
  let reply: McpResult
  try {
    const out = await runTool(tool, args)
    reply = out instanceof WithImage ? { id, ok: true, result: out.result, image: out.image } : { id, ok: true, result: out }
  } catch (e) {
    reply = { id, ok: false, error: e instanceof Error ? e.message : 'Error inesperado en la app.' }
  }
  await mcpPost('/result', reply).catch((e: unknown) => console.warn('[mcp]', e))
}

let started = false
export function startMcpBridge(): void {
  if (started || !import.meta.env.DEV) return // la API local sólo existe con `npm run dev`
  started = true
  const tab = crypto.randomUUID()
  let focusedAt = Date.now()
  const hello = () => void mcpPost('/tab', { tab, focusedAt }).catch(() => {})

  const events = new EventSource(`${API}/events?tab=${tab}`)
  events.onopen = hello // también al reconectar tras reiniciar el servidor
  events.onmessage = (m) => {
    const ev = JSON.parse(m.data as string) as McpEvent
    if (ev.type === 'status') useMcp.setState({ status: ev.status })
    else void answer(ev.id, ev.tool, ev.args)
  }
  window.addEventListener('focus', () => {
    focusedAt = Date.now()
    hello()
  })
}
