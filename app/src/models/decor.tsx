import { useMemo } from 'react'
import type { BufferGeometry } from 'three'
import { clamp } from '../core/units'
import { ArtPrint } from './art'
import { BeveledMirror, OvalBin } from './bath'
import { AirFryer, KitchenCart, RoundMirror } from './extras'
import { foliage } from './foliage'
import { SlatLamp } from './ikea'
import type { PlantHabit } from './foliage'
import { box, fitAll, fuse, hoop, hslOf, isSteel, isTerracotta, lathe, miterFrame, move, rod, tint } from './geo'
import type { PP } from './geo'
import { CHROME, Cy, DARK, deriveAccent, Ex, Geo, Glow, isWoodColor, mix, pBool, pInt, pNum, pStr, WARM } from './kit'
import type { MatKind, MP } from './kit'
import { curtainHooks, curtainPanel } from './soft'

const SHADE_GLOW = '#ffcf8a'
const O: [number, number, number] = [0, 0, 0]

/* ---------------------------------------------------------------- lámparas */
/** Pantalla de tela: costado con algo de barriga y ribete enrollado en los dos bordes. */
function shadeGeo(rBot: number, rTop: number, y0: number, y1: number, belly: number): BufferGeometry {
  const H = y1 - y0
  const t = Math.min(0.35, H * 0.04, rTop * 0.2)
  const side: PP[] = Array.from({ length: 13 }, (_, i) => {
    const k = i / 12
    return [rBot + (rTop - rBot) * k - t + belly * Math.sin(Math.PI * k), y0 + t + (H - 2 * t) * k]
  })
  return fuse([lathe(side, { seg: 48 }), hoop([0, y0 + t, 0], rBot - t, t, { seg: 48, sides: 7 }), hoop([0, y1 - t, 0], rTop - t, t, { seg: 48, sides: 7 })])
}
/** Bombilla con su casquillo y la cruceta que sostiene la pantalla. */
function Bulb({ y, r, on, spider }: { y: number; r: number; on: boolean; spider?: [y: number, r: number] }) {
  const [bulb, metal] = useMemo(() => {
    const m = [rod([0, y - r * 2.1, 0], [0, y - r * 0.8, 0], r * 0.5, { seg: 14 })]
    if (spider) for (let i = 0; i < 3; i++) m.push(rod([0, spider[0], 0], [Math.cos(i * 2.094) * spider[1], spider[0], Math.sin(i * 2.094) * spider[1]], 0.15, { seg: 6 }))
    return [lathe([[0, y - r * 1.2], [r * 0.45, y - r * 1.1, r * 0.3], [r, y, r * 0.9], [r * 0.7, y + r * 0.85, r * 0.6], [0, y + r]], { seg: 20 }), fuse(m)]
  }, [y, r, spider?.[0], spider?.[1]])
  return (
    <>
      <Geo geometry={bulb} at={O} c="#fff6dd" m="emit" glow={on ? 2 : 0.05} gc={SHADE_GLOW} shadow={false} />
      <Geo geometry={metal} at={O} c={CHROME} m="metal" shadow={false} />
    </>
  )
}

export function FloorLamp(props: MP) {
  if (pInt(props.params, 'slats', 0, 0, 60) > 0) return <SlatLamp {...props} />
  return pStr(props.params, 'style', '') === 'column' ? <ColumnFloorLamp {...props} /> : <PoleFloorLamp {...props} />
}

