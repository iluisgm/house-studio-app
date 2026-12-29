import { memo, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Edges } from '@react-three/drei'
import { MeshStandardMaterial, Vector2, type Group } from 'three'
import type { ClosetDesign, ClosetModule } from '../core/types'
import { getFloorMaps } from '../look/surfaces'
import { buildFlatGeometry } from '../scene/floors/Floors3D'
import { ROD_DROP, columnInsets, materialColor, moduleDepth, moduleMaterial, rodClearance, shelfCount, tubeAbove, usableTop } from './logic'
import { Box, Contents, RodGarments, UNIT, getMat, hash, rodZ } from './model3dParts'
import { FabricModule3D, PlasticModule3D, WireModule3D } from './Materials3D'

/* ------------------------------------------------------------------
 * MODELO 3D del closet. Geometría en CM: úsalo dentro de <SceneCm>.
 * Origen: esquina interior izquierda-fondo a nivel de piso.
 *   X → ancho · Y → altura · Z → hacia el frente (el frente abierto está en Z = depth).
 * ------------------------------------------------------------------ */

export interface ClosetModel3DProps {
  closet: ClosetDesign
  selectedId?: string | null
  onSelect?: (id: string | null) => void
  /** Puertas abiertas (animado). */
  doorsOpen?: boolean
  /** Dibujar las puertas (por defecto sí). */
  showDoors?: boolean
  /** Dibujar el techo (por defecto sí). */
  showCeiling?: boolean
  /** Maletas de ejemplo en el maletero (por defecto sí). */
  showLoftContents?: boolean
}

/** Piso de porcelanato (el mismo de la casa) con su canto. */
function Floor({ x, z, w, d }: { x: number; z: number; w: number; d: number }) {
  const { top, mat } = useMemo(() => {
    const maps = getFloorMaps('marble')
    return {
      top: buildFlatGeometry([{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: d }, { x: 0, y: d }], true),
      mat: new MeshStandardMaterial({ map: maps.color, normalMap: maps.normal, roughnessMap: maps.rough, normalScale: new Vector2(0.5, 0.5) }),
    }
  }, [w, d])
  return (
    <group>
      <mesh geometry={top} material={mat} position={[x, 0, z]} receiveShadow />
      <Box x={x} y={-3} z={z} w={w} h={2.95} d={d} color="#e4e2dc" rough={0.4} cast={false} />
    </group>
  )
}

/* --------------------------------------------------------- módulos */

interface ModProps {
  m: ClosetModule
  D: number
  board: string
  clr: number
  headroom: number
  /** Tubo del que cuelga (organizadores de tela). */
  hang?: { y: number; z: number } | null
}

