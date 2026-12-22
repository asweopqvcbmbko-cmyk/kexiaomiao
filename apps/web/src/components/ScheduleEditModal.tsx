import { useState } from 'react'
import { periodTime } from '../adapters'
import { Modal } from './ui'

export type ScheduleEditDraft = {
  mode: 'create' | 'edit-custom' | 'override-eams'
  customId?: string
  slotKey?: string
  name: string
  teacher: string
  room: string
  day: number
  start: number
  end: number
  weeks: string
}

const DAY_OPTIONS = [
  { value: 1, short: '一', label: '周一' },
  { value: 2, short: '二', label: '周二' },
  { value: 3, short: '三', label: '周三' },
  { value: 4, short: '四', label: '周四' },
  { value: 5, short: '五', label: '周五' },
  { value: 6, short: '六', label: '周六' },
  { value: 7, short: '日', label: '周日' }
]

const PERIOD_OPTIONS = Array.from({ length: 12 }, (_, idx) => idx + 1)

export function ScheduleEditModal(props: {
  draft: ScheduleEditDraft
  currentWeek: number
  onSave: (next: ScheduleEditDraft) => void
  onDeleteOrHide?: () => void
  onClose: () => void
}) {
  const [name, setName] = useState(props.draft.name)
  const [teacher, setTeacher] = useState(props.draft.teacher)
  const [room, setRoom] = useState(props.draft.room)
  const [day, setDay] = useState(props.draft.day)
  const [start, setStart] = useState(props.draft.start)
  const [end, setEnd] = useState(props.draft.end)
  const [weeks, setWeeks] = useState(props.draft.weeks)
  const [err, setErr] = useState('')

  const title =
    props.draft.mode === 'create'
      ? '添加课程 / 个人日程'
      : props.draft.mode === 'edit-custom'
        ? '编辑自定义日程'
        : '自定义调整教务课程'

  const safeEnd = Math.max(start, end)
  const startClock = periodTime(start)[0]
  const endClock = periodTime(safeEnd)[1]
  const periodCount = safeEnd - start + 1
  const currentDayLabel = DAY_OPTIONS.find((d) => d.value === day)?.label || '周一'

  const weekPresets = [
    { label: `仅第 ${props.currentWeek} 周`, value: String(props.currentWeek) },
    { label: '1-16 周', value: '1-16' },
    { label: '单周', value: '1-16(单)' },
    { label: '双周', value: '1-16(双)' }
  ]

  const handleSave = () => {
    if (!name.trim()) {
      setErr('请填写课程或日程名称')
      return
    }
    if (!weeks.trim()) {
      setErr('请填写周次范围，例如 1-16 或 ' + props.currentWeek)
      return
    }
    props.onSave({
      ...props.draft,
      name: name.trim(),
      teacher: teacher.trim(),
      room: room.trim(),
      day,
      start,
      end: safeEnd,
      weeks: weeks.trim()
    })
  }

  return (
    <Modal title={title} onClose={props.onClose}>
      <div className="sheet-form">
        {props.draft.mode === 'override-eams' ? (
          <p className="sheet-notice">
            修改将以本地叠加层保存，下次同步教务课表不会被冲掉；也可随时在课表页一键还原。
          </p>
        ) : null}

        <section className="sheet-section">
          <div className="sheet-section-head">
            <span className="sheet-section-title">基本信息</span>
          </div>

          <label className="sheet-field">
            <span>
              名称<em>*</em>
            </span>
            <input
              type="text"
              placeholder="例如：高等数学 / 社团例会 / 图书馆自习"
              value={name}
              onChange={(e) => {
                setName(e.target.value)
                setErr('')
              }}
              autoFocus
            />
          </label>

          <div className="sheet-grid-2">
            <label className="sheet-field">
              <span>地点 / 教室</span>
              <input
                type="text"
                placeholder="如：公教1-201"
                value={room}
                onChange={(e) => setRoom(e.target.value)}
              />
            </label>
            <label className="sheet-field">
              <span>教师 / 备注</span>
              <input
                type="text"
                placeholder="选填"
                value={teacher}
                onChange={(e) => setTeacher(e.target.value)}
              />
            </label>
          </div>
        </section>

        <section className="sheet-section">
          <div className="sheet-section-head">
            <span className="sheet-section-title">上课时间</span>
            <span className="sheet-section-badge">
              {currentDayLabel} · {startClock}–{endClock}（{periodCount}节）
            </span>
          </div>

          <div className="sheet-field">
            <span>星期</span>
            <div className="sheet-seg-7" role="radiogroup" aria-label="选择星期">
              {DAY_OPTIONS.map((d) => (
                <button
                  key={d.value}
                  type="button"
                  className={`sheet-seg-btn${day === d.value ? ' is-on' : ''}`}
                  aria-pressed={day === d.value}
                  onClick={() => setDay(d.value)}
                >
                  {d.short}
                </button>
              ))}
            </div>
          </div>

          <div className="sheet-grid-2">
            <label className="sheet-field">
              <span>开始节次</span>
              <select
                value={start}
                onChange={(e) => {
                  const nextStart = Number(e.target.value)
                  setStart(nextStart)
                  if (end < nextStart) setEnd(nextStart)
                }}
              >
                {PERIOD_OPTIONS.map((p) => (
                  <option key={p} value={p}>
                    第 {p} 节（{periodTime(p)[0]}）
                  </option>
                ))}
              </select>
            </label>
            <label className="sheet-field">
              <span>结束节次</span>
              <select value={safeEnd} onChange={(e) => setEnd(Number(e.target.value))}>
                {PERIOD_OPTIONS.filter((p) => p >= start).map((p) => (
                  <option key={p} value={p}>
                    第 {p} 节（{periodTime(p)[1]}）
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="sheet-field">
            <span>
              周次范围<em>*</em>
            </span>
            <input
              type="text"
              placeholder={`例如：1-16、1-16(单)、${props.currentWeek}`}
              value={weeks}
              onChange={(e) => {
                setWeeks(e.target.value)
                setErr('')
              }}
            />
          </label>

          <div className="sheet-chip-row">
            {weekPresets.map((preset) => (
              <button
                key={preset.value}
                type="button"
                className={`sheet-chip${weeks.trim() === preset.value ? ' is-on' : ''}`}
                onClick={() => {
                  setWeeks(preset.value)
                  setErr('')
                }}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </section>

        {err ? <p className="sheet-error">{err}</p> : null}

        <div className="sheet-actions">
          {props.onDeleteOrHide ? (
            <button type="button" className="sheet-btn sheet-btn-danger" onClick={props.onDeleteOrHide}>
              {props.draft.mode === 'edit-custom' ? '删除' : '隐藏此课'}
            </button>
          ) : null}
          <button type="button" className="sheet-btn sheet-btn-cancel" onClick={props.onClose}>
            取消
          </button>
          <button type="button" className="sheet-btn sheet-btn-primary" onClick={handleSave}>
            保存
          </button>
        </div>
      </div>
    </Modal>
  )
}
