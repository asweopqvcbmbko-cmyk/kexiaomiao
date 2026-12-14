import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import { Icon } from '../icons'
import { PageHeader, Empty, Modal } from '../components/ui'
import { LiquidSegmented } from '../components/LiquidSegmented'
import { haptic } from '../haptics'
import { data, supportsChargeBackend } from '../api'
import {
  ALL_CALIBRATED_CHARGER_CENTERS,
  buildAmapAppUrl, buildBaiduAppUrl, buildBaiduWebNavUrl, buildExternalNavUrl,
  detectCampusFromText, getCampusChargerCenters
} from '../campus-map'
import type { chargerView } from '../adapters'
import {
  STATUS_COLORS,
  STATUS_LABELS,
  capProgress,
  countByStatus,
  describeCharge,
  deviceLongestCharging,
  distanceLabel,
  elapsedLabel,
  fullStationHint,
  haversineMeters,
  isValidFavKey,
  notifyPortKeyOf,
  occupancyLabel,
  occupancyPercent,
  pinLabel,
  providerLabel,
  recommendPort,
  resolveStationCoord,
  sitePorts,
  sortRows,
  type Connector,
  type SiteDetail,
  type SortMode,
  type StationItem,
  type StationRow
} from '../android/lib/charge-core'
import type { ChargeFavorite, NotifySub } from '../android/lib/charge-backend'
import { trackChargeEvent } from '../android/lib/charge-track'
import {
  getChargeLiveIslandStatus,
  isChargeLiveIslandSupported,
  isSameChargeLiveTarget,
  openChargeLiveSettings,
  openChargeNotificationSettings,
  requestChargeLivePermission,
  resolveLiveIslandPermissionGuide,
  resolvePostSubscribeGuide,
  setChargeBackgroundPoll,
  startChargeLiveIsland,
  stopChargeLiveIsland,
  type ChargeLiveIslandStatus,
  type StartChargeLiveInput
} from '../android/lib/charge-live-island'

type ChargeGuideModalState =
  | null
  | { kind: 'subscribe_bg'; title: string; stationLabel?: string }
  | { kind: 'subscribe_port'; portInput: StartChargeLiveInput; portLabel: string; stationLabel: string }
  | { kind: 'live_permission'; reason: 'live' | 'bg' }
  | { kind: 'live_promoted' }

type RowView = NonNullable<ReturnType<typeof chargerView>>['rows'][number]

const PROVIDER_META: Record<string, { label: string; tone: string }> = {
  zzsx: { label: '双新电器', tone: 'zzsx' },
  cdz: { label: '充电桩平台', tone: 'cdz' },
  leyaoyao: { label: '乐摇摇', tone: 'leyaoyao' },
  isfdz: { label: '大功率快充', tone: 'isfdz' }
}

const PROVIDER_ORDER = ['zzsx', 'cdz', 'leyaoyao', 'isfdz'] as const

const SORT_OPTIONS: { value: SortMode; label: string }[] = [
  { value: 'distance', label: '距离' },
  { value: 'free', label: '空闲数' },
  { value: 'elapsed', label: '已充时长' }
]

function formatClock(iso?: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
}

function providerTone(provider?: string): string {
  return (provider && PROVIDER_META[provider]?.tone) || 'cdz'
}

function occupancyTone(row: { total: number; free: number; full?: boolean }): 'offline' | 'full' | 'high' | 'free' {
  if (row.total <= 0) return 'offline'
  if (row.full || row.free <= 0) return 'full'
  const pct = occupancyPercent({ totalPorts: row.total, freePorts: row.free })
  if (pct >= 90) return 'high'
  return 'free'
}

function StationCard(props: {
  row: RowView
  backend: boolean
  isFav: boolean
  isSubscribed: boolean
  favReady: boolean
  subReady: boolean
  notifyDisabled: boolean
  busy: boolean
  onOpen?: () => void
  onToggleFavorite: () => void
  onToggleSubscribe: () => void
}) {
  const { row } = props
  const occPct = occupancyPercent({ totalPorts: row.total, freePorts: row.free })
  const tone = occupancyTone(row)
  const occText =
    row.total <= 0
      ? occupancyLabel({ totalPorts: 0, freePorts: 0 })
      : row.free <= 0
        ? fullStationHint(row.maxElapsedMinutes)
        : occupancyLabel({ totalPorts: row.total, freePorts: row.free })

  return (
    <article className="card cc-station-card">
      <button
        type="button"
        className="cc-station-main"
        disabled={!props.onOpen}
        onClick={props.onOpen}
        aria-label={props.onOpen ? `查看 ${row.name}` : row.name}
      >
        <div className="cc-station-top">
          <div className="cc-row-head">
            {row.providerName ? (
              <span className={`cc-prov-tag is-${providerTone(row.provider)}`}>{row.providerName}</span>
            ) : null}
            <b className="cc-station-name">{row.name}</b>
          </div>
          <span className="cc-dist-tag">
            <Icon name="pin" />
            <span>{distanceLabel(row.distance)}</span>
          </span>
        </div>

        <div className="cc-station-mid">
          <div className="cc-free-figure">
            <strong className={`cc-free-num${row.total <= 0 || row.free <= 0 ? ' is-muted' : ' is-free'}`}>
              {row.free}
            </strong>
            <small className="cc-free-sub">空闲 / {row.total} 总数</small>
          </div>
          <div className="cc-meta-pills">
            {row.zoneLabel ? <span className="cc-meta-pill">{row.zoneLabel}</span> : null}
            <span className="cc-meta-pill">{row.devices} 台设备</span>
          </div>
        </div>

        <div className="cc-occ-wrap">
          <div className="cc-occ-track" aria-hidden="true">
            <i className={`cc-occ-fill is-${tone}`} style={{ width: `${occPct}%` }} />
          </div>
          <div className="cc-occ-meta">
            <small className="cc-occ-charging">充电中 {row.charging}</small>
            <small className={`cc-occ-label is-${tone}`}>{occText}</small>
          </div>
        </div>
      </button>

      {props.backend ? (
        <div className="cc-station-foot">
          <button
            type="button"
            className={`cc-foot-btn${props.isFav ? ' is-fav' : ''}`}
            disabled={props.busy || !props.favReady}
            onClick={props.onToggleFavorite}
            aria-pressed={props.isFav}
          >
            <Icon name="heart" />
            <span>{!props.favReady ? '收藏未同步' : props.isFav ? '已收藏' : '收藏站点'}</span>
          </button>
          <button
            type="button"
            className={`cc-foot-btn${props.isSubscribed ? ' is-sub' : ''}`}
            disabled={props.busy || !props.subReady || props.notifyDisabled}
            onClick={props.onToggleSubscribe}
            aria-pressed={props.isSubscribed}
          >
            <Icon name="bell" />
            <span>
              {props.notifyDisabled
                ? '提醒未启用'
                : !props.subReady
                  ? '提醒未同步'
                  : props.isSubscribed
                    ? '已订阅提醒'
                    : '空闲了提醒我一次'}
            </span>
          </button>
        </div>
      ) : null}
    </article>
  )
}

