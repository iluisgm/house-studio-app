import { create } from 'zustand'
import { useSharedCatalog } from '../catalog/shared'
import type { CatalogItem } from '../core/types'
import { useUI } from '../store/useUI'
import { applyCloset, applyHouse } from './applyProposal'
import { AiApiError, connectProvider, disconnectProvider, fetchImageFromLink, fetchStatus, saveModel, streamChat } from './api'
import { buildContext, currentMode } from './context'
import type { PreparedImage } from './images'
import { prepareImage, prepareImageFromDataUrl } from './images'
import type { CatalogItemDraft, ClosetProposalInput, ConnectRequest, HouseProposalInput, ProposalTool, StatusResponse, WireMessage, WirePart } from './protocol'

/**
 * Estado de la conversación (en memoria: sobrevive a cerrar/abrir el cajón, no a recargar la página).
 */

export type ProposalStatus = 'pending' | 'applied' | 'dismissed'

export interface ChatProposal {
  tool: ProposalTool
  input: HouseProposalInput | ClosetProposalInput
  status: ProposalStatus
}

export type CatalogItemsStatus = 'pending' | 'saving' | 'saved' | 'dismissed'

export interface ChatCatalogItems {
  items: CatalogItemDraft[]
  status: CatalogItemsStatus
  /** Artículos tal como quedaron en el catálogo compartido (mismo orden que `items`). */
  saved?: CatalogItem[]
  error?: string
}

export interface ChatMsg {
  id: string
  role: 'user' | 'assistant' | 'note'
  text: string
  /** Miniaturas (data URL) de las imágenes adjuntas del mensaje de usuario. */
  images?: string[]
  /** Datos completos de las imágenes (para reenviarlas en el historial). */
  imageData?: { mediaType: PreparedImage['mediaType']; data: string }[]
  proposal?: ChatProposal
  catalogItems?: ChatCatalogItems
  error?: boolean
  streaming?: boolean
}

export const MAX_ATTACHMENTS = 20
const MAX_HISTORY_IMAGES = 20

let abortCtl: AbortController | null = null
let seq = 0
const mid = () => `m${Date.now().toString(36)}${seq++}`

interface ChatState {
  messages: ChatMsg[]
  drafts: PreparedImage[]
  busy: boolean
  attachBusy: boolean
  attachError: string | null
  attachSuggestUpload: boolean
  status: StatusResponse | null
  statusError: string | null
  statusLoading: boolean

  loadStatus: () => Promise<void>
  /** Comprueban y guardan en el servidor local; lanzan AiApiError si falla. */
  connect: (req: ConnectRequest) => Promise<void>
  disconnect: () => Promise<void>
  setModel: (m: string) => Promise<void>
  addFiles: (files: Iterable<File | Blob>) => Promise<void>
  addLink: (url: string) => Promise<boolean>
  removeDraft: (id: string) => void
  clearAttachError: () => void
  send: (text: string) => Promise<void>
  stop: () => void
  reset: () => void
  applyProposal: (msgId: string) => void
  dismissProposal: (msgId: string) => void
  /** Guarda en el catálogo compartido (los `items` pueden venir editados). Devuelve los guardados o null si falló. */
  saveCatalogItems: (msgId: string, items: CatalogItemDraft[]) => Promise<CatalogItem[] | null>
  dismissCatalogItems: (msgId: string) => void
  /** Empieza a colocar un artículo del catálogo (cambia a modo Casa si hace falta). */
  placeCatalogItem: (catalogId: string) => void
}

