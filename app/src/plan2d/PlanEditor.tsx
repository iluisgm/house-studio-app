import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { PointerEvent as RPointerEvent } from 'react'
import './plan2d.css'
import { getCatalogItem } from '../catalog'
import { formatLength, parseLength } from '../core/format'
import { getUnits, useUnits } from '../store/useSettings'
import { detectRooms } from '../core/geometry/rooms'
import { findCollisions } from '../core/geometry/collision'
import type { CatalogItem, Opening, Selection, Vec2, Wall } from '../core/types'
import {
  add,
  clamp,
  dist,
  fmtCm,
  fmtM,
  mul,
  pointOnWall,
  projectOnWall,
  rad2deg,
  snap as snapN,
  sub,
  wallAngle,
  wallDir,
  wallLength,
  wallNormal,
} from '../core/units'
import { beginGesture, endGesture, useProject } from '../store/useProject'
import { useScene3D } from '../scene/sceneStore'
import { useUI } from '../store/useUI'
import {
  boundsOf,
  closestOnSegment,
  computeWallPolys,
  fitOpening,
  freeRange,
  localToWorld,
  membersAt,
  pointInPolygon,
  rectCorners,
  worldToLocal,
} from './geom'
import type { Member } from './geom'
import { Dim, ItemShape, ItemsLayer, OpeningGlyph, OpeningsLayer, RoomLabels, RoomsFill, SnapMarker, WallsLayer } from './layers'
import { moveMembers, setWallLength } from './ops'
import { snapPoint } from './snap'
import type { SnapResult } from './snap'
import { fitView, gridPaths, niceScale, useElementSize, zoomAt } from './viewport'
import type { View } from './viewport'

const getHouse = () => useProject.getState().project.house
const num = (n: number) => Math.round(n * 10) / 10

const OPENING_DEFAULTS = {
  door: { width: 80, height: 205, sill: 0, style: 'hinged' as const },
  window: { width: 120, height: 110, sill: 95, style: 'sliding' as const },
}

interface Ptr {
  raw: Vec2
  sp: SnapResult
}
interface Chain {
  start: Vec2
  from: Vec2
}
interface Measure {
  a: Vec2
  b: Vec2 | null
}

type Hit =
  | { kind: 'rot'; id: string }
  | { kind: 'wallEnd'; id: string; end: 'a' | 'b' }
  | { kind: 'opening'; id: string }
  | { kind: 'wall'; id: string }
  | { kind: 'item'; id: string }
  | { kind: 'room'; id: string }

type Drag =
  | { kind: 'pan'; sx: number; sy: number; tx0: number; ty0: number }
  | { kind: 'item'; id: string; start: Vec2; orig: Vec2; sc: Vec2; moved: boolean }
  | { kind: 'rot'; id: string; moved: boolean; sc: Vec2 }
  | { kind: 'wallEnd'; id: string; end: 'a' | 'b'; members: Member[]; opposite: Vec2[]; from: Vec2; sc: Vec2; moved: boolean }
  | { kind: 'wall'; id: string; start: Vec2; members: Member[]; a0: Vec2; b0: Vec2; sc: Vec2; moved: boolean }
  | { kind: 'opening'; id: string; grab: number; sc: Vec2; moved: boolean }

const isTypingTarget = (t: EventTarget | null) => {
  const el = t as HTMLElement | null
  if (!el || !el.tagName) return false
  const tag = el.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable
}

