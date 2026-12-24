import { endpoint, type Profile } from './ai.ts'

const STORE = 'haust.ai.profiles.v1'

// Keep the active model first. Never persist extra fields from a form or a bridge response.
function metadata({ id, name, url, model }: Profile): Profile {
  return { id, name, url, model }
}

export function readAIProfiles(): Profile[] {
  try {
    const rows = JSON.parse(localStorage.getItem(STORE) || '[]')
    if (!Array.isArray(rows)) return []
    return rows.filter(p => {
      if (!p || typeof p.id !== 'string' || !/^[a-z0-9-]+$/.test(p.id) ||
          typeof p.name !== 'string' || typeof p.model !== 'string' || typeof p.url !== 'string') return false
      try { return endpoint(p.url) === p.url } catch { return false }
    }).map(metadata)
  } catch { return [] }
}

export function writeAIProfiles(rows: Profile[]) {
  if (rows.length === 0) localStorage.removeItem(STORE)
  else localStorage.setItem(STORE, JSON.stringify(rows.map(metadata)))
}
