import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  STUDENT_NOTICE_FILTER_KEY,
  isStudentRelevantNotice,
  readStudentNoticeFilter,
  writeStudentNoticeFilter
} from '../src/lib/notice-filter.ts'

test('student notice filter keeps student and public notices while auto-hiding faculty, HR, grant and procurement notices', () => {
  const keep = [
    { title: '关于本学期期末考试日程与考场查询的通知', dept: '教务处' },
    { title: '开元校区图书馆期末延长开放及自习区调整通知', dept: '图书馆' },
    { title: '关于开展2026年春季学生评教暨教师教学质量评价的通知', dept: '教务处' },
    { title: '2026年春季校园招聘双选会暨毕业生就业洽谈会公告', dept: '招生就业处' },
    { title: '关于本科生与导师双选工作的通知', dept: '教务处' },
    { title: '关于清明节放假及调课安排的通知', dept: '校长办公室' },
    { title: '西苑校区中国轴承陈列馆开放预约与北院检修提示', dept: '西苑校区管委会' },
    { title: '关于做好2026年下半年全国大学英语CET四六级考试报名工作的通知', dept: '教务处' },
    { title: '关于开展2026年本科生国家励志奖学金评选工作的通知', dept: '学生工作部' },
    { title: '', dept: '' }
  ]
  for (const notice of keep) {
    assert.equal(isStudentRelevantNotice(notice), true, `should keep: ${notice.title}`)
  }

  const hide = [
    { title: '关于开展2026年度教职工职称评审与岗位聘任工作的通知', dept: '人事处' },
    { title: '开元校区实验室仪器设备公开招标采购公告', dept: '国有资产管理处' },
    { title: '关于组织申报2026年度国家自然科学基金项目的通知', dept: '科技处' },
    { title: '关于举办2026年青年教师教学竞赛的通知', dept: '教师发展中心' },
    { title: '关于开展2026年硕士生导师遴选工作的通知', dept: '研究生院' },
    { title: '2026年公开招聘专任教师与辅导员公告', dept: '人事处' },
    { title: '关于开展教职工年度考核及绩效工资核算的通知', dept: '人事处' },
    { title: '关于2026年实验室维修改造工程竞争性磋商成交公告', dept: '基建处' },
    { title: '关于报送教研室年度教学团队建设计划的通知', dept: '教研室' },
    { title: '关于做好2026年秋季学期期末监考教师培训工作的通知', dept: '教务处' }
  ]
  for (const notice of hide) {
    assert.equal(isStudentRelevantNotice(notice), false, `should hide: ${notice.title}`)
  }
})

test('student notice filter preference defaults to enabled and persists across storage writes', () => {
  const store = new Map<string, string>()
  const prevStorage = globalThis.localStorage
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
      setItem: (key: string, value: string) => {
        store.set(key, String(value))
      }
    }
  })

  try {
    assert.equal(readStudentNoticeFilter(), true)
    assert.equal(writeStudentNoticeFilter(false), false)
    assert.equal(store.get(STUDENT_NOTICE_FILTER_KEY), '0')
    assert.equal(readStudentNoticeFilter(), false)
    assert.equal(writeStudentNoticeFilter(true), true)
    assert.equal(store.get(STUDENT_NOTICE_FILTER_KEY), '1')
    assert.equal(readStudentNoticeFilter(), true)
  } finally {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: prevStorage
    })
  }
})

test('App, NoticesPage and Home wire student notice filter cleanly', () => {
  const appSrc = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
  const subsSrc = readFileSync(new URL('../src/pages/Subs.tsx', import.meta.url), 'utf8')
  const homeSrc = readFileSync(new URL('../src/pages/Home.tsx', import.meta.url), 'utf8')

  assert.ok(appSrc.includes("from './lib/notice-filter'"))
  assert.ok(appSrc.includes('studentOnlyNotices') && appSrc.includes('hiddenFacultyNoticeCount'))
  assert.ok(subsSrc.includes('notice-student-toggle') && subsSrc.includes('仅学生相关'))
  assert.ok(homeSrc.includes('home-notices-filter-foot'))
})
