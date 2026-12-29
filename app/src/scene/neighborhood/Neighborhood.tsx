import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { Fog, Vector3 } from 'three'
import type { Opening, Room, Wall } from '../../core/types'
import { CM } from '../../core/units'
import { useUI } from '../../store/useUI'
import type { Bounds } from '../cameras/CameraRig'
import { useSunState } from '../lighting/Lighting'
import { skyPalette } from '../lighting/sky'
import { useDisposable } from '../util'
import { findFrontDoor } from './layout'
import { buildAssets, buildWorld } from './world'

interface Props {
  bounds: Bounds
  rooms: Room[]
  walls: Wall[]
  openings: Opening[]
}

const Y = new Vector3(0, 1, 0)

/**
 * Entorno decorativo (sólo se ve; no se guarda ni choca con nada): jardín, calle con tráfico, casas vecinas, árboles,
 * pájaros, colinas y bruma en el horizonte. Va en la RAÍZ del Canvas (metros). La calle queda del lado de la puerta
 * principal. Aquí sólo se conecta con React; el barrio se arma en world.ts.
 */
export default function Neighborhood({ bounds, rooms, walls, openings }: Props) {
  const sun = useSunState()
  const door = useMemo(() => findFrontDoor(walls, openings, rooms), [walls, openings, rooms])
  const outX = door?.out.x ?? 0
  const outY = door?.out.y ?? 1

  // Redondeado a 1 m: el barrio no se reconstruye con cada centímetro al mover paredes.
  const cx = Math.round((bounds.minX + bounds.maxX) / 200)
  const cz = Math.round((bounds.minY + bounds.maxY) / 200)
  const halfX = Math.ceil(Math.max(bounds.maxX * CM - cx, cx - bounds.minX * CM))
  const halfZ = Math.ceil(Math.max(bounds.maxY * CM - cz, cz - bounds.minY * CM))
  const hx = outX ? halfZ : halfX
  const hz = outX ? halfX : halfZ
  const angle = Math.atan2(outX, outY)

  const assets = useDisposable(buildAssets, [])
  const world = useDisposable(() => buildWorld(assets, hx, hz), [assets, hx, hz])

  // el jardín se siembra según la planta; sólo cambia si se mueve algo de la casa
  const plan = useRef({ world: null as typeof world | null, key: '' })
  useLayoutEffect(() => {
    const key = JSON.stringify([
      cx,
      cz,
      outX,
      outY,
      walls.map((w) => [w.a, w.b, w.thickness]),
      openings.map((o) => [o.wallId, o.type, o.offset, o.width, o.sill]),
      door?.at,
    ])
    if (plan.current.world === world && plan.current.key === key) return
    plan.current = { world, key }
    world.setPlan({ walls, openings, rooms, door, bounds, center: { x: cx / CM, y: cz / CM }, out: { x: outX, y: outY } })
  }, [world, walls, openings, rooms, door, bounds, cx, cz, outX, outY])

  useLayoutEffect(() => world.setNight(sun.nightFactor), [world, sun.nightFactor])

  const local = useRef(new Vector3())
  useFrame(({ camera }, dt) => {
    const c = local.current.set(camera.position.x - cx, camera.position.y, camera.position.z - cz)
    c.applyAxisAngle(Y, -angle)
    world.update(c, useUI.getState().cameraMode === 'walk', Math.min(dt, 0.1))
  })

  return (
    <>
      <Haze elevation={sun.elevationDeg} />
      <primitive object={world.group} position={[cx, 0, cz]} rotation={[0, angle, 0]} />
    </>
  )
}

/** Bruma del horizonte: funde el suelo con el cielo. Empieza siempre más allá de la casa. */
function Haze({ elevation }: { elevation: number }) {
  const scene = useThree((s) => s.scene)
  const controls = useThree((s) => s.controls) as unknown as { target: Vector3 } | null
  const fog = useMemo(() => new Fog('#ffffff', 80, 420), [])
  useEffect(() => {
    scene.fog = fog
    return () => {
      scene.fog = null
    }
  }, [scene, fog])
  useEffect(() => {
    // el mismo color del horizonte del cielo: el suelo se funde sin línea
    fog.color.copy(skyPalette(elevation).horizon)
  }, [fog, elevation])
  useFrame(({ camera }) => {
    const d = controls ? camera.position.distanceTo(controls.target) : 0
    fog.near = 80 + d
    fog.far = 430 + d
  })
  return null
}
