import { useMemo } from 'react'
import { CatmullRomCurve3, ExtrudeGeometry, Path, Shape, TubeGeometry, Vector3 } from 'three'
import type { BufferGeometry } from 'three'
import { clamp } from '../core/units'
import { SHOWER_FLOOR_H, walkInShowerDims } from '../core/walkInShower'
import { box, extrude, fitTo, flow, fuse, lathe, loft, miterFrame, move, rod, smooth, tint, tube } from './geo'
import type { Ring } from './geo'
import { CHROME, Cy, DARK, Ex, extrudeUp, Geo, pBool, pNum, Rod, shade } from './kit'
import type { MP, Vec3 } from './kit'
import { drain, gooseneck } from './parts'

const O: Vec3 = [0, 0, 0]

/** Piezas de baño con forma propia (variantes por `params.style` de los tipos de kitchenBath/decor). */

/* ----------------------------------------------------- lavamanos de pared */
/** Alto que se reserva a la grifería sobre el borde: borde = elevación + alto − WALL_SINK_TAP. */
export const WALL_SINK_TAP = 14

export function WallSink({ w, d, h, c }: MP) {
  const g = useMemo(() => {
    const X = w / 2
    const Z = d / 2
    const rim = h - Math.min(WALL_SINK_TAP, h * 0.4)
    const bodyH = clamp(rim * 0.42, rim * 0.2, 14)
    const y0 = rim - bodyH
    const k = Math.min(1, w / 36, d / 30, h / 40)
    // una sola superficie: vientre, faldón recto de esquinas redondas, borde y poceta ovalada
    const o = (y: number, f: number, cz = 0): Ring => ({ y, a: X * f, b: Z * f, cz, n: 12, nf: 5 })
    const cz = d * 0.1
    const i = (y: number, f: number): Ring => ({ y, a: w * 0.39 * f, b: d * 0.31 * f, cz, n: 2.2 })
    const basin = loft(
      flow([o(y0 - 3.2 * k, 0.5, -d * 0.1), o(y0 - 2.8 * k, 0.62, -d * 0.09), o(y0 - 1.2 * k, 0.82, -d * 0.05), o(y0 + 0.2 * k, 0.95, -d * 0.02), o(y0 + 1.6 * k, 0.995), o(rim - 1.4 * k, 1), o(rim - 0.35 * k, 0.992), o(rim, 0.965), i(rim, 1.05), i(rim - 0.6 * k, 0.99), i(rim - bodyH * 0.5, 0.88), i(y0 + 2.4 * k, 0.66), i(y0 + 1.1 * k, 0.36), i(y0 + 0.9 * k, 0.14)], 3),
      { count: 80 },
    )
    // grifería: puente con cuello de cisne y dos llaves en cruz
    const tz = -Z + Math.min(6.5, d * 0.17)
    const q = Math.min(k, (h - rim) / 14)
    const tap = [gooseneck([0, rim, tz], h, Math.min(11 * q, d * 0.3), 6.5 * q, 1.2 * q), rod([-6.5 * q, rim + 2.4 * q, tz], [6.5 * q, rim + 2.4 * q, tz], 1 * q, { seg: 16 })]
    for (const s of [-1, 1]) {
      const x = s * 6.5 * q
      tap.push(move(lathe([[0, 0], [1.9 * q, 0], [1.7 * q, 0.6 * q, 0.2 * q], [1.05 * q, 1.1 * q, 0.3 * q], [1.05 * q, 4.2 * q], [1.35 * q, 4.6 * q, 0.2 * q], [1.35 * q, 5.4 * q, 0.3 * q], [0, 5.9 * q]], { seg: 22 }), [x, rim - 0.03, tz]))
      tap.push(rod([x - 2.4 * q, rim + 5 * q, tz], [x + 2.4 * q, rim + 5 * q, tz], 0.55 * q, { round: true, seg: 12 }), rod([x, rim + 5 * q, tz - 2.4 * q], [x, rim + 5 * q, tz + 2.4 * q], 0.55 * q, { round: true, seg: 12 }))
    }
    // sifón a la vista: baja, hace la U y entra en la pared
    const zs = cz - 3 * k
    const e = Math.min(k, y0 / 14)
    const [u0, u1] = [zs, Math.min(zs - 3 * k, -Z + 7 * k)]
    const um = (u0 + u1) / 2
    const pipe = [
      tube([[0, y0 - 2 * k, u0], [0, 8 * e, u0], [0, 4 * e, u0 - (u0 - um) * 0.15], [0, 2 * e, um], [0, 4 * e, u1 + (um - u1) * 0.15], [0, 7 * e, u1], [0, 9.55 * e, u1 - (u1 + Z) * 0.35], [0, 9.6 * e, -Z + (u1 + Z) * 0.3], [0, 9.6 * e, -Z]], 1.6 * e, { seg: 64, sides: 14 }),
      ...[8.6 * e, y0 - 3.4 * k].map((y) => rod([0, y - 0.9 * e, u0], [0, y + 0.9 * e, u0], 2.1 * e, { seg: 20 })),
      move(lathe([[0, 0], [3.2 * e, 0], [3 * e, 0.5 * e, 0.2 * e], [1.6 * e, 0.9 * e], [0, 0.9 * e]], { seg: 24 }), [0, 9.6 * e, -Z], [Math.PI / 2, 0, 0]),
    ]
    const valve = [
      rod([7 * k, 10 * e, -Z], [7 * k, 10 * e, -Z + 5 * k], 1 * k, { seg: 16 }),
      move(lathe([[0, 0], [1.6 * k, 0, 0.3 * k], [1.6 * k, 1.4 * k, 0.4 * k], [0, 1.5 * k]], { seg: 18 }), [7 * k, 10 * e, -Z + 4.6 * k], [Math.PI / 2, 0, 0]),
      tube([[7 * k, 10 * e, -Z + 4 * k], [7.2 * k, 13 * e, -Z + 4.6 * k], [6 * k, y0 - 3 * k, -Z + 6 * k], [5.4 * k, y0 - 0.5 * k, -Z + 7 * k]], 0.55 * k, { seg: 30, sides: 10 }),
    ]
    return { basin: fitTo(basin, { x: [-X, X], z: [-Z, Z] }), tap: fuse(tap), pipe: fuse(pipe), valve: fuse(valve), drain: drain([0, y0 + 0.86 * k, cz], 2.2 * k) }
  }, [w, d, h])
  return (
    <>
      <Geo geometry={g.basin} at={O} c={c} m="ceramic" />
      <Geo geometry={g.drain} at={O} c="#8a9097" m="metal" shadow={false} />
      <Geo geometry={g.tap} at={O} c={CHROME} m="chrome" />
      <Geo geometry={g.pipe} at={O} c="#e6e1d2" m="plastic" />
      <Geo geometry={g.valve} at={O} c={CHROME} m="metal" />
    </>
  )
}

