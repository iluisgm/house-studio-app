import { Color, DoubleSide, InstancedMesh, MeshStandardMaterial, Object3D, type BufferGeometry, type Material } from 'three'
import { random } from '../../look/noise'
import { flyerMaterial } from './materials'
import { paint, Shape, unit, type V3 } from './shape'

/** Lo que vuela: garzas que planean en círculo, mariposas sobre las flores y pétalos que caen del flamboyán. */

/** Ave de 1 m de envergadura mirando a +Z. El peso del viento (x) es el aleteo del ala. */
function bird(): BufferGeometry {
  const s = new Shape()
  const body = paint('#fbfaf4', { tint: 1 })
  const tip = paint('#8c8f94', { tint: 1 })
  s.wind = [0, 0, 1]
  s.ball(0.05, 0.05, 0.19, 0, 0, 0, body, 8, 7)
  s.tube([[0, 0.02, 0.14], [0, 0.05, 0.24], [0, 0.03, 0.31]], (i) => [0.03, 0.02, 0.022][i], 6, body)
  s.tube([[0, 0.03, 0.32], [0, 0.012, 0.41]], (i) => (i ? 0.002 : 0.011), 5, paint('#e2a23a'))
  s.tube([[0, -0.01, -0.16], [0, -0.02, -0.38]], (i) => (i ? 0.006 : 0.012), 4, paint('#3c3a38'))
  // cola en abanico
  s.flat([-0.02, 0, -0.15], [0.02, 0, -0.15], [0.07, 0, -0.29], [-0.07, 0, -0.29], [0, 1, 0], body, 0.92)
  for (const q of [1, -1]) {
    const rows: [number, number, number, number][] = [
      [0.03, 0.09, -0.09, 0.012],
      [0.16, 0.12, -0.1, 0.025],
      [0.3, 0.1, -0.1, 0.02],
      [0.42, 0.03, -0.11, 0.005],
      [0.52, -0.07, -0.13, -0.01],
    ]
    const ids = rows.map(([x, z0, z1, y], i) => {
      s.wind = [1, 0, 1]
      const p = i > 2 ? tip : body
      const n = unit([q * 0.15, 1, 0])
      return [s.v([q * x, y, z0], n, p, 1), s.v([q * x, y - 0.008, z1], n, p, 0.86)]
    })
    for (let i = 0; i + 1 < ids.length; i++) s.quad(ids[i][0], ids[i][1], ids[i + 1][1], ids[i + 1][0])
  }
  return s.build('plant')
}

/** Mariposa; quieta y suelta, también hace de pétalo. */
function butterfly(): BufferGeometry {
  const s = new Shape()
  const wing = paint('#ffffff', { tint: 1 })
  const edge = paint('#5b4a42', { tint: 1 })
  s.wind = [0, 0, 0]
  s.ball(0.0035, 0.0035, 0.014, 0, 0, 0, paint('#2b2420'), 5, 4)
  for (const q of [1, -1])
    for (const [cx, cz, rx, rz, turn] of [[0.02, 0.011, 0.02, 0.013, 0.5], [0.015, -0.011, 0.014, 0.012, -0.5]]) {
      const rim = Array.from({ length: 9 }, (_, i): V3 => {
        const a = (i / 8) * Math.PI * 2
        const x = Math.cos(a) * rx
        const z = Math.sin(a) * rz
        return [q * Math.max(0.0015, cx + x * Math.cos(turn) - z * Math.sin(turn)), 0, cz + x * Math.sin(turn) + z * Math.cos(turn)]
      })
      s.wind = [1, 0, 1]
      const c = s.v([q * cx, 0, cz], [0, 1, 0], wing, 1)
      const ids = rim.map((p) => s.v(p, [0, 1, 0], Math.abs(p[0]) > cx + rx * 0.5 ? edge : wing, 0.95))
      for (let i = 0; i < 8; i++) s.tri(c, ids[i], ids[i + 1])
    }
  return s.build('plant')
}

export interface Spot {
  x: number
  z: number
}
/** Sitio con flores y hasta dónde se alejan de él las mariposas (m), para que no crucen paredes. */
export type FlowerSpot = Spot & { r: number }

export interface Fauna {
  meshes: InstancedMesh[]
  /** Flores cercanas donde revolotean. */
  setFlowers: (list: FlowerSpot[]) => void
  /** `high` = cámara tan alta que los pájaros taparían la casa. */
  update: (t: number, night: number, high: boolean) => void
  dispose: () => void
}

const BIRDS = 13
const BUTTERFLIES = 9
const PETALS = 30

/** Flamboyán del que caen pétalos: altura, radio de la copa y su índice en `shown`. */
export type PetalTree = Spot & { h: number; r: number; at: number }

