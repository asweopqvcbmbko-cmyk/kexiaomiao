import { useMemo, useState } from 'react'
import { Icon } from '../icons'
import { Modal } from './ui'
import { haptic } from '../haptics'
import {
  formatExamCountdownBadge,
  type ExamRecommendationGroup
} from '../lib/exam-resource-match'
import {
  formatBytes,
  formatResourceAttribution,
  type ResourceItem
} from '../lib/hekehui'
import type { ChaoxingCourse } from '../types'

export function ExamResourcePinSection(props: {
  groups: ExamRecommendationGroup[]
  allResources: ResourceItem[]
  dismissedCount: number
  favSet: Set<string>
  onPreviewResource: (item: ResourceItem) => void
  onToggleFavorite: (id: string) => void
  onDismissGroup: (key: string) => void
  onRestoreDismissed: () => void
  onUpdateManualBinding: (key: string, resourceIds: string[]) => void
  onOpenRequestUgc: (courseName: string, courseCode?: string) => void
  onOpenChaoxingCourse?: (course?: ChaoxingCourse, examUrl?: string) => void
}) {
  const [collapsed, setCollapsed] = useState(false)
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({})
  const [bindingGroupKey, setBindingGroupKey] = useState<string | null>(null)
  const [bindSearch, setBindSearch] = useState('')

  const bindingGroup = useMemo(
    () => (bindingGroupKey ? props.groups.find((g) => g.key === bindingGroupKey) || null : null),
    [bindingGroupKey, props.groups]
  )

  const matchedCourseCount = useMemo(
    () => props.groups.filter((g) => g.matches.length > 0).length,
    [props.groups]
  )

  const filteredBindCandidates = useMemo(() => {
    const q = bindSearch.trim().toLowerCase()
    if (!q) return props.allResources.slice(0, 30)
    return props.allResources
      .filter(
        (r) =>
          r.title.toLowerCase().includes(q) ||
          r.course.toLowerCase().includes(q) ||
          r.discipline.toLowerCase().includes(q) ||
          (r.aliases || []).some((a) => a.toLowerCase().includes(q))
      )
      .slice(0, 30)
  }, [bindSearch, props.allResources])

  if (props.groups.length === 0 && props.dismissedCount === 0) {
    return null
  }

  return (
    <section className="hk-exam-rec" aria-label="考前推荐与置顶资料">
      <div className="hk-exam-rec-head">
        <div className="hk-exam-rec-title">
          <span className="hk-exam-rec-dot" aria-hidden="true" />
          <b>考前推荐 · 置顶资料</b>
          {props.groups.length > 0 ? (
            <span className="hk-exam-rec-stat">
              {props.groups.length} 门待考 · {matchedCourseCount} 门有资料
            </span>
          ) : null}
        </div>
        <div className="hk-exam-rec-head-ops">
          {props.dismissedCount > 0 ? (
            <button
              type="button"
              className="hk-exam-rec-ghost"
              onClick={() => {
                haptic('light')
                props.onRestoreDismissed()
              }}
            >
              恢复隐藏 ({props.dismissedCount})
            </button>
          ) : null}
          {props.groups.length > 0 ? (
            <button
              type="button"
              className="hk-exam-rec-ghost"
              onClick={() => {
                haptic('light')
                setCollapsed((v) => !v)
              }}
            >
              {collapsed ? '展开' : '收起'}
            </button>
          ) : null}
        </div>
      </div>

      {!collapsed && props.groups.length > 0 ? (
        <>
          <div className="hk-exam-rec-note">
            <Icon name="shield" />
            <span>纯本地匹配教务考表与学习通课程，个人课表/考期数据不离设备</span>
          </div>

          <div className="hk-exam-rec-list">
            {props.groups.map((group) => {
              const countdown = formatExamCountdownBadge(group.daysLeft)
              const isExpanded = Boolean(expandedGroups[group.key])
              const shownMatches = isExpanded ? group.matches : group.matches.slice(0, 2)
              const hasHiddenMatches = group.matches.length > 2 && !isExpanded

              return (
                <article key={group.key} className="card hk-exam-card">
                  <div className="hk-exam-card-top">
                    <div className="hk-exam-card-heading">
                      <span className={`hk-exam-badge is-${countdown.tone}`}>{countdown.text}</span>
                      <h4>{group.courseName}</h4>
                    </div>
                    <div className="hk-exam-card-tools">
                      {props.onOpenChaoxingCourse && (group.chaoxingCourse || group.chaoxingExamUrl) ? (
                        <button
                          type="button"
                          className="hk-exam-cx-btn"
                          onClick={() => {
                            haptic('light')
                            props.onOpenChaoxingCourse?.(group.chaoxingCourse, group.chaoxingExamUrl)
                          }}
                        >
                          学习通 ›
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="hk-exam-icon-btn"
                        aria-label={`手动绑定或纠偏 ${group.courseName} 资料`}
                        title="手动绑定/纠偏资料"
                        onClick={() => {
                          haptic('light')
                          setBindSearch(group.normalizedName || group.courseName)
                          setBindingGroupKey(group.key)
                        }}
                      >
                        <Icon name="sliders" />
                      </button>
                      <button
                        type="button"
                        className="hk-exam-icon-btn"
                        aria-label={`隐藏 ${group.courseName} 推荐`}
                        title="隐藏此条推荐"
                        onClick={() => {
                          haptic('light')
                          props.onDismissGroup(group.key)
                        }}
                      >
                        <Icon name="eyeOff" />
                      </button>
                    </div>
                  </div>

                  <div className="hk-exam-card-sub">
                    <span className="hk-exam-source-pill">{group.sourceLabel}</span>
                    {group.hasManualBinding ? (
                      <span className="hk-exam-source-pill is-manual">已手动绑定</span>
                    ) : null}
                    <span>{group.examDateText}</span>
                    {group.examPlace ? <span>· {group.examPlace}</span> : null}
                  </div>

                  {group.matches.length === 0 ? (
                    <div className="hk-exam-empty-row">
                      <span>资料库暂未收录该课程期末资料</span>
                      <button
                        type="button"
                        className="hk-exam-ask-btn"
                        onClick={() => {
                          haptic('light')
                          props.onOpenRequestUgc(group.courseName, group.courseCode)
                        }}
                      >
                        <Icon name="plus" /> 去求资料 / 投稿
                      </button>
                    </div>
                  ) : (
                    <div className="hk-exam-match-list">
                      {shownMatches.map((m) => {
                        const r = m.resource
                        const fav = props.favSet.has(r.id)
                        const attr = formatResourceAttribution(r)
                        return (
                          <div key={r.id} className="hk-exam-match-row">
                            <button
                              type="button"
                              className="hk-exam-match-main"
                              onClick={() => {
                                haptic('light')
                                props.onPreviewResource(r)
                              }}
                            >
                              <div className="hk-exam-match-meta">
                                <span className={`hk-type-pill is-${r.fileType}`}>{r.fileType.toUpperCase()}</span>
                                <span className="hk-exam-reason">{m.reason}</span>
                                {attr ? <span className={`hk-contrib-pill is-${attr.tone}`}>{attr.label}</span> : null}
                              </div>
                              <strong>{r.title}</strong>
                              <small>
                                {r.materialType} · {formatBytes(r.fileSizeBytes)} · 点击直接预览 ›
                              </small>
                            </button>
                            <button
                              type="button"
                              className={`hk-fav-btn${fav ? ' is-fav' : ''}`}
                              aria-label={fav ? '取消收藏' : '收藏资料'}
                              onClick={() => {
                                haptic('light')
                                props.onToggleFavorite(r.id)
                              }}
                            >
                              <Icon name="heart" />
                            </button>
                          </div>
                        )
                      })}
                      {hasHiddenMatches ? (
                        <button
                          type="button"
                          className="hk-exam-more-btn"
                          onClick={() =>
                            setExpandedGroups((prev) => ({ ...prev, [group.key]: true }))
                          }
                        >
                          展开全部 {group.matches.length} 份匹配资料 ›
                        </button>
                      ) : null}
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        </>
      ) : null}

      {bindingGroup ? (
        <Modal
          title={`为《${bindingGroup.courseName}》绑定资料`}
          onClose={() => setBindingGroupKey(null)}
        >
          <p className="hk-ugc-lead">
            若自动匹配不够准确，可在此手动搜索并固定对应资料包；绑定记录仅保存在本机。
          </p>
          <div className="hk-search-wrap" style={{ marginBottom: 10 }}>
            <Icon name="search" />
            <input
              type="search"
              value={bindSearch}
              onChange={(e) => setBindSearch(e.target.value)}
              placeholder="输入课程名、别名或资料关键词…"
            />
            {bindSearch ? (
              <button
                type="button"
                className="hk-search-clear"
                aria-label="清空搜索"
                onClick={() => setBindSearch('')}
              >
                <Icon name="close" />
              </button>
            ) : null}
          </div>

          <div className="hk-bind-list">
            {filteredBindCandidates.length === 0 ? (
              <small style={{ color: 'var(--muted)' }}>未找到匹配资料，可关闭后发起求资料或投稿。</small>
            ) : (
              filteredBindCandidates.map((res) => {
                const currentManualIds = bindingGroup.matches.filter((m) => m.manual).map((m) => m.resource.id)
                const isBound = currentManualIds.includes(res.id)
                return (
                  <button
                    key={res.id}
                    type="button"
                    className={`hk-bind-item${isBound ? ' is-bound' : ''}`}
                    onClick={() => {
                      haptic('light')
                      const nextIds = isBound
                        ? currentManualIds.filter((id) => id !== res.id)
                        : [...currentManualIds, res.id]
                      props.onUpdateManualBinding(bindingGroup.key, nextIds)
                    }}
                  >
                    <div className="hk-bind-item-text">
                      <b>{res.title}</b>
                      <small>{res.course} · {res.discipline} · {res.materialType}</small>
                    </div>
                    <span className="hk-bind-flag">{isBound ? '已绑定 ✓' : '绑定'}</span>
                  </button>
                )
              })
            )}
          </div>

          <div className="hk-preview-actions" style={{ marginTop: 12 }}>
            {bindingGroup.hasManualBinding ? (
              <button
                type="button"
                className="softbtn"
                onClick={() => {
                  haptic('light')
                  props.onUpdateManualBinding(bindingGroup.key, [])
                }}
              >
                恢复自动匹配
              </button>
            ) : null}
            <button
              type="button"
              className="primary"
              onClick={() => setBindingGroupKey(null)}
            >
              完成
            </button>
          </div>
        </Modal>
      ) : null}
    </section>
  )
}
