import {
  AdditiveBlending,
  Color,
  CustomBlending,
  DataTexture,
  DoubleSide,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshBasicMaterial,
  MeshDepthMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  OneFactor,
  RGBAFormat,
  ShaderChunk,
  ZeroFactor,
  type Material,
  type Texture,
  type WebGLProgramParametersWithUniforms,
} from 'three'
import { applySurface } from '../../look/surfaceMaterial'
import { WIND_PARS, WIND_VERT, windUniforms } from './wind'

/** Color base del césped; las briznas nacen de él y el suelo lejano se funde con las colinas. */
export const LAWN = '#7fa650'

type Shader = WebGLProgramParametersWithUniforms

/** Tono del césped según el punto del mundo: lo usan el suelo y las briznas, para que sean una sola cosa. */
const LAWN_TONE = /* glsl */ `
float lawnHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float lawnNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(lawnHash(i), lawnHash(i + vec2(1, 0)), f.x), mix(lawnHash(i + vec2(0, 1)), lawnHash(i + vec2(1, 1)), f.x), f.y);
}
vec3 lawnTone(vec2 w) {
  float a = 0.6 * lawnNoise(w * 0.085) + 0.4 * lawnNoise(w * 0.31 + 7.0);
  float b = lawnNoise(w * 1.15 + 3.0);
  return mix(vec3(0.80, 0.96, 0.78), vec3(1.24, 1.10, 1.0), smoothstep(0.22, 0.8, a)) * (0.88 + 0.24 * b);
}
`

const swap = (code: string, token: string, by: string) => code.replace(token, () => by)

/**
 * Encadena un retoque de sombreador y le da su propia clave de programa. Todo el barrio ignora la luz de la casa
 * (puntual y ambiental): no tiene sombra, así que atravesaría las paredes y teñiría de naranja el jardín y las fachadas.
 */
function patch<T extends Material>(m: T, key: string, fn?: (s: Shader) => void): T {
  const before = m.onBeforeCompile
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r)
    fn?.(s)
    s.fragmentShader = swap(
      s.fragmentShader,
      '#include <lights_fragment_begin>',
      ShaderChunk.lights_fragment_begin
        .replaceAll('NUM_POINT_LIGHTS > 0', 'NUM_POINT_LIGHTS < 0')
        .replace('getAmbientLightIrradiance( ambientLightColor )', 'vec3( 0.0 )'),
    )
  }
  m.customProgramCacheKey = () => `barrio|${key}`
  return m
}

/* ------------------------------------------------------------ casas, coches, farolas */
export interface Night {
  /** 0 = día, 1 = noche; avanza suavizado para que las ventanas se enciendan una tras otra. */
  value: number
}

/** Azul por encima de 1 en el color de la instancia = luces apagadas (coches aparcados). */
export const LIGHTS_OFF = 2
const SOLID_VERT = /* glsl */ `
float lightsOn = 1.0;
#if defined( USE_COLOR )
  vColor = vec4(color, 1.0);
  #ifdef USE_INSTANCING_COLOR
    vec3 paintTone = instanceColor.rgb;
    if (paintTone.b > 1.5) { paintTone.b -= ${LIGHTS_OFF.toFixed(1)}; lightsOn = 0.0; }
    vColor.rgb *= mix(vec3(1.0), paintTone, aMat.w);
  #endif
#endif
vMat = aMat;
vEmit = vec3(0.0);
if (aGlow >= 1.0) {
  vec2 where = vec2(0.0);
  #ifdef USE_INSTANCING
    where = floor(instanceMatrix[3].xz * 4.0);
  #endif
  float h = fract(sin(dot(where, vec2(12.9898, 78.233)) + aGlow * 37.719) * 43758.5453);
  float on = h < 0.74 ? smoothstep(0.2 + h * 0.85, 0.26 + h * 0.85, uNight) : 0.0;
  float lum = dot(color, vec3(0.3, 0.55, 0.15));
  vEmit = mix(vec3(1.0, 0.56, 0.22), vec3(1.0, 0.74, 0.46), fract(h * 7.0)) * (0.5 + 1.5 * lum) * on;
} else if (aGlow > 0.0) {
  vEmit = color * (aGlow * 3.4 * uNight * lightsOn);
}
`

