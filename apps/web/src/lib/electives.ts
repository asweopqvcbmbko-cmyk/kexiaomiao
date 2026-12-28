import type { Course, CourseTable, GradeRecord, GradesResult, Slot } from '../types.ts'
import { lookupHaustOnlineElective } from './haust-online-electives.ts'
import type {
  AnnotatedElectiveCourse, ElectiveConflict, ElectiveCourse, ElectiveDuplicateKind, ElectiveFilterState,
  ElectiveTimetableBlock, ElectiveTimetableGrid,
  PublicElectiveAudit, PublicElectiveBucketId, PublicElectiveBucketProgress, PublicElectiveCourseRef
} from '../types/electives.ts'

export const PUBLIC_ELECTIVE_RULES = [
  { id: 'humanities_science', label: '人文社科与自然科学', shortLabel: '人文·自然', requiredCredits: 4, category: /^(人文社科|人文社会科学|自然科学)$/ },
  { id: 'arts_pe', label: '艺体教育', shortLabel: '艺体', requiredCredits: 2, category: /^(艺体教育|艺术教育|艺术体育|艺体|美育)$/ },
  { id: 'career', label: '就业指导', shortLabel: '就业', requiredCredits: 2, category: /^就业指导$/ },
  { id: 'innovation', label: '创新创业', shortLabel: '创新', requiredCredits: 2, category: /^创新创业$/ },
  { id: 'mental_health', label: '心理健康', shortLabel: '心理', requiredCredits: 2, category: /^心理健康$/ }
] as const

export function normalizeTermKey(term?: string): string {
  const s = (term ?? '').normalize('NFKC').trim()
  if (!s) return ''
  const match = s.match(/(20\d{2})\s*[-–/]\s*(20\d{2})\D*([123一二三])/)
  if (match) {
    const semMap: Record<string, string> = { '一': '1', '二': '2', '三': '3' }
    return `${match[1]}-${match[2]}-${semMap[match[3]] ?? match[3]}`
  }
  return s.toLowerCase().replace(/\s+/g, '')
}

export function inferTimetableTerm(
  table: Pick<CourseTable, 'term' | 'fetchedAt' | 'courses'> | null | undefined,
  grades: GradeInput
): string {
  if (!table) return ''
  const explicit = normalizeTermKey(table.term)
  if (/^20\d{2}-20\d{2}-[123]$/.test(explicit)) return explicit

  const courses = table.courses ?? []
  if (courses.length > 0) {
    const matchedTerms = gradeRows(grades)
      .filter((g) => g.passed === true && courses.some((c) => sameCourse(g, c)))
      .map((g) => normalizeTermKey(g.term))
      .filter((t) => /^20\d{2}-20\d{2}-[123]$/.test(t))
      .sort()
    if (matchedTerms.length > 0) return matchedTerms[matchedTerms.length - 1]
  }

  if (table.fetchedAt) {
    const d = new Date(table.fetchedAt)
    if (Number.isFinite(d.getTime())) {
      const y = d.getFullYear()
      const m = d.getMonth() + 1
      if (m >= 8) return `${y}-${y + 1}-1`
      if (m === 1) return `${y - 1}-${y}-1`
      return `${y - 1}-${y}-2`
    }
  }
  return ''
}

export function normalizePublicElectiveBucket(category?: string): PublicElectiveBucketId | null {
  const value = (category ?? '').normalize('NFKC').replace(/\s/g, '')
    .replace(/^(公共选修课?|公选课?|通识选修课?)[\-:·/：]?/, '')
    .replace(/[()]/g, '').replace(/类$/, '')
  return PUBLIC_ELECTIVE_RULES.find((rule) => rule.category.test(value))?.id ?? null
}

export function isPublicElectiveCategory(category?: string): boolean {
  return normalizePublicElectiveBucket(category) !== null
}

type CourseIdentity = { code?: string; name: string }
const normalizeText = (value: string) => value.normalize('NFKC').toLowerCase().replace(/\s+/g, '')
const courseKey = (course: CourseIdentity) => {
  const code = normalizeText(course.code ?? '')
  return code ? 'code:' + code : 'name:' + normalizeText(course.name)
}
function sameCourse(first: CourseIdentity, second: CourseIdentity): boolean {
  if (normalizeText(first.code ?? '') && normalizeText(second.code ?? '')) return courseKey(first) === courseKey(second)
  const name = normalizeText(first.name)
  return !!name && name === normalizeText(second.name)
}

