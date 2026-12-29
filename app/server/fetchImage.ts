import type { FetchImageResponse } from '../src/ai/protocol'
import { FetchError, assertSafeUrl, safeGet } from './netSafe'

/**
 * POST /api/ai/fetch-image — dado un enlace (p. ej. un pin de Pinterest o un producto de una tienda)
 * obtiene SU IMAGEN. Del HTML sólo se leen metadatos (og:image / twitter:image / título): el resto del
 * contenido de la página se descarta y nunca se trata como instrucciones.
 */

const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const MAX_HTML_BYTES = 1_500_000
const TIMEOUT_MS = 10_000

const BLOCKED_MSG =
  'No pude leer ese enlace (el sitio suele bloquear descargas automáticas, algo común en Pinterest). Súbeme una captura de pantalla de la imagen.'

export type Mime = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif'

function sniffImage(buf: Buffer): Mime | null {
  if (buf.length < 12) return null
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg'
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png'
  if (buf.toString('ascii', 0, 4) === 'GIF8') return 'image/gif'
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp'
  return null
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', ntilde: 'ñ', Ntilde: 'Ñ', uuml: 'ü', iexcl: '¡', iquest: '¿', raquo: '»', laquo: '«', times: '×', deg: '°', frac12: '½', frac14: '¼', frac34: '¾', ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', prime: '′', Prime: '″', middot: '·', copy: '©', reg: '®', trade: '™' }
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, g: string) => {
    if (g[0] === '#') {
      const code = g[1] === 'x' || g[1] === 'X' ? parseInt(g.slice(2), 16) : parseInt(g.slice(1), 10)
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m
    }
    return ENTITIES[g] ?? ENTITIES[g.toLowerCase()] ?? m
  })
}

function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {}
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g
  let m: RegExpExecArray | null
  while ((m = re.exec(tag))) out[m[1].toLowerCase()] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? '')
  return out
}

function cleanTitle(s: string | undefined): string | undefined {
  if (!s) return undefined
  // eslint-disable-next-line no-control-regex
  const t = s.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200)
  return t || undefined
}

export function extractMeta(html: string): { images: string[]; title?: string } {
  const props = new Map<string, string>()
  const imageLinks: string[] = []
  const tags = html.match(/<(?:meta|link)\s[^>]*>/gi) ?? []
  for (const tag of tags) {
    const a = attrs(tag)
    if (tag.slice(1, 5).toLowerCase() === 'meta') {
      const key = (a.property ?? a.name ?? a.itemprop ?? '').toLowerCase()
      if (key && a.content && !props.has(key)) props.set(key, a.content)
    } else if ((a.rel ?? '').toLowerCase() === 'image_src' && a.href) {
      imageLinks.push(a.href)
    }
  }
  const images = ['og:image', 'og:image:secure_url', 'og:image:url', 'twitter:image', 'twitter:image:src', 'image']
    .map((k) => props.get(k))
    .filter((x): x is string => !!x)
    .concat(imageLinks)
  const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]
  const title = cleanTitle(props.get('og:title') ?? props.get('twitter:title') ?? (titleTag ? decodeEntities(titleTag) : undefined))
  return { images: [...new Set(images)], title }
}

function statusError(status: number): FetchError | null {
  if (status >= 200 && status < 300) return null
  if (status === 404 || status === 410) return new FetchError('not_found', 'Esa página no existe (404). Revisa el enlace.', 404)
  return new FetchError('blocked', BLOCKED_MSG, 502, true)
}

export async function downloadImage(url: URL): Promise<{ mime: Mime; data: Buffer }> {
  const res = await safeGet(url, {
    timeoutMs: TIMEOUT_MS,
    accept: 'image/jpeg,image/png,image/webp,image/gif;q=0.9,*/*;q=0.1',
    decide: (status, headers) => {
      if (status < 200 || status >= 300) return { maxBytes: 0, truncate: true }
      const ct = String(headers['content-type'] ?? '').toLowerCase()
      if (ct && !ct.startsWith('image/') && !ct.startsWith('application/octet-stream') && !ct.startsWith('binary/')) {
        return 'El enlace no devolvió una imagen.'
      }
      return { maxBytes: MAX_IMAGE_BYTES, truncate: false }
    },
  })
  const err = statusError(res.status)
  if (err) throw err
  const mime = sniffImage(res.body)
  if (!mime) throw new FetchError('bad_image', 'La imagen no es JPG, PNG, WebP ni GIF.', 415)
  return { mime, data: res.body }
}

export async function fetchImageFromUrl(rawUrl: string): Promise<FetchImageResponse> {
  if (typeof rawUrl !== 'string' || rawUrl.length === 0 || rawUrl.length > 2000) {
    throw new FetchError('bad_url', 'Escribe un enlace válido.', 400)
  }
  let url: URL
  try {
    url = new URL(rawUrl.trim())
  } catch {
    throw new FetchError('bad_url', 'Ese enlace no es válido.', 400)
  }
  assertSafeUrl(url)

  const first = await safeGet(url, {
    timeoutMs: TIMEOUT_MS,
    accept: 'text/html,application/xhtml+xml,image/jpeg,image/png,image/webp,image/gif;q=0.9,*/*;q=0.1',
    decide: (status, headers) => {
      if (status < 200 || status >= 300) return { maxBytes: 0, truncate: true }
      const ct = String(headers['content-type'] ?? '').toLowerCase()
      if (ct.startsWith('image/')) return { maxBytes: MAX_IMAGE_BYTES, truncate: false }
      if (ct.includes('html') || ct.includes('xml') || !ct) return { maxBytes: MAX_HTML_BYTES, truncate: true }
      return 'El enlace no es una página web ni una imagen.'
    },
  })
  const err = statusError(first.status)
  if (err) throw err

  const sourceUrl = first.url.toString()
  const directMime = sniffImage(first.body)
  if (directMime && String(first.headers['content-type'] ?? '').toLowerCase().startsWith('image/')) {
    return { dataUrl: `data:${directMime};base64,${first.body.toString('base64')}`, sourceUrl }
  }

  const { images, title } = extractMeta(first.body.toString('utf8'))
  let lastError: FetchError | null = null
  for (const candidate of images.slice(0, 3)) {
    let imgUrl: URL
    try {
      imgUrl = new URL(candidate, first.url)
      assertSafeUrl(imgUrl)
    } catch {
      continue
    }
    try {
      const img = await downloadImage(imgUrl)
      return { dataUrl: `data:${img.mime};base64,${img.data.toString('base64')}`, title, sourceUrl }
    } catch (e) {
      lastError = e instanceof FetchError ? e : null
    }
  }
  if (lastError && lastError.code === 'too_large') {
    throw new FetchError('too_large', 'La imagen del enlace pesa más de 5 MB. Súbeme una captura de pantalla.', 413, true)
  }
  throw new FetchError('no_image', BLOCKED_MSG, 502, true)
}
