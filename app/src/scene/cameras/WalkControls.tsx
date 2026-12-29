import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import type { PerspectiveCamera } from 'three'
import type { Opening, PlacedItem, Vec2, Wall } from '../../core/types'
import { CM } from '../../core/units'
import { useUI } from '../../store/useUI'
import { useScene3D } from '../sceneStore'
import { isTypingTarget } from '../util'
import { BODY_RADIUS, buildObstacles, moveWithCollision, resolveCircle } from './walkCollision'
import { EYE_HEIGHT_CM, lastWalk } from './walkShared'

/**
 * Primera persona (modo "Caminar").
 *  - Teclas: W/A/S/D o flechas = mover (avanzar / izquierda / atras / derecha); Mayus = rapido; Esc = salir a orbita.
 *  - Mirar: arrastrar con el raton sobre el visor (sin pointer lock, mas robusto en un panel embebido).
 *  - Mover: arrastrar el objeto SELECCIONADO (lo hace Items3D; mientras dura, aqui no se gira la vista salvo que el
 *    puntero llegue al borde del visor). El boton derecho siempre mira.
 *  - Colision: circulo (cuerpo) contra las paredes; las puertas dejan pasar, las ventanas bloquean.
 *  - Las teclas solo actuan con el puntero sobre el visor y no se escriben en un campo de texto.
 * Se monta SOLO cuando cameraMode === 'walk' (reemplaza a OrbitControls).
 */

const SPEED = 140 // cm/s
const SPEED_FAST = 320
const LOOK_SENS = 0.0042 // rad por pixel
const MAX_PITCH = 1.45
/** Llevando un objeto: franja del borde del visor (fraccion del ancho) que gira la vista, y a que velocidad (rad/s). */
const EDGE = 0.09
const EDGE_SPEED = 1.3

const FORWARD = new Set(['KeyW', 'ArrowUp'])
const BACK = new Set(['KeyS', 'ArrowDown'])
const LEFT = new Set(['KeyA', 'ArrowLeft'])
const RIGHT = new Set(['KeyD', 'ArrowRight'])

export interface WalkStart {
  x: number
  y: number
  /** Giro en Y (rad); 0 mira hacia -Z del mundo (= -y del plano). */
  yaw: number
}

interface Props {
  walls: Wall[]
  openings: Opening[]
  items: PlacedItem[]
  start: WalkStart
}

