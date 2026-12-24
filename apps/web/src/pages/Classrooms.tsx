import { useAndroidBack } from '../hooks'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { data } from '../api'
import { Icon } from '../icons'
import { haptic } from '../haptics'
import { Empty, PageHeader } from '../components/ui'
import { LiquidSegmented } from '../components/LiquidSegmented'
import {
  CLASSROOM_SLOTS,
  compactClassroomName,
  describeFreeRun,
  extractClassroomFloor,
  findWeekForDate,
  formatLocalDate,
  getDefaultSlotIndex,
  matchBuildingOption,
  readCachedClassroomDay,
  readCachedClassroomMeta
} from '../android/lib/classrooms'
import { matchRoomToCampusBuilding } from '../campus-map'
import type { ClassroomMeta, ClassroomQueryResult, ClassroomSlotItem } from '../types'
import './classrooms.css'

const WEEKDAY_CN = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日']

function buildDateChoices(): { date: string; label: string; weekdayLabel: string }[] {
  const now = new Date()
  const names = ['今天', '明天', '后天']
  return names.map((label, offset) => {
    const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset)
    const wd = dt.getDay() === 0 ? 7 : dt.getDay()
    return {
      date: formatLocalDate(dt),
      label,
      weekdayLabel: WEEKDAY_CN[wd]
    }
  })
}

