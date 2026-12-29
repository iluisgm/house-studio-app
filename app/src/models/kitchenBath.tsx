import { useMemo } from 'react'
import { Path } from 'three'
import type { BufferGeometry } from 'three'
import { clamp } from '../core/units'
import { WalkInShower, WallSink } from './bath'
import { box, flow, fuse, lathe, loft, move, rod, rrect, slab, tint, tube } from './geo'
import type { Ring } from './geo'
import { CHROME, DARK, Geo, isWoodColor } from './kit'
import type { MP, Vec3 } from './kit'
import { drain, gooseneck } from './parts'
import { DoorBody } from './storage'

const O: Vec3 = [0, 0, 0]

/** Meseta: cuerpo con puertas + tope en accent (sobresale al frente hasta el límite de la caja). */
export function KitchenCounter(p: MP) {
  return <DoorBody {...p} top={clamp(p.h * 0.04, p.h * 0.02, 4)} plinth={clamp(p.h * 0.1, p.h * 0.05, 10)} doorsDefault={Math.max(1, Math.round(p.w / 50))} stone />
}

/** Fregadero encastrado de verdad: mueble abierto, encimera con hueco y poceta de acero de esquinas redondas. */
export function KitchenSink({ w, d, h, c, a, params }: MP) {
  const X = w / 2
  const Z = d / 2
  const fh = clamp(h * 0.1, h * 0.06, 11) // alto reservado al grifo
  const hs = h - fh
  const y1 = hs - clamp(hs * 0.04, hs * 0.02, 4)
  const g = useMemo(() => {
    const k = Math.min(1, w / 60, d / 45, h / 70)
    const [bx, bz] = [w * 0.27, d * 0.3] // semiejes de la poceta
    const [cx, cz] = [-w * 0.15, d * 0.03]
    const depth = Math.min(hs * 0.24, 19)
    const top = rrect(w, d, 0.6 * k)
    const hole = new Path()
    const [hx, hz, q] = [bx + 0.1 * k, bz + 0.1 * k, Math.min(5, bz * 0.35)]
    hole.moveTo(cx - hx + q, cz - hz)
    hole.lineTo(cx + hx - q, cz - hz)
    hole.quadraticCurveTo(cx + hx, cz - hz, cx + hx, cz - hz + q)
    hole.lineTo(cx + hx, cz + hz - q)
    hole.quadraticCurveTo(cx + hx, cz + hz, cx + hx - q, cz + hz)
    hole.lineTo(cx - hx + q, cz + hz)
    hole.quadraticCurveTo(cx - hx, cz + hz, cx - hx, cz + hz - q)
    hole.lineTo(cx - hx, cz - hz + q)
    hole.quadraticCurveTo(cx - hx, cz - hz, cx - hx + q, cz - hz)
    top.holes.push(hole)
    const ring = (y: number, o: number): Ring => ({ y, a: bx + o, b: bz + o, cx, cz, n: 7 })
    const basin = loft(
      [ring(hs - depth - 0.8 * k, -4 * k), ring(hs - depth, -1.4 * k), ring(hs - 1.5 * k, 0), ring(hs - 0.05, 0.1 * k), ring(hs + 0.02, 1.5 * k), ring(hs + 0.3 * k, 1.4 * k), ring(hs + 0.35 * k, 0.4 * k), ring(hs - 0.2 * k, -0.4 * k), ring(hs - depth + 2.5 * k, -1.1 * k), ring(hs - depth + 0.6 * k, -2.4 * k), ring(hs - depth, -5 * k)],
      { count: 72 },
    )
    const zt = cz - bz - Math.min(4.5 * k, d * 0.08)
    const lever = fuse([
      move(lathe([[0, 0], [1.5 * k, 0], [1.4 * k, 2.6 * k, 0.5 * k], [0, 2.8 * k]], { seg: 22 }), [cx + 6 * k, hs, zt]),
      rod([cx + 6 * k, hs + 2 * k, zt], [cx + 10.5 * k, hs + 3.8 * k, zt], 0.5 * k, { round: true, seg: 12 }),
    ])
    // escurridor: nervios junto a la poceta
    const grooves: BufferGeometry[] = []
    const gx: [number, number] = [cx + bx + 4 * k, X - 3 * k]
    if (gx[1] - gx[0] > 12) for (let i = -3; i <= 3; i++) grooves.push(rod([gx[0], hs - 0.1, cz + (i * bz) / 4], [gx[1], hs - 0.1, cz + (i * bz) / 4], 0.44, { round: true, seg: 10 }))
    return {
      top: slab(top, y1, hs, 0.5 * k, 8),
      basin,
      drain: drain([cx, hs - depth, cz], 3.2 * k),
      tap: fuse([gooseneck([cx, hs, zt], h, Math.min(17 * k, bz * 1.1), 3 * k, Math.min(0.95 * k, fh * 0.1)), lever]),
      grooves: grooves.length ? fuse(grooves) : null,
    }
  }, [w, d, h, hs, y1, fh, X])
  return (
    <>
      <DoorBody w={w} d={d} h={y1} c={c} a={a} params={params} plinth={clamp(hs * 0.1, hs * 0.05, 10)} doorsDefault={Math.max(1, Math.round(w / 50))} hollow />
      <Geo geometry={g.top} at={O} c={a} m={isWoodColor(a) ? 'wood' : 'stone'} />
      <Geo geometry={g.basin} at={O} c="#b8bec6" m="steel" />
      <Geo geometry={g.drain} at={O} c="#6f757d" m="metal" />
      {g.grooves && <Geo geometry={g.grooves} at={O} c={tint(a, 0.9)} m={isWoodColor(a) ? 'wood' : 'stone'} shadow={false} />}
      <Geo geometry={g.tap} at={O} c={CHROME} m="chrome" />
    </>
  )
}

