import { useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, WheelEvent as ReactWheelEvent } from 'react'
import type { ClosetDesign, ClosetFill, ClosetModule } from '../core/types'
import { formatLength } from '../core/format'
import { beginGesture, endGesture, useProject } from '../store/useProject'
import { useUnits } from '../store/useSettings'
import { ROD_DROP, boundsOf, columnInsets, materialColor, moduleMaterial, moduleName, rodClearance, shelfCount, usableTop } from './logic'
import { MaterialDefs, MaterialGfx, MaterialTexture, hasMaterialGfx } from './ElevationMaterials'
import { Garments, Stack, hash } from './elevParts'

/* ------------------------------------------------------------------
 * ELEVACIÓN FRONTAL en SVG a escala (1 unidad = 1 cm).
 * x → derecha, y (cm sobre el piso) se invierte con Y(y) = H − y.
 * ------------------------------------------------------------------ */

type Handle = { id: string; ex: -1 | 0 | 1; ey: -1 | 0 | 1 }
const HANDLES: Handle[] = [
  { id: 'nw', ex: -1, ey: 1 },
  { id: 'n', ex: 0, ey: 1 },
  { id: 'ne', ex: 1, ey: 1 },
  { id: 'e', ex: 1, ey: 0 },
  { id: 'se', ex: 1, ey: -1 },
  { id: 's', ex: 0, ey: -1 },
  { id: 'sw', ex: -1, ey: -1 },
  { id: 'w', ex: -1, ey: 0 },
]
const CURSORS: Record<string, string> = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize' }

const handlesFor = (m: ClosetModule) =>
  m.type === 'shelf' ? HANDLES.filter((h) => h.ey === 0) : m.type === 'divider' ? HANDLES.filter((h) => h.ex === 0) : HANDLES

/* --------------------------------------------------------------- dibujo */

/** Despacha el dibujo según el material: tablero (original), propio del material, o tablero con textura. */
function ModuleGfx({ m, closet, H }: { m: ClosetModule; closet: ClosetDesign; H: number }) {
  const mat = moduleMaterial(m)
  if (mat === 'board') return <BoardGfx m={m} closet={closet} H={H} />
  if (hasMaterialGfx(m)) return <MaterialGfx m={m} closet={closet} H={H} />
  // combinación sin dibujo propio: tablero con el color y la textura del material
  const mm = m.type === 'rod' ? m : { ...m, color: materialColor(m, closet.boardColor) }
  return (
    <g>
      <BoardGfx m={mm} closet={closet} H={H} />
      <MaterialTexture m={m} H={H} />
    </g>
  )
}

