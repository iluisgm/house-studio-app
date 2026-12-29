import { randomBytes } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { configDir } from './ai/config'
import { isRecord } from './http'

/** Permiso para que una IA externa se conecte por MCP. Archivo propio: desconectar el chat no debe borrarlo. */
export interface McpConfig {
  enabled: boolean
  /** '' = aún no se ha creado. */
  key: string
}

const file = () => path.join(configDir(), 'mcp.json')
export const newKey = () => `hs_${randomBytes(24).toString('base64url')}`

export async function readMcpConfig(): Promise<McpConfig> {
  try {
    const j = JSON.parse(await fs.readFile(file(), 'utf8')) as unknown
    if (isRecord(j) && typeof j.key === 'string' && /^hs_[\w-]{20,}$/.test(j.key)) return { enabled: j.enabled === true, key: j.key }
  } catch {
    /* sin configurar */
  }
  return { enabled: false, key: '' }
}

export async function writeMcpConfig(c: McpConfig): Promise<void> {
  await fs.mkdir(configDir(), { recursive: true, mode: 0o700 })
  const tmp = `${file()}.${randomBytes(4).toString('hex')}.tmp`
  await fs.writeFile(tmp, JSON.stringify(c, null, 2), { encoding: 'utf8', mode: 0o600 })
  await fs.rename(tmp, file())
}
