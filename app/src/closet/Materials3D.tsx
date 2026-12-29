import { useLayoutEffect, useMemo, useRef } from 'react'
import type { ReactNode } from 'react'
import * as THREE from 'three'
import type { ClosetFill, ClosetModule } from '../core/types'
import { Box, Contents, RodGarments, UNIT, getMat, hash, rodZ } from './model3dParts'
import { ROD_DROP, shadeHex, shelfCount } from './logic'

/* ------------------------------------------------------------------
 * Módulos 3D en rejilla / tela / plástico. Geometría en cm (dentro de <SceneCm>).
 * Rendimiento: las rejillas se arman como UNA malla instanciada por pieza
 * (varillas = instancias de una caja unitaria), nunca cientos de meshes sueltos.
 * ------------------------------------------------------------------ */

/** Caja por esquina mínima: [x, y, z, ancho, alto, fondo]. */
type B = [number, number, number, number, number, number]

/** Una sola malla instanciada con todas las cajas dadas. */
function InstBoxes({ boxes, color, rough = 0.4, metal = 0.3 }: { boxes: B[]; color: string; rough?: number; metal?: number }) {
  const ref = useRef<THREE.InstancedMesh>(null)
  const material = getMat(color, rough, metal)
  useLayoutEffect(() => {
    const im = ref.current
    if (!im) return
    const o = new THREE.Object3D()
    boxes.forEach((b, i) => {
      o.position.set(b[0] + b[3] / 2, b[1] + b[4] / 2, b[2] + b[5] / 2)
      o.scale.set(b[3], b[4], b[5])
      o.updateMatrix()
      im.setMatrixAt(i, o.matrix)
    })
    im.instanceMatrix.needsUpdate = true
    im.computeBoundingSphere()
  }, [boxes])
  if (!boxes.length) return null
  return <instancedMesh key={boxes.length} ref={ref} args={[UNIT, material, boxes.length]} castShadow receiveShadow dispose={null} />
}

/* --------------------------------------------------------- rejilla */

const WIRE = 0.3

/** Repisa de rejilla: largueros, varillas cada 2.5 cm, alambres transversales, labio frontal y escuadras. y0 = cara inferior. */
function deckBoxes(x: number, y0: number, w: number, d: number, lip = 3): B[] {
  const out: B[] = []
  const t = 0.5
  out.push([x, y0, 0, t, t, d], [x + w - t, y0, 0, t, t, d]) // largueros laterales
  out.push([x, y0, 0, w, t, t], [x, y0, d - t, w, t, t]) // trasero y frontal
  const nBars = Math.max(2, Math.floor((w - 1) / 2.5))
  for (let i = 0; i <= nBars; i++) out.push([x + 0.5 + (i * (w - 1 - WIRE)) / nBars, y0 + t - 0.05, t, WIRE, WIRE, d - 2 * t]) // varillas de frente a fondo
  const nCross = Math.max(2, Math.round(d / 14))
  for (let i = 0; i < nCross; i++) out.push([x, y0 - 0.15, 1 + (i * (d - 2.5)) / (nCross - 1), w, WIRE, WIRE]) // transversales (debajo)
  // labio frontal doblado hacia abajo
  out.push([x, y0 - lip + t, d - 0.4, t, lip, 0.4], [x + w - t, y0 - lip + t, d - 0.4, t, lip, 0.4])
  for (let k = 0; k < 3; k++) out.push([x, y0 - lip + t + k * (lip / 3), d - 0.4, w, WIRE, 0.4])
  // escuadras a la pared
  if (w >= 18)
    for (const bx of [x + 3, x + w - 3]) out.push([bx - 1, y0 - 8, 0, 2, 9, 0.4], [bx - 0.2, y0 - 0.5, 0, 0.4, 0.4, d * 0.85])
  return out
}

