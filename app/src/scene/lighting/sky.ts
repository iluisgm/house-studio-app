import { Color, Vector3 } from 'three'

/**
 * El cielo en un solo sitio: la cúpula que se ve, los reflejos de los materiales (mapa de entorno) y la bruma del
 * horizonte salen de estos mismos colores, así todo encaja a cualquier hora.
 */
export interface SkyPalette {
  zenith: Color
  horizon: Color
  ground: Color
  /** Resplandor alrededor del sol. */
  glow: Color
  /** Color y opacidad de las nubes. */
  cloud: Color
  cloudShade: Color
}

/** [elevación del sol°, cenit, horizonte, suelo, resplandor, nube, sombra de nube] */
const STOPS: [number, string, string, string, string, string, string][] = [
  [-20, '#070c20', '#1a2750', '#0d1220', '#000000', '#222c4c', '#10172e'],
  [-8, '#152150', '#46497f', '#1b1f30', '#3a2a40', '#4a4a74', '#23284a'],
  [-2, '#2c4687', '#e08c6c', '#4a4046', '#ff7a3c', '#e79a84', '#5d5a80'],
  [5, '#4a7cc4', '#ffc695', '#83786c', '#ffa55a', '#ffdcc0', '#a893a4'],
  [16, '#4b92df', '#e9e3d6', '#a09a88', '#ffdba6', '#fff6ea', '#bcc4d2'],
  [40, '#3a86dd', '#cfe6f6', '#aeab98', '#fff0d2', '#ffffff', '#c3d1e2'],
  [90, '#2f7dd8', '#c6e2f7', '#b3b09c', '#fff6e4', '#ffffff', '#c6d4e4'],
]

export function skyPalette(elevationDeg: number): SkyPalette {
  let i = 1
  while (i < STOPS.length - 1 && elevationDeg > STOPS[i][0]) i++
  const a = STOPS[i - 1]
  const b = STOPS[i]
  const t = Math.min(1, Math.max(0, (elevationDeg - a[0]) / (b[0] - a[0])))
  const at = (k: 1 | 2 | 3 | 4 | 5 | 6) => new Color(a[k]).lerp(new Color(b[k]), t)
  return { zenith: at(1), horizon: at(2), ground: at(3), glow: at(4), cloud: at(5), cloudShade: at(6) }
}

export const skyUniforms = () => ({
  uZenith: { value: new Color() },
  uHorizon: { value: new Color() },
  uGround: { value: new Color() },
  uGlow: { value: new Color() },
  uCloud: { value: new Color() },
  uCloudShade: { value: new Color() },
  uSun: { value: new Vector3(0, 1, 0) },
  uTime: { value: 0 },
})

export function writeSky(u: ReturnType<typeof skyUniforms>, p: SkyPalette, sun: [number, number, number]) {
  u.uZenith.value.copy(p.zenith)
  u.uHorizon.value.copy(p.horizon)
  u.uGround.value.copy(p.ground)
  u.uGlow.value.copy(p.glow)
  u.uCloud.value.copy(p.cloud)
  u.uCloudShade.value.copy(p.cloudShade)
  u.uSun.value.set(...sun)
}

export const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

/** Degradado + resplandor del sol. Compartido por la cúpula y el mapa de entorno. */
export const SKY_GLSL = /* glsl */ `
uniform vec3 uZenith, uHorizon, uGround, uGlow, uCloud, uCloudShade, uSun;
uniform float uTime;
varying vec3 vDir;
vec3 skyColor(vec3 d) {
  float h = max(d.y, 0.0);
  vec3 c = mix(uHorizon, uZenith, 1.0 - exp(-h * 3.4));
  float s = max(dot(d, uSun), 0.0);
  // el atardecer tiñe todo el lado del sol; el halo sólo lo que lo rodea
  c = mix(c, uGlow, 0.5 * pow(s, 5.0) * exp(-h * 3.0));
  c += uGlow * (0.16 * pow(s, 24.0) + 0.5 * pow(s, 350.0));
  return c;
}
`
