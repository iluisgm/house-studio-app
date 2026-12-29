import { useMemo } from 'react'
import type { ReactElement } from 'react'
import { Shape, type BufferGeometry } from 'three'
import { clamp } from '../core/units'
import { Body, Chest, drawerPulls, Fronts, Handles, hardware, Top } from './carcass'
import { box, extrude, fuse, isSteel, lathe, move, rod, tint, tube } from './geo'
import { CHROME, DARK, Geo, isWoodColor, pInt, pNum, pStr, rng } from './kit'
import type { MP, Vec3 } from './kit'
import { GlassCabinet } from './glassCabinet'
import { GlassWardrobe } from './glassWardrobe'
import { bookColors, corners, flat, grid, knobs, legs, library, shoes } from './parts'
import type { Front, Shoe, ShelfRun } from './parts'
import { WireShelving } from './wireShelves'
import { CUBE_INNER, CUBE_OUTER, cubeCounts, parseCells } from './cubeGrid'

const O: Vec3 = [0, 0, 0]
/** Une las piezas o devuelve null si no hay ninguna. */
const join = (parts: BufferGeometry[]) => (parts.length ? fuse(parts) : null)

export function Dresser({ w, d, h, c, a, params }: MP) {
  const cols = pInt(params, 'columns', w >= 100 ? 2 : 1, 1, 4)
  return (
    <Chest
      w={w} d={d} h={h} c={c} a={a}
      lg={clamp(h * 0.12, h * 0.05, 13)}
      top={clamp(h * 0.03, h * 0.02, 2.6)}
      rows={pInt(params, 'drawers', h < 70 ? 3 : 4, 1, 8)}
      cols={cols}
      knob={w / cols < 28}
    />
  )
}

/** Cuerpo con puertas de marco fino (cabinet / wallCabinet / base de cocina). `hollow`: abierto por arriba. */
export function DoorBody({
  w, d, h, c, a, params, wall = false, top = 0, plinth = 0, doorsDefault, hollow = false, stone = false,
}: Omit<MP, 'on'> & { wall?: boolean; top?: number; plinth?: number; doorsDefault?: number; hollow?: boolean; stone?: boolean }): ReactElement {
  const X = w / 2
  const Z = d / 2
  const zf = Z - 1.8
  const doors = pInt(params, 'doors', doorsDefault ?? Math.round(w / 45), 1, 6)
  const y0 = Math.min(plinth, h * 0.2)
  const y1 = h - Math.min(top, h * 0.2)
  const list = grid([-X + 0.3, X - 0.3], [y0 + 0.2, y1 - (top > 0 ? 0.5 : 0.2)], doors, 1)
  const hy = wall ? y0 + Math.min(12, (y1 - y0) * 0.25) : y0 + (y1 - y0) * 0.7
  const bar = list.map(({ x }, i) => {
    // los pares de puertas se abren desde el centro; si es una sola, la manija va a la izquierda
    const right = doors > 1 && i < doors / 2
    const ins = Math.min(3, (x[1] - x[0]) * 0.12)
    return { x: right ? x[1] - ins : x[0] + ins, y: hy, len: clamp((y1 - y0) * 0.22, 4, 16), vertical: true }
  })
  const kick = useMemo(() => (y0 > 0 ? box([-X + 0.8, X - 0.8], [0, y0 + 0.1], [-Z + 1, Math.max(-Z + 2, zf - 5.5)], 0) : null), [X, Z, y0, zf])
  return (
    <>
      {kick && <Geo geometry={kick} at={O} c={DARK} m="paint" />}
      <Body x={[-X, X]} y={[y0, y1]} zBack={-Z} zf={zf} c={c} hollow={hollow} />
      {top > 0 && <Top x={[-X, X]} z={[-Z, Z]} y={[y1, h]} c={a} stone={stone} />}
      <Fronts list={list} zf={zf} c={tint(c, 1.04)} style="framed" />
      <Handles bar={bar} zf={zf} c={isSteel(c) ? DARK : hardware} />
    </>
  )
}
/** Con `drawers` es un archivador de gavetas; si no, puertas. */
export const Cabinet = (p: MP) =>
  p.params?.drawers ? <Chest w={p.w} d={p.d} h={p.h} c={p.c} a={p.c} lg={0} top={1.6} rows={pInt(p.params, 'drawers', 2, 1, 8)} cols={1} knob={false} /> : <DoorBody {...p} top={clamp(p.h * 0.035, 1.8, 3)} plinth={clamp(p.h * 0.06, 4, 9)} />
export const WallCabinet = (p: MP) => (p.params?.style === 'fluted' ? <GlassCabinet {...p} /> : <DoorBody {...p} wall />)

export const Wardrobe = (p: MP) => (p.params?.style === 'glassSliding' ? <GlassWardrobe {...p} /> : <DoorWardrobe {...p} />)

