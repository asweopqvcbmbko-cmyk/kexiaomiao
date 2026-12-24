import { useMemo, useState } from 'react'
import { Empty, PageHeader } from '../components/ui'
import { haptic } from '../haptics'
import { Icon } from '../icons'
import {
  calcFitnessStandardScore,
  parseEnduranceTimeToSec,
  type FitnessGender,
  type FitnessGradeGroup
} from '../lib/fitness-standard'
import { calcCampusRunBonus, calcGraduationFitnessScore, normalizeFitnessRawValue } from '../lib/grades'
import type { FitnessResult } from '../types'

const FITNESS_PORTAL_URL = 'https://tzcs-haust-edu-cn-s.haust.edu.cn/Home/Index'

const FITNESS_SCHEDULE_ROWS = [
  { spring: '—', autumn: '大一上（室内外）', year: '第一年度', usage: '大二评优评先' },
  { spring: '大一下（室内外）', autumn: '大二上', year: '第二年度', usage: '大三评优评先' },
  { spring: '大二下（室内外）', autumn: '—', year: '第三年度', usage: '大四评优评先' },
  { spring: '大三下（室内）', autumn: '大四上（室外）', year: '第四年度', usage: '毕业体测' }
]

const REGULAR_RUN_TIERS = [
  { range: '100 – 120 次', bonus: '+1 分' },
  { range: '121 – 140 次', bonus: '+2 分' },
  { range: '141 – 160 次', bonus: '+3 分' },
  { range: '161 – 180 次', bonus: '+4 分' },
  { range: '≥ 181 次', bonus: '+5 分' }
]

const FRESHMAN_RUN_TIERS = [
  { range: '50 – 60 次', bonus: '+1 分' },
  { range: '61 – 70 次', bonus: '+2 分' },
  { range: '71 – 80 次', bonus: '+3 分' },
  { range: '81 – 90 次', bonus: '+4 分' },
  { range: '≥ 91 次', bonus: '+5 分' }
]

type FitnessTab = 'scores' | 'calc' | 'guide'

