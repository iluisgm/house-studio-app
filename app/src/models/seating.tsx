import { useMemo } from 'react'
import { Shape } from 'three'
import type { BufferGeometry } from 'three'
import { clamp } from '../core/units'
import { box, extrude, fillet, fitAll, fitTo, fuse, hoop, isLeather, lathe, loft, move, onFloor, rod, tint, tube } from './geo'
import type { PP } from './geo'
import { CHROME, DARK, Geo, isWoodColor, pBool, pInt, pNum, pStr, Rod } from './kit'
import type { MatKind, MP, Vec3 } from './kit'
import { corners, legs } from './parts'
import { softBox } from './shapes'
import { boxCushion, pillow, pillowSquares, placeSoft } from './soft'
import type { Soft } from './soft'

const O: Vec3 = [0, 0, 0]
/** Tela o cuero según el color que eligió el usuario. */
const upholstery = (c: string): MatKind => (isLeather(c) ? 'leather' : 'fabric')

const CLOTHS: MatKind[] = ['leather', 'cord', 'chenille', 'fabric']

/** Volumen tapizado: caja blanda cuyos costados apenas se abomban. */
const padded = (x: [number, number], y: [number, number], z: [number, number], r: number, puff = 0.5, div: [number, number, number] = [4, 3, 4]) => {
  const [w, h, d] = [x, y, z].map((r) => Math.max(0.3, r[1] - r[0]))
  const g = softBox(w, h, d, {
    r: Math.max(0.1, r),
    div,
    // se hunde hacia los bordes: el centro de cada cara llega justo a la medida
    warp: (p, n) => {
      const [u, v, t] = [(2 * p.x) / w, (2 * p.y) / h, (2 * p.z) / d]
      p.x -= n.x * puff * (0.5 * v * v + 0.5 * t * t)
      p.y -= Math.max(0, n.y) * puff * (0.5 * u * u + 0.5 * t * t)
      p.z -= n.z * puff * (0.5 * u * u + 0.5 * v * v)
    },
  })
  return move(g, [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2])
}

/** Brazo de rollo: cilindro arriba y panel algo más estrecho debajo; devuelve también el vivo del frente. */
function rolledArm(side: number, x0: number, aw: number, y0: number, y1: number, z0: number, z1: number): Soft {
  const R = aw / 2
  const cx = x0 + R
  const cy = y1 - R
  const s = new Shape()
  const [xo, xi] = [cx + side * R * 0.72, cx - side * R * 0.9] // panel exterior e interior
  const a0 = Math.acos(0.72)
  const a1 = Math.acos(0.9)
  s.moveTo(xi, y0)
  s.lineTo(xi, cy - Math.sin(a1) * R)
  // arco del rollo, de dentro afuera por arriba
  if (side > 0) s.absarc(cx, cy, R, Math.PI + a1, -a0, true)
  else s.absarc(cx, cy, R, -a1, Math.PI + a0, false)
  s.lineTo(xo, y0)
  s.closePath()
  const ring: Vec3[] = Array.from({ length: 20 }, (_, i) => {
    const t = (i / 20) * Math.PI * 2
    return [cx + Math.cos(t) * R * 0.72, cy + Math.sin(t) * R * 0.72, z1 - 0.1]
  })
  return { body: extrude(s, z0, z1, Math.min(1.6, aw * 0.14), { curve: 28, crease: 0.9 }), trim: tube(ring, 0.38, { closed: true, seg: 48, sides: 6 }) }
}

/**
 * Sofá / sillón: base, brazos, respaldo, cojines de asiento y de respaldo, cojines decorativos en accent.
 * Medidas de ficha opcionales en `params` (cm): `legH` alto de patas, `armW` ancho de cada brazo, `armH` alto
 * del brazo, `seatH` alto del asiento; `legColor`, `pillows` (false = sin cojines decorativos), `roundArms`.
 * Forma: `arms` 'track' (rectos y anchos) | 'slim' (finos, de esquinas curvas, unidos al faldón), `legW` (ancho de las patas de
 * bloque), `seatT` (grueso del asiento), `tufts` (capitoné por cojín de respaldo) y `stitch` (color del pespunte).
 * Tela: `cloth` 'leather' | 'cord' (pana) | 'chenille' | 'fabric'; `pillowArt` 'squares' = cojines estampados.
 * Los muy hondos (≥ 140 cm, sin cama) son en L: sofá corrido atrás y diván a la derecha según se mira.
 */
