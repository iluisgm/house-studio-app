import type { CatalogItem } from '../../../core/types'

/**
 * IKEA República Dominicana — categoría "Estantes de pared y almacenaje" (80 resultados, leída el 2026-11-11):
 * https://www.ikea.com.do/es/rooms/dormitorio/organizacion-en-el-dormitorio/estantes-de-pared-y-almacenaje
 *
 * Ancho y fondo salen del título de cada producto (pulgadas → cm). Lo que el título no da (cuánto bajan los
 * soportes) es una estimación por tipo de soporte: esos artículos llevan `approx: true`.
 * No incluidos: la escuadra FÖRLÄGGARE suelta, las combinaciones FJÄLLBO y FÄRGSÄTTARE (sin medidas en la
 * lista) y un duplicado de BURHULT/SIBBHULT. La LACK estantería de pared blanca ya estaba en storage.ts.
 */

const IN = (v: number) => Math.round(v * 2.54)
const PD = 'https://www.ikea.com.do/es/pd/'

const C = {
  blanco: '#f4f4f2',
  marronNegro: '#3b302b',
  alamo: '#d9b98a',
  alamoBlanco: '#e3d8c6',
  antracita: '#2f3033',
  niquel: '#c9ccd0',
  roble: '#d8c2a0',
  lackNegro: '#2b2724',
  negroAzul: '#22283a',
  rojo: '#b3302a',
}

/** Soporte → tipo de dibujo y cuánto baja (cm, estimado de las fotos). */
const BRACKETS = {
  SIBBHULT: { bracket: 'l', drop: 13 },
  SANDSHULT: { bracket: 'diag', drop: 19 },
  KROKSHULT: { bracket: 'deco', drop: 20 },
  RAMSHULT: { bracket: 'block', drop: 14 },
  TOMTHULT: { bracket: 'l', drop: 16 },
  GRANHULT: { bracket: 'cap', drop: 12 },
  PERSHULT: { bracket: 'hang', drop: 20 },
  FÖRLÄGGARE: { bracket: 'loop', drop: 25 },
} as const
type BracketName = keyof typeof BRACKETS

/** Tablas: grosor (cm). BERGSHULT 1" = 2,5 cm según la ficha. */
const BOARDS = { BURHULT: 1.6, BERGSHULT: 2.5, TRANHULT: 1.8 } as const
type BoardName = keyof typeof BOARDS

interface ShelfRow {
  slug: string
  board: BoardName
  bracket: BracketName
  w: number // pulgadas
  d: number // pulgadas
  color: string
  colorName: string
  bc: string
  stack?: number
  height?: number // cm, cuando el título lo da
  combo?: boolean
}

const S = (
  slug: string, board: BoardName, bracket: BracketName, w: number, d: number,
  colorName: string, color: string, bc: string, extra: Partial<ShelfRow> = {},
): ShelfRow => ({ slug, board, bracket, w, d, color, colorName, bc, ...extra })