/* --------------------------------------------------- ducha con mampara fija */
/**
 * Ducha de obra entre paredes: murete, piso gris y un cristal fijo al frente que nace en la pared de la
 * regadera (lado −X). El ancho del cristal es `params.glassW`; su alto es h − murete.
 */
export function WalkInShower({ w, d, h, c, a, params }: MP) {
  const { curbH, curbW, glassW, glassZ: zc } = walkInShowerDims({ width: w, depth: d, params })
  const g = useMemo(() => {
    const X = w / 2
    const Z = d / 2
    const ix = -X + 1.6 // cara de la pared de la regadera, con holgura para el azulejo
    const headY = Math.min(183, h - 8)
    const hz = -Z + d * 0.4
    const top = SHOWER_FLOOR_H
    const zin = Z - curbW
    // baldosas separadas por juntas: la base más oscura se ve entre ellas
    const cuts = [-X, ...[-1, 0, 1].map((k) => (k * w) / 3.4), X]
    const tiles = cuts.slice(1).map((x, i) => box([cuts[i] + (i ? 0.15 : 0), x - (i < 3 ? 0.15 : 0)], [top - 0.35, top], [-Z, zin], 0.08))
    const [dx, dz] = [-X + 25.5, zin - 11.5]
    const slots = [-3, -1.5, 0, 1.5, 3].map((q) => box([dx - 3.8, dx + 3.8], [top + 0.05, top + 0.65], [dz + q - 0.3, dz + q + 0.3], 0.1))
    const yb = [curbH + (h - curbH) * 0.12, curbH + (h - curbH) * 0.84]
    const chrome = [
      ...yb.map((y) => box([ix - 1.2, ix + 3.9], [y - 2.5, y + 2.5], [zc - 1.3, zc + 1.3], 0.4)),
      box([-X + glassW - 11.5, -X + glassW - 6.5], [curbH, curbH + 4.4], [zc - 1.3, zc + 1.3], 0.4),
      // brazo curvo y cabezal de la regadera de mano
      move(lathe([[0, 0], [2.9, 0, 0.3], [2.6, 0.9, 0.3], [2, 1.4, 0.3], [1.9, 8, 0.5], [0, 8.3]], { seg: 28 }), [ix - 1.2, headY, hz], [0, 0, -Math.PI / 2]),
      tube([[ix + 5, headY, hz], [ix + 12, headY + 2.4, hz], [ix + 20, headY + 4.4, hz], [ix + 27, headY + 4.9, hz]], 1.3, { seg: 30, sides: 14 }),
      move(lathe([[0, -1.3], [5.4, -1.3], [6, -0.9, 0.3], [5.7, 0.2, 0.6], [3, 1.3, 1], [0, 1.7]], { seg: 40 }), [ix + 28, headY + 4.1, hz], [0, 0, 0.2]),
    ]
    const hose = tube([[ix + 6, headY - 1, hz], [ix + 4.4, headY - 24, hz - 1.5], [ix + 4.2, headY - 62, hz - 4], [ix + 5.5, headY - 98, hz - 8], [ix + 7, headY - 120, hz - 9], [ix + 7.5, headY - 125, hz - 4], [ix + 6.5, headY - 113, hz]], 0.7, { seg: 90, sides: 10 })
    const mixer = [
      rod([ix + 5, 68, hz - 8.5], [ix + 5, 68, hz + 8.5], 2.3, { round: true, seg: 24 }),
      ...[-6.5, 6.5].map((q) => move(lathe([[0, 0], [3.4, 0, 0.2], [3, 0.8, 0.3], [1.7, 1.4, 0.3], [1.7, 6.2], [0, 6.2]], { seg: 24 }), [ix - 1.2, 68, hz + q], [0, 0, -Math.PI / 2])),
      tube([[ix + 5, 67.4, hz], [ix + 9, 66.4, hz], [ix + 12, 64.6, hz], [ix + 13, 62.4, hz]], 1.4, { seg: 20, sides: 14 }),
      rod([ix + 5, 69.6, hz], [ix + 13, 74, hz], 0.8, { round: true, seg: 12 }),
    ]
    const x1 = -X + glassW
    return {
      base: box([-X, X], [0, top - 0.35], [-Z, zin], 0), tiles: fuse(tiles),
      curb: box([-X, X], [0, curbH], [zin, Z], 0.9),
      grate: box([dx - 5.5, dx + 5.5], [top - 0.4, top + 0.33], [dz - 5.5, dz + 5.5], 0.2), slots: fuse(slots),
      glass: box([-X + 0.6, x1 - 0.4], [curbH, h - 0.4], [zc - 0.4, zc + 0.4], 0),
      edge: fuse([box([x1 - 0.4, x1], [curbH, h], [zc - 0.4, zc + 0.4], 0), box([-X + 0.6, x1 - 0.4], [h - 0.4, h], [zc - 0.4, zc + 0.4], 0)]),
      chrome: fuse(chrome), hose, mixer: fuse(mixer),
      face: move(lathe([[0, 0], [5, 0], [5, 0.4, 0.1], [0, 0.4]], { seg: 32 }), [ix + 28.3, headY + 2.5, hz], [0, 0, 0.2]),
    }
  }, [w, d, h, curbH, curbW, glassW, zc])
  return (
    <>
      <Geo geometry={g.base} at={O} c={tint(a, 0.6)} m="paint" />
      <Geo geometry={g.tiles} at={O} c={a} m="paint" />
      <Geo geometry={g.curb} at={O} c={c} m="ceramic" />
      <Geo geometry={g.grate} at={O} c="#9aa0a7" m="metal" />
      <Geo geometry={g.slots} at={O} c="#3a3d42" m="metal" shadow={false} />
      <Geo geometry={g.glass} at={O} c="#b9dccf" m="glass" />
      <Geo geometry={g.edge} at={O} c="#7fb3a2" m="glass" />
      <Geo geometry={g.chrome} at={O} c={CHROME} m="chrome" />
      <Geo geometry={g.face} at={O} c="#5b5f65" m="plastic" shadow={false} />
      <Geo geometry={g.hose} at={O} c="#aeb3b9" m="chrome" />
      <Geo geometry={g.mixer} at={O} c="#74777c" m="metal" />
    </>
  )
}

