import { useMemo } from 'react'
import type { BufferGeometry } from 'three'
import { clamp } from '../core/units'
import { box, fuse, isSteel, rrect, slab, tint } from './geo'
import { CHROME, DARK, Geo, isWoodColor } from './kit'
import type { Grain, MatKind, Vec3 } from './kit'
import { bars, corners, flat, framed, grid, knobs, legs } from './parts'
import type { Front, Handle } from './parts'

/** MUEBLES DE CAJÓN (cm): cuerpo, frentes con junta en sombra, tapa y patas; lo comparten cómodas, gabinetes y armarios. */

const O: Vec3 = [0, 0, 0]
export const PULL_REACH = 1.8

/** Color de los tiradores. */
export const hardware = CHROME

/** Tapa o encimera: madera si el color es de madera, piedra si es neutro (`stone`) y laca en lo demás. */
export function Top({ x, z, y, c, stone = false, r = 0.6, corner = 0.6 }: { x: [number, number]; z: [number, number]; y: [number, number]; c: string; stone?: boolean; r?: number; corner?: number }) {
  const g = useMemo(() => {
    const s = rrect(x[1] - x[0], z[1] - z[0], corner, (x[0] + x[1]) / 2, (z[0] + z[1]) / 2)
    return slab(s, y[0], y[1], Math.min(r, (y[1] - y[0]) * 0.3), 5)
  }, [x[0], x[1], y[0], y[1], z[0], z[1], r, corner])
  const m: MatKind = isWoodColor(c) ? 'wood' : stone ? 'stone' : 'lacquer'
  return <Geo geometry={g} at={O} c={c} m={m} grain={x[1] - x[0] >= z[1] - z[0] ? 0 : 2} />
}

/**
 * Cuerpo que termina justo detrás de los frentes, con un fondo oscuro asomando por las juntas.
 * `hollow`: cajón abierto por arriba (muebles con fregadero o lavamanos encastrado).
 */
export function Body({ x, y, zBack, zf, c, hollow = false }: { x: [number, number]; y: [number, number]; zBack: number; zf: number; c: string; hollow?: boolean }) {
  const [body, dark] = useMemo(() => {
    const k = Math.min(0.5, (x[1] - x[0]) * 0.1, (y[1] - y[0]) * 0.1)
    const z1 = zf - 2.2
    const t = Math.min(1.8, (x[1] - x[0]) * 0.1, (y[1] - y[0]) * 0.1)
    const shell = hollow
      ? fuse([
          box([x[0], x[0] + t], y, [zBack, z1], 0.3),
          box([x[1] - t, x[1]], y, [zBack, z1], 0.3),
          box([x[0] + t, x[1] - t], [y[0], y[0] + t], [zBack, z1], 0.2),
          box([x[0] + t, x[1] - t], [y[0] + t, y[1]], [zBack, zBack + 1], 0),
        ])
      : box(x, y, [zBack, z1], 0.35)
    return [shell, box([x[0] + k, x[1] - k], [y[0] + k, y[1] - k], [zf - 2.5, zf - 1.85], 0)]
  }, [x[0], x[1], y[0], y[1], zBack, zf, hollow])
  return (
    <>
      <Geo geometry={body} at={O} c={c} grain={1} />
      <Geo geometry={dark} at={O} c="#17181a" m="paint" shadow={false} />
    </>
  )
}

/** Frentes de 1,8 cm: lisos (`flat`) o de marco fino (`framed`), con la cara en `zf`. */
export function Fronts({ list, zf, c, style, grain = 1, stile, mid }: { list: Front[]; zf: number; c: string; style: 'flat' | 'framed'; grain?: Grain; stile?: number; mid?: number }) {
  const key = JSON.stringify(list)
  const g = useMemo(() => (style === 'flat' ? { v: flat(list, zf - 1.8, zf), h: null } : framed(list, zf - 1.8, zf, stile, mid)), [key, zf, style, stile, mid])
  const m: MatKind = isWoodColor(c) ? 'wood' : 'lacquer'
  return (
    <>
      <Geo geometry={g.v} at={O} c={c} m={m} grain={style === 'flat' ? grain : 1} />
      {g.h && <Geo geometry={g.h} at={O} c={c} m={m} grain={0} />}
    </>
  )
}