function PoleFloorLamp({ w, d, h, c, a, on, params }: MP) {
  const tripod = params?.style === 'tripod'
  const R = Math.min(w, d) / 2
  const sy0 = h * 0.74
  const wood = isWoodColor(c)
  const [stand, cover] = useMemo(() => {
    const pr = Math.max(0.35, Math.min(1.1, R * 0.07))
    const b = R * 0.68
    const k = Math.min(1, h / 40) // el pie encoge en lámparas muy bajas
    if (tripod) {
      const y = sy0 - h * 0.05 // cruce de las patas
      const legs = Array.from({ length: 3 }, (_, i) => {
        const t = (i / 3) * Math.PI * 2 + Math.PI / 2
        return rod([Math.cos(t) * (R * 0.94 - pr), 0.6, Math.sin(t) * (R * 0.94 - pr)], [Math.cos(t) * pr * 1.6, y, Math.sin(t) * pr * 1.6], pr * 0.95, { rt: pr * 1.25, seg: 16 })
      })
      const hub = lathe([[0, y - 2 * k], [pr * 3, y - 2 * k, 0.8 * k], [pr * 3, y + 1.6 * k, 0.8 * k], [pr, y + 2.6 * k, 0.5 * k], [pr, sy0 + (h - sy0) * 0.24], [0, sy0 + (h - sy0) * 0.24]], { seg: 32 })
      return [fuse([...legs, hub]), shadeGeo(R, R * 0.74, sy0, h, R * 0.035)]
    }
    return [
      fuse([
        lathe([[0, 0], [b, 0, 0.5 * k], [b, 1.4 * k, 1 * k], [b * 0.4, 2.2 * k, 1.4 * k], [pr * 1.8, 3.4 * k, 1.2 * k], [pr, 7 * k, 1 * k], [pr, sy0 + (h - sy0) * 0.24], [0, sy0 + (h - sy0) * 0.24]], { seg: 48 }),
        lathe([[0, h * 0.42], [pr * 1.7, h * 0.42, 0.5], [pr * 1.7, h * 0.42 + 3 * k, 0.5 * k], [0, h * 0.42 + 3 * k]], { seg: 24 }),
      ]),
      shadeGeo(R, R * 0.74, sy0, h, R * 0.035),
    ]
  }, [R, h, sy0, tripod])
  return (
    <>
      <Geo geometry={stand} at={O} c={c} m={wood ? 'wood' : 'metal'} grain={1} />
      <Geo geometry={cover} at={O} c={a} m="fabric" two glow={on ? 1.15 : 0} gc={SHADE_GLOW} shadow={false} />
      <Bulb y={sy0 + (h - sy0) * 0.45} r={clamp(R * 0.16, 0.4, 3.4)} on={on} spider={[h - (h - sy0) * 0.1, R * 0.74]} />
      <Glow at={[0, sy0 + (h - sy0) * 0.45, 0]} on={on} intensity={14} distance={7} />
    </>
  )
}

/**
 * Columna de pantalla de arriba abajo.
 * - Sin `legs` (tipo VIDJA): base y tapa metálicas; `rings` anillos metálicos dividen la pantalla.
 * - Con `legs` = alto en cm del soporte de alambre (tipo STRANDAD): aro en el piso, 4 varillas y aro
 *   bajo la pantalla, todo en `c`; la pantalla queda abierta arriba. `ribs` = pliegues del papel.
 * - Pantalla de color madera o bambú: trama de `ribs` tiras horizontales cosidas con cuerda, con la luz entre ellas.
 */
