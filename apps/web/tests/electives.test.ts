import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import test from 'node:test'
import {
  annotateElectiveCourses, computePublicElectiveAudit, decodeEamsWeekState, detectDuplicateCourse, detectOnlineCourse,
  filterAndSortElectiveCourses, findCourseConflicts, inferTimetableTerm, normalizePublicElectiveBucket, parseWeeksSet
} from '../src/lib/electives.ts'
import {
  ELECTIVE_PORTAL_URL, assertElectiveUrl, fetchElectiveData, fetchElectiveProfiles, operateElective,
  parseElectiveCountsDetail, parseElectiveCountsScript, parseElectiveDataScript, parseElectiveDefaultPageHtml,
  parseElectiveOperateHtml, parseElectiveProfilesHtml, parseJsLiteral, resetElectiveMemoryState,
  type ElectiveRequestOptions, type ElectiveTransport
} from '../src/android/lib/eams-electives.ts'
import type { Course, GradeRecord } from '../src/types.ts'
import type { ElectiveCourse, ElectiveFilterState } from '../src/types/electives.ts'

const grade = (code: string, category: string, credits: number, passed = true, name = code): GradeRecord =>
  ({ id: code, term: '2026-1', name, code, category, credits, passed, scoreText: '80', scoreNum: 80, gpa: 3 })
const lesson = (patch: Partial<ElectiveCourse> = {}): ElectiveCourse => ({
  lessonId: '11', no: 'L11', code: 'G11', name: '示例课', credits: 2, teachers: '示例教师', category: '心理健康类',
  publicBucket: 'mental_health', isPublicElective: true, campus: '开元', teachClass: '', remark: '', weeks: '1-8',
  slots: [{ weeks: '1-8', weekday: 2, periods: [3, 4], room: '教学楼301' }], scheduleText: '', isOnline: false,
  limitCount: 30, stdCount: 25, elected: false, ...patch
})
const tableCourse = (patch: Partial<Course> = {}): Course => ({
  no: 'TABLE12', code: 'T12', name: '课表课', teacher: '', credits: '2', hours: '', weeks: '2-10周(双)', attendees: '',
  category: '必修', examType: '', slots: [{ weeks: '', weekday: 2, periods: [4, 5], room: '教学楼302' }], ...patch
})
const portalHtml = '<table><tr><td>2026-2027学年第1学期</td><td>第一轮</td><td>2026-12-01 至 2026-12-03</td><td><a href="stdElectCourse!defaultPage.action?electionProfile.id=7&amp;foo=1">进入</a></td></tr></table>'
const courseData = "var lessonJSONs = [{id:11,no:'L11',courseCode:'G11',courseName:'示例课',credits:2,courseTypeName:'心理健康类',room:'教学楼301',limitCount:30}];"
const detail = '<h2>第一轮</h2><input type="hidden" name="profileId" value="7"><script>var electedIds = [11];</script>'
const countsScript = 'var lessonId2Counts = {}; lessonId2Counts[11] = 29;'

