import { useMemo } from 'react'
import { Path, Shape } from 'three'
import type { BufferGeometry } from 'three'
import { clamp } from '../core/units'
import { box, extrude, fuse, hoop, isSteel, lathe, miterFrame, move, rod, rrect, slab, smooth, tint, tube } from './geo'
import { CHROME, DARK, Geo } from './kit'
import type { MatKind, MP, Vec3 } from './kit'
import { CeilingFan, Spin } from './extras'
import { bars, corners, legs } from './parts'

const O: Vec3 = [0, 0, 0]
const BEZEL = '#101216'
type R2 = [number, number]

/** Chapa de electrodoméstico: acero cepillado si el color es gris, esmalte en los demás. */
const enamel = (c: string): MatKind => (isSteel(c) ? 'steel' : 'lacquer')
/** Pieza torneada (perfil a lo largo de y) tumbada para que mire al frente (+z), con base en `at`. */
const facing = (g: BufferGeometry, at: Vec3) => move(g, at, [Math.PI / 2, 0, 0])

/* -------------------------------------------------------------- pantallas */
/** Panel fino: marco de canto matado y vidrio hundido 3 mm, casi sin brillo propio. */
function Panel({ x, y, z, chin = 0, glow }: { x: R2; y: R2; z: R2; chin?: number; glow: number }) {
  const g = useMemo(() => {
    const [w, h, t] = [x[1] - x[0], y[1] - y[0], z[1] - z[0]]
    const b = clamp(Math.min(w, h) * 0.011, Math.min(w, h) * 0.005, 0.8) // marco delgado
    const lip = Math.min(0.3, t * 0.3)
    const cy = (y[0] + y[1]) / 2
    const cx = (x[0] + x[1]) / 2
    const e = Math.min(0.25, b * 0.4, t * 0.2)
    const frame = miterFrame(w, h, [[0, z[0]], [0, z[1] - e], [e, z[1]], [b - e * 0.4, z[1]], [b, z[1] - lip]], cy).map((q) => move(q, [cx, 0, 0]))
    const inner: [R2, R2] = [[x[0] + b, x[1] - b], [y[0] + b + chin, y[1] - b]]
    const back = box([x[0] + 0.05, x[1] - 0.05], [y[0] + 0.05, y[1] - 0.05], [z[0], z[1] - lip - Math.min(0.4, t * 0.3)], Math.min(0.3, t * 0.2))
    const parts = [...frame, back]
    if (chin > 0) parts.push(box([x[0] + b * 0.5, x[1] - b * 0.5], [y[0] + b * 0.5, y[0] + b + chin], [z[0] + t * 0.3, z[1] - 0.05], Math.min(0.2, t * 0.2)))
    return { body: fuse(parts), glass: box(inner[0], inner[1], [z[1] - lip - Math.min(0.5, t * 0.4), z[1] - lip], 0) }
  }, [x[0], x[1], y[0], y[1], z[0], z[1], chin])
  return (
    <>
      <Geo geometry={g.body} at={O} c={BEZEL} m="plastic" />
      <Geo geometry={g.glass} at={O} c="#07090d" m="screen" glow={glow} gc="#26364f" shadow={false} />
    </>
  )
}

/** Televisor: de pared (hasta 12 cm de fondo) con la caja de la electrónica detrás, o sobre peana. */
export function Tv({ w, d, h }: MP) {
  const X = w / 2
  const Z = d / 2
  const thin = d < 12
  const pt = Math.min(thin ? d * 0.4 : d * 0.1, 2.2) // grosor del panel
  const y0 = thin ? 0 : clamp(h * 0.09, h * 0.04, 9)
  const zp = thin ? Z : -Z + d * 0.52 // cara del panel
  const g = useMemo(() => {
    const zb = zp - pt // espalda del panel
    const H = h - y0
    const depth = thin ? zb + Z : Math.min(4.5, d * 0.2)
    // espalda abombada hacia abajo, donde va la electrónica
    const parts = [box([-X * 0.62, X * 0.62], [y0 + H * 0.08, y0 + H * 0.66], [zb - depth, zb + 0.2], Math.min(1.6, depth * 0.4))]
    if (thin) return fuse(parts)
    // peana: placa fina de esquinas redondeadas y cuello
    const bw = Math.min(X * 0.95, 34)
    parts.push(slab(rrect(bw * 2, d, Math.min(5, d * 0.2)), 0, Math.min(1.2, h * 0.02), 0.3, 8))
    parts.push(box([-Math.min(5, X * 0.2), Math.min(5, X * 0.2)], [0.5, y0 + H * 0.14], [zb - depth * 0.7, zb - depth * 0.1], 0.6))
    return fuse(parts)
  }, [X, Z, d, h, pt, y0, zp, thin])
  return (
    <>
      <Geo geometry={g} at={O} c="#1b1d21" m="plastic" />
      <Panel x={[-X, X]} y={[y0, h]} z={[zp - pt, zp]} chin={Math.min(0.9, h * 0.012)} glow={0.05} />
    </>
  )
}

