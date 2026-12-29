import { ChevronLeft, ChevronRight, ExternalLink, Plus, Search, Store, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { formatDims } from '../core/format'
import { useUnits } from '../store/useSettings'
import { CLOSET_PRODUCTS, PRODUCT_STORES, STORES_DISCLAIMER, getStore } from './products'
import type { ClosetProduct, StoreId } from './products'

const MOUNT_LABEL: Record<ClosetProduct['mount'], string> = { floor: 'Piso', rod: 'Cuelga de tubo', shelf: 'Sobre repisa' }

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')

function ProductCard({ pr, onAdd, showStore }: { pr: ClosetProduct; onAdd: (pr: ClosetProduct) => void; showStore?: boolean }) {
  const store = getStore(pr.store)
  const units = useUnits()
  return (
    <div
      className="clo-prod"
      role="button"
      tabIndex={0}
      onClick={() => onAdd(pr)}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onAdd(pr)}
      title="Clic para añadirlo al closet"
    >
      <div className="clo-prod-head">
        <b>{pr.name}</b>
        <Plus size={14} className="clo-pal-plus" />
      </div>
      <span className="clo-prod-dims">
        {pr.brand} · {formatDims([pr.width, pr.depth, pr.height], units)}{pr.approx ? ' (aprox.)' : ''}
      </span>
      <span className="clo-prod-desc">{pr.description}</span>
      <div className="clo-prod-foot">
        <span className="row" style={{ gap: 4 }}>
          <span className={`clo-mount ${pr.mount}`}>{MOUNT_LABEL[pr.mount]}</span>
          {showStore && store && <span className="clo-mount clo-store-chip">{store.name}</span>}
        </span>
        <a href={pr.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
          Ver en {store?.name ?? 'la tienda'} <ExternalLink size={11} />
        </a>
      </div>
    </div>
  )
}

/**
 * Productos de internet organizados por tienda (subcatálogos). Sin búsqueda se ve la lista de tiendas;
 * al elegir una, sus productos. La búsqueda recorre todas las tiendas a la vez.
 */
export default function ProductCatalog({ onAdd }: { onAdd: (pr: ClosetProduct) => void }) {
  const [storeId, setStoreId] = useState<StoreId | null>(null)
  const [query, setQuery] = useState('')
  const q = norm(query.trim())

  const counts = useMemo(() => {
    const c = new Map<StoreId, number>()
    for (const p of CLOSET_PRODUCTS) c.set(p.store, (c.get(p.store) ?? 0) + 1)
    return c
  }, [])
  const results = useMemo(
    () => (q ? CLOSET_PRODUCTS.filter((p) => norm(`${p.name} ${p.brand} ${p.description} ${getStore(p.store)?.name ?? ''}`).includes(q)) : []),
    [q],
  )
  const store = storeId ? getStore(storeId) : undefined

  return (
    <div className="clo-catalog">
      <label className="clo-search">
        <Search size={14} />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar producto o marca…" aria-label="Buscar producto o marca" />
        {query && (
          <button type="button" className="clo-search-clear" onClick={() => setQuery('')} aria-label="Borrar búsqueda">
            <X size={13} />
          </button>
        )}
      </label>

      {q ? (
        <div className="clo-prodlist scroll">
          {results.length === 0 && <p className="hint">Ningún producto coincide con «{query.trim()}».</p>}
          {results.map((pr) => (
            <ProductCard key={pr.id} pr={pr} onAdd={onAdd} showStore />
          ))}
        </div>
      ) : store ? (
        <>
          <div className="clo-store-head">
            <button type="button" className="btn btn-sm" onClick={() => setStoreId(null)}>
              <ChevronLeft size={14} /> Tiendas
            </button>
            <a className="clo-store-title" href={store.url} target="_blank" rel="noreferrer" title={`Abrir ${store.name}`}>
              {store.name} <ExternalLink size={11} />
            </a>
          </div>
          <p className="clo-store-credit">{store.credit}</p>
          <div className="clo-prodlist scroll">
            {CLOSET_PRODUCTS.filter((p) => p.store === store.id).map((pr) => (
              <ProductCard key={pr.id} pr={pr} onAdd={onAdd} />
            ))}
          </div>
        </>
      ) : (
        <div className="clo-stores">
          {PRODUCT_STORES.map((s) => (
            <button key={s.id} type="button" className="clo-store" onClick={() => setStoreId(s.id)}>
              <span className="clo-store-icon">
                <Store size={18} />
              </span>
              <span className="clo-store-text">
                <b>{s.name}</b>
                <span>{s.blurb}</span>
              </span>
              <span className="badge">{counts.get(s.id) ?? 0}</span>
              <ChevronRight size={16} className="clo-store-chev" />
            </button>
          ))}
        </div>
      )}

      <p className="clo-disclaimer">{STORES_DISCLAIMER}</p>
    </div>
  )
}