function Lounge({ single, w, d, h, c, a, params }: MP & { single: boolean }) {
  const X = w / 2
  const Z = d / 2
  const lg = clamp(pNum(params, 'legH', clamp(h * 0.09, 3, 9)), 0, h * 0.3)
  const aw = clamp(pNum(params, 'armW', clamp(w * (single ? 0.15 : 0.09), 10, 26)), Math.min(4, w * 0.3), w * 0.3)
  const seatT = clamp(pNum(params, 'seatT', h * 0.17), 4, h * 0.4)
  const arms = pStr(params, 'arms', '')
  const slim = arms === 'slim'
  const legW = clamp(pNum(params, 'legW', 0), 0, 24)
  const tufts = pInt(params, 'tufts', 0, 0, 4)
  const art = pStr(params, 'pillowArt', '')
  const seatTop = clamp(pNum(params, 'seatH', h * 0.5), lg + seatT + 2, h * 0.75)
  const frameTop = seatTop - seatT
  const armTop = clamp(pNum(params, 'armH', h * 0.68), seatTop, h)
  const roll = pBool(params, 'roundArms', false)
  const innerW = w - 2 * aw
  const seats = pInt(params, 'seats', single ? 1 : Math.round(innerW / 62), 1, 6)
  const cw = innerW / seats
  const legC = pStr(params, 'legColor', isWoodColor(c) ? tint(c, 0.6) : '#3a2a20')
  const showPillows = pBool(params, 'pillows', true)
  // Sofá cama abierto: se quitan los cojines del asiento y sale el colchón hacia el frente hasta `openDepth`.
  const openDepth = pNum(params, 'openDepth', 0)
  const open = !single && pBool(params, 'open', false) && openDepth > d
  const chaise = !single && !openDepth && d >= 140 && w >= 180
  const D = chaise ? clamp(d * 0.52, 80, 100) : d // fondo del sofá corrido
  const zf = -Z + D // su frente
  const bd = clamp(D * 0.24, D * 0.1, 26)
  const pw = clamp(Math.min(cw * 0.62, (h - seatTop) * 0.95), Math.min(14, cw * 0.6), 46)

  const g = useMemo(() => {
    const frame: BufferGeometry[] = []
    const trim: BufferGeometry[] = []
    const soft: Soft[] = []
    const e = slim ? 0.25 : Math.min(1, w * 0.01) // la tapicería del frente se mete respecto a los brazos
    const chX0 = X - aw - cw // borde izquierdo del diván
    // base y faldón
    frame.push(padded([-X + aw * 0.5, X - aw * 0.5], [lg, frameTop + 0.5], [-Z + 0.6, zf - e], Math.min(2, (frameTop - lg) * 0.3), 0.3))
    if (chaise) frame.push(padded([chX0, X - 0.4], [lg, frameTop + 0.5], [zf - 12, Z - 0.2], 2, 0.3))
    // brazos: en la L, el derecho baja a lo largo del diván sólo hasta el sofá corrido
    for (const s of [-1, 1]) {
      const x0 = s < 0 ? -X : X - aw
      if (arms && aw > 4) {
        // recto: panel de cantos apenas matados; fino: perfil lateral de esquinas curvas, acolchado
        const [r1, r0] = slim ? [Math.min(15, (armTop - lg) * 0.32), 5] : [2.2, 1.4]
        const s2 = new Shape()
        const [b, y0] = [slim ? aw * 0.36 : 1.5, lg]
        s2.moveTo(-Z + r0, y0)
        s2.lineTo(zf - r0, y0)
        s2.quadraticCurveTo(zf, y0, zf, y0 + r0)
        s2.lineTo(zf, armTop - r1)
        s2.quadraticCurveTo(zf, armTop, zf - r1, armTop)
        s2.lineTo(-Z + r1 * 0.6, armTop)
        s2.quadraticCurveTo(-Z, armTop, -Z, armTop - r1 * 0.6)
        s2.lineTo(-Z, y0 + r0)
        s2.quadraticCurveTo(-Z, y0, -Z + r0, y0)
        frame.push(move(extrude(s2, -x0 - aw, -x0, b, { curve: 14, crease: 0.9 }), O, [0, -Math.PI / 2, 0]))
        if (!slim) {
          // vivo que enmarca el panel del frente
          const [xa, xb, ya, yb] = [x0 + 1.5, x0 + aw - 1.5, lg + 1.5, armTop - 1.5]
          const at: Vec3[] = [[xa, ya, zf], [xb, ya, zf], [xb, yb, zf], [xa, yb, zf]]
          at.forEach((p, i) => trim.push(rod(p, at[(i + 1) % 4], 0.22, { round: true, seg: 6 })))
        }
      } else if (roll && aw > 5 && armTop - lg > aw) {
        const arm = rolledArm(s, x0, aw, lg, armTop, -Z + 0.4, zf - 0.3)
        frame.push(arm.body)
        trim.push(arm.trim)
      } else frame.push(padded([x0, x0 + aw], [lg, armTop], [-Z, zf], Math.min(aw * 0.34, (armTop - lg) * 0.3, 6), Math.min(0.9, aw * 0.06), [2, 4, 6]))
    }
    // respaldo, algo más alto en el centro
    const backTop = h - (arms ? h * 0.1 : Math.min(3.5, h * 0.04))
    const bx = X - aw * (arms ? 0.92 : 0.55)
    frame.push(padded([-bx, bx], [frameTop - 1, backTop], [-Z, -Z + bd], Math.min(bd * 0.4, 6), 0.8, [8, 4, 2]))
    // cojines
    const crease = isLeather(c) ? 0.5 : 0.28
    const many = seats > 3 ? 4 : seats > 2 ? 6 : 8
    const bt = clamp(D * 0.2, Math.min(5, D * 0.2), 20) // grosor del cojín de respaldo
    for (let i = 0; i < seats; i++) {
      const xc = -innerW / 2 + (i + 0.5) * cw
      const zEnd = chaise && i === seats - 1 ? Z : zf
      const z0 = -Z + bd - 1
      if (!open) {
        const s = boxCushion(cw - 0.5, seatT, zEnd - z0, { r: slim ? Math.min(6.5, seatT * 0.36) : Math.min(3.4, seatT * 0.26), crown: seatT * (slim ? 0.13 : arms ? 0.1 : 0.17), nose: slim ? 1.2 : 0, piping: slim ? 0 : 0.32, sag: seatT * 0.05, crease, seed: i + 2, div: [many, 2, zEnd === Z && chaise ? 14 : many] })
        soft.push(placeSoft(s, [xc, seatTop - seatT / 2, (z0 + zEnd) / 2]))
      }
      // respaldo: apoya en el asiento, se recuesta y llega justo a la altura total
      const tilt = -0.2
      const top = h - 0.02
      const bh = (top - seatTop + 1.2 - bt * Math.abs(Math.sin(tilt)) * 0.62) / Math.cos(tilt)
      if (bh > 4) {
        const s = boxCushion(cw - 0.8, bt, bh, { r: Math.min(5.5, bt * 0.36), crown: bt * (arms ? 0.36 : 0.28), bow: arms ? 0.008 : 0.022, crease, seed: i + 9, nose: arms ? 2.4 : 0, tufts, div: tufts ? [36, 2, 24] : arms ? [18, 2, 14] : [many, 2, many] })
        const cy = (seatTop - 1.2 + top) / 2
        const q = placeSoft(s, O, [Math.PI / 2 + tilt, 0, 0])
        q.body.computeBoundingBox()
        const b = q.body.boundingBox!
        const at: Vec3 = [xc, Math.min(cy, top - b.max.y), -Z + bd * 0.62 - b.min.z * 0.86]
        soft.push(placeSoft(q, at))
      }
    }
    const pil: Soft[] = []
    const prints: { c: string; g: BufferGeometry }[] = []
    if (!single && showPillows && !open) {
      const ph = pw * 0.94
      for (const s of seats > 1 || innerW > 90 ? [-1, 1] : [1]) {
        const look = { seed: s + 3, pinch: 0.08, edge: 0.52 }
        const p = pillow(pw, ph, Math.min(15, pw * 0.38), look)
        // de pie sobre el asiento, recostado en el respaldo y girado hacia el centro
        const [at, rot]: [Vec3, Vec3] = [[s * (innerW / 2 - pw / 2 - 0.5), seatTop + ph * 0.43, -Z + bd + bt + 1.5], [-0.34, -s * 0.3, -s * 0.1]]
        pil.push(placeSoft(p, at, rot))
        if (art === 'squares') for (const q of pillowSquares(pw, ph, Math.min(15, pw * 0.38), look)) prints.push({ c: q.c, g: move(q.g, at, rot) })
      }
    }
    const block = legW > 0 ? legW / 2 : 0
    const lx = X - (block ? block + 0.8 : Math.min(6, w * 0.08))
    const feet: [number, number][] = chaise
      ? [[-lx, -Z + 6], [lx, -Z + 6], [-lx, zf - 7], [chX0 + 6, Z - 7], [lx - 1, Z - 7], [0, -Z + 6]]
      : corners(lx, Z - (block ? block + 0.8 : Math.min(6, d * 0.12)))
    const rt = block || Math.min(2.6, aw * 0.3, d * 0.1)
    const inks = [...new Set(prints.map((q) => q.c))]
    const seams = soft.flatMap((s) => (s.stitch ? [s.stitch] : []))
    return {
      frame: fuse(frame),
      soft: fuse(soft.map((s) => s.body)),
      trim: fuse([...trim, ...soft.map((s) => s.trim)]),
      pil: pil.length ? { body: fuse(pil.map((s) => s.body)), trim: fuse(pil.map((s) => s.trim)) } : null,
      prints: inks.map((k) => ({ c: k, g: fuse(prints.filter((q) => q.c === k).map((q) => q.g)) })),
      stitch: seams.length ? fuse(seams) : null,
      legs: lg > 0.6 ? legs(feet, lg + 0.4, { rt, rb: rt * (block ? 0.76 : 0.62), square: block > 0 || !(roll || slim) }) : null,
    }
  }, [X, Z, w, d, h, c, lg, aw, seatT, seatTop, frameTop, armTop, roll, innerW, seats, cw, open, chaise, D, zf, bd, pw, single, showPillows, arms, slim, legW, tufts, art])
  const cloth = CLOTHS.find((k) => k === params?.cloth)
  const m = cloth ?? upholstery(c)
  const mp = cloth && cloth !== 'leather' && !art ? cloth : upholstery(a)
  return (
    <>
      <Geo geometry={g.frame} at={O} c={c} m={m} />
      <Geo geometry={g.soft} at={O} c={tint(c, 1.08)} m={m} />
      <Geo geometry={g.trim} at={O} c={tint(c, 0.72)} m={m} shadow={false} />
      {g.stitch && <Geo geometry={g.stitch} at={O} c={pStr(params, 'stitch', tint(c, 1.5))} m="cotton" shadow={false} />}
      {g.legs && <Geo geometry={g.legs} at={O} c={legC} grain={1} />}
      {g.prints.map((q) => (
        <Geo key={q.c} geometry={q.g} at={O} c={q.c} m="cotton" shadow={false} />
      ))}
      {g.pil && (
        <>
          <Geo geometry={g.pil.body} at={O} c={a} m={mp} />
          <Geo geometry={g.pil.trim} at={O} c={tint(a, 0.75)} m={mp} shadow={false} />
        </>
      )}
      {open && <SleeperBed innerW={innerW} z0={-Z + bd + 1} z1={-Z + openDepth} y={frameTop} bedW={pNum(params, 'bedW', 152)} />}
    </>
  )
}

