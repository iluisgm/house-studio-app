import type { ClosetDesign, ClosetFill, ClosetModule } from '../core/types'
import { ROD_DROP, materialColor, moduleMaterial, rodClearance, shadeHex, shelfCount, tubeAbove } from './logic'
import { Garments, Stack, hash } from './elevParts'

/* ------------------------------------------------------------------
 * Dibujo en la elevación de los materiales no-tablero (rejilla, tela, plástico).
 * Coordenadas SVG en cm (y hacia abajo). `top` = borde superior del módulo.
 * ------------------------------------------------------------------ */

/** Patrones SVG compartidos (rejilla, perforado, tejido). Van dentro de <defs>. */
export function MaterialDefs() {
  return (
    <>
      <pattern id="clo-mesh" width="2.4" height="2.4" patternUnits="userSpaceOnUse">
        <path d="M0 0 H2.4 M0 0 V2.4" stroke="rgba(23,35,61,0.42)" strokeWidth="0.2" fill="none" />
      </pattern>
      <pattern id="clo-dots" width="2.6" height="2.6" patternUnits="userSpaceOnUse">
        <circle cx="1.3" cy="1.3" r="0.34" fill="rgba(23,35,61,0.2)" />
      </pattern>
      <pattern id="clo-weave" width="1.4" height="1.4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <line x1="0" y1="0" x2="0" y2="1.4" stroke="rgba(23,35,61,0.14)" strokeWidth="0.3" />
      </pattern>
      <linearGradient id="clo-gloss" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#ffffff" stopOpacity="0.5" />
        <stop offset="0.35" stopColor="#ffffff" stopOpacity="0" />
        <stop offset="1" stopColor="#17233d" stopOpacity="0.08" />
      </linearGradient>
    </>
  )
}

const isDark = (hex: string) => {
  const mm = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!mm) return false
  const n = parseInt(mm[1], 16)
  return 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) < 90
}
/** Color de contorno que contrasta con el relleno. */
const edgeOf = (c: string) => (isDark(c) ? shadeHex(c, 0.4) : shadeHex(c, -0.4))

/* --------------------------------------------------------------- rejilla */

/** Repisa de rejilla vista de frente: tope, labio frontal que cuelga ~3 cm y dos escuadras. */
function WireDeck({ x, y, w, col, lip = 3, brackets = true }: { x: number; y: number; w: number; col: string; lip?: number; brackets?: boolean }) {
  const e = edgeOf(col)
  return (
    <g>
      {brackets && w >= 18 && (
        <g opacity={0.65}>
          {[x + 3.5, x + w - 3.5].map((bx) => (
            <rect key={bx} x={bx - 0.6} y={y + lip} width={1.2} height={7} fill={e} />
          ))}
        </g>
      )}
      <rect x={x} y={y} width={w} height={lip} fill={col} stroke={e} strokeWidth={0.22} />
      <line x1={x} x2={x + w} y1={y + 1} y2={y + 1} stroke={e} strokeWidth={0.18} />
      <line x1={x} x2={x + w} y1={y + 2} y2={y + 2} stroke={e} strokeWidth={0.14} opacity={0.7} />
      <rect x={x} y={y - 0.5} width={w} height={0.7} fill={shadeHex(col, isDark(col) ? 0.2 : -0.15)} stroke={e} strokeWidth={0.15} />
    </g>
  )
}

/** Canasta de malla de alambre. `open` = frente abierto (malla sólo sugerida). */
function WireBasket({ x, top, w, h, col, fill, seed, open }: { x: number; top: number; w: number; h: number; col: string; fill: ClosetFill | undefined; seed: number; open?: boolean }) {
  const e = edgeOf(col)
  return (
    <g>
      <rect x={x} y={top} width={w} height={h} fill={col} opacity={0.14} />
      {fill && fill !== 'none' && <Stack x={x + 1.2} y={top + h - 1.4} w={w - 2.4} h={h - 2} fill={fill} seed={seed} />}
      <rect x={x} y={top} width={w} height={h} fill="url(#clo-mesh)" opacity={open ? 0.3 : 0.7} pointerEvents="none" />
      <rect x={x} y={top} width={w} height={h} fill="none" stroke={e} strokeWidth={0.28} />
      <rect x={x} y={top} width={w} height={Math.min(1.2, h * 0.3)} fill={col} stroke={e} strokeWidth={0.2} />
      <rect x={x} y={top + h - 1} width={w} height={1} fill={col} stroke={e} strokeWidth={0.2} />
    </g>
  )
}

