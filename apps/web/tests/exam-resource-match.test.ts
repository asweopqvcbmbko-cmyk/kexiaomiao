import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildExamResourceRecommendations,
  calcCalendarDaysLeft,
  matchResourcesForCourse,
  normalizeCourseName,
  resolveCourseFamily
} from '../src/lib/exam-resource-match.ts'
import type { ResourceItem } from '../src/lib/hekehui.ts'
import type { ChaoxingCourse, ChaoxingExam, Exam } from '../src/types.ts'

const SAMPLE_RESOURCES: ResourceItem[] = [
  {
    id: 'res-math-01',
    title: '高数上册期末重点与公式汇总',
    discipline: '高等数学与理化',
    course: '高数上',
    courseCode: 'MATH101',
    aliases: ['高等数学A(一)', '高数', '高等数学'],
    examRelevant: true,
    materialType: '期末复习',
    fileType: 'pdf',
    fileSizeBytes: 1024000,
    year: '2026',
    summary: '极限、导数与定积分高频考点。',
    r2Url: 'https://files.luoyangcampus.cn/uploads/calc.pdf',
    contributor: '张学长',
    sourceType: 'ugc',
    publishedAt: '2026-12-18'
  },
  {
    id: 'res-mech-01',
    title: '工程制图：截交线与相贯线高清图解讲义',
    discipline: '机械与车辆',
    course: '工程制图',
    courseCode: 'ME101',
    aliases: ['画法几何及工程制图', '机械制图'],
    examRelevant: true,
    materialType: '课程笔记',
    fileType: 'pdf',
    fileSizeBytes: 5050507,
    year: '2026',
    summary: '平面与曲面立体截交线完整图解。',
    r2Url: 'https://files.luoyangcampus.cn/uploads/drawing.pdf',
    contributor: '河科汇整理组',
    sourceType: 'official',
    publishedAt: '2026-12-12'
  },
  {
    id: 'res-eng-01',
    title: '2026 大学英语四六级高频词汇讲义',
    discipline: '外语与四六级',
    course: '大学英语四六级',
    aliases: ['大学英语', '大英', 'CET4', 'CET6'],
    examRelevant: true,
    materialType: '期末复习',
    fileType: 'docx',
    fileSizeBytes: 2250659,
    year: '2026',
    summary: '高频词汇与长难句。',
    r2Url: 'https://files.luoyangcampus.cn/uploads/cet.docx',
    sourceType: 'curated',
    publishedAt: '2026-12-13'
  },
  {
    id: 'res-c-01',
    title: 'C语言指针与结构体期末真题精讲',
    discipline: '计算机与软件',
    course: 'C语言程序设计',
    aliases: ['C语言', '程序设计基础'],
    examRelevant: true,
    materialType: '历年真题',
    fileType: 'pdf',
    fileSizeBytes: 1800000,
    year: '2026',
    summary: '指针与链表高频题型。',
    r2Url: 'https://files.luoyangcampus.cn/uploads/c_lang.pdf',
    contributor: 'LIKE',
    sourceType: 'ugc',
    publishedAt: '2026-12-19'
  }
]

test('normalizeCourseName 清洗括号、学期、罗马数字与分册后缀且不误伤学科前缀', () => {
  assert.equal(normalizeCourseName('高等数学A(一)'), '高等数学')
  assert.equal(normalizeCourseName('高等数学（下）2025-2026-2'), '高等数学')
  assert.equal(normalizeCourseName('大学英语 Ⅲ (双语)'), '大学英语')
  assert.equal(normalizeCourseName('工程制图II【重修】'), '工程制图')
  assert.equal(normalizeCourseName('大学物理B2'), '大学物理')
  assert.equal(normalizeCourseName('C语言程序设计(一)'), 'c语言程序设计')
  assert.equal(normalizeCourseName('Python程序设计'), 'python程序设计')
})

test('resolveCourseFamily 正确归类高频课程且不产生跨学科误归类', () => {
  assert.equal(resolveCourseFamily(normalizeCourseName('高数上')), 'calculus')
  assert.equal(resolveCourseFamily(normalizeCourseName('高等数学A(一)')), 'calculus')
  assert.equal(resolveCourseFamily(normalizeCourseName('画法几何及工程制图(二)')), 'engineering-drawing')
  assert.notEqual(
    resolveCourseFamily(normalizeCourseName('大学物理A(一)')),
    resolveCourseFamily(normalizeCourseName('大学英语(三)'))
  )
})

