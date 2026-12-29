import { CircleGeometry, Color, InstancedMesh, Matrix4, Object3D, type BufferGeometry, type Material } from 'three'
import { smooth } from '../../look/noise'
import { CAR_SPECS } from './cars'
import { LAMP_REACH } from './houses'
import { LIGHTS_OFF } from './materials'
import { GROUND_Y, ROAD_Y, TRAFFIC_FADE, WALK_Y, type Layout, type Prop } from './layout'

/**
 * Objetos del vecindario como mallas instanciadas (una llamada de dibujo por modelo, no por objeto) y el tráfico.
 * Lo que se interpone entre la cámara y la casa se encoge hasta desaparecer, y vuelve al apartarse.
 */
export interface PropField {
  meshes: InstancedMesh[]
  /** Cuánto se ve cada objeto de `layout.props`: 0 = apartado de la vista, 1 = entero. */
  shown: Float32Array
  /** `cam` en el marco local (m). `houseR` = radio de la casa; 0 = no despejar la vista (modo caminar). */
  update: (cam: { x: number; y: number; z: number }, houseR: number, t: number, dt: number) => void
  setNight: (night: number) => void
  dispose: () => void
}

export interface PropAssets {
  geometry: (kind: string) => BufferGeometry
  solid: Material
  car: Material
  leaf: Material
  leafDepth: Material
  shadow: Material
  light: Material & { opacity: number }
}

/** Un objeto tapa la casa si está en el corredor cámara–casa y es más alto que la línea de visión. */
function blocksView(x: number, z: number, r: number, h: number, cam: { x: number; y: number; z: number }, houseR: number): boolean {
  if (Math.hypot(cam.x - x, cam.z - z) < r + 1.2 && cam.y < h + 1) return true
  const L = Math.hypot(cam.x, cam.z)
  if (houseR <= 0 || L <= houseR) return false
  const along = (x * cam.x + z * cam.z) / L
  if (along < 0 || along > L) return false
  const t = along / L // 0 en la casa, 1 en la cámara
  const lateral = Math.abs(x * cam.z - z * cam.x) / L
  return lateral < houseR * (1 - t) + r && h > cam.y * t - 0.3
}

const FAR = /Far$/
const TINY = 1e-4
/** Media vuelta del circuito: los coches salen de la bruma por un lado y se pierden por el otro. */
const LOOP = TRAFFIC_FADE[1]

interface Car {
  model: number
  x: number
  z: number
  rot: number
  /** Carril: sentido y velocidad; 0 = aparcado. */
  dir: number
  speed: number
  at: number
  r: number
  h: number
  seed: number
  /** Los de las entradas están sobre la losa, no sobre el asfalto. */
  lift: number
}

