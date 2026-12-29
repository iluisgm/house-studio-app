import { promises as fs } from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { MODEL_ID_PATTERN } from '../../src/ai/models'
import type { ProviderId } from '../../src/ai/providers'
import { getProvider } from '../../src/ai/providers'
import { isRecord } from '../http'
import { AiError } from './types'

/**
 * Conexión elegida por la persona. Se guarda FUERA del proyecto (~/.house-studio/ai.json): así no acaba en git y el
 * servidor de Vite, que sirve los archivos de la carpeta de la app, no puede entregarla al navegador.
 */
export interface AiConfig {
  provider: ProviderId
  baseUrl: string
  apiKey: string
  /** '' = aún no se ha elegido. */
  model: string
}

export const configDir = () => (process.env.HOUSE_STUDIO_CONFIG_DIR ?? '').trim() || path.join(os.homedir(), '.house-studio')
export const configFile = () => path.join(configDir(), 'ai.json')

export async function readConfig(): Promise<AiConfig | null> {
  try {
    const j = JSON.parse(await fs.readFile(configFile(), 'utf8')) as unknown
    if (!isRecord(j)) return null
    const p = getProvider(j.provider)
    if (!p) return null
    const apiKey = typeof j.apiKey === 'string' ? j.apiKey : ''
    if (p.key === 'required' && !apiKey) return null
    return {
      provider: p.id,
      baseUrl: p.editableUrl ? checkBaseUrl(j.baseUrl) : p.baseUrl,
      apiKey,
      model: typeof j.model === 'string' && MODEL_ID_PATTERN.test(j.model) ? j.model : '',
    }
  } catch {
    return null
  }
}

export async function writeConfig(c: AiConfig): Promise<void> {
  await fs.mkdir(configDir(), { recursive: true, mode: 0o700 })
  const tmp = `${configFile()}.${process.pid}.tmp`
  await fs.writeFile(tmp, JSON.stringify(c, null, 2), { encoding: 'utf8', mode: 0o600 })
  await fs.rename(tmp, configFile())
}

export async function deleteConfig(): Promise<void> {
  await fs.rm(configFile(), { force: true })
}

/** ¿Está en este equipo o en la red de casa? Sólo ahí se acepta http sin cifrar. */
function isLocalHost(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, '').toLowerCase()
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h === '::1') return true
  if (net.isIP(h) !== 4) return false
  const [a, b] = h.split('.').map(Number)
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31)
}

export function checkBaseUrl(raw: unknown): string {
  let u: URL
  try {
    u = new URL(String(raw ?? '').trim())
  } catch {
    throw new AiError(400, 'Escribe la dirección completa, por ejemplo http://localhost:11434/v1')
  }
  if (u.username || u.password || u.search || u.hash) throw new AiError(400, 'La dirección no puede llevar usuario, contraseña ni parámetros.')
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && isLocalHost(u.hostname))) {
    throw new AiError(400, 'Fuera de tu equipo o tu red la dirección debe empezar por https://')
  }
  return u.toString().replace(/\/+$/, '')
}
