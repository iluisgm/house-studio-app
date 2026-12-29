import { Bot, Check, Copy, RefreshCw } from 'lucide-react'
import type { MouseEvent } from 'react'
import { useEffect, useState } from 'react'
import { mcpPost, useMcp } from './bridge'

/** «Conecta tu IA»: enciende el servidor MCP y da el texto que se pega en Claude Code, Codex u otra IA. */

const NAME = 'house-studio'
const MASK = '••••••••'

const CLIENTS = [
  {
    id: 'claude',
    label: 'Claude Code',
    how: 'Pega esto una sola vez en una terminal y abre una conversación nueva. Sirve también para la pestaña Code de la app de Claude.',
    text: (url: string, key: string) => `claude mcp add --transport http --scope user ${NAME} ${url} --header "Authorization: Bearer ${key}"`,
  },
  {
    id: 'codex',
    label: 'Codex',
    how: 'Pega esto al final del archivo config.toml de la carpeta .codex de tu usuario y abre una conversación nueva.',
    text: (url: string, key: string) => `[mcp_servers.${NAME}]\nurl = "${url}"\nhttp_headers = { Authorization = "Bearer ${key}" }`,
  },
  {
    id: 'other',
    label: 'Otra',
    how: 'Para cualquier programa que acepte servidores MCP por HTTP. Muchos usan este formato; si el tuyo pide los datos por separado, son la dirección y la cabecera Authorization.',
    text: (url: string, key: string) => JSON.stringify({ mcpServers: { [NAME]: { type: 'http', url, headers: { Authorization: `Bearer ${key}` } } } }, null, 2),
  },
] as const

const EXAMPLES = ['Crea una sala de 4 × 5 metros con una cocina al lado', 'Pon un sofá contra la pared del fondo y una mesa de centro', 'Pinta el dormitorio de verde claro y agranda la cama']

function ago(at: number, now: number): string {
  const min = Math.floor((now - at) / 60_000)
  if (min < 1) return 'hace un momento'
  if (min < 60) return `hace ${min} min`
  const h = Math.floor(min / 60)
  return h < 24 ? `hace ${h} h` : 'hace más de un día'
}

export default function ConnectCard() {
  const status = useMcp((s) => s.status)
  const [clientId, setClientId] = useState<(typeof CLIENTS)[number]['id']>('claude')
  const [working, setWorking] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [rotated, setRotated] = useState(false)
  /** Texto con la clave a la vista, sólo si el navegador no deja copiar. */
  const [manual, setManual] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [])
  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 2500)
    return () => clearTimeout(t)
  }, [copied])

  const c = CLIENTS.find((x) => x.id === clientId)!
  const url = `${window.location.origin}/mcp`
  const enabled = status?.enabled === true

  const run = async (job: () => Promise<void>) => {
    setWorking(true)
    setError(null)
    setManual(null)
    try {
      await job()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ocurrió un error.')
    } finally {
      setWorking(false)
    }
  }

  const copy = (e: MouseEvent<HTMLButtonElement>) => {
    // El panel puede estar en su ventana aparte: sólo la ventana con el foco puede copiar.
    const clipboard = (e.currentTarget.ownerDocument.defaultView ?? window).navigator.clipboard
    void run(async () => {
      const { key } = await mcpPost<{ key: string }>('/key', {})
      const text = c.text(url, key)
      try {
        await clipboard.writeText(text)
        setCopied(true)
      } catch {
        setManual(text)
        throw new Error('El navegador no dejó copiar. Selecciona el texto y cópialo tú.')
      }
    })
  }

  return (
    <section className="ai-card ai-provider mcp-card pop-in" aria-label="Conecta tu IA">
      <div className="ai-card-title">
        <Bot size={16} /> Conecta tu IA
      </div>
      <p>Tu IA puede crear el plano, poner puertas y ventanas, colocar y cambiar objetos, pintar y diseñar closets aquí mismo. Se usa con la cuenta que ya tienes en ella.</p>

      <label className="mcp-switch">
        <span>
          <b>Dejar que una IA se conecte</b>
          <span className="hint">Podrá ver y cambiar este proyecto sin preguntar aquí. Ctrl+Z deshace cada cambio.</span>
        </span>
        <input type="checkbox" role="switch" checked={enabled} disabled={working || !status} onChange={(e) => void run(async () => void (await mcpPost('/enabled', { enabled: e.target.checked })))} />
      </label>

      {!status && <p className="hint">Sin conexión con el servidor local. Abre la app con «npm run dev».</p>}

      {enabled && (
        <>
          <div className="segmented mcp-tabs" role="tablist" aria-label="Tu IA">
            {CLIENTS.map((x) => (
              <button
                key={x.id}
                role="tab"
                aria-selected={x.id === clientId}
                className={x.id === clientId ? 'active' : ''}
                onClick={() => {
                  setClientId(x.id)
                  setCopied(false)
                  setManual(null)
                }}
              >
                {x.label}
              </button>
            ))}
          </div>
          <p>{c.how}</p>
          <pre className="mcp-code">{manual ?? c.text(url, MASK)}</pre>
          <div className="ai-provider-actions">
            <button className="btn btn-primary btn-sm" onClick={copy} disabled={working}>
              {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copiado' : 'Copiar con la clave'}
            </button>
            <button
              className="btn btn-sm"
              disabled={working}
              title="La clave anterior deja de servir"
              onClick={() =>
                void run(async () => {
                  await mcpPost('/new-key', {})
                  setRotated(true)
                })
              }
            >
              <RefreshCw size={14} /> Cambiar la clave
            </button>
          </div>
          {rotated && (
            <p className="hint">
              La clave anterior ya no sirve. Quita la conexión en tu IA y pega la nueva{clientId === 'claude' ? <> (en Claude Code: <code>claude mcp remove --scope user {NAME}</code>)</> : null}.
            </p>
          )}
          <p className="mcp-state" role="status">
            <span className={`mcp-dot${status?.client ? ' on' : ''}`} aria-hidden />
            {status?.client ? `Conectada: ${status.client.name}, ${ago(status.client.at, Math.max(now, status.client.at))}` : 'Aún no se ha conectado ninguna IA'}
          </p>
          <div>
            <span className="label">Pídele, por ejemplo</span>
            <ul className="mcp-examples">
              {EXAMPLES.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </div>
          <p className="hint">House Studio tiene que estar abierto en el navegador. Lo que tu IA lee de este proyecto va a la empresa que la ofrece. Los chats en la web (ChatGPT, claude.ai) no pueden conectarse así.</p>
        </>
      )}
      {error && (
        <p className="ai-provider-error" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
