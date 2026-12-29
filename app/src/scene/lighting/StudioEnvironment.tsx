import { useThree } from '@react-three/fiber'
import { useLayoutEffect } from 'react'
import { Color, DataTexture, LinearFilter, SRGBColorSpace } from 'three'
import { environmentFor } from './environment'

/** Degradado de arriba abajo. Opaco a propósito: sobre un lienzo transparente los bordes suavizados salen con halo blanco. */
function gradient(stops: [number, string][]): DataTexture {
  const N = 64
  const data = new Uint8Array(N * 4)
  const c = new Color()
  const to = new Color()
  for (let i = 0; i < N; i++) {
    const t = 1 - i / (N - 1) // la fila 0 es la de abajo
    const k = Math.max(1, stops.findIndex((s) => s[0] >= t))
    const [t0, a] = stops[k - 1]
    const [t1, b] = stops[k]
    c.set(a).convertLinearToSRGB().lerp(to.set(b).convertLinearToSRGB(), Math.min(1, Math.max(0, (t - t0) / (t1 - t0))))
    data.set([c.r * 255, c.g * 255, c.b * 255, 255], i * 4)
  }
  const tex = new DataTexture(data, 1, N)
  tex.colorSpace = SRGBColorSpace
  tex.magFilter = tex.minFilter = LinearFilter
  tex.needsUpdate = true
  return tex
}

/** Reflejos y luz suave de día para las escenas sin cielo propio (closet, miniaturas). `backdrop` = fondo de estudio. */
export default function StudioEnvironment({ intensity = 0.6, backdrop = false }: { intensity?: number; backdrop?: boolean }) {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  useLayoutEffect(() => {
    scene.environment = environmentFor(gl, 40, true)
    scene.environmentIntensity = intensity
  }, [gl, scene, intensity])
  useLayoutEffect(() => {
    if (!backdrop) return
    const tex = gradient([[0, '#c3e0f7'], [0.6, '#e2edf7'], [1, '#ece7dd']])
    scene.background = tex
    return () => {
      scene.background = null
      tex.dispose()
    }
  }, [scene, backdrop])
  return null
}
