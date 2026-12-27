import type { Course, CourseTable, GradeRecord, GradesResult, Slot } from '../types.ts'
import { lookupHaustOnlineElective } from './haust-online-electives.ts'
import type {
  AnnotatedElectiveCourse, ElectiveConflict, ElectiveCourse, ElectiveDuplicateKind, ElectiveFilterState,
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

type EnrolledCourse = CourseIdentity & { category?: string; credits: string | number; term?: string }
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
    target.push({ code: course.code ?? '', name: course.name, category: course.category!, credits, term: course.term ?? opts?.term, source })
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

const onlineWords = /线上|网课|网络课|网络教学|慕课|MOOC|超星|尔雅|智慧树|知到|雨课堂|翻转课堂|在线学习|在线开放|线上线下|自主学习/i
const isPhysicalRoom = (room: string) => !!room.trim() &&
  !/^(无|待定|暂无|[-—]+|不排教室)$/.test(room.trim()) && !onlineWords.test(room)
type OnlineInput = Partial<Pick<ElectiveCourse, 'code' | 'name' | 'category' | 'remark' | 'scheduleText' | 'slots' | 'isPublicElective'>> &
  { room?: string; rooms?: readonly string[] }
export function detectOnlineCourse(input: OnlineInput): { isOnline: boolean; onlineLabel?: string } {
  const rooms = [input.room ?? '', ...(input.rooms ?? []), ...(input.slots ?? []).map((slot) => slot.room)]
  const hasPhysicalRoom = rooms.some(isPhysicalRoom)
  const catalog = lookupHaustOnlineElective({ code: input.code, name: input.name })
  if (catalog) {
    return { isOnline: true, onlineLabel: hasPhysicalRoom ? '线上线下' : `线上 · ${catalog.platform}` }
  }
  const keyword = [input.name, input.category, input.remark, input.scheduleText, ...rooms].join(' ').match(onlineWords)?.[0]
  if (keyword) {
    if (hasPhysicalRoom || keyword === '线上线下') return { isOnline: true, onlineLabel: '线上线下' }
    if (/超星|尔雅/i.test(keyword)) return { isOnline: true, onlineLabel: '线上 · 超星' }
    if (/智慧树|知到/i.test(keyword)) return { isOnline: true, onlineLabel: '线上 · 智慧树' }
    return { isOnline: true, onlineLabel: keyword }
  }
  if (!hasPhysicalRoom && /^6111\d{3}$/.test((input.code ?? '').trim())) {
    return { isOnline: true, onlineLabel: '线上课程' }
  }
  if (!hasPhysicalRoom && (input.isPublicElective ?? isPublicElectiveCategory(input.category))) {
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

export function annotateElectiveCourses(courses: readonly ElectiveCourse[], audit: PublicElectiveAudit, grades: GradeInput, timetableCourses: readonly Course[]): AnnotatedElectiveCourse[] {
  const elected = courses.filter((course) => course.elected)
  return courses.map((course) => {
    const bucketProgress = audit.buckets.find((bucket) => bucket.id === course.publicBucket) ?? null
    const conflicts = findCourseConflicts(course, timetableCourses, elected)
    const remainingSeats = course.limitCount === null || course.stdCount === null
      ? null : Math.max(0, course.limitCount - course.stdCount)
    return { ...course, bucketProgress, bucketStatus: bucketProgress?.status ?? null,
      fillsMissingBucket: (bucketProgress?.remainingCredits ?? 0) > 0 && course.credits > 0,
      conflicts, hasConflict: conflicts.length > 0,
      duplicateKind: detectDuplicateCourse(course, grades, [...timetableCourses, ...elected]),
      remainingSeats, isFull: remainingSeats === 0, isSelected: course.elected }
  })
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
    const online = Number(b.isOnline) - Number(a.isOnline)
    const need = Number(b.fillsMissingBucket) - Number(a.fillsMissingBucket)
    const capacity = Number(a.isFull) - Number(b.isFull)
    const compatible = Number(a.hasConflict) - Number(b.hasConflict)
    const remain = (b.remainingSeats ?? -1) - (a.remainingSeats ?? -1)
    const name = () => a.name.localeCompare(b.name, 'zh-CN')
    switch (filter.sortMode) {
      case 'need_first': return need || online || capacity || compatible || remain || name()
      case 'remain_desc': return remain || capacity || compatible || need || online || name()
      case 'no_conflict': return compatible || need || capacity || online || remain || name()
      default: return online || need || capacity || compatible || remain || name()
    }
  }
  return sorted.sort(compare)
}