function PortBarGrid(props: {
  device: StationItem
  onSelectPort: (device: StationItem, connector: Connector) => void
}) {
  const { device } = props
  const connectors = device.connectors ?? []
  const free = connectors.filter((c) => c.status === 'AVAILABLE').length
  const chargingCount = connectors.filter((c) => c.status === 'CHARGING').length
  const total = device.totalPorts ?? connectors.length
  const longest = deviceLongestCharging(connectors)
  const rec = recommendPort(connectors)
  const compact = connectors.length < 6

  return (
    <section className="card cc-device-card" aria-label={`设备 ${device.stationId}`}>
      <div className="cc-device-head">
        <div className="cc-device-id">
          <b>{device.stationId}</b>
          {device.zone ? (
            <span className="cc-meta-pill">{device.zone === 'north' ? '北侧区' : device.zone === 'south' ? '南侧区' : device.zone}</span>
          ) : null}
        </div>
        <span className={`cc-dev-badge${free > 0 ? ' is-free' : ''}`}>
          {free > 0 ? `${free}/${total} 空闲` : total > 0 ? '已满' : '无口'}
        </span>
      </div>

      <div className={`cc-port-grid${compact ? ' is-compact' : ''}`}>
        {connectors.map((c) => {
          const status = c.status || 'UNKNOWN'
          const label = pinLabel(c.connectorId)
          const pct = status === 'CHARGING' ? Math.max(10, Math.round(capProgress(c.elapsedMinutes))) : 100
          return (
            <button
              key={`${device.stationId}:${c.connectorId}`}
              type="button"
              className={`cc-port-col is-${status.toLowerCase()}`}
              aria-label={`${label} 号口 ${STATUS_LABELS[status]}`}
              onClick={() => {
                haptic('light')
                props.onSelectPort(device, c)
              }}
            >
              <span className="cc-port-bar" aria-hidden="true">
                {status === 'AVAILABLE' ? (
                  <i className="cc-port-fill is-available" style={{ height: '100%' }} />
                ) : status === 'CHARGING' ? (
                  <i className="cc-port-fill is-charging" style={{ height: `${pct}%` }} />
                ) : status === 'FAULT' ? (
                  <i className="cc-port-fill is-fault" style={{ height: '100%' }}>!</i>
                ) : (
                  <i className="cc-port-fill is-offline" style={{ height: '100%' }}>×</i>
                )}
              </span>
              <span className={`cc-port-num${status === 'AVAILABLE' ? ' is-free' : ''}`}>{label}</span>
            </button>
          )
        })}
      </div>

      <div className="cc-device-foot">
        <span className="cc-device-time">
          <Icon name="clock" />
          <span>
            {longest
              ? longest.overtime
                ? `已充 ${longest.elapsed}（已超过 12 小时）`
                : `已充 ${longest.elapsed} · 预计最多剩 ${longest.remaining}`
              : chargingCount > 0
                ? `${chargingCount} 个端口充电中`
                : '全部空闲'}
          </span>
        </span>
        {rec ? <span className="cc-device-rec">推荐 {rec} 号</span> : null}
      </div>
    </section>
  )
}