test('public electives use category, deduplicate histories and cap every shared bucket', () => {
  const grades = [
    grade(' H1 ', '人文社科类', 3), grade('h1', '人文社科类', 3),
    grade('N1', '自然科学类', 4), grade('A1', '艺体教育类', 2, false),
    grade('I1', '创新创业类', 3, true, '大学生心理健康与创业心理'),
    grade('', '就业指导类', 1, true, ' 就业案例 '),
    grade('', '就业指导类', 1, true, '就业案例'),
    grade('M1', '普通必修', 5, true, '心理健康入门')
  ]
  const audit = computePublicElectiveAudit(grades, [
    { code: 'H1', name: '同课', category: '人文社科类', credits: '3' },
    { code: 'A1', name: '艺体补修', category: '艺体教育类', credits: '2' },
    { code: 'M2', name: '心理', category: '心理健康类', credits: '1' },
    { code: 'M3', name: '缺学分', category: '心理健康类', credits: '不详' }
  ])
  assert.equal(audit.requiredTotal, 12)
  assert.equal(audit.earnedRawTotal, 11)
  assert.equal(audit.earnedCappedTotal, 7)
  assert.equal(audit.inProgressRawTotal, 3)
  assert.equal(audit.projectedCappedTotal, 10)
  assert.equal(audit.remainingTotal, 2)
  assert.deepEqual(audit.doneBuckets.map((bucket) => bucket.id), ['humanities_science', 'innovation'])
  assert.deepEqual(audit.inProgressBuckets.map((bucket) => bucket.id), ['arts_pe'])
  assert.deepEqual(audit.missingBuckets.map((bucket) => bucket.id), ['career', 'mental_health'])
  assert.equal(audit.buckets[3].passedCourses[0].name, '大学生心理健康与创业心理')
  assert.equal(normalizePublicElectiveBucket('体育'), null)
  assert.equal(normalizePublicElectiveBucket('艺术教育类'), 'arts_pe')
  assert.equal(normalizePublicElectiveBucket('其他类别附心理健康'), null)
  assert.equal(computePublicElectiveAudit(null).hasGradeHistory, false)
})

test('same-term failed course is not counted as in progress, while retake in a later term is', () => {
  const failed = { ...grade('6111707', '自然科学类', 2, false, '网络空间安全概论'), term: '2026-2027 1' }
  const sameTerm = computePublicElectiveAudit(
    [failed],
    [{ code: '6111707', name: '网络空间安全概论', category: '自然科学类', credits: '2' }],
    { term: '2026-2027学年1学期' }
  )
  assert.equal(sameTerm.inProgressRawTotal, 0)
  assert.equal(sameTerm.buckets[0].status, 'missing')

  const nextTermRetake = computePublicElectiveAudit(
    [failed],
    [{ code: '6111707', name: '网络空间安全概论', category: '自然科学类', credits: '2', term: '2026-2027 2' }]
  )
  assert.equal(nextTermRetake.inProgressRawTotal, 2)

  // Real device case: table.term is empty (ignoreHead=1), infer from passed courses in the same timetable
  const inferredGrades = [
    { ...grade('PROB1', '基础教育课程平台', 2.5, true, '概率论与数理统计D'), term: '2026-2027 1' },
    failed
  ]
  const inferredTable = {
    term: '',
    fetchedAt: '2026-12-28T00:30:00+08:00',
    courses: [
      { code: 'PROB1', name: '概率论与数理统计D', category: '基础教育课程平台', credits: '2.5' },
      { code: '6111707', name: '网络空间安全概论', category: '自然科学类', credits: '2' },
      { code: 'ART1', name: '电影音乐', category: '艺体教育类', credits: '2' }
    ]
  }
  assert.equal(inferTimetableTerm(inferredTable, inferredGrades), '2026-2027-1')
  const inferredAudit = computePublicElectiveAudit(inferredGrades, inferredTable.courses, {
    term: inferTimetableTerm(inferredTable, inferredGrades)
  })
  assert.equal(inferredAudit.inProgressRawTotal, 2)
  assert.deepEqual(inferredAudit.inProgressBuckets.map((b) => b.id), ['arts_pe'])
  assert.equal(inferredAudit.buckets[0].inProgressCredits, 0)

  // Fallback to fetchedAt when no passed grade matches current timetable
  assert.equal(
    inferTimetableTerm({ term: '', fetchedAt: '2027-03-01T10:00:00+08:00', courses: [] }, [failed]),
    '2026-2027-2'
  )
})

