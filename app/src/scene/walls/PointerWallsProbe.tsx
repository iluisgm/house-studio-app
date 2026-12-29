import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { MOUSE, Raycaster, Vector2 } from 'three'
import type { Room } from '../../core/types'
import { CM } from '../../core/units'
import { useProject } from '../../store/useProject'
import { useUI } from '../../store/useUI'
import { pointedWalls, useScene3D } from '../sceneStore'
import { hostWalls, wallsUnderPointer } from './pointerWalls'

/** Cuánto hay que señalar una pared para que baje, y cuánto tarda en volver al salir (ms): evita el baile. */
const DOWN_DELAY = 90
const UP_DELAY = 260
/** Con Ctrl: píxeles que hay que mover el mouse tras bajar una pared para que cuente la que se ve detrás. */
const NEXT_PX = 24

const ray = new Raycaster()
const ndc = new Vector2()

interface Buttons {
  mouseButtons: { LEFT?: MOUSE; MIDDLE?: MOUSE; RIGHT?: MOUSE }
}

/**
 * Modo "Al pasar": mantiene `pointedWalls` al día con el puntero. Se monta sólo en ese modo.
 * Con Ctrl mantenido ninguna pared vuelve a subir: se van sumando hasta soltarlo.
 */
export default function PointerWallsProbe({ rooms }: { rooms: Room[] }) {
  const gl = useThree((s) => s.gl)
  const walls = useProject((s) => s.project.house.walls)
  const items = useProject((s) => s.project.house.items)
  const hosts = useMemo(() => hostWalls(items, walls), [items, walls])
  const pointer = useRef<{ x: number; y: number; pressed: boolean } | null>(null)
  /** Desde cuándo está cada pared en el estado contrario al que muestra. */
  const pending = useRef(new Map<string, number>())
  const controls = useThree((s) => s.controls) as unknown as Buttons | null
  /** Ctrl mantenido, y dónde estaba el puntero al bajar la última pared. */
  const hold = useRef<{ on: boolean; x: number; y: number }>({ on: false, x: 0, y: 0 })

  useEffect(() => {
    const setHold = (on: boolean) => {
      if (on === hold.current.on) return
      hold.current = { on, x: pointer.current?.x ?? 0, y: pointer.current?.y ?? 0 }
      // OrbitControls intercambia girar y desplazar con Ctrl: se invierten para que arrastrar siga girando
      if (controls) controls.mouseButtons = { LEFT: on ? MOUSE.PAN : MOUSE.ROTATE, MIDDLE: MOUSE.DOLLY, RIGHT: on ? MOUSE.ROTATE : MOUSE.PAN }
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Control') setHold(e.type === 'keydown')
    }
    // si se soltó (o pulsó) con otra ventana delante, el primer movimiento del mouse lo corrige
    const sync = (e: PointerEvent) => setHold(e.ctrlKey)
    window.addEventListener('keydown', key)
    window.addEventListener('keyup', key)
    window.addEventListener('pointermove', sync)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('keyup', key)
      window.removeEventListener('pointermove', sync)
      setHold(false)
    }
  }, [controls])

  useEffect(() => {
    const el = gl.domElement
    const wait = pending.current
    const on = (e: PointerEvent) => {
      pointer.current = { x: e.clientX, y: e.clientY, pressed: e.buttons !== 0 }
    }
    const off = (e: PointerEvent) => {
      // al tacto no hay "pasar por encima": vale el último toque
      if (e.pointerType !== 'touch') pointer.current = null
    }
    const events = ['pointermove', 'pointerdown', 'pointerup'] as const
    for (const n of events) el.addEventListener(n, on)
    el.addEventListener('pointerleave', off)
    return () => {
      for (const n of events) el.removeEventListener(n, on)
      el.removeEventListener('pointerleave', off)
      pointedWalls.clear()
      wait.clear()
    }
  }, [gl])

  useFrame(({ camera }) => {
    const p = pointer.current
    const moving = useScene3D.getState().dragging || !!useUI.getState().placingCatalogId
    // girando la cámara: que no suban y bajen paredes por el camino
    if (p?.pressed && !moving) return

    // lo que cuelga de una pared ya bajada no se ve: no cuenta
    const targets = moving ? null : items.filter((i) => !pointedWalls.has(hosts.get(i.id) ?? ''))
    const h = hold.current
    // acumulando: las que ya están abajo dejan de contar en cuanto el mouse avanza, y vale la que se ve detrás
    const next = h.on && p && Math.hypot(p.x - h.x, p.y - h.y) > NEXT_PX
    const solid = next ? walls.filter((w) => !pointedWalls.has(w.id)) : walls
    let now: string[] = []
    if (p) {
      const r = gl.domElement.getBoundingClientRect()
      if (r.width > 0 && r.height > 0) {
        ndc.set(((p.x - r.left) / r.width) * 2 - 1, -((p.y - r.top) / r.height) * 2 + 1)
        ray.setFromCamera(ndc, camera)
        const { origin: o, direction: d } = ray.ray
        now = wallsUnderPointer({ o: { x: o.x / CM, y: o.z / CM, h: o.y / CM }, d: { x: d.x, y: d.z, h: d.y } }, solid, rooms, targets)
      }
    }

    const time = performance.now()
    for (const { id } of walls) {
      const want = now.includes(id)
      if (want === pointedWalls.has(id) || (h.on && !want)) {
        pending.current.delete(id)
        continue
      }
      const since = pending.current.get(id)
      if (since === undefined) pending.current.set(id, time)
      else if (time - since >= (want ? DOWN_DELAY : UP_DELAY)) {
        if (want) {
          pointedWalls.add(id)
          if (p) hold.current = { on: h.on, x: p.x, y: p.y }
        } else pointedWalls.delete(id)
        pending.current.delete(id)
      }
    }
  })

  return null
}
