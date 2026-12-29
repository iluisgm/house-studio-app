import { useFrame } from '@react-three/fiber'
import { Vector3 } from 'three'
import { planBearing } from '../../core/orientation'
import { useScene3D } from '../sceneStore'

const right = new Vector3()

/** Publica en `useScene3D().viewBearing` hacia dónde mira la cámara (va dentro del Canvas). */
export default function HeadingProbe() {
  useFrame(({ camera }) => {
    // La derecha de la cámara siempre es horizontal, también mirando casi en vertical (vista desde arriba).
    right.set(1, 0, 0).applyQuaternion(camera.quaternion)
    const b = planBearing({ x: right.z, y: -right.x })
    if (Math.abs(b - useScene3D.getState().viewBearing) > 0.05) useScene3D.setState({ viewBearing: b })
  })
  return null
}
