import { ExternalLink, Plus, Search, Trash2, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { CATEGORIES, useFullCatalog } from '../catalog'
import { useSharedCatalog } from '../catalog/shared'
import { formatDims } from '../core/format'
import { MODEL_KINDS } from '../core/types'
import type { CatalogItem, CategoryId, ModelKind, Mount } from '../core/types'
import { KIND_LABELS } from '../models/kindMeta'
import { useProject } from '../store/useProject'
import { useUnits } from '../store/useSettings'
import { useUI } from '../store/useUI'
import ModelThumb from '../models/thumbnails/ModelThumb'
import { NumField } from './fields'
import StoreBadge, { storeOf } from './StoreBadge'
import type { StoreInfo } from './StoreBadge'

const WEEK_MS = 7 * 24 * 3600 * 1000
const isRecent = (iso?: string) => {
  const t = iso ? Date.parse(iso) : NaN
  return Number.isFinite(t) && Date.now() - t < WEEK_MS
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')

export default function CatalogPanel() {
  const units = useUnits()
  const catalog = useFullCatalog()
  const sharedIds = useSharedCatalog((s) => s.items)
  const shared = useMemo(() => new Set(sharedIds.map((c) => c.id)), [sharedIds])
  const [removeError, setRemoveError] = useState<string | null>(null)
  const [confirmDel, setConfirmDel] = useState<string | null>(null)
  const placing = useUI((s) => s.placingCatalogId)
  const setUI = useUI((s) => s.set)
  const [cat, setCat] = useState<CategoryId | 'all'>('all')
  const [q, setQ] = useState('')
  const [creating, setCreating] = useState(false)
  const [store, setStore] = useState<string | null>(null)

  /** Tiendas presentes en el catálogo (para los chips de filtro), por etiqueta. */
  const stores = useMemo(() => {
    const m = new Map<string, StoreInfo>()
    for (const c of catalog) {
      const s = storeOf(c)
      if (s) m.set(s.label, s)
    }
    return [...m.values()].sort((a, b) => a.label.localeCompare(b.label, 'es'))
  }, [catalog])

  const items = useMemo(() => {
    const nq = norm(q.trim())
    return catalog.filter(
      (c) =>
        (cat === 'all' || c.category === cat) &&
        (!store || storeOf(c)?.label === store) &&
        (!nq || norm(`${c.name} ${c.tags?.join(' ') ?? ''} ${c.brand ?? ''} ${KIND_LABELS[c.kind] ?? ''}`).includes(nq)),
    )
  }, [catalog, cat, q, store])

  const pick = (c: CatalogItem) => setUI({ placingCatalogId: placing === c.id ? null : c.id, tool: 'select', selection: null })

  return (
    <div className="panel catalog">
      <div className="catalog-head">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h3>Catálogo</h3>
          <button className="btn btn-sm btn-accent" onClick={() => setCreating((v) => !v)}>
            {creating ? <X size={14} /> : <Plus size={14} />} {creating ? 'Cerrar' : 'A medida'}
          </button>
        </div>
        {creating ? (
          <CustomItemForm onDone={() => setCreating(false)} />
        ) : (
          <>
            <label className="catalog-search">
              <Search size={15} />
              <input className="field" placeholder="Buscar sofá, cama, lámpara…" value={q} onChange={(e) => setQ(e.target.value)} />
            </label>
            <div className="catalog-cats">
              <button className={`chip ${cat === 'all' ? 'active' : ''}`} onClick={() => setCat('all')}>
                Todo
              </button>
              {CATEGORIES.map((c) => (
                <button key={c.id} className={`chip ${cat === c.id ? 'active' : ''}`} onClick={() => setCat(c.id)}>
                  <span aria-hidden>{c.emoji}</span> {c.label}
                </button>
              ))}
            </div>
            {stores.length > 0 && (
              <div className="catalog-cats catalog-stores">
                <span className="label">Tiendas</span>
                {stores.map((s) => (
                  <button key={s.label} className={`chip ${store === s.label ? 'active' : ''}`} onClick={() => setStore(store === s.label ? null : s.label)}>
                    <span className={`store-dot store-${s.id}`} aria-hidden /> {s.label}
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {!creating && (
        <>
          {placing && (
            <div className="catalog-placing pop-in">
              Haz clic en el plano o en la vista 3D para colocarlo. <kbd>Shift</kbd> coloca varios · <kbd>Esc</kbd> cancela
            </div>
          )}
          {removeError && (
            <div className="catalog-placing" role="alert">
              {removeError}
            </div>
          )}
          <div className="catalog-grid scroll">
            {items.map((c) => (
              <button key={c.id} className={`catalog-card ${placing === c.id ? 'active' : ''}`} onClick={() => pick(c)} title={`${c.name} — ${KIND_LABELS[c.kind] ?? c.kind}`}>
                <ModelThumb kind={c.kind} width={c.width} depth={c.depth} height={c.height} color={c.color} accent={c.accent} params={c.params} lightOn={c.emitsLight || undefined} />
                <StoreBadge item={c} className="catalog-card-store" />
                {shared.has(c.id) && isRecent(c.addedAt) && (
                  <span className="catalog-card-new" title="Agregado por chat en los últimos 7 días">
                    Nuevo
                  </span>
                )}
                <span className="catalog-card-name">{c.name}</span>
                <span className="catalog-card-dims">
                  {units === 'metric' ? `${c.width}×${c.depth}×${c.height}` : formatDims([c.width, c.depth, c.height], units)}
                </span>
                {shared.has(c.id) && (
                  <span className="catalog-card-tools">
                    {c.url && (
                      <a href={c.url} target="_blank" rel="noreferrer" title="Abrir enlace del producto" onClick={(e) => e.stopPropagation()}>
                        <ExternalLink size={12} />
                      </a>
                    )}
                    {/* Borrar del catálogo compartido no se puede deshacer y afecta a todos: pide un segundo clic. */}
                    <span
                      role="button"
                      className={confirmDel === c.id ? 'catalog-card-confirm' : undefined}
                      title={confirmDel === c.id ? 'Clic otra vez para borrarlo para todos' : 'Quitar del catálogo compartido (para todos)'}
                      onMouseLeave={() => confirmDel === c.id && setConfirmDel(null)}
                      onClick={(e) => {
                        e.stopPropagation()
                        if (confirmDel !== c.id) {
                          setConfirmDel(c.id)
                          return
                        }
                        setConfirmDel(null)
                        if (placing === c.id) setUI({ placingCatalogId: null })
                        setRemoveError(null)
                        useSharedCatalog
                          .getState()
                          .remove(c.id)
                          .catch((err: unknown) => setRemoveError(err instanceof Error ? err.message : 'No se pudo quitar.'))
                      }}
                    >
                      {confirmDel === c.id ? '¿Borrar para todos?' : <Trash2 size={12} />}
                    </span>
                  </span>
                )}
                {c.category === 'custom' && (
                  <span className="catalog-card-tools">
                    {c.url && (
                      <a href={c.url} target="_blank" rel="noreferrer" title="Abrir enlace del producto" onClick={(e) => e.stopPropagation()}>
                        <ExternalLink size={12} />
                      </a>
                    )}
                    <span
                      role="button"
                      title="Quitar de mis objetos"
                      onClick={(e) => {
                        e.stopPropagation()
                        useProject.getState().mutate((p) => {
                          p.customCatalog = p.customCatalog.filter((x) => x.id !== c.id)
                        })
                        if (placing === c.id) setUI({ placingCatalogId: null })
                      }}
                    >
                      <Trash2 size={12} />
                    </span>
                  </span>
                )}
              </button>
            ))}
            {items.length === 0 && (
              <div className="hint catalog-empty">
                {cat === 'custom'
                  ? 'Aún no tienes objetos propios. Pulsa "A medida" y copia las medidas del producto que quieres comprar.'
                  : 'Nada con ese nombre. Prueba otra palabra o crea el objeto a medida.'}
              </div>
            )}
          </div>
          <div className="hint catalog-foot">Medidas en {units === 'metric' ? 'cm' : 'pulgadas'} (ancho × fondo × alto). Las del catálogo son típicas: confirma con la tienda.</div>
        </>
      )}
    </div>
  )
}

/** Crea un objeto con las medidas exactas del producto real (queda en "Mis objetos"). */
function CustomItemForm({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('')
  const [kind, setKind] = useState<ModelKind>('box')
  const [width, setWidth] = useState(100)
  const [depth, setDepth] = useState(50)
  const [height, setHeight] = useState(80)
  const [color, setColor] = useState('#c8a97e')
  const [mount, setMount] = useState<Mount>('floor')
  const [elevation, setElevation] = useState(100)
  const [brand, setBrand] = useState('')
  const [url, setUrl] = useState('')
  const [price, setPrice] = useState('')

  const kinds = useMemo(() => [...MODEL_KINDS].sort((a, b) => (KIND_LABELS[a] ?? a).localeCompare(KIND_LABELS[b] ?? b, 'es')), [])

  const create = () => {
    const safeUrl = /^https?:\/\//i.test(url.trim()) ? url.trim() : undefined
    const id = useProject.getState().addCustomCatalogItem({
      name: name.trim() || KIND_LABELS[kind] || 'Objeto',
      category: 'custom',
      kind,
      width,
      depth,
      height,
      color,
      mount,
      elevation: mount === 'wall' ? elevation : undefined,
      emitsLight: kind === 'floorLamp' || kind === 'tableLamp' || kind === 'ceilingLamp' || undefined,
      brand: brand.trim() || undefined,
      url: safeUrl,
      price: Number(price) > 0 ? Number(price) : undefined,
    })
    useUI.getState().set({ placingCatalogId: id, tool: 'select', selection: null })
    onDone()
  }

  return (
    <div className="custom-form scroll pop-in">
      <p className="hint">Copia las medidas de la ficha del producto (IKEA, Amazon, tu mueblería…) y pruébalo a escala real antes de comprarlo.</p>
      <label>
        <span className="label">Nombre</span>
        <input className="field" placeholder="p. ej. Estante KALLAX 4×2" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label>
        <span className="label">Forma</span>
        <select className="field" value={kind} onChange={(e) => setKind(e.target.value as ModelKind)}>
          {kinds.map((k) => (
            <option key={k} value={k}>
              {KIND_LABELS[k] ?? k}
            </option>
          ))}
        </select>
      </label>
      <div className="grid-3">
        <NumField label="Ancho" value={width} min={1} max={1000} onCommit={setWidth} />
        <NumField label="Fondo" value={depth} min={1} max={1000} onCommit={setDepth} />
        <NumField label="Alto" value={height} min={0.5} max={400} onCommit={setHeight} />
      </div>
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <div className="custom-preview">
          <ModelThumb kind={kind} width={width} depth={depth} height={height} color={color} size={72} />
        </div>
        <div style={{ flex: 1, display: 'grid', gap: 8 }}>
          <label>
            <span className="label">Color</span>
            <input className="field custom-color" type="color" value={color} onChange={(e) => setColor(e.target.value)} />
          </label>
          <label>
            <span className="label">Va en</span>
            <select className="field" value={mount} onChange={(e) => setMount(e.target.value as Mount)}>
              <option value="floor">Piso</option>
              <option value="wall">Pared</option>
              <option value="ceiling">Techo</option>
            </select>
          </label>
        </div>
      </div>
      {mount === 'wall' && <NumField label="Altura de la base sobre el piso" value={elevation} min={0} max={400} onCommit={setElevation} />}
      <div className="grid-2">
        <label>
          <span className="label">Marca / tienda</span>
          <input className="field" value={brand} onChange={(e) => setBrand(e.target.value)} />
        </label>
        <label>
          <span className="label">Precio</span>
          <input className="field" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
        </label>
      </div>
      <label>
        <span className="label">Enlace del producto</span>
        <input className="field" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} />
      </label>
      <button className="btn btn-primary" onClick={create}>
        <Plus size={15} /> Crear y colocar
      </button>
    </div>
  )
}
