import { Check, Eye, Lock, Move, RotateCcw, RotateCw } from 'lucide-react'
import { useEffect } from 'react'
import { useProject } from '../../store/useProject'
import { useUI } from '../../store/useUI'
import { useScene3D } from '../sceneStore'
import './walk.css'

/**
 * Barra del modo Caminar. Sin nada seleccionado, la ayuda; con un objeto, dice qué hace arrastrar (mover el objeto o
 * sólo mirar) y permite girarlo sin teclado.
 */
export default function WalkHud() {
  const id = useUI((s) => (s.selection?.type === 'item' ? s.selection.id : null))
  const item = useProject((s) => (id ? s.project.house.items.find((x) => x.id === id) : undefined))
  const move = useScene3D((s) => s.walkMove)
  const dragging = useScene3D((s) => s.dragId !== null)

  // cada objeto que se elige empieza en "Mover"
  useEffect(() => useScene3D.setState({ walkMove: true }), [id])

  if (!item)
    return (
      <div className="s3d-walk panel pop-in s3d-walk-quiet">
        <span>
          <b>WASD</b> para caminar · arrastra para mirar · toca un objeto para moverlo · Mayús corre · Esc para salir
        </span>
      </div>
    )

  const turn = (deg: number) => useProject.getState().updateItem(item.id, { rotation: (((item.rotation + deg) % 360) + 360) % 360 })
  const hint = item.locked
    ? 'Está bloqueado: desbloquéalo en el panel de la derecha para moverlo'
    : dragging
      ? item.mount === 'wall'
        ? 'Llévalo por la pared; arriba y abajo cambia la altura'
        : 'Arriba lo aleja, abajo lo acerca · camina con WASD y te lo llevas'
      : move
        ? 'Arrastra el objeto para moverlo; arrastra fuera de él (o con el botón derecho) para mirar'
        : 'Arrastrar sólo mueve la vista'

  return (
    <div className="s3d-walk panel pop-in">
      <div className="s3d-walk-row">
        <b className="s3d-walk-name" title={item.name}>
          {item.name}
        </b>
        {item.locked ? (
          <Lock size={16} aria-label="Bloqueado" />
        ) : (
          <>
            <div className="segmented" role="radiogroup" aria-label="Qué hace arrastrar">
              <button role="radio" aria-checked={move} className={move ? 'active' : ''} onClick={() => useScene3D.setState({ walkMove: true })}>
                <Move size={15} /> Mover objeto
              </button>
              <button role="radio" aria-checked={!move} className={move ? '' : 'active'} onClick={() => useScene3D.setState({ walkMove: false })}>
                <Eye size={15} /> Sólo mirar
              </button>
            </div>
            {item.mount !== 'wall' && (
              <>
                <button className="icon-btn" title="Girar a la izquierda" aria-label="Girar a la izquierda" onClick={() => turn(-90)}>
                  <RotateCcw size={17} />
                </button>
                <button className="icon-btn" title="Girar a la derecha (R · Mayús+R gira 15°)" aria-label="Girar a la derecha" onClick={() => turn(90)}>
                  <RotateCw size={17} />
                </button>
              </>
            )}
          </>
        )}
        <button className="btn btn-sm btn-primary" title="Soltar la selección (Esc)" onClick={() => useUI.getState().select(null)}>
          <Check size={14} /> Listo
        </button>
      </div>
      <span className="s3d-walk-hint">{hint}</span>
    </div>
  )
}