export function Monitor({ w, d, h, c }: MP) {
  const X = w / 2
  const Z = d / 2
  const pt = clamp(d * 0.09, d * 0.04, 1.8)
  const y0 = clamp(h * 0.24, h * 0.1, 14)
  const zp = -Z + d * 0.42
  const g = useMemo(() => {
    const zb = zp - pt
    const H = h - y0
    const depth = Math.min(3.2, d * 0.16)
    const nw = Math.min(3.2, X * 0.2)
    return {
      back: box([-X * 0.4, X * 0.4], [y0 + H * 0.2, y0 + H * 0.74], [zb - depth, zb + 0.2], Math.min(1.4, depth * 0.45)),
      stand: fuse([
        slab(rrect(Math.min(X * 0.9, 26), d * 0.86, Math.min(4, d * 0.16), 0, d * 0.03), 0, Math.min(1, h * 0.02), 0.3, 8),
        // cuello inclinado que sube hasta el centro de la espalda
        move(box([-nw, nw], [0, y0 + H * 0.44], [-Math.min(0.8, d * 0.04), Math.min(0.8, d * 0.04)], 0.5), [0, 0.4, zb - depth - Math.min(0.9, d * 0.05)]),
        box([-nw * 0.8, nw * 0.8], [y0 + H * 0.36, y0 + H * 0.5], [zb - depth - 1, zb - depth + 0.3], 0.3),
      ]),
    }
  }, [X, d, h, pt, y0, zp])
  return (
    <>
      <Geo geometry={g.back} at={O} c="#1b1d21" m="plastic" />
      <Geo geometry={g.stand} at={O} c={isSteel(c) ? c : '#33363c'} m="metal" />
      <Panel x={[-X, X]} y={[y0, h]} z={[zp - pt, zp]} chin={Math.min(0.8, h * 0.02)} glow={0.12} />
    </>
  )
}

/* ----------------------------------------------------------------- nevera */
/** Nevera de dos puertas: chapa de cantos suaves, burlete oscuro en las juntas y tiradores tubulares. */
export function Fridge({ w, d, h, c, a, params }: MP) {
  const plan = params?.style === 'side' ? 'side' : params?.doors === 1 ? 'one' : 'two'
  const X = w / 2
  const Z = d / 2
  const reach = Math.min(3.6, d * 0.08) // lo que sobresalen los tiradores
  const zf = Z - reach
  const m = enamel(c)
  const g = useMemo(() => {
    const foot = Math.min(4, h * 0.04)
    const split = h * 0.68 // línea entre congelador (arriba) y nevera (abajo)
    const t = Math.min(5.5, d * 0.12) // grosor de puerta
    const zb = zf - t - 0.7
    const r = Math.min(1.7, w * 0.05, t * 0.4)
    const hx = X - Math.min(4.2, w * 0.1)
    const [y0, y1] = [foot, h - 0.2]
    const mid = -w * 0.08 // lado a lado: el congelador, a la izquierda, es más angosto
    const leaves: [R2, R2][] = plan === 'side' ? [[[-X, mid - 0.4], [y0, y1]], [[mid + 0.4, X], [y0, y1]]] : plan === 'one' ? [[[-X, X], [y0, y1]]] : [[[-X, X], [y0, split - 0.4]], [[-X, X], [split + 0.4, y1]]]
    const long = Math.min(48, h * 0.26)
    const grips =
      plan === 'side'
        ? [-1, 1].map((s) => ({ x: mid + s * Math.min(4.5, w * 0.06), y: h * 0.56, len: h * 0.44, vertical: true }))
        : plan === 'one'
          ? [{ x: hx, y: h * 0.62, len: long, vertical: true }]
          : [
              { x: hx, y: split - 4 - long / 2, len: long, vertical: true },
              { x: hx, y: split + 4 + Math.min(27, h * 0.15) / 2, len: Math.min(27, h * 0.15), vertical: true },
            ]
    return {
      body: box([-X, X], [foot * 0.7, h], [-Z, zb], Math.min(1, w * 0.02)),
      doors: fuse(leaves.map(([x, y]) => box(x, y, [zf - t, zf], r))),
      gasket: fuse([
        ...leaves.map(([x, y]) => box([x[0] + 0.8, x[1] - 0.8], [y[0] + 0.8, y[1] - 0.8], [zb - 0.3, zf - t + 0.3], 0)),
        // zócalo y patas niveladoras
        box([-X + 1.5, X - 1.5], [Math.min(1.2, foot * 0.4), foot], [-Z + 2, zb - 2], 0),
        ...corners(X - Math.min(5, w * 0.1), Z - Math.min(9, d * 0.18)).map(([x, z]) => move(lathe([[0, 0], [1.8, 0, 0.3], [1.4, foot, 0], [0, foot]], { seg: 16 }), [x, 0, z])),
      ]),
      handles: bars(
        grips,
        zf, reach, Math.min(0.95, reach * 0.28),
      ),
      badge: box([-X + w * 0.08, -X + w * 0.08 + Math.min(9, w * 0.16)], [h - Math.min(9, h * 0.06), h - Math.min(9, h * 0.06) + Math.min(1.5, h * 0.01)], [zf - 0.3, zf + 0.35], 0.12),
    }
  }, [X, Z, w, d, h, zf, reach, plan])
  return (
    <>
      <Geo geometry={g.gasket} at={O} c="#1b1d20" m="plastic" />
      <Geo geometry={g.body} at={O} c={tint(c, 0.8)} m={m === 'steel' ? 'metal' : m} grain={1} />
      <Geo geometry={g.doors} at={O} c={c} m={m} grain={1} />
      <Geo geometry={g.handles} at={O} c={a} m={m === 'steel' ? 'steel' : 'metal'} grain={1} />
      <Geo geometry={g.badge} at={O} c={CHROME} m="chrome" shadow={false} />
    </>
  )
}