/* -------------------------------------------------- zafacón ovalado de pared */
/** Cuerpo y aro de la tapa en `color`; la tapa a presión, en `accent`. */
export function OvalBin({ w, d, h, c, a }: MP) {
  const lidH = clamp(h * 0.2, 3, 6)
  const [body, seam, ring, flap] = useMemo(() => {
    const stadium = (sw: number, sd: number) => {
      const r = Math.min(sw, sd) / 2
      const x = Math.max(0, sw / 2 - r)
      const s = new Shape()
      s.moveTo(-x, -r)
      s.lineTo(x, -r)
      s.absarc(x, 0, r, -Math.PI / 2, Math.PI / 2, false)
      s.lineTo(-x, r)
      s.absarc(-x, 0, r, Math.PI / 2, Math.PI * 1.5, false)
      return s
    }
    return [
      extrudeUp(stadium(w - 0.4, d - 0.4), h - lidH - 0.4, 0.4),
      extrudeUp(stadium(w - 1.2, d - 1.2), 0.8),
      extrudeUp(stadium(w, d), lidH - 0.4, 0.4),
      extrudeUp(stadium(w - 1.8, d - 1.8), 0.8, 0.3),
    ]
  }, [w, d, h, lidH])
  return (
    <>
      <Geo geometry={body} at={[0, 0, 0]} c={steelOf(c)} m="steel" />
      <Geo geometry={seam} at={[0, h - lidH - 0.6, 0]} c={DARK} m="plastic" shadow={false} />
      <Geo geometry={ring} at={[0, h - lidH, 0]} c={steelOf(c)} m="steel" />
      <Geo geometry={flap} at={[0, h - 0.8, 0]} c={a} m="plastic" />
    </>
  )
}

