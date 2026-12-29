import { AlertTriangle, Copy, ExternalLink, MoveHorizontal, Trash2, CheckCircle2, Unlink, XCircle } from 'lucide-react'
import type { ClosetDesign, ClosetFill, ClosetMaterial, ClosetModule } from '../core/types'
import { formatDims, formatLength } from '../core/format'
import { useProject } from '../store/useProject'
import { useUnits } from '../store/useSettings'
import { useUI } from '../store/useUI'
import { ColorField, NumField, Section } from './fields'
import { COLOR_SWATCHES, FILLS_BY_TYPE, FILL_LABELS, MATERIAL_LABELS, boundsOf, closetStats, groupMembers, materialColor, moduleMaterial, moduleName, rodClearance, typeLabel, validateCloset } from './logic'
import { getClosetProduct, getStore } from './products'
import { duplicateModule, removeModuleOrGroup, ungroup } from './actions'

const TYPE_LABEL = (m: ClosetModule) => typeLabel(m.type, m.material)
const MATERIALS: ClosetMaterial[] = ['board', 'wire', 'fabric', 'plastic']

function GroupInfo({ closet, m }: { closet: ClosetDesign; m: ClosetModule }) {
  const units = useUnits()
  const L = (n: number) => formatLength(n, units, { frac: 4 })
  if (!m.groupId) return null
  const members = groupMembers(closet, m.id)
  const product = m.productId ? getClosetProduct(m.productId) : undefined
  const b = boundsOf(members)
  return (
    <div className="clo-groupinfo">
      <b>{product ? product.name : 'Grupo de módulos'}</b>
      <span className="hint">
        {product ? `${product.brand} · de ${getStore(product.store)?.name ?? 'internet'} · ${formatDims([product.width, product.depth, product.height], units).replace('×', ' × ').replace('×', ' × ')} (ficha) · ` : ''}
        {members.length} piezas · ocupa {L(b.width)} × {L(b.height)} en la elevación. Se mueve, duplica y elimina como un bloque.
      </span>
      <div className="row clo-wrap">
        {product && (
          <a className="btn btn-sm" href={product.url} target="_blank" rel="noreferrer">
            <ExternalLink size={13} /> Ver en {getStore(product.store)?.name ?? 'la tienda'}
          </a>
        )}
        <button className="btn btn-sm" onClick={() => m.groupId && ungroup(closet, m.groupId)}>
          <Unlink size={13} /> Desagrupar
        </button>
      </div>
    </div>
  )
}