function ColumnFloorLamp({ w, d, h, c, a, on, params }: MP) {
  const R = Math.min(w, d) / 2
  const legH = clamp(pNum(params, 'legs', 0), 0, h * 0.6)
  const wire = legH > 0
  const baseH = wire ? legH : Math.min(2.5, h * 0.1)
  const capH = wire ? 0 : Math.min(1.2, h * 0.05)
  const shBot = baseH
  const shTop = h - capH
  const shH = shTop - shBot
  const rings = pInt(params, 'rings', wire ? 0 : 2, 0, 6)
  const bamboo = isWoodColor(a)
  const ribs = pInt(params, 'ribs', bamboo ? clamp(Math.round(shH / 2.8), 4, 60) : 0, 0, 60)
  const frameM: MatKind = isWoodColor(c) ? 'wood' : 'metal'
  const g = useMemo(() => {
    const wR = Math.min(0.35, R * 0.1)
    const legR = R - wR - R * 0.04
    const frame: BufferGeometry[] = []
    if (wire) {
      frame.push(hoop([0, wR, 0], legR, wR), hoop([0, legH, 0], legR, wR))
      for (let i = 0; i < 4; i++) {
        const t = (i * Math.PI) / 2 + Math.PI / 4
        const [x, z] = [Math.cos(t) * legR, Math.sin(t) * legR]
        frame.push(rod([x, wR, z], [x, legH, z], wR, { seg: 8 }))
      }
    } else {
      frame.push(lathe([[0, 0], [R, 0, 0.5], [R, baseH, 0.6], [0, baseH]], { seg: 48 }))
      frame.push(lathe([[0, h - capH], [R, h - capH, 0.3], [R, h, 0.4], [0, h]], { seg: 48 }))
    }
    for (let i = 0; i < rings; i++) {
      const y = shBot + (shH * (i + 1)) / (rings + 1)
      const k = Math.min(0.6, shH * 0.02)
      frame.push(lathe([[R - 0.7, y - k], [R, y - k, 0.3], [R, y + k, 0.3], [R - 0.7, y + k]], { seg: 48 }))
    }
    const skin: [BufferGeometry[], BufferGeometry[]] = [[], []]
    const cords: BufferGeometry[] = []
    const step = shH / Math.max(1, ribs)
    if (bamboo) {
      for (let i = 0; i < ribs; i++) {
        const y = shBot + i * step
        const gap = Math.min(0.14, step * 0.06)
        const out = R - 0.28 - 0.12 * ((i * 5) % 3) // las tiras no quedan todas a la misma hondura
        const k = Math.min(0.5, step * 0.3)
        skin[(i * 7 + Math.floor(i / 3)) % 5 < 2 ? 1 : 0].push(lathe([[out - 0.5, y + gap], [out, y + gap, k], [out, y + step - gap, k], [out - 0.5, y + step - gap]], { seg: 32, round: 1 }))
      }
      for (let i = 0; i < 6; i++) {
        const t = (i / 6) * Math.PI * 2 + 0.3
        cords.push(rod([Math.cos(t) * (R - 0.2), shBot, Math.sin(t) * (R - 0.2)], [Math.cos(t) * (R - 0.2), shTop, Math.sin(t) * (R - 0.2)], 0.17, { seg: 6 }))
      }
    } else if (ribs > 0) {
      // papel plegado: un aro de alambre por pliegue y el papel algo abombado entre ellos
      const p: PP[] = [[R - 0.35, shBot]]
      for (let i = 0; i < ribs; i++) p.push([R - 0.06, shBot + step * (i + 0.3)], [R - 0.06, shBot + step * (i + 0.7)], [R - 0.35, shBot + step * (i + 1)])
      skin[0].push(lathe(p, { seg: 40 }))
    } else skin[0].push(lathe([[R - 0.25, shBot], [R - 0.12, shBot + shH / 2], [R - 0.25, shTop]], { seg: 48 }))
    return { frame: fuse(frame), a: fuse(skin[0]), b: skin[1].length ? fuse(skin[1]) : null, cords: cords.length ? fuse(cords) : null }
  }, [R, h, legH, wire, baseH, capH, shBot, shTop, shH, rings, ribs, bamboo])
  return (
    <>
      <Geo geometry={g.frame} at={O} c={c} m={frameM} />
      <Geo geometry={g.a} at={O} c={a} m={bamboo ? 'wood' : 'fabric'} two glow={on ? (bamboo ? 0.5 : 1.1) : 0} gc={SHADE_GLOW} shadow={false} />
      {g.b && <Geo geometry={g.b} at={O} c={tint(a, 1.28)} m="wood" two glow={on ? 0.6 : 0} gc={SHADE_GLOW} shadow={false} />}
      {g.cords && <Geo geometry={g.cords} at={O} c={tint(a, 0.4)} m="fabric" shadow={false} />}
      {bamboo && <Cy at={[0, shBot + shH / 2, 0]} r={R - 1} h={shH} c="#efe2c6" m="emit" open glow={on ? 1.6 : 0} gc={SHADE_GLOW} shadow={false} />}
      <Cy at={[0, shH / 2 + shBot, 0]} r={Math.max(0.3, R * 0.08)} h={shH} c="#fff6dd" m="emit" glow={on ? 2 : 0.05} gc={SHADE_GLOW} shadow={false} />
      <Glow at={[0, shBot + shH * 0.6, 0]} on={on} intensity={12} distance={6} />
    </>
  )
}

export function TableLamp({ w, d, h, c, a, on }: MP) {
  const R = Math.min(w, d) / 2
  const bodyTop = h * 0.5
  const shBot = h * 0.52
  const neck = Math.max(0.35, R * 0.05)
  const [body, brass, cover] = useMemo(() => {
    const b = R * 0.5
    return [
      // pie torneado: base, garganta, barriga y cuello
      lathe([[0, 0], [b, 0, 0.6], [b, h * 0.035, 0.8], [b * 0.55, h * 0.075, 1.5], [b * 0.62, h * 0.12, 1.5], [b * 1.05, h * 0.25, h * 0.1], [b * 0.5, h * 0.42, h * 0.07], [neck * 1.9, h * 0.47, 1], [neck * 1.9, bodyTop, 0.3], [0, bodyTop]], { seg: 48, round: 7 }),
      fuse([
        rod([0, bodyTop, 0], [0, shBot + (h - shBot) * 0.22, 0], neck, { seg: 12 }),
        lathe([[0, bodyTop], [neck * 2.2, bodyTop, 0.3], [neck * 2.2, bodyTop + h * 0.014, 0.3], [0, bodyTop + h * 0.014]], { seg: 24 }),
      ]),
      shadeGeo(R, R * 0.7, shBot, h, R * 0.03),
    ]
  }, [R, h, bodyTop, shBot, neck])
  return (
    <>
      <Geo geometry={body} at={O} c={c} m={isWoodColor(c) ? 'wood' : 'ceramic'} grain={1} />
      <Geo geometry={brass} at={O} c={CHROME} m="metal" />
      <Geo geometry={cover} at={O} c={a} m="fabric" two glow={on ? 1.15 : 0} gc={SHADE_GLOW} shadow={false} />
      <Bulb y={shBot + (h - shBot) * 0.42} r={clamp(R * 0.17, 0.3, 3)} on={on} spider={[h - (h - shBot) * 0.1, R * 0.7]} />
      <Glow at={[0, shBot + (h - shBot) * 0.5, 0]} on={on} intensity={8} distance={5} />
    </>
  )
}

