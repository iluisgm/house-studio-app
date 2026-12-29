import { useMemo } from 'react'
import { BoxGeometry, CurvePath, CylinderGeometry, LineCurve3, MeshBasicMaterial, Path, Quaternion, QuadraticBezierCurve3, TubeGeometry, Vector3 } from 'three'
import type { BufferGeometry } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { clamp } from '../core/units'
import { Ex, extrudeUp, Geo, pInt, Rod, roundedPlan, Sp } from './kit'
import type { MP } from './kit'

/**
 * Estantes de pared de alambre y tubo (`shelving`, params.style 'wire' | 'tube' | 'cage').
 * Cada armazón es UNA malla fusionada: son decenas de varillas.
 */

type P3 = [number, number, number]
/** Tramo en el plano lateral [z, y]; con `corner` es una curva hacia esa esquina. */
type Seg = [from: [number, number], to: [number, number], corner?: [number, number]]

const UP = new Vector3(0, 1, 0)

/** Varilla recta entre dos puntos. */
function rod(a: P3, b: P3, r: number): BufferGeometry {
  const from = new Vector3(...a)
  const dir = new Vector3(...b).sub(from)
  const len = Math.max(0.01, dir.length())
  const g = new CylinderGeometry(r, r, len, 7)
  g.applyQuaternion(new Quaternion().setFromUnitVectors(UP, dir.normalize()))
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2)
  return g
}

/** Alambre doblado en el plano lateral de abscisa `x`. */
function bent(x: number, segs: Seg[], r: number, sides = 6): BufferGeometry {
  const path = new CurvePath<Vector3>()
  const v = ([z, y]: [number, number]) => new Vector3(x, y, z)
  for (const [a, b, q] of segs) path.add(q ? new QuadraticBezierCurve3(v(a), v(q), v(b)) : new LineCurve3(v(a), v(b)))
  return new TubeGeometry(path, 48, r, sides)
}

const HIT = new MeshBasicMaterial({ colorWrite: false, depthWrite: false })
const HIT_BOX = new BoxGeometry(1, 1, 1)

/** Lámina invisible contra la pared: sin ella, un clic entre los alambres seleccionaría la pared y no el estante. */
function BackHit({ w, d, h }: Pick<MP, 'w' | 'd' | 'h'>) {
  return <mesh geometry={HIT_BOX} material={HIT} position={[0, h / 2, -d / 2 + 0.7]} scale={[w, h, 0.1]} />
}

/** Bandejas metálicas entre dos laterales de alambre de remate escalonado (APOTEKARE). `shelves` = bandejas. */
function TrayShelf({ w, d, h, c, params }: MP) {
  const n = pInt(params, 'shelves', 2, 1, 4)
  const rim = clamp(h * 0.07, 2, 5)
  const [sides, tray, floor] = useMemo(() => {
    const r = 0.3
    const z = [0, 0.24, 0.45, 0.66, 1].map((f) => d / 2 - r - f * (d - 2 * r)) // del frente a la pared
    const low = h * 0.07
    const step = h * 0.09
    const wires = [-w / 2 + r, w / 2 - r].flatMap((x) => {
      const yb = h - r - 0.8
      return [
        // tres arcos que suben hacia la pared; cada uno acaba en el alambre siguiente
        ...[0.82, 0.91, 1].map((f, i) => {
          const y = f * h - r
          return bent(x, [[[z[i], i ? r : low], [z[i], y - step]], [[z[i], y - step], [z[i + 1], y], [z[i], y]]], r)
        }),
        rod([x, r, z[3]], [x, h - r, z[3]], r),
        bent(x, [[[z[4], 2], [z[4], yb - 2]], [[z[4], yb - 2], [z[4] + 2, yb], [z[4], yb]], [[z[4] + 2, yb], [z[3], yb]]], r),
        // pie
        bent(x, [[[z[0], low], [z[1], r], [z[0], r]], [[z[1], r], [z[4] + 2, r]], [[z[4] + 2, r], [z[4], 2], [z[4], r]]], r),
      ]
    })
    const tw = w - 1.4
    const td = d - 1
    const ring = roundedPlan(tw, td, 2.5, 3.5)
    ring.holes.push(new Path(roundedPlan(tw - 0.8, td - 0.8, 2.2, 3.2).getPoints(8)))
    // tubos y varillas llevan índices: se pueden fusionar
    return [mergeGeometries(wires), extrudeUp(ring, rim, 0.15), extrudeUp(roundedPlan(tw - 0.4, td - 0.4, 2.3, 3.3), 0.5)]
  }, [w, d, h, rim])
  return (
    <>
      <Geo geometry={sides} at={[0, 0, 0]} c={c} m="paint" />
      {Array.from({ length: n }, (_, k) => {
        const y = h * 0.04 + (n > 1 ? (k * h * 0.55) / (n - 1) : 0)
        return (
          <group key={k}>
            <Geo geometry={tray} at={[0, y, 0]} c={c} m="paint" />
            <Geo geometry={floor} at={[0, y + 0.4, 0]} c={c} m="paint" />
          </group>
        )
      })}
      <BackHit w={w} d={d} h={h} />
    </>
  )
}

