import { AlertTriangle, BedDouble, Compass, Copy, ExternalLink, Footprints, Lightbulb, Lock, LockOpen, RotateCcw, RotateCw, Trash2 } from 'lucide-react'
import { useMemo } from 'react'
import { getCatalogItem } from '../catalog'
import { detectRooms } from '../core/geometry/rooms'
import { wallFaces } from '../core/geometry/wallFaces'
import type { FloorMaterialId, Opening, PlacedItem, Room, Wall } from '../core/types'
import { formatArea, formatDims, formatLength, formatMeters } from '../core/format'
import { cardinalOf } from '../core/orientation'
import { add, areLightsOn, mul, wallDir, wallLength } from '../core/units'
import { KIND_LABELS } from '../models/kindMeta'
import { useProject } from '../store/useProject'
import { useUnits } from '../store/useSettings'
import { useUI } from '../store/useUI'
import { ColorField, NumField, PAINTS } from './fields'
import StoreBadge from './StoreBadge'
import { CELL_CYCLE, CELL_LABEL, cubeCounts, cubeSpan, parseCells, serializeCells } from '../models/cubeGrid'
import type { CellFill } from '../models/cubeGrid'

/** Tipos de mueble cuyo modelo admite `params.noLegs` (montaje flotante en la pared). */
const LEGS_TOGGLE = new Set<PlacedItem['kind']>(['tvStand', 'nightstand'])

const FLOORS: { id: FloorMaterialId; label: string }[] = [
  { id: 'marble', label: 'Mármol / porcelanato' },
  { id: 'wood', label: 'Madera' },
  { id: 'tile', label: 'Cerámica' },
  { id: 'concrete', label: 'Cemento pulido' },
  { id: 'carpet', label: 'Alfombra' },
  { id: 'vinyl', label: 'Vinil' },
]

export default function Inspector() {
  const sel = useUI((s) => s.selection)
  const house = useProject((s) => s.project.house)
  const rooms = useMemo(() => detectRooms(house.walls), [house.walls])

  let body: React.ReactNode
  if (sel?.type === 'item') {
    const it = house.items.find((x) => x.id === sel.id)
    body = it ? <ItemProps key={it.id} item={it} /> : null
  } else if (sel?.type === 'wall') {
    const w = house.walls.find((x) => x.id === sel.id)
    body = w ? <WallProps key={w.id} wall={w} rooms={rooms} openings={house.openings.filter((o) => o.wallId === w.id)} /> : null
  } else if (sel?.type === 'opening') {
    const o = house.openings.find((x) => x.id === sel.id)
    const w = o && house.walls.find((x) => x.id === o.wallId)
    body = o && w ? <OpeningProps key={o.id} opening={o} wall={w} /> : null
  } else if (sel?.type === 'room') {
    const r = rooms.find((x) => x.id === sel.id)
    body = r ? <RoomProps key={r.id} room={r} /> : null
  }

  return <div className="panel inspector scroll">{body ?? <HouseProps rooms={rooms} />}</div>
}

/* ----------------------------------------------- estantería de cubos (KALLAX) */
const CELL_ICON: Record<CellFill, string> = { '.': '', p: '🚪', v: '🪟', g: '☰', c: '▣' }