/** Canasta de alambre (con o sin frente cerrado). Mallas verticales cada ~3.5 cm. */
function cageBoxes(x: number, y: number, z: number, w: number, h: number, d: number, openFront: boolean): B[] {
  const out: B[] = []
  const nb = Math.max(2, Math.floor(w / 3))
  for (let i = 0; i <= nb; i++) out.push([x + (i * (w - WIRE)) / nb, y, z, WIRE, WIRE, d]) // fondo
  for (let i = 0; i < 3; i++) out.push([x, y, z + (i * (d - WIRE)) / 2, w, WIRE, WIRE])
  const rim = 0.45
  out.push([x, y + h - rim, z, rim, rim, d], [x + w - rim, y + h - rim, z, rim, rim, d], [x, y + h - rim, z, w, rim, rim])
  if (!openFront) out.push([x, y + h - rim, z + d - rim, w, rim, rim])
  else out.push([x, y + h * 0.55, z + d - WIRE, w, WIRE, WIRE])
  const nz = Math.max(2, Math.floor(d / 3.5))
  for (let i = 0; i <= nz; i++) {
    const zz = z + (i * (d - WIRE)) / nz
    out.push([x, y, zz, WIRE, h, WIRE], [x + w - WIRE, y, zz, WIRE, h, WIRE])
  }
  const nx = Math.max(2, Math.floor(w / 3.5))
  for (let i = 0; i <= nx; i++) {
    const xx = x + (i * (w - WIRE)) / nx
    out.push([xx, y, z, WIRE, h, WIRE])
    if (!openFront) out.push([xx, y, z + d - WIRE, WIRE, h, WIRE])
  }
  out.push([x, y + h / 2, z, WIRE, WIRE, d], [x + w - WIRE, y + h / 2, z, WIRE, WIRE, d], [x, y + h / 2, z, w, WIRE, WIRE])
  return out
}

export interface Mat3DProps {
  m: ClosetModule
  D: number
  /** Color efectivo del material. */
  col: string
  clr: number
  headroom: number
  /** Tubo del que cuelga (organizadores de tela). */
  hang: { y: number; z: number } | null
}

export function WireModule3D({ m, D, col, clr, headroom }: Mat3DProps) {
  const fill = m.fill ?? 'none'
  const seed = hash(m.id)
  const rows = shelfCount(m)
  const cols = Math.max(1, Math.round(m.columns ?? 3))
  const boxes = useMemo<B[]>(() => {
    switch (m.type) {
      case 'shelf':
        return deckBoxes(m.x, m.y, m.width, D)
      case 'rod':
        return deckBoxes(m.x, m.y + m.height - 1.4, m.width, D, 2.6)
      case 'basket':
        return cageBoxes(m.x, m.y, 1.5, m.width, m.height, D - 3, false)
      case 'cubby': {
        const cw = m.width / cols
        const ch = m.height / rows
        const out: B[] = []
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out.push(...cageBoxes(m.x + c * cw + 0.2, m.y + r * ch + 0.2, 0.5, cw - 0.4, ch - 0.4, D - 1, true))
        return out
      }
      case 'drawers': {
        const gap = 0.5
        const fh = (m.height - gap * (rows + 1)) / rows
        const out: B[] = []
        out.push([m.x, m.y, 0, 1.2, m.height, 1.2], [m.x + m.width - 1.2, m.y, 0, 1.2, m.height, 1.2], [m.x, m.y, D - 1.2, 1.2, m.height, 1.2], [m.x + m.width - 1.2, m.y, D - 1.2, 1.2, m.height, 1.2])
        for (let i = 0; i < rows; i++) {
          const yy = m.y + gap + i * (fh + gap)
          out.push(...cageBoxes(m.x + 1.2, yy, 1, m.width - 2.4, fh, D - 3, false))
          const hw = Math.min(14, m.width * 0.28)
          out.push([m.x + m.width / 2 - hw / 2, yy + fh * 0.55, D - 1.8, hw, 0.6, 0.6])
        }
        return out
      }
      default:
        return []
    }
  }, [m.type, m.x, m.y, m.width, m.height, D, rows, cols])

  switch (m.type) {
    case 'shelf':
      return (
        <group>
          <InstBoxes boxes={boxes} color={col} />
          <Contents fill={fill} x={m.x + 1} y={m.y + 1} z={0} w={m.width - 2} d={D} maxH={Math.min(headroom, 45)} seed={seed} />
        </group>
      )
    case 'rod': {
      const tubeY = m.y + m.height - ROD_DROP
      const zc = rodZ(m, D)
      return (
        <group>
          <InstBoxes boxes={boxes} color={col} />
          <mesh position={[m.x + m.width / 2, tubeY, zc]} rotation={[0, 0, Math.PI / 2]} castShadow material={getMat(shadeHex(col, -0.04), 0.3, 0.6)} dispose={null}>
            <cylinderGeometry args={[1.25, 1.25, m.width, 16]} />
          </mesh>
          <Box x={m.x} y={tubeY - 1.5} z={zc - 2} w={1} h={3} d={4} color={shadeHex(col, -0.25)} metal={0.5} rough={0.4} />
          <Box x={m.x + m.width - 1} y={tubeY - 1.5} z={zc - 2} w={1} h={3} d={4} color={shadeHex(col, -0.25)} metal={0.5} rough={0.4} />
          <RodGarments m={m} D={D} clr={clr} />
        </group>
      )
    }
    case 'divider': {
      const cx = m.x + m.width / 2
      const mat = getMat(col, 0.35, 0.45)
      return (
        <group>
          {[1.5, D - 1.5].map((z) => (
            <mesh key={z} position={[cx, m.y + m.height / 2, z]} castShadow receiveShadow material={mat} dispose={null}>
              <cylinderGeometry args={[1.25, 1.25, m.height, 14]} />
            </mesh>
          ))}
        </group>
      )
    }
    case 'shoeRack': {
      const n = rows
      const lvl = m.height / n
      const tilt = 0.12 // el frente baja ~7° para ver los zapatos
      const side: B[] = [
        [m.x, m.y, 0, 0.8, m.height, 0.8],
        [m.x + m.width - 0.8, m.y, 0, 0.8, m.height, 0.8],
        [m.x, m.y, D - 0.8, 0.8, m.height, 0.8],
        [m.x + m.width - 0.8, m.y, D - 0.8, 0.8, m.height, 0.8],
      ]
      return (
        <group>
          <InstBoxes boxes={side} color={col} />
          {Array.from({ length: n }, (_, i) => (
            <group key={i}>
              <group position={[0, m.y + i * lvl + 1.5, D / 2]} rotation={[tilt, 0, 0]}>
                <TiltedDeck x={m.x} w={m.width} d={D} col={col} />
              </group>
              {fill !== 'none' && <Contents fill={fill} x={m.x + 1.2} y={m.y + i * lvl + 2.2} z={0} w={m.width - 2.4} d={D} maxH={lvl - 3} seed={seed + i} />}
            </group>
          ))}
        </group>
      )
    }
    case 'basket':
      return (
        <group>
          <InstBoxes boxes={boxes} color={col} />
          <Contents fill={fill} x={m.x + 1} y={m.y + 0.8} z={1.5} w={m.width - 2} d={D - 3} maxH={m.height - 1} seed={seed} />
        </group>
      )
    case 'cubby': {
      const cw = m.width / cols
      const ch = m.height / rows
      return (
        <group>
          <InstBoxes boxes={boxes} color={col} />
          {fill !== 'none' &&
            Array.from({ length: rows * cols }, (_, k) => (
              <Contents key={k} fill={fill} x={m.x + (k % cols) * cw + 1} y={m.y + Math.floor(k / cols) * ch + 0.8} z={0.5} w={cw - 2} d={D - 1} maxH={ch - 1.5} seed={seed + k} />
            ))}
        </group>
      )
    }
    case 'drawers': {
      const gap = 0.5
      const fh = (m.height - gap * (rows + 1)) / rows
      return (
        <group>
          <InstBoxes boxes={boxes} color={col} />
          {fill !== 'none' && Array.from({ length: rows }, (_, i) => <Contents key={i} fill={fill} x={m.x + 2} y={m.y + gap + i * (fh + gap) + 0.8} z={1} w={m.width - 4} d={D - 3} maxH={fh - 1.5} seed={seed + i} />)}
        </group>
      )
    }
  }
}