function ModuleMesh3D({ m, D, board, clr, headroom, hang = null }: ModProps) {
  const seed = hash(m.id)
  const mat = moduleMaterial(m)
  const col = materialColor(m, board)
  if (mat === 'wire') return <WireModule3D m={m} D={D} col={col} clr={clr} headroom={headroom} hang={hang} />
  if (mat === 'fabric' && (m.type === 'cubby' || m.type === 'basket' || m.type === 'shelf')) return <FabricModule3D m={m} D={D} col={col} clr={clr} headroom={headroom} hang={hang} />
  if (mat === 'plastic' && (m.type === 'drawers' || m.type === 'cubby' || m.type === 'basket')) return <PlasticModule3D m={m} D={D} col={col} clr={clr} headroom={headroom} hang={hang} />
  const rg = mat === 'plastic' ? 0.22 : mat === 'fabric' ? 0.97 : 0.5
  const fill = m.fill ?? 'none'
  switch (m.type) {
    case 'rod': {
      const tubeY = m.y + m.height - ROD_DROP
      return (
        <group>
          <mesh position={[m.x + m.width / 2, tubeY, D / 2]} rotation={[0, 0, Math.PI / 2]} castShadow material={getMat('#c9d0db', 0.25, 0.85)} dispose={null}>
            <cylinderGeometry args={[1.25, 1.25, m.width, 16]} />
          </mesh>
          <Box x={m.x} y={tubeY - 1.5} z={D / 2 - 2} w={1} h={3} d={4} color="#8d97a8" metal={0.6} rough={0.4} />
          <Box x={m.x + m.width - 1} y={tubeY - 1.5} z={D / 2 - 2} w={1} h={3} d={4} color="#8d97a8" metal={0.6} rough={0.4} />
          <RodGarments m={m} D={D} clr={clr} />
        </group>
      )
    }
    case 'shelf':
      return (
        <group>
          <Box x={m.x} y={m.y} z={0} w={m.width} h={Math.max(m.height, 1)} d={D} color={col} rough={rg} />
          <Contents fill={fill} x={m.x + 1} y={m.y + Math.max(m.height, 1)} z={0} w={m.width - 2} d={D} maxH={Math.min(headroom, 45)} seed={seed} />
        </group>
      )
    case 'divider':
      return <Box x={m.x} y={m.y} z={0} w={Math.max(m.width, 0.8)} h={m.height} d={D} color={col} rough={rg} />
    case 'drawers': {
      const n = shelfCount(m)
      const gap = 0.5
      const fh = (m.height - gap * (n + 1)) / n
      return (
        <group>
          <Box x={m.x} y={m.y} z={0} w={m.width} h={m.height} d={D - 2} color={col} rough={rg} />
          {Array.from({ length: n }, (_, i) => {
            const yy = m.y + gap + i * (fh + gap)
            const hw = Math.min(16, m.width * 0.3)
            return (
              <group key={i}>
                <Box x={m.x + gap} y={yy} z={D - 2} w={m.width - gap * 2} h={fh} d={1.8} color={m.color ?? '#ffffff'} rough={0.35} />
                <Box x={m.x + m.width / 2 - hw / 2} y={yy + fh / 2 - 0.5} z={D - 0.3} w={hw} h={1} d={1.4} color="#a3acba" metal={0.8} rough={0.3} />
              </group>
            )
          })}
        </group>
      )
    }
    case 'shoeRack': {
      const n = shelfCount(m)
      const lvl = m.height / n
      return (
        <group>
          <Box x={m.x} y={m.y} z={0} w={1.2} h={m.height} d={D} color={col} rough={rg} />
          <Box x={m.x + m.width - 1.2} y={m.y} z={0} w={1.2} h={m.height} d={D} color={col} rough={rg} />
          {Array.from({ length: n }, (_, i) => (
            <group key={i}>
              <Box x={m.x} y={m.y + i * lvl} z={0} w={m.width} h={1.2} d={D} color={col} rough={rg} />
              {fill !== 'none' && <Contents fill={fill} x={m.x + 1.2} y={m.y + i * lvl + 1.2} z={0} w={m.width - 2.4} d={D} maxH={lvl - 1.4} seed={seed + i} />}
            </group>
          ))}
          <Box x={m.x} y={m.y + m.height - 1.2} z={0} w={m.width} h={1.2} d={D} color={col} rough={rg} />
        </group>
      )
    }
    case 'basket': {
      const bd = D - 3
      return (
        <group>
          <Box x={m.x} y={m.y} z={1.5} w={m.width} h={1} d={bd} color={m.color ?? '#d9c19a'} rough={0.9} />
          <Box x={m.x} y={m.y} z={1.5} w={0.7} h={m.height} d={bd} color={m.color ?? '#d9c19a'} rough={0.9} />
          <Box x={m.x + m.width - 0.7} y={m.y} z={1.5} w={0.7} h={m.height} d={bd} color={m.color ?? '#d9c19a'} rough={0.9} />
          <Box x={m.x} y={m.y} z={1.5} w={m.width} h={m.height} d={0.7} color={m.color ?? '#d9c19a'} rough={0.9} />
          <Box x={m.x} y={m.y} z={1.5 + bd - 0.7} w={m.width} h={m.height} d={0.7} color={m.color ?? '#d9c19a'} rough={0.9} />
          <Contents fill={fill} x={m.x + 1} y={m.y + 1} z={1.5} w={m.width - 2} d={bd} maxH={m.height - 1} seed={seed} />
        </group>
      )
    }
    case 'cubby': {
      const rows = shelfCount(m)
      const cols = Math.max(1, Math.round(m.columns ?? 3))
      const cw = m.width / cols
      const ch = m.height / rows
      const tt = 1.2
      return (
        <group>
          <Box x={m.x} y={m.y} z={0} w={tt} h={m.height} d={D} color={col} rough={rg} />
          <Box x={m.x + m.width - tt} y={m.y} z={0} w={tt} h={m.height} d={D} color={col} rough={rg} />
          {Array.from({ length: cols - 1 }, (_, c) => (
            <Box key={`v${c}`} x={m.x + (c + 1) * cw - tt / 2} y={m.y} z={0} w={tt} h={m.height} d={D} color={col} rough={rg} />
          ))}
          {Array.from({ length: rows + 1 }, (_, r) => (
            <Box key={`h${r}`} x={m.x} y={m.y + r * ch - (r === rows ? tt : 0)} z={0} w={m.width} h={tt} d={D} color={col} rough={rg} />
          ))}
          {fill !== 'none' &&
            Array.from({ length: rows * cols }, (_, k) => {
              const r = Math.floor(k / cols)
              const c = k % cols
              return <Contents key={k} fill={fill} x={m.x + c * cw + tt} y={m.y + r * ch + tt} z={0} w={cw - tt * 2} d={D} maxH={ch - tt - 1} seed={seed + k} />
            })}
        </group>
      )
    }
  }
}