function numOrNull(raw: string): number | null {
  const s = raw.trim()
  if (!s) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

export function FitnessPage(props: {
  data: FitnessResult | null
  syncing: boolean
  onSync: () => void
  onOpenPortal: (url: string, title: string) => void
  onBack: () => void
}) {
  const records = props.data?.records || []
  const [tab, setTab] = useState<FitnessTab>('scores')

  // 国家体测标准分估算器状态
  const [gender, setGender] = useState<FitnessGender>('male')
  const [gradeGroup, setGradeGroup] = useState<FitnessGradeGroup>('junior')
  const [heightCm, setHeightCm] = useState<string>('')
  const [weightKg, setWeightKg] = useState<string>('')
  const [vitalMl, setVitalMl] = useState<string>('')
  const [run50Sec, setRun50Sec] = useState<string>('')
  const [sitReachCm, setSitReachCm] = useState<string>('')
  const [jumpCm, setJumpCm] = useState<string>('')
  const [strengthReps, setStrengthReps] = useState<string>('')
  const [enduranceRaw, setEnduranceRaw] = useState<string>('')

  // 河科大校园跑加分（大一新生学期累计 vs 常规年级年度累计）
  const [runMode, setRunMode] = useState<'regular' | 'freshman'>('regular')
  const [runCount, setRunCount] = useState<string>('')
  const [applyRunBonus, setApplyRunBonus] = useState<boolean>(true)

  // 毕业体测总分测算（支持手动录入各年度分数，自动按前3年均值×50%+第4年×50%核算）
  const [y1, setY1] = useState<string>('')
  const [y2, setY2] = useState<string>('')
  const [y3, setY3] = useState<string>('')
  const [y4, setY4] = useState<string>('')

  const runBonusInfo = useMemo(
    () => calcCampusRunBonus(Number(runCount) || 0, runMode),
    [runCount, runMode]
  )

  const standardCalc = useMemo(
    () =>
      calcFitnessStandardScore({
        gender,
        gradeGroup,
        heightCm: numOrNull(normalizeFitnessRawValue('身高', heightCm).replace(/ cm$/, '')),
        weightKg: numOrNull(weightKg),
        vitalCapacityMl: numOrNull(vitalMl),
        run50mSec: numOrNull(run50Sec),
        sitAndReachCm: numOrNull(sitReachCm),
        standingJumpCm: numOrNull(normalizeFitnessRawValue('立定跳远', jumpCm).replace(/ cm$/, '')),
        strengthReps: numOrNull(strengthReps),
        enduranceSec: parseEnduranceTimeToSec(enduranceRaw),
        campusRunBonus: applyRunBonus ? runBonusInfo.bonus : 0
      }),
    [
      gender,
      gradeGroup,
      heightCm,
      weightKg,
      vitalMl,
      run50Sec,
      sitReachCm,
      jumpCm,
      strengthReps,
      enduranceRaw,
      applyRunBonus,
      runBonusInfo.bonus
    ]
  )

  const itemByKey = useMemo(
    () => Object.fromEntries(standardCalc.items.map((item) => [item.key, item])),
    [standardCalc.items]
  )

  const gradCalc = useMemo(
    () =>
      calcGraduationFitnessScore({
        y1: numOrNull(y1),
        y2: numOrNull(y2),
        y3: numOrNull(y3),
        y4: numOrNull(y4)
      }),
    [y1, y2, y3, y4]
  )

  const syncTime = props.data?.fetchedAt
    ? new Date(props.data.fetchedAt).toLocaleString('zh-CN', {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      })
    : ''

  const renderBadge = (key: keyof typeof itemByKey) => {
    const it = itemByKey[key]
    if (!it || it.score == null) {
      return <small className="muted">权重 {Math.round((it?.weight || 0) * 100)}%</small>
    }
    const ok = it.score >= 80
    const bad = it.score < 60
    return (
      <small
        style={{
          fontWeight: 700,
          color: bad ? '#dc2626' : ok ? '#059669' : 'var(--ik-iris)'
        }}
      >
        {it.score}分{it.bonus > 0 ? ` +${it.bonus}` : ''} · {it.level}
      </small>
    )
  }

  return (
    <div className="subpage" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <PageHeader
        title="体质测试"
        sub={syncTime ? `更新于 ${syncTime}` : '体测成绩 · 分数估算 · 安排公告'}
        refreshing={props.syncing}
        onRefresh={props.onSync}
        onBack={props.onBack}
      />

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '8px 12px',
          borderRadius: 12,
          background: 'var(--ik-iris-tint, rgba(85, 72, 217, 0.08))',
          color: 'var(--ik-iris, var(--brand))',
          fontSize: 12,
          fontWeight: 600
        }}
      >
        <Icon name="shield" />
        <span>体测数据仅通过学校 WebVPN 在本地直连解析，绝不上传云端，退出账号自动清空。</span>
      </div>

      {/* 三栏分段切换 */}
      <div className="sheet-seg-3" role="tablist" aria-label="体测功能切换">
        <button
          type="button"
          className={`sheet-seg-btn${tab === 'scores' ? ' is-on' : ''}`}
          onClick={() => {
            haptic('light')
            setTab('scores')
          }}
        >
          体测成绩
        </button>
        <button
          type="button"
          className={`sheet-seg-btn${tab === 'calc' ? ' is-on' : ''}`}
          onClick={() => {
            haptic('light')
            setTab('calc')
          }}
        >
          分数估算
        </button>
        <button
          type="button"
          className={`sheet-seg-btn${tab === 'guide' ? ' is-on' : ''}`}
          onClick={() => {
            haptic('light')
            setTab('guide')
          }}
        >
          安排公告
        </button>
      </div>

      {tab === 'scores' ? (
        <>
          <section
            className="card"
            style={{ padding: 14, borderRadius: 20, display: 'flex', flexDirection: 'column', gap: 10 }}
          >
            <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--ik-ink)' }}>
              校外免配环境直达官方体测网（tzcs.haust.edu.cn）
            </div>
            <p className="small muted" style={{ margin: 0, lineHeight: 1.55 }}>
              点「打开官方体测网」登录后点进你的体测成绩页，系统会自动顺手抓取并生成本地卡片；也可关闭后再点「同步成绩」。
            </p>
            <div className="sheet-actions" style={{ marginTop: 2 }}>
              <button
                type="button"
                className="sheet-btn sheet-btn-primary"
                onClick={() => {
                  haptic('light')
                  props.onOpenPortal(FITNESS_PORTAL_URL, '河南科技大学体质测试系统')
                }}
              >
                <Icon name="external" /> 打开官方体测网
              </button>
              <button
                type="button"
                className="sheet-btn sheet-btn-cancel"
                disabled={props.syncing}
                onClick={() => {
                  haptic('light')
                  props.onSync()
                }}
              >
                {props.syncing ? '同步中…' : '同步成绩'}
              </button>
            </div>
          </section>

          {records.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {records.map((rec, idx) => (
                <section
                  key={`${rec.year}-${idx}`}
                  className="card"
                  style={{ padding: 15, borderRadius: 20, display: 'flex', flexDirection: 'column', gap: 12 }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <div>
                      <div style={{ fontSize: 12, color: 'var(--ik-slate)', fontWeight: 600 }}>{rec.year}</div>
                      <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--ik-ink)', lineHeight: 1.15 }}>
                        {rec.totalScore}
                        <small style={{ fontSize: 13, fontWeight: 600, marginLeft: 4 }}>分</small>
                      </div>
                    </div>
                    {rec.level ? (
                      <span
                        style={{
                          padding: '5px 12px',
                          borderRadius: 999,
                          background: /优秀|良好/.test(rec.level)
                            ? 'rgba(16, 185, 129, 0.14)'
                            : /不及格/.test(rec.level)
                              ? 'rgba(239, 68, 68, 0.14)'
                              : 'var(--ik-iris-tint)',
                          color: /优秀|良好/.test(rec.level)
                            ? '#059669'
                            : /不及格/.test(rec.level)
                              ? '#dc2626'
                              : 'var(--ik-iris)',
                          fontSize: 13,
                          fontWeight: 700
                        }}
                      >
                        {rec.level}
                      </span>
                    ) : null}
                  </div>
                  {rec.metrics.length > 0 ? (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                      {rec.metrics.map((m, i) => (
                        <div
                          key={`${m.name}-${i}`}
                          style={{
                            padding: '9px 11px',
                            borderRadius: 12,
                            background: 'var(--ik-ground)',
                            border: '1px solid var(--line)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 2
                          }}
                        >
                          <span style={{ fontSize: 11.5, color: 'var(--ik-slate)', fontWeight: 600 }}>{m.name}</span>
                          <b style={{ fontSize: 15, color: 'var(--ik-ink)' }}>{normalizeFitnessRawValue(m.name, m.rawValue, m.headerUnit) || '—'}</b>
                          {m.score || m.level ? (
                            <small style={{ fontSize: 11, color: 'var(--ik-grey)' }}>
                              {[m.score ? `${m.score}分` : '', m.level].filter(Boolean).join(' · ')}
                            </small>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  ) : null}
                </section>
              ))}
            </div>
          ) : (
            <Empty
              title="暂未同步到本地体测卡片"
              sub="点击上方「打开官方体测网」登录后点进成绩页会自动抓取；也可以切到「分数估算」按国标自测体测分"
            />
          )}

          {/* 毕业体测总分测算卡 */}
          <section className="card" style={{ padding: 14, borderRadius: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <b style={{ fontSize: 14, color: 'var(--ik-ink)' }}>毕业体测总分测算</b>
              <span className="sheet-section-badge">
                {gradCalc.total != null ? `${gradCalc.total} 分 · ${gradCalc.passed ? '达标' : '未达 50 分'}` : '毕业线 ≥ 50 分'}
              </span>
            </div>
            <small className="muted">公式：毕业成绩 = 前 3 年平均分 × 50% + 第 4 年成绩 × 50%</small>
            <div className="sheet-grid-2">
              <label className="sheet-field">
                <span>第一年度（大一）</span>
                <input type="text" inputMode="decimal" placeholder="如 78" value={y1} onChange={(e) => setY1(e.target.value)} />
              </label>
              <label className="sheet-field">
                <span>第二年度（大二）</span>
                <input type="text" inputMode="decimal" placeholder="如 82" value={y2} onChange={(e) => setY2(e.target.value)} />
              </label>
              <label className="sheet-field">
                <span>第三年度（大三）</span>
                <input type="text" inputMode="decimal" placeholder="如 80" value={y3} onChange={(e) => setY3(e.target.value)} />
              </label>
              <label className="sheet-field">
                <span>第四年度（毕业年）</span>
                <input type="text" inputMode="decimal" placeholder="如 76" value={y4} onChange={(e) => setY4(e.target.value)} />
              </label>
            </div>
          </section>
        </>
      ) : tab === 'calc' ? (
        /* 《国家学生体质健康标准（2014）》分数估算 + 河科大校园跑加分联动 */
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <section
            className="card"
            style={{
              padding: 16,
              borderRadius: 22,
              background:
                standardCalc.totalScore >= 80
                  ? 'linear-gradient(135deg, #0d9488 0%, #14b8a6 58%, #2dd4bf 100%)'
                  : 'linear-gradient(135deg, #4f46e5 0%, #5b52e8 55%, #7c6bf0 100%)',
              color: '#ffffff',
              display: 'flex',
              flexDirection: 'column',
              gap: 10
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 12.5, fontWeight: 700, opacity: 0.92 }}>
                国标体测估算总分（{gradeGroup === 'junior' ? '大一/大二' : '大三/大四'} · {gender === 'male' ? '男生' : '女生'}）
              </span>
              <span
                style={{
                  fontSize: 11.5,
                  fontWeight: 700,
                  padding: '3px 10px',
                  borderRadius: 999,
                  background: 'rgba(255,255,255,0.22)'
                }}
              >
                {standardCalc.level}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
              <strong style={{ fontSize: 36, fontWeight: 800, lineHeight: 1.1 }}>
                {standardCalc.filledCount > 0 ? standardCalc.totalScore.toFixed(1) : '—'}
                <small style={{ fontSize: 14, fontWeight: 600, marginLeft: 4 }}>分</small>
              </strong>
              <span style={{ fontSize: 12, opacity: 0.92 }}>
                标准分 {standardCalc.standardScore.toFixed(1)}
                {standardCalc.extraBonus > 0 ? ` + 国标附加 ${standardCalc.extraBonus}` : ''}
                {standardCalc.campusRunBonus > 0 ? ` + 校园跑 ${standardCalc.campusRunBonus}` : ''}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, opacity: 0.9, gap: 8, flexWrap: 'wrap' }}>
              <span>已填 {standardCalc.filledCount}/7 项（满分 100 + 20 附加）</span>
              <span>
                {standardCalc.filledCount === 0
                  ? '填写下方实测数据即可实时估算'
                  : standardCalc.scholarshipEligible
                    ? '✓ 已达奖学金良好线（≥80）'
                    : standardCalc.graduationPass
                      ? `距良好线还差 ${(80 - standardCalc.totalScore).toFixed(1)} 分`
                      : '⚠ 低于毕业线 50 分'}
              </span>
            </div>
          </section>

          {/* 性别 & 年级组切换 + 7 项指标输入 */}
          <section className="card" style={{ padding: 14, borderRadius: 20, display: 'flex', flexDirection: 'column', gap: 11 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <b style={{ fontSize: 14.5, color: 'var(--ik-ink)' }}>国家学生体质健康标准（2014 修订）</b>
              <button
                type="button"
                className="sheet-chip"
                onClick={() => {
                  haptic('light')
                  setHeightCm('')
                  setWeightKg('')
                  setVitalMl('')
                  setRun50Sec('')
                  setSitReachCm('')
                  setJumpCm('')
                  setStrengthReps('')
                  setEnduranceRaw('')
                }}
              >
                清空重填
              </button>
            </div>

            <div className="sheet-seg-2" role="radiogroup" aria-label="性别选择">
              <button
                type="button"
                className={`sheet-seg-btn${gender === 'male' ? ' is-on' : ''}`}
                onClick={() => {
                  haptic('light')
                  setGender('male')
                }}
              >
                男生标准
              </button>
              <button
                type="button"
                className={`sheet-seg-btn${gender === 'female' ? ' is-on' : ''}`}
                onClick={() => {
                  haptic('light')
                  setGender('female')
                }}
              >
                女生标准
              </button>
            </div>

            <div className="sheet-seg-2" role="radiogroup" aria-label="年级组选择">
              <button
                type="button"
                className={`sheet-seg-btn${gradeGroup === 'junior' ? ' is-on' : ''}`}
                onClick={() => {
                  haptic('light')
                  setGradeGroup('junior')
                }}
              >
                大一 · 大二组
              </button>
              <button
                type="button"
                className={`sheet-seg-btn${gradeGroup === 'senior' ? ' is-on' : ''}`}
                onClick={() => {
                  haptic('light')
                  setGradeGroup('senior')
                }}
              >
                大三 · 大四组
              </button>
            </div>

            <div className="sheet-grid-2">
              <label className="sheet-field">
                <span style={{ display: 'flex', justifyContent: 'space-between', gap: 4 }}>
                  <span>身高 (cm)</span>
                  {itemByKey.bmi?.detail ? (
                    <small style={{ color: 'var(--ik-iris)', fontWeight: 600 }}>{itemByKey.bmi.detail}</small>
                  ) : null}
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder={gender === 'male' ? '如 175' : '如 163'}
                  value={heightCm}
                  onChange={(e) => setHeightCm(e.target.value)}
                />
              </label>

              <label className="sheet-field">
                <span style={{ display: 'flex', justifyContent: 'space-between', gap: 4 }}>
                  <span>体重 (kg)</span>
                  {renderBadge('bmi')}
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder={gender === 'male' ? '如 66' : '如 52'}
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                />
              </label>

              <label className="sheet-field">
                <span style={{ display: 'flex', justifyContent: 'space-between', gap: 4 }}>
                  <span>肺活量 (mL)</span>
                  {renderBadge('vital')}
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder={gender === 'male' ? '如 4400' : '如 3050'}
                  value={vitalMl}
                  onChange={(e) => setVitalMl(e.target.value.replace(/[^\d]/g, ''))}
                />
              </label>

              <label className="sheet-field">
                <span style={{ display: 'flex', justifyContent: 'space-between', gap: 4 }}>
                  <span>50 米跑 (秒)</span>
                  {renderBadge('run50')}
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder={gender === 'male' ? '如 7.3' : '如 8.5'}
                  value={run50Sec}
                  onChange={(e) => setRun50Sec(e.target.value)}
                />
              </label>

              <label className="sheet-field">
                <span style={{ display: 'flex', justifyContent: 'space-between', gap: 4 }}>
                  <span>坐位体前屈 (cm)</span>
                  {renderBadge('sitReach')}
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="如 16.5（可负）"
                  value={sitReachCm}
                  onChange={(e) => setSitReachCm(e.target.value)}
                />
              </label>

              <label className="sheet-field">
                <span style={{ display: 'flex', justifyContent: 'space-between', gap: 4 }}>
                  <span>立定跳远 (cm)</span>
                  {renderBadge('jump')}
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder={gender === 'male' ? '如 245' : '如 180'}
                  value={jumpCm}
                  onChange={(e) => setJumpCm(e.target.value.replace(/[^\d]/g, ''))}
                />
              </label>

              <label className="sheet-field">
                <span style={{ display: 'flex', justifyContent: 'space-between', gap: 4 }}>
                  <span>{gender === 'male' ? '引体向上 (个)' : '仰卧起坐 (个/分)'}</span>
                  {renderBadge('strength')}
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder={gender === 'male' ? '如 13' : '如 42'}
                  value={strengthReps}
                  onChange={(e) => setStrengthReps(e.target.value.replace(/[^\d]/g, ''))}
                />
              </label>

              <label className="sheet-field">
                <span style={{ display: 'flex', justifyContent: 'space-between', gap: 4 }}>
                  <span>{gender === 'male' ? '1000 米跑' : '800 米跑'}</span>
                  {renderBadge('endurance')}
                </span>
                <input
                  type="text"
                  placeholder={gender === 'male' ? '如 3:55 或 3.55' : '如 3:50 或 3.50'}
                  value={enduranceRaw}
                  onChange={(e) => setEnduranceRaw(e.target.value)}
                />
              </label>
            </div>

            <small className="muted" style={{ lineHeight: 1.5 }}>
              权重：BMI 15%、肺活量 15%、50 米 20%、体前屈 10%、跳远 10%、{gender === 'male' ? '引体向上' : '仰卧起坐'} 10%、{gender === 'male' ? '1000 米' : '800 米'} 20%。超过 100 分部分自动计算国标附加分（最高 +20 分）。
            </small>
          </section>

          {/* 河科大校园跑体测加分（区分大一新生学期累计 / 常规年级年度累计） */}
          <section className="card" style={{ padding: 14, borderRadius: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <b style={{ fontSize: 14.5, color: 'var(--ik-ink)' }}>河科大校园跑体测加分</b>
              <button
                type="button"
                className={`sheet-chip${applyRunBonus ? ' is-on' : ''}`}
                onClick={() => {
                  haptic('light')
                  setApplyRunBonus((v) => !v)
                }}
              >
                {applyRunBonus ? `已计入总分 (+${runBonusInfo.bonus})` : '未计入总分'}
              </button>
            </div>

            <div className="sheet-seg-2" role="radiogroup" aria-label="校园跑年级档位">
              <button
                type="button"
                className={`sheet-seg-btn${runMode === 'freshman' ? ' is-on' : ''}`}
                onClick={() => {
                  haptic('light')
                  setRunMode('freshman')
                }}
              >
                大一新生（学期累计）
              </button>
              <button
                type="button"
                className={`sheet-seg-btn${runMode === 'regular' ? ' is-on' : ''}`}
                onClick={() => {
                  haptic('light')
                  setRunMode('regular')
                }}
              >
                大二至大四（年度累计）
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <label className="sheet-field" style={{ flex: 1 }}>
                <span>已累计有效跑步次数（{runMode === 'freshman' ? '大一学期' : '常规年度'}）</span>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder={runMode === 'freshman' ? '输入次数，如 65（50次起加分）' : '输入次数，如 125（100次起加分）'}
                  value={runCount}
                  onChange={(e) => setRunCount(e.target.value.replace(/[^\d]/g, ''))}
                />
              </label>
              <div
                style={{
                  minWidth: 74,
                  textAlign: 'center',
                  padding: '10px 8px',
                  borderRadius: 14,
                  background: 'rgba(13, 148, 136, 0.12)',
                  color: '#0d9488'
                }}
              >
                <div style={{ fontSize: 10.5, fontWeight: 600 }}>预计加分</div>
                <strong style={{ fontSize: 20, fontWeight: 800 }}>+{runBonusInfo.bonus}</strong>
              </div>
            </div>

            <small className="muted">
              {runBonusInfo.nextTarget != null
                ? `当前 ${runMode === 'freshman' ? '大一新生' : '大二至大四'} 档：再跑 ${runBonusInfo.needMore} 次可升至 +${runBonusInfo.bonus + 1} 分（${runBonusInfo.nextTarget} 次）`
                : '已达校园跑最高档 +5 分！'}
            </small>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6 }}>
              {(runMode === 'freshman' ? FRESHMAN_RUN_TIERS : REGULAR_RUN_TIERS).map((row) => (
                <div
                  key={row.range}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '8px 10px',
                    borderRadius: 10,
                    background: 'var(--ik-ground)',
                    border: '1px solid var(--line)',
                    fontSize: 12.5
                  }}
                >
                  <span style={{ color: 'var(--ik-ink)', fontWeight: 600 }}>{row.range}</span>
                  <b style={{ color: '#0d9488' }}>{row.bonus}</b>
                </div>
              ))}
            </div>

            <div style={{ fontSize: 12, lineHeight: 1.6, color: 'var(--ik-slate)' }}>
              <div>• <b>计量规则</b>：男生每次 ≥ 2 公里；女生每次 ≥ 1.5 公里。</div>
              <div>• <b>活动周期</b>：运动世界校园跑一般自开学第一天起至 12 月底结束。</div>
              <div>• <b>体育课占比</b>：校园跑在体育课成绩中占 12 分，体测占 16%，具体规则以任课体育老师通知为准。</div>
            </div>
          </section>
        </div>
      ) : (
        /* 体测安排与政策公告 */
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <section className="card" style={{ padding: 14, borderRadius: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <b style={{ fontSize: 15, color: 'var(--ik-ink)' }}>河科大体测年度安排</b>
              <span className="sheet-section-badge">共上报 4 次成绩</span>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--line)', color: 'var(--ik-slate)', textAlign: 'left' }}>
                    <th style={{ padding: '7px 4px' }}>年度</th>
                    <th style={{ padding: '7px 4px' }}>3–6 月</th>
                    <th style={{ padding: '7px 4px' }}>9–11 月</th>
                    <th style={{ padding: '7px 4px' }}>用途</th>
                  </tr>
                </thead>
                <tbody>
                  {FITNESS_SCHEDULE_ROWS.map((r) => (
                    <tr key={r.year} style={{ borderBottom: '1px dashed var(--line)', color: 'var(--ik-ink)' }}>
                      <td style={{ padding: '8px 4px', fontWeight: 700 }}>{r.year}</td>
                      <td style={{ padding: '8px 4px' }}>{r.spring}</td>
                      <td style={{ padding: '8px 4px' }}>{r.autumn}</td>
                      <td style={{ padding: '8px 4px', color: 'var(--ik-iris)', fontWeight: 600 }}>{r.usage}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="small muted" style={{ margin: 0, lineHeight: 1.55 }}>
              备注：大一下与大二上两个学期单项选择最好成绩记为第二年度体测成绩；大一第一学期即为第一年度成绩。
            </p>
          </section>

          <section className="card" style={{ padding: 14, borderRadius: 20, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <b style={{ fontSize: 14.5, color: 'var(--ik-ink)' }}>核心政策与测试项目</b>
            <div style={{ fontSize: 12.5, lineHeight: 1.65, color: 'var(--ik-body)' }}>
              <div>• <b>奖学金评定要求</b>：《国家学生体质健康标准》成绩需达到良好（<b>80 分</b>）；具体评优与上一年度体测挂钩。</div>
              <div>• <b>毕业条件</b>：毕业体测总分 <b>≥ 50 分</b>（前 3 年平均分 × 50% + 最后一年成绩 × 50%）。</div>
              <div>• <b>免测与保健课</b>：仅残疾学生可办免测（年度记 60 分，可参与奖学金评定）；先天性疾病、心脏病、重伤病可凭三甲医院证明经校医院认定并到体育学院盖章申请保健课。</div>
              <div>• <b>室内项目</b>：身高、体重、肺活量、坐位体前屈。</div>
              <div>• <b>室外项目</b>：立定跳远、引体向上（男）/ 仰卧起坐（女）、50 米跑、1000 米（男）/ 800 米（女）。</div>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
