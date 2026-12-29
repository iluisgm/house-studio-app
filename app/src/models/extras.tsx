import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import type { ReactNode } from 'react'
import { Shape } from 'three'
import type { BufferGeometry, Group } from 'three'
import { clamp } from '../core/units'
import { Body, drawerPulls, Fronts, Handles, hardware } from './carcass'
import { box, extrude, fuse, hoop, isSteel, lathe, move, rod, slab, tint } from './geo'
import { CHROME, DARK, Geo, isWoodColor, pInt } from './kit'
import type { MP, Vec3 } from './kit'
import { grid } from './parts'

/** Variantes con forma propia de algunos muebles del catálogo (redondas, en L, de techo, con ruedas). */
const O: Vec3 = [0, 0, 0]
const facing = (g: BufferGeometry, at: Vec3) => move(g, at, [Math.PI / 2, 0, 0])
const STILL = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Gira lo que lleva dentro alrededor de un eje que pasa por `at` (rad/s). Quieto si el sistema pide menos movimiento. */
export function Spin({ at, axis, speed, children }: { at: Vec3; axis: 'y' | 'z'; speed: number; children: ReactNode }) {
  const ref = useRef<Group>(null)
  useFrame((_, dt) => {
    if (ref.current && !STILL) ref.current.rotation[axis] += speed * Math.min(dt, 0.05)
  })
  return (
    <group ref={ref} position={at}>
      <group position={[-at[0], -at[1], -at[2]]}>{children}</group>
    </group>
  )
}

/* ------------------------------------------------------- ventilador de techo */
export function CeilingFan({ w, d, h, c, a }: MP) {
  const g = useMemo(() => {
    const R = Math.min(w, d) / 2
    const k = Math.min(1, R / 50, h / 30)
    const mr = Math.min(R * 0.2, 12) // motor
    const yb = h * 0.36 // plano de las aspas
    const body = fuse([
      lathe([[0, h - 5 * k], [2.2 * k, h - 5 * k, 0.6 * k], [6.5 * k, h - 1.2 * k, 2 * k], [6.5 * k, h], [0, h]], { seg: 40 }),
      lathe([[0, yb - 3 * k], [mr * 0.72, yb - 3 * k, 1 * k], [mr, yb + 1 * k, 2 * k], [mr * 0.96, yb + 6 * k, 2.4 * k], [mr * 0.4, yb + 9 * k, 1.5 * k], [0, yb + 9 * k]], { seg: 48, round: 6 }),
    ])
    const metal = [rod([0, yb + 8 * k, 0], [0, h - 4 * k, 0], 1.1 * k, { seg: 16 })]
    // pala: angosta en el herraje, ancha y redondeada en la punta
    const r0 = mr * 1.25
    const wide = clamp(R * 0.115, 1, 8.5)
    const s = new Shape()
    s.moveTo(r0, -wide * 0.62)
    s.lineTo(R - wide * 0.9, -wide)
    s.bezierCurveTo(R - 0.1, -wide, R - 0.1, wide, R - wide * 0.9, wide)
    s.lineTo(r0, wide * 0.62)
    s.closePath()
    const blade = move(extrude(s, -0.35 * k, 0.35 * k, 0.18 * k, { curve: 14 }), O, [-Math.PI / 2 + 0.2, 0, 0])
    const turn = (part: BufferGeometry) => fuse(Array.from({ length: 5 }, (_, i) => move(part, [0, yb, 0], [0, (i / 5) * Math.PI * 2, 0])))
    const arm = fuse([box([mr * 0.7, r0 + wide * 0.9], [0.4 * k, 1.1 * k], [-wide * 0.3, wide * 0.3], 0.3 * k)])
    const globe = lathe([[0, yb - 3 * k - mr * 0.62], [mr * 0.5, yb - 3 * k - mr * 0.5, mr * 0.3], [mr * 0.7, yb - 2.8 * k, mr * 0.2], [0, yb - 2.8 * k]], { seg: 36, round: 8 })
    return { body, metal: fuse(metal), blades: turn(blade), arms: turn(arm), globe }
  }, [w, d, h])
  return (
    <>
      <Geo geometry={g.body} at={O} c={c} m="lacquer" />
      <Geo geometry={g.metal} at={O} c={a} m="metal" />
      <Geo geometry={g.globe} at={O} c="#fbf6ea" m="ceramic" shadow={false} />
      <Spin at={O} axis="y" speed={2.6}>
        <Geo geometry={g.blades} at={O} c={isWoodColor(a) ? a : c} m={isWoodColor(a) ? 'wood' : 'lacquer'} />
        <Geo geometry={g.arms} at={O} c={a} m="metal" shadow={false} />
      </Spin>
    </>
  )
}

