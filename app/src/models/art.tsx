import { useContext } from 'react'
import { CanvasTexture, Color, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace } from 'three'
import { hash2 } from '../look/noise'
import { reflect } from '../look/reflect'
import { hslOf } from './geo'
import { HLCtx, mix, shade } from './kit'
import type { HL, Vec3 } from './kit'
import { cached } from './shapes'

/**
 * LÁMINAS de los cuadros: composiciones abstractas de mediados de siglo dibujadas en un lienzo propio.
 * El dibujo sale de las medidas (mismo cuadro → misma lámina) y la paleta, del color `accent`.
 */

type Pen = CanvasRenderingContext2D
interface Palette {
  paper: string
  main: string
  soft: string
  warm: string
  gold: string
  cool: string
  ink: string
}
function palette(accent: string): Palette {
  const { l } = hslOf(accent)
  const main = l > 0.82 ? shade(accent, -0.28) : accent
  const k = 0.16 // todo lleva un poco del color elegido: así casa entre sí
  return {
    paper: mix('#f3ecdf', main, 0.05),
    main,
    soft: mix(main, '#f3ecdf', 0.55),
    warm: mix('#c4633f', main, k),
    gold: mix('#dfa544', main, k * 0.7),
    cool: mix('#8d9c80', main, k),
    ink: mix('#26282c', main, 0.25),
  }
}

/** Mancha redondeada que pasa por n puntos a distancias `rs` del centro. */
function blob(g: Pen, x: number, y: number, r: number, rs: number[], turn = 0, sy = 1) {
  const n = rs.length
  const P = rs.map((k, i) => [x + Math.cos(turn + (i / n) * Math.PI * 2) * r * k, y + Math.sin(turn + (i / n) * Math.PI * 2) * r * k * sy])
  const mid = (i: number) => [(P[i % n][0] + P[(i + 1) % n][0]) / 2, (P[i % n][1] + P[(i + 1) % n][1]) / 2]
  g.beginPath()
  const [mx, my] = mid(n - 1)
  g.moveTo(mx, my)
  for (let i = 0; i < n; i++) {
    const [ex, ey] = mid(i)
    g.quadraticCurveTo(P[i][0], P[i][1], ex, ey)
  }
  g.closePath()
  g.fill()
}
const disc = (g: Pen, x: number, y: number, r: number) => {
  g.beginPath()
  g.ellipse(x, y, r, r, 0, 0, Math.PI * 2)
  g.fill()
}

/** Sol y colinas. */
function hills(g: Pen, W: number, H: number, p: Palette) {
  const s = Math.min(W, H)
  g.fillStyle = p.gold
  disc(g, W * 0.64, H * 0.3, s * 0.17)
  const bands: [number, number, string][] = [
    [0.52, 0.09, p.soft],
    [0.63, -0.08, p.warm],
    [0.75, 0.07, p.cool],
    [0.87, -0.05, p.main],
  ]
  for (const [y, a, c] of bands) {
    g.fillStyle = c
    g.beginPath()
    g.moveTo(0, H * (y + a))
    g.bezierCurveTo(W * 0.3, H * (y - 1.5 * a), W * 0.62, H * (y + 1.7 * a), W, H * (y - a))
    g.lineTo(W, H)
    g.lineTo(0, H)
    g.closePath()
    g.fill()
  }
  g.strokeStyle = p.paper
  g.lineWidth = s * 0.006
  for (let i = 0; i < 4; i++) {
    g.beginPath()
    g.moveTo(0, H * (0.94 + i * 0.022))
    g.bezierCurveTo(W * 0.3, H * (1.0 + i * 0.022), W * 0.62, H * (0.86 + i * 0.022), W, H * (0.95 + i * 0.022))
    g.stroke()
  }
}

