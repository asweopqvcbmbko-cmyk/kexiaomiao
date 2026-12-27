import type { Exam } from '../types.ts'

const storageKey = 'haust:exam:dismissed:v1'
const maxKeys = 200
const keyPattern = /^ex_[0-9a-f]{16}$/

export function parseExamEndMs(exam: Pick<Exam, 'date' | 'time'>): number | null {
  const match = exam.date.trim().match(/^(\d{4})([-/])(\d{2})\2(\d{2})$/)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[3])
  const day = Number(match[4])
  const date = new Date(0)
  date.setFullYear(year, month - 1, day)
  date.setHours(0, 0, 0, 0)
  if (!year || date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null

  const time = exam.time.normalize('NFKC').trim()
  if (!time) return date.setHours(23, 59, 59, 999)
  const clock = time.match(/^(\d{1,2}):(\d{2})(?:\s*[-~—–至]\s*(\d{1,2}):(\d{2}))?$/)
  if (!clock) return null
  const [, startHours, startMinutes, endHours, endMinutes] = clock
  const start = Number(startHours) * 60 + Number(startMinutes)
  if (Number(startHours) >= 24 || Number(startMinutes) >= 60) return null
  if (!endHours) return date.setHours(Number(startHours), Number(startMinutes)) + 2 * 60 * 60 * 1000
  const end = Number(endHours) * 60 + Number(endMinutes)
  if (Number(endHours) >= 24 || Number(endMinutes) >= 60 || end <= start) return null
  return date.setHours(Number(endHours), Number(endMinutes))
}

export function isExamFinished(exam: Pick<Exam, 'date' | 'time'>, nowMs = Date.now()): boolean {
  const end = parseExamEndMs(exam)
  return end !== null && end <= nowMs
}

export function examDismissKey(exam: Pick<Exam, 'batch' | 'code' | 'name' | 'date' | 'time'>): string {
  const fields = [exam.batch, exam.code, exam.name, exam.date, exam.time]
    .map((value) => value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' '))
  fields[3] = fields[3].replaceAll('/', '-')
  fields[4] = fields[4].replace(/\s+/g, '').replace(/[~—–至]/g, '-')
  const bytes = new TextEncoder().encode(JSON.stringify(fields))
  let left = 0x811c9dc5
  let right = 0x9e3779b9
  for (let i = 0; i < bytes.length; i += 1) {
    left = Math.imul(left ^ bytes[i], 0x01000193)
    right = Math.imul(right ^ bytes[bytes.length - 1 - i], 0x01000193)
  }
  return 'ex_' + [left, right].map((value) => (value >>> 0).toString(16).padStart(8, '0')).join('')
}

export function partitionExams(exams: readonly Exam[], dismissedKeys: readonly string[], nowMs = Date.now()) {
  const dismissed = new Set(dismissedKeys)
  const visible: Exam[] = []
  const upcoming: Exam[] = []
  const finishedVisible: Exam[] = []
  const dismissedFinished: Exam[] = []
  for (const exam of exams) {
    const finished = isExamFinished(exam, nowMs)
    if (finished && dismissed.has(examDismissKey(exam))) {
      dismissedFinished.push(exam)
    } else {
      visible.push(exam)
      ;(finished ? finishedVisible : upcoming).push(exam)
    }
  }
  return { visible, upcoming, finishedVisible, dismissedFinished }
}

function normalizeKeys(keys: readonly unknown[]): string[] {
  return [...new Set(keys.filter((key): key is string => typeof key === 'string' && keyPattern.test(key)))].slice(-maxKeys)
}

export function readDismissedExamKeys(storage?: Pick<Storage, 'getItem'>): string[] {
  try {
    const saved: unknown = JSON.parse((storage ?? globalThis.localStorage).getItem(storageKey) ?? '[]')
    return Array.isArray(saved) ? normalizeKeys(saved) : []
  } catch {
    return []
  }
}

export function writeDismissedExamKeys(keys: readonly string[], storage?: Pick<Storage, 'setItem'>): string[] {
  const clean = normalizeKeys(keys)
  try {
    ;(storage ?? globalThis.localStorage).setItem(storageKey, JSON.stringify(clean))
  } catch {
    // The returned state is still usable for this session.
  }
  return clean
}

export function dismissFinishedExam(exam: Exam, currentKeys: readonly string[], nowMs = Date.now(), storage?: Pick<Storage, 'setItem'>): string[] {
  if (!isExamFinished(exam, nowMs)) return [...currentKeys]
  return writeDismissedExamKeys([...currentKeys, examDismissKey(exam)], storage)
}

export function dismissAllFinishedExams(exams: readonly Exam[], currentKeys: readonly string[], nowMs = Date.now(), storage?: Pick<Storage, 'setItem'>): string[] {
  const keys = exams.filter((exam) => isExamFinished(exam, nowMs)).map(examDismissKey)
  return keys.length ? writeDismissedExamKeys([...currentKeys, ...keys], storage) : [...currentKeys]
}

export function restoreDismissedExam(key: string, currentKeys: readonly string[], storage?: Pick<Storage, 'setItem'>): string[] {
  return writeDismissedExamKeys(currentKeys.filter((item) => item !== key), storage)
}

export function clearDismissedExams(storage?: Pick<Storage, 'removeItem'>): string[] {
  try {
    ;(storage ?? globalThis.localStorage).removeItem(storageKey)
  } catch {
    // Storage may be unavailable on this surface.
  }
  return []
}
