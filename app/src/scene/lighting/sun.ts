import { useMemo } from 'react'
import { Color } from 'three'
import type { Environment } from '../../core/types'
import { deg2rad, isNight as envIsNight, SUNRISE, SUNSET } from '../../core/units'
import { useProject } from '../../store/useProject'

/**
 * Modelo solar sencillo (trópico). Todas las funciones son puras.
 *  - Sale por el este (SUNRISE), pasa casi cenital al mediodía (ligeramente al sur) y se pone por el oeste (SUNSET).
 *  - El norte del plano apunta a −y (−Z en 3D) rotado `northDeg` grados en sentido horario.
 *  - De noche la fuente activa pasa a ser la luna (dirección opuesta al sol), muy tenue y azulada.
 */
export interface SunState {
  /** Vector unitario [x,y,z] (ejes de mundo) HACIA la fuente de luz activa (sol de día, luna de noche). */
  direction: [number, number, number]
  /** Elevación del SOL sobre el horizonte, en grados (negativa de noche). */
  elevationDeg: number
  /** Intensidad de la luz direccional activa (sol o luna). */
  intensity: number
  /** Color (hex) de la luz direccional activa. */
  color: string
  isNight: boolean
  /** Intensidad de la luz hemisférica (relleno mínimo: la luz suave la pone el mapa de entorno). */
  ambient: number
  /** Intensidad del mapa de entorno (reflejos y luz del cielo). */
  environment: number
  /** Dirección unitaria hacia el sol (puede apuntar bajo el horizonte); para el cielo. */
  sunDirection: [number, number, number]
  /** Colores de la luz hemisférica. */
  skyColor: string
  groundColor: string
  /** 0 = pleno día, 1 = noche cerrada (transición suave por el crepúsculo). */
  nightFactor: number
}

/** Altura media del sol a mediodía a lo largo del año en Santo Domingo (18,5° N). */
export const MAX_SUN_ELEVATION = 71.5
const MAX_SUN_BELOW = 38

export const sstep = (e0: number, e1: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

const tmpA = new Color()
const tmpB = new Color()
const hex = (c: Color) => '#' + c.getHexString()
const mixHex = (a: string, b: string, t: number) => hex(tmpA.set(a).lerp(tmpB.set(b), Math.min(1, Math.max(0, t))))

const SUN_STOPS: [number, string][] = [
  [-3, '#ff6a2a'],
  [0, '#ff8a42'],
  [6, '#ffb577'],
  [15, '#ffe0b8'],
  [35, '#fff4e6'],
  [90, '#ffffff'],
]
function sunColor(e: number): string {
  if (e <= SUN_STOPS[0][0]) return SUN_STOPS[0][1]
  for (let i = 1; i < SUN_STOPS.length; i++) {
    const [e1, c1] = SUN_STOPS[i]
    const [e0, c0] = SUN_STOPS[i - 1]
    if (e <= e1) return mixHex(c0, c1, (e - e0) / (e1 - e0))
  }
  return SUN_STOPS[SUN_STOPS.length - 1][1]
}

export function computeSun(env: Environment): SunState {
  const t = ((env.timeOfDay % 24) + 24) % 24
  const dayLen = SUNSET - SUNRISE
  let az: number // acimut brújula: 0 = norte, 90 = este, 180 = sur
  let el: number
  if (t >= SUNRISE && t <= SUNSET) {
    const f = (t - SUNRISE) / dayLen
    el = MAX_SUN_ELEVATION * Math.sin(Math.PI * f)
    az = 90 + 180 * f
  } else {
    const nightLen = 24 - dayLen
    const n = (t > SUNSET ? t - SUNSET : t + 24 - SUNSET) / nightLen
    el = -MAX_SUN_BELOW * Math.sin(Math.PI * n)
    az = 270 + 180 * n
  }
  const elR = deg2rad(el)
  const azR = deg2rad(az)
  const ce = Math.cos(elR)
  // base: este = +X, norte = −Z (plano con northDeg = 0)
  const bx = Math.sin(azR) * ce
  const bz = -Math.cos(azR) * ce
  const by = Math.sin(elR)
  // rotar northDeg en sentido horario visto desde arriba (igual que units.rotate)
  const nr = deg2rad(env.northDeg || 0)
  const cs = Math.cos(nr)
  const sn = Math.sin(nr)
  const sx = bx * cs - bz * sn
  const sz = bx * sn + bz * cs
  const sunDirection: [number, number, number] = [sx, by, sz]

  // sol
  const base = sstep(-3, 14, el)
  const elevK = Math.pow(Math.max(0, Math.sin(elR)), 0.5)
  const sunI = 2.75 * base * (0.45 + 0.55 * elevK)
  // luna (solo cuando el sol está bajo el horizonte; ambas ≈ 0 en el cruce → sin saltos)
  const moonI = 0.95 * sstep(-3, -16, el)
  const useMoon = el < -3
  const direction: [number, number, number] = useMoon ? [-sx, -by, -sz] : sunDirection

  const dayK = sstep(-8, 12, el)
  const dusk = (1 - sstep(0, 14, el)) * dayK
  const sky = mixHex(mixHex('#3b4f86', '#f2f3f5', dayK), '#ffb68a', dusk * 0.55)
  const ground = mixHex('#141824', '#e8dac4', dayK)

  return {
    direction,
    elevationDeg: el,
    intensity: useMoon ? moonI : sunI,
    color: useMoon ? '#8ea6ff' : sunColor(el),
    isNight: envIsNight(env),
    ambient: 0.42,
    environment: 0.6 - 0.08 * dayK,
    sunDirection,
    skyColor: sky,
    groundColor: ground,
    nightFactor: 1 - sstep(-9, 3, el),
  }
}

/** Estado solar reactivo según project.environment. */
export function useSunState(): SunState {
  const timeOfDay = useProject((s) => s.project.environment.timeOfDay)
  const northDeg = useProject((s) => s.project.environment.northDeg)
  const lights = useProject((s) => s.project.environment.lights)
  return useMemo(() => computeSun({ timeOfDay, northDeg, lights }), [timeOfDay, northDeg, lights])
}