/* ---------------------------------------------------------------- inodoro */
/** Inodoro de una sola curva: pie faldón, taza ovalada, asiento y tapa con junta de sombra, y cisterna redondeada. */
export function Toilet({ w, d, h, c, a, params }: MP) {
  // params.lever: palanca lateral y tanque del ancho completo; si no, botón arriba
  const lever = params?.lever === true
  const g = useMemo(() => {
    const X = w / 2
    const Z = d / 2
    const k = Math.min(1, w / 34, d / 60, h / 66)
    const seatY = h * 0.5
    const tankD = d * 0.26
    const zt = -Z + tankD // frente de la cisterna
    const zb = -Z + tankD * 0.35 // espalda de la taza, bajo la cisterna
    const zm = Z - Math.min(X * 1.25, d * 0.34) // punto más ancho
    const ax = X * 0.97
    const back = zm - zb
    const front = Z - zm
    // `f` ancho, `b` y `p` cuánto llegan atrás y al frente (0–1)
    const ring = (y: number, f: number, b: number, p: number, n = 2.5): Ring => ({ y, a: ax * f, b: back * b, bf: front * p, cz: zm, n, nf: 2.2 })
    const bowl = loft(
      flow([ring(0, 0.56, 0.86, 0.5, 3), ring(0.9 * k, 0.6, 0.9, 0.55, 3), ring(seatY * 0.12, 0.58, 0.9, 0.52, 3), ring(seatY * 0.36, 0.6, 0.91, 0.56, 3), ring(seatY * 0.6, 0.76, 0.94, 0.76, 2.8), ring(seatY * 0.8, 0.93, 0.98, 0.93), ring(seatY - 2.6 * k, 0.985, 1, 0.98), ring(seatY - 0.7 * k, 0.985, 1, 0.98), ring(seatY - 0.2 * k, 0.96, 0.98, 0.955)]),
      { count: 60 },
    )
    // asiento y tapa: por detrás terminan rectos antes de la cisterna
    const bs = (zm - (zt + 1.2 * k)) / back
    const cover = (y0: number, y1: number, o: number, dome: number) =>
      loft(
        [
          { ...ring(y0, 0.95 * o, bs * 0.98, 0.95 * o), n: 4 },
          { ...ring(y0 + 0.4 * k, o, bs, o), n: 4 },
          { ...ring(y1 - 0.7 * k, o, bs, o), n: 4 },
          { ...ring(y1 - 0.15 * k, 0.965 * o, bs * 0.98, 0.965 * o), n: 4 },
          { ...ring(y1 + dome * 0.6, 0.75 * o, bs * 0.8, 0.75 * o), n: 3.4 },
          { ...ring(y1 + dome, 0.4 * o, bs * 0.45, 0.4 * o), n: 2.6 },
        ],
        { count: 60 },
      )
    const seat = cover(seatY, seatY + 1.9 * k, 1, 0)
    const lid = cover(seatY + 2.2 * k, seatY + 3.8 * k, 0.985, 0.5 * k)
    const hinges = [-1, 1].map((s) => rod([s * ax * 0.42 - 1.6 * k, seatY + 2 * k, zt + 1.6 * k], [s * ax * 0.42 + 1.6 * k, seatY + 2 * k, zt + 1.6 * k], 1 * k, { round: true, seg: 14 }))
    // cisterna: se abre un poco hacia arriba
    const tw = X * (lever ? 0.96 : 0.82)
    const lt = Math.min(2.6 * k, h * 0.05)
    const tz = -Z + tankD / 2
    const tr = (y: number, f: number, b: number): Ring => ({ y, a: tw * f, b: (tankD / 2) * b, cz: -Z + (tankD / 2) * b, n: 7 })
    const tank = loft([tr(seatY - 5 * k, 0.8, 0.84), tr(seatY - 2 * k, 0.88, 0.9), tr(seatY + (h - seatY) * 0.4, 0.95, 0.96), tr(h - lt, 0.98, 0.985)], { count: 64 })
    const ltr = (y: number, o: number): Ring => ({ y, a: X * (lever ? 1 : 0.86) - o, b: tankD / 2 + 0.25 * k - o, cz: tz + 0.25 * k, n: 8 })
    const ht = lever ? h : h - 0.4 * k // con botón, es el botón el que llega al alto total
    const lidT = loft([ltr(h - lt + 0.15 * k, 0.9 * k), ltr(h - lt + 0.5 * k, 0), ltr(ht - 0.8 * k, 0), ltr(ht - 0.2 * k, 0.5 * k), ltr(ht, 1.6 * k)], { count: 64 })
    const yl = h - lt - Math.min(6, h * 0.08)
    const knob = lever
      ? fuse([
          move(lathe([[0, 0], [1.7 * k, 0], [1.6 * k, 0.9 * k, 0.4 * k], [0.9 * k, 1.6 * k, 0.3 * k], [0, 1.6 * k]], { seg: 24 }), [-w * 0.34, yl, zt - 0.4 * k], [Math.PI / 2, 0, 0]),
          tube([[-w * 0.34, yl, zt + 1 * k], [-w * 0.27, yl - 0.2 * k, zt + 1.3 * k], [-w * 0.17, yl - 1 * k, zt + 1.3 * k]], 0.75 * k, { seg: 16, sides: 12 }),
          move(lathe([[0, -0.9 * k], [0.9 * k, -0.5 * k, 0.4 * k], [0.9 * k, 0.5 * k, 0.4 * k], [0, 0.9 * k]], { seg: 16 }), [-w * 0.17, yl - 1 * k, zt + 1.3 * k]),
        ])
      : move(lathe([[0, -0.4 * k], [2.3 * k, -0.4 * k], [2.3 * k, 0.12 * k, 0.1 * k], [2 * k, 0.2 * k, 0.05 * k], [0, 0.2 * k]], { seg: 28 }), [0, h - 0.2 * k, tz])
    return { bowl, seat, lid: fuse([lid, ...hinges]), tank, lidT, knob, bolts: fuse([-1, 1].map((s) => move(lathe([[0, 0], [1 * k, 0], [0.9 * k, 0.7 * k, 0.4 * k], [0, 0.9 * k]], { seg: 16 }), [s * ax * 0.57, 1.6 * k, zm - back * 0.45], [0, 0, (-s * Math.PI) / 2]))) }
  }, [w, d, h, lever])
  return (
    <>
      <Geo geometry={g.bowl} at={O} c={c} m="ceramic" />
      <Geo geometry={g.tank} at={O} c={c} m="ceramic" />
      <Geo geometry={g.lidT} at={O} c={tint(c, 0.98)} m="ceramic" />
      <Geo geometry={g.seat} at={O} c={tint(c, 0.93)} m="lacquer" />
      <Geo geometry={g.lid} at={O} c={tint(c, 0.99)} m="lacquer" />
      <Geo geometry={g.bolts} at={O} c={tint(c, 0.9)} m="plastic" shadow={false} />
      <Geo geometry={g.knob} at={O} c={lever ? tint(c, 0.94) : a} m={lever ? 'ceramic' : 'chrome'} />
    </>
  )
}

