import { Columns2, Box, FilePlus2, FolderOpen, Gem, Home, Map as MapIcon, Redo2, RotateCcw, Save, Shirt, Sparkles, Undo2 } from 'lucide-react'
import { useCallback, useEffect, useRef } from 'react'
import { useStore } from 'zustand'
import type { Project } from '../core/types'
import { emptyHouse } from '../store/seed'
import { redo, undo, useProject } from '../store/useProject'
import { useSettings } from '../store/useSettings'
import { useUI } from '../store/useUI'
import SettingsPanel from './SettingsPanel'
import { openChatWindow } from '../ai/ChatWindow'

const isTyping = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement | null
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)
}

function saveProject(project: Project) {
  const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `${project.name.replace(/[^\w\-áéíóúñ ]+/gi, '').trim() || 'proyecto'}.housestudio.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

export default function TopBar() {
  const mode = useUI((s) => s.mode)
  const view = useUI((s) => s.view)
  const assistantOpen = useUI((s) => s.assistantOpen)
  const assistantPopout = useUI((s) => s.assistantPopout)
  const setUI = useUI((s) => s.set)
  const name = useProject((s) => s.project.name)
  const canUndo = useStore(useProject.temporal, (s) => s.pastStates.length > 0)
  const canRedo = useStore(useProject.temporal, (s) => s.futureStates.length > 0)
  const fileRef = useRef<HTMLInputElement>(null)
  const settingsOpen = useSettings((s) => s.settingsOpen)
  const toggleSettings = () => useSettings.getState().openSettings(!useSettings.getState().settingsOpen)
  const closeSettings = useCallback(() => useSettings.getState().openSettings(false), [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || isTyping(e)) return
      const k = e.key.toLowerCase()
      if (k === 'z' && !e.shiftKey) {
        e.preventDefault()
        undo()
      } else if (k === 'y' || (k === 'z' && e.shiftKey)) {
        e.preventDefault()
        redo()
      } else if (k === 's') {
        e.preventDefault()
        saveProject(useProject.getState().project)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const openFile = async (file: File | undefined) => {
    if (!file) return
    try {
      const data = JSON.parse(await file.text()) as Project
      if (data?.version !== 1 || !data.house || !Array.isArray(data.house.walls)) throw new Error('formato')
      useProject.getState().loadProject(data)
      useUI.getState().set({ selection: null, placingCatalogId: null, activeClosetId: null })
    } catch {
      alert('Ese archivo no parece un proyecto de House Studio.')
    }
  }

  const newProject = () => {
    if (!confirm('¿Empezar una casa vacía? Tus closets se conservan. (Puedes deshacer con Ctrl+Z)')) return
    useProject.getState().mutate((p) => {
      p.house = emptyHouse()
    })
    setUI({ selection: null, view: '2d', tool: 'wall' })
  }

  const resetExample = () => {
    if (!confirm('¿Restaurar el proyecto de ejemplo? Se pierde el proyecto actual si no lo guardaste.')) return
    useProject.getState().resetProject()
    setUI({ selection: null, placingCatalogId: null, activeClosetId: null })
  }

  return (
    <header className="topbar panel">
      <div className="topbar-brand">
        <button className="topbar-logo" data-settings-toggle title="Ajustes" aria-label="Ajustes" aria-expanded={settingsOpen} onClick={toggleSettings}>
          <Gem size={20} strokeWidth={2.6} />
        </button>
        <div>
          <button className="topbar-title" data-settings-toggle title="Ajustes" onClick={toggleSettings}>
            House Studio
          </button>
          <input
            className="topbar-name"
            value={name}
            aria-label="Nombre del proyecto"
            onChange={(e) => useProject.getState().mutate((p) => void (p.name = e.target.value))}
          />
        </div>
        {settingsOpen && <SettingsPanel onClose={closeSettings} />}
      </div>

      <div className="segmented" role="tablist" aria-label="Modo">
        <button className={mode === 'house' ? 'active' : ''} onClick={() => setUI({ mode: 'house', selection: null })}>
          <Home size={16} /> Casa
        </button>
        <button className={mode === 'closet' ? 'active' : ''} onClick={() => setUI({ mode: 'closet', selection: null, placingCatalogId: null })}>
          <Shirt size={16} /> Closet
        </button>
      </div>

      {mode === 'house' && (
        <div className="segmented" role="tablist" aria-label="Vista">
          <button className={view === '2d' ? 'active' : ''} onClick={() => setUI({ view: '2d' })}>
            <MapIcon size={16} /> Plano
          </button>
          <button className={view === '3d' ? 'active' : ''} onClick={() => setUI({ view: '3d' })}>
            <Box size={16} /> 3D
          </button>
          <button className={view === 'split' ? 'active' : ''} onClick={() => setUI({ view: 'split' })}>
            <Columns2 size={16} /> Ambas
          </button>
        </div>
      )}

      <div className="topbar-spacer" />

      <div className="row" style={{ gap: 2 }}>
        <button className="icon-btn" title="Deshacer (Ctrl+Z)" disabled={!canUndo} onClick={undo}>
          <Undo2 size={18} />
        </button>
        <button className="icon-btn" title="Rehacer (Ctrl+Y)" disabled={!canRedo} onClick={redo}>
          <Redo2 size={18} />
        </button>
        <span className="topbar-sep" />
        <button className="icon-btn" title="Casa nueva (vacía)" onClick={newProject}>
          <FilePlus2 size={18} />
        </button>
        <button className="icon-btn" title="Abrir proyecto (.json)" onClick={() => fileRef.current?.click()}>
          <FolderOpen size={18} />
        </button>
        <button className="icon-btn" title="Guardar proyecto (Ctrl+S)" onClick={() => saveProject(useProject.getState().project)}>
          <Save size={18} />
        </button>
        <button className="icon-btn" title="Restaurar ejemplo" onClick={resetExample}>
          <RotateCcw size={18} />
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            void openFile(e.target.files?.[0])
            e.target.value = ''
          }}
        />
      </div>

      <button
        className={`btn ${assistantOpen ? 'btn-primary' : 'btn-accent'}`}
        title={assistantPopout ? 'El asistente está en su propia ventana: clic para traerla al frente' : undefined}
        onClick={() => (assistantPopout ? openChatWindow() : setUI({ assistantOpen: !assistantOpen }))}
      >
        <Sparkles size={16} /> Asistente IA
      </button>
    </header>
  )
}
