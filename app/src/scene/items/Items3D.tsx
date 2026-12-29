import { useFrame, useThree } from '@react-three/fiber'
import type { ThreeEvent } from '@react-three/fiber'
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Plane, Raycaster, Vector2, Vector3 } from 'three'
import type { Group, Mesh, MeshBasicMaterial } from 'three'
import { getCatalogItem, useItemParams } from '../../catalog'
import { findCollisions } from '../../core/geometry/collision'
import type { PlacedItem, Vec2 } from '../../core/types'
import { areLightsOn, rotationToY, worldToPlan } from '../../core/units'
import FurnitureModel from '../../models/FurnitureModel'
import { beginGesture, endGesture, useProject } from '../../store/useProject'
import { useUI } from '../../store/useUI'
import { buildObstacles } from '../cameras/walkCollision'
import { dragInWalk, grabInWalk, type Aim } from '../cameras/walkDrag'
import { loweredWalls, placeItemAt, sunkWalls, useScene3D } from '../sceneStore'
import { isShown, isTypingTarget } from '../util'
import { hostWalls } from '../walls/pointerWalls'

/**
 * Muebles en la vista 3D (Fase B): dibujo, seleccion, arrastre por el piso,
 * rotar/borrar con teclado, aviso de colision y colocacion desde el catalogo.
 * Se monta dentro de <SceneCm> (unidades cm).
 */

/** Pixeles que hay que mover el puntero para que un clic pase a ser arrastre. */
const DRAG_PX = 4
/** Cuanto se "levanta" un mueble de piso mientras se arrastra (cm). */
const LIFT_CM = 5
const NO_RAYCAST = () => {}

/* ------------------------------------------------- raycast contra el piso */
const _ray = new Raycaster()
const _ndc = new Vector2()
const _plane = new Plane(new Vector3(0, 1, 0), 0)
const _hit = new Vector3()

interface Picker {
  /** Punto del piso (cm del plano) bajo el puntero, o null si el rayo no lo toca. */
  floor: (clientX: number, clientY: number) => Vec2 | null
  /** Desde donde se mira (cm del plano) y hacia donde apunta el puntero. */
  aim: (clientX: number, clientY: number) => { eye: Vec2; aim: Aim }
}

function useFloorPicker(): Picker {
  const get = useThree((s) => s.get)
  return useMemo<Picker>(
    () => ({
      floor: (clientX, clientY) => {
        const { gl, camera } = get()
        const r = gl.domElement.getBoundingClientRect()
        if (r.width <= 0 || r.height <= 0) return null
        _ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1)
        _ray.setFromCamera(_ndc, camera)
        if (!_ray.ray.intersectPlane(_plane, _hit)) return null
        const p = worldToPlan(_hit)
        // rayo casi paralelo al piso: el punto sale disparado; se ignora
        if (Math.abs(p.x) > 5000 || Math.abs(p.y) > 5000) return null
        return p
      },
      aim: (clientX, clientY) => {
        const { gl, camera } = get()
        const r = gl.domElement.getBoundingClientRect()
        _ndc.set(((clientX - r.left) / Math.max(1, r.width)) * 2 - 1, -((clientY - r.top) / Math.max(1, r.height)) * 2 + 1)
        camera.updateMatrixWorld()
        _ray.setFromCamera(_ndc, camera)
        const v = _ray.ray.direction
        return { eye: worldToPlan(camera.position), aim: { az: Math.atan2(v.x, v.z), pitch: Math.asin(Math.max(-1, Math.min(1, v.y))) } }
      },
    }),
    [get],
  )
}

/* ------------------------------------------------------------ un mueble */
interface NodeProps {
  item: PlacedItem
  highlight: 'selected' | 'collision' | null
  selected: boolean
  lightOn: boolean | undefined
  lifted: boolean
  /** Caminando con este objeto seleccionado: se puede agarrar por cualquier punto de su caja. */
  grabbable: boolean
  /** Pared de la que cuelga: en el modo Al pasar baja con ella. */
  wallId: string | undefined
  onDown: (e: ThreeEvent<PointerEvent>, item: PlacedItem) => void
  onClick: (e: ThreeEvent<MouseEvent>, item: PlacedItem) => void
}