/* ----------------------------------------------------------------- estufa */
/** Estufa de gas: parrillas de hierro sobre la placa, perillas torneadas y horno de vidrio con barra. */
export function Stove({ w, d, h, c, a }: MP) {
  const X = w / 2
  const Z = d / 2
  const reach = Math.min(3.6, d * 0.08)
  const zf = Z - reach
  const m = enamel(a)
  const g = useMemo(() => {
    const k = Math.min(1, w / 50, d / 45, h / 60)
    const grateH = 2.4 * k
    const plate = h - grateH // la parrilla corona la caja
    const topT = 2.6 * k
    const strip = clamp(h * 0.1, 4 * k, 10)
    const foot = 2.2 * k
    const drawer = foot + clamp(h * 0.12, 4 * k, 14)
    const ovenTop = plate - topT - strip
    const t = Math.min(3.6, d * 0.1)
    const seam = 0.35 * k
    const e = Math.min(0.8, t * 0.25)
    // fuegos: dos grandes en diagonal y dos medianos
    const [px, pz] = [w * 0.235, d * 0.215]
    const zc = -reach / 2
    const spots: [number, number, number][] = [[-px, zc - pz, 1], [px, zc - pz, 0.78], [-px, zc + pz, 0.78], [px, zc + pz, 1]]
    const R = Math.min(w, d) * 0.085
    const base: BufferGeometry[] = []
    const caps: BufferGeometry[] = []
    const iron: BufferGeometry[] = []
    for (const [x, z, q] of spots) {
      base.push(move(lathe([[0, 0], [R * q * 1.25, 0], [R * q * 1.25, 0.36 * k, 0.15 * k], [R * q * 0.85, 0.5 * k, 0.2 * k], [R * q * 0.8, 1.1 * k], [0, 1.1 * k]], { seg: 32 }), [x, plate - 0.02, z]))
      caps.push(move(lathe([[0, 0], [R * q * 0.74, 0, 0.1 * k], [R * q * 0.74, 0.5 * k, 0.25 * k], [0, 0.6 * k]], { seg: 32 }), [x, plate + 1.05 * k, z]))
    }
    // una parrilla por lado: marco redondeado, travesaño y dedos hacia cada fuego
    const b = 0.42 * k
    const yb = h - b
    for (const s of [-1, 1]) {
      const [gx0, gx1] = [s * px - w * 0.215, s * px + w * 0.215]
      const [gz0, gz1] = [zc - d * 0.41, zc + d * 0.41]
      const q = 1.6 * k
      iron.push(tube([[gx0 + q, yb, gz0], [gx1 - q, yb, gz0], [gx1, yb, gz0 + q], [gx1, yb, gz1 - q], [gx1 - q, yb, gz1], [gx0 + q, yb, gz1], [gx0, yb, gz1 - q], [gx0, yb, gz0 + q]], b, { closed: true, seg: 72, sides: 8 }))
      iron.push(rod([gx0, yb, zc], [gx1, yb, zc], b, { seg: 8 }))
      for (const sz of [-1, 1]) {
        const cz = zc + sz * pz
        const gap = R * 0.55
        iron.push(rod([gx0, yb, cz], [s * px - gap, yb, cz], b, { seg: 8, round: true }), rod([s * px + gap, yb, cz], [gx1, yb, cz], b, { seg: 8, round: true }))
        iron.push(rod([s * px, yb, zc], [s * px, yb, cz - sz * gap], b, { seg: 8, round: true }), rod([s * px, yb, cz + sz * gap], [s * px, yb, zc + sz * d * 0.41], b, { seg: 8, round: true }))
      }
      for (const x of [gx0 + q, gx1 - q]) for (const z of [gz0 + q * 0.4, gz1 - q * 0.4]) iron.push(rod([x, plate - 0.05, z], [x, yb, z], b * 0.9, { seg: 8 }))
    }
    const [wx, wy]: [number, R2] = [X * 0.72, [drawer + (ovenTop - drawer) * 0.16, ovenTop - (ovenTop - drawer) * 0.24]]
    const ky = ovenTop + strip * 0.5
    const kr = Math.min(2, strip * 0.26)
    const knob = lathe([[0, 0], [kr * 1.2, 0], [kr * 1.2, 0.3 * k, 0.12 * k], [kr, 0.5 * k, 0.1 * k], [kr * 0.86, reach * 0.72, 0.4 * k], [0, reach * 0.74]], { seg: 28 })
    return {
      shell: fuse([box([-X, X], [foot, plate - topT * 0.5], [-Z, zf - t - 0.3], 0.5 * k), box([-X, X], [plate - topT, plate], [-Z, zf + 0.6 * k], Math.min(0.9, topT * 0.4))]),
      dark: fuse([box([-X + 0.8 * k, X - 0.8 * k], [foot + 0.5 * k, plate - topT - 0.2 * k], [zf - t - 0.6, zf - t + 0.2], 0), ...corners(X - 4 * k, Z - 7 * k).map(([x, z]) => rod([x, 0, z], [x, foot + 0.2, z], 1.5 * k, { seg: 14 }))]),
      steel: fuse([
        box([-X + 0.2, X - 0.2], [ovenTop + seam, plate - topT - 0.1], [zf - t, zf], e), // panel de mandos
        box([-X + 0.2, X - 0.2], [drawer + seam, ovenTop - seam], [zf - t, zf], e), // puerta del horno
        box([-X + 0.2, X - 0.2], [foot + 0.2, drawer - seam], [zf - t, zf], e), // gaveta
      ]),
      glass: box([-wx, wx], wy, [zf - 0.4, zf + 0.36], 0.2),
      window: miterFrame(wx * 1.72, (wy[1] - wy[0]) * 0.8, [[0, zf + 0.34], [0, zf + 0.68], [0.35 * k, zf + 0.68], [0.35 * k, zf + 0.34]], (wy[0] + wy[1]) / 2),
      handle: bars([{ x: 0, y: ovenTop - (ovenTop - drawer) * 0.1, len: w * 0.8 }], zf, reach, Math.min(0.95, reach * 0.28)),
      knobs: fuse([-0.36, -0.18, 0, 0.18, 0.36].map((q) => facing(knob, [q * w, ky, zf - 0.02]))),
      marks: fuse([-0.36, -0.18, 0, 0.18, 0.36].map((q) => box([q * w - 0.14 * k, q * w + 0.14 * k], [ky + kr * 0.2, ky + kr * 0.8], [zf + reach * 0.6, zf + reach * 0.78], 0))),
      base: fuse(base), caps: fuse(caps), iron: fuse(iron),
    }
  }, [X, Z, w, d, h, zf, reach])
  return (
    <>
      <Geo geometry={g.shell} at={O} c={c} m={enamel(c)} />
      <Geo geometry={g.dark} at={O} c="#141518" m="plastic" />
      <Geo geometry={g.steel} at={O} c={a} m={m} />
      <Geo geometry={g.glass} at={O} c="#0c0e11" m="screen" shadow={false} />
      {g.window.map((q, i) => (
        <Geo key={i} geometry={q} at={O} c="#2c3036" m="plastic" shadow={false} />
      ))}
      <Geo geometry={g.handle} at={O} c={CHROME} m="chrome" />
      <Geo geometry={g.knobs} at={O} c={DARK} m="plastic" />
      <Geo geometry={g.marks} at={O} c="#e8eaec" m="plastic" shadow={false} />
      <Geo geometry={g.base} at={O} c="#9ea3aa" m="metal" />
      <Geo geometry={g.caps} at={O} c="#15161a" m="paint" />
      <Geo geometry={g.iron} at={O} c="#1b1c1f" m="paint" />
    </>
  )
}

