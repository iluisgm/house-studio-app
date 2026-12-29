import { memo, useMemo } from 'react'
import type { ComponentType } from 'react'
import type { ModelKind } from '../core/types'
import { AirConditioner, Fan, Fridge, Microwave, Monitor, Stove, Tv, Washer, WaterDispenser } from './appliances'
import { CapsuleMirror, OpenWardrobe, PipeVanity, Trones } from './ikea'
import { ArchMirror, FlipVanity, FloatingDresser } from './tocadores'
import { HoopShelf, IronShelf, MeshStep, MixedCabinet, PegShelf, RattanShelf } from './ikeaPared'
import { BarStool, BentwoodChair, DrawerBox, HexPouf, PlainVanity, RailSystem, TrayTable, Uplight } from './ikeaSala'
import { BathAccessory } from './bath'
import { Box, CeilingLamp, Curtain, FloorLamp, Mirror, Picture, Plant, Rug, TableLamp, TrashBin } from './decor'
import { Bathtub, BathSink, KitchenCounter, KitchenSink, Shower, Toilet } from './kitchenBath'
import { deriveAccent, HLBox, HLCtx } from './kit'
import type { MP } from './kit'
import { Armchair, Chair, OfficeChair, Ottoman, Sofa, Stool } from './seating'
import { Bookcase, Cabinet, Dresser, Shelving, ShoeRack, Wardrobe, WallCabinet } from './storage'
import { Bed, CoffeeTable, Desk, Nightstand, Table, TvStand } from './tables'

export interface FurnitureModelProps {
  kind: ModelKind
  /** cm */
  width: number
  depth: number
  height: number
  color: string
  accent?: string
  params?: Record<string, number | string | boolean>
  /** Lamparas: encendida o no. */
  lightOn?: boolean
  /** Resaltado: 'selected' | 'collision' | 'ghost' (pre-colocacion). */
  highlight?: 'selected' | 'collision' | 'ghost' | null
}

/** kind → componente. Cualquier kind desconocido cae en `box`. */
const MODELS: Record<ModelKind, ComponentType<MP>> = {
  box: memo(Box),
  sofa: memo(Sofa),
  armchair: memo(Armchair),
  chair: memo(Chair),
  stool: memo(Stool),
  table: memo(Table),
  coffeeTable: memo(CoffeeTable),
  desk: memo(Desk),
  bed: memo(Bed),
  nightstand: memo(Nightstand),
  dresser: memo(Dresser),
  wardrobe: memo(Wardrobe),
  cabinet: memo(Cabinet),
  wallCabinet: memo(WallCabinet),
  shelving: memo(Shelving),
  bookcase: memo(Bookcase),
  tvStand: memo(TvStand),
  tv: memo(Tv),
  fridge: memo(Fridge),
  stove: memo(Stove),
  microwave: memo(Microwave),
  kitchenCounter: memo(KitchenCounter),
  kitchenSink: memo(KitchenSink),
  washer: memo(Washer),
  toilet: memo(Toilet),
  bathSink: memo(BathSink),
  shower: memo(Shower),
  bathtub: memo(Bathtub),
  floorLamp: memo(FloorLamp),
  tableLamp: memo(TableLamp),
  ceilingLamp: memo(CeilingLamp),
  plant: memo(Plant),
  rug: memo(Rug),
  mirror: memo(Mirror),
  picture: memo(Picture),
  curtain: memo(Curtain),
  airConditioner: memo(AirConditioner),
  fan: memo(Fan),
  officeChair: memo(OfficeChair),
  monitor: memo(Monitor),
  waterDispenser: memo(WaterDispenser),
  trashBin: memo(TrashBin),
  ottoman: memo(Ottoman),
  shoeRack: memo(ShoeRack),
  bathAccessory: memo(BathAccessory),
}

/** Productos con forma propia: `tipo:params.style`. Si el estilo no está aquí, decide el modelo general del tipo. */
const STYLED: Record<string, ComponentType<MP>> = {
  'shoeRack:trones': memo(Trones),
  'shelving:openWardrobe': memo(OpenWardrobe),
  'shelving:railSystem': memo(RailSystem),
  'shelving:drawerBox': memo(DrawerBox),
  'desk:pipe': memo(PipeVanity),
  'desk:plain': memo(PlainVanity),
  'mirror:capsule': memo(CapsuleMirror),
  'armchair:bentwood': memo(BentwoodChair),
  'chair:barStool': memo(BarStool),
  'ottoman:hex': memo(HexPouf),
  'table:tray': memo(TrayTable),
  'floorLamp:uplight': memo(Uplight),
  'shelving:meshStep': memo(MeshStep),
  'shelving:hoopShelf': memo(HoopShelf),
  'shelving:pegShelf': memo(PegShelf),
  'shelving:ironShelf': memo(IronShelf),
  'shelving:rattan': memo(RattanShelf),
  'wallCabinet:mixedDoors': memo(MixedCabinet),
  'mirror:arch': memo(ArchMirror),
  'dresser:floating': memo(FloatingDresser),
  'box:flipVanity': memo(FlipVanity),
}

/** Acento por defecto cuando el catálogo no lo define y derivarlo del color no tiene sentido. */
const DEFAULT_ACCENT: Partial<Record<ModelKind, string>> = {
  plant: '#b8734b',
  waterDispenser: '#3b8ee8',
  bed: '#8fa8c4',
  tv: '#2b2e35',
}

/**
 * Modelo procedural de un mueble. CONTRATO:
 *  - Unidades: cm (se renderiza dentro de <SceneCm>).
 *  - Ocupa la caja x en [-w/2, w/2], y en [0, h], z en [-d/2, d/2]. Base en y=0.
 *  - El FRENTE mira a +Z. La posicion/rotacion la pone quien lo usa.
 *  - lightOn undefined = apagada.
 */
function FurnitureModel({ kind, width, depth, height, color, accent, params, lightOn, highlight }: FurnitureModelProps) {
  const w = Math.max(1, width)
  const d = Math.max(1, depth)
  const h = Math.max(1, height)
  const a = useMemo(() => accent ?? DEFAULT_ACCENT[kind] ?? deriveAccent(color), [accent, kind, color])
  const Comp = STYLED[`${kind}:${params?.style}`] ?? MODELS[kind] ?? MODELS.box
  const hl = highlight ?? null
  return (
    <HLCtx.Provider value={hl}>
      <Comp w={w} d={d} h={h} c={color} a={a} params={params} on={!!lightOn} />
      {hl === 'selected' || hl === 'collision' ? <HLBox w={w} h={h} d={d} mode={hl} /> : null}
    </HLCtx.Provider>
  )
}

export default memo(FurnitureModel)
