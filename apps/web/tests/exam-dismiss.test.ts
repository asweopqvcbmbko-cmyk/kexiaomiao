import assert from 'node:assert/strict'
import test from 'node:test'
import {
  clearDismissedExams, dismissAllFinishedExams, dismissFinishedExam, examDismissKey, isExamFinished, parseExamEndMs,
  partitionExams, readDismissedExamKeys, restoreDismissedExam, writeDismissedExamKeys
} from '../src/lib/exam-dismiss.ts'
import type { Exam } from '../src/types.ts'

const exam: Exam = { code: 'EX-7132', name: '材料力学', batch: '补考', type: '', date: '2026/12/08', time: '09:00-11:00',
  room: '教学楼 713', seat: '37', status: '', note: '' }
const at = (hour: number, minute = 0) => new Date(2026, 11, 8, hour, minute).getTime()

test('uses local end time, with conservative fallback for a single time or date only', () => {
  for (const time of ['09:00-11:00', '09:00—11:00', '09:00至11:00', '09:00~11:00', '９：００～１１：００', '09:00']) {
    assert.equal(parseExamEndMs({ ...exam, time }), at(11))
  }
  assert.equal(isExamFinished(exam, at(10, 59)), false)
  assert.equal(isExamFinished(exam, at(11)), true)
  assert.equal(parseExamEndMs({ ...exam, time: '' }), new Date(2026, 11, 8, 23, 59, 59, 999).getTime())
  assert.equal(parseExamEndMs({ ...exam, time: '15:00-09:00' }), null)
  assert.equal(parseExamEndMs({ ...exam, time: '待定' }), null)
  assert.equal(parseExamEndMs({ ...exam, date: '2026-02-30' }), null)
  assert.equal(isExamFinished({ ...exam, date: '' }, at(23)), false)
})

test('hash only, no future/unknown hiding, selective restore and account cleanup', () => {
  const data = new Map<string, string>()
  let writes = 0
  const store = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); writes += 1 },
    removeItem: (key: string) => { data.delete(key) }
  }
  const key = examDismissKey(exam)
  assert.match(key, /^ex_[0-9a-f]{16}$/)
  assert.equal(examDismissKey({ ...exam, date: '2026-12-08', time: '09:00 至 11:00', room: '新的地点' }), key)
  for (const value of [exam.name, exam.code, exam.date, exam.room, exam.batch]) assert.ok(!key.includes(value))
  assert.equal(examDismissKey({ ...exam, seat: '99' } as Exam), key)
  assert.deepEqual(dismissFinishedExam(exam, [], at(10), store), [])
  assert.equal(writes, 0)
  const future = { ...exam, date: '2026-12-09' }
  const unknown = { ...exam, date: '' }
  const another = { ...exam, code: '另一门', name: '另一门' }
  const keys = dismissAllFinishedExams([exam, future, unknown, another], ['plain text'], at(11), store)
  assert.deepEqual(keys, [key, examDismissKey(another)])
  assert.deepEqual(readDismissedExamKeys(store), keys)
  assert.deepEqual([...data.keys()], ['haust:exam:dismissed:v1'])
  assert.equal(data.values().next().value, JSON.stringify(keys))
  const result = partitionExams([future, another, exam, unknown], [key, examDismissKey(future), examDismissKey(unknown)], at(11))
  assert.deepEqual(result.visible, [future, another, unknown])
  assert.deepEqual(result.upcoming, [future, unknown])
  assert.deepEqual(result.finishedVisible, [another])
  assert.deepEqual(result.dismissedFinished, [exam])
  assert.deepEqual(restoreDismissedExam(key, keys, store), [examDismissKey(another)])
  assert.deepEqual(clearDismissedExams(store), [])
  assert.deepEqual(readDismissedExamKeys(store), [])
  assert.equal(writeDismissedExamKeys(Array.from({ length: 210 }, (_, i) => 'ex_' + i.toString(16).padStart(16, '0')), store).length, 200)
})