export const useChat = create<ChatState>()((set, get) => {
  const patchMsg = (id: string, fn: (m: ChatMsg) => ChatMsg) => set((s) => ({ messages: s.messages.map((m) => (m.id === id ? fn(m) : m)) }))

  const buildWire = (): WireMessage[] => {
    const msgs = get().messages.filter((m) => (m.role === 'user' || m.role === 'assistant') && !m.error && (m.text.trim() || m.imageData?.length || m.catalogItems))
    // Sólo se reenvían las últimas imágenes para no inflar el costo.
    let budget = MAX_HISTORY_IMAGES
    const keep = new Map<string, number>()
    for (let i = msgs.length - 1; i >= 0; i--) {
      const n = msgs[i].imageData?.length ?? 0
      const take = Math.min(n, budget)
      keep.set(msgs[i].id, take)
      budget -= take
    }
    return msgs.map((m): WireMessage => {
      if (m.role === 'assistant') {
        let text = m.text
        if (m.proposal) {
          const label = m.proposal.status === 'applied' ? 'aplicada por el usuario' : m.proposal.status === 'dismissed' ? 'descartada por el usuario' : 'pendiente de revisión'
          text += `\n\n[Propuesta enviada a la interfaz: "${m.proposal.input.summary ?? ''}" — ${label}]`
        }
        if (m.catalogItems) {
          const names = m.catalogItems.items.map((i) => `"${i.name}"`).join(', ')
          const st = m.catalogItems.status
          const label = st === 'saved' ? 'guardados' : st === 'dismissed' ? 'descartados' : 'pendientes'
          text += `

[Artículos para el catálogo: ${names} — ${label}]`
        }
        return { role: 'assistant', content: text }
      }
      const parts: WirePart[] = []
      const data = m.imageData ?? []
      const allowed = keep.get(m.id) ?? 0
      const start = data.length - allowed
      data.forEach((img, idx) => {
        if (idx >= start) parts.push({ type: 'image', mediaType: img.mediaType, data: img.data })
      })
      if (start > 0) parts.push({ type: 'text', text: `[${start} imagen(es) adjunta(s) anteriores omitidas]` })
      if (m.text.trim()) parts.push({ type: 'text', text: m.text })
      return { role: 'user', content: parts }
    })
  }

  return {
    messages: [],
    drafts: [],
    busy: false,
    attachBusy: false,
    attachError: null,
    attachSuggestUpload: false,
    status: null,
    statusError: null,
    statusLoading: false,

    loadStatus: async () => {
      set({ statusLoading: true, statusError: null })
      try {
        const status = await fetchStatus()
        set({ status, statusLoading: false })
      } catch (e) {
        set({ statusLoading: false, statusError: e instanceof Error ? e.message : 'No se pudo consultar el asistente.' })
      }
    },

    connect: async (req) => set({ status: await connectProvider(req), statusError: null }),
    disconnect: async () => set({ status: await disconnectProvider(), statusError: null }),
    setModel: async (m) => set({ status: await saveModel(m), statusError: null }),

    addFiles: async (files) => {
      const list = [...files].filter((f) => f.type.startsWith('image/'))
      if (list.length === 0) {
        set({ attachError: 'Sólo puedo leer imágenes (JPG, PNG, WebP, GIF).', attachSuggestUpload: false })
        return
      }
      set({ attachBusy: true, attachError: null })
      try {
        for (const f of list) {
          if (get().drafts.length >= MAX_ATTACHMENTS) {
            set({ attachError: `Máximo ${MAX_ATTACHMENTS} imágenes por mensaje.` })
            break
          }
          const img = await prepareImage(f, f instanceof File ? f.name : 'imagen pegada')
          set((s) => ({ drafts: [...s.drafts, img] }))
        }
      } catch (e) {
        set({ attachError: e instanceof Error ? e.message : 'No pude procesar la imagen.' })
      } finally {
        set({ attachBusy: false })
      }
    },

    addLink: async (url) => {
      if (get().drafts.length >= MAX_ATTACHMENTS) {
        set({ attachError: `Máximo ${MAX_ATTACHMENTS} imágenes por mensaje.`, attachSuggestUpload: false })
        return false
      }
      set({ attachBusy: true, attachError: null, attachSuggestUpload: false })
      try {
        const res = await fetchImageFromLink(url.trim())
        const img = await prepareImageFromDataUrl(res.dataUrl, res.title || 'imagen del enlace')
        set((s) => ({ drafts: [...s.drafts, img] }))
        return true
      } catch (e) {
        if (e instanceof AiApiError) {
          set({
            attachError: e.suggestUpload ? `${e.message}` : e.message,
            attachSuggestUpload: e.suggestUpload,
          })
        } else {
          set({ attachError: 'No pude traer la imagen de ese enlace. Prueba subiendo una captura de pantalla.', attachSuggestUpload: true })
        }
        return false
      } finally {
        set({ attachBusy: false })
      }
    },

    removeDraft: (id) => set((s) => ({ drafts: s.drafts.filter((d) => d.id !== id) })),
    clearAttachError: () => set({ attachError: null, attachSuggestUpload: false }),

    send: async (text) => {
      const state = get()
      const clean = text.trim()
      if (state.busy || (!clean && state.drafts.length === 0)) return
      const mode = currentMode()
      const drafts = state.drafts
      const userMsg: ChatMsg = {
        id: mid(),
        role: 'user',
        text: clean || (drafts.length ? 'Adapta el estilo de esta inspiración a mi espacio.' : ''),
        images: drafts.map((d) => d.dataUrl),
        imageData: drafts.map((d) => ({ mediaType: d.mediaType, data: d.data })),
      }
      const replyId = mid()
      set((s) => ({
        messages: [...s.messages, userMsg, { id: replyId, role: 'assistant', text: '', streaming: true }],
        drafts: [],
        busy: true,
        attachError: null,
      }))

      const ctl = new AbortController()
      abortCtl = ctl
      const wantedTool: ProposalTool = mode === 'closet' ? 'propose_closet_design' : 'propose_house_design'
      try {
        await streamChat(
          {
            messages: buildWire(),
            context: buildContext(mode),
            mode,
          },
          (ev) => {
            if (ev.type === 'text') patchMsg(replyId, (m) => ({ ...m, text: m.text + ev.text }))
            else if (ev.type === 'proposal') {
              if (ev.tool === wantedTool) {
                patchMsg(replyId, (m) => (m.proposal ? m : { ...m, proposal: { tool: ev.tool, input: ev.input as HouseProposalInput | ClosetProposalInput, status: 'pending' } }))
              }
            } else if (ev.type === 'catalog_items') {
              if (Array.isArray(ev.items) && ev.items.length > 0) {
                patchMsg(replyId, (m) => ({ ...m, catalogItems: { items: [...(m.catalogItems?.items ?? []), ...ev.items], status: 'pending' } }))
              }
            } else if (ev.type === 'error') {
              patchMsg(replyId, (m) => ({ ...m, error: !m.text, text: m.text ? `${m.text}\n\n⚠ ${ev.message}` : ev.message }))
            }
          },
          ctl.signal,
        )
        patchMsg(replyId, (m) => (!m.text && !m.proposal && !m.catalogItems ? { ...m, text: 'No obtuve respuesta. Inténtalo de nuevo.', error: true } : m))
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') {
          patchMsg(replyId, (m) => (m.text || m.proposal || m.catalogItems ? m : { ...m, text: 'Cancelado.', error: true }))
        } else {
          const msg = e instanceof Error ? e.message : 'Ocurrió un error.'
          patchMsg(replyId, (m) => ({ ...m, error: !m.text, text: m.text ? `${m.text}\n\n⚠ ${msg}` : msg }))
          if (e instanceof AiApiError && (e.code === 'not_connected' || e.code === 'no_model')) void get().loadStatus()
        }
      } finally {
        patchMsg(replyId, (m) => ({ ...m, streaming: false }))
        if (abortCtl === ctl) abortCtl = null
        set({ busy: false })
      }
    },

    stop: () => abortCtl?.abort(),

    reset: () => {
      abortCtl?.abort()
      set({ messages: [], drafts: [], busy: false, attachError: null, attachSuggestUpload: false })
    },

    applyProposal: (msgId) => {
      const msg = get().messages.find((m) => m.id === msgId)
      if (!msg?.proposal || msg.proposal.status !== 'pending') return
      const uiMode = useUI.getState().mode
      const isCloset = msg.proposal.tool === 'propose_closet_design'
      if ((uiMode === 'closet') !== isCloset) {
        const note: ChatMsg = {
          id: mid(),
          role: 'note',
          text: isCloset ? 'Esta propuesta es para un closet. Cambia al modo Closet para aplicarla.' : 'Esta propuesta es para la casa. Cambia al modo Casa para aplicarla.',
          error: true,
        }
        set((s) => ({ messages: [...s.messages, note] }))
        return
      }
      const result = isCloset ? applyCloset(msg.proposal.input as ClosetProposalInput) : applyHouse(msg.proposal.input as HouseProposalInput)
      const text = result.warnings.length ? `${result.message}\n${result.warnings.map((w) => `- ${w}`).join('\n')}` : result.message
      const failed = !result.message.startsWith('Listo')
      set((s) => ({
        messages: [
          ...s.messages.map((m) => (m.id === msgId && m.proposal ? { ...m, proposal: { ...m.proposal, status: failed ? m.proposal.status : ('applied' as const) } } : m)),
          { id: mid(), role: 'note' as const, text, error: failed },
        ],
      }))
    },

    dismissProposal: (msgId) => patchMsg(msgId, (m) => (m.proposal ? { ...m, proposal: { ...m.proposal, status: 'dismissed' } } : m)),

    saveCatalogItems: async (msgId, items) => {
      const msg = get().messages.find((m) => m.id === msgId)
      if (!msg?.catalogItems || msg.catalogItems.status !== 'pending' || items.length === 0) return null
      patchMsg(msgId, (m) => (m.catalogItems ? { ...m, catalogItems: { ...m.catalogItems, items, status: 'saving', error: undefined } } : m))
      try {
        const saved = await useSharedCatalog.getState().add(items)
        const note: ChatMsg = {
          id: mid(),
          role: 'note',
          text: `Listo: ${saved.length} mueble(s) en el catálogo. Ya aparecen en el catálogo de la app.`,
        }
        set((s) => ({
          messages: [
            ...s.messages.map((m) => (m.id === msgId && m.catalogItems ? { ...m, catalogItems: { ...m.catalogItems, status: 'saved' as const, saved } } : m)),
            note,
          ],
        }))
        return saved
      } catch (e) {
        const error = e instanceof Error ? e.message : 'No se pudo guardar en el catálogo.'
        patchMsg(msgId, (m) => (m.catalogItems ? { ...m, catalogItems: { ...m.catalogItems, status: 'pending', error } } : m))
        return null
      }
    },

    dismissCatalogItems: (msgId) => patchMsg(msgId, (m) => (m.catalogItems && m.catalogItems.status === 'pending' ? { ...m, catalogItems: { ...m.catalogItems, status: 'dismissed' } } : m)),

    placeCatalogItem: (catalogId) => {
      // El catálogo de la casa sólo se coloca en modo Casa: si estaba en Closet, se cambia.
      useUI.getState().set({ mode: 'house', placingCatalogId: catalogId, tool: 'select', selection: null })
    },
  }
})
