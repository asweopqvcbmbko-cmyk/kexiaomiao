import type { Course, CourseTable, Slot } from '../types'

export type CustomScheduleItem = {
  id: string
  name: string
  teacher: string
  room: string
  day: number // 1..7
  start: number // 1..12
  end: number // 1..12
  weeks: string // e.g. "1-16" / "1-16(单)" / "5"
  note?: string
}

export type ScheduleSlotOverride = {
  name: string
  teacher: string
  room: string
  day: number
  start: number
  end: number
  weeks: string
}

export type ScheduleEditsState = {
  customItems: CustomScheduleItem[]
  overrides: Record<string, ScheduleSlotOverride>
  hiddenKeys: string[]
}

const STORAGE_KEY = 'haust:schedule:edits:v1'

export const EMPTY_SCHEDULE_EDITS: ScheduleEditsState = {
  customItems: [],
  overrides: {},
  hiddenKeys: []
}

function makePeriods(start: number, end: number): number[] {
  const s = Math.max(1, Math.min(12, Math.round(start)))
  const e = Math.max(s, Math.min(12, Math.round(end)))
  const out: number[] = []
  for (let p = s; p <= e; p += 1) out.push(p)
  return out
}

function contiguousRuns(periods: number[]): Array<[number, number]> {
  const sorted = [...new Set(periods.filter((n) => Number.isFinite(n) && n >= 1 && n <= 12))].sort((a, b) => a - b)
  const out: Array<[number, number]> = []
  for (const p of sorted) {
    if (!out.length || p > out[out.length - 1][1] + 1) out.push([p, p])
    else out[out.length - 1][1] = p
  }
  return out
}

export function isCustomCourseNo(no: string): boolean {
  return typeof no === 'string' && no.startsWith('custom:')
}

export function extractCustomId(no: string): string {
  return isCustomCourseNo(no) ? no.slice('custom:'.length) : ''
}

export function readScheduleEdits(): ScheduleEditsState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return EMPTY_SCHEDULE_EDITS
    const parsed = JSON.parse(raw) as Partial<ScheduleEditsState>
    return {
      customItems: Array.isArray(parsed.customItems) ? parsed.customItems : [],
      overrides: parsed.overrides && typeof parsed.overrides === 'object' ? parsed.overrides : {},
      hiddenKeys: Array.isArray(parsed.hiddenKeys)
        ? parsed.hiddenKeys.filter((x): x is string => typeof x === 'string' && x.length > 0)
        : []
    }
  } catch {
    return EMPTY_SCHEDULE_EDITS
  }
}

export function writeScheduleEdits(state: ScheduleEditsState): ScheduleEditsState {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // ignore storage errors
  }
  return state
}

export function clearScheduleEdits(): ScheduleEditsState {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // ignore
  }
  return EMPTY_SCHEDULE_EDITS
}

export function countScheduleEdits(state: ScheduleEditsState): number {
  return state.customItems.length + Object.keys(state.overrides).length + state.hiddenKeys.length
}

