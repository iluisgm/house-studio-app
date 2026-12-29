/**
 * VIENTO del barrio: una sola función de ráfaga, en coordenadas de mundo, que comparten césped, flores, hojas y
 * palmas. Así se ve la misma ráfaga cruzar el jardín y mover después los árboles.
 */
export const STILL = window.matchMedia('(prefers-reduced-motion: reduce)').matches

export const windUniforms = {
  uWindT: { value: 0 },
  /** 0 = todo quieto. */
  uWindK: { value: STILL ? 0 : 1 },
}

export const WIND_PARS = /* glsl */ `
uniform float uWindT;
uniform float uWindK;
attribute vec3 aWind; // vaivén, aleteo (m) y tinte de la instancia
const vec2 WIND_DIR = vec2(0.86, 0.51);
/** Fuerza de la ráfaga en un punto del suelo, 0..1: frentes de ~18 m que avanzan a ~5 m/s, con ratos de calma. */
float windGust(vec2 p) {
  float s = dot(p, WIND_DIR);
  float c = dot(p, vec2(-WIND_DIR.y, WIND_DIR.x));
  float calm = 0.5 + 0.5 * sin(uWindT * 0.21 - s * 0.012);
  float front = 0.5 + 0.5 * sin(s * 0.34 - uWindT * 1.7 + 1.2 * sin(c * 0.16 + uWindT * 0.23));
  float fine = 0.5 + 0.5 * sin(s * 1.15 - uWindT * 3.9 + 0.9 * sin(c * 0.7));
  return (0.16 + 0.84 * front * front * (0.35 + 0.65 * calm)) * (0.76 + 0.24 * fine);
}
`

/** Desplaza el vértice. Se calcula en el mundo y se pasa a los ejes de la instancia: todas se inclinan al mismo lado. */
export const WIND_VERT = /* glsl */ `
#include <begin_vertex>
#ifdef USE_INSTANCING
{
  mat4 windM = modelMatrix * instanceMatrix;
  float windS = max(length(windM[0].xyz), 1e-5);
  vec3 windP = (windM * vec4(transformed, 1.0)).xyz;
  float gust = windGust(windP.xz);
  float bend = gust * aWind.x * (1.0 + 0.14 * sin(uWindT * 2.1 + windM[3].x * 1.7 + windM[3].z));
  float ph = dot(position, vec3(5.1, 3.7, 6.3)) + windM[3].x;
  vec3 push = vec3(WIND_DIR.x * bend, -0.3 * bend, WIND_DIR.y * bend);
  push += vec3(sin(uWindT * 4.1 + ph), 0.7 * sin(uWindT * 5.3 + ph * 1.3), cos(uWindT * 3.7 + ph * 0.8)) * (aWind.y * (0.22 + gust));
  transformed += (push * mat3(windM)) * (uWindK / windS);
}
#endif
`