/* ------------------------------------------------------------ espejo biselado */
/** Espejo sin marco: canto metálico, bisel inclinado de verdad en inglete y luna central. Sin brillos pintados. */
export function BeveledMirror({ w, d, h, c }: MP) {
  const g = useMemo(() => {
    const Z = d / 2
    const f = Math.min(clamp(Math.min(w, h) * 0.09, 1, 5), Math.min(w, h) * 0.25)
    const rise = Math.min(0.5, d * 0.35) // cuánto sube el bisel del canto a la luna
    const e = Math.min(0.35, f * 0.1)
    const m = Math.min(0.2, f * 0.1) // junta entre bisel y luna
    return {
      back: box([-w / 2, w / 2], [0, h], [-Z, Z - rise - Math.min(0.35, d * 0.15)], Math.min(0.3, d * 0.2)),
      bevel: miterFrame(w - 2 * e, h - 2 * e, [[0, -Z], [0, Z - rise], [f, Z - 0.02], [f, -Z]], h / 2),
      glass: box([-w / 2 + e + f + m, w / 2 - e - f - m], [e + f + m, h - e - f - m], [-Z + d * 0.2, Z - 0.02], 0),
    }
  }, [w, d, h])
  return (
    <>
      <Geo geometry={g.back} at={O} c={c} m="metal" />
      {g.bevel.map((q, i) => (
        <Geo key={i} geometry={q} at={O} c="#dfe7e8" m="mirror" shadow={false} />
      ))}
      <Geo geometry={g.glass} at={O} c="#f1f5f5" m="mirror" shadow={false} />
    </>
  )
}

