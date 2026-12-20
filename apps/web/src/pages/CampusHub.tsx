import { useMemo, useState } from 'react'
import { Icon } from '../icons'
import { haptic } from '../haptics'
import type { cardView, chargerView } from '../adapters'
import type { Exam } from '../types'
import {
  CAMPUS_SHORT_LABEL,
  getCampusBuildings,
  getCampusPois,
  type MapCampusId
} from '../campus-map'
import { KaiyuanMap } from '../components/KaiyuanMap'
import mentorsData from '../data/mentors.json'

const MENTOR_TOTAL = (mentorsData.mentors || []).length
const MENTOR_COLLEGE_COUNT = (mentorsData.colleges || []).length

export type CampusHubProps = {
  campusId: MapCampusId
  dateText: string
  dayText: string
  week: number
  noticeUnread: number
  chargers: ReturnType<typeof chargerView>
  card: ReturnType<typeof cardView>
  exam: { ex: Exam; days: number | null } | null
  refreshing: boolean
  onRefresh: () => void
  onOpenChargers: () => void
  onOpenClassrooms: () => void
  onOpenNotices: () => void
  onOpenSchedule: () => void
  onOpenExam: () => void
  onOpenCard: () => void
  onOpenGuide: () => void
  onOpenMentors: () => void
  onOpenChaoxing?: () => void
  chaoxingTodoCount?: number
  onOpenUjing?: () => void
  onCloseToHome?: () => void
}

type CampusOrb = {
  key: string
  title: string
  desc: string
  badge?: string
  icon: string
  tone: 'teal' | 'cyan' | 'rose' | 'indigo' | 'violet' | 'amber' | 'green'
  onClick: () => void
}