const ROWS: ShelfRow[] = [
  // BURHULT / SIBBHULT
  S('sibbhult-burhult-estante-de-pared-blanco-blanco-spr-89325963', 'BURHULT', 'SIBBHULT', 23.25, 7.875, 'blanco', C.blanco, C.blanco),
  S('sibbhult-burhult-combinacion-estante-de-pared-blanco-blanco-spr-09326099', 'BURHULT', 'SIBBHULT', 23.25, 7.875, 'blanco', C.blanco, C.blanco, { stack: 2, combo: true }),
  // BURHULT / SANDSHULT
  S('burhult-sandshult-estante-de-pared-blanco-spr-09325981', 'BURHULT', 'SANDSHULT', 23.25, 7.875, 'blanco/álamo', C.blanco, C.alamo),
  S('burhult-sandshult-estante-de-pared-blanco-spr-49325984', 'BURHULT', 'SANDSHULT', 23.25, 7.875, 'blanco/álamo teñido blanco', C.blanco, C.alamoBlanco),
  // BERGSHULT / GRANHULT
  S('granhult-bergshult-estante-de-pared-blanco-spr-39290824', 'BERGSHULT', 'GRANHULT', 31.5, 7.875, 'blanco/niquelado', C.blanco, C.niquel),
  S('granhult-bergshult-estante-de-pared-blanco-spr-79290799', 'BERGSHULT', 'GRANHULT', 47.25, 7.875, 'blanco/niquelado', C.blanco, C.niquel),
  S('granhult-bergshult-estante-de-pared-marron-negro-spr-39290819', 'BERGSHULT', 'GRANHULT', 31.5, 7.875, 'marrón-negro/niquelado', C.marronNegro, C.niquel),
  S('granhult-bergshult-estante-de-pared-marron-negro-spr-89290794', 'BERGSHULT', 'GRANHULT', 47.25, 7.875, 'marrón-negro/niquelado', C.marronNegro, C.niquel),
  S('granhult-bergshult-combinacion-estante-de-pared-marron-negro-spr-79291077', 'BERGSHULT', 'GRANHULT', 31.5, 7.875, 'marrón-negro/niquelado', C.marronNegro, C.niquel, { stack: 2, combo: true }),
  S('granhult-bergshult-combinacion-estante-de-pared-blanco-spr-79291082', 'BERGSHULT', 'GRANHULT', 31.5, 7.875, 'blanco/niquelado', C.blanco, C.niquel, { stack: 2, combo: true }),
  // BERGSHULT / SANDSHULT
  S('bergshult-sandshult-estante-de-pared-blanco-spr-29326041', 'BERGSHULT', 'SANDSHULT', 31.5, 7.875, 'blanco/álamo', C.blanco, C.alamo),
  S('bergshult-sandshult-estante-de-pared-blanco-spr-09326042', 'BERGSHULT', 'SANDSHULT', 31.5, 7.875, 'blanco/álamo teñido blanco', C.blanco, C.alamoBlanco),
  S('bergshult-sandshult-estante-de-pared-marron-negro-spr-59326030', 'BERGSHULT', 'SANDSHULT', 31.5, 7.875, 'marrón-negro/álamo teñido blanco', C.marronNegro, C.alamoBlanco),
  S('bergshult-sandshult-estante-de-pared-marron-negro-spr-79326029', 'BERGSHULT', 'SANDSHULT', 31.5, 7.875, 'marrón-negro/álamo', C.marronNegro, C.alamo),
  S('bergshult-sandshult-estante-de-pared-blanco-spr-39326026', 'BERGSHULT', 'SANDSHULT', 47.25, 11.75, 'blanco/álamo teñido blanco', C.blanco, C.alamoBlanco),
  S('bergshult-sandshult-estante-de-pared-marron-negro-spr-49326016', 'BERGSHULT', 'SANDSHULT', 47.25, 11.75, 'marrón-negro/álamo teñido blanco', C.marronNegro, C.alamoBlanco),
  S('bergshult-sandshult-estante-de-pared-blanco-spr-59326025', 'BERGSHULT', 'SANDSHULT', 47.25, 11.75, 'blanco/álamo', C.blanco, C.alamo),
  S('bergshult-sandshult-estante-de-pared-marron-negro-spr-99326014', 'BERGSHULT', 'SANDSHULT', 47.25, 11.75, 'marrón-negro/álamo', C.marronNegro, C.alamo),
  // BERGSHULT / KROKSHULT
  S('krokshult-bergshult-estante-de-pared-blanco-antracita-spr-19326070', 'BERGSHULT', 'KROKSHULT', 31.5, 7.875, 'blanco/antracita', C.blanco, C.antracita),
  S('krokshult-bergshult-estante-de-pared-marron-negro-antracita-spr-19326065', 'BERGSHULT', 'KROKSHULT', 31.5, 7.875, 'marrón-negro/antracita', C.marronNegro, C.antracita),
  S('krokshult-bergshult-estante-de-pared-blanco-antracita-spr-49326078', 'BERGSHULT', 'KROKSHULT', 31.5, 11.75, 'blanco/antracita', C.blanco, C.antracita),
  S('krokshult-bergshult-estante-de-pared-antracita-marron-negro-spr-59326073', 'BERGSHULT', 'KROKSHULT', 31.5, 11.75, 'marrón-negro/antracita', C.marronNegro, C.antracita),
  S('krokshult-bergshult-estante-de-pared-antracita-marron-negro-spr-59326049', 'BERGSHULT', 'KROKSHULT', 47.25, 7.875, 'marrón-negro/antracita', C.marronNegro, C.antracita),
  S('krokshult-bergshult-estante-de-pared-blanco-antracita-spr-59326054', 'BERGSHULT', 'KROKSHULT', 47.25, 7.875, 'blanco/antracita', C.blanco, C.antracita),
  S('krokshult-bergshult-estante-de-pared-marron-negro-antracita-spr-89326057', 'BERGSHULT', 'KROKSHULT', 47.25, 11.75, 'marrón-negro/antracita', C.marronNegro, C.antracita),
  S('krokshult-bergshult-estante-de-pared-blanco-antracita-spr-89326062', 'BERGSHULT', 'KROKSHULT', 47.25, 11.75, 'blanco/antracita', C.blanco, C.antracita),
  // BERGSHULT / PERSHULT (cuelga de tirantes)
  S('pershult-bergshult-estante-de-pared-blanco-marron-negro-spr-19290721', 'BERGSHULT', 'PERSHULT', 31.5, 7.875, 'marrón-negro/blanco', C.marronNegro, C.blanco),
  S('pershult-bergshult-estante-de-pared-blanco-blanco-spr-09290731', 'BERGSHULT', 'PERSHULT', 31.5, 7.875, 'blanco', C.blanco, C.blanco),
  S('pershult-bergshult-estante-de-pared-marron-negro-blanco-spr-29290711', 'BERGSHULT', 'PERSHULT', 47.25, 7.875, 'marrón-negro/blanco', C.marronNegro, C.blanco),
  S('pershult-bergshult-estante-de-pared-blanco-blanco-spr-39290701', 'BERGSHULT', 'PERSHULT', 47.25, 7.875, 'blanco', C.blanco, C.blanco),
  // BERGSHULT / RAMSHULT
  S('ramshult-bergshult-estante-de-pared-marron-negro-spr-29290612', 'BERGSHULT', 'RAMSHULT', 31.5, 7.875, 'marrón-negro', C.marronNegro, C.marronNegro),
  S('ramshult-bergshult-estante-de-pared-blanco-spr-79290596', 'BERGSHULT', 'RAMSHULT', 31.5, 7.875, 'blanco', C.blanco, C.blanco),
  S('ramshult-bergshult-estante-de-pared-blanco-spr-69325469', 'BERGSHULT', 'RAMSHULT', 31.5, 11.75, 'blanco', C.blanco, C.blanco),
  S('ramshult-bergshult-estante-de-pared-marron-negro-spr-79325464', 'BERGSHULT', 'RAMSHULT', 31.5, 11.75, 'marrón-negro', C.marronNegro, C.marronNegro),
  S('ramshult-bergshult-estante-de-pared-marron-negro-spr-09325472', 'BERGSHULT', 'RAMSHULT', 47.25, 7.875, 'marrón-negro', C.marronNegro, C.marronNegro),
  S('ramshult-bergshult-estante-de-pared-blanco-spr-99325477', 'BERGSHULT', 'RAMSHULT', 47.25, 7.875, 'blanco', C.blanco, C.blanco),
  S('ramshult-bergshult-estante-de-pared-marron-negro-spr-99290618', 'BERGSHULT', 'RAMSHULT', 47.25, 11.75, 'marrón-negro', C.marronNegro, C.marronNegro),
  S('ramshult-bergshult-estante-de-pared-blanco-spr-99290623', 'BERGSHULT', 'RAMSHULT', 47.25, 11.75, 'blanco', C.blanco, C.blanco),
  S('ramshult-bergshult-combinacion-estante-de-pared-marron-negro-spr-29291107', 'BERGSHULT', 'RAMSHULT', 47.25, 11.75, 'marrón-negro', C.marronNegro, C.marronNegro, { stack: 2, combo: true }),
  S('ramshult-bergshult-combinacion-estante-de-pared-blanco-spr-29291112', 'BERGSHULT', 'RAMSHULT', 47.25, 11.75, 'blanco', C.blanco, C.blanco, { stack: 2, combo: true }),
  // BERGSHULT / TOMTHULT
  S('bergshult-tomthult-estante-con-escuadra-blanco-spr-79418321', 'BERGSHULT', 'TOMTHULT', 31.5, 7.875, 'blanco', C.blanco, C.blanco),
  S('bergshult-tomthult-estante-con-escuadra-blanco-spr-19418324', 'BERGSHULT', 'TOMTHULT', 31.5, 11.75, 'blanco', C.blanco, C.blanco),
  S('bergshult-tomthult-estante-con-escuadra-blanco-spr-99418315', 'BERGSHULT', 'TOMTHULT', 47.25, 7.875, 'blanco', C.blanco, C.blanco),
  S('bergshult-tomthult-estante-con-escuadra-blanco-spr-39418318', 'BERGSHULT', 'TOMTHULT', 47.25, 11.75, 'blanco', C.blanco, C.blanco),
  // BERGSHULT / FÖRLÄGGARE
  S('bergshult-forlaggare-estante-de-pared-blanco-blanco-spr-09562722', 'BERGSHULT', 'FÖRLÄGGARE', 31.5, 7.875, 'blanco', C.blanco, C.blanco),
  S('bergshult-forlaggare-estante-de-pared-spr-89562723', 'BERGSHULT', 'FÖRLÄGGARE', 31.5, 11.75, 'blanco', C.blanco, C.blanco),
  S('bergshult-forlaggare-estante-de-pared-blanco-blanco-spr-79562686', 'BERGSHULT', 'FÖRLÄGGARE', 47.25, 7.875, 'blanco', C.blanco, C.blanco),
  S('bergshult-forlaggare-estante-de-pared-spr-49562720', 'BERGSHULT', 'FÖRLÄGGARE', 47.25, 11.75, 'blanco', C.blanco, C.blanco),
  // TRANHULT (álamo teñido blanco)
  S('krokshult-tranhult-estante-de-pared-spr-39336332', 'TRANHULT', 'KROKSHULT', 31.5, 7.875, 'álamo teñido blanco', C.alamoBlanco, C.antracita),
  S('krokshult-tranhult-estante-de-pared-spr-59336326', 'TRANHULT', 'KROKSHULT', 47.25, 11.75, 'álamo teñido blanco', C.alamoBlanco, C.antracita),
  S('tranhult-sandshult-estante-de-pared-spr-39326093', 'TRANHULT', 'SANDSHULT', 31.5, 7.875, 'álamo teñido blanco', C.alamoBlanco, C.alamoBlanco),
  S('tranhult-sandshult-estante-de-pared-spr-59326087', 'TRANHULT', 'SANDSHULT', 47.25, 11.75, 'álamo teñido blanco', C.alamoBlanco, C.alamoBlanco),
  S('tranhult-sandshult-combinacion-estante-de-pared-spr-09336338', 'TRANHULT', 'SANDSHULT', 31.5, 7.875, 'álamo teñido blanco', C.alamoBlanco, C.alamoBlanco, { stack: 3, height: IN(29.125), combo: true }),
]

