import { useEffect, useRef, useState } from 'react'
import type { Ref } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '../icons'
import { haptic } from '../haptics'
import { useAndroidBack } from '../hooks'
import { readDauEnabled, writeDauEnabled } from '../lib/dau'
import {
  buildDiagnosticReport,
  buildGitHubIssueUrl,
  clearDiagnosticLogs,
  readDiagnosticLogs
} from '../lib/diagnostics'
import { data, supportsSaveImageToGallery } from '../api'
import { PushSettingsView } from '../components/PushSettingsView'
import { WidgetSettingsView } from '../components/WidgetSettingsView'
import { AppGlassButton, AppHeader } from '../components/AppGlassKit'
import { LiquidSegmented } from '../components/LiquidSegmented'
import { SponsorBoard, useChargeSponsorBoard } from '../components/SponsorBoard'
import { saveImageAssetToGallery } from '../components/ContributorSupport'
import { Modal } from '../components/ui'
import { CONTRIBUTORS, getContributor, type ContributorId } from '../contributors'
import type { NativePushPrefs, NativePushScheduleItem } from '../android/lib/native-push'
import { isAndroidWidgetSupported, type WidgetSnapshot } from '../android/lib/campus-widget'
import {
  DEFAULT_SPONSORS_MANIFEST,
  SPONSORS,
  fetchRemoteSponsors,
  readCachedSponsors,
  type SponsorsManifest
} from '../sponsors'
import appIconUrl from '../assets/app-icon.png'
import qqGroupQrImg from '../assets/qq-group-qr.jpg'
import type { Theme } from '../theme'
import type { SessionStatus } from '../types'
import './profile-system.css'

export type ProfileSubPage = 'root' | 'about' | 'privacy' | 'support' | 'feedback' | 'notifications' | 'widgets' | 'security' | 'charge-device'

const QQ_GROUP_NAME = '科小喵校园助手交流群'
const QQ_GROUP_NUMBER = '1091433495'

const themeLabels: Record<Theme, string> = {
  light: '浅色',
  dark: '深色',
  system: '跟随系统'
}
const repository = 'asweopqvcbmbko-cmyk/kexiaomiao'

type ProfileProps = {
  status: SessionStatus | null
  week: number
  term: string
  theme: Theme
  lastSync: string
  refreshing: boolean
  syncMessage?: string
  onRefresh: () => void
  onLogin: () => void
  onClearCache: () => void
  onClearCred: () => void
  onOpenTheme: () => void
  onChangeTheme: (t: Theme) => void
  onOpenAbout?: () => void
  onOpenUpdateSettings: () => void
  appVersionName?: string
  hasUpdate?: boolean
  demoMode?: boolean
  onReplayOnboarding: () => void
  onOpenExternal?: (url: string) => void
  onOpenGuide?: () => void
  onToast?: (msg: string) => void
  chaoxingSupported?: boolean
  chaoxingLoggedIn?: boolean
  onLogoutChaoxing?: () => void
  /** 充电匿名设备（ADR-006）：由 App 传入实时状态与操作 */
  chargeDevice?: {
    activated: boolean
    revoked: boolean
    userId: number | null
    favorites: number | null
    subscriptions: number | null
    busy?: boolean
    onRotate: () => void
    onRevoke: () => void
    /** Stage 3 原生后台轮询与充电灵动岛（仅 Android 原生传入，桌面端隐藏） */
    backgroundPollEnabled?: boolean
    lastPollText?: string
    liveActive?: boolean
    liveSummary?: string
    promotedAllowed?: boolean
    onToggleBackgroundPoll?: () => void
    onRunBackgroundPollNow?: () => void
    onStopLiveIsland?: () => void
    onOpenLiveIslandGuide?: () => void
  }
  subPage?: ProfileSubPage
  onSubPageChange?: (page: ProfileSubPage) => void
  pushPrefs?: NativePushPrefs
  pushScheduledCount?: number
  pushNextItem?: NativePushScheduleItem | null
  hasCourses?: boolean
  widgetSnapshot?: WidgetSnapshot | null
  onChangePushPrefs?: (next: NativePushPrefs) => Promise<void> | void
  onForceSyncPush?: () => Promise<void> | void
}

type Row = {
  title: string
  description?: string
  value?: string
  icon?: string
  tone: 'blue' | 'green' | 'amber' | 'violet' | 'teal' | 'sky' | 'red' | 'pink' | 'neutral'
  badge?: boolean
  dot?: boolean
  syncing?: boolean
  dialog?: boolean
  external?: boolean
  onClick?: () => void
}

function SettingsRow({ row, buttonRef, iosBadge = false }: { row: Row; buttonRef?: Ref<HTMLButtonElement>; iosBadge?: boolean }) {
  const hasIcon = Boolean(row.icon)
  const content = (
    <>
      {hasIcon ? (
        <span className={iosBadge ? 'pf-ios-icon' : 'pf-icon'} data-tone={row.tone} aria-hidden="true">
          <Icon name={row.icon!} className={row.syncing ? 'pf-spin' : undefined} />
        </span>
      ) : null}
      <span className="pf-row-copy">
        <span className="pf-row-title">{row.title}</span>
        {row.description ? <span className="pf-row-desc">{row.description}</span> : null}
      </span>
      {row.value ? (
        <span className={row.badge ? 'pf-value pf-pill-badge' : 'pf-value'}>
          {row.dot ? <span className="pf-online-dot" aria-hidden="true" /> : null}
          <span>{row.value}</span>
        </span>
      ) : null}
      {row.onClick ? <Icon name={row.external ? 'external' : 'arrow'} className="pf-chevron" /> : null}
    </>
  )

  return row.onClick ? (
    <button
      ref={buttonRef}
      type="button"
      className={`pf-row${hasIcon ? (iosBadge ? ' has-ios-icon' : ' has-icon') : ''}`}
      data-tone={row.tone}
      aria-haspopup={row.dialog ? 'dialog' : undefined}
      disabled={row.syncing}
      onClick={() => {
        haptic('light')
        row.onClick?.()
      }}
    >
      {content}
    </button>
  ) : (
    <div className={`pf-row${hasIcon ? (iosBadge ? ' has-ios-icon' : ' has-icon') : ''}`} data-tone={row.tone}>
      {content}
    </div>
  )
}