function BoardGfx({ m, closet, H }: { m: ClosetModule; closet: ClosetDesign; H: number }) {
  const top = H - (m.y + m.height)
  const board = m.color ?? closet.boardColor
  const seed = hash(m.id)
  const stroke = 'rgba(23,35,61,0.55)'
  const sw = 0.25
  switch (m.type) {
    case 'rod': {
      const clr = rodClearance(closet, m)
      const tubeY = top + ROD_DROP
      return (
        <g>
          <rect x={m.x} y={top} width={m.width} height={m.height} fill={m.color ?? '#1f7cf2'} opacity={0.06} stroke="#1f7cf2" strokeWidth={0.2} strokeDasharray="1.2 1.2" />
          <Garments m={m} H={H} clearance={clr} />
          <rect x={m.x} y={tubeY - 1.25} width={m.width} height={2.5} rx={1.2} fill="#c3cad6" stroke="#6b7690" strokeWidth={0.25} />
        </g>
      )
    }
    case 'shelf':
      return (
        <g>
          <Stack x={m.x} y={top} w={m.width} h={Math.min(34, closet.height)} fill={m.fill ?? 'none'} seed={seed} />
          <rect x={m.x} y={top} width={m.width} height={Math.max(m.height, 1.2)} fill={board} stroke={stroke} strokeWidth={sw} />
        </g>
      )
    case 'divider':
      return <rect x={m.x} y={top} width={Math.max(m.width, 1)} height={m.height} fill={board} stroke={stroke} strokeWidth={sw} />
    case 'drawers': {
      const n = shelfCount(m)
      const gap = 0.6
      const fh = (m.height - gap * (n + 1)) / n
      return (
        <g>
          <rect x={m.x} y={top} width={m.width} height={m.height} fill={board} stroke={stroke} strokeWidth={sw} />
          {Array.from({ length: n }, (_, i) => {
            const yy = top + m.height - gap - (i + 1) * fh - i * gap
            return (
              <g key={i}>
                <rect x={m.x + gap} y={yy} width={m.width - gap * 2} height={fh} rx={0.6} fill={m.color ?? '#ffffff'} stroke={stroke} strokeWidth={sw} />
                <rect x={m.x + m.width / 2 - Math.min(8, m.width * 0.15)} y={yy + fh / 2 - 0.5} width={Math.min(16, m.width * 0.3)} height={1} rx={0.5} fill="#8592ad" />
              </g>
            )
          })}
        </g>
      )
    }
    case 'shoeRack': {
      const n = shelfCount(m)
      const lvl = m.height / n
      return (
        <g>
          <rect x={m.x} y={top} width={m.width} height={m.height} fill="#ffffff" fillOpacity={0.5} stroke={stroke} strokeWidth={sw} />
          {Array.from({ length: n }, (_, i) => {
            const base = top + m.height - i * lvl
            return (
              <g key={i}>
                {m.fill && m.fill !== 'none' && <Stack x={m.x + 1} y={base - 1} w={m.width - 2} h={lvl - 1.5} fill={m.fill} seed={seed + i} />}
                <rect x={m.x} y={base - 0.9} width={m.width} height={0.9} fill={board} stroke={stroke} strokeWidth={0.15} />
              </g>
            )
          })}
        </g>
      )
    }
    case 'basket': {
      const stripes = Math.floor(m.width / 3)
      return (
        <g>
          <rect x={m.x} y={top} width={m.width} height={m.height} rx={2} fill={m.color ?? '#e8d3b0'} stroke={stroke} strokeWidth={sw} />
          {Array.from({ length: stripes }, (_, i) => (
            <line key={i} x1={m.x + 1.5 + i * 3} x2={m.x + 1.5 + i * 3} y1={top + 2} y2={top + m.height - 2} stroke="rgba(23,35,61,0.2)" strokeWidth={0.3} />
          ))}
          <rect x={m.x + m.width / 2 - 6} y={top + 2.5} width={12} height={2.4} rx={1.2} fill="rgba(23,35,61,0.35)" />
        </g>
      )
    }
    case 'cubby': {
      const rows = shelfCount(m)
      const cols = Math.max(1, Math.round(m.columns ?? 3))
      const cw = m.width / cols
      const ch = m.height / rows
      return (
        <g>
          <rect x={m.x} y={top} width={m.width} height={m.height} fill="#ffffff" fillOpacity={0.5} stroke={stroke} strokeWidth={sw} />
          {Array.from({ length: rows * cols }, (_, k) => {
            const r = Math.floor(k / cols)
            const c = k % cols
            const cx = m.x + c * cw
            const cb = top + m.height - r * ch
            return (
              <g key={k}>
                {m.fill && m.fill !== 'none' && <Stack x={cx + 1} y={cb - 1} w={cw - 2} h={ch - 2} fill={m.fill} seed={seed + k} />}
                <rect x={cx} y={cb - ch} width={cw} height={ch} fill="none" stroke={stroke} strokeWidth={0.2} />
              </g>
            )
          })}
        </g>
      )
    }
  }
}

/* --------------------------------------------------------------- cotas */

const HALO = { stroke: '#ffffff', strokeWidth: 1.1, paintOrder: 'stroke' } as const

