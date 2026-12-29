import { CircleGeometry, Group, Mesh, type BufferGeometry, type Material } from 'three'
import { carBody, carWheel } from './cars'
import { buildFauna } from './fauna'
import { buildGarden, type Plan } from './garden'
import { hillGeometry } from './horizon'
import { houseGeometry, lampPost } from './houses'
import { buildLayout, GROUND_Y } from './layout'
import { leafAtlas } from './leafAtlas'
import {
  asphaltMaterial,
  flowerMaterial,
  grassMaterial,
  groundMaterial,
  hillMaterial,
  leafDepth,
  leafMaterial,
  linesMaterial,
  slabMaterial,
  solidMaterial,
  spotMaterials,
  type Night,
} from './materials'
import { bush, farTree, flameTree, palmTree, roundTree } from './plants'
import { buildPropField } from './props'
import { lineGeometry, roadGeometry, walkGeometry } from './street'
import { STILL, windUniforms } from './wind'

/** Modelos, texturas y materiales: se crean una vez y sobreviven a los cambios de planta. */
export function buildAssets() {
  const night: Night = { value: 0 }
  const atlas = leafAtlas()
  const spots = spotMaterials()
  const mats = {
    solid: solidMaterial(night),
    car: solidMaterial(night, true),
    leaf: leafMaterial(atlas),
    leafDepth: leafDepth(atlas),
    flower: flowerMaterial(),
    grass: grassMaterial(),
    ground: groundMaterial(),
    asphalt: asphaltMaterial(),
    lines: linesMaterial(),
    slab: slabMaterial(),
    hill: hillMaterial(),
    shadow: spots.shadow,
    light: spots.light,
  }
  const make = (kind: string): BufferGeometry => {
    const n = Number(kind.slice(-1))
    if (kind.startsWith('house')) return houseGeometry(n)
    if (kind.startsWith('car')) return carBody(n)
    if (kind === 'wheel') return carWheel()
    if (kind === 'lamp') return lampPost()
    if (kind === 'bush' || kind === 'bloom') return bush(kind === 'bloom')
    if (kind.endsWith('Far')) return farTree(kind.slice(0, -3) as 'round')
    if (kind.startsWith('palm')) return palmTree(n)
    return kind.startsWith('flame') ? flameTree(n) : roundTree(n)
  }
  const cache = new Map<string, BufferGeometry>()
  return {
    night,
    mats,
    geometry(kind: string) {
      let g = cache.get(kind)
      if (!g) cache.set(kind, (g = make(kind)))
      return g
    },
    dispose() {
      cache.forEach((g) => g.dispose())
      for (const m of Object.values(mats) as Material[]) m.dispose()
      atlas.dispose()
      spots.map.dispose()
    },
  }
}
export type Assets = ReturnType<typeof buildAssets>

export const TERRAIN_R = 900

/** El barrio entero, en su marco local (metros, calle en +Z). `hx`, `hz` = media planta de la casa. */
export function buildWorld(assets: Assets, hx: number, hz: number) {
  const { mats, night } = assets
  const group = new Group()
  const layout = buildLayout(hx, hz)
  const houseR = Math.hypot(hx, hz)
  const own: BufferGeometry[] = []
  const ground = (g: BufferGeometry, m: Material) => {
    const mesh = new Mesh(g, m)
    mesh.receiveShadow = true
    own.push(g)
    group.add(mesh)
    return mesh
  }
  ground(new CircleGeometry(TERRAIN_R, 96).rotateX(-Math.PI / 2), mats.ground).position.y = GROUND_Y
  ground(roadGeometry(layout), mats.asphalt)
  ground(lineGeometry(layout), mats.lines)
  ground(walkGeometry(layout), mats.slab)
  ground(hillGeometry(layout), mats.hill).receiveShadow = false

  const field = buildPropField(layout, { geometry: assets.geometry, ...mats }, STILL)
  const garden = buildGarden(layout, houseR, mats)
  const flames = layout.props
    .map((p, at) => ({ p, at }))
    .filter(({ p }) => p.kind === 'flame0' || p.kind === 'flame1')
    .sort((a, b) => Math.hypot(a.p.x, a.p.z) - Math.hypot(b.p.x, b.p.z))
    .slice(0, 3)
    .map(({ p, at }) => ({ at, x: p.x, z: p.z, h: assets.geometry(p.kind).boundingBox!.max.y * p.s, r: 2.4 * p.s }))
  const fauna = buildFauna(flames, field.shown, STILL)
  group.add(...field.meshes, ...garden.meshes, ...fauna.meshes)
  // decorado: no recibe clics
  group.traverse((o) => {
    o.raycast = () => {}
  })

  let goal = -1
  return {
    group,
    layout,
    houseR,
    setPlan: (plan: Plan) => fauna.setFlowers(garden.setPlan(plan)),
    setNight(value: number) {
      // la primera vez, sin transición; después las ventanas se van encendiendo solas
      if (goal < 0 || STILL) night.value = value
      goal = value
    },
    /** `cam` en el marco local; `walking` = a pie no se aparta nada. */
    update(cam: { x: number; y: number; z: number }, walking: boolean, dt: number) {
      if (!STILL) windUniforms.uWindT.value += dt
      const t = windUniforms.uWindT.value
      night.value += (Math.max(0, goal) - night.value) * (1 - Math.exp(-dt * 0.9))
      field.update(cam, walking ? 0 : houseR, t, dt)
      field.setNight(night.value)
      fauna.update(t, night.value, cam.y > 34)
      // las briznas ya se han achatado del todo a 50 m
      garden.grass.visible = Math.hypot(cam.x, cam.y, cam.z) < 66
    },
    dispose() {
      own.forEach((g) => g.dispose())
      field.dispose()
      garden.dispose()
      fauna.dispose()
    },
  }
}
