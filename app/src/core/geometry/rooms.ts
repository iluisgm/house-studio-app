import type { Room, Vec2, Wall } from '../types'

/**
 * Detecta habitaciones (caras cerradas) a partir de las paredes.
 * CONTRATO (no cambiar la firma):
 *  - Las paredes pueden encontrarse en esquinas o en T SIN estar partidas
 *    (una pared puede terminar en medio de otra). Tolerancia de union: ~6 cm.
 *  - Devuelve solo caras interiores (no la cara exterior infinita).
 *  - Room.id = ids de pared ordenados y unidos con "|". Room.area en m2.
 *
 * Algoritmo: grafo plano (partir segmentos en cruces y uniones en T, fusionar
 * vertices cercanos), podar ramas colgantes, recorrer caras con medias-aristas
 * y descartar las caras exteriores (area con signo negativo).
 */

const TOL = 6
/** Caras menores que esto (cm²) se consideran astillas numericas. */
const MIN_AREA_CM2 = 2000

interface Seg {
  a: Vec2
  b: Vec2
  wallId: string
  len: number
}

const isFiniteVec = (p: Vec2 | undefined): p is Vec2 => !!p && Number.isFinite(p.x) && Number.isFinite(p.y)

/** Distancia punto-segmento y parametro t (sin acotar) de la proyeccion. */
function projectParam(p: Vec2, s: Seg): { t: number; d: number } {
  const dx = s.b.x - s.a.x
  const dy = s.b.y - s.a.y
  const l2 = dx * dx + dy * dy
  if (l2 < 1e-9) return { t: 0, d: Math.hypot(p.x - s.a.x, p.y - s.a.y) }
  const t = ((p.x - s.a.x) * dx + (p.y - s.a.y) * dy) / l2
  const tc = Math.max(0, Math.min(1, t))
  return { t, d: Math.hypot(p.x - (s.a.x + dx * tc), p.y - (s.a.y + dy * tc)) }
}

/** Interseccion de dos segmentos (parametros t,u) con un pequeño margen en cm. */
function segIntersect(s1: Seg, s2: Seg): { t: number; u: number } | null {
  const rx = s1.b.x - s1.a.x
  const ry = s1.b.y - s1.a.y
  const sx = s2.b.x - s2.a.x
  const sy = s2.b.y - s2.a.y
  const den = rx * sy - ry * sx
  if (Math.abs(den) < 1e-9 * s1.len * s2.len + 1e-12) return null
  const qx = s2.a.x - s1.a.x
  const qy = s2.a.y - s1.a.y
  const t = (qx * sy - qy * sx) / den
  const u = (qx * ry - qy * rx) / den
  const mt = TOL / s1.len
  const mu = TOL / s2.len
  if (t < -mt || t > 1 + mt || u < -mu || u > 1 + mu) return null
  return { t, u }
}

function signedArea(poly: Vec2[]): number {
  let a = 0
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]
    const q = poly[(i + 1) % poly.length]
    a += p.x * q.y - q.x * p.y
  }
  return a / 2
}

function centroidOf(poly: Vec2[], area: number): Vec2 {
  let cx = 0
  let cy = 0
  if (Math.abs(area) < 1e-9) {
    for (const p of poly) {
      cx += p.x
      cy += p.y
    }
    return { x: cx / poly.length, y: cy / poly.length }
  }
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]
    const q = poly[(i + 1) % poly.length]
    const f = p.x * q.y - q.x * p.y
    cx += (p.x + q.x) * f
    cy += (p.y + q.y) * f
  }
  return { x: cx / (6 * area), y: cy / (6 * area) }
}

/** Quita vertices colineales y repetidos de un poligono cerrado. */
function simplify(poly: Vec2[]): Vec2[] {
  let pts = poly.slice()
  let changed = true
  while (changed && pts.length > 3) {
    changed = false
    for (let i = 0; i < pts.length; i++) {
      const p = pts[(i - 1 + pts.length) % pts.length]
      const c = pts[i]
      const n = pts[(i + 1) % pts.length]
      const ax = c.x - p.x
      const ay = c.y - p.y
      const bx = n.x - c.x
      const by = n.y - c.y
      const la = Math.hypot(ax, ay)
      const lb = Math.hypot(bx, by)
      if (la < 1e-6 || lb < 1e-6) {
        pts.splice(i, 1)
        changed = true
        break
      }
      const cr = (ax * by - ay * bx) / (la * lb)
      const dt = (ax * bx + ay * by) / (la * lb)
      if (Math.abs(cr) < 1e-3 && dt > 0) {
        pts.splice(i, 1)
        changed = true
        break
      }
    }
  }
  pts = pts.map((p) => ({ x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 }))
  return pts
}

export function detectRooms(walls: Wall[]): Room[] {
  try {
    return detect(walls)
  } catch {
    return []
  }
}

