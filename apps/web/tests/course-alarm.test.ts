import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  DEFAULT_COURSE_ALARM_PREFS,
  buildCourseAlarmSchedules,
  buildNext7DaysAlarmPreview,
  sanitizeCourseAlarmPrefs
} from '../src/lib/course-alarm.ts'
import type { CourseTable, Exam } from '../src/types.ts'

const SAMPLE_TABLE: CourseTable = {
  fetchedAt: '2026-12-27T08:00:00Z',
  term: '2026-2027学年1学期',
  courses: [
    {
      no: '01',
      code: 'MATH101',
      name: '高等数学（上）',
      teacher: '张老师',
      credits: '5.0',
      hours: '80',
      weeks: '1-16',
      attendees: '120',
      category: '公共基础',
      examType: '考试',
      slots: [
        // 周一 1-2 节（08:00 早八）
        { weeks: '1-16', weekday: 1, periods: [1, 2], room: '开元公教2-201' },
        // 周一 5-6 节（14:00 下午）
        { weeks: '1-16', weekday: 1, periods: [5, 6], room: '开元公教2-201' },
        // 周三 3-4 节（10:00 早十，仅单周）
        { weeks: '1-15(单)', weekday: 3, periods: [3, 4], room: '博园1-305' }
      ]
    },
    {
      no: '02',
      code: 'CS204',
      name: '数据结构实验',
      teacher: '李老师',
      credits: '2.0',
      hours: '32',
      weeks: '1-16',
      attendees: '60',
      category: '实验',
      examType: '考查',
      slots: [
        // 周二 5-6 节（仅下午课）
        { weeks: '1-16', weekday: 2, periods: [5, 6], room: '工科楼B-412' },
        // 周六 1-2 节（周末课）
        { weeks: '1-16', weekday: 6, periods: [1, 2], room: '博园2-101' }
      ]
    }
  ],
  labs: [],
  practice: []
}

test('course alarm schedules earliest daily class with early/normal lead times and respects odd/even weeks', () => {
  // 2026-12-27 是周日（第 12 周），次日周一是第 13 周（单周）
  const nowMs = new Date(2026, 11, 27, 20, 0, 0, 0).getTime()
  const prefs = sanitizeCourseAlarmPrefs({
    ...DEFAULT_COURSE_ALARM_PREFS,
    enabled: true,
    mode: 'first-class',
    earlyLeadMinutes: 40,
    normalLeadMinutes: 25,
    snoozeMinutes: 10
  })

  const list = buildCourseAlarmSchedules({
    table: SAMPLE_TABLE,
    currentWeek: 12,
    exams: [],
    prefs,
    nowMs,
    daysAhead: 14
  })

  // 周一（12/28，第13周）：08:00 早八提前 40 分钟 -> 07:20，仅响首节不响下午
  const mon = list.filter((e) => e.dayKey === '2026-12-28')
  assert.equal(mon.length, 1)
  assert.equal(mon[0].alarmClock, '07:20')
  assert.equal(mon[0].courseName, '高等数学（上）')
  assert.equal(mon[0].snoozeMinutes, 10)

  // 周二（12/29）：仅下午 14:00 课，非早八提前 25 分钟 -> 13:35
  const tue = list.filter((e) => e.dayKey === '2026-12-29')
  assert.equal(tue.length, 1)
  assert.equal(tue[0].alarmClock, '13:35')

  // 第 13 周周三（12/30，单周）：有 10:00 课 -> 09:35
  const wed13 = list.filter((e) => e.dayKey === '2026-12-30')
  assert.equal(wed13.length, 1)
  assert.equal(wed13[0].alarmClock, '09:35')

  // 第 14 周周三（2027-01-06，双周）：单周课不排 -> 当天自动无闹钟！
  const wed14 = list.filter((e) => e.dayKey === '2027-01-06')
  assert.equal(wed14.length, 0)

  // 周四（12/31）无课 -> 自动无闹钟
  const thu = list.filter((e) => e.dayKey === '2026-12-31')
  assert.equal(thu.length, 0)
})