/* ------------------------------------------------------------ espejo redondo */
export function RoundMirror({ w, d, h, c }: MP) {
  const g = useMemo(() => {
    const R = w / 2
    const Z = d / 2
    const o = { seg: 96, sz: h / w }
    const ft = clamp(R * 0.07, Math.min(0.8, R * 0.2), 3)
    const zg = -Z + d * 0.45
    const at: Vec3 = [0, h / 2, 0]
    return {
      frame: facing(lathe([[R - ft * 1.4, -Z], [R, -Z, 0.2], [R, Z * 0.6, ft * 0.5], [R - ft * 0.5, Z, ft * 0.5], [R - ft, zg - 0.1]], o), at),
      back: facing(lathe([[0, -Z], [R - ft * 0.5, -Z], [R - ft * 0.5, zg - 0.4], [0, zg - 0.4]], o), at),
      glass: facing(lathe([[0, zg - 0.3], [R - ft * 0.6, zg - 0.3], [R - ft * 0.6, zg], [0, zg]], o), at),
    }
  }, [w, d, h])
  return (
    <>
      <Geo geometry={g.frame} at={O} c={c} m={isWoodColor(c) ? 'wood' : 'lacquer'} />
      <Geo geometry={g.back} at={O} c={tint(c, 0.5)} m="paint" />
      <Geo geometry={g.glass} at={O} c="#eef2f3" m="mirror" shadow={false} />
    </>
  )
}

/* ------------------------------------------------------------ escritorio en L */
/** Tablero en L: un brazo al fondo y otro a la izquierda; el hueco para la silla queda al frente a la derecha. */
export function CornerDesk({ w, d, h, c, a, params }: MP) {
  const X = w / 2
  const Z = d / 2
  const arm = Math.min(60, w * 0.5, d * 0.5)
  const t = clamp(h * 0.04, h * 0.02, 3)
  const y1 = h - t
  const p = 2.4
  const pw = clamp(w * 0.28, 10, 42)
  const zf = -Z + arm - 1.8
  const list = grid([X - pw + 0.2, X - 0.4], [4.4, y1 - 0.5], 1, pInt(params, 'drawers', 3, 1, 5), 0.4)
  const g = useMemo(() => {
    const s = new Shape()
    const r = Math.min(8, arm * 0.2)
    s.moveTo(-X, -Z)
    s.lineTo(X, -Z)
    s.lineTo(X, -Z + arm)
    s.lineTo(-X + arm + r, -Z + arm)
    s.quadraticCurveTo(-X + arm, -Z + arm, -X + arm, -Z + arm + r)
    s.lineTo(-X + arm, Z)
    s.lineTo(-X, Z)
    s.closePath()
    return {
      top: slab(s, y1, h, 0.4),
      side: fuse([
        box([-X + 0.6, -X + arm - 0.6], [0, y1], [Z - p - 0.4, Z - 0.4], 0.35),
        box([-X + 0.6, -X + 0.6 + p], [0, y1], [-Z + 0.8, -Z + arm * 0.6], 0.35),
        box([-X + p, X - pw], [h * 0.42, y1], [-Z + 1.2, -Z + 2.8], 0.2),
        box([-X + 1.2, -X + 2.8], [h * 0.42, y1], [-Z + arm * 0.5, Z - p], 0.2),
      ]),
      kick: box([X - pw + 1.4, X - 1.4], [0, 4.4], [-Z + 3, zf - 5], 0),
    }
  }, [X, Z, h, y1, arm, pw, zf])
  const side = tint(c, 0.92)
  return (
    <>
      <Geo geometry={g.top} at={O} c={c} m={isWoodColor(c) ? 'wood' : 'lacquer'} grain={0} />
      <Geo geometry={g.side} at={O} c={side} m={isWoodColor(c) ? 'wood' : 'lacquer'} grain={1} />
      <Geo geometry={g.kick} at={O} c={DARK} m="paint" />
      <Body x={[X - pw, X - 0.2]} y={[4, y1 - 0.05]} zBack={-Z + 0.8} zf={zf} c={side} />
      <Fronts list={list} zf={zf} c={a} style="flat" grain={0} />
      <Handles {...drawerPulls(list)} zf={zf} c={isSteel(a) ? DARK : hardware} />
    </>
  )
}

