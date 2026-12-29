import { useMemo } from 'react'
import { Shape, type BufferGeometry } from 'three'
import { box, extrude, fuse, lathe, move, tint } from './geo'
import { DARK, Geo, isWoodColor, pInt } from './kit'
import type { MP, Vec3 } from './kit'

/**
 * Tocadores flotantes y espejo con luces de Amazon. Amazon no deja leer sus fichas: la forma sale del nombre y de las
 * notas del artículo, no de la foto.
 */
const O: Vec3 = [0, 0, 0]

/** Contorno de arco: lados rectos y arriba medio óvalo. */
function arch(X: number, y0: number, y1: number, rise: number): Shape {
  const s = new Shape()
  s.moveTo(-X, y0)
  s.lineTo(X, y0)
  s.lineTo(X, y1 - rise)
  s.absellipse(0, y1 - rise, X, rise, 0, Math.PI, false, 0)
  s.closePath()
  return s
}

/** Espejo de arco con bombillas alrededor (`mirror`, style 'arch'): `bulbs` luces repartidas por los lados y el arco. */
export function ArchMirror({ w, d, h, c, a, params, on }: MP) {
  const n = pInt(params, 'bulbs', 10, 0, 24)
  const g = useMemo(() => {
    const [X, Z] = [w / 2, d / 2]
    const rise = Math.min(X, h * 0.45)
    const t = Math.min(1.2, d * 0.4)
    const band = n ? Math.min(5.5, w * 0.08) : 1.5 // marco donde van las bombillas
    const shape = arch(X, 0, h, rise)
    // recorrido por el centro del marco, de abajo a la izquierda a abajo a la derecha
    const [mx, my, mr] = [X - band / 2, h - rise, rise - band / 2]
    const path: [number, number][] = [[-mx, h * 0.08]]
    for (let i = 0; i <= 60; i++) path.push([-mx * Math.cos((i / 60) * Math.PI), my + mr * Math.sin((i / 60) * Math.PI)])
    path.push([mx, h * 0.08])
    const len = path.map((p, i) => (i ? Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1]) : 0))
    const total = len.reduce((x, y) => x + y, 0)
    const at = (q: number): [number, number] => {
      let left = q * total
      for (let i = 1; i < path.length; i++) {
        if (left <= len[i]) return [path[i - 1][0] + ((path[i][0] - path[i - 1][0]) * left) / len[i], path[i - 1][1] + ((path[i][1] - path[i - 1][1]) * left) / len[i]]
        left -= len[i]
      }
      return path[path.length - 1]
    }
    const r = Math.min(1.5, band * 0.32, Z)
    const bulb = lathe([[0, 0], [r, 0.05], [r * 0.95, r * 0.5, r * 0.3], [0, r * 0.95]], { seg: 20 })
    const bulbs: BufferGeometry[] = Array.from({ length: n }, (_, i) => {
      const [x, y] = at((i + 0.5) / n)
      return move(bulb, [x, y, -Z + t], [Math.PI / 2, 0, 0])
    })
    return {
      frame: extrude(shape, -Z, -Z + t, 0.3, { curve: 32 }),
      glass: extrude(arch(X - band, band, h - band, rise - band), -Z + t - 0.05, -Z + t + 0.12, 0, { curve: 32 }),
      bulbs: bulbs.length ? fuse(bulbs) : null,
    }
  }, [w, d, h, n])
  return (
    <>
      <Geo geometry={g.frame} at={O} c={c} m="lacquer" />
      <Geo geometry={g.glass} at={O} c="#eef2f3" m="mirror" shadow={false} />
      {g.bulbs && <Geo geometry={g.bulbs} at={O} c={a} m="emit" glow={on ? 1.6 : 0.25} shadow={false} />}
    </>
  )
}

/** Mueble bajo colgado, sin patas: con gavetas al frente (`fronts`) o, con `lid`, de tapa abatible. */
function Floating({ w, d, h, c, fronts, lid }: MP & { fronts: number; lid: boolean }) {
  const g = useMemo(() => {
    const [X, Z] = [w / 2, d / 2]
    const top = lid ? 2.4 : 1.8
    const zf = Z - 0.4
    const gap = 0.35
    const body = [
      box([-X, X], [0, 1.8], [-Z, lid ? zf : zf - 1.9], 0.25),
      box([-X, -X + 1.8], [1.8, h - top - gap], [-Z, lid ? zf : zf - 1.9], 0.2), box([X - 1.8, X], [1.8, h - top - gap], [-Z, lid ? zf : zf - 1.9], 0.2),
    ]
    const faces: BufferGeometry[] = []
    if (lid) body.push(box([-X + 1.8, X - 1.8], [1.8, h - top - gap], [zf - 1.8, zf], 0.15))
    else {
      const fw = w / fronts
      // el frente deja arriba un hueco para los dedos en vez de tirador
      for (let i = 0; i < fronts; i++) faces.push(box([-X + i * fw + 0.12, -X + (i + 1) * fw - 0.12], [0.1, h - top - 1.6], [zf - 1.8, zf], 0.25))
    }
    return {
      body: fuse(body),
      top: box([-X, X], [h - top, h], [-Z, Z], 0.5),
      faces: faces.length ? fuse(faces) : null,
      dark: box([-X + 0.6, X - 0.6], [h - top - (lid ? gap : 1.7) - 0.1, h - top + 0.1], [-Z + 0.5, zf - (lid ? 0.8 : 1.95)], 0),
    }
  }, [w, d, h, fronts, lid])
  const m = isWoodColor(c) && !isPale(c) ? 'wood' : 'lacquer'
  return (
    <>
      <Geo geometry={g.body} at={O} c={tint(c, 0.98)} m={m} />
      <Geo geometry={g.top} at={O} c={c} m={m} grain={0} />
      {g.faces && <Geo geometry={g.faces} at={O} c={tint(c, 1.02)} m={m} grain={0} />}
      <Geo geometry={g.dark} at={O} c={DARK} m="paint" shadow={false} />
    </>
  )
}
/** Blancos cálidos: laca, aunque su tono caiga en el rango de la madera. */
const isPale = (hex: string) => [1, 3, 5].every((i) => parseInt(hex.slice(i, i + 2), 16) > 215)

/** Tocador flotante con gavetas (`dresser`, style 'floating'; `fronts`). */
export const FloatingDresser = (p: MP) => <Floating {...p} fronts={pInt(p.params, 'fronts', 2, 1, 4)} lid={false} />
/** Tocador flotante de tapa abatible con el espejo por dentro (`box`, style 'flipVanity'), dibujado cerrado. */
export const FlipVanity = (p: MP) => <Floating {...p} fronts={1} lid />