/* ------------------------------------------------------------- microondas */
export function Microwave({ w, d, h, c, a }: MP) {
  const X = w / 2
  const Z = d / 2
  const reach = Math.min(2.6, d * 0.08)
  const zf = Z - reach
  const g = useMemo(() => {
    const k = Math.min(1, w / 40, h / 22)
    const foot = 1 * k
    const t = Math.min(2.6, d * 0.08)
    const split = X - w * 0.25 // junta entre puerta y mandos
    const [y0, y1] = [foot + 0.4 * k, h - 0.3 * k]
    const H = y1 - y0
    const pad: [number, number] = [split + 1.6 * k, X - 1.8 * k]
    const bw = (pad[1] - pad[0]) / 3
    const btn = Array.from({ length: 12 }, (_, i) => {
      const [bx, by] = [pad[0] + (i % 3) * bw, y0 + H * 0.12 + Math.floor(i / 3) * H * 0.115]
      return box([bx + bw * 0.1, bx + bw * 0.9], [by, by + H * 0.085], [zf - 0.1, zf + 0.35], 0.12 * k)
    })
    return {
      body: box([-X, X], [foot, h], [-Z, zf - t - 0.25], Math.min(1.2, w * 0.03)),
      dark: fuse([box([-X + 0.6 * k, X - 0.6 * k], [y0 + 0.4 * k, y1 - 0.4 * k], [zf - t - 0.5, zf - t + 0.2], 0), ...corners(X - 4 * k, Z - 5 * k).map(([x, z]) => rod([x, 0, z], [x, foot + 0.1, z], 1.3 * k, { seg: 14 }))]),
      door: box([-X, split - 0.15], [y0, y1], [zf - t, zf], Math.min(0.8, t * 0.35)),
      glass: box([-X + 2.2 * k, split - 4.4 * k], [y0 + H * 0.14, y1 - H * 0.14], [zf - 0.3, zf + 0.35], 0.14),
      panel: box([split + 0.15, X], [y0, y1], [zf - t, zf], Math.min(0.8, t * 0.35)),
      display: box(pad, [y1 - H * 0.3, y1 - H * 0.12], [zf - 0.3, zf + 0.35], 0.1),
      btn: fuse(btn),
      handle: bars([{ x: split - 2.2 * k, y: (y0 + y1) / 2, len: H * 0.72, vertical: true }], zf, reach, Math.min(0.7, reach * 0.3)),
    }
  }, [X, Z, w, d, h, zf, reach])
  return (
    <>
      <Geo geometry={g.dark} at={O} c="#141518" m="plastic" />
      <Geo geometry={g.body} at={O} c={c} m={enamel(c)} />
      <Geo geometry={g.door} at={O} c={a} m={enamel(a)} />
      <Geo geometry={g.panel} at={O} c={tint(c, 0.92)} m={enamel(c)} />
      <Geo geometry={g.glass} at={O} c="#0b0d11" m="screen" shadow={false} />
      <Geo geometry={g.display} at={O} c="#0a120d" m="screen" glow={0.15} gc="#40ff90" shadow={false} />
      <Geo geometry={g.btn} at={O} c="#d5d8dc" m="plastic" shadow={false} />
      <Geo geometry={g.handle} at={O} c={CHROME} m="metal" />
    </>
  )
}

