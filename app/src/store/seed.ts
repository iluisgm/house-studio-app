import type { ClosetDesign, House, Project, Vec2, Wall } from '../core/types'

/** Datos de ejemplo (ficticios) con los que arranca un proyecto nuevo. Se cambian desde la app. */

const THICKNESS = 12
const CEILING = 250

const wall = (id: string, a: Vec2, b: Vec2): Wall => ({ id, a, b, thickness: THICKNESS, height: CEILING })

/** Apartamento de ejemplo: sala a la izquierda y dormitorio a la derecha. */
export const seedHouse = (): House => ({
  walls: [
    wall('w_norte', { x: 0, y: 0 }, { x: 820, y: 0 }),
    wall('w_este', { x: 820, y: 0 }, { x: 820, y: 420 }),
    wall('w_sur', { x: 820, y: 420 }, { x: 0, y: 420 }),
    wall('w_oeste', { x: 0, y: 420 }, { x: 0, y: 0 }),
    wall('w_medio', { x: 480, y: 0 }, { x: 480, y: 420 }),
  ],
  openings: [
    { id: 'o_ventana_sala', wallId: 'w_norte', type: 'window', offset: 230, width: 180, height: 130, sill: 90, style: 'sliding', color: '#1c1c1e' },
    { id: 'o_ventana_cuarto', wallId: 'w_norte', type: 'window', offset: 650, width: 140, height: 120, sill: 100, style: 'sliding', color: '#1c1c1e' },
    { id: 'o_puerta_principal', wallId: 'w_sur', type: 'door', offset: 720, width: 90, height: 210, sill: 0, style: 'hinged', color: '#3b2418' },
    { id: 'o_puerta_cuarto', wallId: 'w_medio', type: 'door', offset: 340, width: 80, height: 210, sill: 0, style: 'hinged', color: '#f4f4f2' },
  ],
  items: [],
  roomSettings: {},
  wallHeight: CEILING,
  wallThickness: THICKNESS,
  wallColor: '#f3ead2',
  defaultFloor: 'wood',
})

export const seedCloset = (): ClosetDesign => ({
  id: 'closet_principal',
  name: 'Closet de ejemplo',
  width: 180,
  depth: 60,
  height: 240,
  loftHeight: 200,
  columnWidth: 5,
  columnSide: 'none',
  panelThickness: 1.8,
  doors: 'sliding',
  frameColor: '#f5f5f3',
  boardColor: '#f7f7f5',
  wallColor: '#f3ead2',
  modules: [
    { id: 'm_rod', type: 'rod', x: 0, y: 80, width: 180, height: 115, fill: 'shirts' },
    { id: 'm_shoes', type: 'shoeRack', x: 0, y: 0, width: 90, height: 36, count: 2, fill: 'shoes' },
  ],
})

export const seedProject = (): Project => ({
  version: 1,
  id: 'proyecto_1',
  name: 'Mi hogar',
  house: seedHouse(),
  closets: [seedCloset()],
  environment: { timeOfDay: 14, northDeg: 0, lights: 'auto' },
  customCatalog: [],
})

export const emptyHouse = (): House => ({ ...seedHouse(), walls: [], openings: [], items: [], roomSettings: {} })
