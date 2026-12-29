import type { Environment, Vec2, Wall } from './types'

/**
 * UNIDADES Y EJES
 * ---------------------------------------------------------------------------
 * Dominio: centímetros. Mundo three.js: METROS.
 * Todo lo que se dibuja a partir del dominio va dentro de <group scale={CM}>
 * (ver scene/SceneCm), así la geometría se construye directamente en cm.
 *
 *   plano (x, y)  →  3D local-cm [x, elevación, y]
 *   rotación (grados, horaria en planta)  →  rotation.y = rotationToY(grados)
 *
 * OJO: los eventos de puntero de R3F (`e.point`) vienen en mundo (metros).
 * Usa worldToPlan(e.point) para obtener cm del plano.
 */
export const CM = 0.01

export const planTo3D = (p: Vec2, elevation = 0): [number, number, number] => [p.x, elevation, p.y]

export const worldToPlan = (p: { x: number; z: number }): Vec2 => ({ x: p.x / CM, y: p.z / CM })

export const rotationToY = (deg: number): number => (-deg * Math.PI) / 180

export const deg2rad = (d: number) => (d * Math.PI) / 180
export const rad2deg = (r: number) => (r * 180) / Math.PI

/* ----------------------------------------------------------- vectores 2D */
export const v = (x: number, y: number): Vec2 => ({ x, y })
export const add = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x + b.x, y: a.y + b.y })
export const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y })
export const mul = (a: Vec2, s: number): Vec2 => ({ x: a.x * s, y: a.y * s })
export const dot = (a: Vec2, b: Vec2) => a.x * b.x + a.y * b.y
export const cross = (a: Vec2, b: Vec2) => a.x * b.y - a.y * b.x
export const len = (a: Vec2) => Math.hypot(a.x, a.y)
export const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y)
export const norm = (a: Vec2): Vec2 => {
  const l = len(a) || 1
  return { x: a.x / l, y: a.y / l }
}
export const lerp = (a: Vec2, b: Vec2, t: number): Vec2 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
/** Rota un vector `deg` grados en sentido horario de pantalla (y hacia abajo). */
export const rotate = (a: Vec2, deg: number): Vec2 => {
  const r = deg2rad(deg)
  const c = Math.cos(r)
  const s = Math.sin(r)
  return { x: a.x * c - a.y * s, y: a.x * s + a.y * c }
}
export const snap = (n: number, step: number) => (step > 0 ? Math.round(n / step) * step : n)
export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

/* ---------------------------------------------------------------- paredes */
export const wallLength = (w: Wall) => dist(w.a, w.b)
/** Dirección unitaria a → b. */
export const wallDir = (w: Wall): Vec2 => norm(sub(w.b, w.a))
/** Normal unitaria (dir rotada +90° horario en pantalla). */
export const wallNormal = (w: Wall): Vec2 => {
  const d = wallDir(w)
  return { x: -d.y, y: d.x }
}
/** Ángulo de la pared en grados (convención SVG). */
export const wallAngle = (w: Wall) => rad2deg(Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x))
/** Punto sobre el eje de la pared a `offset` cm de `a`. */
export const pointOnWall = (w: Wall, offset: number): Vec2 => add(w.a, mul(wallDir(w), offset))
/** Proyección de un punto sobre la pared: offset (cm desde a, sin acotar) y distancia perpendicular con signo. */
export const projectOnWall = (w: Wall, p: Vec2): { offset: number; distance: number } => {
  const d = wallDir(w)
  const ap = sub(p, w.a)
  return { offset: dot(ap, d), distance: cross(d, ap) }
}

/* ---------------------------------------------------------------- formato */
export const fmtCm = (n: number) => `${Math.round(n * 10) / 10} cm`
export const fmtM = (n: number) => `${(n / 100).toFixed(2)} m`
export const fmtM2 = (m2: number) => `${m2.toFixed(1)} m²`
export const fmtTime = (t: number) => {
  const h = Math.floor(t) % 24
  const m = Math.round((t - Math.floor(t)) * 60) % 60
  const ampm = h >= 12 ? 'pm' : 'am'
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h12}:${String(m).padStart(2, '0')} ${ampm}`
}

/* ---------------------------------------------------------------- ambiente */
export const SUNRISE = 6.25
export const SUNSET = 18.75
export const isNight = (env: Environment) => env.timeOfDay < SUNRISE || env.timeOfDay > SUNSET
/** ¿Deben estar encendidas las luces interiores? */
export const areLightsOn = (env: Environment) => (env.lights === 'auto' ? isNight(env) || env.timeOfDay > 17.75 : env.lights === 'on')

let _n = 0
/** Id corto único. */
export const uid = (prefix = 'id'): string =>
  `${prefix}_${Date.now().toString(36)}${(_n++).toString(36)}${Math.random().toString(36).slice(2, 6)}`
