import { useState } from 'react'
import { haptic } from '../haptics'
import { Icon } from '../icons'
import type { PublicElectiveBucketProgress, PublicElectiveCardProps } from '../types/electives'
import './public-elective-card.css'

function fmtCredit(n: number): string {
  if (!Number.isFinite(n)) return '0'
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '')
}

function bucketTone(b: PublicElectiveBucketProgress): 'done' | 'inprog' | 'partial' | 'missing' {
  if (b.status === 'done') return 'done'
  if (b.status === 'in_progress') return 'inprog'
  if (b.earnedCredits > 0 || b.inProgressCredits > 0) return 'partial'
  return 'missing'
}

function inProgressWord(courses: readonly { source: 'passed' | 'enrolled' | 'elected' }[]): string {
  const hasEnrolled = courses.some((c) => c.source === 'enrolled')
  const hasElected = courses.some((c) => c.source === 'elected')
  if (hasElected && hasEnrolled) return '在修/已选'
  return hasElected ? '已选' : '在修'
}

function bucketCompactValue(b: PublicElectiveBucketProgress): string {
  const earned = fmtCredit(b.earnedCredits)
  const inProg = fmtCredit(b.inProgressCredits)
  const req = fmtCredit(b.requiredCredits)
  if (b.status === 'done') return `${earned}/${req} ✓`
  if (b.status === 'in_progress') return `${earned}+${inProg}/${req} ${inProgressWord(b.enrolledCourses)}`
  if (b.earnedCredits > 0 || b.inProgressCredits > 0) {
    return b.inProgressCredits > 0
      ? `${earned}+${inProg}/${req} 差${fmtCredit(b.remainingCredits)}`
      : `${earned}/${req} 差${fmtCredit(b.remainingCredits)}`
  }
  return `0/${req} 未修`
}

function bucketPillText(b: PublicElectiveBucketProgress): string {
  const req = fmtCredit(b.requiredCredits)
  if (b.status === 'done') return `${b.shortLabel} ${fmtCredit(b.earnedCredits)}/${req} ✓`
  if (b.status === 'in_progress') {
    return `${b.shortLabel} ${fmtCredit(b.earnedCredits)}+${fmtCredit(b.inProgressCredits)}/${req}`
  }
  if (b.earnedCredits > 0 || b.inProgressCredits > 0) {
    return `${b.shortLabel} ${fmtCredit(b.projectedCredits)}/${req}`
  }
  return `${b.shortLabel} 缺${fmtCredit(b.remainingCredits)}`
}