/* --------------------------------------------------------------- lavadora */
/** Lavadora de carga frontal: boca hundida de verdad con tambor, fuelle, aro cromado y vidrio abombado. */
export function Washer({ w, d, h, c, a }: MP) {
  const X = w / 2
  const Z = d / 2
  const out = Math.min(2.6, d * 0.06) // lo que sobresale la puerta
  const zf = Z - out
  const g = useMemo(() => {
    const k = Math.min(1, w / 50, h / 70, d / 40)
    const foot = 1.4 * k
    const R = Math.min(w * 0.33, h * 0.24)
    const cy = foot + (h - foot) * 0.42
    const ph = Math.min(13, h * 0.15) // franja de mandos
    const deep = Math.min(d * 0.45, 22)
    const front = rrect(w, h - ph - foot, 0.8 * k, 0, foot + (h - ph - foot) / 2)
    const hole = new Path()
    hole.absarc(0, cy, R, 0, Math.PI * 2, true)
    front.holes.push(hole)
    const yk = h - ph / 2
    const dial = lathe([[0, 0], [ph * 0.3, 0], [ph * 0.3, 0.3 * k, 0.1 * k], [ph * 0.25, 0.4 * k, 0.1 * k], [ph * 0.22, out * 0.75, 0.3 * k], [0, out * 0.78]], { seg: 36 })
    return {
      body: fuse([
        box([-X, X], [foot, h - ph], [-Z, zf - deep + 0.02], 0.5 * k),
        extrude(front, zf - deep, zf, 0.5 * k, { curve: 40 }),
        box([-X, X], [h - ph + 0.3 * k, h], [-Z, zf], 0.9 * k),
      ]),
      seam: box([-X + 0.5 * k, X - 0.5 * k], [h - ph - 0.3 * k, h - ph + 0.6 * k], [-Z + 0.5 * k, zf - 0.6 * k], 0),
      // tambor: vaso de chapa metido en la boca
      drum: facing(lathe([[0, -deep + 0.6], [R - 0.3, -deep + 0.6], [R - 0.3, -2 * k], [R * 0.9, -2 * k], [R * 0.86, -deep + 2.4, 2 * k], [0, -deep + 1.8]], { seg: 48 }), [0, cy, zf]),
      gasket: facing(lathe([[R * 0.84, -3 * k], [R - 0.1, -3 * k], [R - 0.1, -0.2], [R * 0.9, -0.2, 0.4 * k], [R * 0.84, -1.2 * k, 0.5 * k], [R * 0.84, -3 * k]], { seg: 48 }), [0, cy, zf]),
      ring: facing(lathe([[R * 0.8, -0.1], [R * 1.16, -0.1], [R * 1.16, out * 0.45, out * 0.3], [R * 1.02, out * 0.98, out * 0.4], [R * 0.86, out * 0.7, out * 0.3], [R * 0.8, -0.1]], { seg: 64 }), [0, cy, zf]),
      glass: facing(lathe([[0, -out * 1.6], [R * 0.5, -out * 1.3, R * 0.2], [R * 0.84, out * 0.2], [R * 0.84, out * 0.5], [R * 0.5, -out * 0.9, R * 0.2], [0, -out * 1.2]], { seg: 48 }), [0, cy, zf]),
      grip: box([R * 1.0, R * 1.13], [cy - R * 0.22, cy + R * 0.22], [zf + out * 0.4, zf + out * 0.99], out * 0.2),
      drawer: box([-X + 3 * k, -X + w * 0.32], [yk - ph * 0.3, yk + ph * 0.3], [zf - 0.4, zf + 0.36], 0.25 * k),
      screen: box([w * 0.02, w * 0.2], [yk - ph * 0.18, yk + ph * 0.18], [zf - 0.4, zf + 0.36], 0.08 * k),
      dial: fuse([facing(dial, [X - w * 0.16, yk, zf - 0.02]), ...[0, 1, 2].map((i) => facing(lathe([[0, 0], [0.7 * k, 0], [0.7 * k, 0.4 * k, 0.15 * k], [0, 0.4 * k]], { seg: 16 }), [-w * 0.12 + i * w * 0.035, yk, zf - 0.02]))]),
      hatch: box([X - w * 0.24, X - 4 * k], [foot + 2.4 * k, foot + Math.min(11, h * 0.12)], [zf - 0.4, zf + 0.36], 0.2 * k),
      feet: fuse(corners(X - 5 * k, Z - 6 * k).map(([x, z]) => move(lathe([[0, 0], [2.2 * k, 0, 0.3 * k], [1.6 * k, foot + 0.2, 0], [0, foot + 0.2]], { seg: 18 }), [x, 0, z]))),
    }
  }, [X, Z, w, d, h, zf, out])
  const m = enamel(c)
  return (
    <>
      <Geo geometry={g.feet} at={O} c="#1b1d20" m="plastic" />
      <Geo geometry={g.body} at={O} c={c} m={m} />
      <Geo geometry={g.seam} at={O} c="#2a2c30" m="plastic" shadow={false} />
      <Geo geometry={g.drum} at={O} c="#8f959d" m="metal" />
      <Geo geometry={g.gasket} at={O} c="#3a3d42" m="plastic" />
      <Geo geometry={g.ring} at={O} c={a} m="chrome" />
      <Geo geometry={g.glass} at={O} c="#2b3640" m="glass" shadow={false} />
      <Geo geometry={g.grip} at={O} c={tint(a, 0.7)} m="plastic" />
      <Geo geometry={g.drawer} at={O} c={tint(c, 0.95)} m={m} shadow={false} />
      <Geo geometry={g.hatch} at={O} c={tint(c, 0.95)} m={m} shadow={false} />
      <Geo geometry={g.screen} at={O} c="#0a1210" m="screen" glow={0.15} gc="#5affb0" shadow={false} />
      <Geo geometry={g.dial} at={O} c={a} m="metal" />
    </>
  )
}

