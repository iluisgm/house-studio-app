import { MeshPhysicalMaterial, type MeshPhysicalMaterialParameters } from 'three'
import { reflect } from './reflect'

/**
 * Cristal barato: transparente casi del todo, pero con los reflejos del cielo ENTEROS (en un material transparente
 * normal el reflejo también se transparenta y el vidrio parece plástico). No usa `transmission`, que redibuja la escena.
 */
export function glassMaterial(params: MeshPhysicalMaterialParameters = {}, shine = 1.5): MeshPhysicalMaterial {
  const m = new MeshPhysicalMaterial({ color: '#dcebea', roughness: 0.03, metalness: 0, transparent: true, opacity: 0.12, depthWrite: false, ...params })
  reflect(m, shine)
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      /* glsl */ `
      {
        vec3 spec = min(totalSpecular, vec3(1.2));
        float a = diffuseColor.a;
        float s = clamp(max(spec.r, max(spec.g, spec.b)), 0.0, 1.0);
        float k = a + s * (1.0 - a);
        outgoingLight = ((outgoingLight - totalSpecular) * a + spec) / max(k, 0.001);
        diffuseColor.a = k;
      }
      #include <opaque_fragment>`,
    )
  }
  m.customProgramCacheKey = () => 'glass'
  return m
}