test('online, hybrid and exact week/day/period intersections', () => {
  assert.deepEqual([...parseWeeksSet('第1–7周（单）、第8至12周（双），第16周')], [1, 3, 5, 7, 8, 10, 12, 16])
  assert.deepEqual(decodeEamsWeekState('0101' + '0'.repeat(49)), [1, 3])
  assert.deepEqual(decodeEamsWeekState('0101'), [])
  assert.equal(detectOnlineCourse({ remark: 'MOOC在线学习' }).isOnline, true)
  assert.equal(detectOnlineCourse({ category: '心理健康类' }).isOnline, true)
  assert.equal(detectOnlineCourse({ category: '体育', room: '体育场' }).isOnline, false)
  assert.equal(detectOnlineCourse({ remark: '雨课堂', room: '理科楼303' }).onlineLabel, '线上线下')
  assert.deepEqual(detectOnlineCourse({ code: '6111707', name: '网络空间安全概论', category: '自然科学类' }), {
    isOnline: true,
    onlineLabel: '线上 · 智慧树'
  })
  assert.deepEqual(detectOnlineCourse({ code: '6111001', name: '带您走进西藏', category: '人文社科类' }), {
    isOnline: true,
    onlineLabel: '线上 · 超星'
  })
  assert.deepEqual(detectOnlineCourse({ name: '大学美育', category: '艺术教育类' }), {
    isOnline: true,
    onlineLabel: '线上 · 智慧树'
  })
  const physical = lesson()
  const table = tableCourse()
  const conflicts = findCourseConflicts(physical, [table, tableCourse({ no: physical.no })], [physical])
  assert.deepEqual(conflicts.map(({ overlapWeeks, overlapPeriods }) => [overlapWeeks, overlapPeriods]), [[[2, 4, 6, 8], [4]]])
  assert.equal(findCourseConflicts(lesson({ isOnline: true, slots: [] }), [table]).length, 0)
  assert.equal(findCourseConflicts(lesson({ isOnline: true, onlineLabel: '线上线下' }), [table]).length, 1)
  assert.equal(findCourseConflicts(lesson({ slots: [{ weeks: '1-7周(单)', weekday: 2, periods: [4], room: 'A座' }] }), [table]).length, 0)
  assert.equal(detectDuplicateCourse(physical, [grade(' g11 ', '心理健康类', 2)], [table]), 'already_passed')
  assert.equal(detectDuplicateCourse({ code: '', name: '课表 课' }, [], [table]), 'currently_enrolled')
})

test('annotations and filter/sort modes keep unknown seats distinct', () => {
  const audit = computePublicElectiveAudit([], [])
  const online = lesson({ lessonId: '1', code: 'ON', no: 'ON-1', name: '线上', isOnline: true, slots: [], stdCount: 30 })
  const available = lesson({ lessonId: '2', code: 'AV', no: 'AV-2', name: '线下', stdCount: 10 })
  const unknown = lesson({ lessonId: '3', code: 'UN', no: 'UN-3', name: '未知', stdCount: null, slots: [], elected: true })
  const all = annotateElectiveCourses([available, unknown, online], audit, [], [tableCourse()])
  const filters: ElectiveFilterState = { tab: 'public', bucket: 'all', onlyMissing: false, onlyOnline: false,
    hideConflicts: false, onlyAvailable: false, query: '', sortMode: 'online_first' }
  assert.equal(all[0].hasConflict, true)
  assert.equal(all[1].remainingSeats, null)
  assert.equal(all[2].isFull, true)
  assert.equal(filterAndSortElectiveCourses(all, filters)[0].lessonId, '1')
  assert.equal(filterAndSortElectiveCourses(all, { ...filters, sortMode: 'remain_desc' })[0].lessonId, '2')
  assert.equal(filterAndSortElectiveCourses(all, { ...filters, sortMode: 'no_conflict' }).at(-1)?.lessonId, '2')
  assert.equal(filterAndSortElectiveCourses(all, { ...filters, sortMode: 'need_first', onlyMissing: true }).length, 3)
  assert.deepEqual(filterAndSortElectiveCourses(all, { ...filters, onlyAvailable: true, query: ' av-2 ' }).map((item) => item.lessonId), ['2'])
  assert.deepEqual(filterAndSortElectiveCourses(all, { ...filters, tab: 'enrolled' }).map((item) => item.lessonId), ['3'])
})