/* ---------------------------------------------------------- carrito de cocina */
export function KitchenCart({ w, d, h, c, a }: MP) {
  const g = useMemo(() => {
    const X = w / 2
    const Z = d / 2
    const k = Math.min(1, w / 50, d / 30, h / 60)
    const wheel = 4.2 * k
    const t = 3.4 * k
    const [px, pz] = [X - 8 * k, Z - 3 * k]
    const post = 1.3 * k
    const frame: BufferGeometry[] = []
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) frame.push(rod([sx * px, wheel * 1.7, sz * pz], [sx * px, h - t + 0.1, sz * pz], post, { seg: 18 }))
    const levels = [h * 0.2, h * 0.52]
    for (const y of levels) {
      frame.push(rod([-px, y, -pz], [px, y, -pz], post * 0.65), rod([-px, y, pz], [px, y, pz], post * 0.65), rod([-px, y, -pz], [-px, y, pz], post * 0.65), rod([px, y, -pz], [px, y, pz], post * 0.65))
      // barandilla
      frame.push(rod([-px, y + 6 * k, pz], [px, y + 6 * k, pz], post * 0.4), rod([-px, y + 6 * k, -pz], [px, y + 6 * k, -pz], post * 0.4))
      for (const sx of [-1, 1]) frame.push(rod([sx * px, y + 6 * k, -pz], [sx * px, y + 6 * k, pz], post * 0.4))
    }
    // asa a la derecha
    const hy = h - t - 5 * k
    frame.push(rod([X - 1.2 * k, hy, -pz], [X - 1.2 * k, hy, pz], post * 0.9, { round: true, seg: 16 }))
    for (const sz of [-1, 1]) frame.push(rod([px, hy, sz * pz * 0.86], [X - 1.2 * k, hy, sz * pz * 0.86], post * 0.6))
    const slats: BufferGeometry[] = []
    const n = Math.max(3, Math.round(d / 7))
    for (const y of levels)
      for (let i = 0; i < n; i++) {
        const z0 = -pz + (2 * pz * i) / n
        slats.push(box([-px, px], [y + 0.4 * k, y + 2 * k], [z0 + 0.45 * k, z0 + (2 * pz) / n - 0.45 * k], 0.35 * k))
      }
    const wheels: BufferGeometry[] = []
    const forks: BufferGeometry[] = []
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        wheels.push(move(lathe([[0, -1.3 * k], [wheel * 0.92, -1.3 * k, 0.5 * k], [wheel * 0.92, 1.3 * k, 0.5 * k], [0, 1.3 * k]], { seg: 28 }), [sx * px, wheel * 0.92, sz * (pz - 0.4 * k)], [Math.PI / 2, 0, 0]))
        forks.push(box([sx * px - 1.6 * k, sx * px + 1.6 * k], [wheel * 0.9, wheel * 1.9], [sz * (pz - 0.4 * k) - 1.9 * k, sz * (pz - 0.4 * k) + 1.9 * k], 0.5 * k))
      }
    return { top: box([-X, X - 5 * k], [h - t, h], [-Z, Z], 0.9 * k), frame: fuse([...frame, ...forks]), slats: fuse(slats), wheels: fuse(wheels) }
  }, [w, d, h])
  const wood = isWoodColor(a) ? a : '#c8a97e'
  return (
    <>
      <Geo geometry={g.top} at={O} c={wood} m="wood" grain={0} />
      <Geo geometry={g.slats} at={O} c={tint(wood, 0.94)} m="wood" grain={0} />
      <Geo geometry={g.frame} at={O} c={c} m={isSteel(c) ? 'steel' : 'lacquer'} />
      <Geo geometry={g.wheels} at={O} c={DARK} m="plastic" />
    </>
  )
}

/* ----------------------------------------------------------- freidora de aire */
export function AirFryer({ w, d, h, c, a }: MP) {
  const g = useMemo(() => {
    const X = w / 2
    const reach = Math.min(4.5, d * 0.16) // asa
    const zb = -reach / 2 // centro del cuerpo: el asa cabe dentro de la medida
    const Rz = (d - reach) / 2
    const sz = Rz / X
    const cut = h * 0.5
    const at: Vec3 = [0, 0, zb]
    const shell = move(lathe([[0, 0.8], [X * 0.86, 0.8, 1], [X * 0.97, h * 0.14, h * 0.1], [X, cut - 0.3, h * 0.2], [X - 0.5, cut], [X, cut + 0.3], [X * 0.96, h * 0.8, h * 0.14], [X * 0.7, h * 0.985, h * 0.1], [0, h]], { seg: 64, sz, round: 8 }), at)
    const foot = move(lathe([[0, 0], [X * 0.8, 0, 0.2], [X * 0.8, 1], [0, 1]], { seg: 40, sz }), at)
    const front = zb + Rz
    const bar = fuse([
      box([-X * 0.17, X * 0.17], [cut * 0.62, cut * 0.8], [front - 2, d / 2], Math.min(1.2, reach * 0.3)),
      box([-X * 0.1, X * 0.1], [cut * 0.24, cut * 0.72], [front + reach * 0.45, d / 2 - 0.2], 0.6),
    ])
    const dial = move(lathe([[0, 0], [X * 0.27, 0, 0.3], [X * 0.25, 1.6, 0.5], [0, 1.6]], { seg: 40 }), [0, h * 0.72, front - X * 0.12], [Math.PI / 2 - 0.22, 0, 0])
    const ring = move(hoop(O, X * 0.31, 0.28, { seg: 48 }), [0, h * 0.72, front - X * 0.115], [Math.PI / 2 - 0.22, 0, 0])
    return { shell, foot, bar, dial, ring }
  }, [w, d, h])
  return (
    <>
      <Geo geometry={g.shell} at={O} c={c} m="lacquer" />
      <Geo geometry={g.foot} at={O} c={DARK} m="plastic" />
      <Geo geometry={g.bar} at={O} c={a} m="metal" />
      <Geo geometry={g.dial} at={O} c={a} m="metal" />
      <Geo geometry={g.ring} at={O} c={CHROME} m="chrome" shadow={false} />
    </>
  )
}
