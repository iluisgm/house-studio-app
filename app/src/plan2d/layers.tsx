import { memo } from 'react'
import type { CSSProperties, MouseEvent, PointerEvent } from 'react'
import type { Opening, PlacedItem, Room, RoomSettings, Vec2, Wall } from '../core/types'
import { add, mul, norm, pointOnWall, rad2deg, wallAngle } from '../core/units'
import { formatArea } from '../core/format'
import { openFrontExtension } from '../core/geometry/collision'
import { useUnits } from '../store/useSettings'

const pts = (poly: Vec2[]) => poly.map((p) => `${p.x},${p.y}`).join(' ')

/* ============================================================== HABITACIONES */

const hashStr = (s: string) => {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return Math.abs(h)
}

export const RoomsFill = memo(function RoomsFill({
  rooms,
  roomSettings,
  selectedId,
}: {
  rooms: Room[]
  roomSettings: Record<string, RoomSettings>
  selectedId: string | null
}) {
  return (
    <g>
      {rooms.map((r) => {
        const fc = roomSettings[r.id]?.floorColor
        return (
          <polygon
            key={r.id}
            points={pts(r.polygon)}
            className={`p2d-room p2d-room-${hashStr(r.id) % 6}${selectedId === r.id ? ' is-selected' : ''}`}
            style={fc ? ({ fill: `color-mix(in srgb, ${fc} 24%, var(--surface))` } as CSSProperties) : undefined}
          />
        )
      })}
    </g>
  )
})

export const RoomLabels = memo(function RoomLabels({
  rooms,
  roomSettings,
  u,
}: {
  rooms: Room[]
  roomSettings: Record<string, RoomSettings>
  u: number
}) {
  const fs = 12.5 * u
  const units = useUnits()
  return (
    <g className="p2d-room-labels">
      {rooms.map((r) => (
        <g key={r.id} transform={`translate(${r.centroid.x} ${r.centroid.y})`}>
          <text className="p2d-room-name" fontSize={fs} y={-fs * 0.2} strokeWidth={3.5 * u}>
            {roomSettings[r.id]?.name ?? 'Habitación'}
          </text>
          <text className="p2d-room-area" fontSize={fs * 0.88} y={fs * 1.05} strokeWidth={3 * u}>
            {formatArea(r.area, units)}
          </text>
        </g>
      ))}
    </g>
  )
})

/* ================================================================== PAREDES */

export const WallsLayer = memo(function WallsLayer({
  walls,
  openings,
  polys,
  maskId,
}: {
  walls: Wall[]
  openings: Opening[]
  polys: Map<string, Vec2[]>
  maskId: string
}) {
  const byId = new Map(walls.map((w) => [w.id, w]))
  const R = 1e5
  return (
    <g>
      <defs>
        <mask id={maskId} maskUnits="userSpaceOnUse" x={-R} y={-R} width={2 * R} height={2 * R}>
          <rect x={-R} y={-R} width={2 * R} height={2 * R} fill="#fff" />
          {openings.map((o) => {
            const w = byId.get(o.wallId)
            if (!w) return null
            const c = pointOnWall(w, o.offset)
            return (
              <rect
                key={o.id}
                transform={`translate(${c.x} ${c.y}) rotate(${wallAngle(w)})`}
                x={-o.width / 2}
                y={-w.thickness / 2 - 1}
                width={o.width}
                height={w.thickness + 2}
                fill="#000"
              />
            )
          })}
        </mask>
      </defs>
      <g mask={`url(#${maskId})`}>
        {walls.map((w) => {
          const poly = polys.get(w.id)
          return poly ? <polygon key={w.id} points={pts(poly)} className="p2d-wall" /> : null
        })}
      </g>
    </g>
  )
})

/* =================================================================== HUECOS */