/** Rama en un jarrón sobre dos manchas. */
function branch(g: Pen, W: number, H: number, p: Palette) {
  const s = Math.min(W, H)
  g.fillStyle = p.soft
  blob(g, W * 0.46, H * 0.44, s * 0.42, [1, 1.16, 0.92, 1.1, 0.86, 1.12], 0.4, 1.12)
  g.fillStyle = p.gold
  disc(g, W * 0.76, H * 0.24, s * 0.1)
  g.strokeStyle = p.ink
  g.lineWidth = s * 0.009
  const stem = (t: number): [number, number] => [W * (0.5 + 0.16 * Math.sin(t * 2.2) - 0.03 * t), H * (0.7 - 0.55 * t)]
  g.beginPath()
  g.moveTo(...stem(0))
  for (let i = 1; i <= 24; i++) g.lineTo(...stem(i / 24))
  g.stroke()
  for (let i = 0; i < 9; i++) {
    const t = 0.24 + (i / 8) * 0.74
    const [x, y] = stem(t)
    const side = i % 2 ? 1 : -1
    const L = s * 0.17 * (1.12 - 0.5 * t)
    g.save()
    g.translate(x, y)
    g.rotate(side > 0 ? -0.55 : Math.PI + 0.55)
    g.fillStyle = [p.main, p.cool, p.warm][i % 3]
    g.beginPath()
    g.moveTo(0, 0)
    g.quadraticCurveTo(L * 0.45, -L * 0.42, L, 0)
    g.quadraticCurveTo(L * 0.45, L * 0.36, 0, 0)
    g.fill()
    g.restore()
  }
  g.fillStyle = p.warm
  g.beginPath()
  const [vx, vy] = [W * 0.5, H * 0.68]
  g.moveTo(vx - s * 0.05, vy)
  g.bezierCurveTo(vx - s * 0.05, vy + s * 0.08, vx - s * 0.17, vy + s * 0.08, vx - s * 0.15, vy + s * 0.22)
  g.bezierCurveTo(vx - s * 0.13, vy + s * 0.3, vx + s * 0.13, vy + s * 0.3, vx + s * 0.15, vy + s * 0.22)
  g.bezierCurveTo(vx + s * 0.17, vy + s * 0.08, vx + s * 0.05, vy + s * 0.08, vx + s * 0.05, vy)
  g.closePath()
  g.fill()
}

/** Arcos concéntricos y piedras en equilibrio. */
function arches(g: Pen, W: number, H: number, p: Palette) {
  const s = Math.min(W, H)
  const base = H * 0.86
  const cx = W * 0.4
  const cs = [p.main, p.paper, p.warm, p.paper, p.gold, p.paper, p.cool]
  cs.forEach((c, i) => {
    const r = s * (0.36 - i * 0.046)
    g.fillStyle = c
    g.beginPath()
    g.moveTo(cx - r, base)
    g.lineTo(cx - r, base - s * 0.2)
    g.ellipse(cx, base - s * 0.2, r, r, 0, Math.PI, Math.PI * 2)
    g.lineTo(cx + r, base)
    g.closePath()
    g.fill()
  })
  const stones: [number, number, number, number, string][] = [
    [0.84, 0.82, 0.13, 0.36, p.ink],
    [0.83, 0.735, 0.1, 0.42, p.soft],
    [0.85, 0.665, 0.075, 0.45, p.warm],
    [0.835, 0.605, 0.05, 0.6, p.main],
  ]
  for (const [x, y, r, k, c] of stones) {
    g.fillStyle = c
    blob(g, W * x, base - (0.86 - y) * s * 1.05, s * r * 1.1, [1.1, 1.05, 1.12, 1.04, 1.1, 1.06], 0.2, k)
  }
  g.fillStyle = p.gold
  disc(g, W * 0.76, H * 0.22, s * 0.105)
  g.fillStyle = p.ink
  g.fillRect(W * 0.04, base, W * 0.92, s * 0.008)
}