test('EAMS parsers use literal data with no execution and reject ambiguous results', () => {
  assert.deepEqual(parseJsLiteral(String.raw`{name:'引号\'与\u4e2d', n:1.25e2, list:[true, null,], 12:'x',}`), {
    name: "引号'与中", n: 125, list: [true, null], 12: 'x'
  })
  for (const invalid of ['makeLesson()', '[1+2]', '{get a(){return 1}}', '{"a": 1}; alert(1)', '[true,,]']) {
    assert.throws(() => parseJsLiteral(invalid), SyntaxError)
  }
  assert.throws(() => parseElectiveDataScript("var lessonJSONs = [{id: 1, name: call()}];"), SyntaxError)
  const [profile] = parseElectiveProfilesHtml(portalHtml)
  assert.equal(profile.name, '第一轮')
  assert.equal(profile.id, '7')
  assert.equal(profile.open, true)
  assert.ok(profile.enterUrl.endsWith('electionProfile.id=7'))

  const supwisdomDivHtml = `
    <input type="hidden" name="electionProfile.id" value="999" />
    <div class="electIndexNotice">
      <h3>2026-2027学年2学期 公共选修课第一轮</h3>
      <p>选课时间：2026-12-28 09:00 ~ 2026-12-30 17:00</p>
      <h4>选课限制</h4>
      <p>仅限在校本科生</p>
      <a href="stdElectCourse!defaultPage.action?electionProfile.id=101">进入选课&gt;&gt;&gt;&gt;</a>
    </div>
    <div class="electIndexNotice">
      <h3>2026-2027学年2学期 专业课正选</h3>
      <p>选课时间：2026-12-29 09:00 ~ 2026-12-31 17:00</p>
      <b>选课限制</b>
      <a href="stdElectCourse!defaultPage.action?electionProfile.id=102">进入选课&gt;&gt;&gt;&gt;</a>
    </div>
    <div class="electIndexNotice">
      <h3>重修选课批次</h3>
      <p>选课时间：2027-01-05 09:00 ~ 2027-01-06 17:00</p>
      <b>选课限制：</b>
      <a href="stdElectCourse!defaultPage.action?electionProfile.id=103">进入选课&gt;&gt;&gt;&gt;</a>
    </div>
  `
  const divProfiles = parseElectiveProfilesHtml(supwisdomDivHtml)
  assert.deepEqual(divProfiles.map((p) => [p.id, p.name]), [
    ['101', '2026-2027学年2学期 公共选修课第一轮'],
    ['102', '2026-2027学年2学期 专业课正选'],
    ['103', '重修选课批次']
  ])
  assert.ok(divProfiles.every((p) => p.name !== '选课限制' && !p.name.includes('进入选课')))
  const bareProfiles = parseElectiveProfilesHtml(
    '<a href="stdElectCourse!defaultPage.action?electionProfile.id=201">进入选课>>>></a>' +
    '<a href="stdElectCourse!defaultPage.action?electionProfile.id=202">进入选课>>>></a>'
  )
  assert.ok(bareProfiles.every((p) => !p.name.includes('进入选课')))
  assert.deepEqual(bareProfiles.map((p) => p.name), ['选课轮次 1', '选课轮次 2'])
  assert.deepEqual(parseElectiveDefaultPageHtml(detail), {
    profileId: '7', profileName: '第一轮', electedIds: ['11'], captchaRequired: false, recognized: true
  })
  assert.equal(parseElectiveDefaultPageHtml('<input name="captcha">').captchaRequired, true)
  const parsed = parseElectiveDataScript(courseData + ' var electedLessonIds = [11];')
  assert.equal(parsed.courses[0].publicBucket, 'mental_health')
  assert.equal(parsed.courses[0].isOnline, false)
  assert.equal(parsed.courses[0].elected, true)
  assert.deepEqual(parseElectiveCountsScript(countsScript), { 11: 29 })
  assert.deepEqual(parseElectiveCountsScript('lessonId2Counts = {11:0,12:{stdCount:3}};'), { 11: 0, 12: 3 })
  assert.deepEqual(
    parseElectiveCountsDetail("var lessonId2Counts = {'11':{sc:28,lc:60},'12':{studentCount:5,maxStdCount:40}}; lessonId2Counts['13'] = {sc: 10, lc: 30};"),
    { 11: { stdCount: 28, limitCount: 60 }, 12: { stdCount: 5, limitCount: 40 }, 13: { stdCount: 10, limitCount: 30 } }
  )
  assert.deepEqual(
    parseElectiveCountsScript("var lessonId2Counts = {'11':{sc:28,lc:60}}; lessonId2Counts['13'] = {sc: 10, lc: 30};"),
    { 11: 28, 13: 10 }
  )
  assert.throws(() => parseElectiveCountsScript('<html>服务错误</html>'))
  assert.equal(parseElectiveOperateHtml('<script>alert("选课成功")</script>', 'elect', '11').status, 'ok')
  assert.equal(parseElectiveOperateHtml('<p>退选成功</p>', 'drop', '11').status, 'ok')
  assert.equal(parseElectiveOperateHtml('<p>请不要过快点击</p>', 'elect', '11').status, 'rate_limited')
  assert.equal(parseElectiveOperateHtml('<input name="captcha">', 'elect', '11').status, 'captcha_required')
  assert.equal(parseElectiveOperateHtml('<p>选课失败：人数已满</p>', 'elect', '11').status, 'rejected')
  assert.equal(parseElectiveOperateHtml('<p>操作完成</p>', 'elect', '11').status, 'error')
  for (const url of ['https://example.org/eams/', ELECTIVE_PORTAL_URL.replace('/eams/', '/eams/../'), ELECTIVE_PORTAL_URL.replace('/eams/', '/eams/%2e%2e/')]) {
    assert.throws(() => assertElectiveUrl(url))
  }
})