function WireGfx({ m, closet, H, col }: { m: ClosetModule; closet: ClosetDesign; H: number; col: string }) {
  const top = H - (m.y + m.height)
  const seed = hash(m.id)
  const e = edgeOf(col)
  switch (m.type) {
    case 'shelf':
      return (
        <g>
          <Stack x={m.x} y={top} w={m.width} h={Math.min(34, closet.height)} fill={m.fill ?? 'none'} seed={seed} />
          <WireDeck x={m.x} y={top} w={m.width} col={col} />
        </g>
      )
    case 'rod': {
      const tubeY = top + ROD_DROP
      const clr = rodClearance(closet, m)
      return (
        <g>
          <rect x={m.x} y={top} width={m.width} height={m.height} fill={col} opacity={0.05} stroke="#1f7cf2" strokeWidth={0.2} strokeDasharray="1.2 1.2" />
          <Garments m={m} H={H} clearance={clr} />
          <WireDeck x={m.x} y={top} w={m.width} col={col} lip={2.4} brackets={false} />
          <rect x={m.x} y={tubeY - 1.25} width={m.width} height={2.5} rx={1.2} fill={isDark(col) ? '#55555c' : '#e4e7ec'} stroke={e} strokeWidth={0.25} />
        </g>
      )
    }
    case 'divider': {
      const cx = m.x + m.width / 2
      return (
        <g>
          <rect x={cx - 1.25 + 0.5} y={top} width={2.5} height={m.height} rx={1.2} fill={shadeHex(col, isDark(col) ? 0.12 : -0.12)} stroke={e} strokeWidth={0.2} />
          <rect x={cx - 1.25} y={top} width={2.5} height={m.height} rx={1.2} fill={col} stroke={e} strokeWidth={0.25} />
          <line x1={cx - 0.45} x2={cx - 0.45} y1={top + 1.5} y2={top + m.height - 1.5} stroke="#ffffff" strokeWidth={0.4} opacity={isDark(col) ? 0.25 : 0.7} />
        </g>
      )
    }
    case 'shoeRack': {
      const n = shelfCount(m)
      const lvl = m.height / n
      return (
        <g>
          {[m.x + 0.2, m.x + m.width - 1].map((px) => (
            <rect key={px} x={px} y={top} width={0.8} height={m.height} fill={col} stroke={e} strokeWidth={0.15} />
          ))}
          {Array.from({ length: n }, (_, i) => {
            const base = top + m.height - i * lvl
            return (
              <g key={i}>
                {m.fill && m.fill !== 'none' && <Stack x={m.x + 1} y={base - 1.5} w={m.width - 2} h={lvl - 2.5} fill={m.fill} seed={seed + i} />}
                <WireDeck x={m.x} y={base - 2.4} w={m.width} col={col} lip={2.4} brackets={false} />
              </g>
            )
          })}
        </g>
      )
    }
    case 'basket':
      return <WireBasket x={m.x} top={top} w={m.width} h={m.height} col={col} fill={m.fill} seed={seed} />
    case 'cubby': {
      const rows = shelfCount(m)
      const cols = Math.max(1, Math.round(m.columns ?? 3))
      const cw = m.width / cols
      const ch = m.height / rows
      return (
        <g>
          {Array.from({ length: rows * cols }, (_, k) => {
            const r = Math.floor(k / cols)
            const c = k % cols
            return <WireBasket key={k} x={m.x + c * cw + 0.2} top={top + m.height - (r + 1) * ch + 0.2} w={cw - 0.4} h={ch - 0.4} col={col} fill={m.fill} seed={seed + k} open />
          })}
        </g>
      )
    }
    case 'drawers': {
      const n = shelfCount(m)
      const gap = 0.6
      const fh = (m.height - gap * (n + 1)) / n
      return (
        <g>
          {[m.x, m.x + m.width - 1.2].map((px) => (
            <rect key={px} x={px} y={top} width={1.2} height={m.height} fill={col} stroke={e} strokeWidth={0.2} />
          ))}
          {Array.from({ length: n }, (_, i) => {
            const yy = top + m.height - gap - (i + 1) * fh - i * gap
            return (
              <g key={i}>
                <WireBasket x={m.x + 1.2} top={yy} w={m.width - 2.4} h={fh} col={col} fill={m.fill} seed={seed + i} />
                <rect x={m.x + m.width / 2 - Math.min(7, m.width * 0.14)} y={yy + Math.min(2.2, fh * 0.2)} width={Math.min(14, m.width * 0.28)} height={0.9} rx={0.45} fill={e} />
              </g>
            )
          })}
        </g>
      )
    }
  }
}

