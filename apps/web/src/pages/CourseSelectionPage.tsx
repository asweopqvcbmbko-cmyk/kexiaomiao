import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { data, supportsCourseSelection } from '../api'
import { PublicElectiveCard } from '../components/PublicElectiveCard'
import { Empty, Modal, PageHeader } from '../components/ui'
import { buildDemoElectiveBundle } from '../demoData'
import { haptic } from '../haptics'
import { useAndroidBack } from '../hooks'
import { Icon } from '../icons'
import {
  annotateElectiveCourses,
  computePublicElectiveAudit,
  filterAndSortElectiveCourses,
  inferTimetableTerm
} from '../lib/electives'
import type {
  AnnotatedElectiveCourse,
  CourseSelectionPageProps,
  ElectiveCourse,
  ElectiveDataResult,
  ElectiveProfile,
  ElectiveProfilesResult,
  ElectiveSortMode,
  ElectiveTab,
  PublicElectiveBucketId
} from '../types/electives'
import './course-selection.css'

const DEFAULT_PORTAL_URL = 'https://jwgl-haust-edu-cn-s.haust.edu.cn/eams/stdElectCourse.action'

const SORT_LABELS: Record<ElectiveSortMode, string> = {
  online_first: '线上课程优先',
  need_first: '缺口类型优先',
  remain_desc: '剩余名额最多',
  no_conflict: '无冲突优先'
}

const SORT_ORDER: readonly ElectiveSortMode[] = [
  'online_first',
  'need_first',
  'remain_desc',
  'no_conflict'
]

type PendingConfirm =
  | null
  | { kind: 'conflict'; course: AnnotatedElectiveCourse }
  | { kind: 'duplicate'; course: AnnotatedElectiveCourse }
  | { kind: 'bucket_done'; course: AnnotatedElectiveCourse }
  | { kind: 'drop'; course: AnnotatedElectiveCourse }
  | { kind: 'captcha'; message: string; portalUrl: string }

function fmtCredit(n: number): string {
  if (!Number.isFinite(n)) return '0'
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '')
}

function bucketTagInfo(course: AnnotatedElectiveCourse): { cls: string; text: string } | null {
  if (!course.isPublicElective || !course.bucketProgress) return null
  const label = course.bucketProgress.shortLabel
  if (course.bucketStatus === 'done') return { cls: 'is-done', text: `${label} · 已修满` }
  if (course.bucketStatus === 'in_progress') return { cls: 'is-partial', text: `${label} · 在修可齐` }
  if (course.bucketProgress.earnedCredits > 0 || course.bucketProgress.inProgressCredits > 0) {
    return { cls: 'is-partial', text: `${label} · 差${fmtCredit(course.bucketProgress.remainingCredits)}分` }
  }
  return { cls: 'is-need', text: `${label} · 缺${fmtCredit(course.bucketProgress.remainingCredits)}分` }
}

