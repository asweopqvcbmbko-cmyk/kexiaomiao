import { useAndroidBack } from '../hooks'
﻿import { useEffect, useId, useRef, useState, type TouchEvent } from 'react'
import { Icon } from '../icons'
import { PageHeader, Empty } from '../components/ui'
import { PublicElectiveCard } from '../components/PublicElectiveCard'
import { LiquidSegmented } from '../components/LiquidSegmented'
import { periodTime, bellTableLabel, weekdayName, type ConflictGroup, type ScheduleExtraItem, type Sess } from '../adapters'
import { haptic } from '../haptics'
import type { PublicElectiveAudit, PublicElectiveBucketId } from '../types/electives'
import './schedule-modern.css'

const DAYS = [1, 2, 3, 4, 5, 6, 7]
const WEEKS = Array.from({ length: 20 }, (_, index) => index + 1)
const PERIODS = Array.from({ length: 12 }, (_, index) => index + 1)
const WEEKEND_PREF_KEY = 'haust:schedule_weekends_v1'
const LEGEND = [
  ['math', '数学 / 语言'],
  ['mech', '力学 / 图学'],
  ['elec', '电工 / 编程'],
  ['polit', '思政'],
  ['sport', '体育'],
  ['lab', '实验']
]

type WeekendPref = 'auto' | '7' | '5'

function readWeekendPref(): WeekendPref {
  try {
    const raw = localStorage.getItem(WEEKEND_PREF_KEY)
    if (raw === '7' || raw === '5' || raw === 'auto') return raw
  } catch {}
  return 'auto'
}

function writeWeekendPref(pref: WeekendPref) {
  try {
    localStorage.setItem(WEEKEND_PREF_KEY, pref)
  } catch {}
}

function clockMinutes(time: string) {
  const [hours, minutes] = time.split(':').map(Number)
  return hours * 60 + minutes
}

// App supplies month/day labels for the displayed week, so the drawer can
// locate this week even when first opened from a saved, noncurrent week.
function findCurrentWeek(week: number, mondayLabel: string, now: Date) {
  const match = /^(\d{1,2})\/(\d{1,2})$/.exec(mondayLabel)
  if (!match) return undefined

  const monday = new Date(now)
  monday.setDate(now.getDate() - ((now.getDay() + 6) % 7))
  return WEEKS.find((candidate) => {
    const displayedMonday = new Date(monday)
    displayedMonday.setDate(monday.getDate() + (week - candidate) * 7)
    return displayedMonday.getMonth() + 1 === Number(match[1]) && displayedMonday.getDate() === Number(match[2])
  })
}

