import { useMemo } from 'react'
import { Shape, type BufferGeometry } from 'three'
import { box, extrude, fuse, lathe, move, pipe, rod, tint } from './geo'
import { DARK, Geo, isWoodColor, pInt } from './kit'
import type { MP, Vec3 } from './kit'

/** Estantes y armarios de pared de IKEA con forma propia (ver ikea.tsx). La pared queda en z = -d/2. */
const O: Vec3 = [0, 0, 0]
type R2 = [number, number]

/** Malla de alambre entre dos esquinas de un rectángulo: `u` y `v` son sus lados; `step` el paso; el borde es más grueso. */
function mesh(at: Vec3, u: Vec3, v: Vec3, step: number, r = 0.16, edge = 0.4): BufferGeometry {
  const len = (p: Vec3) => Math.hypot(...p)
  const pt = (a: number, b: number): Vec3 => [at[0] + u[0] * a + v[0] * b, at[1] + u[1] * a + v[1] * b, at[2] + u[2] * a + v[2] * b]
  const out: BufferGeometry[] = []
  const [nu, nv] = [Math.max(2, Math.round(len(u) / step)), Math.max(2, Math.round(len(v) / step))]
  for (let i = 0; i <= nu; i++) out.push(rod(pt(i / nu, 0), pt(i / nu, 1), i % nu ? r : edge, { seg: i % nu ? 6 : 10, round: !(i % nu) }))
  for (let j = 0; j <= nv; j++) out.push(rod(pt(0, j / nv), pt(1, j / nv), j % nv ? r : edge, { seg: j % nv ? 6 : 10, round: !(j % nv) }))
  return fuse(out)
}

/** Balda de rejilla en escalón (style 'meshStep'), tipo SVENSHULT: un costado baja y el otro sube. */
export function MeshStep({ w, d, h, c }: MP) {
  const g = useMemo(() => {
    const e = 0.4
    const [X, Z, y] = [w / 2 - e, d / 2 - e, h * 0.5]
    return fuse([
      mesh([-X, y, -Z], [2 * X, 0, 0], [0, 0, 2 * Z], 3.6),
      mesh([-X, e, -Z], [0, y - e, 0], [0, 0, 2 * Z], 3.6),
      mesh([X, y, -Z], [0, h - e - y, 0], [0, 0, 2 * Z], 3.6),
    ])
  }, [w, d, h])
  return <Geo geometry={g} at={O} c={c} m="metal" />
}

/** Baldas de chapa entre dos aros alargados (style 'hoopShelf'), tipo FÄRGSÄTTARE. */
export function HoopShelf({ w, d, h, c, params }: MP) {
  const n = pInt(params, 'shelves', 3, 1, 6)
  const g = useMemo(() => {
    const [X, Z] = [w / 2, d / 2]
    const r = 0.6
    const parts: BufferGeometry[] = []
    const ys = Array.from({ length: n }, (_, i) => h * (n > 1 ? 0.14 + (0.68 * i) / (n - 1) : 0.4))
    for (const s of [-1, 1]) {
      const x = s * (X - r)
      parts.push(pipe([[x, r, Z - r], [x, h - r, Z - r], [x, h - r, -Z + r], [x, r, -Z + r]], r, Z - r - 0.05, { closed: true, sides: 12, arc: 10 }))
      for (let i = 0; i + 1 < n; i++) for (const k of [0.33, 0.66]) parts.push(rod([x, ys[i] + (ys[i + 1] - ys[i]) * k, -Z + r], [x, ys[i] + (ys[i + 1] - ys[i]) * k, Z - r], 0.32, { seg: 8 }))
    }
    for (const y of ys) {
      const [x, z]: [R2, R2] = [[-X + 1.3, X - 1.3], [-Z + 1.2, Z - 0.5]]
      parts.push(box(x, [y, y + 0.5], z, 0.12), box(x, [y - 0.6, y + 2.2], [z[1] - 0.5, z[1]], 0.15), box(x, [y - 0.6, y + 2.2], [z[0], z[0] + 0.5], 0.15))
    }
    return fuse(parts)
  }, [w, d, h, n])
  return <Geo geometry={g} at={O} c={c} m="metal" />
}

