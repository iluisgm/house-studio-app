import { useEffect, useMemo, useRef, useState } from 'react'
import { IsoBox } from '../../ui/fields'
import { getCachedThumb, requestThumb } from './thumbnailer'
import type { ThumbSpec } from './thumbnailer'

export interface ModelThumbProps extends ThumbSpec {
  size?: number
}

/**
 * Miniatura del objeto con su modelo 3D real. Mientras la imagen no esta lista
 * (o si WebGL no esta disponible) se queda la IsoBox de siempre.
 */
export default function ModelThumb({ size = 60, kind, width, depth, height, color, accent, params, lightOn }: ModelThumbProps) {
  const paramsKey = params ? JSON.stringify(params) : ''
  const spec = useMemo<ThumbSpec>(
    () => ({ kind, width, depth, height, color, accent, params, lightOn }),
    // params se compara por contenido
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kind, width, depth, height, color, accent, paramsKey, lightOn],
  )
  const specRef = useRef(spec)
  specRef.current = spec

  const boxRef = useRef<HTMLSpanElement>(null)
  const [visible, setVisible] = useState(false)
  const [img, setImg] = useState<{ spec: ThumbSpec; url: string } | null>(() => {
    const url = getCachedThumb(spec)
    return url ? { spec, url } : null
  })

  // solo se genera lo visible (o casi visible)
  useEffect(() => {
    const el = boxRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return setVisible(true)
    // el panel del asistente puede vivir en otra ventana (ai/ChatWindow.tsx): se observa con la de ese documento
    const IO = (el.ownerDocument.defaultView as (Window & typeof globalThis) | null)?.IntersectionObserver ?? IntersectionObserver
    const io = new IO((es) => setVisible(es.some((e) => e.isIntersecting)), { rootMargin: '160px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!visible) return
    let cancel = () => {}
    // pequeno retraso: si las medidas/colores cambian rapido (formulario "A medida") no se encola cada paso
    const t = setTimeout(() => {
      cancel = requestThumb(spec, (url) => setImg({ spec, url }))
    }, getCachedThumb(spec) ? 0 : 120)
    return () => {
      clearTimeout(t)
      cancel()
    }
  }, [visible, spec])

  const cached = img?.spec === spec ? img.url : getCachedThumb(spec)
  return (
    <span ref={boxRef} className="model-thumb" style={{ width: size, height: size }}>
      <span className="model-thumb-fallback" style={{ opacity: cached ? 0 : 1 }}>
        <IsoBox w={width} d={depth} h={height} color={color} size={size} />
      </span>
      {cached && <img src={cached} width={size} height={size} alt="" draggable={false} className="model-thumb-img" />}
    </span>
  )
}