/* ------------------------------------------------------------- lavamanos */
export function BathSink(p: MP) {
  return p.params?.style === 'wall' ? <WallSink {...p} /> : <PedestalSink {...p} />
}

/** Lavamanos de pedestal: cubeta en D con repisa para el grifo y columna torneada en óvalo. */
function PedestalSink({ w, d, h, c, a }: MP) {
  const g = useMemo(() => {
    const X = w / 2
    const Z = d / 2
    const k = Math.min(1, w / 45, d / 36, h / 70)
    const rim = h - Math.min(13, h * 0.16)
    const bowlH = clamp(rim * 0.2, rim * 0.1, 17)
    // contorno exterior: recto atrás, redondo al frente
    const o = (y: number, f: number, zz = 0): Ring => ({ y, a: X * f, b: Z * f, cz: zz, n: 7, nf: 2.7 })
    // cubeta: óvalo adelantado, deja la repisa del grifo detrás
    const cz = d * 0.09
    const i = (y: number, f: number): Ring => ({ y, a: X * 0.8 * f, b: Z * 0.68 * f, cz, n: 2.6 })
    const basin = loft(
      flow([o(rim - bowlH, 0.42, -d * 0.1), o(rim - bowlH * 0.86, 0.56, -d * 0.08), o(rim - bowlH * 0.5, 0.8, -d * 0.04), o(rim - 3.4 * k, 0.965), o(rim - 1 * k, 1), o(rim - 0.25 * k, 0.99), o(rim, 0.965), i(rim, 1.03), i(rim - 0.5 * k, 0.99), i(rim - bowlH * 0.35, 0.9), i(rim - bowlH * 0.62, 0.68), i(rim - bowlH * 0.74, 0.35), i(rim - bowlH * 0.76, 0.12)], 3),
      { count: 72 },
    )
    const p = Math.min(w, d)
    const pz = -Z * 0.42
    const ped = (y: number, f: number): Ring => ({ y, a: p * f, b: p * f * 0.85, cz: pz, n: 2.5 })
    const pedestal = loft(flow([ped(0, 0.27), ped(1.2 * k, 0.28), ped(3 * k, 0.265), ped(rim * 0.14, 0.2), ped(rim * 0.45, 0.165), ped(rim * 0.68, 0.185), ped(rim - bowlH * 0.8, 0.27)]), { count: 48 })
    const zt = -Z + d * 0.13
    const r = Math.min(1.1 * k, (h - rim) * 0.12)
    const handles = [-1, 1].map((s) => {
      const x = s * Math.min(9 * k, X * 0.4)
      return fuse([
        move(lathe([[0, 0], [1.9 * k, 0], [1.8 * k, 0.6 * k, 0.2 * k], [1 * k, 1.2 * k, 0.4 * k], [1 * k, 3 * k], [1.4 * k, 3.8 * k, 0.4 * k], [0, 4.4 * k]], { seg: 24 }), [x, rim - 0.02, zt]),
        rod([x, rim + 3.6 * k, zt], [x + s * 3.8 * k, rim + 4.2 * k, zt + 0.6 * k], 0.55 * k, { round: true, seg: 12 }),
      ])
    })
    return {
      basin, pedestal,
      drain: fuse([drain([0, rim - bowlH * 0.77, cz], 2.4 * k), move(lathe([[0, 0], [1.2 * k, 0], [1.1 * k, 0.25 * k, 0.1 * k], [0, 0.25 * k]], { seg: 20 }), [0, rim - bowlH * 0.32, cz - Z * 0.68 * 0.885], [Math.PI / 2 - 0.25, 0, 0])]),
      spout: gooseneck([0, rim, zt], h, Math.min(d * 0.3, 13), (h - rim) * 0.4, r),
      handles: fuse(handles),
    }
  }, [w, d, h])
  return (
    <>
      <Geo geometry={g.pedestal} at={O} c={c} m="ceramic" />
      <Geo geometry={g.basin} at={O} c={c} m="ceramic" />
      <Geo geometry={g.drain} at={O} c="#8a9097" m="metal" shadow={false} />
      <Geo geometry={g.spout} at={O} c={CHROME} m="chrome" />
      <Geo geometry={g.handles} at={O} c={a} m="chrome" />
    </>
  )
}