/* ------------------------------------------------------ aire acondicionado */
/** Perfil lateral (x = z del mueble, y = alto) extruido a lo ancho, de x0 a x1. */
const across = (s: Shape, x0: number, x1: number, bevel: number) => move(extrude(s, -x1, -x0, bevel, { curve: 14, crease: 0.5 }), O, [0, -Math.PI / 2, 0])

/** Split de pared: perfil curvo continuo, rejilla de lamas arriba y aleta de salida curva abajo. */
export function AirConditioner({ w, d, h, c, a }: MP) {
  const g = useMemo(() => {
    const X = w / 2
    const Z = d / 2
    const k = Math.min(1, w / 50, d / 14, h / 18)
    const zf = Z - Math.min(0.35, d * 0.05) // el piloto llega al frente de la caja
    const cap = Math.min(3, w * 0.06) // tapas laterales, de perfil completo
    /** Contorno del cuerpo; `n` = cuánto se hunde la zona de la aleta y la de la rejilla. */
    const profile = (n: number) => {
      const s = new Shape()
      s.moveTo(-Z, h * 0.03)
      s.lineTo(-Z + d * 0.34, 0)
      // salida de aire: curva del fondo al frente
      if (n) s.lineTo(-Z + d * 0.36, n)
      s.quadraticCurveTo(zf - d * 0.06 - n * 0.6, h * 0.02 + n * 0.8, zf - n, h * 0.36)
      if (n) s.lineTo(zf, h * 0.37)
      s.bezierCurveTo(zf, h * 0.62, zf - d * 0.02, h * 0.8, zf - d * 0.12, h * 0.9)
      s.quadraticCurveTo(zf - d * 0.2, h, zf - d * 0.34, h)
      if (n) {
        s.lineTo(zf - d * 0.36, h)
        s.lineTo(zf - d * 0.36, h - n)
        s.lineTo(-Z + d * 0.1, h - n)
        s.lineTo(-Z + d * 0.1, h)
      }
      s.lineTo(-Z, h)
      s.closePath()
      return s
    }
    const n = Math.min(1.5 * k, h * 0.06)
    const body = fuse([across(profile(0), -X, -X + cap, 0.7 * k), across(profile(0), X - cap, X, 0.7 * k), across(profile(n), -X + cap - 0.05, X - cap + 0.05, 0)])
    // aleta: lámina curva que cubre la salida, con una rendija alrededor
    const flap = new Shape()
    const o = 0.12 * k
    flap.moveTo(-Z + d * 0.42, h * 0.012 + o)
    flap.quadraticCurveTo(zf - d * 0.06, h * 0.02, zf - o, h * 0.335)
    flap.lineTo(zf - o - 0.6 * k, h * 0.335)
    flap.quadraticCurveTo(zf - d * 0.06 - 0.7 * k, h * 0.02 + 0.7 * k, -Z + d * 0.42, h * 0.012 + o + 0.6 * k)
    flap.closePath()
    const [fx0, fx1] = [-X + cap + 0.5 * k, X - cap - 0.5 * k]
    // hueco oscuro detrás de la aleta y bajo la rejilla
    const slot = new Shape()
    slot.moveTo(-Z + d * 0.37, n * 0.55)
    slot.quadraticCurveTo(zf - d * 0.06 - n * 0.5, h * 0.02 + n * 0.65, zf - n * 0.8, h * 0.355)
    slot.lineTo(zf - n * 1.6, h * 0.355)
    slot.quadraticCurveTo(zf - d * 0.06 - n * 1.6, h * 0.02 + n * 1.6, -Z + d * 0.37, n * 1.5)
    slot.closePath()
    const [gz0, gz1] = [-Z + d * 0.1, zf - d * 0.36]
    const lamas: BufferGeometry[] = []
    const count = clamp(Math.round((gz1 - gz0) / 1.3), 2, 16)
    for (let i = 0; i < count; i++) {
      const z = gz0 + ((i + 0.5) * (gz1 - gz0)) / count
      lamas.push(box([-X + cap, X - cap], [h - n * 0.75, h - 0.08], [z - 0.26 * k, z + 0.26 * k], 0.1 * k))
    }
    const ribs = clamp(Math.round(w / 14), 2, 10)
    for (let i = 1; i < ribs; i++) lamas.push(box([-X + (i * w) / ribs - 0.3 * k, -X + (i * w) / ribs + 0.3 * k], [h - n * 0.9, h - 0.2], [gz0, gz1], 0.1 * k))
    return {
      body,
      flap: across(flap, fx0, fx1, 0.1 * k),
      dark: fuse([across(slot, -X + cap, X - cap, 0), box([-X + cap, X - cap], [h - n - 0.1, h - n + Math.min(0.33, n * 0.3)], [gz0, gz1], 0)]),
      lamas: fuse(lamas),
      led: box([X - cap - 9 * k, X - cap - 4 * k], [h * 0.5, h * 0.5 + 1.8 * k], [zf - 0.5, Z], 0.04),
    }
  }, [w, d, h])
  return (
    <>
      <Geo geometry={g.body} at={O} c={c} m="lacquer" />
      <Geo geometry={g.dark} at={O} c="#1a1c1f" m="plastic" shadow={false} />
      <Geo geometry={g.flap} at={O} c={a} m="lacquer" />
      <Geo geometry={g.lamas} at={O} c={tint(c, 0.94)} m="plastic" />
      <Geo geometry={g.led} at={O} c="#0c1410" m="screen" glow={0.25} gc="#49e68d" shadow={false} />
    </>
  )
}