function PortDetailView(props: {
  row: RowView
  device: StationItem
  connector: Connector
  subs: NotifySub[] | null
  notifyDisabled: boolean
  disableNotify: () => void
  refreshing: boolean
  onRefresh: () => void
  onBack: () => void
  onRefreshSubs: () => Promise<NotifySub[]>
  onOpenMiniProgram: () => Promise<void>
  liveSupported: boolean
  liveStatus: ChargeLiveIslandStatus | null
  liveBusy: boolean
  onStartLiveIsland: (input: StartChargeLiveInput, portLabel: string) => Promise<void>
  onStopLiveIsland: () => Promise<void>
  onOpenPromotedGuide: () => void
  onPostPortSubscribed: (input: StartChargeLiveInput, portLabel: string, alreadyLive: boolean) => void
  toast: (message: string) => void
}) {
  const { row, device, connector, liveSupported, liveStatus, liveBusy } = props
  const [busy, setBusy] = useState(false)
  const status = connector.status || 'UNKNOWN'
  const isFree = status === 'AVAILABLE'
  const isCharging = status === 'CHARGING'
  const portNo = pinLabel(connector.connectorId)
  const charge = describeCharge(connector)
  const portSubKey = notifyPortKeyOf(row.provider, String(device.stationId), String(connector.connectorId))
  const isPortSubscribed = !!portSubKey && !!props.subs?.some((s) => s.favKey === portSubKey)
  const isLiveTarget = Boolean(
    liveStatus?.liveActive &&
      isSameChargeLiveTarget(liveStatus.liveTarget, {
        provider: row.provider,
        stationId: String(device.stationId),
        connectorId: String(connector.connectorId)
      })
  )
  const needNotifPerm = Boolean(liveSupported && liveStatus && (!liveStatus.notificationsEnabled || !liveStatus.permissionGranted))
  const needPromotedPerm = Boolean(liveSupported && liveStatus && liveStatus.sdkInt >= 36 && !liveStatus.promotedAllowed)
  const jumpName = row.jump?.name || '对应小程序'
  const hasWxAppId = Boolean(row.jump?.appId)
  const sinceClock = formatClock(connector.chargingSince)

  useEffect(() => {
    const campus = detectCampusFromText(row.stationName || row.name) ?? 'kaiyuan'
    const stationId = String(device.stationId)
    trackChargeEvent('page_view', {
      page: 'app/port',
      campus,
      provider: row.provider,
      stationId
    })
    trackChargeEvent('pile_view', {
      page: 'app/port',
      campus,
      provider: row.provider,
      stationId,
      props: { connectorId: String(connector.connectorId), status }
    })
    // 仅在切换具体插口时上报一次，避免定时刷新重复累加
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [row.provider, row.stationName, row.name, device.stationId, connector.connectorId])

  const liveInput: StartChargeLiveInput = {
    provider: row.provider,
    stationName: row.stationName || row.name,
    displayName: row.name,
    stationId: String(device.stationId),
    connectorId: String(connector.connectorId),
    status,
    elapsedMinutes: connector.elapsedMinutes ?? null,
    chargingSince: connector.chargingSince ?? null,
    power: connector.power ?? null
  }

  const toggleLiveIsland = async () => {
    if (!liveSupported || liveBusy) return
    haptic('light')
    if (isLiveTarget) {
      await props.onStopLiveIsland()
    } else {
      await props.onStartLiveIsland(liveInput, portNo)
    }
  }

  const togglePortNotify = async () => {
    if (!portSubKey) {
      props.toast('该插口缺少有效标识，无法订阅提醒')
      return
    }
    setBusy(true)
    try {
      if (isPortSubscribed) {
        await data.chargeRemoveNotifySub(portSubKey)
      } else {
        await data.chargeAddNotifySub({
          key: portSubKey,
          provider: row.provider,
          name: row.stationName || row.name,
          areaId: row.areaId,
          kind: 'port',
          stationId: String(device.stationId),
          connectorId: String(connector.connectorId)
        })
      }
      const saved = await props.onRefreshSubs()
      if (saved.some((s) => s.favKey === portSubKey) === isPortSubscribed) {
        throw new Error('插口提醒状态未同步，请刷新确认')
      }
      props.toast(isPortSubscribed ? `已取消 ${portNo} 号口提醒` : `已订阅 ${portNo} 号口空闲提醒`)
      if (!isPortSubscribed) {
        trackChargeEvent('notify_subscribe', {
          page: 'app/port',
          campus: detectCampusFromText(row.stationName || row.name) ?? 'kaiyuan',
          provider: row.provider,
          stationId: String(device.stationId),
          props: { kind: 'port', connectorId: String(connector.connectorId) }
        })
        props.onPostPortSubscribed(liveInput, portNo, isLiveTarget)
      }
    } catch (e: any) {
      if (e?.code === 'NOTIFY_DISABLED') props.disableNotify()
      props.toast(String(e?.message || '插口提醒操作失败，请稍后再试'))
    } finally {
      setBusy(false)
    }
  }

  const copyPort = async () => {
    const text = `${row.stationName || row.name}（${row.providerName || providerLabel(row.provider)}）设备 ${device.stationId} · ${portNo} 号口`
    try {
      await navigator.clipboard.writeText(text)
      props.toast('已复制设备与插口号')
    } catch (_) {
      props.toast('复制失败，请手动记录编号')
    }
  }

  return (
    <>
      <PageHeader
        title={isFree ? '空闲可用' : isCharging ? '充电详情' : '插口详情'}
        sub={`${device.stationId} · ${portNo} 号口`}
        eyebrow="PORT DETAIL"
        refreshing={props.refreshing}
        onRefresh={props.onRefresh}
        onBack={props.onBack}
      />

      <div className="cc-port-strip">
        <span className="cc-telemetry-pill">
          <i className="cc-pulse-dot is-online" aria-hidden="true" />
          <span>校园充电实时同步</span>
        </span>
        <span className={`cc-status-pill is-${status.toLowerCase()}`}>
          <i className="cc-dot" style={{ background: STATUS_COLORS[status] }} aria-hidden="true" />
          <span>{STATUS_LABELS[status]}</span>
        </span>
      </div>

      <section className="card cc-port-hero">
        <div className="cc-port-hero-head">
          <div>
            <h2>{device.stationId} · {portNo} 号口</h2>
            <p className="cc-port-hero-sub">
              <i className="cc-dot" style={{ background: STATUS_COLORS[status] }} aria-hidden="true" />
              <span>{row.providerName || providerLabel(row.provider)} · {row.name}</span>
            </p>
          </div>
        </div>

        {isFree ? (
          <div className="cc-state-box is-free">
            <div className="cc-state-row">
              <i className="cc-pulse-dot is-online" aria-hidden="true" />
              <b>空闲可用</b>
            </div>
            <span className="cc-meta-pill">插枪后扫码启动</span>
          </div>
        ) : isCharging ? (
          <div className="cc-state-box is-charging">
            <div className="cc-state-row">
              <div className="cc-state-row-left">
                <i className="cc-dot" style={{ background: STATUS_COLORS.CHARGING }} aria-hidden="true" />
                <b>正在充电中</b>
              </div>
              <span className="cc-elapsed-chip">{charge.minutes != null ? charge.elapsed : '时长未知'}</span>
            </div>
            <div className="cc-charge-big">
              <strong className={charge.overtime ? 'is-overtime' : 'is-normal'}>
                {charge.minutes != null ? charge.elapsed : '时长未知'}
              </strong>
              <small>/ 12 小时</small>
            </div>
            <p className={`cc-charge-sub${charge.overtime ? ' is-overtime' : ''}`}>
              {charge.sub}
            </p>
            <div className="cc-occ-track" aria-hidden="true">
              <i
                className={`cc-occ-fill ${charge.overtime ? 'is-full' : 'is-free'}`}
                style={{ width: `${capProgress(connector.elapsedMinutes)}%` }}
              />
            </div>
            <div className="cc-charge-foot">
              <small>已走 {charge.percent}%（按预计 12 小时算）</small>
              <small>预计最多充 12 小时</small>
            </div>
          </div>
        ) : (
          <div className="cc-state-box is-muted">
            <div className="cc-state-row">
              <i className="cc-dot" style={{ background: STATUS_COLORS[status] }} aria-hidden="true" />
              <b>{STATUS_LABELS[status]} · 暂不可用</b>
            </div>
          </div>
        )}

        <div className="cc-port-notify">
          <div className="cc-port-notify-copy">
            <b>{isPortSubscribed ? '已盯着这个充电口' : '这个口空了提醒我一次'}</b>
            <small>{isPortSubscribed ? '该插口变为可用时会发应用内通知' : '单口空闲监测 · 实时同步至自建后端'}</small>
          </div>
          <button
            type="button"
            className={`chip${isPortSubscribed ? ' selected' : ''}`}
            disabled={busy || !props.subs || props.notifyDisabled || !portSubKey}
            onClick={() => void togglePortNotify()}
          >
            <Icon name="bell" />{' '}
            {props.notifyDisabled
              ? '提醒未启用'
              : !props.subs
                ? '未同步'
                : isPortSubscribed
                  ? '取消提醒'
                  : '提醒我一次'}
          </button>
        </div>

        {liveSupported ? (
          <div className="cc-port-notify">
            <div className="cc-port-notify-copy">
              <b>{isLiveTarget ? '灵动岛充电实况运行中' : '灵动岛实况跟踪'}</b>
              <small>
                {isLiveTarget
                  ? needPromotedPerm
                    ? '通知栏实时跟踪中 · 可开启实况胶囊权限在状态栏常驻'
                    : '状态栏与通知栏实时更新时长，空闲后自动提醒并关闭'
                  : needNotifPerm
                    ? '需先开启系统通知权限，才能展示充电灵动岛实况'
                    : needPromotedPerm
                      ? '支持 Android 16 实况胶囊，开启后可前往系统授权状态栏显示'
                      : liveStatus?.promotedAllowed
                        ? '支持 Android 16 实况胶囊，每 5 分钟检查并在变空闲后提醒'
                        : '在系统通知栏常驻跟踪当前插口时长，变空闲后自动提醒'}
              </small>
            </div>
            <div className="cc-port-live-btns">
              {isLiveTarget && needPromotedPerm ? (
                <button
                  type="button"
                  className="chip"
                  disabled={liveBusy}
                  onClick={props.onOpenPromotedGuide}
                >
                  胶囊权限
                </button>
              ) : null}
              <button
                type="button"
                className={`chip${isLiveTarget ? ' selected' : ''}`}
                disabled={liveBusy}
                onClick={() => void toggleLiveIsland()}
              >
                <Icon name="bolt" />{' '}
                {liveBusy ? '处理中…' : isLiveTarget ? '关闭实况' : needNotifPerm ? '引导开启' : '开启实况'}
              </button>
            </div>
          </div>
        ) : null}

        <div className="cc-telemetry-grid">
          <div className="cc-metric-box">
            <small>实时功率</small>
            <strong>{connector.power != null ? `${connector.power}` : '—'} <em>W</em></strong>
            <span>{connector.power != null ? '平台实时回传' : '平台未提供实时功率'}</span>
          </div>
          <div className="cc-metric-box">
            <small>起充参考</small>
            <strong>{sinceClock || STATUS_LABELS[status]}</strong>
            <span>{sinceClock ? '采集器记录起充时刻' : '以现场设备指示灯为准'}</span>
          </div>
        </div>

        <div className="cc-kv-list">
          <div className="cc-kv-row">
            <span>端口编号</span>
            <b>{portNo} 号口</b>
          </div>
          <div className="cc-kv-row">
            <span>所属设备</span>
            <b>{device.stationId}</b>
          </div>
          <div className="cc-kv-row">
            <span>已充时长</span>
            <b>{isCharging ? elapsedLabel(connector.elapsedMinutes) : '未在充电'}</b>
          </div>
          <div className="cc-kv-row">
            <span>所属站点</span>
            <b>{row.name}（{row.providerName || providerLabel(row.provider)}）</b>
          </div>
        </div>

        <div className="cc-port-cta">
          {hasWxAppId ? (
            <button type="button" className="primary cc-port-primary" onClick={() => void props.onOpenMiniProgram()}>
              <Icon name="bolt" /> 打开「{jumpName}」去扫码
            </button>
          ) : null}
          <button type="button" className="softbtn cc-port-secondary" onClick={() => void copyPort()}>
            <Icon name="copy" /> 复制设备与插口号
          </button>
        </div>
      </section>

      <section className="card cc-note-card">
        <b>数据与时长说明</b>
        <p>已充时长由后端采集器按实际占用推算。「预计最多充 12 小时」为参考上界，实际拔枪时间可能更早，超过 12 小时的记录如实展示。</p>
      </section>
    </>
  )
}

function DetailView(props: {
  row: RowView
  favorites: ChargeFavorite[] | null
  subs: NotifySub[] | null
  notifyDisabled: boolean
  disableNotify: () => void
  onBack: () => void
  onToggleFavorite: (row: RowView) => Promise<void>
  onToggleSubscribe: (row: RowView) => Promise<void>
  onRefreshSubs: () => Promise<NotifySub[]>
  busyKey: string | null
  liveSupported: boolean
  liveStatus: ChargeLiveIslandStatus | null
  liveBusy: boolean
  onStartLiveIsland: (input: StartChargeLiveInput, portLabel: string) => Promise<void>
  onStopLiveIsland: () => Promise<void>
  onOpenPromotedGuide: () => void
  onPostPortSubscribed: (input: StartChargeLiveInput, portLabel: string, alreadyLive: boolean) => void
  toast: (message: string) => void
  backHandlerRef?: MutableRefObject<(() => boolean) | null>
}) {
  const { row, backHandlerRef } = props
  const [detail, setDetail] = useState<SiteDetail | null>(null)
  const [revision, setRevision] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [zoneTab, setZoneTab] = useState<'all' | 'north' | 'south'>('all')
  const [selectedPort, setSelectedPort] = useState<{ stationId: string; connectorId: string } | null>(null)
  const favKey = row.key
  const isFav = !!props.favorites?.some((f) => f.key === favKey)
  const isSubscribed = !!props.subs?.some((s) => s.favKey === favKey)
  const busy = props.busyKey === favKey

  useEffect(() => {
    if (!selectedPort) return
    window.scrollTo({ top: 0 })
    const el = document.getElementById('content')
    if (el) el.scrollTop = 0
  }, [selectedPort])

  useEffect(() => {
    if (!backHandlerRef) return
    backHandlerRef.current = () => {
      if (selectedPort) {
        setSelectedPort(null)
        return true
      }
      return false
    }
    return () => {
      backHandlerRef.current = null
    }
  }, [backHandlerRef, selectedPort])

  useEffect(() => {
    const campus = detectCampusFromText(row.stationName || row.name) ?? 'kaiyuan'
    const stationId = row.stationIds?.[0] || row.stationName || row.name
    trackChargeEvent('page_view', {
      page: 'app/station',
      campus,
      provider: row.provider,
      stationId
    })
    trackChargeEvent('station_view', {
      page: 'app/station',
      campus,
      provider: row.provider,
      stationId
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [row.key, row.provider, row.stationName, row.name])

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError('')
    data.chargeSiteDetail(row.stationName || row.name, row.provider)
      .then((site) => { if (alive) setDetail(site) })
      .catch((e) => { if (alive) setError(e?.message || '实时插口数据加载失败') })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [row.stationName, row.name, row.provider, revision])

  const devices = useMemo(() => detail?.devices ?? [], [detail])
  const { connectors, notice, deviceCount } = useMemo(() => sitePorts(detail ?? {}), [detail])
  const counts = useMemo(() => countByStatus(connectors), [connectors])
  const hasConnectors = connectors.length > 0

  const devicesWithPorts = useMemo(() => devices.filter((d) => (d.connectors?.length || 0) > 0), [devices])
  const hasNorth = useMemo(() => devicesWithPorts.some((d) => d.zone === 'north'), [devicesWithPorts])
  const hasSouth = useMemo(() => devicesWithPorts.some((d) => d.zone === 'south'), [devicesWithPorts])
  const hasDualZone = hasNorth && hasSouth

  const visibleDevices = useMemo(() => {
    if (!hasDualZone || zoneTab === 'all') return devicesWithPorts
    return devicesWithPorts.filter((d) => (zoneTab === 'north' ? !d.zone || d.zone === 'north' : d.zone === 'south'))
  }, [devicesWithPorts, hasDualZone, zoneTab])

  const jump = row.jump
  const jumpName = jump?.name || '对应小程序'
  const wxAppId = jump?.appId || ''

  const openMiniProgram = useCallback(async () => {
    trackChargeEvent('provider_jump', {
      page: selectedPort ? 'app/port' : 'app/station',
      campus: detectCampusFromText(row.stationName || row.name) ?? 'kaiyuan',
      provider: row.provider,
      stationId: selectedPort?.stationId || row.stationIds?.[0] || row.stationName || row.name,
      props: { target: jumpName }
    })
    if (!wxAppId || !await data.openExternal(`weixin://dl/business/?appid=${encodeURIComponent(wxAppId)}`)) {
      props.toast(`请在微信内搜索「${jumpName}」并扫码`)
    }
  }, [wxAppId, jumpName, props, selectedPort, row.stationName, row.name, row.provider, row.stationIds])

  const copyStation = async () => {
    const text = `${row.stationName || row.name}（${row.providerName || providerLabel(row.provider)}）${row.stationIds?.join(' / ') || ''}`
    try {
      await navigator.clipboard.writeText(text)
      props.toast('已复制楼栋与设备号')
    } catch (_) {
      props.toast('复制失败，请手动选择文本')
    }
  }

  const navigate = async (provider: 'amap' | 'baidu') => {
    const campus = detectCampusFromText(row.stationName) ?? 'kaiyuan'
    const center = resolveStationCoord(row, getCampusChargerCenters(campus)) ?? undefined
    const app = provider === 'amap' ? buildAmapAppUrl : buildBaiduAppUrl
    const web = provider === 'amap' ? buildExternalNavUrl : buildBaiduWebNavUrl
    if (!await data.openExternal(app(row.name, center, campus)) && !await data.openExternal(web(row.name, center, campus))) {
      props.toast('无法打开地图，请复制楼栋名搜索')
    }
  }

  const activePortEntry = useMemo(() => {
    if (!selectedPort) return null
    const dev = devices.find((d) => String(d.stationId) === selectedPort.stationId)
    const conn = dev?.connectors?.find((c) => String(c.connectorId) === selectedPort.connectorId)
    return dev && conn ? { device: dev, connector: conn } : null
  }, [selectedPort, devices])

  if (activePortEntry) {
    return (
      <PortDetailView
        row={row}
        device={activePortEntry.device}
        connector={activePortEntry.connector}
        subs={props.subs}
        notifyDisabled={props.notifyDisabled}
        disableNotify={props.disableNotify}
        refreshing={loading}
        onRefresh={() => setRevision((v) => v + 1)}
        onBack={() => setSelectedPort(null)}
        onRefreshSubs={props.onRefreshSubs}
        onOpenMiniProgram={openMiniProgram}
        liveSupported={props.liveSupported}
        liveStatus={props.liveStatus}
        liveBusy={props.liveBusy}
        onStartLiveIsland={props.onStartLiveIsland}
        onStopLiveIsland={props.onStopLiveIsland}
        onOpenPromotedGuide={props.onOpenPromotedGuide}
        onPostPortSubscribed={props.onPostPortSubscribed}
        toast={props.toast}
      />
    )
  }

  const freeTotal = detail?.freePorts ?? row.free
  const chargingTotal = detail?.chargingPorts ?? counts.CHARGING
  const totalPorts = detail?.totalPorts ?? row.total
  const offlineFaultTotal = hasConnectors
    ? counts.OFFLINE + counts.FAULT + counts.UNKNOWN
    : Math.max(0, totalPorts - freeTotal - chargingTotal)

  return (
    <>
      <PageHeader
        title={row.name}
        sub={`${row.providerName || providerLabel(row.provider)}${row.zoneLabel ? ` · ${row.zoneLabel}` : ''} · ${distanceLabel(row.distance)}`}
        eyebrow="CHARGING DETAIL"
        refreshing={loading}
        onRefresh={() => setRevision((v) => v + 1)}
        onBack={props.onBack}
      />

      <section className="card cc-site-summary">
        <div className="cc-site-meta">
          <div className="cc-row-head">
            <span className={`cc-prov-tag is-${providerTone(row.provider)}`}>
              {row.providerName || providerLabel(row.provider)}
            </span>
            {row.provider === 'isfdz' ? <span className="cc-meta-pill">快充兼容</span> : null}
            <span className="cc-dist-tag">
              <Icon name="pin" />
              <span>{distanceLabel(row.distance)}</span>
            </span>
          </div>
        </div>

        <div className="cc-capacity-bar">
          <span>{deviceCount || row.devices} 台设备 · 共 {totalPorts} 个充电口</span>
          {detail?.generatedAt ? <small>更新于 {formatClock(detail.generatedAt)}</small> : null}
        </div>

        <div className="cc-site-kpis">
          <div className="cc-site-kpi is-free">
            <strong>{freeTotal}</strong>
            <small>空闲可用</small>
          </div>
          <div className="cc-site-kpi is-charging">
            <strong>{chargingTotal}</strong>
            <small>正在充电</small>
          </div>
          <div className="cc-site-kpi is-offline">
            <strong>{offlineFaultTotal}</strong>
            <small>故障/离线</small>
          </div>
        </div>
      </section>

      {error ? (
        <p className="card cc-coverage" role="alert">
          {error}。当前显示{detail ? '上次详情' : '列表统计'}，请刷新重试。
        </p>
      ) : null}
      {detail && notice ? <p className="card cc-coverage">{notice}</p> : null}

      <div className="cc-actions">
        <button
          type="button"
          className={`chip${isFav ? ' selected' : ''}`}
          disabled={busy || !props.favorites}
          onClick={() => void props.onToggleFavorite(row)}
        >
          <Icon name="heart" /> {!props.favorites ? '收藏未同步' : isFav ? '已收藏' : '收藏楼栋'}
        </button>
        <button
          type="button"
          className={`chip${isSubscribed ? ' selected' : ''}`}
          disabled={busy || !props.subs || props.notifyDisabled}
          onClick={() => void props.onToggleSubscribe(row)}
        >
          <Icon name="bell" /> {props.notifyDisabled ? '提醒未启用' : !props.subs ? '提醒未同步' : isSubscribed ? '已订阅提醒' : '空了提醒我一次'}
        </button>
        <button type="button" className="chip" onClick={() => void copyStation()}>
          <Icon name="copy" /> 复制楼栋与设备号
        </button>
        <button type="button" className="chip" onClick={() => void navigate('amap')}>高德步行导航</button>
        <button type="button" className="chip" onClick={() => void navigate('baidu')}>百度步行导航</button>
      </div>

      {loading && !detail ? <p className="footer-note">正在获取实时插口数据…</p> : null}

      {hasConnectors ? (
        <>
          <div className="card cc-legend" aria-label="状态图例">
            <span className="cc-legend-item">
              <i className="cc-dot" style={{ background: STATUS_COLORS.AVAILABLE }} aria-hidden="true" />
              <span>空闲 (可扫码)</span>
            </span>
            <span className="cc-legend-item">
              <i className="cc-dot" style={{ background: STATUS_COLORS.CHARGING }} aria-hidden="true" />
              <span>占用中 · 柱高=时长</span>
            </span>
            <span className="cc-legend-item">
              <i className="cc-dot" style={{ background: STATUS_COLORS.OFFLINE }} aria-hidden="true" />
              <span>故障/离线</span>
            </span>
          </div>

          {hasDualZone ? (
            <div className="cc-zone-bar">
              <LiquidSegmented
                ariaLabel="按方位筛选设备"
                size="sm"
                value={zoneTab}
                onChange={(v) => setZoneTab(v as 'all' | 'north' | 'south')}
                options={[
                  { value: 'all', label: '全部区域' },
                  { value: 'north', label: '北侧区' },
                  { value: 'south', label: '南侧区' }
                ]}
              />
            </div>
          ) : null}

          <div className="cc-device-list">
            {visibleDevices.map((dev, idx) => (
              <PortBarGrid
                key={`${dev.stationId}:${idx}`}
                device={dev}
                onSelectPort={(d, c) =>
                  setSelectedPort({ stationId: String(d.stationId), connectorId: String(c.connectorId) })
                }
              />
            ))}
          </div>

          <p className="footer-note">
            共 {connectors.length} 个插口 · 空闲 {counts.AVAILABLE} · 充电中 {counts.CHARGING} · 故障{' '}
            {counts.FAULT} · 离线 {counts.OFFLINE} · 点击任意插口查看 12 小时进度与单口提醒
          </p>
        </>
      ) : null}

      <div className="card cc-jump-card">
        <div style={{ flex: 1, minWidth: 0 }}>
          <b style={{ fontSize: 14 }}>去扫码充电</b>
          <small style={{ display: 'block', marginTop: 3 }}>在 {jumpName} 小程序扫码</small>
        </div>
        {wxAppId ? (
          <button type="button" className="softbtn" onClick={() => void openMiniProgram()}>
            <Icon name="external" /> 打开小程序
          </button>
        ) : (
          <small style={{ color: 'var(--ik-grey)', flexShrink: 0 }}>请到 {jumpName} 小程序扫码</small>
        )}
      </div>
    </>
  )
}

export function ChargersPage(props: {
  view: NonNullable<ReturnType<typeof chargerView>>
  refreshing: boolean
  onRefresh: () => void
  onBack: () => void
  toast: (message: string) => void
  openKey: string | null
  onOpenKey: (key: string | null) => void
  refreshError?: string
  backHandlerRef?: MutableRefObject<(() => boolean) | null>
  /** 与矢量地图共享的实时 WGS-84 GPS 位置 [lng, lat] */
  userLocation?: [number, number] | null
  locating?: boolean
  onLocate?: () => void
}) {
  const { view, openKey, onOpenKey, userLocation, backHandlerRef } = props
  const backend = supportsChargeBackend()
  const liveSupported = isChargeLiveIslandSupported()
  const [filter, setFilter] = useState('all')
  const [sort, setSort] = useState<SortMode>('distance')
  const [query, setQuery] = useState('')
  const [favorites, setFavorites] = useState<ChargeFavorite[] | null>(null)
  const [subs, setSubs] = useState<NotifySub[] | null>(null)
  const [notifyDisabled, setNotifyDisabled] = useState(false)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [liveStatus, setLiveStatus] = useState<ChargeLiveIslandStatus | null>(null)
  const [liveBusy, setLiveBusy] = useState(false)
  const [guideModal, setGuideModal] = useState<ChargeGuideModalState>(null)
  const detailBackRef = useRef<(() => boolean) | null>(null)

  const refreshLiveStatus = useCallback(async () => {
    if (!liveSupported) return null
    const st = await getChargeLiveIslandStatus()
    setLiveStatus(st)
    return st
  }, [liveSupported])

  useEffect(() => {
    if (!liveSupported) return
    void refreshLiveStatus()
    const onVis = () => {
      if (document.visibilityState === 'visible') void refreshLiveStatus()
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [liveSupported, refreshLiveStatus])

  useEffect(() => {
    if (!backHandlerRef) return
    backHandlerRef.current = () => {
      if (guideModal) {
        setGuideModal(null)
        return true
      }
      return detailBackRef.current?.() ?? false
    }
    return () => {
      backHandlerRef.current = null
    }
  }, [backHandlerRef, guideModal])

  const handleEnableBackgroundPoll = useCallback(async (): Promise<boolean> => {
    if (!liveSupported) return false
    setLiveBusy(true)
    try {
      const perm = await requestChargeLivePermission()
      setLiveStatus(perm)
      if (!perm.notificationsEnabled || !perm.permissionGranted) {
        setGuideModal({ kind: 'live_permission', reason: 'bg' })
        return false
      }
      const next = await setChargeBackgroundPoll(true)
      setLiveStatus(next)
      props.toast('已开启 15 分钟后台空闲轮询')
      return true
    } catch (e: any) {
      props.toast(String(e?.message || '开启后台轮询失败，请稍后重试'))
      return false
    } finally {
      setLiveBusy(false)
    }
  }, [liveSupported, props])

  const handleStartLiveIsland = useCallback(
    async (input: StartChargeLiveInput, portLabel: string, alsoEnableBgPoll = false) => {
      if (!liveSupported) return
      setLiveBusy(true)
      try {
        const perm = await requestChargeLivePermission()
        setLiveStatus(perm)
        if (!perm.notificationsEnabled || !perm.permissionGranted) {
          setGuideModal({ kind: 'live_permission', reason: 'live' })
          return
        }
        let next = await startChargeLiveIsland(input)
        if (alsoEnableBgPoll && !next.backgroundPollEnabled) {
          next = await setChargeBackgroundPoll(true).catch(() => next)
        }
        setLiveStatus(next)
        if (next.started === false) {
          props.toast('灵动岛启动失败，请检查系统通知设置')
          setGuideModal({ kind: 'live_permission', reason: 'live' })
          return
        }
        props.toast(`已开启 ${portLabel} 号口灵动岛实况`)
        const permGuide = resolveLiveIslandPermissionGuide(next)
        if (permGuide === 'live_promoted') {
          setGuideModal({ kind: 'live_promoted' })
        } else {
          setGuideModal(null)
        }
      } catch (e: any) {
        props.toast(String(e?.message || '充电实况启动失败，请稍后重试'))
      } finally {
        setLiveBusy(false)
      }
    },
    [liveSupported, props]
  )

  const handleStopLiveIsland = useCallback(async () => {
    if (!liveSupported) return
    setLiveBusy(true)
    try {
      const next = await stopChargeLiveIsland()
      setLiveStatus(next)
      props.toast('已关闭充电灵动岛实况')
    } catch (e: any) {
      props.toast(String(e?.message || '关闭充电实况失败，请稍后重试'))
    } finally {
      setLiveBusy(false)
    }
  }, [liveSupported, props])

  const handlePostPortSubscribed = useCallback(
    (input: StartChargeLiveInput, portLabel: string, alreadyLive: boolean) => {
      if (!liveSupported) return
      void refreshLiveStatus().then((st) => {
        if (!st) return
        const guide = resolvePostSubscribeGuide(st, {
          kind: 'port',
          portStatus: input.status,
          isAlreadyLiveOnPort: alreadyLive
        })
        if (guide === 'subscribe_port') {
          setGuideModal({
            kind: 'subscribe_port',
            portInput: input,
            portLabel,
            stationLabel: input.displayName || input.stationName
          })
        } else if (guide === 'subscribe_bg') {
          setGuideModal({
            kind: 'subscribe_bg',
            title: '开启后台空闲提醒',
            stationLabel: `${input.displayName || input.stationName} · ${portLabel} 号口`
          })
        }
      })
    },
    [liveSupported, refreshLiveStatus]
  )

  const refreshFavorites = useCallback(async () => {
    const saved = await data.chargeFavorites()
    setFavorites(saved)
    return saved
  }, [])
  const refreshSubs = useCallback(async () => {
    const saved = await data.chargeNotifySubs()
    setSubs(saved)
    setNotifyDisabled(false)
    return saved
  }, [])
  const refreshActions = useCallback(() => {
    if (!backend) return
    void refreshFavorites().catch(() => setFavorites(null))
    void refreshSubs().catch((e) => {
      setSubs(null)
      setNotifyDisabled(e?.code === 'NOTIFY_DISABLED')
    })
  }, [backend, refreshFavorites, refreshSubs])
  useEffect(refreshActions, [refreshActions])

  const favKeys = useMemo(() => new Set(favorites?.map((f) => f.key)), [favorites])
  const subKeys = useMemo(() => new Set(subs?.map((s) => s.favKey)), [subs])

  const handleToggleFavorite = useCallback(
    async (row: RowView) => {
      const favKey = row.key
      if (!isValidFavKey(favKey)) {
        props.toast('该楼栋缺少有效标识，无法收藏')
        return
      }
      const wasFav = favKeys.has(favKey)
      setBusyKey(favKey)
      try {
        if (wasFav) await data.chargeRemoveFavorite(favKey)
        else
          await data.chargeAddFavorite({
            key: favKey,
            provider: row.provider,
            providerName: row.providerName,
            name: row.stationName || row.name,
            areaId: row.areaId,
            stationIds: row.stationIds
          })
        // 回读确认，不只改本地 state
        const saved = await refreshFavorites()
        if (saved.some((f) => f.key === favKey) === wasFav) {
          throw new Error('收藏状态未同步，请刷新确认')
        }
        props.toast(wasFav ? '已取消收藏' : '已收藏该站点')
        trackChargeEvent(wasFav ? 'favorite_remove' : 'favorite_add', {
          page: openKey ? 'app/station' : 'app/chargers',
          campus: detectCampusFromText(row.stationName || row.name) ?? 'kaiyuan',
          provider: row.provider,
          stationId: row.stationIds?.[0] || row.stationName || row.name
        })
      } catch (e: any) {
        props.toast(String(e?.message || '操作失败，请稍后再试'))
      } finally {
        setBusyKey(null)
      }
    },
    [favKeys, refreshFavorites, props, openKey]
  )

  const handleToggleSubscribe = useCallback(
    async (row: RowView) => {
      const favKey = row.key
      if (!isValidFavKey(favKey)) {
        props.toast('该楼栋缺少有效标识，无法订阅提醒')
        return
      }
      const wasSub = subKeys.has(favKey)
      setBusyKey(favKey)
      try {
        if (wasSub) await data.chargeRemoveNotifySub(favKey)
        else
          await data.chargeAddNotifySub({
            key: favKey,
            provider: row.provider,
            name: row.stationName || row.name,
            areaId: row.areaId,
            stationIds: row.stationIds,
            kind: 'station'
          })
        const saved = await refreshSubs()
        if (saved.some((s) => s.favKey === favKey) === wasSub) {
          throw new Error('提醒状态未同步，请刷新确认')
        }
        props.toast(wasSub ? '已关闭该站点提醒' : '已订阅「空闲了提醒我一次」')
        if (!wasSub) {
          trackChargeEvent('notify_subscribe', {
            page: openKey ? 'app/station' : 'app/chargers',
            campus: detectCampusFromText(row.stationName || row.name) ?? 'kaiyuan',
            provider: row.provider,
            stationId: row.stationIds?.[0] || row.stationName || row.name,
            props: { kind: 'station' }
          })
        }
        if (!wasSub && liveSupported) {
          void refreshLiveStatus().then((st) => {
            if (!st) return
            const guide = resolvePostSubscribeGuide(st, { kind: 'station' })
            if (guide === 'subscribe_bg') {
              setGuideModal({
                kind: 'subscribe_bg',
                title: '开启后台空闲提醒',
                stationLabel: row.name
              })
            }
          })
        }
      } catch (e: any) {
        if (e?.code === 'NOTIFY_DISABLED') setNotifyDisabled(true)
        props.toast(String(e?.message || '提醒订阅失败，请稍后再试'))
      } finally {
        setBusyKey(null)
      }
    },
    [subKeys, refreshSubs, props, liveSupported, refreshLiveStatus, openKey]
  )

  const resolvedRows = useMemo(() => {
    if (!userLocation) return view.rows
    return view.rows.map((row) => {
      const coord = resolveStationCoord(row, ALL_CALIBRATED_CHARGER_CENTERS)
      const liveDist = coord ? haversineMeters(userLocation, coord) : null
      return liveDist === null ? row : { ...row, distance: liveDist }
    })
  }, [view.rows, userLocation])

  const freeSiteCount = useMemo(() => resolvedRows.filter((r) => r.free > 0).length, [resolvedRows])
  const favFreeRows = useMemo(
    () => (backend ? resolvedRows.filter((r) => favKeys.has(r.key) && r.free > 0) : []),
    [backend, resolvedRows, favKeys]
  )
  const favFreePorts = useMemo(
    () => favFreeRows.reduce((sum, r) => sum + r.free, 0),
    [favFreeRows]
  )

  const rows = useMemo(() => {
    const all: StationRow[] = resolvedRows.map((row) => ({
      key: row.key || '',
      provider: row.provider || '',
      providerName: row.providerName || providerLabel(row.provider || ''),
      name: row.name,
      rawName: row.stationName || row.name,
      areaId: row.areaId || '',
      zone: undefined,
      zoneLabel: row.zoneLabel,
      stationIds: row.stationIds || [],
      deviceCount: row.devices,
      totalPorts: row.total,
      freePorts: row.free,
      chargingPorts: row.charging,
      maxElapsedMinutes: row.maxElapsedMinutes ?? null,
      distanceMeters: row.distance ?? null,
      lat: row.lat ?? null,
      lng: row.lng ?? null,
      connectors: row.connectors || [],
      jump: row.jump ?? null,
      online: false,
      full: Boolean(row.full)
    }))
    const keyword = query.trim().toLowerCase()
    const filtered = all.filter((row) => {
      if (filter === 'free' && row.freePorts <= 0) return false
      if (filter === 'fav' && !favKeys.has(row.key)) return false
      if (filter !== 'all' && filter !== 'free' && filter !== 'fav' && row.provider !== filter) return false
      if (keyword && !`${row.name} ${row.providerName}`.toLowerCase().includes(keyword)) return false
      return true
    })
    const sorted = sortRows(filtered, sort)
    // 默认距离排序时常用收藏置顶（对齐小程序习惯）
    if (sort === 'distance' && filter === 'all' && favKeys.size > 0) {
      const pinned = sorted.filter((r) => favKeys.has(r.key))
      const others = sorted.filter((r) => !favKeys.has(r.key))
      return [...pinned, ...others]
    }
    return sorted
  }, [resolvedRows, filter, sort, query, favKeys])

  const openRow = backend && openKey ? resolvedRows.find((r) => r.key === openKey) : null

  useEffect(() => {
    if (openRow) return
    trackChargeEvent('page_view', { page: 'app/chargers' })
  }, [openRow])

  useEffect(() => {
    const keyword = query.trim()
    if (!keyword || openRow) return
    const timer = window.setTimeout(() => {
      trackChargeEvent('search', {
        page: 'app/chargers',
        props: { keyword: keyword.slice(0, 32), resultCount: rows.length }
      })
    }, 700)
    return () => window.clearTimeout(timer)
  }, [query, rows.length, openRow])

  const renderGuideModal = () => {
    if (!guideModal) return null
    if (guideModal.kind === 'subscribe_bg') {
      const notifReady = Boolean(liveStatus?.notificationsEnabled && liveStatus?.permissionGranted)
      return (
        <Modal title={guideModal.title} onClose={() => setGuideModal(null)}>
          <p className="bodycopy">
            已订阅{guideModal.stationLabel ? `「${guideModal.stationLabel}」` : ''}空闲提醒。当前仅在打开科小喵时每 60 秒检查，切出应用后将无法自动收到提醒。
          </p>
          <div className="cc-guide-list">
            <div className="cc-guide-item">
              <span>系统通知权限</span>
              <b>{notifReady ? '已开启' : '待授权'}</b>
            </div>
            <div className="cc-guide-item">
              <span>后台空闲轮询</span>
              <b>每 15 分钟自动检查</b>
            </div>
          </div>
          <p className="bodycopy" style={{ marginTop: 8, color: 'var(--ik-grey)', fontSize: 12 }}>
            提示：如果需要更及时（每 5 分钟）并展示状态栏进度，可点进任意充电中的插口开启「灵动岛实况」。
          </p>
          <div className="cc-guide-actions">
            <button
              type="button"
              className="primary"
              disabled={liveBusy}
              onClick={() => {
                void handleEnableBackgroundPoll().then((ok) => {
                  if (ok) setGuideModal(null)
                })
              }}
            >
              {liveBusy ? '正在开启…' : '立即开启后台轮询'}
            </button>
            <button type="button" className="softbtn" onClick={() => setGuideModal(null)}>
              暂不开启
            </button>
          </div>
        </Modal>
      )
    }
    if (guideModal.kind === 'subscribe_port') {
      const bgOff = !liveStatus?.backgroundPollEnabled
      return (
        <Modal title="同步开启充电灵动岛？" onClose={() => setGuideModal(null)}>
          <p className="bodycopy">
            已订阅「{guideModal.stationLabel} · {guideModal.portLabel} 号口」的空闲提醒。该口当前正在充电，建议同步开启灵动岛实况：
          </p>
          <div className="cc-guide-list">
            <div className="cc-guide-item">
              <span>实况展示</span>
              <b>{liveStatus?.sdkInt && liveStatus.sdkInt >= 36 ? 'Android 16 实况胶囊 + 进度条' : '通知栏常驻进度条'}</b>
            </div>
            <div className="cc-guide-item">
              <span>检测频率</span>
              <b>每 5 分钟查一次，空闲后自动提醒并关闭</b>
            </div>
          </div>
          <div className="cc-guide-actions">
            <button
              type="button"
              className="primary"
              disabled={liveBusy}
              onClick={() => void handleStartLiveIsland(guideModal.portInput, guideModal.portLabel, true)}
            >
              {liveBusy ? '正在启动…' : '开启灵动岛实况（推荐）'}
            </button>
            {bgOff ? (
              <button
                type="button"
                className="softbtn"
                disabled={liveBusy}
                onClick={() => {
                  void handleEnableBackgroundPoll().then((ok) => {
                    if (ok) setGuideModal(null)
                  })
                }}
              >
                仅开启 15 分钟后台轮询
              </button>
            ) : null}
            <button type="button" className="softbtn" onClick={() => setGuideModal(null)}>
              暂不开启
            </button>
          </div>
        </Modal>
      )
    }
    if (guideModal.kind === 'live_permission') {
      return (
        <Modal title="需要开启系统通知权限" onClose={() => setGuideModal(null)}>
          <p className="bodycopy">
            {guideModal.reason === 'bg'
              ? '后台空闲提醒需要系统通知权限，才能在发现空口时及时推送到通知栏。'
              : '充电灵动岛实况依赖系统通知权限在状态栏与通知栏展示实时充电进度。'}
          </p>
          <p className="bodycopy" style={{ marginTop: 6, color: 'var(--ik-grey)', fontSize: 12 }}>
            请在跳转后的系统设置中打开「允许通知」，返回后再次点击即可生效。
          </p>
          <div className="cc-guide-actions">
            <button
              type="button"
              className="primary"
              onClick={() => {
                setGuideModal(null)
                void openChargeNotificationSettings()
              }}
            >
              前往系统通知设置
            </button>
            <button type="button" className="softbtn" onClick={() => setGuideModal(null)}>
              稍后再说
            </button>
          </div>
        </Modal>
      )
    }
    return (
      <Modal title="开启 Android 16 实况胶囊" onClose={() => setGuideModal(null)}>
        <p className="bodycopy">
          充电实况已在通知栏启动。如需在切回桌面或其他应用时于顶部状态栏显示实况胶囊，请在系统设置中允许本应用的「实况通知 / 实时更新」权限。
        </p>
        <div className="cc-guide-actions">
          <button
            type="button"
            className="primary"
            onClick={() => {
              setGuideModal(null)
              void openChargeLiveSettings()
            }}
          >
            去开启实况胶囊权限
          </button>
          <button type="button" className="softbtn" onClick={() => setGuideModal(null)}>
            知道了
          </button>
        </div>
      </Modal>
    )
  }

  if (openRow) {
    return (
      <>
        <DetailView
          key={openRow.key}
          row={openRow}
          notifyDisabled={notifyDisabled}
          disableNotify={() => setNotifyDisabled(true)}
          favorites={favorites}
          subs={subs}
          onBack={() => onOpenKey(null)}
          onToggleFavorite={handleToggleFavorite}
          onToggleSubscribe={handleToggleSubscribe}
          onRefreshSubs={refreshSubs}
          busyKey={busyKey}
          liveSupported={liveSupported}
          liveStatus={liveStatus}
          liveBusy={liveBusy}
          onStartLiveIsland={(input, portLabel) => handleStartLiveIsland(input, portLabel, false)}
          onStopLiveIsland={handleStopLiveIsland}
          onOpenPromotedGuide={() => setGuideModal({ kind: 'live_promoted' })}
          onPostPortSubscribed={handlePostPortSubscribed}
          toast={props.toast}
          backHandlerRef={detailBackRef}
        />
        {renderGuideModal()}
      </>
    )
  }

  // 区分「本机离线缓存/刷新失败」与「服务端返回 stale=true 缓存延迟」，两者都如实展示
  const isLocalCache = Boolean(view.localCache || props.refreshError || (!backend && view.stale))
  const isBackendStale = Boolean(backend && view.stale && !isLocalCache)
  const syncClock = formatClock(view.at)

  const toRowView = (row: StationRow): RowView => ({
    name: row.name,
    key: row.key,
    provider: row.provider,
    providerName: row.providerName,
    areaId: row.areaId,
    stationName: row.rawName,
    zoneLabel: row.zoneLabel,
    stationIds: row.stationIds,
    free: row.freePorts,
    total: row.totalPorts,
    charging: row.chargingPorts,
    devices: row.deviceCount,
    distance: row.distanceMeters ?? null,
    maxElapsedMinutes: row.maxElapsedMinutes,
    full: row.full,
    connectors: row.connectors,
    jump: row.jump ?? null,
    lat: row.lat,
    lng: row.lng,
    percent: row.totalPorts ? Math.round((row.freePorts / row.totalPorts) * 100) : 0
  })

  return (
    <>
      <PageHeader
        title="充电桩"
        sub={`空闲 ${view.free} / ${view.total} · ${rows.length} 座站点`}
        eyebrow="CHARGING PILES"
        refreshing={props.refreshing}
        onRefresh={() => {
          props.onRefresh()
          refreshActions()
        }}
        onBack={props.onBack}
      />

      {isLocalCache ? (
        <p className="card cc-coverage" role="status">
          {props.refreshError || view.error || '网络刷新失败'}，当前显示本机离线缓存。
        </p>
      ) : isBackendStale ? (
        <p className="card cc-coverage" role="status">
          后端部分平台采集延迟，当前显示服务端上次同步数据。
        </p>
      ) : null}

      {liveSupported && subs && subs.length > 0 && liveStatus && (!liveStatus.backgroundPollEnabled || !liveStatus.notificationsEnabled || !liveStatus.permissionGranted) ? (
        <button
          type="button"
          className="card cc-fav-banner cc-guide-banner"
          onClick={() => {
            haptic('light')
            setGuideModal({ kind: 'subscribe_bg', title: '开启后台空闲提醒' })
          }}
        >
          <span className="cc-fav-banner-icon" aria-hidden="true">
            <Icon name="bell" />
          </span>
          <span className="cc-fav-banner-copy">
            <b>已订阅 {subs.length} 个空闲提醒 · 后台轮询未开启</b>
            <small>点此引导开启 15 分钟后台检测与通知权限，切出应用也能收到提醒</small>
          </span>
          <Icon name="arrow" />
        </button>
      ) : null}

      {favFreeRows.length > 0 ? (
        <button
          type="button"
          className="card cc-fav-banner"
          onClick={() => {
            haptic('light')
            setFilter('fav')
          }}
        >
          <span className="cc-fav-banner-icon" aria-hidden="true">
            <Icon name="bolt" />
          </span>
          <span className="cc-fav-banner-copy">
            <b>你收藏的站点现在有空闲</b>
            <small>
              {favFreeRows.slice(0, 2).map((r) => r.name).join('、')}
              {favFreeRows.length > 2 ? ` 等 ${favFreeRows.length} 处` : ''} · 共 {favFreePorts} 个空闲口
            </small>
          </span>
          <Icon name="arrow" />
        </button>
      ) : null}

      <div className="cc-kpi-grid cc-stats" aria-label="全校充电总览">
        <div className="card cc-kpi-card">
          <strong>{view.points}</strong>
          <small>充电站</small>
        </div>
        <div className="card cc-kpi-card">
          <strong>{view.total}</strong>
          <small>总接口</small>
        </div>
        <div className="card cc-kpi-card is-free">
          <strong>{view.free}</strong>
          <small>空闲中</small>
        </div>
        <div className="card cc-kpi-card is-charging">
          <strong>{view.charging}</strong>
          <small>充电中</small>
        </div>
      </div>

      <div className="cc-telemetry" aria-label="同步状态">
        <span className="cc-telemetry-left">
          <i
            className={`cc-pulse-dot ${isLocalCache ? 'is-offline' : isBackendStale ? 'is-stale' : 'is-online'}`}
            aria-hidden="true"
          />
          <span>
            {isLocalCache ? '本地离线缓存' : isBackendStale ? '服务端缓存延迟' : '电桩遥测在线'}
          </span>
          {syncClock ? <small>· 更新于 {syncClock}</small> : null}
          {!isLocalCache && view.ageSec != null ? <small>· {view.ageSec}s 前采集</small> : null}
        </span>
        <small className="cc-telemetry-dev">{view.devices} 台设备</small>
      </div>

      <div className="notice-search cc-search" role="search">
        <span className="notice-search-icon" aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.currentTarget.value)}
          placeholder="搜索楼栋，如 乾园8 / 菁园"
          aria-label="搜索充电楼栋"
        />
      </div>

      <div className="filterbar cc-filters" role="group" aria-label="运营商筛选">
        {backend ? (
          <button
            type="button"
            className={`chip cc-chip${filter === 'fav' ? ' selected is-fav-chip' : ' is-fav-idle'}`}
            onClick={() => {
              haptic('light')
              setFilter('fav')
            }}
          >
            <Icon name="heart" />
            <span>常用收藏</span>
            {favorites && favorites.length > 0 ? <em className="cc-chip-count">{favorites.length}</em> : null}
          </button>
        ) : null}

        <button
          type="button"
          className={`chip cc-chip${filter === 'all' ? ' selected' : ''}`}
          onClick={() => {
            haptic('light')
            setFilter('all')
          }}
        >
          <span>全部</span>
        </button>

        <button
          type="button"
          className={`chip cc-chip${filter === 'free' ? ' selected' : ''}`}
          onClick={() => {
            haptic('light')
            setFilter('free')
          }}
        >
          <span>有空闲</span>
          {freeSiteCount > 0 ? <em className="cc-chip-count is-orange">{freeSiteCount}</em> : null}
        </button>

        {backend
          ? PROVIDER_ORDER.map((id) => (
              <button
                key={id}
                type="button"
                className={`chip cc-chip${filter === id ? ' selected' : ''}`}
                onClick={() => {
                  haptic('light')
                  setFilter(id)
                }}
              >
                <i className={`cc-chip-dot is-${id}`} aria-hidden="true" />
                <span>{PROVIDER_META[id].label}</span>
              </button>
            ))
          : null}
      </div>

      <div className="cc-sort-row">
        <span className="cc-sort-label">排序</span>
        <LiquidSegmented
          ariaLabel="排序方式"
          size="sm"
          value={sort}
          onChange={(next) => setSort(next as SortMode)}
          options={SORT_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
        />
        {props.onLocate ? (
          <button
            type="button"
            className={`chip cc-locate-btn${userLocation ? ' selected' : ''}`}
            disabled={props.locating}
            onClick={() => {
              haptic('light')
              props.onLocate?.()
            }}
          >
            <Icon name="pin" />
            <span>{props.locating ? '定位中…' : userLocation ? '已定位' : '定位测距'}</span>
          </button>
        ) : null}
      </div>

      {filter === 'fav' && !favorites ? (
        <Empty title="收藏暂未同步" sub="请点击右上角刷新重试。" icon="heart" />
      ) : rows.length === 0 ? (
        <Empty title="没有匹配的楼栋" sub="换个关键词或筛选条件试试。" icon="bolt" />
      ) : (
        <div className="cc-station-list">
          {rows.map((row, index) => {
            const rv = toRowView(row)
            return (
              <StationCard
                key={row.key || `${row.provider}:${row.name}:${index}`}
                row={rv}
                backend={backend}
                isFav={favKeys.has(row.key)}
                isSubscribed={subKeys.has(row.key)}
                favReady={favorites !== null}
                subReady={subs !== null}
                notifyDisabled={notifyDisabled}
                busy={busyKey === row.key}
                onOpen={
                  backend && row.key
                    ? () => {
                        haptic('light')
                        onOpenKey(row.key)
                      }
                    : undefined
                }
                onToggleFavorite={() => void handleToggleFavorite(rv)}
                onToggleSubscribe={() => void handleToggleSubscribe(rv)}
              />
            )
          })}
        </div>
      )}

      <p className="footer-note">
        {backend ? '数据来自自建充电后端' : '桌面端充电数据'}
        {isLocalCache ? '（本地离线缓存）' : isBackendStale ? '（服务端缓存）' : ''}
        {!isLocalCache && view.ageSec != null ? ` · ${view.ageSec}s 前采集` : ''}
      </p>
      {renderGuideModal()}
    </>
  )
}
