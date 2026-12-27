import { useId, useMemo, useRef, useState } from 'react'
import { Icon } from '../icons'
import { PageHeader, Empty } from '../components/ui'
import { CollegePickerModal } from '../components/CollegePickerModal'
import { daysUntil, noticeDate, noticeKey, openAtLabel, type chargerView } from '../adapters'
import { getCollegeById, getSubscribedCollegeSources, readSubscribedColleges, writeSubscribedColleges } from '../college-notices'
import { haptic } from '../haptics'
import { examDismissKey, isExamFinished, partitionExams } from '../lib/exam-dismiss'
import type { Exam, NoticeItem } from '../types'

/** 子页外壳：与主页面同样的 topbar，多一个返回按钮 */
function SubShell(props: {
  title: string
  sub: string
  eyebrow: string
  refreshing: boolean
  onRefresh: () => void
  onBack: () => void
  children: React.ReactNode
  action?: { icon: string; label: string; onClick: () => void }
  extra?: React.ReactNode
}) {
  return (
    <>
      <PageHeader
        title={props.title}
        sub={props.sub}
        eyebrow={props.eyebrow}
        refreshing={props.refreshing}
        onRefresh={props.onRefresh}
        onBack={props.onBack}
        action={props.action}
        extra={props.extra}
      />
      {props.children}
    </>
  )
}

const CORE_NOTICE_FILTERS = [
  { id: 'jwc', shortName: '教务处' },
  { id: 'school', shortName: '全校' },
  { id: 'news', shortName: '新闻' }
]