/** Tiradores de barra y pomos, en una malla. */
export function Handles({ bar = [], knob = [], zf, c = hardware }: { bar?: Handle[]; knob?: [number, number][]; zf: number; c?: string }) {
  const key = JSON.stringify([bar, knob])
  const g = useMemo(() => {
    const parts: BufferGeometry[] = []
    if (bar.length) parts.push(bars(bar, zf, PULL_REACH))
    if (knob.length) parts.push(knobs(knob, zf, PULL_REACH))
    return fuse(parts)
  }, [key, zf])
  return bar.length || knob.length ? <Geo geometry={g} at={O} c={c} m="metal" /> : null
}

/** Tirador horizontal centrado arriba del frente (gavetas); pomo si el frente es estrecho. */
export function drawerPulls(list: Front[], wide = 22): { bar: Handle[]; knob: [number, number][] } {
  const bar: Handle[] = []
  const knob: [number, number][] = []
  for (const { x, y } of list) {
    const [w, t] = [x[1] - x[0], y[1] - y[0]]
    const cx = (x[0] + x[1]) / 2
    if (w < wide || t < 5) knob.push([cx, (y[0] + y[1]) / 2])
    else bar.push({ x: cx, y: t > 16 ? y[1] - Math.min(6, t * 0.3) : (y[0] + y[1]) / 2, len: clamp(w * 0.32, 8, 22) })
  }
  return { bar, knob }
}

/** Cómoda o mesita: gavetas lisas con junta en sombra, tapa volada en `a` y patas cónicas abiertas. */
export function Chest({ w, d, h, c, a, lg, top, rows, cols, knob }: { w: number; d: number; h: number; c: string; a: string; lg: number; top: number; rows: number; cols: number; knob: boolean }) {
  const X = w / 2
  const Z = d / 2
  const zf = Z - PULL_REACH
  const y0 = lg
  const y1 = h - top
  const list = grid([-X + 0.8, X - 0.8], [y0 + 0.5, y1 - 0.5], cols, rows, 0.4)
  const p = knob ? { bar: [], knob: list.flatMap(({ x, y }) => (x[1] - x[0] > 62 ? [0.25, 0.75] : [0.5]).map((t) => [x[0] + (x[1] - x[0]) * t, (y[0] + y[1]) / 2] as [number, number])) } : drawerPulls(list)
  const feet = useMemo(() => {
    const rt = Math.min(2.4, X * 0.12, Z * 0.14)
    const s = Math.min(2.4, X * 0.08, Z * 0.1)
    return lg > 0.6 ? fuse([legs(corners(X - rt * 2.2 - s, Z - rt * 2 - s - 1), lg + 0.2, { rt, rb: rt * 0.55, splay: s }), box([-X + 3, X - 3], [Math.max(0, lg - 1.8), lg + 0.2], [-Z + 3, zf - 5], 0.3)]) : null
  }, [X, Z, lg, zf])
  return (
    <>
      {feet && <Geo geometry={feet} at={O} c={isWoodColor(c) ? tint(c, 0.62) : isWoodColor(a) ? a : '#4a3526'} grain={1} />}
      <Body x={[-X + 0.4, X - 0.4]} y={[y0, y1]} zBack={-Z + 0.4} zf={zf} c={c} />
      <Top x={[-X, X]} z={[-Z, Z]} y={[y1, h]} c={a} />
      <Fronts list={list} zf={zf} c={tint(c, 1.05)} style="flat" grain={0} />
      <Handles {...p} zf={zf} c={isSteel(c) ? DARK : hardware} />
    </>
  )
}