/** Colchón del sofá cama desplegado (de z0 a z1) sobre su armazón metálico, con dos almohadas. */
function SleeperBed({ innerW, z0, z1, y, bedW }: { innerW: number; z0: number; z1: number; y: number; bedW: number }) {
  const bw = Math.min(bedW, innerW - 2)
  const hx = bw / 2
  const yMat = y + 1 // cara inferior del colchón, a la altura del armazón del asiento
  const mt = 10 // colchón de 4"
  const g = useMemo(() => {
    const steel: BufferGeometry[] = [
      // largueros laterales y travesaño del armazón
      rod([-hx - 0.8, yMat - 2, z0], [-hx - 0.8, yMat - 2, z1 - 1], 1.2, { round: true }),
      rod([hx + 0.8, yMat - 2, z0], [hx + 0.8, yMat - 2, z1 - 1], 1.2, { round: true }),
      rod([-hx - 0.8, yMat - 2, z1 - 1.2], [hx + 0.8, yMat - 2, z1 - 1.2], 1.2, { round: true }),
    ]
    // patas plegables en U
    for (const z of [z1 - 4, (z0 + z1) / 2 + 20])
      steel.push(tube([[-hx + 3, yMat - 3, z], [-hx + 3, 5, z], [-hx + 4, 2.2, z], [-hx + 6.5, 1, z], [-hx + 10, 1, z], [0, 1, z], [hx - 10, 1, z], [hx - 6.5, 1, z], [hx - 4, 2.2, z], [hx - 3, 5, z], [hx - 3, yMat - 3, z]], 1, { seg: 60 }))
    const mat = placeSoft(boxCushion(bw, mt, z1 - z0, { r: 3, crown: 0.9, bow: 0.004, crease: 0.4, seed: 4, div: [12, 2, 14] }), [0, yMat + mt / 2, (z0 + z1) / 2])
    const pil = [-1, 1].map((s) => placeSoft(pillow(bw * 0.43, 34, 13, { pinch: 0.035, edge: 0.4, seam: 0.2, flat: 0.45, seed: s + 5 }), [s * bw * 0.24, yMat + mt + 4, z0 + 19], [-Math.PI / 2 + 0.12, 0, s * 0.04]))
    return { steel: fuse(steel), mat, pil: fuse(pil.flatMap((p) => [p.body, p.trim])) }
  }, [hx, bw, yMat, z0, z1])
  return (
    <>
      <Geo geometry={g.steel} at={O} c="#7d8188" m="metal" />
      <Geo geometry={g.mat.body} at={O} c="#f2f0ea" m="cotton" />
      <Geo geometry={g.mat.trim} at={O} c="#dcd8ce" m="cotton" shadow={false} />
      <Geo geometry={g.pil} at={O} c="#fbfaf7" m="cotton" />
    </>
  )
}