function DimH({ x1, x2, y, label, color = '#4a5878' }: { x1: number; x2: number; y: number; label: string; color?: string }) {
  return (
    <g pointerEvents="none" stroke={color} strokeWidth={0.25} fill="none">
      <line x1={x1} x2={x2} y1={y} y2={y} />
      <line x1={x1} x2={x1} y1={y - 1.6} y2={y + 1.6} />
      <line x1={x2} x2={x2} y1={y - 1.6} y2={y + 1.6} />
      <text x={(x1 + x2) / 2} y={y - 1.1} textAnchor="middle" fontSize={3.6} fontWeight={800} fill={color} {...HALO}>
        {label}
      </text>
    </g>
  )
}
function DimV({ x, y1, y2, label, color = '#4a5878', side = 'left' }: { x: number; y1: number; y2: number; label: string; color?: string; side?: 'left' | 'right' }) {
  const tx = side === 'left' ? x - 1.2 : x + 1.2
  return (
    <g pointerEvents="none" stroke={color} strokeWidth={0.25} fill="none">
      <line x1={x} x2={x} y1={y1} y2={y2} />
      <line x1={x - 1.6} x2={x + 1.6} y1={y1} y2={y1} />
      <line x1={x - 1.6} x2={x + 1.6} y1={y2} y2={y2} />
      <text transform={`translate(${tx} ${(y1 + y2) / 2}) rotate(-90)`} textAnchor="middle" fontSize={3.6} fontWeight={800} fill={color} {...HALO}>
        {label}
      </text>
    </g>
  )
}

/* --------------------------------------------------------------- componente */