/** Contenido de cada hueco (toca para cambiar) y, si es modular, columnas y filas con medidas reales. */
function CubeEditor({ item, up }: { item: PlacedItem; up: (patch: Partial<PlacedItem>) => void }) {
  const params = item.params ?? {}
  const legH = typeof params.legH === 'number' ? params.legH : 0
  const { cols, rows } = cubeCounts(params, item.width, item.height - legH)
  const grid = parseCells(params.cells, cols, rows)
  const modular = params.modular === true

  const save = (g: CellFill[][], c = cols, r = rows) => {
    const patch: Partial<PlacedItem> = { params: { ...params, cols: c, rows: r, cells: serializeCells(g) } }
    if (c !== cols || r !== rows) {
      patch.width = cubeSpan(c)
      patch.height = cubeSpan(r) + legH
    }
    up(patch)
  }
  const cycle = (r: number, c: number) => {
    const g = grid.map((row) => [...row])
    g[r][c] = CELL_CYCLE[(CELL_CYCLE.indexOf(g[r][c]) + 1) % CELL_CYCLE.length]
    save(g)
  }
  const resize = (c: number, r: number) => {
    if (c < 1 || r < 1 || c > 6 || r > 6) return
    save(parseCells(serializeCells(grid.map((row) => row.slice(0, c)).slice(0, r)), c, r), c, r)
  }

  return (
    <>
      <div className="panel-title">Módulos</div>
      {modular && (
        <div className="grid-2">
          <div className="cube-step">
            <span className="label">Columnas</span>
            <button className="btn btn-sm" onClick={() => resize(cols - 1, rows)} disabled={cols <= 1}>−</button>
            <b>{cols}</b>
            <button className="btn btn-sm" onClick={() => resize(cols + 1, rows)} disabled={cols >= 6}>+</button>
          </div>
          <div className="cube-step">
            <span className="label">Filas</span>
            <button className="btn btn-sm" onClick={() => resize(cols, rows - 1)} disabled={rows <= 1}>−</button>
            <b>{rows}</b>
            <button className="btn btn-sm" onClick={() => resize(cols, rows + 1)} disabled={rows >= 6}>+</button>
          </div>
        </div>
      )}
      <div className="cube-grid" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
        {grid.map((row, r) =>
          row.map((fill, c) => (
            <button key={`${r}-${c}`} className={`cube-cell is-${fill === '.' ? 'open' : fill}`} title={`${CELL_LABEL[fill]} · toca para cambiar`} onClick={() => cycle(r, c)}>
              {CELL_ICON[fill]}
            </button>
          )),
        )}
      </div>
      <p className="hint">Toca un hueco: abierto → puerta → vidrio → gavetas → caja.{modular ? ' Las medidas siguen las de la serie KALLAX.' : ''}</p>
    </>
  )
}