/* ------------------------------------------------------ accesorios de pared */
/**
 * La pared queda en z = −d/2. params.style:
 *  'paper' (portarrollos) · 'cornerShelf' (repisa de esquina) · 'dish' (plato redondo en un tubo curvo)
 *  'towelBar' (toallero, por defecto).
 */
export function BathAccessory(p: MP) {
  if (p.params?.style === 'paper') return <PaperHolder {...p} />
  if (p.params?.style === 'cornerShelf') return <CornerShelf {...p} />
  if (p.params?.style === 'dish') return <ShowerDish {...p} />
  return <TowelBar {...p} />
}

/** El acero cepillado de la serie se ve más claro que su color plano: lo que refleja es casi todo la habitación. */
const steelOf = (c: string) => tint(c, 1.27)

/** Placa de pared con las puntas redondeadas (contorno en XY, grosor hacia +z). */
function usePlate(w: number, h: number, t: number) {
  return useMemo(() => {
    const r = w / 2
    const s = new Shape()
    s.moveTo(-r, r)
    s.absarc(0, r, r, Math.PI, Math.PI * 2, false)
    s.lineTo(r, h - r)
    s.absarc(0, h - r, r, 0, Math.PI, false)
    s.lineTo(-r, r)
    return new ExtrudeGeometry(s, { depth: t, bevelEnabled: false, curveSegments: 12 })
  }, [w, h, t])
}

/** Brazo pegado a la pared que dobla al frente y sostiene la barra; rollo de papel en `accent`. */
function PaperHolder({ w, d, h, c, a }: MP) {
  const X = w / 2
  const Z = d / 2
  const R = Math.min(h, d - 1) / 2
  const y = h / 2
  const zr = Z - R
  const plate = usePlate(4, 6.4, 1)
  // rollo con el canto blando y una vuelta suelta por delante
  const roll = useMemo(() => {
    const L = Math.max(0.4, w - 2.8)
    const e = Math.min(0.5, R * 0.1)
    const wound = lathe([[Math.min(1.9, R * 0.38), 0], [R - 0.1, 0, e], [R, e * 1.2, e], [R, L - e * 1.2, e], [R - 0.1, L, e], [Math.min(1.9, R * 0.38), L]], { seg: 48 })
    return wound
  }, [w, R])
  return (
    <>
      <Geo geometry={plate} at={[X - 3.4, y - 3.2, -Z]} c={steelOf(c)} m="steel" />
      <Ex x={[-X + 0.5, X - 3]} y={[y - 1.4, y + 1.4]} z={[-Z + 0.5, -Z + 0.9]} c={steelOf(c)} m="steel" />
      <Ex x={[-X + 0.4, -X + 0.8]} y={[y - 1.4, y + 1.4]} z={[-Z + 0.5, zr]} c={steelOf(c)} m="steel" />
      <Rod a={[-X, y, zr]} b={[-X + 0.6, y, zr]} r={1.5} c={steelOf(c)} m="steel" />
      <Rod a={[-X + 0.4, y, zr]} b={[X - 0.4, y, zr]} r={0.9} c={steelOf(c)} m="steel" />
      <Rod a={[X - 0.6, y, zr]} b={[X, y, zr]} r={1.5} c={steelOf(c)} m="steel" />
      <Geo geometry={roll} at={[-X + 1.4, y, zr]} rot={[0, 0, -Math.PI / 2]} c={a} m="cotton" />
      <Rod a={[-X + 1.35, y, zr]} b={[X - 1.35, y, zr]} r={Math.min(2, R * 0.4)} c="#b59a74" m="paint" seg={24} />
    </>
  )
}