export function buildPropField(l: Layout, a: PropAssets, still: boolean): PropField {
  const { props } = l
  const meshes: InstancedMesh[] = []
  const color = new Color()
  const add = (g: BufferGeometry, m: Material, count: number, near: boolean) => {
    const mesh = new InstancedMesh(g, m, count)
    mesh.frustumCulled = false // la esfera envolvente cambiaría al encoger instancias
    mesh.castShadow = mesh.receiveShadow = near
    meshes.push(mesh)
    return mesh
  }

  // ---- objetos fijos
  const byKind = new Map<string, number[]>()
  props.forEach((p, i) => {
    const list = byKind.get(p.kind)
    if (list) list.push(i)
    else byKind.set(p.kind, [i])
  })
  const mesh: InstancedMesh[] = []
  const slot = new Uint16Array(props.length)
  const radius = new Float32Array(props.length)
  const height = new Float32Array(props.length)
  const base = new Float32Array(props.length)
  for (const [kind, members] of byKind) {
    const g = a.geometry(kind)
    const built = kind === 'lamp' || kind.startsWith('house')
    const near = !FAR.test(kind)
    const m = add(g, built ? a.solid : a.leaf, members.length, near)
    if (!built && near) m.customDepthMaterial = a.leafDepth
    const b = g.boundingBox!
    members.forEach((i, at) => {
      const p = props[i]
      mesh[i] = m
      slot[i] = at
      radius[i] = kind === 'lamp' ? 0.6 : 0.48 * Math.max(b.max.x - b.min.x, b.max.z - b.min.z) * p.s
      height[i] = b.max.y * p.s
      base[i] = kind === 'lamp' ? WALK_Y : GROUND_Y
      m.setColorAt(at, color.set(p.tint))
    })
  }

  // ---- coches: primero los aparcados, después los que circulan
  const onDrive = (x: number, z: number) => l.drives.some((q) => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1)
  const cars: Car[] = l.parked.map((c, i) => ({
    ...c,
    dir: 0,
    speed: 0,
    at: 0,
    r: CAR_SPECS[c.model].L / 2,
    h: CAR_SPECS[c.model].roof,
    seed: i,
    lift: onDrive(c.x, c.z) ? GROUND_Y + 0.03 - ROAD_Y : 0,
  }))
  const tints = l.parked.map((c) => c.tint)
  for (const lane of l.lanes)
    for (const c of lane.cars) {
      const k = CAR_SPECS[c.model]
      cars.push({ model: c.model, x: 0, z: lane.z, rot: (lane.dir * Math.PI) / 2, dir: lane.dir, speed: lane.speed, at: c.at, r: k.L / 2, h: k.roof, seed: cars.length * 1.7, lift: 0 })
      tints.push(c.tint)
    }
  const bodies: InstancedMesh[] = CAR_SPECS.map((_, k) => add(a.geometry(`car${k}`), a.car, cars.filter((c) => c.model === k).length, true))
  const wheels = add(a.geometry('wheel'), a.solid, cars.length * 4, true)
  const carSlot = new Uint8Array(cars.length)
  const used = CAR_SPECS.map(() => 0)
  cars.forEach((c, i) => {
    carSlot[i] = used[c.model]++
    color.set(tints[i])
    if (!c.dir) color.b += LIGHTS_OFF
    bodies[c.model].setColorAt(carSlot[i], color)
  })

  // ---- manchas: sombra de contacto y charcos de luz (farolas y faros)
  const disc = new CircleGeometry(1, 24).rotateX(-Math.PI / 2)
  const shadows = add(disc, a.shadow, props.length + cars.length, false)
  const lamps = byKind.get('lamp') ?? []
  const movers = cars.map((_, i) => i).filter((i) => cars[i].dir)
  const pools = add(disc, a.light, lamps.length + movers.length, false)
  shadows.renderOrder = 1
  pools.renderOrder = 2
  // la sombra real sólo llega a lo cercano: allí la mancha es un apoyo tenue; a lo lejos es la única
  const faint = (x: number, z: number) => 0.3 + 0.7 * smooth(16, 34, Math.hypot(x, z))
  props.forEach((p, i) => shadows.setColorAt(i, color.setScalar(faint(p.x, p.z) * (p.kind === 'lamp' ? 0.5 : 1))))
  cars.forEach((c, i) => shadows.setColorAt(props.length + i, color.setScalar(c.dir ? 0.85 : 0.5 + 0.4 * faint(c.x, c.z))))
  lamps.forEach((_, i) => pools.setColorAt(i, color.setScalar(1)))
  movers.forEach((_, i) => pools.setColorAt(lamps.length + i, color.setScalar(0.8)))

  const shown = new Float32Array(props.length).fill(1)
  const carShown = new Float32Array(cars.length).fill(1)
  const o = new Object3D()
  const lampAt = new Int16Array(props.length).fill(-1)
  lamps.forEach((i, q) => (lampAt[i] = q))

  const write = (i: number) => {
    const p: Prop = props[i]
    const k = Math.max(TINY, shown[i])
    o.position.set(p.x, base[i], p.z)
    o.rotation.set(0, p.rot, 0)
    o.scale.setScalar(p.s * k)
    o.updateMatrix()
    mesh[i].setMatrixAt(slot[i], o.matrix)
    mesh[i].instanceMatrix.needsUpdate = true
    o.position.y = base[i] + 0.012
    o.scale.setScalar(radius[i] * (p.kind.startsWith('house') ? 1.5 : 1.15) * k)
    o.updateMatrix()
    shadows.setMatrixAt(i, o.matrix)
    shadows.instanceMatrix.needsUpdate = true
    if (lampAt[i] < 0) return
    // la luz cae bajo el brazo de la farola
    o.position.set(p.x + Math.sin(p.rot) * LAMP_REACH, WALK_Y + 0.014, p.z + Math.cos(p.rot) * LAMP_REACH)
    o.scale.setScalar(5 * k)
    o.updateMatrix()
    pools.setMatrixAt(lampAt[i], o.matrix)
    pools.instanceMatrix.needsUpdate = true
  }

  const carM = new Matrix4()
  const wheelM = new Matrix4()
  const wheel = new Object3D()
  /** `spin` = giro de las ruedas (rad); `t` mueve la suspensión de los que circulan. */
  const writeCar = (i: number, k: number, spin: number, t: number) => {
    const c = cars[i]
    const spec = CAR_SPECS[c.model]
    const s = Math.max(TINY, k)
    o.position.set(c.x, ROAD_Y + c.lift, c.z)
    o.rotation.set(0, c.rot, 0)
    o.scale.setScalar(s)
    o.updateMatrix()
    carM.copy(o.matrix)
    for (let q = 0; q < 4; q++) {
      const left = q < 2
      wheel.position.set((left ? 1 : -1) * (spec.W - 0.1), spec.wheelR, spec.axles[q % 2])
      // la rueda derecha es la misma pieza girada media vuelta: rueda al revés
      wheel.rotation.set(left ? spin : -spin, left ? 0 : Math.PI, 0, 'YXZ')
      wheel.scale.setScalar(spec.wheelR)
      wheel.updateMatrix()
      wheels.setMatrixAt(i * 4 + q, wheelM.multiplyMatrices(carM, wheel.matrix))
    }
    if (c.dir) {
      // suspensión: un cabeceo mínimo sobre los baches
      const y = 0.006 * Math.sin(t * 7.3 + c.seed) + 0.004 * Math.sin(t * 11.9 + c.seed * 2)
      o.position.y += y * s
      o.rotation.set(0.0045 * Math.sin(t * 5.1 + c.seed), c.rot, 0.006 * Math.sin(t * 3.7 + c.seed), 'YXZ')
      o.updateMatrix()
    }
    bodies[c.model].setMatrixAt(carSlot[i], o.matrix)
    o.position.y = ROAD_Y + c.lift + 0.012
    o.rotation.set(0, c.rot, 0)
    o.scale.set(spec.W * 1.35 * s, 1, spec.L * 0.62 * s)
    o.updateMatrix()
    shadows.setMatrixAt(props.length + i, o.matrix)
  }
  const flush = () => {
    for (const b of bodies) b.instanceMatrix.needsUpdate = true
    wheels.instanceMatrix.needsUpdate = true
    shadows.instanceMatrix.needsUpdate = true
  }
  const drive = (t: number) => {
    for (let q = 0; q < movers.length; q++) {
      const i = movers[q]
      const c = cars[i]
      const run = (((c.at + (t * c.speed) / (2 * LOOP)) % 1) + 1) % 1
      c.x = c.dir * (run * 2 - 1) * LOOP
      const k = carShown[i] * (1 - smooth(TRAFFIC_FADE[0], TRAFFIC_FADE[1], Math.abs(c.x)))
      writeCar(i, k, (t * c.speed) / CAR_SPECS[c.model].wheelR, t)
      o.position.set(c.x + c.dir * 5.4, ROAD_Y + 0.02, c.z)
      o.scale.set(1.7 * k + TINY, 1, 4 * k + TINY)
      o.updateMatrix()
      pools.setMatrixAt(lamps.length + q, o.matrix)
    }
    pools.instanceMatrix.needsUpdate = true
  }

  props.forEach((_, i) => write(i))
  cars.forEach((c, i) => {
    if (!c.dir) writeCar(i, 1, c.seed, 0)
  })
  drive(0)
  flush()

  /** Acerca `v[i]` a su meta; devuelve si cambió. */
  const ease = (v: Float32Array, i: number, goal: number, step: number): boolean => {
    if (v[i] === goal) return false
    v[i] += (goal - v[i]) * step
    if (Math.abs(goal - v[i]) < 0.005) v[i] = goal
    return true
  }

  return {
    meshes,
    shown,
    update(cam, houseR, t, dt) {
      const step = 1 - Math.exp(-dt * 12)
      for (let i = 0; i < props.length; i++) {
        const p = props[i]
        if (ease(shown, i, blocksView(p.x, p.z, radius[i], height[i], cam, houseR) ? 0 : 1, step)) write(i)
      }
      let moved = !still
      for (let i = 0; i < cars.length; i++) {
        const c = cars[i]
        const changed = ease(carShown, i, blocksView(c.x, c.z, c.r, c.h, cam, houseR) ? 0 : 1, step)
        if (changed && !c.dir) writeCar(i, carShown[i], c.seed, 0)
        moved ||= changed
      }
      if (!moved) return
      drive(still ? 0 : t)
      flush()
    },
    setNight(night) {
      a.light.opacity = night * 0.5
      pools.visible = night > 0.02
    },
    dispose() {
      disc.dispose()
      for (const m of meshes) m.dispose()
    },
  }
}