/* ---------------------------------------------------------------- objeto */
function ItemProps({ item }: { item: PlacedItem }) {
  const { updateItem, removeItem, duplicateItem } = useProject.getState()
  const env = useProject((s) => s.project.environment)
  const colliding = useUI((s) => s.collisions.includes(item.id))
  const up = (patch: Partial<PlacedItem>) => updateItem(item.id, patch)
  const cat = item.catalogId ? getCatalogItem(item.catalogId) : undefined
  const lightOn = item.lightOn ?? areLightsOn(env)
  const units = useUnits()

  return (
    <div className="insp">
      <div className="insp-head">
        <span className="row" style={{ gap: 5 }}>
          <span className="badge">{KIND_LABELS[item.kind] ?? item.kind}</span>
          {cat && <StoreBadge item={cat} />}
        </span>
        {colliding && (
          <span className="badge badge-danger">
            <AlertTriangle size={12} style={{ marginRight: 4 }} /> No cabe aquí
          </span>
        )}
      </div>
      <input className="field insp-name" value={item.name} onChange={(e) => up({ name: e.target.value })} aria-label="Nombre" />

      <div className="panel-title">Medidas reales</div>
      <div className="grid-3">
        <NumField label="Ancho" value={item.width} min={1} max={1000} onCommit={(n) => up({ width: n })} />
        <NumField label="Fondo" value={item.depth} min={1} max={1000} onCommit={(n) => up({ depth: n })} />
        <NumField label="Alto" value={item.height} min={0.5} max={400} onCommit={(n) => up({ height: n })} />
      </div>
      {cat && (cat.width !== item.width || cat.depth !== item.depth || cat.height !== item.height) && (
        <button className="btn btn-sm btn-ghost" onClick={() => up({ width: cat.width, depth: cat.depth, height: cat.height })}>
          <RotateCcw size={13} /> Volver a medidas del catálogo
        </button>
      )}

      <div className="panel-title">Posición</div>
      <div className="grid-3">
        <NumField label="X" value={item.x} onCommit={(n) => up({ x: n })} />
        <NumField label="Y" value={item.y} onCommit={(n) => up({ y: n })} />
        <NumField label="Elevación" value={item.elevation} min={0} max={400} onCommit={(n) => up({ elevation: n })} />
      </div>
      <div className="row">
        <NumField label="Giro" unit="°" value={item.rotation} min={-360} max={360} step={15} onCommit={(n) => up({ rotation: ((n % 360) + 360) % 360 })} />
        <button className="icon-btn insp-rot" title="Girar −90°" onClick={() => up({ rotation: (item.rotation + 270) % 360 })}>
          <RotateCcw size={17} />
        </button>
        <button className="icon-btn insp-rot" title="Girar +90° (R)" onClick={() => up({ rotation: (item.rotation + 90) % 360 })}>
          <RotateCw size={17} />
        </button>
      </div>

      <div className="panel-title">Aspecto</div>
      <div className="grid-2">
        <ColorField label="Color" value={item.color} onChange={(c) => up({ color: c })} />
        <ColorField label="Detalle" value={item.accent ?? item.color} onChange={(c) => up({ accent: c })} />
      </div>

      {item.emitsLight && (
        <button className={`btn ${lightOn ? 'btn-primary' : ''}`} onClick={() => up({ lightOn: !lightOn })}>
          <Lightbulb size={15} /> {lightOn ? 'Encendida' : 'Apagada'}
        </button>
      )}

      {LEGS_TOGGLE.has(item.kind) && (
        <button
          className={`btn ${item.params?.noLegs === true ? 'btn-primary' : ''}`}
          onClick={() => up({ params: { ...item.params, noLegs: item.params?.noLegs !== true } })}
          title="Ocúltalas si el mueble va flotante, colgado de la pared; el cuerpo ocupa todo el alto"
        >
          <Footprints size={15} /> {item.params?.noLegs === true ? 'Mostrar patas' : 'Ocultar patas'}
        </button>
      )}

      {item.params?.style === 'cube' && <CubeEditor item={item} up={up} />}

      {item.params?.style === 'lack' && (
        <button
          className="btn"
          onClick={() =>
            up({ width: item.height, height: item.width, params: { ...item.params, horizontal: item.params?.horizontal !== true } })
          }
          title="Se puede montar en vertical o en horizontal"
        >
          <RotateCw size={15} /> {item.params.horizontal === true ? 'Montada en horizontal · pasar a vertical' : 'Montada en vertical · pasar a horizontal'}
        </button>
      )}

      {item.params?.style === 'glassSliding' && (
        <div className="segmented insp-slide" role="radiogroup" aria-label="Láminas de cristal">
          {([[-1, 'Abrir izq.'], [0, 'Cerrado'], [1, 'Abrir der.']] as const).map(([v, label]) => (
            <button key={v} role="radio" aria-checked={(item.params?.slide ?? 0) === v} className={(item.params?.slide ?? 0) === v ? 'active' : ''} onClick={() => up({ params: { ...item.params, slide: v } })}>
              {label}
            </button>
          ))}
        </div>
      )}
      {typeof item.params?.openDepth === 'number' && (
        <button
          className={`btn ${item.params.open === true ? 'btn-primary' : ''}`}
          onClick={() => up({ params: { ...item.params, open: item.params?.open !== true } })}
          title={`Abierto ocupa ${formatLength(item.params.openDepth, units)} de fondo`}
        >
          <BedDouble size={15} /> {item.params.open === true ? `Abierto como cama · ${formatLength(item.params.openDepth, units)}` : 'Cerrado · abrir como cama'}
        </button>
      )}

      {cat && (cat.approx || cat.needsReview || cat.note) && (
        <ul className="ai-notes insp-cat-notes">
          {cat.approx && <li>Medidas aproximadas: confirma con la tienda</li>}
          {cat.needsReview && <li>Modelo 3D aproximado: no hay uno igual</li>}
          {cat.note && <li>{cat.note}</li>}
        </ul>
      )}

      {cat?.url && (
        <a className="btn btn-sm" href={cat.url} target="_blank" rel="noreferrer">
          <ExternalLink size={13} /> Ver producto{cat.price ? ` · $${cat.price}` : ''}
        </a>
      )}

      <div className="insp-actions">
        <button className="btn btn-sm" onClick={() => up({ locked: !item.locked })} title="Bloquear para no moverlo por accidente">
          {item.locked ? <Lock size={13} /> : <LockOpen size={13} />} {item.locked ? 'Bloqueado' : 'Bloquear'}
        </button>
        <button
          className="btn btn-sm"
          onClick={() => {
            const id = duplicateItem(item.id)
            if (id) useUI.getState().select({ type: 'item', id })
          }}
        >
          <Copy size={13} /> Duplicar
        </button>
        <button
          className="btn btn-sm btn-danger"
          onClick={() => {
            removeItem(item.id)
            useUI.getState().select(null)
          }}
        >
          <Trash2 size={13} /> Quitar
        </button>
      </div>
    </div>
  )
}