const ModuleItem = memo(function ModuleItem({
  m,
  D,
  board,
  clr,
  headroom,
  hangY,
  hangZ,
  selected,
  onSelect,
}: Omit<ModProps, 'hang'> & { hangY?: number; hangZ?: number; selected: boolean; onSelect?: (id: string | null) => void }) {
  const w = Math.max(m.width, 1)
  const h = Math.max(m.height, 1)
  return (
    <group
      onClick={(e) => {
        e.stopPropagation()
        onSelect?.(m.id)
      }}
      onPointerOver={(e) => {
        e.stopPropagation()
        if (onSelect) document.body.style.cursor = 'pointer'
      }}
      onPointerOut={() => {
        document.body.style.cursor = ''
      }}
    >
      <ModuleMesh3D m={m} D={D} board={board} clr={clr} headroom={headroom} hang={hangY != null && hangZ != null ? { y: hangY, z: hangZ } : null} />
      {selected && (
        <mesh geometry={UNIT} dispose={null} position={[m.x + w / 2, m.y + h / 2, D / 2]} scale={[w + 1, h + 1, D + 1]} raycast={() => null}>
          <meshBasicMaterial color="#1f7cf2" transparent opacity={0.13} depthWrite={false} />
          <Edges color="#1f7cf2" raycast={() => null} />
        </mesh>
      )}
    </group>
  )
})

/* --------------------------------------------------------- puertas */

function DoorPanel({ w, h, frame, solid }: { w: number; h: number; frame: string; solid?: boolean }) {
  const b = 3
  return (
    <group raycast={() => null}>
      <Box x={0} y={0} z={0} w={w} h={b} d={2} color={frame} metal={0.5} rough={0.35} />
      <Box x={0} y={h - b} z={0} w={w} h={b} d={2} color={frame} metal={0.5} rough={0.35} />
      <Box x={0} y={b} z={0} w={b} h={h - 2 * b} d={2} color={frame} metal={0.5} rough={0.35} />
      <Box x={w - b} y={b} z={0} w={b} h={h - 2 * b} d={2} color={frame} metal={0.5} rough={0.35} />
      <Box x={b} y={b} z={0.7} w={w - 2 * b} h={h - 2 * b} d={0.6} color={solid ? '#e8eef2' : '#cfe3ee'} metal={solid ? 0.1 : 0.5} rough={solid ? 0.5 : 0.08} opacity={solid ? 1 : 0.62} cast={false} />
    </group>
  )
}

function Doors({ closet, open }: { closet: ClosetDesign; open: boolean }) {
  const W = closet.width
  const H = closet.height
  const D = closet.depth
  const prog = useRef(0)
  const a = useRef<Group>(null)
  const b = useRef<Group>(null)
  const dh = H - 6
  const pw = W / 2 + 2.5
  useFrame((_, dt) => {
    prog.current += ((open ? 1 : 0) - prog.current) * Math.min(1, dt * 6)
    const p = prog.current
    if (closet.doors === 'sliding') {
      if (a.current) a.current.position.x = (W - pw) * p
    } else if (closet.doors === 'hinged') {
      if (a.current) a.current.rotation.y = -p * 1.75
      if (b.current) b.current.rotation.y = p * 1.75
    }
  })
  if (closet.doors === 'sliding') {
    return (
      <group>
        <group ref={a} position={[0, 3, D + 3.2]}>
          <DoorPanel w={pw} h={dh} frame={closet.frameColor} />
        </group>
        <group ref={b} position={[W - pw, 3, D + 0.6]}>
          <DoorPanel w={pw} h={dh} frame={closet.frameColor} />
        </group>
      </group>
    )
  }
  const lw = W / 2 - 0.1
  return (
    <group>
      <group ref={a} position={[0, 3, D + 2.5]}>
        <DoorPanel w={lw} h={dh} frame={closet.frameColor} solid />
      </group>
      <group ref={b} position={[W, 3, D + 2.5]}>
        <group position={[-lw, 0, 0]}>
          <DoorPanel w={lw} h={dh} frame={closet.frameColor} solid />
        </group>
      </group>
    </group>
  )
}

/* --------------------------------------------------------- closet completo */

function headroomOf(c: ClosetDesign, m: ClosetModule): number {
  const bottom = m.y + m.height
  let lim = usableTop(c)
  for (const o of c.modules) {
    if (o.id === m.id) continue
    if (Math.min(m.x + m.width, o.x + o.width) - Math.max(m.x, o.x) <= 1) continue
    if (o.y >= bottom - 0.3 && o.y < lim) lim = o.y
  }
  return Math.max(0, lim - bottom)
}