type EnrolledCourse = CourseIdentity & { category?: string; credits: string | number; term?: string; source?: 'enrolled' | 'elected' }
type GradeInput = readonly GradeRecord[] | GradesResult | null | undefined
function gradeRows(grades: GradeInput): readonly GradeRecord[] {
  if (!grades) return []
  return 'grades' in grades ? grades.grades : grades
}
const sum = (courses: readonly PublicElectiveCourseRef[]) => courses.reduce((total, item) => total + item.credits, 0)
const rounded = (value: number) => Math.round(value * 10000) / 10000

export function computePublicElectiveAudit(
  grades: GradeInput, enrolledCourses: readonly EnrolledCourse[] = [], opts?: { term?: string; hasGradeHistory?: boolean }
): PublicElectiveAudit {
  const rows = gradeRows(grades)
  const passed = rows.filter((grade) => grade.passed === true && Number.isFinite(grade.credits) && grade.credits > 0)
  const accepted: PublicElectiveCourseRef[] = []
  const enrolled: PublicElectiveCourseRef[] = []
  function add(course: EnrolledCourse, source: PublicElectiveCourseRef['source']) {
    const credits = Number(course.credits)
    if (!Number.isFinite(credits) || credits <= 0 || !isPublicElectiveCategory(course.category)) return
    const target = source === 'passed' ? accepted : enrolled
    if (target.some((item) => sameCourse(item, course))) return
    const finalSource: PublicElectiveCourseRef['source'] = source === 'passed' ? 'passed' : (course.source ?? 'enrolled')
    target.push({ code: course.code ?? '', name: course.name, category: course.category!, credits, term: course.term ?? opts?.term, source: finalSource })
  }
  for (const grade of passed) add(grade, 'passed')
  for (const course of enrolledCourses) {
    if (passed.some((grade) => sameCourse(grade, course))) continue
    const courseTerm = normalizeTermKey(course.term ?? opts?.term)
    if (
      courseTerm &&
      rows.some(
        (grade) =>
          grade.passed === false &&
          sameCourse(grade, course) &&
          normalizeTermKey(grade.term) === courseTerm
      )
    ) {
      continue
    }
    add(course, 'enrolled')
  }
  const buckets = PUBLIC_ELECTIVE_RULES.map<PublicElectiveBucketProgress>(({ id, label, shortLabel, requiredCredits }) => {
    const passedCourses = accepted.filter((course) => normalizePublicElectiveBucket(course.category) === id)
    const enrolledCourses = enrolled.filter((course) => normalizePublicElectiveBucket(course.category) === id)
    const earnedCredits = rounded(sum(passedCourses))
    const inProgressCredits = rounded(sum(enrolledCourses))
    const projectedCredits = rounded(earnedCredits + inProgressCredits)
    const remainingEarnedOnly = Math.max(0, rounded(requiredCredits - earnedCredits))
    const remainingCredits = Math.max(0, rounded(requiredCredits - projectedCredits))
    return { id, label, shortLabel, requiredCredits, earnedCredits, inProgressCredits, projectedCredits, remainingCredits, remainingEarnedOnly,
      status: remainingEarnedOnly === 0 ? 'done' : remainingCredits === 0 ? 'in_progress' : 'missing', passedCourses, enrolledCourses }
  })
  const requiredTotal = buckets.reduce((total, bucket) => total + bucket.requiredCredits, 0)
  const earnedCappedTotal = rounded(buckets.reduce((total, bucket) => total + Math.min(bucket.earnedCredits, bucket.requiredCredits), 0))
  const projectedCappedTotal = rounded(buckets.reduce((total, bucket) => total + Math.min(bucket.projectedCredits, bucket.requiredCredits), 0))
  return {
    requiredTotal, earnedCappedTotal, projectedCappedTotal, earnedRawTotal: rounded(sum(accepted)),
    inProgressRawTotal: rounded(sum(enrolled)), remainingTotal: rounded(requiredTotal - projectedCappedTotal), buckets,
    missingBuckets: buckets.filter((bucket) => bucket.status === 'missing'),
    inProgressBuckets: buckets.filter((bucket) => bucket.status === 'in_progress'),
    doneBuckets: buckets.filter((bucket) => bucket.status === 'done'),
    hasGradeHistory: opts?.hasGradeHistory ?? rows.length > 0
  }
}