/* ------------------------------------------------------------- ventilador */
/** Ventilador de pie: base torneada, aspas alabeadas y jaula de alambre abombada por delante y por detrás. */
/** De pie; si es más ancho que alto (una medida de techo), el de aspas largas. */
export function Fan(p: MP) {
  return Math.min(p.w, p.d) > p.h * 1.5 ? <CeilingFan {...p} /> : <PedestalFan {...p} />
}

function PedestalFan({ w, d, h, c, a }: MP) {
  const g = useMemo(() => {
    const R = Math.min(w, d) / 2
    const head = Math.min(R - 0.2, Math.max(R * 0.6, h * 0.3), h * 0.42)
    const k = Math.min(1, head / 16)
    const hy = h - head
    const zc = Math.min(1.5 * k, d * 0.05) // plano de las aspas
    const deep = Math.min(head * 0.34, 7) // fondo de media jaula
    const rs = Math.min(1.3, R * 0.09)
    const base = lathe([[0, 0], [R * 0.86, 0, 0.5 * k], [R * 0.86, 1.4 * k, 0.6 * k], [R * 0.4, 3 * k, R * 0.3], [rs * 1.9, 4.4 * k, 1 * k], [rs * 1.7, 8 * k, 0.5 * k], [0, 8 * k]], { seg: 56, round: 6 })
    const pole = [rod([0, 6 * k, 0], [0, hy - head * 0.5, -deep * 0.9], rs, { seg: 20 })]
    const collar = move(lathe([[0, 0], [rs * 1.6, 0, 0.4 * k], [rs * 1.7, 4 * k, 0.5 * k], [0, 4 * k]], { seg: 24 }), [0, h * 0.42, (-deep * 0.9 * (h * 0.42 - 6 * k)) / Math.max(1, hy - head * 0.5 - 6 * k)])
    // motor
    const mr = head * 0.27
    const motor = facing(lathe([[0, -deep - head * 0.42], [mr * 0.6, -deep - head * 0.42, mr * 0.4], [mr, -deep - head * 0.12, mr * 0.5], [mr * 0.94, -deep * 0.55, 0.5 * k], [0, -deep * 0.5]], { seg: 36, round: 6 }), [0, hy, zc])
    const neck = box([-mr * 0.35, mr * 0.35], [hy - head * 0.56, hy - mr * 0.5], [-deep - head * 0.26, -deep * 0.6], mr * 0.2)
    // aspas: pétalo ancho con paso de hélice
    const n = 4
    const petal = new Shape()
    const L = head * 0.86
    petal.moveTo(-mr * 0.25, mr * 0.4)
    petal.bezierCurveTo(-L * 0.34, L * 0.42, -L * 0.42, L * 0.86, -L * 0.1, L * 0.97)
    petal.bezierCurveTo(L * 0.22, L * 1.04, L * 0.42, L * 0.72, L * 0.3, L * 0.46)
    petal.quadraticCurveTo(L * 0.2, L * 0.28, mr * 0.3, mr * 0.4)
    petal.closePath()
    const blade = extrude(petal, -0.12 * k, 0.12 * k, 0, { curve: 12 })
    const p = blade.getAttribute('position')
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + p.getX(i) * 0.42 * (1 - (0.35 * p.getY(i)) / L))
    const twisted = smooth(blade, 0.6)
    const blades = fuse([
      ...Array.from({ length: n }, (_, i) => move(twisted, [0, hy, zc], [0, 0, (i / n) * Math.PI * 2 + 0.3])),
      facing(lathe([[0, -deep * 0.4], [mr * 0.52, -deep * 0.4], [mr * 0.52, deep * 0.2, mr * 0.2], [0, deep * 0.36]], { seg: 28 }), [0, hy, zc]),
    ])
    // jaula: aros y varillas
    const wire = 0.16 * k + 0.05
    const wires: BufferGeometry[] = []
    const ring = (r: number, z: number, t: number) => wires.push(move(hoop(O, r, t, { seg: 56, sides: 6 }), [0, hy, zc + z], [Math.PI / 2, 0, 0]))
    ring(head - 0.55 * k, 0, 0.55 * k)
    for (const s of [-1, 1]) {
      ring(head * 0.28, s * deep, wire * 1.4)
      ring(head * 0.66, s * deep * 0.86, wire)
      const m = 30
      for (let i = 0; i < m; i++) {
        const t = ((i + (s > 0 ? 0 : 0.5)) / m) * Math.PI * 2
        const q = (r: number, z: number): Vec3 => [Math.cos(t) * r, hy + Math.sin(t) * r, zc + s * z]
        wires.push(tube([q(head * 0.24, deep), q(head * 0.62, deep * 0.9), q(head * 0.88, deep * 0.55), q(head - 0.55 * k, 0)], wire, { seg: 9, sides: 4 }))
      }
    }
    const badge = facing(lathe([[0, 0], [head * 0.26, 0], [head * 0.26, 0.6 * k, 0.3 * k], [0, 0.9 * k]], { seg: 36 }), [0, hy, zc + deep - 0.2 * k])
    return { shell: fuse([base, collar, motor, neck]), pole: fuse(pole), blades, wires: fuse(wires), badge, hub: [0, hy, zc] as Vec3 }
  }, [w, d, h])
  return (
    <>
      <Geo geometry={g.shell} at={O} c={c} m="plastic" />
      <Geo geometry={g.pole} at={O} c={CHROME} m="chrome" />
      <Spin at={g.hub} axis="z" speed={9}>
        <Geo geometry={g.blades} at={O} c={a} m="plastic" shadow={false} />
      </Spin>
      <Geo geometry={g.wires} at={O} c={CHROME} m="metal" />
      <Geo geometry={g.badge} at={O} c={c} m="plastic" />
    </>
  )
}