function detect(walls: Wall[]): Room[] {
  if (!Array.isArray(walls)) return []
  const segs: Seg[] = []
  for (const w of walls) {
    if (!w || !isFiniteVec(w.a) || !isFiniteVec(w.b)) continue
    const len = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y)
    if (len < 1) continue
    segs.push({ a: { x: w.a.x, y: w.a.y }, b: { x: w.b.x, y: w.b.y }, wallId: String(w.id), len })
  }
  if (segs.length < 3) return []

  // 1) parametros de corte por segmento
  const cuts: number[][] = segs.map(() => [0, 1])
  for (let i = 0; i < segs.length; i++) {
    for (let j = i + 1; j < segs.length; j++) {
      const s1 = segs[i]
      const s2 = segs[j]
      const x = segIntersect(s1, s2)
      if (x) {
        cuts[i].push(x.t)
        cuts[j].push(x.u)
      }
      // uniones en T / casi-uniones: extremo de uno cerca del interior del otro
      for (const p of [s2.a, s2.b]) {
        const pr = projectParam(p, s1)
        if (pr.d <= TOL) cuts[i].push(pr.t)
      }
      for (const p of [s1.a, s1.b]) {
        const pr = projectParam(p, s2)
        if (pr.d <= TOL) cuts[j].push(pr.t)
      }
    }
  }

  // 2) vertices fusionados
  const verts: Vec2[] = []
  const vertexFor = (p: Vec2): number => {
    for (let k = 0; k < verts.length; k++) {
      if (Math.hypot(verts[k].x - p.x, verts[k].y - p.y) <= TOL) return k
    }
    verts.push({ x: p.x, y: p.y })
    return verts.length - 1
  }
  // Primero registrar los extremos reales (dan mejores posiciones de vertice)
  for (const s of segs) {
    vertexFor(s.a)
    vertexFor(s.b)
  }

  // 3) aristas
  const edges = new Map<string, { u: number; v: number; walls: Set<string> }>()
  segs.forEach((s, i) => {
    const ts = cuts[i]
      .map((t) => Math.max(0, Math.min(1, t)))
      .filter((t) => Number.isFinite(t))
      .sort((p, q) => p - q)
    const ids: number[] = []
    for (const t of ts) {
      const id = vertexFor({ x: s.a.x + (s.b.x - s.a.x) * t, y: s.a.y + (s.b.y - s.a.y) * t })
      if (ids[ids.length - 1] !== id) ids.push(id)
    }
    for (let k = 0; k + 1 < ids.length; k++) {
      const u = ids[k]
      const v = ids[k + 1]
      if (u === v) continue
      const key = u < v ? `${u}_${v}` : `${v}_${u}`
      const e = edges.get(key)
      if (e) e.walls.add(s.wallId)
      else edges.set(key, { u: Math.min(u, v), v: Math.max(u, v), walls: new Set([s.wallId]) })
    }
  })

  // 4) adyacencia + poda de ramas colgantes
  const adj = new Map<number, Set<number>>()
  const link = (u: number, v: number) => {
    if (!adj.has(u)) adj.set(u, new Set())
    adj.get(u)!.add(v)
  }
  for (const e of edges.values()) {
    link(e.u, e.v)
    link(e.v, e.u)
  }
  let pruned = true
  while (pruned) {
    pruned = false
    for (const [u, ns] of adj) {
      if (ns.size <= 1) {
        for (const v of ns) adj.get(v)?.delete(u)
        adj.delete(u)
        pruned = true
      }
    }
  }
  if (adj.size < 3) return []

  // 5) vecinos ordenados por angulo
  const sorted = new Map<number, number[]>()
  for (const [u, ns] of adj) {
    const pu = verts[u]
    sorted.set(
      u,
      [...ns].sort((p, q) => Math.atan2(verts[p].y - pu.y, verts[p].x - pu.x) - Math.atan2(verts[q].y - pu.y, verts[q].x - pu.x)),
    )
  }

  // 6) recorrido de caras: siguiente = vecino anterior (en orden angular) al de regreso
  const visited = new Set<string>()
  const rooms: Room[] = []
  const usedIds = new Map<string, number>()
  const edgeWalls = (u: number, v: number) => edges.get(u < v ? `${u}_${v}` : `${v}_${u}`)?.walls
  const maxSteps = edges.size * 2 + 4

  for (const [u0, ns0] of sorted) {
    for (const v0 of ns0) {
      const startKey = `${u0}>${v0}`
      if (visited.has(startKey)) continue
      const face: number[] = []
      const wallSet = new Set<string>()
      let u = u0
      let v = v0
      let ok = false
      for (let step = 0; step < maxSteps; step++) {
        const key = `${u}>${v}`
        if (visited.has(key)) {
          ok = u === u0 && v === v0
          break
        }
        visited.add(key)
        face.push(u)
        edgeWalls(u, v)?.forEach((w) => wallSet.add(w))
        const around = sorted.get(v)
        if (!around || around.length === 0) break
        const idx = around.indexOf(u)
        const next = around[(idx - 1 + around.length) % around.length]
        u = v
        v = next
      }
      if (!ok || face.length < 3) continue
      const poly = face.map((k) => verts[k])
      const a2 = signedArea(poly)
      // Con este recorrido las caras acotadas tienen area con signo POSITIVO y la(s)
      // exterior(es) negativo (algebraicamente, independiente de que y apunte hacia abajo).
      if (a2 < MIN_AREA_CM2) continue
      const polygon = simplify(poly)
      if (polygon.length < 3) continue
      const area = Math.abs(signedArea(polygon))
      const ids = [...wallSet].sort()
      let id = ids.join('|')
      const n = usedIds.get(id) ?? 0
      usedIds.set(id, n + 1)
      if (n > 0) id = `${id}#${n + 1}`
      rooms.push({
        id,
        polygon,
        wallIds: ids,
        area: Math.round((area / 10000) * 100) / 100,
        centroid: centroidOf(polygon, signedArea(polygon)),
      })
    }
  }
  return rooms
}