export function decodeEamsWeekState(weekState?: string): number[] {
  if (!weekState || !/^[01]{53}$/.test(weekState)) return []
  // 树维位串的第 0 位保留，索引 1 对应第 1 教学周。
  return Array.from(weekState).flatMap((bit, week) => bit === '1' && week > 0 ? [week] : [])
}

export function parseWeeksSet(weeks?: string): Set<number> {
  const text = (weeks ?? '').normalize('NFKC').trim()
  if (/^[01]{53}$/.test(text)) return new Set(decodeEamsWeekState(text))
  if (/^(全周|每周)$/.test(text)) return new Set(Array.from({ length: 52 }, (_, index) => index + 1))
  const result = new Set<number>()
  // 单双周标记可以分别修饰由逗号分隔的区间。
  for (const part of text.split(/[,，、;；]/)) {
    const odd = /单/.test(part)
    const even = /双/.test(part)
    const parity = odd === even ? null : odd ? 1 : 0
    for (const segment of part.matchAll(/(\d{1,2})(?:\s*[-~—–至]\s*(\d{1,2}))?/g)) {
      const start = Math.max(1, Number(segment[1]))
      const end = Math.min(53, Number(segment[2] ?? segment[1]))
      for (let week = start; week <= end; week += 1) {
        if (parity === null || week % 2 === parity) result.add(week)
      }
    }
  }
  return result
}

const onlineWords = /线上|网课|网络课|网络教学|引进在线|在线公选|在线课程|慕课|MOOC|超星|尔雅|智慧树|知到|雨课堂|翻转课堂|在线学习|在线开放|线上线下|自主学习/i
const isPhysicalRoom = (room: string) => !!room.trim() &&
  !/^(无|待定|暂无|[-—]+|不排教室)$/.test(room.trim()) && !onlineWords.test(room)
type OnlineInput = Partial<Pick<ElectiveCourse, 'code' | 'name' | 'category' | 'teachClass' | 'teachers' | 'remark' | 'scheduleText' | 'slots' | 'isPublicElective'>> &
  { room?: string; rooms?: readonly string[]; scheduled?: boolean }
export function detectOnlineCourse(input: OnlineInput): { isOnline: boolean; onlineLabel?: string } {
  const rooms = [input.room ?? '', ...(input.rooms ?? []), ...(input.slots ?? []).map((slot) => slot.room)]
  const hasPhysicalRoom = rooms.some(isPhysicalRoom)
  const catalog = lookupHaustOnlineElective({ code: input.code, name: input.name })
  if (catalog) {
    return { isOnline: true, onlineLabel: hasPhysicalRoom ? '线上线下' : `线上 · ${catalog.platform}` }
  }
  const keyword = [input.name, input.category, input.teachClass, input.remark, input.scheduleText, ...rooms].join(' ').match(onlineWords)?.[0]
  if (keyword) {
    if (hasPhysicalRoom || keyword === '线上线下') return { isOnline: true, onlineLabel: '线上线下' }
    if (/超星|尔雅/i.test(keyword)) return { isOnline: true, onlineLabel: '线上 · 超星' }
    if (/智慧树|知到/i.test(keyword)) return { isOnline: true, onlineLabel: '线上 · 智慧树' }
    if (/引进在线|在线公选|在线课程/.test(keyword)) return { isOnline: true, onlineLabel: '线上课程' }
    return { isOnline: true, onlineLabel: keyword }
  }
  if (!hasPhysicalRoom && /^6111\d{3}$/.test((input.code ?? '').trim())) {
    return { isOnline: true, onlineLabel: '线上课程' }
  }
  if (
    !hasPhysicalRoom &&
    (input.slots?.length ?? 0) === 0 &&
    !(input.teachers ?? '').trim() &&
    input.scheduled !== true &&
    (input.isPublicElective ?? isPublicElectiveCategory(input.category))
  ) {
    return { isOnline: true, onlineLabel: '线上 · 无实体教室' }
  }
  return { isOnline: false }
}

type ScheduledCourse = CourseIdentity & { no?: string; lessonId?: string; weeks?: string; slots?: readonly Slot[] }
function pureOnline(course: ScheduledCourse & { isOnline?: boolean; onlineLabel?: string }): boolean {
  return course.isOnline === true && course.onlineLabel !== '线上线下' && !(course.slots ?? []).some((slot) => isPhysicalRoom(slot.room))
}
const overlap = (first: Iterable<number>, second: ReadonlySet<number>) =>
  [...new Set(first)].filter((value) => second.has(value)).sort((a, b) => a - b)