export const Sofa = (p: MP) => <Lounge {...p} single={false} />
export const Armchair = (p: MP) => <Lounge {...p} single />

/* ------------------------------------------------------------------ silla */
/** Silla de madera: patas traseras curvas que suben al respaldo, listones arqueados y cojín fino. */
export function Chair({ w, d, h, c, a }: MP) {
  const g = useMemo(() => {
    const X = w / 2
    const Z = d / 2
    const sh = h * 0.51
    const r = clamp(Math.min(w, d) * 0.042, 0.2, 2.1)
    const st = clamp(h * 0.035, 0.3, 3)
    const rake = Math.min(d * 0.14, 7) // el respaldo se recuesta hacia atrás
    const wood: BufferGeometry[] = []
    const zPost = -Z + rake + r // donde el poste cruza el asiento
    for (const s of [-1, 1]) {
      const x = s * (X - r)
      wood.push(tube([[x, 0, -Z + r], [x, sh * 0.06, -Z + r * 1.05], [x, sh * 0.5, zPost - rake * 0.3], [x, sh, zPost], [x, sh + (h - sh) * 0.5, zPost - rake * 0.38], [x, h - r * 0.6, -Z + r]], r * 0.92, { seg: 26, sides: 12 }))
      wood.push(move(lathe([[0, 0], [r * 0.92, 0], [r * 0.92, r * 0.3, r * 0.3], [0, r * 0.6]], { seg: 14 }), [x, h - r * 0.6, -Z + r]))
      wood.push(rod([x, 0, Z - r], [s * (X - r * 2.3), sh - st * 0.8, Z - r * 2.6], r * 0.68, { rt: r, seg: 14 }))
      wood.push(rod([s * (X - r * 1.55), sh * 0.42, Z - r * 1.7], [x, sh * 0.42, -Z + rake * 0.7 + r], r * 0.5, { seg: 10 }))
    }
    wood.push(rod([-X + r * 1.7, sh * 0.5, Z - r * 1.8], [X - r * 1.7, sh * 0.5, Z - r * 1.8], r * 0.5, { seg: 10 }))
    // bastidor y asiento
    wood.push(box([-X + r * 1.6, X - r * 1.6], [sh - st * 2.2, sh - st * 0.8], [Z - r * 3.2, Z - r * 2.2]), box([-X + r * 1.6, X - r * 1.6], [sh - st * 2.2, sh - st * 0.8], [zPost - r * 0.4, zPost + r * 0.6]))
    wood.push(move(loft([{ y: -st, a: X * 0.96, b: d * 0.46, n: 5 }, { y: -st * 0.7, a: X, b: d * 0.48, n: 5 }, { y: -st * 0.25, a: X, b: d * 0.48, n: 5 }, { y: 0, a: X * 0.97, b: d * 0.465, n: 5 }], { count: 56 }), [0, sh, Z - d * 0.48]))
    // listones del respaldo, arqueados hacia atrás
    const slat = (y0: number, y1: number) => {
      const bow = Math.min(2.6, d * 0.05)
      const z = (y: number) => zPost - rake * Math.max(0, (y - sh) / (h - sh)) ** 1.4 * 0.95
      const mid = (y0 + y1) / 2
      const n = 9
      const at = (i: number): [number, number] => [-X + r + ((2 * X - 2 * r) * i) / n, -bow * (1 - ((2 * i) / n - 1) ** 2)]
      const t = r * 0.75
      const s = new Shape()
      for (let i = 0; i <= n; i++) s[i ? 'lineTo' : 'moveTo'](at(i)[0], at(i)[1] + t / 2)
      for (let i = n; i >= 0; i--) s.lineTo(at(i)[0], at(i)[1] - t / 2)
      s.closePath()
      const lean = Math.atan2(z(y0) - z(y1), y1 - y0)
      const body = extrude(s, -(y1 - y0) / 2, (y1 - y0) / 2, Math.min(0.35, t * 0.3), { crease: 0.6 })
      return move(body, [0, mid, Math.max(z(mid), -Z + bow + t)], [Math.PI / 2 - lean, 0, 0])
    }
    const bh = h - sh
    wood.push(slat(h - bh * 0.27, h - bh * 0.03), slat(sh + bh * 0.42, sh + bh * 0.58), slat(sh + bh * 0.16, sh + bh * 0.3))
    const pad = placeSoft(boxCushion(w * 0.9, Math.min(3.4, h * 0.05), d * 0.84, { r: 1.3, crown: 0.9, bow: 0.05, piping: 0.25, div: [8, 1, 8] }), [0, sh + Math.min(3.4, h * 0.05) * 0.46, Z - d * 0.46])
    return { wood: fitTo(onFloor(fuse(wood)), { z: [-Z, Z] }), pad }
  }, [w, d, h])
  return (
    <>
      <Geo geometry={g.wood} at={O} c={c} m="wood" grain={1} />
      <Geo geometry={g.pad.body} at={O} c={a} m={upholstery(a)} />
      <Geo geometry={g.pad.trim} at={O} c={tint(a, 0.75)} m={upholstery(a)} shadow={false} />
    </>
  )
}

