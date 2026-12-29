import { Link2, LoaderCircle, MessageSquarePlus, PanelRight, Paperclip, PictureInPicture2, Plug, SendHorizontal, Sparkles, Square, X } from 'lucide-react'
import type { ClipboardEvent, DragEvent, KeyboardEvent, ReactNode } from 'react'
import { useEffect, useRef, useState } from 'react'
import ConnectCard from '../mcp/ConnectCard'
import { useProject } from '../store/useProject'
import { useUI } from '../store/useUI'
import './ai.css'
import { dockChatWindow, openChatWindow } from './ChatWindow'
import CatalogItemsCard from './CatalogItemsCard'
import ProposalCard from './ProposalCard'
import ProviderCard, { ModelPicker } from './ProviderCard'
import type { ChatMsg } from './useChat'
import { MAX_ATTACHMENTS, useChat } from './useChat'

const ADD_TO_CATALOG = 'Agrega este mueble al catálogo: '
const HOUSE_SUGGESTIONS = [
  ADD_TO_CATALOG,
  '¿Me cabe un sofá de 3 plazas en la sala?',
  'Amuéblame la sala con un estilo minimalista y cálido',
  'Revisa si algún mueble bloquea puertas o pasillos',
  'Adapta el estilo de una foto que te voy a dar a mi dormitorio',
]
const CLOSET_SUGGESTIONS = [
  ADD_TO_CATALOG,
  'Organízame el closet para dos personas',
  'Aprovecha el maletero para guardar maletas y cajas',
  'Quiero más espacio para zapatos y gavetas',
  'Adapta el estilo de una foto que te voy a dar a mi closet',
]

/* ---- texto enriquecido mínimo: párrafos, listas con guion y **negrita** ---- */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) => (part.startsWith('**') && part.endsWith('**') && part.length > 4 ? <strong key={i}>{part.slice(2, -2)}</strong> : part))
}
function RichText({ text }: { text: string }) {
  const blocks: ReactNode[] = []
  let list: string[] = []
  const flush = () => {
    if (list.length) {
      const items = list
      blocks.push(
        <ul key={`l${blocks.length}`}>
          {items.map((li, i) => (
            <li key={i}>{inline(li)}</li>
          ))}
        </ul>,
      )
      list = []
    }
  }
  for (const line of text.split('\n')) {
    const m = /^\s*[-*•]\s+(.*)$/.exec(line)
    if (m) list.push(m[1])
    else {
      flush()
      if (line.trim()) blocks.push(<p key={`p${blocks.length}`}>{inline(line)}</p>)
    }
  }
  flush()
  return <>{blocks}</>
}

function Bubble({ m }: { m: ChatMsg }) {
  if (m.role === 'note') {
    return (
      <div className={`ai-note pop-in${m.error ? ' ai-note-error' : ''}`}>
        <RichText text={m.text} />
      </div>
    )
  }
  return (
    <div className={`ai-msg ai-msg-${m.role}${m.error ? ' ai-msg-error' : ''}`}>
      {m.images && m.images.length > 0 && (
        <div className="ai-msg-images">
          {m.images.map((src, i) => (
            <img key={i} src={src} alt={`Imagen adjunta ${i + 1}`} />
          ))}
        </div>
      )}
      {m.text ? (
        <div className="ai-bubble">
          <RichText text={m.text} />
        </div>
      ) : m.streaming ? (
        <div className="ai-bubble ai-thinking">
          <LoaderCircle size={14} className="ai-spin" /> Pensando…
        </div>
      ) : null}
      {m.streaming && m.text && <span className="ai-cursor" aria-hidden />}
    </div>
  )
}