export function findCourseConflicts(candidate: ElectiveCourse, timetableCourses: readonly ScheduledCourse[], electedCourses: readonly ElectiveCourse[] = []): ElectiveConflict[] {
  if (pureOnline(candidate)) return []
  const conflicts: ElectiveConflict[] = []
  const seen = new Set<string>()
  function check(course: ScheduledCourse & { isOnline?: boolean; onlineLabel?: string }, source: ElectiveConflict['source']) {
    if (pureOnline(course) || (course.lessonId && course.lessonId === candidate.lessonId) ||
      (!course.lessonId && course.no && course.no === candidate.no) ||
      (!course.lessonId && !course.no && sameCourse(course, candidate))) return
    for (const a of candidate.slots) {
      for (const b of course.slots ?? []) {
        if (a.weekday !== b.weekday || a.weekday < 1 || a.weekday > 7) continue
        const overlapWeeks = overlap(parseWeeksSet(a.weeks || candidate.weeks), parseWeeksSet(b.weeks || course.weeks))
        const overlapPeriods = overlap(a.periods, new Set(b.periods))
        if (!overlapWeeks.length || !overlapPeriods.length) continue
        const key = JSON.stringify([courseKey(course), a.weekday, overlapWeeks, overlapPeriods])
        if (seen.has(key)) continue
        seen.add(key)
        conflicts.push({ withCourseName: course.name, withCourseCode: course.code || undefined, source,
          weekday: a.weekday, overlapWeeks, overlapPeriods,
          summary: course.name + ' · 周' + '一二三四五六日'[a.weekday - 1] + '第' + overlapPeriods.join('、') + '节' })
      }
    }
  }
  for (const course of timetableCourses) check(course, 'timetable')
  for (const course of electedCourses) check(course, 'elected')
  return conflicts
}

export function detectDuplicateCourse(candidate: CourseIdentity, grades: GradeInput, timetableCourses: readonly CourseIdentity[]): ElectiveDuplicateKind {
  if (gradeRows(grades).some((grade) => grade.passed === true && sameCourse(grade, candidate))) return 'already_passed'
  return timetableCourses.some((course) => sameCourse(course, candidate)) ? 'currently_enrolled' : 'none'
}

function buildCourseMatcher(items: readonly CourseIdentity[]) {
  const codes = new Set<string>()
  const names = new Set<string>()
  const codelessNames = new Set<string>()
  for (const item of items) {
    const code = normalizeText(item.code ?? '')
    const name = normalizeText(item.name)
    if (code) codes.add(code)
    if (name) {
      names.add(name)
      if (!code) codelessNames.add(name)
    }
  }
  return (candidate: CourseIdentity): boolean => {
    const cCode = normalizeText(candidate.code ?? '')
    const cName = normalizeText(candidate.name)
    if (cCode) return codes.has(cCode) || (!!cName && codelessNames.has(cName))
    return !!cName && names.has(cName)
  }
}

type IndexedConflictTarget = {
  course: ScheduledCourse & { isOnline?: boolean; onlineLabel?: string }
  source: ElectiveConflict['source']
  order: number
  key: string
  codeNorm: string
  nameNorm: string
  weeksSet: Set<number>
  periodsSet: Set<number>
}