export function upsertCustomScheduleItem(
  state: ScheduleEditsState,
  item: Omit<CustomScheduleItem, 'id'> & { id?: string }
): ScheduleEditsState {
  const id = item.id || `ce_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
  const normalized: CustomScheduleItem = {
    id,
    name: item.name.trim(),
    teacher: item.teacher.trim(),
    room: item.room.trim(),
    day: Math.max(1, Math.min(7, Math.round(item.day))),
    start: Math.max(1, Math.min(12, Math.round(item.start))),
    end: Math.max(Math.max(1, Math.min(12, Math.round(item.start))), Math.min(12, Math.round(item.end))),
    weeks: item.weeks.trim() || '1-16',
    note: item.note?.trim() || ''
  }
  const exists = state.customItems.some((x) => x.id === id)
  const customItems = exists
    ? state.customItems.map((x) => (x.id === id ? normalized : x))
    : [...state.customItems, normalized]
  return writeScheduleEdits({ ...state, customItems })
}

export function removeCustomScheduleItem(state: ScheduleEditsState, id: string): ScheduleEditsState {
  return writeScheduleEdits({
    ...state,
    customItems: state.customItems.filter((x) => x.id !== id)
  })
}

export function setScheduleSlotOverride(
  state: ScheduleEditsState,
  slotKey: string,
  override: ScheduleSlotOverride
): ScheduleEditsState {
  const start = Math.max(1, Math.min(12, Math.round(override.start)))
  const end = Math.max(start, Math.min(12, Math.round(override.end)))
  return writeScheduleEdits({
    ...state,
    overrides: {
      ...state.overrides,
      [slotKey]: {
        name: override.name.trim(),
        teacher: override.teacher.trim(),
        room: override.room.trim(),
        day: Math.max(1, Math.min(7, Math.round(override.day))),
        start,
        end,
        weeks: override.weeks.trim() || '1-16'
      }
    },
    hiddenKeys: state.hiddenKeys.filter((k) => k !== slotKey)
  })
}

export function hideScheduleSlot(state: ScheduleEditsState, slotKey: string): ScheduleEditsState {
  const hiddenKeys = state.hiddenKeys.includes(slotKey) ? state.hiddenKeys : [...state.hiddenKeys, slotKey]
  return writeScheduleEdits({ ...state, hiddenKeys })
}

export function restoreScheduleSlot(state: ScheduleEditsState, slotKey: string): ScheduleEditsState {
  const nextOverrides = { ...state.overrides }
  delete nextOverrides[slotKey]
  return writeScheduleEdits({
    ...state,
    overrides: nextOverrides,
    hiddenKeys: state.hiddenKeys.filter((k) => k !== slotKey)
  })
}

/**
 * 将用户的非破坏性编辑叠加层合并到教务原始课表上。
 * - 下次重新同步教务课表时，不会冲掉自定义课程、覆盖修改或隐藏标记。
 * - 即使尚未登录教务（rawTable 为 null），只要有自定义日程也能返回可渲染的 CourseTable。
 */
export function applyScheduleEdits(
  rawTable: CourseTable | null,
  edits: ScheduleEditsState
): CourseTable | null {
  const hasEdits = countScheduleEdits(edits) > 0
  if (!rawTable && !edits.customItems.length) return rawTable
  if (!hasEdits) return rawTable

  const hiddenSet = new Set(edits.hiddenKeys)
  const mergedCourses: Course[] = []

  for (const course of rawTable?.courses || []) {
    const keptSlots: Slot[] = []
    for (const slot of course.slots || []) {
      const runs = contiguousRuns(slot.periods || [])
      if (!runs.length) continue
      for (const [start, end] of runs) {
        const slotKey = `${course.no}|${slot.weekday}|${start}`
        if (hiddenSet.has(slotKey)) continue
        const ov = edits.overrides[slotKey]
        if (ov) {
          // 单独生成覆盖后的课程项，保持原 course.no 以确保稳定键可继续编辑/还原
          mergedCourses.push({
            ...course,
            name: ov.name || course.name,
            teacher: ov.teacher,
            weeks: ov.weeks || slot.weeks || course.weeks,
            slots: [
              {
                weekday: ov.day,
                periods: makePeriods(ov.start, ov.end),
                weeks: ov.weeks || slot.weeks || course.weeks,
                room: ov.room
              }
            ]
          })
        } else {
          keptSlots.push({
            ...slot,
            periods: makePeriods(start, end)
          })
        }
      }
    }
    if (keptSlots.length) {
      mergedCourses.push({ ...course, slots: keptSlots })
    }
  }

  for (const item of edits.customItems) {
    mergedCourses.push({
      no: `custom:${item.id}`,
      code: 'CUSTOM',
      name: item.name,
      teacher: item.teacher || '自定义日程',
      credits: '',
      hours: '',
      weeks: item.weeks,
      attendees: '',
      category: 'custom',
      examType: '',
      slots: [
        {
          weekday: item.day,
          periods: makePeriods(item.start, item.end),
          weeks: item.weeks,
          room: item.room
        }
      ]
    })
  }

  return {
    fetchedAt: rawTable?.fetchedAt || new Date().toISOString(),
    term: rawTable?.term || '自定义课表',
    courses: mergedCourses,
    labs: rawTable?.labs || [],
    practice: rawTable?.practice || []
  }
}
