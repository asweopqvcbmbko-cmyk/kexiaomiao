import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import test from 'node:test'
import {
  annotateElectiveCourses, buildElectiveTimetableGrid, computePublicElectiveAudit, decodeEamsWeekState, detectDuplicateCourse, detectOnlineCourse,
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

test('public electives cluster by category and sort by credits descending inside each bucket', () => {
  const audit = computePublicElectiveAudit(
    [grade('DONE1', '创新创业类', 2, true, '已修创新')],
    []
  )
  const items = annotateElectiveCourses([
    lesson({ lessonId: 'm1', code: 'M1', name: '心理1分', category: '心理健康类', publicBucket: 'mental_health', credits: 1, isOnline: true, slots: [] }),
    lesson({ lessonId: 'h1', code: 'H1', name: '自然1.5分', category: '自然科学类', publicBucket: 'humanities_science', credits: 1.5, isOnline: true, slots: [] }),
    lesson({ lessonId: 'i1', code: 'I1', name: '创业2分', category: '创新创业类', publicBucket: 'innovation', credits: 2, isOnline: true, slots: [] }),
    lesson({ lessonId: 'h2', code: 'H2', name: '人文2.5分', category: '人文社科类', publicBucket: 'humanities_science', credits: 2.5, isOnline: true, slots: [] }),
    lesson({ lessonId: 'm2', code: 'M2', name: '心理2分', category: '心理健康类', publicBucket: 'mental_health', credits: 2, isOnline: false }),
    lesson({ lessonId: 'h3', code: 'H3', name: '人文2分线下', category: '人文社科类', publicBucket: 'humanities_science', credits: 2, isOnline: false }),
    lesson({ lessonId: 'i2', code: 'I2', name: '创业1分', category: '创新创业类', publicBucket: 'innovation', credits: 1, isOnline: true, slots: [] })
  ], audit, [], [])

  const baseFilter: ElectiveFilterState = {
    tab: 'public', bucket: 'all', onlyMissing: false, onlyOnline: false,
    hideConflicts: false, onlyAvailable: false, query: '', sortMode: 'online_first'
  }
  const byOnline = filterAndSortElectiveCourses(items, baseFilter)
  assert.deepEqual(byOnline.map((c) => c.lessonId), ['h2', 'h1', 'h3', 'm1', 'm2', 'i1', 'i2'])

  const byCredit = filterAndSortElectiveCourses(items, { ...baseFilter, sortMode: 'credit_desc' })
  assert.deepEqual(byCredit.map((c) => c.lessonId), ['h2', 'h3', 'h1', 'm2', 'm1', 'i1', 'i2'])

  const byNeed = filterAndSortElectiveCourses(items, { ...baseFilter, sortMode: 'need_first' })
  assert.deepEqual(byNeed.map((c) => c.lessonId), ['h2', 'h3', 'h1', 'm2', 'm1', 'i1', 'i2'])

  // When mental_health is missing 2 and humanities_science is missing 4, need_first puts humanities_science first
  // even when mental_health appears earlier in a bucket-agnostic list; verify with partial credit earned in humanities_science
  const partialAudit = computePublicElectiveAudit(
    [grade('H_DONE', '人文社科类', 3, true, '已修人文')],
    []
  )
  const partialItems = annotateElectiveCourses([
    lesson({ lessonId: 'h_part', code: 'HP', name: '人文1分', category: '人文社科类', publicBucket: 'humanities_science', credits: 1, isOnline: true, slots: [] }),
    lesson({ lessonId: 'm_need', code: 'MN', name: '心理2分', category: '心理健康类', publicBucket: 'mental_health', credits: 2, isOnline: true, slots: [] })
  ], partialAudit, [], [])
  assert.deepEqual(
    filterAndSortElectiveCourses(partialItems, { ...baseFilter, sortMode: 'need_first' }).map((c) => c.lessonId),
    ['m_need', 'h_part']
  )
})

test('live HAUST lessonJSONs parsing fixes offline military PE, compact scheduleText, and projectId count fallback', async () => {
  const sampleLiveScript = `
    /*sc 当前人数, lc 人数上限*/
    window.lessonId2Counts={}
    var lessonJSONs = [
      {id:339859,no:'0111022.001',name:'计算机绘图基础',code:'0111022',credits:2.0,courseTypeName:'自然科学类',scheduled:true,teachers:'潘为民',campusName:'开元校区',teachClassName:'全校',remark:'',arrangeInfo:[{weekDay:1,weekState:'01111111111111111000000000000000000000000000000000000',startUnit:10,endUnit:11,weekStateDigest:'[1-16]',rooms:'开元公教4-101多媒体'}]},
      {id:339899,no:'1111025.001',name:'军事体育A',code:'1111025',credits:2.0,courseTypeName:'艺术教育类',scheduled:true,teachers:'张志奇',campusName:'开元校区',teachClassName:'全校',remark:'艺术教育类等同于艺体教育类',arrangeInfo:[{weekDay:6,weekState:'01111111111111111000000000000000000000000000000000000',startUnit:5,endUnit:6,weekStateDigest:'[1-16]',rooms:''}]},
      {id:339971,no:'2811034.001',name:'学术研究实践（1）',code:'2811034',credits:4.0,courseTypeName:'自然科学类',scheduled:false,teachers:'刘世杰',campusName:'开元校区',teachClassName:'全校',remark:'应物25级创新班',arrangeInfo:[]},
      {id:366909,no:'6111001.001',name:'带您走进西藏',code:'6111001',credits:2.0,courseTypeName:'人文社科类',scheduled:false,teachers:'',campusName:'开元校区',teachClassName:'全校引进在线公选课',remark:'引进在线公选课',arrangeInfo:[]},
      {id:369999,no:'9911001.001',name:'新增未入表网课',code:'9911001',credits:1.5,courseTypeName:'心理健康类',scheduled:false,teachers:'',campusName:'开元校区',teachClassName:'全校引进在线公选课',remark:'引进在线公选课',arrangeInfo:[]}
    ];
  `
  const parsed = parseElectiveDataScript(sampleLiveScript)
  const byId = new Map(parsed.courses.map((c) => [c.lessonId, c]))
  assert.equal(byId.get('339859')?.scheduleText, '[1-16]周 周一 10-11节 开元公教4-101多媒体')
  assert.equal(byId.get('339859')?.isOnline, false)
  assert.equal(byId.get('339899')?.isOnline, false)
  assert.equal(byId.get('339971')?.isOnline, false)
  assert.equal(byId.get('366909')?.isOnline, true)
  assert.equal(byId.get('366909')?.onlineLabel, '线上 · 超星')
  assert.equal(byId.get('369999')?.isOnline, true)

  resetElectiveMemoryState()
  const countCalls: string[] = []
  const transport: ElectiveTransport = {
    checkSession() {},
    async request(url) {
      if (url.includes('!defaultPage')) return { status: 200, body: '<input type="hidden" name="profileId" value="2528"><input type="hidden" name="projectId" value="1">' }
      if (url.includes('!data')) return { status: 200, body: sampleLiveScript }
      if (url.includes('!queryStdCount')) {
        countCalls.push(url)
        if (url.includes('projectId=1') && !url.includes('profileId=')) {
          return { status: 200, body: "/*sc 当前人数, lc 人数上限*/\nwindow.lessonId2Counts={'339859':{sc:42,lc:60},'366909':{sc:80,lc:150}};" }
        }
        return { status: 200, body: '/*sc 当前人数, lc 人数上限*/\nwindow.lessonId2Counts={}' }
      }
      return { status: 200, body: portalHtml }
    }
  }
  const fetched = await fetchElectiveData(transport, '2528')
  assert.equal(fetched.status, 'ok')
  assert.equal(fetched.courses.find((c) => c.lessonId === '339859')?.stdCount, 42)
  assert.equal(fetched.courses.find((c) => c.lessonId === '339859')?.limitCount, 60)
  assert.equal(fetched.courses.find((c) => c.lessonId === '366909')?.stdCount, 80)
  assert.equal(fetched.courses.find((c) => c.lessonId === '366909')?.limitCount, 150)
  assert.equal(countCalls.length, 1)

  // Truncated JS concatenation URL must be rejected, while complete URLs are accepted
  const truncatedPage = parseElectiveDefaultPageHtml(
    `<input type="hidden" name="profileId" value="2528"><script>var u = "stdElectCourse!queryStdCount.action?projectId=" + id;</script>`
  )
  assert.equal(truncatedPage.queryStdCountUrl, undefined)
  const completePage = parseElectiveDefaultPageHtml(
    `<input type="hidden" name="profileId" value="2528"><script>var u = "stdElectCourse!queryStdCount.action?projectId=21&amp;semesterId=181";</script>`
  )
  assert.equal(
    completePage.queryStdCountUrl,
    'https://jwgl-haust-edu-cn-s.haust.edu.cn/eams/stdElectCourse!queryStdCount.action?projectId=21&semesterId=181'
  )

  // Empty counts on all endpoints caps attempts at 2 and surfaces a clear message
  resetElectiveMemoryState()
  const emptyCountCalls: string[] = []
  const emptyTransport: ElectiveTransport = {
    checkSession() {},
    async request(url) {
      if (url.includes('!defaultPage')) return { status: 200, body: '<input type="hidden" name="profileId" value="2528"><input type="hidden" name="projectId" value="1">' }
      if (url.includes('!data')) return { status: 200, body: sampleLiveScript }
      if (url.includes('!queryStdCount')) {
        emptyCountCalls.push(url)
        return { status: 200, body: '/*sc 当前人数, lc 人数上限*/\nwindow.lessonId2Counts={}' }
      }
      return { status: 200, body: portalHtml }
    }
  }
  const emptyFetched = await fetchElectiveData(emptyTransport, '2528')
  assert.equal(emptyFetched.status, 'ok')
  assert.ok(emptyCountCalls.length <= 2, `expected <= 2 count calls, got ${emptyCountCalls.length}`)
  assert.ok(emptyFetched.message?.includes('余量'))
})

test('HAR-verified qr_script queryStdCount, electedIds map, schLessonGroups counts, and code-strict online lookup', () => {
  const haustDefaultHtml = `
    <input type="hidden" name="profileId" value="2528">
    <script>
      //  global.qrScriptSrc = "/eams/stdElectCourse!queryStdCount.action?projectId=1&semesterId=240";
      global.qrScriptSrc = "/eams/stdElectCourse!queryStdCount.action?profileId=2528&projectId=1&semesterId=240";
      var electedIds = {};
      electedIds["l339859"] = true;
      electedIds["l339811"] = false;
    </script>
    <script id="qr_script" type="text/javascript" src="/eams/stdElectCourse!queryStdCount.action?profileId=2528&projectId=1&semesterId=240"></script>
  `
  const parsedPage = parseElectiveDefaultPageHtml(haustDefaultHtml)
  assert.equal(
    parsedPage.queryStdCountUrl,
    'https://jwgl-haust-edu-cn-s.haust.edu.cn/eams/stdElectCourse!queryStdCount.action?profileId=2528&projectId=1&semesterId=240'
  )
  assert.equal(parsedPage.projectId, '1')
  assert.equal(parsedPage.semesterId, '240')
  assert.deepEqual(parsedPage.electedIds, ['339859'])

  // Commented-out line without qr_script tag must still be skipped in favor of uncommented full URL
  const commentedOnlyHtml = `
    <input type="hidden" name="profileId" value="2528">
    <script>
      //  global.qrScriptSrc = "/eams/stdElectCourse!queryStdCount.action?projectId=1&semesterId=240";
      global.qrScriptSrc = "/eams/stdElectCourse!queryStdCount.action?profileId=2528&projectId=1&semesterId=240";
    </script>
  `
  assert.equal(
    parseElectiveDefaultPageHtml(commentedOnlyHtml).queryStdCountUrl,
    'https://jwgl-haust-edu-cn-s.haust.edu.cn/eams/stdElectCourse!queryStdCount.action?profileId=2528&projectId=1&semesterId=240'
  )

  // Nested schLessonGroups and oversubscribed pre-election counts
  const counts = parseElectiveCountsDetail(
    "/*sc 当前人数, lc 人数上限*/\nwindow.lessonId2Counts={'366909':{sc:277,lc:200},'360010':{sc:17,lc:51,schLessonGroups:{'23129':{indexNo:1,stdCount:17,stdCountLimit:51}}}}"
  )
  assert.deepEqual(counts['366909'], { stdCount: 277, limitCount: 200 })
  assert.deepEqual(counts['360010'], { stdCount: 17, limitCount: 51 })

  // Explicit offline course code must NOT fall back to name match against online catalog
  assert.deepEqual(
    detectOnlineCourse({ code: '1511084', name: '影视鉴赏', category: '艺体教育类', teachers: '裴云', scheduled: true, slots: [{ weeks: '1-16', weekday: 4, periods: [10, 11], room: '开元公教5-219多媒体' }] }),
    { isOnline: false }
  )
  assert.deepEqual(
    detectOnlineCourse({ code: '6111018', name: '影视鉴赏', category: '艺体教育类', teachClass: '全校引进在线公选课', remark: '引进在线公选课', scheduled: false, slots: [] }),
    { isOnline: true, onlineLabel: '线上 · 超星' }
  )
})

test('cross-term conflict suppression, same-term failed duplicate exclusion, and HAUST spaced/pre-elect operate success wording', () => {
  const audit = computePublicElectiveAudit([], [])
  const currentTermTable = [
    tableCourse({
      no: 'FILM1', code: 'F100', name: '电影音乐', category: '艺体教育类',
      slots: [{ weeks: '1-16', weekday: 2, periods: [10, 11], room: '开元公教1-101' }]
    }),
    tableCourse({
      no: 'FAIL1', code: '6111707', name: '网络空间安全概论', category: '自然科学类',
      slots: [{ weeks: '1-16', weekday: 3, periods: [10, 11], room: '线上' }]
    })
  ]
  const failedGrades = [
    { ...grade('6111707', '自然科学类', 2, false, '网络空间安全概论'), term: '2026-2027 1' }
  ]
  const candidate = lesson({
    lessonId: 'c1', code: '0611030', name: '大学生职业发展与就业指导', category: '就业指导类',
    publicBucket: 'career', slots: [{ weeks: '2,4,6,8,10,12', weekday: 2, periods: [10, 11], room: '开元农医教-208' }]
  })
  const sameRoundElected = lesson({
    lessonId: 'e1', code: '0511049', name: '证券分析与投资管理', category: '人文社科类',
    publicBucket: 'humanities_science', elected: true,
    slots: [{ weeks: '1-16', weekday: 2, periods: [10, 11], room: '开元公教5-101' }]
  })
  const failedCandidate = lesson({
    lessonId: 'c2', code: '6111707', name: '网络空间安全概论', category: '自然科学类',
    publicBucket: 'humanities_science', isOnline: true, slots: []
  })

  // Cross-term: ignore 2026-2027-1 timetable course (电影音乐), still exclude failed same-term duplicate
  const crossTerm = annotateElectiveCourses(
    [candidate, failedCandidate], audit, failedGrades, currentTermTable,
    { targetTerm: '2026-2027学年2学期 公选课选课', timetableTerm: '2026-2027-1' }
  )
  assert.equal(crossTerm[0].hasConflict, false)
  assert.deepEqual(crossTerm[0].conflicts, [])
  assert.equal(crossTerm[1].duplicateKind, 'none')

  // Cross-term with another course already elected in the SAME 2026-2027-2 round STILL flags conflict
  const crossTermWithElected = annotateElectiveCourses(
    [candidate, sameRoundElected], audit, failedGrades, currentTermTable,
    { targetTerm: '2026-2027学年2学期 公选课选课', timetableTerm: '2026-2027-1' }
  )
  assert.equal(crossTermWithElected[0].hasConflict, true)
  assert.equal(crossTermWithElected[0].conflicts[0].source, 'elected')

  // Same-term: still flags conflict against timetable course
  const sameTerm = annotateElectiveCourses(
    [candidate], audit, failedGrades, currentTermTable,
    { targetTerm: '2026-2027-1', timetableTerm: '2026-2027-1' }
  )
  assert.equal(sameTerm[0].hasConflict, true)
  assert.equal(sameTerm[0].conflicts[0].withCourseName, '电影音乐')

  // HAUST spaced & pre-selection operate success wording
  assert.equal(parseElectiveOperateHtml('<div>大学生职业发展与就业指导 选课 成功</div>', 'elect', '11').status, 'ok')
  assert.equal(parseElectiveOperateHtml('<p>预选成功</p>', 'elect', '11').status, 'ok')
  assert.equal(parseElectiveOperateHtml('<p>选课: 大学生职业发展与就业指导 成功</p>', 'elect', '11').status, 'ok')
  assert.equal(parseElectiveOperateHtml('<p>操作 成功</p>', 'elect', '11').status, 'ok')
  assert.equal(parseElectiveOperateHtml('<p>退课 成功</p>', 'drop', '11').status, 'ok')
  assert.equal(parseElectiveOperateHtml('<p>操作完成</p>', 'elect', '11').status, 'error')
  const rejected = parseElectiveOperateHtml('<p>操作 失败:人数已满</p>', 'elect', '11')
  assert.equal(rejected.status, 'rejected')
  assert.ok(rejected.message.includes('人数已满'))
})

test('kicked EAMS session triggers silent recoverSession on elective read and operate (with defaultPage warmup)', async () => {
  resetElectiveMemoryState()
  let recoverCalls = 0
  let dataAttempts = 0
  let opAttempts = 0
  const seenUrls: string[] = []
  const readTransport: ElectiveTransport = {
    checkSession() {},
    async recoverSession() {
      recoverCalls += 1
      return true
    },
    async request(url, method) {
      seenUrls.push(`${method} ${url}`)
      if (method === 'GET' && url.includes('!defaultPage')) {
        dataAttempts += 1
        if (dataAttempts === 1) return { status: 200, body: '<p>您的账号已在其他地方登录</p>' }
        return { status: 200, body: detail }
      }
      if (method === 'GET' && url.includes('!data')) {
        return { status: 200, body: courseData }
      }
      if (method === 'GET' && url.includes('!queryStdCount')) {
        return { status: 200, body: "var lessonId2Counts = {'11':{sc:10,lc:50}};" }
      }
      if (method === 'POST' && url.includes('!batchOperator')) {
        opAttempts += 1
        if (opAttempts === 1) {
          return { status: 302, body: '', headers: { Location: 'https://cas.haust.edu.cn/cas/login' } }
        }
        return { status: 200, body: '<p>选课成功</p>' }
      }
      return { status: 200, body: portalHtml }
    }
  }

  const fetched = await fetchElectiveData(readTransport, '7')
  assert.equal(fetched.status, 'ok')
  assert.equal(recoverCalls, 1)
  assert.equal(dataAttempts, 2)

  seenUrls.length = 0
  const op = await operateElective(readTransport, '7', '11', 'elect')
  assert.equal(op.status, 'ok')
  assert.equal(recoverCalls, 2)
  assert.equal(opAttempts, 2)
  assert.ok(seenUrls.some((entry) => entry.startsWith('GET ') && entry.includes('!defaultPage.action?electionProfile.id=7')))

  // Rejected / rate_limited must NOT call recoverSession
  const rejectedTransport: ElectiveTransport = {
    checkSession() {},
    async recoverSession() {
      recoverCalls += 1
      return true
    },
    async request() {
      return { status: 200, body: '<p>选课失败：人数已满</p>' }
    }
  }
  const rej = await operateElective(rejectedTransport, '7', '11', 'elect')
  assert.equal(rej.status, 'rejected')
  assert.equal(recoverCalls, 2)

  const rateTransport: ElectiveTransport = {
    checkSession() {},
    async recoverSession() {
      recoverCalls += 1
      return true
    },
    async request() {
      return { status: 200, body: '<p>请不要过快点击</p>' }
    }
  }
  const rl = await operateElective(rateTransport, '7', '11', 'elect')
  assert.equal(rl.status, 'rate_limited')
  assert.equal(recoverCalls, 2)

  const apiSource = readFileSync(new URL('../src/android/api.ts', import.meta.url), 'utf8')
  const recoverBlock = apiSource.match(/async function recoverSession\(\): Promise<boolean> \{[\s\S]*?\n\}/)?.[0] ?? ''
  assert.match(recoverBlock, /ensureSession\(\{\s*reuseHome:\s*false,\s*preferDirectRelogin:\s*true\s*\}\)/)
  assert.match(recoverBlock, /st\.recovered/)
})

test('course-selection timetable parses preElectIds(0), credit cap, otherTakedLessonsStr, merges spans, and detects cross-round conflicts', () => {
  const defaultWithSchedule = `
    <input type="hidden" name="profileId" value="2528">
    <div>本学期学分上限:40 (已选:<span id="plan-termCreditsCons-elected">30</span>)</div>
    <script>
      var electedIds = {};
      var preElectIds = {};
      preElectIds["l501"] = 0;
      preElectIds["l502"] = 0;
      preElectIds["l503"] = false;
      var takedLessonsStr = [];
      var otherTakedLessonsStr = [
        {id:501,no:'BX01.001',name:'土木工程材料',code:'BX01',credits:3.0,courseTypeName:'专业必修',teachers:'张老师',campusName:'开元校区',arrangeInfo:[{weekDay:1,weekState:'01111111111111111000000000000000000000000000000000000',startUnit:1,endUnit:2,weekStateDigest:'[1-16]',rooms:'开元公教1-101'}]},
        {id:502,no:'BX02.001',name:'电工技术基础',code:'BX02',credits:3.0,courseTypeName:'专业必修',teachers:'李老师',campusName:'开元校区',arrangeInfo:[{weekDay:2,weekState:'01111111111111111000000000000000000000000000000000000',startUnit:10,endUnit:11,weekStateDigest:'[1-16]',rooms:'开元公教3-105'}]},
        {id:504,no:'BX04.001',name:'房屋建筑学A',code:'BX04',credits:2.0,courseTypeName:'专业必修',teachers:'王老师',campusName:'开元校区',arrangeInfo:[{weekDay:3,weekState:'01111111111111111000000000000000000000000000000000000',startUnit:5,endUnit:6,weekStateDigest:'[1-16]',rooms:'开元公教2-201'}]},
        {id:505,no:'BX05.001',name:'土木工程试验原理',code:'BX05',credits:2.0,courseTypeName:'专业必修',teachers:'周老师',campusName:'开元校区',arrangeInfo:[{weekDay:3,weekState:'01111111111111111000000000000000000000000000000000000',startUnit:5,endUnit:6,weekStateDigest:'[1-16]',rooms:'开元公教2-202'}]}
      ];
    </script>
  `
  const page = parseElectiveDefaultPageHtml(defaultWithSchedule)
  assert.equal(page.termCreditLimit, 40)
  assert.equal(page.termCreditsElected, 30)
  assert.deepEqual(page.preElectedIds, ['501', '502'])
  assert.equal(page.otherElectedCourses?.length, 4)
  assert.equal(page.otherElectedCourses?.[0].preElected, true)
  assert.equal(page.otherElectedCourses?.[0].fromOtherRound, true)
  assert.equal(page.otherElectedCourses?.[2].preElected, undefined)

  // Candidate on Tue 10-11 conflicts with otherElectedCourses (电工技术基础) even when 2026-2027-1 timetable is ignored
  const audit = computePublicElectiveAudit([], [])
  const oldTimetable = [
    tableCourse({ no: 'OLD1', code: 'OLD1', name: '旧学期课', slots: [{ weeks: '1-16', weekday: 4, periods: [10, 11], room: 'A' }] })
  ]
  const candidates = [
    lesson({ lessonId: '601', code: 'C601', name: '就业指导', slots: [{ weeks: '1-16', weekday: 2, periods: [10, 11], room: 'B' }] }),
    lesson({ lessonId: '602', code: 'C602', name: '线上课', isOnline: true, slots: [] }),
    lesson({ lessonId: '603', code: 'C603', name: '周四晚课', slots: [{ weeks: '1-16', weekday: 4, periods: [10, 11], room: 'C' }] })
  ]
  const annotated = annotateElectiveCourses(candidates, audit, [], oldTimetable, {
    targetTerm: '2026-2027-2',
    timetableTerm: '2026-2027-1',
    otherElectedCourses: page.otherElectedCourses
  })
  assert.equal(annotated[0].hasConflict, true)
  assert.equal(annotated[0].conflicts[0].withCourseName, '电工技术基础')
  assert.equal(annotated[2].hasConflict, false)

  const grid = buildElectiveTimetableGrid(annotated, page.otherElectedCourses)
  assert.equal(grid.units.some((u) => u.unit === 13), false)
  const mon1 = grid.cells['1-1']
  assert.ok(mon1 && mon1 !== 'spanned')
  assert.equal(mon1.kind, 'pre_elected')
  assert.equal(mon1.rowSpan, 2)
  assert.equal(grid.cells['1-2'], 'spanned')

  const wed5 = grid.cells['3-5']
  assert.ok(wed5 && wed5 !== 'spanned')
  assert.equal(wed5.kind, 'elected')
  assert.equal(wed5.scheduled.length, 2)
  assert.equal(wed5.rowSpan, 2)

  const thu10 = grid.cells['4-10']
  assert.ok(thu10 && thu10 !== 'spanned')
  assert.equal(thu10.kind, 'candidates')
  assert.equal(thu10.candidates.length, 1)
  assert.equal(thu10.rowSpan, 2)
  assert.equal(grid.cells['4-11'], 'spanned')

  assert.equal(grid.unscheduledCandidateCount, 1)

  // Noon units appear only when present
  const noonGrid = buildElectiveTimetableGrid(
    [...annotated, ...annotateElectiveCourses([lesson({ lessonId: '604', slots: [{ weeks: '1-8', weekday: 1, periods: [13], room: 'N' }] })], audit, [], [])],
    []
  )
  assert.equal(noonGrid.units.some((u) => u.unit === 13), true)
})

test('computePublicElectiveAudit distinguishes current-term enrolled vs upcoming-round elected sources', () => {
  const grades = [
    { ...grade('PY1', '自然科学类', 2, true, 'Python程序设计'), term: '2025-2026 2' },
    { ...grade('IN1', '创新创业类', 2, true, '大学生心理健康与创业心理'), term: '2025-2026 2' },
    { ...grade('6111707', '自然科学类', 2, false, '网络空间安全概论'), term: '2026-2027 1' }
  ]
  const audit = computePublicElectiveAudit(grades, [
    { code: '6111707', name: '网络空间安全概论', category: '自然科学类', credits: 2, term: '2026-2027-1', source: 'enrolled' },
    { code: 'ART1', name: '电影音乐', category: '艺体教育类', credits: 2, term: '2026-2027-1', source: 'enrolled' },
    { code: 'NAT2', name: '人工智能与科学之美', category: '自然科学类', credits: 2, term: '2026-2027-2', source: 'elected' },
    { code: 'JOB2', name: '大学生职业发展与就业指导', category: '就业指导类', credits: 2, term: '2026-2027-2', source: 'elected' }
  ])
  assert.equal(audit.remainingTotal, 2)
  assert.deepEqual(audit.missingBuckets.map((b) => b.id), ['mental_health'])
  assert.equal(audit.buckets.find((b) => b.id === 'humanities_science')?.status, 'in_progress')
  assert.equal(audit.buckets.find((b) => b.id === 'humanities_science')?.enrolledCourses[0]?.source, 'elected')
  assert.equal(audit.buckets.find((b) => b.id === 'arts_pe')?.enrolledCourses[0]?.source, 'enrolled')
  assert.equal(audit.buckets.find((b) => b.id === 'career')?.status, 'in_progress')
  assert.equal(audit.buckets.find((b) => b.id === 'career')?.enrolledCourses[0]?.source, 'elected')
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
  assert.equal(
    parseElectiveOperateHtml('<div>操作 失败:请先完成：2026-2027 第1学期评教</div>', 'elect', '11').status,
    'eval_required'
  )
  for (const url of ['https://example.org/eams/', ELECTIVE_PORTAL_URL.replace('/eams/', '/eams/../'), ELECTIVE_PORTAL_URL.replace('/eams/', '/eams/%2e%2e/')]) {
    assert.throws(() => assertElectiveUrl(url))
  }
})

test('defaultPage blocked by incomplete teaching evaluation returns eval_required with exact message', async () => {
  resetElectiveMemoryState()
  const blockedHtml = '<table width="100%"><tr><td><div style="color:red">操作 失败:请先完成：2026-2027 第1学期评教</div></td></tr></table>'
  const transport: ElectiveTransport = {
    checkSession() {},
    async request(url) {
      if (url.includes('!defaultPage')) return { status: 200, body: blockedHtml }
      return { status: 200, body: portalHtml }
    }
  }
  const res = await fetchElectiveData(transport, '2529')
  assert.equal(res.status, 'eval_required')
  assert.ok(res.message?.includes('请先完成：2026-2027 第1学期评教'))
  assert.equal(res.courses.length, 0)
})

test('direct transport retries rate-limited reads once, fetches data/counts concurrently, and spaces POSTs', async () => {
  resetElectiveMemoryState()
  const calls: { url: string; method: string; body?: string; opts?: ElectiveRequestOptions; at: number }[] = []
  let first = true
  let dataStarted = false
  let countStarted = false
  let sawConcurrent = false
  const bothStarted = Promise.withResolvers<void>()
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
      if (url.includes('!queryStdCount')) {
        countStarted = true
        if (dataStarted) {
          sawConcurrent = true
          bothStarted.resolve()
        } else {
          await bothStarted.promise
        }
        return { status: 200, body: "var lessonId2Counts = {'11':{sc:29,lc:50}};" }
      }
      if (url.includes('!data')) {
        dataStarted = true
        if (countStarted) {
          sawConcurrent = true
          bothStarted.resolve()
        } else {
          await bothStarted.promise
        }
        return { status: 200, body: "var lessonJSONs = [{id:11,no:'L11',courseCode:'G11',courseName:'示例课',credits:2,courseTypeName:'心理健康类',room:'教学楼301'}];" }
      }
      return { status: 200, body: portalHtml }
    }
  }
  const defaultPageUrl = ELECTIVE_PORTAL_URL.replace('.action', '!defaultPage.action?electionProfile.id=7')
  assert.equal((await fetchElectiveProfiles(transport)).status, 'ok')
  const result = await fetchElectiveData(transport, '7')
  assert.equal(sawConcurrent, true, 'expected data.action and queryStdCount.action to run concurrently')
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
  assert.deepEqual(posts.map((call) => call.body), [
    'optype=true&operator0=11%3Atrue%3A0&lesson0=11&schLessonGroup_11=undefined',
    'optype=false&operator0=11%3Afalse&lesson0=11'
  ])
  assert.ok(posts.every((call) => call.url.endsWith('stdElectCourse!batchOperator.action?profileId=7')))
  assert.ok(calls[1].at - calls[0].at >= 2200)
  assert.ok(posts[1].at - posts[0].at >= 1200)
})

