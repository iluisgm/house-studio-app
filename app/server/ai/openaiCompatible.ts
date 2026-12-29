import type { Connection, ContentBlock, ProviderAdapter, RunOptions, RunResult } from './types'
import { AiError, ERR, OUTPUT_TOOL, OUTPUT_TOOL_DESCRIPTION, cleanDetail } from './types'

/** Proveedores que hablan el protocolo "chat completions" de OpenAI (OpenAI, Gemini, OpenRouter, Ollama, LM Studio…). */

type Json = Record<string, unknown>
const isRecord = (x: unknown): x is Json => typeof x === 'object' && x !== null && !Array.isArray(x)

interface ToolCall {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
  /** Algunos proveedores añaden datos propios que hay que devolver intactos en la ronda de corrección. */
  extra_content?: unknown
}

interface Turn {
  text: string
  call: ToolCall | null
  structured: Json | null
  finish: string | null
  model: string
}

async function request(conn: Connection, path: string, init: RequestInit): Promise<Response> {
  let res: Response
  try {
    res = await fetch(conn.baseUrl.replace(/\/+$/, '') + path, {
      ...init,
      redirect: 'error', // la clave sólo va a la dirección configurada
      headers: { 'Content-Type': 'application/json', ...(conn.apiKey ? { Authorization: `Bearer ${conn.apiKey}` } : {}) },
    })
  } catch {
    throw init.signal?.aborted ? ERR.aborted() : ERR.unreachable()
  }
  if (res.ok) return res
  const raw = await res.text().catch(() => '')
  const detail = cleanDetail(errorText(raw), conn.apiKey)
  if (res.status === 401 || /api[_ ]key (not valid|invalid)|(in)?valid api[_ ]key/i.test(detail)) throw ERR.badKey()
  if (res.status === 403) throw ERR.forbidden()
  if (res.status === 404) throw ERR.notFound()
  if (res.status === 402 || res.status === 429) throw ERR.rateLimited()
  if (res.status >= 500) throw ERR.overloaded()
  throw ERR.other(detail)
}

function errorText(raw: string): string {
  try {
    let j = JSON.parse(raw) as unknown
    if (Array.isArray(j)) j = j[0]
    const err = isRecord(j) ? j.error : undefined
    if (typeof err === 'string') return err
    return isRecord(err) && typeof err.message === 'string' ? err.message : ''
  } catch {
    return ''
  }
}

/** Quita lo que no todos los servidores entienden: "anyOf con null" (el campo pasa a opcional) y listas de tipos. */
export function simplifySchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(simplifySchema)
  if (!isRecord(schema)) return schema
  if (Array.isArray(schema.anyOf)) {
    const real = schema.anyOf.filter((s) => !(isRecord(s) && s.type === 'null'))
    if (real.length === 1 && isRecord(real[0])) {
      const { anyOf: _drop, ...rest } = schema
      return simplifySchema({ ...real[0], ...rest })
    }
  }
  const out: Json = {}
  for (const [k, v] of Object.entries(schema)) {
    if (k === 'type' && Array.isArray(v)) continue
    out[k] = k === 'enum' || k === 'required' ? v : simplifySchema(v)
  }
  return out
}

function userContent(blocks: ContentBlock[]): unknown {
  if (blocks.every((b) => b.type === 'text')) return blocks.map((b) => (b.type === 'text' ? b.text : '')).join('\n')
  return blocks.map((b) => (b.type === 'text' ? { type: 'text', text: b.text } : { type: 'image_url', image_url: { url: `data:${b.source.media_type};base64,${b.source.data}` } }))
}

/** Lee un flujo SSE y entrega el contenido de cada `data:`. */
async function* sse(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder()
  let buf = ''
  for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
    buf += decoder.decode(chunk, { stream: true })
    let nl: number
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim()
      buf = buf.slice(nl + 1)
      if (line.startsWith('data:')) yield line.slice(5).trim()
    }
  }
  const last = (buf + decoder.decode()).trim()
  if (last.startsWith('data:')) yield last.slice(5).trim()
}

const NOT_CHAT = /embed|whisper|tts|dall-e|moderation|realtime|transcribe|audio|gpt-image|imagen|sora|veo|davinci|babbage|rerank/i

