import { Vector3 } from 'three'

/**
 * Ultima mirada del modo "Caminar": la deja WalkControls al desmontarse para que, al volver a
 * orbita / desde arriba, la transicion parta desde donde estaba el visitante.
 */
export const lastWalk: { pos: Vector3; dir: Vector3; valid: boolean } = {
  pos: new Vector3(),
  dir: new Vector3(0, 0, -1),
  valid: false,
}

/** Altura de los ojos al caminar (cm). */
export const EYE_HEIGHT_CM = 160