test('pure-memory cache deduplicates in-flight calls, supports reuseCatalog, and resets cleanly', async () => {
  resetElectiveMemoryState()
  const counts = { portal: 0, defaultPage: 0, data: 0, queryCount: 0 }
  let elected = true
  const gate = Promise.withResolvers<void>()
  const transport: ElectiveTransport = {
    checkSession() {},
    async request(url, method) {
      if (method === 'POST') {
        elected = false
        return { status: 200, body: '<p>退课成功</p>' }
      }
      if (url === ELECTIVE_PORTAL_URL) {
        counts.portal += 1
        await gate.promise
        return { status: 200, body: portalHtml }
      }
      if (url.includes('!defaultPage')) {
        counts.defaultPage += 1
        return { status: 200, body: `<h2>第一轮</h2><input type="hidden" name="profileId" value="7"><script>var electedIds = [${elected ? 11 : ''}];</script>` }
      }
      if (url.includes('!data')) {
        counts.data += 1
        return { status: 200, body: courseData + ' var electedLessonIds = [11];' }
      }
      if (url.includes('!queryStdCount')) {
        counts.queryCount += 1
        return { status: 200, body: "var lessonId2Counts = {'11':{sc:30,lc:50}};" }
      }
      return { status: 200, body: '' }
    }
  }

  // Concurrent profile requests share a single network roundtrip
  const [p1, p2] = await Promise.all([
    fetchElectiveProfiles(transport),
    fetchElectiveProfiles(transport),
    Promise.resolve().then(() => gate.resolve())
  ])
  assert.equal(p1.status, 'ok')
  assert.equal(p2.status, 'ok')
  assert.equal(counts.portal, 1)

  // Cached profile hit makes 0 extra calls; force bypasses cache
  assert.equal((await fetchElectiveProfiles(transport)).status, 'ok')
  assert.equal(counts.portal, 1)
  assert.equal((await fetchElectiveProfiles(transport, { force: true })).status, 'ok')
  assert.equal(counts.portal, 2)

  // Concurrent electiveData calls share a single roundtrip
  const [d1, d2] = await Promise.all([
    fetchElectiveData(transport, '7'),
    fetchElectiveData(transport, '7')
  ])
  assert.equal(d1.status, 'ok')
  assert.equal(d2.status, 'ok')
  assert.equal(counts.defaultPage, 1)
  assert.equal(counts.data, 1)
  assert.equal(counts.queryCount, 1)

  // Cached electiveData hit makes 0 extra calls
  assert.equal((await fetchElectiveData(transport, '7')).status, 'ok')
  assert.equal(counts.defaultPage, 1)

  // operateElective invalidates dataCache and strips dropped ID from cached catalog
  const dropRes = await operateElective(transport, '7', '11', 'drop')
  assert.equal(dropRes.status, 'ok')

  // force + reuseCatalog skips data.action while refreshing defaultPage + queryStdCount
  const verified = await fetchElectiveData(transport, '7', { force: true, reuseCatalog: true })
  assert.equal(verified.status, 'ok')
  assert.equal(counts.defaultPage, 2)
  assert.equal(counts.data, 1)
  assert.equal(counts.queryCount, 2)
  assert.equal(verified.courses[0].elected, false)

  // resetElectiveMemoryState clears all caches
  resetElectiveMemoryState()
  assert.equal((await fetchElectiveProfiles(transport)).status, 'ok')
  assert.equal(counts.portal, 3)
  assert.equal((await fetchElectiveData(transport, '7', { force: true, reuseCatalog: true })).status, 'ok')
  assert.equal(counts.data, 2)
})

