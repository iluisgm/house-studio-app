import { ShaderChunk } from 'three'

/**
 * Sombras con el borde suave de verdad: three toma 5 muestras por píxel y el borde sale deshilachado; aquí son 16.
 * Se aplica al importar el módulo, antes de que se compile ningún material.
 */
const SAMPLES = 16
const chunk = ShaderChunk.shadowmap_pars_fragment
const start = chunk.indexOf('shadow = (')
const tail = ') * 0.2;'
const end = chunk.indexOf(tail, start)
if (start > 0 && end > start && chunk.slice(start, end).includes('vogelDiskSample( 4, 5, phi )')) {
  ShaderChunk.shadowmap_pars_fragment =
    chunk.slice(0, start) +
    `shadow = 0.0;
				for ( int i = 0; i < ${SAMPLES}; i ++ ) shadow += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, ${SAMPLES}, phi ) * radius, shadowCoord.z ) );
				shadow /= ${SAMPLES}.0;` +
    chunk.slice(end + tail.length)
}

/**
 * Lámparas con tamaño. Para three una luz puntual no ocupa nada, y a un palmo de una pared la quema por completo.
 * Con este sumando la intensidad deja de crecer cerca de la bombilla.
 */
ShaderChunk.lights_pars_begin = ShaderChunk.lights_pars_begin.replace(
  '1.0 / max( pow( lightDistance, decayExponent ), 0.01 )',
  '1.0 / ( pow( lightDistance, decayExponent ) + 0.7 )',
)