export default function ClosetModel3D({ closet, selectedId = null, onSelect, doorsOpen = false, showDoors = true, showCeiling = true, showLoftContents = true }: ClosetModel3DProps) {
  const W = closet.width
  const H = closet.height
  const D = closet.depth
  const t = closet.panelThickness
  const loft = closet.loftHeight
  const colW = closet.columnWidth
  const WT = 8 // grosor de pared circundante
  const frame = closet.frameColor
  const FT = 2.5 // grosor del marco frontal
  const ins = columnInsets(closet)
  const selGroupId = closet.modules.find((m) => m.id === selectedId)?.groupId ?? null
  // El lado con columna es un costado libre: marco de aluminio con panel, no pared del cuarto.
  const sidePanel = (x: number, key: string) => (
    <group key={key}>
      <Box x={x} y={0} z={0} w={FT} h={H} d={D} color={closet.boardColor} rough={0.55} />
      <Box x={x - 0.2} y={0} z={0} w={FT + 0.4} h={H} d={colW} color={frame} metal={0.35} rough={0.35} />
      <Box x={x - 0.2} y={H - 6} z={colW} w={FT + 0.4} h={6} d={D - colW} color={frame} metal={0.35} rough={0.35} />
      <Box x={x - 0.2} y={0} z={colW} w={FT + 0.4} h={4} d={D - colW} color={frame} metal={0.35} rough={0.35} />
    </group>
  )

  return (
    <group onPointerMissed={() => onSelect?.(null)}>
      {/* piso tipo mármol claro (se extiende al frente) */}
      <Floor x={-WT - 30} z={-WT} w={W + 2 * WT + 60} d={D + WT + 90} />
      {/* paredes */}
      {ins.left > 0 ? sidePanel(-FT, 'pl') : <Box x={-WT} y={0} z={-WT} w={WT} h={H + WT} d={D + WT} color={closet.wallColor} rough={0.92} surf="plaster" r={0} />}
      {ins.right > 0 ? sidePanel(W, 'pr') : <Box x={W} y={0} z={-WT} w={WT} h={H + WT} d={D + WT} color={closet.wallColor} rough={0.92} surf="plaster" r={0} />}
      <Box x={-WT} y={0} z={-WT} w={W + 2 * WT} h={H + WT} d={WT} color={closet.wallColor} rough={0.92} surf="plaster" r={0} />
      {showCeiling && <Box x={-WT} y={H} z={-WT} w={W + 2 * WT} h={WT} d={D + WT} color="#fbfaf6" rough={0.92} surf="plaster" r={0} />}
      {/* zócalo */}
      <Box x={0} y={0} z={0.2} w={W} h={6} d={0.8} color="#ece8dc" rough={0.7} cast={false} />

      {/* maletero */}
      {loft != null && (
        <group>
          <Box x={0} y={loft} z={0} w={W} h={t} d={D} color={closet.boardColor} rough={0.5} />
          {showLoftContents && <Contents fill="suitcases" x={2} y={loft + t} z={0} w={W - 4} d={D} maxH={H - loft - t - 2} seed={11} />}
        </group>
      )}

      {/* marco frontal de aluminio */}
      <group>
        {ins.left > 0 && <Box x={0} y={0} z={D} w={colW} h={H} d={FT} color={frame} metal={0.35} rough={0.35} />}
        {ins.right > 0 && <Box x={W - colW} y={0} z={D} w={colW} h={H} d={FT} color={frame} metal={0.35} rough={0.35} />}
        <Box x={ins.left} y={H - 6} z={D} w={W - ins.left - ins.right} h={6} d={FT} color={frame} metal={0.35} rough={0.35} />
        <Box x={ins.left} y={0} z={D} w={W - ins.left - ins.right} h={4} d={FT} color={frame} metal={0.35} rough={0.35} />
        {loft != null && <Box x={ins.left} y={loft - 1} z={D} w={W - ins.left - ins.right} h={t + 2} d={FT} color={frame} metal={0.35} rough={0.35} />}
      </group>

      {/* módulos */}
      {closet.modules.map((m) => {
        const tube = m.material === 'fabric' ? tubeAbove(closet, m) : null
        const hang = tube ? { y: tube.y, z: rodZ(tube.rod, moduleDepth(closet, tube.rod)) } : null
        const selected = m.id === selectedId || (selGroupId != null && m.groupId === selGroupId)
        return <ModuleItem key={m.id} m={m} D={moduleDepth(closet, m)} board={closet.boardColor} clr={m.type === 'rod' ? rodClearance(closet, m) : 0} headroom={m.type === 'rod' ? 0 : headroomOf(closet, m)} hangY={hang?.y} hangZ={hang?.z} selected={selected} onSelect={onSelect} />
      })}

      {showDoors && closet.doors !== 'none' && <Doors closet={closet} open={doorsOpen} />}
    </group>
  )
}

export { ClosetModel3D }
