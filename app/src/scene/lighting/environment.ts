import { BackSide, Mesh, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry } from 'three'
import type { Texture, WebGLRenderer, WebGLRenderTarget } from 'three'
import { SKY_GLSL, SKY_VERT, skyPalette, skyUniforms, writeSky } from './sky'

/**
 * Mapa de entorno: lo que reflejan los materiales y la luz suave que llega de todas partes. Se dibuja aquí mismo
 * (nada se descarga) y se guarda por renderizador, porque un contexto WebGL no puede usar el mapa de otro.
 */
const FRAG = /* glsl */ `
${SKY_GLSL}
uniform float uStudio;
uniform float uTint;
float card(vec3 d, vec3 c, vec2 size) {
  vec3 n = normalize(c);
  vec3 r = normalize(cross(vec3(0, 1, 0), n));
  vec3 u = cross(n, r);
  float k = dot(d, n);
  if (k <= 0.0) return 0.0;
  vec2 p = abs(vec2(dot(d, r), dot(d, u)) / k) - size;
  return smoothstep(0.16, -0.06, max(p.x, p.y));
}
void main() {
  vec3 d = normalize(vDir);
  vec3 sky = skyColor(d);
  float lum = dot(sky, vec3(0.3, 0.55, 0.15));
  // la luz de relleno va casi neutra: un cielo azul puro cambiaría el color de los muebles
  sky = mix(vec3(lum) * vec3(1.03, 1.0, 0.95), sky, 0.24);
  // el suelo refleja casi gris: con el verde del césped entero, el acero y los espejos se ven de color aceituna
  vec3 ground = mix(vec3(dot(uGround, vec3(0.3, 0.55, 0.15))) * vec3(1.03, 1.0, 0.96), uGround, uTint);
  vec3 col = d.y > 0.0 ? sky : mix(uHorizon * 0.8, ground, smoothstep(0.0, -0.35, d.y));
  // ventanales suaves: dan el brillo alargado que delata un canto o una curva
  float w = card(d, vec3(0.8, 0.55, 0.6), vec2(0.42, 0.5)) + 0.8 * card(d, vec3(-0.9, 0.5, -0.35), vec2(0.3, 0.55)) + 0.6 * card(d, vec3(-0.2, 0.45, 1.0), vec2(0.6, 0.2));
  col += vec3(1.0, 0.97, 0.92) * w * uStudio;
  gl_FragColor = vec4(col, 1.0);
}`

const STEPS = [-20, -8, -2, 5, 16, 40]
const cache = new WeakMap<WebGLRenderer, Map<number, WebGLRenderTarget>>()

/** Mapa para una elevación del sol; `studio` = escena sin jardín (closet, miniaturas). El resplandor queda hacia +Z: girar con `scene.environmentRotation`. */
export function environmentFor(gl: WebGLRenderer, elevationDeg: number, studio = false): Texture {
  let step = STEPS[0]
  for (const s of STEPS) if (Math.abs(s - elevationDeg) < Math.abs(step - elevationDeg)) step = s
  let maps = cache.get(gl)
  if (!maps) cache.set(gl, (maps = new Map()))
  const key = studio ? step + 1000 : step
  const hit = maps.get(key)
  if (hit) return hit.texture

  const material = new ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: FRAG,
    uniforms: { ...skyUniforms(), uStudio: { value: step > 0 ? 1.5 : step > -6 ? 0.7 : 0.12 }, uTint: { value: studio ? 0 : 0.4 } },
    side: BackSide,
    depthWrite: false,
  })
  const el = (Math.max(2, step) * Math.PI) / 180
  writeSky(material.uniforms as ReturnType<typeof skyUniforms>, skyPalette(step), [0, Math.sin(el), Math.cos(el)])
  const sphere = new SphereGeometry(10, 48, 32)
  const scene = new Scene()
  scene.add(new Mesh(sphere, material))
  const pmrem = new PMREMGenerator(gl)
  const target = pmrem.fromScene(scene, 0.015, 0.1, 50)
  pmrem.dispose()
  sphere.dispose()
  material.dispose()
  maps.set(key, target)
  return target.texture
}
