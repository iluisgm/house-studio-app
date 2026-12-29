import type { ReactNode } from 'react'
import { RoundedBox } from '@react-three/drei'
import * as THREE from 'three'
import type { ClosetFill, ClosetModule } from '../core/types'
import { glassMaterial } from '../look/glass'
import { applySurface } from '../look/surfaceMaterial'
import type { SurfaceId } from '../look/surfaces'
import { isWoodColor } from '../models/kit'
import { roundedBox } from '../models/shapes'
import { garmentGeometry, shoeGeometry } from './clothes'
import { ROD_DROP } from './logic'

export const UNIT = new THREE.BoxGeometry(1, 1, 1)
export const matCache = new Map<string, THREE.MeshStandardMaterial>()
/** Superficie según lo que es la pieza: tela, pared, metal, tablero con veta o melamina. */
const guess = (color: string, rough: number, metal: number): SurfaceId => (rough > 0.9 ? 'cotton' : metal > 0.3 ? 'lacquer' : isWoodColor(color) ? 'wood' : 'lacquer')
export function getMat(color: string, rough = 0.78, metal = 0, opacity = 1, surf?: SurfaceId, grain: 0 | 1 | 2 = 1) {
  const id = surf ?? guess(color, rough, metal)
  const axis = id === 'wood' ? grain : 1
  const key = `${color}|${rough}|${metal}|${opacity}|${id}|${axis}`
  let m = matCache.get(key)
  if (!m) {
    m = opacity < 1 ? glassMaterial({ color, opacity: opacity * 0.2, roughness: rough }, 0.7) : new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal })
    if (opacity >= 1) applySurface(m, id, id === 'wood' ? { grain: axis, warm: 0.6, tint: 0.9 } : id === 'plaster' ? { tint: 0.5, macro: 0.012 } : { macro: 0.04 })
    matCache.set(key, m)
  }
  return m
}

export const PALETTE = ['#f3f2ee', '#86a9d0', '#d89d92', '#93b59c', '#dcc57c', '#ad97bb', '#34465c', '#c48a63', '#6596b6', '#c5ccd0']
export const SHOE_COLORS = ['#2f3542', '#c0392b', '#f5f5f0', '#8e6b4a', '#e8b4c8', '#3b6ea8', '#d9a441']
export const CASE_COLORS = ['#2f6fbf', '#c0392b', '#2f3542', '#e0a030', '#2e9e83']
export const hash = (s: string) => {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}
export const rnd = (seed: number, i: number) => {
  const x = Math.sin(seed * 0.001 + i * 12.9898) * 43758.5453
  return x - Math.floor(x)
}

export interface BoxProps {
  x: number
  y: number
  z: number
  w: number
  h: number
  d: number
  color: string
  rough?: number
  metal?: number
  opacity?: number
  cast?: boolean
  recv?: boolean
  surf?: SurfaceId
  /** Radio de los cantos (cm). */
  r?: number
}
/** Caja por esquina mínima (x,y,z) y tamaño (w,h,d), en cm. */
export function Box({ x, y, z, w, h, d, color, rough, metal, opacity, cast = true, recv = true, surf, r }: BoxProps) {
  const thin = Math.min(w, h, d)
  const rad = Math.min(r ?? Math.min(0.35, thin * 0.16), thin / 2 - 0.05)
  const grain = h >= w && h >= d ? 1 : w >= d ? 0 : 2
  return (
    <mesh
      geometry={rad > 0.08 ? roundedBox(w, h, d, rad) : UNIT}
      dispose={null}
      position={[x + w / 2, y + h / 2, z + d / 2]}
      scale={rad > 0.08 ? 1 : [w, h, d]}
      castShadow={cast}
      receiveShadow={recv}
      material={getMat(color, rough, metal, opacity, surf, grain)}
    />
  )
}

/* --------------------------------------------------------- contenidos */