/* ----------------------------------------------------------------- ducha */
export function Shower(p: MP) {
  return p.params?.style === 'walkin' ? <WalkInShower {...p} /> : <ShowerCabin {...p} />
}

/** Cabina: plato con caída, cristales con perfilería fina, puerta con tirador y columna de ducha. */
function ShowerCabin({ w, d, h, c, a }: MP) {
  const g = useMemo(() => {
    const X = w / 2
    const Z = d / 2
    const k = Math.min(1, w / 70, d / 70, h / 180)
    const tray = clamp(h * 0.04, h * 0.02, 9)
    const o = (y: number, q: number): Ring => ({ y, a: X - q, b: Z - q, n: 16 })
    const plate = loft([o(0, 0.6 * k), o(0.6 * k, 0), o(tray - 1 * k, 0), o(tray - 0.2 * k, 0.5 * k), o(tray, 1.4 * k), o(tray, 4.4 * k), o(tray - 0.6 * k, 5.4 * k), o(tray - 2 * k, 7 * k), o(tray - 2.6 * k, Math.min(X, Z) * 0.6)], { count: 96 })
    const p = 1.6 * k // perfil
    const [x0, x1, z0, z1] = [-X + 2 * k, X - 2 * k, -Z + 2 * k, Z - 2 * k]
    const xd = x0 + (x1 - x0) * 0.36 // montante entre el fijo y la puerta
    const y0 = tray
    const yt = h - p
    const bar = (x: [number, number], y: [number, number], z: [number, number]) => box(x, y, z, p * 0.18)
    const frame = [
      bar([x1 - p, x1], [y0, h], [z1 - p, z1]), bar([x0, x0 + p], [y0, h], [z1 - p, z1]), bar([x1 - p, x1], [y0, h], [z0, z0 + p]), bar([xd - p / 2, xd + p / 2], [y0 + p, yt], [z1 - p * 0.9, z1 - p * 0.1]),
      bar([x0 + p, x1 - p], [yt, h], [z1 - p, z1]), bar([x1 - p, x1], [yt, h], [z0 + p, z1 - p]),
      bar([x0 + p, x1 - p], [y0 - 0.1, y0 + p], [z1 - p, z1]), bar([x1 - p, x1], [y0 - 0.1, y0 + p], [z0 + p, z1 - p]),
    ]
    const zg = z1 - p / 2
    const t = 0.35 * k
    const glass = fuse([
      box([x0 + p, xd - p / 2], [y0 + p, yt], [zg - t, zg + t], 0),
      box([xd + p / 2 + 0.3 * k, x1 - p - 0.3 * k], [y0 + p + 0.4 * k, yt - 0.4 * k], [zg - t, zg + t], 0),
      box([x1 - p / 2 - t, x1 - p / 2 + t], [y0 + p, yt], [z0 + p, z1 - p], 0),
    ])
    // tirador de barra a los dos lados del cristal
    const hx = xd + 6 * k
    const [ha, hb] = [h * 0.46, h * 0.46 + 24 * k]
    const zo = Math.min(Z - 0.7 * k, zg + 3 * k)
    const chrome: BufferGeometry[] = [
      rod([hx, ha, zo], [hx, hb, zo], 0.6 * k, { round: true, seg: 14 }), rod([hx, ha, zg - 3 * k], [hx, hb, zg - 3 * k], 0.6 * k, { round: true, seg: 14 }),
      rod([hx, ha + 3 * k, zg - 3 * k], [hx, ha + 3 * k, zo], 0.45 * k, { seg: 12 }), rod([hx, hb - 3 * k, zg - 3 * k], [hx, hb - 3 * k, zo], 0.45 * k, { seg: 12 }),
    ]
    // columna: tubo que sube y se curva hasta el rociador; ducha de mano en su barra
    const [px, pz] = [-X + 6 * k, -Z + 6 * k]
    const R = clamp(w * 0.12, w * 0.08, 13)
    const [rx, rz] = [px + R * 1.35, pz + R * 1.35]
    const yh = h * 0.95
    chrome.push(tube([[px, tray + h * 0.42, pz], [px, yh - 14 * k, pz], [px, yh - 5 * k, pz], [px + R * 0.22, yh, pz + R * 0.22], [px + R * 0.9, yh, pz + R * 0.9], [rx, yh, rz]], 0.95 * k, { seg: 56, sides: 12 }))
    chrome.push(rod([rx, yh, rz], [rx, yh - 3 * k, rz], 0.9 * k), move(lathe([[0, 0], [R * 0.97, 0], [R, 0.5 * k, 0.25 * k], [R * 0.9, 1 * k, 0.3 * k], [R * 0.16, 1.7 * k, 0.4 * k], [0, 1.9 * k]], { seg: 44 }), [rx, yh - 4.6 * k, rz]))
    const ym = tray + h * 0.42
    chrome.push(rod([px - 9 * k + 7 * k, ym, pz - 0.5 * k], [px + 11 * k, ym, pz - 0.5 * k], 2 * k, { round: true, seg: 20 }))
    chrome.push(move(lathe([[0, 0], [1.6 * k, 0], [1.6 * k, 3 * k, 0.3 * k], [2.6 * k, 4 * k, 0.8 * k], [2 * k, 7 * k, 1 * k], [0, 7.4 * k]], { seg: 24 }), [px + 4 * k, ym + h * 0.24, pz + 2 * k], [0.7, 0, 0]))
    const hose = tube([[px + 4 * k, ym + h * 0.24, pz + 2 * k], [px + 7 * k, ym + h * 0.12, pz + 3 * k], [px + 11 * k, ym - h * 0.1, pz + 3 * k], [px + 8 * k, ym - h * 0.17, pz + 3 * k], [px + 5 * k, ym - h * 0.08, pz + 1 * k], [px + 5 * k, ym - 1.4 * k, pz]], 0.65 * k, { seg: 60, sides: 10 })
    return {
      plate, glass, frame: fuse(frame), chrome: fuse(chrome), hose,
      face: move(lathe([[0, 0], [R * 0.86, 0], [R * 0.86, 0.3 * k], [0, 0.3 * k]], { seg: 40 }), [rx, yh - 4.8 * k, rz]),
      knobs: fuse([px - 1 * k, px + 10 * k].map((x, i) => move(lathe([[0, 0], [2.3 * k, 0, 0.3 * k], [2.3 * k, 2.6 * k, 0.4 * k], [0, 2.7 * k]], { seg: 24 }), [x, ym, pz - 0.5 * k], [0, 0, i ? -Math.PI / 2 : Math.PI / 2]))),
      drain: drain([0, tray - 2.6 * k, 0], 4.5 * k),
    }
  }, [w, d, h])
  return (
    <>
      <Geo geometry={g.plate} at={O} c={c} m="ceramic" />
      <Geo geometry={g.drain} at={O} c="#8a9097" m="metal" shadow={false} />
      <Geo geometry={g.frame} at={O} c={tint(DARK, 1.8)} m="metal" />
      <Geo geometry={g.glass} at={O} c="#bfe6f5" m="glass" />
      <Geo geometry={g.chrome} at={O} c={CHROME} m="chrome" />
      <Geo geometry={g.hose} at={O} c="#aeb3b9" m="metal" />
      <Geo geometry={g.face} at={O} c="#4a4e54" m="plastic" shadow={false} />
      <Geo geometry={g.knobs} at={O} c={a} m="chrome" />
    </>
  )
}

