import { useState } from 'react'
import type { ReactNode } from 'react'
import { Archive, Check, Copy, Footprints, LayoutGrid, Minus, Pencil, Plus, SeparatorVertical, Shirt, ShoppingBasket, Sparkles, Trash2 } from 'lucide-react'
import { CLOSET_MODULE_TYPES } from '../core/types'
import type { ClosetDesign, ClosetModuleType, Id } from '../core/types'
import { formatDims } from '../core/format'
import { uid } from '../core/units'
import { useProject } from '../store/useProject'
import { useUnits } from '../store/useSettings'
import { useUI } from '../store/useUI'
import { ColorField, NumField, Section } from './fields'
import { CLOSET_PRESETS, CLOSET_STYLES, MODULE_DEFAULTS, buildNewModule, generatePreset, placeProduct, typeLabel, validateCloset } from './logic'
import type { ClosetStyle } from './logic'
import ProductCatalog from './ProductCatalog'
import { CLOSET_PRODUCTS } from './products'
import type { ClosetProduct } from './products'

/** Estilo activo (estado de UI, no del proyecto); se recuerda al cambiar de modo. */
let lastStyleId = 'board'

const ICONS: Record<ClosetModuleType, ReactNode> = {
  rod: <Shirt size={18} />,
  shelf: <Minus size={18} strokeWidth={4} />,
  drawers: <Archive size={18} />,
  shoeRack: <Footprints size={18} />,
  divider: <SeparatorVertical size={18} />,
  basket: <ShoppingBasket size={18} />,
  cubby: <LayoutGrid size={18} />,
}

export function setActiveCloset(id: Id) {
  useUI.getState().set({ activeClosetId: id, selection: null })
}

