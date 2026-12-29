import Anthropic from '@anthropic-ai/sdk'
import type { Connection, ProviderAdapter, RunOptions, RunResult } from './types'
import { AiError, ERR, OUTPUT_TOOL, OUTPUT_TOOL_DESCRIPTION, cleanDetail } from './types'

/** Proveedor Anthropic (Messages API) con el SDK oficial. */

function client(conn: Connection): Anthropic {
  // Todo explícito: sin esto el SDK podría tomar credenciales o una dirección del entorno de este equipo.
  return new Anthropic({ apiKey: conn.apiKey, authToken: null, baseURL: conn.baseUrl })
}

function toAiError(e: unknown, conn: Connection, signal: AbortSignal): AiError {
  if (e instanceof AiError) return e
  if (signal.aborted || e instanceof Anthropic.APIUserAbortError) return ERR.aborted()
  if (e instanceof Anthropic.APIConnectionTimeoutError) return ERR.timeout()
  if (e instanceof Anthropic.APIConnectionError) return ERR.unreachable()
  if (e instanceof Anthropic.AuthenticationError) return ERR.badKey()
  if (e instanceof Anthropic.PermissionDeniedError) return ERR.forbidden()
  if (e instanceof Anthropic.NotFoundError) return ERR.notFound()
  if (e instanceof Anthropic.RateLimitError) return ERR.rateLimited()
  if (e instanceof Anthropic.APIError) {
    if (typeof e.status === 'number' && e.status >= 500) return ERR.overloaded()
    const body = e.error as { error?: { message?: unknown } } | undefined
    return ERR.other(cleanDetail(body?.error?.message ?? e.message, conn.apiKey))
  }
  return ERR.other('')
}

/** La generación 5 piensa por sí sola y acepta `effort` y salidas largas; los modelos anteriores no todos. */
const isGen5 = (model: string) => /^claude-(opus|sonnet|haiku|fable|mythos)-5(-|$)/.test(model)

export const anthropicAdapter: ProviderAdapter = {
  async listModels(conn, signal) {
    try {
      const out = []
      for await (const m of client(conn).models.list({ limit: 100 }, { signal, maxRetries: 0 })) out.push({ id: m.id, label: m.display_name || m.id })
      return out
    } catch (e) {
      throw toAiError(e, conn, signal)
    }
  },

  async run(conn, opts: RunOptions): Promise<RunResult> {
    const api = client(conn)
    const messages: Anthropic.MessageParam[] = [{ role: 'user', content: opts.content as Anthropic.ContentBlockParam[] }]
    const usage = { input: 0, output: 0 }

    const turn = async (onText: (t: string) => void): Promise<Anthropic.Message> => {
      const stream = api.messages.stream(
        {
          model: opts.model,
          max_tokens: isGen5(opts.model) ? 64_000 : 32_000,
          ...(isGen5(opts.model) ? { output_config: { effort: 'high' as const } } : {}),
          system: [
            { type: 'text', text: opts.systemPrompt, cache_control: { type: 'ephemeral' } },
            { type: 'text', text: opts.context },
          ],
          tools: [{ name: OUTPUT_TOOL, description: OUTPUT_TOOL_DESCRIPTION, input_schema: opts.jsonSchema as Anthropic.Tool.InputSchema }],
          tool_choice: { type: 'auto', disable_parallel_tool_use: true },
          messages,
        },
        { signal: opts.signal },
      )
      stream.on('text', onText)
      const msg = await stream.finalMessage()
      const u = msg.usage
      usage.input += u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0)
      usage.output += u.output_tokens
      if (msg.stop_reason === 'refusal') throw ERR.refused()
      if (msg.stop_reason === 'max_tokens' || msg.stop_reason === 'model_context_window_exceeded') throw ERR.truncated()
      return msg
    }
    // Sólo se acepta la salida de una llamada terminada: si se cortó, los datos pueden estar incompletos.
    const outputOf = (msg: Anthropic.Message) =>
      msg.stop_reason === 'tool_use' ? msg.content.find((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use' && b.name === OUTPUT_TOOL) : undefined
    const done = (msg: Anthropic.Message, structured: unknown): RunResult => ({ structured, model: msg.model, stopReason: msg.stop_reason, usage })

    try {
      const first = await turn(opts.onText)
      const call = outputOf(first)
      if (!call) return done(first, null)
      const follow = opts.review?.(call.input) ?? null
      if (!follow) return done(first, call.input)

      opts.onText(`\n\n${follow.notice}`)
      messages.push(
        { role: 'assistant', content: first.content },
        { role: 'user', content: [{ type: 'tool_result', tool_use_id: call.id, is_error: true, content: follow.message }] },
      )
      try {
        const second = await turn(() => {})
        return done(second, outputOf(second)?.input ?? call.input)
      } catch (e) {
        if (opts.signal.aborted) throw e
        return done(first, call.input) // la corrección falló: se entrega la primera, que la app vuelve a validar
      }
    } catch (e) {
      throw toAiError(e, conn, opts.signal)
    }
  },
}