function SettingsGroup({ title, rows, iosBadge = false }: { title?: string; rows: Row[]; iosBadge?: boolean }) {
  return (
    <section className="pf-section" aria-label={title || '设置分组'}>
      {title ? <h2 className="pf-group-label">{title}</h2> : null}
      <div className="pf-card">
        {rows.map((row) => <SettingsRow key={row.title} row={row} iosBadge={iosBadge} />)}
      </div>
    </section>
  )
}

const credits: Row[] = [
  { title: 'React + TypeScript', description: '前端界面与状态架构', icon: 'grid', tone: 'blue' },
  { title: 'Capacitor Android', description: '原生 WebView 与系统桥接', icon: 'bolt', tone: 'teal' },
  {
    title: 'SleepDown-Schedule',
    description: '界面动效与 ColorOS / iOS 质感参考',
    icon: 'github',
    tone: 'neutral'
  }
]

const privacySections = [
  {
    title: '1. 本地优先与零教务中转服务器',
    body: '科小喵是一款纯本地运行的开源校园助手。你的教务课表、考试安排、通知缓存、电费读数、校园卡余额与学习通待办均由本机直接与河南科技大学官方系统或超星官方接口通信，不经过开发者或任何第三方中转服务器，开发者在物理上无法接触、查看或存储你的任何校园账号与个人业务数据。'
  },
  {
    title: '2. 账号凭据本机硬件加密存储',
    body: '当你主动勾选「保存密码」时，统一身份认证账号密码与学习通凭据仅保存在本机 Android Keystore（AES-256-GCM）硬件加密存储区中，且应用已禁用系统云备份（allowBackup=false），仅用于断网重连、应用升级后静默续登与电费认证换票。未勾选保存密码时，凭据仅用于当次登录流程，不落盘留存。'
  },
  {
    title: '3. 联网访问范围说明',
    body: '应用仅在必要时访问以下合法域名：学校官方教务/通知/统一认证/统一支付平台（*.haust.edu.cn）、校园电控平台（17wanxiao.com）、超星学习通官方接口（*.chaoxing.com）、充电桩聚合接口（charge.qianze.top，匿名设备凭证与校园账号完全隔离）、河科汇公开资料库（files.luoyangcampus.cn）、可关闭的匿名统计（cloud.umami.is）以及 GitHub / jsDelivr 云端版本更新清单。'
  },
  {
    title: '4. 权限最小化原则',
    body: '应用不申请通讯录、短信、通话记录、相机或麦克风等敏感权限。定位权限仅在你主动点击地图定位或充电桩步行测距时按需请求，且绝不上传位置坐标；相册写入、通知提醒与未知来源安装权限仅在你使用对应功能时按系统规范申请。'
  },
  {
    title: '5. 匿名活跃与功能热度统计（可一键关闭）',
    body: '为帮助作者了解每日使用人数与常用功能以便优先维护，应用默认仅发送匿名页面路径、版本号与白名单功能热度计数，绝不采集学号、姓名、Cookie、精准定位或设备硬件号。你可以在下方随时一键关闭，关闭后零统计请求。'
  },
  {
    title: '6. 随时可控与彻底清除',
    body: '你可以随时在「设置 → 退出学习通」单独清除学习通会话与缓存，或在「设置 → 清除登录凭据」一键彻底销毁本机所有已保存凭据、Cookie、诊断日志、桌面小组件数据与账号缓存。项目全部源代码以 MIT 协议公开，欢迎随时审计。'
  },
  {
    title: '7. 非官方开源声明与校方沟通渠道',
    body: '科小喵为河科大学生自发维护的非官方开源第三方工具，免费无广告，与河南科技大学官方及超星官方无隶属关系。如学校信息中心、相关部门或任何权益方对接口访问方式、数据展示或合规事宜有建议或调整要求，欢迎通过 GitHub 仓库（asweopqvcbmbko-cmyk/kexiaomiao）提交 Issue 联系，我们将第一时间积极响应并配合整改或下架。'
  }
]

const depthOf = (page: ProfileSubPage) =>
  (page === 'root' ? 0 : page === 'privacy' ? 2 : 1)