const id = (slug: string) => `ikea_${slug.match(/(\d+)$/)?.[1] ?? slug}`

function shelfItem(r: ShelfRow): CatalogItem {
  const t = BOARDS[r.board]
  const { bracket, drop } = BRACKETS[r.bracket]
  const stack = r.stack ?? 1
  const gap = 30
  const height = r.height ?? Math.round((drop + t + (stack - 1) * gap) * 10) / 10
  const realGap = r.height ? (r.height - drop - t) / Math.max(1, stack - 1) : gap
  const W = IN(r.w)
  const D = IN(r.d)
  const series = `${r.board} / ${r.bracket}`
  return {
    id: id(r.slug),
    name: `${series} ${r.combo ? 'combinación' : 'estante'} ${W}×${D}, ${r.colorName}`,
    category: 'shelves',
    kind: 'shelving',
    width: W,
    depth: D,
    height,
    color: r.color,
    accent: r.bc,
    mount: 'wall',
    elevation: 140,
    brand: 'IKEA',
    url: PD + r.slug,
    approx: true,
    params: { style: 'wall', bracket, drop, t, bc: r.bc, stack, gap: realGap },
    tags: ['ikea', 'estante de pared', 'repisa', r.board.toLowerCase(), r.bracket.toLowerCase(), r.colorName],
  }
}