export function annotateElectiveCourses(
  courses: readonly ElectiveCourse[],
  audit: PublicElectiveAudit,
  grades: GradeInput,
  timetableCourses: readonly Course[],
  opts?: { targetTerm?: string; timetableTerm?: string; otherElectedCourses?: readonly ElectiveCourse[] }
): AnnotatedElectiveCourse[] {
  const elected = courses.filter((course) => course.elected)
  const allElected = [...elected, ...(opts?.otherElectedCourses ?? [])]
  const targetTerm = normalizeTermKey(opts?.targetTerm)
  const currentTerm = normalizeTermKey(opts?.timetableTerm)
  const isDifferentTerm =
    /^20\d{2}-20\d{2}-[123]$/.test(targetTerm) &&
    /^20\d{2}-20\d{2}-[123]$/.test(currentTerm) &&
    targetTerm !== currentTerm
  const conflictTimetable = isDifferentTerm ? [] : timetableCourses
  const rows = gradeRows(grades)
  const activeTimetable = timetableCourses.filter((course) => {
    if (!currentTerm) return true
    return !rows.some(
      (grade) => grade.passed === false && sameCourse(grade, course) && normalizeTermKey(grade.term) === currentTerm
    )
  })
  const bucketMap = new Map(audit.buckets.map((bucket) => [bucket.id, bucket]))
  const passedMatcher = buildCourseMatcher(rows.filter((grade) => grade.passed === true))
  const enrolledMatcher = buildCourseMatcher([...activeTimetable, ...allElected])
  const weeksCache = new Map<string, Set<number>>()
  const getWeeks = (raw?: string): Set<number> => {
    const key = raw ?? ''
    let cached = weeksCache.get(key)
    if (!cached) {
      cached = parseWeeksSet(key)
      weeksCache.set(key, cached)
    }
    return cached
  }
  const targetsByDay = new Map<number, IndexedConflictTarget[]>()
  let nextOrder = 0
  const indexTargets = (list: readonly (ScheduledCourse & { isOnline?: boolean; onlineLabel?: string })[], source: ElectiveConflict['source']) => {
    for (const target of list) {
      const order = nextOrder++
      if (pureOnline(target)) continue
      const key = courseKey(target)
      const codeNorm = normalizeText(target.code ?? '')
      const nameNorm = normalizeText(target.name)
      for (const slot of target.slots ?? []) {
        if (slot.weekday < 1 || slot.weekday > 7) continue
        const entry: IndexedConflictTarget = {
          course: target,
          source,
          order,
          key,
          codeNorm,
          nameNorm,
          weeksSet: getWeeks(slot.weeks || target.weeks),
          periodsSet: new Set(slot.periods)
        }
        let bucket = targetsByDay.get(slot.weekday)
        if (!bucket) {
          bucket = []
          targetsByDay.set(slot.weekday, bucket)
        }
        bucket.push(entry)
      }
    }
  }
  indexTargets(conflictTimetable, 'timetable')
  indexTargets(allElected, 'elected')

  return courses.map((course) => {
    const bucketProgress = course.publicBucket ? bucketMap.get(course.publicBucket) ?? null : null
    let conflicts: ElectiveConflict[] = []
    if (!pureOnline(course) && course.slots.length > 0 && targetsByDay.size > 0) {
      const seen = new Set<string>()
      const ordered: Array<{ order: number; slotIdx: number; conflict: ElectiveConflict }> = []
      const cCode = normalizeText(course.code ?? '')
      const cName = normalizeText(course.name)
      for (let slotIdx = 0; slotIdx < course.slots.length; slotIdx += 1) {
        const a = course.slots[slotIdx]
        const dayTargets = targetsByDay.get(a.weekday)
        if (!dayTargets) continue
        const aWeeks = getWeeks(a.weeks || course.weeks)
        for (const t of dayTargets) {
          const sameIdentity = (cCode && t.codeNorm) ? cCode === t.codeNorm : (!!cName && cName === t.nameNorm)
          if (
            (t.course.lessonId && t.course.lessonId === course.lessonId) ||
            (!t.course.lessonId && t.course.no && t.course.no === course.no) ||
            (!t.course.lessonId && !t.course.no && sameIdentity)
          ) {
            continue
          }
          const overlapWeeks = overlap(aWeeks, t.weeksSet)
          if (!overlapWeeks.length) continue
          const overlapPeriods = overlap(a.periods, t.periodsSet)
          if (!overlapPeriods.length) continue
          const dedupKey = JSON.stringify([t.key, a.weekday, overlapWeeks, overlapPeriods])
          if (seen.has(dedupKey)) continue
          seen.add(dedupKey)
          ordered.push({
            order: t.order,
            slotIdx,
            conflict: {
              withCourseName: t.course.name,
              withCourseCode: t.course.code || undefined,
              source: t.source,
              weekday: a.weekday,
              overlapWeeks,
              overlapPeriods,
              summary: t.course.name + ' · 周' + '一二三四五六日'[a.weekday - 1] + '第' + overlapPeriods.join('、') + '节'
            }
          })
        }
      }
      if (ordered.length > 1) {
        ordered.sort((x, y) => x.order - y.order || x.slotIdx - y.slotIdx)
      }
      conflicts = ordered.map((item) => item.conflict)
    }
    const duplicateKind: ElectiveDuplicateKind = passedMatcher(course)
      ? 'already_passed'
      : enrolledMatcher(course)
        ? 'currently_enrolled'
        : 'none'
    const remainingSeats = course.limitCount === null || course.stdCount === null
      ? null : Math.max(0, course.limitCount - course.stdCount)
    return { ...course, bucketProgress, bucketStatus: bucketProgress?.status ?? null,
      fillsMissingBucket: (bucketProgress?.remainingCredits ?? 0) > 0 && course.credits > 0,
      conflicts, hasConflict: conflicts.length > 0,
      duplicateKind,
      remainingSeats, isFull: remainingSeats === 0, isSelected: course.elected }
  })
}