export default function AssistantPanel({ popout = false }: { popout?: boolean }) {
  const mode = useUI((s) => s.mode)
  const activeClosetId = useUI((s) => s.activeClosetId)
  const closets = useProject((s) => s.project.closets)
  const closetName = (closets.find((c) => c.id === activeClosetId) ?? closets[0])?.name

  const messages = useChat((s) => s.messages)
  const drafts = useChat((s) => s.drafts)
  const busy = useChat((s) => s.busy)
  const attachBusy = useChat((s) => s.attachBusy)
  const attachError = useChat((s) => s.attachError)
  const suggestUpload = useChat((s) => s.attachSuggestUpload)
  const status = useChat((s) => s.status)
  const statusError = useChat((s) => s.statusError)
  const statusLoading = useChat((s) => s.statusLoading)
  const chat = useChat.getState

  const [text, setText] = useState('')
  const [linkOpen, setLinkOpen] = useState(false)
  const [link, setLink] = useState('')
  const [dragging, setDragging] = useState(false)
  const [popupBlocked, setPopupBlocked] = useState(false)
  const [providerOpen, setProviderOpen] = useState(false)
  const [keyFormOpen, setKeyFormOpen] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const textRef = useRef<HTMLTextAreaElement>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const dragDepth = useRef(0)

  useEffect(() => {
    void chat().loadStatus()
  }, [chat])

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [messages, drafts.length])

  const configured = status?.configured === true
  // Sin proveedor con clave no hay chat aquí dentro: el panel sólo enseña cómo conectar una IA.
  const noChat = status !== null && !status.provider
  const contextLabel = mode === 'closet' ? `Closet: ${closetName ?? 'sin closet'}` : 'Casa'
  const suggestions = mode === 'closet' ? CLOSET_SUGGESTIONS : HOUSE_SUGGESTIONS
  const canSend = configured && !busy && !attachBusy && (text.trim().length > 0 || drafts.length > 0)

  const submit = () => {
    if (!canSend) return
    const t = text
    setText('')
    void chat().send(t)
  }

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      submit()
    }
  }

  const onPaste = (e: ClipboardEvent) => {
    const files = [...e.clipboardData.items].filter((i) => i.kind === 'file' && i.type.startsWith('image/')).map((i) => i.getAsFile()).filter((f): f is File => !!f)
    if (files.length) {
      e.preventDefault()
      void chat().addFiles(files)
    }
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    dragDepth.current = 0
    setDragging(false)
    if (e.dataTransfer.files.length) void chat().addFiles(e.dataTransfer.files)
  }
  const hasFiles = (e: DragEvent) => [...e.dataTransfer.types].includes('Files')

  const submitLink = async () => {
    const url = link.trim()
    if (!url || attachBusy) return
    const ok = await chat().addLink(url)
    if (ok) {
      setLink('')
      setLinkOpen(false)
    }
  }

  const onSuggestion = (s: string) => {
    if (s === ADD_TO_CATALOG) {
      // Sólo se rellena: la persona pega el enlace (o una captura con medidas) y envía.
      setText(s)
      textRef.current?.focus()
      return
    }
    if (s.includes('una foto que te voy a dar')) {
      setText(s.replace('una foto que te voy a dar', 'esta foto'))
      textRef.current?.focus()
      fileRef.current?.click()
      return
    }
    if (configured && !busy) void chat().send(s)
    else setText(s)
  }

  return (
    <div
      className={`ai-root${popout ? ' ai-root-popout' : ''}`}
      onDragEnter={(e) => {
        if (!hasFiles(e)) return
        dragDepth.current++
        setDragging(true)
      }}
      onDragLeave={(e) => {
        if (!hasFiles(e)) return
        dragDepth.current = Math.max(0, dragDepth.current - 1)
        if (dragDepth.current === 0) setDragging(false)
      }}
      onDragOver={(e) => {
        if (hasFiles(e)) e.preventDefault()
      }}
      onDrop={onDrop}
    >
      <header className="ai-header">
        <div className="ai-title">
          <span className="ai-logo">
            <Sparkles size={16} />
          </span>
          <div>
            <h3>Asistente IA</h3>
            <span className="chip active ai-context" title="El asistente ve este espacio">
              {contextLabel}
            </span>
          </div>
        </div>
        <div className="ai-header-actions">
          <button className="icon-btn" title="Nueva conversación" aria-label="Nueva conversación" onClick={() => chat().reset()} disabled={messages.length === 0 && drafts.length === 0}>
            <MessageSquarePlus size={18} />
          </button>
          <button
            className={`icon-btn${providerOpen ? ' active' : ''}`}
            title="Conectar tu IA"
            aria-label="Conectar tu IA"
            onClick={() => setProviderOpen((v) => !v)}
            disabled={!status || noChat || busy}
          >
            <Plug size={18} />
          </button>
          {popout ? (
            <button className="icon-btn" title="Volver al panel lateral de la app" aria-label="Volver al panel lateral" onClick={() => dockChatWindow()}>
              <PanelRight size={18} />
            </button>
          ) : (
            <button
              className="icon-btn"
              title="Abrir en una ventana aparte (más grande, para pegar capturas)"
              aria-label="Abrir en ventana aparte"
              onClick={() => {
                if (!openChatWindow()) setPopupBlocked(true)
              }}
            >
              <PictureInPicture2 size={18} />
            </button>
          )}
          <button
            className="icon-btn"
            title="Cerrar"
            aria-label="Cerrar asistente"
            onClick={() => {
              if (popout) dockChatWindow()
              useUI.getState().set({ assistantOpen: false })
            }}
          >
            <X size={18} />
          </button>
        </div>
      </header>

      {status?.provider && <ModelPicker status={status} disabled={busy} />}

      <div className="ai-body scroll">
        {popupBlocked && (
          <div className="ai-card ai-card-warn pop-in">
            <strong>El navegador bloqueó la ventana</strong>
            <p>Permite las ventanas emergentes para este sitio (icono a la derecha de la barra de direcciones) y vuelve a pulsar el botón.</p>
            <button className="btn btn-sm" onClick={() => setPopupBlocked(false)}>
              Entendido
            </button>
          </div>
        )}
        {statusError && (
          <div className="ai-card ai-card-warn pop-in">
            <strong>No pude conectar con el asistente</strong>
            <p>{statusError}</p>
            <button className="btn btn-sm" onClick={() => void chat().loadStatus()} disabled={statusLoading}>
              Reintentar
            </button>
          </div>
        )}

        {status && (noChat || providerOpen) && (
          <>
            <ConnectCard />
            {status.provider || keyFormOpen ? (
              <ProviderCard status={status} onDone={() => setProviderOpen(false)} />
            ) : (
              <button className="btn btn-sm mcp-more" onClick={() => setKeyFormOpen(true)}>
                Prefiero chatear aquí dentro con una clave de API
              </button>
            )}
          </>
        )}

        {messages.length === 0 && !noChat && (
          <div className="ai-welcome pop-in">
            <p className="ai-welcome-title">¿En qué te ayudo con {mode === 'closet' ? 'tu closet' : 'tu casa'}?</p>
            <p className="hint">
              Dame fotos o un enlace de inspiración (Pinterest, una tienda…) y adapto ese estilo a tus medidas reales. También puedes preguntarme si algo cabe o pedirme ideas.
            </p>
            <p className="hint ai-welcome-tip">
              <strong>Nuevo:</strong> pega el enlace de un mueble (IKEA, Ashley…) o una captura con sus medidas y lo agrego a tu catálogo.
            </p>
            <div className="ai-suggestions">
              {suggestions.map((s) => (
                <button key={s} className="ai-suggestion" onClick={() => onSuggestion(s)}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m) => (
          <div key={m.id} className="ai-turn">
            <Bubble m={m} />
            {m.proposal && <ProposalCard msgId={m.id} proposal={m.proposal} />}
            {m.catalogItems && <CatalogItemsCard msgId={m.id} data={m.catalogItems} />}
          </div>
        ))}
        <div ref={endRef} />
      </div>

      {!noChat && <footer className="ai-composer">
        {drafts.length > 0 && (
          <p className="ai-thumbs-count">
            {drafts.length} de {MAX_ATTACHMENTS} imágenes
          </p>
        )}
        {drafts.length > 0 && (
          <div className="ai-thumbs">
            {drafts.map((d) => (
              <div key={d.id} className="ai-thumb">
                <img src={d.dataUrl} alt={d.name} title={d.name} />
                <button aria-label="Quitar imagen" onClick={() => chat().removeDraft(d.id)}>
                  <X size={12} />
                </button>
              </div>
            ))}
          </div>
        )}

        {attachError && (
          <div className="ai-attach-error pop-in" role="alert">
            <span>{attachError}</span>
            {suggestUpload && (
              <button className="btn btn-sm" onClick={() => fileRef.current?.click()}>
                <Paperclip size={13} /> Subir captura
              </button>
            )}
            <button className="icon-btn ai-mini" aria-label="Cerrar aviso" onClick={() => chat().clearAttachError()}>
              <X size={13} />
            </button>
          </div>
        )}

        {linkOpen && (
          <div className="ai-link-row pop-in">
            <input
              className="field"
              type="url"
              placeholder="Pega un enlace (pin de Pinterest, producto…)"
              value={link}
              autoFocus
              onChange={(e) => setLink(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  void submitLink()
                }
                if (e.key === 'Escape') setLinkOpen(false)
              }}
            />
            <button className="btn btn-primary btn-sm" onClick={() => void submitLink()} disabled={!link.trim() || attachBusy}>
              {attachBusy ? <LoaderCircle size={14} className="ai-spin" /> : 'Traer'}
            </button>
          </div>
        )}

        <div className="ai-input-row">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              if (e.target.files) void chat().addFiles(e.target.files)
              e.target.value = ''
            }}
          />
          <button
            className="icon-btn"
            title="Adjuntar imágenes"
            aria-label="Adjuntar imágenes"
            onClick={() => fileRef.current?.click()}
            disabled={busy || drafts.length >= MAX_ATTACHMENTS}
          >
            <Paperclip size={18} />
          </button>
          <button className={`icon-btn${linkOpen ? ' active' : ''}`} title="Pegar un enlace de inspiración" aria-label="Pegar un enlace" onClick={() => setLinkOpen((v) => !v)} disabled={busy}>
            <Link2 size={18} />
          </button>
          <textarea
            ref={textRef}
            className="field ai-textarea"
            rows={2}
            placeholder={configured ? 'Escribe, pega el enlace de un mueble o arrastra imágenes…' : status?.provider ? 'Elige un modelo para chatear' : 'Conecta tu proveedor de IA para chatear'}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKey}
            onPaste={onPaste}
            disabled={!configured}
          />
          {busy ? (
            <button className="btn btn-danger ai-send" onClick={() => chat().stop()} title="Detener" aria-label="Detener">
              <Square size={14} />
            </button>
          ) : (
            <button className="btn btn-primary ai-send" onClick={submit} disabled={!canSend} title="Enviar" aria-label="Enviar">
              <SendHorizontal size={16} />
            </button>
          )}
        </div>
        <p className="hint ai-foot">Las propuestas no cambian nada hasta que pulses Aplicar. Ctrl+Z deshace lo aplicado.</p>
      </footer>}

      {dragging && <div className="ai-drop">Suelta las imágenes para adjuntarlas</div>}
    </div>
  )
}