/** Nivel inclinado de zapatera: se dibuja centrado en z = 0 para rotarlo sobre su centro. */
function TiltedDeck({ x, w, d, col }: { x: number; w: number; d: number; col: string }) {
  const boxes = useMemo(() => deckBoxes(x, 0, w, d, 2.4).map((b): B => [b[0], b[1], b[2] - d / 2, b[3], b[4], b[5]]), [x, w, d])
  return <InstBoxes boxes={boxes} color={col} />
}

/* ------------------------------------------------------------------ tela */

function FabricBox({ x, y, z, w, h, d, col, fill, seed }: { x: number; y: number; z: number; w: number; h: number; d: number; col: string; fill: ClosetFill; seed: number }) {
  const t = 0.6
  const r = 0.97
  const dark = shadeHex(col, -0.12)
  return (
    <group>
      <Box x={x} y={y} z={z} w={w} h={t} d={d} color={dark} rough={r} />
      <Box x={x} y={y} z={z} w={t} h={h} d={d} color={col} rough={r} />
      <Box x={x + w - t} y={y} z={z} w={t} h={h} d={d} color={col} rough={r} />
      <Box x={x} y={y} z={z} w={w} h={h} d={t} color={col} rough={r} />
      <Box x={x} y={y} z={z + d - t} w={w} h={h * 0.4} d={t} color={col} rough={r} />
      <Contents fill={fill} x={x + t} y={y + t} z={z + t} w={w - 2 * t} d={d - 2 * t} maxH={h - t - 0.5} seed={seed} />
    </group>
  )
}