/** `shown` = cuánto se ve cada objeto del barrio: si el árbol se aparta de la vista, sus pétalos también. */
export function buildFauna(trees: PetalTree[], shown: Float32Array, still: boolean): Fauna {
  const rnd = random(99)
  const birdGeo = bird()
  const flyGeo = butterfly()
  const birdMat = flyerMaterial('bird', new MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: DoubleSide }), 0)
  const flyMat = flyerMaterial('butterfly', new MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: DoubleSide }), BUTTERFLIES)
  const birds = new InstancedMesh(birdGeo, birdMat, BIRDS)
  const flies = new InstancedMesh(flyGeo, flyMat, BUTTERFLIES + PETALS)
  // three calcula la esfera envolvente una sola vez, y éstos no paran quietos
  birds.frustumCulled = flies.frustumCulled = false
  const col = new Color()
  const pick = ['#f7a823', '#ffe27a', '#7fb8ff', '#fff3e0', '#ff7d4d']
  for (let i = 0; i < BIRDS; i++) birds.setColorAt(i, col.setScalar(0.88 + rnd() * 0.12))
  for (let i = 0; i < BUTTERFLIES + PETALS; i++) flies.setColorAt(i, i < BUTTERFLIES ? col.set(pick[i % pick.length]) : col.set(i % 2 ? '#ff5a26' : '#ff8038'))

  // formación en V abierta, con cada ave un poco a su aire
  const post = Float32Array.from({ length: BIRDS * 3 }, (_, k) => {
    const i = Math.floor(k / 3)
    const wing = Math.ceil(i / 2) * (i % 2 ? 1 : -1)
    return [wing * 2.1 + rnd() * 0.8, rnd() * 2.2 - 1.1, -Math.abs(wing) * 1.9 - rnd()][k % 3]
  })
  const seed = Float32Array.from({ length: BUTTERFLIES + PETALS }, () => rnd())
  let flowers: FlowerSpot[] = []
  const o = new Object3D()
  o.rotation.order = 'YXZ'

  return {
    meshes: [birds, flies],
    setFlowers: (list) => {
      flowers = list
    },
    update(t, night, high) {
      const day = night < 0.6
      birds.visible = !still && day && !high
      flies.visible = !still && day
      if (birds.visible) {
        // la bandada recorre un óvalo de ~90 m que se desplaza despacio
        const a = t * 0.13
        const R = 46 + 9 * Math.sin(t * 0.021)
        const cx = 14 * Math.sin(t * 0.017)
        const cz = 12 * Math.cos(t * 0.013)
        const y = 24 + 4 * Math.sin(t * 0.05)
        const hx = -Math.sin(a)
        const hz = Math.cos(a)
        const yaw = Math.atan2(hx, hz)
        for (let i = 0; i < BIRDS; i++) {
          const px = post[i * 3] + 0.7 * Math.sin(t * 0.4 + i * 1.9)
          const pz = post[i * 3 + 2] + 0.9 * Math.sin(t * 0.31 + i * 2.7)
          o.position.set(cx + Math.cos(a) * R + hz * px + hx * pz, y + post[i * 3 + 1] + 0.5 * Math.sin(t * 0.6 + i), cz + Math.sin(a) * R - hx * px + hz * pz)
          o.rotation.set(0.06 * Math.sin(t * 0.7 + i), yaw, 0.22 + 0.08 * Math.sin(t * 0.5 + i))
          o.scale.setScalar(1.25)
          o.updateMatrix()
          birds.setMatrixAt(i, o.matrix)
        }
        birds.instanceMatrix.needsUpdate = true
      }
      if (!flies.visible) return
      for (let i = 0; i < BUTTERFLIES + PETALS; i++) {
        const q = seed[i]
        if (i < BUTTERFLIES) {
          const f = flowers.length ? flowers[i % flowers.length] : null
          const s = t * (0.5 + q * 0.3) + q * 40
          const R = f?.r ?? 0
          const dx = R * (0.7 * Math.sin(s) + 0.3 * Math.sin(s * 2.7 + q * 9))
          const dz = R * (0.7 * Math.cos(s * 0.83) + 0.3 * Math.cos(s * 2.3))
          const vx = 0.7 * Math.cos(s) + 0.81 * Math.cos(s * 2.7 + q * 9)
          const vz = -0.58 * Math.sin(s * 0.83) - 0.69 * Math.sin(s * 2.3)
          o.position.set((f?.x ?? 0) + dx, 0.36 + 0.16 * Math.sin(s * 1.7) + 0.05 * Math.sin(t * 7 + i), (f?.z ?? 0) + dz)
          o.rotation.set(-0.25, Math.atan2(vx, vz), 0)
          o.scale.setScalar(f ? 1.5 : 0)
        } else {
          const tree = trees.length ? trees[i % trees.length] : null
          const fall = (t * 0.055 * (0.8 + q * 0.5) + q * 7) % 1
          const turn = Math.floor(t * 0.055 * (0.8 + q * 0.5) + q * 7)
          const a = q * 50 + turn * 2.4
          const d = Math.sqrt((q * 13 + turn * 0.37) % 1) * (tree?.r ?? 0)
          const y = (tree?.h ?? 0) * 0.68 * (1 - fall)
          o.position.set((tree?.x ?? 0) + Math.cos(a) * d + fall * 1.3 + 0.22 * Math.sin(t * 1.7 + i), y, (tree?.z ?? 0) + Math.sin(a) * d + fall * 0.8 + 0.22 * Math.cos(t * 1.4 + i))
          o.rotation.set(Math.sin(t * 1.9 + i) * 0.8, t * 1.1 + i, Math.cos(t * 1.6 + i) * 0.7)
          o.scale.setScalar(tree ? 1.5 * shown[tree.at] * Math.min(1, fall * 12, (1 - fall) * 12) : 0)
        }
        o.updateMatrix()
        flies.setMatrixAt(i, o.matrix)
      }
      flies.instanceMatrix.needsUpdate = true
    },
    dispose() {
      for (const x of [birdGeo, flyGeo, birdMat, flyMat] as (BufferGeometry | Material)[]) x.dispose()
      birds.dispose()
      flies.dispose()
    },
  }
}