/* ---------------------------------------------------------------- bañera */
/** Bañera en una sola superficie: faldón que se recoge abajo, borde redondeado y vaso con respaldo inclinado. */
export function Bathtub({ w, d, h, c, a }: MP) {
  const g = useMemo(() => {
    const X = w / 2
    const Z = d / 2
    const k = Math.min(1, w / 120, d / 60, h / 48)
    const rim = h - Math.min(13, h * 0.2) // la grifería llega al alto de la caja
    const rw = clamp(Math.min(w, d) * 0.09, 0.2, 7) // ancho del borde
    const o = (y: number, f: number, q = 0): Ring => ({ y, a: X * f - q, b: Z * f - q, n: 6.5 })
    const i = (y: number, q: number, slope = 0): Ring => ({ y, a: X - rw - q - slope / 2, b: Z - rw - q, cx: slope / 2, n: 4.2 }) // `slope`: la cabecera (−x) se reclina
    const depth = rim * 0.72
    const m = Math.min(X * 0.8, Z) - rw // lo que da de sí el vaso hacia dentro
    const tub = loft(
      flow([o(0, 0.9, 0.6 * k), o(0.8 * k, 0.905), o(rim * 0.3, 0.925), o(rim * 0.75, 0.96), o(rim - 4 * k, 0.985), o(rim - 1.8 * k, 1), o(rim - 0.5 * k, 1, 0.1 * k), o(rim, 1, 1 * k), i(rim, -1.2 * k), i(rim - 0.5 * k, -0.2 * k), i(rim - depth * 0.3, 1.4 * k, w * 0.05), i(rim - depth * 0.7, 3.4 * k, w * 0.12), i(rim - depth * 0.93, 6.5 * k, w * 0.17), i(rim - depth, Math.min(13 * k, m * 0.5), w * 0.2), i(rim - depth, m * 0.7, w * 0.2)], 4),
      { count: 96 },
    )
    const [tx, tz] = [X * 0.42, -Z + rw * 0.55]
    const r = Math.min(1.25 * k, rw * 0.22)
    const handle = (x: number) =>
      fuse([
        move(lathe([[0, 0], [r * 2, 0], [r * 1.8, 0.7 * k, 0.2 * k], [r, 1.4 * k, 0.4 * k], [r, 3.4 * k], [r * 1.5, 4.4 * k, 0.4 * k], [0, 5 * k]], { seg: 24 }), [x, rim - 0.02, tz]),
        rod([x - 2.8 * k, rim + 4 * k, tz], [x + 2.8 * k, rim + 4 * k, tz], r * 0.5, { round: true, seg: 10 }),
      ])
    return {
      tub,
      drain: fuse([drain([X * 0.55, rim - depth - 0.02, 0], 2.8 * k), move(lathe([[0, 0], [3 * k, 0], [2.8 * k, 0.7 * k, 0.3 * k], [0, 0.8 * k]], { seg: 28 }), [X - rw - 1.5 * k, rim - depth * 0.28, 0], [0, 0, Math.PI / 2 - 0.08])]),
      spout: gooseneck([tx, rim, tz], h, Math.min(Z * 0.45, 15 * k + rw * 0.5), (h - rim) * 0.35, r),
      handles: fuse([handle(tx - 9 * k), handle(tx + 9 * k)]),
    }
  }, [w, d, h])
  return (
    <>
      <Geo geometry={g.tub} at={O} c={c} m="ceramic" />
      <Geo geometry={g.drain} at={O} c="#a3a9b0" m="metal" shadow={false} />
      <Geo geometry={g.spout} at={O} c={CHROME} m="chrome" />
      <Geo geometry={g.handles} at={O} c={a} m="chrome" />
    </>
  )
}
