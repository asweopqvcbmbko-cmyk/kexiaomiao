import test from 'node:test'
import assert from 'node:assert/strict'
import { buildCalendarEvents, buildIcsContent } from '../src/lib/calendar-export.ts'
import type { CourseTable } from '../src/types.ts'

const table: CourseTable = {
  fetchedAt: '2026-12-21T00:00:00Z',
  term: '2026-2027-1',
  courses: [
    {
      no: 'C101',
      code: 'CS101',
      name: '数据结构',
      teacher: '王老师',
      credits: '3',
      hours: '48',
      weeks: '1-2',
      attendees: '50',
      category: '必修',
      examType: '考试',
      slots: [{ weekday: 1, periods: [1, 2], weeks: '1-2', room: '公教2-301' }]
    }
  ],
  labs: [],
  practice: []
}

test('buildCalendarEvents expands courses and exams and buildIcsContent outputs valid RFC 5545', () => {
  const events = buildCalendarEvents({
    table,
    anchor: { monday: '2026-09-07', week: 1 },
    fromWeek: 1,
    toWeek: 2,
    exams: [
      {
        batch: '期末',
        code: 'CS101',
        name: '数据结构',
        type: '闭卷',
        date: '2027-01-10',
        time: '09:00-11:00',
        room: '公教1-101',
        seat: '12',
        status: '正常',
        campus: '开元',
        note: ''
      }
    ],
    reminderMinutes: 15
  })
  assert.equal(events.length, 3)
  assert.equal(events[0].title, '数据结构')
  assert.equal(events[2].title, '【考试】数据结构')

  const ics = buildIcsContent(events)
  assert.match(ics, /^BEGIN:VCALENDAR/)
  assert.match(ics, /SUMMARY:数据结构/)
  assert.match(ics, /SUMMARY:【考试】数据结构/)
  assert.match(ics, /TRIGGER:-PT15M/)
  assert.match(ics, /END:VCALENDAR\r\n$/)
})
