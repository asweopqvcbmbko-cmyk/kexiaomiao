import { decodeEamsWeekState, detectOnlineCourse, normalizePublicElectiveBucket } from '../../lib/electives.ts'
import type { Slot } from '../../types.ts'
import type {
  ElectiveCourse, ElectiveDataResult, ElectiveOperateAction, ElectiveOperateResult, ElectiveProfile, ElectiveProfilesResult
} from '../../types/electives.ts'

const base = 'https://jwgl-haust-edu-cn-s.haust.edu.cn/eams/'
export const ELECTIVE_PORTAL_URL = base + 'stdElectCourse.action'

export function assertElectiveUrl(url: string): string {
  const parsed = new URL(url)
  if (!url.startsWith(base) || !parsed.href.startsWith(base) || /%2f|%5c/i.test(parsed.pathname)) {
    throw new Error('选课地址不在教务系统内')
  }
  return parsed.href
}

function validId(value: unknown): value is string | number {
  return (typeof value === 'string' || typeof value === 'number') && /^\d{1,20}$/.test(String(value))
}
function urlFor(action: string, parameter: string, id: string): string {
  if (!validId(id)) throw new Error('选课编号无效')
  return base + 'stdElectCourse!' + action + '.action?' + parameter + '=' + encodeURIComponent(id)
}

