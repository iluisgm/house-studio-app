import { Vector2, Vector4 } from 'three'
import type { MeshPhysicalMaterial, MeshStandardMaterial } from 'three'
import { getSurface, type SurfaceId } from './surfaces'

/**
 * Da a un material la textura y el relieve de una superficie, proyectados en CENTÍMETROS REALES sobre el objeto
 * desde los tres ejes (triplanar). No necesita UV: sirve para cajas escaladas, cilindros, extrusiones e instancias,
 * y el grano mide lo mismo en una gaveta que en un armario. La textura se mueve con el objeto.
 */
export interface SurfaceOptions {
  /** Eje del objeto por el que corre la veta. */
  grain?: 0 | 1 | 2
  /** Cuánto cambian el tono, la aspereza y el relieve (1 = lo normal de la superficie). */
  tint?: number
  rough?: number
  relief?: number
  /** Manchas suaves de gran tamaño, para que nada se vea de un color plano. */
  macro?: number
  /** Cuánto se calientan las zonas oscuras (madera). */
  warm?: number
  /** Escala de la textura: 2 = dibujo el doble de grande. */
  scale?: number
}

const VERT_PARS = /* glsl */ `
varying vec3 vSurfP;
varying vec3 vSurfN;
`
const VERT = /* glsl */ `
{
  mat4 surfM = modelMatrix;
  #ifdef USE_INSTANCING
    surfM = modelMatrix * instanceMatrix;
  #endif
  vec3 surfS = vec3(length(surfM[0].xyz), length(surfM[1].xyz), length(surfM[2].xyz)) * 100.0;
  vSurfP = position * surfS;
  vSurfN = objectNormal / surfS;
}
`

const FRAG_PARS = /* glsl */ `
varying vec3 vSurfP;
varying vec3 vSurfN;
uniform sampler2D uSurf;
uniform vec2 uSurfScale;
uniform vec4 uSurfAmt; // tono, aspereza, relieve, manchas
uniform float uSurfWarm;
uniform mat4 modelMatrix;

float surfHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float surfNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(surfHash(i), surfHash(i + vec3(1, 0, 0)), f.x), mix(surfHash(i + vec3(0, 1, 0)), surfHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(surfHash(i + vec3(0, 0, 1)), surfHash(i + vec3(1, 0, 1)), f.x), mix(surfHash(i + vec3(0, 1, 1)), surfHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
vec4 surfTex(vec2 p, vec2 dx, vec2 dy) {
  return textureGrad(uSurf, p * uSurfScale, dx * uSurfScale, dy * uSurfScale) - 0.5;
}
/** tono y aspereza (centrados en 0) y desvío de la normal en ejes del objeto. */
void surfEval(out float tone, out float rough, out vec3 bend) {
  vec3 p = vSurfP;
  vec3 dx = dFdx(p);
  vec3 dy = dFdy(p);
  vec3 w = pow(abs(normalize(vSurfN)), vec3(6.0));
  w /= w.x + w.y + w.z;
  tone = 0.0;
  rough = 0.0;
  bend = vec3(0.0);
  if (w.x > 0.02) {
    #if SURF_GRAIN == 2
      vec4 s = surfTex(p.yz, dx.yz, dy.yz);
      bend += w.x * vec3(0.0, s.z, s.w);
    #else
      vec4 s = surfTex(p.zy, dx.zy, dy.zy);
      bend += w.x * vec3(0.0, s.w, s.z);
    #endif
    tone += w.x * s.x;
    rough += w.x * s.y;
  }
  if (w.y > 0.02) {
    #if SURF_GRAIN == 0
      vec4 s = surfTex(p.zx, dx.zx, dy.zx);
      bend += w.y * vec3(s.w, 0.0, s.z);
    #else
      vec4 s = surfTex(p.xz, dx.xz, dy.xz);
      bend += w.y * vec3(s.z, 0.0, s.w);
    #endif
    tone += w.y * s.x;
    rough += w.y * s.y;
  }
  if (w.z > 0.02) {
    #if SURF_GRAIN == 0
      vec4 s = surfTex(p.yx, dx.yx, dy.yx);
      bend += w.z * vec3(s.w, s.z, 0.0);
    #else
      vec4 s = surfTex(p.xy, dx.xy, dy.xy);
      bend += w.z * vec3(s.z, s.w, 0.0);
    #endif
    tone += w.z * s.x;
    rough += w.z * s.y;
  }
}
`

const FRAG_COLOR = /* glsl */ `
#include <map_fragment>
float surfTone, surfRough;
vec3 surfBend;
surfEval(surfTone, surfRough, surfBend);
{
  float k = 1.0 + 2.0 * surfTone * uSurfAmt.x;
  k *= 1.0 + (surfNoise(vSurfP * 0.028) + 0.5 * surfNoise(vSurfP * 0.071) - 0.75) * uSurfAmt.w;
  k = max(k, 0.05);
  diffuseColor.rgb *= mix(vec3(k), vec3(pow(k, 0.72), k, pow(k, 1.4)), uSurfWarm);
}
`
const FRAG_ROUGH = /* glsl */ `
#include <roughnessmap_fragment>
roughnessFactor = clamp(roughnessFactor * (1.0 + 2.0 * surfRough * uSurfAmt.y), 0.03, 1.0);
`
const FRAG_NORMAL = /* glsl */ `
#include <normal_fragment_maps>
{
  vec3 b = surfBend * 2.0 * uSurfAmt.z;
  vec3 bw = normalize(modelMatrix[0].xyz) * b.x + normalize(modelMatrix[1].xyz) * b.y + normalize(modelMatrix[2].xyz) * b.z;
  normal = normalize(normal + (viewMatrix * vec4(bw, 0.0)).xyz);
}
`

export function applySurface<T extends MeshStandardMaterial | MeshPhysicalMaterial>(m: T, id: SurfaceId, o: SurfaceOptions = {}): T {
  const { texture, period } = getSurface(id)
  const k = o.scale ?? 1
  const uniforms = {
    uSurf: { value: texture },
    uSurfScale: { value: new Vector2(1 / (period[0] * k), 1 / (period[1] * k)) },
    uSurfAmt: { value: new Vector4(o.tint ?? 1, o.rough ?? 1, o.relief ?? 1, o.macro ?? 0.08) },
    uSurfWarm: { value: o.warm ?? 0 },
  }
  m.defines = { ...m.defines, SURF_GRAIN: o.grain ?? 1 }
  const before = m.onBeforeCompile
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer)
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT}`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
      .replace('#include <map_fragment>', FRAG_COLOR)
      .replace('#include <roughnessmap_fragment>', FRAG_ROUGH)
      .replace('#include <normal_fragment_maps>', FRAG_NORMAL)
  }
  const key = before.toString()
  m.customProgramCacheKey = () => `surface|${key}`
  return m
}
