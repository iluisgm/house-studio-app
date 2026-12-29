import { AlertTriangle, Check, ExternalLink, LoaderCircle, MapPin, PackagePlus, X } from 'lucide-react'
import { useState } from 'react'
import { CATEGORIES } from '../catalog'
import { sanitizeCatalogDraft } from '../catalog/sanitize'
import type { CatalogItem } from '../core/types'
import { KIND_LABELS } from '../models/kindMeta'
import ModelThumb from '../models/thumbnails/ModelThumb'
import { NumField } from '../ui/fields'
import StoreBadge from '../ui/StoreBadge'
import type { CatalogItemDraft } from './protocol'
import type { ChatCatalogItems } from './useChat'
import { useChat } from './useChat'

const catLabel = (id: string) => {
  const c = CATEGORIES.find((x) => x.id === id)
  return c ? `${c.emoji} ${c.label}` : id
}

/** Tarjeta de "artículos para el catálogo" que acompaña a un mensaje del asistente. */
export default function CatalogItemsCard({ msgId, data }: { msgId: string; data: ChatCatalogItems }) {
  const save = useChat((s) => s.saveCatalogItems)
  const dismiss = useChat((s) => s.dismissCatalogItems)
  const place = useChat((s) => s.placeCatalogItem)
  // Ediciones locales de las medidas (se vuelven a sanear al guardar).
  const [edits, setEdits] = useState<Record<number, Partial<Pick<CatalogItemDraft, 'width' | 'depth' | 'height'>>>>({})
  const pending = data.status === 'pending'
  const saving = data.status === 'saving'
  const saved = data.status === 'saved'

  const current = (i: number): CatalogItemDraft => ({ ...data.items[i], ...edits[i] })
  const setDim = (i: number, key: 'width' | 'depth' | 'height', v: number) => setEdits((e) => ({ ...e, [i]: { ...e[i], [key]: v } }))

  /** Borradores finales (editados y saneados) de los índices pedidos. */
  const finalDrafts = (indexes: number[]): CatalogItemDraft[] => indexes.map((i) => sanitizeCatalogDraft(current(i))).filter((d): d is CatalogItemDraft => !!d)

  const saveAll = () => void save(msgId, finalDrafts(data.items.map((_, i) => i)))
  const saveAndPlace = async (i: number) => {
    // Se guardan todos (la tarjeta queda "guardada") y se coloca el elegido.
    const out = await save(msgId, finalDrafts(data.items.map((_, k) => k)))
    const picked = out?.[i]
    if (picked) place(picked.id)
  }

  return (
    <div className={`ai-proposal ai-catalog pop-in ai-proposal-${saved ? 'applied' : data.status === 'dismissed' ? 'dismissed' : 'pending'}`}>
      <div className="ai-proposal-head">
        <span className="badge">
          <PackagePlus size={12} style={{ marginRight: 4 }} />
          {data.items.length === 1 ? 'Mueble para el catálogo' : `${data.items.length} muebles para el catálogo`}
        </span>
        {saved && <span className="badge">Guardado</span>}
        {data.status === 'dismissed' && <span className="badge badge-warn">Descartado</span>}
      </div>

      <ul className="ai-cat-list">
        {data.items.map((_, i) => {
          const it = current(i)
          const done: CatalogItem | undefined = data.saved?.[i]
          const editable = pending
          return (
            <li key={i} className="ai-cat-item">
              <div className="ai-cat-main">
                <ModelThumb kind={it.kind} width={it.width} depth={it.depth} height={it.height} color={it.color} accent={it.accent} params={it.params} lightOn={it.emitsLight || undefined} size={64} />
                <div className="ai-cat-info">
                  <div className="ai-cat-name">{it.name}</div>
                  <div className="ai-cat-meta">
                    <StoreBadge item={it} />
                    <span className="muted">{catLabel(it.category)}</span>
                    <span className="muted">· {KIND_LABELS[it.kind] ?? it.kind}</span>
                    {it.price ? <span className="muted">· ${it.price}</span> : null}
                  </div>
                  {it.url && (
                    <a className="ai-cat-link" href={it.url} target="_blank" rel="noopener noreferrer">
                      <ExternalLink size={12} /> Ver producto
                    </a>
                  )}
                </div>
              </div>

              <div className="grid-3 ai-cat-dims">
                <NumField label="Ancho" value={it.width} min={1} max={1000} disabled={!editable} onCommit={(n) => setDim(i, 'width', n)} />
                <NumField label="Fondo" value={it.depth} min={1} max={1000} disabled={!editable} onCommit={(n) => setDim(i, 'depth', n)} />
                <NumField label="Alto" value={it.height} min={1} max={1000} disabled={!editable} onCommit={(n) => setDim(i, 'height', n)} />
              </div>

              {(it.approx || it.needsReview || it.note) && (
                <ul className="ai-notes ai-cat-warn">
                  {it.approx && (
                    <li>
                      <AlertTriangle size={11} /> Medidas aproximadas
                    </li>
                  )}
                  {it.needsReview && (
                    <li>
                      <AlertTriangle size={11} /> Modelo 3D aproximado: no hay uno igual
                    </li>
                  )}
                  {it.note && <li>{it.note}</li>}
                </ul>
              )}

              {saved && (
                <div className="ai-cat-saved">
                  <span className="ai-cat-ok">
                    <Check size={14} /> En el catálogo ({catLabel(done?.category ?? it.category).replace(/^\S+\s/, '')})
                  </span>
                  {done && (
                    <button className="btn btn-sm btn-accent" onClick={() => place(done.id)}>
                      <MapPin size={13} /> Colocar
                    </button>
                  )}
                </div>
              )}
              {pending && (
                <button className="btn btn-sm btn-ghost" onClick={() => void saveAndPlace(i)}>
                  <MapPin size={13} /> Agregar y colocar
                </button>
              )}
            </li>
          )
        })}
      </ul>

      {data.error && (
        <div className="ai-attach-error" role="alert">
          <span>{data.error}</span>
        </div>
      )}

      {(pending || saving) && (
        <div className="ai-proposal-actions">
          <button className="btn btn-accent" onClick={saveAll} disabled={saving}>
            {saving ? <LoaderCircle size={15} className="ai-spin" /> : <PackagePlus size={15} />} {saving ? 'Guardando…' : data.error ? 'Reintentar' : 'Agregar al catálogo'}
          </button>
          <button className="btn" onClick={() => dismiss(msgId)} disabled={saving}>
            <X size={15} /> Descartar
          </button>
        </div>
      )}
    </div>
  )
}
