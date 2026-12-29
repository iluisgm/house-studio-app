/**
 * CONTRATO CENTRAL DE DATOS — House Studio
 * ---------------------------------------------------------------------------
 * Reglas globales (todos los módulos las respetan):
 *  - TODAS las medidas del dominio están en CENTÍMETROS.
 *  - El plano es 2D: x → derecha, y → abajo (igual que SVG / pantalla).
 *  - En 3D: X = plan.x, Z = plan.y, Y = altura. (ver core/units.ts)
 *  - Ángulos en GRADOS, sentido horario visto desde arriba (igual que SVG rotate()).
 *  - Este archivo es propiedad del orquestador: NO cambiar firmas existentes.
 *    Se pueden AGREGAR campos opcionales si hace falta (avisar en el reporte).
 */

export type Id = string

export interface Vec2 {
  x: number
  y: number
}

/* ------------------------------------------------------------------ CASA */

export interface Wall {
  id: Id
  /** Extremos del eje central de la pared (cm). */
  a: Vec2
  b: Vec2
  /** Grosor (cm). Típico 10–15. */
  thickness: number
  /** Altura (cm). */
  height: number
  /** Color de pintura (hex). Si falta se usa house.wallColor. */
  color?: string
}

export type OpeningType = 'door' | 'window'

export interface Opening {
  id: Id
  wallId: Id
  type: OpeningType
  /** Distancia (cm) desde wall.a hasta el CENTRO del hueco, medida sobre el eje de la pared. */
  offset: number
  width: number
  height: number
  /** Altura del antepecho sobre el piso (cm). Puertas = 0. */
  sill: number
  /** Estilo visual. */
  style?: 'hinged' | 'sliding' | 'open' | 'fixed'
  /** Puerta: lado hacia el que abre / bisagra. */
  flip?: boolean
  hingeLeft?: boolean
  /** Color del marco (hex). */
  color?: string
}

export type FloorMaterialId = 'marble' | 'wood' | 'tile' | 'concrete' | 'carpet' | 'vinyl'

export interface RoomSettings {
  name?: string
  floor?: FloorMaterialId
  floorColor?: string
  /** Acabado de las paredes por el lado de ESTA habitación. Sin valor = pintura (Wall.color). */
  wallFinish?: 'bathTile'
}

/** Habitación DERIVADA de las paredes (no se guarda; ver core/geometry/rooms.ts). */
export interface Room {
  /** Clave estable: ids de pared ordenados y unidos con "|". */
  id: string
  polygon: Vec2[]
  wallIds: Id[]
  /** Área en m². */
  area: number
  centroid: Vec2
}

/* ------------------------------------------------------------- CATÁLOGO */

/** Tipos de modelo procedural disponibles (ver models/FurnitureModel.tsx). */
export const MODEL_KINDS = [
  'box',
  'sofa',
  'armchair',
  'chair',
  'stool',
  'table',
  'coffeeTable',
  'desk',
  'bed',
  'nightstand',
  'dresser',
  'wardrobe',
  'cabinet',
  'wallCabinet',
  'shelving',
  'bookcase',
  'tvStand',
  'tv',
  'fridge',
  'stove',
  'microwave',
  'kitchenCounter',
  'kitchenSink',
  'washer',
  'toilet',
  'bathSink',
  'shower',
  'bathtub',
  'floorLamp',
  'tableLamp',
  'ceilingLamp',
  'plant',
  'rug',
  'mirror',
  'picture',
  'curtain',
  'airConditioner',
  'fan',
  'officeChair',
  'monitor',
  'waterDispenser',
  'trashBin',
  'ottoman',
  'shoeRack',
  'bathAccessory',
] as const
export type ModelKind = (typeof MODEL_KINDS)[number]

export const CATEGORY_IDS = [
  'living',
  'bedroom',
  'kitchen',
  'bathroom',
  'office',
  'storage',
  'lighting',
  'decor',
  'appliances',
  'shelves',
  'custom',
] as const
export type CategoryId = (typeof CATEGORY_IDS)[number]

export type Mount = 'floor' | 'wall' | 'ceiling'

export interface CatalogItem {
  id: Id
  name: string
  category: CategoryId
  kind: ModelKind
  /** Medidas reales en cm: ancho (X local), fondo (Z local), alto (Y). */
  width: number
  depth: number
  height: number
  color: string
  /** Color secundario opcional (cojines, tablero, etc.). */
  accent?: string
  mount: Mount
  /** Altura por defecto sobre el piso (cm) para objetos de pared. */
  elevation?: number
  /** true si emite luz (lámparas). */
  emitsLight?: boolean
  brand?: string
  url?: string
  price?: number
  /** true = medidas típicas/aproximadas; verificar con la tienda. */
  approx?: boolean
  tags?: string[]
  /** Parámetros libres para el modelo procedural (p.ej. { doors: 2, drawers: 3 }). */
  params?: Record<string, number | string | boolean>
  /** Catálogo compartido (agregado desde el chat): fecha ISO en que se agregó. */
  addedAt?: string
  /** true = ningún modelo 3D encaja bien; se usó el más parecido y conviene revisarlo. */
  needsReview?: boolean
  /** Nota corta (de dónde salen las medidas, qué falta verificar…). */
  note?: string
}

/** Objeto colocado en la casa. Autocontenido (copia medidas del catálogo para poder editarlas). */
export interface PlacedItem {
  id: Id
  catalogId?: Id
  name: string
  kind: ModelKind
  width: number
  depth: number
  height: number
  /** Centro de la huella en el plano (cm). */
  x: number
  y: number
  /** Base del objeto sobre el piso (cm). 0 para objetos de piso. */
  elevation: number
  /** Grados, horario visto desde arriba. A 0° el FRENTE mira hacia +y del plano (+Z en 3D). */
  rotation: number
  color: string
  accent?: string
  mount: Mount
  emitsLight?: boolean
  /** Estado del interruptor para lámparas; undefined = sigue environment.lights. */
  lightOn?: boolean
  locked?: boolean
  params?: Record<string, number | string | boolean>
}

