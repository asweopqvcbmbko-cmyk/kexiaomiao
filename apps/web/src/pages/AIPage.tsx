import { useEffect, useRef, useState } from 'react'
import { data } from '../api'
import { AppHeader } from '../components/AppGlassKit'
import { Modal } from '../components/ui'
import { createChatReader, endpoint, presets, redactAI, type Profile } from '../lib/ai'
import './ai.css'

const STORE = 'haust.ai.profiles.v1'
type Message = { role: 'user' | 'assistant'; content: string; summary?: string }

function profiles(): Profile[] {
  try {
    const rows = JSON.parse(localStorage.getItem(STORE) || '[]')
    return rows.filter((p: Profile) => p && /^[a-z0-9-]+$/.test(p.id) && typeof p.model === 'string' &&
      typeof p.name === 'string' && endpoint(p.url) === p.url)
  } catch { return [] }
}

export function AIPage({ onBack, studentName }: { onBack: () => void; studentName?: string }) {
  const service = data.ai()
  const [list, setList] = useState(profiles)
  const [id, setId] = useState(list[0]?.id || '')
  const profile = list.find(p => p.id === id)
  const [setup, setSetup] = useState(!profile)
  const [preset, setPreset] = useState(0)
  const [url, setUrl] = useState(presets[0][1])
  const [model, setModel] = useState(presets[0][2])
  const [key, setKey] = useState('')
  const [draft, setDraft] = useState('')
  const [messages, setMessages] = useState<Message[]>([])
  const [include, setInclude] = useState(false)
  const [preview, setPreview] = useState<{ test: boolean; payload: Message[] } | null>(null)
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const current = useRef<AbortController | null>(null)
  useEffect(() => () => current.current?.abort(), [])

  function switchModel(next: string) {
    setId(next)
    setMessages([])
    setDraft('')
    setInclude(false)
    setStatus('')
    setKey('')
    setSetup(!next)
  }

  async function save() {
    if (!service || !key.trim() || !model.trim()) return
    let dest: string
    try { dest = endpoint(url.trim()) } catch { setStatus('请填写可信的 HTTPS 接口，禁止校园或认证域名、参数和账号。'); return }
    if (dest.includes(key.trim()) || model.includes(key.trim()) || /sk-|AIza|Bearer\s/i.test(model + dest)) {
      setStatus('请勿把密钥放入地址或模型名。')
      return
    }
    setBusy(true)
    try {
      const next = { id: crypto.randomUUID(), name: presets[preset]?.[0] || new URL(dest).hostname, url: dest, model: model.trim() }
      await service.save({ id: next.id, url: dest, key: key.trim() })
      const rows = [next, ...list]
      try { localStorage.setItem(STORE, JSON.stringify(rows)) }
      catch { await service.remove({ id: next.id }); throw new Error() }
      setList(rows)
      switchModel(next.id)
      setStatus('已在本机保存，可测试连接。')
    } catch { setStatus('无法安全保存，请检查系统加密存储。') }
    finally { setBusy(false); setKey('') }
  }

  async function remove() {
    if (!service || !profile || !window.confirm('删除该模型配置和本机密钥？')) return
    setBusy(true)
    try {
      await service.remove({ id })
      const rows = list.filter(p => p.id !== id)
      localStorage.setItem(STORE, JSON.stringify(rows))
      setList(rows)
      switchModel(rows[0]?.id || '')
    } catch { setStatus('删除失败，请重试。') }
    finally { setBusy(false) }
  }

  function prepare(test: boolean) {
    const history = !test && include ? messages.slice(-8).filter(m => m.content) : []
    const payload: Message[] = [...history.map(({ role, content }) => ({ role, content: redactAI(content, studentName) })),
      { role: 'user', content: test ? '只回复 OK' : redactAI(draft.trim(), studentName) }]
    if (JSON.stringify(payload).length > 120000) { setStatus('对话过长，请关闭历史或清空对话。'); return }
    setPreview({ test, payload })
  }

  async function send() {
    if (!service || !profile || !preview || current.current) return
    const { test, payload } = preview
    setPreview(null)
    const request = new AbortController()
    current.current = request
    setBusy(true)
    setStatus(test ? '正在测试连接…' : '生成中…')
    const stop = () => { void service.stop({ id }).catch(() => {}) }
    request.signal.addEventListener('abort', stop)
    const history = [...messages, payload[payload.length - 1]]
    if (!test) { setMessages(history); setDraft('') }
    let answer = '', summary = '', malformed = false
    const reader = createChatReader((text, reasoning) => {
      answer += text
      summary += reasoning
      if (!test) setMessages([...history, { role: 'assistant', content: answer, summary }])
    })
    let off: (() => void) | undefined
    try {
      off = await service.listen(chunk => {
        if (chunk.id !== id || request.signal.aborted || malformed) return
        try { reader.push(chunk.text) } catch { malformed = true; stop() }
      })
      if (request.signal.aborted) return
      await service.start({ id, url: endpoint(profile.url), body: JSON.stringify({ model: profile.model, messages: payload, stream: true }) })
      if (malformed) throw new Error()
      reader.finish()
      setStatus(test ? '连接成功，模型已响应。' : '')
    } catch {
      setStatus('请求失败或回复中断，请检查地址、模型、密钥与网络。')
    } finally {
      if (request.signal.aborted) setStatus('已停止')
      off?.()
      request.signal.removeEventListener('abort', stop)
      current.current = null
      setBusy(false)
    }
  }

  return <div className="subpage campus-ai">
    <AppHeader title="AI 对话" sub="自带密钥 · 对话仅本次有效" onBack={onBack} />
    {!service && <p role="alert">请在 Android 或桌面应用中配置安全存储。浏览器预览不接受密钥。</p>}
    <section className="card">
      {list.length > 0 && <div className="ai-row">
        <select aria-label="当前模型" value={id} disabled={busy} onChange={e => switchModel(e.target.value)}>
          {list.map(p => <option key={p.id} value={p.id}>{p.name} · {p.model}</option>)}
        </select>
        <button disabled={busy} onClick={() => { setSetup(!setup); setKey(''); setStatus('') }}>{setup ? '取消' : '添加模型'}</button>
      </div>}
      {setup ? <fieldset disabled={busy}>
        <label>服务商<select value={preset} onChange={e => {
          const n = Number(e.target.value)
          setPreset(n); setUrl(presets[n]?.[1] || ''); setModel(presets[n]?.[2] || ''); setKey('')
        }}>{presets.map(([name], n) => <option key={name} value={n}>{name}</option>)}<option value={-1}>自定义兼容接口</option></select></label>
        <label>接口地址<input readOnly={preset >= 0} value={url} placeholder="https://example.com/v1" onChange={e => { setUrl(e.target.value); setKey('') }} /></label>
        <label>模型名称<input value={model} onChange={e => setModel(e.target.value)} maxLength={150} /></label>
        <label>API 密钥<input type="password" disabled={!service} autoComplete="off" value={key} onChange={e => setKey(e.target.value)} /></label>
        <small>仅支持 Chat Completions 兼容接口。地址与模型名保存在本机，请只在密钥栏输入密钥。</small>
        <button className="primary" disabled={!service || !key.trim() || !model.trim()} onClick={save}>加密保存到本机</button>
      </fieldset> : profile && <div className="ai-row">
        <button disabled={busy || !service} onClick={() => prepare(true)}>测试连接</button>
        <button disabled={busy} onClick={() => setMessages([])}>清空对话</button>
        <button disabled={busy} onClick={remove}>删除配置</button>
      </div>}
    </section>
    {profile && !setup && <>
      {messages.map((m, i) => <article className={'card ' + m.role} key={i}>
        <small>{m.role === 'user' ? '你' : profile.name}</small>
        {m.summary && <details><summary>模型提供的思考过程</summary>{m.summary}</details>}
        {m.content}
      </article>)}
      <section className="card">
        <textarea rows={4} value={draft} disabled={busy} maxLength={10000} autoComplete="off" onChange={e => setDraft(e.target.value)} placeholder="输入问题，请勿填写私人信息或密码" />
        <label><input type="checkbox" checked={include} disabled={busy} onChange={e => setInclude(e.target.checked)} /> 附带最近 8 条消息</label>
        {busy ? <button onClick={() => current.current?.abort()}>停止生成</button> :
          <button className="primary" disabled={!draft.trim() || !service} onClick={() => prepare(false)}>预览并发送</button>}
      </section>
    </>}
    <p role="status">{status}</p>
    {preview && profile && <Modal title={preview.test ? '确认测试连接' : '确认发送内容'} onClose={() => setPreview(null)}>
      <div className="campus-ai">
        <b>{profile.model}</b><small>{profile.url}</small>
        <p>确认后将使用该接口的密钥直接发送下列内容。自动脱敏可能遗漏信息，请逐条检查。服务商可能计费并保留请求。</p>
        {preview.payload.map((m, i) => <article key={i}><small>{m.role === 'user' ? '你' : '模型'}</small>{m.content}</article>)}
        <button className="primary" onClick={send}>确认发送</button>
        <button onClick={() => setPreview(null)}>返回修改</button>
      </div>
    </Modal>}
  </div>
}