/** Armario de puertas altas de marco con travesaño, cornisa en `a`, zócalo retranqueado y gavetas opcionales. */
function DoorWardrobe({ w, d, h, c, a, params }: MP) {
  const X = w / 2
  const Z = d / 2
  const zf = Z - 1.8
  const pl = clamp(h * 0.03, h * 0.02, 8)
  const crown = clamp(h * 0.02, h * 0.01, 4.5)
  const doors = pInt(params, 'doors', clamp(Math.round(w / 50), 1, 5), 1, 6)
  const drawers = pInt(params, 'drawers', 0, 0, 5)
  const dh = drawers > 0 ? clamp(h * 0.07 * drawers, h * 0.05, h * 0.3) : 0
  const y0 = pl + dh
  const y1 = h - crown
  const list = grid([-X + 0.7, X - 0.7], [y0 + 0.2, y1 - 0.5], doors, 1)
  const gav = drawers > 0 ? grid([-X + 0.7, X - 0.7], [pl + 0.2, y0], 1, drawers) : []
  const bar = list.map(({ x }, i) => {
    const right = doors === 1 || i < doors / 2
    const ins = Math.min(3, (x[1] - x[0]) * 0.12)
    return { x: right ? x[1] - ins : x[0] + ins, y: y0 + (y1 - y0) * (dh > 0 ? 0.36 : 0.45), len: clamp((y1 - y0) * 0.14, 4, 32), vertical: true }
  })
  const kick = useMemo(() => box([-X + 1.4, X - 1.4], [0, pl + 0.1], [-Z + 1, Math.max(-Z + 2, zf - 5)], 0), [X, Z, pl, zf])
  return (
    <>
      <Geo geometry={kick} at={O} c={DARK} m="paint" />
      <Body x={[-X + 0.4, X - 0.4]} y={[pl, y1]} zBack={-Z} zf={zf} c={c} />
      <Top x={[-X, X]} z={[-Z, Z]} y={[y1, h]} c={a} r={1} />
      <Fronts list={list} zf={zf} c={tint(c, 1.04)} style="framed" stile={6.5} mid={h > 120 ? 0.36 : 0} />
      {gav.length > 0 && <Fronts list={gav} zf={zf} c={tint(c, 1.04)} style="flat" grain={0} />}
      <Handles bar={[...bar, ...drawerPulls(gav).bar]} knob={drawerPulls(gav).knob} zf={zf} c={isSteel(c) ? DARK : hardware} />
    </>
  )
}