/** params: power (intensidad, 18 por defecto; 5–8 en cuartos chicos) · tone 'neutral' (luz blanca en vez de cálida). */
export function CeilingLamp({ w, d, h, c, a, on, params }: MP) {
  const R = Math.min(w, d) / 2
  const flush = h <= R * 1.1 // plafón pegado al techo: aro y difusor de cristal opal
  const sh = Math.min(h - Math.min(2, h * 0.3), Math.max(R * 0.9, h * 0.45))
  const own = a !== deriveAccent(c)
  const [metal, cover] = useMemo(() => {
    if (flush) {
      const y = h * 0.5
      const dome: PP[] = Array.from({ length: 12 }, (_, i) => {
        const t = (i / 11) * (Math.PI / 2)
        return [R * 0.93 * Math.sin(t), y - y * Math.cos(t)]
      })
      return [lathe([[R * 0.9, y - h * 0.06], [R, y - h * 0.06, h * 0.05], [R, y + h * 0.16, h * 0.08], [R * 0.86, h, h * 0.1], [0, h]], { seg: 56 }), lathe([...dome, [R * 0.93, y + 0.1]], { seg: 56 })]
    }
    const neck = Math.max(R * 0.16, Math.min(1.6, R * 0.5))
    // campana: cuello estrecho que se abre en curva hasta el borde
    const bell: PP[] = Array.from({ length: 16 }, (_, i) => {
      const t = (i / 15) * (Math.PI / 2)
      return [neck + (R - 0.25 - neck) * Math.sin(t), sh - sh * 0.04 - (sh * 0.96 - 0.25) * (1 - Math.cos(t))]
    })
    const can = Math.min(R * 0.42, 6)
    const t = Math.min(2, h * 0.3)
    return [
      fuse([
        lathe([[0, h - t], [can * 0.4, h - t, 0.6], [can, h - 0.3, 1.2], [can, h], [0, h]], { seg: 36 }),
        rod([0, sh, 0], [0, h - t * 0.8, 0], Math.min(0.32, R * 0.1), { seg: 8 }),
        lathe([[0, sh * 0.9], [neck * 1.12, sh * 0.9, 0.3], [neck * 0.9, sh * 0.99, 0.6], [neck * 0.4, sh + Math.min(1.6, (h - sh) * 0.4), 0.8], [0, sh + Math.min(1.8, (h - sh) * 0.45)]], { seg: 28 }),
      ]),
      fuse([lathe(bell.reverse(), { seg: 56 }), hoop([0, 0.25, 0], R - 0.25, 0.25, { seg: 56, sides: 7 })]),
    ]
  }, [R, h, sh, flush])
  return (
    <>
      <Geo geometry={metal} at={O} c={c} m={isWoodColor(c) ? 'wood' : hslOf(c).l > 0.86 ? 'paint' : 'metal'} />
      {flush ? (
        <Geo geometry={cover} at={O} c={own ? a : '#fbf8f1'} m="ceramic" glow={on ? 1.3 : 0.03} gc={SHADE_GLOW} shadow={false} />
      ) : (
        <>
          <Geo geometry={cover} at={O} c={a} m="fabric" two glow={on ? 0.9 : 0} gc={SHADE_GLOW} shadow={false} />
          <Bulb y={sh * 0.45} r={clamp(R * 0.16, 0.3, 4)} on={on} />
        </>
      )}
      <Glow at={[0, Math.max(1, sh * 0.35), 0]} on={on} intensity={clamp(pNum(params, 'power', 18), 1, 40)} distance={8} color={pStr(params, 'tone', '') === 'neutral' ? '#fff0dc' : WARM} />
    </>
  )
}