/** Toallero de una o dos barras (params.bars); params.towel cuelga una toalla del color `accent`. */
function TowelBar({ w, d, h, c, a, params }: MP) {
  const X = w / 2
  const Z = d / 2
  const y = h / 2
  const br = Math.min(0.9, h / 2)
  const bars = pNum(params, 'bars', 1) >= 2 ? [Z - br, Z - br - d * 0.42] : [Z - br]
  const plate = usePlate(3.6, Math.max(h, 3.7), 0.8)
  return (
    <>
      {[-1, 1].map((s) => (
        <group key={s}>
          <Geo geometry={plate} at={[s * (X - 1.8), 0, -Z]} c={steelOf(c)} m="steel" />
          <Ex x={s < 0 ? [-X, -X + 0.6] : [X - 0.6, X]} y={[y - 1.1, y + 1.1]} z={[-Z + 0.4, Z - 0.2]} c={steelOf(c)} m="steel" />
        </group>
      ))}
      {bars.map((z) => (
        <Rod key={z} a={[-X + 0.3, y, z]} b={[X - 0.3, y, z]} r={br} c={steelOf(c)} m="steel" />
      ))}
      {pBool(params, 'towel', false) && <Towel x0={-X + 6} x1={X - 4} y={y} z={Z - br} c={a} />}
    </>
  )
}

/** Toalla de una pieza doblada sobre una barra que corre en X, con ondas suaves y cenefa. */
function Towel({ x0, x1, y, z, c }: { x0: number; x1: number; y: number; z: number; c: string }) {
  const g = useMemo(() => {
    const L = Math.max(1, x1 - x0)
    const cx = (x0 + x1) / 2
    // perfil lateral (x del contorno = z): U invertida de 0,9 cm de grueso
    const [ri, t] = [0.95, 0.9]
    const s = new Shape()
    s.moveTo(z + ri + t, y - 64)
    s.lineTo(z + ri + t, y)
    s.absarc(z, y, ri + t, 0, Math.PI, false)
    s.lineTo(z - ri - t, y - 54)
    s.lineTo(z - ri, y - 54)
    s.lineTo(z - ri, y)
    s.absarc(z, y, ri, Math.PI, 0, true)
    s.lineTo(z + ri, y - 64)
    s.closePath()
    const sheet = move(extrude(s, -L / 2, L / 2, 0.25, { curve: 10, steps: 18 }), [cx, 0, 0], [0, -Math.PI / 2, 0])
    const wave = (g: BufferGeometry) => {
      const p = g.getAttribute('position')
      for (let i = 0; i < p.count; i++) {
        const fall = clamp((y - p.getY(i)) / 60, 0, 1) // cuelga más suelta abajo
        const zz = p.getZ(i)
        // sólo se hunde hacia la barra: no pasa del plano que ya ocupaba
        p.setZ(i, zz - Math.sign(zz - z) * 0.55 * fall * (0.5 + 0.5 * Math.sin((p.getX(i) - x0) * 0.42 + 0.8)))
      }
      return smooth(g, 0.8)
    }
    const band = [5, 7, 20, 22].map((q) => move(box([-L / 2 + 0.3, L / 2 - 0.3], [y - 64 + q, y - 64 + q + 1], [z + ri + 0.2, z + ri + t + 0.3], 0.1), [cx, 0, 0]))
    return { sheet: wave(sheet), band: fuse(band) }
  }, [x0, x1, y, z])
  return (
    <>
      <Geo geometry={g.sheet} at={O} c={c} m="cotton" />
      <Geo geometry={g.band} at={O} c={tint(c, 1.18)} m="cotton" shadow={false} />
    </>
  )
}

