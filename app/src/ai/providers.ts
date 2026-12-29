/**
 * Proveedores de IA que se pueden conectar. Todos menos Anthropic hablan el protocolo "chat completions" de OpenAI,
 * así que añadir otro compatible es sólo sumar una entrada aquí. Lo usan el servidor y el panel del asistente.
 */
export type ProviderId = 'anthropic' | 'openai' | 'gemini' | 'openrouter' | 'ollama' | 'lmstudio' | 'custom'

export interface ProviderInfo {
  id: ProviderId
  label: string
  api: 'anthropic' | 'openai-compatible'
  baseUrl: string
  /** true = la persona puede cambiar la dirección (servidores propios). */
  editableUrl: boolean
  key: 'required' | 'optional'
  /** Dónde se consigue la clave. */
  keyUrl?: string
  /** Ruta con la que se comprueba la clave si la lista de modelos es pública. */
  verifyPath?: string
  hint: string
}

export const PROVIDERS: readonly ProviderInfo[] = [
  {
    id: 'anthropic',
    label: 'Anthropic (Claude)',
    api: 'anthropic',
    baseUrl: 'https://api.anthropic.com',
    editableUrl: false,
    key: 'required',
    keyUrl: 'https://platform.claude.com/settings/keys',
    hint: 'Usa una clave de la API de Anthropic. Se cobra por uso en tu cuenta de la API.',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    api: 'openai-compatible',
    baseUrl: 'https://api.openai.com/v1',
    editableUrl: false,
    key: 'required',
    keyUrl: 'https://platform.openai.com/api-keys',
    hint: 'Usa una clave de la API de OpenAI. Se cobra por uso en tu cuenta de la API.',
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    api: 'openai-compatible',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    editableUrl: false,
    key: 'required',
    keyUrl: 'https://aistudio.google.com/apikey',
    hint: 'Usa una clave de Google AI Studio.',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    api: 'openai-compatible',
    baseUrl: 'https://openrouter.ai/api/v1',
    editableUrl: false,
    key: 'required',
    keyUrl: 'https://openrouter.ai/keys',
    verifyPath: '/key',
    hint: 'Una sola clave para modelos de muchas empresas.',
  },
  {
    id: 'ollama',
    label: 'Ollama (en tu equipo)',
    api: 'openai-compatible',
    baseUrl: 'http://localhost:11434/v1',
    editableUrl: true,
    key: 'optional',
    hint: 'Sin clave. Elige un modelo con herramientas, visión y al menos 32 mil tokens de contexto.',
  },
  {
    id: 'lmstudio',
    label: 'LM Studio (en tu equipo)',
    api: 'openai-compatible',
    baseUrl: 'http://localhost:1234/v1',
    editableUrl: true,
    key: 'optional',
    hint: 'Sin clave. Elige un modelo con herramientas, visión y al menos 32 mil tokens de contexto.',
  },
  {
    id: 'custom',
    label: 'Otro compatible con OpenAI',
    api: 'openai-compatible',
    baseUrl: '',
    editableUrl: true,
    key: 'optional',
    hint: 'Cualquier servicio con /chat/completions y /models. La dirección suele terminar en /v1.',
  },
]

export const getProvider = (id: unknown): ProviderInfo | undefined => PROVIDERS.find((p) => p.id === id)