/* ----------------------------------------------------------------- pared */
function WallProps({ wall, rooms, openings }: { wall: Wall; rooms: Room[]; openings: Opening[] }) {
  const units = useUnits()
  const { updateWall, removeWall } = useProject.getState()
  const houseColor = useProject((s) => s.project.house.wallColor)
  const roomSettings = useProject((s) => s.project.house.roomSettings)
  const northDeg = useProject((s) => s.project.environment.northDeg) || 0
  const L = wallLength(wall)
  // Una pared compartida tiene un nombre por habitación: "Pared este de Sala", "Pared oeste de Dormitorio".
  const sides = [
    ...new Set(
      wallFaces(rooms, [wall])
        .filter((f) => f.wallIds.length > 0)
        .map((f) => {
          const i = rooms.findIndex((r) => r.id === f.roomId)
          const room = roomSettings[f.roomId]?.name?.trim() || (rooms.length > 1 ? `Habitación ${i + 1}` : '')
          return `Pared ${cardinalOf(f.outward, northDeg).name}${room ? ` de ${room}` : ''}`
        }),
    ),
  ]
  return (
    <div className="insp">
      <div className="insp-head">
        <span className="badge">Pared</span>
        <span className="muted">{units === 'metric' ? formatMeters(L, units) : formatLength(L, units, { frac: 4 })}</span>
      </div>
      {sides.length > 0 && (
        <div className="insp-sides">
          <Compass size={15} />
          <span>{sides.join(' · ')}</span>
        </div>
      )}
      <div className="grid-3">
        <NumField label="Largo" value={L} min={5} max={5000} onCommit={(n) => updateWall(wall.id, { b: add(wall.a, mul(wallDir(wall), n)) })} />
        <NumField label="Grosor" value={wall.thickness} min={2} max={60} onCommit={(n) => updateWall(wall.id, { thickness: n })} />
        <NumField label="Alto" value={wall.height} min={20} max={600} onCommit={(n) => updateWall(wall.id, { height: n })} />
      </div>
      <p className="hint">El largo se mide por el eje de la pared. Al cambiarlo se mueve el segundo extremo.</p>
      <div className="panel-title">Pintura</div>
      <Swatches value={wall.color ?? houseColor} onPick={(c) => updateWall(wall.id, { color: c })} />
      {openings.length > 0 && (
        <>
          <div className="panel-title">Puertas y ventanas</div>
          {openings.map((o) => (
            <button key={o.id} className="btn btn-sm insp-listbtn" onClick={() => useUI.getState().select({ type: 'opening', id: o.id })}>
              {o.type === 'door' ? '🚪 Puerta' : '🪟 Ventana'} · {formatDims([o.width, o.height], units)}
            </button>
          ))}
        </>
      )}
      <div className="insp-actions">
        <button
          className="btn btn-sm btn-danger"
          onClick={() => {
            removeWall(wall.id)
            useUI.getState().select(null)
          }}
        >
          <Trash2 size={13} /> Eliminar pared
        </button>
      </div>
    </div>
  )
}