/* --------------------------------------------------------------- CLOSET */

export const CLOSET_MODULE_TYPES = [
  'shelf', // tablilla horizontal
  'rod', // tubo para perchas (zona de colgado)
  'drawers', // gavetero
  'shoeRack', // zapatera (repisas inclinadas/rectas)
  'divider', // panel vertical divisor
  'basket', // canasta / cesta extraíble
  'cubby', // cubos / nichos
] as const
export type ClosetModuleType = (typeof CLOSET_MODULE_TYPES)[number]

/**
 * Material / sistema del módulo (cómo se DIBUJA; las medidas no cambian):
 *  - board   = tablero (melamina/madera). Valor por defecto.
 *  - wire    = rejilla metálica (alambre recubierto, típicamente blanco) o tubo metálico (racks negros).
 *              shelf → repisa de rejilla · rod → repisa de rejilla con tubo integrado debajo ·
 *              shoeRack → niveles de rejilla · basket/cubby → canastas de alambre apilables ·
 *              divider → par de postes metálicos (frente y fondo) en vez de panel.
 *  - fabric  = tela (organizador colgante: cubby/basket de tela que cuelga de un tubo).
 *  - plastic = plástico (cajas/gavetas apilables).
 */
export type ClosetMaterial = 'board' | 'wire' | 'fabric' | 'plastic'

export type ClosetFill ='none' | 'shirts' | 'long' | 'pants' | 'folded' | 'shoes' | 'boxes' | 'suitcases' | 'bags'

/**
 * Módulo del closet. Su caja (x, y, width, height) está en la ELEVACIÓN FRONTAL:
 *  - x: cm desde la cara interior izquierda del closet hasta el borde izquierdo del módulo.
 *  - y: cm desde el piso hasta el borde INFERIOR del módulo.
 * rod: la caja es la zona de colgado; el tubo va arriba de la caja.
 * shelf: height = grosor de la tablilla. divider: width = grosor del panel.
 */
export interface ClosetModule {
  id: Id
  type: ClosetModuleType
  x: number
  y: number
  width: number
  height: number
  /** Fondo (cm). Si falta usa el fondo interior del closet. */
  depth?: number
  /** drawers: nº de gavetas · shoeRack: nº de niveles · cubby: nº de filas. */
  count?: number
  /** cubby: nº de columnas. */
  columns?: number
  /** Contenido de ejemplo para visualizar capacidad. */
  fill?: ClosetFill
  color?: string
  label?: string
  /** Material con que se dibuja. Si falta = 'board'. */
  material?: ClosetMaterial
  /** Módulos con el mismo groupId se mueven/duplican/eliminan juntos (p. ej. las piezas de un producto). */
  groupId?: Id
  /** Id del producto de referencia del que proviene (closet/products.ts). */
  productId?: Id
}

export interface ClosetDesign {
  id: Id
  name: string
  /** Ancho interior total, de pared a pared (cm). */
  width: number
  /** Profundidad (cm). */
  depth: number
  /** Altura piso → techo (cm). */
  height: number
  /**
   * "Subtecho": altura piso → cara inferior del maletero (cm). null = sin maletero.
   * El maletero es el compartimento superior (sobre el tubo de perchas) para maletas.
   */
  loftHeight: number | null
  /** Ancho de la columna / perfil vertical del marco frontal (cm). */
  columnWidth: number
  /**
   * De qué lado está la columna del marco. El lado con columna es un costado LIBRE
   * (marco/panel, no pared del cuarto); el lado sin columna es pared. Por defecto 'left'.
   */
  columnSide?: 'left' | 'right' | 'both' | 'none'
  /** Grosor de tableros (cm). */
  panelThickness: number
  doors: 'none' | 'sliding' | 'hinged'
  /** Color del marco/estructura y de los tableros. */
  frameColor: string
  boardColor: string
  wallColor: string
  modules: ClosetModule[]
}

/* ------------------------------------------------------------- PROYECTO */

export type LightsMode = 'auto' | 'on' | 'off'

export interface Environment {
  /** Hora del día 0–24 (decimal). 13.5 = 1:30 pm. */
  timeOfDay: number
  /** Hacia dónde queda el norte en el plano, grados horarios desde "arriba" (−y). */
  northDeg: number
  /** Luces interiores: auto = se encienden de noche. */
  lights: LightsMode
}

export interface House {
  walls: Wall[]
  openings: Opening[]
  items: PlacedItem[]
  roomSettings: Record<string, RoomSettings>
  /** Valores por defecto para paredes nuevas. */
  wallHeight: number
  wallThickness: number
  wallColor: string
  defaultFloor: FloorMaterialId
}

export interface Project {
  version: 1
  id: Id
  name: string
  house: House
  closets: ClosetDesign[]
  environment: Environment
  /** Objetos a medida creados por el usuario o por la IA. */
  customCatalog: CatalogItem[]
}

/* ------------------------------------------------------------------- UI */

export type AppMode = 'house' | 'closet'
export type ViewMode = '2d' | '3d' | 'split'
export type Tool = 'select' | 'wall' | 'door' | 'window' | 'measure'
export type WallView = 'full' | 'cutaway' | 'low' | 'pointer'
export type CameraMode = 'orbit' | 'walk' | 'top'

export type Selection =
  | { type: 'wall'; id: Id }
  | { type: 'opening'; id: Id }
  | { type: 'item'; id: Id }
  | { type: 'room'; id: string }
  | { type: 'closetModule'; id: Id }
  | null
