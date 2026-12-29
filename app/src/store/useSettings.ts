import { create } from 'zustand'
import type { Units } from '../core/format'

/** Sistema de medida mostrado en la interfaz. El dominio sigue en cm; esto sólo afecta a cómo se ve y se escribe. */
export type { Units }

/** Apariencia de la interfaz. No afecta a la hora ni a la luz del visor 3D. */
export type Theme = 'light' | 'dark'

const KEY = 'house-studio-settings-v1'

interface Persisted {
  units: Units
  theme: Theme
}

function read(): Persisted {
  const out: Persisted = { units: 'metric', theme: 'light' }
  try {
    const raw = localStorage.getItem(KEY)
    const o = (raw ? JSON.parse(raw) : null) as Partial<Persisted> | null
    if (o?.units === 'metric' || o?.units === 'imperial') out.units = o.units
    if (o?.theme === 'light' || o?.theme === 'dark') out.theme = o.theme
  } catch {
    /* sin almacenamiento: valores por defecto */
  }
  return out
}

function write(p: Persisted): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p))
  } catch {
    /* sin almacenamiento: sólo dura esta sesión */
  }
}

interface SettingsState extends Persisted {
  settingsOpen: boolean
  setUnits: (u: Units) => void
  setTheme: (t: Theme) => void
  openSettings: (open: boolean) => void
}

/** Preferencias de la persona (no del proyecto). Se guardan en este navegador. */
export const useSettings = create<SettingsState>()((set, get) => ({
  ...read(),
  settingsOpen: false,
  setUnits: (units) => {
    set({ units })
    write({ units: get().units, theme: get().theme })
  },
  setTheme: (theme) => {
    set({ theme })
    write({ units: get().units, theme: get().theme })
  },
  openSettings: (settingsOpen) => set({ settingsOpen }),
}))

/** Unidad de medida activa (re-renderiza al cambiar). */
export const useUnits = (): Units => useSettings((s) => s.units)

/** Unidad activa fuera de React (cálculos puntuales). */
export const getUnits = (): Units => useSettings.getState().units

// el tema vive en <html data-theme>; index.html ya lo puso antes de dibujar para que no haya un destello blanco
const applyTheme = (t: Theme) => void (document.documentElement.dataset.theme = t)
applyTheme(useSettings.getState().theme)
useSettings.subscribe((s) => applyTheme(s.theme))