export function OpeningGlyph({
  o,
  wall,
  ghost,
  invalid,
}: {
  o: Pick<Opening, 'offset' | 'width' | 'type' | 'style' | 'flip' | 'hingeLeft'>
  wall: Wall
  ghost?: boolean
  invalid?: boolean
}) {
  const c = pointOnWall(wall, o.offset)
  const w = o.width
  const t = wall.thickness
  const hh = t / 2
  const cls = `p2d-opening${ghost ? ' is-ghost' : ''}${invalid ? ' is-invalid' : ''}`
  const tf = `translate(${c.x} ${c.y}) rotate(${wallAngle(wall)})`
  const jambs = (
    <>
      <line className="p2d-line" x1={-w / 2} x2={-w / 2} y1={-hh} y2={hh} />
      <line className="p2d-line" x1={w / 2} x2={w / 2} y1={-hh} y2={hh} />
    </>
  )
  if (o.type === 'window') {
    const sliding = (o.style ?? 'sliding') === 'sliding'
    return (
      <g className={cls} transform={tf}>
        <rect className="p2d-glass" x={-w / 2} y={-hh} width={w} height={t} />
        {jambs}
        <line className="p2d-line" x1={-w / 2} x2={w / 2} y1={-t / 6} y2={-t / 6} />
        <line className="p2d-line" x1={-w / 2} x2={w / 2} y1={t / 6} y2={t / 6} />
        {sliding && <line className="p2d-line" x1={0} x2={0} y1={-hh} y2={hh} />}
      </g>
    )
  }
  const style = o.style ?? 'hinged'
  if (style === 'sliding') {
    return (
      <g className={cls} transform={tf}>
        {jambs}
        <line className="p2d-line p2d-line-thick" x1={-w / 2} x2={w * 0.08} y1={-t / 5} y2={-t / 5} />
        <line className="p2d-line p2d-line-thick" x1={-w * 0.08} x2={w / 2} y1={t / 5} y2={t / 5} />
      </g>
    )
  }
  if (style === 'open' || style === 'fixed') {
    return (
      <g className={cls} transform={tf}>
        {jambs}
        <line className="p2d-line p2d-dash" x1={-w / 2} x2={w / 2} y1={0} y2={0} />
      </g>
    )
  }
  const s = o.flip ? -1 : 1
  const hx = (o.hingeLeft ? -1 : 1) * (w / 2)
  const sweep = -hx * s > 0 ? 1 : 0
  return (
    <g className={cls} transform={tf}>
      {jambs}
      <line className="p2d-door-leaf" x1={hx} x2={hx} y1={0} y2={s * w} strokeWidth={3} />
      <path className="p2d-door-arc" d={`M${-hx} 0A${w} ${w} 0 0 ${sweep} ${hx} ${s * w}`} />
    </g>
  )
}

export const OpeningsLayer = memo(function OpeningsLayer({ openings, walls }: { openings: Opening[]; walls: Wall[] }) {
  const byId = new Map(walls.map((w) => [w.id, w]))
  return (
    <g>
      {openings.map((o) => {
        const w = byId.get(o.wallId)
        return w ? <OpeningGlyph key={o.id} o={o} wall={w} /> : null
      })}
    </g>
  )
})

/* ================================================================== OBJETOS */

const NAME_CHAR_W = 0.56

export const ItemShape = memo(function ItemShape({
  item,
  hit,
  ghost,
  u,
}: {
  item: Pick<PlacedItem, 'x' | 'y' | 'width' | 'depth' | 'rotation' | 'color' | 'name' | 'mount' | 'kind'> & { params?: PlacedItem['params'] }
  hit?: boolean
  ghost?: boolean
  u: number
}) {
  const { width: w, depth: d } = item
  const ext = openFrontExtension(item)
  const a = Math.min(12, Math.max(3, Math.min(w, d) * 0.14))
  const showArrow = Math.min(w, d) * (1 / u) > 18
  const rad = (item.rotation * Math.PI) / 180
  const bw = Math.abs(w * Math.cos(rad)) + Math.abs(d * Math.sin(rad))
  const chars = Math.max(1, item.name.length)
  let fs = 11 * u
  if (chars * NAME_CHAR_W * fs > bw * 0.94) fs = (bw * 0.94) / (chars * NAME_CHAR_W)
  const showName = fs / u >= 6.5 && !ghost
  const cls = `p2d-item${hit ? ' is-hit' : ''}${ghost ? ' is-ghost' : ''}${item.kind === 'rug' ? ' is-rug' : ''}`
  return (
    <>
      <g className={cls} data-mount={item.mount} transform={`translate(${item.x} ${item.y}) rotate(${item.rotation})`} style={{ '--c': item.color } as CSSProperties}>
        {ext > 0 && <rect className="p2d-item-open" x={-w / 2 + 4} y={d / 2} width={w - 8} height={ext} />}
        <rect className="p2d-item-body" x={-w / 2} y={-d / 2} width={w} height={d} rx={Math.min(3, w / 8, d / 8)} />
        <line className="p2d-item-front" x1={-w / 2 + 1} x2={w / 2 - 1} y1={d / 2} y2={d / 2} />
        {showArrow && <path className="p2d-item-arrow" d={`M${-a} ${d / 2 - 2.6 * a}L${a} ${d / 2 - 2.6 * a}L0 ${d / 2 - 0.9 * a}Z`} />}
      </g>
      {showName && (
        <text className="p2d-item-name" x={item.x} y={item.y} fontSize={fs} strokeWidth={3 * u}>
          {item.name}
        </text>
      )}
    </>
  )
})