export function FabricModule3D({ m, D, col, headroom, hang }: Mat3DProps) {
  const fill = m.fill ?? 'none'
  const seed = hash(m.id)
  const rows = shelfCount(m)
  const cols = m.type === 'cubby' ? Math.max(1, Math.round(m.columns ?? 3)) : 1
  const top = m.y + m.height
  const strapXs = m.width > 16 ? [m.x + Math.min(6, m.width * 0.18), m.x + m.width - Math.min(6, m.width * 0.18)] : [m.x + m.width / 2]
  const zS = hang ? hang.z : D / 2
  const yTop = hang ? hang.y : top + 6
  const straps: ReactNode = (
    <group>
      {strapXs.map((sx) => (
        <group key={sx}>
          <Box x={sx - 0.8} y={top - 0.5} z={zS - 0.3} w={1.6} h={Math.max(0.5, yTop - top + 0.5)} d={0.6} color={shadeHex(col, -0.15)} rough={0.95} />
          <Box x={sx - 0.8} y={yTop + 1} z={zS - 1.8} w={1.6} h={0.6} d={3.6} color={shadeHex(col, -0.15)} rough={0.95} />
          {!hang && <Box x={sx - 0.5} y={yTop + 0.4} z={zS - 0.5} w={1} h={1.2} d={1} color="#8d97a8" metal={0.6} rough={0.4} />}
        </group>
      ))}
    </group>
  )
  if (m.type === 'shelf') {
    const th = Math.max(m.height, 1.6)
    return (
      <group>
        {straps}
        <Box x={m.x} y={m.y} z={0} w={m.width} h={th} d={D} color={col} rough={0.97} />
        <Contents fill={fill} x={m.x + 1} y={m.y + th} z={0} w={m.width - 2} d={D} maxH={Math.min(headroom, 45)} seed={seed} />
      </group>
    )
  }
  const cw = m.width / cols
  const ch = m.height / rows
  return (
    <group>
      {straps}
      {Array.from({ length: rows * cols }, (_, k) => (
        <FabricBox key={k} x={m.x + (k % cols) * cw + 0.2} y={m.y + Math.floor(k / cols) * ch + 0.2} z={0.5} w={cw - 0.4} h={ch - 0.4} d={D - 1} col={col} fill={fill} seed={seed + k} />
      ))}
    </group>
  )
}

/* -------------------------------------------------------------- plástico */

function PlasticBin({ x, y, z, w, h, d, col, fill, seed }: { x: number; y: number; z: number; w: number; h: number; d: number; col: string; fill: ClosetFill; seed: number }) {
  const t = 0.8
  const r = 0.22
  return (
    <group>
      <Box x={x} y={y} z={z} w={w} h={t} d={d} color={col} rough={r} metal={0.05} />
      <Box x={x} y={y} z={z} w={t} h={h} d={d} color={col} rough={r} metal={0.05} />
      <Box x={x + w - t} y={y} z={z} w={t} h={h} d={d} color={col} rough={r} metal={0.05} />
      <Box x={x} y={y} z={z} w={w} h={h} d={t} color={col} rough={r} metal={0.05} />
      <Box x={x} y={y} z={z + d - t} w={w} h={h * 0.45} d={t} color={col} rough={r} metal={0.05} />
      <Box x={x + w / 2 - Math.min(5, w * 0.18)} y={y + h * 0.45 - 2.2} z={z + d - t - 0.05} w={Math.min(10, w * 0.36)} h={1.4} d={0.1} color={shadeHex(col, -0.4)} rough={0.5} cast={false} />
      <Contents fill={fill} x={x + t} y={y + t} z={z + t} w={w - 2 * t} d={d - 2 * t} maxH={h - t - 0.5} seed={seed} />
    </group>
  )
}

export function PlasticModule3D({ m, D, col }: Mat3DProps) {
  const fill = m.fill ?? 'none'
  const seed = hash(m.id)
  if (m.type === 'basket') return <PlasticBin x={m.x} y={m.y} z={1.5} w={m.width} h={m.height} d={D - 3} col={col} fill={fill} seed={seed} />
  const rows = shelfCount(m)
  const cols = m.type === 'cubby' ? Math.max(1, Math.round(m.columns ?? 3)) : 1
  const cw = m.width / cols
  const ch = m.height / rows
  return (
    <group>
      {Array.from({ length: rows * cols }, (_, k) => (
        <PlasticBin key={k} x={m.x + (k % cols) * cw + 0.2} y={m.y + Math.floor(k / cols) * ch + 0.2} z={0.5} w={cw - 0.4} h={ch - 0.4} d={D - 1.5} col={col} fill={fill} seed={seed + k} />
      ))}
    </group>
  )
}
