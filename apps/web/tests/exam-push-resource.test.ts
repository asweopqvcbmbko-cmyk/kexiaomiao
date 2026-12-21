import test from 'node:test'
import assert from 'node:assert/strict'
import { buildNativePushSchedules, type NativePushPrefs } from '../src/android/lib/native-push.ts'
import type { ResourceItem } from '../src/lib/hekehui.ts'
import type { Exam } from '../src/types.ts'

const BASE_PREFS: NativePushPrefs = {
  enabled: true,
  course: false,
  courseLeadMinutes: 15,
  liveCourse: false,
  liveChipMode: 'countdown',
  autoDnd: false,
  autoMuteMedia: false,
  soundMode: 'vibrate',
  quietLeadMinutes: 0,
  quietDelayRestoreMinutes: 0,
  showLiveActions: true,
  duringClassLive: true,
  breakLive: true,
  bedtime: false,
  bedtimeTime: '23:00',
  exam: true,
  chaoxing: false,
  power: false,
  powerThresholdKwh: 10,
  digest: false,
  digestTime: '07:30',
  noticeDigest: false,
  noticeDigestTime: '08:00'
}

const RESOURCES: ResourceItem[] = [
  {
    id: 'res-mech-01',
    title: '工程制图：截交线与相贯线高清图解讲义',
    discipline: '机械与车辆',
    course: '工程制图',
    courseCode: 'ME101',
    aliases: ['画法几何及工程制图', '工程制图A'],
    examRelevant: true,
    materialType: '期末复习',
    fileType: 'pdf',
    fileSizeBytes: 5050507,
    year: '2026',
    summary: '平面与曲面立体截交线完整图解',
    r2Url: 'https://files.luoyangcampus.cn/uploads/drawing.pdf',
    contributor: '河科汇整理组',
    sourceType: 'official',
    publishedAt: '2026-12-12'
  }
]

test('buildNativePushSchedules 为匹配到河科汇资料的教务考试生成考前 7 天与 3 天本地提醒', () => {
  const nowMs = new Date(2026, 11, 20, 8, 0, 0).getTime() // 2026-12-20 08:00
  const exams: Exam[] = [
    {
      batch: '期末',
      code: 'ME101',
      name: '工程制图A(一)',
      type: '闭卷',
      date: '2026-12-30',
      time: '14:30-16:30',
      room: '公教1-205',
      seat: '08',
      status: '正常',
      note: ''
    },
    {
      batch: '期末',
      code: 'PHY999',
      name: '大学物理A(一)',
      type: '闭卷',
      date: '2026-12-30',
      time: '08:30-10:30',
      room: '公教2-101',
      seat: '03',
      status: '正常',
      note: ''
    }
  ]

  const items = buildNativePushSchedules(
    {
      table: null,
      currentWeek: 16,
      exams,
      chaoxingDash: null,
      hekehuiResources: RESOURCES
    },
    BASE_PREFS,
    nowMs
  )

  const studyItems = items.filter((it) => it.title.startsWith('考前复习资料'))
  // 工程制图匹配到资料 -> 产生 7 天前（12-23 09:00）和 3 天前（12-27 09:00）共 2 条提醒
  // 大学物理无匹配资料 -> 不发空资料提醒
  assert.equal(studyItems.length, 2)
  assert.ok(studyItems.every((it) => it.route === 'resources' && it.channel === 'haust_exam'))
  assert.ok(studyItems.some((it) => it.body.includes('还有 7 天') && it.body.includes('截交线与相贯线')))
  assert.ok(studyItems.some((it) => it.body.includes('还有 3 天')))
})