test('morning-only mode skips afternoon-only days, skipWeekends skips Sat classes, and exams still wake user up', () => {
  const nowMs = new Date(2026, 11, 27, 20, 0, 0, 0).getTime()
  const exams: Exam[] = [
    {
      batch: '期末',
      code: 'EX1',
      name: '工程力学（二）',
      type: '闭卷',
      date: '2027-01-02', // 周六
      time: '09:00-11:00',
      room: '博园2-304',
      seat: '28',
      status: '正常',
      note: ''
    }
  ]
  const prefs = sanitizeCourseAlarmPrefs({
    ...DEFAULT_COURSE_ALARM_PREFS,
    enabled: true,
    mode: 'morning-only',
    earlyLeadMinutes: 45,
    normalLeadMinutes: 20,
    includeExams: true,
    skipWeekends: true
  })

  const list = buildCourseAlarmSchedules({
    table: SAMPLE_TABLE,
    currentWeek: 12,
    exams,
    prefs,
    nowMs,
    daysAhead: 8
  })

  // 周二只有下午课 -> morning-only 自动跳过
  assert.equal(list.some((e) => e.dayKey === '2026-12-29'), false)
  // 周六虽然 skipWeekends=true，但 1月2日有期末考试 -> 仍按考试提前 45 分钟在 08:15 叫醒！
  const satExam = list.find((e) => e.dayKey === '2027-01-02')
  assert.ok(satExam)
  assert.equal(satExam.isExam, true)
  assert.equal(satExam.alarmClock, '08:15')
  assert.ok(satExam.body.includes('博园2-304') && satExam.body.includes('28座'))
})

test('next 7 days preview lists both active alarm days and rest days, and Android native ring engine is wired securely', () => {
  const nowMs = new Date(2026, 11, 27, 20, 0, 0, 0).getTime()
  const preview = buildNext7DaysAlarmPreview({
    table: SAMPLE_TABLE,
    currentWeek: 12,
    exams: [],
    prefs: { ...DEFAULT_COURSE_ALARM_PREFS, enabled: false },
    nowMs
  })
  assert.equal(preview.length, 7)
  assert.equal(preview[1].isTomorrow, true)
  assert.equal(preview[1].alarm?.alarmClock, '07:20')
  // 周四无课休眠
  const thuPreview = preview.find((d) => d.dayKey === '2026-12-31')
  assert.ok(thuPreview && thuPreview.alarm === null)

  // 原生 Android 安全与真响铃接线守卫
  const manifest = readFileSync(new URL('../../../mobile/android/app/src/main/AndroidManifest.xml', import.meta.url), 'utf8')
  const serviceJava = readFileSync(new URL('../../../mobile/android/app/src/main/java/cn/edu/haust/campusassistant/CourseAlarmService.java', import.meta.url), 'utf8')
  const activityJava = readFileSync(new URL('../../../mobile/android/app/src/main/java/cn/edu/haust/campusassistant/CourseAlarmActivity.java', import.meta.url), 'utf8')
  const receiverJava = readFileSync(new URL('../../../mobile/android/app/src/main/java/cn/edu/haust/campusassistant/NativePushReceiver.java', import.meta.url), 'utf8')
  assert.ok(manifest.includes('android:name=".CourseAlarmActivity"') && manifest.includes('android:name=".CourseAlarmService"'))
  assert.ok(serviceJava.includes('AudioAttributes.USAGE_ALARM'), 'Alarm service must play on independent USAGE_ALARM stream')
  assert.ok(serviceJava.includes('RingtoneManager.TYPE_ALARM'), 'Alarm service must use system alarm ringtone')
  assert.ok(activityJava.includes('setShowWhenLocked(true)') && activityJava.includes('setTurnScreenOn(true)'))
  assert.ok(receiverJava.includes('CHANNEL_WAKEUP_ALARM') && receiverJava.includes('CourseAlarmService.startRinging'))
})