const HAUST_UNIT_LABELS: Record<number, string> = {
  1: '1', 2: '2', 3: '3', 4: '4',
  13: '午1', 14: '午2',
  5: '5', 6: '6', 7: '7', 8: '8',
  9: '9', 10: '10', 11: '11', 12: '12'
}

export function buildElectiveTimetableGrid(
  electableCourses: readonly AnnotatedElectiveCourse[],
  otherElectedCourses: readonly ElectiveCourse[] = []
): ElectiveTimetableGrid {
  const scheduledMap = new Map<string, ElectiveCourse>()
  for (const c of otherElectedCourses) {
    scheduledMap.set(c.lessonId, c)
  }
  for (const c of electableCourses) {
    if (c.isSelected || c.elected || c.preElected) {
      scheduledMap.set(c.lessonId, c)
    }
  }
  const scheduledList = [...scheduledMap.values()]
  const candidateMap = new Map<string, AnnotatedElectiveCourse>()
  for (const c of electableCourses) {
    if (!scheduledMap.has(c.lessonId)) {
      candidateMap.set(c.lessonId, c)
    }
  }
  const candidateList = [...candidateMap.values()]

  let hasNoon = false
  for (const c of [...scheduledList, ...candidateList]) {
    for (const s of c.slots) {
      if (s.periods.some((p) => p === 13 || p === 14)) {
        hasNoon = true
        break
      }
    }
    if (hasNoon) break
  }
  const unitOrder = hasNoon
    ? [1, 2, 3, 4, 13, 14, 5, 6, 7, 8, 9, 10, 11, 12]
    : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
  const units = unitOrder.map((unit) => ({ unit, label: HAUST_UNIT_LABELS[unit] || String(unit) }))

  const scheduledBuckets = new Map<string, Map<string, ElectiveCourse>>()
  const candidateBuckets = new Map<string, Map<string, AnnotatedElectiveCourse>>()
  for (const c of scheduledList) {
    for (const s of c.slots) {
      if (s.weekday < 1 || s.weekday > 7) continue
      for (const p of s.periods) {
        if (!HAUST_UNIT_LABELS[p]) continue
        const key = `${s.weekday}-${p}`
        let bucket = scheduledBuckets.get(key)
        if (!bucket) { bucket = new Map(); scheduledBuckets.set(key, bucket) }
        bucket.set(c.lessonId, c)
      }
    }
  }
  for (const c of candidateList) {
    for (const s of c.slots) {
      if (s.weekday < 1 || s.weekday > 7) continue
      for (const p of s.periods) {
        if (!HAUST_UNIT_LABELS[p]) continue
        const key = `${s.weekday}-${p}`
        let bucket = candidateBuckets.get(key)
        if (!bucket) { bucket = new Map(); candidateBuckets.set(key, bucket) }
        bucket.set(c.lessonId, c)
      }
    }
  }

  const cells: Record<string, ElectiveTimetableBlock | 'spanned'> = {}
  for (let weekday = 1; weekday <= 7; weekday += 1) {
    let i = 0
    while (i < unitOrder.length) {
      const unit = unitOrder[i]
      const key = `${weekday}-${unit}`
      const sched = [...(scheduledBuckets.get(key)?.values() ?? [])]
      const cands = [...(candidateBuckets.get(key)?.values() ?? [])]
      let kind: ElectiveTimetableBlock['kind'] = 'empty'
      let sig = ''
      if (sched.length > 0) {
        kind = sched.some((c) => c.preElected) ? 'pre_elected' : 'elected'
        sig = kind + ':' + sched.map((c) => c.lessonId).sort().join(',')
      } else if (cands.length > 0) {
        kind = 'candidates'
        sig = 'cand:' + cands.map((c) => c.lessonId).sort().join(',')
      }
      let span = 1
      if (kind !== 'empty') {
        while (i + span < unitOrder.length) {
          const nextUnit = unitOrder[i + span]
          const nextKey = `${weekday}-${nextUnit}`
          const nextSched = [...(scheduledBuckets.get(nextKey)?.values() ?? [])]
          const nextCands = [...(candidateBuckets.get(nextKey)?.values() ?? [])]
          let nextKind: ElectiveTimetableBlock['kind'] = 'empty'
          let nextSig = ''
          if (nextSched.length > 0) {
            nextKind = nextSched.some((c) => c.preElected) ? 'pre_elected' : 'elected'
            nextSig = nextKind + ':' + nextSched.map((c) => c.lessonId).sort().join(',')
          } else if (nextCands.length > 0) {
            nextKind = 'candidates'
            nextSig = 'cand:' + nextCands.map((c) => c.lessonId).sort().join(',')
          }
          if (nextKind === kind && nextSig === sig) {
            cells[nextKey] = 'spanned'
            span += 1
          } else {
            break
          }
        }
      }
      cells[key] = {
        weekday,
        startUnit: unit,
        endUnit: unitOrder[i + span - 1],
        rowSpan: span,
        kind,
        scheduled: sched,
        candidates: cands
      }
      i += span
    }
  }

  return {
    units,
    cells,
    unscheduledScheduled: scheduledList.filter((c) => c.slots.length === 0),
    unscheduledCandidateCount: candidateList.filter((c) => c.slots.length === 0).length
  }
}