/* ------------------------------------------------------ dispensador de agua */
/** Dispensador con nicho hundido para los grifos, bandeja de rejilla y botellón acanalado. */
export function WaterDispenser({ w, d, h, c, a }: MP) {
  const X = w / 2
  const Z = d / 2
  const g = useMemo(() => {
    const k = Math.min(1, w / 28, d / 28, h / 80)
    const top = h * 0.7
    const zf = Z - 0.35
    const deep = Math.min(d * 0.32, 11) // nicho
    const [ny0, ny1, nx] = [top * 0.6, top * 0.9, X * 0.74]
    const front = rrect(w, top, Math.min(3, w * 0.1), 0, top / 2)
    const hole = new Path()
    const q = Math.min(2, nx * 0.2)
    hole.moveTo(-nx + q, ny0)
    hole.quadraticCurveTo(-nx, ny0, -nx, ny0 + q)
    hole.lineTo(-nx, ny1 - q)
    hole.quadraticCurveTo(-nx, ny1, -nx + q, ny1)
    hole.lineTo(nx - q, ny1)
    hole.quadraticCurveTo(nx, ny1, nx, ny1 - q)
    hole.lineTo(nx, ny0 + q)
    hole.quadraticCurveTo(nx, ny0, nx - q, ny0)
    hole.closePath()
    front.holes.push(hole)
    const R = Math.min(w, d) * 0.42
    const H = h - top
    // botellón invertido: cuello en el equipo, dos acanaladuras y hombro redondo
    const jug = lathe(
      [[0, 0], [R * 0.36, 0], [R * 0.4, H * 0.1, 0.6 * k], [R, H * 0.24, R * 0.4], [R, H * 0.4, 0.4 * k], [R * 0.95, H * 0.43, 0.4 * k], [R, H * 0.46, 0.4 * k], [R, H * 0.64, 0.4 * k], [R * 0.95, H * 0.67, 0.4 * k], [R, H * 0.7, 0.4 * k], [R, H * 0.94, R * 0.2], [R * 0.72, H, 0.4 * k], [0, H]],
      { seg: 48, round: 5 },
    )
    const tap = (x: number) => {
      const [y, z] = [ny1 - (ny1 - ny0) * 0.3, zf - deep]
      return fuse([
        rod([x, y, z], [x, y, z + deep * 0.52], 1.2 * k, { round: true, seg: 16 }),
        rod([x, y + 0.2 * k, z + deep * 0.45], [x, y - 2.6 * k, z + deep * 0.45], 0.9 * k, { seg: 16 }),
        box([x - 1.2 * k, x + 1.2 * k], [y + 0.8 * k, y + 1.7 * k], [z + deep * 0.2, z + deep * 0.86], 0.35 * k),
      ])
    }
    const grille: BufferGeometry[] = []
    for (let i = -4; i <= 4; i++) grille.push(box([i * nx * 0.19 - 0.25 * k, i * nx * 0.19 + 0.25 * k], [ny0 + 0.2 * k, ny0 + 1.1 * k], [zf - deep + 0.6 * k, zf - 0.5 * k], 0.1 * k))
    grille.push(box([-nx + 0.4 * k, nx - 0.4 * k], [ny0 + 0.2 * k, ny0 + 1.2 * k], [zf - 1 * k, zf - 0.2 * k], 0.2 * k))
    return {
      body: fuse([box([-X, X], [0, top], [-Z, zf - deep + 0.02], Math.min(2.4, w * 0.08)), extrude(front, zf - deep, zf, 0.8 * k, { curve: 12 })]),
      niche: fuse([box([-nx - 0.3, nx + 0.3], [ny0 - 0.3, ny1 + 0.3], [zf - deep, zf - deep + 0.35], 0), box([-nx, nx], [ny0, ny0 + 0.33], [zf - deep, zf - 0.9 * k], 0)]),
      ring: move(lathe([[0, 0], [R * 0.7, 0], [R * 0.7, 0.8 * k, 0.4 * k], [R * 0.44, H * 0.08, 0.5 * k], [0, H * 0.08]], { seg: 40 }), [0, top - 0.1, 0]),
      jug: move(jug, [0, top, 0]),
      hot: tap(-nx * 0.45), cold: tap(nx * 0.45), grille: fuse(grille),
      line: box([-X * 0.8, X * 0.8], [top * 0.545, top * 0.55], [zf - 0.2, zf + 0.34], 0.05),
      feet: legs(corners(X * 0.72, Z * 0.72), 0.6 * k, { rt: 1.4 * k, rb: 1.4 * k }),
    }
  }, [X, Z, w, d, h])
  return (
    <>
      <Geo geometry={g.body} at={O} c={c} m={enamel(c)} />
      <Geo geometry={g.niche} at={O} c="#17191d" m="plastic" shadow={false} />
      <Geo geometry={g.ring} at={O} c={tint(c, 0.85)} m="plastic" />
      <Geo geometry={g.jug} at={O} c={a} m="glass" />
      <Geo geometry={g.hot} at={O} c="#d94a45" m="plastic" />
      <Geo geometry={g.cold} at={O} c="#3f7fd6" m="plastic" />
      <Geo geometry={g.grille} at={O} c={CHROME} m="metal" />
      <Geo geometry={g.line} at={O} c={tint(c, 0.6)} m="plastic" shadow={false} />
    </>
  )
}