test('direct transport spaces GETs, retries reads once and submits each manual action once', async () => {
  resetElectiveMemoryState()
  const calls: { url: string; method: string; body?: string; opts?: ElectiveRequestOptions; at: number }[] = []
  let first = true
  const transport: ElectiveTransport = {
    checkSession() {},
    async request(url, method, body, opts) {
      calls.push({ url, method, body, opts, at: Date.now() })
      if (method === 'POST') {
        return { status: 200, body: body?.startsWith('optype=true') ? '<p>请不要过快点击</p>' : '<p>退课成功</p>' }
      }
      if (first) { first = false; return { status: 429, body: '' } }
      if (url === ELECTIVE_PORTAL_URL) return { status: 200, body: portalHtml }
      if (url.includes('!defaultPage')) return { status: 200, body: detail }
      if (url.includes('!queryStdCount')) return { status: 200, body: "var lessonId2Counts = {'11':{sc:29,lc:50}};" }
      return { status: 200, body: "var lessonJSONs = [{id:11,no:'L11',courseCode:'G11',courseName:'示例课',credits:2,courseTypeName:'心理健康类',room:'教学楼301'}];" }
    }
  }
  const defaultPageUrl = ELECTIVE_PORTAL_URL.replace('.action', '!defaultPage.action?electionProfile.id=7')
  assert.equal((await fetchElectiveProfiles(transport)).status, 'ok')
  const result = await fetchElectiveData(transport, '7')
  assert.equal(result.courses[0].stdCount, 29)
  assert.equal(result.courses[0].limitCount, 50)
  assert.equal(result.courses[0].elected, true)
  const op = operateElective(transport, '7', '11', 'elect')
  assert.equal((await operateElective(transport, '7', '11', 'elect')).status, 'rate_limited')
  assert.equal((await op).status, 'rate_limited')
  assert.equal((await operateElective(transport, '7', '11', 'drop')).status, 'ok')
  const portalCall = calls.find((call) => call.url === ELECTIVE_PORTAL_URL)
  const defaultPageCall = calls.find((call) => call.url.includes('!defaultPage'))
  const dataCall = calls.find((call) => call.url.includes('!data'))
  const countCall = calls.find((call) => call.url.includes('!queryStdCount'))
  const posts = calls.filter((call) => call.method === 'POST')
  assert.equal(portalCall?.opts?.xhr, undefined)
  assert.equal(defaultPageCall?.opts?.xhr, undefined)
  assert.deepEqual(dataCall?.opts, { referer: defaultPageUrl, xhr: true })
  assert.deepEqual(countCall?.opts, { referer: defaultPageUrl, xhr: true })
  assert.ok(posts.every((call) => call.opts?.referer === defaultPageUrl && call.opts?.xhr === true))
  assert.deepEqual(posts.map((call) => call.body), ['optype=true&operator0=11%3Atrue%3A0', 'optype=false&operator0=11%3Afalse'])
  assert.ok(posts.every((call) => call.url.endsWith('stdElectCourse!batchOperator.action?profileId=7')))
  assert.ok(calls[1].at - calls[0].at >= 2200)
  assert.ok(calls.slice(1).every((call, index) => call.at - calls[index].at >= 1200))
})