// Only literal tokens are accepted. No operators, property access, calls or templates.
function scanLiteral(source: string): { value: unknown; consumed: number } {
  const token = /\s*(?:(-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)|([A-Za-z_$][\w$]*)|("(?:\\[\s\S]|[^"\\\r\n])*"|'(?:\\[\s\S]|[^'\\\r\n])*')|([{}\[\]:,]))/y
  let position = 0
  let lastEnd = 0
  function next() {
    token.lastIndex = position
    const match = token.exec(source)
    if (!match) throw new SyntaxError('教务数据包含无法识别的字面量')
    position = token.lastIndex
    return match
  }
  let current: RegExpExecArray | null = next()
  function take() {
    if (!current) throw new SyntaxError('教务数据意外结束')
    const result = current
    lastEnd = position
    // An assignment may be followed by ordinary script; leave that to the caller.
    try { current = next() } catch { current = null }
    return result
  }
  function stringValue(raw: string) {
    return raw.slice(1, -1).replace(/\\(u[0-9a-f]{4}|x[0-9a-f]{2}|["'\\/bfnrtv]|0(?!\d)|\r?\n|[\s\S])/gi, (_, escape: string) => {
      if (/^[ux][0-9a-f]+$/i.test(escape)) return String.fromCharCode(parseInt(escape.slice(1), 16))
      const escapes: Record<string, string> = { b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v', '0': '\0', '\n': '', '\r\n': '' }
      if (/^[ux1-9]$/.test(escape)) throw new SyntaxError('教务数据的转义无效')
      return escapes[escape] ?? escape
    })
  }
  function literal(depth: number): string {
    if (depth > 64 || !current) throw new SyntaxError('教务数据的嵌套无效')
    const [, number, identifier, string, symbol] = take()
    if (number !== undefined) {
      if (!Number.isFinite(Number(number))) throw new SyntaxError('教务数据的数字超出范围')
      return number
    }
    if (string !== undefined) return JSON.stringify(stringValue(string))
    if (identifier === 'null' || identifier === 'true' || identifier === 'false') return identifier
    if (symbol !== '[' && symbol !== '{') throw new SyntaxError('教务数据包含非字面量表达式')
    const close = symbol === '[' ? ']' : '}'
    const fields: string[] = []
    while (current?.[4] !== close) {
      if (symbol === '{') {
        if (!current) throw new SyntaxError('教务数据缺少对象字段')
        const [, numericKey, wordKey, quotedKey] = take()
        const key = quotedKey === undefined ? wordKey ?? numericKey : stringValue(quotedKey)
        if (key === undefined || current?.[4] !== ':') throw new SyntaxError('教务数据的对象字段无效')
        take()
        fields.push(JSON.stringify(key) + ':' + literal(depth + 1))
      } else {
        fields.push(literal(depth + 1))
      }
      if (current?.[4] === close) break
      if (current?.[4] !== ',') throw new SyntaxError('教务数据缺少分隔符')
      take()
    }
    take()
    return symbol + fields.join(',') + close
  }
  return { value: JSON.parse(literal(0)), consumed: lastEnd }
}

export function parseJsLiteral(source: string): unknown {
  const { value, consumed } = scanLiteral(source)
  if (source.slice(consumed).trim()) throw new SyntaxError('教务数据字面量后含额外内容')
  return value
}

const notOpenPattern = /不在选课时间|不在开放时间|(?:选课|轮次)(?:尚未开始|未开始|已结束|未开放)|暂无(?:开放的)?选课(?:轮次|批次)|没有可用的选课/
const captchaPattern = /<input\b[^>]*(?:name|id)=["']?(?:captcha|verifyCode|validCode|randCode|verificationCode)\b|请(?:先)?输入验证码|验证码(?:错误|不正确)/i
const ratePattern = /请不要过快点击|操作(?:过于)?频繁|请求过于频繁/
const authPattern = /<input\b[^>]*type=["']?password\b|统一身份认证|请重新登录|会话已(?:过期|失效)|loginForm/i

function decodeEntities(value: string): string {
  return value.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (original, key: string) => {
    if (key.startsWith('#')) {
      const hex = key[1]?.toLowerCase() === 'x'
      const value = Number.parseInt(key.slice(hex ? 2 : 1), hex ? 16 : 10)
      return value <= 0x10ffff ? String.fromCodePoint(value) : original
    }
    const known: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
    return known[key.toLowerCase()] ?? original
  })
}
function visibleText(html: string): string {
  return decodeEntities(html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim()
}
function attributes(tag: string): Record<string, string> {
  const result: Record<string, string> = Object.create(null)
  for (const match of tag.matchAll(/([\w.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    result[match[1].toLowerCase()] = decodeEntities(match[2] ?? match[3] ?? match[4])
  }
  return result
}

function assigned(source: string, names: string): unknown {
  const declaration = new RegExp('(?:^|[^\\w$])(?:window\\s*\\.\\s*)?(?:' + names + ')\\s*=\\s*(?!=)', 'g')
  const match = declaration.exec(source)
  if (!match) return undefined
  const data = source.slice(declaration.lastIndex)
  const parsed = scanLiteral(data)
  // Bare object assignments can end with an ASI newline, but not continue with an expression.
  const tail = data.slice(parsed.consumed)
  if (tail.trim() && !/^\s*(?:;|<\/script\b)/i.test(tail) && !/^[ \t]*\r?\n[ \t]*(?:(?:var|let|const)\s|[A-Za-z_$][\w$]*\s*(?:=|\[))/.test(tail)) {
    throw new SyntaxError('教务数据的赋值未结束')
  }
  return parsed.value
}
const record = (value: unknown): Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)
  ? value as Record<string, unknown> : {}
function text(value: unknown): string {
  if (typeof value === 'string') return decodeEntities(value).trim()
  if (typeof value === 'number') return String(value)
  return ''
}
function label(value: unknown): string {
  return text(record(value).name ?? value)
}

const genericActionRe = /^(?:\d+|(?:点击)?(?:进入选课|开始选课|立即选课|进入|选课|查看|开放|未开放|关闭|已结束|已关闭|暂未开放|操作)[>\s»→›!！]*)$/
const genericNoticeHeadingRe = /^(?:注意事项|选课须知|温馨提示|提示|说明|公告|选课说明|选课限制|选课时间|开放时间|退课时间|选课范围|选课对象|选课要求|选课规则|面向对象(?:及要求)?|基本信息|选课公告|学生选课|网上选课|我的选课|选课入口|选课列表|开放轮次|轮次列表)[:：]?$/
const termRe = /\d{4}\s*[-–/]\s*\d{4}(?:\s*(?:学年)?\s*第?\s*[12一二]\s*(?:学期)?|\s*-\s*[12])?/
const dateRangeRe = /\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}[^\r\n<]{0,48}?(?:[~～—–至-]\s*\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}[^\r\n<]{0,20}|日[^\r\n<]{0,24})?/

function isGenericActionLabel(value: string): boolean {
  const s = value.replace(/\s+/g, ' ').trim()
  return !s || genericActionRe.test(s)
}

function isGenericNoticeHeading(value: string): boolean {
  return genericNoticeHeadingRe.test(value.replace(/\s+/g, ' ').trim())
}

function isNoiseTitle(value: string, timeRange: string, term: string): boolean {
  const s = value.replace(/\s+/g, ' ').trim()
  return (
    !s ||
    s.length > 60 ||
    isGenericActionLabel(s) ||
    isGenericNoticeHeading(s) ||
    s === timeRange ||
    s === term ||
    /[:：]$/.test(s) ||
    /^\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}/.test(s)
  )
}

function extractProfileIdFromBlock(block: string): string | undefined {
  const source = decodeEntities(block)
  return source.match(/(?:electionProfile\.id|profileId)\s*=\s*(\d{1,20})(?!\d)/i)?.[1]
    ?? source.match(/(?:electCourse|enterElectCourse|enterProfile|openProfile)\s*\(\s*['"]?(\d{1,20})(?!\d)/i)?.[1]
    ?? source.match(/\bdata-profile-id\s*=\s*['"]?(\d{1,20})(?!\d)/i)?.[1]
    ?? [...block.matchAll(/<input\b[^>]*>/gi)].map((input) => attributes(input[0]))
      .find((attr) => /^(electionProfile\.id|profileId)$/.test(attr.name ?? '') && validId(attr.value))?.value
}

function pickCardTitle(beforeHtml: string, _windowHtml: string, timeRange: string, term: string): string | undefined {
  const cardOpenMatches = [
    ...beforeHtml.matchAll(/<(?:div|section|fieldset|table)\b[^>]*(?:id|class)=["'][^"']*(?:electIndexNotice|ajax_container|elect_?box|profile|panel|card|notice_?box)[^"']*["'][^>]*>|<fieldset\b[^>]*>/gi)
  ]
  const cardBefore = cardOpenMatches.length > 0
    ? beforeHtml.slice(cardOpenMatches[cardOpenMatches.length - 1].index ?? 0)
    : beforeHtml

  const headingMatches = [
    ...cardBefore.matchAll(/<(h[1-5]|legend|th)\b[^>]*>([\s\S]*?)<\/\1>/gi),
    ...cardBefore.matchAll(/<(div|span|p|b|strong)\b[^>]*class=["'][^"']*(?:title|head|name)[^"']*["'][^>]*>([\s\S]*?)<\/\1>/gi)
  ].sort((a, b) => (a.index ?? 0) - (b.index ?? 0))

  for (const match of headingMatches) {
    const candidate = visibleText(match[2])
    if (!isNoiseTitle(candidate, timeRange, term)) return candidate
  }

  for (const match of cardBefore.matchAll(/<(b|strong|td)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    const candidate = visibleText(match[2])
    const namedMatch = candidate.match(/^(?:轮次名称|选课名称|选课批次)[:：]\s*(.+)$/)
    const normalized = namedMatch ? namedMatch[1].trim() : candidate
    if (!isNoiseTitle(normalized, timeRange, term)) return normalized
  }

  const lines = cardBefore
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '\n')
    .replace(/<\/?(?:div|p|br|li|tr|td|h[1-6]|legend|fieldset|table)\b[^>]*>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .split(/\r?\n/)
    .map((line) => decodeEntities(line).replace(/\s+/g, ' ').trim())
    .filter((line) => !isNoiseTitle(line, timeRange, term))

  for (const line of lines) {
    if (/选课|公选|通识|专业|重修|补退选|正选|预选|体育|轮次|批次|学期/.test(line)) return line
  }
  return undefined
}

export function parseElectiveProfilesHtml(html: string): ElectiveProfile[] {
  const profiles = new Map<string, ElectiveProfile>()
  const trMatches = [...html.matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi)]
  for (const match of trMatches) {
    const block = match[0]
    const id = extractProfileIdFromBlock(block)
    if (!id || profiles.has(id)) continue
    const cells = [...block.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((cell) => visibleText(cell[1]))
    const displayed = visibleText(block)
    const term = displayed.match(termRe)?.[0] ?? ''
    const timeRange = cells.find((cell) => /\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}/.test(cell)) ?? ''
    const attrTitle = attributes(block.match(/^<[^>]+>/)?.[0] ?? '').title
    const rawName = (attrTitle && !isGenericActionLabel(attrTitle) ? attrTitle : '') ||
      cells.find((cell) => cell && !isGenericActionLabel(cell) && !cell.includes(term || '\0') && cell !== timeRange) ||
      (!isGenericActionLabel(displayed) ? displayed : '') ||
      (term ? `${term} 选课轮次 ${profiles.size + 1}` : `选课轮次 ${profiles.size + 1}`)
    const notice = cells.filter((cell) => cell !== rawName && cell !== timeRange && cell !== term && !isGenericActionLabel(cell)).join(' ')
    const open = !notOpenPattern.test(displayed) && !/未开放|已结束|未开始|已关闭/.test(displayed) &&
      !/\sdisabled(?:\s|[=>])/i.test(block)
    profiles.set(id, { id, name: rawName, term, timeRange, notice, open, enterUrl: urlFor('defaultPage', 'electionProfile.id', id) })
  }

  const standaloneMatches = [...html.matchAll(/<(a|button)\b[^>]*>[\s\S]*?<\/\1>/gi)]
  const anchors: Array<{ id: string; start: number; end: number; block: string }> = []
  for (const match of standaloneMatches) {
    const block = match[0]
    const id = extractProfileIdFromBlock(block)
    if (!id || profiles.has(id) || anchors.some((item) => item.id === id)) continue
    const start = match.index ?? 0
    anchors.push({ id, start, end: start + block.length, block })
  }

  anchors.forEach((anchor, index) => {
    const prevEnd = index > 0 ? anchors[index - 1].end : 0
    const nextStart = index + 1 < anchors.length ? anchors[index + 1].start : html.length
    const winStart = Math.max(prevEnd, anchor.start - 2500)
    const winEnd = Math.min(nextStart, anchor.end + 500)
    const beforeHtml = html.slice(winStart, anchor.start)
    const windowHtml = html.slice(winStart, winEnd)
    const windowText = visibleText(windowHtml)
    const term = windowText.match(termRe)?.[0] ?? ''
    const timeRange = windowText.match(dateRangeRe)?.[0]?.trim() ?? ''
    const order = profiles.size + 1
    const attrTitle = attributes(anchor.block.match(/^<[^>]+>/)?.[0] ?? '').title ?? ''
    const picked = (attrTitle && !isGenericActionLabel(attrTitle) ? attrTitle : '') ||
      pickCardTitle(beforeHtml, windowHtml, timeRange, term) ||
      (term ? `${term} 选课轮次 ${order}` : `选课轮次 ${order}`)
    const notice = timeRange ? windowText.replace(picked, '').trim().slice(0, 120) : ''
    const open = !notOpenPattern.test(windowText) && !/未开放|已结束|未开始|已关闭/.test(windowText) &&
      !/\sdisabled(?:\s|[=>])/i.test(anchor.block)
    profiles.set(anchor.id, {
      id: anchor.id,
      name: picked,
      term,
      timeRange,
      notice,
      open,
      enterUrl: urlFor('defaultPage', 'electionProfile.id', anchor.id)
    })
  })

  return [...profiles.values()]
}

function collectIds(value: unknown): string[] {
  if (typeof value === 'string') return value.split(/[,;\s]+/).filter(validId)
  if (!Array.isArray(value)) return []
  return value.map((item) => record(item).id ?? record(item).lessonId ?? item).filter(validId).map(String)
}

export function parseElectiveDefaultPageHtml(html: string): {
  profileId: string
  profileName?: string
  electedIds: string[]
  captchaRequired: boolean
  recognized: boolean
} {
  const input = [...html.matchAll(/<input\b[^>]*>/gi)].map((match) => attributes(match[0]))
    .find((attr) => /^(profileId|electionProfile\.id)$/.test(attr.name ?? '') && validId(attr.value))
  const declared = html.match(/\b(?:profileId|electionProfile\.id)\s*[:=]\s*["']?(\d{1,20})(?!\d)/i)?.[1]
  const ids = assigned(html, 'electedIds|electedLessonIds|electedLessonJSONs|selectedLessonIds')
  const electedIds = [...new Set(collectIds(ids))]
  const profileName = visibleText(html.match(/<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/i)?.[1] ?? '') || undefined
  return {
    profileId: input?.value || declared || '',
    profileName,
    electedIds,
    captchaRequired: captchaPattern.test(html),
    recognized: !!(input || declared || ids !== undefined || /stdElectCourse!(?:data|queryStdCount|batchOperator)\.action/i.test(html))
  }
}

function nonnegative(value: unknown): number | null {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+(?:\.\d+)?$/.test(value.trim()))) return null
  const number = Number(value)
  return Number.isFinite(number) && number >= 0 ? number : null
}
function count(value: unknown): number | null {
  const number = nonnegative(value)
  return number !== null && Number.isSafeInteger(number) ? number : null
}
function people(value: unknown): string {
  return Array.isArray(value) ? value.map(label).filter(Boolean).join('、') : label(value)
}
function periodsFor(activity: Record<string, unknown>): number[] {
  if (Array.isArray(activity.periods)) return activity.periods.map((period) => count(period)).filter((period): period is number => period !== null && period > 0 && period <= 24)
  const start = count(activity.startUnit ?? activity.startPeriod)
  const end = count(activity.endUnit ?? activity.endPeriod) ?? start
  if (start === null || end === null || start < 1 || end < start || end > 24) return []
  return Array.from({ length: end - start + 1 }, (_, index) => start + index)
}
function readSlots(value: unknown, fallbackWeeks: string): Slot[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((row) => {
    const activity = record(row)
    const weekday = count(activity.weekday ?? activity.weekDay ?? activity.day)
    const periods = periodsFor(activity)
    if (weekday === null || weekday < 1 || weekday > 7 || !periods.length) return []
    const state = text(activity.weekState)
    const weeks = state ? decodeEamsWeekState(state).join(',') : text(activity.weeks ?? activity.weekText) || fallbackWeeks
    return [{ weekday, periods, weeks, room: people(activity.room ?? activity.roomName ?? activity.rooms ?? activity.classroom) }]
  })
}

export function parseElectiveDataScript(source: string): { courses: ElectiveCourse[]; electedIds: string[] } {
  const rows = assigned(source, 'lessonJSONs')
  if (!Array.isArray(rows)) throw new SyntaxError('无法识别教务课程列表')
  const selected = new Set(collectIds(assigned(source, 'electedIds|electedLessonIds|electedLessonJSONs|selectedLessonIds')))
  const courses = new Map<string, ElectiveCourse>()
  for (const value of rows) {
    const row = record(value)
    const id = row.id ?? row.lessonId
    const course = record(row.course)
    const name = text(row.courseName ?? course.name ?? row.name)
    if (!validId(id) || !name) throw new SyntaxError('教务课程缺少编号或名称')
    const lessonId = String(id)
    const category = label(row.courseTypeName ?? row.courseType ?? row.courseCategory ?? row.category ?? course.category)
    const publicBucket = normalizePublicElectiveBucket(category)
    const isPublicElective = publicBucket !== null || /公选|公共选修/.test(category)
    const weeks = text(row.weeks ?? row.weekText)
    const slots = readSlots(row.arrangeInfo ?? row.activities ?? row.slots, weeks)
    const remark = text(row.remark ?? row.lessonRemark ?? row.notes)
    const scheduleText = text(row.scheduleText ?? row.arrangeText) || slots
      .map((slot) => [slot.weeks && slot.weeks + '周', '周' + '一二三四五六日'[slot.weekday - 1], slot.periods.join('、') + '节', slot.room].filter(Boolean).join(' ')).join('；')
    const elected = selected.has(lessonId) || [true, 1, 'true', '1'].includes(row.elected as boolean)
    if (elected) selected.add(lessonId)
    const code = text(row.courseCode ?? course.code ?? row.code)
    courses.set(lessonId, {
      lessonId, no: text(row.no ?? row.lessonNo ?? row.lessonCode),
      code, name, credits: nonnegative(row.credits ?? course.credits ?? row.credit) ?? 0,
      teachers: people(row.teachers ?? row.teacherName ?? row.teacher), category, publicBucket, isPublicElective,
      campus: label(row.campus ?? row.campusName ?? row.schoolDistrict), teachClass: label(row.teachClass ?? row.teachClassName),
      remark, weeks, slots, scheduleText, ...detectOnlineCourse({ code, name, category, remark, slots, scheduleText, isPublicElective, room: label(row.room ?? row.roomName) }),
      limitCount: count(row.limitCount ?? row.maxStdCount ?? row.capacity ?? row.lc), stdCount: count(row.stdCount ?? row.studentCount ?? row.sc), elected
    })
  }
  return { courses: [...courses.values()], electedIds: [...selected] }
}

export type ElectiveCountEntry = { stdCount: number; limitCount?: number }

function extractCountEntry(value: unknown): ElectiveCountEntry | null {
  const row = record(value)
  const stdCount = count(row.sc ?? row.stdCount ?? row.studentCount ?? value)
  if (stdCount === null) return null
  const limitCount = count(row.lc ?? row.limitCount ?? row.maxStdCount ?? row.capacity)
  return limitCount !== null ? { stdCount, limitCount } : { stdCount }
}

export function parseElectiveCountsDetail(source: string): Record<string, ElectiveCountEntry> {
  const result: Record<string, ElectiveCountEntry> = {}
  const data = assigned(source, 'lessonId2Counts')
  if (data !== undefined && (data === null || typeof data !== 'object' || Array.isArray(data))) throw new SyntaxError('教务余量格式异常')
  for (const [id, value] of Object.entries(record(data))) {
    const entry = extractCountEntry(value)
    if (validId(id) && entry) result[id] = entry
  }
  let recognized = data !== undefined
  for (const match of source.matchAll(/\blessonId2Counts\s*\[\s*['"]?(\d{1,20})['"]?\s*\]\s*=\s*(\{[^{}]*\}|['"]?\d+['"]?)\s*(?=;|$|<\/script)/gi)) {
    const raw = match[2].trim()
    const parsed = raw.startsWith('{') ? parseJsLiteral(raw) : raw.replace(/^['"]|['"]$/g, '')
    const entry = extractCountEntry(parsed)
    if (entry) result[match[1]] = entry
    recognized = true
  }
  if (!recognized) throw new SyntaxError('无法识别教务余量')
  return result
}

export function parseElectiveCountsScript(source: string): Record<string, number> {
  const detail = parseElectiveCountsDetail(source)
  const result: Record<string, number> = {}
  for (const [id, entry] of Object.entries(detail)) result[id] = entry.stdCount
  return result
}

export function parseElectiveOperateHtml(html: string, action: ElectiveOperateAction, lessonId: string): ElectiveOperateResult {
  const plain = visibleText(html)
  const scripts = [...html.matchAll(/\balert\(\s*(['"])([^'"\\]*)\1\s*\)/g)].map((match) => decodeEntities(match[2]))
  const message = [plain, ...scripts].join(' ')
  const result = (status: ElectiveOperateResult['status'], message: string): ElectiveOperateResult =>
    ({ ok: status === 'ok', action, lessonId, status, message, portalUrl: ELECTIVE_PORTAL_URL })
  if (ratePattern.test(message)) return result('rate_limited', '教务系统提示点击过快，请稍后手动重试')
  if (captchaPattern.test(html)) return result('captcha_required', '请在学校选课页面完成验证码')
  if (authPattern.test(html)) return result('auth_required', '请重新登录教务系统')
  if (/失败|不能|未成功|重复|人数已满|无余量|不可|不允许|不在选课|已选过|未选中|(?:选课|退课).*冲突/.test(message)) {
    return result('rejected', '教务系统拒绝了本次操作，请到选课页面查看原因')
  }
  const success = action === 'elect' ? /(?:选课|选中|选择)(?:操作)?成功/ : /(?:退课|退选|取消选课)(?:操作)?成功/
  if (success.test(message)) return result('ok', action === 'elect' ? '选课成功' : '退课成功')
  return result('error', '教务系统未明确确认结果，请先刷新已选课程')
}

export type ElectiveRequestOptions = { referer?: string; xhr?: boolean }
type HttpResponse = { status: number; body: string; url?: string; headers?: Record<string, string> }
export type ElectiveTransport = {
  request: (url: string, method: 'GET' | 'POST', body?: string, opts?: ElectiveRequestOptions) => Promise<HttpResponse>
  checkSession: () => void
  recoverSession?: () => Promise<boolean>
  readPortalFallback?: (url: string, signal: AbortSignal) => Promise<HttpResponse>
}
type ReadStatus = 'not_open' | 'auth_required' | 'captcha_required' | 'rate_limited' | 'error'
class ElectiveReadError extends Error {
  readonly status: ReadStatus

  constructor(status: ReadStatus) {
    super(status)
    this.status = status
  }
}
let session = new AbortController()
let tail: Promise<unknown> = Promise.resolve()
let lastRequestAt = 0
let submitting = false

export function resetElectiveMemoryState(): void {
  session.abort()
  session = new AbortController()
  submitting = false
  // 保留传输队列与时间戳，旧请求仍在原生层收尾时也不会并发发出第二个请求。
}
function sessionWait(ms: number, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer)
      reject(new DOMException('校园会话已切换', 'AbortError'))
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort)
      resolve()
    }, ms)
    signal.addEventListener('abort', abort, { once: true })
  })
}
function run<T>(job: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const signal = session.signal
  const task = tail.then(() => {
    signal.throwIfAborted()
    return job(signal)
  })
  tail = task.catch(() => undefined)
  // 原生 HTTP 不暴露取消钩子。立即终止旧会话对结果的等待，串行队列仍等原请求收尾。
  if (signal.aborted) return Promise.reject(new DOMException('校园会话已切换', 'AbortError'))
  return new Promise((resolve, reject) => {
    const abort = () => reject(new DOMException('校园会话已切换', 'AbortError'))
    signal.addEventListener('abort', abort, { once: true })
    void task.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort))
  })
}
function validateSession(transport: ElectiveTransport, signal: AbortSignal) {
  signal.throwIfAborted()
  transport.checkSession()
}
async function request(
  transport: ElectiveTransport, signal: AbortSignal, url: string, method: 'GET' | 'POST',
  postBody?: string, fallback = false, opts?: ElectiveRequestOptions
): Promise<HttpResponse> {
  const checked = assertElectiveUrl(url)
  validateSession(transport, signal)
  const gap = 1200 - (Date.now() - lastRequestAt)
  if (gap > 0) await sessionWait(gap, signal)
  validateSession(transport, signal)
  lastRequestAt = Date.now()
  const response = fallback && transport.readPortalFallback
    ? await transport.readPortalFallback(checked, signal)
    : await transport.request(checked, method, postBody, opts)
  validateSession(transport, signal)
  if (response.url && !response.url.startsWith(base)) throw new ElectiveReadError('auth_required')
  return response
}
function responseStatus(response: HttpResponse): ReadStatus | null {
  if (response.status === 429 || ratePattern.test(visibleText(response.body))) return 'rate_limited'
  if (response.status === 401 || response.status === 403 || authPattern.test(response.body)) return 'auth_required'
  if (response.status >= 300 && response.status < 400) {
    const location = Object.entries(response.headers ?? {}).find(([key]) => key.toLowerCase() === 'location')?.[1] ?? ''
    if (/cas|login|sso/i.test(location)) return 'auth_required'
    return 'error'
  }
  if (captchaPattern.test(response.body)) return 'captcha_required'
  if (response.status < 200 || response.status >= 300) return 'error'
  if (notOpenPattern.test(visibleText(response.body))) return 'not_open'
  return null
}
async function read(
  transport: ElectiveTransport, signal: AbortSignal, url: string, fallback = false, opts?: ElectiveRequestOptions
): Promise<string> {
  let response = await request(transport, signal, url, 'GET', undefined, fallback, opts)
  if (responseStatus(response) === 'rate_limited') {
    await sessionWait(2200, signal)
    response = await request(transport, signal, url, 'GET', undefined, fallback, opts)
  }
  const status = responseStatus(response)
  if (status) throw new ElectiveReadError(status)
  return response.body
}
function statusFor(error: unknown): ReadStatus {
  if (error instanceof ElectiveReadError) return error.status
  if (error instanceof DOMException && error.name === 'AbortError') return 'auth_required'
  return 'error'
}
const statusMessage: Record<ReadStatus, string> = {
  not_open: '当前没有开放的选课轮次',
  auth_required: '请重新登录教务系统',
  captcha_required: '请在学校选课页面完成验证码',
  rate_limited: '教务系统提示点击过快，请稍后重试',
  error: '无法确认教务结果，请刷新后重试或打开教务选课页面'
}
const fetchedAt = () => new Date().toISOString()

export function fetchElectiveProfiles(transport: ElectiveTransport): Promise<ElectiveProfilesResult> {
  return run(async (signal) => {
    const load = async (fallback = false) => {
      const html = await read(transport, signal, ELECTIVE_PORTAL_URL, fallback)
      const profiles = parseElectiveProfilesHtml(html)
      if (!profiles.length && !/暂无选课|没有选课轮次|无选课任务/.test(visibleText(html))) throw new ElectiveReadError('error')
      const status = profiles.some((profile) => profile.open) ? 'ok' : 'not_open'
      return { fetchedAt: fetchedAt(), status, profiles, portalUrl: ELECTIVE_PORTAL_URL } as const
    }
    try {
      return await load()
    } catch (error) {
      validateSession(transport, signal)
      if (statusFor(error) === 'auth_required' && transport.recoverSession) {
        const recovered = await transport.recoverSession()
        validateSession(transport, signal)
        if (!recovered) throw error
        try {
          return await load()
        } catch (retryError) {
          if (statusFor(retryError) !== 'error' || !transport.readPortalFallback) throw retryError
          return load(true)
        }
      }
      if (statusFor(error) === 'error' && transport.readPortalFallback) return load(true)
      throw error
    }
  }).catch((error): ElectiveProfilesResult => {
    const status = statusFor(error)
    return { fetchedAt: fetchedAt(), status: status === 'captcha_required' ? 'error' : status,
      profiles: [], portalUrl: ELECTIVE_PORTAL_URL, message: statusMessage[status] }
  })
}

export function fetchElectiveData(transport: ElectiveTransport, profileId: string): Promise<ElectiveDataResult> {
  return run(async (signal): Promise<ElectiveDataResult> => {
    const defaultPageUrl = urlFor('defaultPage', 'electionProfile.id', profileId)
    const html = await read(transport, signal, defaultPageUrl)
    const page = parseElectiveDefaultPageHtml(html)
    if (!page.recognized || (page.profileId && page.profileId !== profileId)) throw new ElectiveReadError('error')
    const data = parseElectiveDataScript(
      await read(transport, signal, urlFor('data', 'profileId', profileId), false, { referer: defaultPageUrl, xhr: true })
    )
    let counts: Record<string, ElectiveCountEntry> = {}
    let message: string | undefined
    try {
      counts = parseElectiveCountsDetail(
        await read(transport, signal, urlFor('queryStdCount', 'profileId', profileId), false, { referer: defaultPageUrl, xhr: true })
      )
    } catch (error) {
      validateSession(transport, signal)
      const status = statusFor(error)
      if (status === 'auth_required' || status === 'captcha_required' || status === 'not_open') throw error
      message = '暂未取得最新余量'
    }
    const electedIds = [...new Set([...page.electedIds, ...data.electedIds])]
    const elected = new Set(electedIds)
    return { fetchedAt: fetchedAt(), profileId, profileName: page.profileName, status: 'ok',
      courses: data.courses.map((course) => ({
        ...course,
        stdCount: counts[course.lessonId]?.stdCount ?? course.stdCount,
        limitCount: counts[course.lessonId]?.limitCount ?? course.limitCount,
        elected: elected.has(course.lessonId)
      })),
      electedIds, captchaRequired: false, portalUrl: ELECTIVE_PORTAL_URL, message }
  }).catch((error): ElectiveDataResult => {
    const status = statusFor(error)
    return { fetchedAt: fetchedAt(), profileId, status, courses: [], electedIds: [],
      captchaRequired: status === 'captcha_required', portalUrl: ELECTIVE_PORTAL_URL, message: statusMessage[status] }
  })
}

export function operateElective(transport: ElectiveTransport, profileId: string, lessonId: string, action: ElectiveOperateAction): Promise<ElectiveOperateResult> {
  const fail = (status: ElectiveOperateResult['status'], message: string): ElectiveOperateResult =>
    ({ ok: false, action, lessonId, status, message, portalUrl: ELECTIVE_PORTAL_URL })
  if (!validId(profileId) || !validId(lessonId) || (action !== 'elect' && action !== 'drop')) {
    return Promise.resolve(fail('error', '选课操作参数无效'))
  }
  if (submitting) return Promise.resolve(fail('rate_limited', '已有选退课请求正在处理'))
  submitting = true
  const started = session
  const elect = action === 'elect'
  const defaultPageUrl = urlFor('defaultPage', 'electionProfile.id', profileId)
  const form = new URLSearchParams({ optype: String(elect), operator0: lessonId + (elect ? ':true:0' : ':false') })
  return run(async (signal) => {
    const response = await request(
      transport, signal, urlFor('batchOperator', 'profileId', profileId), 'POST', form.toString(), false,
      { referer: defaultPageUrl, xhr: true }
    )
    const status = responseStatus(response)
    if (status) return fail(status === 'not_open' ? 'rejected' : status, statusMessage[status])
    return parseElectiveOperateHtml(response.body, action, lessonId)
  }).catch((error) => {
    const status = statusFor(error)
    return fail(status === 'not_open' ? 'rejected' : status, statusMessage[status])
  }).finally(() => {
    if (session === started) submitting = false
  })
}
