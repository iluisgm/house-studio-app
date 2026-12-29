/** Contrato común de los proveedores de IA (server/ai/anthropic.ts, server/ai/openaiCompatible.ts). */

export type ContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; source: { type: 'base64'; media_type: string; data: string } }

/** Error con un mensaje listo para mostrar. NUNCA debe llevar la clave. */
export class AiError extends Error {
  status: number
  code?: string
  constructor(status: number, message: string, code?: string) {
    super(message)
    this.name = 'AiError'
    this.status = status
    this.code = code
  }
}

export interface Connection {
  baseUrl: string
  apiKey: string
}

export interface RunOptions {
  model: string
  /** Parte fija del prompt (se puede guardar en caché). */
  systemPrompt: string
  /** Parte que cambia en cada mensaje: el contexto del proyecto. */
  context: string
  /** Contenido del único mensaje de usuario (historial aplanado + mensaje actual). */
  content: ContentBlock[]
  /** Esquema de la salida estructurada; se ofrece como la herramienta OUTPUT_TOOL. */
  jsonSchema: Record<string, unknown>
  onText: (delta: string) => void
  signal: AbortSignal
  /** Revisión de la salida: si devuelve un mensaje, se pide UNA corrección. null = aceptar. */
  review?: (structured: unknown) => { message: string; notice: string } | null
}

export interface RunResult {
  /** null = el modelo respondió sólo con texto. */
  structured: unknown
  model: string
  stopReason: string | null
  usage?: { input: number; output: number }
}

export interface ModelInfo {
  id: string
  label: string
}

export interface ProviderAdapter {
  listModels(conn: Connection, signal: AbortSignal): Promise<ModelInfo[]>
  run(conn: Connection, opts: RunOptions): Promise<RunResult>
}

export const OUTPUT_TOOL = 'StructuredOutput'
export const OUTPUT_TOOL_DESCRIPTION =
  'Entrega la parte estructurada de tu respuesta (propuesta y artículos de catálogo). Llámala una sola vez, al final, después de escribir el texto para la persona.'

export const ERR = {
  badKey: () => new AiError(401, 'El proveedor rechazó la clave. Revísala o crea una nueva y vuelve a conectar.', 'bad_key'),
  forbidden: () => new AiError(403, 'Tu clave no tiene permiso para usar esto. Revisa sus permisos o elige otro modelo.'),
  notFound: () => new AiError(404, 'El proveedor no encontró ese modelo o esa dirección. Elige otro modelo o revisa la dirección.'),
  rateLimited: () => new AiError(429, 'Llegaste al límite de uso o de saldo de tu proveedor. Espera un rato o revisa tu cuenta.', 'rate_limited'),
  overloaded: () => new AiError(503, 'El proveedor está saturado o con problemas. Inténtalo de nuevo en unos segundos.'),
  unreachable: () => new AiError(502, 'No pude conectar con el proveedor. Revisa la dirección, tu conexión y que el servidor esté encendido.', 'unreachable'),
  truncated: () => new AiError(502, 'La respuesta se cortó antes de terminar. Pide algo más acotado (p. ej. una sola zona) o usa un modelo con más capacidad.'),
  refused: () => new AiError(502, 'El modelo no quiso responder a esta petición. Prueba a plantearla de otra forma.'),
  timeout: () => new AiError(504, 'El asistente tardó demasiado en responder. Inténtalo de nuevo con una petición más acotada.'),
  aborted: () => new AiError(499, 'Cancelado.', 'aborted'),
  other: (detail: string) => new AiError(502, `El proveedor devolvió un error${detail ? `: ${detail}` : '.'}`),
}

/** Texto de error del proveedor, corto y sin la clave por si la repite. */
export function cleanDetail(text: unknown, apiKey: string): string {
  let s = typeof text === 'string' ? text : ''
  if (apiKey) s = s.split(apiKey).join('***')
  return s.replace(/\s+/g, ' ').trim().slice(0, 240)
}