export default function PlanEditor() {
  const walls = useProject((s) => s.project.house.walls)
  const openings = useProject((s) => s.project.house.openings)
  const items = useProject((s) => s.project.house.items)
  const roomSettings = useProject((s) => s.project.house.roomSettings)
  const house = useProject((s) => s.project.house)
  const northDeg = useProject((s) => s.project.environment.northDeg)
  const tool = useUI((s) => s.tool)
  const selection = useUI((s) => s.selection)
  const placingId = useUI((s) => s.placingCatalogId)
  const showDims = useUI((s) => s.showDimensions)
  const gridSnap = useUI((s) => s.gridSnap)
  const units = useUnits()
  const fmtLen = (n: number) => formatLength(n, units)
  const collisions = useUI((s) => s.collisions)

  const rootRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const size = useElementSize(rootRef)
  const maskId = 'p2dmask' + useId().replace(/[^a-zA-Z0-9]/g, '')

  const [view, setView] = useState<View>({ tx: 0, ty: 0, k: 0.8 })
  const [ptr, setPtr] = useState<Ptr | null>(null)
  const [chain, setChain] = useState<Chain | null>(null)
  const [lenBuf, setLenBuf] = useState('')
  const [measure, setMeasure] = useState<Measure | null>(null)
  const [editDim, setEditDim] = useState<{ wallId: string; value: string } | null>(null)
  const [spaceDown, setSpaceDown] = useState(false)
  const [panning, setPanning] = useState(false)
  const [hoverKind, setHoverKind] = useState<string>('')

  const drag = useRef<Drag | null>(null)
  const hover = useRef(false)
  const space = useRef(false)
  const fitted = useRef(false)
  const lastEvt = useRef({ cx: 0, cy: 0, shift: false, alt: false })
  const gestureOn = useRef(false)

  const polys = useMemo(() => computeWallPolys(walls), [walls])
  const rooms = useMemo(() => detectRooms(walls), [walls])
  const u = 1 / view.k

  // referencia viva para manejadores
  const live = useRef({ view, size, chain, lenBuf, measure, ptr, polys, gridSnap, rooms })
  live.current = { view, size, chain, lenBuf, measure, ptr, polys, gridSnap, rooms }

  /* ------------------------------------------------------------ utilidades */
  const toWorld = (cx: number, cy: number): Vec2 => {
    const r = svgRef.current!.getBoundingClientRect()
    const v = live.current.view
    return { x: (cx - r.left - v.tx) / v.k, y: (cy - r.top - v.ty) / v.k }
  }
  const toScreen = (p: Vec2) => ({ x: p.x * view.k + view.tx, y: p.y * view.k + view.ty })

  const fit = () => {
    const h = getHouse()
    const pts: Vec2[] = []
    for (const p of live.current.polys.values()) pts.push(...p)
    for (const w of h.walls) pts.push(w.a, w.b)
    for (const it of h.items) pts.push(...rectCorners(it))
    const { w, h: hh } = live.current.size
    setView(fitView(boundsOf(pts), w, hh))
  }

  useEffect(() => {
    if (!fitted.current && size.w > 0 && size.h > 0) {
      fitted.current = true
      fit()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size.w, size.h])

  // reencuadre pedido desde fuera (una IA conectada creó habitaciones)
  const fitNonce = useScene3D((s) => s.fitNonce)
  const lastFit = useRef(fitNonce)
  useEffect(() => {
    if (lastFit.current === fitNonce) return
    lastFit.current = fitNonce
    fit()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitNonce])

  // colisiones
  useEffect(() => {
    const ids = findCollisions(house)
    const cur = useUI.getState().collisions
    const a = [...ids].sort().join('|')
    const b = [...cur].sort().join('|')
    if (a !== b) useUI.getState().set({ collisions: ids })
  }, [house])

  // reinicia estados de herramienta al cambiarla
  useEffect(() => {
    setChain(null)
    setLenBuf('')
    setMeasure(null)
    setEditDim(null)
  }, [tool])

  // zoom con rueda (listener no pasivo)
  useEffect(() => {
    const el = svgRef.current
    if (!el) return
    const h = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY
      const f = Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0016))
      setView((v) => zoomAt(v, e.clientX - r.left, e.clientY - r.top, f))
    }
    el.addEventListener('wheel', h, { passive: false })
    return () => el.removeEventListener('wheel', h)
  }, [])

  // limpieza de gesto si se desmonta en medio de un arrastre
  useEffect(
    () => () => {
      if (gestureOn.current) endGesture()
    },
    [],
  )

  /* --------------------------------------------------------------- ajustes */
  const wallEnds = (ws: Wall[], skip?: ReadonlySet<string>) => ws.filter((w) => !skip?.has(w.id)).flatMap((w) => [w.a, w.b])

  const computeSnap = (raw: Vec2, shift: boolean, alt: boolean): SnapResult => {
    const L = live.current
    const t = useUI.getState().tool
    const ws = getHouse().walls
    const base = { k: L.view.k, grid: L.gridSnap, walls: ws, shift, alt }
    if (t === 'wall') {
      const refs = wallEnds(ws)
      if (L.chain) refs.push(L.chain.start)
      return snapPoint(raw, { ...base, from: L.chain?.from, refs, extraPoints: L.chain ? [L.chain.start] : [] })
    }
    if (t === 'measure') {
      const polyPoints: Vec2[] = []
      const edges: [Vec2, Vec2][] = []
      for (const p of L.polys.values()) {
        polyPoints.push(...p)
        for (let i = 0; i < p.length; i++) edges.push([p[i], p[(i + 1) % p.length]])
      }
      const fixed = L.measure && L.measure.b
      return snapPoint(raw, { ...base, from: !fixed ? L.measure?.a : undefined, polyPoints, edges, noSoftOrtho: true, noOnWall: true })
    }
    return { p: raw, kind: 'free', guides: [] }
  }

  /** Posición/rotación de un objeto del catálogo siguiendo el cursor. */
  const placement = (c: CatalogItem, raw: Vec2, alt: boolean): { at: Vec2; rotation: number } => {
    const g = live.current.gridSnap
    const ws = getHouse().walls
    if (c.mount === 'wall' && !alt) {
      let best: { w: Wall; d: number } | null = null
      for (const w of ws) {
        const cl = closestOnSegment(raw, w.a, w.b)
        if (cl.d < 60 && (!best || cl.d < best.d)) best = { w, d: cl.d }
      }
      if (best) {
        const w = best.w
        const pr = projectOnWall(w, raw)
        const off = clamp(pr.offset, 0, wallLength(w))
        const side = pr.distance >= 0 ? 1 : -1
        const n = mul(wallNormal(w), side)
        const along = g > 0 ? snapN(off, g) : off
        const base = pointOnWall(w, clamp(along, 0, wallLength(w)))
        const at = add(base, mul(n, w.thickness / 2 + c.depth / 2))
        const rotation = (rad2deg(Math.atan2(-n.x, n.y)) + 360) % 360
        return { at: { x: num(at.x), y: num(at.y) }, rotation: Math.round(rotation * 10) / 10 }
      }
    }
    if (alt || g <= 0) return { at: raw, rotation: 0 }
    return { at: { x: snapN(raw.x, g), y: snapN(raw.y, g) }, rotation: 0 }
  }

  /** Mejor sitio para un hueco bajo el cursor. */
  const openingSpot = (raw: Vec2, type: 'door' | 'window', alt: boolean) => {
    const ws = getHouse().walls
    const ops = getHouse().openings
    const px = 1 / live.current.view.k
    let best: { w: Wall; pr: { offset: number; distance: number } } | null = null
    for (const w of ws) {
      const pr = projectOnWall(w, raw)
      if (pr.offset < -w.thickness || pr.offset > wallLength(w) + w.thickness) continue
      if (Math.abs(pr.distance) > w.thickness / 2 + 18 * px) continue
      if (!best || Math.abs(pr.distance) < Math.abs(best.pr.distance)) best = { w, pr }
    }
    if (!best) return null
    const def = OPENING_DEFAULTS[type]
    const g = live.current.gridSnap
    const desired = !alt && g > 0 ? snapN(best.pr.offset, g) : best.pr.offset
    const fit = fitOpening(best.w, ops, desired, def.width)
    return { wall: best.w, offset: fit ?? clamp(desired, 0, wallLength(best.w)), valid: fit !== null, flip: best.pr.distance < 0 }
  }

  /* ------------------------------------------------------------ hit testing */
  const hitTest = (p: Vec2): Hit | null => {
    const k = live.current.view.k
    const px = 1 / k
    const h = getHouse()
    const sel = useUI.getState().selection
    if (sel?.type === 'item') {
      const it = h.items.find((x) => x.id === sel.id)
      if (it && !it.locked) {
        const hp = localToWorld(it, { x: 0, y: -it.depth / 2 - 26 * px })
        if (dist(hp, p) <= 10 * px) return { kind: 'rot', id: it.id }
      }
    }
    if (sel?.type === 'wall') {
      const w = h.walls.find((x) => x.id === sel.id)
      if (w) {
        if (dist(w.a, p) <= 10 * px) return { kind: 'wallEnd', id: w.id, end: 'a' }
        if (dist(w.b, p) <= 10 * px) return { kind: 'wallEnd', id: w.id, end: 'b' }
      }
    }
    for (let i = h.openings.length - 1; i >= 0; i--) {
      const o = h.openings[i]
      const w = h.walls.find((x) => x.id === o.wallId)
      if (!w) continue
      const c = pointOnWall(w, o.offset)
      const loc = worldToLocal({ x: c.x, y: c.y, rotation: wallAngle(w) }, p)
      if (Math.abs(loc.x) <= o.width / 2 && Math.abs(loc.y) <= Math.max(w.thickness / 2, 7 * px)) return { kind: 'opening', id: o.id }
    }
    for (const w of h.walls) {
      if (dist(w.a, p) <= 8 * px) return { kind: 'wallEnd', id: w.id, end: 'a' }
      if (dist(w.b, p) <= 8 * px) return { kind: 'wallEnd', id: w.id, end: 'b' }
    }
    let bw: { id: string; d: number } | null = null
    for (const w of h.walls) {
      const c = closestOnSegment(p, w.a, w.b)
      if (c.d <= Math.max(w.thickness / 2, 5 * px) && (!bw || c.d < bw.d)) bw = { id: w.id, d: c.d }
    }
    if (bw) return { kind: 'wall', id: bw.id }
    let bi: { id: string; area: number } | null = null
    for (const it of h.items) {
      const loc = worldToLocal(it, p)
      if (Math.abs(loc.x) <= it.width / 2 + 2 * px && Math.abs(loc.y) <= it.depth / 2 + 2 * px) {
        const area = it.width * it.depth
        if (!bi || area < bi.area) bi = { id: it.id, area }
      }
    }
    if (bi) return { kind: 'item', id: bi.id }
    let br: { id: string; area: number } | null = null
    for (const r of live.current.rooms) {
      if (pointInPolygon(p, r.polygon) && (!br || r.area < br.area)) br = { id: r.id, area: r.area }
    }
    if (br) return { kind: 'room', id: br.id }
    return null
  }

  const hitToSel = (h: Hit): Selection => {
    switch (h.kind) {
      case 'rot':
      case 'item':
        return { type: 'item', id: h.id }
      case 'wallEnd':
      case 'wall':
        return { type: 'wall', id: h.id }
      case 'opening':
        return { type: 'opening', id: h.id }
      case 'room':
        return { type: 'room', id: h.id }
    }
  }

  /* --------------------------------------------------------------- acciones */
  const endChain = () => {
    setChain(null)
    setLenBuf('')
  }

  const startGesture = () => {
    if (!gestureOn.current) {
      gestureOn.current = true
      beginGesture()
    }
  }
  const stopGesture = () => {
    if (gestureOn.current) {
      gestureOn.current = false
      endGesture()
    }
  }

  const wallClick = (sp: SnapResult) => {
    const L = live.current
    const p = sp.p
    if (!L.chain) {
      setChain({ start: p, from: p })
      return
    }
    if (dist(p, L.chain.from) < 1) return
    useProject.getState().addWall(L.chain.from, p)
    if (dist(p, L.chain.start) < 0.5) endChain()
    else setChain({ start: L.chain.start, from: p })
    setLenBuf('')
  }

  const commitTypedLength = () => {
    const L = live.current
    if (!L.chain) return
    const val = parseLength(L.lenBuf, getUnits()) ?? 0
    if (!(val > 0)) {
      endChain()
      return
    }
    const target = L.ptr?.sp.p ?? L.chain.from
    let d = sub(target, L.chain.from)
    const l = Math.hypot(d.x, d.y)
    d = l < 1e-6 ? { x: 1, y: 0 } : { x: d.x / l, y: d.y / l }
    const b = { x: num(L.chain.from.x + d.x * val), y: num(L.chain.from.y + d.y * val) }
    useProject.getState().addWall(L.chain.from, b)
    if (dist(b, L.chain.start) < 0.5) endChain()
    else setChain({ start: L.chain.start, from: b })
    setLenBuf('')
  }

  const place = (e: RPointerEvent) => {
    const id = useUI.getState().placingCatalogId
    const c = id ? getCatalogItem(id) : undefined
    if (!c) return
    const raw = toWorld(e.clientX, e.clientY)
    const pl = placement(c, raw, e.altKey)
    const nid = useProject.getState().addItemFromCatalog(c, pl.at, pl.rotation ? { rotation: pl.rotation } : undefined)
    useUI.getState().select({ type: 'item', id: nid })
    if (!e.shiftKey) useUI.getState().set({ placingCatalogId: null })
  }

  const placeOpening = (e: RPointerEvent, type: 'door' | 'window') => {
    const raw = toWorld(e.clientX, e.clientY)
    const sp = openingSpot(raw, type, e.altKey)
    if (!sp || !sp.valid) return
    const def = OPENING_DEFAULTS[type]
    const base: Omit<Opening, 'id'> = {
      wallId: sp.wall.id,
      type,
      offset: num(sp.offset),
      width: def.width,
      height: def.height,
      sill: def.sill,
      style: def.style,
    }
    if (type === 'door') {
      base.flip = sp.flip
      base.hingeLeft = false
    }
    const id = useProject.getState().addOpening(base)
    useUI.getState().set({ tool: 'select', selection: { type: 'opening', id } })
  }

  /* ---------------------------------------------------------------- punteros */
  const updatePtr = (cx: number, cy: number, shift: boolean, alt: boolean) => {
    lastEvt.current = { cx, cy, shift, alt }
    if (!svgRef.current) return
    const raw = toWorld(cx, cy)
    const t = useUI.getState().tool
    if (t === 'wall' || t === 'measure') setPtr({ raw, sp: computeSnap(raw, shift, alt) })
    else setPtr({ raw, sp: { p: raw, kind: 'free', guides: [] } })
    if (t === 'select' && !useUI.getState().placingCatalogId) {
      const h = hitTest(raw)
      setHoverKind(h ? h.kind : '')
    } else setHoverKind('')
  }

  const onPointerDown = (e: RPointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current!
    if (e.button === 1 || e.button === 2 || (e.button === 0 && space.current)) {
      e.preventDefault()
      const v = live.current.view
      drag.current = { kind: 'pan', sx: e.clientX, sy: e.clientY, tx0: v.tx, ty0: v.ty }
      setPanning(true)
      svg.setPointerCapture(e.pointerId)
      return
    }
    if (e.button !== 0) return
    const w = toWorld(e.clientX, e.clientY)
    const ui = useUI.getState()
    if (ui.placingCatalogId) {
      place(e)
      return
    }
    if (ui.tool === 'wall') {
      wallClick(computeSnap(w, e.shiftKey, e.altKey))
      return
    }
    if (ui.tool === 'door' || ui.tool === 'window') {
      placeOpening(e, ui.tool)
      return
    }
    if (ui.tool === 'measure') {
      const sp = computeSnap(w, e.shiftKey, e.altKey)
      const m = live.current.measure
      if (!m || m.b) setMeasure({ a: sp.p, b: null })
      else if (dist(sp.p, m.a) > 0.5) setMeasure({ a: m.a, b: sp.p })
      return
    }
    // select
    const hit = hitTest(w)
    if (!hit) {
      ui.select(null)
      return
    }
    ui.select(hitToSel(hit))
    const h = getHouse()
    const sc = { x: e.clientX, y: e.clientY }
    if (hit.kind === 'item') {
      const it = h.items.find((x) => x.id === hit.id)
      if (!it || it.locked) return
      drag.current = { kind: 'item', id: it.id, start: w, orig: { x: it.x, y: it.y }, sc, moved: false }
    } else if (hit.kind === 'rot') {
      drag.current = { kind: 'rot', id: hit.id, moved: false, sc }
    } else if (hit.kind === 'wallEnd') {
      const wl = h.walls.find((x) => x.id === hit.id)
      if (!wl) return
      const pos = wl[hit.end]
      const members = membersAt(h.walls, [pos])
      const ids = new Set(members.map((m) => m.id))
      const opposite = members.map((m) => {
        const ww = h.walls.find((x) => x.id === m.id)!
        return m.end === 'a' ? ww.b : ww.a
      })
      const from = hit.end === 'a' ? wl.b : wl.a
      drag.current = { kind: 'wallEnd', id: wl.id, end: hit.end, members, opposite: opposite.filter((_, i) => ids.has(members[i].id)), from, sc, moved: false }
    } else if (hit.kind === 'wall') {
      const wl = h.walls.find((x) => x.id === hit.id)
      if (!wl) return
      drag.current = { kind: 'wall', id: wl.id, start: w, members: membersAt(h.walls, [wl.a, wl.b]), a0: { ...wl.a }, b0: { ...wl.b }, sc, moved: false }
    } else if (hit.kind === 'opening') {
      const o = h.openings.find((x) => x.id === hit.id)
      const wl = o && h.walls.find((x) => x.id === o.wallId)
      if (!o || !wl) return
      drag.current = { kind: 'opening', id: o.id, grab: projectOnWall(wl, w).offset - o.offset, sc, moved: false }
    } else return
    svg.setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: RPointerEvent<SVGSVGElement>) => {
    const d = drag.current
    if (!d) {
      updatePtr(e.clientX, e.clientY, e.shiftKey, e.altKey)
      return
    }
    if (d.kind === 'pan') {
      setView((v) => ({ ...v, tx: d.tx0 + (e.clientX - d.sx), ty: d.ty0 + (e.clientY - d.sy) }))
      return
    }
    if (!d.moved) {
      if (Math.hypot(e.clientX - d.sc.x, e.clientY - d.sc.y) < 3) return
      d.moved = true
      startGesture()
    }
    const w = toWorld(e.clientX, e.clientY)
    const alt = e.altKey
    const g = live.current.gridSnap
    const h = getHouse()
    const P = useProject.getState()
    if (d.kind === 'item') {
      let x = d.orig.x + (w.x - d.start.x)
      let y = d.orig.y + (w.y - d.start.y)
      if (!alt && g > 0) {
        x = snapN(x, g)
        y = snapN(y, g)
      }
      P.updateItem(d.id, { x: num(x), y: num(y) })
    } else if (d.kind === 'rot') {
      const it = h.items.find((x) => x.id === d.id)
      if (!it) return
      let ang = rad2deg(Math.atan2(w.x - it.x, -(w.y - it.y)))
      if (!alt) ang = Math.round(ang / 15) * 15
      P.updateItem(d.id, { rotation: ((ang % 360) + 360) % 360 })
    } else if (d.kind === 'wallEnd') {
      const ex = new Set(d.members.map((m) => m.id))
      const sp = snapPoint(w, {
        k: live.current.view.k,
        grid: g,
        walls: h.walls,
        excludeWalls: ex,
        from: d.from,
        refs: [...d.opposite, ...wallEnds(h.walls, ex)],
        shift: e.shiftKey,
        alt,
      })
      moveMembers(d.members, () => sp.p)
      setPtr({ raw: w, sp })
    } else if (d.kind === 'wall') {
      const delta = sub(w, d.start)
      const ex = new Set(d.members.map((m) => m.id))
      const opt = { k: live.current.view.k, grid: g, walls: h.walls, excludeWalls: ex, alt, noOnWall: true }
      const sa = snapPoint(add(d.a0, delta), opt)
      const sb = snapPoint(add(d.b0, delta), opt)
      let dl = delta
      if (sb.kind === 'end' && sa.kind !== 'end') dl = sub(sb.p, d.b0)
      else dl = sub(sa.p, d.a0)
      moveMembers(d.members, (m) => ({ x: num(m.orig.x + dl.x), y: num(m.orig.y + dl.y) }))
    } else if (d.kind === 'opening') {
      const o = h.openings.find((x) => x.id === d.id)
      const wl = o && h.walls.find((x) => x.id === o.wallId)
      if (!o || !wl) return
      let off = projectOnWall(wl, w).offset - d.grab
      if (!alt && g > 0) off = snapN(off, g)
      const [lo, hi] = freeRange(wl, h.openings, o.id, o.offset, o.width)
      P.updateOpening(o.id, { offset: num(clamp(off, lo, hi)) })
    }
  }

  const endDrag = () => {
    const d = drag.current
    drag.current = null
    if (d?.kind === 'pan') setPanning(false)
    stopGesture()
  }

  const onPointerUp = (e: RPointerEvent<SVGSVGElement>) => {
    try {
      svgRef.current?.releasePointerCapture(e.pointerId)
    } catch {
      /* noop */
    }
    endDrag()
  }

  const onDoubleClick = () => {
    if (useUI.getState().tool === 'wall') endChain()
  }

  /* ----------------------------------------------------------------- teclado */
  const keyHandler = useRef<(e: KeyboardEvent) => void>(() => {})
  keyHandler.current = (e: KeyboardEvent) => {
    if (e.type === 'keyup') {
      if (e.key === ' ') {
        space.current = false
        setSpaceDown(false)
      }
      if (e.key === 'Shift' || e.key === 'Alt') {
        const l = lastEvt.current
        if (hover.current) updatePtr(l.cx, l.cy, e.shiftKey, e.altKey)
      }
      return
    }
    if (!hover.current || isTypingTarget(e.target) || e.ctrlKey || e.metaKey) return
    const ui = useUI.getState()
    const L = live.current
    const key = e.key

    if (key === ' ') {
      e.preventDefault()
      space.current = true
      setSpaceDown(true)
      return
    }
    if (key === 'Shift' || key === 'Alt') {
      const l = lastEvt.current
      updatePtr(l.cx, l.cy, e.shiftKey, e.altKey)
      return
    }
    if (key === 'Escape') {
      if (editDim) setEditDim(null)
      else if (L.chain) {
        if (L.lenBuf) setLenBuf('')
        else endChain()
      } else if (ui.placingCatalogId) ui.set({ placingCatalogId: null })
      else if (L.measure) setMeasure(null)
      else if (ui.tool !== 'select') ui.set({ tool: 'select' })
      else if (ui.selection) ui.select(null)
      return
    }
    // longitud exacta al dibujar paredes
    if (ui.tool === 'wall' && L.chain) {
      const imp = getUnits() === 'imperial'
      if (/^[0-9.,]$/.test(key) || (imp && (/^['"\/]$/.test(key) || (key === ' ' && L.lenBuf !== '')))) {
        e.preventDefault()
        setLenBuf(L.lenBuf + key)
        return
      }
      if (key === 'Backspace' && L.lenBuf) {
        e.preventDefault()
        setLenBuf(L.lenBuf.slice(0, -1))
        return
      }
      if (key === 'Enter') {
        e.preventDefault()
        commitTypedLength()
        return
      }
    }
    const sel = ui.selection
    const h = getHouse()
    const P = useProject.getState()
    if (key === 'Delete' || key === 'Backspace') {
      if (!sel) return
      e.preventDefault()
      if (sel.type === 'wall') P.removeWall(sel.id)
      else if (sel.type === 'opening') P.removeOpening(sel.id)
      else if (sel.type === 'item') {
        if (h.items.find((x) => x.id === sel.id)?.locked) return
        P.removeItem(sel.id)
      } else return
      ui.select(null)
      return
    }
    if ((key === 'r' || key === 'R') && sel?.type === 'item') {
      const it = h.items.find((x) => x.id === sel.id)
      if (!it || it.locked) return
      e.preventDefault()
      P.updateItem(it.id, { rotation: (((it.rotation + (e.shiftKey ? 15 : 90)) % 360) + 360) % 360 })
      return
    }
    if (key.startsWith('Arrow') && sel) {
      const step = e.shiftKey ? 10 : 1
      const dx = key === 'ArrowLeft' ? -step : key === 'ArrowRight' ? step : 0
      const dy = key === 'ArrowUp' ? -step : key === 'ArrowDown' ? step : 0
      if (sel.type === 'item') {
        const it = h.items.find((x) => x.id === sel.id)
        if (!it || it.locked) return
        e.preventDefault()
        P.updateItem(it.id, { x: num(it.x + dx), y: num(it.y + dy) })
      } else if (sel.type === 'wall') {
        const wl = h.walls.find((x) => x.id === sel.id)
        if (!wl) return
        e.preventDefault()
        moveMembers(membersAt(h.walls, [wl.a, wl.b]), (m) => ({ x: m.orig.x + dx, y: m.orig.y + dy }))
      } else if (sel.type === 'opening') {
        const o = h.openings.find((x) => x.id === sel.id)
        const wl = o && h.walls.find((x) => x.id === o.wallId)
        if (!o || !wl) return
        e.preventDefault()
        const dd = wallDir(wl)
        const s = dx !== 0 ? dx : dy
        void dd
        const [lo, hi] = freeRange(wl, h.openings, o.id, o.offset, o.width)
        P.updateOpening(o.id, { offset: num(clamp(o.offset + s, lo, hi)) })
      }
    }
  }
  useEffect(() => {
    const h = (e: KeyboardEvent) => keyHandler.current(e)
    const blur = () => {
      space.current = false
      setSpaceDown(false)
    }
    window.addEventListener('keydown', h)
    window.addEventListener('keyup', h)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', h)
      window.removeEventListener('keyup', h)
      window.removeEventListener('blur', blur)
    }
  }, [])

  /* --------------------------------------------------------------- derivados */
  const wallById = useMemo(() => new Map(walls.map((w) => [w.id, w])), [walls])
  const center = useMemo(() => {
    if (!walls.length) return { x: 0, y: 0 }
    return {
      x: walls.reduce((s, w) => s + (w.a.x + w.b.x) / 2, 0) / walls.length,
      y: walls.reduce((s, w) => s + (w.a.y + w.b.y) / 2, 0) / walls.length,
    }
  }, [walls])
  const grid = useMemo(() => gridPaths(view, size.w, size.h), [view, size.w, size.h])
  const scale = niceScale(view.k)

  const selWall = selection?.type === 'wall' ? wallById.get(selection.id) : undefined
  const selOpening = selection?.type === 'opening' ? openings.find((o) => o.id === selection.id) : undefined
  const selItem = selection?.type === 'item' ? items.find((i) => i.id === selection.id) : undefined
  const selRoom = selection?.type === 'room' ? rooms.find((r) => r.id === selection.id) : undefined

  const placingItem = placingId ? getCatalogItem(placingId) : undefined
  const ghost = placingItem && ptr ? placement(placingItem, ptr.raw, lastEvt.current.alt) : null

  const dimSide = (w: Wall) => {
    const mid = mul(add(w.a, w.b), 0.5)
    const n = wallNormal(w)
    const s = (mid.x - center.x) * n.x + (mid.y - center.y) * n.y >= 0 ? 1 : -1
    return mul(n, s)
  }

  const openEdit = (w: Wall) => setEditDim({ wallId: w.id, value: units === 'imperial' ? formatLength(wallLength(w), units, { frac: 4 }) : String(num(wallLength(w))) })
  const commitEdit = () => {
    if (!editDim) return
    const val = parseLength(editDim.value, units) ?? 0
    if (val > 0) setWallLength(editDim.wallId, val)
    setEditDim(null)
  }

  /* ------------------------------------------------------------------ render */
  const cursor = panning
    ? 'grabbing'
    : spaceDown
      ? 'grab'
      : placingId || tool !== 'select'
        ? 'crosshair'
        : hoverKind === 'rot'
          ? 'grab'
          : hoverKind === 'wallEnd'
            ? 'pointer'
            : hoverKind === 'room'
              ? 'pointer'
              : hoverKind
                ? 'move'
                : 'default'

  const hint = placingId
    ? 'Clic para colocar · Shift mantiene el objeto · Esc cancela'
    : tool === 'wall'
      ? chain
        ? 'Clic para el siguiente punto · escribe un número + Enter para fijar la longitud · Shift: 45° · Alt: libre · Doble clic o Esc: terminar'
        : 'Clic para empezar una pared · se ajusta a extremos, ejes y rejilla'
      : tool === 'door'
        ? 'Pasa sobre una pared y haz clic para colocar la puerta'
        : tool === 'window'
          ? 'Pasa sobre una pared y haz clic para colocar la ventana'
          : tool === 'measure'
            ? measure && !measure.b
              ? 'Clic en el segundo punto'
              : 'Clic en dos puntos para medir · Esc para salir'
            : selItem
              ? 'Arrastra para mover · asa azul para girar · R gira 90° · flechas mueven · Supr elimina'
              : selWall
                ? 'Arrastra la pared o sus extremos · doble clic en la cota para escribir la medida'
                : selOpening
                  ? 'Arrastra para deslizar por la pared · Supr elimina'
                  : 'Clic para seleccionar · rueda: zoom · botón central o Espacio: mover el plano'

  // vista previa de pared
  let wallPreview: { a: Vec2; b: Vec2; poly: Vec2[]; len: number; angle: number } | null = null
  if (tool === 'wall' && chain && ptr) {
    const a = chain.from
    let b = ptr.sp.p
    const typed = parseLength(lenBuf, units) ?? 0
    if (typed > 0) {
      const dv = sub(b, a)
      const l = Math.hypot(dv.x, dv.y)
      const dn = l < 1e-6 ? { x: 1, y: 0 } : { x: dv.x / l, y: dv.y / l }
      b = { x: a.x + dn.x * typed, y: a.y + dn.y * typed }
    }
    const len = dist(a, b)
    if (len > 0.01) {
      const t = house.wallThickness
      const n = { x: -(b.y - a.y) / len, y: (b.x - a.x) / len }
      const hh = t / 2
      const poly = [add(a, mul(n, hh)), add(b, mul(n, hh)), sub(b, mul(n, hh)), sub(a, mul(n, hh))]
      let ang = -rad2deg(Math.atan2(b.y - a.y, b.x - a.x))
      ang = ((ang % 360) + 360) % 360
      wallPreview = { a, b, poly, len, angle: ang }
    }
  }

  const spot = (tool === 'door' || tool === 'window') && ptr ? openingSpot(ptr.raw, tool, lastEvt.current.alt) : null

  const editWall = editDim ? wallById.get(editDim.wallId) : undefined
  const editPos = editWall
    ? toScreen(add(mul(add(editWall.a, editWall.b), 0.5), mul(dimSide(editWall), editWall.thickness / 2 + 16 * u)))
    : null

  const wallCuts = (w: Wall) => w
  void wallCuts

  return (
    <div
      ref={rootRef}
      className="p2d-root"
      onPointerEnter={() => (hover.current = true)}
      onPointerLeave={() => {
        hover.current = false
        if (!drag.current) setPtr(null)
      }}
    >
      <svg
        ref={svgRef}
        className="p2d-svg"
        style={{ cursor }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={onDoubleClick}
        onContextMenu={(e) => e.preventDefault()}
      >
        <path className="p2d-grid-minor" d={grid.minor} />
        <path className="p2d-grid-major" d={grid.major} />

        <g transform={`translate(${view.tx} ${view.ty}) scale(${view.k})`}>
          <RoomsFill rooms={rooms} roomSettings={roomSettings} selectedId={selRoom?.id ?? null} />
          <WallsLayer walls={walls} openings={openings} polys={polys} maskId={maskId} />
          <OpeningsLayer openings={openings} walls={walls} />
          <ItemsLayer items={items} collisions={collisions} u={u} />
          <RoomLabels rooms={rooms} roomSettings={roomSettings} u={u} />

          {/* selección */}
          {selWall && polys.get(selWall.id) && (
            <>
              <polygon className="p2d-sel-poly" points={polys.get(selWall.id)!.map((p) => `${p.x},${p.y}`).join(' ')} />
              <circle className="p2d-handle" cx={selWall.a.x} cy={selWall.a.y} r={6 * u} />
              <circle className="p2d-handle" cx={selWall.b.x} cy={selWall.b.y} r={6 * u} />
            </>
          )}
          {selOpening &&
            (() => {
              const w = wallById.get(selOpening.wallId)
              if (!w) return null
              const c = pointOnWall(w, selOpening.offset)
              return (
                <rect
                  className="p2d-sel-rect"
                  transform={`translate(${c.x} ${c.y}) rotate(${wallAngle(w)})`}
                  x={-selOpening.width / 2 - 2}
                  y={-w.thickness / 2 - 3}
                  width={selOpening.width + 4}
                  height={w.thickness + 6}
                />
              )
            })()}
          {selItem && (
            <g transform={`translate(${selItem.x} ${selItem.y}) rotate(${selItem.rotation})`}>
              <rect className="p2d-sel-rect" x={-selItem.width / 2 - 2} y={-selItem.depth / 2 - 2} width={selItem.width + 4} height={selItem.depth + 4} />
              {!selItem.locked && (
                <>
                  <line className="p2d-rot-stem" x1={0} y1={-selItem.depth / 2 - 2} x2={0} y2={-selItem.depth / 2 - 26 * u} />
                  <circle className="p2d-handle is-rot" cx={0} cy={-selItem.depth / 2 - 26 * u} r={6 * u} />
                </>
              )}
            </g>
          )}
          {selRoom && null}

          {/* cotas */}
          {showDims &&
            walls.map((w) => {
              const L = wallLength(w)
              const label = fmtLen(L)
              if (L * view.k < Math.max(46, label.length * 6.5 + 14)) return null
              const side = dimSide(w)
              return (
                <Dim
                  key={w.id}
                  a={w.a}
                  b={w.b}
                  off={mul(side, w.thickness / 2 + 16 * u)}
                  gap={w.thickness / 2 + 2 * u}
                  label={label}
                  u={u}
                  accent={selWall?.id === w.id}
                  hitProps={
                    tool === 'select'
                      ? {
                          onDoubleClick: (e) => {
                            e.stopPropagation()
                            openEdit(w)
                          },
                          onPointerDown: (e) => {
                            if (e.button !== 0) return
                            e.stopPropagation()
                            useUI.getState().select({ type: 'wall', id: w.id })
                          },
                        }
                      : undefined
                  }
                />
              )
            })}
          {showDims &&
            selOpening &&
            (() => {
              const w = wallById.get(selOpening.wallId)
              if (!w) return null
              const L = wallLength(w)
              const side = mul(dimSide(w), w.thickness / 2 + 34 * u)
              const left = selOpening.offset - selOpening.width / 2
              const right = L - selOpening.offset - selOpening.width / 2
              return (
                <>
                  {left > 0.5 && <Dim a={w.a} b={pointOnWall(w, left)} off={side} gap={w.thickness / 2} label={fmtLen(left)} u={u} accent />}
                  {right > 0.5 && <Dim a={pointOnWall(w, L - right)} b={w.b} off={side} gap={w.thickness / 2} label={fmtLen(right)} u={u} accent />}
                  <Dim
                    a={pointOnWall(w, left)}
                    b={pointOnWall(w, left + selOpening.width)}
                    off={mul(side, -0.0)}
                    label={fmtLen(selOpening.width)}
                    u={u}
                    accent
                  />
                </>
              )
            })()}
          {showDims && selItem && (
            <>
              <Dim
                a={localToWorld(selItem, { x: -selItem.width / 2, y: selItem.depth / 2 })}
                b={localToWorld(selItem, { x: selItem.width / 2, y: selItem.depth / 2 })}
                off={mul(sub(localToWorld(selItem, { x: 0, y: 1 }), localToWorld(selItem, { x: 0, y: 0 })), 18 * u)}
                gap={3 * u}
                label={fmtLen(selItem.width)}
                u={u}
                accent
              />
              <Dim
                a={localToWorld(selItem, { x: selItem.width / 2, y: -selItem.depth / 2 })}
                b={localToWorld(selItem, { x: selItem.width / 2, y: selItem.depth / 2 })}
                off={mul(sub(localToWorld(selItem, { x: 1, y: 0 }), localToWorld(selItem, { x: 0, y: 0 })), 18 * u)}
                gap={3 * u}
                label={fmtLen(selItem.depth)}
                u={u}
                accent
              />
            </>
          )}

          {/* guías y vistas previas */}
          {ptr && (tool === 'wall' || tool === 'measure' || drag.current?.kind === 'wallEnd') &&
            ptr.sp.guides.map((g, i) => <line key={i} className="p2d-guide" x1={g.a.x} y1={g.a.y} x2={g.b.x} y2={g.b.y} />)}

          {tool === 'wall' && ptr && !wallPreview && <SnapMarker p={ptr.sp.p} kind={ptr.sp.kind} u={u} />}
          {wallPreview && (
            <>
              <polygon className="p2d-ghost-wall" points={wallPreview.poly.map((p) => `${p.x},${p.y}`).join(' ')} />
              <Dim
                a={wallPreview.a}
                b={wallPreview.b}
                off={mul(wallNormal({ a: wallPreview.a, b: wallPreview.b } as Wall), -26 * u)}
                gap={0}
                label={`${lenBuf ? lenBuf + '▍' : fmtLen(wallPreview.len)}${lenBuf ? (units === 'metric' ? ' cm' : /^[\d.\s/]+$/.test(lenBuf) ? '″' : '') : ''} · ${Math.round(wallPreview.angle)}°`}
                u={u}
                accent
              />
              <SnapMarker p={wallPreview.b} kind={ptr?.sp.kind ?? 'free'} u={u} />
            </>
          )}
          {tool === 'wall' && chain && <circle className="p2d-measure-dot" cx={chain.start.x} cy={chain.start.y} r={4 * u} />}

          {spot && tool !== 'select' && (tool === 'door' || tool === 'window') && (
            <OpeningGlyph
              o={{
                offset: spot.offset,
                width: OPENING_DEFAULTS[tool].width,
                type: tool,
                style: OPENING_DEFAULTS[tool].style,
                flip: spot.flip,
                hingeLeft: false,
              }}
              wall={spot.wall}
              ghost
              invalid={!spot.valid}
            />
          )}

          {ghost && placingItem && (
            <ItemShape
              item={{
                x: ghost.at.x,
                y: ghost.at.y,
                width: placingItem.width,
                depth: placingItem.depth,
                rotation: ghost.rotation,
                color: placingItem.color,
                name: placingItem.name,
                mount: placingItem.mount,
                kind: placingItem.kind,
              }}
              ghost
              u={u}
            />
          )}

          {tool === 'measure' &&
            (() => {
              const a = measure?.a
              if (!a) return ptr ? <SnapMarker p={ptr.sp.p} kind={ptr.sp.kind} u={u} /> : null
              const b = measure.b ?? ptr?.sp.p
              if (!b) return <circle className="p2d-measure-dot" cx={a.x} cy={a.y} r={4 * u} />
              const d = dist(a, b)
              const n = d > 0.01 ? { x: -(b.y - a.y) / d, y: (b.x - a.x) / d } : { x: 0, y: -1 }
              return (
                <>
                  <Dim a={a} b={b} off={mul(n, 22 * u)} gap={2 * u} label={units === 'metric' ? `${num(d)} cm · ${fmtM(d)}` : fmtLen(d)} u={u} accent />
                  <circle className="p2d-measure-dot" cx={a.x} cy={a.y} r={4 * u} />
                  <circle className="p2d-measure-dot" cx={b.x} cy={b.y} r={4 * u} />
                  {ptr && !measure.b && <SnapMarker p={ptr.sp.p} kind={ptr.sp.kind} u={u} />}
                </>
              )
            })()}
        </g>
      </svg>

      {editWall && editPos && editDim && (
        <input
          className="field p2d-dim-input"
          style={{ left: editPos.x, top: editPos.y }}
          autoFocus
          value={editDim.value}
          inputMode={units === 'imperial' ? 'text' : 'decimal'}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setEditDim({ ...editDim, value: e.target.value })}
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commitEdit()
            else if (e.key === 'Escape') setEditDim(null)
          }}
          onBlur={() => setEditDim(null)}
        />
      )}

      <svg className="p2d-north" viewBox="-27 -27 54 54" aria-label="Norte">
        <circle r="24" fill="var(--surface)" stroke="var(--line)" strokeWidth="1.5" />
        <g transform={`rotate(${northDeg})`}>
          <path d="M0 -19 L6 3 L0 -1 L-6 3 Z" fill="var(--primary)" />
          <path d="M0 -1 L6 3 L0 17 L-6 3 Z" fill="var(--ink-3)" opacity="0.5" />
          <text y="-9" x="0" fontSize="0" />
        </g>
        <text x="0" y="-12.5" textAnchor="middle" fontSize="9" fontWeight="900" fill="var(--surface)" transform={`rotate(${northDeg}) translate(0 3)`}>
          N
        </text>
      </svg>

      <div className="p2d-scale">
        <span>{scale.label}</span>
        <div className="p2d-scale-bar" style={{ width: scale.px }} />
      </div>

      <div className="p2d-controls" onPointerDown={(e) => e.stopPropagation()}>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setView((v) => zoomAt(v, size.w / 2, size.h / 2, 1 / 1.25))}>
          −
        </button>
        <span className="p2d-zoom">{Math.round(view.k * 100)}%</span>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setView((v) => zoomAt(v, size.w / 2, size.h / 2, 1.25))}>
          +
        </button>
        <button type="button" className="btn btn-sm btn-primary" onClick={fit}>
          Encajar
        </button>
      </div>

      <div className="hint p2d-hintbar">{hint}</div>
    </div>
  )
}
