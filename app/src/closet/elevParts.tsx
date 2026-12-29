import type { ClosetFill, ClosetModule } from '../core/types'
import { ROD_DROP } from './logic'

export const PALETTE = ['#f2f4f8', '#9ec5f5', '#f5b7b1', '#a9dfbf', '#f9e79f', '#d7bde2', '#34495e', '#e59866', '#85c1e9', '#cfd8dc']
export const SHOE_COLORS = ['#2f3542', '#c0392b', '#f5f5f0', '#8e6b4a', '#e8b4c8', '#3b6ea8', '#d9a441']
export const BOX_COLORS = ['#e6c9a0', '#d3b58a', '#cdd6e4', '#f0d9e0', '#c8dccb']

export const hash = (s: string) => {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}
export const rnd = (seed: number, i: number) => {
  const x = Math.sin(seed * 0.001 + i * 12.9898) * 43758.5453
  return x - Math.floor(x)
}

export function Garments({ m, H, clearance }: { m: ClosetModule; H: number; clearance: number }) {
  const fill = m.fill ?? 'shirts'
  if (fill === 'none') return null
  const seed = hash(m.id)
  const tubeY = H - (m.y + m.height - ROD_DROP)
  const n = Math.floor((m.width - 2) / 2.5)
  const len = fill === 'long' ? 125 : fill === 'pants' ? 58 : 68
  const maxLen = Math.max(10, clearance - 4)
  const L = Math.min(len, maxLen)
  const out = []
  for (let i = 0; i < n; i++) {
    const r = rnd(seed, i)
    const x = m.x + 1.5 + i * 2.5 + 0.2
    const lenI = L * (0.92 + rnd(seed, i + 500) * 0.08)
    const col = fill === 'pants' ? PALETTE[6 + (i % 3 === 0 ? 0 : i % 3 === 1 ? 2 : 4)] ?? '#34495e' : PALETTE[Math.floor(r * PALETTE.length)]
    out.push(
      <g key={i}>
        <line x1={x + 0.9} x2={x + 0.9} y1={tubeY - 1.4} y2={tubeY + 2} stroke="#8592ad" strokeWidth={0.25} />
        <rect x={x} y={tubeY + 1.6} width={1.9} height={lenI} rx={0.6} fill={col} stroke="rgba(23,35,61,0.35)" strokeWidth={0.18} />
      </g>,
    )
  }
  return <g pointerEvents="none">{out}</g>
}

export function Stack({ x, y, w, h, fill, seed, rows }: { x: number; y: number; w: number; h: number; fill: ClosetFill; seed: number; rows?: number }) {
  // contenido sobre una superficie: (x, y) = esquina inferior-izquierda en cm del dominio; devuelve nada si no cabe
  if (fill === 'none' || w < 6 || h < 5) return null
  const els = []
  const H = 0 // se calcula en el padre: aquí y ya viene en coordenadas SVG (base de apoyo)
  void H
  if (fill === 'folded' || fill === 'shirts' || fill === 'long' || fill === 'pants') {
    const piles = Math.max(1, Math.floor(w / 28))
    const pw = w / piles
    for (let p = 0; p < piles; p++) {
      const layers = 2 + Math.floor(rnd(seed, p) * Math.min(5, h / 4))
      let yy = y
      for (let l = 0; l < layers; l++) {
        const lh = Math.min(3.6, h / layers)
        yy -= lh
        els.push(<rect key={`${p}-${l}`} x={x + p * pw + 1.5} y={yy} width={pw - 3} height={lh - 0.2} rx={0.7} fill={PALETTE[Math.floor(rnd(seed, p * 9 + l) * PALETTE.length)]} stroke="rgba(23,35,61,0.3)" strokeWidth={0.15} />)
      }
    }
  } else if (fill === 'shoes') {
    const pairs = Math.max(1, Math.floor(w / 22))
    const sh = Math.min(10, h - 1.5)
    for (let p = 0; p < pairs; p++) {
      const cx = x + (p + 0.5) * (w / pairs)
      const col = SHOE_COLORS[Math.floor(rnd(seed, p + 40) * SHOE_COLORS.length)]
      els.push(
        <g key={p}>
          <path d={`M${cx - 9} ${y} h18 v${-sh * 0.45} q-3 ${-sh * 0.6} -8 ${-sh * 0.5} q-3 ${sh * 0.2} -10 ${sh * 0.15} z`} fill={col} stroke="rgba(23,35,61,0.4)" strokeWidth={0.2} />
          <rect x={cx - 9} y={y - 0.8} width={18} height={0.8} fill="#17233d" opacity={0.55} />
        </g>,
      )
    }
  } else if (fill === 'boxes') {
    const n = Math.max(1, Math.floor(w / 30))
    for (let p = 0; p < n; p++) {
      const bh = Math.min(h - 1, 12 + rnd(seed, p) * 10)
      els.push(<rect key={p} x={x + p * (w / n) + 1.5} y={y - bh} width={w / n - 3} height={bh} rx={0.8} fill={BOX_COLORS[p % BOX_COLORS.length]} stroke="rgba(23,35,61,0.35)" strokeWidth={0.2} />)
    }
  } else if (fill === 'bags') {
    const n = Math.max(1, Math.floor(w / 26))
    for (let p = 0; p < n; p++) {
      const bh = Math.min(h - 1, 14 + rnd(seed, p) * 8)
      const bx = x + p * (w / n) + 2
      const bw = w / n - 4
      els.push(
        <g key={p}>
          <path d={`M${bx + bw * 0.3} ${y - bh} q${bw * 0.2} ${-5} ${bw * 0.4} 0`} fill="none" stroke="#17233d" strokeWidth={0.5} />
          <rect x={bx} y={y - bh} width={bw} height={bh} rx={2} fill={PALETTE[Math.floor(rnd(seed, p + 7) * PALETTE.length)]} stroke="rgba(23,35,61,0.4)" strokeWidth={0.2} />
        </g>,
      )
    }
  } else if (fill === 'suitcases') {
    const n = Math.max(1, Math.floor(w / 42))
    for (let p = 0; p < n; p++) {
      const bh = Math.min(h - 1, 45 + rnd(seed, p) * 15)
      const bw = Math.min(36, w / n - 4)
      const bx = x + p * (w / n) + (w / n - bw) / 2
      els.push(<rect key={p} x={bx} y={y - bh} width={bw} height={bh} rx={3} fill={['#2f6fbf', '#c0392b', '#2f3542', '#e0a030'][p % 4]} stroke="rgba(23,35,61,0.45)" strokeWidth={0.25} />)
    }
  }
  void rows
  return <g pointerEvents="none">{els}</g>
}