/* ------------------------------------------------------------------ tela */

function FabricCell({ x, top, w, h, col, fill, seed }: { x: number; top: number; w: number; h: number; col: string; fill: ClosetFill | undefined; seed: number }) {
  const e = shadeHex(col, -0.3)
  return (
    <g>
      <rect x={x} y={top} width={w} height={h} rx={1.2} fill={col} stroke={e} strokeWidth={0.25} />
      <rect x={x + 1.4} y={top + 1.6} width={Math.max(1, w - 2.8)} height={Math.max(1, h - 2.6)} rx={0.8} fill={shadeHex(col, -0.22)} opacity={0.55} />
      {fill && fill !== 'none' && <Stack x={x + 2} y={top + h - 1.6} w={w - 4} h={h - 3} fill={fill} seed={seed} />}
      <rect x={x} y={top + h - 2.4} width={w} height={2.4} rx={1} fill={col} stroke={e} strokeWidth={0.2} />
      <rect x={x + 0.8} y={top + 0.8} width={Math.max(1, w - 1.6)} height={Math.max(1, h - 1.6)} rx={1} fill="none" stroke={e} strokeWidth={0.18} strokeDasharray="0.9 0.6" />
    </g>
  )
}

function FabricGfx({ m, closet, H, col }: { m: ClosetModule; closet: ClosetDesign; H: number; col: string }) {
  const top = H - (m.y + m.height)
  const seed = hash(m.id)
  const e = shadeHex(col, -0.3)
  const tube = tubeAbove(closet, m)
  const strapTop = tube ? H - tube.y : top - 6
  const strapXs = m.width > 16 ? [m.x + Math.min(6, m.width * 0.18), m.x + m.width - Math.min(6, m.width * 0.18)] : [m.x + m.width / 2]
  const straps = (
    <g>
      {strapXs.map((sx) => (
        <g key={sx}>
          <rect x={sx - 0.8} y={strapTop} width={1.6} height={Math.max(0, top - strapTop + 1)} fill={shadeHex(col, -0.12)} stroke={e} strokeWidth={0.18} />
          <circle cx={sx} cy={strapTop} r={1.3} fill="none" stroke={tube ? '#6b7690' : e} strokeWidth={0.4} />
        </g>
      ))}
    </g>
  )
  if (m.type === 'shelf') {
    const th = Math.max(m.height, 2.4)
    return (
      <g>
        {straps}
        <Stack x={m.x} y={top} w={m.width} h={Math.min(34, closet.height)} fill={m.fill ?? 'none'} seed={seed} />
        <rect x={m.x} y={top} width={m.width} height={th} rx={0.8} fill={col} stroke={e} strokeWidth={0.25} />
        <rect x={m.x + 0.6} y={top + 0.6} width={Math.max(1, m.width - 1.2)} height={Math.max(0.6, th - 1.2)} fill="none" stroke={e} strokeWidth={0.15} strokeDasharray="0.9 0.6" />
      </g>
    )
  }
  if (m.type === 'basket') {
    return (
      <g>
        {straps}
        <FabricCell x={m.x} top={top} w={m.width} h={m.height} col={col} fill={m.fill} seed={seed} />
      </g>
    )
  }
  const rows = shelfCount(m)
  const cols = Math.max(1, Math.round(m.columns ?? 3))
  const cw = m.width / cols
  const ch = m.height / rows
  return (
    <g>
      {straps}
      {Array.from({ length: rows * cols }, (_, k) => {
        const r = Math.floor(k / cols)
        const c = k % cols
        return <FabricCell key={k} x={m.x + c * cw + 0.25} top={top + m.height - (r + 1) * ch + 0.25} w={cw - 0.5} h={ch - 0.5} col={col} fill={m.fill} seed={seed + k} />
      })}
    </g>
  )
}

/* --------------------------------------------------------------- plástico */