export function Stool({ w, d, h, c, a }: MP) {
  const wood = isWoodColor(c)
  const g = useMemo(() => {
    const R = w / 2
    const sz = d / w
    const top = clamp(h * 0.09, 0.3, 5)
    const rl = clamp(R * 0.085, 0.15, 1.7)
    const [rb, rt] = [R - rl * 1.2, R * 0.58]
    const frame: BufferGeometry[] = [0, 1, 2, 3].map((i) => {
      const t = (i / 4) * Math.PI * 2 + Math.PI / 4
      const p = (r: number, y: number): Vec3 => [Math.cos(t) * r, y, Math.sin(t) * r * sz]
      return rod(p(rb, 0), p(rt, h - top * 1.2), rl * 0.75, { rt: rl, seg: 14 })
    })
    const ringY = h * 0.34
    const ringR = rb + (rt - rb) * (ringY / (h - top * 1.2))
    frame.push(hoop([0, ringY, 0], ringR, rl * 0.55, { rz: ringR * sz, seg: 48 }))
    const seat = lathe([[0, h - top * 1.25], [R * 0.9, h - top * 1.25, 0.5], [R * 0.99, h - top * 0.62, 0.6], [R * 0.95, h - top * 0.5], [0, h - top * 0.5]], { seg: 56, sz })
    const pad = lathe([[0, h - top * 0.55], [R * 0.96, h - top * 0.55, 0.5], [R, h - top * 0.3, top * 0.16], [R * 0.86, h - top * 0.05, R * 0.14], [0, h]], { seg: 56, sz, round: 7 })
    return { frame: onFloor(fuse(frame)), seat, pad, seam: hoop([0, h - top * 0.5, 0], R * 0.965, 0.22, { rz: R * 0.965 * sz, seg: 56, sides: 5 }) }
  }, [w, d, h])
  return (
    <>
      <Geo geometry={g.frame} at={O} c={wood ? tint(c, 0.86) : c} m={wood ? 'wood' : 'metal'} grain={1} />
      <Geo geometry={g.seat} at={O} c={c} m={wood ? 'wood' : 'metal'} />
      <Geo geometry={g.pad} at={O} c={a} m={upholstery(a)} />
      <Geo geometry={g.seam} at={O} c={tint(a, 0.75)} m={upholstery(a)} shadow={false} />
    </>
  )
}