/* ------------------------------------------------------------------ planta */
/** Tres portes según las proporciones: mata baja (peperomia), arbusto de cañas (ficus) y palma. `blobs` = frondosidad. */
export function Plant({ w, d, h, c, a, params }: MP) {
  const R = Math.min(w, d) / 2
  const potH = clamp(h * 0.28, Math.min(8, h * 0.45), 40)
  const slim = (h - potH) / (2 * R)
  const habit: PlantHabit = slim < 1.35 ? 'bushy' : h > 120 && w / h > 0.3 ? 'palm' : 'ficus'
  const density = clamp(pNum(params, 'blobs', 8) / 8, 0.5, 1.6)
  const clay = isTerracotta(a)
  const g = useMemo(() => {
    const pr = Math.max(0.3, Math.min(R * (habit === 'bushy' ? 0.82 : 0.68), potH * 0.98))
    const t = Math.min(0.9, pr * 0.1) // pared de la maceta
    const soilY = potH - Math.min(1.6, potH * 0.12)
    const pot = clay
      ? // barro: cono con collar ancho y plato
        fuse([
          lathe([[0, potH * 0.05], [pr * 0.66, potH * 0.05, 0.3], [pr * 0.9, potH * 0.74], [pr, potH * 0.74, 0.35], [pr, potH, 0.35], [pr - t * 1.3, potH, 0.35], [pr - t * 1.5, soilY - 0.5]], { seg: 48 }),
          lathe([[0, 0], [pr * 0.76, 0, 0.3], [pr * 0.84, potH * 0.1, 0.25], [pr * 0.78, potH * 0.1, 0.25], [pr * 0.72, potH * 0.04], [0, potH * 0.04]], { seg: 48 }),
        ])
      : // cerámica: cuenco cilíndrico de fondo redondo
        lathe([[0, 0], [pr * 0.72, 0, potH * 0.1], [pr * 0.93, potH * 0.45, potH * 0.3], [pr, potH, 0.45], [pr - t, potH, 0.35], [pr - t * 1.1, soilY - 0.5]], { seg: 48, round: 6 })
    const soil = lathe([[0, soilY + pr * 0.05], [pr * 0.5, soilY + pr * 0.035, 1], [pr - t, soilY - 0.1]], { seg: 32 }) // de dentro afuera: la cara mira arriba
    const f = foliage(habit, R, soilY, h - soilY, density, Math.round(w * 13 + h * 7))
    // al aire: el follaje toca los cuatro costados y el tope de la caja, sin bajar del borde más de lo que cuelga
    fitAll([...f.leaves, f.stems], { x: [-w / 2, w / 2], z: [-d / 2, d / 2], y: [soilY - potH * 0.12, h] })
    return { pot, soil, ...f }
  }, [R, w, d, h, potH, habit, density, clay])
  const tones = [c, tint(c, 0.72), tint(c, 1.35)]
  return (
    <>
      <Geo geometry={g.pot} at={O} c={a} m={clay ? 'terracotta' : isWoodColor(a) ? 'wood' : 'ceramic'} two />
      <Geo geometry={g.soil} at={O} c="#3a2a1f" m="terracotta" two />
      <Geo geometry={g.stems} at={O} c={habit === 'ficus' ? '#6d5a3c' : tint(c, 1.5)} m={habit === 'ficus' ? 'paint' : 'leaf'} />
      {g.leaves.map((l, i) => (
        <Geo key={i} geometry={l} at={O} c={tones[i]} m="leaf" two />
      ))}
    </>
  )
}

/* -------------------------------------------------------------------- alfombra */
/**
 * Piezas a paño, una junto a otra (nada se solapa): orilla en `c`, campo en `a` y un filete de `c` dentro del campo.
 * Si el acento no se eligió (sale solo del color), la alfombra es lisa con la orilla apenas más oscura.
 */