/** Armazón de tubo curvado con estante de vidrio arriba, bandeja de acero abajo y barra para toallas (FRÖSJÖN). */
function TubeShelf({ w, d, h, c, a }: MP) {
  const r = 0.75
  const ball = 1.1
  const X = w / 2 - ball
  const back = -d / 2 + ball
  const front = d / 2 - r
  const glassY = h * 0.575
  const steelY = h * 0.15
  const frame = useMemo(() => {
    const top = h * 0.885
    const g: BufferGeometry[] = []
    for (const x of [-X, X]) {
      g.push(rod([x, r, back], [x, h - ball * 1.6, back], r))
      g.push(
        bent(x, [
          [[back, top], [front - 5, top]],
          [[front - 5, top], [front, top - 6], [front, top]],
          [[front, top - 6], [front, 5]],
          [[front, 5], [front - 4, r], [front, r]],
          [[front - 4, r], [back, r]],
        ], r, 10),
      )
      // barandillas y apoyos laterales
      for (const y of [h * 0.71, h * 0.28]) g.push(rod([x, y, back], [x, y, front], 0.25))
      for (const y of [glassY, steelY]) g.push(rod([x, y, back], [x, y, front], 0.5))
    }
    for (const y of [top, r]) g.push(rod([-X, y, back], [X, y, back], y === r ? 0.6 : r))
    for (const y of [h * 0.71, h * 0.28]) g.push(rod([-X, y, back], [X, y, back], 0.25))
    for (const y of [glassY, steelY]) for (const z of [back, front]) g.push(rod([-X, y, z], [X, y, z], 0.5))
    return mergeGeometries(g)
  }, [X, back, front, h, glassY, steelY])
  return (
    <>
      <Geo geometry={frame} at={[0, 0, 0]} c={c} m="paint" />
      {[-X, X].map((x) => (
        <group key={x}>
          <Sp at={[x, h - ball, back]} r={ball} c={c} m="paint" />
          <Rod a={[x, h - ball * 2.6, back]} b={[x, h - ball * 2, back]} r={1} c={c} m="paint" />
        </group>
      ))}
      <Ex x={[-X + 0.4, X - 0.4]} y={[glassY + 0.1, glassY + 0.6]} z={[back, front]} c={a} m="glass" />
      <Ex x={[-X + 0.4, X - 0.4]} y={[steelY - 0.4, steelY + 0.5]} z={[back, front]} c={c} m="paint" />
      <BackHit w={w} d={d} h={h} />
    </>
  )
}

/** Jaula de rejilla abierta por delante y por detrás, con una tabla en medio del color `accent` (GULLHULT). */
function CageShelf({ w, d, h, c, a, params }: MP) {
  const n = pInt(params, 'shelves', 1, 0, 4)
  const r = 0.28
  const cage = useMemo(() => {
    const X = w / 2 - r
    const Z = d / 2 - r
    const g: BufferGeometry[] = []
    const loops = Math.max(3, Math.round(d / 4) + 1)
    for (let i = 0; i < loops; i++) {
      const z = -Z + (2 * Z * i) / (loops - 1)
      const rr = i === 0 || i === loops - 1 ? r : r * 0.8
      g.push(rod([-X, r, z], [-X, h - r, z], rr), rod([X, r, z], [X, h - r, z], rr))
      g.push(rod([-X, r, z], [X, r, z], rr), rod([-X, h - r, z], [X, h - r, z], rr))
    }
    const rows = Math.max(2, Math.round(h / 6.5))
    for (let i = 0; i <= rows; i++) for (const x of [-X, X]) g.push(rod([x, r + ((h - 2 * r) * i) / rows, -Z], [x, r + ((h - 2 * r) * i) / rows, Z], r * 0.8))
    const cols = Math.max(2, Math.round(w / 7))
    for (let i = 1; i < cols; i++) for (const y of [r, h - r]) g.push(rod([-X + (2 * X * i) / cols, y, -Z], [-X + (2 * X * i) / cols, y, Z], r * 0.8))
    return mergeGeometries(g)
  }, [w, d, h])
  return (
    <>
      <Geo geometry={cage} at={[0, 0, 0]} c={c} m="paint" />
      {[-1, 1].flatMap((sx) =>
        [-1, 1].flatMap((sz) => [r, h - r].map((y) => <Sp key={`${sx}${sz}${y}`} at={[sx * (w / 2 - 0.5), y === r ? 0.5 : h - 0.5, sz * (d / 2 - 0.5)]} r={0.5} c={c} m="paint" />)),
      )}
      {Array.from({ length: n }, (_, k) => {
        const y = (h * (k + 1)) / (n + 1)
        return <Ex key={k} x={[-w / 2 + 0.7, w / 2 - 0.7]} y={[y - 0.8, y + 0.8]} z={[-d / 2 + 0.2, d / 2 - 0.2]} c={a} m="wood" r={0.3} />
      })}
      <BackHit w={w} d={d} h={h} />
    </>
  )
}

export function WireShelving(props: MP) {
  if (props.params?.style === 'tube') return <TubeShelf {...props} />
  if (props.params?.style === 'cage') return <CageShelf {...props} />
  return <TrayShelf {...props} />
}
