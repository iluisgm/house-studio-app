import dns from 'node:dns'
import type { IncomingHttpHeaders } from 'node:http'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import type { Readable } from 'node:stream'
import zlib from 'node:zlib'

/**
 * Descarga HTTP(S) endurecida contra SSRF.
 *  - Sólo http/https, puertos 80/443, sin credenciales en la URL.
 *  - Bloquea localhost, redes privadas, link-local, CGNAT, multicast, etc. (IPv4 e IPv6, incl. IPv4 mapeada).
 *  - La validación de IP se hace en el `lookup` de la conexión (no hay ventana para DNS-rebinding).
 *  - Redirecciones manuales (cada salto se revalida), timeout global y tope de bytes.
 */

export class FetchError extends Error {
  code: string
  status: number
  /** true = el sitio probablemente bloquea descargas automáticas. */
  blocked: boolean
  constructor(code: string, message: string, status = 502, blocked = false) {
    super(message)
    this.name = 'FetchError'
    this.code = code
    this.status = status
    this.blocked = blocked
  }
}

/* ------------------------------------------------------------- IPs */

function blockedV4(a: number, b: number, c: number): boolean {
  if (a === 0 || a === 10 || a === 127) return true
  if (a === 100 && b >= 64 && b <= 127) return true // CGNAT
  if (a === 169 && b === 254) return true // link-local / metadata cloud
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && b === 168) return true
  if (a === 192 && b === 0 && c === 0) return true
  if (a === 192 && b === 0 && c === 2) return true
  if (a === 198 && (b === 18 || b === 19)) return true
  if (a === 198 && b === 51 && c === 100) return true
  if (a === 203 && b === 0 && c === 113) return true
  if (a >= 224) return true // multicast + reservado + broadcast
  return false
}

function parseIPv6(input: string): number[] | null {
  let s = input.toLowerCase()
  const zone = s.indexOf('%')
  if (zone >= 0) s = s.slice(0, zone)
  // cola IPv4 incrustada (::ffff:1.2.3.4)
  const lastColon = s.lastIndexOf(':')
  const tail = s.slice(lastColon + 1)
  if (tail.includes('.')) {
    const p = tail.split('.').map(Number)
    if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null
    s = `${s.slice(0, lastColon + 1)}${((p[0] << 8) | p[1]).toString(16)}:${((p[2] << 8) | p[3]).toString(16)}`
  }
  const halves = s.split('::')
  if (halves.length > 2) return null
  const head = halves[0] ? halves[0].split(':') : []
  const rest = halves.length === 2 && halves[1] ? halves[1].split(':') : []
  let groups: string[]
  if (halves.length === 2) {
    const missing = 8 - head.length - rest.length
    if (missing < 1) return null
    groups = [...head, ...Array<string>(missing).fill('0'), ...rest]
  } else {
    groups = head
  }
  if (groups.length !== 8) return null
  const out = groups.map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : NaN))
  return out.some(Number.isNaN) ? null : out
}

export function isBlockedIp(ip: string): boolean {
  const kind = net.isIP(ip)
  if (kind === 4) {
    const [a, b, c] = ip.split('.').map(Number)
    return blockedV4(a, b, c)
  }
  if (kind === 6) {
    const h = parseIPv6(ip)
    if (!h) return true
    const v4 = (hi: number, lo: number) => blockedV4(hi >> 8, hi & 255, lo >> 8)
    if (h.every((x) => x === 0)) return true // ::
    if (h.slice(0, 7).every((x) => x === 0) && h[7] === 1) return true // ::1
    if (h.slice(0, 5).every((x) => x === 0) && h[5] === 0xffff) return v4(h[6], h[7]) // ::ffff:a.b.c.d
    if (h.slice(0, 6).every((x) => x === 0)) return true // ::a.b.c.d (obsoleta)
    if (h[0] === 0x64 && h[1] === 0xff9b) return v4(h[6], h[7]) // NAT64
    if (h[0] === 0x2002) return v4(h[1], h[2]) // 6to4
    if (h[0] === 0x2001 && (h[1] === 0 || h[1] === 0xdb8)) return true // Teredo / documentación
    if ((h[0] & 0xfe00) === 0xfc00) return true // fc00::/7 (ULA)
    if ((h[0] & 0xffc0) === 0xfe80) return true // fe80::/10
    if ((h[0] & 0xff00) === 0xff00) return true // multicast
    return false
  }
  return true
}

const BLOCKED_SUFFIXES = ['.localhost', '.local', '.internal', '.lan', '.home', '.corp', '.intranet', '.localdomain', '.home.arpa']

function isBlockedHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/\.$/, '').replace(/^\[|\]$/g, '')
  if (!h) return true
  if (net.isIP(h)) return isBlockedIp(h)
  if (h === 'localhost') return true
  if (BLOCKED_SUFFIXES.some((s) => h.endsWith(s))) return true
  if (!h.includes('.')) return true
  return false
}

/** Lanza FetchError si la URL no es segura de descargar. */
export function assertSafeUrl(url: URL): void {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new FetchError('bad_url', 'Sólo se admiten enlaces http o https.', 400)
  }
  if (url.username || url.password) {
    throw new FetchError('bad_url', 'El enlace no puede incluir usuario ni contraseña.', 400)
  }
  if (url.port && url.port !== '80' && url.port !== '443') {
    throw new FetchError('bad_url', 'Sólo se admiten los puertos web estándar (80 y 443).', 400)
  }
  if (isBlockedHostname(url.hostname)) {
    throw new FetchError('forbidden_host', 'Ese enlace apunta a una dirección local o privada y no se puede abrir.', 400)
  }
}

