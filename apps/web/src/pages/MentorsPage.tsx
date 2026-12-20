import { useMemo, useState } from 'react'
import '../styles/mentors.css'
import { Icon } from '../icons'
import { PageHeader } from '../components/ui'
import { COLLEGE_GROUPS, COLLEGES, type CollegeGroup, type CollegeSource } from '../college-notices'
import mentorsData from '../data/mentors.json'
import { haptic } from '../haptics'
import { data } from '../api'

type MentorItem = {
  id: string
  name: string
  collegeId: string
  collegeName: string
  collegeShort: string
  title: string
  degreeType: string
  directions: string[]
  email: string
  homepageUrl: string
  /** false 表示官网仅公开姓名表，homepageUrl 指向学院导师名录页 */
  hasProfile?: boolean
}

type MentorCollegeMeta = {
  id: string
  name: string
  shortName: string
  group?: CollegeGroup
  listUrl: string
}

const ALL_MENTORS = (mentorsData.mentors || []) as MentorItem[]
const MENTOR_COLLEGES = (mentorsData.colleges || []) as MentorCollegeMeta[]

const FAV_MENTORS_KEY = 'haust:mentors_fav_items_v1'
const FAV_COLLEGES_KEY = 'haust:mentors_fav_colleges_v1'

const FACULTY_PATH_MAP: Record<string, string> = Object.fromEntries(
  MENTOR_COLLEGES.map((c) => [c.id, c.listUrl])
)

const COLLEGE_COUNT_MAP: Record<string, number> = {}
for (const m of ALL_MENTORS) {
  COLLEGE_COUNT_MAP[m.collegeId] = (COLLEGE_COUNT_MAP[m.collegeId] || 0) + 1
}

const PHD_TOTAL = ALL_MENTORS.filter((m) => m.degreeType === '博导').length
const MASTER_TOTAL = ALL_MENTORS.filter((m) => m.degreeType === '硕导').length

function getFacultyUrl(college: CollegeSource): string {
  return FACULTY_PATH_MAP[college.id] || `https://${college.host}/`
}