export default function ClosetElevation({ closet, selectedId, onSelect }: { closet: ClosetDesign; selectedId: string | null; onSelect: (id: string | null) => void }) {
  const units = useUnits()
  const fmt = (n: number) => formatLength(n, units, { frac: 4 })
  const svgRef = useRef<SVGSVGElement>(null)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const updateModule = useProject((s) => s.updateClosetModule)

  const W = closet.width
  const H = closet.height
  const t = closet.panelThickness
  const loft = closet.loftHeight
  const ML = 34
  const MR = 30
  const MT = 24
  const MB = 22
  const vw = W + ML + MR
  const vh = H + MT + MB
  const w = vw / zoom
  const h = vh / zoom
  const vbx = -ML + (vw - w) / 2 + pan.x
  const vby = -MT + (vh - h) / 2 + pan.y
  const Y = (y: number) => H - y

  const sel = closet.modules.find((m) => m.id === selectedId) ?? null
  const selGroup = sel?.groupId ? closet.modules.filter((o) => o.groupId === sel.groupId) : []
  const selGroupBox = selGroup.length > 1 ? boundsOf(selGroup) : null

  const toCm = (cx: number, cy: number) => {
    const svg = svgRef.current!
    const pt = svg.createSVGPoint()
    pt.x = cx
    pt.y = cy
    const p = pt.matrixTransform(svg.getScreenCTM()!.inverse())
    return { x: p.x, y: H - p.y }
  }
  const pxPerCm = () => svgRef.current?.getScreenCTM()?.a ?? 3

  const edgesX = useMemo(() => [0, W, ...closet.modules.flatMap((m) => [m.x, m.x + m.width])], [closet.modules, W])

  const startDrag = (e: ReactPointerEvent, m: ClosetModule, handle: Handle | null) => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    onSelect(m.id)
    const start = toCm(e.clientX, e.clientY)
    const orig = { ...m }
    const scale = pxPerCm()
    const thr = 6 / scale
    // un módulo con groupId se arrastra junto con todo su grupo (las asas actúan sólo sobre el módulo)
    const members = !handle && m.groupId ? closet.modules.filter((o) => o.groupId === m.groupId) : [m]
    const origs = members.map((o) => ({ id: o.id, x: o.x, y: o.y }))
    const gb = boundsOf(members)
    const memberIds = new Set(members.map((o) => o.id))
    const others = closet.modules.filter((o) => !memberIds.has(o.id))
    const exs = [0, W, ...others.flatMap((o) => [o.x, o.x + o.width])]
    const eys = [0, H, ...(loft != null ? [loft, loft + t] : []), ...others.flatMap((o) => [o.y, o.y + o.height])]
    const snapEdge = (v: number, edges: number[], magnet: boolean) => {
      if (!magnet) return v
      let best = v
      let bd = thr
      for (const ed of edges) {
        const d = Math.abs(ed - v)
        if (d <= bd) {
          bd = d
          best = ed
        }
      }
      return best
    }
    const snapPair = (lo: number, size: number, edges: number[], magnet: boolean) => {
      if (!magnet) return lo
      let best = lo
      let bd = thr
      for (const ed of edges)
        for (const cand of [ed, ed - size]) {
          const d = Math.abs(cand - lo)
          if (d <= bd) {
            bd = d
            best = cand
          }
        }
      return best
    }
    let moved = false
    beginGesture()
    const onMove = (ev: PointerEvent) => {
      const p = toCm(ev.clientX, ev.clientY)
      const dx = p.x - start.x
      const dy = p.y - start.y
      if (!moved && Math.hypot(dx, dy) * scale < 3) return
      moved = true
      const magnet = !ev.altKey
      if (!handle) {
        let nx = snapPair(Math.round(gb.x0 + dx), gb.width, exs, magnet)
        let ny = snapPair(Math.round(gb.y0 + dy), gb.height, eys, magnet)
        nx = Math.max(0, Math.min(nx, W - gb.width))
        ny = Math.max(0, Math.min(ny, H - gb.height))
        if (members.length === 1) {
          updateModule(closet.id, m.id, { x: Math.round(nx * 10) / 10, y: Math.round(ny * 10) / 10 })
        } else {
          const ddx = nx - gb.x0
          const ddy = ny - gb.y0
          useProject.getState().mutate((p) => {
            const c = p.closets.find((x) => x.id === closet.id)
            if (!c) return
            for (const o of origs) {
              const mm = c.modules.find((x) => x.id === o.id)
              if (mm) {
                mm.x = Math.round((o.x + ddx) * 10) / 10
                mm.y = Math.round((o.y + ddy) * 10) / 10
              }
            }
          })
        }
      } else {
        let l = orig.x
        let r = orig.x + orig.width
        let b = orig.y
        let tp = orig.y + orig.height
        const minS = orig.type === 'divider' || orig.type === 'shelf' ? 0.5 : 5
        if (handle.ex === 1) r = Math.min(W, Math.max(l + 5, snapEdge(Math.round(orig.x + orig.width + dx), exs, magnet)))
        if (handle.ex === -1) l = Math.max(0, Math.min(r - 5, snapEdge(Math.round(orig.x + dx), exs, magnet)))
        if (handle.ey === 1) tp = Math.min(H, Math.max(b + minS, snapEdge(Math.round(orig.y + orig.height + dy), eys, magnet)))
        if (handle.ey === -1) b = Math.max(0, Math.min(tp - minS, snapEdge(Math.round(orig.y + dy), eys, magnet)))
        const patch: Partial<ClosetModule> = {}
        if (handle.ex !== 0) {
          patch.x = l
          patch.width = r - l
        }
        if (handle.ey !== 0) {
          patch.y = b
          patch.height = tp - b
        }
        updateModule(closet.id, m.id, patch)
      }
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      endGesture()
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  const startPan = (e: ReactPointerEvent) => {
    if (e.button !== 0 && e.button !== 1) return
    const sx = e.clientX
    const sy = e.clientY
    const scale = pxPerCm()
    const p0 = { ...pan }
    let moved = false
    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - sx
      const dy = ev.clientY - sy
      if (!moved && Math.hypot(dx, dy) < 4) return
      moved = true
      setPan({ x: p0.x - dx / scale, y: p0.y - dy / scale })
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      if (!moved) onSelect(null)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const onWheel = (e: ReactWheelEvent) => {
    setZoom((z) => Math.min(4, Math.max(0.7, z * Math.exp(-e.deltaY * 0.0015))))
  }
  const fit = () => {
    setZoom(1)
    setPan({ x: 0, y: 0 })
  }

  const hs = 2.2 // tamaño de asas (cm)
  const top = usableTop(closet)

  return (
    <div className="clo-elev">
      <svg ref={svgRef} className="clo-svg" viewBox={`${vbx} ${vby} ${w} ${h}`} preserveAspectRatio="xMidYMid meet" onPointerDown={startPan} onWheel={onWheel}>
        <defs>
          <pattern id="clo-hatch" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="3" stroke="rgba(23,35,61,0.12)" strokeWidth="0.5" />
          </pattern>
          <MaterialDefs />
          <pattern id="clo-floor" width="14" height="6" patternUnits="userSpaceOnUse">
            <rect width="14" height="6" fill="#efeee9" />
            <path d="M0 0 H14 M7 0 V6" stroke="#d8d6cd" strokeWidth="0.3" />
          </pattern>
        </defs>

        {/* paredes exteriores y piso */}
        <rect x={-6} y={-6} width={W + 12} height={H + 6} fill="url(#clo-hatch)" stroke="none" />
        <rect x={0} y={0} width={W} height={H} fill={closet.wallColor} stroke="rgba(23,35,61,0.7)" strokeWidth={0.5} />
        <rect x={-6} y={H} width={W + 12} height={6} fill="url(#clo-floor)" stroke="rgba(23,35,61,0.35)" strokeWidth={0.3} />

        {/* maletero */}
        {loft != null && (
          <g pointerEvents="none">
            <rect x={0} y={0} width={W} height={Y(loft + t)} fill="rgba(23,35,61,0.05)" />
            <rect x={0} y={Y(loft + t)} width={W} height={t} fill={closet.boardColor} stroke="rgba(23,35,61,0.55)" strokeWidth={0.3} />
            <Stack x={2} y={Y(loft + t)} w={W - 4} h={Y(loft + t) - 2} fill="suitcases" seed={7} />
            <text x={W / 2} y={Y(loft + t) - 3} textAnchor="middle" fontSize={3.6} fontWeight={800} fill="#8592ad">
              MALETERO · {fmt(H - loft - t)} libres
            </text>
          </g>
        )}

        {/* módulos */}
        {closet.modules.map((m) => (
          <g key={m.id} className="clo-mod" onPointerDown={(e) => startDrag(e, m, null)} style={{ cursor: 'grab' }}>
            <ModuleGfx m={m} closet={closet} H={H} />
            {/* zona de captura transparente */}
            <rect x={m.x} y={Y(m.y + m.height)} width={Math.max(m.width, 2.6)} height={Math.max(m.height, 2.5)} fill="transparent" />
            {m.label && m.width > 24 && m.type !== 'rod' && (
              <text x={m.x + m.width / 2} y={Y(m.y + m.height) + 4} textAnchor="middle" fontSize={3} fontWeight={800} fill="#17233d" pointerEvents="none" {...HALO}>
                {m.label}
              </text>
            )}
          </g>
        ))}

        {/* marco frontal: columnas */}
        <g pointerEvents="none">
          {[
            ...(columnInsets(closet).left > 0 ? [0] : []),
            ...(columnInsets(closet).right > 0 ? [W - closet.columnWidth] : []),
          ].map((cx) => (
            <g key={cx}>
              <rect x={cx} y={0} width={closet.columnWidth} height={H} fill={closet.frameColor} fillOpacity={0.72} stroke="rgba(23,35,61,0.45)" strokeWidth={0.3} />
              <text x={cx + closet.columnWidth / 2} y={H / 2} fontSize={3} textAnchor="middle" fill="#8592ad" fontWeight={800} transform={`rotate(-90 ${cx + closet.columnWidth / 2} ${H / 2})`}>
                columna {fmt(closet.columnWidth)}
              </text>
            </g>
          ))}
        </g>

        {/* cotas generales */}
        <DimH x1={0} x2={W} y={-9} label={fmt(W)} />
        <DimV x={-9} y1={0} y2={H} label={`${fmt(H)} (techo)`} side="left" />
        {loft != null && <DimV x={-19} y1={Y(loft)} y2={H} label={`${fmt(loft)} (subtecho)`} side="left" />}
        {loft != null && <DimV x={W + 9} y1={0} y2={Y(loft + t)} label={`${fmt(H - loft - t)} maletero`} side="right" />}

        {/* selección */}
        {selGroupBox && (
          <g pointerEvents="none">
            {selGroup.map((o) => (
              <rect key={o.id} x={o.x} y={Y(o.y + o.height)} width={Math.max(o.width, 1)} height={Math.max(o.height, 1)} fill="rgba(31,124,242,0.05)" />
            ))}
            <rect x={selGroupBox.x0 - 1} y={Y(selGroupBox.y1) - 1} width={selGroupBox.width + 2} height={selGroupBox.height + 2} rx={1.5} fill="none" stroke="#1f7cf2" strokeWidth={0.6} strokeDasharray="1.2 1.6" />
            <text x={selGroupBox.x0} y={Math.max(2.6, Y(selGroupBox.y1) - 2.4)} fontSize={3} fontWeight={800} fill="#1257b8" {...HALO}>
              {sel?.productId ? 'Producto' : 'Grupo'} · {selGroup.length} piezas
            </text>
          </g>
        )}
        {sel && (
          <g>
            <rect x={sel.x} y={Y(sel.y + sel.height)} width={Math.max(sel.width, 1)} height={Math.max(sel.height, 1)} fill="rgba(31,124,242,0.08)" stroke="#1f7cf2" strokeWidth={0.6} strokeDasharray="2 1.2" pointerEvents="none" />
            {/* cotas del módulo */}
            <g>
              <DimH x1={sel.x} x2={sel.x + sel.width} y={Math.max(Y(sel.y + sel.height) - 3.5, 3)} label={fmt(sel.width)} color="#1257b8" />
              <DimV x={Math.min(sel.x + sel.width + 3.5, W - 2)} y1={Y(sel.y)} y2={Y(sel.y + sel.height)} label={fmt(sel.height)} color="#1257b8" side="right" />
              {sel.y > 0.5 && <DimV x={sel.x + Math.min(sel.width / 2, 6)} y1={Y(sel.y)} y2={H} label={`${fmt(sel.y)} al piso`} color="#17a35a" side="right" />}
              {sel.x > 0.5 && <DimH x1={0} x2={sel.x} y={Y(sel.y + sel.height / 2)} label={fmt(sel.x)} color="#17a35a" />}
              {W - (sel.x + sel.width) > 0.5 && <DimH x1={sel.x + sel.width} x2={W} y={Y(sel.y + sel.height / 2)} label={fmt(W - sel.x - sel.width)} color="#17a35a" />}
              {loft != null && sel.y + sel.height < top - 0.5 && <DimV x={sel.x + sel.width - Math.min(sel.width / 2, 6)} y1={Y(top)} y2={Y(sel.y + sel.height)} label={`${fmt(top - sel.y - sel.height)} al maletero`} color="#17a35a" side="left" />}
            </g>
            {handlesFor(sel).map((hd) => {
              const cx = sel.x + (hd.ex === -1 ? 0 : hd.ex === 1 ? sel.width : sel.width / 2)
              const cy = sel.y + (hd.ey === -1 ? 0 : hd.ey === 1 ? sel.height : sel.height / 2)
              return (
                <rect
                  key={hd.id}
                  x={cx - hs / 2}
                  y={Y(cy) - hs / 2}
                  width={hs}
                  height={hs}
                  rx={0.6}
                  fill="#ffffff"
                  stroke="#1f7cf2"
                  strokeWidth={0.5}
                  style={{ cursor: CURSORS[hd.id] }}
                  onPointerDown={(e) => startDrag(e, sel, hd)}
                />
              )
            })}
            <title>{moduleName(sel)}</title>
          </g>
        )}
        {/* eje de ayuda para el anclaje */}
        {loft != null && <line x1={-3} x2={W + 3} y1={Y(loft)} y2={Y(loft)} stroke="#ffc233" strokeWidth={0.3} strokeDasharray="2 1.5" pointerEvents="none" />}
      </svg>
      <div className="clo-zoombar panel">
        <button className="icon-btn" title="Acercar" onClick={() => setZoom((z) => Math.min(4, z * 1.25))}>
          +
        </button>
        <button className="icon-btn" title="Alejar" onClick={() => setZoom((z) => Math.max(0.7, z / 1.25))}>
          −
        </button>
        <button className="btn btn-sm" onClick={fit} title="Encajar en pantalla">
          Encajar
        </button>
      </div>
      <div className="clo-viewtag">Elevación frontal · arrastra para mover, asas para cambiar tamaño (Alt = sin imán)</div>
    </div>
  )
}
