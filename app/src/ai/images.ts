import type { ImageMediaType } from './protocol'

export const MAX_SIDE = 1568
export const JPEG_QUALITY = 0.85
export const MAX_INPUT_BYTES = 30 * 1024 * 1024

export interface PreparedImage {
  id: string
  name: string
  /** data URL JPEG ya redimensionada (sirve de miniatura). */
  dataUrl: string
  mediaType: ImageMediaType
  /** base64 sin prefijo. */
  data: string
}

let counter = 0

function loadBitmap(blob: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(blob).then((bmp) => ({ source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() }))
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob)
    const img = new Image()
    img.onload = () => resolve({ source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) })
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('decode'))
    }
    img.src = url
  })
}

/** Redimensiona (lado mayor ≤ 1568 px) y convierte a JPEG. */
export async function prepareImage(blob: Blob, name = 'imagen'): Promise<PreparedImage> {
  if (!blob.type.startsWith('image/')) throw new Error('El archivo no es una imagen.')
  if (blob.size > MAX_INPUT_BYTES) throw new Error('La imagen pesa demasiado (máx. 30 MB).')
  let bmp
  try {
    bmp = await loadBitmap(blob)
  } catch {
    throw new Error('No pude leer esa imagen (¿formato no compatible?). Prueba con JPG o PNG.')
  }
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height))
    const w = Math.max(1, Math.round(bmp.width * scale))
    const h = Math.max(1, Math.round(bmp.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('No pude procesar la imagen en este navegador.')
    ctx.fillStyle = '#ffffff' // PNG/WebP con transparencia -> fondo blanco
    ctx.fillRect(0, 0, w, h)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bmp.source, 0, 0, w, h)
    const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY)
    const comma = dataUrl.indexOf(',')
    return { id: `img${Date.now().toString(36)}${counter++}`, name, dataUrl, mediaType: 'image/jpeg', data: dataUrl.slice(comma + 1) }
  } finally {
    bmp.close()
  }
}

export async function prepareImageFromDataUrl(dataUrl: string, name: string): Promise<PreparedImage> {
  const blob = await (await fetch(dataUrl)).blob()
  return prepareImage(blob, name)
}
