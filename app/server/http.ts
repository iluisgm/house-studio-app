import type { IncomingMessage, ServerResponse } from 'node:http'

/** Ayudantes HTTP compartidos por los plugins de la API local (aiPlugin, catalogPlugin). */

export class HttpError extends Error {
  status: number
  code?: string
  constructor(status: number, message: string, code?: string) {
    super(message)
    this.name = 'HttpError'
    this.status = status
    this.code = code
  }
}

export function sendJson(res: ServerResponse, status: number, body: unknown): void {
  if (res.headersSent) return
  const data = JSON.stringify(body)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(data),
  })
  res.end(data)
}

export const TOO_BIG_DEFAULT = 'La solicitud es demasiado grande.'

export function readBody(req: IncomingMessage, limit: number, tooBigMsg = TOO_BIG_DEFAULT): Promise<string> {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length'])
    if (Number.isFinite(declared) && declared > limit) {
      reject(new HttpError(413, tooBigMsg))
      req.resume()
      return
    }
    const chunks: Buffer[] = []
    let total = 0
    req.on('data', (c: Buffer) => {
      total += c.length
      if (total > limit) {
        reject(new HttpError(413, tooBigMsg))
        req.destroy()
        return
      }
      chunks.push(c)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

export async function readJson(req: IncomingMessage, limit: number, tooBigMsg?: string): Promise<unknown> {
  const type = String(req.headers['content-type'] ?? '')
  if (!type.includes('application/json')) throw new HttpError(415, 'Se esperaba JSON.')
  const raw = await readBody(req, limit, tooBigMsg)
  try {
    return JSON.parse(raw)
  } catch {
    throw new HttpError(400, 'El cuerpo de la solicitud no es JSON válido.')
  }
}

/** Evita que otra página web abierta en el navegador use este servidor local (CSRF). */
export function sameOrigin(req: IncomingMessage): boolean {
  const origin = req.headers.origin
  if (!origin) return true
  try {
    return new URL(origin).host === req.headers.host
  } catch {
    return false
  }
}

export function isRecord(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x)
}
