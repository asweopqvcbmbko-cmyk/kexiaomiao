import { useState } from 'react'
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
  { value: 1, label: '周一' },
  { value: 2, label: '周二' },
  { value: 3, label: '周三' },
  { value: 4, label: '周四' },
  { value: 5, label: '周五' },
  { value: 6, label: '周六' },
  { value: 7, label: '周日' }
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

  const handleSave = () => {
    if (!name.trim()) {
      setErr('请填写课程或日程名称')
      return
    }
    if (!weeks.trim()) {
      setErr('请填写周次范围，例如 1-16 或 5')
      return
    }
    props.onSave({
      ...props.draft,
      name: name.trim(),
      teacher: teacher.trim(),
      room: room.trim(),
      day,
      start,
      end: Math.max(start, end),
      weeks: weeks.trim()
    })
  }

  return (
    <Modal title={title} onClose={props.onClose}>
      <div className="food-form">
        {props.draft.mode === 'override-eams' ? (
          <p className="small muted" style={{ margin: 0 }}>
            修改将以本地叠加层保存，下次同步教务课表不会被冲掉；也可随时在课表页一键还原。
          </p>
        ) : null}

        <label>
          <span>名称 *</span>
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

        <div className="food-form-row">
          <label>
            <span>地点 / 教室</span>
            <input
              type="text"
              placeholder="例如：公教1-201"
              value={room}
              onChange={(e) => setRoom(e.target.value)}
            />
          </label>
          <label>
            <span>教师 / 备注</span>
            <input
              type="text"
              placeholder="选填"
              value={teacher}
              onChange={(e) => setTeacher(e.target.value)}
            />
          </label>
        </div>

        <div className="food-form-row">
          <label>
            <span>星期</span>
            <select value={day} onChange={(e) => setDay(Number(e.target.value))}>
              {DAY_OPTIONS.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>周次（支持 1-16、1-16(单)、{props.currentWeek}）</span>
            <input
              type="text"
              value={weeks}
              onChange={(e) => {
                setWeeks(e.target.value)
                setErr('')
              }}
            />
          </label>
        </div>

        <div className="food-form-row">
          <label>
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
                  第 {p} 节
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>结束节次</span>
            <select value={end} onChange={(e) => setEnd(Number(e.target.value))}>
              {PERIOD_OPTIONS.filter((p) => p >= start).map((p) => (
                <option key={p} value={p}>
                  第 {p} 节
                </option>
              ))}
            </select>
          </label>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="food-mini-btn"
            onClick={() => setWeeks(String(props.currentWeek))}
          >
            仅第 {props.currentWeek} 周
          </button>
          <button type="button" className="food-mini-btn" onClick={() => setWeeks('1-16')}>
            1-16周
          </button>
          <button type="button" className="food-mini-btn" onClick={() => setWeeks('1-16(单)')}>
            单周
          </button>
          <button type="button" className="food-mini-btn" onClick={() => setWeeks('1-16(双)')}>
            双周
          </button>
        </div>

        {err ? <p style={{ margin: 0, color: '#ef4444', fontSize: 12.5 }}>{err}</p> : null}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
          {props.onDeleteOrHide ? (
            <button
              type="button"
              className="btn ghost"
              style={{ color: '#ef4444' }}
              onClick={props.onDeleteOrHide}
            >
              {props.draft.mode === 'edit-custom' ? '删除日程' : '隐藏此课'}
            </button>
          ) : (
            <span />
          )}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn ghost" onClick={props.onClose}>
              取消
            </button>
            <button type="button" className="btn primary" onClick={handleSave}>
              保存
            </button>
          </div>
        </div>
      </div>
    </Modal>
  )
}