/* ------------------------------------------------------- silla de oficina */
export function OfficeChair({ w, d, h, c, a }: MP) {
  const g = useMemo(() => {
    const R = Math.min(w, d) / 2
    const k = Math.min(1, R / 25, h / 80)
    const sh = h * 0.45
    const sw = w * 0.8
    const base: BufferGeometry[] = []
    const wheels: BufferGeometry[] = []
    // estrella de cinco brazos arqueados con ruedas dobles
    const arm = [[0, 8.5], [0.35, 8.2], [0.75, 6.6], [1, 5.2]].map(([t, y]) => [t * (R - 2.5 * k), y * k] as const)
    for (let i = 0; i < 5; i++) {
      const t = (i / 5) * Math.PI * 2 + Math.PI / 2
      const [ct, st] = [Math.cos(t), Math.sin(t)]
      base.push(tube(arm.map(([r, y]) => [ct * r, y, st * r] as Vec3), 1.35 * k, { seg: 14, sides: 8 }))
      const e = R - 2.5 * k
      base.push(rod([ct * e, 3 * k, st * e], [ct * e, 6 * k, st * e], 0.9 * k))
      for (const s of [-1, 1]) {
        const at: Vec3 = [ct * e - st * s * 1.25 * k, 2.5 * k, st * e + ct * s * 1.25 * k]
        wheels.push(move(lathe([[0, -0.8 * k], [2.2 * k, -0.8 * k, 0.4 * k], [2.5 * k, 0, 0.5 * k], [2.2 * k, 0.8 * k, 0.4 * k], [0, 0.8 * k]], { seg: 20 }), at, [0, -t, Math.PI / 2].map((v, j) => (j === 0 ? Math.PI / 2 : j === 1 ? 0 : t)) as Vec3))
      }
    }
    base.push(lathe([[0, 5.5 * k], [3 * k, 5.5 * k, 0.6], [3.2 * k, 10 * k, 1], [2.4 * k, 12 * k, 0.6], [0, 12 * k]], { seg: 28 }))
    base.push(rod([0, 11 * k, 0], [0, sh * 0.62, 0], 2.3 * k, { seg: 20 }))
    // mecanismo bajo el asiento y brazo que sostiene el respaldo
    base.push(box([-sw * 0.26, sw * 0.26], [sh - 7.5 * k, sh - 4.5 * k], [-d * 0.2, d * 0.18], 1))
    const zb = -d * 0.36
    base.push(tube([[0, sh - 6 * k, -d * 0.1], [0, sh - 5.6 * k, -d * 0.32], [0, sh + (h - sh) * 0.1, -d * 0.42], [0, sh + (h - sh) * 0.42, -d * 0.415]], 2 * k, { seg: 24, sides: 10 }))
    for (const s of [-1, 1]) {
      const x = s * (w / 2 - 2.6 * k)
      base.push(tube([[s * sw * 0.3, sh - 6 * k, d * 0.02], [x * 0.92, sh - 5 * k, d * 0.02], [x, sh + 1 * k, d * 0.01], [x, sh + 17 * k, 0]], 1.3 * k, { seg: 24, sides: 8 }))
      base.push(move(loft([{ y: 0, a: 2.1 * k, b: d * 0.2, n: 4 }, { y: 0.7 * k, a: 2.6 * k, b: d * 0.21, n: 4 }, { y: 2 * k, a: 2.6 * k, b: d * 0.21, n: 4 }, { y: 2.8 * k, a: 2 * k, b: d * 0.2, n: 4 }], { count: 32 }), [x, sh + 16.5 * k, d * 0.02]))
    }
    // asiento con borde en cascada
    const seat = softBox(sw, 8.5 * k, d * 0.86, {
      r: 3.6 * k,
      div: [10, 2, 12],
      warp: (p) => {
        const [u, v] = [p.x / (sw / 2), p.z / (d * 0.43)]
        p.x *= 1 - 0.07 * Math.max(0, v) ** 2 - 0.1 * Math.max(0, -v) ** 3
        p.y += (p.y > 0 ? 0.9 * k * (u * u - 0.6) : 0) - Math.max(0, v - 0.45) ** 2 * 7 * k
      },
    })
    // respaldo: escudo curvo con zona lumbar
    const bh = h - sh - 7 * k
    const back = (bw: number, hh: number, t: number, dz: number) => {
      const q = softBox(bw, hh, t, {
        r: Math.min(t * 0.45, bw * 0.2),
        div: [12, 14, 1],
        warp: (p) => {
          const [u, v] = [p.x / (bw / 2), p.y / (hh / 2)]
          p.x *= 1 - 0.16 * Math.max(0, v) ** 2 - 0.1 * Math.max(0, -v) ** 3
          p.y -= Math.sign(p.y) * hh * 0.05 * u * u * Math.abs(v)
          p.z += dz + d * 0.075 * u * u + d * 0.05 * Math.cos((v + 0.45) * 2.1) - d * 0.05 - d * 0.03 * Math.max(0, v)
        },
      })
      return q
    }
    const by = h - bh / 2
    const shell = move(back(w * 0.84, bh, 5 * k, 0), [0, by, zb - d * 0.02])
    const pad = move(back(w * 0.72, bh * 0.88, 3 * k, 2.2 * k), [0, by, zb - d * 0.02])
    fitAll([shell, pad], { z: [-d / 2, -d / 2 + d * 0.27] })
    return { base: fuse(base), wheels: fuse(wheels), seat: move(seat, [0, sh, d * 0.03]), shell, pad }
  }, [w, d, h])
  return (
    <>
      <Geo geometry={g.base} at={O} c={DARK} m="plastic" />
      <Geo geometry={g.wheels} at={O} c="#15171a" m="plastic" />
      <Rod a={[0, h * 0.12, 0]} b={[0, h * 0.37, 0]} r={Math.min(1.5, w * 0.03)} c={CHROME} m="chrome" />
      <Geo geometry={g.seat} at={O} c={c} m={upholstery(c) === 'leather' && isLeather(a) ? 'leather' : 'fabric'} />
      <Geo geometry={g.shell} at={O} c={c} m="fabric" />
      <Geo geometry={g.pad} at={O} c={a} m="fabric" />
    </>
  )
}

