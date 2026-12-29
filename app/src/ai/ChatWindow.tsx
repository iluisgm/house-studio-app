import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useSettings } from '../store/useSettings'
import { useUI } from '../store/useUI'
import AssistantPanel from './AssistantPanel'
import { useChat } from './useChat'

/**
 * Asistente en una VENTANA APARTE (para tenerla al lado de la tienda, en otro monitor o más grande).
 *
 * No es otra copia de la app: es una ventana vacía (about:blank, mismo origen) en la que esta misma app dibuja
 * el panel con un portal de React. Así comparte el estado en memoria (conversación, proyecto, catálogo) y lo que
 * se aplica desde ahí cambia la casa de esta pestaña al instante. Los estilos se copian de esta página y se
 * mantienen al día (recarga en caliente de Vite incluida).
 *
 * Importante: window.open debe llamarse dentro del clic (openChatWindow), o el navegador lo bloquea.
 */

const NAME = 'house-studio-chat'
const CLONE_ATTR = 'data-hs-clone'

/** La referencia vive en window para sobrevivir a la recarga en caliente de este módulo. */
type HsWindow = Window & { __hsChatPopup?: Window | null }
const host = window as HsWindow

function livePopup(): Window | null {
  const w = host.__hsChatPopup
  return w && !w.closed ? w : null
}

/** Abre (o enfoca) la ventana del chat. Llamar SOLO desde un clic. Devuelve false si el navegador la bloqueó. */
export function openChatWindow(): boolean {
  const existing = livePopup()
  if (existing) {
    existing.focus()
    useUI.getState().set({ assistantOpen: true, assistantPopout: true })
    return true
  }
  const width = 520
  const height = Math.min(900, Math.max(600, window.screen.availHeight - 80))
  const left = Math.max(0, (window.screenX ?? 0) + window.outerWidth - width - 20)
  const top = Math.max(0, (window.screenY ?? 0) + 40)
  const w = window.open('', NAME, `popup=yes,width=${width},height=${height},left=${left},top=${top}`)
  if (!w) return false
  host.__hsChatPopup = w
  useUI.getState().set({ assistantOpen: true, assistantPopout: true })
  return true
}

/** Devuelve el chat al cajón lateral y cierra la ventana. */
export function dockChatWindow(): void {
  const w = livePopup()
  host.__hsChatPopup = null
  useUI.getState().set({ assistantPopout: false })
  w?.close()
}

/** Copia hojas de estilo (<style> y <link rel=stylesheet>) de esta página a la ventana. */
function syncStyles(target: Document): void {
  target.head.querySelectorAll(`[${CLONE_ATTR}]`).forEach((n) => n.remove())
  document.head.querySelectorAll('style, link[rel="stylesheet"]').forEach((n) => {
    const c = n.cloneNode(true) as HTMLElement
    c.setAttribute(CLONE_ATTR, '')
    // los <link> con href relativo se resuelven contra about:blank: se pasan a absolutos
    if (c instanceof HTMLLinkElement && n instanceof HTMLLinkElement) c.href = n.href
    target.head.appendChild(c)
  })
}

function setupDocument(w: Window): HTMLElement {
  const d = w.document
  d.title = 'Asistente IA · House Studio'
  d.documentElement.lang = document.documentElement.lang || 'es'
  d.documentElement.className = document.documentElement.className
  d.documentElement.dataset.theme = useSettings.getState().theme
  d.body.className = document.body.className
  if (!d.head.querySelector('meta[name="viewport"]')) {
    const meta = d.createElement('meta')
    meta.name = 'viewport'
    meta.content = 'width=device-width, initial-scale=1'
    d.head.appendChild(meta)
  }
  const icon = document.querySelector<HTMLLinkElement>('link[rel~="icon"]')
  if (icon && !d.head.querySelector('link[rel~="icon"]')) {
    const c = icon.cloneNode(true) as HTMLLinkElement
    c.href = icon.href
    d.head.appendChild(c)
  }
  syncStyles(d)
  let root = d.getElementById('hs-chat-root')
  if (!root) {
    d.body.replaceChildren()
    root = d.createElement('div')
    root.id = 'hs-chat-root'
    root.className = 'ai-window'
    d.body.appendChild(root)
  }
  return root
}

/** Se monta en App mientras assistantPopout = true; dibuja el panel dentro de la ventana. */
export default function ChatWindow() {
  const [container, setContainer] = useState<HTMLElement | null>(null)

  useEffect(() => {
    const w = livePopup()
    if (!w) {
      // p. ej. tras recargar la página: no hay ventana, el chat vuelve al cajón
      useUI.getState().set({ assistantPopout: false })
      return
    }
    setContainer(setupDocument(w))

    const offTheme = useSettings.subscribe((s) => {
      if (!w.closed) w.document.documentElement.dataset.theme = s.theme
    })

    // estilos al día (Vite reemplaza el texto de los <style> al editar CSS)
    let pending = 0
    const mo = new MutationObserver(() => {
      if (pending) return
      pending = window.setTimeout(() => {
        pending = 0
        if (!w.closed) syncStyles(w.document)
      }, 50)
    })
    mo.observe(document.head, { childList: true, subtree: true, characterData: true })

    // pegar una captura en cualquier parte de la ventana (no sólo en el cuadro de texto)
    const onPaste = (e: ClipboardEvent) => {
      if (e.defaultPrevented || !e.clipboardData) return
      const files = [...e.clipboardData.items]
        .filter((i) => i.kind === 'file' && i.type.startsWith('image/'))
        .map((i) => i.getAsFile())
        .filter((f): f is File => !!f)
      if (!files.length) return
      e.preventDefault()
      void useChat.getState().addFiles(files)
    }
    w.document.addEventListener('paste', onPaste)

    // si se cierra la ventana, el chat vuelve al cajón (la conversación no se pierde)
    const back = () => {
      if (host.__hsChatPopup === w) host.__hsChatPopup = null
      useUI.getState().set({ assistantPopout: false })
    }
    w.addEventListener('pagehide', back)
    const poll = window.setInterval(() => w.closed && back(), 800)
    // si se cierra o recarga la app, la ventana del chat no queda huérfana
    const closeChild = () => w.close()
    window.addEventListener('pagehide', closeChild)

    return () => {
      mo.disconnect()
      offTheme()
      window.clearTimeout(pending)
      window.clearInterval(poll)
      window.removeEventListener('pagehide', closeChild)
      if (!w.closed) {
        w.removeEventListener('pagehide', back)
        w.document.removeEventListener('paste', onPaste)
      }
      setContainer(null)
    }
  }, [])

  return container ? createPortal(<AssistantPanel popout />, container) : null
}
