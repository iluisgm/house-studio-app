import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { DepthTexture, HalfFloatType, Vector2, WebGLRenderTarget } from 'three'
import type { Camera, Scene, WebGLRenderer } from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { Pass } from 'three/addons/postprocessing/Pass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { useSunState } from '../lighting/Lighting'

/**
 * Dibujo final del visor: escena con antialias → oclusión ambiental (sombra suave en rincones y bajo los muebles)
 * → resplandor de las lámparas de noche → mapa de tonos. `indoor` = escena de estudio, sin hora del día. Sustituye al dibujo automático de R3F (prioridad 1).
 */
export default function PostFX({ indoor = false }: { indoor?: boolean }) {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)
  const size = useThree((s) => s.size)
  const dpr = useThree((s) => s.viewport.dpr)
  const sun = useSunState()
  const night = indoor ? 0 : sun.nightFactor

  const fx = useMemo(() => {
    const composer = new EffectComposer(gl, new WebGLRenderTarget(1, 1, { type: HalfFloatType }))
    const beauty = new ScenePass(scene, camera)
    const ao = new HouseAO(scene, camera, beauty.target)
    // en el closet todo es fino (rejilla, perchas): un radio grande lo ensucia
    ao.updateGtaoMaterial({ radius: indoor ? 0.14 : 0.4, distanceExponent: 1.3, thickness: 0.28, scale: 1.15, samples: 24, distanceFallOff: 1, screenSpaceRadius: false })
    ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 9, radiusExponent: 1.2, rings: 3, samples: 16 })
    ao.blendIntensity = indoor ? 0.7 : 0.95
    const bloom = new UnrealBloomPass(new Vector2(1, 1), 0.3, 0.5, 1.25)
    composer.addPass(beauty)
    composer.addPass(ao)
    composer.addPass(bloom)
    const output = new NightOutput()
    composer.addPass(output)
    return { composer, bloom, ao, output }
  }, [gl, scene, camera, indoor])

  useEffect(
    () => () => {
      fx.composer.passes.forEach((p) => p.dispose())
      fx.composer.dispose()
    },
    [fx],
  )

  useEffect(() => {
    fx.composer.setPixelRatio(dpr)
    fx.composer.setSize(size.width, size.height)
  }, [fx, size, dpr])

  useEffect(() => {
    // de día una pared blanca al sol pasaría el umbral: el resplandor es sólo para las luces de noche
    fx.bloom.enabled = night > 0.35
    fx.bloom.strength = 0.15 * night
    fx.output.night.value = night
  }, [fx, night])

  useFrame((_, dt) => {
    fx.composer.render(dt)
  }, 1)
  return null
}

/**
 * Mapa de tonos con vista nocturna: en penumbra el ojo apenas distingue colores y todo tira a azul. Sin esto el mapa
 * Neutral, que resta un poco de blanco, deja los tonos oscuros chillones (rojo sangre, azul eléctrico).
 */
class NightOutput extends OutputPass {
  night = { value: 0 }
  constructor() {
    super()
    this.uniforms.uNight = this.night
    this.material.fragmentShader = this.material.fragmentShader
      .replace('void main() {', 'uniform float uNight;\nvoid main() {')
      .replace(
        '// tone mapping',
        /* glsl */ `
			{
				vec3 c = max( gl_FragColor.rgb, 0.0 );
				float lum = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
				// lo que ilumina una bombilla (cálido) conserva su color
				float warm = ( c.r - c.b ) / max( max( c.r, c.g ), max( c.b, 1e-4 ) );
				float dim = uNight * ( 1.0 - smoothstep( 0.02, 0.3, lum ) ) * ( 1.0 - 0.9 * smoothstep( 0.35, 0.8, warm ) );
				c = mix( c, lum * vec3( 0.8, 0.94, 1.24 ), 0.5 * dim );
				float x = min( c.r, min( c.g, c.b ) );
				c += dim * 1.4 * ( x < 0.08 ? x - 6.25 * x * x : 0.04 );
				gl_FragColor.rgb = c;
			}`,
      )
  }
}

/** La escena, con antialias y guardando su profundidad. */
class ScenePass extends Pass {
  target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4, depthTexture: new DepthTexture(1, 1) })
  scene: Scene
  camera: Camera
  constructor(scene: Scene, camera: Camera) {
    super()
    this.scene = scene
    this.camera = camera
    this.needsSwap = false
  }
  setSize(w: number, h: number) {
    this.target.setSize(w, h)
  }
  render(renderer: WebGLRenderer) {
    renderer.setRenderTarget(this.target)
    renderer.clear()
    renderer.render(this.scene, this.camera)
  }
  dispose() {
    this.target.depthTexture?.dispose()
    this.target.dispose()
  }
}

/**
 * Oclusión a partir de la profundidad que ya dejó la escena, sin dibujarla otra vez: con cientos de muebles, repetir
 * el dibujo costaba más que todo el efecto. Los vidrios no escriben profundidad, así que no dan sombra de contacto.
 */
class HouseAO extends GTAOPass {
  source: WebGLRenderTarget
  constructor(scene: Scene, camera: Camera, source: WebGLRenderTarget) {
    super(scene, camera, 1, 1, { depthTexture: source.depthTexture! })
    this.source = source
  }
  render(renderer: WebGLRenderer, writeBuffer: WebGLRenderTarget) {
    super.render(renderer, writeBuffer, this.source, 0, false)
  }
}