/* -------------------------------------------------------------------- puf */
export function Ottoman({ w, d, h, c, a, params }: MP) {
  const round = Math.abs(w - d) < 3 && params?.shape !== 'square'
  const m = upholstery(c)
  const g = useMemo(() => {
    const X = w / 2
    const Z = d / 2
    const lg = clamp(h * 0.12, h * 0.05, 6)
    if (round) {
      const R = Math.min(w, d) / 2
      const y = h * 0.62
      const profile: PP[] = [[0, lg * 0.5], [R * 0.9, lg * 0.5, h * 0.1], [R, y * 0.55, h * 0.3], [R * 0.985, y, h * 0.02], [R, y + h * 0.02, h * 0.02], [R * 0.99, y + h * 0.12, h * 0.1], [R * 0.72, h * 0.97, R * 0.25], [0, h]]
      const body = lathe(profile, { seg: 64, round: 8 })
      const trim = [hoop([0, y + h * 0.01, 0], R - Math.min(0.45, R * 0.02), Math.min(0.45, R * 0.02), { seg: 64, sides: 6 })]
      // costuras radiales: siguen el mismo perfil, así van pegadas a la tela
      const dome = fillet(profile, 8).filter((p) => p.y > y + h * 0.025)
      for (let i = 0; i < 8; i++) {
        const t = (i / 8) * Math.PI * 2
        trim.push(tube(dome.map((p) => [Math.cos(t) * p.x, p.y, Math.sin(t) * p.x] as Vec3), Math.min(0.2, R * 0.012), { seg: 28, sides: 5 }))
      }
      const button = move(lathe([[0, -0.6], [1.5, -0.6, 0.3], [1.2, 0, 0.5], [0, 0]], { seg: 20 }), [0, h, 0], undefined, [Math.min(1, R / 12), Math.min(1, h / 12), Math.min(1, R / 12)])
      const seams = fuse(trim)
      fitAll([body, seams, button], { x: [-R, R], y: [lg * 0.5, h], z: [-R, R] })
      return { body, trim: seams, legs: lathe([[0, 0], [R * 0.72, 0], [R * 0.72, lg], [0, lg]], { seg: 40 }), button }
    }
    // banqueta: base tapizada y cojín con vivo encima
    const split = lg + (h - lg) * 0.52
    const cu = placeSoft(boxCushion(w, h - split, d, { r: Math.min(3.4, (h - split) * 0.28), crown: (h - split) * 0.14, bow: 0.006, seed: 6, div: [12, 2, 8] }), [0, (h + split) / 2, 0])
    const rt = Math.min(2.3, X * 0.2, Z * 0.2)
    return {
      body: fuse([padded([-X + 0.5, X - 0.5], [lg, split + 0.6], [-Z + 0.5, Z - 0.5], Math.min(1.6, h * 0.05), 0.25), cu.body]),
      trim: cu.trim,
      legs: legs(corners(X - rt * 2.2, Z - rt * 2.2), lg + 0.4, { rt, rb: rt * 0.6, splay: Math.min(1.2, X * 0.05, Z * 0.05) }),
      button: null,
    }
  }, [w, d, h, round])
  return (
    <>
      <Geo geometry={g.legs} at={O} c={round ? DARK : '#4a3526'} m={round ? 'plastic' : 'wood'} grain={1} />
      <Geo geometry={g.body} at={O} c={c} m={m} />
      <Geo geometry={g.trim} at={O} c={a} m={m} shadow={false} />
      {g.button && <Geo geometry={g.button} at={O} c={a} m={m} />}
    </>
  )
}