function localNoticeDate(now: Date, daysAgo = 0) {
  const date = new Date(now)
  date.setDate(date.getDate() - daysAgo)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

export function NoticesPage(props: {
  studentOnly?: boolean
  hiddenFacultyCount?: number
  onToggleStudentOnly?: () => void
  items: NoticeItem[]
  readIds: string[]
  stale: boolean
  authRequired?: boolean
  refreshing: boolean
  subscribedColleges?: string[]
  onChangeSubscribedColleges?: (ids: string[]) => void
  onRefresh: () => void
  onBack?: () => void
  onOpen: (n: NoticeItem) => void
  onMarkAllRead: () => void
  onLogin?: () => void
}) {
  const [savedColleges, setSavedColleges] = useState(readSubscribedColleges)
  const subscribedColleges = props.subscribedColleges ?? savedColleges
  const collegeSources = getSubscribedCollegeSources(subscribedColleges)
  const [src, setSrc] = useState('all')
  const [query, setQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const searchId = useId()
  const searchInput = useRef<HTMLInputElement>(null)
  const searchTrigger = useRef<HTMLButtonElement>(null)
  const term = query.trim().toLowerCase()

  const readIds = useMemo(() => new Set(props.readIds), [props.readIds])
  const unread = props.items.filter((n) => !readIds.has(noticeKey(n))).length
  const channels = [
    { id: 'all', shortName: '全部' },
    ...(unread > 0 || src === 'unread' ? [{ id: 'unread', shortName: `未读 ${unread}` }] : []),
    ...CORE_NOTICE_FILTERS,
    ...collegeSources
  ]
  const activeSource = channels.some(({ id }) => id === src) ? src : 'all'

  const list = props.items.filter((n) =>
    (activeSource === 'all' || (activeSource === 'unread' ? !readIds.has(noticeKey(n)) : n.source === activeSource)) &&
    (!term || [n.title, n.dept, n.sourceName].some((value) => value?.toLowerCase().includes(term)))
  )
  const filtered = Boolean(term || activeSource !== 'all')
  const now = new Date()
  const today = localNoticeDate(now)
  const yesterday = localNoticeDate(now, 1)
  const weekAgo = localNoticeDate(now, 7)
  const groups: { label: string; items: NoticeItem[] }[] = [
    { label: '今天', items: [] },
    { label: '近 7 天', items: [] },
    { label: '更早', items: [] }
  ]
  for (const n of list) {
    const groupIndex = n.date === today ? 0 : n.date >= weekAgo && n.date < today ? 1 : 2
    groups[groupIndex].items.push(n)
  }
  const visibleGroups = groups.filter((group) => group.items.length > 0)

  function closeSearch() {
    setSearchOpen(false)
    setQuery('')
    searchTrigger.current?.focus()
  }

  function clearFilters() {
    haptic('light')
    setSrc('all')
    setQuery('')
  }

  function saveColleges(ids: string[]) {
    if (props.subscribedColleges === undefined) setSavedColleges(writeSubscribedColleges(ids))
    props.onChangeSubscribedColleges?.(ids)
    if (getCollegeById(src) && !ids.includes(src)) setSrc('all')
    setPickerOpen(false)
  }

  return (
    <div className="notices-page">
      <PageHeader
        title="校园通知"
        sub={unread > 0 ? `${unread} 条未读` : `全部已读 · 共 ${props.items.length} 条`}
        refreshing={props.refreshing}
        onRefresh={props.onRefresh}
        extra={
          <>
            <button
              ref={searchTrigger}
              className="iconbtn"
              type="button"
              aria-label="搜索通知"
              aria-expanded={searchOpen}
              aria-controls={searchOpen ? searchId : undefined}
              onClick={() => searchOpen ? closeSearch() : setSearchOpen(true)}
            >
              <Icon name="search" />
            </button>
            <button
              className={`mark-all-btn notice-college-trigger${subscribedColleges.length === 0 ? ' has-dot' : ''}`}
              type="button"
              aria-haspopup="dialog"
              onClick={() => setPickerOpen(true)}
            >
              {collegeSources.length ? `学院(${collegeSources.length})` : '学院'}
            </button>
          </>
        }
      />
      {searchOpen && (
        <div className="notice-search-bar" id={searchId} role="search" aria-label="搜索通知">
          <div className="notice-search notice-search-with-clear">
            <Icon name="search" />
            <input
              ref={searchInput}
              type="search"
              aria-label="搜索标题或发布部门"
              placeholder="搜索标题或发布部门…"
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            {query && (
              <button className="notice-search-clear" type="button" aria-label="清除搜索" onClick={() => {
                setQuery('')
                searchInput.current?.focus()
              }}>×</button>
            )}
          </div>
          <button className="notice-search-cancel" type="button" onClick={closeSearch}>取消</button>
        </div>
      )}
      {!props.refreshing && props.authRequired ? (
        <div className="demo-banner" role="status" style={{ marginBottom: 14 }}>
          <span className="demo-banner-text">校园网认证已过期，当前显示离线缓存；已缓存正文仍可直接阅读</span>
          {props.onLogin ? (
            <button className="demo-banner-btn" type="button" onClick={props.onLogin}>
              去登录
            </button>
          ) : null}
        </div>
      ) : !props.refreshing && props.stale ? (
        <div className="card" style={{ padding: '12px 16px', marginBottom: 14, fontSize: 12 }}>当前显示的是本地离线缓存，刚才刷新失败。</div>
      ) : null}

      {props.onToggleStudentOnly ? (
        <div className="notice-filter-bar">
          <button
            type="button"
            className={`notice-student-toggle${props.studentOnly ? ' is-on' : ''}`}
            aria-pressed={Boolean(props.studentOnly)}
            onClick={() => {
              haptic('light')
              props.onToggleStudentOnly?.()
            }}
          >
            <Icon name="shield" />
            <span>{props.studentOnly ? '仅学生相关' : '含教工通知'}</span>
            {props.studentOnly && (props.hiddenFacultyCount ?? 0) > 0 ? (
              <em>已屏蔽 {props.hiddenFacultyCount}</em>
            ) : null}
          </button>
          <span className="notice-filter-hint">
            {props.studentOnly ? '自动屏蔽教工/人事/招标采购类通知' : '当前展示全部校内与学院通知'}
          </span>
        </div>
      ) : null}

      <div className="notice-channels" role="group" aria-label="筛选通知">
        {channels.map(({ id, shortName }) => (
          <button
            className="notice-channel"
            type="button"
            key={id}
            aria-pressed={activeSource === id}
            onClick={() => {
              if (activeSource !== id) haptic('light')
              setSrc(id)
            }}
          >
            {getCollegeById(id) && <i className="notice-college-dot" aria-hidden="true" />}
            {shortName}
          </button>
        ))}
      </div>

      {visibleGroups.length ? visibleGroups.map((group, index) => (
        <section className="notice-group" key={group.label}>
          <div className="notice-group-head">
            <h3>{group.label}</h3>
            {index === 0 && unread > 0 && (
              <button className="notice-mark-read" type="button" onClick={props.onMarkAllRead}>全部已读</button>
            )}
          </div>
          <div className="card notice-group-card">
            {group.items.map((n) => {
              const key = noticeKey(n)
              const read = readIds.has(key)
              const college = getCollegeById(n.source)
              const core = CORE_NOTICE_FILTERS.find(({ id }) => id === n.source)
              const sourceName = n.sourceName?.trim() || college?.shortName || core?.shortName || n.source
              const variant = college ? ' src-college' : core ? ` src-${core.id}` : ''
              const shortDate = n.date === today ? '今天' : n.date === yesterday ? '昨天'
                : /^\d{4}-\d{2}-\d{2}$/.test(n.date) ? n.date.slice(5).replace('-', '/') : noticeDate(n)
              return (
                <button className={`notice-item-row${read ? ' is-read' : ''}`} type="button" key={key} onClick={() => props.onOpen(n)}>
                  <span className="notice-item-dot" aria-hidden="true" />
                  <span className="notice-item-copy">
                    <span className="notice-item-title">
                      <span className="notice-read-status">{read ? '已读：' : '未读：'}</span>
                      {n.title}
                    </span>
                    <span className="notice-item-meta">
                      <span className={`notice-source-badge${variant}`}>{sourceName}</span>
                      {shortDate && <span className="notice-item-date">{shortDate}</span>}
                    </span>
                  </span>
                  <Icon name="arrow" className="arrow" />
                </button>
              )
            })}
          </div>
        </section>
      )) : props.refreshing ? (
        <Empty
          title={getCollegeById(activeSource) ? `正在同步${getCollegeById(activeSource)?.shortName}通知…` : '正在同步校园通知…'}
          sub="首次拉取新订阅学院通常需要 1–3 秒，请稍候。"
          icon="bell"
        />
      ) : props.items.length > 0 && filtered ? (
        <Empty title={activeSource === 'unread' && !term ? '没有未读通知' : '没有匹配的通知'} icon="bell">
          <button className="softbtn notice-clear-filters" type="button" onClick={clearFilters}>清除筛选</button>
        </Empty>
      ) : props.studentOnly && (props.hiddenFacultyCount ?? 0) > 0 ? (
        <Empty
          title="当前没有学生相关通知"
          sub={`已自动屏蔽 ${props.hiddenFacultyCount} 条教工/采购通知，可切换查看全部。`}
          icon="bell"
        >
          {props.onToggleStudentOnly ? (
            <button
              className="softbtn notice-clear-filters"
              type="button"
              onClick={() => {
                haptic('light')
                props.onToggleStudentOnly?.()
              }}
            >
              显示含教工通知
            </button>
          ) : null}
        </Empty>
      ) : (
        <Empty title="没有取到通知" sub="检查网络或稍后刷新。" icon="bell" />
      )}
      <p className="footer-note">正文按需拉取并自动离线缓存在本机 · 已读状态本地保存</p>
      {pickerOpen && (
        <CollegePickerModal selected={subscribedColleges} onSave={saveColleges} onClose={() => setPickerOpen(false)} />
      )}
    </div>
  )
}

export function CardPage(props: {
  view: { balance: string | null; at: string; stale: boolean } | null
  refreshing: boolean
  onRefresh: () => void
  onBack: () => void
}) {
  const { view } = props
  const at = view?.at ? new Date(view.at) : null
  const atText = at && !Number.isNaN(at.getTime()) ? `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}` : '—'
  return (
    <SubShell
      title="校园卡"
      sub={view?.balance ? `余额 ¥${view.balance}` : '暂无数据'}
      eyebrow="CAMPUS CARD"
      refreshing={props.refreshing}
      onRefresh={props.onRefresh}
      onBack={props.onBack}
    >
      <div className="card" style={{ padding: 24, textAlign: 'center' }}>
        <small>{view?.balance ? '账户余额' : '还没有读到余额'}</small>
        <div style={{ fontSize: 42, fontWeight: 650, margin: '10px 0', color: 'var(--brand)' }}>
          {view?.balance ? `¥${view.balance}` : '暂无数据'}
        </div>
        <small>{view?.balance ? `上次同步 ${atText}` : '点右上角刷新重试 · 学校卡片服务偶尔返回“-元”'}</small>
      </div>
      <p className="footer-note">数据来自 i 科大首页卡片，只读，不发起任何支付</p>
    </SubShell>
  )
}

export function ExamPage(props: {
  onLocate: (room: string) => void
  exams: Exam[]
  refreshing: boolean
  onRefresh: () => void
  onBack: () => void
  dismissedKeys?: string[]
  onDismissExam?: (exam: Exam) => void
  onDismissAllFinished?: () => void
  onRestoreExam?: (key: string) => void
  onRestoreAllExams?: () => void
}) {
  const [showHidden, setShowHidden] = useState(false)
  const { visible, upcoming, finishedVisible, dismissedFinished } = useMemo(
    () => partitionExams(props.exams, props.dismissedKeys ?? []),
    [props.exams, props.dismissedKeys]
  )
  const subText = props.exams.length
    ? `待考 ${upcoming.length} 场 · 共 ${props.exams.length} 场${dismissedFinished.length ? `（已移除 ${dismissedFinished.length} 场）` : ''}`
    : '暂无数据'

  return (
    <SubShell
      title="考试安排"
      sub={subText}
      eyebrow="EXAMS"
      refreshing={props.refreshing}
      onRefresh={props.onRefresh}
      onBack={props.onBack}
    >
      {finishedVisible.length > 0 && props.onDismissAllFinished ? (
        <div
          className="card"
          style={{
            padding: '10px 14px',
            marginBottom: 12,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10
          }}
        >
          <span style={{ fontSize: 12.5, color: 'var(--ik-slate)' }}>
            有 <b style={{ color: 'var(--ik-ink)' }}>{finishedVisible.length}</b> 场考试已结束
          </span>
          <button
            type="button"
            className="demo-banner-btn"
            style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
            onClick={() => {
              haptic('light')
              props.onDismissAllFinished?.()
            }}
          >
            一键移除已考完
          </button>
        </div>
      ) : null}

      {visible.length ? (
        <div className="card">
          {visible.map((e, i) => {
            const finished = isExamFinished(e)
            const days = daysUntil(e)
            return (
              <div className="taskrow" key={`${examDismissKey(e)}-${i}`} style={{ alignItems: 'flex-start' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b style={{ fontSize: 14, opacity: finished ? 0.72 : 1 }}>{e.name}</b>
                  <small style={{ display: 'block', marginTop: 4 }}>
                    {openAtLabel(e)} {e.time} · {e.room}
                    {e.seat ? ` · 座位 ${e.seat}` : ''}
                    {e.room?.trim() && !/待定|未安排|线上|待通知|^[-—]+$/.test(e.room) &&
                      <button className="demo-banner-btn" onClick={() => props.onLocate(e.room)}>定位考场</button>}
                  </small>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6, flexShrink: 0 }}>
                  <span className="due" style={{ color: finished ? 'var(--muted)' : days != null && days <= 14 ? 'var(--danger)' : 'var(--muted)' }}>
                    {finished ? '已结束' : days == null ? '—' : days <= 0 ? '今天' : `${days} 天`}
                  </span>
                  {finished && props.onDismissExam ? (
                    <button
                      type="button"
                      aria-label={`移除已考完考试 ${e.name}`}
                      onClick={() => {
                        haptic('light')
                        props.onDismissExam?.(e)
                      }}
                      style={{
                        padding: '2px 9px',
                        borderRadius: 999,
                        fontSize: 11,
                        fontWeight: 650,
                        color: 'var(--ik-slate)',
                        background: 'var(--ik-chip)'
                      }}
                    >
                      移除
                    </button>
                  ) : null}
                </div>
              </div>
            )
          })}
        </div>
      ) : dismissedFinished.length > 0 ? (
        <Empty title="已结束的考试已全部移除" sub="需要核对时可在下方随时恢复显示。" icon="check" />
      ) : (
        <Empty title="教务还没发布考试安排" sub="发布后这里会自动出现。" icon="cap" />
      )}

      {dismissedFinished.length > 0 ? (
        <div className="card" style={{ marginTop: 12, overflow: 'hidden' }}>
          <div
            style={{
              padding: '10px 14px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10
            }}
          >
            <button
              type="button"
              aria-expanded={showHidden}
              onClick={() => {
                haptic('light')
                setShowHidden((v) => !v)
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12.5,
                fontWeight: 650,
                color: 'var(--ik-slate)'
              }}
            >
              <span>已移除 {dismissedFinished.length} 场已考完考试</span>
              <span style={{ fontSize: 11, color: 'var(--ik-grey)' }}>
                {showHidden ? '收起' : '展开'}
              </span>
            </button>
            {props.onRestoreAllExams ? (
              <button
                type="button"
                className="demo-banner-btn"
                style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
                onClick={() => {
                  haptic('light')
                  props.onRestoreAllExams?.()
                }}
              >
                全部恢复
              </button>
            ) : null}
          </div>
          {showHidden ? (
            <div style={{ borderTop: '1px solid var(--line)' }}>
              {dismissedFinished.map((e, i) => {
                const key = examDismissKey(e)
                return (
                  <div className="taskrow" key={`hidden-${key}-${i}`} style={{ alignItems: 'center', opacity: 0.78 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <b style={{ fontSize: 13.5 }}>{e.name}</b>
                      <small style={{ display: 'block', marginTop: 2 }}>
                        {openAtLabel(e)} {e.time}
                      </small>
                    </div>
                    {props.onRestoreExam ? (
                      <button
                        type="button"
                        onClick={() => {
                          haptic('light')
                          props.onRestoreExam?.(key)
                        }}
                        style={{
                          padding: '3px 10px',
                          borderRadius: 999,
                          fontSize: 11.5,
                          fontWeight: 650,
                          color: 'var(--ik-iris)',
                          background: 'var(--ik-iris-tint)',
                          flexShrink: 0
                        }}
                      >
                        恢复
                      </button>
                    ) : null}
                  </div>
                )
              })}
            </div>
          ) : null}
        </div>
      ) : null}

      <p className="footer-note">数据来自教务系统考试安排 · 仅对已结束考试支持本地移除（不上传云端）</p>
    </SubShell>
  )
}
