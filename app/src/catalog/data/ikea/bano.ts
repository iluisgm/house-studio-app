import type { CatalogItem } from '../../../core/types'

/**
 * IKEA República Dominicana — accesorios de baño: la serie BROGRUND, el BÄSINGEN y la vitrina MOSSJÖN.
 * Medidas "montado" de cada ficha, leídas el 2026-12-27 (pulgadas → cm). Lo que la ficha no publica va en `note`.
 */

const IN = (v: number) => Math.round(v * 2.54)
const PD = 'https://www.ikea.com.do/es/pd/'
const ACERO = '#a6a8ab'
const GRIS = '#55575b'
const ANTRACITA = '#44464b'

const base = (slug: string) => ({
  id: `ikea_${slug.match(/(\d+)$/)?.[1] ?? slug}`,
  url: PD + slug,
  category: 'bathroom' as const,
  color: ACERO,
  mount: 'wall' as const,
  brand: 'IKEA',
})

export const ikeaBano: CatalogItem[] = [
  {
    ...base('brogrund-cubo-con-tapa-a-presion-art-70433364'),
    name: 'BROGRUND zafacón con tapa a presión 4 L',
    kind: 'trashBin', width: IN(8.25), depth: IN(5.5), height: IN(10.75),
    accent: GRIS, elevation: 30, params: { style: 'oval' },
    note: 'También se puede apoyar en el piso (elevación 0)',
    tags: ['ikea', 'brogrund', 'zafacón', 'cubo', 'basura', 'baño', 'pared', 'acero inoxidable'],
  },
  {
    ...base('brogrund-estanteria-de-pared-de-esquina-art-30408979'),
    name: 'BROGRUND repisa de esquina para ducha',
    kind: 'bathAccessory', width: IN(7.5), depth: IN(7.5), height: IN(22.75),
    accent: GRIS, elevation: 121, params: { style: 'cornerShelf' },
    note: 'Va en el rincón que queda a la izquierda al mirar la pared de frente',
    tags: ['ikea', 'brogrund', 'repisa', 'estantería', 'esquina', 'esquinero', 'ducha', 'baño', 'acero inoxidable'],
  },
  {
    ...base('brogrund-toallero-art-30328534'),
    name: 'BROGRUND toallero doble 67 cm',
    kind: 'bathAccessory', width: IN(26.5), depth: IN(5), height: 8,
    accent: '#7fa3a0', elevation: 150, approx: true, params: { style: 'towelBar', bars: 2 },
    note: 'Largo y fondo de la ficha; el alto (8 cm) está estimado por la foto',
    tags: ['ikea', 'brogrund', 'toallero', 'toalla', 'baño', 'ducha', 'acero inoxidable'],
  },
  {
    ...base('brogrund-soporte-para-papel-higienico-art-00328540'),
    name: 'BROGRUND portarrollos de papel higiénico',
    kind: 'bathAccessory', width: IN(5), depth: 12, height: 11,
    accent: '#f7f7f5', elevation: 65, approx: true, params: { style: 'paper' },
    note: 'Sólo el ancho sale de la ficha; el fondo y el alto incluyen un rollo de 11 cm (estimado)',
    tags: ['ikea', 'brogrund', 'portarrollos', 'papel higiénico', 'baño', 'acero inoxidable'],
  },
  {
    ...base('basingen-estante-para-ducha-antracita-art-30595990'),
    name: 'BÄSINGEN estante redondo para ducha, antracita',
    kind: 'bathAccessory', width: IN(6.25), depth: IN(6.75), height: IN(11.5),
    color: ANTRACITA, elevation: 105, params: { style: 'dish' },
    tags: ['ikea', 'bäsingen', 'basingen', 'estante', 'ducha', 'jabonera', 'baño', 'antracita', 'negro'],
  },
  {
    ...base('mossjon-arm-pared-estantes-puerta-vidrio-antracita-art-60567778'),
    name: 'MOSSJÖN armario de pared con puerta de vidrio 36×18×102, antracita',
    kind: 'wallCabinet', width: IN(14.125), depth: IN(7.125), height: IN(40.125),
    color: ANTRACITA, accent: '#bfe0dc', elevation: 105, params: { style: 'fluted', shelves: 3, open: 15 },
    note: 'El tirador sobresale unos 2 cm más del fondo',
    tags: ['ikea', 'mossjön', 'mossjon', 'armario de pared', 'vitrina', 'gabinete', 'vidrio', 'acanalado', 'baño', 'antracita', 'negro'],
  },
]