const ItemNode = memo(function ItemNode({ item, highlight, selected, lightOn, lifted, grabbable, wallId, onDown, onClick }: NodeProps) {
  const canvas = useThree((s) => s.gl.domElement)
  const lift = lifted && item.mount === 'floor' ? LIFT_CM : 0
  const params = useItemParams(item)
  const hung = useRef<Group>(null)
  const root = useGlide(item.x, item.elevation + lift, item.y, rotationToY(item.rotation), selected)
  useFrame(() => {
    const g = hung.current
    if (!g) return
    // lo seleccionado o arrastrado se queda a la vista aunque baje su pared
    const y = wallId && !selected && !lifted ? sunkWalls.get(wallId) : undefined
    const hidden = y !== undefined && loweredWalls.has(wallId!)
    if (g.visible === hidden) g.visible = !hidden
    if (g.position.y !== (y ?? 0)) g.position.y = y ?? 0
  })
  return (
    <group
      ref={root}
      onPointerDown={(e) => onDown(e, item)}
      onClick={(e) => onClick(e, item)}
      onPointerOver={(e) => {
        if (!isShown(e.object)) return
        e.stopPropagation()
        const st = useUI.getState()
        if (st.placingCatalogId) return
        const mine = st.selection?.type === 'item' && st.selection.id === item.id && !item.locked
        // caminando, el visor tiene su propio cursor (la mano de mirar)
        if (st.cameraMode === 'walk') {
          if (!useScene3D.getState().dragging) canvas.style.cursor = mine && useScene3D.getState().walkMove ? 'move' : 'pointer'
        } else document.body.style.cursor = mine ? 'grab' : 'pointer'
      }}
      onPointerOut={() => {
        document.body.style.cursor = ''
        if (useUI.getState().cameraMode === 'walk' && !useScene3D.getState().dragging) canvas.style.cursor = 'grab'
      }}
    >
      <group ref={hung}>
        <FurnitureModel
          kind={item.kind}
          width={item.width}
          depth={item.depth}
          height={item.height}
          color={item.color}
          accent={item.accent}
          params={params}
          lightOn={lightOn}
          highlight={highlight}
        />
      </group>
      {grabbable && (
        <mesh position={[0, item.height / 2, 0]}>
          <boxGeometry args={[item.width + 4, item.height + 4, item.depth + 4]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
        </mesh>
      )}
      {selected && item.mount === 'floor' && <SelectionPlate w={item.width} d={item.depth} lifted={lifted} />}
    </group>
  )
})

const STILL = window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Movimiento con peso: el mueble se desliza hasta su sitio en vez de saltar de casilla en casilla, gira por el lado
 * corto y al soltarlo cae y rebota un poco. Solo cambia lo que se ve: la posicion guardada es la final desde el principio.
 */
function useGlide(x: number, y: number, z: number, rot: number, placedNow: boolean) {
  const root = useRef<Group>(null)
  const fall = useRef(0)
  const settled = useRef(false)
  useLayoutEffect(() => {
    settled.current = false
  }, [x, y, z, rot])
  useLayoutEffect(() => {
    // recien colocado (queda seleccionado): entra cayendo; lo demas aparece en su sitio
    root.current?.position.set(x, y + (placedNow && !STILL ? 16 : 0), z)
    if (root.current) root.current.rotation.y = rot
    // solo al montar
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useFrame((_, delta) => {
    const g = root.current
    if (!g || settled.current) return
    const p = g.position
    const dt = Math.min(delta, 0.04)
    const turn = Math.atan2(Math.sin(rot - g.rotation.y), Math.cos(rot - g.rotation.y))
    if (STILL) {
      p.set(x, y, z)
      g.rotation.y = rot
      settled.current = true
      return
    }
    const slide = 1 - Math.exp(-dt * 20)
    p.x += (x - p.x) * slide
    p.z += (z - p.z) * slide
    g.rotation.y += turn * (1 - Math.exp(-dt * 13))
    if (p.y > y) {
      fall.current -= 420 * dt
      p.y += fall.current * dt
      if (p.y <= y) {
        p.y = y
        fall.current = fall.current < -22 ? -fall.current * 0.32 : 0
        if (fall.current) p.y += 0.01
      }
    } else {
      fall.current = 0
      p.y += (y - p.y) * (1 - Math.exp(-dt * 18))
    }
    if (Math.abs(x - p.x) + Math.abs(z - p.z) + Math.abs(y - p.y) < 0.03 && Math.abs(turn) < 0.0005 && !fall.current) {
      p.set(x, y, z)
      g.rotation.y = rot
      settled.current = true
    }
  })
  return root
}

/** Placa pulsante bajo el mueble seleccionado (estilo "modo construccion"). */
function SelectionPlate({ w, d, lifted }: { w: number; d: number; lifted: boolean }) {
  const mat = useRef<MeshBasicMaterial>(null)
  const mesh = useRef<Mesh>(null)
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    if (mat.current) mat.current.opacity = (lifted ? 0.34 : 0.2) + 0.1 * Math.sin(t * 3.2)
    if (mesh.current) {
      const s = 1 + 0.015 * Math.sin(t * 3.2)
      mesh.current.scale.set(s, s, 1)
    }
  })
  const pad = 14
  return (
    <mesh ref={mesh} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.6, 0]} raycast={NO_RAYCAST} renderOrder={1}>
      <planeGeometry args={[w + pad, d + pad]} />
      <meshBasicMaterial ref={mat} color="#3b9bff" transparent opacity={0.25} depthWrite={false} toneMapped={false} />
    </mesh>
  )
}