export const openaiCompatibleAdapter: ProviderAdapter = {
  async listModels(conn, signal) {
    const res = await request(conn, '/models', { method: 'GET', signal })
    const j = (await res.json().catch(() => null)) as unknown
    if (!isRecord(j) || !('data' in j)) throw new AiError(502, 'Esa dirección respondió, pero no parece una API compatible con OpenAI. ¿Falta /v1 al final?')
    const seen = new Set<string>()
    for (const m of Array.isArray(j.data) ? j.data : []) {
      if (isRecord(m) && typeof m.id === 'string') {
        const id = m.id.replace(/^models\//, '')
        if (!NOT_CHAT.test(id)) seen.add(id)
      }
    }
    return [...seen].sort((a, b) => a.localeCompare(b)).slice(0, 1000).map((id) => ({ id, label: id }))
  },

  async run(conn, opts: RunOptions): Promise<RunResult> {
    const messages: unknown[] = [
      { role: 'system', content: `${opts.systemPrompt}\n\n${opts.context}` },
      { role: 'user', content: userContent(opts.content) },
    ]
    const parameters = { ...(simplifySchema(opts.jsonSchema) as Json), required: [] }
    const usage = { input: 0, output: 0 }

    const turn = async (onText: (t: string) => void): Promise<Turn> => {
      const res = await request(conn, '/chat/completions', {
        method: 'POST',
        signal: opts.signal,
        body: JSON.stringify({
          model: opts.model,
          messages,
          stream: true,
          stream_options: { include_usage: true },
          tools: [{ type: 'function', function: { name: OUTPUT_TOOL, description: OUTPUT_TOOL_DESCRIPTION, parameters } }],
          tool_choice: 'auto',
        }),
      })
      if (!res.body) throw ERR.other('respuesta vacía')
      const out: Turn = { text: '', call: null, structured: null, finish: null, model: opts.model }
      const calls = new Map<number, ToolCall>()
      try {
        for await (const data of sse(res.body)) {
          if (data === '[DONE]') break
          let ev: unknown
          try {
            ev = JSON.parse(data)
          } catch {
            continue
          }
          if (!isRecord(ev)) continue
          if (ev.error) throw ERR.other(cleanDetail(errorText(data), conn.apiKey))
          if (typeof ev.model === 'string' && ev.model) out.model = ev.model
          if (isRecord(ev.usage)) {
            usage.input += Number(ev.usage.prompt_tokens) || 0
            usage.output += Number(ev.usage.completion_tokens) || 0
          }
          const choice = Array.isArray(ev.choices) ? (ev.choices[0] as unknown) : undefined
          if (!isRecord(choice)) continue
          if (typeof choice.finish_reason === 'string') out.finish = choice.finish_reason
          const delta = choice.delta
          if (!isRecord(delta)) continue
          if (typeof delta.content === 'string' && delta.content) {
            out.text += delta.content
            onText(delta.content)
          }
          for (const tc of Array.isArray(delta.tool_calls) ? (delta.tool_calls as unknown[]) : []) {
            if (!isRecord(tc)) continue
            const index = typeof tc.index === 'number' ? tc.index : 0
            const cur = calls.get(index) ?? { id: '', type: 'function' as const, function: { name: '', arguments: '' } }
            if (typeof tc.id === 'string' && tc.id) cur.id = tc.id
            if (tc.extra_content !== undefined) cur.extra_content = tc.extra_content
            if (isRecord(tc.function)) {
              if (typeof tc.function.name === 'string' && tc.function.name) cur.function.name = tc.function.name
              if (typeof tc.function.arguments === 'string') cur.function.arguments += tc.function.arguments
            }
            calls.set(index, cur)
          }
        }
      } catch (e) {
        if (e instanceof AiError) throw e
        throw opts.signal.aborted ? ERR.aborted() : ERR.unreachable()
      }

      // Sin motivo de cierre el flujo se cortó a medias; 'length' = se acabó el espacio de respuesta.
      if (out.finish === null || out.finish === 'length') throw ERR.truncated()
      if (out.finish === 'content_filter') throw ERR.refused()
      const call = [...calls.values()].find((c) => c.function.name === OUTPUT_TOOL)
      if (call) {
        let parsed: unknown
        try {
          parsed = JSON.parse(call.function.arguments)
        } catch {
          throw new AiError(502, 'El modelo no logró entregar la propuesta en el formato esperado. Inténtalo de nuevo o prueba otro modelo.')
        }
        if (isRecord(parsed)) {
          call.id ||= 'call_1'
          out.call = call
          out.structured = parsed
        }
      }
      return out
    }
    const done = (t: Turn, structured: unknown): RunResult => ({ structured, model: t.model, stopReason: t.finish, usage })

    const first = await turn(opts.onText)
    if (!first.call) return done(first, null)
    const follow = opts.review?.(first.structured) ?? null
    if (!follow) return done(first, first.structured)

    opts.onText(`\n\n${follow.notice}`)
    messages.push(
      { role: 'assistant', content: first.text || null, tool_calls: [first.call] },
      { role: 'tool', tool_call_id: first.call.id, content: follow.message },
    )
    try {
      const second = await turn(() => {})
      return done(second, second.structured ?? first.structured)
    } catch (e) {
      if (opts.signal.aborted) throw e
      return done(first, first.structured) // la corrección falló: se entrega la primera, que la app vuelve a validar
    }
  },
}

/** Comprueba la clave en proveedores cuya lista de modelos es pública. */
export async function verifyKey(conn: Connection, path: string, signal: AbortSignal): Promise<void> {
  const res = await request(conn, path, { method: 'GET', signal })
  await res.body?.cancel().catch(() => undefined)
}
