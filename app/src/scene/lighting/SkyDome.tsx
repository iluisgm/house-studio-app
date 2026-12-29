import { memo, useEffect, useRef } from 'react'
import { Stars } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { BackSide, ShaderMaterial } from 'three'
import type { Group } from 'three'
import { useDisposable } from '../util'
import { SKY_GLSL, SKY_VERT, skyPalette, skyUniforms, writeSky } from './sky'
import type { SunState } from './sun'

const FRAG = /* glsl */ `
${SKY_GLSL}
uniform float uDisc;
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 5; i++) {
    s += a * vnoise(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3;
    a *= 0.5;
  }
  return s;
}
float cover(vec2 p) {
  float base = fbm(p + 0.6 * vec2(fbm(p * 0.7 + 3.1), fbm(p * 0.7 + 9.2)));
  return smoothstep(0.52, 0.86, base);
}
void main() {
  vec3 d = normalize(vDir);
  vec3 col = skyColor(d);
  if (d.y < 0.0) col = mix(uHorizon, uGround, smoothstep(0.0, -0.25, d.y) * 0.5);
  if (d.y > 0.015) {
    // cúmulos en una capa plana lejana: se aprietan hacia el horizonte, como los de verdad
    vec2 p = d.xz / (d.y + 0.16) * 1.15 + vec2(uTime * 0.006, uTime * 0.0025);
    float c = cover(p);
    if (c > 0.001) {
      float lit = cover(p + normalize(uSun.xz + 1e-4) * 0.16 + 0.02);
      vec3 tone = mix(uCloud, uCloudShade, clamp(lit * 0.75 + c * 0.25, 0.0, 1.0));
      tone += uGlow * 0.18 * pow(max(dot(d, uSun), 0.0), 8.0) * (1.0 - lit);
      col = mix(col, tone, c * smoothstep(0.015, 0.16, d.y) * 0.94);
    }
  }
  col += uGlow * uDisc * smoothstep(0.99935, 0.9997, dot(d, uSun)) * 6.0;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

const STILL = window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Cielo con nubes que avanzan despacio, sol y estrellas. Sigue a la cámara (sin paralaje). */
function SkyDome({ sun }: { sun: SunState }) {
  const far = useThree((s) => s.camera.far)
  const ref = useRef<Group>(null)
  const e = sun.elevationDeg
  const dist = Math.min(600, Math.max(20, far * 0.6))
  const material = useDisposable(
    () =>
      new ShaderMaterial({
        vertexShader: SKY_VERT,
        fragmentShader: FRAG,
        uniforms: { ...skyUniforms(), uDisc: { value: 1 } },
        side: BackSide,
        depthWrite: false,
        fog: false,
      }),
    [],
  )
  useEffect(() => {
    writeSky(material.uniforms as ReturnType<typeof skyUniforms>, skyPalette(e), sun.sunDirection)
    material.uniforms.uDisc.value = e > -3 ? 1 : 0
  }, [material, e, sun.sunDirection])

  useFrame(({ camera }, dt) => {
    ref.current?.position.copy(camera.position)
    if (!STILL) material.uniforms.uTime.value += Math.min(dt, 0.1)
  })
  return (
    <group ref={ref}>
      <mesh material={material} renderOrder={-10} frustumCulled={false} raycast={() => {}} userData={{ noAO: true }}>
        <sphereGeometry args={[dist, 48, 32]} />
      </mesh>
      {e < -4 ? <Stars radius={dist * 0.35} depth={dist * 0.05} count={2600} factor={Math.max(2, dist / 90)} saturation={0.2} fade speed={0.4} /> : null}
    </group>
  )
}
export default memo(SkyDome)
