import { BufferGeometry, CanvasTexture, ClampToEdgeWrapping, Float32BufferAttribute, RepeatWrapping, SRGBColorSpace } from 'three'
import type { Opening, Room, RoomSettings, Wall } from '../../core/types'
import { faceSpans, type FaceSpan } from './faceSpans'

/**
 * Azulejo de pared: un revestimiento fino sobre la cara INTERIOR de las paredes de una habitación
 * (`roomSettings[id].wallFinish`). La pared no cambia, así que una pared compartida puede llevar azulejo
 * por el lado del baño y pintura por el del dormitorio.
 */
/** Altura del revestimiento: 5 hiladas de 33 cm + cenefa de 15 cm. */
export const TILE_TOP = 180
const FIELD_H = 33
const FIELD_W = 50
const ROWS = 5
const THICK = 0.5 // menos que lo que sobresalen los marcos (1 cm)

export const tileSpans = (rooms: Room[], walls: Wall[], settings: Record<string, RoomSettings>) =>
  faceSpans(rooms, walls, (r) => settings[r.id]?.wallFinish === 'bathTile')

/** Geometría del revestimiento de una pared, con sus huecos, recortada a `maxHeight` (cm). */
export function buildTileGeometry(wall: Wall, openings: Opening[], spans: FaceSpan[], maxHeight?: number): BufferGeometry {
  const geo = new BufferGeometry()
  const H = Math.min(TILE_TOP, wall.height, maxHeight ?? Infinity)
  const h = wall.thickness / 2
  const pos: number[] = []
  const uv: number[] = []
  for (const sp of spans) {
    const z = sp.side * (h + THICK)
    const zw = sp.side * h
    const tex = (x: number, y: number) => [(sp.u0 + sp.k * x) / (FIELD_W * 2), y / TILE_TOP]
    const quad = (p: [number, number, number][]) => {
      const q = sp.side > 0 ? p : [p[1], p[0], p[3], p[2]]
      for (const i of [0, 1, 2, 0, 2, 3]) {
        pos.push(...q[i])
        uv.push(...tex(q[i][0], Math.min(q[i][1], TILE_TOP - 0.2)))
      }
    }
    const holes = openings
      .filter((o) => o.wallId === wall.id)
      .map((o) => ({ x0: Math.max(sp.s0, o.offset - o.width / 2), x1: Math.min(sp.s1, o.offset + o.width / 2), y0: Math.max(0, o.sill || 0), y1: (o.sill || 0) + o.height }))
      .filter((o) => o.x1 - o.x0 > 0.5 && o.y0 < H)
    const cuts = [...new Set([sp.s0, sp.s1, ...holes.flatMap((o) => [o.x0, o.x1])])].sort((p, q) => p - q)
    for (let i = 0; i + 1 < cuts.length; i++) {
      const x0 = cuts[i]
      const x1 = cuts[i + 1]
      if (x1 - x0 < 1e-3) continue
      const mid = (x0 + x1) / 2
      const col = (y0: number, y1: number) => {
        if (y1 - y0 < 1e-3) return
        quad([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]])
        if (y1 >= H - 1e-3) quad([[x0, H, z], [x1, H, z], [x1, H, zw], [x0, H, zw]]) // canto superior
      }
      let y = 0
      for (const o of holes.filter((o) => o.x0 < mid && o.x1 > mid).sort((p, q) => p.y0 - q.y0)) {
        col(y, Math.min(H, o.y0))
        y = Math.max(y, o.y1)
      }
      if (y < H) col(y, H)
    }
  }
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
  return geo
}

/* --------------------------------------------------------------- textura */
function rng(seed: number) {
  let s = seed >>> 0 || 1
  return () => {
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    return ((s >>> 0) % 100000) / 100000
  }
}

const PX = 10 // px por cm
const BRICKS = ['#cf9e7c', '#dcc3a0', '#e4dcc8', '#d8ae8a', '#dcd4bd', '#ece5d3']

/** 100 × 180 cm: azulejo beige a media junta y, arriba, cenefa de ladrillitos de mármol. */
function draw(ctx: CanvasRenderingContext2D, W: number, H: number) {
  const r = rng(41)
  ctx.fillStyle = '#f6eed9' // junta clara
  ctx.fillRect(0, 0, W, H)
  const cell = (x: number, y: number, w: number, h: number, base: string, veins: number, dark: string) => {
    ctx.save()
    ctx.beginPath()
    ctx.rect(x, y, w, h)
    ctx.clip()
    ctx.fillStyle = base
    ctx.fillRect(x, y, w, h)
    for (let i = 0; i < 9; i++) {
      const cx = x + r() * w
      const cy = y + r() * h
      const rad = Math.max(w, h) * (0.12 + r() * 0.3)
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad)
      // el final lleva el mismo tono con alfa 0: hacia negro transparente dejaría un cerco gris
      const tint = r() > 0.5 ? '255,252,242' : '176,154,116'
      g.addColorStop(0, `rgba(${tint},0.16)`)
      g.addColorStop(1, `rgba(${tint},0)`)
      ctx.fillStyle = g
      ctx.fillRect(x, y, w, h)
    }
    for (let i = 0; i < veins; i++) {
      ctx.strokeStyle = dark
      ctx.lineWidth = 0.6 + r() * 1.4
      ctx.beginPath()
      ctx.moveTo(x + r() * w, y)
      ctx.bezierCurveTo(x + r() * w, y + h * 0.3, x + r() * w, y + h * 0.7, x + r() * w, y + h)
      ctx.stroke()
    }
    ctx.restore()
  }
  const g = 3 // media junta en px
  for (let row = 0; row < ROWS; row++) {
    const y = H - (row + 1) * FIELD_H * PX
    const shift = row % 2 ? FIELD_W / 2 : 0
    for (let k = -1; k < 2; k++) {
      const x = (k * FIELD_W + shift) * PX
      const tones = ['#e6dcc6', '#e9e0cb', '#e3d9c2']
      // el azulejo que cruza el borde se dibuja dos veces con el mismo tono
      const tone = tones[(row * 2 + ((k + 2) % 2)) % tones.length]
      cell(x + g / 2, y + g / 2, FIELD_W * PX - g, FIELD_H * PX - g, tone, 1, 'rgba(150,128,92,0.10)')
    }
  }
  const bandH = H - ROWS * FIELD_H * PX
  const bh = bandH / 3
  const bw = W / 12
  for (let row = 0; row < 3; row++) {
    for (let k = 0; k < 12; k++) {
      const warm = (k + row) % 2 === 0
      const base = BRICKS[warm ? [0, 1, 3][Math.floor(r() * 3)] : [2, 4, 5][Math.floor(r() * 3)]]
      cell(k * bw + 0.7, row * bh + 0.7, bw - 1.4, bh - 1.4, base, 3, warm ? 'rgba(255,240,215,0.45)' : 'rgba(150,140,115,0.4)')
    }
  }
}

let tex: CanvasTexture | null | undefined

export function bathTileTexture(): CanvasTexture | null {
  if (tex !== undefined) return tex
  tex = null
  if (typeof document === 'undefined') return tex
  const canvas = document.createElement('canvas')
  canvas.width = FIELD_W * 2 * PX
  canvas.height = TILE_TOP * PX
  const ctx = canvas.getContext('2d')
  if (!ctx) return tex
  draw(ctx, canvas.width, canvas.height)
  tex = new CanvasTexture(canvas)
  tex.wrapS = RepeatWrapping
  tex.wrapT = ClampToEdgeWrapping
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 8
  return tex
}
