import type { RootState } from '@react-three/fiber'
import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import { texturesReady } from '../look/surfaces'

/** Imagen de la vista 3D que esté montada (casa o closet). Funciona con la pestaña oculta. */

let getView: (() => RootState) | null = null
const MAX_PX = 1280

/** Se pone dentro de un <Canvas>. */
export function CaptureProbe() {
  const get = useThree((s) => s.get)
  useEffect(() => {
    getView = get
    return () => {
      if (getView === get) getView = null
    }
  }, [get])
  return null
}

let settling = false
/** Mientras se captura, las animaciones de cámara saltan al final. */
export const isSettling = () => settling

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Vista lista para dibujar. Un <Canvas> recién abierto no arranca hasta que se mide, y en una pestaña oculta el navegador
 * no lo mide solo; `resize` hace que se mida sin necesidad de dibujar. En una pestaña oculta cada espera dura cerca de 1 s.
 */
async function readyView(): Promise<RootState | null> {
  const until = performance.now() + 10_000
  while (document.querySelector('canvas')) {
    window.dispatchEvent(new Event('resize'))
    await sleep(50)
    const view = getView?.()
    const box = view?.gl.domElement.parentElement?.getBoundingClientRect()
    if (view && box && box.width > 0 && Math.abs(view.size.width - box.width) < 2) {
      await Promise.race([texturesReady(), sleep(5000)])
      return view
    }
    if (performance.now() > until) return null
  }
  return null
}

/** JPEG en base64, o null si no hay ninguna vista 3D. */
export async function captureScene(): Promise<string | null> {
  const view = await readyView()
  if (!view) return null
  const src = view.gl.domElement
  settling = true
  try {
    view.advance(performance.now(), true) // termina el movimiento de cámara
    // Una pestaña oculta no dibuja cuadros: se fuerza uno y se copia en el acto, antes de que WebGL borre el lienzo.
    view.advance(performance.now(), true)
  } finally {
    settling = false
  }
  const k = Math.min(1, MAX_PX / Math.max(src.width, src.height))
  const out = document.createElement('canvas')
  out.width = Math.round(src.width * k)
  out.height = Math.round(src.height * k)
  out.getContext('2d')!.drawImage(src, 0, 0, out.width, out.height)
  return out.toDataURL('image/jpeg', 0.85).split(',')[1]
}