/** Material único de lo construido: aspereza, metal, grano, tinte y luz nocturna van en cada vértice. */
export function solidMaterial(night: Night, car = false): MeshStandardMaterial {
  const m = car
    ? new MeshPhysicalMaterial({ vertexColors: true, roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: 0.06 })
    : new MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 })
  applySurface(m, 'stucco', { macro: 0.1, relief: 0.9 })
  return patch(m, car ? 'car' : 'solid', (s) => {
    s.uniforms.uNight = night
    s.vertexShader = `attribute vec4 aMat;\nattribute float aGlow;\nuniform float uNight;\nvarying vec4 vMat;\nvarying vec3 vEmit;\n${swap(s.vertexShader, '#include <color_vertex>', SOLID_VERT)}`
    let f = `varying vec4 vMat;\nvarying vec3 vEmit;\n${s.fragmentShader}`
    f = swap(f, 'surfEval(surfTone, surfRough, surfBend);', 'surfEval(surfTone, surfRough, surfBend);\nsurfTone *= vMat.z;\nsurfRough *= vMat.z;\nsurfBend *= vMat.z;')
    f = swap(
      f,
      '#include <metalnessmap_fragment>',
      'float metalnessFactor = vMat.y;\nroughnessFactor = clamp(vMat.x * (1.0 + surfRough), 0.04, 1.0);',
    )
    f = swap(f, '#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vEmit;')
    if (car) f = swap(f, '#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= vMat.w;')
    s.fragmentShader = f
  })
}

/* ------------------------------------------------------------------------- vegetación */
const PLANT_COLOR = /* glsl */ `
#if defined( USE_COLOR )
  vColor = vec4(color, 1.0);
  #ifdef USE_INSTANCING_COLOR
    vColor.rgb *= mix(vec3(1.0), instanceColor.rgb, aWind.z);
  #endif
#endif
vThin = step(1e-5, aWind.y); // lo que aletea es hoja; lo demás, madera
`

/** Las hojas miran hacia fuera de la copa: la normal no se invierte en la cara de atrás. */
const LEAF_NORMAL = /* glsl */ `
#include <normal_fragment_begin>
normal = normalize(vNormal);
nonPerturbedNormal = normal;
`

/** Sol que atraviesa la hoja cuando se mira a contraluz. */
const LEAF_GLOW = /* glsl */ `
#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
{
  float back = pow(saturate(dot(-directLight.direction, geometryViewDir)), 3.0);
  float wrap = saturate(0.45 - 0.55 * dot(normal, directLight.direction));
  reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * vec3(0.42, 0.44, 0.2) * ((back * 0.9 + 0.22) * wrap * vThin);
}
#endif
`

function windy(s: Shader) {
  Object.assign(s.uniforms, windUniforms)
  s.vertexShader = `${WIND_PARS}\nvarying float vThin;\n${swap(swap(s.vertexShader, '#include <color_vertex>', PLANT_COLOR), '#include <begin_vertex>', WIND_VERT)}`
}

/**
 * Follaje con textura. Los bordes se suavizan con el antialias (alphaToCoverage); la mezcla sólo protege el canal
 * alfa del lienzo, que si no dejaría ver el fondo de la página por el filo de las hojas.
 */
export function leafMaterial(atlas: Texture): MeshStandardMaterial {
  const m = new MeshStandardMaterial({
    vertexColors: true,
    map: atlas,
    alphaTest: 0.42,
    alphaToCoverage: true,
    side: DoubleSide,
    roughness: 0.62,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: ZeroFactor,
    blendSrcAlpha: ZeroFactor,
    blendDstAlpha: OneFactor,
  })
  return patch(m, 'leaf', (s) => {
    windy(s)
    s.fragmentShader = `varying float vThin;\n${swap(swap(s.fragmentShader, '#include <normal_fragment_begin>', LEAF_NORMAL), '#include <lights_fragment_end>', LEAF_GLOW)}`
  })
}

/** Sombra del follaje, con el mismo viento que la malla que se ve. */
export function leafDepth(atlas: Texture): MeshDepthMaterial {
  const m = new MeshDepthMaterial({ map: atlas, alphaTest: 0.5, side: DoubleSide })
  return patch(m, 'leaf-depth', (s) => {
    Object.assign(s.uniforms, windUniforms)
    s.vertexShader = `${WIND_PARS}\n${swap(s.vertexShader, '#include <begin_vertex>', WIND_VERT)}`
  })
}

/** Flores: pétalos lisos con viento, sin textura. */
export function flowerMaterial(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: DoubleSide })
  return patch(m, 'flower', (s) => {
    windy(s)
    s.fragmentShader = `varying float vThin;\n${swap(swap(s.fragmentShader, '#include <normal_fragment_begin>', LEAF_NORMAL), '#include <lights_fragment_end>', LEAF_GLOW)}`
  })
}