function Inspector({ closet, m }: { closet: ClosetDesign; m: ClosetModule }) {
  const units = useUnits()
  const upd = (p: Partial<ClosetModule>) => useProject.getState().updateClosetModule(closet.id, m.id, p)
  const isShelf = m.type === 'shelf'
  const isDivider = m.type === 'divider'
  const hasCount = m.type === 'drawers' || m.type === 'shoeRack' || m.type === 'cubby'
  const countLabel = m.type === 'drawers' ? 'Gavetas' : m.type === 'shoeRack' ? 'Niveles' : 'Filas'
  return (
    <Section title="Módulo seleccionado" right={<span className="badge">{TYPE_LABEL(m)}</span>}>
      <label>
        <span className="label">Etiqueta</span>
        <input className="field" value={m.label ?? ''} placeholder={TYPE_LABEL(m)} onChange={(e) => upd({ label: e.target.value || undefined })} />
      </label>
      <div className="grid-2">
        <NumField label="X (desde izq.)" value={m.x} min={0} max={closet.width} onCommit={(v) => v != null && upd({ x: v })} />
        <NumField label="Y (desde piso)" value={m.y} min={0} max={closet.height} onCommit={(v) => v != null && upd({ y: v })} />
        <NumField label={isDivider ? 'Grosor' : 'Ancho'} value={m.width} min={0.5} max={closet.width} step={isDivider ? 0.1 : 1} onCommit={(v) => v != null && upd({ width: v })} />
        <NumField label={isShelf ? 'Grosor' : 'Alto'} value={m.height} min={0.5} max={closet.height} step={isShelf ? 0.1 : 1} onCommit={(v) => v != null && upd({ height: v })} />
        <NumField label="Fondo" value={m.depth} placeholder={String(closet.depth)} optional min={5} max={200} onCommit={(v) => upd({ depth: v })} />
        {hasCount && <NumField label={countLabel} value={m.count} placeholder="1" plain min={1} max={20} onCommit={(v) => v != null && upd({ count: Math.round(v) })} />}
        {m.type === 'cubby' && <NumField label="Columnas" value={m.columns} placeholder="3" plain min={1} max={12} onCommit={(v) => v != null && upd({ columns: Math.round(v) })} />}
      </div>
      <label>
        <span className="label">Contenido</span>
        <select className="field" value={m.fill ?? 'none'} onChange={(e) => upd({ fill: e.target.value as ClosetFill })}>
          {FILLS_BY_TYPE[m.type].map((f) => (
            <option key={f} value={f}>
              {FILL_LABELS[f]}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span className="label">Material</span>
        <select className="field" value={moduleMaterial(m)} onChange={(e) => upd({ material: e.target.value === 'board' ? undefined : (e.target.value as ClosetMaterial) })}>
          {MATERIALS.map((k) => (
            <option key={k} value={k}>
              {MATERIAL_LABELS[k]}
            </option>
          ))}
        </select>
      </label>
      <div className="clo-swatches">
        {COLOR_SWATCHES.map((sw) => (
          <button key={sw.value} className={`clo-swatch${m.color === sw.value ? ' active' : ''}`} style={{ background: sw.value }} title={sw.label} aria-label={sw.label} onClick={() => upd({ color: sw.value })} />
        ))}
      </div>
      <ColorField label="Color" value={materialColor(m, closet.boardColor)} onCommit={(v) => upd({ color: v })} onReset={m.color ? () => upd({ color: undefined }) : undefined} />
      <GroupInfo closet={closet} m={m} />
      {m.type === 'rod' && <p className="hint">Libre bajo el tubo: <b>{formatLength(rodClearance(closet, m), units, { frac: 4 })}</b></p>}
      <div className="row clo-wrap">
        <button className="btn btn-sm" onClick={() => duplicateModule(closet, m.id)}>
          <Copy size={13} /> {m.groupId ? 'Duplicar grupo' : 'Duplicar'}
        </button>
        {!isDivider && !isShelf ? null : null}
        <button className="btn btn-sm" disabled={isDivider} onClick={() => upd({ x: 0, width: closet.width })}>
          <MoveHorizontal size={13} /> Todo el ancho
        </button>
        <button className="btn btn-sm btn-danger" onClick={() => removeModuleOrGroup(closet, m.id)}>
          <Trash2 size={13} /> {m.groupId ? 'Eliminar grupo' : 'Eliminar'}
        </button>
      </div>
    </Section>
  )
}

function Stat({ value, unit, label }: { value: string | number; unit?: string; label: string }) {
  return (
    <div className="clo-stat">
      <b>
        {value}
        {unit && <small> {unit}</small>}
      </b>
      <span>{label}</span>
    </div>
  )
}

function Summary({ closet }: { closet: ClosetDesign }) {
  const s = closetStats(closet)
  const units = useUnits()
  const L = (n: number) => formatLength(n, units, { frac: 4 })
  const issues = validateCloset(closet, units)
  return (
    <Section title="Resumen">
      <div className="clo-stats">
        <Stat value={L(s.hangShortCm)} label="Colgado corto" />
        <Stat value={L(s.hangLongCm)} label="Colgado largo" />
        <Stat value={L(s.shelfCm)} label="Tablillas" />
        <Stat value={s.drawers} label="Gavetas" />
        <Stat value={s.shoePairs} label="Pares de zapatos" />
        <Stat value={s.hangingGarments} label="Prendas colgadas" />
      </div>
      <span className="label" style={{ marginTop: 10 }}>Avisos</span>
      {issues.length === 0 ? (
        <div className="clo-issue ok">
          <CheckCircle2 size={15} /> <span>Todo en orden, no hay avisos.</span>
        </div>
      ) : (
        <div className="clo-issues">
          {issues.map((it, i) => (
            <button
              key={i}
              className={`clo-issue ${it.level}`}
              disabled={!it.moduleId}
              onClick={() => it.moduleId && useUI.getState().select({ type: 'closetModule', id: it.moduleId })}
            >
              {it.level === 'error' ? <XCircle size={15} /> : <AlertTriangle size={15} />}
              <span>{it.message}</span>
            </button>
          ))}
        </div>
      )}
    </Section>
  )
}

export default function ClosetRightPanel({ closet, selectedId }: { closet: ClosetDesign | null; selectedId: string | null }) {
  const m = closet?.modules.find((x) => x.id === selectedId) ?? null
  return (
    <aside className="clo-right panel scroll">
      {closet && m ? (
        <Inspector key={m.id} closet={closet} m={m} />
      ) : (
        <Section title="Módulo seleccionado">
          <p className="hint">Haz clic en un módulo (en la elevación o en 3D) para editar sus medidas, o añade uno desde la paleta. {closet && closet.modules.length > 0 ? `Hay ${closet.modules.length} módulos: ${closet.modules.slice(0, 3).map(moduleName).join(', ')}…` : ''}</p>
        </Section>
      )}
      {closet && <Summary closet={closet} />}
    </aside>
  )
}