export function CampusHub(props: CampusHubProps) {
  const [campusId, setCampusId] = useState<MapCampusId>(props.campusId)
  const { week, noticeUnread, chargers, card, exam } = props
  const campusLabel = CAMPUS_SHORT_LABEL[campusId]

  const mapPlaces = useMemo(() => {
    const named = getCampusBuildings(campusId).filter((b) => b.name && !b.context)
    const pois = getCampusPois(campusId)
    return [...named, ...pois].filter(
      (b) => b.category !== 'express' && b.category !== 'charger' && b.category !== 'bath'
    )
  }, [campusId])

  const switchCampus = () => {
    haptic('light')
    const next: MapCampusId = campusId === 'kaiyuan' ? 'xiyuan' : 'kaiyuan'
    setCampusId(next)
    try {
      localStorage.setItem('haust-map-campus', next)
    } catch {
      /* ignore */
    }
  }

  const orbTiles: CampusOrb[] = [
    {
      key: 'chargers',
      title: '充电桩',
      desc: chargers ? `空闲 ${chargers.free}/${chargers.total}` : '实时空闲',
      badge: chargers && chargers.free > 0 ? `${chargers.free}` : undefined,
      icon: 'bolt',
      tone: 'teal',
      onClick: props.onOpenChargers
    },
    {
      key: 'classrooms',
      title: '空教室',
      desc: '实时空闲查询',
      icon: 'grid',
      tone: 'cyan',
      onClick: props.onOpenClassrooms
    },
    {
      key: 'mentors',
      title: '导师查询',
      desc: `${MENTOR_TOTAL} 位 · ${MENTOR_COLLEGE_COUNT} 院`,
      icon: 'user',
      tone: 'indigo',
      onClick: props.onOpenMentors
    },
    {
      key: 'notices',
      title: '校园资讯',
      desc: noticeUnread > 0 ? `${noticeUnread} 条未读` : '校内公告',
      badge: noticeUnread > 0 ? `${noticeUnread}` : undefined,
      icon: 'bell',
      tone: 'rose',
      onClick: props.onOpenNotices
    },
    {
      key: 'schedule',
      title: '课表',
      desc: `第 ${week} 教学周`,
      icon: 'calendar',
      tone: 'indigo',
      onClick: props.onOpenSchedule
    },
    {
      key: 'exam',
      title: '考试日程',
      desc: exam ? (exam.days == null ? '待定' : exam.days <= 0 ? '今天开考' : `${exam.days} 天后`) : '暂无安排',
      icon: 'cap',
      tone: 'violet',
      onClick: props.onOpenExam
    },
    {
      key: 'card',
      title: '校园卡',
      desc: card?.balance ? `余额 ¥${card.balance}` : '余额查询',
      icon: 'card',
      tone: 'amber',
      onClick: props.onOpenCard
    },
    campusId === 'xiyuan' && props.onOpenUjing
      ? {
          key: 'ujing',
          title: 'U净洗衣',
          desc: '西苑专属',
          icon: 'sparkles',
          tone: 'teal',
          onClick: props.onOpenUjing
        }
      : {
          key: 'refresh',
          title: '同步数据',
          desc: props.refreshing ? '刷新中…' : '更新全部卡片',
          icon: 'refresh',
          tone: 'cyan',
          onClick: props.onRefresh
        },
    {
      key: 'guide',
      title: '生存指北',
      desc: '攻略 / 校园网',
      icon: 'book',
      tone: 'green',
      onClick: props.onOpenGuide
    }
  ]

  return (
    <div className="campus-glass-stage">
      {/* 底层校园立体地图（使用轻量 2.5D 矢量挤出模式，保留玻璃透视质感且避免切 Tab 重复加载 Three.js/GLB 导致卡顿） */}
      <div className="campus-glass-map-bg">
        <KaiyuanMap
          campusId={campusId}
          places={mapPlaces}
          selected={null}
          alwaysShowLabels={false}
          showBadges={false}
          viewMode="2.5d"
          resetSeq={0}
          bottomPaddingPx={316}
          onSelect={() => undefined}
          onTapEmpty={() => props.onCloseToHome?.()}
        />
      </div>

      {/* 顶部悬浮毛玻璃校名 + 日期胶囊 */}
      <div className="campus-glass-topbar">
        <button
          type="button"
          className="home-campus-header-pill"
          onClick={switchCampus}
          aria-label={`当前河南科技大学${campusLabel}校区，点击切换校区`}
        >
          <span className="home-campus-badge" aria-hidden="true">
            <Icon name="home" />
          </span>
          <span className="home-campus-header-copy">
            <span className="home-campus-header-main">
              <b>河南科技大学 · {campusLabel}校区</b>
              <span className="home-campus-caret" aria-hidden="true">▾</span>
            </span>
            <span className="home-campus-header-sub">
              {props.dayText} {props.dateText} · 第{week}周
            </span>
          </span>
        </button>

        <div className="home-topbar-right-btns">
          <button
            type="button"
            className="iconbtn home-top-bell"
            aria-label="搜索导师与学院"
            onClick={() => {
              haptic('light')
              props.onOpenMentors()
            }}
          >
            <Icon name="search" />
          </button>
          <button
            type="button"
            className="iconbtn home-notices-btn home-top-bell"
            aria-label={noticeUnread > 0 ? `校园通知，${noticeUnread} 条未读` : '校园通知'}
            onClick={() => {
              haptic('light')
              props.onOpenNotices()
            }}
          >
            <Icon name="bell" />
            {noticeUnread > 0 ? (
              <span className="home-notices-dot" aria-hidden="true">
                {noticeUnread > 99 ? '99+' : noticeUnread}
              </span>
            ) : null}
          </button>
        </div>
      </div>

      {/* 底部半透明暗色玻璃「校园服务」3×3 宫格面板 */}
      <section className="campus-glass-sheet" aria-label="校园服务">
        <div className="campus-sheet-handle" aria-hidden="true" />
        <div className="home-services-head">
          <h3>校园服务</h3>
          {props.onCloseToHome ? (
            <button
              type="button"
              className="home-services-close"
              aria-label="回到纯净 3D 地图"
              onClick={() => {
                haptic('light')
                props.onCloseToHome?.()
              }}
            >
              <Icon name="close" />
            </button>
          ) : null}
        </div>

        <div className="campus-glass-orb-grid">
          {orbTiles.map((tile) => (
            <button
              key={tile.key}
              type="button"
              className="campus-hub-orb-tile"
              onClick={() => {
                haptic('light')
                tile.onClick()
              }}
            >
              <span className={`campus-hub-orb-ico is-${tile.tone}`} aria-hidden="true">
                <Icon name={tile.icon} />
                {tile.badge ? <em className={`campus-hub-orb-badge is-${tile.tone}`}>{tile.badge}</em> : null}
              </span>
              <b>{tile.title}</b>
              <small>
                {tile.key === 'chargers' && chargers && chargers.free > 0 ? (
                  <span className="campus-hub-free-dot" aria-hidden="true" />
                ) : null}
                {tile.desc}
              </small>
            </button>
          ))}
        </div>

        {props.onOpenChaoxing ? (
          <button
            type="button"
            className="campus-tool-row"
            onClick={() => {
              haptic('light')
              props.onOpenChaoxing?.()
            }}
            aria-label="打开学习通作业与考试同步（可选工具）"
          >
            <span className="campus-tool-row-left">
              <span className="campus-tool-row-ico" aria-hidden="true">
                <Icon name="check" />
              </span>
              <span className="campus-tool-row-copy">
                <b>学习通</b>
                <small>作业与考试待办同步 · 可选工具</small>
              </span>
            </span>
            <span className="campus-tool-row-right">
              {props.chaoxingTodoCount ? (
                <em className="campus-tool-row-badge">{props.chaoxingTodoCount} 项</em>
              ) : (
                <em className="campus-tool-row-badge is-muted">可选</em>
              )}
              <Icon name="arrow" />
            </span>
          </button>
        ) : (
          <button
            type="button"
            className="campus-glass-slot-dashed"
            onClick={() => {
              haptic('light')
              props.onOpenGuide()
            }}
            aria-label="预留扩展位，点击查看校园生存指北"
          >
            <span>+ 预留扩展位 · 待添加</span>
          </button>
        )}
      </section>
    </div>
  )
}
