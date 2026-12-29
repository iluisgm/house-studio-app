/** Contrato entre el servidor local (server/mcpPlugin.ts) y la pestaña que ejecuta las herramientas. */

export interface McpStatus {
  enabled: boolean
  /** Última IA que usó la conexión (se olvida al reiniciar el servidor o cambiar la clave). */
  client: { name: string; at: number } | null
}

/** Eventos SSE del servidor a la pestaña. */
export type McpEvent = { type: 'status'; status: McpStatus } | { type: 'call'; id: string; tool: string; args: unknown }

export interface McpImage {
  mimeType: string
  /** base64, sin el prefijo data: */
  data: string
}

/** Respuesta de la pestaña a una llamada. */
export type McpResult = { id: string; ok: true; result: unknown; image?: McpImage } | { id: string; ok: false; error: string }
