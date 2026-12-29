/**
 * Estantería de cubos tipo KALLAX: medidas y contenido de cada hueco.
 *
 * Medidas reales de la serie (fichas de IKEA): 1 cubo = 42 cm, 2 = 77, 3 = 112, 4 = 147, 5 = 182 → 7 + 35·n.
 * Marco exterior 4,3 cm, divisiones interiores 1,6 cm, hueco útil ≈ 33,4 cm.
 *
 * `params.cells`: filas de arriba abajo separadas por '/', un carácter por columna:
 *   '.' hueco abierto · 'p' puerta · 'v' puerta de vidrio · 'g' dos gavetas · 'c' caja de tela (color `boxColor`).
 * `frameT` cambia el grosor del marco (EKET: 1,8 cm).
 */
export const CUBE_OUTER = 4.3
export const CUBE_INNER = 1.6
export const CUBE_STEP = 35

export type CellFill = '.' | 'p' | 'v' | 'g' | 'c'
export const CELL_CYCLE: CellFill[] = ['.', 'p', 'v', 'g', 'c']
export const CELL_LABEL: Record<CellFill, string> = { '.': 'Abierto', p: 'Puerta', v: 'Puerta de vidrio', g: 'Gavetas', c: 'Caja' }

/** Ancho/alto exterior de n cubos. */
export const cubeSpan = (n: number) => 7 + CUBE_STEP * n

const isFill = (ch: string): ch is CellFill => (CELL_CYCLE as string[]).includes(ch)

/** Rejilla rows×cols (fila 0 = arriba), rellenando con huecos abiertos lo que falte. */
export function parseCells(cells: unknown, cols: number, rows: number): CellFill[][] {
  const lines = typeof cells === 'string' ? cells.split('/') : []
  return Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => {
      const ch = lines[r]?.[c] ?? '.'
      return isFill(ch) ? ch : '.'
    }),
  )
}

export const serializeCells = (grid: CellFill[][]) => grid.map((row) => row.join('')).join('/')

/** Columnas y filas guardadas o deducidas de las medidas. */
export function cubeCounts(params: Record<string, unknown> | undefined, w: number, bodyH: number) {
  const fromSize = (s: number) => Math.max(1, Math.round((s - 7) / CUBE_STEP))
  const n = (k: string, s: number) => {
    const v = params?.[k]
    return typeof v === 'number' && v >= 1 ? Math.round(v) : fromSize(s)
  }
  return { cols: Math.min(8, n('cols', w)), rows: Math.min(8, n('rows', bodyH)) }
}
