import { useState } from 'react'
import { Icon } from '../icons'
import { PageHeader, SectionHead } from '../components/ui'
import { periodTime, type Sess } from '../adapters'
import { haptic } from '../haptics'

type CampusId = 'kaiyuan' | 'xiyuan' | 'jinghua'

const CAMPUSES: Array<{ id: CampusId; name: string; ready: boolean; desc: string }> = [
  { id: 'kaiyuan', name: '开元校区', ready: true, desc: '首批精标校区：公教 1–5、工科 1–6、图书馆、食堂与充电桩' },
  { id: 'xiyuan', name: '西苑校区', ready: false, desc: '数据结构已预留，第三阶段后续扩展标注' },
  { id: 'jinghua', name: '景华校区', ready: false, desc: '数据结构已预留，第三阶段后续扩展标注' }
]

const KAIYUAN_LANDMARKS = [
  { name: '公教 1–5 号楼', tag: '教学区', hint: '开元校区核心公共教学楼群' },
  { name: '工科 1–6 号楼', tag: '教学 / 实验', hint: '工科教学与专业实验室集中区' },
  { name: '开元图书馆', tag: '自习', hint: '主馆自习区与图书借阅中心' },
  { name: '嘉园 / 菁园 / 乾园', tag: '生活区', hint: '学生公寓、食堂与电动车充电点' }
]

export function CampusMap(props: {
  todaySessions: Sess[]
  chargerFree: number | null
  chargerTotal: number | null
  refreshing: boolean
  onRefresh: () => void
  onOpenSchedule: () => void
  onOpenCharger: () => void
  onOpenExternal: (url: string) => void
  onAi?: () => void
}) {
  const [campus, setCampus] = useState<CampusId>('kaiyuan')
  const activeCampus = CAMPUSES.find((c) => c.id === campus) || CAMPUSES[0]

  const openAmapSearch = (keyword: string) => {
    haptic('light')
    const q = encodeURIComponent(`河南科技大学开元校区 ${keyword}`)
    props.onOpenExternal(`https://uri.amap.com/search?keyword=${q}&city=410300&callnative=1`)
  }

  return (
    <div className="campus-map-page">
      <PageHeader
        title="地图"
        sub={`${activeCampus.name} · 3D 校园地图`}
        refreshing={props.refreshing}
        onRefresh={props.onRefresh}
        onAi={props.onAi}
      />

      <div className="cm-campus-tabs" role="tablist" aria-label="选择校区">
        {CAMPUSES.map((item) => (
          <button
            key={item.id}
            role="tab"
            aria-selected={campus === item.id}
            className={`cm-campus-tab${campus === item.id ? ' active' : ''}`}
            onClick={() => {
              haptic('light')
              setCampus(item.id)
            }}
          >
            <span>{item.name}</span>
            {!item.ready && <small>规划</small>}
          </button>
        ))}
      </div>

      <section className="card cm-hero">
        <div className="cm-hero-badge">
          <Icon name="map" />
          <span>高德 3D 校园地图 · 第三阶段接入</span>
        </div>
        <h2>{activeCampus.name} 3D 实景导航</h2>
        <p>{activeCampus.desc}</p>
        <div className="cm-hero-actions">
          <button className="softbtn" onClick={() => openAmapSearch(activeCampus.name)}>
            <Icon name="pin" /> 高德地图查看
          </button>
          <button className="softbtn" onClick={props.onOpenCharger}>
            <Icon name="bolt" />
            {props.chargerFree != null && props.chargerTotal != null
              ? `充电桩 ${props.chargerFree}/${props.chargerTotal} 空闲`
              : '查看校园充电桩'}
          </button>
        </div>
      </section>

      <SectionHead title="今日上课楼栋" link="完整课表" onLink={props.onOpenSchedule} />
      {props.todaySessions.length > 0 ? (
        <div className="card cm-list">
          {props.todaySessions.map((s) => {
            const [start] = periodTime(s.start)
            const [, end] = periodTime(s.end)
            const roomLabel = s.room || '教室待定'
            return (
              <button
                key={s.id}
                className="cm-row"
                onClick={() => openAmapSearch(s.room || s.name)}
              >
                <span className="cm-row-dot" data-cat={s.cat} aria-hidden="true" />
                <span className="cm-row-main">
                  <b>{s.name}</b>
                  <small>
                    第 {s.start}{s.end > s.start ? `–${s.end}` : ''} 节（{start}–{end}）· {roomLabel}
                  </small>
                </span>
                <span className="cm-row-go">
                  定位 <Icon name="arrow" />
                </span>
              </button>
            )
          })}
        </div>
      ) : (
        <div className="card cm-empty">
          <Icon name="pin" />
          <span>今天没有排课，点击上方可直接查看校园地图或充电桩。</span>
        </div>
      )}

      <SectionHead title="开元校区常用地标" />
      <div className="cm-landmarks">
        {KAIYUAN_LANDMARKS.map((lm) => (
          <button key={lm.name} className="card cm-landmark" onClick={() => openAmapSearch(lm.name)}>
            <span className="pill">{lm.tag}</span>
            <b>{lm.name}</b>
            <small>{lm.hint}</small>
          </button>
        ))}
      </div>
    </div>
  )
}