/* ---------------------------------------------------------- componente */
export default function Items3D() {
  const house = useProject((s) => s.project.house)
  const lightsOn = useProject((s) => areLightsOn(s.project.environment))
  const selection = useUI((s) => s.selection)
  const dragId = useScene3D((s) => s.dragId)
  const picker = useFloorPicker()
  const carrying = useUI((s) => s.cameraMode === 'walk')
  const walkMove = useScene3D((s) => s.walkMove)

  const collisions = useMemo(() => new Set(findCollisions(house)), [house])
  const hosts = useMemo(() => hostWalls(house.items, house.walls), [house.items, house.walls])
  const selectedId = selection?.type === 'item' ? selection.id : null

  /* ------------------------------------------------ arrastre por el piso */
  const dragRef = useRef<{
    id: string
    sx: number
    sy: number
    off: Vec2
    started: boolean
  } | null>(null)
  const stopDragRef = useRef<() => void>(() => {})
  /** Caminando: recoloca lo que se lleva, tambien cuando se mueve quien camina y no el mouse. */
  const carryRef = useRef<(() => void) | null>(null)
  useFrame(() => carryRef.current?.())

  const onDown = useCallback(
    (e: ThreeEvent<PointerEvent>, item: PlacedItem) => {
      if (e.nativeEvent.button !== 0 || dragRef.current || !isShown(e.object)) return
      const ui = useUI.getState()
      const walking = ui.cameraMode === 'walk'
      if (walking) {
        // arrastrar = mirar, salvo sobre lo seleccionado y si no hay nada delante
        if (!useScene3D.getState().walkMove) return
        if (e.intersections.find((i) => isShown(i.object))?.eventObject !== e.eventObject) return
      }
      // solo se arrastra lo que ya esta seleccionado (el primer clic selecciona)
      if (ui.placingCatalogId || item.locked || ui.selection?.type !== 'item' || ui.selection.id !== item.id) return
      const hit = walking ? { x: item.x, y: item.y } : picker.floor(e.nativeEvent.clientX, e.nativeEvent.clientY)
      if (!hit) return
      const d = { id: item.id, sx: e.nativeEvent.clientX, sy: e.nativeEvent.clientY, off: { x: item.x - hit.x, y: item.y - hit.y }, started: false }
      dragRef.current = d
      useScene3D.setState({ dragging: true }) // desactiva la orbita

      const h0 = useProject.getState().project.house
      // lo de pared no se escapa por el vano de una puerta; lo de piso si puede pasar a otra habitacion
      const solids = walking ? buildObstacles(h0.walls, item.mount === 'wall' ? [] : h0.openings) : []
      const from = picker.aim(d.sx, d.sy)
      const grab = walking ? grabInWalk(item, from.eye, from.aim, solids) : null
      const at = { x: d.sx, y: d.sy, alt: false }
      const carry = () => {
        const h = useProject.getState().project.house
        const cur = h.items.find((x) => x.id === d.id)
        if (!cur || !grab || !d.started) return
        const grid = at.alt ? 0 : useUI.getState().gridSnap
        const { eye, aim } = picker.aim(at.x, at.y)
        const spot = dragInWalk(grab, cur, eye, aim, solids, h.wallHeight, grid)
        if (!spot) return
        const walls = spot.wallId ? h.walls.filter((w) => w.id === spot.wallId) : h.walls
        const next = { ...placeItemAt(spot, cur, walls, grid), elevation: spot.elevation ?? cur.elevation }
        if (next.x === cur.x && next.y === cur.y && next.rotation === cur.rotation && next.elevation === cur.elevation) return
        useProject.getState().updateItem(d.id, next)
      }

      const move = (ev: PointerEvent) => {
        if (!d.started) {
          if (Math.hypot(ev.clientX - d.sx, ev.clientY - d.sy) < DRAG_PX) return
          d.started = true
          beginGesture() // todo el arrastre = 1 paso de deshacer
          useScene3D.setState({ dragId: d.id })
          if (walking) carryRef.current = carry
        }
        if (walking) {
          Object.assign(at, { x: ev.clientX, y: ev.clientY, alt: ev.altKey })
          return carry()
        }
        const p = picker.floor(ev.clientX, ev.clientY)
        if (!p) return
        const h = useProject.getState().project.house
        const cur = h.items.find((x) => x.id === d.id)
        if (!cur) return
        const grid = ev.altKey ? 0 : useUI.getState().gridSnap
        const next = placeItemAt({ x: p.x + d.off.x, y: p.y + d.off.y }, cur, h.walls, grid)
        if (next.x === cur.x && next.y === cur.y && next.rotation === cur.rotation) return
        useProject.getState().updateItem(d.id, next)
      }
      const stop = () => {
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', stop)
        window.removeEventListener('pointercancel', stop)
        if (d.started) endGesture()
        dragRef.current = null
        carryRef.current = null
        useScene3D.setState({ dragging: false, dragId: null })
        stopDragRef.current = () => {}
      }
      stopDragRef.current = stop
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', stop)
      window.addEventListener('pointercancel', stop)
    },
    [picker],
  )
  useEffect(() => () => stopDragRef.current(), [])

  const onClick = useCallback((e: ThreeEvent<MouseEvent>, item: PlacedItem) => {
    if ((e.delta ?? 0) > DRAG_PX || !isShown(e.object)) return // fin de un arrastre de camara, o bajado con su pared
    const ui = useUI.getState()
    if (ui.placingCatalogId) return // se esta colocando algo: el clic lo suelta el fantasma
    e.stopPropagation()
    ui.select({ type: 'item', id: item.id })
  }, [])

  /* ------------------------------------------------------------ teclado */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (isTypingTarget(e.target) || !useScene3D.getState().pointerInside) return
      const ui = useUI.getState()
      const key = e.key
      if (key === 'Escape') {
        if (e.defaultPrevented) return // ya lo atendio el modo Caminar
        if (ui.placingCatalogId || ui.selection?.type === 'item') e.preventDefault()
        if (ui.placingCatalogId) ui.set({ placingCatalogId: null })
        else if (ui.selection?.type === 'item') ui.select(null)
        return
      }
      const sel = ui.selection
      if (sel?.type !== 'item' || dragRef.current) return
      const P = useProject.getState()
      const it = P.project.house.items.find((x) => x.id === sel.id)
      if (!it || it.locked) return
      if (key === 'Delete' || key === 'Backspace') {
        e.preventDefault()
        P.removeItem(it.id)
        ui.select(null)
      } else if (key === 'r' || key === 'R') {
        e.preventDefault()
        P.updateItem(it.id, { rotation: (((it.rotation + (e.shiftKey ? 15 : 90)) % 360) + 360) % 360 })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <group>
      {house.items.map((it) => {
        const isSel = it.id === selectedId
        const hl = collisions.has(it.id) ? 'collision' : isSel ? 'selected' : null
        const lamp = it.emitsLight ? (it.lightOn ?? lightsOn) : undefined
        return <ItemNode key={it.id} item={it} highlight={hl} selected={isSel} lightOn={lamp} lifted={dragId === it.id} grabbable={isSel && carrying && walkMove && !it.locked} wallId={hosts.get(it.id)} onDown={onDown} onClick={onClick} />
      })}
      <PlacementGhost picker={picker} />
    </group>
  )
}