/** Balda de madera en marco blanco con perchero de clavijas (style 'pegShelf'), tipo SKOMAKARE. */
export function PegShelf({ w, d, h, c, a }: MP) {
  const g = useMemo(() => {
    const [X, Z] = [w / 2, d / 2]
    const y = h * 0.72
    const frame: BufferGeometry[] = []
    for (const s of [-1, 1]) {
      const x: R2 = s < 0 ? [-X, -X + 0.6] : [X - 0.6, X]
      frame.push(box(x, [0, h], [-Z, -Z + 3], 0.2), box(x, [y - 3, y + 0.6], [-Z, Z], 0.2), box(x, [h * 0.12, y], [Z - 3, Z], 0.2), box(x, [h * 0.12, h * 0.12 + 3], [-Z, Z], 0.2))
    }
    frame.push(box([-X + 0.6, X - 0.6], [0.6, 5], [-Z, -Z + 1.6], 0.25))
    const pegs = Array.from({ length: 4 }, (_, i) => move(lathe([[0, 0], [0.75, 0], [0.75, 4.4], [1.2, 4.7, 0.2], [1.2, 6, 0.6], [0, 6]], { seg: 18 }), [-X + (w * (i + 0.7)) / 4.4, 2.8, -Z + 1.5], [Math.PI / 2.25, 0, 0]))
    return { frame: fuse(frame), wood: fuse([box([-X + 0.65, X - 0.65], [y - 2, y], [-Z + 0.2, Z - 0.1], 0.3)]), pegs: fuse(pegs) }
  }, [w, d, h])
  return (
    <>
      <Geo geometry={g.frame} at={O} c={a} m="metal" />
      <Geo geometry={g.wood} at={O} c={c} grain={0} />
      <Geo geometry={g.pegs} at={O} c={tint(c, 1.03)} grain={2} />
    </>
  )
}

/** Balda de madera sobre bastidor de metal con dos patas contra la pared (style 'ironShelf'), tipo FJÄLLBO. */
export function IronShelf({ w, d, h, c, a }: MP) {
  const g = useMemo(() => {
    const [X, Z] = [w / 2, d / 2]
    const [t, b] = [1.8, 2.2]
    const y = h - t
    const iron = [
      box([-X, X], [y - b, y + t * 0.55], [Z - 0.5, Z], 0.1), box([-X, X], [y - b, y], [-Z, -Z + 0.5], 0.1),
      ...[-1, 1].flatMap((s) => {
        const x: R2 = s < 0 ? [-X, -X + b] : [X - b, X]
        return [box(x, [y - b, y], [-Z, Z], 0.12), box(x, [0, y], [-Z, -Z + 0.6], 0.12), box(s < 0 ? [-X, -X + 0.6] : [X - 0.6, X], [0, y], [-Z, -Z + b], 0.12)]
      }),
    ]
    return { iron: fuse(iron), wood: box([-X + 0.1, X - 0.1], [y, h], [-Z, Z - 0.55], 0.25) }
  }, [w, d, h])
  return (
    <>
      <Geo geometry={g.iron} at={O} c={a} m="metal" />
      <Geo geometry={g.wood} at={O} c={c} grain={0} />
    </>
  )
}

