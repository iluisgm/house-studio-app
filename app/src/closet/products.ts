import type { ClosetFill, ClosetModule } from '../core/types'

/**
 * PRODUCTOS DE REFERENCIA para el closet (propiedad del orquestador).
 * Productos reales (organizadores, racks, canastas) descritos como un grupo de módulos
 * para poder probarlos a escala dentro del closet antes de comprarlos.
 *
 * OJO con las medidas: sólo el VIPEK viene de la tabla de la ficha.
 * Amazon no permite lectura automática, así que el resto sale de listados de otras tiendas
 * o de medidas típicas y va marcado `approx: true` con su nota. Confirmar en la ficha.
 */
/* ---------------------------------------------------------------- tiendas (subcatálogos) */

/** Tienda o fabricante de donde sale el producto. Para sumar otra (p. ej. IKEA), añadirla aquí. */
export type StoreId = 'amazon'

export interface ProductStore {
  id: StoreId
  name: string
  /** Página principal de la tienda (enlace de crédito). */
  url: string
  /** Una frase sobre qué se encuentra ahí. */
  blurb: string
  /** Crédito y aviso que se muestran al ver su subcatálogo. */
  credit: string
}

export const PRODUCT_STORES: ProductStore[] = [
  {
    id: 'amazon',
    name: 'Amazon',
    url: 'https://www.amazon.com',
    blurb: 'Racks, organizadores colgantes, canastas y cajas de varias marcas.',
    credit:
      'Productos vendidos en Amazon.com. Los nombres de producto, marcas y enlaces pertenecen a Amazon y a cada fabricante; aquí sólo se usan para identificarlos.',
  },
]

/** Aviso general de la sección: House Studio no tiene relación comercial con las tiendas. */
export const STORES_DISCLAIMER =
  'House Studio no está afiliado ni patrocinado por estas tiendas o marcas. Los modelos 3D son aproximaciones propias hechas a partir de las medidas publicadas; confirma la ficha antes de comprar.'

export const getStore = (id: StoreId) => PRODUCT_STORES.find((s) => s.id === id)

export interface ClosetProduct {
  id: string
  name: string
  brand: string
  /** Tienda donde se vende (subcatálogo en el que aparece). */
  store: StoreId
  /** Enlace a la ficha del producto. */
  url: string
  /** Medidas totales del producto en cm (ancho × fondo × alto). */
  width: number
  depth: number
  height: number
  description: string
  /**
   * Cómo se instala:
   *  floor = se apoya en el piso (y = 0) · rod = cuelga de un tubo existente ·
   *  shelf = va sobre una repisa o el piso (apilable).
   */
  mount: 'floor' | 'rod' | 'shelf'
  /** Color principal (hex). */
  color: string
  /**
   * Piezas que lo componen. Coordenadas RELATIVAS a la esquina inferior izquierda
   * del producto: x desde su borde izquierdo, y desde su base. Misma convención de
   * caja que ClosetModule. Al añadirlo se desplazan a la posición elegida y reciben
   * un groupId común y productId = id del producto.
   */
  modules: Omit<ClosetModule, 'id' | 'groupId' | 'productId'>[]
  /** true = alguna medida es aproximada / no confirmada en la ficha. */
  approx?: boolean
  note?: string
}

type Part = ClosetProduct['modules'][number]

const BLACK = '#26262a'
const WHITE = '#f4f4f2'
const POST = 2.5

/** Par de postes metálicos (frente y fondo). */
const post = (x: number, height: number, depth: number, color: string, y = 0): Part => ({
  type: 'divider',
  x,
  y,
  width: POST,
  height,
  depth,
  material: 'wire',
  color,
})
/** Repisa de rejilla. */
const wireShelf = (x: number, y: number, width: number, depth: number, color: string, fill?: ClosetFill): Part => ({
  type: 'shelf',
  x,
  y,
  width,
  height: 2,
  depth,
  material: 'wire',
  color,
  fill,
})
/** Tubo de colgar (la caja es la zona de colgado; el tubo va arriba). */
const rod = (x: number, y: number, width: number, height: number, depth: number, color: string, fill: ClosetFill): Part => ({
  type: 'rod',
  x,
  y,
  width,
  height,
  depth,
  color,
  fill,
})

