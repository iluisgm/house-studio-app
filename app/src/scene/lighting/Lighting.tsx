import { useFrame, useThree } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import { Object3D } from 'three'
import type { DirectionalLight } from 'three'
import { areLightsOn, CM } from '../../core/units'
import { useProject } from '../../store/useProject'
import { environmentFor } from './environment'
import SkyDome from './SkyDome'
import './softShadows'
import { computeSun, useSunState } from './sun'

export { computeSun, useSunState }
export type { SunState } from './sun'

export interface LightingProps {
  /** Caja de la casa en cm del plano, para encuadrar las sombras del sol. */
  bounds: { minX: number; minY: number; maxX: number; maxY: number; height: number }
}

/**
 * Sol, cielo y luz ambiente segun project.environment (hora del dia, norte).
 * Se monta en la RAIZ del Canvas (unidades de mundo = metros), fuera de <SceneCm>.
 */
export default function Lighting({ bounds }: LightingProps) {
  const env = useProject((s) => s.project.environment)
  const sun = useSunState()
  const indoor = areLightsOn(env)

  // encuadre de sombras: esfera que envuelve la casa (+ margen), en metros
  const frame = useMemo(() => {
    const cx = ((bounds.minX + bounds.maxX) / 2) * CM
    const cz = ((bounds.minY + bounds.maxY) / 2) * CM
    const hy = (bounds.height * CM) / 2
    const sx = ((bounds.maxX - bounds.minX) * CM) / 2
    const sz = ((bounds.maxY - bounds.minY) * CM) / 2
    const r = Math.max(4, Math.hypot(sx, sz, hy) + 2)
    return { center: [cx, hy, cz] as [number, number, number], r }
  }, [bounds.minX, bounds.minY, bounds.maxX, bounds.maxY, bounds.height])

  const target = useMemo(() => new Object3D(), [])
  useLayoutEffect(() => {
    target.position.set(...frame.center)
    target.updateMatrixWorld()
  }, [target, frame])

  // reflejos y luz del cielo; el resplandor del mapa está hacia +Z y se gira al rumbo del sol
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  useLayoutEffect(() => {
    scene.environment = environmentFor(gl, sun.elevationDeg)
    scene.environmentIntensity = sun.environment
    scene.environmentRotation.y = Math.atan2(sun.sunDirection[0], sun.sunDirection[2])
    return () => {
      scene.environment = null
    }
  }, [gl, scene, sun])

  // lo que se mueve (paredes, coches, hojas) no necesita sombra nueva en cada imagen: una de cada tres basta
  const tick = useRef(0)
  useFrame(() => {
    gl.shadowMap.autoUpdate = false
    if (tick.current++ % 3 === 0) gl.shadowMap.needsUpdate = true
  })

  // las sombras alcanzan el jardín, la calle y las casas de al lado
  const reach = frame.r + 15
  const lightRef = (l: DirectionalLight | null) => {
    if (!l) return
    const cam = l.shadow.camera
    const r = reach
    cam.left = -r
    cam.right = r
    cam.top = r
    cam.bottom = -r
    cam.near = 0.1
    cam.far = 2 * r + 12
    cam.updateProjectionMatrix()
  }

  const dist = reach + 6
  const pos: [number, number, number] = [
    frame.center[0] + sun.direction[0] * dist,
    frame.center[1] + sun.direction[1] * dist,
    frame.center[2] + sun.direction[2] * dist,
  ]
  return (
    <>
      <SkyDome sun={sun} />

      <hemisphereLight args={[sun.skyColor, sun.groundColor, sun.ambient]} />
      <primitive object={target} />
      <directionalLight
        ref={lightRef}
        position={pos}
        target={target}
        color={sun.color}
        intensity={sun.intensity}
        castShadow
        shadow-mapSize={[4096, 4096]}
        shadow-bias={-0.0003}
        shadow-normalBias={0.025}
        shadow-radius={3.5}
      />

      {/* relleno interior cálido: para que las habitaciones se lean aunque no haya lámparas colocadas */}
      {indoor ? (
        <>
          <ambientLight color="#ffd9ad" intensity={0.16} />
          <pointLight position={[frame.center[0], Math.max(1.6, frame.center[1]), frame.center[2]]} color="#ffcf99" intensity={6} distance={frame.r * 2.2} decay={1.6} />
        </>
      ) : null}
    </>
  )
}
