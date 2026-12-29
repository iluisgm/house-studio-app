import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { Vector3 } from 'three'
import { crossesWall, wallFaces } from '../../core/geometry/wallFaces'
import { cardinalOf } from '../../core/orientation'
import type { Room, Vec2, Wall } from '../../core/types'
import { add, CM, mul, worldToPlan } from '../../core/units'
import { useProject } from '../../store/useProject'
import { loweredWalls } from '../sceneStore'
import { CUTAWAY_HEIGHT } from '../walls/Walls3D'
import './compass.css'

/** Al pie de la pared: así la letra queda en su sitio aunque el corte baje la pared. */
const LABEL_HEIGHT = 14
const FACE_GAP = 14
/** Lados más cortos que esto (cm) no llevan letra. */
const MIN_LENGTH = 45

interface Props {
  rooms: Room[]
  walls: Wall[]
  /** Ocultar las letras que quedan detrás de una pared en pie (en órbita con paredes altas). */
  occlude: boolean
}

interface Tag {
  at: Vec2
  el: HTMLSpanElement
}

const p = new Vector3()

/**
 * Letra del punto cardinal en cada pared, vista desde dentro de su habitación (va dentro del Canvas).
 * Es una capa HTML propia: `Html` de drei crea una raíz de React por etiqueta y falla al desmontarlas
 * ("Attempted to synchronously unmount a root").
 */
export default function WallLabels({ rooms, walls, occlude }: Props) {
  const northDeg = useProject((s) => s.project.environment.northDeg) || 0
  const gl = useThree((s) => s.gl)
  const labels = useMemo(
    () =>
      wallFaces(rooms, walls)
        .filter((f) => f.length >= MIN_LENGTH)
        .map((f) => ({
          at: add(f.mid, mul(f.outward, -(f.thickness / 2 + FACE_GAP))),
          text: cardinalOf(f.outward, northDeg).short,
        })),
    [rooms, walls, northDeg],
  )
  const tags = useRef<Tag[]>([])

  useEffect(() => {
    const layer = document.createElement('div')
    layer.className = 's3d-walltags'
    layer.ariaHidden = 'true'
    tags.current = labels.map(({ at, text }) => {
      const el = document.createElement('span')
      el.className = `s3d-walltag is-hidden${text === 'N' ? ' is-north' : ''}`
      el.textContent = text
      layer.append(el)
      return { at, el }
    })
    gl.domElement.parentElement?.append(layer)
    return () => {
      tags.current = []
      layer.remove()
    }
  }, [gl, labels])

  useFrame(({ camera, size }) => {
    camera.updateMatrixWorld()
    const cam = worldToPlan(camera.position)
    const camHeight = camera.position.y / CM
    for (const { at, el } of tags.current) {
      p.set(at.x * CM, LABEL_HEIGHT * CM, at.y * CM)
      const scale = Math.min(1, Math.max(0.55, 20 / camera.position.distanceTo(p))) // de lejos, más pequeñas
      p.project(camera)
      const x = ((p.x + 1) / 2) * size.width
      const y = ((1 - p.y) / 2) * size.height
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) scale(${scale.toFixed(2)})`
      // La capa no respeta la profundidad: ocultar a mano lo que tapa una pared en pie.
      el.classList.toggle('is-hidden', p.z > 1 || (occlude && isBehindWall(at, cam, camHeight, walls)))
    }
  })

  return null
}

function isBehindWall(at: Vec2, cam: Vec2, camHeight: number, walls: Wall[]): boolean {
  for (const w of walls) {
    const t = crossesWall(at, cam, w)
    if (t === null) continue
    const top = loweredWalls.has(w.id) ? CUTAWAY_HEIGHT : w.height
    if (LABEL_HEIGHT + (camHeight - LABEL_HEIGHT) * t < top) return true
  }
  return false
}