/** Estantería de cubos (tipo KALLAX) con contenido por hueco y armazón inferior opcional (`legH`). */
function CubeShelf({ w, d, h, c, a, params }: MP) {
  const X = w / 2
  const Z = d / 2
  const legH = clamp(pNum(params, 'legH', 0), 0, h * 0.5)
  const H = h - legH
  const { cols, rows } = cubeCounts(params, w, H)
  const cells = typeof params?.cells === 'string' ? params.cells : undefined
  const frameT = pNum(params, 'frameT', CUBE_OUTER)
  const back = params?.back === true // fondo trasero (EKET); la KALLAX no lleva
  const boxC = pStr(params, 'boxColor', a)
  const legC = pStr(params, 'legColor', tint(c, 0.8))
  const g = useMemo(() => {
    const to = Math.min(frameT, w / 6, H / 6)
    const ti = Math.min(CUBE_INNER, w * 0.02, H * 0.02)
    const cw = (w - 2 * to - (cols - 1) * ti) / cols
    const ch = (H - 2 * to - (rows - 1) * ti) / rows
    const xOf = (i: number) => -X + to + i * (cw + ti)
    const yOf = (r: number) => legH + H - to - (r + 1) * ch - r * ti // base del hueco (fila 0 arriba)
    const e = Math.min(0.3, to * 0.15)
    const vert = [box([-X, -X + to], [legH, h], [-Z, Z], e), box([X - to, X], [legH, h], [-Z, Z], e)]
    const horiz = [box([-X + to, X - to], [h - to, h], [-Z, Z], e), box([-X + to, X - to], [legH, legH + to], [-Z, Z], e)]
    if (back) vert.push(box([-X + to - 0.1, X - to + 0.1], [legH + to - 0.1, h - to + 0.1], [-Z + 0.1, -Z + 0.6], 0))
    for (let i = 0; i + 1 < cols; i++) vert.push(box([xOf(i) + cw, xOf(i) + cw + ti], [legH + to, h - to], [-Z, Z - 0.1], 0.15))
    for (let r = 0; r + 1 < rows; r++) for (let i = 0; i < cols; i++) horiz.push(box([xOf(i), xOf(i) + cw], [yOf(r) - ti, yOf(r)], [-Z, Z - 0.1], 0.15))

    const fz = Z - 0.2
    const fronts: Front[] = []
    const inside: BufferGeometry[] = []
    const pulls: [number, number][] = []
    const glass: BufferGeometry[] = []
    const metal: BufferGeometry[] = []
    const cloth: BufferGeometry[] = []
    const hem: BufferGeometry[] = []
    const s = Math.min(0.3, cw * 0.05, ch * 0.05)
    parseCells(params?.cells, cols, rows).forEach((row, r) =>
      row.forEach((fill, i) => {
        if (fill === '.') return
        const [x0, x1, y0, y1] = [xOf(i), xOf(i) + cw, yOf(r), yOf(r) + ch]
        const [xm, ym] = [(x0 + x1) / 2, (y0 + y1) / 2]
        if (fill === 'p' || fill === 'g') {
          inside.push(box([x0 + 0.05, x1 - 0.05], [y0 + 0.05, y1 - 0.05], [fz - 2.4, fz - 1.9], 0))
          if (fill === 'p') {
            fronts.push({ x: [x0 + s, x1 - s], y: [y0 + s, y1 - s] })
            pulls.push([x1 - Math.min(4, cw * 0.2), ym])
          } else {
            fronts.push({ x: [x0 + s, x1 - s], y: [ym + s / 2, y1 - s] }, { x: [x0 + s, x1 - s], y: [y0 + s, ym - s / 2] })
            pulls.push([xm, (ym + y1) / 2], [xm, (y0 + ym) / 2])
          }
        } else if (fill === 'v') {
          glass.push(box([x0 + s, x1 - s], [y0 + s, y1 - s], [fz - 0.6, fz], 0.15))
          for (const y of [y1 - 3.4, y0 + 3.4]) metal.push(box([x0 + 0.3, x0 + 2.8], [y - 1.5, y + 1.5], [fz - 1.1, fz + 0.25], 0.4))
          metal.push(move(lathe([[0, 0], [0.5, 0], [0.45, 0.6, 0.15], [0.85, 0.85, 0.2], [0.8, 1.2, 0.2], [0, 1.2]], { seg: 20 }), [x1 - 3.5, ym, fz - 0.05], [Math.PI / 2, 0, 0]))
        } else {
          // caja de tela con dobladillo y asa de cinta
          const top = y1 - Math.min(1.6, ch * 0.06)
          cloth.push(box([x0 + 0.9, x1 - 0.9], [y0, top], [-Z + 2, fz - 1], 1))
          hem.push(box([x0 + 0.55, x1 - 0.55], [top - Math.min(3, ch * 0.1), top + 0.35], [-Z + 1.65, fz - 0.65], 0.5))
          const hw = Math.min(5, cw * 0.16)
          const ya = top - Math.min(5.5, ch * 0.2)
          hem.push(tube([[xm - hw, ya, fz - 1], [xm - hw * 0.8, ya - 1.2, fz - 0.4], [xm, ya - 1.9, fz - 0.25], [xm + hw * 0.8, ya - 1.2, fz - 0.4], [xm + hw, ya, fz - 1]], 0.38, { seg: 24, sides: 8 }))
        }
      }),
    )
    const feet = legH > 0 ? [legs(corners(X - Math.min(5, X * 0.2), Z - Math.min(5, Z * 0.3)), legH + 0.1, { rt: Math.min(2.6, legH * 0.4), rb: Math.min(1.7, legH * 0.25), square: true }), box([-X + 1, X - 1], [Math.max(0.1, legH - 4), legH + 0.1], [-Z + 1, Z - 1], 0.4)] : []
    return {
      vert: fuse(vert), horiz: fuse(horiz), feet: join(feet), inside: join(inside),
      fronts: fronts.length ? flat(fronts, fz - 1.8, fz, 0.25) : null,
      pulls: pulls.length ? knobs(pulls, fz, 1.45, 1.1) : null,
      glass: join(glass), metal: join(metal), cloth: join(cloth), hem: join(hem),
    }
  }, [X, Z, w, H, h, legH, cols, rows, cells, params?.cells, frameT, back])
  const m = isWoodColor(c) ? 'wood' : 'lacquer'
  return (
    <>
      {g.feet && <Geo geometry={g.feet} at={O} c={legC} grain={1} />}
      <Geo geometry={g.vert} at={O} c={c} m={m} grain={1} />
      <Geo geometry={g.horiz} at={O} c={c} m={m} grain={0} />
      {g.inside && <Geo geometry={g.inside} at={O} c="#17181a" m="paint" shadow={false} />}
      {g.fronts && <Geo geometry={g.fronts} at={O} c={tint(c, 1.04)} m={m} grain={1} />}
      {g.pulls && <Geo geometry={g.pulls} at={O} c={isSteel(c) ? DARK : hardware} m="metal" />}
      {g.glass && <Geo geometry={g.glass} at={O} c="#dfe8ea" m="glass" />}
      {g.metal && <Geo geometry={g.metal} at={O} c={CHROME} m="chrome" />}
      {g.cloth && <Geo geometry={g.cloth} at={O} c={boxC} m="fabric" />}
      {g.hem && <Geo geometry={g.hem} at={O} c={tint(boxC, 0.78)} m="fabric" />}
    </>
  )
}

/**
 * Estantería de pared tipo LACK: respaldo plano contra la pared y `shelves` tablas gruesas (`shelfT`, 5 cm).
 * Vertical: estantes horizontales. `horizontal: true`: el mismo mueble acostado (las tablas quedan de divisores).
 */
