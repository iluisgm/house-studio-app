export interface AiModelInfo {
  id: string
  label: string
}

/** Modelo propuesto al conectar Anthropic (si la clave tiene acceso). En los demás proveedores lo elige la persona. */
export const DEFAULT_ANTHROPIC_MODEL = 'claude-opus-5-6'

/** Admite también ids con empresa y variante: "empresa/modelo:variante". */
export const MODEL_ID_PATTERN = /^[a-zA-Z0-9~@][a-zA-Z0-9._:/@+-]{0,159}$/
