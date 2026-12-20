import { useEffect, useState } from 'react'
import { fetchRemoteSponsors, readCachedSponsors, type SponsorRecipient } from '../sponsors-remote'
import { Icon } from '../icons'
import type { ChargeSponsorEntry } from '../types'

export function useSponsorBoard(recipient: SponsorRecipient, enabled: boolean) {
  const [snapshots, setSnapshots] = useState<Partial<Record<SponsorRecipient, ChargeSponsorEntry[] | null>>>({})
  const [request, setRequest] = useState<{ recipient: SponsorRecipient; loading: boolean; failed: boolean } | null>(null)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    setSnapshots((current) => ({ ...current, [recipient]: current[recipient] ?? readCachedSponsors(recipient) }))
    setRequest({ recipient, loading: true, failed: false })
    void fetchRemoteSponsors(recipient, controller.signal).then((entries) => {
      if (controller.signal.aborted) return
      setSnapshots((current) => ({ ...current, [recipient]: entries }))
      setRequest({ recipient, loading: false, failed: false })
    }).catch(() => {
      if (!controller.signal.aborted) setRequest({ recipient, loading: false, failed: true })
    })
    return () => controller.abort()
  }, [enabled, recipient, revision])

  const entries = snapshots[recipient]
  const current = request?.recipient === recipient ? request : null
  return {
    title: '感谢你的投喂喵～',
    subtitle: '未来也会持续更新优化！',
    entries: entries ?? [],
    loading: enabled && (current?.loading ?? true),
    emptyMessage: '暂无已公示的贡献记录',
    status: current?.failed
      ? (entries?.length ? '刷新失败，显示上一次读取的名单' : '暂时无法读取贡献名单，请重试')
      : undefined,
    onRefresh: () => setRevision((value) => value + 1)
  }
}

export function SponsorBoard({
  title,
  subtitle,
  entries,
  loading,
  onRefresh,
  emptyMessage,
  status
}: {
  title: string
  subtitle: string
  entries: ChargeSponsorEntry[]
  loading: boolean
  onRefresh: () => void
  emptyMessage: string
  status?: string
}) {
  const hasAmounts = entries.some((entry) => entry.amount !== null)
  const ranked = entries.length >= 3 && entries.slice(0, 3).every((entry) => entry.amount !== null)
  const podium = ranked ? [entries[1], entries[0], entries[2]] : []
  const rest = ranked ? entries.slice(3) : entries
  const celebrateKey = entries.length > 0 ? `${entries.length}-${entries[0]?.name || ''}` : ''

  return (
    <section className="pf-card pf-sponsor-card" aria-label="贡献名单" aria-busy={loading}>
      {celebrateKey ? (
        <div key={celebrateKey} className="pf-confetti-layer" aria-hidden="true">
          {Array.from({ length: 14 }, (_, i) => (
            <span key={i} className={`pf-confetti-piece pf-confetti-${i + 1}`} />
          ))}
        </div>
      ) : null}
      <div className="pf-sponsor-head-row">
        <div className="pf-sponsor-head">
          <h2>{title}</h2>
          <p>{subtitle}</p>
        </div>
        <button
          type="button"
          className="pf-sponsor-refresh"
          aria-label="刷新致谢名单"
          disabled={loading}
          onClick={onRefresh}
        >
          <Icon name="refresh" className={loading ? 'pf-spin' : undefined} />
        </button>
      </div>

      {status && entries.length ? <p className="pf-sponsor-status" role="status">{status}</p> : null}

      {podium.length === 3 ? (
        <div className="pf-podium" aria-label="前三名致谢">
          {podium.map((entry, idx) => {
            const rank = idx === 1 ? 1 : idx === 0 ? 2 : 3
            return (
              <div key={`${entry.name}-${rank}`} className={`pf-podium-col rank-${rank}`}>
                <span className="pf-podium-medal" aria-hidden="true">
                  {rank === 1 ? '🥇' : rank === 2 ? '🥈' : '🥉'}
                </span>
                <b className="pf-podium-name">{entry.name}</b>
                {entry.amount !== null ? <span className="pf-podium-amt">¥{entry.amount.toFixed(2)}</span> : null}
                {entry.note ? (
                  <small className="pf-podium-note" title={entry.note}>“{entry.note}”</small>
                ) : null}
                <div className="pf-podium-pillar">{rank}</div>
              </div>
            )
          })}
        </div>
      ) : null}

      {rest.length > 0 ? (
        <div className="pf-sponsor-list">
          <div className="pf-sponsor-list-head">
            <span>昵称</span>
            {hasAmounts ? <span>赞赏金额</span> : null}
          </div>
          {rest.map((entry, idx) => {
            const medal = hasAmounts && podium.length === 0 ? (idx === 0 ? '🥇' : idx === 1 ? '🥈' : null) : null
            return (
              <div key={`${entry.name}-${idx}`} className="pf-sponsor-row">
                <span className="pf-sponsor-person-wrap">
                  {medal ? <span className="pf-sponsor-row-medal" aria-hidden="true">{medal}</span> : null}
                  <span className="pf-sponsor-person">
                    <span className="pf-sponsor-person-name">{entry.name}</span>
                    {entry.note ? <small className="pf-sponsor-person-note">“{entry.note}”</small> : null}
                    {entry.date ? <small className="pf-sponsor-person-meta">{entry.date}</small> : null}
                  </span>
                </span>
                {entry.amount !== null ? <b>¥{entry.amount.toFixed(2)}</b> : null}
              </div>
            )
          })}
        </div>
      ) : podium.length === 0 ? (
        <div className="pf-sponsor-empty" role="status">
          <span>
            {loading ? '正在同步最新致谢名单…' : status || emptyMessage}
          </span>
        </div>
      ) : null}
    </section>
  )
}