/** Botellas de la repisa: x, z (cm desde el rincón), bandeja (0 = abajo), alto, radio, color. */
const BOTTLES: [number, number, number, number, number, string][] = [
  [5, 12.5, 0, 14, 2.5, '#e6d9b8'],
  [11.5, 7.5, 0, 14, 2.7, '#efc987'],
  [5.2, 5.4, 0, 18, 2.4, '#2a2b30'],
  [15, 3.2, 0, 13, 1.9, '#6d2745'],
  [7.5, 8, 1, 3.4, 3.8, '#b5313c'],
  [5.5, 11.5, 2, 13, 2, '#8fc96a'],
  [12, 5.5, 2, 16, 2.2, '#5fb8a5'],
  [5, 5, 2, 15, 2.5, '#8a62c9'],
]

/** Tres bandejas de acero con forro (`accent`) entre dos pletinas. El rincón es la esquina trasera izquierda. */
function CornerShelf({ w, d, h, c, a, params }: MP) {
  const rim = Math.min(5, h * 0.09)
  // borde superior de cada bandeja, de abajo arriba (proporciones de la foto del producto)
  const tops = [h * 0.21, h * 0.69, h]
  const [band, liner, floor] = useMemo(() => {
    /** Contorno con el rincón en (i, i) y el frente curvo; `i` = cuánto se mete hacia dentro. */
    const outline = <T extends Path>(s: T, i: number): T => {
      const x1 = w - i
      const z1 = d - i
      s.moveTo(i, i)
      s.lineTo(x1, i)
      s.lineTo(x1, d * 0.2)
      s.quadraticCurveTo(w * 0.86 - i, d * 0.86 - i, w * 0.2, z1)
      s.lineTo(i, z1)
      s.lineTo(i, i)
      return s
    }
    const ring = (o: number, i: number, rh: number) => {
      const s = outline(new Shape(), o)
      s.holes.push(outline(new Path(), i))
      return extrudeUp(s, rh)
    }
    return [ring(0, 0.4, rim), ring(0.4, 1, rim + 0.2), extrudeUp(outline(new Shape(), 0.4), 0.5)]
  }, [w, d, rim])
  // agujeros de desagüe en filas, como en el plástico del original
  const holes = useMemo(() => {
    const dots: BufferGeometry[] = []
    const step = w * 0.115
    for (let i = 1; i < 9; i++)
      for (let j = 1; j < 9; j++) {
        const [x, z] = [i * step + w * 0.04, j * step + d * 0.04]
        if ((x / w) ** 2.3 + (z / d) ** 2.3 < 0.62) dots.push(move(lathe([[0, 0.02], [w * 0.036, 0.02], [w * 0.036, 0], [0, 0]], { seg: 12, round: 1 }), [x, 0, z]))
      }
    return fuse(dots)
  }, [w, d])
  const full = pBool(params, 'bottles', false)
  const bottles = useMemo(() => {
    if (!full) return null
    const caps: BufferGeometry[] = []
    const body = BOTTLES.map(([bx, bz, t, bh, r]) => {
      const at: Vec3 = [bx, [h * 0.21, h * 0.69, h][t] - rim + 0.7, bz]
      if (bh <= 6) return move(lathe([[0, 0], [r, 0, 0.5], [r, bh, 0.8], [0, bh]], { seg: 28 }), at) // tarro bajo
      caps.push(move(lathe([[0, bh], [r * 0.5, bh, 0.1], [r * 0.5, bh + 2, 0.4], [0, bh + 2.2]], { seg: 20 }), at))
      return move(lathe([[0, 0], [r, 0, 0.5], [r, bh * 0.76, r * 0.6], [r * 0.42, bh * 0.95, r * 0.3], [r * 0.42, bh + 0.2], [0, bh + 0.2]], { seg: 28 }), at)
    })
    return { body, caps: fuse(caps) }
  }, [full, h, rim])
  return (
    <group position={[-w / 2, 0, -d / 2]}>
      {tops.map((y) => (
        <group key={y}>
          <Geo geometry={band} at={[0, y - rim, 0]} c={steelOf(c)} m="steel" />
          <Geo geometry={liner} at={[0, y - rim, 0]} c={a} m="plastic" />
          <Geo geometry={floor} at={[0, y - rim + 0.2, 0]} c={a} m="plastic" />
          <Geo geometry={holes} at={[0, y - rim + 0.72, 0]} c="#dfe0de" m="paint" shadow={false} />
        </group>
      ))}
      {/* pletinas con gancho abajo */}
      <Ex x={[w - 3.8, w - 1.4]} y={[2, h - 0.2]} z={[0.4, 1.35]} c={steelOf(c)} m="steel" />
      <Ex x={[0.4, 1.35]} y={[2, h - 0.2]} z={[d - 3.8, d - 1.4]} c={steelOf(c)} m="steel" />
      <Rod a={[w - 2.2, 2, 0.3]} b={[w - 2.2, 0.6, 2.6]} r={0.5} c={steelOf(c)} m="steel" />
      <Rod a={[w - 2.2, 0.6, 2.6]} b={[w - 2.2, 2.8, 3.6]} r={0.5} c={steelOf(c)} m="steel" />
      <Rod a={[0.3, 2, d - 2.2]} b={[2.6, 0.6, d - 2.2]} r={0.5} c={steelOf(c)} m="steel" />
      <Rod a={[2.6, 0.6, d - 2.2]} b={[3.6, 2.8, d - 2.2]} r={0.5} c={steelOf(c)} m="steel" />
      {bottles && (
        <>
          {bottles.body.map((q, i) => (
            <Geo key={i} geometry={q} at={O} c={BOTTLES[i][5]} m="plastic" />
          ))}
          <Geo geometry={bottles.caps} at={O} c="#e9e7e1" m="plastic" />
        </>
      )}
    </group>
  )
}