/** LACK flotante: fondo 10¼" = 26 cm, grosor 2" = 5 cm. */
const lack = (slug: string, wIn: number, colorName: string, color: string, approx = false): CatalogItem => ({
  id: id(slug),
  name: `LACK estante de pared ${IN(wIn)} cm, ${colorName}`,
  category: 'shelves',
  kind: 'shelving',
  width: IN(wIn),
  depth: 26,
  height: 5,
  color,
  mount: 'wall',
  elevation: 140,
  brand: 'IKEA',
  url: PD + slug,
  approx,
  params: { style: 'wall', bracket: 'none', t: 5 },
  tags: ['ikea', 'lack', 'estante flotante', 'estante de pared', 'repisa', colorName],
})

/** LACK estantería de pared 30 × 28 × 190 (mismo modelo que la blanca de storage.ts). */
const lackUnit = (slug: string, colorName: string, color: string): CatalogItem => ({
  id: id(slug),
  name: `LACK estantería de pared, ${colorName}`,
  category: 'shelves',
  kind: 'shelving',
  width: 30,
  depth: 28,
  height: 190,
  color,
  mount: 'wall',
  elevation: 10,
  brand: 'IKEA',
  url: PD + slug,
  params: { style: 'lack', shelves: 7, shelfT: 5 },
  tags: ['ikea', 'lack', 'estantería de pared', 'pared', colorName],
})

