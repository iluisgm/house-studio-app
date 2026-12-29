import { ExternalLink, LoaderCircle, Plug } from 'lucide-react'
import type { FormEvent } from 'react'
import { useEffect, useRef, useState } from 'react'
import { MODEL_ID_PATTERN } from './models'
import type { StatusResponse } from './protocol'
import type { ProviderId } from './providers'
import { PROVIDERS, getProvider } from './providers'
import { useChat } from './useChat'

const messageOf = (e: unknown) => (e instanceof Error ? e.message : 'Ocurrió un error.')

/** Formulario para conectar, cambiar u olvidar el proveedor de IA. */
export default function ProviderCard({ status, onDone }: { status: StatusResponse; onDone: () => void }) {
  const current = status.provider
  const [id, setId] = useState<ProviderId>(current?.id ?? 'anthropic')
  const [baseUrl, setBaseUrl] = useState(current?.baseUrl ?? getProvider(id)!.baseUrl)
  const [apiKey, setApiKey] = useState('')
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const p = getProvider(id)!
  const keySaved = status.hasKey && current?.id === id

  // Va al principio del panel: con una conversación larga quedaría fuera de la vista.
  useEffect(() => {
    formRef.current?.scrollIntoView({ block: 'nearest' })
  }, [])

  const choose = (next: ProviderId) => {
    setId(next)
    setBaseUrl(current?.id === next ? current.baseUrl : getProvider(next)!.baseUrl)
    setApiKey('')
    setError(null)
  }

  const run = async (job: () => Promise<void>) => {
    setWorking(true)
    setError(null)
    try {
      await job()
      setApiKey('')
      onDone()
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setWorking(false)
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    void run(() => useChat.getState().connect({ provider: id, baseUrl: p.editableUrl ? baseUrl : undefined, apiKey }))
  }

  return (
    <form ref={formRef} className="ai-card ai-provider pop-in" onSubmit={submit}>
      <div className="ai-card-title">
        <Plug size={16} /> Chat dentro de la app, con clave de API
      </div>
      <div>
        <label className="label" htmlFor="ai-provider">
          Proveedor
        </label>
        <select id="ai-provider" className="field" value={id} onChange={(e) => choose(e.target.value as ProviderId)} disabled={working}>
          {PROVIDERS.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      <p className="hint">{p.hint}</p>
      {p.editableUrl && (
        <div>
          <label className="label" htmlFor="ai-base-url">
            Dirección
          </label>
          <input id="ai-base-url" className="field" type="url" required placeholder="https://…/v1" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} disabled={working} />
        </div>
      )}
      <div>
        <label className="label" htmlFor="ai-key">
          Clave de API{p.key === 'optional' ? ' (opcional)' : ''}
        </label>
        <input
          id="ai-key"
          className="field"
          type="password"
          autoComplete="off"
          spellCheck={false}
          required={p.key === 'required' && !keySaved}
          placeholder={keySaved ? 'Guardada (déjala vacía para conservarla)' : 'Pega tu clave'}
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          disabled={working}
        />
        {p.keyUrl && (
          <a className="hint" href={p.keyUrl} target="_blank" rel="noreferrer">
            Conseguir una clave <ExternalLink size={11} />
          </a>
        )}
      </div>
      {error && (
        <p className="ai-provider-error" role="alert">
          {error}
        </p>
      )}
      <div className="ai-provider-actions">
        <button className="btn btn-primary btn-sm" type="submit" disabled={working}>
          {working ? <LoaderCircle size={14} className="ai-spin" /> : 'Conectar'}
        </button>
        {current && (
          <button className="btn btn-sm" type="button" disabled={working} onClick={() => void run(() => useChat.getState().disconnect())}>
            Desconectar y borrar la clave
          </button>
        )}
      </div>
      <p className="hint">
        La clave se guarda sólo en este equipo, fuera de la carpeta del proyecto. Tus mensajes, tus imágenes y las medidas de tu casa se envían al proveedor que elijas.
      </p>
    </form>
  )
}

const OTHER = '__otro__'

/** Selector de modelo del proveedor conectado; permite escribir un id que no esté en la lista. */
export function ModelPicker({ status, disabled }: { status: StatusResponse; disabled: boolean }) {
  const [typing, setTyping] = useState(false)
  const [custom, setCustom] = useState('')
  const [error, setError] = useState<string | null>(null)
  const { models, model } = status
  const options = model && !models.some((m) => m.id === model) ? [{ id: model, label: model }, ...models] : models
  const manual = typing || options.length === 0

  const save = async (id: string) => {
    setError(null)
    try {
      await useChat.getState().setModel(id)
      setTyping(false)
      setCustom('')
    } catch (e) {
      setError(messageOf(e))
    }
  }

  return (
    <div className="ai-model-row">
      <label className="label" htmlFor="ai-model">
        Modelo
      </label>
      {manual ? (
        <form
          style={{ display: 'contents' }}
          onSubmit={(e) => {
            e.preventDefault()
            void save(custom.trim())
          }}
        >
          <input id="ai-model" className="field ai-model" placeholder="Id del modelo" value={custom} onChange={(e) => setCustom(e.target.value)} disabled={disabled} />
          <button className="btn btn-sm" type="submit" disabled={disabled || !MODEL_ID_PATTERN.test(custom.trim())}>
            Usar
          </button>
          {options.length > 0 && (
            <button className="btn btn-sm" type="button" onClick={() => setTyping(false)}>
              Lista
            </button>
          )}
        </form>
      ) : (
        <select
          id="ai-model"
          className="field ai-model"
          value={model}
          disabled={disabled}
          onChange={(e) => {
            if (e.target.value === OTHER) setTyping(true)
            else void save(e.target.value)
          }}
        >
          {!model && (
            <option value="" disabled>
              Elige un modelo…
            </option>
          )}
          {options.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
          <option value={OTHER}>Otro (escribir el id)…</option>
        </select>
      )}
      {error && (
        <span className="hint" role="alert">
          {error}
        </span>
      )}
    </div>
  )
}
