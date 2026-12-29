import { validateCloset } from '../src/closet/logic'
import type { ClosetDesign, ClosetModule } from '../src/core/types'
import { CLOSET_MODULE_TYPES } from '../src/core/types'

/**
 * Revisa una propuesta de closet con la MISMA validación que muestra la app (src/closet/logic.ts → validateCloset)
 * y devuelve los problemas en texto para pedirle al modelo que los corrija antes de entregar.
 * Sólo cuenta lo que introduce la propuesta: los avisos del closet en sí (p. ej. subtecho) se ignoran.
 */

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)

function closetFromContext(context: unknown): ClosetDesign | null {
  if (!isRecord(context) || !isRecord(context.closet)) return null
  const c = context.closet as unknown as ClosetDesign
  if (![c.width, c.depth, c.height, c.panelThickness].every(isNum) || !Array.isArray(c.modules)) return null
  return c
}

export function reviewClosetProposal(context: unknown, proposal: unknown): string[] {
  const closet = closetFromContext(context)
  if (!closet || !isRecord(proposal) || !Array.isArray(proposal.modules)) return []

  const modules: ClosetModule[] = []
  const index = new Map<string, number>()
  proposal.modules.forEach((raw: unknown, i: number) => {
    if (!isRecord(raw)) return
    const type = raw.type
    if (typeof type !== 'string' || !(CLOSET_MODULE_TYPES as readonly string[]).includes(type)) return
    if (![raw.x, raw.y, raw.width, raw.height].every(isNum)) return
    const id = `p${i}`
    index.set(id, i + 1)
    modules.push({ ...(raw as unknown as ClosetModule), id, groupId: undefined, productId: undefined })
  })
  if (modules.length === 0) return []

  const byId = new Map(modules.map((m) => [m.id, m]))
  const issues = validateCloset({ ...closet, modules })
  const out: string[] = []
  const seen = new Set<string>()
  for (const it of issues) {
    if (!it.moduleId) continue // problemas del closet, no de la propuesta
    const m = byId.get(it.moduleId)
    const n = index.get(it.moduleId)
    const where = m ? `módulo #${n} (${m.type}, x=${m.x}, y=${m.y}, ${m.width}×${m.height})` : 'módulo'
    const line = `- ${it.level === 'error' ? 'ERROR' : 'Aviso'} en ${where}: ${it.message}`
    if (seen.has(line)) continue
    seen.add(line)
    out.push(line)
  }
  return out.slice(0, 20)
}

export function correctionMessage(problems: string[]): string {
  return [
    'La app revisó tu propuesta con sus propias reglas y encontró estos problemas:',
    ...problems,
    '',
    'Corrígelos y entrega de nuevo la propuesta COMPLETA en la salida estructurada (todos los módulos, no sólo los cambiados).',
    'NO escribas texto en esta respuesta: la app ya avisa a la persona de que corregiste las medidas. Sólo la salida estructurada.',
  ].join('\n')
}
