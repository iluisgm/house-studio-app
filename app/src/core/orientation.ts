import type { Vec2 } from './types'
import { rad2deg } from './units'

/**
 * Puntos cardinales. Un rumbo son grados horarios vistos desde arriba.
 *  - Rumbo de PLANO: 0 = "arriba" del plano (−y = −Z en 3D), 90 = derecha (+x).
 *  - Rumbo de BRÚJULA: 0 = norte real, 90 = este. Es el de plano menos `environment.northDeg`.
 */
export interface Cardinal {
  short: string
  /** En minúscula, para usar dentro de una frase ("mirando al norte"). */
  name: string
}

const CARDINALS: Cardinal[] = [
  { short: 'N', name: 'norte' },
  { short: 'NE', name: 'noreste' },
  { short: 'E', name: 'este' },
  { short: 'SE', name: 'sureste' },
  { short: 'S', name: 'sur' },
  { short: 'SO', name: 'suroeste' },
  { short: 'O', name: 'oeste' },
  { short: 'NO', name: 'noroeste' },
]

export const norm360 = (deg: number) => ((deg % 360) + 360) % 360

/** Rumbo de plano de un vector del plano. */
export const planBearing = (d: Vec2): number => norm360(rad2deg(Math.atan2(d.x, -d.y)))

/** Sector (0–7, desde el norte y en sentido horario) de un rumbo de brújula. */
export const sectorOf = (compassDeg: number): number => Math.round(norm360(compassDeg) / 45) % 8

export const cardinalAt = (sector: number): Cardinal => CARDINALS[sector]

/** Punto cardinal hacia el que apunta un vector del plano. */
export const cardinalOf = (d: Vec2, northDeg: number): Cardinal => CARDINALS[sectorOf(planBearing(d) - northDeg)]
