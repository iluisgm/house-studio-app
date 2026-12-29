import { memo, useMemo } from 'react'
import { BufferGeometry, Color, Float32BufferAttribute, MeshStandardMaterial, ShapeUtils, Vector2 } from 'three'
import type { FloorMaterialId, Room, RoomSettings, Vec2 } from '../../core/types'
import { useDisposable } from '../util'
import { getFloorMaps, type FloorId } from '../../look/surfaces'
import { reflect } from '../../look/reflect'
import { applySurface } from '../../look/surfaceMaterial'

/**
 * Pisos y techo. Van DENTRO de <SceneCm> (cm). Poligonos del plano: (x, y) -> 3D (x, elevacion, y).
 * Los UV de los pisos estan en cm (cada textura sabe cuantos cm cubre, ver look/generate.ts).
 */

/** Poligono plano horizontal a altura 0 con UV en cm. `up` = cara visible hacia arriba (piso) o hacia abajo (techo). */
export function buildFlatGeometry(poly: Vec2[], up: boolean): BufferGeometry {
  const geo = new BufferGeometry()
  if (poly.length < 3) return geo
  const tris = ShapeUtils.triangulateShape(
    poly.map((p) => new Vector2(p.x, p.y)),
    [],
  )
  const pos: number[] = []
  const uv: number[] = []
  const nor: number[] = []
  const push = (p: Vec2) => {
    pos.push(p.x, 0, p.y)
    uv.push(p.x, p.y)
    nor.push(0, up ? 1 : -1, 0)
  }
  for (const [ia, ib, ic] of tris) {
    const a = poly[ia]
    const b = poly[ib]
    const c = poly[ic]
    // y del producto vectorial (b-a)x(c-a) con (x, z) = (x, y del plano)
    const crossY = (b.y - a.y) * (c.x - a.x) - (b.x - a.x) * (c.y - a.y)
    const wantPositive = up
    if (crossY > 0 === wantPositive) {
      push(a)
      push(b)
      push(c)
    } else {
      push(a)
      push(c)
      push(b)
    }
  }
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geo.setAttribute('normal', new Float32BufferAttribute(nor, 3))
  geo.computeBoundingSphere()
  return geo
}

interface FloorsProps {
  rooms: Room[]
  /** Caja envolvente (cm del plano), para el piso de respaldo si no hay habitaciones. */
  bounds: { minX: number; minY: number; maxX: number; maxY: number }
  roomSettings: Record<string, RoomSettings>
  defaultFloor: FloorMaterialId
}

export const boxPolygon = (b: FloorsProps['bounds']): Vec2[] => [
  { x: b.minX, y: b.minY },
  { x: b.maxX, y: b.minY },
  { x: b.maxX, y: b.maxY },
  { x: b.minX, y: b.maxY },
]

function Floors3D({ rooms, bounds, roomSettings, defaultFloor }: FloorsProps) {
  const fallback = useMemo(() => boxPolygon(bounds), [bounds])
  if (rooms.length === 0) {
    return <FloorPatch polygon={fallback} material={defaultFloor} />
  }
  return (
    <group>
      {rooms.map((r) => (
        <FloorPatch key={r.id} polygon={r.polygon} material={roomSettings[r.id]?.floor ?? defaultFloor} color={roomSettings[r.id]?.floorColor} />
      ))}
    </group>
  )
}
export default memo(Floors3D)

function FloorPatch({ polygon, material, color }: { polygon: Vec2[]; material: FloorMaterialId; color?: string }) {
  const geo = useDisposable(() => buildFlatGeometry(polygon, true), [polygon])
  const mat = useDisposable(() => {
    const id: FloorId = material in RELIEF ? material : 'marble'
    const maps = getFloorMaps(id)
    const m = new MeshStandardMaterial({ map: maps.color, normalMap: maps.normal, roughnessMap: maps.rough, roughness: 1, color: new Color(color ?? '#ffffff') })
    m.normalScale.setScalar(RELIEF[id])
    return m
  }, [material, color])
  return <mesh geometry={geo} material={mat} receiveShadow />
}

const RELIEF: Record<FloorId, number> = { marble: 0.5, wood: 0.8, tile: 0.8, concrete: 0.8, carpet: 1, vinyl: 0.6 }

/** Plafon blanco a la altura `height` (cm), visible solo desde abajo. */
export const Ceiling3D = memo(function Ceiling3D({ rooms, bounds, height }: { rooms: Room[]; bounds: FloorsProps['bounds']; height: number }) {
  const polys = useMemo(() => (rooms.length ? rooms.map((r) => ({ id: r.id, polygon: r.polygon })) : [{ id: 'box', polygon: boxPolygon(bounds) }]), [rooms, bounds])
  return (
    <group position={[0, height, 0]}>
      {polys.map((p) => (
        <CeilingPatch key={p.id} polygon={p.polygon} />
      ))}
    </group>
  )
})

function CeilingPatch({ polygon }: { polygon: Vec2[] }) {
  const geo = useDisposable(() => buildFlatGeometry(polygon, false), [polygon])
  return (
    <mesh geometry={geo} receiveShadow>
      <primitive object={ceilingMaterial()} attach="material" />
    </mesh>
  )
}

/** Mira hacia abajo: sin luz rebotada saldría marrón, así que recibe más del entorno. */
let ceiling: MeshStandardMaterial | undefined
const ceilingMaterial = () => (ceiling ??= applySurface(reflect(new MeshStandardMaterial({ color: '#f3f3fb', roughness: 0.95 }), 2.5), 'plaster', { relief: 0.7, tint: 0.4, macro: 0.01 }))