export default function ClosetLeftPanel({ closets, closet }: { closets: ClosetDesign[]; closet: ClosetDesign | null }) {
  const units = useUnits()
  const [renaming, setRenaming] = useState<Id | null>(null)
  const [nameDraft, setNameDraft] = useState('')
  const [styleId, setStyleIdState] = useState(lastStyleId)
  const [prodNote, setProdNote] = useState<string[]>([])
  const setStyleId = (id: string) => {
    lastStyleId = id
    setStyleIdState(id)
  }
  const style: ClosetStyle = (CLOSET_STYLES.find((x) => x.id === styleId) ?? CLOSET_STYLES[0]).style
  const st = useProject.getState

  const create = () => {
    const id = st().addCloset()
    setActiveCloset(id)
  }
  const duplicate = (c: ClosetDesign) => {
    const copy = structuredClone(c) as ClosetDesign
    copy.modules = copy.modules.map((m) => ({ ...m, id: uid('m') }))
    const id = st().addCloset({ ...copy, name: `${c.name} (copia)` })
    setActiveCloset(id)
  }
  const remove = (c: ClosetDesign) => {
    if (!window.confirm(`¿Eliminar "${c.name}"? Se puede deshacer con Ctrl+Z.`)) return
    st().removeCloset(c.id)
    useUI.getState().set({ activeClosetId: null, selection: null })
  }
  const commitRename = () => {
    if (renaming && nameDraft.trim()) st().updateCloset(renaming, { name: nameDraft.trim() })
    setRenaming(null)
  }
  const patch = (p: Partial<ClosetDesign>) => closet && st().updateCloset(closet.id, p)

  const addModule = (type: ClosetModuleType) => {
    if (!closet) return
    const id = st().addClosetModule(closet.id, buildNewModule(closet, type, style))
    useUI.getState().select({ type: 'closetModule', id })
  }
  const applyPreset = (presetId: string) => {
    if (!closet) return
    // Se genera fuera del recipe: dentro, `c` es un borrador de immer (Proxy) y no se puede clonar.
    const modules = generatePreset(closet, presetId, style.material ? style : undefined)
    st().mutate((p) => {
      const c = p.closets.find((x) => x.id === closet.id)
      if (c) c.modules = modules
    })
    useUI.getState().select(null)
  }

  /** Aplica el estilo activo a todos los módulos que no vienen de un producto (un paso de deshacer). */
  const convertAll = () => {
    if (!closet) return
    const bits = style.material && style.material !== 'board' ? style : null
    st().mutate((p) => {
      const c = p.closets.find((x) => x.id === closet.id)
      if (!c) return
      for (const m of c.modules) {
        if (m.productId) continue
        if (bits?.material) m.material = bits.material
        else delete m.material
        if (bits?.color) m.color = bits.color
        else delete m.color
      }
    })
  }

  const addProduct = (product: ClosetProduct) => {
    if (!closet) return
    const { modules } = placeProduct(closet, product)
    st().mutate((p) => {
      p.closets.find((x) => x.id === closet.id)?.modules.push(...modules)
    })
    useUI.getState().select({ type: 'closetModule', id: modules[0].id })
    // aviso inmediato si no cabe (la validación completa también lo muestra en el resumen)
    const ids = new Set(modules.map((m) => m.id))
    const issues = validateCloset({ ...closet, modules: [...closet.modules, ...modules] }).filter((i) => i.moduleId && ids.has(i.moduleId) && i.message.includes('no cabe'))
    setProdNote(issues.map((i) => i.message))
  }

  return (
    <aside className="clo-left panel scroll">
      <Section title="Closets" right={<button className="btn btn-sm btn-accent" onClick={create}><Plus size={14} /> Nuevo</button>}>
        <div className="clo-list">
          {closets.map((c) => (
            <div key={c.id} className={`clo-list-item${closet?.id === c.id ? ' active' : ''}`} onClick={() => setActiveCloset(c.id)}>
              {renaming === c.id ? (
                <input
                  className="field"
                  autoFocus
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  onClick={(e) => e.stopPropagation()}
                  onBlur={commitRename}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitRename()
                    if (e.key === 'Escape') setRenaming(null)
                  }}
                />
              ) : (
                <>
                  <div className="clo-list-name">
                    <b>{c.name}</b>
                    <span className="hint">
                      {formatDims([c.width, c.depth, c.height], units)} · {c.modules.length} módulos
                    </span>
                  </div>
                  <div className="clo-list-actions" onClick={(e) => e.stopPropagation()}>
                    <button className="icon-btn clo-ib" title="Renombrar" onClick={() => { setRenaming(c.id); setNameDraft(c.name) }}>
                      <Pencil size={14} />
                    </button>
                    <button className="icon-btn clo-ib" title="Duplicar" onClick={() => duplicate(c)}>
                      <Copy size={14} />
                    </button>
                    <button className="icon-btn clo-ib" title="Eliminar" onClick={() => remove(c)}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                </>
              )}
            </div>
          ))}
          {closets.length === 0 && <p className="hint">No hay closets todavía. Crea uno para empezar.</p>}
        </div>
      </Section>

      {closet && (
        <>
          <Section title={units === 'metric' ? 'Medidas (cm)' : 'Medidas'}>
            <div className="grid-2">
              <NumField label="Ancho" value={closet.width} min={30} max={800} onCommit={(v) => v != null && patch({ width: v })} />
              <NumField label="Fondo" value={closet.depth} min={20} max={150} onCommit={(v) => v != null && patch({ depth: v })} />
              <NumField label="Alto (techo)" value={closet.height} min={100} max={450} onCommit={(v) => v != null && patch({ height: v })} />
              <NumField label="Columna" value={closet.columnWidth} min={0} max={25} step={0.5} onCommit={(v) => v != null && patch({ columnWidth: v })} />
              <NumField label="Grosor tablero" value={closet.panelThickness} min={0.5} max={6} step={0.1} onCommit={(v) => v != null && patch({ panelThickness: v })} />
              <NumField
                label="Subtecho"
                value={closet.loftHeight ?? undefined}
                disabled={closet.loftHeight == null}
                min={40}
                max={closet.height - 10}
                title="Del piso a la cara inferior del maletero"
                onCommit={(v) => v != null && patch({ loftHeight: v })}
              />
            </div>
            <label>
              <span className="label">Columna del marco (costado libre)</span>
              <select className="field" value={closet.columnSide ?? 'left'} onChange={(e) => patch({ columnSide: e.target.value as NonNullable<typeof closet.columnSide> })}>
                <option value="left">A la izquierda</option>
                <option value="right">A la derecha</option>
                <option value="both">En ambos lados</option>
                <option value="none">Sin columna (entre paredes)</option>
              </select>
            </label>
            <label className="clo-check">
              <input
                type="checkbox"
                checked={closet.loftHeight != null}
                onChange={(e) => patch({ loftHeight: e.target.checked ? Math.min(200, closet.height - 40) : null })}
              />
              <span>Tiene maletero (compartimento superior)</span>
            </label>
            <span className="label">Puertas</span>
            <div className="segmented clo-seg">
              {(
                [
                  ['none', 'Sin puertas'],
                  ['sliding', 'Corredizas'],
                  ['hinged', 'Abatibles'],
                ] as const
              ).map(([k, l]) => (
                <button key={k} className={closet.doors === k ? 'active' : ''} onClick={() => patch({ doors: k })}>
                  {l}
                </button>
              ))}
            </div>
            <div className="grid-3 clo-colors">
              <ColorField label="Marco" value={closet.frameColor} onCommit={(v) => patch({ frameColor: v })} />
              <ColorField label="Tableros" value={closet.boardColor} onCommit={(v) => patch({ boardColor: v })} />
              <ColorField label="Pared" value={closet.wallColor} onCommit={(v) => patch({ wallColor: v })} />
            </div>
          </Section>

          <Section title="Estilo">
            <div className="segmented clo-seg">
              {CLOSET_STYLES.map((x) => (
                <button key={x.id} className={styleId === x.id ? 'active' : ''} onClick={() => setStyleId(x.id)}>
                  {x.label}
                </button>
              ))}
            </div>
            <p className="hint">Define el material y color de los módulos nuevos y de las plantillas.</p>
            <button className="btn btn-sm" onClick={convertAll} disabled={closet.modules.every((m) => m.productId)}>
              Convertir todo a este estilo
            </button>
          </Section>

          <Section title="Módulos">
            <div className="clo-palette">
              {CLOSET_MODULE_TYPES.map((t) => (
                <button key={t} className="clo-pal-item" onClick={() => addModule(t)} title={MODULE_DEFAULTS[t].description}>
                  <span className="clo-pal-icon">{ICONS[t]}</span>
                  <span className="clo-pal-text">
                    <b>{typeLabel(t, style.material)}</b>
                    <span>{MODULE_DEFAULTS[t].description}</span>
                  </span>
                  <Plus size={14} className="clo-pal-plus" />
                </button>
              ))}
            </div>
          </Section>

          <Section title="Plantillas">
            <div className="clo-presets">
              {CLOSET_PRESETS.map((p) => (
                <button key={p.id} className="clo-preset" onClick={() => applyPreset(p.id)}>
                  <Sparkles size={15} />
                  <span>
                    <b>{p.name}</b>
                    <span>{p.description}</span>
                  </span>
                  <Check size={14} className="clo-pal-plus" />
                </button>
              ))}
            </div>
            <p className="hint">Se adaptan a las medidas del closet y respetan el maletero.</p>
          </Section>

          <Section title="Productos de internet" right={<span className="badge">{CLOSET_PRODUCTS.length}</span>}>
            <ProductCatalog onAdd={addProduct} />
            {prodNote.map((msg, i) => (
              <p key={i} className="clo-prod-warn">
                {msg}
              </p>
            ))}
            <p className="hint">Se añade como un bloque agrupado; si no cabe, igual se coloca y te avisa.</p>
          </Section>
        </>
      )}
      <div style={{ height: 8 }} />
    </aside>
  )
}
