import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { data, supportsEvaluation } from '../api'
import { Empty, Modal, PageHeader } from '../components/ui'
import { buildDemoEvaluationForm } from '../demoData'
import { haptic } from '../haptics'
import { useAndroidBack } from '../hooks'
import { Icon } from '../icons'
import {
  DEFAULT_EVALUATION_RULES,
  generateCompliantScores,
  generateDefaultComments,
  parseScoreInput,
  validateEvaluationDraft
} from '../lib/evaluation'
import type {
  EvaluationFormResult,
  EvaluationPageProps,
  EvaluationPresetId,
  EvaluationRow,
  EvaluationRules
} from '../types/evaluation'
import './evaluation.css'

const DEFAULT_PORTAL_URL = 'https://jwgl-haust-edu-cn-s.haust.edu.cn/eams/quality/stdFinishEvaluate.action'

function clampStepScore(raw: string, delta: number, rules: EvaluationRules): string {
  const current = parseScoreInput(raw)
  const base = current === null ? 88 : current
  const next = Math.min(rules.maxScore, Math.max(rules.minScore, Math.round((base + delta) * 100) / 100))
  return Number.isInteger(next) ? next.toFixed(1) : next.toFixed(2).replace(/0$/, '')
}

export function EvaluationPage(props: EvaluationPageProps) {
  const { loggedIn, demoMode, onBack, onLogin, onOpenElectives, onToast } = props

  const [status, setStatus] = useState<EvaluationFormResult['status'] | 'idle'>('idle')
  const [message, setMessage] = useState('')
  const [term, setTerm] = useState('')
  const [token, setToken] = useState('')
  const [actionPath, setActionPath] = useState('/eams/quality/stdFinishEvaluate!saveAnswer.action')
  const [hiddenFields, setHiddenFields] = useState<Record<string, string>>({})
  const [portalUrl, setPortalUrl] = useState(DEFAULT_PORTAL_URL)
  const [rules, setRules] = useState<EvaluationRules>(DEFAULT_EVALUATION_RULES)
  const [rows, setRows] = useState<EvaluationRow[]>([])

  const [scores, setScores] = useState<Record<string, string>>({})
  const [comments, setComments] = useState<Record<string, string>>({})
  const [activePreset, setActivePreset] = useState<EvaluationPresetId | null>(null)
  const [loading, setLoading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [banner, setBanner] = useState<{ kind: 'warn' | 'error'; text: string; actionLabel?: string; onAction?: () => void } | null>(null)

  const mountedRef = useRef(true)
  const seqRef = useRef(0)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useAndroidBack(() => {
    if (confirmOpen) {
      setConfirmOpen(false)
      return true
    }
    return false
  })

  const openPortal = useCallback(
    (target?: string) => {
      haptic('light')
      const url = target || portalUrl || DEFAULT_PORTAL_URL
      void data.openEvaluationPortal(url).then((ok) => {
        if (!ok) {
          void data.openInApp(url, '终结性评教').then((inAppOk) => {
            if (!inAppOk) void data.openExternal(url)
          })
        }
      })
    },
    [portalUrl]
  )

  const applyFormResult = useCallback((res: EvaluationFormResult) => {
    setStatus(res.status)
    setMessage(res.message || '')
    setTerm(res.term || '')
    setToken(res.token || '')
    setActionPath(res.actionPath || '/eams/quality/stdFinishEvaluate!saveAnswer.action')
    setHiddenFields(res.hiddenFields || {})
    setPortalUrl(res.portalUrl || DEFAULT_PORTAL_URL)
    setRules(res.rules || DEFAULT_EVALUATION_RULES)
    setRows(res.rows || [])

    if (res.status === 'ok' && res.rows.length > 0) {
      const nextScores: Record<string, string> = {}
      const nextComments: Record<string, string> = {}
      for (const row of res.rows) {
        nextScores[row.scoreField] = row.initialScore || ''
        nextComments[row.contentField] = row.initialComment || ''
      }
      setScores(nextScores)
      setComments(nextComments)
      setActivePreset(null)
    } else {
      setScores({})
      setComments({})
      setActivePreset(null)
    }
  }, [])

  const loadForm = useCallback(async () => {
    const seq = ++seqRef.current
    setBanner(null)
    if (demoMode) {
      applyFormResult(buildDemoEvaluationForm())
      setLoading(false)
      return
    }
    if (!loggedIn) {
      setStatus('idle')
      setRows([])
      setLoading(false)
      return
    }
    if (!supportsEvaluation()) {
      setStatus('unsupported')
      setMessage('当前客户端暂未接入终结性评教，可直接打开官方教务页面完成。')
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const res = await data.evaluationForm()
      if (!mountedRef.current || seq !== seqRef.current) return
      applyFormResult(res)
    } catch {
      if (mountedRef.current && seq === seqRef.current) {
        setStatus('error')
        setMessage('暂时无法连接教务系统，请稍后重试或打开官方原页。')
      }
    } finally {
      if (mountedRef.current && seq === seqRef.current) setLoading(false)
    }
  }, [demoMode, loggedIn, applyFormResult])

  useEffect(() => {
    void loadForm()
  }, [loadForm])

  const validation = useMemo(
    () => validateEvaluationDraft(rows, scores, comments, rules),
    [rows, scores, comments, rules]
  )

  const conflictSet = useMemo(() => new Set(validation.gapConflictFields), [validation.gapConflictFields])
  const missingSet = useMemo(() => new Set(validation.missingFields), [validation.missingFields])
  const rangeSet = useMemo(() => new Set(validation.outOfRangeFields), [validation.outOfRangeFields])

  const scoreRangeLabel = useMemo(() => {
    const vals = rows
      .map((r) => parseScoreInput(scores[r.scoreField] ?? ''))
      .filter((n): n is number => n !== null)
      .sort((a, b) => a - b)
    if (!vals.length) return '—'
    return `${vals[0]} ~ ${vals[vals.length - 1]}`
  }, [rows, scores])

  const applyPreset = (preset: EvaluationPresetId) => {
    haptic('light')
    setScores(generateCompliantScores(rows, preset, rules))
    setActivePreset(preset)
    setBanner(null)
  }

  const handleFillComments = () => {
    haptic('light')
    setComments(generateDefaultComments(rows))
    onToast?.('已为全部老师填入简短评语，可按需修改')
  }

  const handleClearComments = () => {
    haptic('light')
    const empty: Record<string, string> = {}
    for (const row of rows) empty[row.contentField] = ''
    setComments(empty)
  }

  const handleScoreChange = (field: string, raw: string) => {
    const cleaned = raw.replace(/[^\d.]/g, '')
    const parts = cleaned.split('.')
    const normalized = parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : cleaned
    setScores((prev) => ({ ...prev, [field]: normalized }))
    setActivePreset(null)
  }

  const handleSubmit = async () => {
    if (submitting || !validation.valid) return
    setConfirmOpen(false)
    setSubmitting(true)
    setBanner(null)
    try {
      if (demoMode) {
        haptic('medium')
        setStatus('done')
        setMessage('演示模式：已模拟完成终结性评教提交。')
        onToast?.('演示模式：已模拟提交终结性评教')
        return
      }
      const res = await data.evaluationSubmit({
        token,
        actionPath,
        hiddenFields,
        rules,
        entries: rows.map((row) => ({
          scoreField: row.scoreField,
          contentField: row.contentField,
          score: (scores[row.scoreField] ?? '').trim(),
          comment: (comments[row.contentField] ?? '').trim()
        }))
      })
      if (!mountedRef.current) return
      if (res.ok) {
        haptic('medium')
        setStatus('done')
        setMessage(res.message || '终结性评教已提交完成，现在可以前往选课。')
        onToast?.('终结性评教提交成功')
        return
      }
      if (res.status === 'auth_required') {
        setBanner({ kind: 'error', text: res.message, actionLabel: '重新登录', onAction: onLogin })
        return
      }
      if (res.status === 'rate_limited') {
        setBanner({ kind: 'warn', text: res.message })
        return
      }
      if (res.status === 'rejected') {
        setBanner({
          kind: 'error',
          text: res.message,
          actionLabel: '打开官方原页',
          onAction: () => openPortal(res.portalUrl)
        })
        return
      }
      setBanner({
        kind: 'warn',
        text: res.message || '未能确认提交结果，请先刷新核对是否已完成评教。',
        actionLabel: '刷新状态',
        onAction: () => void loadForm()
      })
    } finally {
      if (mountedRef.current) setSubmitting(false)
    }
  }

  return (
    <div className="ev-page">
      <PageHeader
        title="终结性评教"
        sub={term || (demoMode ? '演示模式 · 模拟数据' : '直连教务 · 合规辅助')}
        refreshing={loading}
        onRefresh={() => void loadForm()}
        onBack={onBack}
        extra={
          <button type="button" className="ev-portal-pill" onClick={() => openPortal()}>
            官方原页
          </button>
        }
      />

      <div className="ev-privacy">
        <span className="ev-privacy-left">
          <Icon name="shield" />
          <span>直连教务 · 仅内存计算 · 零信息存储</span>
        </span>
        {rows.length > 0 ? <span className="ev-privacy-term">{`共 ${rows.length} 位教师`}</span> : null}
      </div>

      {!demoMode && !loggedIn ? (
        <Empty
          icon="shield"
          title="登录教务后使用学生评教"
          sub="本功能直接连接学校教务系统读取评教表，所有分数与评语仅在内存处理，不会保存或上传。"
        >
          <div className="ev-state-actions">
            <button type="button" className="sheet-btn sheet-btn-primary" onClick={onLogin}>
              登录教务账号
            </button>
            <button type="button" className="sheet-btn sheet-btn-cancel" onClick={() => openPortal()}>
              打开官方评教页
            </button>
          </div>
        </Empty>
      ) : status === 'done' ? (
        <div className="ev-state-card is-done">
          <Icon name="check" />
          <b style={{ fontSize: 16, color: 'var(--ik-ink)' }}>本学期评教已完成</b>
          <p style={{ fontSize: 13, color: 'var(--ik-slate)', maxWidth: 300, lineHeight: 1.55, margin: 0 }}>
            {message || '你已完成本学期终结性评教，现在可以进入选课中心进行选课。'}
          </p>
          <div className="ev-state-actions">
            {onOpenElectives ? (
              <button
                type="button"
                className="sheet-btn sheet-btn-primary"
                onClick={() => {
                  haptic('light')
                  onOpenElectives()
                }}
              >
                立即前往选课中心
              </button>
            ) : null}
            <button type="button" className="sheet-btn sheet-btn-cancel" onClick={() => void loadForm()}>
              重新检查
            </button>
          </div>
        </div>
      ) : status === 'not_open' || status === 'auth_required' || status === 'unsupported' || status === 'error' ? (
        <div className="ev-state-card">
          <Icon name={status === 'auth_required' ? 'shield' : status === 'not_open' ? 'clock' : 'info'} />
          <b style={{ fontSize: 15, color: 'var(--ik-ink)' }}>
            {status === 'not_open'
              ? '当前不在评教开放时间'
              : status === 'auth_required'
                ? '教务登录已失效'
                : status === 'unsupported'
                  ? '当前环境不支持内嵌评教'
                  : '暂时无法读取评教表'}
          </b>
          <p style={{ fontSize: 12.5, color: 'var(--ik-slate)', maxWidth: 300, lineHeight: 1.55, margin: 0 }}>
            {message || '可点击下方按钮重试或前往官方评教原页完成。'}
          </p>
          <div className="ev-state-actions">
            {status === 'auth_required' ? (
              <button type="button" className="sheet-btn sheet-btn-primary" onClick={onLogin}>
                重新登录教务
              </button>
            ) : (
              <button type="button" className="sheet-btn sheet-btn-primary" disabled={loading} onClick={() => void loadForm()}>
                {loading ? '加载中…' : '重新检查'}
              </button>
            )}
            <button type="button" className="sheet-btn sheet-btn-cancel" onClick={() => openPortal()}>
              打开官方原页
            </button>
          </div>
        </div>
      ) : loading && rows.length === 0 ? (
        <Empty icon="clock" title="正在读取评教列表…" sub="正在直连河科大教务系统加载本学期课程与教师" />
      ) : (
        <>
          {banner ? (
            <div className={`ev-banner ${banner.kind === 'error' ? 'is-error' : 'is-warn'}`} role="alert">
              <span>{banner.text}</span>
              {banner.actionLabel && banner.onAction ? (
                <button type="button" className="ev-banner-btn" onClick={banner.onAction}>
                  {banner.actionLabel}
                </button>
              ) : null}
            </div>
          ) : null}

          <div className="ev-rule-card">
            <div className="ev-rule-head">
              <Icon name="info" />
              <div>
                <span className="ev-rule-title">河科大终结性评教规则</span>
                <span>
                  {`打分区间 ${rules.minScore}–${rules.maxScore} 分 · 任意两人分差 ≥ ${rules.minGap} · ${rules.highThreshold} 分以上占比 ≤ ${Math.round(rules.maxHighRatio * 100)}%（最多 ${validation.maxHighCount} 人）`}
                </span>
              </div>
            </div>

            <div className="ev-status-pills">
              <div className={`ev-pill${validation.missingFields.length === 0 && validation.outOfRangeFields.length === 0 ? ' is-ok' : ''}`}>
                <strong>{`${validation.filledCount}/${validation.totalCount}`}</strong>
                <span>{`已填 (${rules.minScore}-${rules.maxScore})`}</span>
              </div>
              <div className={`ev-pill${validation.filledCount > 1 && validation.gapConflictPairs.length === 0 ? ' is-ok' : validation.gapConflictPairs.length > 0 ? ' is-bad' : ''}`}>
                <strong>{validation.gapConflictPairs.length === 0 ? '达标' : `${conflictSet.size} 项冲突`}</strong>
                <span>{`分差 ≥ ${rules.minGap}`}</span>
              </div>
              <div className={`ev-pill${validation.overHighQuota ? ' is-bad' : validation.filledCount > 0 ? ' is-ok' : ''}`}>
                <strong>{`${validation.highCount}/${validation.maxHighCount}`}</strong>
                <span>{`${rules.highThreshold} 分及以上`}</span>
              </div>
            </div>

            {validation.issues.length > 0 ? (
              <ul className="ev-issues">
                {validation.issues.map((issue) => (
                  <li key={issue}>{issue}</li>
                ))}
              </ul>
            ) : null}
          </div>

          <div className="ev-preset-bar">
            <div className="ev-preset-row">
              <button
                type="button"
                className={`ev-chip${activePreset === 'high_gradient' ? ' is-primary' : ' is-on'}`}
                onClick={() => applyPreset('high_gradient')}
              >
                <Icon name="sparkles" /> 高分好评梯度
              </button>
              <button
                type="button"
                className={`ev-chip${activePreset === 'balanced_gradient' ? ' is-primary' : ''}`}
                onClick={() => applyPreset('balanced_gradient')}
              >
                均衡良好梯度
              </button>
              <button
                type="button"
                className={`ev-chip${activePreset === 'gentle_gradient' ? ' is-primary' : ''}`}
                onClick={() => applyPreset('gentle_gradient')}
              >
                稳妥中上梯度
              </button>
              <button type="button" className="ev-chip" onClick={handleFillComments}>
                一键填简评
              </button>
              <button type="button" className="ev-chip" onClick={handleClearComments}>
                清空评语
              </button>
            </div>
          </div>

          <div className="ev-list">
            {rows.map((row) => {
              const rawScore = scores[row.scoreField] ?? ''
              const numScore = parseScoreInput(rawScore)
              const isHigh = numScore !== null && numScore >= rules.highThreshold
              const isConflict = conflictSet.has(row.scoreField)
              const isOutOfRange = rangeSet.has(row.scoreField)
              const isMissing = missingSet.has(row.scoreField)
              return (
                <div
                  key={row.scoreField}
                  className={`ev-card${isConflict || isOutOfRange ? ' is-conflict' : ''}`}
                >
                  <div className="ev-card-head">
                    <div className="ev-card-title-wrap">
                      <div className="ev-card-name">{`${row.index}. ${row.courseName}`}</div>
                      <div className="ev-card-meta">
                        <span>{row.teacherName}</span>
                        {row.category ? <span>{`· ${row.category}`}</span> : null}
                        {row.courseNo ? <span>{`· ${row.courseNo}`}</span> : null}
                      </div>
                    </div>
                    {isConflict ? (
                      <span className="ev-badge is-err">分差不足</span>
                    ) : isOutOfRange ? (
                      <span className="ev-badge is-err">超出区间</span>
                    ) : isHigh ? (
                      <span className="ev-badge is-high">{`${rules.highThreshold}+`}</span>
                    ) : null}
                  </div>

                  <div className="ev-score-row">
                    <button
                      type="button"
                      className="ev-step-btn"
                      onClick={() => handleScoreChange(row.scoreField, clampStepScore(rawScore, -0.5, rules))}
                    >
                      -0.5
                    </button>
                    <input
                      type="text"
                      inputMode="decimal"
                      className={`ev-score-input${isConflict || isOutOfRange ? ' is-bad' : ''}`}
                      placeholder={`${rules.minScore}-${rules.maxScore}`}
                      aria-label={`${row.courseName} ${row.teacherName} 分数`}
                      value={rawScore}
                      onChange={(e) => handleScoreChange(row.scoreField, e.target.value)}
                    />
                    <button
                      type="button"
                      className="ev-step-btn"
                      onClick={() => handleScoreChange(row.scoreField, clampStepScore(rawScore, 0.5, rules))}
                    >
                      +0.5
                    </button>
                  </div>

                  <input
                    type="text"
                    className="ev-comment-input"
                    maxLength={row.maxCommentLength}
                    placeholder={isMissing ? '先填写分数，评语选填（最多200字）' : '评语选填（最多200字）'}
                    aria-label={`${row.courseName} ${row.teacherName} 评语`}
                    value={comments[row.contentField] ?? ''}
                    onChange={(e) => setComments((prev) => ({ ...prev, [row.contentField]: e.target.value }))}
                  />
                </div>
              )
            })}
          </div>

          <div className="ev-submit-bar">
            <div className="ev-submit-meta">
              <strong>{validation.valid ? '全部规则已通过，可提交' : `尚有 ${validation.issues.length} 项待处理`}</strong>
              <small>{`分数区间 ${scoreRangeLabel} · ${rules.highThreshold}+ 占 ${validation.highCount}/${validation.maxHighCount}`}</small>
            </div>
            <button
              type="button"
              className="ev-submit-btn"
              disabled={!validation.valid || submitting}
              onClick={() => {
                haptic('light')
                setConfirmOpen(true)
              }}
            >
              {submitting ? '提交中…' : '确认提交评教'}
            </button>
          </div>
        </>
      )}

      {confirmOpen ? (
        <Modal title="确认提交终结性评教？" onClose={() => setConfirmOpen(false)}>
          <div className="ev-confirm-summary">
            <p style={{ margin: 0 }}>
              将直接向河科大教务系统提交以下打分结果。评教提交后通常不可再修改，请核对无误后确认。
            </p>
            <div className="ev-confirm-grid">
              <div className="ev-confirm-box">
                <span>评教项数</span>
                <strong>{`${validation.totalCount} 位教师`}</strong>
              </div>
              <div className="ev-confirm-box">
                <span>分数范围</span>
                <strong>{scoreRangeLabel}</strong>
              </div>
              <div className="ev-confirm-box">
                <span>{`${rules.highThreshold} 分及以上`}</span>
                <strong>{`${validation.highCount} / ${validation.maxHighCount} (${Math.round(validation.highRatio * 100)}%)`}</strong>
              </div>
              <div className="ev-confirm-box">
                <span>最小分差校验</span>
                <strong>{`≥ ${rules.minGap} ✓`}</strong>
              </div>
            </div>
            <div className="sheet-actions">
              <button type="button" className="sheet-btn sheet-btn-cancel" onClick={() => setConfirmOpen(false)}>
                返回修改
              </button>
              <button
                type="button"
                className="sheet-btn sheet-btn-primary"
                disabled={submitting}
                onClick={() => void handleSubmit()}
              >
                {submitting ? '正在提交…' : '确认提交'}
              </button>
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  )
}
