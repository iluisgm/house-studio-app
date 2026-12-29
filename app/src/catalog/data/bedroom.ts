import type { CatalogItem } from '../../core/types'

/** Catálogo: categoría "bedroom". Medidas en cm (ancho x fondo x alto). */
export const bedroom: CatalogItem[] = [
  { id: 'bedroom_bed_single', name: 'Cama individual 100x190', category: 'bedroom', kind: 'bed', width: 110, depth: 200, height: 100, color: '#c8a97e', accent: '#9ca3af', mount: 'floor', approx: true, tags: ['cama', 'individual', 'dormitorio'] },
  { id: 'bedroom_bed_double', name: 'Cama doble 135x190', category: 'bedroom', kind: 'bed', width: 145, depth: 200, height: 105, color: '#c8a97e', accent: '#f4f4f2', mount: 'floor', approx: true, tags: ['cama', 'doble', 'dormitorio'] },
  { id: 'bedroom_bed_queen', name: 'Cama queen 152x203', category: 'bedroom', kind: 'bed', width: 162, depth: 213, height: 110, color: '#4a2e22', accent: '#f4f4f2', mount: 'floor', approx: true, tags: ['cama', 'queen', 'matrimonial'] },
  { id: 'bedroom_bed_king', name: 'Cama king 193x203', category: 'bedroom', kind: 'bed', width: 203, depth: 213, height: 110, color: '#f4f4f2', accent: '#9ca3af', mount: 'floor', approx: true, tags: ['cama', 'king', 'matrimonial'] },
  { id: 'bedroom_nightstand_45', name: 'Mesita de noche 45 cm', category: 'bedroom', kind: 'nightstand', width: 45, depth: 40, height: 55, color: '#c8a97e', mount: 'floor', approx: true, tags: ['mesita', 'noche', 'buró'], params: { drawers: 2 } },
  { id: 'bedroom_nightstand_white', name: 'Mesita blanca 50 cm', category: 'bedroom', kind: 'nightstand', width: 50, depth: 40, height: 58, color: '#f4f4f2', mount: 'floor', approx: true, tags: ['mesita', 'noche', 'blanca'], params: { drawers: 1 } },
  { id: 'bedroom_dresser_4', name: 'Cómoda 4 gavetas 100 cm', category: 'bedroom', kind: 'dresser', width: 100, depth: 45, height: 85, color: '#c8a97e', mount: 'floor', approx: true, tags: ['cómoda', 'gavetas', 'dormitorio'], params: { drawers: 4 } },
  { id: 'bedroom_dresser_6', name: 'Cómoda 6 gavetas 140 cm', category: 'bedroom', kind: 'dresser', width: 140, depth: 50, height: 90, color: '#4a2e22', mount: 'floor', approx: true, tags: ['cómoda', 'gavetas', 'dormitorio'], params: { drawers: 6 } },
  { id: 'bedroom_wardrobe_2', name: 'Armario 2 puertas 100 cm', category: 'bedroom', kind: 'wardrobe', width: 100, depth: 58, height: 200, color: '#f4f4f2', mount: 'floor', approx: true, tags: ['armario', 'clóset', 'ropa'], params: { doors: 2 } },
  { id: 'bedroom_wardrobe_3', name: 'Armario 3 puertas 150 cm', category: 'bedroom', kind: 'wardrobe', width: 150, depth: 58, height: 200, color: '#f4f4f2', mount: 'floor', approx: true, tags: ['armario', 'clóset', 'ropa'], params: { doors: 3 } },
  { id: 'bedroom_wardrobe_4', name: 'Armario 4 puertas 200 cm', category: 'bedroom', kind: 'wardrobe', width: 200, depth: 60, height: 220, color: '#c8a97e', mount: 'floor', approx: true, tags: ['armario', 'clóset', 'ropa'], params: { doors: 4 } },
  { id: 'bedroom_vanity', name: 'Tocador 100 cm', category: 'bedroom', kind: 'desk', width: 100, depth: 45, height: 75, color: '#f4f4f2', accent: '#c8a97e', mount: 'floor', approx: true, tags: ['tocador', 'maquillaje', 'dormitorio'] },
  { id: 'bedroom_bench', name: 'Banqueta de cama 100 cm', category: 'bedroom', kind: 'ottoman', width: 100, depth: 40, height: 45, color: '#9ca3af', mount: 'floor', approx: true, tags: ['banqueta', 'pie de cama', 'dormitorio'] },
  { id: 'bedroom_chair', name: 'Sillón de dormitorio 70 cm', category: 'bedroom', kind: 'armchair', width: 70, depth: 75, height: 85, color: '#8a8f98', accent: '#d6c7b0', mount: 'floor', approx: true, tags: ['sillón', 'dormitorio', 'lectura'] },
]