function readIds(key: string): string[] {
  try {
    const raw = localStorage.getItem(key)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

function writeIds(key: string, ids: string[]) {
  try {
    localStorage.setItem(key, JSON.stringify(ids))
  } catch {
    /* ignore */
  }
}

const GROUP_TONE: Record<CollegeGroup, string> = {
  工科: 'cyan',
  农生: 'green',
  理科: 'indigo',
  医学: 'rose',
  经管文: 'amber',
  特色与书院: 'violet'
}

const COLLEGE_TONE: Record<string, string> = Object.fromEntries(
  COLLEGES.map((c) => [c.id, GROUP_TONE[c.group] || 'indigo'])
)

export function MentorsPage(props: {
  onBack: () => void
  onToast?: (msg: string) => void
}) {
  const [mode, setMode] = useState<'cards' | 'colleges'>('cards')
  const [query, setQuery] = useState('')
  const [collegeFilter, setCollegeFilter] = useState<string>('all')
  const [degreeFilter, setDegreeFilter] = useState<'all' | '博导' | '硕导' | 'fav'>('all')
  const [collegesExpanded, setCollegesExpanded] = useState(false)
  const [group, setGroup] = useState<'全部' | CollegeGroup>('全部')
  const [favMentors, setFavMentors] = useState<string[]>(() => readIds(FAV_MENTORS_KEY))
  const [favColleges, setFavColleges] = useState<string[]>(() => readIds(FAV_COLLEGES_KEY))
  const [visibleCount, setVisibleCount] = useState(40)

  const favMentorSet = useMemo(() => new Set(favMentors), [favMentors])
  const favCollegeSet = useMemo(() => new Set(favColleges), [favColleges])

  const toggleFavMentor = (id: string) => {
    haptic('light')
    setFavMentors((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [id, ...prev]
      writeIds(FAV_MENTORS_KEY, next)
      return next
    })
  }

  const toggleFavCollege = (id: string) => {
    haptic('light')
    setFavColleges((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [id, ...prev]
      writeIds(FAV_COLLEGES_KEY, next)
      return next
    })
  }

  const openUrl = (url: string, title: string) => {
    haptic('light')
    void data.openInApp(url, title).then((ok) => {
      if (!ok) {
        void data.openExternal(url)
        props.onToast?.('已使用外部浏览器打开')
      }
    })
  }

  const copyEmail = async (email: string) => {
    haptic('light')
    try {
      await navigator.clipboard.writeText(email)
      props.onToast?.(`已复制邮箱：${email}`)
    } catch {
      props.onToast?.(email)
    }
  }

  const jumpToCollegeCards = (collegeId: string) => {
    haptic('light')
    setCollegeFilter(collegeId)
    setDegreeFilter('all')
    setQuery('')
    setVisibleCount(40)
    setMode('cards')
  }

  const filteredMentors = useMemo(() => {
    const q = query.trim().toLowerCase()
    return ALL_MENTORS.filter((m) => {
      if (collegeFilter !== 'all' && m.collegeId !== collegeFilter) return false
      if (degreeFilter === 'fav' && !favMentorSet.has(m.id)) return false
      if ((degreeFilter === '博导' || degreeFilter === '硕导') && m.degreeType !== degreeFilter) return false
      if (!q) return true
      const hay = `${m.name} ${m.collegeName} ${m.collegeShort} ${m.title} ${m.degreeType} ${m.directions.join(' ')} ${m.email}`.toLowerCase()
      return hay.includes(q)
    })
  }, [query, collegeFilter, degreeFilter, favMentorSet])

  const shownMentors = useMemo(() => filteredMentors.slice(0, visibleCount), [filteredMentors, visibleCount])

  const filteredColleges = useMemo(() => {
    const q = query.trim().toLowerCase()
    return COLLEGES.filter((c) => {
      if (group !== '全部' && c.group !== group) return false
      if (!q) return true
      return (
        c.shortName.toLowerCase().includes(q) ||
        c.fullName.toLowerCase().includes(q) ||
        c.group.toLowerCase().includes(q) ||
        c.host.toLowerCase().includes(q)
      )
    })
  }, [query, group])

  const favCollegeList = useMemo(
    () => filteredColleges.filter((c) => favCollegeSet.has(c.id)),
    [filteredColleges, favCollegeSet]
  )

  const groupedSections = useMemo(() => {
    const map = new Map<CollegeGroup, CollegeSource[]>()
    for (const c of filteredColleges) {
      if (!map.has(c.group)) map.set(c.group, [])
      map.get(c.group)!.push(c)
    }
    return COLLEGE_GROUPS.filter((g) => map.has(g)).map((g) => ({
      group: g,
      items: map.get(g)!
    }))
  }, [filteredColleges])

  const renderCollegeRow = (college: CollegeSource) => {
    const tone = GROUP_TONE[college.group]
    const isFav = favCollegeSet.has(college.id)
    const count = COLLEGE_COUNT_MAP[college.id] || 0
    return (
      <div key={college.id} className="mentor-college-row">
        <button
          type="button"
          className="mentor-college-main"
          onClick={() =>
            count > 0
              ? jumpToCollegeCards(college.id)
              : openUrl(getFacultyUrl(college), `${college.shortName} · 师资队伍`)
          }
        >
          <span className={`campus-hub-ico is-${tone}`} aria-hidden="true">
            <Icon name="user" />
          </span>
          <span className="mentor-college-copy">
            <b>{college.fullName}</b>
            <small>
              {count > 0 ? `已收录 ${count} 位 · 点击查看卡片` : `${college.host} · 学院官网`}
            </small>
          </span>
          {count > 0 ? (
            <span className="mentor-college-pill">{count} 位</span>
          ) : (
            <Icon name="arrow" className="campus-hub-arrow" />
          )}
        </button>
        {count > 0 ? (
          <button
            type="button"
            className="mentor-fav-btn"
            aria-label={`打开${college.shortName}官网名录`}
            onClick={() => openUrl(getFacultyUrl(college), `${college.shortName} · 师资名录`)}
          >
            <Icon name="external" />
          </button>
        ) : null}
        <button
          type="button"
          className={`mentor-fav-btn${isFav ? ' is-fav' : ''}`}
          aria-label={isFav ? `取消置顶${college.shortName}` : `置顶${college.shortName}`}
          onClick={() => toggleFavCollege(college.id)}
        >
          <Icon name="heart" />
        </button>
      </div>
    )
  }

  return (
    <div className="campus-hub mentors-page">
      <div className="campus-hub-ambient" aria-hidden="true" />
      <PageHeader
        title="导师查询"
        sub={`${MENTOR_COLLEGES.length} 学院 · ${ALL_MENTORS.length} 位师资 · 同步于 ${mentorsData.updatedAt}`}
        eyebrow="FACULTY & MENTORS"
        refreshing={false}
        onRefresh={() =>
          props.onToast?.(`已加载本地导师库（${MENTOR_COLLEGES.length} 学院 ${ALL_MENTORS.length} 位，离线秒搜）`)
        }
        onBack={props.onBack}
      />

      <div className="study-hub-switcher" role="tablist" aria-label="导师视图切换">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'cards'}
          className={`study-hub-tab${mode === 'cards' ? ' is-active' : ''}`}
          onClick={() => {
            haptic('light')
            setMode('cards')
          }}
        >
          <Icon name="user" />
          <span>导师卡片 ({ALL_MENTORS.length})</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'colleges'}
          className={`study-hub-tab${mode === 'colleges' ? ' is-active' : ''}`}
          onClick={() => {
            haptic('light')
            setMode('colleges')
          }}
        >
          <Icon name="grid" />
          <span>全部学院 ({COLLEGES.length})</span>
        </button>
      </div>

      <div className="mentor-search-wrap">
        <Icon name="search" />
        <input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setVisibleCount(40)
          }}
          placeholder={mode === 'cards' ? '搜姓名、研究方向（如 轴承、视觉、新能源、法学…）' : '搜索学院名称…'}
          aria-label="搜索导师或学院"
        />
        {query ? (
          <button
            type="button"
            className="mentor-search-clear"
            aria-label="清空搜索"
            onClick={() => setQuery('')}
          >
            <Icon name="close" />
          </button>
        ) : null}
      </div>

      {mode === 'cards' ? (
        <>
          <div className="mentor-stats-bar" role="tablist" aria-label="按类型快速筛选">
            {(
              [
                ['all', '全部', ALL_MENTORS.length],
                ['博导', '博导', PHD_TOTAL],
                ['硕导', '硕导', MASTER_TOTAL],
                ['fav', '收藏', favMentors.length]
              ] as const
            ).map(([k, label, num]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={degreeFilter === k}
                className={`mentor-stat-pill${degreeFilter === k ? ' is-active' : ''}`}
                onClick={() => {
                  haptic('light')
                  setDegreeFilter(k)
                  setVisibleCount(40)
                }}
              >
                <b>{num}</b>
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="mentor-college-filter-head">
            <span className="mentor-filter-hint">
              {collegeFilter === 'all'
                ? `已覆盖 ${MENTOR_COLLEGES.length} 学院 · 匹配 ${filteredMentors.length} 位`
                : `${MENTOR_COLLEGES.find((c) => c.id === collegeFilter)?.name || ''} · ${filteredMentors.length} 位`}
            </span>
            <button
              type="button"
              className="mentor-filter-toggle"
              onClick={() => {
                haptic('light')
                setCollegesExpanded((v) => !v)
              }}
            >
              {collegesExpanded ? '收起学院' : '展开全部'}
            </button>
          </div>

          <div
            className={`mentor-group-chips${collegesExpanded ? ' is-wrap' : ''}`}
            role="tablist"
            aria-label="按学院筛选"
          >
            <button
              type="button"
              className={`mentor-chip${collegeFilter === 'all' ? ' is-active' : ''}`}
              onClick={() => {
                haptic('light')
                setCollegeFilter('all')
                setVisibleCount(40)
              }}
            >
              全部学院
            </button>
            {MENTOR_COLLEGES.map((c) => {
              const cnt = COLLEGE_COUNT_MAP[c.id] || 0
              return (
                <button
                  key={c.id}
                  type="button"
                  className={`mentor-chip${collegeFilter === c.id ? ' is-active' : ''}`}
                  onClick={() => {
                    haptic('light')
                    setCollegeFilter(c.id)
                    setVisibleCount(40)
                  }}
                >
                  <span>{c.shortName.replace(/学院$/, '')}</span>
                  <em>{cnt}</em>
                </button>
              )
            })}
          </div>

          {shownMentors.length > 0 ? (
            <div className="mentor-card-list">
              {shownMentors.map((m) => {
                const isFav = favMentorSet.has(m.id)
                const tone = COLLEGE_TONE[m.collegeId] || 'indigo'
                return (
                  <article key={m.id} className="mentor-card">
                    <div className="mentor-card-head">
                      <span className={`mentor-avatar is-${tone}`} aria-hidden="true">
                        {m.name.slice(-2)}
                      </span>
                      <div className="mentor-card-meta">
                        <div className="mentor-card-name-row">
                          <b>{m.name}</b>
                          {m.title ? <span className="mentor-tag is-title">{m.title}</span> : null}
                          {m.degreeType ? (
                            <span className={`mentor-tag ${m.degreeType === '博导' ? 'is-phd' : 'is-master'}`}>
                              {m.degreeType}
                            </span>
                          ) : null}
                        </div>
                        <small>{m.collegeName}</small>
                      </div>
                      <button
                        type="button"
                        className={`mentor-fav-btn${isFav ? ' is-fav' : ''}`}
                        aria-label={isFav ? `取消收藏${m.name}` : `收藏${m.name}`}
                        onClick={() => toggleFavMentor(m.id)}
                      >
                        <Icon name="heart" />
                      </button>
                    </div>

                    {m.directions.length > 0 ? (
                      <div className="mentor-dir-tags">
                        {m.directions.map((d) => (
                          <span key={d} className="mentor-dir-tag">
                            {d}
                          </span>
                        ))}
                      </div>
                    ) : null}

                    <div className="mentor-card-actions">
                      {m.email ? (
                        <button
                          type="button"
                          className="mentor-action-btn"
                          onClick={() => void copyEmail(m.email)}
                        >
                          <Icon name="copy" />
                          <span>{m.email}</span>
                        </button>
                      ) : (
                        <span className="mentor-action-empty">
                          {m.hasProfile === false ? '官网仅公开名录' : '官网未公开邮箱'}
                        </span>
                      )}
                      <button
                        type="button"
                        className="mentor-action-btn is-primary"
                        onClick={() =>
                          openUrl(
                            m.homepageUrl,
                            m.hasProfile === false ? `${m.collegeShort} · 导师名录` : `${m.name} · ${m.collegeShort}`
                          )
                        }
                      >
                        <Icon name="external" />
                        <span>{m.hasProfile === false ? '官网名录' : '官网主页'}</span>
                      </button>
                    </div>
                  </article>
                )
              })}
              {visibleCount < filteredMentors.length ? (
                <button
                  type="button"
                  className="mentor-load-more"
                  onClick={() => {
                    haptic('light')
                    setVisibleCount((n) => n + 40)
                  }}
                >
                  展开更多（剩余 {filteredMentors.length - visibleCount} 位）
                </button>
              ) : null}
            </div>
          ) : (
            <section className="campus-hub-glass-panel">
              <p className="mentor-empty-text">没有匹配的导师，换个关键词或筛选条件试试。</p>
            </section>
          )}
        </>
      ) : (
        <>
          <div className="mentor-group-chips" role="tablist" aria-label="按学部筛选">
            {(['全部', ...COLLEGE_GROUPS] as const).map((g) => (
              <button
                key={g}
                type="button"
                className={`mentor-chip${group === g ? ' is-active' : ''}`}
                onClick={() => {
                  haptic('light')
                  setGroup(g)
                }}
              >
                {g}
              </button>
            ))}
          </div>

          {favCollegeList.length > 0 ? (
            <section className="campus-hub-glass-panel" aria-label="已置顶学院">
              <h2 className="campus-hub-panel-title">已置顶</h2>
              <div className="mentor-college-list">{favCollegeList.map(renderCollegeRow)}</div>
            </section>
          ) : null}

          {groupedSections.length > 0 ? (
            groupedSections.map((sec) => (
              <section key={sec.group} className="campus-hub-glass-panel" aria-label={`${sec.group}学院`}>
                <div className="campus-hub-panel-head">
                  <h2 className="campus-hub-panel-title">{sec.group}</h2>
                  <span className="campus-hub-campus-chip">{sec.items.length} 个学院</span>
                </div>
                <div className="mentor-college-list">{sec.items.map(renderCollegeRow)}</div>
              </section>
            ))
          ) : (
            <section className="campus-hub-glass-panel">
              <p className="mentor-empty-text">没有匹配的学院，换个关键词试试。</p>
            </section>
          )}
        </>
      )}

      <p className="footer-note">
        仅收录各学院官网公开师资信息 · 已覆盖 {MENTOR_COLLEGES.length} 学院共 {ALL_MENTORS.length} 位 · 每周自动同步
      </p>
    </div>
  )
}