/** Briznas: toman el tono del suelo donde nacen, se aclaran al pasar la ráfaga y se achatan a lo lejos. */
export function grassMaterial(): MeshStandardMaterial {
  // sin profundidad: si no, la oclusión ambiental toma cada brizna por un rincón y salpica el jardín de puntos negros
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: DoubleSide, depthWrite: false })
  return patch(m, 'grass', (s) => {
    windy(s)
    s.vertexShader = s.vertexShader
      .replace('void main() {', () => `${LAWN_TONE}\nvoid main() {`)
      .replace(
        'float bend =',
        () => `
  float away = 1.0 - smoothstep(24.0, 50.0, distance(cameraPosition, windM[3].xyz));
  transformed.y *= away;
  #if defined( USE_COLOR )
    vColor.rgb *= lawnTone(windM[3].xz) * (1.0 + 0.3 * gust * uWindK * smoothstep(0.02, 0.07, position.y));
  #endif
  float bend =`,
      )
    s.fragmentShader = `varying float vThin;\n${swap(swap(s.fragmentShader, '#include <normal_fragment_begin>', LEAF_NORMAL), '#include <lights_fragment_end>', LEAF_GLOW)}`
  })
}

/** Alas: `aWind.x` = 1 en lo que aletea. Las instancias a partir de `loose` (si hay) van sueltas, sin aletear. */
export function flyerMaterial(kind: 'bird' | 'butterfly', m: MeshStandardMaterial, loose: number): MeshStandardMaterial {
  const bird = kind === 'bird'
  // las aves alternan aleteo y planeo, cada una a su ritmo
  const angle = bird
    ? 'mix(0.1, 0.62 * sin(uWindT * 8.5 + ph), smoothstep(-0.25, 0.35, sin(uWindT * 0.45 + ph * 0.6)))'
    : `(gl_InstanceID < ${loose} ? 0.35 + 0.95 * sin(uWindT * 17.0 + ph) : 0.25)`
  return patch(m, kind, (s) => {
    Object.assign(s.uniforms, windUniforms)
    s.vertexShader = `uniform float uWindT;\nattribute vec3 aWind;\nvarying float vThin;\n${swap(
      swap(s.vertexShader, '#include <color_vertex>', PLANT_COLOR),
      '#include <begin_vertex>',
      /* glsl */ `#include <begin_vertex>
#ifdef USE_INSTANCING
if (aWind.x > 0.0) {
  float ph = float(gl_InstanceID) * 1.9;
  float w = ${angle};
  float reach = abs(transformed.x);
  transformed.x *= cos(w);
  transformed.y += reach * sin(w)${bird ? ' + max(0.0, reach - 0.28) * 0.5 * sin(w - 0.8)' : ''};
}
#endif`,
    )}`
    s.fragmentShader = `varying float vThin;\n${s.fragmentShader}`
  })
}

/* ------------------------------------------------------------------------------ suelos */
export function groundMaterial(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: LAWN, roughness: 0.96 })
  applySurface(m, 'grass', { macro: 0.12, tint: 0.85, relief: 0.8 })
  return patch(m, 'ground', (s) => {
    s.vertexShader = `varying vec2 vLawn;\n${swap(s.vertexShader, '#include <begin_vertex>', '#include <begin_vertex>\nvLawn = (modelMatrix * vec4(position, 1.0)).xz;')}`
    s.fragmentShader = swap(
      `varying vec2 vLawn;\n${s.fragmentShader.replace('void main() {', () => `${LAWN_TONE}\nvoid main() {`)}`,
      '#include <color_fragment>',
      '#include <color_fragment>\ndiffuseColor.rgb *= lawnTone(vLawn);',
    )
  })
}

export function asphaltMaterial(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.93, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
  return patch(applySurface(m, 'asphalt', { macro: 0.22, relief: 0.8 }), 'asphalt')
}

/** Pintura de tráfico: gastada, con el grano del asfalto debajo. */
export function linesMaterial(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  return patch(applySurface(m, 'asphalt', { macro: 0.3, tint: 0.7, relief: 0.6 }), 'asphalt')
}

/** Losas de hormigón: `uv` = posición en metros; juntas cada 90 cm y un tono propio por losa. */
export function slabMaterial(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.88 })
  applySurface(m, 'concrete', { macro: 0.1, tint: 1.1 })
  return patch(m, 'slab', (s) => {
    s.vertexShader = `varying vec2 vSlab;\n${swap(s.vertexShader, '#include <begin_vertex>', '#include <begin_vertex>\nvSlab = uv;')}`
    s.fragmentShader = swap(
      `varying vec2 vSlab;\n${s.fragmentShader}`,
      '#include <color_fragment>',
      /* glsl */ `#include <color_fragment>
{
  vec2 q = vSlab / 0.9;
  vec2 d = abs(fract(q - 0.5) - 0.5) * 0.9;
  vec2 px = max(fwidth(vSlab), vec2(1e-4));
  vec2 line = clamp((0.009 - d) / px + 0.5, 0.0, 1.0) * min(vec2(1.0), 0.018 / px);
  vec2 cell = floor(q);
  float tone = fract(sin(dot(cell, vec2(41.3, 289.1))) * 9173.13);
  diffuseColor.rgb *= (0.93 + 0.14 * tone) * (1.0 - 0.5 * max(line.x, line.y));
}`,
    )
  })
}

/** Copas vistas de lejos: cúpulas de ~4 m que se solapan. Devuelve (altura de la copa, tono, inclinación xz). */
const CROWNS = /* glsl */ `
varying vec3 vHill;
vec4 crowns(vec2 p) {
  vec2 i = floor(p), f = p - i;
  vec4 best = vec4(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 o = vec2(float(x), float(y));
    vec3 h = fract(sin(vec3(dot(i + o, vec2(127.1, 311.7)), dot(i + o, vec2(269.5, 183.3)), dot(i + o, vec2(419.2, 371.9)))) * 43758.5453);
    vec2 d = f - o - 0.12 - 0.76 * h.xy;
    float r = 0.42 + 0.48 * h.z;
    float dome = (1.0 - dot(d, d) / (r * r)) * (0.6 + 0.6 * r);
    if (dome > best.x) best = vec4(dome, fract(h.z * 7.0 + h.x), d / r);
  }
  return best;
}
`
export function hillMaterial(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 1 })
  return patch(m, 'hills', (s) => {
    s.vertexShader = `varying vec3 vHill;\n${swap(s.vertexShader, '#include <begin_vertex>', '#include <begin_vertex>\nvHill = (modelMatrix * vec4(position, 1.0)).xyz;')}`
    s.fragmentShader = `${CROWNS}${swap(
      swap(
        s.fragmentShader,
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
// se apaga donde una copa ocuparía menos de un par de píxeles
float hillStep = length(fwidth(vHill.xz));
float hillSharp = 1.0 - smoothstep(1.2, 4.5, hillStep);
vec4 crown = crowns(vHill.xz / 4.4 + vHill.y * 0.05);
diffuseColor.rgb *= mix(0.95, (0.72 + 0.36 * sqrt(crown.x)) * (0.82 + 0.36 * crown.y), hillSharp);
// ramas menudas: rompen el borde liso de cada copa
diffuseColor.rgb *= mix(1.0, 0.7 + 0.5 * sqrt(crowns(vHill.zx / 1.3 + vHill.y * 0.2).x), 1.0 - smoothstep(0.3, 1.3, hillStep));`,
      ),
      '#include <normal_fragment_maps>',
      /* glsl */ `#include <normal_fragment_maps>
normal = normalize(normal + (viewMatrix * vec4(crown.z, 0.0, crown.w, 0.0)).xyz * 0.42 * hillSharp);`,
    )}`
  })
}

/* ------------------------------------------------------------- manchas pintadas en el suelo */
/** Mancha redonda y difusa. */
function softSpot(): DataTexture {
  const n = 64
  const data = new Uint8Array(n * n * 4)
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const r = Math.min(1, Math.hypot(i - 31.5, j - 31.5) / 31)
      const k = 1 - r * r * (3 - 2 * r)
      data.set([255, 255, 255, Math.round(255 * k * k)], (j * n + i) * 4)
    }
  const t = new DataTexture(data, n, n, RGBAFormat)
  t.magFilter = LinearFilter
  t.minFilter = LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  return t
}

/** Sombra de contacto y charco de luz. La fuerza de cada mancha va en el rojo del color de su instancia. */
export function spotMaterials() {
  const map = softSpot()
  const o = { map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }
  const byInstance = (m: MeshBasicMaterial) =>
    patch(m, 'spot', (s) => {
      s.fragmentShader = swap(s.fragmentShader, '#include <color_fragment>', '#ifdef USE_COLOR\ndiffuseColor.a *= vColor.r;\n#endif')
    })
  return {
    map,
    shadow: byInstance(new MeshBasicMaterial({ ...o, color: new Color('#0c160b') })),
    light: byInstance(new MeshBasicMaterial({ ...o, color: new Color('#ffb45e'), opacity: 0, blending: AdditiveBlending })),
  }
}