export function Profile(props: ProfileProps) {
  const [internalPage, setInternalPage] = useState<ProfileSubPage>('root')
  const [transitionDir, setTransitionDir] = useState<'none' | 'enter' | 'exit'>('none')
  const [query, setQuery] = useState('')
  const [supportTarget, setSupportTarget] = useState<ContributorId>('kexiaomiao')
  const [savingQr, setSavingQr] = useState(false)
  const [qrSaved, setQrSaved] = useState(false)
  const [sponsorGuideOpen, setSponsorGuideOpen] = useState(false)
  const [savingGroupQr, setSavingGroupQr] = useState(false)
  const [groupQrSaved, setGroupQrSaved] = useState(false)
  const [groupCopied, setGroupCopied] = useState(false)
  const [diagCopied, setDiagCopied] = useState(false)
  const [diagRev, setDiagRev] = useState(0)
  const [accountModalOpen, setAccountModalOpen] = useState(false)
  const [credSavedState, setCredSavedState] = useState<boolean | null>(null)
  const [analyticsEnabled, setAnalyticsEnabled] = useState<boolean>(() => readDauEnabled())
  const [sponsorsState, setSponsorsState] = useState<{
    manifest: SponsorsManifest
    hasCache: boolean
    loading: boolean
  }>(() => {
    const cached = readCachedSponsors()
    const fallback: SponsorsManifest = { ...DEFAULT_SPONSORS_MANIFEST, entries: SPONSORS }
    return {
      manifest: cached ?? fallback,
      hasCache: Boolean(cached),
      loading: false
    }
  })
  const sponsorsReqId = useRef(0)
  const qrSavedTimer = useRef<number | null>(null)
  const groupQrSavedTimer = useRef<number | null>(null)
  const groupCopiedTimer = useRef<number | null>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const subHeading = useRef<HTMLHeadingElement>(null)
  const aboutTrigger = useRef<HTMLButtonElement>(null)

  useEffect(() => () => {
    sponsorsReqId.current += 1
    if (qrSavedTimer.current !== null) window.clearTimeout(qrSavedTimer.current)
    if (groupQrSavedTimer.current !== null) window.clearTimeout(groupQrSavedTimer.current)
    if (groupCopiedTimer.current !== null) window.clearTimeout(groupCopiedTimer.current)
  }, [])

  const page = props.subPage ?? internalPage
  const chargeSponsorBoard = useChargeSponsorBoard(page === 'support' && supportTarget === 'charge')
  const prevPage = useRef<ProfileSubPage>(page)

  const refreshSponsors = async (manual: boolean) => {
    const reqId = ++sponsorsReqId.current
    if (manual) haptic('light')
    setSponsorsState((prev) => ({ ...prev, loading: true }))
    const res = await fetchRemoteSponsors({
      fallback: { ...DEFAULT_SPONSORS_MANIFEST, entries: SPONSORS }
    })
    if (reqId !== sponsorsReqId.current) return
    setSponsorsState({
      manifest: res.manifest,
      hasCache: res.ok || res.fromCache,
      loading: false
    })
    if (manual) {
      if (res.ok) {
        haptic('success')
        props.onToast?.('致谢名单已更新')
      } else {
        props.onToast?.('暂时无法同步云端名单，已展示本地内容')
      }
    }
  }

  useEffect(() => {
    if (page === 'support') {
      void refreshSponsors(false)
    }
  }, [page])

  useEffect(() => {
    if (page !== prevPage.current) {
      setTransitionDir(depthOf(page) >= depthOf(prevPage.current) ? 'enter' : 'exit')
      prevPage.current = page
      window.scrollTo({ top: 0 })
      if (page !== 'root') {
        subHeading.current?.focus({ preventScroll: true })
      } else {
        aboutTrigger.current?.focus({ preventScroll: true })
      }
    }
  }, [page])

  const navigate = (next: ProfileSubPage) => {
    haptic('light')
    setTransitionDir(depthOf(next) >= depthOf(page) ? 'enter' : 'exit')
    if (props.onSubPageChange) props.onSubPageChange(next)
    else setInternalPage(next)
  }

  const versionName = props.appVersionName || '0.2.3'
  const version = `v${versionName}`
  const releaseLabel = /beta/i.test(versionName) ? 'Beta' : '正式版'

  const openRepository = () => {
    const url = `https://github.com/${repository}`
    if (props.onOpenExternal) props.onOpenExternal(url)
    else window.open(url, '_blank', 'noopener,noreferrer')
  }

  useEffect(() => {
    if (!sponsorGuideOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSponsorGuideOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [sponsorGuideOpen])

  useAndroidBack(() => {
    if (!sponsorGuideOpen) return false
    setSponsorGuideOpen(false)
    return true
  })

  const activeContributor = getContributor(supportTarget)

  const saveQrToGallery = async () => {
    const targetQr = activeContributor.qrImage
    if (!targetQr || savingQr) return
    haptic('light')
    setSavingQr(true)
    try {
      const res = await saveImageAssetToGallery(targetQr, activeContributor.qrFilePrefix)
      if (res.saved) {
        haptic('success')
        setQrSaved(true)
        if (qrSavedTimer.current !== null) window.clearTimeout(qrSavedTimer.current)
        qrSavedTimer.current = window.setTimeout(() => setQrSaved(false), 2400)
        if (activeContributor.id === 'kexiaomiao') {
          setSponsorGuideOpen(true)
        } else {
          props.onToast?.(`${activeContributor.authorName}的赞赏码已保存到相册`)
        }
      } else {
        props.onToast?.(res.message || '保存失败，请直接截屏识别')
      }
    } catch {
      props.onToast?.('保存失败，请直接截屏识别')
    } finally {
      setSavingQr(false)
    }
  }

  const saveGroupQrToGallery = async () => {
    if (savingGroupQr) return
    haptic('light')
    setSavingGroupQr(true)
    try {
      const res = await saveImageAssetToGallery(qqGroupQrImg, 'KeXiaoMiao-QQ-Group-QR')
      if (res.saved) {
        haptic('success')
        setGroupQrSaved(true)
        if (groupQrSavedTimer.current !== null) window.clearTimeout(groupQrSavedTimer.current)
        groupQrSavedTimer.current = window.setTimeout(() => setGroupQrSaved(false), 2400)
        props.onToast?.('群二维码已保存到相册，可打开 QQ 扫一扫加入')
      } else {
        props.onToast?.(res.message || '保存失败，请直接截屏识别')
      }
    } catch {
      props.onToast?.('保存失败，请直接截屏识别')
    } finally {
      setSavingGroupQr(false)
    }
  }

  const copyGroupNumber = async () => {
    haptic('light')
    let copied = false
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(QQ_GROUP_NUMBER)
        copied = true
      }
    } catch {
      copied = false
    }
    if (!copied) {
      try {
        const el = document.createElement('textarea')
        el.value = QQ_GROUP_NUMBER
        el.setAttribute('readonly', '')
        el.style.position = 'fixed'
        el.style.opacity = '0'
        document.body.appendChild(el)
        el.select()
        copied = document.execCommand('copy')
        document.body.removeChild(el)
      } catch {
        copied = false
      }
    }
    if (copied) {
      haptic('success')
      setGroupCopied(true)
      if (groupCopiedTimer.current !== null) window.clearTimeout(groupCopiedTimer.current)
      groupCopiedTimer.current = window.setTimeout(() => setGroupCopied(false), 2400)
      props.onToast?.(`已复制 QQ 群号 ${QQ_GROUP_NUMBER}`)
    } else {
      props.onToast?.(`复制失败，请手动输入群号 ${QQ_GROUP_NUMBER}`)
    }
  }

  const loggedIn = !!props.status?.loggedIn && !props.demoMode
  const accountValue = loggedIn
    ? ['已登录', props.status?.studentName].filter(Boolean).join(' · ')
    : props.demoMode ? '演示模式' : '未登录'
  const syncValue = props.refreshing ? '正在同步…' : props.lastSync ? `上次 ${props.lastSync}` : '立即同步'
  const updateValue = props.hasUpdate ? '发现新版本' : version

  const pushEnabled = Boolean(props.pushPrefs?.enabled)
  const pushValue = pushEnabled
    ? (props.pushScheduledCount ? `已开启 · ${props.pushScheduledCount} 项` : '已开启')
    : props.hasCourses ? '可开启' : '未开启'

  const securityRows: Row[] = [
    {
      title: '缓存管理',
      description: '清除本地业务缓存，保留凭据与宿舍绑定',
      icon: 'storage',
      tone: 'sky',
      onClick: props.onClearCache
    },
    ...(props.chaoxingSupported && props.onLogoutChaoxing ? [{
      title: '退出学习通',
      description: '仅清除学习通会话与缓存，保留教务与电费',
      value: props.chaoxingLoggedIn === undefined ? undefined : props.chaoxingLoggedIn ? '已登录' : '未登录',
      icon: 'logout',
      tone: 'amber' as const,
      onClick: props.onLogoutChaoxing
    }] : []),
    {
      title: '清除登录凭据',
      description: '清除全部凭据、会话与账号缓存',
      icon: 'warning',
      tone: 'red',
      onClick: props.onClearCred
    }
  ]

  const chargeDeviceRows: Row[] = props.chargeDevice ? [
    {
      title: '设备状态',
      description: '仅用于充电后端，不含任何教务信息',
      value: props.chargeDevice.revoked ? '已吊销' : props.chargeDevice.activated ? '已激活' : '未激活',
      icon: 'bolt',
      tone: 'teal',
      dot: props.chargeDevice.activated && !props.chargeDevice.revoked
    },
    {
      title: '收藏与提醒',
      description: props.chargeDevice.favorites == null || props.chargeDevice.subscriptions == null ? '部分数据暂不可用' : '已同步到自建充电后端',
      value: `${props.chargeDevice.favorites ?? '—'} 收藏 · ${props.chargeDevice.subscriptions ?? '—'} 提醒`,
      icon: 'heart',
      tone: 'pink'
    },
    ...(props.chargeDevice.onToggleBackgroundPoll ? [{
      title: '后台空闲轮询（15 分钟）',
      description: props.chargeDevice.lastPollText || '应用切到后台后由系统定时检查空口提醒',
      value: props.chargeDevice.backgroundPollEnabled ? '已开启' : '未开启',
      icon: 'bell',
      tone: 'green' as const,
      dot: Boolean(props.chargeDevice.backgroundPollEnabled),
      onClick: props.chargeDevice.busy || props.chargeDevice.revoked ? undefined : props.chargeDevice.onToggleBackgroundPoll
    }] : []),
    ...(props.chargeDevice.onStopLiveIsland ? [{
      title: '充电灵动岛实况',
      description: props.chargeDevice.liveActive
        ? `${props.chargeDevice.liveSummary || '监控中'} · 点击关闭`
        : '点此查看开启引导、权限状态并前往挑选插口',
      value: props.chargeDevice.liveActive ? '监控中' : '去开启',
      icon: 'bolt',
      tone: 'amber' as const,
      dot: Boolean(props.chargeDevice.liveActive),
      onClick: props.chargeDevice.liveActive
        ? props.chargeDevice.onStopLiveIsland
        : props.chargeDevice.onOpenLiveIslandGuide
    }] : []),
    {
      title: '轮换设备凭证',
      description: '换发新的匿名令牌，旧令牌立即失效',
      icon: 'refresh',
      tone: 'blue',
      syncing: Boolean(props.chargeDevice.busy),
      onClick: props.chargeDevice.busy || !props.chargeDevice.activated ? undefined : props.chargeDevice.onRotate
    },
    {
      title: '注销并重置设备',
      description: '吊销匿名设备并清除本机密钥，需二次确认',
      icon: 'logout',
      tone: 'red',
      onClick: props.chargeDevice.busy || !props.chargeDevice.activated ? undefined : props.chargeDevice.onRevoke
    }
  ] : []

  const chargeSummaryValue = props.chargeDevice
    ? (props.chargeDevice.liveActive
      ? '实况监控中'
      : props.chargeDevice.revoked
        ? '已吊销'
        : props.chargeDevice.activated
          ? '已激活'
          : '未激活')
    : undefined

  const groups: { title?: string; rows: Row[] }[] = [
    {
      title: '账号与安全',
      rows: [
        {
          title: '教务账号',
          value: accountValue,
          icon: 'user',
          tone: 'blue',
          dot: loggedIn,
          onClick: () => {
            if (!loggedIn) {
              props.onLogin()
              return
            }
            setAccountModalOpen(true)
            void data.credStatus().then((res) => setCredSavedState(Boolean(res?.saved))).catch(() => setCredSavedState(null))
          }
        },
        { title: '数据同步', value: syncValue, icon: 'sync', tone: 'green', syncing: props.refreshing, onClick: props.onRefresh },
        {
          title: '存储与账号安全',
          value: '缓存与凭据',
          icon: 'storage',
          tone: 'sky',
          onClick: () => navigate('security')
        }
      ]
    },
    {
      title: '体验与组件',
      rows: [
        { title: '外观主题', value: themeLabels[props.theme], icon: 'sun', tone: 'amber', dialog: true, onClick: props.onOpenTheme },
        ...(props.pushPrefs && props.onChangePushPrefs ? [{
          title: '推送与提醒',
          value: pushValue,
          icon: 'bell',
          tone: 'red' as const,
          badge: !pushEnabled && Boolean(props.hasCourses),
          dot: pushEnabled,
          onClick: () => navigate('notifications')
        }] : []),
        ...(isAndroidWidgetSupported() ? [{
          title: '桌面小组件',
          value: '3 款可添加',
          icon: 'grid',
          tone: 'blue' as const,
          onClick: () => navigate('widgets')
        }] : []),
        ...(props.chargeDevice ? [{
          title: '充电设备与实况',
          value: chargeSummaryValue,
          icon: 'bolt',
          tone: 'teal' as const,
          dot: props.chargeDevice.activated && !props.chargeDevice.revoked,
          onClick: () => navigate('charge-device')
        }] : [])
      ]
    },
    {
      title: '支持与更多',
      rows: [
        {
          title: '支持开发者',
          value: '共建致谢',
          icon: 'heart',
          tone: 'pink' as const,
          onClick: () => navigate('support')
        },
        {
          title: '反馈交流',
          value: 'QQ 群',
          icon: 'chat',
          tone: 'sky' as const,
          onClick: () => navigate('feedback')
        },
        ...(props.onOpenGuide ? [{
          title: '河科大生存指北',
          value: '开源指南',
          icon: 'book',
          tone: 'teal' as const,
          onClick: props.onOpenGuide
        }] : []),
        { title: '软件更新', value: updateValue, icon: 'refresh', tone: 'violet', badge: props.hasUpdate, onClick: props.onOpenUpdateSettings }
      ]
    }
  ]

  const searchableGroups: { title?: string; rows: Row[] }[] = [
    ...groups,
    { title: '存储与账号安全', rows: securityRows },
    ...(chargeDeviceRows.length ? [{ title: '充电设备与实况', rows: chargeDeviceRows }] : []),
    { title: '关于应用', rows: [{ title: '重新查看新手引导', icon: 'book', tone: 'blue', onClick: props.onReplayOnboarding }] }
  ]

  const aboutRow: Row = {
    title: '关于应用',
    value: props.hasUpdate ? '发现新版本' : versionName,
    icon: 'cat',
    tone: 'violet',
    badge: props.hasUpdate,
    onClick: () => navigate('about')
  }

  const searchTerms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const matches = (row: Row, groupTitle = '') => {
    const text = [row.title, row.description, row.value, groupTitle].join(' ').toLowerCase()
    return searchTerms.every((term) => text.includes(term))
  }
  const searchActive = searchTerms.length > 0
  const matchingRows = searchActive
    ? searchableGroups.flatMap(({ title, rows }) => rows.filter((row) => matches(row, title || '')))
    : []
  const aboutMatches = searchActive && matches(aboutRow)

  const pageAnimClass = transitionDir === 'enter' ? 'pf-page-enter' : transitionDir === 'exit' ? 'pf-page-return' : ''

  /* ── 推送与提醒子页 ── */
  if (page === 'notifications' && props.pushPrefs && props.onChangePushPrefs) {
    return (
      <PushSettingsView
        prefs={props.pushPrefs}
        nextItem={props.pushNextItem ?? null}
        scheduledCount={props.pushScheduledCount ?? 0}
        onChangePrefs={props.onChangePushPrefs}
        onForceSync={props.onForceSyncPush ?? (() => {})}
        onBack={() => navigate('root')}
        onToast={props.onToast}
        animClass={pageAnimClass}
      />
    )
  }

  /* ── 安卓桌面小组件子页 ── */
  if (page === 'widgets') {
    return (
      <WidgetSettingsView
        snapshot={props.widgetSnapshot ?? null}
        onBack={() => navigate('root')}
        onToast={props.onToast}
        animClass={pageAnimClass}
      />
    )
  }

  /* ── 隐私政策子页 ── */
  if (page === 'privacy') {
    return (
      <div key="privacy" className={`profile-system pf-page ${pageAnimClass}`}>
        <AppHeader title="隐私许可" onBack={() => navigate('about')} backLabel="返回关于应用" />

        <section className="pf-card pf-privacy-lead">
          <span className="pf-privacy-badge">
            <Icon name="shield" />
            本地优先 · 开源透明
          </span>
          <h2>科小喵隐私与数据安全许可</h2>
          <p>
            我们尊重每一位河科大同学的隐私权。科小喵以「最小权限、本机存储、直连学校接口」为核心原则设计，以下是完整的数据处理说明。
          </p>
        </section>

        <div className="pf-card pf-privacy-list">
          {privacySections.map((sec) => (
            <article key={sec.title} className="pf-privacy-item">
              <h3>{sec.title}</h3>
              <p>{sec.body}</p>
            </article>
          ))}
        </div>

        <section className="pf-card" style={{ padding: '14px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 14.5, fontWeight: 650 }}>匿名使用统计</div>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
              仅统计日活与功能热度，不含个人信息；关闭后停止一切匿名上报
            </div>
          </div>
          <input
            type="checkbox"
            role="switch"
            aria-label="匿名使用统计开关"
            checked={analyticsEnabled}
            onChange={(e) => {
              const next = e.target.checked
              haptic('light')
              setAnalyticsEnabled(next)
              writeDauEnabled(next)
            }}
          />
        </section>

        <p className="pf-privacy-foot">
          本项目遵循 MIT 开源许可协议 · 代码托管于 GitHub ({repository})
        </p>
      </div>
    )
  }

  /* ── 捐赠支持子页 ── */
  if (page === 'support') {
    const { manifest, loading } = sponsorsState

    return (
      <div key="support" className={`profile-system pf-page ${pageAnimClass}`}>
        <AppHeader title="捐赠支持" onBack={() => navigate('root')} backLabel="返回设置" />

        <div style={{ marginBottom: 12 }}>
          <LiquidSegmented
            ariaLabel="选择支持的作者"
            value={supportTarget}
            onChange={(next) => {
              setSupportTarget(next as ContributorId)
              setQrSaved(false)
            }}
            options={CONTRIBUTORS.map((c) => ({ value: c.id, label: c.tabLabel }))}
          />
        </div>

        <section className="pf-card pf-support-note">
          <h2>{activeContributor.id === 'kexiaomiao' ? '感谢支持' : `${activeContributor.moduleName} · ${activeContributor.authorName}`}</h2>
          <p>{activeContributor.supportNote}</p>
        </section>

        <section className="pf-card pf-qr-card" aria-label={`${activeContributor.authorName}赞赏码`}>
          {activeContributor.qrImage ? (
            <>
              <img className="pf-qr-full-img" src={activeContributor.qrImage} alt={`${activeContributor.authorName}微信赞赏码`} />
              {supportsSaveImageToGallery() ? (
                <div className="pf-qr-action-bar">
                  <AppGlassButton
                    variant="primary"
                    block
                    disabled={savingQr}
                    icon={<Icon name={qrSaved ? 'check' : 'download'} />}
                    onClick={() => saveQrToGallery()}
                  >
                    {savingQr ? '正在保存到相册…' : qrSaved ? '已保存到系统相册' : '保存赞赏码到相册'}
                  </AppGlassButton>
                </div>
              ) : null}
            </>
          ) : (
            <div className="pf-qr-stage">
              <div className="pf-qr-placeholder">
                <img className="pf-qr-placeholder-icon" src={appIconUrl} alt={activeContributor.moduleName} />
                <b>{activeContributor.authorName}的微信赞赏码即将上线</b>
                <small>将采用隐藏实名的微信赞赏码，安全保护双方隐私</small>
              </div>
            </div>
          )}
        </section>

        <section className="pf-card pf-support-note">
          <h2>使用方式</h2>
          <p>
            保存上方微信赞赏码到相册，打开微信「扫一扫」从相册识别即可（微信赞赏码仅展示昵称，安全透明）。谢谢你愿意支持这个小小的校园助手继续变好。
          </p>
        </section>

        {activeContributor.id === 'kexiaomiao' && manifest.published ? (
          <SponsorBoard title={manifest.title} subtitle={manifest.subtitle}
            entries={manifest.entries} loading={loading} onRefresh={() => void refreshSponsors(true)}
            emptyMessage="虚位以待，成为第一位投喂科小喵的同学～" />
        ) : null}

        {activeContributor.id === 'charge' && chargeSponsorBoard ? (
          <SponsorBoard {...chargeSponsorBoard} />
        ) : null}

        {sponsorGuideOpen && typeof document !== 'undefined'
          ? createPortal(
              <div
                className="pf-dialog-scrim"
                role="presentation"
                onClick={(event) => {
                  if (event.target === event.currentTarget) setSponsorGuideOpen(false)
                }}
              >
                <div
                  className="pf-dialog"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="pf-sponsor-guide-title"
                >
                  <div className="pf-dialog-badge" aria-hidden="true">
                    <Icon name="check" />
                  </div>
                  <h3 id="pf-sponsor-guide-title" className="pf-dialog-title">赞赏码已保存到相册</h3>
                  <p className="pf-dialog-body">
                    打开微信「扫一扫」，从相册选择刚保存的赞赏码即可完成赞赏。
                  </p>
                  <p className="pf-dialog-body">
                    赞助成功后，欢迎加入<strong>{QQ_GROUP_NAME}</strong>（群号 {QQ_GROUP_NUMBER}）——作者会优先关注并重点处理赞助者的 Bug 反馈与功能建议；如果想在致谢榜留名，也可以在群里发个消息备注昵称。
                  </p>
                  <div className="pf-dialog-actions">
                    <AppGlassButton
                      variant="primary"
                      block
                      onClick={() => {
                        setSponsorGuideOpen(false)
                        navigate('feedback')
                      }}
                    >
                      去反馈交流群
                    </AppGlassButton>
                    <AppGlassButton
                      variant="secondary"
                      block
                      onClick={() => setSponsorGuideOpen(false)}
                    >
                      知道了
                    </AppGlassButton>
                  </div>
                </div>
              </div>,
              document.body
            )
          : null}
      </div>
    )
  }

  /* ── 反馈交流子页 ── */
  if (page === 'feedback') {
    void diagRev
    const diagCount = readDiagnosticLogs().length
    const diagReport = buildDiagnosticReport({
      appVersion: version,
      platform: supportsSaveImageToGallery() ? 'android' : 'desktop',
      schoolLoggedIn: Boolean(props.status?.loggedIn),
      chaoxingLoggedIn: Boolean(props.chaoxingLoggedIn)
    })
    const copyDiagReport = async () => {
      haptic('light')
      try {
        await navigator.clipboard.writeText(diagReport)
        setDiagCopied(true)
        props.onToast?.('已复制脱敏诊断报告，可直接发到 QQ 群或 Issue')
        setTimeout(() => setDiagCopied(false), 2000)
      } catch {
        props.onToast?.('复制失败，请展开下方预览手动复制')
      }
    }
    const openIssueWithDiag = () => {
      haptic('light')
      const url = buildGitHubIssueUrl(diagReport)
      window.open(url, '_blank', 'noopener,noreferrer')
    }
    const handleClearDiag = () => {
      haptic('light')
      clearDiagnosticLogs()
      setDiagRev((n) => n + 1)
      props.onToast?.('已清空本地诊断日志')
    }

    return (
      <div key="feedback" className={`profile-system pf-page ${pageAnimClass}`}>
        <AppHeader title="反馈交流" onBack={() => navigate('root')} backLabel="返回设置" />

        <section className="pf-card pf-support-note">
          <h2>问题诊断与 Bug 反馈</h2>
          <p>
            遇到教务/学习通登不上、同步异常或闪退时，点下方一键复制脱敏诊断报告再发群或提 Issue，我能一眼定位原因。当前已记录 <strong>{diagCount}</strong> 条日志（已自动抹除学号、手机号、密码、Cookie 与 URL 参数）。
          </p>
          <div className="pf-qr-action-bar pf-qr-action-stack" style={{ marginTop: 12 }}>
            <AppGlassButton
              variant="primary"
              block
              icon={<Icon name={diagCopied ? 'check' : 'copy'} />}
              onClick={() => void copyDiagReport()}
            >
              {diagCopied ? '已复制脱敏诊断报告' : '一键复制脱敏诊断报告'}
            </AppGlassButton>
            <AppGlassButton
              variant="secondary"
              block
              icon={<Icon name="external" />}
              onClick={openIssueWithDiag}
            >
              去 GitHub 提交 Issue（自动带摘要）
            </AppGlassButton>
          </div>
          <details style={{ marginTop: 12, fontSize: 12, color: 'var(--muted)' }}>
            <summary style={{ cursor: 'pointer', userSelect: 'none' }}>查看脱敏报告内容 / 清空日志</summary>
            <pre
              style={{
                marginTop: 8,
                padding: 10,
                borderRadius: 10,
                background: 'rgba(15, 23, 42, 0.06)',
                overflowX: 'auto',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                fontSize: 11,
                lineHeight: 1.5,
                maxHeight: 220
              }}
            >
              {diagReport}
            </pre>
            {diagCount > 0 && (
              <button
                type="button"
                className="softbtn"
                style={{ marginTop: 8, fontSize: 12 }}
                onClick={handleClearDiag}
              >
                清空本地日志
              </button>
            )}
          </details>
        </section>

        <section className="pf-card pf-support-note">
          <h2>{QQ_GROUP_NAME}</h2>
          <p>
            遇到 Bug、想提功能建议或使用中有疑问，欢迎加入 QQ 群直接反馈交流。群号：{QQ_GROUP_NUMBER}。
          </p>
        </section>

        <section className="pf-card pf-qr-card" aria-label="QQ 交流群二维码">
          <img className="pf-qr-full-img" src={qqGroupQrImg} alt={`${QQ_GROUP_NAME}二维码`} />
          <div className="pf-qr-action-bar pf-qr-action-stack">
            <AppGlassButton
              variant="primary"
              block
              icon={<Icon name={groupCopied ? 'check' : 'copy'} />}
              onClick={() => copyGroupNumber()}
            >
              {groupCopied ? `已复制群号 ${QQ_GROUP_NUMBER}` : `复制 QQ 群号 ${QQ_GROUP_NUMBER}`}
            </AppGlassButton>
            {supportsSaveImageToGallery() ? (
              <AppGlassButton
                variant="secondary"
                block
                disabled={savingGroupQr}
                icon={<Icon name={groupQrSaved ? 'check' : 'download'} />}
                onClick={() => saveGroupQrToGallery()}
              >
                {savingGroupQr ? '正在保存到相册…' : groupQrSaved ? '已保存到系统相册' : '保存群二维码到相册'}
              </AppGlassButton>
            ) : null}
          </div>
        </section>

        <section className="pf-card pf-support-note">
          <h2>加入方式</h2>
          <p>
            点击「复制 QQ 群号」后打开 QQ 搜索群号即可加入，也可以保存上方二维码到相册，在 QQ「扫一扫」中从相册识别进群。
          </p>
        </section>
      </div>
    )
  }

  /* ── 存储与账号安全子页 ── */
  if (page === 'security') {
    return (
      <div key="security" className={`profile-system pf-page ${pageAnimClass}`}>
        <AppHeader title="存储与账号安全" onBack={() => navigate('root')} backLabel="返回设置" />
        <SettingsGroup rows={securityRows} iosBadge />
      </div>
    )
  }

  /* ── 充电设备与实况子页 ── */
  if (page === 'charge-device') {
    return (
      <div key="charge-device" className={`profile-system pf-page ${pageAnimClass}`}>
        <AppHeader title="充电设备与实况" onBack={() => navigate('root')} backLabel="返回设置" />
        <SettingsGroup rows={chargeDeviceRows} iosBadge />
      </div>
    )
  }

  /* ── 关于应用子页 ── */
  if (page === 'about') {
    return (
      <div key="about" className={`profile-system pf-page ${pageAnimClass}`}>
        <AppHeader title="关于应用" onBack={() => navigate('root')} backLabel="返回设置" />

        <section className="pf-about-hero" aria-label="应用版本">
          <div className="pf-about-orbs" aria-hidden="true">
            <span className="pf-about-orb pf-about-orb-a" />
            <span className="pf-about-orb pf-about-orb-b" />
          </div>
          <div className="pf-about-hero-copy">
            <h2>科小喵</h2>
            <span className="pf-about-hero-ver">{versionName}</span>
          </div>
          <button
            type="button"
            className="pf-about-pill"
            onClick={() => {
              haptic('light')
              props.onOpenUpdateSettings()
            }}
          >
            <span>{props.hasUpdate ? '发现新版本' : '检查更新'}</span>
            <Icon name="external" />
          </button>
        </section>

        <SettingsGroup rows={[
          {
            title: '项目仓库',
            description: repository,
            tone: 'neutral',
            external: true,
            onClick: openRepository
          },
          {
            title: '当前学期与教学周',
            description: `第 ${props.week} 教学周${props.term ? ` · ${props.term}` : ''}`,
            tone: 'blue'
          }
        ]} />

        <SettingsGroup rows={[
          { title: '重新查看新手引导', icon: 'book', tone: 'blue', onClick: props.onReplayOnboarding },
          { title: '隐私许可', tone: 'green', onClick: () => navigate('privacy') },
          { title: '开源许可', value: 'MIT License', tone: 'violet' }
        ]} />

        <SettingsGroup title="项目致谢" rows={credits} />
      </div>
    )
  }

  /* ── 我的主页面（iOS Inset Grouped 风格） ── */
  return (
    <div key="root" className={`profile-system pf-page ${pageAnimClass}`}>
      <div className="pf-root-head">
        <h1 className="pf-title">我的</h1>
      </div>

      <div className="pf-search" role="search" aria-label="搜索设置项">
        <Icon name="search" />
        <input
          ref={searchInput}
          type="search"
          aria-label="搜索设置项"
          placeholder="搜索设置项"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <button
          type="button"
          className={`pf-search-clear${query ? ' visible' : ''}`}
          aria-label="清除搜索"
          tabIndex={query ? 0 : -1}
          onClick={() => {
            haptic('light')
            setQuery('')
            searchInput.current?.focus()
          }}
        >
          <Icon name="close" />
        </button>
      </div>

      {props.syncMessage ? (
        <div className="pf-sync-pill" role="status">
          <Icon name="sync" className={props.refreshing ? 'pf-spin' : undefined} />
          <span>{props.syncMessage}</span>
        </div>
      ) : null}

      {searchActive ? (
        aboutMatches || matchingRows.length ? (
          <section className="pf-card pf-search-results" aria-label="搜索结果">
            {aboutMatches ? <SettingsRow row={aboutRow} buttonRef={aboutTrigger} iosBadge /> : null}
            {matchingRows.map((row) => <SettingsRow key={row.title} row={row} iosBadge />)}
          </section>
        ) : (
          <p className="pf-empty" role="status">没有找到相关设置</p>
        )
      ) : (
        <>
          <button
            ref={aboutTrigger}
            type="button"
            className="pf-card pf-identity"
            onClick={() => navigate('about')}
          >
            <span className="pf-app-icon-img-wrap">
              <img className="pf-app-icon-img" src={appIconUrl} alt="科小喵应用图标" />
            </span>
            <span className="pf-row-copy">
              <span className="pf-app-title">科小喵</span>
              <span className="pf-row-desc">
                版本 {versionName} · {props.hasUpdate ? <strong className="pf-update-accent">发现新版本</strong> : releaseLabel}
              </span>
            </span>
            <Icon name="arrow" className="pf-chevron" />
          </button>

          {groups.map((group, idx) => (
            <SettingsGroup key={group.title || idx} title={group.title} rows={group.rows} iosBadge />
          ))}
        </>
      )}
      {accountModalOpen && loggedIn ? (
        <Modal title="教务账号管理" onClose={() => setAccountModalOpen(false)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="detailrows">
              <p>
                <span>当前状态</span>
                <strong style={{ color: 'var(--teal, #1e9b72)' }}>已登录{props.status?.studentName ? ` · ${props.status.studentName}` : ''}</strong>
              </p>
              <p>
                <span>自动续登</span>
                {credSavedState === null ? '检测中…' : credSavedState ? '已通过本机 Keystore 加密保存密码' : '未保存密码（过期需手动登录）'}
              </p>
            </div>
            <p className="bodycopy" style={{ margin: 0 }}>
              当前教务会话有效，无需重复登录（短时间频繁登录可能触发学校统一认证风控）。
            </p>
            <button
              type="button"
              className="primary"
              onClick={() => {
                setAccountModalOpen(false)
                props.onRefresh()
              }}
            >
              立即同步教务数据
            </button>
            <button
              type="button"
              className="softbtn"
              onClick={() => {
                setAccountModalOpen(false)
                props.onLogin()
              }}
            >
              切换其他教务账号
            </button>
            <button
              type="button"
              className="softbtn"
              style={{ color: 'var(--danger, #e14d43)' }}
              onClick={() => {
                setAccountModalOpen(false)
                props.onClearCred()
              }}
            >
              退出登录并清除凭据
            </button>
          </div>
        </Modal>
      ) : null}
    </div>
  )
}