export function ClassroomsPage({
  initialBuilding,
  initialCampus,
  loggedIn,
  onBack,
  onLogin,
  onLocateBuilding
}: {
  initialBuilding?: string
  initialCampus?: string
  loggedIn: boolean
  onBack: () => void
  onLogin: () => void
  onLocateBuilding?: (roomOrBuilding: string) => void
}) {
  const dateChoices = useMemo(() => buildDateChoices(), [])
  const [date, setDate] = useState(dateChoices[0].date)
  const [selectedSlots, setSelectedSlots] = useState<number[]>(() => [getDefaultSlotIndex()])
  const [onlyLongFree, setOnlyLongFree] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  useAndroidBack(() => {
    if (!pickerOpen) return false
    setPickerOpen(false)
    return true
  })


  // SWR 秒开：优先同步读本地缓存
  const cachedInitMeta = useMemo(() => readCachedClassroomMeta(initialCampus), [initialCampus])
  const initialSelectedBuilding = useMemo(() => {
    if (!cachedInitMeta?.buildings?.length) return ''
    if (initialBuilding) {
      return matchBuildingOption(cachedInitMeta.buildings, initialBuilding) || cachedInitMeta.buildings[0]
    }
    return cachedInitMeta.buildings[0]
  }, [cachedInitMeta, initialBuilding])

  const [meta, setMeta] = useState<ClassroomMeta | null>(cachedInitMeta)
  const [campus, setCampus] = useState(cachedInitMeta?.campus || '')
  const [building, setBuilding] = useState(initialSelectedBuilding)
  const [loadingMeta, setLoadingMeta] = useState(!cachedInitMeta)
  const [metaError, setMetaError] = useState('')
  const [authRequired, setAuthRequired] = useState(false)

  const [dayResult, setDayResult] = useState<ClassroomQueryResult | null>(() =>
    cachedInitMeta?.campus && initialSelectedBuilding
      ? readCachedClassroomDay(cachedInitMeta.campus, initialSelectedBuilding, dateChoices[0].date)
      : null
  )
  const [loadingRooms, setLoadingRooms] = useState(false)
  const [roomError, setRoomError] = useState('')

  const initialAppliedRef = useRef(Boolean(initialBuilding && initialSelectedBuilding))
  const reqIdRef = useRef(0)

  const loadMeta = useCallback(async (targetCampus?: string) => {
    const cached = readCachedClassroomMeta(targetCampus)
    if (cached) {
      setMeta(cached)
      setCampus(cached.campus)
      setBuilding((prev) => {
        if (!initialAppliedRef.current && initialBuilding) {
          const matched = matchBuildingOption(cached.buildings, initialBuilding)
          initialAppliedRef.current = true
          if (matched) return matched
        }
        return prev && cached.buildings.includes(prev) ? prev : (cached.buildings[0] || '')
      })
      setLoadingMeta(false)
    } else {
      setLoadingMeta(true)
    }
    setMetaError('')
    setAuthRequired(false)
    const res = await data.classroomMeta(targetCampus)
    if (!res) {
      if (!cached) setMetaError('当前客户端暂未接入空闲教室服务')
      setLoadingMeta(false)
      return
    }
    if (res.authRequired) {
      setAuthRequired(true)
      setMetaError(res.error || '请先登录教务账号后再查询空闲教室')
      setLoadingMeta(false)
      return
    }
    if (res.error || !res.campuses.length) {
      if (!cached) setMetaError(res.error || '未能获取到校区与教学楼信息，请稍后重试')
      setLoadingMeta(false)
      return
    }
    setMeta(res)
    setCampus(res.campus)
    setBuilding((prev) => {
      if (!initialAppliedRef.current && initialBuilding) {
        const matched = matchBuildingOption(res.buildings, initialBuilding)
        initialAppliedRef.current = true
        if (matched) return matched
      }
      return prev && res.buildings.includes(prev) ? prev : (res.buildings[0] || '')
    })
    setLoadingMeta(false)
  }, [initialBuilding])

  useEffect(() => {
    void loadMeta(initialCampus)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const weekInfo = useMemo(() => {
    if (!meta?.weeks?.length) return null
    return findWeekForDate(meta.weeks, date)
  }, [meta, date])

  const loadDay = useCallback(async (force = false) => {
    if (!campus || !building || !weekInfo) return
    const reqId = ++reqIdRef.current
    const cachedDay = !force ? readCachedClassroomDay(campus, building, date) : null
    if (cachedDay) {
      setDayResult(cachedDay)
    }
    setLoadingRooms(true)
    setRoomError('')
    setAuthRequired(false)
    const res = await data.classroomFree({
      campus,
      building,
      date,
      weekOfSemester: weekInfo.weekOfSemester,
      startDateOfWeek: weekInfo.startDay,
      endDateOfWeek: weekInfo.endDay,
      weekday: weekInfo.weekday,
      force
    })
    if (reqId !== reqIdRef.current) return
    if (!res) {
      if (!cachedDay) setRoomError('查询空闲教室失败，请稍后重试')
      setLoadingRooms(false)
      return
    }
    if (res.authRequired) {
      setAuthRequired(true)
      setRoomError(res.error || '认证已过期，请重新登录教务账号')
      setLoadingRooms(false)
      return
    }
    if (res.error) {
      if (!cachedDay) setRoomError(res.error)
      setLoadingRooms(false)
      return
    }
    setDayResult(res)
    setLoadingRooms(false)
  }, [campus, building, date, weekInfo])

  useEffect(() => {
    if (campus && building && weekInfo) {
      void loadDay(false)
    }
  }, [campus, building, date, weekInfo, loadDay])

  const toggleSlot = (idx: number) => {
    haptic('light')
    setSelectedSlots((prev) => {
      if (prev.includes(idx)) {
        return prev.length > 1 ? prev.filter((i) => i !== idx) : prev
      }
      return [...prev, idx].sort((a, b) => a - b)
    })
  }

  const anchorSlot = selectedSlots[0] ?? getDefaultSlotIndex()

  const { floorGroups, busyRooms } = useMemo(() => {
    const all = dayResult?.rooms || []
    const freeList: { room: ClassroomSlotItem; run: ReturnType<typeof describeFreeRun>; floor: ReturnType<typeof extractClassroomFloor> }[] = []
    const otherList: { room: ClassroomSlotItem; otherLabel: string }[] = []

    for (const room of all) {
      const isSelectedFree = selectedSlots.every((idx) => room.freeSlots[idx])
      const run = describeFreeRun(room.freeSlots, anchorSlot)
      if (isSelectedFree && (!onlyLongFree || run.spanCount >= 2)) {
        freeList.push({ room, run, floor: extractClassroomFloor(room.classroom) })
      } else {
        const freeSlotLabels = CLASSROOM_SLOTS.filter((s) => room.freeSlots[s.index]).map((s) => s.shortLabel)
        const otherLabel = freeSlotLabels.length
          ? `${freeSlotLabels.slice(0, 2).join('、')}${freeSlotLabels.length > 2 ? '等' : ''} 节空`
          : '今日有课'
        otherList.push({ room, otherLabel })
      }
    }

    const map = new Map<number, { order: number; label: string; items: { room: ClassroomSlotItem; run: ReturnType<typeof describeFreeRun> }[] }>()
    for (const item of freeList) {
      let grp = map.get(item.floor.order)
      if (!grp) {
        grp = { order: item.floor.order, label: item.floor.label, items: [] }
        map.set(item.floor.order, grp)
      }
      grp.items.push({ room: item.room, run: item.run })
    }
    return {
      floorGroups: Array.from(map.values()).sort((a, b) => a.order - b.order),
      busyRooms: otherList
    }
  }, [dayResult, selectedSlots, anchorSlot, onlyLongFree])

  const totalCount = useMemo(
    () => floorGroups.reduce((acc, g) => acc + g.items.length, 0),
    [floorGroups]
  )

  const busy = loadingMeta || loadingRooms
  const showSkeleton = (loadingMeta || (loadingRooms && !dayResult)) && !metaError && !roomError

  return (
    <div className="cr-page">
      <PageHeader
        title="空闲教室"
        sub={weekInfo ? `第 ${weekInfo.weekOfSemester} 教学周 · ${WEEKDAY_CN[weekInfo.weekday]}` : '自习空教室查询'}
        refreshing={busy}
        onRefresh={() => {
          if (!meta) void loadMeta(campus || undefined)
          else void loadDay(true)
        }}
        onBack={onBack}
      />

      {authRequired || (!loggedIn && metaError) ? (
        <Empty
          title="登录后可查询空闲教室"
          sub={metaError || '空闲教室复用河科大统一身份认证，登录后自动查询各教学楼实时空闲情况。'}
          icon="user"
        >
          <button type="button" className="softbtn" style={{ marginTop: 14 }} onClick={onLogin}>
            去登录教务账号
          </button>
        </Empty>
      ) : metaError ? (
        <Empty title="暂时无法加载空闲教室" sub={metaError} icon="warning">
          <button type="button" className="softbtn" style={{ marginTop: 14 }} onClick={() => void loadMeta(campus || undefined)}>
            重新加载
          </button>
        </Empty>
      ) : (
        <>
          {/* 顶部两行极简控制条 */}
          <section className="cr-toolbar" aria-label="空闲教室筛选">
            <div className="cr-toolbar-top">
              <button
                type="button"
                className="cr-building-trigger"
                onClick={() => {
                  haptic('light')
                  setPickerOpen(true)
                }}
                aria-label="切换校区和教学楼"
              >
                <span className="cr-building-trigger-name">{building || '选择教学楼'}</span>
                {campus ? <span className="cr-building-trigger-campus">{campus.replace(/校区$/, '')}</span> : null}
                <span className="cr-building-caret" aria-hidden="true">▾</span>
              </button>

              <div className="cr-day-seg-wrap">
                <LiquidSegmented
                  ariaLabel="日期选择"
                  size="sm"
                  value={date}
                  onChange={setDate}
                  options={dateChoices.map((d) => ({ value: d.date, label: d.label }))}
                />
              </div>
            </div>

            <div className="cr-slot-bar" role="group" aria-label="节次多选">
              {CLASSROOM_SLOTS.map((slot) => {
                const active = selectedSlots.includes(slot.index)
                return (
                  <button
                    key={slot.index}
                    type="button"
                    className={`cr-slot-pill${active ? ' is-active' : ''}`}
                    onClick={() => toggleSlot(slot.index)}
                  >
                    {slot.shortLabel}
                  </button>
                )
              })}
            </div>
          </section>

          {/* 汇总与连空筛选 */}
          <div className="cr-meta-row">
            <span className="cr-meta-summary">
              {showSkeleton ? (
                '正在加载空闲教室…'
              ) : (
                <>
                  共 <strong>{totalCount}</strong> 间空闲
                  {selectedSlots.length === 1
                    ? ` · ${CLASSROOM_SLOTS[selectedSlots[0]].startTime}–${CLASSROOM_SLOTS[selectedSlots[0]].endTime}`
                    : ` · 已选 ${selectedSlots.length} 大节`}
                  {loadingRooms ? ' · 更新中…' : ''}
                </>
              )}
            </span>
            <button
              type="button"
              className={`cr-long-toggle${onlyLongFree ? ' is-active' : ''}`}
              onClick={() => {
                haptic('light')
                setOnlyLongFree((v) => !v)
              }}
            >
              {onlyLongFree ? '✓ 连空 2 节+' : '连空 2 节+'}
            </button>
          </div>

          {!showSkeleton && !roomError && (floorGroups.length > 0 || busyRooms.length > 0) ? (
            <div className="cr-legend" aria-hidden="true">
              <span>全天 1–10 节状态条：</span>
              <span className="cr-legend-item"><i className="is-free" /> 空闲</span>
              <span className="cr-legend-item"><i /> 占用</span>
              <span className="cr-legend-tip">点教室可定位 3D 地图</span>
            </div>
          ) : null}

          {showSkeleton ? (
            <div className="cr-skeleton-card" aria-busy="true">
              {[0, 1, 2, 3, 4].map((i) => (
                <div key={i} className="cr-skeleton-row">
                  <div style={{ display: 'grid', gap: 7, width: '48%' }}>
                    <div className="cr-skel-line" style={{ width: '62%' }} />
                    <div className="cr-skel-line" style={{ width: '85%', height: 10 }} />
                  </div>
                  <div className="cr-skel-line" style={{ width: '28%', height: 22 }} />
                </div>
              ))}
            </div>
          ) : roomError ? (
            <Empty title="查询失败" sub={roomError} icon="warning">
              <button type="button" className="softbtn" style={{ marginTop: 14 }} onClick={() => void loadDay(true)}>
                重试
              </button>
            </Empty>
          ) : floorGroups.length === 0 && busyRooms.length === 0 ? (
            <Empty
              title="该教学楼今日暂无空闲教室"
              sub="可切换日期或点左上角切换其他教学楼。"
              icon="grid"
            />
          ) : (
            <div className="cr-groups">
              {floorGroups.map((group) => (
                <section key={group.order} className="cr-floor-section" aria-label={group.label}>
                  <div className="cr-floor-head">
                    <span className="cr-floor-title">{group.label}</span>
                    <span className="cr-floor-count">{group.items.length}</span>
                  </div>
                  <div className="cr-group-card">
                    {group.items.map(({ room, run }) => {
                      const displayName = compactClassroomName(room.building, room.classroom) || room.classroom
                      const metaText = [room.roomType, room.seat > 0 ? `${room.seat} 座` : ''].filter(Boolean).join(' · ')
                      const preferredCampus = campus.includes('西苑') ? 'xiyuan' : 'kaiyuan'
                      const mapTarget =
                        matchRoomToCampusBuilding(`${campus} ${room.building}${room.classroom}`, preferredCampus) ||
                        matchRoomToCampusBuilding(`${campus} ${room.building}`, preferredCampus)
                      return (
                        <button
                          key={`${room.building}-${room.classroom}`}
                          type="button"
                          className="cr-room-row"
                          onClick={() => {
                            if (mapTarget && onLocateBuilding) {
                              haptic('light')
                              onLocateBuilding(`${campus} ${room.building} ${room.classroom}`.trim())
                            }
                          }}
                        >
                          <span className="cr-room-left">
                            <span className="cr-room-code">{displayName}</span>
                            {metaText ? <span className="cr-room-sub">{metaText}</span> : null}
                          </span>

                          <span className="cr-room-right">
                            <span className="cr-room-status-col">
                              <span
                                className={`cr-status-pill${run.isAllDay ? ' is-all' : run.spanCount >= 2 ? ' is-long' : ''}`}
                              >
                                {run.shortLabel}
                              </span>
                              <span className="cr-mini-bars" aria-hidden="true">
                                {CLASSROOM_SLOTS.map((slot) => (
                                  <span
                                    key={slot.index}
                                    className={`cr-mini-bar${room.freeSlots[slot.index] ? ' is-free' : ''}${selectedSlots.includes(slot.index) ? ' is-selected' : ''}`}
                                  />
                                ))}
                              </span>
                            </span>
                            {mapTarget && onLocateBuilding ? (
                              <Icon name="arrow" className="cr-row-arrow" />
                            ) : null}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </section>
              ))}

              {busyRooms.length > 0 ? (
                <section className="cr-floor-section" aria-label="所选时段有课的教室">
                  <div className="cr-floor-head">
                    <span className="cr-floor-title">所选时段有课 · 其他时段空闲</span>
                    <span className="cr-floor-count">{busyRooms.length}</span>
                  </div>
                  <div className="cr-group-card">
                    {busyRooms.map(({ room, otherLabel }) => {
                      const displayName = compactClassroomName(room.building, room.classroom) || room.classroom
                      const metaText = [room.roomType, room.seat > 0 ? `${room.seat} 座` : ''].filter(Boolean).join(' · ')
                      const preferredCampus = campus.includes('西苑') ? 'xiyuan' : 'kaiyuan'
                      const mapTarget =
                        matchRoomToCampusBuilding(`${campus} ${room.building}${room.classroom}`, preferredCampus) ||
                        matchRoomToCampusBuilding(`${campus} ${room.building}`, preferredCampus)
                      return (
                        <button
                          key={`busy-${room.building}-${room.classroom}`}
                          type="button"
                          className="cr-room-row is-busy-row"
                          onClick={() => {
                            if (mapTarget && onLocateBuilding) {
                              haptic('light')
                              onLocateBuilding(`${campus} ${room.building} ${room.classroom}`.trim())
                            }
                          }}
                        >
                          <span className="cr-room-left">
                            <span className="cr-room-code">{displayName}</span>
                            {metaText ? <span className="cr-room-sub">{metaText}</span> : null}
                          </span>

                          <span className="cr-room-right">
                            <span className="cr-room-status-col">
                              <span className="cr-status-pill is-busy">{otherLabel}</span>
                              <span className="cr-mini-bars" aria-hidden="true">
                                {CLASSROOM_SLOTS.map((slot) => (
                                  <span
                                    key={slot.index}
                                    className={`cr-mini-bar${room.freeSlots[slot.index] ? ' is-free' : ''}${selectedSlots.includes(slot.index) ? ' is-selected' : ''}`}
                                  />
                                ))}
                              </span>
                            </span>
                            {mapTarget && onLocateBuilding ? (
                              <Icon name="arrow" className="cr-row-arrow" />
                            ) : null}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </section>
              ) : null}
            </div>
          )}
        </>
      )}

      {/* 校区与教学楼选择弹层（Portal 挂载到 body，铺满全屏） */}
      {pickerOpen && meta && typeof document !== 'undefined'
        ? createPortal(
            <div
              className="cr-picker-scrim"
              role="presentation"
              onClick={(e) => {
                if (e.target === e.currentTarget) setPickerOpen(false)
              }}
            >
              <div className="cr-picker-sheet" role="dialog" aria-modal="true" aria-label="选择校区和教学楼">
                <div className="cr-picker-handle" aria-hidden="true" />
                <div className="cr-picker-head">
                  <h3>选择教学楼</h3>
                  <button
                    type="button"
                    className="cr-picker-close"
                    aria-label="关闭"
                    onClick={() => setPickerOpen(false)}
                  >
                    <Icon name="close" />
                  </button>
                </div>

                {meta.campuses.length > 1 ? (
                  <div className="cr-picker-campuses">
                    {meta.campuses.map((c) => (
                      <button
                        key={c}
                        type="button"
                        className={`cr-picker-campus-btn${c === campus ? ' is-active' : ''}`}
                        onClick={() => {
                          if (c === campus) return
                          haptic('light')
                          setDayResult(null)
                          void loadMeta(c)
                        }}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                ) : null}

                <div className="cr-picker-grid">
                  {meta.buildings.map((b) => (
                    <button
                      key={b}
                      type="button"
                      className={`cr-picker-bld-btn${b === building ? ' is-active' : ''}`}
                      onClick={() => {
                        haptic('light')
                        if (b !== building) {
                          setBuilding(b)
                          setDayResult(readCachedClassroomDay(campus, b, date))
                        }
                        setPickerOpen(false)
                      }}
                    >
                      {b}
                    </button>
                  ))}
                </div>
              </div>
            </div>,
            document.body
          )
        : null}
    </div>
  )
}
