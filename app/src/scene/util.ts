import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import type { Object3D } from 'three'

/** Un clic "real" (no el final de un arrastre de camara). */
export const isClick = (e: ThreeEvent<MouseEvent>) => (e.delta ?? 0) <= 4

/**
 * ¿El objeto esta realmente visible (el y sus padres)? R3F entrega eventos tambien a mallas con
 * visible=false (p. ej. paredes ocultas por el corte): los manejadores deben ignorarlas.
 */
export function isShown(obj: Object3D | null): boolean {
  for (let o = obj; o; o = o.parent) if (!o.visible) return false
  return true
}

/** useMemo para recursos de three.js que se liberan al cambiar o desmontar. */
export function useDisposable<T extends { dispose: () => void }>(factory: () => T, deps: readonly unknown[]): T {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const obj = useMemo(factory, deps)
  useEffect(() => () => obj.dispose(), [obj])
  return obj
}

/** ¿El foco esta en un campo de texto? (no capturar atajos). */
export function isTypingTarget(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false
  const tag = t.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable
}