export function Rug({ w, d, h, c, a, params }: MP) {
  const round = pBool(params, 'round', false) || params?.shape === 'round'
  const plain = pBool(params, 'plain', false) // de un solo color: sin orilla ni flecos
  const own = !plain && a !== deriveAccent(c)
  const small = Math.min(w, d)
  const [edge, field, fringe] = useMemo(() => {
    const b = own ? clamp(small * 0.07, 0.3, 14) : clamp(small * 0.014, 0.2, 2.6)
    const bev = Math.min(0.35, h * 0.3)
    // cortes de fuera a dentro: orilla | campo | filete | campo
    const cuts = own && small > 40 ? [0, b, b * 1.75, b * 1.95] : [0, b]
    const lots: [BufferGeometry[], BufferGeometry[]] = [[], []]
    if (round) {
      const R = small / 2
      const sz = d / w
      const R0 = (sz > 1 ? w : w) / 2
      cuts.forEach((i0, k) => {
        const [ro, ri] = [R0 - (i0 * R0) / R, k + 1 < cuts.length ? R0 - (cuts[k + 1] * R0) / R : 0]
        lots[k % 2].push(lathe(ri > 0 ? [[ri, 0], [ro, 0, bev], [ro, h, bev], [ri, h, bev], [ri, 0]] : [[0, 0], [ro, 0, bev], [ro, h, bev], [0, h]], { seg: 72, sz, round: 3 }))
      })
      return [fuse(lots[0]), fuse(lots[1]), null]
    }
    const tassel = !plain && small >= 50 && Math.max(w, d) >= 80 ? 4 : 0
    const alongZ = d >= w // los flecos van en los lados menores
    const [bw, bd] = alongZ ? [w, d - 2 * tassel] : [w - 2 * tassel, d]
    cuts.forEach((i0, k) => {
      const i1 = cuts[k + 1]
      if (i1 === undefined) lots[k % 2].push(box([-bw / 2 + i0, bw / 2 - i0], [0, h], [-bd / 2 + i0, bd / 2 - i0], bev))
      else {
        // tira en inglete, tumbada en el piso
        const t = i1 - i0
        const parts = miterFrame(bw - 2 * i0, bd - 2 * i0, [[0, 0], [0, h - bev], [bev * 0.3, h - bev * 0.3], [bev, h], [t - bev, h], [t - bev * 0.3, h - bev * 0.3], [t, h - bev], [t, 0]])
        for (const p of parts) lots[k % 2].push(move(p, O, [-Math.PI / 2, 0, 0]))
      }
    })
    if (!tassel) return [fuse(lots[0]), fuse(lots[1]), null]
    const strands: BufferGeometry[] = []
    const side = alongZ ? bw : bd
    const n = Math.max(4, Math.round(side / 1.5))
    const y = Math.min(0.3, h * 0.35)
    for (const s of [-1, 1])
      for (let i = 0; i < n; i++) {
        const u = -side / 2 + 0.6 + ((side - 1.2) * i) / (n - 1)
        const lean = Math.sin(i * 12.9 + s) * 0.35
        const [z0, z1] = [((alongZ ? bd : bw) / 2 - 0.3) * s, ((alongZ ? d : w) / 2 - (i % 3 === 1 ? 0 : 0.35)) * s]
        const u1 = clamp(u + lean, -side / 2, side / 2)
        strands.push(alongZ ? rod([u, y, z0], [u1, y * 0.8, z1], y * 0.8, { rt: y * 0.5, seg: 4 }) : rod([z0, y, u], [z1, y * 0.8, u1], y * 0.8, { rt: y * 0.5, seg: 4 }))
      }
    return [fuse(lots[0]), fuse(lots[1]), fuse(strands)]
  }, [w, d, h, small, round, own, plain])
  return (
    <>
      <Geo geometry={edge} at={O} c={own ? c : tint(c, plain ? 0.95 : 0.82)} m="pile" />
      <Geo geometry={field} at={O} c={own ? a : c} m="pile" />
      {fringe && <Geo geometry={fringe} at={O} c={mix(own ? a : c, '#f4ecdc', 0.6)} m="cotton" shadow={false} />}
    </>
  )
}

/* ------------------------------------------------------------ espejo / cuadro */
export function Mirror(p: MP) {
  if (p.params?.style === 'beveled') return <BeveledMirror {...p} />
  return pBool(p.params, 'round', false) ? <RoundMirror {...p} /> : <FramedMirror {...p} />
}

/** Los cuatro listones de un marco moldurado: largueros horizontales y verticales, cada uno con su veta. */
function Moulding({ parts, c }: { parts: [BufferGeometry, BufferGeometry]; c: string }) {
  return (
    <>
      <Geo geometry={parts[0]} at={O} c={c} grain={0} />
      <Geo geometry={parts[1]} at={O} c={c} grain={1} />
    </>
  )
}
/** Moldura: canto exterior redondeado, lomo y caída en bisel hacia dentro. */
const moulding = (ft: number, Z: number, inner: number): [number, number][] => [
  [0, -Z],
  [0, Z * 0.55],
  [ft * 0.05, Z * 0.8],
  [ft * 0.16, Z * 0.95],
  [ft * 0.32, Z],
  [ft * 0.55, Z * 0.95],
  [ft * 0.9, Z * 0.62],
  [ft, Z * 0.5],
  [ft, inner],
]