function WallShelfUnit({ w, d, h, c, params }: MP) {
  const n = pInt(params, 'shelves', 7, 2, 12)
  const t = clamp(pNum(params, 'shelfT', 5), 1, 10)
  const horizontal = params?.horizontal === true
  const g = useMemo(() => {
    const [X, Z] = [w / 2, d / 2]
    const bt = Math.min(2.2, d * 0.4) // respaldo
    const len = horizontal ? w : h
    const th = Math.min(t, len / (n * 1.5))
    const step = (len - th) / (n - 1)
    return {
      back: horizontal ? box([-X, X], [0.4, h - 0.4], [-Z, -Z + bt], 0.2) : box([-X + 0.4, X - 0.4], [0, h], [-Z, -Z + bt], 0.2),
      boards: fuse(
        Array.from({ length: n }, (_, i) =>
          horizontal ? box([-X + i * step, -X + i * step + th], [0, h], [-Z + bt - 0.2, Z], 0.35) : box([-X, X], [i * step, i * step + th], [-Z + bt - 0.2, Z], 0.35),
        ),
      ),
    }
  }, [w, d, h, n, t, horizontal])
  return (
    <>
      <Geo geometry={g.back} at={O} c={tint(c, 0.93)} grain={horizontal ? 0 : 1} />
      <Geo geometry={g.boards} at={O} c={c} grain={horizontal ? 1 : 0} />
    </>
  )
}

/**
 * Estante de pared: tabla (`t` cm) y soportes según `bracket`:
 *  'none' flotante (LACK) · 'l' escuadra en L (SIBBHULT, TOMTHULT, GRANHULT) · 'block' escuadra maciza (RAMSHULT)
 *  'diag' escuadra con tirante de madera (SANDSHULT) · 'deco' hierro con remate (KROKSHULT)
 *  'loop' alambre bajo la tabla (FÖRLÄGGARE) · 'hang' tirantes que cuelgan desde arriba (PERSHULT).
 * `drop` = alto del soporte (cm); `bc` color del soporte; `n` soportes; `stack`/`gap` estantes apilados;
 * `sides` = laterales de varilla, o de tubo cuadrado con `post` (cm); `drawers` = gavetas en el canto (EKBY ALEX). La espalda (-Z) va contra la pared.
 */