export const CLOSET_PRODUCTS: ClosetProduct[] = [
  {
    id: 'vipek_v5_medium',
    name: 'VIPEK V5 Medium — rack de ropa',
    brand: 'VIPEK',
    url: 'https://www.amazon.com/dp/B09CTHYG3Z',
    store: 'amazon',
    width: 144,
    depth: 40,
    height: 194,
    description: 'Rack metálico independiente de 3 torres con tubos y repisas de rejilla ajustables.',
    mount: 'floor',
    color: BLACK,
    modules: [
      post(0, 194, 40, BLACK),
      post(46, 194, 40, BLACK),
      post(95.5, 194, 40, BLACK),
      post(141.5, 194, 40, BLACK),
      // torre izquierda: repisa arriba, doble colgado, repisa abajo
      wireShelf(2.5, 190, 43.5, 40, BLACK),
      rod(2.5, 100, 43.5, 85, 40, BLACK, 'shirts'),
      rod(2.5, 12, 43.5, 82, 40, BLACK, 'pants'),
      wireShelf(2.5, 8, 43.5, 40, BLACK),
      // centro: repisa + tubo para prendas largas
      wireShelf(48.5, 168, 47, 40, BLACK),
      rod(48.5, 12, 47, 152, 40, BLACK, 'long'),
      wireShelf(48.5, 8, 47, 40, BLACK),
      // torre derecha: repisa arriba, colgado corto y 3 repisas abajo
      wireShelf(98, 190, 43.5, 40, BLACK),
      rod(98, 100, 43.5, 85, 40, BLACK, 'shirts'),
      wireShelf(98, 72, 43.5, 40, BLACK, 'folded'),
      wireShelf(98, 40, 43.5, 40, BLACK, 'folded'),
      wireShelf(98, 8, 43.5, 40, BLACK, 'shoes'),
    ],
    note: 'Medidas totales de la tabla de la ficha: 56.7" × 15.7" × 76.4". Las versiones V5 (175 cm) y V5 Plus (217 cm) son más anchas. La posición de repisas y tubos es ajustable; esta es una configuración típica.',
  },
  {
    id: 'ulif_expandible_blanco',
    name: 'Ulif — sistema expandible blanco',
    brand: 'Ulif',
    url: 'https://www.amazon.com/dp/B0BRQ96N8Q',
    store: 'amazon',
    width: 147,
    depth: 37,
    height: 181,
    description: 'Torre central de repisas de rejilla blanca con tubos telescópicos a ambos lados, de pared a pared.',
    mount: 'floor',
    color: WHITE,
    modules: [
      post(43.5, 181, 37, WHITE),
      post(101, 181, 37, WHITE),
      // torre central (repisas de 60 × 37 cm)
      wireShelf(46, 177, 55, 37, WHITE, 'boxes'),
      wireShelf(46, 142, 55, 37, WHITE, 'folded'),
      wireShelf(46, 107, 55, 37, WHITE, 'folded'),
      wireShelf(46, 72, 55, 37, WHITE, 'boxes'),
      wireShelf(46, 37, 55, 37, WHITE, 'folded'),
      wireShelf(46, 4, 55, 37, WHITE, 'shoes'),
      // izquierda: prendas largas · derecha: doble colgado
      rod(0, 20, 43.5, 158, 37, WHITE, 'long'),
      rod(103.5, 96, 43.5, 82, 37, WHITE, 'shirts'),
      rod(103.5, 8, 43.5, 82, 37, WHITE, 'shirts'),
    ],
    approx: true,
    note: 'Dibujado a 147 cm de ancho. El ANCHO MÍNIMO está por confirmar: los listados de otras tiendas no coinciden (entre 119 y 180 cm de mínimo, hasta ~268 cm). Alto 71.2" y fondo 14.5" según esos listados.',
  },
  {
    id: 'onbrill_tubo_industrial',
    name: 'ONBRILL — rack de tubo industrial',
    brand: 'ONBRILL',
    url: 'https://www.amazon.com/dp/B0F1SZWCZC',
    store: 'amazon',
    width: 155,
    depth: 30,
    height: 225,
    description: 'Rack negro de tubo anclado a pared y piso: torre de 6 repisas al centro y doble colgado a cada lado.',
    mount: 'floor',
    color: BLACK,
    modules: [
      post(0, 225, 30, BLACK),
      post(48, 225, 30, BLACK),
      post(104.5, 225, 30, BLACK),
      post(152.5, 225, 30, BLACK),
      rod(2.5, 115, 45.5, 95, 30, BLACK, 'shirts'),
      rod(2.5, 12, 45.5, 95, 30, BLACK, 'shirts'),
      wireShelf(50.5, 212, 54, 30, BLACK, 'suitcases'),
      wireShelf(50.5, 172, 54, 30, BLACK, 'boxes'),
      wireShelf(50.5, 132, 54, 30, BLACK, 'folded'),
      wireShelf(50.5, 92, 54, 30, BLACK, 'bags'),
      wireShelf(50.5, 52, 54, 30, BLACK, 'boxes'),
      wireShelf(50.5, 12, 54, 30, BLACK, 'shoes'),
      rod(107, 115, 45.5, 95, 30, BLACK, 'shirts'),
      rod(107, 12, 45.5, 95, 30, BLACK, 'pants'),
    ],
    approx: true,
    note: 'Medidas de listados de otras tiendas para modelos ONBRILL parecidos: ~155 cm de ancho mínimo (se expande), 30 cm de fondo y 225 cm de alto. Con ese alto no entra bajo un maletero. Confirmar el modelo exacto en la ficha.',
  },
  {
    id: 'sakugi_estante_5',
    name: 'Sakugi — estante metálico 5 niveles',
    brand: 'Sakugi',
    url: 'https://www.amazon.com/dp/B0D5CKB5CT',
    store: 'amazon',
    width: 84,
    depth: 32,
    height: 183,
    description: 'Estante independiente de 5 repisas de rejilla con patas niveladoras.',
    mount: 'floor',
    color: BLACK,
    modules: [
      post(0, 183, 32, BLACK),
      post(81.5, 183, 32, BLACK),
      wireShelf(2.5, 179, 79, 32, BLACK, 'boxes'),
      wireShelf(2.5, 136, 79, 32, BLACK, 'folded'),
      wireShelf(2.5, 93, 79, 32, BLACK, 'folded'),
      wireShelf(2.5, 50, 79, 32, BLACK, 'bags'),
      wireShelf(2.5, 8, 79, 32, BLACK, 'shoes'),
    ],
    approx: true,
    note: 'Sakugi vende varios tamaños; usé el más común en otros listados: 33.1" × 12.6" × 72". También existen 18" × 12" × 56" (46 × 31 × 143 cm) y 47.2" × 12.6" × 60" (120 × 32 × 153 cm). Confirmar cuál es el de la ficha.',
  },
  {
    id: 'amazonbasics_colgante_6',
    name: 'Amazon Basics — organizador colgante 6 niveles',
    brand: 'Amazon Basics',
    url: 'https://www.amazon.com/dp/B07JWZ889K',
    store: 'amazon',
    width: 30,
    depth: 28,
    height: 113,
    description: 'Organizador de tela gris con 6 compartimentos; cuelga del tubo con dos ganchos.',
    mount: 'rod',
    color: '#8f8f8b',
    modules: [{ type: 'cubby', x: 0, y: 0, width: 30, height: 113, depth: 28, count: 6, columns: 1, material: 'fabric', color: '#8f8f8b', fill: 'folded' }],
    approx: true,
    note: 'Medida de un listado externo (11.8" × 11" × 44.5"). Otros organizadores de 6 niveles miden hasta 122 cm de alto. Ocupa unos 30 cm del tubo.',
  },
  {
    id: 'storageworks_colgante_6',
    name: 'StorageWorks — colgante 6 niveles (separable 3+3)',
    brand: 'StorageWorks',
    url: 'https://www.amazon.com/dp/B0CF9T9RZF',
    store: 'amazon',
    width: 30.5,
    depth: 30.5,
    height: 122.5,
    description: 'Organizador de tela crema; con cremallera se divide en dos de 3 niveles para colgar lado a lado.',
    mount: 'rod',
    color: '#e9e2d3',
    modules: [
      { type: 'cubby', x: 0, y: 61.5, width: 30.5, height: 61, depth: 30.5, count: 3, columns: 1, material: 'fabric', color: '#e9e2d3', fill: 'bags' },
      { type: 'cubby', x: 0, y: 0, width: 30.5, height: 61, depth: 30.5, count: 3, columns: 1, material: 'fabric', color: '#e9e2d3', fill: 'folded' },
    ],
    approx: true,
    note: 'Medida de listados externos: 12" × 12" × 48.25" (otro listado da 12.4" × 12.4" × 42.9"). Desagrupa para colgar las dos mitades una al lado de la otra.',
  },
  {
    id: 'yociyoga_canastas_6',
    name: 'Yociyoga — canastas de alambre apilables (6)',
    brand: 'Yociyoga',
    url: 'https://www.amazon.com/dp/B0DHZ95482',
    store: 'amazon',
    width: 40,
    depth: 30,
    height: 132,
    description: 'Canastas negras de alambre con frente abierto, apilables o separables, para ropa doblada.',
    mount: 'shelf',
    color: BLACK,
    modules: [{ type: 'cubby', x: 0, y: 0, width: 40, height: 132, depth: 30, count: 6, columns: 1, material: 'wire', color: BLACK, fill: 'folded' }],
    approx: true,
    note: 'No encontré la medida por canasta confirmada; usé 15.7" × 11.8" × 8.7" (40 × 30 × 22 cm) de un listado externo, por 6 canastas. Cambia "filas" si compras otro número.',
  },
  {
    id: 'cajas_plasticas_4',
    name: 'Cajas plásticas apilables (4)',
    brand: 'Genérico',
    url: 'https://www.amazon.com/dp/B0CHVKCWS7',
    store: 'amazon',
    width: 43,
    depth: 33,
    height: 76,
    description: 'Gavetas plásticas blancas plegables con frente abierto; se apilan sobre el piso o una repisa.',
    mount: 'shelf',
    color: WHITE,
    modules: [{ type: 'cubby', x: 0, y: 0, width: 43, height: 76, depth: 33, count: 4, columns: 1, material: 'plastic', color: WHITE, fill: 'folded' }],
    approx: true,
    note: 'Sin medida de ficha: usé la típica de este tipo de caja (≈ 43 × 33 × 19 cm cada una). Confirmar antes de comprar.',
  },
]

export const getClosetProduct = (id: string) => CLOSET_PRODUCTS.find((p) => p.id === id)