export function PublicElectiveCard(props: PublicElectiveCardProps) {
  const { audit, mode } = props
  const [expanded, setExpanded] = useState<boolean>(props.defaultExpanded ?? true)

  const requiredTotal = audit.requiredTotal || 12
  const earnedPct = Math.min(100, (audit.earnedCappedTotal / requiredTotal) * 100)
  const inProgCapped = Math.max(0, audit.projectedCappedTotal - audit.earnedCappedTotal)
  const inProgPct = Math.min(Math.max(0, 100 - earnedPct), (inProgCapped / requiredTotal) * 100)

  const missingCount = audit.missingBuckets.length
  const globalInProgWord = inProgressWord(audit.buckets.flatMap((b) => b.enrolledCourses))
  const totalStatusClass =
    missingCount === 0
      ? audit.inProgressBuckets.length > 0
        ? 'is-inprog'
        : 'is-done'
      : 'is-missing'
  const totalStatusText =
    missingCount === 0
      ? audit.inProgressBuckets.length > 0
        ? `${globalInProgWord}可齐`
        : '已全部达标'
      : `缺 ${missingCount} 类`

  if (mode === 'interactive') {
    const activeBucket = props.activeBucket ?? 'all'
    return (
      <section className="pec-card is-interactive" aria-label="公选课缺口筛选">
        <div className="pec-head">
          <b style={{ fontSize: 12.5, color: 'var(--ik-ink)' }}>
            {props.title || '公选课缺口核查（点类型筛选）'}
          </b>
          <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ik-iris)', fontVariantNumeric: 'tabular-nums' }}>
            已修{fmtCredit(audit.earnedRawTotal)}
            {audit.inProgressRawTotal > 0 ? `+${globalInProgWord}${fmtCredit(audit.inProgressRawTotal)}` : ''}
            {' / '}
            {fmtCredit(requiredTotal)}分
          </span>
        </div>

        <div className="pec-bar is-thin" aria-hidden="true">
          <div className="pec-bar-earned" style={{ width: `${earnedPct}%` }} />
          <div className="pec-bar-inprog" style={{ width: `${inProgPct}%` }} />
        </div>

        <div className="pec-pills" role="group" aria-label="按公选课类别筛选">
          {audit.buckets.map((b) => {
            const tone = bucketTone(b)
            const selected = activeBucket === b.id
            return (
              <button
                key={b.id}
                type="button"
                className={`pec-pill is-${tone}${selected ? ' is-selected' : ''}`}
                aria-pressed={selected}
                onClick={() => {
                  haptic('light')
                  props.onSelectBucket?.(selected ? 'all' : b.id)
                }}
              >
                {bucketPillText(b)}
              </button>
            )
          })}
        </div>

        {!audit.hasGradeHistory ? (
          <div className="pec-hint">
            <span>尚未同步历年成绩，当前仅统计本学期课程。</span>
            {props.onSyncGrades ? (
              <button
                type="button"
                className="pec-hint-btn"
                disabled={props.syncingGrades}
                onClick={() => {
                  haptic('light')
                  props.onSyncGrades?.()
                }}
              >
                {props.syncingGrades ? '同步中…' : '同步成绩'}
              </button>
            ) : null}
          </div>
        ) : null}
      </section>
    )
  }

  if (mode === 'expanded') {
    const coveredBuckets = audit.buckets.filter((b) => b.earnedCredits > 0 || b.inProgressCredits > 0)
    return (
      <section className="pec-card" aria-label="公选课毕业进度详情">
        <div className="pec-head">
          <span style={{ fontSize: 13.5, fontWeight: 750, color: 'var(--ik-ink)' }}>
            {props.title || '公选课毕业学分进度'}
          </span>
          <span className={`pec-status-pill ${totalStatusClass}`}>{totalStatusText}</span>
        </div>

        <div className="pec-summary-row">
          <span>
            已修 <strong className="is-done">{fmtCredit(audit.earnedRawTotal)}</strong>
            {audit.inProgressRawTotal > 0 ? (
              <>
                {` + ${globalInProgWord} `}
                <strong className="is-iris">{fmtCredit(audit.inProgressRawTotal)}</strong>
              </>
            ) : null}
            {' / '}
            <strong>{fmtCredit(requiredTotal)} 学分</strong>
          </span>
          <span>
            {audit.remainingTotal > 0 ? `仍缺 ${fmtCredit(audit.remainingTotal)} 学分` : '5 类均已覆盖'}
          </span>
        </div>

        <div className="pec-bar" aria-hidden="true">
          <div className="pec-bar-earned" style={{ width: `${earnedPct}%` }} />
          <div className="pec-bar-inprog" style={{ width: `${inProgPct}%` }} />
        </div>

        <div className="pec-group">
          <div className="pec-group-head">
            <span>已达标 / 本学期在修或已选补齐</span>
            <small className="muted">{coveredBuckets.length} / {audit.buckets.length} 类</small>
          </div>
          {coveredBuckets.length > 0 ? (
            <div className="pec-group-list">
              {coveredBuckets.map((b) => {
                const tone = bucketTone(b)
                return (
                  <div className="pec-bucket-row" key={b.id}>
                    <div className="pec-bucket-row-top">
                      <b>{b.label}</b>
                      <span className={`pec-mini-val is-${tone}`}>{bucketCompactValue(b)}</span>
                    </div>
                    {(b.passedCourses.length > 0 || b.enrolledCourses.length > 0) ? (
                      <div className="pec-course-tags">
                        {b.passedCourses.map((c, idx) => (
                          <span className="pec-course-chip" key={`p-${c.code || c.name}-${idx}`}>
                            已修 · {c.name} ({fmtCredit(c.credits)}分)
                          </span>
                        ))}
                        {b.enrolledCourses.map((c, idx) => (
                          <span className="pec-course-chip is-enrolled" key={`e-${c.code || c.name}-${idx}`}>
                            {c.source === 'elected' ? '已选' : '在修'} · {c.name} ({fmtCredit(c.credits)}分)
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>
                )
              })}
            </div>
          ) : (
            <small className="muted">暂未检测到已修或本学期在修的公选课。</small>
          )}
        </div>

        {audit.missingBuckets.length > 0 ? (
          <div className="pec-group">
            <div className="pec-group-head">
              <span>仍缺未选（毕业前需补齐）</span>
              <small style={{ color: '#c2354a', fontWeight: 700 }}>{audit.missingBuckets.length} 类待补</small>
            </div>
            <div className="pec-missing-chips">
              {audit.missingBuckets.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  className="pec-missing-btn"
                  onClick={() => {
                    haptic('light')
                    props.onOpenCourseSelection?.(b.id)
                  }}
                >
                  <span>{b.shortLabel}</span>
                  <span>差 {fmtCredit(b.remainingCredits)} 分</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {!audit.hasGradeHistory ? (
          <div className="pec-hint">
            <span>尚未同步历年成绩，无法排除已修公选课。</span>
            {props.onSyncGrades ? (
              <button
                type="button"
                className="pec-hint-btn"
                disabled={props.syncingGrades}
                onClick={() => {
                  haptic('light')
                  props.onSyncGrades?.()
                }}
              >
                {props.syncingGrades ? '同步中…' : '同步历年成绩'}
              </button>
            ) : null}
          </div>
        ) : null}

        {props.onOpenCourseSelection ? (
          <button
            type="button"
            className="pec-cta"
            onClick={() => {
              haptic('light')
              props.onOpenCourseSelection?.(audit.missingBuckets[0]?.id)
            }}
          >
            <span>{audit.missingBuckets.length > 0 ? '去选课中心补齐缺口' : '前往选课中心'}</span>
            <Icon name="arrow" />
          </button>
        ) : null}
      </section>
    )
  }

  /* mode === 'compact' (GradesPage) */
  return (
    <section className="pec-card" aria-label="公选课毕业学分进度">
      <div className="pec-head">
        <button
          type="button"
          className="pec-title-btn"
          aria-expanded={expanded}
          onClick={() => {
            haptic('light')
            setExpanded((v) => !v)
          }}
        >
          <span className="pec-badge-new">公选</span>
          <span>{props.title || '公选课毕业学分进度'}</span>
          <Icon name="arrow" className="pec-chevron" />
        </button>
        {props.onOpenCourseSelection ? (
          <button
            type="button"
            className="pec-link-btn"
            onClick={() => {
              haptic('light')
              props.onOpenCourseSelection?.(audit.missingBuckets[0]?.id)
            }}
          >
            去选课 ›
          </button>
        ) : null}
      </div>

      <div className="pec-summary-row">
        <span>
          已修通过 <strong className="is-done">{fmtCredit(audit.earnedRawTotal)}</strong>
          {audit.inProgressRawTotal > 0 ? (
            <>
              {' + 在修 '}
              <strong className="is-iris">{fmtCredit(audit.inProgressRawTotal)}</strong>
            </>
          ) : null}
          {' / '}
          <strong>{fmtCredit(requiredTotal)} 学分</strong>
          {`（${audit.doneBuckets.length}/${audit.buckets.length} 类达标）`}
        </span>
        <span className={`pec-status-pill ${totalStatusClass}`}>{totalStatusText}</span>
      </div>

      {expanded ? (
        <>
          <div className="pec-grid">
            {audit.buckets.map((b, idx) => {
              const tone = bucketTone(b)
              const ePct = Math.min(100, (b.earnedCredits / b.requiredCredits) * 100)
              const iPct = Math.min(Math.max(0, 100 - ePct), (b.inProgressCredits / b.requiredCredits) * 100)
              const isWide = idx === audit.buckets.length - 1 && audit.buckets.length % 2 === 1
              return (
                <div className={`pec-mini${isWide ? ' is-wide' : ''}`} key={b.id}>
                  <div className="pec-mini-top">
                    <span className="pec-mini-name">{b.label}</span>
                    <span className={`pec-mini-val is-${tone}`}>{bucketCompactValue(b)}</span>
                  </div>
                  <div className="pec-mini-track" aria-hidden="true">
                    <div
                      className={`pec-mini-fill-earned${tone === 'partial' ? ' is-partial' : ''}`}
                      style={{ width: `${ePct}%` }}
                    />
                    <div className="pec-mini-fill-inprog" style={{ width: `${iPct}%` }} />
                  </div>
                </div>
              )
            })}
          </div>

          <div className="pec-hint">
            <span>
              {audit.hasGradeHistory
                ? '直读教务「课程类别」精准归类 · 仅本机内存计算，退出登录即清空'
                : '尚未同步历年成绩，当前仅统计本学期课程。'}
            </span>
            {!audit.hasGradeHistory && props.onSyncGrades ? (
              <button
                type="button"
                className="pec-hint-btn"
                disabled={props.syncingGrades}
                onClick={() => {
                  haptic('light')
                  props.onSyncGrades?.()
                }}
              >
                {props.syncingGrades ? '同步中…' : '同步成绩'}
              </button>
            ) : null}
          </div>
        </>
      ) : null}
    </section>
  )
}