test('matchResourcesForCourse 精准匹配 courseCode/别名且不误匹配大学物理到大学英语', () => {
  const byCode = matchResourcesForCourse({ courseName: '微积分基础实验', courseCode: 'MATH101' }, SAMPLE_RESOURCES)
  assert.equal(byCode[0]?.resource.id, 'res-math-01')
  assert.equal(byCode[0]?.reason, '课程代码匹配')

  const byAlias = matchResourcesForCourse({ courseName: '画法几何及工程制图(一)' }, SAMPLE_RESOURCES)
  assert.equal(byAlias[0]?.resource.id, 'res-mech-01')

  const byC = matchResourcesForCourse({ courseName: '程序设计基础(C语言)' }, SAMPLE_RESOURCES)
  assert.equal(byC[0]?.resource.id, 'res-c-01')

  const physics = matchResourcesForCourse({ courseName: '大学物理A(一)' }, SAMPLE_RESOURCES)
  assert.equal(physics.length, 0)
})

test('buildExamResourceRecommendations 按考期由近到远排序、融合学习通、支持无资料兜底及手动纠偏', () => {
  const nowMs = new Date(2026, 11, 21, 10, 0, 0).getTime() // 2026-12-21

  const exams: Exam[] = [
    {
      batch: '期末',
      code: 'PHY101',
      name: '大学物理A(一)',
      type: '闭卷',
      date: '2026-12-30',
      time: '08:30-10:30',
      room: '公教2-301',
      seat: '12',
      status: '正常',
      note: ''
    },
    {
      batch: '期末',
      code: 'ME101',
      name: '工程制图A(一)',
      type: '闭卷',
      date: '2026-12-24',
      time: '14:30-16:30',
      room: '公教1-205',
      seat: '08',
      status: '正常',
      note: ''
    },
    {
      batch: '期中',
      code: 'OLD01',
      name: '已考完的历史课程',
      type: '闭卷',
      date: '2026-12-10',
      time: '09:00-11:00',
      room: '公教3-101',
      seat: '01',
      status: '正常',
      note: ''
    }
  ]

  const chaoxingCourses: ChaoxingCourse[] = [
    {
      courseId: 'cx-101',
      clazzId: 'clz-1',
      cpi: '1',
      courseName: '工程制图（机械类）',
      teacherName: '李老师'
    }
  ]

  const chaoxingExams: ChaoxingExam[] = [
    {
      title: 'C语言期末机考',
      course: 'C语言程序设计(2026秋)',
      courseId: 'cx-202',
      classId: 'clz-2',
      examId: 'ex-2',
      status: '待考',
      timeLeft: '剩余 48 小时',
      finished: false,
      expired: false,
      url: 'https://mooc1.chaoxing.com/exam/test'
    }
  ]

  const recs = buildExamResourceRecommendations({
    exams,
    chaoxingExams,
    chaoxingCourses,
    resources: SAMPLE_RESOURCES,
    nowMs
  })

  // 已过期的 2026-12-10 被自动过滤，仅保留 2 门教务考试 + 1 门学习通考试
  assert.equal(recs.length, 3)

  // 1) 最近开考：2026-12-24 工程制图（3 天后），双源命中教务 + 学习通
  assert.equal(recs[0].courseName, '工程制图A(一)')
  assert.equal(recs[0].daysLeft, 3)
  assert.equal(recs[0].source, 'eams+chaoxing')
  assert.equal(recs[0].chaoxingCourse?.courseId, 'cx-101')
  assert.equal(recs[0].matches[0]?.resource.id, 'res-mech-01')

  // 2) 2026-12-30 大学物理（9 天后），资料库无匹配，保留兜底卡片反哺投稿
  assert.equal(recs[1].courseName, '大学物理A(一)')
  assert.equal(recs[1].daysLeft, 9)
  assert.equal(recs[1].matches.length, 0)

  // 3) 学习通考试 C语言，精准命中 res-c-01
  assert.equal(recs[2].source, 'chaoxing-exam')
  assert.equal(recs[2].matches[0]?.resource.id, 'res-c-01')

  // 测试手动绑定与隐藏（P1 纠偏）
  const withOverrides = buildExamResourceRecommendations({
    exams,
    chaoxingExams,
    chaoxingCourses,
    resources: SAMPLE_RESOURCES,
    dismissedKeys: [recs[0].key],
    manualBindings: { [recs[1].key]: ['res-math-01'] },
    nowMs
  })
  assert.equal(withOverrides.some((g) => g.key === recs[0].key), false)
  const phy = withOverrides.find((g) => g.key === recs[1].key)
  assert.equal(phy?.hasManualBinding, true)
  assert.equal(phy?.matches[0]?.resource.id, 'res-math-01')
  assert.equal(phy?.matches[0]?.reason, '手动绑定')
})

test('calcCalendarDaysLeft 按自然日计算距考天数', () => {
  const now = new Date(2026, 11, 21, 22, 30, 0).getTime()
  const tomorrowMorning = new Date(2026, 11, 22, 8, 30, 0).getTime()
  assert.equal(calcCalendarDaysLeft(tomorrowMorning, now), 1)
})