/** Estante de fibra trenzada en U con una balda (style 'rattan'), tipo FRYKSÅS. */
export function RattanShelf({ w, d, h, c }: MP) {
  const g = useMemo(() => {
    const [X, Z] = [w / 2, d / 2]
    const [t, r] = [1.5, Math.min(7, h * 0.26)]
    // U de esquinas curvas, vista de frente
    const s = new Shape()
    s.moveTo(-X, h)
    s.lineTo(-X, r)
    s.absarc(-X + r, r, r, Math.PI, Math.PI * 1.5, false)
    s.lineTo(X - r, 0)
    s.absarc(X - r, r, r, -Math.PI / 2, 0, false)
    s.lineTo(X, h)
    s.lineTo(X - t, h)
    s.lineTo(X - t, r)
    s.absarc(X - r, r, r - t, 0, -Math.PI / 2, true)
    s.lineTo(-X + r, t)
    s.absarc(-X + r, r, r - t, Math.PI * 1.5, Math.PI, true)
    s.lineTo(-X + t, h)
    s.closePath()
    const shelfY = h * 0.6
    const weave = fuse([extrude(s, -Z + 0.4, Z - 0.4, 0.2), box([-X + t, X - t], [shelfY - 1.4, shelfY], [-Z + 0.4, Z - 0.4], 0.4)])
    // cordones: orillas y pasadas de la trama
    const cord: BufferGeometry[] = []
    const u = (z: number, k: number): Vec3[] => [[-X + k, h - 0.7, z], [-X + k, k, z], [X - k, k, z], [X - k, h - 0.7, z]]
    for (const z of [-Z + 0.75, Z - 0.75]) cord.push(pipe(u(z, 0.75), 0.75, r - 0.7, { sides: 10, arc: 8 }), rod([-X + t, shelfY - 0.7, z], [X - t, shelfY - 0.7, z], 0.75, { seg: 10 }))
    for (const q of [-1, 1]) cord.push(rod([q * (X - 0.75), h - 0.75, -Z + 0.7], [q * (X - 0.75), h - 0.75, Z - 0.7], 0.75, { seg: 10, round: true }))
    const lines: BufferGeometry[] = []
    const n = Math.max(4, Math.round(d / 1.7))
    for (let i = 1; i < n; i++) {
      const z = -Z + (d * i) / n
      lines.push(pipe(u(z, 0.12), 0.26, r - 0.1, { sides: 6, arc: 6 }), rod([-X + t, shelfY + 0.02, z], [X - t, shelfY + 0.02, z], 0.26, { seg: 6 }))
    }
    return { weave, cord: fuse(cord), lines: fuse(lines) }
  }, [w, d, h])
  return (
    <>
      <Geo geometry={g.weave} at={O} c={tint(c, 0.82)} m="fabric" />
      <Geo geometry={g.lines} at={O} c={c} m="cotton" />
      <Geo geometry={g.cord} at={O} c={tint(c, 1.05)} m="cotton" />
    </>
  )
}

/** Armario bajo de pared (style 'mixedDoors'), tipo BOASTAD: cuerpo en `a`, dos puertas de vidrio oscuro y el resto en `c`. */
export function MixedCabinet({ w, d, h, c, a, params }: MP) {
  const n = pInt(params, 'doors', 6, 2, 10)
  const glass = pInt(params, 'glassDoors', 2, 0, n)
  const g = useMemo(() => {
    const [X, Z] = [w / 2, d / 2]
    const t = 1.6
    const dw = (w - 2 * t) / n
    const door = (i: number): R2 => [-X + t + i * dw + 0.12, -X + t + (i + 1) * dw - 0.12]
    const y: R2 = [t + 0.15, h - t - 0.15]
    const frames: BufferGeometry[] = []
    const panes: BufferGeometry[] = []
    const fronts: BufferGeometry[] = []
    for (let i = 0; i < n; i++) {
      const [x0, x1] = door(i)
      if (i >= glass) fronts.push(box([x0, x1], y, [Z - 1.9, Z - 0.2], 0.15))
      else {
        const f = 1.6
        frames.push(box([x0, x0 + f], y, [Z - 1.9, Z - 0.2], 0.12), box([x1 - f, x1], y, [Z - 1.9, Z - 0.2], 0.12), box([x0 + f, x1 - f], [y[0], y[0] + f], [Z - 1.9, Z - 0.2], 0.12), box([x0 + f, x1 - f], [y[1] - f, y[1]], [Z - 1.9, Z - 0.2], 0.12))
        panes.push(box([x0 + f, x1 - f], [y[0] + f, y[1] - f], [Z - 1.2, Z - 0.8], 0))
      }
    }
    const shell = fuse([
      box([-X, X], [h - t, h], [-Z, Z], 0.2), box([-X, X], [0, t], [-Z, Z], 0.2), box([-X, -X + t], [t, h - t], [-Z, Z], 0.15), box([X - t, X], [t, h - t], [-Z, Z], 0.15),
      box([-X + t, X - t], [t, h - t], [-Z, -Z + 0.6], 0), box([-X + t + glass * dw, X - t], [t, h - t], [-Z + 0.6, Z - 2.1], 0), ...frames,
    ])
    return { shell, panes: panes.length ? fuse(panes) : null, fronts: fronts.length ? fuse(fronts) : null }
  }, [w, d, h, n, glass])
  return (
    <>
      <Geo geometry={g.shell} at={O} c={a} m="lacquer" />
      {g.panes && <Geo geometry={g.panes} at={O} c={DARK} m="glass" />}
      {g.fronts && <Geo geometry={g.fronts} at={O} c={c} m={isWoodColor(c) ? 'wood' : 'lacquer'} grain={1} />}
    </>
  )
}