test('switching identity invalidates in-flight and queued responses before the native request settles', async () => {
  const pending = Promise.withResolvers<{ status: number; body: string }>()
  const started = Promise.withResolvers<void>()
  let sent = 0
  const transport: ElectiveTransport = {
    checkSession() {},
    request() { sent += 1; started.resolve(); return pending.promise }
  }
  const active = fetchElectiveProfiles(transport)
  await started.promise
  const queued = fetchElectiveData(transport, '7')
  resetElectiveMemoryState()
  assert.equal((await active).status, 'auth_required')
  assert.equal((await queued).status, 'auth_required')
  assert.equal(sent, 1)
  pending.resolve({ status: 200, body: portalHtml })
})

test('elective domain and transport modules contain no persistence or dynamic script execution', () => {
  for (const path of ['../src/lib/electives.ts', '../src/lib/haust-online-electives.ts', '../src/android/lib/eams-electives.ts']) {
    const source = readFileSync(new URL(path, import.meta.url), 'utf8')
    assert.doesNotMatch(source, /\b(?:localStorage|sessionStorage|indexedDB|SQLite|eval)\b|\bnew\s+Function\b/)
  }
})

test('Android adapter routes cookies only to EAMS, disables redirects and clears local exam keys', async () => {
  resetElectiveMemoryState()
  const requested: string[] = []
  const capturedHeaders: Record<string, Record<string, string>> = {}
  const defaultPageUrl = ELECTIVE_PORTAL_URL.replace('.action', '!defaultPage.action?electionProfile.id=7')
  const native = {
    registerPlugin: (name: string) => name === 'SchoolBrowser' ? {
      cookies: async ({ url }: { url: string }) => {
        assert.ok(url.startsWith('https://jwgl-haust-edu-cn-s.haust.edu.cn/eams/'))
        return { cookies: 'test-cookie' }
      }
    } : {},
    CapacitorHttp: {
      get: async (request: { url: string; disableRedirects: boolean; headers: Record<string, string> }) => {
        assert.ok(request.url.startsWith('https://jwgl-haust-edu-cn-s.haust.edu.cn/eams/'))
        assert.equal(request.disableRedirects, true)
        assert.equal(request.headers.Cookie, 'test-cookie')
        assert.match(request.headers['Cache-Control'], /no-store/)
        requested.push(request.url)
        capturedHeaders[request.url] = request.headers
        if (request.url.includes('!defaultPage')) return { status: 200, data: detail, url: request.url, headers: {} }
        if (request.url.includes('!queryStdCount')) return { status: 200, data: "var lessonId2Counts = {'11':{sc:29,lc:50}};", url: request.url, headers: {} }
        if (request.url.includes('!data')) return { status: 200, data: courseData, url: request.url, headers: {} }
        return { status: 200, data: portalHtml, url: request.url, headers: {} }
      },
      post: async (request: { url: string; disableRedirects: boolean; headers: Record<string, string>; data?: string }) => {
        assert.ok(request.url.startsWith('https://jwgl-haust-edu-cn-s.haust.edu.cn/eams/'))
        assert.equal(request.disableRedirects, true)
        assert.equal(request.headers.Cookie, 'test-cookie')
        assert.match(request.headers['Cache-Control'], /no-store/)
        requested.push(request.url)
        capturedHeaders[request.url] = request.headers
        return { status: 200, data: '<p>选课成功</p>', url: request.url, headers: {} }
      }
    }
  }
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const strings = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => strings.get(key) ?? null,
    setItem: (key: string, value: string) => strings.set(key, value),
    removeItem: (key: string) => strings.delete(key),
    length: 0
  } })
  const fixtures = globalThis as typeof globalThis & { __haustElectiveFixture?: typeof native }
  fixtures.__haustElectiveFixture = native
  const moduleUrl = 'data:text/javascript,' + encodeURIComponent(
    'export const { registerPlugin, CapacitorHttp } = globalThis.__haustElectiveFixture; ' +
    'export const ExceptionCode = { Unimplemented: "UNIMPLEMENTED" };'
  )
  const hook = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === '@capacitor/core' && context.parentURL?.includes('/src/android/')) {
        return { url: moduleUrl, shortCircuit: true }
      }
      if (specifier.startsWith('.') && !/\.[cm]?[jt]s$/.test(specifier)) {
        try {
          return nextResolve(specifier, context)
        } catch (error) {
          if ((error as { code?: string }).code !== 'ERR_MODULE_NOT_FOUND') throw error
          return nextResolve(specifier + '.ts', context)
        }
      }
      return nextResolve(specifier, context)
    }
  })
  try {
    const { androidApi } = await import('../src/android/api.ts')
    const keys = [...strings.keys()]
    assert.equal((await androidApi.electiveProfiles()).profiles[0].id, '7')
    assert.deepEqual([...strings.keys()], keys)
    assert.equal((await androidApi.electiveData('7&outside=1')).status, 'error')
    assert.equal(await androidApi.openElectivePortal('https://example.org/eams/'), false)
    assert.deepEqual(requested, [ELECTIVE_PORTAL_URL])
    const fetched = await androidApi.electiveData('7')
    assert.equal(fetched.status, 'ok')
    assert.equal(fetched.courses[0].stdCount, 29)
    assert.equal(fetched.courses[0].limitCount, 50)
    const dataUrl = ELECTIVE_PORTAL_URL.replace('.action', '!data.action?profileId=7')
    const countUrl = ELECTIVE_PORTAL_URL.replace('.action', '!queryStdCount.action?profileId=7')
    const opUrl = ELECTIVE_PORTAL_URL.replace('.action', '!batchOperator.action?profileId=7')
    assert.equal(capturedHeaders[ELECTIVE_PORTAL_URL]['X-Requested-With'], undefined)
    assert.equal(capturedHeaders[defaultPageUrl]['X-Requested-With'], undefined)
    assert.equal(capturedHeaders[dataUrl].Referer, defaultPageUrl)
    assert.equal(capturedHeaders[dataUrl]['X-Requested-With'], 'XMLHttpRequest')
    assert.equal(capturedHeaders[countUrl].Referer, defaultPageUrl)
    assert.equal(capturedHeaders[countUrl]['X-Requested-With'], 'XMLHttpRequest')
    assert.equal((await androidApi.electiveOperate('7', '11', 'elect')).status, 'ok')
    assert.equal(capturedHeaders[opUrl].Referer, defaultPageUrl)
    assert.equal(capturedHeaders[opUrl]['X-Requested-With'], 'XMLHttpRequest')
    assert.match(capturedHeaders[opUrl]['Content-Type'], /application\/x-www-form-urlencoded/)
    strings.set('haust:exam:dismissed:v1', '["ex_0123456789abcdef"]')
    await androidApi.clearCache()
    assert.equal(strings.has('haust:exam:dismissed:v1'), false)
  } finally {
    resetElectiveMemoryState()
    hook.deregister()
    delete fixtures.__haustElectiveFixture
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  }
})