export function Contents({ fill, x, y, z, w, d, maxH, seed }: { fill: ClosetFill; x: number; y: number; z: number; w: number; d: number; maxH: number; seed: number }) {
  if (fill === 'none' || w < 5 || d < 8 || maxH < 3) return null
  const els: ReactNode[] = []
  if (fill === 'folded' || fill === 'shirts' || fill === 'long' || fill === 'pants') {
    const piles = Math.max(1, Math.floor(w / 28))
    const rows = Math.max(1, Math.floor(d / 34))
    const pw = w / piles
    const pd = Math.min(32, d / rows - 2)
    for (let r = 0; r < rows; r++)
      for (let p = 0; p < piles; p++) {
        const k = r * 17 + p
        const layers = Math.min(Math.floor(maxH / 3.6), 2 + Math.floor(rnd(seed, k) * 5))
        for (let l = 0; l < layers; l++) {
          // cada prenda, un poco más corrida o estrecha que la de abajo
          const slim = rnd(seed, k * 23 + l) * 1.6
          const side = (rnd(seed, k * 29 + l) - 0.5) * slim
          els.push(<Box key={`${k}-${l}`} x={x + p * pw + 1.5 + slim / 2 + side} y={y + l * 3.55} z={z + 1 + r * (d / rows)} w={pw - 3 - slim} h={3.6} d={pd - slim * 0.6} r={1.55} color={PALETTE[Math.floor(rnd(seed, k * 9 + l) * PALETTE.length)]} rough={0.95} />)
        }
      }
  } else if (fill === 'shoes') {
    const pairs = Math.max(1, Math.floor(w / 22))
    const rows = Math.max(1, Math.floor(d / 30))
    for (let r = 0; r < rows; r++)
      for (let p = 0; p < pairs; p++) {
        const cx = x + (p + 0.5) * (w / pairs)
        const k = r * 31 + p
        const col = SHOE_COLORS[Math.floor(rnd(seed, k + 40) * SHOE_COLORS.length)]
        const sh = Math.min(10, maxH - 0.5)
        for (const dx of [-5, 5]) {
          const len = Math.min(27, d / rows - 3)
          const zc = z + 2 + r * (d / rows) + len / 2
          els.push(<mesh key={`${k}-${dx}`} geometry={shoeGeometry(7.6, sh, len)} dispose={null} material={getMat(col, 0.5, 0, 1, 'leather')} position={[cx + dx, y + 0.9, zc]} castShadow receiveShadow />)
          els.push(<Box key={`s${k}-${dx}`} x={cx + dx - 3.7} y={y} z={zc - len / 2} w={7.4} h={1.5} d={len} r={0.7} color={k % 3 ? '#17233d' : '#f1efe9'} rough={0.8} surf="lacquer" />)
        }
      }
  } else if (fill === 'boxes') {
    const n = Math.max(1, Math.floor(w / 30))
    const rows = Math.max(1, Math.floor(d / 38))
    for (let r = 0; r < rows; r++)
      for (let p = 0; p < n; p++) {
        const k = r * 13 + p
        const bh = Math.min(maxH - 0.5, 12 + rnd(seed, k) * 12)
        const bx = { x: x + p * (w / n) + 1.5, z: z + 1 + r * (d / rows), w: w / n - 3, d: Math.min(34, d / rows - 2), color: ['#e6c9a0', '#d3b58a', '#cdd6e4', '#f0d9e0'][k % 4], rough: 0.85, surf: 'plaster' as const }
        const lid = Math.min(4, bh * 0.3)
        els.push(<Box key={k} {...bx} x={bx.x + 0.35} w={bx.w - 0.7} d={bx.d - 0.35} y={y} h={bh - 0.4} />)
        els.push(<Box key={`t${k}`} {...bx} y={y + bh - lid} h={lid} r={0.5} />)
      }
  } else if (fill === 'bags') {
    const n = Math.max(1, Math.floor(w / 28))
    for (let p = 0; p < n; p++) {
      const bh = Math.min(maxH - 0.5, 16 + rnd(seed, p) * 8)
      els.push(
        <RoundedBox key={p} args={[w / n - 5, bh, Math.min(16, d - 4)]} radius={2} smoothness={2} position={[x + (p + 0.5) * (w / n), y + bh / 2, z + d / 2]} castShadow receiveShadow>
          <primitive object={getMat(PALETTE[Math.floor(rnd(seed, p + 7) * PALETTE.length)], 0.5, 0, 1, 'leather')} attach="material" dispose={null} />
        </RoundedBox>,
      )
    }
  } else if (fill === 'suitcases') {
    const rows = Math.max(1, Math.floor(d / 27))
    const n = Math.max(1, Math.floor(w / 42))
    for (let r = 0; r < rows; r++)
      for (let p = 0; p < n; p++) {
        const k = r * 11 + p
        const bh = Math.min(maxH - 1, 42 + rnd(seed, k) * 14)
        els.push(<Suitcase key={k} at={[x + (p + 0.5) * (w / n), y, z + (r + 0.5) * (d / rows)]} w={Math.min(36, w / n - 4)} h={bh} d={Math.min(23, d / rows - 3)} color={CASE_COLORS[(k + Math.floor(seed)) % CASE_COLORS.length]} />)
      }
  }
  return <group>{els}</group>
}

