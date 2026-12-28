import { useEffect, useMemo, useState } from 'react'
import { Empty } from '../components/ui'
import { PublicElectiveCard } from '../components/PublicElectiveCard'
import { haptic } from '../haptics'
import { Icon } from '../icons'
import { AnimatedNumber } from '../components/AnimatedNumber'
import {
  PUBLIC_ELECTIVE_RULES,
  computePublicElectiveAudit,
  inferTimetableTerm,
  isPublicElectiveCategory,
  normalizePublicElectiveBucket
} from '../lib/electives'
import {
  getCourseWeightFactor,
  gradeScoreToGpa5,
  isElectiveCategory,
  summarizeGrades
} from '../lib/grades'
import { readGradeDraft, saveGradeDraft, type ForecastRow } from '../lib/grade-draft'
import type { CourseTable, GradeRecord, GradesResult } from '../types'
import type { PublicElectiveBucketId, RoundElectedCourseRef } from '../types/electives'

type PageTab = 'history' | 'forecast'

export function GradesPage(props: {
  demo?: boolean
  data: GradesResult | null
  table?: CourseTable | null
  loggedIn: boolean
  refreshing: boolean
  onRefresh: () => void
  onLogin: () => void
  onOpenCourseSelection?: (bucket?: PublicElectiveBucketId) => void
  roundElectedCourses?: RoundElectedCourseRef[]
  onSyncRoundElectives?: () => void
}) {
  const { onSyncRoundElectives } = props
  useEffect(() => {
    onSyncRoundElectives?.()
  }, [onSyncRoundElectives])
  const grades = useMemo(() => props.data?.grades ?? [], [props.data])
  const [pageTab, setPageTab] = useState<PageTab>('history')
  const [selectedTerm, setSelectedTerm] = useState<string>('all')
  const [onlyPublicElective, setOnlyPublicElective] = useState(false)
  const [simMode, setSimMode] = useState(false)
  const [excludedIds, setExcludedIds] = useState<string[]>([])
  const [factorOverrides, setFactorOverrides] = useState<Record<string, 1 | 1.2>>({})
  const [query, setQuery] = useState('')

  // 本学期期末推算列表（默认自动从本学期课表带出未出分课程）
  const [saved] = useState(() => props.demo ? null : readGradeDraft(props.table?.term || ''))
  const [forecastList, setForecastList] = useState<ForecastRow[]>(saved?.rows ?? [])
  const [targetGpa, setTargetGpa] = useState(saved?.target ?? '3.50')
  const [storageError, setStorageError] = useState(false)
  useEffect(() => {
    if (props.demo || (!saved && !forecastList.length && pageTab !== 'forecast')) return
    setStorageError(!saveGradeDraft(props.table?.term || saved?.term || '', forecastList, targetGpa))
  }, [forecastList, targetGpa, props.demo, props.table?.term, saved, pageTab])

  useEffect(() => {
    const courses = props.table?.courses || []
    if (!courses.length || (saved && !saved.legacy)) return
    const existingNames = new Set(
      grades
        .filter((g) => !props.table?.term || g.term === props.table.term)
        .map((g) => g.name.trim())
    )
    const seen = new Set<string>()
    const built: ForecastRow[] = []
    for (const c of courses) {
      const name = (c.name || '').trim()
      if (!name || seen.has(name) || existingNames.has(name)) continue
      seen.add(name)
      const cr = Number(c.credits)
      const credits = Number.isFinite(cr) && cr > 0 ? cr : 2
      built.push({
        id: `fc-${c.code || c.no || built.length}`,
        name,
        credits,
        creditsText: String(credits),
        score: 85,
        scoreText: '85',
        factor: isElectiveCategory(c.category) ? 1 : 1.2,
        enabled: true
      })
    }
    if (built.length > 0) {
      setForecastList((prev) => {
        if (saved?.legacy && prev.every(row => row.id.startsWith('fc-manual-'))) return [...built, ...prev]
        return prev.length > 0 ? prev : built
      })
    }
  }, [props.table, grades, saved])

  const terms = useMemo(() => {
    const set = new Set<string>()
    for (const g of grades) {
      if (g.term) set.add(g.term)
    }
    return [...set].sort((a, b) => b.localeCompare(a))
  }, [grades])

  const excludedSet = useMemo(() => new Set(excludedIds), [excludedIds])

  const summary = useMemo(
    () =>
      summarizeGrades(grades, {
        term: selectedTerm,
        excludedIds: simMode ? excludedSet : undefined,
        factorOverrides
      }),
    [grades, selectedTerm, simMode, excludedSet, factorOverrides]
  )

  // 本学期纯预测汇总 & 合并历史后的新总累计汇总
  const termForecastSummary = useMemo(
    () => summarizeGrades([], { projectedCourses: forecastList }),
    [forecastList]
  )
  const baseAllSummary = useMemo(
    () => summarizeGrades(grades, { factorOverrides }),
    [grades, factorOverrides]
  )
  const combinedForecastSummary = useMemo(
    () => summarizeGrades(grades, { factorOverrides, projectedCourses: forecastList }),
    [grades, factorOverrides, forecastList]
  )

  const publicElectiveAudit = useMemo(() => {
    const timetableTerm = inferTimetableTerm(props.table, grades)
    return computePublicElectiveAudit(
      grades,
      [
        ...(props.table?.courses ?? []).map((c) => ({ ...c, term: timetableTerm, source: 'enrolled' as const })),
        ...(props.roundElectedCourses ?? []).map((c) => ({ ...c, source: 'elected' as const }))
      ],
      { term: timetableTerm, hasGradeHistory: Boolean(props.data) }
    )
  }, [grades, props.table, props.data, props.roundElectedCourses])

  const publicElectiveCount = useMemo(
    () => grades.filter((g) => isPublicElectiveCategory(g.category)).length,
    [grades]
  )

  const visibleGrades = useMemo(() => {
    const q = query.trim().toLowerCase()
    return grades.filter((g) => {
      if (selectedTerm !== 'all' && g.term !== selectedTerm) return false
      if (onlyPublicElective && !isPublicElectiveCategory(g.category)) return false
      if (!q) return true
      return `${g.name} ${g.code} ${g.category} ${g.term}`.toLowerCase().includes(q)
    })
  }, [grades, selectedTerm, onlyPublicElective, query])

  const toggleExclude = (id: string) => {
    haptic('light')
    setExcludedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  const toggleGradeFactor = (g: GradeRecord) => {
    haptic('light')
    const cur = getCourseWeightFactor(g.category, factorOverrides[g.id])
    setFactorOverrides((prev) => ({ ...prev, [g.id]: cur === 1.2 ? 1 : 1.2 }))
  }

  const addManualForecastCourse = () => {
    haptic('light')
    setForecastList((prev) => [
      ...prev,
      {
        id: `fc-manual-${Date.now().toString(36)}`,
        name: `新课程 ${prev.length + 1}`,
        credits: 3,
        creditsText: '3',
        score: 85,
        scoreText: '85',
        factor: 1.2,
        enabled: true
      }
    ])
  }

  const syncTime = props.data?.fetchedAt
    ? new Date(props.data.fetchedAt).toLocaleString('zh-CN', {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      })
    : ''

  const gpaDelta =
    baseAllSummary.totalCredits > 0
      ? Number((combinedForecastSummary.haustGpa - baseAllSummary.haustGpa).toFixed(2))
      : 0

  // 目标总 GPA 反推：计算本学期参与推算课程需要达到的平均绩点与大致卷面均分
  const targetGpaCalc = useMemo(() => {
    const target = Number(targetGpa)
    if (!Number.isFinite(target) || target <= 0 || target > 6) return null
    const active = forecastList.filter((x) => x.enabled !== false && x.credits > 0)
    const termCredits = active.reduce((s, x) => s + x.credits, 0)
    const termWeightedFactor = active.reduce((s, x) => s + x.credits * x.factor, 0)
    if (termCredits <= 0 || termWeightedFactor <= 0) return null
    const totalCreditsAfter = baseAllSummary.totalCredits + termCredits
    const neededCreditPoints = target * totalCreditsAfter - baseAllSummary.termSummaries.reduce((sum, t) => sum + t.haustGpa * t.totalCredits, 0)
    const neededAvgGp = neededCreditPoints / termWeightedFactor
    const neededAvgScore = neededAvgGp <= 0 ? 60 : Math.min(100, Math.max(60, neededAvgGp * 10 + 50))
    return {
      target,
      neededAvgGp: Number(neededAvgGp.toFixed(2)),
      neededAvgScore: Number(neededAvgScore.toFixed(1)),
      reachable: neededAvgGp <= 5.0
    }
  }, [targetGpa, forecastList, baseAllSummary])

  return (
    <div className="grades-panel">
      <div className="grades-privacy">
        <Icon name="shield" />
        <span>直连教务 · 本机计算 · 退出登录后清空</span>
        {syncTime && <small>更新于 {syncTime}</small>}
      </div>

      {/* 顶部模式切换：历年成绩与GPA / 本学期期末推算 */}
      <div className="sheet-seg-2" role="tablist" aria-label="成绩视图切换">
        <button
          type="button"
          role="tab"
          aria-selected={pageTab === 'history'}
          className={`sheet-seg-btn${pageTab === 'history' ? ' is-on' : ''}`}
          onClick={() => {
            haptic('light')
            setPageTab('history')
          }}
        >
          历年成绩与绩点
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={pageTab === 'forecast'}
          className={`sheet-seg-btn${pageTab === 'forecast' ? ' is-on' : ''}`}
          onClick={() => {
            haptic('light')
            setPageTab('forecast')
          }}
        >
          本学期期末推算
        </button>
      </div>

      {pageTab === 'forecast' ? (
        <>
          <small>{props.demo ? '演示模式不保存' : storageError ? '本机存储不可用，试算未保存' : '试算与目标绩点仅保存在本机，切换账号时清除。'}</small>
          <section
            className="card"
            style={{
              padding: 16,
              borderRadius: 22,
              background: 'linear-gradient(135deg, #4f46e5 0%, #6366f1 55%, #8b5cf6 100%)',
              color: '#ffffff',
              display: 'flex',
              flexDirection: 'column',
              gap: 12
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
              <div>
                <div style={{ fontSize: 12, opacity: 0.88, fontWeight: 600 }}>
                  本学期预计 GPA
                </div>
                <div style={{ fontSize: 34, fontWeight: 800, letterSpacing: '-1px', lineHeight: 1.12, marginTop: 4 }}>
                  {termForecastSummary.haustGpa.toFixed(2)}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 11, opacity: 0.85 }}>预计累计 GPA</div>
                <div style={{ fontSize: 22, fontWeight: 800, marginTop: 2 }}>
                  {combinedForecastSummary.haustGpa.toFixed(2)}
                </div>
                {baseAllSummary.totalCredits > 0 ? (
                  <small style={{ fontSize: 11.5, opacity: 0.92 }}>
                    {gpaDelta >= 0 ? `较当前 +${gpaDelta.toFixed(2)}` : `较当前 ${gpaDelta.toFixed(2)}`}
                  </small>
                ) : null}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
              <div style={{ padding: '7px 9px', borderRadius: 12, background: 'rgba(255,255,255,0.15)' }}>
                <div style={{ fontSize: 10.5, opacity: 0.85 }}>总学分绩点</div>
                <div style={{ fontSize: 16, fontWeight: 800, marginTop: 2 }}>
                  {termForecastSummary.totalCreditPoints.toFixed(2)}
                </div>
              </div>
              <div style={{ padding: '7px 9px', borderRadius: 12, background: 'rgba(255,255,255,0.15)' }}>
                <div style={{ fontSize: 10.5, opacity: 0.85 }}>推算学分</div>
                <div style={{ fontSize: 16, fontWeight: 800, marginTop: 2 }}>
                  {termForecastSummary.totalCredits}
                </div>
              </div>
              <div style={{ padding: '7px 9px', borderRadius: 12, background: 'rgba(255,255,255,0.15)' }}>
                <div style={{ fontSize: 10.5, opacity: 0.85 }}>加权均分</div>
                <div style={{ fontSize: 16, fontWeight: 800, marginTop: 2 }}>
                  {termForecastSummary.weightedScore.toFixed(1)}
                </div>
              </div>
            </div>
          </section>

          {/* 目标累计 GPA 反推卡 */}
          <section className="card" style={{ padding: 13, borderRadius: 18, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <b style={{ fontSize: 13.5, color: 'var(--ik-ink)' }}>目标总 GPA 反推</b>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--ik-slate)' }}>
                <span>目标 GPA</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={targetGpa}
                  onChange={(e) => setTargetGpa(e.target.value)}
                  placeholder="3.50"
                  style={{
                    width: 68,
                    height: 30,
                    padding: '0 8px',
                    borderRadius: 10,
                    border: '1px solid var(--line)',
                    background: 'var(--ik-ground)',
                    color: 'var(--ik-ink)',
                    fontWeight: 700,
                    textAlign: 'center'
                  }}
                />
              </label>
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--ik-body)', lineHeight: 1.55 }}>
              {targetGpaCalc ? (
                targetGpaCalc.neededAvgGp <= 0 ? (
                  <span>当前已达成目标 GPA {targetGpaCalc.target.toFixed(2)}，本学期保持全部及格即可稳住。</span>
                ) : targetGpaCalc.reachable ? (
                  <span>
                    要将累计河科大 GPA 拉到 <b>{targetGpaCalc.target.toFixed(2)}</b>，本学期所选课程平均需达到{' '}
                    <b style={{ color: 'var(--ik-iris)' }}>{targetGpaCalc.neededAvgScore} 分</b>（平均单科绩点 {targetGpaCalc.neededAvgGp.toFixed(2)}）。
                  </span>
                ) : (
                  <span style={{ color: '#dc2626' }}>
                    本学期就算全部满分（5.0 绩点），最高可推算至{' '}
                    <b>
                      {summarizeGrades(grades, {
                        factorOverrides,
                        projectedCourses: forecastList.map((x) => ({ ...x, score: 100 }))
                      }).haustGpa.toFixed(2)}
                    </b>
                    ，需结合后续学期逐步提升。
                  </span>
                )
              ) : (
                <span className="muted">勾选下方本学期课程并输入目标 GPA，即可反推期末所需平均分。</span>
              )}
            </div>
          </section>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="small muted">勾选课程，修改学分与预计分数</span>
            <button type="button" className="home-tools-reset-btn grades-add" onClick={addManualForecastCourse}>
              + 手动加课
            </button>
          </div>

          {forecastList.length === 0 ? (
            <Empty
              icon="cap"
              title="暂无待推算课程"
              sub="添加课程、学分与预计分数，即可推算绩点。"
            >
              <button type="button" className="sheet-btn sheet-btn-primary" onClick={addManualForecastCourse}>
                添加一门课程
              </button>
            </Empty>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {forecastList.map((item) => {
                const gp = gradeScoreToGpa5(item.score)
                const cp = Number((item.credits * gp * item.factor).toFixed(2))
                return (
                  <div
                    key={item.id}
                    className="card"
                    style={{
                      padding: '11px 12px',
                      borderRadius: 16,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                      opacity: item.enabled === false ? 0.45 : 1
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <input
                        type="checkbox"
                        aria-label={'计入试算 ' + item.name}
                        checked={item.enabled !== false}
                        onChange={(e) => {
                          const checked = e.target.checked
                          setForecastList((prev) =>
                            prev.map((x) => (x.id === item.id ? { ...x, enabled: checked } : x))
                          )
                        }}
                      />
                      <input
                        type="text"
                        aria-label="课程名称"
                        value={item.name}
                        onChange={(e) => {
                          const val = e.target.value
                          setForecastList((prev) =>
                            prev.map((x) => (x.id === item.id ? { ...x, name: val } : x))
                          )
                        }}
                        style={{
                          flex: 1,
                          minWidth: 0,
                          border: 0,
                          background: 'transparent',
                          fontSize: 14,
                          fontWeight: 700,
                          color: 'var(--ik-ink)',
                          padding: 0
                        }}
                      />
                      <button
                        type="button"
                        className={`sheet-chip${item.factor === 1.2 ? ' is-on' : ''}`}
                        style={{ height: 24, padding: '0 8px', fontSize: 11 }}
                        onClick={() => {
                          haptic('light')
                          setForecastList((prev) =>
                            prev.map((x) =>
                              x.id === item.id ? { ...x, factor: x.factor === 1.2 ? 1 : 1.2 } : x
                            )
                          )
                        }}
                      >
                        {item.factor === 1.2 ? '必修 ×1.2' : '选修 ×1.0'}
                      </button>
                      {item.id.startsWith('fc-manual-') && (
                        <button type="button" className="grades-remove" aria-label={'移除课程 ' + item.name}
                          onClick={() => setForecastList(prev => prev.filter(row => row.id !== item.id))}>
                          <Icon name="trash" />
                        </button>
                      )}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10, fontSize: 12 }}>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--ik-slate)' }}>
                        <span>学分</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          placeholder="0"
                          value={item.creditsText}
                          onChange={(e) => {
                            const raw = e.target.value.replace(/[^\d.]/g, '')
                            const num = raw === '' ? 0 : Math.min(20, Math.max(0, Number(raw) || 0))
                            setForecastList((prev) =>
                              prev.map((x) => (x.id === item.id ? { ...x, creditsText: raw, credits: num } : x))
                            )
                          }}
                          style={{
                            width: 54,
                            height: 30,
                            padding: '0 6px',
                            borderRadius: 8,
                            border: '1px solid var(--line)',
                            background: 'var(--ik-ground)',
                            color: 'var(--ik-ink)',
                            fontWeight: 700
                          }}
                        />
                      </label>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--ik-slate)' }}>
                        <span>预计分</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          placeholder="85"
                          value={item.scoreText}
                          onChange={(e) => {
                            const raw = e.target.value.replace(/[^\d]/g, '').slice(0, 3)
                            const num = raw === '' ? 0 : Math.min(100, Math.max(0, Number(raw) || 0))
                            setForecastList((prev) =>
                              prev.map((x) => (x.id === item.id ? { ...x, scoreText: raw, score: num } : x))
                            )
                          }}
                          style={{
                            width: 58,
                            height: 30,
                            padding: '0 6px',
                            borderRadius: 8,
                            border: '1px solid var(--line)',
                            background: 'var(--ik-ground)',
                            color: 'var(--ik-ink)',
                            fontWeight: 700
                          }}
                        />
                      </label>
                      <span className="muted" style={{ marginLeft: 'auto', whiteSpace: 'nowrap' }}>
                        绩点 {gp.toFixed(2)} · 学分绩点 <b>{cp.toFixed(2)}</b>
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </>
      ) : !props.loggedIn && grades.length === 0 ? (
        <Empty
          icon="cap"
          title="登录教务后查看成绩与绩点"
          sub="必修课按 1.2 倍加权，选修和公选课按 1 倍计算。"
        >
          <button type="button" className="sheet-btn sheet-btn-primary" onClick={props.onLogin}>
            登录教务账号
          </button>
        </Empty>
      ) : grades.length === 0 ? (
        <Empty
          icon="cap"
          title={props.refreshing ? '正在从教务系统读取成绩…' : '暂未读取到成绩记录'}
          sub={props.demo ? "演示模式可切换到期末推算，体验课程试算。" : "从教务系统同步历年成绩，按学期查看绩点。"}
        >
          {props.demo ? (
            <button type="button" className="sheet-btn sheet-btn-primary" onClick={() => setPageTab('forecast')}>
              体验期末推算
            </button>
          ) : (
            <button type="button" className="sheet-btn sheet-btn-primary" disabled={props.refreshing} onClick={props.onRefresh}>
              {props.refreshing ? '同步中…' : '立即同步成绩'}
            </button>
          )}
        </Empty>
      ) : (
        <>
          {/* 河科大 GPA 汇总主卡片 */}
          <section
            className="card"
            style={{
              padding: 16,
              borderRadius: 22,
              background: 'linear-gradient(135deg, #524fd0 0%, #5548d9 52%, #6b5ce7 100%)',
              color: '#ffffff',
              display: 'flex',
              flexDirection: 'column',
              gap: 12
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
              <div>
                <div style={{ fontSize: 12, opacity: 0.88, fontWeight: 600 }}>
                  {selectedTerm === 'all' ? '全部学期' : selectedTerm} · 河科大平均学分绩点
                </div>
                <div style={{ fontSize: 36, fontWeight: 800, letterSpacing: '-1px', lineHeight: 1.12, marginTop: 4 }}>
                  {summary.haustGpa.toFixed(2)}
                </div>
                <div style={{ fontSize: 11, opacity: 0.84, marginTop: 3 }}>
                  {summary.termSummaries.length > 1
                    ? '各学期绩点先保留两位小数，再按学期学分加权'
                    : '∑(学分×绩点×系数) ÷ ∑学分 · 必修 ×1.2 / 选修 ×1.0'}（学位线 &gt;2.5）
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  haptic('light')
                  setSimMode((v) => !v)
                }}
                style={{
                  padding: '6px 12px',
                  borderRadius: 999,
                  border: '1px solid rgba(255,255,255,0.32)',
                  background: simMode ? '#ffffff' : 'rgba(255,255,255,0.16)',
                  color: simMode ? '#524fd0' : '#ffffff',
                  fontSize: 12,
                  fontWeight: 700,
                  whiteSpace: 'nowrap',
                  cursor: 'pointer'
                }}
              >
                {simMode ? '✓ 试算中' : '勾选试算'}
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
              <div style={{ padding: '8px 10px', borderRadius: 12, background: 'rgba(255,255,255,0.14)' }}>
                <div style={{ fontSize: 10.5, opacity: 0.84 }}>总学分绩点</div>
                <div style={{ fontSize: 16.5, fontWeight: 800, marginTop: 2 }}>
                  {summary.totalCreditPoints.toFixed(2)}
                </div>
              </div>
              <div style={{ padding: '8px 10px', borderRadius: 12, background: 'rgba(255,255,255,0.14)' }}>
                <div style={{ fontSize: 10.5, opacity: 0.84 }}>标准 5.0 / 均分</div>
                <div style={{ fontSize: 15, fontWeight: 800, marginTop: 2 }}>
                  <AnimatedNumber value={summary.gpa5} decimals={2} />
                  <small style={{ fontSize: 11, fontWeight: 600, opacity: 0.86 }}> / {summary.weightedScore.toFixed(1)}</small>
                </div>
              </div>
              <div style={{ padding: '8px 10px', borderRadius: 12, background: 'rgba(255,255,255,0.14)' }}>
                <div style={{ fontSize: 10.5, opacity: 0.84 }}>已获学分</div>
                <div style={{ fontSize: 16.5, fontWeight: 800, marginTop: 2 }}>
                  {summary.earnedCredits}
                  <small style={{ fontSize: 11, fontWeight: 600, opacity: 0.85 }}> / {summary.count}门</small>
                </div>
              </div>
            </div>

            {summary.failedCount > 0 ? (
              <div style={{ fontSize: 12, padding: '6px 10px', borderRadius: 10, background: 'rgba(239,68,68,0.28)' }}>
                当前筛选范围有 {summary.failedCount} 门未通过课程（未计入已获学分）
              </div>
            ) : null}
          </section>

          {/* 公选课毕业学分进度卡 */}
          <PublicElectiveCard
            audit={publicElectiveAudit}
            mode="compact"
            onOpenCourseSelection={props.onOpenCourseSelection}
          />

          {/* 学期与公选筛选胶囊 */}
          <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2, scrollbarWidth: 'none' }}>
            <button
              type="button"
              className={`sheet-chip${selectedTerm === 'all' && !onlyPublicElective ? ' is-on' : ''}`}
              onClick={() => {
                haptic('light')
                setSelectedTerm('all')
                setOnlyPublicElective(false)
              }}
            >
              全部 ({grades.length})
            </button>
            <button
              type="button"
              className={`sheet-chip${onlyPublicElective ? ' is-on' : ''}`}
              aria-pressed={onlyPublicElective}
              onClick={() => {
                haptic('light')
                setOnlyPublicElective((v) => !v)
              }}
            >
              仅看公选 ({publicElectiveCount})
            </button>
            {terms.length > 1
              ? terms.map((t) => (
                  <button
                    key={t}
                    type="button"
                    className={`sheet-chip${selectedTerm === t ? ' is-on' : ''}`}
                    onClick={() => {
                      haptic('light')
                      setSelectedTerm(t)
                    }}
                  >
                    {t}
                  </button>
                ))
              : null}
          </div>

          {simMode ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '8px 12px',
                borderRadius: 12,
                background: 'var(--ik-card)',
                border: '1px solid var(--line)',
                fontSize: 12
              }}
            >
              <span className="muted">
                点卡片排除/恢复；点「×1.2 / ×1.0」可手动改课程系数
              </span>
              {excludedIds.length > 0 || Object.keys(factorOverrides).length > 0 ? (
                <button
                  type="button"
                  className="home-tools-reset-btn"
                  onClick={() => {
                    setExcludedIds([])
                    setFactorOverrides({})
                  }}
                >
                  重置试算
                </button>
              ) : null}
            </div>
          ) : null}

          <input
            type="search"
            placeholder="搜索课程名、类别或代码…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{
              width: '100%',
              height: 40,
              padding: '0 14px',
              borderRadius: 14,
              border: '1px solid var(--line)',
              background: 'var(--ik-card)',
              color: 'var(--ik-ink)',
              fontSize: 13.5
            }}
          />

          {/* 成绩明细列表 */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {visibleGrades.map((g: GradeRecord) => {
              const isExcluded = simMode && excludedSet.has(g.id)
              const factor = getCourseWeightFactor(g.category, factorOverrides[g.id])
              const gp = g.gpa != null ? g.gpa : g.scoreNum != null ? gradeScoreToGpa5(g.scoreNum) : null
              const cp = gp != null && g.credits > 0 ? Number((g.credits * gp * factor).toFixed(2)) : null
              const peBucketId = normalizePublicElectiveBucket(g.category)
              const peBucketLabel = peBucketId ? PUBLIC_ELECTIVE_RULES.find((r) => r.id === peBucketId)?.shortLabel : ''
              return (
                <div
                  key={g.id}
                  onClick={simMode ? () => toggleExclude(g.id) : undefined}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '12px 14px',
                    borderRadius: 16,
                    background: 'var(--ik-card)',
                    border: '1px solid var(--line)',
                    opacity: isExcluded ? 0.45 : 1,
                    cursor: simMode ? 'pointer' : 'default'
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <b style={{ fontSize: 14.5, color: 'var(--ik-ink)', wordBreak: 'break-word' }}>
                        {simMode ? (isExcluded ? '○ ' : '● ') : ''}
                        {g.name}
                      </b>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          toggleGradeFactor(g)
                        }}
                        title="点击切换必修 ×1.2 / 选修 ×1.0"
                        style={{
                          padding: '1px 6px',
                          borderRadius: 999,
                          border: '1px solid var(--line)',
                          background: factor === 1.2 ? 'var(--ik-iris-tint)' : 'var(--ik-chip)',
                          color: factor === 1.2 ? 'var(--ik-iris)' : 'var(--ik-slate)',
                          fontSize: 10.5,
                          fontWeight: 700,
                          cursor: 'pointer'
                        }}
                      >
                        ×{factor === 1.2 ? '1.2' : '1.0'}
                      </button>
                      {peBucketLabel ? (
                        <span
                          style={{
                            padding: '1px 6px',
                            borderRadius: 999,
                            background: 'var(--ik-iris-tint)',
                            color: 'var(--ik-iris)',
                            fontSize: 10.5,
                            fontWeight: 700
                          }}
                        >
                          {`公选 · ${peBucketLabel}`}
                        </span>
                      ) : null}
                    </div>
                    <small style={{ fontSize: 11.5, color: 'var(--ik-slate)' }}>
                      {[
                        g.term,
                        g.category,
                        g.credits > 0 ? `${g.credits} 学分` : '',
                        cp != null ? `学分绩点 ${cp.toFixed(2)}` : '',
                        g.makeup ? '补考/重修' : ''
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  </div>
                  <div style={{ textAlign: 'right', flex: 'none' }}>
                    <div
                      style={{
                        fontSize: 18,
                        fontWeight: 800,
                        color: g.passed ? 'var(--ik-ink)' : '#ef4444',
                        lineHeight: 1.15
                      }}
                    >
                      {g.scoreText}
                    </div>
                    <small style={{ fontSize: 11, color: 'var(--ik-grey)' }}>
                      {gp != null ? `绩点 ${gp.toFixed(2)}` : g.passed ? '通过' : '未通过'}
                    </small>
                  </div>
                </div>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
