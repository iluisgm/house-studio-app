import type { CatalogItem } from '../../core/types'

/** Catálogo: categoría "decor". Medidas en cm (ancho x fondo x alto). */
export const decor: CatalogItem[] = [
  { id: 'decor_plant_small', name: 'Planta pequeña 40 cm', category: 'decor', kind: 'plant', width: 25, depth: 25, height: 40, color: '#3f7d4e', accent: '#8b5a2b', mount: 'floor', approx: true, tags: ['planta', 'maceta', 'decoración'] },
  { id: 'decor_plant_medium', name: 'Planta mediana 90 cm', category: 'decor', kind: 'plant', width: 40, depth: 40, height: 90, color: '#3f7d4e', accent: '#8a8f98', mount: 'floor', approx: true, tags: ['planta', 'maceta', 'decoración'] },
  { id: 'decor_plant_large', name: 'Planta grande 160 cm', category: 'decor', kind: 'plant', width: 60, depth: 60, height: 160, color: '#2f6b40', accent: '#8b5a2b', mount: 'floor', approx: true, tags: ['planta', 'árbol', 'decoración'] },
  { id: 'decor_rug_120', name: 'Alfombra 120x170 cm', category: 'decor', kind: 'rug', width: 120, depth: 170, height: 1, color: '#d6c7b0', accent: '#8a8f98', mount: 'floor', approx: true, tags: ['alfombra', 'tapete', 'piso'] },
  { id: 'decor_rug_160', name: 'Alfombra 160x230 cm', category: 'decor', kind: 'rug', width: 160, depth: 230, height: 1, color: '#9ca3af', accent: '#f4f4f2', mount: 'floor', approx: true, tags: ['alfombra', 'tapete', 'sala'] },
  { id: 'decor_rug_200', name: 'Alfombra 200x290 cm', category: 'decor', kind: 'rug', width: 200, depth: 290, height: 1, color: '#6b4a3c', accent: '#d6c7b0', mount: 'floor', approx: true, tags: ['alfombra', 'tapete', 'sala grande'] },
  { id: 'decor_rug_round', name: 'Alfombra redonda 150 cm', category: 'decor', kind: 'rug', width: 150, depth: 150, height: 1, color: '#f4f4f2', accent: '#b9bec5', mount: 'floor', approx: true, tags: ['alfombra', 'redonda', 'tapete'], params: { round: true } },
  { id: 'decor_mirror_wall', name: 'Espejo de pared 80x120 cm', category: 'decor', kind: 'mirror', width: 80, depth: 3, height: 120, color: '#c8a97e', mount: 'wall', elevation: 90, approx: true, tags: ['espejo', 'pared', 'decoración'] },
  { id: 'decor_mirror_round', name: 'Espejo redondo 70 cm', category: 'decor', kind: 'mirror', width: 70, depth: 3, height: 70, color: '#1e1e22', mount: 'wall', elevation: 110, approx: true, tags: ['espejo', 'redondo', 'pared'], params: { round: true } },
  { id: 'decor_picture_small', name: 'Cuadro 50x70 cm', category: 'decor', kind: 'picture', width: 50, depth: 3, height: 70, color: '#c8a97e', accent: '#4a6fa5', mount: 'wall', elevation: 120, approx: true, tags: ['cuadro', 'arte', 'pared'] },
  { id: 'decor_picture_large', name: 'Cuadro 100x70 cm', category: 'decor', kind: 'picture', width: 100, depth: 3, height: 70, color: '#1e1e22', accent: '#d6c7b0', mount: 'wall', elevation: 120, approx: true, tags: ['cuadro', 'arte', 'pared'] },
  { id: 'decor_picture_square', name: 'Cuadro cuadrado 60 cm', category: 'decor', kind: 'picture', width: 60, depth: 3, height: 60, color: '#f4f4f2', accent: '#8a8f98', mount: 'wall', elevation: 120, approx: true, tags: ['cuadro', 'arte', 'pared'] },
  { id: 'decor_curtain_140', name: 'Cortina 140 cm', category: 'decor', kind: 'curtain', width: 140, depth: 10, height: 220, color: '#d6c7b0', mount: 'wall', elevation: 0, approx: true, tags: ['cortina', 'ventana', 'textil'] },
  { id: 'decor_curtain_200', name: 'Cortina 200 cm', category: 'decor', kind: 'curtain', width: 200, depth: 10, height: 220, color: '#9ca3af', mount: 'wall', elevation: 0, approx: true, tags: ['cortina', 'ventana', 'textil'] },
]
