import type { ReactNode } from 'react'
import { CM } from '../core/units'

/** Grupo escalado: todo lo que va dentro se modela en centimetros. */
export default function SceneCm({ children }: { children: ReactNode }) {
  return <group scale={CM}>{children}</group>
}