function FramedMirror({ w, d, h, c }: MP) {
  const X = w / 2
  const Z = d / 2
  const ft = clamp(Math.min(w, h) * 0.06, Math.min(2, w * 0.2, h * 0.2), 5)
  const zg = -Z + d * 0.45 // cara del cristal
  const parts = useMemo(() => miterFrame(w, h, moulding(ft, Z, zg), h / 2), [w, h, ft, Z, zg])
  return (
    <>
      <Moulding parts={parts} c={c} />
      <Ex x={[-X + ft * 0.4, X - ft * 0.4]} y={[ft * 0.4, h - ft * 0.4]} z={[-Z, zg - 0.4]} c={tint(c, 0.5)} m="paint" />
      <Ex x={[-X + ft * 0.6, X - ft * 0.6]} y={[ft * 0.6, h - ft * 0.6]} z={[zg - 0.35, zg]} c="#eef2f3" m="mirror" r={0.05} shadow={false} />
    </>
  )
}

export function Picture({ w, d, h, c, a }: MP) {
  const X = w / 2
  const Z = d / 2
  const small = Math.min(w, h)
  const ft = clamp(small * 0.05, Math.min(1.5, small * 0.12), 4)
  const mt = clamp(small * 0.09, Math.min(2, small * 0.12), 8)
  const zm = Z * 0.1 // cara del paspartú
  const cut = Math.min(0.35, d * 0.12) // bisel de la ventana
  const [frame, mat] = useMemo(() => {
    const [mh, mv] = miterFrame(w - 2 * ft, h - 2 * ft, [[-ft * 0.2, zm], [mt - cut, zm], [mt, zm - cut]], h / 2)
    return [miterFrame(w, h, moulding(ft, Z, zm - 0.2), h / 2), fuse([mh, mv])]
  }, [w, h, ft, mt, Z, zm, cut])
  return (
    <>
      <Moulding parts={frame} c={c} />
      <Geo geometry={mat} at={O} c="#f6f3ec" m="paint" shadow={false} />
      <Ex x={[-X + ft * 0.4, X - ft * 0.4]} y={[ft * 0.4, h - ft * 0.4]} z={[-Z, zm - cut - Math.min(0.35, d * 0.12)]} c="#8a7a66" m="paint" />
      <ArtPrint w={w - 2 * (ft + mt - cut)} h={h - 2 * (ft + mt - cut)} at={[0, h / 2, zm - cut]} accent={a} seed={[w, h]} />
    </>
  )
}

