import test from 'node:test'
import assert from 'node:assert/strict'
import {
  EMPTY_SCHEDULE_EDITS,
  applyScheduleEdits,
  type ScheduleEditsState
} from '../src/lib/schedule-edits.ts'
import type { CourseTable } from '../src/types.ts'

const sampleTable: CourseTable = {
  fetchedAt: '2026-12-21T00:00:00Z',
  term: '2026-2027-1',
  courses: [
    {
      no: 'C001',
      code: 'MATH101',
      name: '高等数学',
      teacher: '张老师',
      credits: '4',
      hours: '64',
      weeks: '1-16',
      attendees: '60',
      category: '必修',
      examType: '考试',
      slots: [
        { weekday: 1, periods: [1, 2], weeks: '1-16', room: '公教1-201' },
        { weekday: 3, periods: [3, 4], weeks: '1-16', room: '公教1-201' }
      ]
    }
  ],
  labs: [],
  practice: []
}

test('applyScheduleEdits returns rawTable unchanged when edits are empty', () => {
  const out = applyScheduleEdits(sampleTable, EMPTY_SCHEDULE_EDITS)
  assert.equal(out, sampleTable)
})

test('applyScheduleEdits supports custom items even when rawTable is null', () => {
  const edits: ScheduleEditsState = {
    customItems: [
      {
        id: 'c1',
        name: '自习背单词',
        teacher: '个人安排',
        room: '图书馆3F',
        day: 2,
        start: 9,
        end: 10,
        weeks: '1-18'
      }
    ],
    overrides: {},
    hiddenKeys: []
  }
  const out = applyScheduleEdits(null, edits)
  assert.ok(out)
  assert.equal(out.courses.length, 1)
  assert.equal(out.courses[0].no, 'custom:c1')
  assert.deepEqual(out.courses[0].slots[0].periods, [9, 10])
})

test('applyScheduleEdits overrides a single slot and hides another without mutating rawTable', () => {
  const edits: ScheduleEditsState = {
    customItems: [],
    overrides: {
      'C001|1|1': {
        name: '高等数学（调课）',
        teacher: '李老师',
        room: '公教3-105',
        day: 5,
        start: 5,
        end: 6,
        weeks: '1-16'
      }
    },
    hiddenKeys: ['C001|3|3']
  }
  const out = applyScheduleEdits(sampleTable, edits)
  assert.ok(out)
  assert.equal(out.courses.length, 1)
  assert.equal(out.courses[0].name, '高等数学（调课）')
  assert.equal(out.courses[0].slots[0].weekday, 5)
  assert.equal(out.courses[0].slots[0].room, '公教3-105')
  // 原始教务课表保持不变
  assert.equal(sampleTable.courses[0].slots.length, 2)
  assert.equal(sampleTable.courses[0].slots[0].weekday, 1)
})