const safeLookup: net.LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) {
      callback(err, '', 4)
      return
    }
    const list = addresses as dns.LookupAddress[]
    if (list.length === 0 || list.some((a) => isBlockedIp(a.address))) {
      callback(new FetchError('forbidden_host', 'Ese enlace resuelve a una dirección local o privada.', 400), '', 4)
      return
    }
    if (options.all) callback(null, list)
    else callback(null, list[0].address, list[0].family)
  })
}

/* ------------------------------------------------------------- GET */

export interface GetLimits {
  maxBytes: number
  /** true = si se supera maxBytes se corta y se devuelve lo leído; false = error. */
  truncate: boolean
}

export interface GetOptions {
  timeoutMs: number
  accept: string
  /** Decide, a partir de cabeceras, si se descarga el cuerpo (y cuánto). String = error. maxBytes 0 = no leer cuerpo. */
  decide: (status: number, headers: IncomingHttpHeaders) => GetLimits | string
}

export interface GetResult {
  status: number
  headers: IncomingHttpHeaders
  body: Buffer
  truncated: boolean
  url: URL
}

const UA = 'Mozilla/5.0 (compatible; HouseStudio/1.0; link-preview)'

function httpGetOnce(url: URL, opts: GetOptions): Promise<GetResult> {
  assertSafeUrl(url)
  return new Promise<GetResult>((resolve, reject) => {
    let settled = false
    const done = (fn: () => void) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      fn()
    }
    const lib = url.protocol === 'https:' ? https : http
    const req = lib.request(
      url,
      {
        method: 'GET',
        agent: false,
        lookup: safeLookup,
        headers: {
          'user-agent': UA,
          accept: opts.accept,
          'accept-language': 'es,en;q=0.8',
          'accept-encoding': 'gzip, deflate, br',
        },
      },
      (res) => {
        const status = res.statusCode ?? 0
        const decision = opts.decide(status, res.headers)
        if (typeof decision === 'string') {
          res.destroy()
          done(() => reject(new FetchError('unsupported', decision, 502)))
          return
        }
        if (decision.maxBytes === 0) {
          res.destroy()
          done(() => resolve({ status, headers: res.headers, body: Buffer.alloc(0), truncated: false, url }))
          return
        }
        const declared = Number(res.headers['content-length'])
        if (!decision.truncate && Number.isFinite(declared) && declared > decision.maxBytes) {
          res.destroy()
          done(() => reject(new FetchError('too_large', 'El archivo es demasiado grande.', 413)))
          return
        }
        let source: Readable = res
        const enc = String(res.headers['content-encoding'] ?? '').toLowerCase().trim()
        if (enc === 'gzip' || enc === 'x-gzip') source = res.pipe(zlib.createGunzip())
        else if (enc === 'deflate') source = res.pipe(zlib.createInflate())
        else if (enc === 'br') source = res.pipe(zlib.createBrotliDecompress())
        else if (enc && enc !== 'identity') {
          res.destroy()
          done(() => reject(new FetchError('unsupported', 'Codificación de respuesta no soportada.', 502)))
          return
        }
        const chunks: Buffer[] = []
        let total = 0
        source.on('data', (chunk: Buffer) => {
          if (settled) return
          total += chunk.length
          if (total > decision.maxBytes) {
            if (decision.truncate) {
              const keep = chunk.length - (total - decision.maxBytes)
              if (keep > 0) chunks.push(chunk.subarray(0, keep))
              res.destroy()
              source.destroy()
              done(() => resolve({ status, headers: res.headers, body: Buffer.concat(chunks), truncated: true, url }))
            } else {
              res.destroy()
              source.destroy()
              done(() => reject(new FetchError('too_large', 'El archivo es demasiado grande.', 413)))
            }
            return
          }
          chunks.push(chunk)
        })
        source.on('end', () => done(() => resolve({ status, headers: res.headers, body: Buffer.concat(chunks), truncated: false, url })))
        source.on('error', (e) => done(() => reject(toFetchError(e))))
        res.on('error', (e) => done(() => reject(toFetchError(e))))
      },
    )
    const timer = setTimeout(() => {
      req.destroy()
      done(() => reject(new FetchError('timeout', 'El sitio tardó demasiado en responder.', 504, true)))
    }, opts.timeoutMs)
    req.on('error', (e) => done(() => reject(toFetchError(e))))
    req.end()
  })
}

function toFetchError(e: unknown): FetchError {
  if (e instanceof FetchError) return e
  const code = (e as NodeJS.ErrnoException | undefined)?.code
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return new FetchError('dns', 'No se encontró ese sitio. Revisa el enlace.', 502)
  if (code === 'ECONNREFUSED' || code === 'ECONNRESET' || code === 'ETIMEDOUT') {
    return new FetchError('connect', 'No se pudo conectar con el sitio.', 502, true)
  }
  return new FetchError('network', 'No se pudo descargar el enlace.', 502)
}

/** GET con hasta 5 redirecciones, revalidando cada salto. */
export async function safeGet(startUrl: URL, opts: GetOptions): Promise<GetResult> {
  let current = startUrl
  for (let hop = 0; hop <= 5; hop++) {
    const wrapped: GetOptions = {
      ...opts,
      decide: (status, headers) => (status >= 300 && status < 400 && headers.location ? { maxBytes: 0, truncate: true } : opts.decide(status, headers)),
    }
    const res = await httpGetOnce(current, wrapped)
    if (res.status >= 300 && res.status < 400 && res.headers.location) {
      try {
        current = new URL(res.headers.location, current)
      } catch {
        throw new FetchError('bad_redirect', 'El sitio devolvió una redirección inválida.', 502)
      }
      continue
    }
    return res
  }
  throw new FetchError('too_many_redirects', 'Demasiadas redirecciones.', 502)
}