export function Schedule(props: {
  week: number
  view: 'day' | 'week'
  day: number
  todayWeekday: number
  isCurrentWeek: boolean
  dateLabel: (day: number) => string
  dateFull: (day: number) => string
  sessions: Sess[]
  extras?: ScheduleExtraItem[]
  conflicts: ConflictGroup[]
  refreshing: boolean
  onRefresh: () => void
  onBack?: () => void
  onWeek: (delta: number) => void
  onSelectWeek?: (targetWeek: number) => void
  onReset: () => void
  onView: (v: 'day' | 'week') => void
  onDay: (d: number) => void
  onCourse: (id: string) => void
  onConflict: () => void
  loggedIn: boolean
  hasTable: boolean
  courseError: string
  onLogin: () => void
  editCount?: number
  onAddCustom?: () => void
  onResetEdits?: () => void
  onOpenCalendarSync?: () => void
  courseAlarmEnabled?: boolean
  onOpenCourseAlarm?: () => void
  publicElectiveAudit?: PublicElectiveAudit | null
  gradesRefreshing?: boolean
  onSyncGrades?: () => void
  onOpenCourseSelection?: (bucket?: PublicElectiveBucketId) => void
}) {
  const { week, view, day, todayWeekday, isCurrentWeek, dateLabel, dateFull, sessions, conflicts, refreshing } = props
  const extras = props.extras || []
  const [now, setNow] = useState(() => new Date())
  const [weeksOpen, setWeeksOpen] = useState(false)
  useAndroidBack(() => {
    if (!weeksOpen) return false
    setWeeksOpen(false)
    return true
  })

  const [weekendPref, setWeekendPref] = useState<WeekendPref>(() => readWeekendPref())
  const [extrasOpen, setExtrasOpen] = useState<boolean | null>(null)
  const [showAllExtras, setShowAllExtras] = useState(false)
  const [dayTransition, setDayTransition] = useState<{ day: number; week: number; dir: 'left' | 'right' }>()
  const drawerId = useId()
  const weekToggle = useRef<HTMLButtonElement>(null)
  const touch = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    const update = () => setNow(new Date())
    const timer = window.setInterval(update, 15_000)
    document.addEventListener('visibilitychange', update)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])

  const currentWeek = isCurrentWeek ? week : weeksOpen ? findCurrentWeek(week, dateLabel(1), now) : undefined
  const hasWeekendSessions = sessions.some((session) => session.day > 5)
  const showWeekends = weekendPref === '7' ? true : weekendPref === '5' ? false : hasWeekendSessions
  const hiddenWeekendAlert = !showWeekends && hasWeekendSessions
  const visibleDays = showWeekends ? DAYS : DAYS.slice(0, 5)
  const hasLabSession = sessions.some((session) => session.kind === 'lab')
  const visibleLegend = hasLabSession ? LEGEND : LEGEND.filter(([category]) => category !== 'lab')
  const unscheduledExtras = extras.filter((item) => !item.scheduled)
  const activeUnscheduled = unscheduledExtras.filter((item) => item.activeInWeek)
  const otherUnscheduled = unscheduledExtras.filter((item) => !item.activeInWeek)
  const activeUnscheduledCount = activeUnscheduled.length
  const visibleExtras = showAllExtras || activeUnscheduledCount === 0 ? [...activeUnscheduled, ...otherUnscheduled] : activeUnscheduled
  const showExtrasBody = extrasOpen ?? activeUnscheduledCount > 0
  const isToday = (d: number) => isCurrentWeek && d === todayWeekday
  const daySessions = sessions.filter((session) => session.day === day).sort((a, b) => a.start - b.start)
  const dayDir = dayTransition?.day === day && dayTransition.week === week ? dayTransition.dir : 'none'
  const conflictDays = [...new Set(conflicts.map((group) => weekdayName(group.day)))].join('、')

  const minutesNow = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60
  const periods = PERIODS.map((number) => {
    const [start, end] = periodTime(number, now)
    return { number, start, from: clockMinutes(start), to: clockMinutes(end) }
  })
  const activePeriod = view === 'week' && isCurrentWeek && visibleDays.includes(todayWeekday)
    ? periods.find(({ from, to }) => minutesNow >= from && minutesNow < to)
    : undefined
  const activeTop = activePeriod
    ? (minutesNow - activePeriod.from) / (activePeriod.to - activePeriod.from) * 100
    : 0
  const rowCount = 12
  const shownPeriods = periods.slice(0, rowCount)

  const timeline = daySessions.map((session) => {
    const [start] = periodTime(session.start, now)
    const [, end] = periodTime(session.end, now)
    return { session, start, end, from: clockMinutes(start), to: clockMinutes(end) }
  })
  const nextSession = isToday(day) ? timeline.find(({ from }) => from > minutesNow) : undefined

  const selectWeek = (target: number) => {
    haptic('light')
    setWeeksOpen(false)
    if (target === week) return
    setDayTransition(undefined)
    if (props.onSelectWeek) props.onSelectWeek(target)
    else props.onWeek(target - week)
  }

  const selectDay = (target: number) => {
    if (target === day || target < 1 || target > 7) return
    haptic('light')
    setDayTransition({ day: target, week, dir: target > day ? 'left' : 'right' })
    props.onDay(target)
  }

  const selectView = (target: 'day' | 'week') => {
    if (target === view) return
    haptic('light')
    setDayTransition(undefined)
    props.onView(target)
  }

  const openCourse = (id: string) => {
    haptic('light')
    props.onCourse(id)
  }

  const onTouchStart = (event: TouchEvent) => {
    const point = event.touches[0]
    touch.current = event.touches.length === 1 ? { x: point.clientX, y: point.clientY } : null
  }
  const onTouchEnd = (event: TouchEvent) => {
    const start = touch.current
    const point = event.changedTouches[0]
    touch.current = null
    if (!start || !point || event.touches.length) return
    const dx = point.clientX - start.x
    const dy = point.clientY - start.y
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return
    selectDay(day + (dx < 0 ? 1 : -1))
  }

  const needsTable = !props.hasTable && !props.loggedIn
  const emptySchedule = (
    <Empty
      title={!props.loggedIn ? '还没登录教务' : !props.hasTable ? '课表还没拉下来' : view === 'day' ? '这一天没有课' : '这一周没有课'}
      sub={
        !props.loggedIn
          ? '登录后这里会显示你的课表。'
          : !props.hasTable
            ? props.courseError || '点右上角刷新重试一次。'
            : '安排点自己的事吧。'
      }
      icon={needsTable ? 'warning' : 'sun'}
    >
      {!props.loggedIn && (
        <button className="softbtn sm-login" onClick={props.onLogin}>
          <Icon name="user" /> 登录教务
        </button>
      )}
    </Empty>
  )

  return (
    <div className="schedule-modern">
      <PageHeader
        title="课表"
        sub={`${dateLabel(1)} – ${dateLabel(7)}${isCurrentWeek ? ' · 本周' : ''}`}
        refreshing={refreshing}
        onRefresh={props.onRefresh}
        onBack={props.onBack}
      />

      <div
        className="sm-controls"
        onKeyDown={(event) => {
          if (event.key === 'Escape' && weeksOpen) {
            event.stopPropagation()
            setWeeksOpen(false)
            weekToggle.current?.focus()
          }
        }}
      >
        <div className="sm-toolbar">
          <div className="sm-stepper">
            <button aria-label="上一周" onClick={() => selectWeek(week - 1)} disabled={week <= 1}>
              <Icon name="left" />
            </button>
            <button
              ref={weekToggle}
              className="sm-week-toggle"
              aria-expanded={weeksOpen}
              aria-controls={drawerId}
              onClick={() => {
                haptic('light')
                setWeeksOpen(!weeksOpen)
              }}
            >
              第 {week} 周 <span className="sm-chevron" aria-hidden="true" />
            </button>
            <button aria-label="下一周" onClick={() => selectWeek(week + 1)} disabled={week >= 20}>
              <Icon name="left" />
            </button>
          </div>
          {!isCurrentWeek && (
            <button
              className="sm-reset"
              onClick={() => {
                haptic('light')
                setWeeksOpen(false)
                setDayTransition(undefined)
                props.onReset()
              }}
            >
              回本周
            </button>
          )}
          <div className="sm-toolbar-end">
            {view === 'week' && (
              <button
                className="sm-weekends"
                aria-label={hiddenWeekendAlert ? '显示周末（本周周末有课）' : '显示周末'}
                aria-pressed={showWeekends}
                onClick={() => {
                  haptic('light')
                  const next: WeekendPref = showWeekends ? '5' : '7'
                  setWeekendPref(next)
                  writeWeekendPref(next)
                }}
              >
                {showWeekends ? '7 天' : '5 天'}
                {hiddenWeekendAlert && <i className="sm-weekends-dot" aria-hidden="true" />}
              </button>
            )}
            <div style={{ minWidth: 92 }}>
              <LiquidSegmented<'day' | 'week'>
                ariaLabel="课表视图"
                size="sm"
                value={view}
                onChange={selectView}
                options={[
                  { value: 'day', label: '日' },
                  { value: 'week', label: '周' }
                ]}
              />
            </div>
          </div>
        </div>

        {(props.onAddCustom || props.onOpenCalendarSync || props.onOpenCourseAlarm || (props.editCount ?? 0) > 0) && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
            {props.onAddCustom ? (
              <button
                type="button"
                className="sm-reset"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                onClick={() => {
                  haptic('light')
                  props.onAddCustom?.()
                }}
              >
                <Icon name="plus" /> 添加日程
              </button>
            ) : null}
            {props.onOpenCalendarSync ? (
              <button
                type="button"
                className="sm-reset"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                onClick={() => {
                  haptic('light')
                  props.onOpenCalendarSync?.()
                }}
              >
                <Icon name="calendar" /> 同步日历 / 导出
              </button>
            ) : null}
            {props.onOpenCourseAlarm ? (
              <button
                type="button"
                className="sm-reset"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  ...(props.courseAlarmEnabled
                    ? { background: 'var(--accent-soft)', color: 'var(--accent)', fontWeight: 700 }
                    : {})
                }}
                onClick={() => {
                  haptic('light')
                  props.onOpenCourseAlarm?.()
                }}
              >
                <Icon name="alarm" /> {props.courseAlarmEnabled ? '课表闹钟 · 开' : '课表闹钟'}
              </button>
            ) : null}
            {(props.editCount ?? 0) > 0 && props.onResetEdits ? (
              <button
                type="button"
                className="sm-reset"
                style={{ marginLeft: 'auto', opacity: 0.85 }}
                onClick={() => {
                  haptic('light')
                  props.onResetEdits?.()
                }}
              >
                已自定义 {props.editCount} 处 · 还原
              </button>
            ) : null}
          </div>
        )}

        <div className="sm-drawer" id={drawerId} data-open={weeksOpen} aria-hidden={!weeksOpen}>
          <div className="sm-drawer-inner">
            <div className="sm-weeks" role="group" aria-label="选择周次">
              {WEEKS.map((target) => (
                <button
                  key={target}
                  tabIndex={weeksOpen ? 0 : -1}
                  aria-pressed={target === week}
                  aria-label={`第 ${target} 周${target === currentWeek ? '，本周' : ''}`}
                  onClick={() => {
                    selectWeek(target)
                    weekToggle.current?.focus()
                  }}
                >
                  <span>{target}</span>
                  {target === currentWeek && <small>本周</small>}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {view === 'day' ? (
        <>
          <div className="sm-dates" role="group" aria-label="选择日期">
            {DAYS.map((d) => {
              const count = sessions.filter((session) => session.day === d).length
              return (
                <button
                  key={d}
                  onClick={() => selectDay(d)}
                  aria-pressed={day === d}
                  aria-current={isToday(d) ? 'date' : undefined}
                  aria-label={`${weekdayName(d)} ${dateFull(d)}，${count} 门课`}
                >
                  <small>{weekdayName(d).slice(1)}</small>
                  <b>{dateLabel(d).split('/').pop()}</b>
                  <span className="sm-date-dots" aria-hidden="true">
                    {Array.from({ length: Math.min(3, count) }, (_, index) => <i key={index} />)}
                  </span>
                </button>
              )
            })}
          </div>

          <div
            className="sm-day-viewport"
            onTouchStart={onTouchStart}
            onTouchEnd={onTouchEnd}
            onTouchCancel={() => { touch.current = null }}
          >
            <div key={`${week}-${day}`} data-dir={dayDir} className="sm-day-content">
              <div className="sm-day-heading">
                <h2>{dateFull(day)} <span>{weekdayName(day)}</span></h2>
                {daySessions.length > 0 && <small>{daySessions.length} 门课程</small>}
              </div>

              {timeline.length ? (
                <div className="sm-timeline">
                  {timeline.map((item, index) => {
                    const { session, start, end, from, to } = item
                    const prev = timeline[index - 1]?.session
                    const sameSlot = prev?.start === session.start && prev.end === session.end
                    const live = isToday(day) && minutesNow >= from && minutesNow < to
                    const ended = isToday(day) && minutesNow >= to
                    const next = item === nextSession
                    return (
                      <div className="sm-timeline-row" key={session.id}>
                        <div className="sm-time">
                          {!sameSlot && <><b>{start}</b><small>{end}</small></>}
                        </div>
                        <button
                          className="sm-day-card"
                          data-cat={session.cat}
                          data-state={live ? 'live' : ended ? 'ended' : undefined}
                          onClick={() => openCourse(session.id)}
                        >
                          <span className="sm-card-top">
                            <span className="sm-period-pill">
                              第 {session.start}{session.end > session.start ? `–${session.end}` : ''} 节
                            </span>
                            {session.kind === 'lab' && <span className="sm-lab-badge">实验</span>}
                            {live && <span className="sm-live-badge"><i />上课中</span>}
                            {next && <span className="sm-next-badge">下一节</span>}
                          </span>
                          <span className="sm-course-title">{session.name}</span>
                          <span className="sm-course-meta">
                            <span><Icon name="pin" />{session.room || '教室待定'}</span>
                            {session.teacher && <span><Icon name="user" />{session.teacher}</span>}
                          </span>
                          {session.conflictIds.length > 0 && (
                            <span className="sm-day-warning">
                              <Icon name="warning" />同时段还有 {session.conflictIds.length} 门课
                            </span>
                          )}
                        </button>
                      </div>
                    )
                  })}
                </div>
              ) : emptySchedule}
            </div>
          </div>
        </>
      ) : (
        <>
          {(needsTable || sessions.length === 0) && emptySchedule}
          {(!needsTable || sessions.length > 0) && (
            <>
              <div
                className="sm-week-grid"
                data-days={visibleDays.length}
                style={{
                  gridTemplateColumns: `34px repeat(${visibleDays.length}, minmax(0, 1fr))`,
                  gridTemplateRows: `42px repeat(${rowCount}, var(--sm-row-height))`
                }}
              >
                <div className="sm-week-head sm-grid-corner" style={{ gridColumn: 1 }}>节次</div>
                {visibleDays.map((d) => (
                  <div
                    key={d}
                    className="sm-week-head"
                    data-last={d === visibleDays[visibleDays.length - 1]}
                    aria-current={isToday(d) ? 'date' : undefined}
                    style={{ gridColumn: d + 1 }}
                  >
                    {weekdayName(d).slice(1)}
                    <b>{dateLabel(d)}</b>
                  </div>
                ))}
                {shownPeriods.map(({ number, start }) => (
                  <div
                    key={number}
                    className="sm-week-period"
                    data-last={number === rowCount}
                    style={{ gridColumn: 1, gridRow: number + 1 }}
                  >
                    <b>{number}</b>
                    <small>{start}</small>
                  </div>
                ))}
                {visibleDays.map((d) => (
                  <div
                    key={d}
                    className="sm-week-lane"
                    data-today={isToday(d)}
                    data-last={d === visibleDays[visibleDays.length - 1]}
                    aria-hidden="true"
                    style={{ gridColumn: d + 1, gridRow: '2 / -1' }}
                  />
                ))}
                {sessions
                  .filter((session) => visibleDays.includes(session.day))
                  .filter((session) => !session.conflictIds.some((id) => id < session.id))
                  .map((session) => (
                    <button
                      key={session.id}
                      className="sm-week-card"
                      data-cat={session.cat}
                      data-single={session.start === session.end}
                      aria-label={`${session.name}，${weekdayName(session.day)}，第 ${session.start}${session.end > session.start ? `–${session.end}` : ''} 节${session.room ? `，${session.room}` : ''}${session.conflictIds.length ? `，另有 ${session.conflictIds.length} 门课冲突` : ''}`}
                      style={{
                        gridColumn: session.day + 1,
                        gridRow: `${session.start + 1} / span ${session.end - session.start + 1}`
                      }}
                      onClick={() => openCourse(session.id)}
                    >
                      {session.kind === 'lab' && <span className="sm-week-lab">实验</span>}
                      <b>{session.name}</b>
                      {session.room && <small>{session.room.replace(/^开元\s*/, '')}</small>}
                      {session.conflictIds.length > 0 && (
                        <span className="sm-week-warning" aria-hidden="true"><Icon name="warning" /></span>
                      )}
                    </button>
                  ))}
                {activePeriod && (
                  <>
                    <div className="sm-now-track" aria-hidden="true" style={{ gridColumn: '2 / -1', gridRow: activePeriod.number + 1 }}>
                      <i style={{ top: `${activeTop}%` }} />
                    </div>
                    <div className="sm-now-track sm-now-today" aria-hidden="true" style={{ gridColumn: todayWeekday + 1, gridRow: activePeriod.number + 1 }}>
                      <i style={{ top: `${activeTop}%` }} />
                    </div>
                  </>
                )}
              </div>
              <div className="sm-legend" aria-label="课程分类">
                {visibleLegend.map(([category, label]) => (
                  <span key={category} data-cat={category}>
                    <i aria-hidden="true" />{label}
                  </span>
                ))}
              </div>
            </>
          )}
        </>
      )}

      {unscheduledExtras.length > 0 && (
        <section className="sm-extras" aria-label="实验与实践安排">
          <button
            className="sm-extras-head"
            aria-expanded={showExtrasBody}
            onClick={() => {
              haptic('light')
              setExtrasOpen(!showExtrasBody)
            }}
          >
            <span className="sm-extras-title">
              <span>{activeUnscheduledCount > 0 ? '本周实践 / 无固定节次实验' : '其他周实践 / 无固定节次实验'}</span>
              <span className="sm-extras-count" data-active={activeUnscheduledCount > 0}>
                {activeUnscheduledCount > 0 ? `本周 ${activeUnscheduledCount} 项` : `共 ${unscheduledExtras.length} 项`}
              </span>
            </span>
            <span
              className="sm-chevron"
              aria-hidden="true"
              style={showExtrasBody ? { transform: 'translateY(3px) rotate(225deg)' } : undefined}
            />
          </button>
          {showExtrasBody && (
            <div className="sm-extras-list">
              {visibleExtras.map((item) => (
                <div className="sm-extra-item" key={item.id}>
                  <div className="sm-extra-top">
                    <span className="sm-extra-tag" data-kind={item.kind}>
                      {item.kind === 'lab' ? '实验' : '实践'}
                    </span>
                    <span className="sm-extra-status" data-this-week={item.activeInWeek}>
                      {item.activeInWeek ? '本周' : item.weeks || '其他周'}
                    </span>
                  </div>
                  <b>{item.title}</b>
                  <div className="sm-extra-meta">
                    {(item.timeText || item.weeks) && <span>{item.timeText || item.weeks}</span>}
                    {item.room && <span>{item.room}</span>}
                    {item.teacher && <span>{item.teacher}</span>}
                    {item.batch && <span>批次：{item.batch}</span>}
                    {item.note && <span>{item.note}</span>}
                  </div>
                </div>
              ))}
              {activeUnscheduledCount > 0 && otherUnscheduled.length > 0 && (
                <button
                  className="softbtn"
                  style={{ width: '100%', minHeight: 36, fontSize: 12 }}
                  onClick={() => {
                    haptic('light')
                    setShowAllExtras((v) => !v)
                  }}
                >
                  {showAllExtras ? '仅看本周' : `展开本学期其他周（+${otherUnscheduled.length} 项）`}
                </button>
              )}
            </div>
          )}
        </section>
      )}

      {conflicts.length > 0 && (
        <button className="conflict sm-conflict" onClick={props.onConflict}>
          <Icon name="warning" />
          <span>
            <b>本周有 {conflicts.length} 组课程冲突</b>
            <small>{conflictDays} · 查看并确认安排</small>
          </span>
          <Icon name="arrow" />
        </button>
      )}

      {props.publicElectiveAudit && (props.loggedIn || props.hasTable) ? (
        <div style={{ marginTop: 14 }}>
          <PublicElectiveCard
            audit={props.publicElectiveAudit}
            mode="expanded"
            title="已修与本学期已选 · 公选课进度"
            onOpenCourseSelection={props.onOpenCourseSelection}
            onSyncGrades={props.onSyncGrades}
            syncingGrades={props.gradesRefreshing}
          />
        </div>
      ) : null}

      <p className="sm-footer">
        {view === 'day' && '左右滑动切换日期 · '}作息：{bellTableLabel(now)}（通用参考，非教务下发）
      </p>
    </div>
  )
}