export default function WalkControls({ walls, openings, items, start }: Props) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera
  const gl = useThree((s) => s.gl)
  const fitNonce = useScene3D((s) => s.fitNonce)
  const dragId = useScene3D((s) => s.dragId)
  // lo que se lleva en la mano no estorba el paso
  const obstacles = useMemo(() => buildObstacles(walls, openings, dragId ? items.filter((i) => i.id !== dragId) : items), [walls, openings, items, dragId])

  const obsRef = useRef(obstacles)
  useEffect(() => {
    obsRef.current = obstacles
  }, [obstacles])
  const startRef = useRef(start)
  useEffect(() => {
    startRef.current = start
  })

  const st = useRef({ x: start.x, y: start.y, yaw: start.yaw, pitch: 0, keys: new Set<string>(), fast: false, px: 0 })

  const applyCamera = () => {
    const s = st.current
    camera.position.set(s.x * CM, EYE_HEIGHT_CM * CM, s.y * CM)
    camera.rotation.set(s.pitch, s.yaw, 0, 'YXZ')
  }

  // posicion inicial al entrar y al reencuadrar (F)
  useEffect(() => {
    const s = st.current
    const p = resolveCircle({ x: startRef.current.x, y: startRef.current.y }, BODY_RADIUS, obsRef.current)
    s.x = p.x
    s.y = p.y
    s.yaw = startRef.current.yaw
    s.pitch = 0
    applyCamera()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitNonce])

  // al salir: guardar la mirada para la transicion y devolver la camara a su estado normal
  useEffect(() => {
    return () => {
      lastWalk.pos.copy(camera.position)
      camera.getWorldDirection(lastWalk.dir)
      lastWalk.valid = true
      camera.rotation.order = 'XYZ'
    }
  }, [camera])

  // teclado
  useEffect(() => {
    const s = st.current
    const onDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return
      if (!useScene3D.getState().pointerInside) return
      s.fast = e.shiftKey
      if (e.code === 'Escape') {
        // primero suelta lo que haya en la mano o seleccionado; el siguiente Esc sale del modo
        const ui = useUI.getState()
        if (e.defaultPrevented || ui.placingCatalogId) return
        e.preventDefault()
        if (ui.selection) ui.select(null)
        else ui.set({ cameraMode: 'orbit' })
        return
      }
      if (FORWARD.has(e.code) || BACK.has(e.code) || LEFT.has(e.code) || RIGHT.has(e.code)) {
        e.preventDefault()
        s.keys.add(e.code)
      }
    }
    const onUp = (e: KeyboardEvent) => {
      s.fast = e.shiftKey
      s.keys.delete(e.code)
    }
    const clear = () => {
      s.keys.clear()
      s.fast = false
    }
    window.addEventListener('keydown', onDown)
    window.addEventListener('keyup', onUp)
    window.addEventListener('blur', clear)
    const el = gl.domElement
    el.addEventListener('pointerleave', clear)
    return () => {
      window.removeEventListener('keydown', onDown)
      window.removeEventListener('keyup', onUp)
      window.removeEventListener('blur', clear)
      el.removeEventListener('pointerleave', clear)
    }
  }, [gl])

  // mirar arrastrando
  useEffect(() => {
    const el = gl.domElement
    const s = st.current
    const prevTouch = el.style.touchAction
    el.style.touchAction = 'none'
    let drag: { id: number; x: number; y: number } | null = null
    const onDown = (e: PointerEvent) => {
      if (drag || (e.button !== 0 && e.button !== 2)) return
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY }
      el.style.cursor = 'grabbing'
    }
    const onMove = (e: PointerEvent) => {
      s.px = e.clientX
      if (!drag || e.pointerId !== drag.id) return
      const dx = e.clientX - drag.x
      const dy = e.clientY - drag.y
      drag.x = e.clientX
      drag.y = e.clientY
      if (useScene3D.getState().dragging) return // se esta moviendo un objeto
      s.yaw -= dx * LOOK_SENS
      s.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, s.pitch - dy * LOOK_SENS))
    }
    const onUp = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return
      drag = null
      el.style.cursor = 'grab'
    }
    const noMenu = (e: Event) => e.preventDefault()
    el.style.cursor = 'grab'
    el.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    el.addEventListener('contextmenu', noMenu)
    return () => {
      el.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      el.removeEventListener('contextmenu', noMenu)
      el.style.touchAction = prevTouch
      el.style.cursor = ''
    }
  }, [gl])

  useFrame((_, dtRaw) => {
    const s = st.current
    const dt = Math.min(dtRaw, 0.05)
    let f = 0
    let r = 0
    for (const k of s.keys) {
      if (FORWARD.has(k)) f += 1
      else if (BACK.has(k)) f -= 1
      else if (RIGHT.has(k)) r += 1
      else if (LEFT.has(k)) r -= 1
    }
    if (f !== 0 || r !== 0) {
      const len = Math.hypot(f, r)
      const v = (s.fast ? SPEED_FAST : SPEED) * dt
      // adelante en el plano = (-sin yaw, -cos yaw); derecha = (cos yaw, -sin yaw)
      const sin = Math.sin(s.yaw)
      const cos = Math.cos(s.yaw)
      const dx = ((-sin * f + cos * r) / len) * v
      const dy = ((-cos * f - sin * r) / len) * v
      const p: Vec2 = moveWithCollision({ x: s.x, y: s.y }, { x: s.x + dx, y: s.y + dy }, BODY_RADIUS, obsRef.current)
      s.x = p.x
      s.y = p.y
    }
    if (useScene3D.getState().dragId) {
      const box = gl.domElement.getBoundingClientRect()
      const u = (s.px - box.left) / Math.max(1, box.width)
      const push = u < EDGE ? (EDGE - u) / EDGE : u > 1 - EDGE ? (1 - EDGE - u) / EDGE : 0
      s.yaw += Math.max(-1, Math.min(1, push)) * EDGE_SPEED * dt
    }
    applyCamera()
  })

  return null
}