test('parseJsLiteral safely handles __proto__ keys without prototype pollution', () => {
  const parsed = parseJsLiteral('{"__proto__":{"polluted":true},"name":"safe"}') as Record<string, unknown>
  assert.equal(({} as Record<string, unknown>).polluted, undefined)
  assert.equal(Object.prototype.hasOwnProperty.call(parsed, '__proto__'), true)
  assert.equal(parsed.name, 'safe')
})

test('annotateElectiveCourses indexed lookup matches findCourseConflicts and detectDuplicateCourse', () => {
  const audit = computePublicElectiveAudit([], [])
  const grades = [
    grade('G_PASS', '自然科学类', 2, true, '已过课'),
    grade('', '人文社科类', 2, true, '无代码已过课')
  ]
  const table = [
    tableCourse({ no: 'T1', code: 'C_TAB', name: '课表课', slots: [{ weeks: '1-8', weekday: 2, periods: [3, 4], room: 'A101' }] }),
    tableCourse({ no: 'T2', code: '', name: '无代码在修课', slots: [{ weeks: '1-16', weekday: 5, periods: [1, 2], room: 'B202' }] })
  ]
  const otherElected = [
    lesson({ lessonId: 'e9', code: 'C_OTH', name: '其他轮次课', slots: [{ weeks: '1-16', weekday: 3, periods: [5, 6], room: 'C303' }], elected: true })
  ]
  const candidates = [
    lesson({ lessonId: 'c1', code: 'G_PASS', name: '同名不同码', slots: [{ weeks: '1-8', weekday: 2, periods: [4], room: 'D1' }] }),
    lesson({ lessonId: 'c2', code: 'C_NEW', name: '无代码已过课', slots: [{ weeks: '1-8', weekday: 1, periods: [1], room: 'D2' }] }),
    lesson({ lessonId: 'c3', code: 'C_DIFF', name: '课表课', slots: [{ weeks: '1-16', weekday: 3, periods: [6], room: 'D3' }] }),
    lesson({ lessonId: 'c4', code: 'C_OK', name: '无代码在修课', slots: [] }),
    lesson({ lessonId: 'c5', code: 'C_ONLINE', name: '纯线上', isOnline: true, slots: [{ weeks: '1-8', weekday: 2, periods: [3, 4], room: '线上' }] })
  ]
  const annotated = annotateElectiveCourses(candidates, audit, grades, table, { otherElectedCourses: otherElected })
  for (let i = 0; i < candidates.length; i += 1) {
    assert.deepEqual(annotated[i].conflicts, findCourseConflicts(candidates[i], table, otherElected))
    assert.equal(annotated[i].duplicateKind, detectDuplicateCourse(candidates[i], grades, [...table, ...otherElected]))
  }
})

test('switching identity invalidates in-flight and queued responses before the native request settles', async () => {
  resetElectiveMemoryState()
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
  const pageSource = readFileSync(new URL('../src/pages/CourseSelectionPage.tsx', import.meta.url), 'utf8')
  assert.match(pageSource, /\bconst\s+portalUrlRef\s*=\s*useRef\b/)
  const openPortalBlock = pageSource.match(/const\s+openPortal\s*=\s*useCallback\([\s\S]*?\}\s*,\s*\[\s*\]\s*\)/)?.[0] ?? ''
  assert.ok(openPortalBlock.length > 0, 'openPortal useCallback should use empty deps []')
  assert.match(openPortalBlock, /portalUrlRef\.current/)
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
