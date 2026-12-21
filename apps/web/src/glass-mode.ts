import { useEffect, useState } from 'react'

export type GlassMode = 'refraction' | 'lite'

const GLASS_MODE_KEY = 'haust.ui.glass-mode.v1'
const GLASS_EVENT = 'haust:glass-mode-change'

export function readGlassMode(): GlassMode {
  try {
    if (typeof localStorage === 'undefined') return 'refraction'
    const v = localStorage.getItem(GLASS_MODE_KEY)
    return v === 'lite' ? 'lite' : 'refraction'
  } catch {
    return 'refraction'
  }
}

try {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.glassMode = readGlassMode()
  }
} catch {}

export function applyGlassMode(mode: GlassMode) {
  try {
    localStorage.setItem(GLASS_MODE_KEY, mode)
  } catch {}
  try {
    document.documentElement.dataset.glassMode = mode
  } catch {}
  try {
    window.dispatchEvent(new CustomEvent(GLASS_EVENT, { detail: mode }))
  } catch {}
}

export function useGlassMode(): [GlassMode, (next: GlassMode) => void] {
  const [mode, setMode] = useState<GlassMode>(() => readGlassMode())
  useEffect(() => {
    try {
      document.documentElement.dataset.glassMode = mode
    } catch {}
    const onChange = (e: Event) => {
      const next = (e as CustomEvent<GlassMode>).detail
      if (next === 'refraction' || next === 'lite') setMode(next)
    }
    window.addEventListener(GLASS_EVENT, onChange)
    return () => window.removeEventListener(GLASS_EVENT, onChange)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const update = (next: GlassMode) => {
    setMode(next)
    applyGlassMode(next)
  }
  return [mode, update]
}