export const ItemsLayer = memo(function ItemsLayer({ items, collisions, u }: { items: PlacedItem[]; collisions: string[]; u: number }) {
  const hits = new Set(collisions)
  return (
    <g>
      {items.map((it) => (
        <ItemShape key={it.id} item={it} hit={hits.has(it.id)} u={u} />
      ))}
    </g>
  )
})

/* ==================================================================== COTAS */

export function Dim({
  a,
  b,
  off,
  label,
  u,
  gap = 0,
  accent,
  hitProps,
  wide,
}: {
  a: Vec2
  b: Vec2
  /** Desplazamiento (cm) de la línea de cota respecto a a-b. */
  off: Vec2
  label: string
  u: number
  gap?: number
  accent?: boolean
  hitProps?: {
    onDoubleClick?: (e: MouseEvent) => void
    onPointerDown?: (e: PointerEvent) => void
    title?: string
  }
  wide?: boolean
}) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const L = Math.hypot(dx, dy)
  if (L < 0.01) return null
  const dir = { x: dx / L, y: dy / L }
  const perp = { x: -dir.y, y: dir.x }
  const has = Math.hypot(off.x, off.y) > 0.01
  const od = has ? norm(off) : perp
  const A = add(a, off)
  const B = add(b, off)
  const mid = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 }
  let ang = rad2deg(Math.atan2(dy, dx))
  if (ang > 90 || ang <= -90) ang += 180
  const tk = 4 * u
  const fs = 11 * u
  const tw = label.length * 6.4 * u + 8 * u
  const cls = `p2d-dim${accent ? ' is-accent' : ''}`
  return (
    <g className={cls}>
      {has && (
        <>
          <line className="p2d-dim-ext" x1={a.x + od.x * gap} y1={a.y + od.y * gap} x2={A.x + od.x * 3 * u} y2={A.y + od.y * 3 * u} />
          <line className="p2d-dim-ext" x1={b.x + od.x * gap} y1={b.y + od.y * gap} x2={B.x + od.x * 3 * u} y2={B.y + od.y * 3 * u} />
        </>
      )}
      <line className="p2d-dim-line" x1={A.x} y1={A.y} x2={B.x} y2={B.y} />
      <line className="p2d-dim-line" x1={A.x - perp.x * tk} y1={A.y - perp.y * tk} x2={A.x + perp.x * tk} y2={A.y + perp.y * tk} />
      <line className="p2d-dim-line" x1={B.x - perp.x * tk} y1={B.y - perp.y * tk} x2={B.x + perp.x * tk} y2={B.y + perp.y * tk} />
      <g transform={`translate(${mid.x} ${mid.y}) rotate(${ang})`} {...(hitProps ?? {})} className={hitProps ? 'p2d-dim-hit' : undefined}>
        {hitProps && <rect x={-(wide ? tw : tw) / 2} y={-9 * u} width={tw} height={18 * u} fill="transparent" />}
        <text className="p2d-dim-text" fontSize={fs} strokeWidth={4 * u}>
          {label}
        </text>
      </g>
    </g>
  )
}

/** Marca de punto de ajuste. */
export function SnapMarker({ p, kind, u }: { p: Vec2; kind: string; u: number }) {
  const r = 5 * u
  if (kind === 'end') return <rect className="p2d-snap is-end" x={p.x - r} y={p.y - r} width={2 * r} height={2 * r} />
  if (kind === 'wall') return <path className="p2d-snap is-wall" d={`M${p.x - r} ${p.y}L${p.x} ${p.y - r}L${p.x + r} ${p.y}L${p.x} ${p.y + r}Z`} />
  return <circle className="p2d-snap" cx={p.x} cy={p.y} r={kind === 'free' ? 3 * u : 4 * u} />
}

export function wallMid(w: Wall): Vec2 {
  return mul(add(w.a, w.b), 0.5)
}