/** Maleta rígida: carcasa con canales, asa y ruedas. */
function Suitcase({ at, w, h, d, color }: { at: [number, number, number]; w: number; h: number; d: number; color: string }) {
  const shell = Math.max(4, h - 5.5)
  const ribs = Math.max(3, Math.round(w / 5.5))
  const body = { h: shell - 6, color, rough: 0.36, r: 0.6 }
  return (
    <group position={at}>
      <Box x={-w / 2} y={3} z={-d / 2 + 0.6} w={w} h={shell} d={d - 1.2} color={color} rough={0.36} r={3} />
      {Array.from({ length: ribs }, (_, i) => {
        const rw = (w - 6) / ribs
        return <Box key={i} {...body} x={-w / 2 + 3 + i * rw + 0.5} y={6} z={-d / 2} w={rw - 1} d={d} cast={false} />
      })}
      <Box x={-6} y={shell + 3.6} z={-1.1} w={12} h={1.7} d={2.2} r={0.8} color="#23262b" rough={0.5} surf="lacquer" />
      {[-5.5, 4].map((x) => (
        <Box key={x} x={x} y={shell + 2.4} z={-0.9} w={1.5} h={2.2} d={1.8} color="#23262b" rough={0.5} surf="lacquer" />
      ))}
      {[-1, 1].map((sx) => [-1, 1].map((sz) => (
        <mesh key={`${sx}${sz}`} position={[sx * (w / 2 - 4), 1.7, sz * (d / 2 - 4)]} rotation={[0, 0, Math.PI / 2]} material={getMat('#23262b', 0.6, 0, 1, 'lacquer')} dispose={null} castShadow>
          <cylinderGeometry args={[1.7, 1.7, 2.2, 18]} />
        </mesh>
      )))}
    </group>
  )
}

/** Z (profundidad) del tubo y las prendas: centrado en tablero; pegado al frente bajo el labio en rejilla. */
export function rodZ(m: ClosetModule, D: number): number {
  if (m.material !== 'wire') return D / 2
  const fill = m.fill ?? 'shirts'
  const gd = Math.min(fill === 'long' ? 46 : fill === 'pants' ? 32 : 42, D - 6)
  return Math.max(gd / 2 + 1, D - gd / 2 - 3)
}

/** Gancho de la percha: arco sobre el tubo y cuello hasta la prenda. Origen = centro del tubo. */
const HOOK = (() => {
  const path = new THREE.CurvePath<THREE.Vector3>()
  const pts: THREE.Vector3[] = []
  for (let i = 0; i <= 10; i++) {
    const a = -0.35 + (i / 10) * (Math.PI + 0.35)
    pts.push(new THREE.Vector3(0, Math.sin(a) * 1.7, Math.cos(a) * 1.7))
  }
  pts.push(new THREE.Vector3(0, -1.6, -1.2), new THREE.Vector3(0, -2.8, 0), new THREE.Vector3(0, -4.8, 0))
  path.add(new THREE.CatmullRomCurve3(pts))
  return new THREE.TubeGeometry(path as unknown as THREE.Curve<THREE.Vector3>, 30, 0.16, 6)
})()

export function RodGarments({ m, D, clr }: { m: ClosetModule; D: number; clr: number }) {
  const fill = m.fill ?? 'shirts'
  if (fill === 'none' || fill === 'folded' || fill === 'shoes' || fill === 'boxes' || fill === 'suitcases' || fill === 'bags') return null
  const seed = hash(m.id)
  const tubeY = m.y + m.height - ROD_DROP
  const n = Math.floor((m.width - 2) / 2.5)
  const L = Math.min(fill === 'long' ? 125 : fill === 'pants' ? 58 : 68, Math.max(10, clr - 4))
  const gd = Math.min(fill === 'long' ? 46 : fill === 'pants' ? 32 : 42, D - 6)
  const zc = rodZ(m, D)
  const els: ReactNode[] = []
  for (let i = 0; i < n; i++) {
    const gx = m.x + 1.5 + i * 2.5
    const li = L * (0.93 + rnd(seed, i + 500) * 0.07)
    const col = fill === 'pants' ? ['#34495e', '#2c3e50', '#7f8c8d', '#1f2a44'][i % 4] : PALETTE[Math.floor(rnd(seed, i) * PALETTE.length)]
    const v = Math.floor(rnd(seed, i + 900) * 4)
    const kind = fill === 'pants' ? 'pants' : fill === 'long' ? 'long' : 'shirt'
    const cx = gx + 0.95
    const turn = (rnd(seed, i + 300) - 0.5) * 0.05
    els.push(<mesh key={i} geometry={garmentGeometry(kind, gd, li - 3, 2.1, v)} dispose={null} material={getMat(col, 0.95)} position={[cx, tubeY - 4.4, zc]} rotation={[0, turn, 0]} castShadow receiveShadow />)
    // percha: gancho sobre el tubo y brazos que asoman por el cuello
    els.push(<mesh key={`h${i}`} geometry={HOOK} dispose={null} material={getMat('#b8c0cc', 0.3, 0.8)} position={[cx, tubeY, zc]} />)
  }
  return <group>{els}</group>
}