function WallShelf({ w, d, h, c, a, params }: MP) {
  const t = clamp(pNum(params, 't', 2), 0.8, 20)
  const kind = pStr(params, 'bracket', 'l')
  const stack = pInt(params, 'stack', 1, 1, 6)
  const gap = pNum(params, 'gap', 30)
  const drop = clamp(pNum(params, 'drop', 15), 0, 60)
  const bc = pStr(params, 'bc', a)
  const n = pInt(params, 'n', w > 100 ? 3 : 2, 0, 6)
  const drawers = pInt(params, 'drawers', 0, 0, 6)
  const sides = params?.sides === true // laterales de varilla (FÄRGSÄTTARE)
  const post = clamp(pNum(params, 'post', 0), 0, 6) // con `sides`: postes de tubo cuadrado de este grosor (ENHET)
  const g = useMemo(() => {
    const X = w / 2
    const Z = d / 2
    const hang = kind === 'hang'
    const bx = n <= 1 ? [0] : Array.from({ length: n }, (_, i) => -X + w * 0.14 + (i * (w * 0.72)) / (n - 1))
    const wz = -Z + 0.65 // a ras de la pared
    const boards: BufferGeometry[] = []
    const iron: BufferGeometry[] = []
    const dark: BufferGeometry[] = []
    const fronts: BufferGeometry[] = []
    const pulls: BufferGeometry[] = []
    if (sides)
      for (const sx of [-1, 1])
        for (const sz of [-1, 1])
          iron.push(
            post > 0
              ? box(sx < 0 ? [-X, -X + post] : [X - post, X], [0, h], sz < 0 ? [-Z, -Z + post] : [Z - post, Z], Math.min(0.3, post * 0.2))
              : rod([sx * (X - 0.6), 0, sz * (Z - 1)], [sx * (X - 0.6), h, sz * (Z - 1)], 0.5, { round: true, seg: 14 }),
          )
    const inset = sides && post > 0 ? 0.32 : 0 // la tabla no comparte plano con los postes
    // base de la tabla de cada nivel (nivel 0 = el de arriba; con 'hang' la tabla va abajo)
    for (let k = 0; k < stack; k++) {
      const y = hang ? k * gap : h - t - k * gap
      const cap = sides && k === 0 ? Math.min(0.35, t * 0.2) : 0 // la tabla de arriba queda bajo la punta de los postes
      const zb = drawers > 0 ? Z - 1.9 : Z - inset
      boards.push(box([-X + inset, X - inset], [y, y + t - cap], [-Z + inset, zb], Math.min(0.5, t / 4)))
      if (drawers > 0) {
        // gavetas en el canto: tapa y fondo asoman, los frentes quedan entre ellos
        const b = Math.min(1.2, t * 0.14)
        boards.push(box([-X, X], [y + t - b, y + t], [zb - 1, Z], 0.25), box([-X, X], [y, y + b], [zb - 1, Z], 0.25))
        dark.push(box([-X + 0.3, X - 0.3], [y + b, y + t - b], [zb - 0.5, zb + 0.34], 0))
        for (const f of grid([-X + 0.2, X - 0.2], [y + b + 0.15, y + t - b - 0.15], drawers, 1)) {
          fronts.push(box(f.x, f.y, [zb + 0.4, Z - 0.15], 0.25))
          const [xm, ym] = [(f.x[0] + f.x[1]) / 2, (f.y[0] + f.y[1]) / 2]
          pulls.push(rod([xm - Math.min(4, (f.x[1] - f.x[0]) * 0.25), ym, Z + 0.35], [xm + Math.min(4, (f.x[1] - f.x[0]) * 0.25), ym, Z + 0.35], 0.5, { round: true, seg: 14 }))
        }
      }
      if (kind === 'none') continue
      for (const x of bx) {
        if (hang) {
          const top = Math.min(h, y + t + drop)
          iron.push(rod([x, top - 1, wz], [x, y + t - 0.2, Z - 1.5], 0.32, { seg: 12 }), box([x - 0.9, x + 0.9], [Math.max(0, top - 4), top], [-Z, -Z + 0.6], 0.25))
          continue
        }
        const yLow = Math.max(0, y - drop)
        const zr = kind === 'block' ? Z * 0.6 : Z - 2
        if (kind === 'loop') {
          // un solo alambre doblado: baja por la pared y sube hacia el frente
          iron.push(tube([[x, y, wz], [x, y - (y - yLow) * 0.5, wz], [x, yLow + 1.6, wz + 0.12], [x, yLow + 0.1, wz + 1], [x, (y + yLow) / 2, (wz + Z * 0.55) / 2 + 0.6], [x, y - 0.4, Z * 0.55]], 0.45, { seg: 40, sides: 10 }))
          continue
        }
        if (kind === 'cap') {
          // abrazadera en la punta de la tabla: placa en la pared, brazo por debajo y tapa del canto (GRANHULT)
          const s = Math.sign(x) || 1
          if (Math.abs(x) < X * 0.5) continue
          const px: [number, number] = s < 0 ? [-X - 0.35, -X] : [X, X + 0.35]
          const wide: [number, number] = s < 0 ? [-X - 0.35, -X + 2.2] : [X - 2.2, X + 0.35]
          iron.push(box(px, [y - 0.7, y + t], [-Z, Z], 0.1), box(wide, [y - 0.7, y - 0.02], [-Z, Z], 0.15), box(wide, [Math.max(0, y - drop * 0.6), y], [-Z, -Z + 0.6], 0.2))
          continue
        }
        if (kind === 'block' && y - yLow > 5) {
          // escuadra maciza de lado curvo (RAMSHULT)
          const s = new Shape()
          s.moveTo(-Z, y)
          s.lineTo(zr, y)
          s.lineTo(zr, y - 2.6)
          s.bezierCurveTo(-Z + (zr + Z) * 0.55, y - 3.2, -Z + 3.4, y - (y - yLow) * 0.45, -Z + 3, yLow)
          s.lineTo(-Z, yLow)
          s.closePath()
          iron.push(move(extrude(s, -x - 1.5, -x + 1.5, 0.3), [0, 0, 0], [0, -Math.PI / 2, 0]))
          continue
        }
        const aw = kind === 'block' ? 3 : kind === 'diag' ? 2.2 : 2
        const th = kind === 'block' ? 4 : kind === 'diag' ? 1.8 : 0.5 // pletina fina salvo en las macizas
        const bend = kind === 'l' || kind === 'deco'
        if (y - yLow > 0.4) iron.push(box([x - aw / 2, x + aw / 2], [yLow, y], [-Z, -Z + th], bend ? 0.2 : 0.35))
        iron.push(box([x - aw / 2, x + aw / 2], [y - th, y], [-Z, Math.max(-Z + th + 0.5, zr)], bend ? 0.2 : 0.35))
        if (y - yLow < 4) continue
        if (kind === 'diag') iron.push(rod([x, yLow + 2, -Z + 1.2], [x, y - 1, -Z + d * 0.62], 1, { seg: 16 }))
        if (kind === 'l') for (const q of [0.25, 0.7]) iron.push(move(lathe([[0, 0], [0.42, 0], [0.3, 0.22, 0.1], [0, 0.24]], { seg: 14 }), [x, yLow + (y - yLow) * q, -Z + th - 0.02], [Math.PI / 2, 0, 0]))
        if (kind === 'deco') {
          // tornapunta curva y remate en gota
          iron.push(tube([[x, yLow + 2, -Z + 0.6], [x, yLow + (y - yLow) * 0.42, -Z + d * 0.14], [x, y - (y - yLow) * 0.22, -Z + d * 0.34], [x, y - 0.6, -Z + d * 0.6]], 0.42, { seg: 24, sides: 10 }))
          const dropLen = Math.min(3.6, yLow)
          if (dropLen > 0.5) iron.push(move(lathe([[0, 0], [0.7, dropLen * 0.35, dropLen * 0.25], [0.35, dropLen * 0.8, 0.2], [0.9, dropLen, 0.1], [0, dropLen]], { seg: 16 }), [x, yLow - dropLen, -Z + 0.9]))
        }
      }
    }
    return { boards: fuse(boards), iron: join(iron), dark: join(dark), fronts: join(fronts), pulls: join(pulls) }
  }, [w, d, h, t, kind, stack, gap, drop, n, drawers, sides, post])
  const wooden = kind === 'diag' && !sides
  return (
    <>
      <Geo geometry={g.boards} at={O} c={c} grain={0} />
      {g.iron && <Geo geometry={g.iron} at={O} c={bc} m={wooden ? 'wood' : sides && post > 0 ? 'paint' : 'metal'} grain={1} />}
      {g.dark && <Geo geometry={g.dark} at={O} c="#17181a" m="paint" shadow={false} />}
      {g.fronts && <Geo geometry={g.fronts} at={O} c={tint(c, 1.03)} grain={0} />}
      {g.pulls && <Geo geometry={g.pulls} at={O} c={hardware} m="metal" />}
    </>
  )
}

