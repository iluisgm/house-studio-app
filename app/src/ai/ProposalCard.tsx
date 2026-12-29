import { Check, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { MODULE_LABELS, cleanPalette, prepareCloset, prepareHouse } from './applyProposal'
import { formatDims, formatLength } from '../core/format'
import { useProject } from '../store/useProject'
import { useUnits } from '../store/useSettings'
import { useUI } from '../store/useUI'
import type { ClosetProposalInput, HouseProposalInput, StyleInfo } from './protocol'
import type { ChatProposal } from './useChat'
import { useChat } from './useChat'

const PREVIEW_COUNT = 6

function Swatches({ style }: { style?: StyleInfo }) {
  const palette = cleanPalette(style?.palette)
  if (!style?.name && palette.length === 0) return null
  return (
    <div className="ai-style">
      <div className="ai-style-head">
        {style?.name && <span className="ai-style-name">{String(style.name).slice(0, 60)}</span>}
        <span className="ai-swatches">
          {palette.map((c, i) => (
            <span key={`${c}${i}`} className="ai-swatch" style={{ background: c }} title={c} />
          ))}
        </span>
      </div>
      {style?.notes && <p className="ai-style-notes">{String(style.notes).slice(0, 400)}</p>}
    </div>
  )
}

function Color({ hex, label }: { hex: string; label: string }) {
  return (
    <li className="ai-change">
      <span className="ai-swatch ai-swatch-sm" style={{ background: hex }} />
      <span>
        {label} <span className="muted">{hex}</span>
      </span>
    </li>
  )
}

export default function ProposalCard({ msgId, proposal }: { msgId: string; proposal: ChatProposal }) {
  const units = useUnits()
  const [expanded, setExpanded] = useState(false)
  const apply = useChat((s) => s.applyProposal)
  const dismiss = useChat((s) => s.dismissProposal)
  const project = useProject((s) => s.project)
  const activeClosetId = useUI((s) => s.activeClosetId)
  const isCloset = proposal.tool === 'propose_closet_design'
  const pending = proposal.status === 'pending'

  const house = useMemo(() => (isCloset ? null : prepareHouse(proposal.input as HouseProposalInput, project)), [isCloset, proposal.input, project])
  const closet = useMemo(() => (isCloset ? prepareCloset(proposal.input as ClosetProposalInput, project, activeClosetId) : null), [isCloset, proposal.input, project, activeClosetId])

  const input = proposal.input
  const rows: { key: string; title: string; detail?: string }[] = []
  if (house) {
    for (const [i, pi] of house.items.entries()) {
      const it = pi.item
      rows.push({
        key: `i${i}`,
        title: `${it.name} · ${formatDims([it.width, it.depth, it.height], units)}`,
        detail: [pi.reason, it.catalogId ? 'del catálogo' : 'a medida'].filter(Boolean).join(' · '),
      })
    }
  } else if (closet) {
    for (const [i, m] of closet.modules.entries()) {
      rows.push({
        key: `m${i}`,
        title: `${MODULE_LABELS[m.type] ?? m.type}${m.label ? ` "${m.label}"` : ''} · ${formatDims([m.width, m.height], units)}`,
        detail: `desde x=${formatLength(m.x, units)}, y=${formatLength(m.y, units)}${m.count ? ` · ${m.count}` : ''}`,
      })
    }
  }
  const shown = expanded ? rows : rows.slice(0, PREVIEW_COUNT)
  const notes = house?.notes ?? closet?.notes ?? []

  return (
    <div className={`ai-proposal pop-in ai-proposal-${proposal.status}`}>
      <div className="ai-proposal-head">
        <span className="badge">{isCloset ? 'Propuesta de closet' : 'Propuesta de casa'}</span>
        {proposal.status === 'applied' && <span className="badge">Aplicada</span>}
        {proposal.status === 'dismissed' && <span className="badge badge-warn">Descartada</span>}
      </div>
      {input.summary && <p className="ai-proposal-summary">{String(input.summary).slice(0, 600)}</p>}
      <Swatches style={input.style} />

      <ul className="ai-changes">
        {house?.wallColor && <Color hex={house.wallColor} label="Pintar paredes" />}
        {house?.floor && (
          <li className="ai-change">
            <span>
              Piso: <b>{house.floor}</b>
            </span>
          </li>
        )}
        {isCloset && closet?.frameColor && <Color hex={closet.frameColor} label="Color del marco" />}
        {isCloset && closet?.boardColor && <Color hex={closet.boardColor} label="Color de tableros" />}
        {house && house.removeIds.length > 0 && (
          <li className="ai-change ai-change-remove">
            <span>
              Quitar {house.removeIds.length}: <span className="muted">{house.removeNames.join(', ')}</span>
            </span>
          </li>
        )}
        {isCloset && closet && (
          <li className="ai-change">
            <span>
              Reemplaza los módulos de <b>{closet.closetName}</b> por {closet.modules.length}:
            </span>
          </li>
        )}
        {house && house.items.length > 0 && (
          <li className="ai-change">
            <span>
              Añadir {house.items.length} objeto(s):
            </span>
          </li>
        )}
        {shown.map((r) => (
          <li key={r.key} className="ai-change ai-change-add">
            <div>
              <div className="ai-change-title">{r.title}</div>
              {r.detail && <div className="hint">{r.detail}</div>}
            </div>
          </li>
        ))}
      </ul>
      {rows.length > PREVIEW_COUNT && (
        <button className="btn btn-ghost btn-sm" onClick={() => setExpanded((v) => !v)}>
          {expanded ? 'Ver menos' : `Ver los ${rows.length - PREVIEW_COUNT} restantes`}
        </button>
      )}
      {notes.length > 0 && (
        <ul className="ai-notes">
          {notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      {pending && (
        <div className="ai-proposal-actions">
          <button className="btn btn-accent" onClick={() => apply(msgId)}>
            <Check size={15} /> Aplicar
          </button>
          <button className="btn" onClick={() => dismiss(msgId)}>
            <X size={15} /> Descartar
          </button>
        </div>
      )}
    </div>
  )
}
