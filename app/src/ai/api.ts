import type { ApiErrorBody, ChatRequestBody, ConnectRequest, FetchImageResponse, StatusResponse, StreamEvent } from './protocol'

/** Error con mensaje listo para mostrar al usuario. */
export class AiApiError extends Error {
  status: number
  code?: string
  suggestUpload: boolean
  constructor(message: string, status = 0, code?: string, suggestUpload = false) {
    super(message)
    this.name = 'AiApiError'
    this.status = status
    this.code = code
    this.suggestUpload = suggestUpload
  }
}

async function toApiError(res: Response): Promise<AiApiError> {
  let body: Partial<ApiErrorBody> = {}
  try {
    body = (await res.json()) as Partial<ApiErrorBody>
  } catch {
    /* sin cuerpo JSON */
  }
  return new AiApiError(body.error ?? `Error del servidor (${res.status}).`, res.status, body.code, body.suggestUpload === true)
}

const NETWORK_MSG = 'No pude comunicarme con el servidor del asistente. ¿Está corriendo "npm run dev"?'

export async function fetchStatus(signal?: AbortSignal): Promise<StatusResponse> {
  let res: Response
  try {
    res = await fetch('/api/ai/status', { signal, cache: 'no-store' })
  } catch {
    throw new AiApiError(NETWORK_MSG)
  }
  if (!res.ok) throw await toApiError(res)
  return (await res.json()) as StatusResponse
}

async function send(path: string, method: 'POST' | 'DELETE', body?: unknown): Promise<StatusResponse> {
  let res: Response
  try {
    res = await fetch(path, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
  } catch {
    throw new AiApiError(NETWORK_MSG)
  }
  if (!res.ok) throw await toApiError(res)
  return (await res.json()) as StatusResponse
}

export const connectProvider = (req: ConnectRequest) => send('/api/ai/provider', 'POST', req)
export const disconnectProvider = () => send('/api/ai/provider', 'DELETE')
export const saveModel = (model: string) => send('/api/ai/model', 'POST', { model })

export async function fetchImageFromLink(url: string, signal?: AbortSignal): Promise<FetchImageResponse> {
  let res: Response
  try {
    res = await fetch('/api/ai/fetch-image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
      signal,
    })
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e
    throw new AiApiError(NETWORK_MSG)
  }
  if (!res.ok) throw await toApiError(res)
  return (await res.json()) as FetchImageResponse
}

/** Envía el chat y entrega cada evento SSE a `onEvent`. Resuelve al terminar el flujo. */
export async function streamChat(body: ChatRequestBody, onEvent: (ev: StreamEvent) => void, signal: AbortSignal): Promise<void> {
  let res: Response
  try {
    res = await fetch('/api/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    })
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e
    throw new AiApiError(NETWORK_MSG)
  }
  if (!res.ok) throw await toApiError(res)
  if (!res.body) throw new AiApiError('El servidor no devolvió datos.')

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  const flush = (block: string) => {
    for (const line of block.split('\n')) {
      if (!line.startsWith('data:')) continue
      try {
        onEvent(JSON.parse(line.slice(5).trim()) as StreamEvent)
      } catch {
        /* línea corrupta: se ignora */
      }
    }
  }
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let idx: number
      while ((idx = buffer.indexOf('\n\n')) >= 0) {
        flush(buffer.slice(0, idx))
        buffer = buffer.slice(idx + 2)
      }
    }
    buffer += decoder.decode()
    if (buffer.trim()) flush(buffer)
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e
    throw new AiApiError('Se interrumpió la conexión con el asistente.')
  }
}