export function Shelving(props: MP) {
  if (props.params?.style === 'cube') return <CubeShelf {...props} />
  if (props.params?.style === 'wall') return <WallShelf {...props} />
  if (props.params?.style === 'lack') return <WallShelfUnit {...props} />
  if (props.params?.style === 'wire' || props.params?.style === 'tube' || props.params?.style === 'cage') return <WireShelving {...props} />
  return <Rack {...props} />
}

/** Libros y adornos de varias baldas (una malla por color de tapa). */
function Shelved({ runs, c, a }: { runs: ShelfRun[]; c: string; a: string }) {
  const key = JSON.stringify(runs)
  const g = useMemo(() => library(runs, bookColors(c, a)), [key, c, a])
  return (
    <>
      {g.covers.map((k) => (
        <Geo key={k.color} geometry={k.geometry} at={O} c={k.color} m="paint" />
      ))}
      {g.covers.length > 0 && <Geo geometry={g.pages} at={O} c="#ece4d2" m="paint" />}
      {g.labels && <Geo geometry={g.labels} at={O} c="#d9c48f" m="paint" shadow={false} />}
      {g.deco && <Geo geometry={g.deco} at={O} c="#e6dfd2" m="ceramic" />}
    </>
  )
}

/** Estantería abierta de postes metálicos con libros y cajas (sin `style`). */
function Rack({ w, d, h, c, a, params }: MP) {
  const X = w / 2
  const Z = d / 2
  const boards = pInt(params, 'shelves', clamp(Math.round(h / 38), 2, 8), 2, 10)
  const pt = clamp(Math.min(w, d) * 0.05, Math.min(w, d) * 0.03, 2.8)
  const bt = clamp(h * 0.012, h * 0.01, 2.2)
  const lift = Math.min(7, h * 0.1)
  const ys = Array.from({ length: boards }, (_, i) => lift + (i * (h - lift - bt)) / (boards - 1))
  const g = useMemo(() => {
    const frame: BufferGeometry[] = []
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) frame.push(box(sx < 0 ? [-X, -X + pt] : [X - pt, X], [0, h], sz < 0 ? [-Z, -Z + pt] : [Z - pt, Z], pt * 0.22))
      // travesaños laterales bajo cada tabla
      for (const y of ys) frame.push(box(sx < 0 ? [-X + pt * 0.25, -X + pt * 0.75] : [X - pt * 0.75, X - pt * 0.25], [Math.max(0, y - pt * 1.1), y], [-Z + pt, Z - pt], 0.15))
    }
    for (const y of ys) for (const sz of [-1, 1]) frame.push(box([-X + pt, X - pt], [Math.max(0, y - pt * 1.1), y], sz < 0 ? [-Z + pt * 0.25, -Z + pt * 0.75] : [Z - pt * 0.75, Z - pt * 0.25], 0.15))
    // cruz de rigidez atrás
    const [ya, yb, zb] = [lift + bt, h - bt * 2, -Z + 0.5]
    frame.push(rod([-X + pt, ya, zb], [X - pt, yb, zb], 0.35, { seg: 10 }), rod([X - pt, ya, zb + 0.5], [-X + pt, yb, zb + 0.5], 0.35, { seg: 10 }))
    const shelf = fuse(ys.map((y) => box([-X + pt * 0.3, X - pt * 0.3], [y, y + bt], [-Z + pt * 0.3, Z - pt * 0.3], 0.3)))
    // cajas con tapa en las baldas impares
    const cloth: BufferGeometry[] = []
    const hem: BufferGeometry[] = []
    ys.slice(0, -1).forEach((y, i) => {
      if (i % 2 === 0) return
      const room = ys[i + 1] - y - bt
      const bw = Math.min(w * 0.36, 36)
      const bh = Math.min(room * 0.6, 20)
      const bd = Math.min(d * 0.72, 32)
      if (bw < 5 || bh < 3 || bd < 4) return
      for (const x of [-w * 0.22, w * 0.2]) {
        cloth.push(box([x - bw / 2, x + bw / 2], [y + bt, y + bt + bh * 0.82], [-bd / 2, bd / 2], 0.8))
        hem.push(box([x - bw / 2 - 0.4, x + bw / 2 + 0.4], [y + bt + bh * 0.78, y + bt + bh], [-bd / 2 - 0.4, bd / 2 + 0.4], 0.8))
      }
    })
    return { frame: fuse(frame), shelf, cloth: join(cloth), hem: join(hem) }
  }, [X, Z, w, d, h, pt, bt, lift, boards])
  const runs = ys.slice(0, -1).flatMap((y, i): ShelfRun[] =>
    i % 2 === 0 ? [{ x: [-X + pt + 0.5, X - pt - 0.5], y: y + bt, z: [Math.max(-Z + pt, Z - pt - 26), Z - pt], maxH: ys[i + 1] - y - bt - pt * 1.1 - 1.5, seed: 11 + i, fill: 0.55 }] : [],
  )
  return (
    <>
      <Geo geometry={g.frame} at={O} c={tint(DARK, 1.6)} m="metal" />
      <Geo geometry={g.shelf} at={O} c={c} grain={0} />
      {g.cloth && <Geo geometry={g.cloth} at={O} c={a} m="fabric" />}
      {g.hem && <Geo geometry={g.hem} at={O} c={tint(a, 0.8)} m="fabric" />}
      <Shelved runs={runs} c={c} a={a} />
    </>
  )
}

