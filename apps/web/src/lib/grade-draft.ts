import type { ProjectedCourseInput } from './grades.ts'

export type ForecastRow = ProjectedCourseInput & { creditsText: string; scoreText: string }
const KEY = 'haust.grades.draft.v1'
const LEGACY = 'hekehui:gpa:courses:v1'
export function clearGradeDraft() {
  try {
    localStorage.removeItem(KEY)
    localStorage.removeItem(LEGACY)
  } catch { /* storage disabled */ }
}

export function readGradeDraft(term: string) {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null')
    if (saved && saved.term && term && term !== saved.term) return null
    const rows = saved?.rows ?? JSON.parse(localStorage.getItem(LEGACY) || 'null')
    // Legacy manual rows have no term or category. Require opt-in before including them.
    const legacy = !saved?.rows
    if (!Array.isArray(rows)) return null
    const valid: ForecastRow[] = rows.filter(c => c && typeof c.id === 'string' && typeof c.name === 'string'
      && Number.isFinite(c.credits) && Number.isFinite(c.score)).map(c => ({
        ...c, id: legacy ? 'fc-manual-' + c.id : c.id,
        enabled: !legacy && c.enabled !== false, factor: c.factor === 1.2 ? 1.2 : 1,
        creditsText: String(c.creditsText ?? c.credits), scoreText: String(c.scoreText ?? c.score)
      }))
    return { rows: valid, legacy, target: String(saved?.target ?? '3.50'), term: saved?.term || term }
  } catch { return null }
}

export function saveGradeDraft(term: string, rows: ForecastRow[], target: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ term, rows, target }))
    localStorage.removeItem(LEGACY)
    return true
  } catch { return false }
}