function PlasticBin({ x, top, w, h, col, fill, seed }: { x: number; top: number; w: number; h: number; col: string; fill: ClosetFill | undefined; seed: number }) {
  const e = edgeOf(col)
  const wallTop = top + h * 0.48
  return (
    <g>
      <rect x={x} y={top} width={w} height={h} rx={1.4} fill={col} stroke={e} strokeWidth={0.25} />
      {/* interior visible por el frente abierto */}
      <rect x={x + 1.3} y={top + 1.3} width={Math.max(1, w - 2.6)} height={Math.max(1, wallTop - top - 1.3)} rx={0.8} fill={shadeHex(col, isDark(col) ? 0.12 : -0.2)} opacity={0.65} />
      {fill && fill !== 'none' && <Stack x={x + 2} y={wallTop + 0.6} w={w - 4} h={Math.max(4, wallTop - top - 1)} fill={fill} seed={seed} />}
      {/* pared frontal baja + perforado */}
      <rect x={x} y={wallTop} width={w} height={top + h - wallTop} rx={1.2} fill={col} stroke={e} strokeWidth={0.22} />
      <rect x={x + 0.6} y={wallTop + 0.4} width={Math.max(1, w - 1.2)} height={Math.max(0.5, top + h - wallTop - 0.8)} fill="url(#clo-dots)" pointerEvents="none" />
      <rect x={x + w / 2 - Math.min(5, w * 0.18)} y={wallTop + 1.2} width={Math.min(10, w * 0.36)} height={1.5} rx={0.75} fill={e} opacity={0.45} />
      <rect x={x} y={top} width={w} height={h} rx={1.4} fill="url(#clo-gloss)" pointerEvents="none" />
    </g>
  )
}

function PlasticGfx({ m, H, col }: { m: ClosetModule; H: number; col: string }) {
  const top = H - (m.y + m.height)
  const seed = hash(m.id)
  if (m.type === 'basket') return <PlasticBin x={m.x} top={top} w={m.width} h={m.height} col={col} fill={m.fill} seed={seed} />
  const rows = shelfCount(m)
  const cols = m.type === 'cubby' ? Math.max(1, Math.round(m.columns ?? 3)) : 1
  const cw = m.width / cols
  const ch = m.height / rows
  return (
    <g>
      {Array.from({ length: rows * cols }, (_, k) => {
        const r = Math.floor(k / cols)
        const c = k % cols
        return <PlasticBin key={k} x={m.x + c * cw + 0.2} top={top + m.height - (r + 1) * ch + 0.2} w={cw - 0.4} h={ch - 0.4} col={col} fill={m.fill} seed={seed + k} />
      })}
    </g>
  )
}

/* ------------------------------------------------------------------ API */

/** ¿Tiene MaterialGfx un dibujo propio para este módulo? Si no, se dibuja como tablero (+ MaterialTexture). */
export function hasMaterialGfx(m: ClosetModule): boolean {
  const mat = moduleMaterial(m)
  if (mat === 'wire') return true
  if (mat === 'fabric') return m.type === 'cubby' || m.type === 'basket' || m.type === 'shelf'
  if (mat === 'plastic') return m.type === 'drawers' || m.type === 'cubby' || m.type === 'basket'
  return false
}

/** Dibujo propio del material (rejilla, tela, plástico). Usar sólo si `hasMaterialGfx(m)`. */
export function MaterialGfx({ m, closet, H }: { m: ClosetModule; closet: ClosetDesign; H: number }) {
  const mat = moduleMaterial(m)
  const col = materialColor(m, closet.boardColor)
  if (mat === 'wire') return <WireGfx m={m} closet={closet} H={H} col={col} />
  if (mat === 'fabric') return <FabricGfx m={m} closet={closet} H={H} col={col} />
  return <PlasticGfx m={m} H={H} col={col} />
}

/** Textura superpuesta para tela (tejido) o plástico (brillo) cuando se dibuja como tablero. */
export function MaterialTexture({ m, H }: { m: ClosetModule; H: number }) {
  const mat = moduleMaterial(m)
  if (m.type === 'rod' || (mat !== 'fabric' && mat !== 'plastic')) return null
  const top = H - (m.y + m.height)
  return <rect x={m.x} y={top} width={Math.max(m.width, 1)} height={Math.max(m.height, 1)} fill={mat === 'fabric' ? 'url(#clo-weave)' : 'url(#clo-gloss)'} pointerEvents="none" />
}