export function Bookcase({ w, d, h, c, a, params }: MP) {
  const X = w / 2
  const Z = d / 2
  const comps = pInt(params, 'shelves', clamp(Math.round(h / 34), 3, 8), 2, 10)
  const st = clamp(w * 0.028, w * 0.01, 2.4)
  const bt = clamp(h * 0.011, h * 0.005, 2)
  const pl = clamp(h * 0.03, h * 0.02, 7)
  const crown = clamp(h * 0.012, h * 0.008, 2.6)
  const inner0 = pl + bt
  const gap = (h - crown - inner0 - bt * (comps - 1)) / comps
  const g = useMemo(() => {
    const k = Math.min(0.3, w * 0.01) // cuerpo metido: la tapa vuela y marca sombra
    const vert = [box([-X + k, -X + k + st], [0, h - crown], [-Z, Z - 0.3], 0.3), box([X - k - st, X - k], [0, h - crown], [-Z, Z - 0.3], 0.3)]
    const xi: [number, number] = [-X + k + st, X - k - st]
    const horiz = [box(xi, [pl, pl + bt], [-Z + 0.8, Z - 0.5], 0.2)]
    for (let i = 1; i < comps; i++) horiz.push(box(xi, [inner0 + i * (gap + bt) - bt, inner0 + i * (gap + bt)], [-Z + 0.8, Z - 0.8], 0.25))
    return { vert: fuse(vert), horiz: fuse(horiz), back: box(xi, [pl, h - crown], [-Z, -Z + Math.min(0.8, d * 0.1)], 0), kick: box(xi, [0, pl], [-Z + 0.5, Math.max(-Z + 1, Z - 3.5)], 0) }
  }, [X, Z, w, d, h, st, bt, pl, crown, comps, inner0, gap])
  const runs = Array.from({ length: comps }, (_, i): ShelfRun => ({ x: [-X + st + 0.5, X - st - 0.5], y: inner0 + i * (gap + bt), z: [-Z + 1.2, Z - 1], maxH: gap - 2.5, seed: 7 + i * 13, fill: 0.5 + ((i * 37) % 40) / 100 }))
  return (
    <>
      <Geo geometry={g.vert} at={O} c={c} grain={1} />
      <Geo geometry={g.horiz} at={O} c={c} grain={0} />
      <Geo geometry={g.back} at={O} c={tint(c, 0.8)} grain={1} />
      <Geo geometry={g.kick} at={O} c={tint(c, 0.7)} grain={0} />
      <Top x={[-X, X]} z={[-Z, Z]} y={[h - crown, h]} c={a} />
      <Shelved runs={runs} c={c} a={a} />
    </>
  )
}

export function ShoeRack(p: MP) {
  // los poco hondos no admiten un zapato de frente: son zapateros cerrados de puerta abatible (tipo TRONES)
  return p.d < 24 ? <TipOutShoes {...p} /> : <OpenShoes {...p} />
}