/* -------------------------------------------------------------------- cortina */
export function Curtain({ w, d, h, c, a }: MP) {
  const X = w / 2
  const Z = d / 2
  const g = useMemo(() => {
    const k = Math.min(1, h / 40, w / 30, d / 6) // en cortinas diminutas los herrajes encogen
    const rodY = h - 2 * k
    const rr = 0.9 * k
    const panelW = w * 0.4
    const gap = Math.min(3, d * 0.3) // libra la repisa y la manilla de la ventana
    const amp = clamp(Z - gap / 2 - 0.1, 0.2, 8)
    const zr = Math.max(0, Z - 0.1 - amp) // eje de la barra y del paño
    const top = rodY - 2.1 * k
    const ringR = 1.45 * k
    const fin = 3.4 * k
    const rail: BufferGeometry[] = [rod([-X + fin * 0.6, rodY, zr], [X - fin * 0.6, rodY, zr], rr, { seg: 20 })]
    const ends: BufferGeometry[] = []
    for (const s of [-1, 1]) {
      // remate torneado: collarín y bellota
      const f = lathe([[0, 0], [rr * 1.5, 0, 0.1], [rr * 1.5, fin * 0.16, 0.1], [rr * 0.95, fin * 0.24], [rr * 0.95, fin * 0.32], [rr * 1.95, fin * 0.55, fin * 0.2], [rr * 1.5, fin * 0.86, fin * 0.16], [0, fin]], { seg: 28 })
      ends.push(move(f, [s * (X - fin), rodY, zr], [0, 0, (-s * Math.PI) / 2]))
      // soporte: roseta en la pared, brazo y abrazadera
      const bx = s * (X - fin - 2.2 * k)
      ends.push(move(lathe([[0, 0], [1.9 * k, 0, 0.2], [1.9 * k, 0.5 * k, 0.3], [0.7 * k, 0.9 * k, 0.3], [0, 0.9 * k]], { seg: 24 }), [bx, rodY, -Z], [Math.PI / 2, 0, 0]))
      ends.push(rod([bx, rodY, -Z], [bx, rodY, zr], 0.55 * k, { seg: 12 }))
      ends.push(rod([bx - 0.5 * k, rodY, zr], [bx + 0.5 * k, rodY, zr], rr * 1.4, { seg: 20 }))
    }
    const cloth: BufferGeometry[] = []
    const spans: [number, number, number][] = [[-X, -X + panelW, 1.3], [X - panelW, X, 4.1]]
    for (const [x0, x1, seed] of spans) {
      cloth.push(move(curtainPanel(x0, x1, 0, top, amp, seed), [0, 0, zr]))
      for (const x of curtainHooks(x0, x1, amp, seed)) {
        const rx = clamp(x, -X + fin + 0.4 * k, X - fin - 0.4 * k)
        rail.push(move(hoop([0, 0, 0], ringR, 0.17 * k, { seg: 18, sides: 6 }), [rx, rodY - ringR + rr + 0.15 * k, zr], [0, 0, Math.PI / 2]))
      }
    }
    return { rail: fuse(rail), ends: fuse(ends), cloth: fuse(cloth) }
  }, [X, Z, w, d, h])
  return (
    <>
      <Geo geometry={g.rail} at={O} c={CHROME} m="metal" />
      <Geo geometry={g.ends} at={O} c={a === deriveAccent(c) ? CHROME : a} m={isWoodColor(a) && a !== deriveAccent(c) ? 'wood' : 'metal'} />
      <Geo geometry={g.cloth} at={O} c={c} m="fabric" two />
    </>
  )
}

/* -------------------------------------------------------------------- zafacón */
export function TrashBin(p: MP) {
  return p.params?.style === 'oval' ? <OvalBin {...p} /> : <RoundBin {...p} />
}

function RoundBin({ w, d, h, c, a }: MP) {
  const R = w / 2
  const sz = d / w
  const lid = clamp(h * 0.12, Math.min(2.5, h * 0.3), 6)
  const g = useMemo(() => {
    const y = h - lid
    return {
      body: lathe([[0, 0.3], [R * 0.8, 0.3, 0.8], [R * 0.93, y - 0.3, 0.4], [0, y - 0.3]], { seg: 56, sz }),
      seam: lathe([[0, y - 0.6], [R * 0.9, y - 0.6], [R * 0.9, y + 0.3], [0, y + 0.3]], { seg: 40, sz }),
      lid: fuse([
        lathe([[0, y], [R, y, 0.4], [R, y + lid * 0.42, lid * 0.3], [R * 0.72, h - lid * 0.12, lid * 0.4], [0, h]], { seg: 56, sz, round: 6 }),
        lathe([[0, 0], [R * 0.86, 0, 0.3], [R * 0.86, 0.9, 0.3], [0, 0.9]], { seg: 40, sz }),
      ]),
      pedal: box([-R * 0.24, R * 0.24], [Math.min(0.8, h * 0.05), Math.min(2, h * 0.1)], [R * sz * 0.7, R * sz], 0.5),
    }
  }, [R, h, sz, lid])
  return (
    <>
      <Geo geometry={g.body} at={O} c={c} m={isSteel(c) ? 'steel' : 'plastic'} grain={1} />
      <Geo geometry={g.seam} at={O} c={DARK} m="plastic" shadow={false} />
      <Geo geometry={g.lid} at={O} c={a} m="plastic" />
      <Geo geometry={g.pedal} at={O} c={DARK} m="plastic" />
    </>
  )
}

/* -------------------------------------------------------------------- caja simple */
export function Box(p: MP) {
  if (p.params?.style === 'cart') return <KitchenCart {...p} />
  if (p.params?.style === 'airfryer') return <AirFryer {...p} />
  const { w, d, h, c } = p
  return <Ex x={[-w / 2, w / 2]} y={[0, h]} z={[-d / 2, d / 2]} c={c} m={isWoodColor(c) ? 'wood' : 'paint'} r={Math.min(isWoodColor(c) ? 0.8 : 3, Math.min(w, d, h) * 0.18)} />
}