/* ------------------------------------------- colocar desde el catalogo */
interface Spot {
  x: number
  y: number
  rotation: number
}

/** Fantasma que sigue al puntero sobre el piso; un clic suelta el objeto (Mayus = seguir colocando). */
function PlacementGhost({ picker }: { picker: Picker }) {
  const placingId = useUI((s) => s.placingCatalogId)
  const gl = useThree((s) => s.gl)
  const cat = useMemo(() => (placingId ? getCatalogItem(placingId) : undefined), [placingId])
  const [spot, setSpot] = useState<Spot | null>(null)
  const wallHeight = useProject((s) => s.project.house.wallHeight)

  useEffect(() => {
    if (!cat) return
    const el = gl.domElement
    let down: { x: number; y: number } | null = null
    let last: Spot | null = null
    const spotAt = (cx: number, cy: number, alt: boolean): Spot | null => {
      const p = picker.floor(cx, cy)
      if (!p) return null
      const h = useProject.getState().project.house
      const grid = alt ? 0 : useUI.getState().gridSnap
      return placeItemAt(p, { width: cat.width, depth: cat.depth, rotation: 0, mount: cat.mount }, h.walls, grid)
    }
    const onMove = (e: PointerEvent) => {
      const s = spotAt(e.clientX, e.clientY, e.altKey)
      last = s
      setSpot((prev) => (prev && s && prev.x === s.x && prev.y === s.y && prev.rotation === s.rotation ? prev : s))
    }
    const onLeave = () => {
      last = null
      setSpot(null)
    }
    const onDown = (e: PointerEvent) => {
      if (e.button === 0) down = { x: e.clientX, y: e.clientY }
    }
    const onUp = (e: PointerEvent) => {
      if (e.button !== 0 || !down) return
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y)
      down = null
      if (moved > DRAG_PX) return // era un arrastre de camara
      const s = spotAt(e.clientX, e.clientY, e.altKey) ?? last
      if (!s) return
      const P = useProject.getState()
      const nid = P.addItemFromCatalog(cat, { x: s.x, y: s.y }, s.rotation ? { rotation: s.rotation } : undefined)
      useUI.getState().select({ type: 'item', id: nid })
      if (!e.shiftKey) useUI.getState().set({ placingCatalogId: null })
    }
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerleave', onLeave)
    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointerup', onUp)
    const prevCursor = el.style.cursor
    el.style.cursor = 'copy'
    return () => {
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerleave', onLeave)
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointerup', onUp)
      el.style.cursor = prevCursor
      setSpot(null)
    }
  }, [cat, gl, picker])

  if (!cat || !spot) return null
  const elevation = cat.mount === 'floor' ? 0 : (cat.elevation ?? (cat.mount === 'ceiling' ? wallHeight - cat.height : 100))
  return (
    <group position={[spot.x, elevation, spot.y]} rotation={[0, rotationToY(spot.rotation), 0]}>
      <FurnitureModel
        kind={cat.kind}
        width={cat.width}
        depth={cat.depth}
        height={cat.height}
        color={cat.color}
        accent={cat.accent}
        params={cat.params}
        highlight="ghost"
      />
    </group>
  )
}
