import { ShaderChunk, type MeshStandardMaterial } from 'three'

/**
 * Cuánta luz del entorno recibe un material respecto de los demás. `material.envMapIntensity` no sirve aquí: three lo
 * ignora cuando el mapa viene de `scene.environment`.
 */
const chunk = ShaderChunk.envmap_physical_pars_fragment
if (!chunk.includes('ENV_K'))
  ShaderChunk.envmap_physical_pars_fragment = `#ifndef ENV_K\n#define ENV_K 1.0\n#endif\n${chunk.replaceAll('* envMapIntensity', '* ( envMapIntensity * ENV_K )')}`

export function reflect<T extends MeshStandardMaterial>(m: T, k: number): T {
  if (k !== 1) m.defines = { ...m.defines, ENV_K: k.toFixed(2) }
  return m
}
