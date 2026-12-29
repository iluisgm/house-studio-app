import type { CatalogItem } from '../../core/types'

/** Catálogo: categoría "office". Medidas en cm (ancho x fondo x alto). */
export const office: CatalogItem[] = [
  // IKEA: tablero 120×70 cm (47¼"×27½"), alto regulable 71–118 cm hasta la cara superior (28"–46½").
  // Dibujo de la ficha: patas a 90 cm (exterior) entre sí y pies a 60 cm de fondo a frente. Alto inicial 75 cm (sentado).
  { id: 'ikea_trotten_desk_120', name: 'TROTTEN mesa sentado/de pie 120×70, blanco', category: 'office', kind: 'desk', width: 120, depth: 70, height: 75, color: '#f4f4f2', accent: '#eeeeea', mount: 'floor', brand: 'IKEA', url: 'https://www.ikea.com.do/es/pd/trotten-mesa-sentado-de-pie-blanco-spr-69627198', params: { style: 'aframe', legSpan: 90, footSpan: 60, minHeight: 71, maxHeight: 118 }, tags: ['ikea', 'trotten', 'escritorio', 'mesa de pie', 'eléctrico', 'regulable', 'oficina'] },
  { id: 'office_desk_120', name: 'Escritorio 120 cm', category: 'office', kind: 'desk', width: 120, depth: 60, height: 75, color: '#c8a97e', mount: 'floor', approx: true, tags: ['escritorio', 'oficina', 'estudio'] },
  { id: 'office_desk_140', name: 'Escritorio 140 cm', category: 'office', kind: 'desk', width: 140, depth: 70, height: 75, color: '#f4f4f2', accent: '#4a2e22', mount: 'floor', approx: true, tags: ['escritorio', 'oficina', 'estudio'] },
  { id: 'office_desk_160', name: 'Escritorio 160 cm', category: 'office', kind: 'desk', width: 160, depth: 80, height: 75, color: '#4a2e22', mount: 'floor', approx: true, tags: ['escritorio', 'oficina', 'amplio'] },
  { id: 'office_desk_corner', name: 'Escritorio en L 160 cm', category: 'office', kind: 'desk', width: 160, depth: 160, height: 75, color: '#c8a97e', mount: 'floor', approx: true, tags: ['escritorio', 'esquinero', 'oficina'], params: { shape: 'L' } },
  { id: 'office_chair_ergo', name: 'Silla de oficina ergonómica', category: 'office', kind: 'officeChair', width: 60, depth: 60, height: 115, color: '#1e1e22', accent: '#4a4a52', mount: 'floor', approx: true, tags: ['silla', 'oficina', 'ergonómica'] },
  { id: 'office_chair_fixed', name: 'Silla de escritorio', category: 'office', kind: 'chair', width: 50, depth: 52, height: 85, color: '#1e1e22', mount: 'floor', approx: true, tags: ['silla', 'escritorio', 'oficina'] },
  { id: 'office_monitor_24', name: 'Monitor 24"', category: 'office', kind: 'monitor', width: 54, depth: 20, height: 36, color: '#1e1e22', mount: 'floor', approx: true, tags: ['monitor', 'pantalla', 'oficina'] },
  { id: 'office_monitor_27', name: 'Monitor 27"', category: 'office', kind: 'monitor', width: 62, depth: 20, height: 42, color: '#1e1e22', mount: 'floor', approx: true, tags: ['monitor', 'pantalla', 'oficina'] },
  { id: 'office_bookcase', name: 'Librero 80 cm', category: 'office', kind: 'bookcase', width: 80, depth: 28, height: 200, color: '#c8a97e', mount: 'floor', approx: true, tags: ['librero', 'libros', 'estante'], params: { shelves: 5 } },
  { id: 'office_bookcase_low', name: 'Librero bajo 80 cm', category: 'office', kind: 'bookcase', width: 80, depth: 30, height: 120, color: '#f4f4f2', mount: 'floor', approx: true, tags: ['librero', 'bajo', 'libros'], params: { shelves: 3 } },
  { id: 'office_cabinet_2', name: 'Archivador 2 gavetas', category: 'office', kind: 'cabinet', width: 45, depth: 60, height: 70, color: '#8a8f98', mount: 'floor', approx: true, tags: ['archivador', 'gavetas', 'oficina'], params: { drawers: 2 } },
  { id: 'office_cabinet_4', name: 'Archivador 4 gavetas', category: 'office', kind: 'cabinet', width: 45, depth: 60, height: 130, color: '#8a8f98', mount: 'floor', approx: true, tags: ['archivador', 'gavetas', 'oficina'], params: { drawers: 4 } },
  { id: 'office_shelving', name: 'Estantería abierta 90 cm', category: 'office', kind: 'shelving', width: 90, depth: 35, height: 180, color: '#f4f4f2', mount: 'floor', approx: true, tags: ['estantería', 'abierta', 'oficina'], params: { shelves: 4 } },
]