/** Zapatero abatible: `shelves` frentes con hueco para meter los dedos arriba de cada uno. */
function TipOutShoes({ w, d, h, c, a, params }: MP) {
  const X = w / 2
  const Z = d / 2
  const rows = pInt(params, 'shelves', clamp(Math.round(h / 40), 1, 6), 1, 8)
  const top = Math.min(1.6, h * 0.05)
  const zf = Z - 0.3
  const g = useMemo(() => {
    const s = Math.min(1.6, w * 0.04) // grosor de los costados
    const y1 = h - top
    const rh = y1 / rows
    const grip = Math.min(2.4, rh * 0.09)
    const e = Math.min(0.9, d * 0.08, grip * 0.4)
    return {
      sides: fuse([box([-X, -X + s], [0, y1], [-Z, Z - 0.6], 0.4), box([X - s, X], [0, y1], [-Z, Z - 0.6], 0.4)]),
      inside: box([-X + s, X - s], [0.3, y1], [-Z, Math.max(-Z + 0.5, zf - Math.min(4.5, d * 0.4))], 0),
      fronts: fuse(Array.from({ length: rows }, (_, i) => box([-X + s + 0.25, X - s - 0.25], [i * rh + 0.3, (i + 1) * rh - grip], [zf - Math.min(2.6, d * 0.3), zf], e))),
    }
  }, [X, Z, w, d, h, top, rows, zf])
  return (
    <>
      <Geo geometry={g.inside} at={O} c="#1a1b1d" m="paint" />
      <Geo geometry={g.sides} at={O} c={c} grain={1} />
      <Geo geometry={g.fronts} at={O} c={tint(c, 1.04)} grain={0} />
      <Top x={[-X, X]} z={[-Z, Z]} y={[h - top, h]} c={a} corner={1.2} />
    </>
  )
}

/** Zapatero abierto con pares de zapatos. */
function OpenShoes({ w, d, h, c, a, params }: MP) {
  const X = w / 2
  const Z = d / 2
  const shelves = pInt(params, 'shelves', clamp(Math.round(h / 22), 2, 6), 2, 8)
  const tones = useMemo(() => [a, '#2d2f36', '#d9cdb5', '#9a4c3d', '#4d6a86'], [a])
  const g = useMemo(() => {
    const st = Math.min(1.9, w * 0.05)
    const lift = clamp(h * 0.09, h * 0.04, 8)
    const bt = Math.min(1.8, h * 0.03)
    const top = bt
    const gap = (h - lift - top - bt * shelves) / shelves
    const vert = [box([-X + 0.3, -X + 0.3 + st], [lift, h - top], [-Z, Z - 0.4], 0.3), box([X - 0.3 - st, X - 0.3], [lift, h - top], [-Z, Z - 0.4], 0.3)]
    const xi: [number, number] = [-X + 0.3 + st, X - 0.3 - st]
    const horiz = Array.from({ length: shelves }, (_, i) => box(xi, [lift + i * (gap + bt), lift + i * (gap + bt) + bt], [-Z + 0.8, Z - 0.6], 0.3))
    const rnd = rng(Math.round(w * 7 + h))
    const list: Shoe[] = []
    const pair = 21 // ancho que ocupa un par
    const slots = Math.max(1, Math.floor((xi[1] - xi[0] - 1) / pair))
    const high = Math.min(9.5, gap - 1.5)
    if (high > 2 && xi[1] - xi[0] > 18)
      for (let s = 0; s < shelves; s++)
        for (let k = 0; k < slots; k++) {
          const tone = Math.floor(rnd() * tones.length)
          const skip = rnd() < 0.18
          const len = Math.min(d - 3.5, 25 + rnd() * 3.5)
          if (skip || list.length >= 44) continue
          const cx = xi[0] + ((k + 0.5) * (xi[1] - xi[0])) / slots
          for (const q of [-1, 1]) list.push({ x: cx + q * (4.7 + rnd() * 0.4), y: lift + s * (gap + bt) + bt, z: 0.3 + rnd() * 0.8, len, high, tone })
        }
    const rt = Math.min(2.2, w * 0.05, d * 0.08)
    return {
      vert: fuse(vert), horiz: fuse(horiz), top,
      back: box(xi, [lift, h - top], [-Z, -Z + 0.8], 0),
      feet: legs(corners(X - rt * 2.4, Z - rt * 2.4), lift + 0.2, { rt, rb: rt * 0.6 }),
      shoes: list.length ? shoes(list, tones.length) : null,
    }
  }, [X, Z, w, d, h, shelves, tones.length])
  return (
    <>
      <Geo geometry={g.feet} at={O} c={isWoodColor(c) ? tint(c, 0.62) : '#4a3526'} grain={1} />
      <Geo geometry={g.vert} at={O} c={c} grain={1} />
      <Geo geometry={g.horiz} at={O} c={c} grain={0} />
      <Geo geometry={g.back} at={O} c={tint(c, 0.82)} grain={0} />
      <Top x={[-X, X]} z={[-Z, Z]} y={[h - g.top, h]} c={a} />
      {g.shoes && (
        <>
          <Geo geometry={g.shoes.soles} at={O} c="#e9e6df" m="plastic" />
          {g.shoes.uppers.map((u, i) => u && <Geo key={i} geometry={u} at={O} c={tones[i]} m={i === 3 ? 'leather' : 'fabric'} />)}
        </>
      )}
    </>
  )
}