/* ----------------------------------------------------------------- hueco */
function OpeningProps({ opening: o, wall }: { opening: Opening; wall: Wall }) {
  const { updateOpening, removeOpening } = useProject.getState()
  const up = (patch: Partial<Opening>) => updateOpening(o.id, patch)
  const L = wallLength(wall)
  const left = o.offset - o.width / 2
  return (
    <div className="insp">
      <div className="insp-head">
        <span className="badge">{o.type === 'door' ? 'Puerta' : 'Ventana'}</span>
      </div>
      <div className="grid-3">
        <NumField label="Ancho" value={o.width} min={20} max={Math.max(20, L - 4)} onCommit={(n) => up({ width: n })} />
        <NumField label="Alto" value={o.height} min={20} max={wall.height - o.sill} onCommit={(n) => up({ height: n })} />
        <NumField label="Antepecho" value={o.sill} min={0} max={wall.height - 20} onCommit={(n) => up({ sill: n })} />
      </div>
      <div className="grid-2">
        <NumField label="Desde el inicio" value={left} min={0} max={L - o.width} onCommit={(n) => up({ offset: n + o.width / 2 })} />
        <NumField label="Hasta el final" value={L - left - o.width} min={0} max={L - o.width} onCommit={(n) => up({ offset: L - n - o.width / 2 })} />
      </div>
      <label>
        <span className="label">Tipo</span>
        <select className="field" value={o.style ?? (o.type === 'door' ? 'hinged' : 'sliding')} onChange={(e) => up({ style: e.target.value as Opening['style'] })}>
          <option value="hinged">Abatible</option>
          <option value="sliding">Corrediza</option>
          <option value="fixed">Fija</option>
          <option value="open">Sólo vano (sin hoja)</option>
        </select>
      </label>
      {o.type === 'door' && (
        <div className="row">
          <button className="btn btn-sm" onClick={() => up({ flip: !o.flip })}>
            Abre al otro lado
          </button>
          <button className="btn btn-sm" onClick={() => up({ hingeLeft: !o.hingeLeft })}>
            Cambiar bisagra
          </button>
        </div>
      )}
      <ColorField label="Color del marco" value={o.color ?? '#f4f4f2'} onChange={(c) => up({ color: c })} />
      <div className="insp-actions">
        <button
          className="btn btn-sm btn-danger"
          onClick={() => {
            removeOpening(o.id)
            useUI.getState().select(null)
          }}
        >
          <Trash2 size={13} /> Eliminar
        </button>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------ habitación */
function RoomProps({ room }: { room: Room }) {
  const units = useUnits()
  const settings = useProject((s) => s.project.house.roomSettings[room.id])
  const defFloor = useProject((s) => s.project.house.defaultFloor)
  const up = (patch: Partial<NonNullable<typeof settings>>) =>
    useProject.getState().mutate((p) => {
      p.house.roomSettings[room.id] = { ...p.house.roomSettings[room.id], ...patch }
    })
  return (
    <div className="insp">
      <div className="insp-head">
        <span className="badge">Habitación</span>
        <span className="muted">{formatArea(room.area, units)}</span>
      </div>
      <input className="field insp-name" placeholder="Nombre (Sala, Dormitorio…)" value={settings?.name ?? ''} onChange={(e) => up({ name: e.target.value })} />
      <div className="row" style={{ flexWrap: 'wrap' }}>
        {['Sala', 'Cocina', 'Dormitorio', 'Baño', 'Comedor', 'Oficina', 'Lavandería', 'Pasillo'].map((n) => (
          <button key={n} className="chip" onClick={() => up({ name: n })}>
            {n}
          </button>
        ))}
      </div>
      <label>
        <span className="label">Piso</span>
        <select className="field" value={settings?.floor ?? defFloor} onChange={(e) => up({ floor: e.target.value as FloorMaterialId })}>
          {FLOORS.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span className="label">Paredes</span>
        <select className="field" value={settings?.wallFinish ?? 'paint'} onChange={(e) => up({ wallFinish: e.target.value === 'bathTile' ? 'bathTile' : undefined })}>
          <option value="paint">Pintura</option>
          <option value="bathTile">Azulejo beige con cenefa (hasta 180 cm)</option>
        </select>
      </label>
    </div>
  )
}

/* ------------------------------------------------------------------ casa */
function HouseProps({ rooms }: { rooms: Room[] }) {
  const units = useUnits()
  const house = useProject((s) => s.project.house)
  const env = useProject((s) => s.project.environment)
  const setEnv = useProject((s) => s.setEnvironment)
  const collisions = useUI((s) => s.collisions)
  const mutate = useProject.getState().mutate
  const total = rooms.reduce((a, r) => a + r.area, 0)

  return (
    <div className="insp">
      <div className="insp-head">
        <h3>Tu casa</h3>
      </div>
      <div className="insp-stats">
        <div>
          <strong>{rooms.length}</strong>
          <span>habitaciones</span>
        </div>
        <div>
          <strong>{units === 'metric' ? total.toFixed(1) : Math.round(total * 10.7639104)}</strong>
          <span>{units === 'metric' ? 'm²' : 'ft²'} útiles</span>
        </div>
        <div>
          <strong>{house.items.length}</strong>
          <span>objetos</span>
        </div>
      </div>
      {collisions.length > 0 && (
        <div className="insp-warn">
          <AlertTriangle size={15} />
          <span>
            {collisions.length === 1 ? '1 objeto no cabe' : `${collisions.length} objetos no caben`} donde está (marcado en rojo).
          </span>
        </div>
      )}
      {rooms.length > 0 && (
        <>
          <div className="panel-title">Habitaciones</div>
          {rooms.map((r) => (
            <button key={r.id} className="btn btn-sm insp-listbtn" onClick={() => useUI.getState().select({ type: 'room', id: r.id })}>
              <span>{house.roomSettings[r.id]?.name ?? 'Sin nombre'}</span>
              <span className="muted">{formatArea(r.area, units)}</span>
            </button>
          ))}
        </>
      )}

      <div className="panel-title">Paredes nuevas</div>
      <div className="grid-2">
        <NumField label="Alto" value={house.wallHeight} min={20} max={600} onCommit={(n) => mutate((p) => void (p.house.wallHeight = n))} />
        <NumField label="Grosor" value={house.wallThickness} min={2} max={60} onCommit={(n) => mutate((p) => void (p.house.wallThickness = n))} />
      </div>
      <button
        className="btn btn-sm"
        onClick={() =>
          mutate((p) => {
            for (const w of p.house.walls) w.height = p.house.wallHeight
          })
        }
      >
        Aplicar el alto a todas las paredes
      </button>

      <div className="panel-title">Pintura general</div>
      <Swatches
        value={house.wallColor}
        onPick={(c) =>
          mutate((p) => {
            p.house.wallColor = c
            for (const w of p.house.walls) delete w.color
          })
        }
      />

      <label>
        <span className="label">Piso por defecto</span>
        <select className="field" value={house.defaultFloor} onChange={(e) => mutate((p) => void (p.house.defaultFloor = e.target.value as FloorMaterialId))}>
          {FLOORS.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </select>
      </label>

      <div className="panel-title">Orientación (para el sol)</div>
      <div className="row">
        <span className="insp-compass" style={{ transform: `rotate(${env.northDeg}deg)` }} aria-hidden>
          <Compass size={26} />
        </span>
        <input
          type="range"
          min={0}
          max={345}
          step={15}
          value={env.northDeg}
          style={{ flex: 1 }}
          aria-label="Dirección del norte"
          onChange={(e) => setEnv({ northDeg: Number(e.target.value) })}
        />
        <span className="muted" style={{ width: 38, textAlign: 'right' }}>
          {env.northDeg}°
        </span>
      </div>
      <p className="hint">Gira hasta que la flecha apunte hacia donde queda el norte en tu plano. Así el sol entra por las ventanas correctas.</p>

      <p className="hint insp-tip">
        💡 Selecciona una pared, puerta, ventana, habitación u objeto para editar sus medidas aquí.
      </p>
    </div>
  )
}

function Swatches({ value, onPick }: { value: string; onPick: (c: string) => void }) {
  return (
    <div className="swatches">
      {PAINTS.map((c) => (
        <button key={c} className={`swatch ${value.toLowerCase() === c ? 'active' : ''}`} style={{ background: c }} title={c} aria-label={`Color ${c}`} onClick={() => onPick(c)} />
      ))}
      <label className="swatch swatch-custom" title="Otro color">
        <input type="color" value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#ffffff'} onChange={(e) => onPick(e.target.value)} />
      </label>
    </div>
  )
}