const BUCKET_ORDER: Record<PublicElectiveBucketId, number> = {
  humanities_science: 0,
  arts_pe: 1,
  career: 2,
  innovation: 3,
  mental_health: 4
}

function bucketPriorityTier(course: AnnotatedElectiveCourse): number {
  if (course.bucketStatus === 'missing') return 0
  if (course.bucketStatus === 'in_progress') return 1
  if (course.bucketStatus === 'done') return 2
  return 3
}

function bucketOrder(course: AnnotatedElectiveCourse): number {
  return course.publicBucket ? BUCKET_ORDER[course.publicBucket] : 99
}

export function filterAndSortElectiveCourses(courses: readonly AnnotatedElectiveCourse[], filter: ElectiveFilterState): AnnotatedElectiveCourse[] {
  const query = normalizeText(filter.query)
  const sorted = courses.filter((course) => {
    if (filter.tab === 'enrolled' && !course.isSelected) return false
    if (filter.tab === 'public' && !course.isPublicElective) return false
    if (filter.tab === 'major' && course.isPublicElective) return false
    if (filter.bucket !== 'all' && course.publicBucket !== filter.bucket) return false
    if (filter.onlyMissing && !course.fillsMissingBucket) return false
    if (filter.onlyOnline && !course.isOnline) return false
    if (filter.hideConflicts && course.hasConflict) return false
    // A missing count is unknown and does not establish an available seat.
    if (filter.onlyAvailable && !(course.remainingSeats !== null && course.remainingSeats > 0)) return false
    return !query || [course.name, course.code, course.no, course.teachers, course.category, course.campus, course.teachClass]
      .some((value) => normalizeText(value).includes(query))
  })
  const compare = (a: AnnotatedElectiveCourse, b: AnnotatedElectiveCourse) => {
    const tier = bucketPriorityTier(a) - bucketPriorityTier(b)
    const remainingGap = (b.bucketProgress?.remainingCredits ?? 0) - (a.bucketProgress?.remainingCredits ?? 0)
    const group = bucketOrder(a) - bucketOrder(b)
    const credit = b.credits - a.credits
    const online = Number(b.isOnline) - Number(a.isOnline)
    const capacity = Number(a.isFull) - Number(b.isFull)
    const compatible = Number(a.hasConflict) - Number(b.hasConflict)
    const remain = (b.remainingSeats ?? -1) - (a.remainingSeats ?? -1)
    const name = () => a.name.localeCompare(b.name, 'zh-CN')
    switch (filter.sortMode) {
      case 'credit_desc': return tier || group || credit || online || capacity || compatible || remain || name()
      case 'need_first': return tier || remainingGap || group || credit || online || capacity || compatible || remain || name()
      case 'remain_desc': return remain || capacity || compatible || credit || online || name()
      case 'no_conflict': return compatible || tier || group || credit || online || capacity || remain || name()
      default: return tier || group || online || credit || capacity || compatible || remain || name()
    }
  }
  return sorted.sort(compare)
}