export function CourseSelectionPage(props: CourseSelectionPageProps) {
  const { loggedIn, demoMode, table, gradesData, gradesRefreshing, onBack, onLogin, onRefreshGrades, onRefreshCourses, onToast } = props

  const [profilesStatus, setProfilesStatus] = useState<ElectiveProfilesResult['status'] | 'idle'>('idle')
  const [profilesMessage, setProfilesMessage] = useState('')
  const [profiles, setProfiles] = useState<ElectiveProfile[]>([])
  const [portalUrl, setPortalUrl] = useState(DEFAULT_PORTAL_URL)
  const [activeProfileId, setActiveProfileId] = useState('')

  const [dataStatus, setDataStatus] = useState<ElectiveDataResult['status'] | 'idle'>('idle')
  const [dataMessage, setDataMessage] = useState('')
  const [courses, setCourses] = useState<ElectiveCourse[]>([])
  const [loading, setLoading] = useState(false)
  const [operatingId, setOperatingId] = useState<string | null>(null)
  const [banner, setBanner] = useState<{ kind: 'warn' | 'error'; text: string; actionLabel?: string; onAction?: () => void } | null>(null)

  const [tab, setTab] = useState<ElectiveTab>('public')
  const [bucket, setBucket] = useState<PublicElectiveBucketId | 'all'>(props.initialBucket ?? 'all')
  const [onlyMissing, setOnlyMissing] = useState(false)
  const [onlyOnline, setOnlyOnline] = useState(false)
  const [hideConflicts, setHideConflicts] = useState(false)
  const [onlyAvailable, setOnlyAvailable] = useState(false)
  const [query, setQuery] = useState('')
  const [sortMode, setSortMode] = useState<ElectiveSortMode>('online_first')
  const [sortMenuOpen, setSortMenuOpen] = useState(false)
  const [pending, setPending] = useState<PendingConfirm>(null)

  const mountedRef = useRef(true)
  const loadSeqRef = useRef(0)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    setBucket(props.initialBucket ?? 'all')
  }, [props.initialBucket])

  useAndroidBack(() => {
    if (pending) {
      setPending(null)
      return true
    }
    if (sortMenuOpen) {
      setSortMenuOpen(false)
      return true
    }
    return false
  })

  const openPortal = useCallback(
    (target?: string) => {
      haptic('light')
      const url = target || portalUrl || DEFAULT_PORTAL_URL
      void data.openElectivePortal(url).then((ok) => {
        if (!ok) {
          void data.openInApp(url, '教务选课').then((inAppOk) => {
            if (!inAppOk) void data.openExternal(url)
          })
        }
      })
    },
    [portalUrl]
  )

  const loadProfileData = useCallback(
    async (profileId: string, seq: number) => {
      if (!profileId) return
      setLoading(true)
      setBanner(null)
      try {
        const res = await data.electiveData(profileId)
        if (!mountedRef.current || seq !== loadSeqRef.current) return
        if (res.portalUrl) setPortalUrl(res.portalUrl)
        setDataStatus(res.status)
        setDataMessage(res.message || '')
        if (res.status === 'ok') {
          const electedSet = new Set(res.electedIds)
          setCourses(res.courses.map((c) => ({ ...c, elected: c.elected || electedSet.has(c.lessonId) })))
        } else {
          setCourses([])
          if (res.status === 'rate_limited') {
            setBanner({ kind: 'warn', text: res.message || '教务提示操作过快，请稍候几秒再手动刷新。' })
          }
        }
      } finally {
        if (mountedRef.current && seq === loadSeqRef.current) setLoading(false)
      }
    },
    []
  )

  const loadAll = useCallback(
    async (preferredProfileId?: string) => {
      const seq = ++loadSeqRef.current
      setBanner(null)
      if (demoMode) {
        const demo = buildDemoElectiveBundle()
        setProfiles(demo.profiles)
        setProfilesStatus('ok')
        setProfilesMessage('')
        setActiveProfileId(demo.profiles[0]?.id ?? '')
        setPortalUrl(demo.profiles[0]?.enterUrl ?? DEFAULT_PORTAL_URL)
        setCourses(demo.courses)
        setDataStatus('ok')
        setDataMessage('')
        setLoading(false)
        return
      }
      if (!loggedIn) {
        setLoading(false)
        setProfilesStatus('idle')
        setDataStatus('idle')
        setCourses([])
        return
      }
      if (!supportsCourseSelection()) {
        setLoading(false)
        setProfilesStatus('unsupported')
        setProfilesMessage('当前客户端暂未接入内嵌选课功能，可直接打开官方教务页面操作。')
        return
      }
      setLoading(true)
      try {
        const res = await data.electiveProfiles()
        if (!mountedRef.current || seq !== loadSeqRef.current) return
        if (res.portalUrl) setPortalUrl(res.portalUrl)
        setProfilesStatus(res.status)
        setProfilesMessage(res.message || '')
        setProfiles(res.profiles)
        if (res.status !== 'ok' || res.profiles.length === 0) {
          setDataStatus(res.status === 'ok' ? 'not_open' : res.status)
          setDataMessage(res.message || '')
          setCourses([])
          setLoading(false)
          return
        }
        const chosen =
          (preferredProfileId && res.profiles.find((p) => p.id === preferredProfileId)) ||
          res.profiles.find((p) => p.open) ||
          res.profiles[0]
        setActiveProfileId(chosen.id)
        setPortalUrl(chosen.enterUrl || res.portalUrl || DEFAULT_PORTAL_URL)
        await loadProfileData(chosen.id, seq)
      } catch {
        if (mountedRef.current && seq === loadSeqRef.current) {
          setProfilesStatus('error')
          setProfilesMessage('暂时无法连接教务系统，请稍后重试。')
          setLoading(false)
        }
      }
    },
    [demoMode, loggedIn, loadProfileData]
  )

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) ?? profiles[0] ?? null,
    [profiles, activeProfileId]
  )

  const grades = useMemo(() => gradesData?.grades ?? [], [gradesData])
  const timetableCourses = useMemo(() => table?.courses ?? [], [table])
  const electedInRound = useMemo(() => courses.filter((c) => c.elected), [courses])

  // 动态计算公选课 12 学分进度：本轮新选/退选实时反映到进度条；同学期已挂科的课不再计为在修
  const timetableTerm = useMemo(() => inferTimetableTerm(table, grades), [table, grades])
  const liveAudit = useMemo(
    () =>
      computePublicElectiveAudit(
        grades,
        [
          ...timetableCourses.map((c) => ({ ...c, term: timetableTerm })),
          ...electedInRound.map((c) => ({ ...c, term: activeProfile?.term || '__elective_round__' }))
        ],
        { hasGradeHistory: Boolean(gradesData) }
      ),
    [grades, timetableCourses, timetableTerm, electedInRound, activeProfile?.term, gradesData]
  )

  const annotated = useMemo(
    () => annotateElectiveCourses(courses, liveAudit, grades, timetableCourses),
    [courses, liveAudit, grades, timetableCourses]
  )

  const filteredCourses = useMemo(
    () =>
      filterAndSortElectiveCourses(annotated, {
        tab,
        bucket: tab === 'public' ? bucket : 'all',
        onlyMissing: tab === 'public' ? onlyMissing : false,
        onlyOnline,
        hideConflicts,
        onlyAvailable,
        query,
        sortMode
      }),
    [annotated, tab, bucket, onlyMissing, onlyOnline, hideConflicts, onlyAvailable, query, sortMode]
  )

  const executeOperate = useCallback(
    async (course: AnnotatedElectiveCourse, action: 'elect' | 'drop') => {
      if (operatingId) return
      setPending(null)
      setOperatingId(course.lessonId)
      setBanner(null)
      try {
        if (demoMode) {
          setCourses((prev) =>
            prev.map((c) => {
              if (c.lessonId !== course.lessonId) return c
              const nextElected = action === 'elect'
              if (c.elected === nextElected) return c
              const nextStd =
                c.stdCount == null
                  ? null
                  : Math.max(0, c.stdCount + (nextElected ? 1 : -1))
              return { ...c, elected: nextElected, stdCount: nextStd }
            })
          )
          onToast?.(
            action === 'elect'
              ? `演示模式：已模拟选入《${course.name}》`
              : `演示模式：已模拟退选《${course.name}》`
          )
          return
        }

        const res = await data.electiveOperate(activeProfileId, course.lessonId, action)
        if (!mountedRef.current) return
        if (res.ok) {
          haptic('medium')
          setCourses((prev) =>
            prev.map((c) => {
              if (c.lessonId !== course.lessonId) return c
              const nextElected = action === 'elect'
              const delta = c.elected === nextElected ? 0 : nextElected ? 1 : -1
              return {
                ...c,
                elected: nextElected,
                stdCount: c.stdCount == null ? null : Math.max(0, c.stdCount + delta)
              }
            })
          )
          onToast?.(res.message || (action === 'elect' ? `选课成功：《${course.name}》` : `退选成功：《${course.name}》`))
          onRefreshCourses?.()
          return
        }
        if (res.status === 'captcha_required') {
          setPending({
            kind: 'captcha',
            message: res.message || '当前教务选课需要输入图形验证码，请前往官方原页完成操作。',
            portalUrl: res.portalUrl || portalUrl
          })
          return
        }
        if (res.status === 'auth_required') {
          setBanner({
            kind: 'error',
            text: res.message || '教务登录已失效，请重新登录。',
            actionLabel: '重新登录',
            onAction: onLogin
          })
          return
        }
        if (res.status === 'rate_limited') {
          setBanner({
            kind: 'warn',
            text: res.message || '教务提示「请不要过快点击」，已停止自动重试，请稍候手动重试。'
          })
          return
        }
        if (res.status === 'error') {
          setBanner({
            kind: 'warn',
            text: res.message || '未能确认提交结果，请先刷新已选课程核对，再决定是否重试。',
            actionLabel: '刷新已选课程',
            onAction: () => void loadAll(activeProfileId || undefined)
          })
          return
        }
        setBanner({
          kind: 'error',
          text: res.message || (action === 'elect' ? '选课未成功，请核对教务提示或前往官方原页操作。' : '退选未成功，请重试。'),
          actionLabel: '打开官方原页',
          onAction: () => openPortal(res.portalUrl)
        })
      } finally {
        if (mountedRef.current) setOperatingId(null)
      }
    },
    [operatingId, demoMode, activeProfileId, onToast, onRefreshCourses, portalUrl, onLogin, openPortal, loadAll]
  )

  const handleCourseAction = (course: AnnotatedElectiveCourse) => {
    haptic('light')
    if (course.isSelected) {
      setPending({ kind: 'drop', course })
      return
    }
    if (course.isFull) {
      onToast?.('该课程当前人数已满，可稍后刷新查看是否有退选余量')
      return
    }
    // 软提醒：绝不硬阻断冲突课、已修过课或已修满类别
    if (course.hasConflict) {
      setPending({ kind: 'conflict', course })
      return
    }
    if (course.duplicateKind === 'already_passed') {
      setPending({ kind: 'duplicate', course })
      return
    }
    if (course.isPublicElective && (course.bucketStatus === 'done' || course.bucketStatus === 'in_progress')) {
      setPending({ kind: 'bucket_done', course })
      return
    }
    void executeOperate(course, 'elect')
  }

  const handleSelectProfile = (id: string) => {
    if (id === activeProfileId || loading) return
    haptic('light')
    const chosen = profiles.find((p) => p.id === id)
    setActiveProfileId(id)
    if (chosen?.enterUrl) setPortalUrl(chosen.enterUrl)
    const seq = ++loadSeqRef.current
    void loadProfileData(id, seq)
  }

  const rawProfileName = activeProfile?.name?.trim() ?? ''
  const headerSub =
    rawProfileName && !/^(?:进入选课|开始选课|进入)[>\s»→›!！]*$/.test(rawProfileName)
      ? rawProfileName
      : demoMode
        ? '演示模式 · 模拟数据'
        : '直连教务 · 选课辅助'

  const effectiveStatus =
    profilesStatus !== 'ok' && profilesStatus !== 'idle'
      ? profilesStatus
      : dataStatus

  const isUnavailable =
    !demoMode &&
    loggedIn &&
    (effectiveStatus === 'not_open' ||
      effectiveStatus === 'auth_required' ||
      effectiveStatus === 'captcha_required' ||
      effectiveStatus === 'unsupported' ||
      effectiveStatus === 'error')

  return (
    <div className="cs-page">
      <PageHeader
        title="选课中心"
        sub={headerSub}
        refreshing={loading}
        onRefresh={() => void loadAll(activeProfileId || undefined)}
        onBack={onBack}
        extra={
          <button
            type="button"
            className="cs-portal-pill"
            onClick={() => openPortal()}
          >
            官方原页
          </button>
        }
      />

      <div className="cs-privacy">
        <span className="cs-privacy-left">
          <Icon name="shield" />
          <span>直连教务 · 仅内存计算 · 零信息存储</span>
        </span>
        {activeProfile?.timeRange ? (
          <span className="cs-privacy-time">{activeProfile.timeRange}</span>
        ) : null}
      </div>

      {!demoMode && !loggedIn ? (
        <>
          {gradesData ? (
            <PublicElectiveCard
              audit={liveAudit}
              mode="compact"
              onSyncGrades={onRefreshGrades}
              syncingGrades={gradesRefreshing}
            />
          ) : null}
          <Empty
            icon="shield"
            title="登录教务后使用选课中心"
            sub="本功能直接连接学校教务系统，不经过任何第三方服务器，也不保存你的选课记录或个人隐私。"
          >
            <div className="cs-state-actions">
              <button type="button" className="sheet-btn sheet-btn-primary" onClick={onLogin}>
                登录教务账号
              </button>
              <button type="button" className="sheet-btn sheet-btn-cancel" onClick={() => openPortal()}>
                打开官方选课页
              </button>
            </div>
          </Empty>
        </>
      ) : (
        <>
          {banner ? (
            <div className={`cs-banner ${banner.kind === 'error' ? 'is-error' : 'is-warn'}`} role="alert">
              <span>{banner.text}</span>
              {banner.actionLabel && banner.onAction ? (
                <button type="button" className="cs-banner-btn" onClick={banner.onAction}>
                  {banner.actionLabel}
                </button>
              ) : null}
            </div>
          ) : null}

          {profiles.length > 1 ? (
            <div className="cs-rounds" role="group" aria-label="选择选课轮次">
              {profiles.map((p, idx) => {
                const rawLabel = p.name || p.term || `轮次 ${idx + 1}`
                const duplicated = profiles.some((other, oIdx) => oIdx !== idx && (other.name || other.term || `轮次 ${oIdx + 1}`) === rawLabel)
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={`cs-round-btn${p.id === activeProfileId ? ' is-on' : ''}`}
                    aria-pressed={p.id === activeProfileId}
                    onClick={() => handleSelectProfile(p.id)}
                  >
                    {duplicated ? `${rawLabel} (${idx + 1})` : rawLabel}
                  </button>
                )
              })}
            </div>
          ) : null}

          {isUnavailable ? (
            <>
              <PublicElectiveCard
                audit={liveAudit}
                mode="expanded"
                title="公选课毕业学分核查"
                onSyncGrades={onRefreshGrades}
                syncingGrades={gradesRefreshing}
              />
              <div className="cs-state-card">
                <Icon name={effectiveStatus === 'auth_required' ? 'shield' : effectiveStatus === 'not_open' ? 'clock' : 'info'} />
                <b style={{ fontSize: 15, color: 'var(--ik-ink)' }}>
                  {effectiveStatus === 'not_open'
                    ? '当前不在教务选课开放时间'
                    : effectiveStatus === 'auth_required'
                      ? '教务登录已失效'
                      : effectiveStatus === 'captcha_required'
                        ? '需要图形验证码'
                        : effectiveStatus === 'unsupported'
                          ? '当前环境不支持内嵌选课'
                          : '暂时无法读取选课数据'}
                </b>
                <p style={{ fontSize: 12.5, color: 'var(--ik-slate)', maxWidth: 300, lineHeight: 1.5 }}>
                  {dataMessage ||
                    profilesMessage ||
                    (effectiveStatus === 'not_open'
                      ? '你仍可在上方查看公选课学分缺口；教务开放选课后刷新即可直接选课。'
                      : '可点击下方按钮重试或前往官方原页核对。')}
                  {effectiveStatus === 'not_open' && profiles.length > 1
                    ? ` 上方共有 ${profiles.length} 个教务选课轮次，可切换其他轮次查看，或打开官方原页核对。`
                    : ''}
                </p>
                <div className="cs-state-actions">
                  {effectiveStatus === 'auth_required' ? (
                    <button type="button" className="sheet-btn sheet-btn-primary" onClick={onLogin}>
                      重新登录教务
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="sheet-btn sheet-btn-primary"
                      disabled={loading}
                      onClick={() => void loadAll(activeProfileId || undefined)}
                    >
                      {loading ? '刷新中…' : '重新检查'}
                    </button>
                  )}
                  <button type="button" className="sheet-btn sheet-btn-cancel" onClick={() => openPortal()}>
                    打开官方原页
                  </button>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="cs-tabs" role="tablist" aria-label="选课分类">
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'public'}
                  className={tab === 'public' ? 'is-on' : ''}
                  onClick={() => {
                    haptic('light')
                    setTab('public')
                  }}
                >
                  {liveAudit.remainingTotal > 0 ? `公选课 (缺${fmtCredit(liveAudit.remainingTotal)}分)` : '公选课 (已满)'}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'major'}
                  className={tab === 'major' ? 'is-on' : ''}
                  onClick={() => {
                    haptic('light')
                    setTab('major')
                  }}
                >
                  专业选课
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'enrolled'}
                  className={tab === 'enrolled' ? 'is-on' : ''}
                  onClick={() => {
                    haptic('light')
                    setTab('enrolled')
                  }}
                >
                  {`已选 (${electedInRound.length})`}
                </button>
              </div>

              {tab === 'public' ? (
                <PublicElectiveCard
                  audit={liveAudit}
                  mode="interactive"
                  activeBucket={bucket}
                  onSelectBucket={setBucket}
                  onSyncGrades={onRefreshGrades}
                  syncingGrades={gradesRefreshing}
                />
              ) : null}

              <div className="cs-toolbar">
                <button
                  type="button"
                  className="cs-sort-btn"
                  aria-expanded={sortMenuOpen}
                  onClick={() => {
                    haptic('light')
                    setSortMenuOpen((v) => !v)
                  }}
                >
                  <Icon name="sliders" />
                  <span>排序：{SORT_LABELS[sortMode]}</span>
                </button>

                <div className="cs-chips" role="group" aria-label="筛选条件">
                  {tab === 'public' ? (
                    <button
                      type="button"
                      className={`cs-chip${onlyMissing ? ' is-on' : ''}`}
                      aria-pressed={onlyMissing}
                      onClick={() => {
                        haptic('light')
                        setOnlyMissing((v) => !v)
                      }}
                    >
                      只看缺口
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className={`cs-chip${onlyOnline ? ' is-on' : ''}`}
                    aria-pressed={onlyOnline}
                    onClick={() => {
                      haptic('light')
                      setOnlyOnline((v) => !v)
                    }}
                  >
                    仅线上
                  </button>
                  <button
                    type="button"
                    className={`cs-chip${hideConflicts ? ' is-on' : ''}`}
                    aria-pressed={hideConflicts}
                    onClick={() => {
                      haptic('light')
                      setHideConflicts((v) => !v)
                    }}
                  >
                    隐藏冲突
                  </button>
                  <button
                    type="button"
                    className={`cs-chip${onlyAvailable ? ' is-on' : ''}`}
                    aria-pressed={onlyAvailable}
                    onClick={() => {
                      haptic('light')
                      setOnlyAvailable((v) => !v)
                    }}
                  >
                    有余量
                  </button>
                </div>
              </div>

              {sortMenuOpen ? (
                <div className="cs-sort-menu" role="group" aria-label="选择排序方式">
                  {SORT_ORDER.map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      className={`cs-chip${sortMode === mode ? ' is-on' : ''}`}
                      aria-pressed={sortMode === mode}
                      onClick={() => {
                        haptic('light')
                        setSortMode(mode)
                        setSortMenuOpen(false)
                      }}
                    >
                      {SORT_LABELS[mode]}
                    </button>
                  ))}
                </div>
              ) : null}

              <input
                type="search"
                className="cs-search"
                aria-label="搜索课程"
                placeholder="搜索课程名、教师、类别或代码…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />

              {loading && courses.length === 0 ? (
                <Empty icon="sync" title="正在从教务读取课程列表…" sub="顺序拉取需 2–3 秒，请稍候。" />
              ) : filteredCourses.length === 0 ? (
                <Empty
                  icon="search"
                  title={tab === 'enrolled' ? '本轮暂未选入课程' : '没有符合当前筛选条件的课程'}
                  sub={tab === 'enrolled' ? '切换到「公选课」或「专业选课」即可浏览可选课程。' : '可尝试取消筛选条件或更换关键词。'}
                >
                  {tab !== 'enrolled' && (bucket !== 'all' || onlyMissing || onlyOnline || hideConflicts || onlyAvailable || query) ? (
                    <button
                      type="button"
                      className="softbtn"
                      onClick={() => {
                        setBucket('all')
                        setOnlyMissing(false)
                        setOnlyOnline(false)
                        setHideConflicts(false)
                        setOnlyAvailable(false)
                        setQuery('')
                      }}
                    >
                      重置筛选
                    </button>
                  ) : null}
                </Empty>
              ) : (
                <div className="cs-list">
                  {filteredCourses.map((course) => {
                    const bTag = bucketTagInfo(course)
                    const busy = operatingId === course.lessonId
                    const seatKnown = course.limitCount !== null && course.stdCount !== null
                    const seatPct =
                      seatKnown && course.limitCount && course.limitCount > 0
                        ? Math.min(100, (course.stdCount! / course.limitCount) * 100)
                        : 0
                    const seatTone = course.isFull
                      ? 'is-full'
                      : course.remainingSeats !== null && course.remainingSeats <= 10
                        ? 'is-low'
                        : ''

                    let actClass = 'is-pick'
                    let actLabel = '选课'
                    if (busy) {
                      actLabel = '处理中…'
                    } else if (course.isSelected) {
                      actClass = 'is-drop'
                      actLabel = '退选'
                    } else if (course.isFull) {
                      actClass = 'is-full'
                      actLabel = '已满'
                    } else if (course.hasConflict) {
                      actClass = 'is-warn'
                      actLabel = '仍要选'
                    }

                    return (
                      <article
                        key={course.lessonId}
                        className={`cs-course${course.isSelected ? ' is-selected' : ''}`}
                      >
                        <div className="cs-course-top">
                          <div className="cs-course-main">
                            <div className="cs-course-title">
                              <span>{course.name}</span>
                              <span className="cs-credits">{fmtCredit(course.credits)}学分</span>
                            </div>
                            <div className="cs-tags">
                              {course.isOnline ? (
                                <span className="cs-tag is-online">{course.onlineLabel || '线上课程'}</span>
                              ) : (
                                <span className="cs-tag is-offline">线下授课</span>
                              )}
                              {bTag ? (
                                <span className={`cs-tag ${bTag.cls}`}>{bTag.text}</span>
                              ) : course.category ? (
                                <span className="cs-tag is-offline">{course.category}</span>
                              ) : null}
                              {course.hasConflict && !course.isSelected ? (
                                <span className="cs-tag is-conflict">时间冲突</span>
                              ) : null}
                              {course.duplicateKind === 'already_passed' ? (
                                <span className="cs-tag is-dup">已修过</span>
                              ) : course.duplicateKind === 'currently_enrolled' && !course.isSelected ? (
                                <span className="cs-tag is-dup">已在课表</span>
                              ) : null}
                            </div>
                          </div>

                          <button
                            type="button"
                            className={`cs-act ${actClass}`}
                            disabled={busy || Boolean(operatingId && operatingId !== course.lessonId)}
                            onClick={() => handleCourseAction(course)}
                          >
                            {actLabel}
                          </button>
                        </div>

                        <div className="cs-meta">
                          <span>
                            {[course.teachers || '教师待定', course.campus, course.no ? `课号 ${course.no}` : '']
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                          {course.scheduleText ? <span>{course.scheduleText}</span> : null}
                          {course.remark ? <span style={{ color: 'var(--ik-grey)' }}>{course.remark}</span> : null}
                        </div>

                        {course.hasConflict && !course.isSelected ? (
                          <div className="cs-conflict-box">
                            冲突提醒：{course.conflicts.map((c) => c.summary).join('；')}（仍可提交由教务裁定）
                          </div>
                        ) : null}

                        <div className="cs-course-foot">
                          <div className="cs-seat-wrap">
                            {seatKnown ? (
                              <>
                                <div className="cs-seat-bar" aria-hidden="true">
                                  <div className={`cs-seat-fill ${seatTone}`} style={{ width: `${seatPct}%` }} />
                                </div>
                                <span>
                                  {course.isFull
                                    ? `已满 ${course.stdCount}/${course.limitCount}`
                                    : `余 ${course.remainingSeats}（${course.stdCount}/${course.limitCount}）`}
                                </span>
                              </>
                            ) : (
                              <span>余量未知 · 以教务实时页面为准</span>
                            )}
                          </div>
                          {course.isSelected ? (
                            <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ik-iris)' }}>已在本轮选入</span>
                          ) : null}
                        </div>
                      </article>
                    )
                  })}
                </div>
              )}
            </>
          )}
        </>
      )}

      {pending?.kind === 'conflict' ? (
        <Modal title="课程时间冲突提醒" onClose={() => setPending(null)}>
          <div className="cs-modal-body">
            <p>
              <b>《{pending.course.name}》</b> 与以下课程存在排课时间重叠：
            </p>
            <div className="cs-modal-list">
              {pending.course.conflicts.map((c, idx) => (
                <div key={`${c.withCourseName}-${idx}`}>• {c.summary}</div>
              ))}
            </div>
            <p style={{ fontSize: 12, color: 'var(--ik-grey)' }}>
              科小喵不会禁止你提交；若教务允许间周/调课/线上灵活安排，仍可尝试提交，最终结果以教务系统返回为准。
            </p>
            <div className="sheet-actions">
              <button type="button" className="sheet-btn sheet-btn-cancel" onClick={() => setPending(null)}>
                取消
              </button>
              <button type="button" className="sheet-btn sheet-btn-primary" onClick={() => void executeOperate(pending.course, 'elect')}>
                仍要提交教务
              </button>
            </div>
          </div>
        </Modal>
      ) : null}

      {pending?.kind === 'duplicate' ? (
        <Modal title="已修过同门课程提醒" onClose={() => setPending(null)}>
          <div className="cs-modal-body">
            <p>
              系统检测到你的历年成绩中已通过 <b>《{pending.course.name}》</b>。重复修读可能不重复计入毕业学分，确认仍要提交吗？
            </p>
            <div className="sheet-actions">
              <button type="button" className="sheet-btn sheet-btn-cancel" onClick={() => setPending(null)}>
                取消
              </button>
              <button type="button" className="sheet-btn sheet-btn-primary" onClick={() => void executeOperate(pending.course, 'elect')}>
                确认仍要选
              </button>
            </div>
          </div>
        </Modal>
      ) : null}

      {pending?.kind === 'bucket_done' ? (
        <Modal title="该公选类别已满足要求" onClose={() => setPending(null)}>
          <div className="cs-modal-body">
            <p>
              你的 <b>「{pending.course.bucketProgress?.label}」</b> 学分已达标或在修可凑齐。
              {liveAudit.missingBuckets.length > 0 ? (
                <>
                  当前仍缺：<b>{liveAudit.missingBuckets.map((b) => `${b.shortLabel}(差${fmtCredit(b.remainingCredits)}分)`).join('、')}</b>。
                </>
              ) : null}
            </p>
            <p style={{ fontSize: 12, color: 'var(--ik-grey)' }}>多修仍可选择，确认要继续提交选入吗？</p>
            <div className="sheet-actions">
              <button type="button" className="sheet-btn sheet-btn-cancel" onClick={() => setPending(null)}>
                取消
              </button>
              <button type="button" className="sheet-btn sheet-btn-primary" onClick={() => void executeOperate(pending.course, 'elect')}>
                确认仍要选
              </button>
            </div>
          </div>
        </Modal>
      ) : null}

      {pending?.kind === 'drop' ? (
        <Modal title="确认退选课程" onClose={() => setPending(null)}>
          <div className="cs-modal-body">
            <p>
              确认向教务提交退选 <b>《{pending.course.name}》</b> 吗？热门课程退选后名额可能立即被其他同学抢占。
            </p>
            <div className="sheet-actions">
              <button type="button" className="sheet-btn sheet-btn-cancel" onClick={() => setPending(null)}>
                再想想
              </button>
              <button type="button" className="sheet-btn sheet-btn-primary" onClick={() => void executeOperate(pending.course, 'drop')}>
                确认退选
              </button>
            </div>
          </div>
        </Modal>
      ) : null}

      {pending?.kind === 'captcha' ? (
        <Modal title="需要图形验证码" onClose={() => setPending(null)}>
          <div className="cs-modal-body">
            <p>{pending.message}</p>
            <div className="sheet-actions">
              <button type="button" className="sheet-btn sheet-btn-cancel" onClick={() => setPending(null)}>
                关闭
              </button>
              <button
                type="button"
                className="sheet-btn sheet-btn-primary"
                onClick={() => {
                  const url = pending.portalUrl
                  setPending(null)
                  openPortal(url)
                }}
              >
                打开官方选课页
              </button>
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  )
}