/** Plato redondo perforado atravesado por un tubo que nace y muere en la pared (BÄSINGEN). */
function ShowerDish({ w, d, h, c }: MP) {
  const Z = d / 2
  const R = w / 2
  const r = clamp(w * 0.095, 0.8, 2)
  const zt = -Z + d * 0.4 // eje del tubo
  const y0 = h * 0.4
  const rim = clamp(h * 0.095, 1.5, 4)
  const [tube, ring] = useMemo(() => {
    const path = new CatmullRomCurve3(
      [
        [r, -Z],
        [r * 1.1, -Z + d * 0.16],
        [h * 0.11, -Z + d * 0.34],
        [h * 0.24, zt],
        [h * 0.5, zt],
        [h * 0.76, zt],
        [h * 0.89, -Z + d * 0.34],
        [h - r * 1.1, -Z + d * 0.16],
        [h - r, -Z],
      ].map(([y, z]) => new Vector3(0, y, z)),
      false,
      'centripetal',
    )
    const s = new Shape()
    s.absarc(0, 0, R, 0, Math.PI * 2, false)
    const hole = new Path()
    hole.absarc(0, 0, R - Math.min(0.5, R * 0.3), 0, Math.PI * 2, false)
    s.holes.push(hole)
    return [new TubeGeometry(path, 48, r, 14), extrudeUp(s, rim, Math.min(0.15, R * 0.05))]
  }, [d, h, Z, zt, r, R, rim])
  const zc = Z - R
  return (
    <>
      <Geo geometry={tube} at={[0, 0, 0]} c={c} m="paint" />
      <Geo geometry={ring} at={[0, y0, zc]} c={c} m="paint" />
      <Cy at={[0, y0 + 0.4, zc]} r={Math.max(0.1, R - 0.4)} h={0.5} c={c} m="paint" seg={36} />
      {/* agujeros de desagüe */}
      {[-2, -1, 0, 1, 2].flatMap((i) =>
        [0, 1].map((k) => <Cy key={`${i}${k}`} at={[i * R * 0.27, y0 + 0.66, zc + R * (0.22 + k * 0.32) + (i % 2 ? R * 0.1 : 0)]} r={R * 0.055} h={0.05} c={shade(c, -0.6)} m="paint" seg={10} shadow={false} />),
      )}
    </>
  )
}
