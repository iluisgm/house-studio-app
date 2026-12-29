import { createRoot, extend, useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import * as THREE from 'three'
import { Color, NeutralToneMapping, PerspectiveCamera, Vector3 } from 'three'
import { allCatalogItems } from '../src/catalog'
import { useSharedCatalog } from '../src/catalog/shared'
import type { CatalogItem } from '../src/core/types'
import { CM } from '../src/core/units'
import { texturesReady } from '../src/look/surfaces'
import FurnitureModel from '../src/models/FurnitureModel'
import StudioEnvironment from '../src/scene/lighting/StudioEnvironment'

/**
 * Mesa de revisión (sólo desarrollo, no entra en la compilación): dibuja artículos del catálogo en grande para
 * compararlos con la foto del producto.
 *   /dev/revision.html?q=trones,poang&v=34,front,side&px=420
 * q: trozos del id o del nombre · v: vistas (34, 34i, front, side, back, top, low) · on=1: lámparas encendidas
 * p: JSON de params que se suma a los del artículo
 */
extend(THREE as never)
const P = new URLSearchParams(location.search)
const PX = Number(P.get('px') ?? 420)
const VIEWS: Record<string, [number, number, number]> = {
  '34': [0.55, 0.32, 1], '34i': [-0.55, 0.32, 1], front: [0, 0.06, 1], side: [1, 0.06, 0.02], back: [-0.5, 0.3, -1], top: [0.01, 1, 0.3], low: [0.45, -0.2, 1],
}
const canvas = document.createElement('canvas')
const root = createRoot(canvas)
root.configure({
  frameloop: 'never', dpr: 1, size: { width: PX, height: PX, top: 0, left: 0 },
  gl: { preserveDrawingBuffer: true, alpha: true, antialias: true, toneMapping: NeutralToneMapping, toneMappingExposure: 1 }, shadows: true, events: undefined,
})

function Shot({ it, view, done }: { it: CatalogItem; view: string; done: (u: string) => void }) {
  const get = useThree((s) => s.get)
  useEffect(() => {
    void texturesReady().then(() => {
      const { gl, scene } = get()
      const cam = new PerspectiveCamera(24, 1, 0.01, 100)
      const c = new Vector3(0, (it.height * CM) / 2, 0)
      const r = (Math.hypot(it.width, it.depth, it.height) * CM) / 2
      cam.position.copy(c).addScaledVector(new Vector3(...VIEWS[view]).normalize(), (r * 1.04) / Math.sin((12 * Math.PI) / 180))
      cam.lookAt(c)
      cam.updateMatrixWorld(true)
      scene.background = new Color('#efede8')
      gl.render(scene, cam)
      done(gl.domElement.toDataURL('image/jpeg', 0.9))
    })
  }, [])
  const wall = it.mount === 'wall'
  return (
    <>
      <StudioEnvironment intensity={0.85} />
      <hemisphereLight args={['#ffffff', '#b9b3a8', 0.5]} />
      <directionalLight position={[-1.6, 4, 3.4]} intensity={1.9} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-2} shadow-camera-right={2} shadow-camera-top={2.5} shadow-camera-bottom={-1.5} shadow-bias={-0.0005} shadow-normalBias={0.01} />
      <mesh receiveShadow rotation={wall ? [0, 0, 0] : [-Math.PI / 2, 0, 0]} position={wall ? [0, 0, (-it.depth / 2) * CM - 0.002] : [0, -0.001, 0]}>
        <planeGeometry args={[30, 30]} />
        <meshStandardMaterial color="#e9e6df" roughness={1} />
      </mesh>
      <group scale={CM}>
        <FurnitureModel kind={it.kind} width={it.width} depth={it.depth} height={it.height} color={it.color} accent={it.accent} params={it.params} lightOn={P.get('on') === '1'} />
      </group>
    </>
  )
}

async function run() {
  await useSharedCatalog.getState().refresh?.()
  for (let i = 0; i < 20 && !useSharedCatalog.getState().items.length; i++) await new Promise((r) => setTimeout(r, 150))
  const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const q = (P.get('q') ?? 'ikea').split(',').map(norm)
  const list = q.flatMap((t) => allCatalogItems().filter((i) => norm(`${i.id} ${i.name}`).includes(t)))
  const extra = P.get('p') ? JSON.parse(P.get('p')!) : {}
  const over = P.get('o') ? JSON.parse(P.get('o')!) : {}
  const out = document.getElementById('out')!
  out.textContent = ''
  let k = 0
  for (const base of [...new Set(list)].slice(Number(P.get('from') ?? 0), Number(P.get('to') ?? 40)))
    for (const view of (P.get('v') ?? '34').split(',')) {
      const it = { ...base, ...over, params: { ...base.params, ...extra } } as CatalogItem
      const url = await new Promise<string>((ok) => root.render(<Shot key={k++} it={it} view={view} done={ok} />))
      const fig = document.createElement('figure')
      const img = document.createElement('img')
      img.src = url
      img.width = PX
      const cap = document.createElement('figcaption')
      cap.textContent = it.name
      cap.title = it.id
      fig.append(img, cap)
      out.append(fig)
    }
  document.title = 'listo'
}
void run()