/** Recortes flotantes unidos por una línea, como un móvil. */
function mobile(g: Pen, W: number, H: number, p: Palette) {
  const s = Math.min(W, H)
  const parts: [number, number, number, number[], number, number, string][] = [
    [0.32, 0.3, 0.25, [1.2, 0.7, 1.15, 1, 0.75, 1.1], 0.5, 0.85, p.main],
    [0.7, 0.44, 0.2, [1.1, 1.2, 0.6, 1.1, 1.15, 0.9], 2.1, 1, p.warm],
    [0.36, 0.68, 0.19, [1, 1.25, 0.9, 0.7, 1.2, 1.1], 1.1, 0.8, p.cool],
    [0.72, 0.8, 0.14, [1.2, 0.85, 1.15, 0.9, 1.1, 1], 0, 0.7, p.gold],
    [0.76, 0.17, 0.085, [1, 1.08, 1, 1.08, 1, 1.05], 0, 1, p.gold],
  ]
  for (const [x, y, r, rs, turn, sy, c] of parts) {
    g.fillStyle = c
    blob(g, W * x, H * y, s * r, rs, turn, sy)
  }
  g.strokeStyle = p.ink
  g.lineWidth = s * 0.0075
  g.beginPath()
  g.moveTo(W * 0.1, H * 0.12)
  g.bezierCurveTo(W * 0.62, H * 0.2, W * 0.2, H * 0.56, W * 0.56, H * 0.58)
  g.bezierCurveTo(W * 0.9, H * 0.6, W * 0.5, H * 0.92, W * 0.9, H * 0.93)
  g.stroke()
  g.fillStyle = p.ink
  for (const [x, y, r] of [[0.1, 0.12, 0.014], [0.9, 0.93, 0.014], [0.56, 0.58, 0.02], [0.18, 0.88, 0.028]]) disc(g, W * x, H * y, s * r)
}

const WORKS = [hills, branch, arches, mobile]
const textures = new Map<string, CanvasTexture>()
/** `key` identifica el lienzo: composición, proporción y color. */
function artTexture(which: number, w: number, h: number, accent: string): CanvasTexture {
  const ratio = Math.min(4, Math.max(0.25, w / h))
  const key = `${which}|${ratio.toFixed(2)}|${accent}`
  let t = textures.get(key)
  if (t) return t
  const cv = document.createElement('canvas')
  cv.width = Math.round(ratio >= 1 ? 512 : 512 * ratio)
  cv.height = Math.round(ratio >= 1 ? 512 / ratio : 512)
  const g = cv.getContext('2d')
  if (g) {
    const p = palette(accent)
    g.fillStyle = p.paper
    g.fillRect(0, 0, cv.width, cv.height)
    WORKS[which](g, cv.width, cv.height, p)
  }
  t = new CanvasTexture(cv)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  if (textures.size > 60) textures.clear()
  textures.set(key, t)
  return t
}

const mats = new WeakMap<CanvasTexture, Map<string, MeshStandardMaterial>>()
function artMaterial(map: CanvasTexture, hl: HL): MeshStandardMaterial {
  let by = mats.get(map)
  if (!by) mats.set(map, (by = new Map()))
  let m = by.get(hl ?? '')
  if (m) return m
  m = reflect(new MeshStandardMaterial({ map, roughness: 0.62 }), 0.7)
  if (hl === 'ghost') {
    m.transparent = true
    m.opacity = 0.5
  } else if (hl === 'collision') {
    m.color = new Color('#ffb0b0')
    m.emissive = new Color('#ff5d5d')
    m.emissiveIntensity = 0.18
  }
  by.set(hl ?? '', m)
  return m
}

const NOOP = () => {}
/** Lámina de w × h centrada en `at`, mirando a +z. `seed` (medidas del cuadro) elige la composición. */
export function ArtPrint({ w, h, at, accent, seed }: { w: number; h: number; at: Vec3; accent: string; seed: [number, number] }) {
  const hl = useContext(HLCtx)
  const which = Math.floor(hash2(Math.round(seed[0]), Math.round(seed[1]), 9) * 4) % 4
  const geometry = cached(`art|${w.toFixed(2)}|${h.toFixed(2)}`, () => new PlaneGeometry(w, h))
  const extra = hl === 'ghost' ? { raycast: NOOP } : {}
  return <mesh geometry={geometry} material={artMaterial(artTexture(which, w, h, accent), hl)} position={at} receiveShadow={hl !== 'ghost'} {...extra} />
}