export const ikeaEstantesPared: CatalogItem[] = [
  ...ROWS.map(shelfItem),

  // EKBY ALEX: estante con 2 gavetas (alto ~9 cm) sobre soportes RAMSHULT.
  ...[
    ['ramshult-ekby-alex-estante-de-pared-blanco-blanco-spr-39290956', 'blanco', C.blanco],
    ['ramshult-ekby-alex-estante-de-pared-blanco-negro-spr-09290953', 'blanco/negro', C.lackNegro],
  ].map(([slug, colorName, bc]): CatalogItem => ({
    id: id(slug),
    name: `EKBY ALEX / RAMSHULT estante con gavetas ${IN(46.875)}×${IN(11.375)}, ${colorName}`,
    category: 'shelves',
    kind: 'shelving',
    width: IN(46.875),
    depth: IN(11.375),
    height: 23,
    color: C.blanco,
    accent: bc,
    mount: 'wall',
    elevation: 120,
    brand: 'IKEA',
    url: PD + slug,
    approx: true,
    params: { style: 'wall', bracket: 'block', drop: 14, t: 9, bc, drawers: 2 },
    tags: ['ikea', 'ekby alex', 'ramshult', 'estante con gavetas', 'estante de pared', colorName],
  })),

  // LACK flotantes
  lack('lack-estante-de-pared-art-60383519', 43.25, 'efecto roble teñido en blanco', C.roble),
  lack('lack-estante-de-pared-blanco-art-90282180', 43.25, 'blanco', C.blanco),
  lack('lack-estante-de-pared-negro-azul-art-10595420', 43.25, 'negro-azul', C.negroAzul),
  lack('lack-estante-de-pared-negro-marron-art-40103633', 43.25, 'negro-marrón', C.lackNegro),
  lack('lack-estante-de-pared-negro-marron-art-40430588', 11.75, 'negro-marrón', C.lackNegro),
  lack('lack-estante-de-pared-blanco-art-50282177', 11.75, 'blanco', C.blanco),
  lack('lack-estante-de-pared-art-60431073', 11.75, 'efecto roble teñido en blanco', C.roble),
  lack('lack-estante-de-pared-rojo-art-70595417', 11.75, 'rojo', C.rojo),
  lack('lack-estante-de-pared-blanco-art-50282182', 74.75, 'blanco', C.blanco),
  // El título sólo dice 10¼" (fondo): por el número de artículo es la de 190 cm. Confirmar en la ficha.
  lack('lack-estante-de-pared-negro-marron-art-40103751', 74.75, 'negro-marrón', C.lackNegro, true),

  // LACK estantería de pared (los otros tres colores)
  lackUnit('lack-estanteria-de-pared-art-60430592', 'efecto roble teñido en blanco', C.roble),
  lackUnit('lack-estanteria-de-pared-negro-marron-art-80430591', 'negro-marrón', C.lackNegro),
  lackUnit('lack-estanteria-de-pared-negro-azul-art-00592870', 'negro-azul', C.negroAzul),

  // Otros de la categoría
  {
    id: id('fjallbo-estante-de-pared-negro-art-80421247'),
    name: `FJÄLLBO estante de pared ${IN(39.75)}×${IN(7.875)}, negro`,
    category: 'shelves', kind: 'shelving', width: IN(39.75), depth: IN(7.875), height: IN(8.25),
    color: '#7a5a42', accent: '#1c1c1e', mount: 'wall', elevation: 140, brand: 'IKEA',
    url: PD + 'fjallbo-estante-de-pared-negro-art-80421247',
    params: { style: 'ironShelf' },
    tags: ['ikea', 'fjällbo', 'estante de pared', 'metal', 'negro'],
  },
  {
    id: id('fryksas-estante-de-pared-art-10549348'),
    name: `FRYKSÅS estante de pared ${IN(23.625)}×${IN(7.875)}×${IN(11.875)}, ratán`,
    category: 'shelves', kind: 'shelving', width: IN(23.625), depth: IN(7.875), height: IN(11.875),
    color: '#c9a46a', accent: '#1f2226', mount: 'wall', elevation: 140, brand: 'IKEA',
    url: PD + 'fryksas-estante-de-pared-art-10549348',
    params: { style: 'rattan' },
    tags: ['ikea', 'fryksås', 'ratán', 'estante de pared'],
  },
  {
    id: id('gullhult-estante-de-pared-efecto-antiguo-negro-art-80417735'),
    name: `GULLHULT estante de pared ${IN(11.75)}×${IN(8.25)}×${IN(15.75)}, negro/pino`,
    category: 'shelves', kind: 'shelving', width: IN(11.75), depth: IN(8.25), height: IN(15.75),
    color: '#38393d', accent: '#a9794f', mount: 'wall', elevation: 140, brand: 'IKEA',
    url: PD + 'gullhult-estante-de-pared-efecto-antiguo-negro-art-80417735',
    params: { style: 'cage', shelves: 1 },
    tags: ['ikea', 'gullhult', 'rejilla', 'estante de pared', 'negro'],
  },
  {
    id: id('svenshult-estante-de-pared-gris-verde-art-90557259'),
    name: `SVENSHULT estante de pared ${IN(23.625)}×${IN(7.875)}×${IN(13.75)}, gris-verde`,
    category: 'shelves', kind: 'shelving', width: IN(23.625), depth: IN(7.875), height: IN(13.75),
    color: '#7d8a7a', accent: '#1f2226', mount: 'wall', elevation: 140, brand: 'IKEA', approx: true,
    url: PD + 'svenshult-estante-de-pared-gris-verde-art-90557259',
    params: { style: 'meshStep' },
    tags: ['ikea', 'svenshult', 'rejilla', 'estante de pared', 'verde'],
  },
  {
    id: id('fargsattare-estante-de-pared-verde-art-70595785'),
    name: `FÄRGSÄTTARE estante de pared ${IN(23.625)}×${IN(6.375)}×${IN(29.125)}, verde`,
    category: 'shelves', kind: 'shelving', width: IN(23.625), depth: IN(6.375), height: IN(29.125),
    color: '#2f7a46', accent: '#2f7a46', mount: 'wall', elevation: 110, brand: 'IKEA',
    url: PD + 'fargsattare-estante-de-pared-verde-art-70595785',
    params: { style: 'hoopShelf', shelves: 3 },
    tags: ['ikea', 'färgsättare', 'metal', 'estante de pared', 'verde'],
  },
  {
    id: id('skomakare-estante-de-pared-blanco-art-80550197'),
    name: `SKOMAKARE estante de pared ${IN(25.625)}×${IN(8.25)}×${IN(10.25)}, blanco/álamo`,
    category: 'shelves', kind: 'shelving', width: IN(25.625), depth: IN(8.25), height: IN(10.25),
    color: C.alamo, accent: C.blanco, mount: 'wall', elevation: 140, brand: 'IKEA',
    url: PD + 'skomakare-estante-de-pared-blanco-art-80550197',
    params: { style: 'pegShelf' },
    tags: ['ikea', 'skomakare', 'estante de pared', 'álamo'],
  },
  {
    id: id('boastad-estante-de-pared-negro-art-00507018'),
    name: `BOASTAD armario de pared ${IN(71.375)}×${IN(12.625)}×${IN(12.5)}, negro/roble`,
    category: 'shelves', kind: 'wallCabinet', width: IN(71.375), depth: IN(12.625), height: IN(12.5),
    color: '#b58b5a', accent: '#1e1e20', mount: 'wall', elevation: 140, brand: 'IKEA',
    url: PD + 'boastad-estante-de-pared-negro-art-00507018',
    params: { style: 'mixedDoors', doors: 6, glassDoors: 2 },
    tags: ['ikea', 'boastad', 'armario de pared', 'roble', 'negro'],
  },

  // Medidas "montado" de cada ficha
  {
    id: id('enhet-armazon-armario-pared-estantes-antracita-art-30514456'),
    name: `ENHET armazón de pared con estantes ${IN(18)}×${IN(6)}×${IN(30)}, antracita`,
    category: 'shelves', kind: 'shelving', width: IN(18), depth: IN(6), height: IN(30),
    color: '#44464b', accent: '#44464b', mount: 'wall', elevation: 120, brand: 'IKEA',
    url: PD + 'enhet-armazon-armario-pared-estantes-antracita-art-30514456',
    params: { style: 'wall', bracket: 'none', t: 2, stack: 3, gap: (IN(30) - 2) / 2, sides: true, post: 2, bc: '#44464b' },
    note: 'La ficha da las medidas en pulgadas enteras (18×6×30): puede variar cerca de 1 cm',
    tags: ['ikea', 'enhet', 'armazón', 'armario de pared', 'estante de pared', 'baño', 'cocina', 'antracita', 'negro'],
  },
  {
    id: id('apotekare-estante-de-pared-negro-art-00550196'),
    name: `APOTEKARE estante de pared ${IN(19.625)}×${IN(7.125)}×${IN(20.5)}, negro`,
    category: 'shelves', kind: 'shelving', width: IN(19.625), depth: IN(7.125), height: IN(20.5),
    color: '#38393d', accent: '#38393d', mount: 'wall', elevation: 130, brand: 'IKEA',
    url: PD + 'apotekare-estante-de-pared-negro-art-00550196',
    params: { style: 'wire', shelves: 2 },
    tags: ['ikea', 'apotekare', 'estante de pared', 'metal', 'alambre', 'baño', 'cocina', 'negro'],
  },
]
