/**
 * 科小喵 · 极简匿名日活（DAU）+ 核心功能热度统计 Worker（Cloudflare Workers + KV）
 *
 * 隐私边界：
 * - 仅接收匿名随机 vid（本地 UUID，非硬件号/非学号）、日期 day、版本号 ver、平台 platform 与白名单事件计数
 * - 不记录 IP，不存储任何个人身份信息（PII）或搜索词
 *
 * 接口：
 * - POST /api/ping            上报一次匿名日活心跳（同日同 vid 自动去重）
 * - POST /api/events          批量上报白名单功能使用次数（同时兜底当日 DAU 去重）
 * - GET  /stats?key=<SECRET>  查看今日日活、近 30 天趋势、功能热度排行与版本分布网页看板
 * - GET  /api/stats?key=<SECRET>&days=30  JSON 格式统计数据
 */

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
const VID_RE = /^[a-zA-Z0-9_-]{8,64}$/
const VER_RE = /^[0-9A-Za-z._-]{1,24}$/
const KV_TTL_SECONDS = 90 * 24 * 3600
const MAX_INGEST_BYTES = 8192
const RATE_WINDOW_MS = 10 * 60 * 1000
const INGEST_LIMIT_PER_WINDOW = 20
const AUTH_FAIL_LIMIT_PER_WINDOW = 10
const rateBuckets = new Map()

function allowRate(bucketKey, limit) {
  const now = Date.now()
  if (rateBuckets.size > 1000) {
    for (const [k, list] of rateBuckets) {
      const alive = list.filter((ts) => now - ts < RATE_WINDOW_MS)
      if (alive.length === 0) rateBuckets.delete(k)
      else rateBuckets.set(k, alive)
    }
  }
  const hits = (rateBuckets.get(bucketKey) || []).filter((ts) => now - ts < RATE_WINDOW_MS)
  if (hits.length >= limit) {
    rateBuckets.set(bucketKey, hits)
    return false
  }
  hits.push(now)
  rateBuckets.set(bucketKey, hits)
  return true
}

const ALLOWED_EVENTS = {
  tab_home: '首页地图',
  tab_dashboard: '学习通',
  tab_resources: '河科汇资料',
  tab_chargers: '充电桩',
  tab_profile: '我的',
  open_fastcode: '取件快码',
  open_classrooms: '空闲教室',
  open_schedule: '课程表',
  open_notices: '校园通知',
  open_exam: '考试安排',
  open_card: '校园卡',
  hk_preview: '资料在线预览',
  hk_ai: 'AI 专区',
  hk_gpa: 'GPA 计算器'
}

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization'
  }
}

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      ...corsHeaders(),
      ...extraHeaders
    }
  })
}

function escapeHtml(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

function todayCN() {
  const now = new Date(Date.now() + 8 * 3600 * 1000)
  return now.toISOString().slice(0, 10)
}

function yesterdayCN() {
  const now = new Date(Date.now() + 8 * 3600 * 1000 - 86400 * 1000)
  return now.toISOString().slice(0, 10)
}

function recentDays(count) {
  const out = []
  const base = Date.now() + 8 * 3600 * 1000
  for (let i = count - 1; i >= 0; i--) {
    out.push(new Date(base - i * 86400 * 1000).toISOString().slice(0, 10))
  }
  return out
}

async function recordActivity(env, { day, vid, ver, platform, events }) {
  const seenKey = `seen:${day}:${vid}`
  const summaryKey = `sum:${day}`

  const alreadySeen = await env.DAU_KV.get(seenKey)
  const rawSummary = await env.DAU_KV.get(summaryKey, 'json')
  const summary =
    rawSummary && typeof rawSummary === 'object'
      ? rawSummary
      : { day, dau: 0, pings: 0, versions: {}, platforms: {}, events: {} }

  summary.pings = (Number(summary.pings) || 0) + 1
  if (!alreadySeen) {
    summary.dau = (Number(summary.dau) || 0) + 1
    summary.versions = summary.versions || {}
    summary.versions[ver] = (Number(summary.versions[ver]) || 0) + 1
    summary.platforms = summary.platforms || {}
    summary.platforms[platform] = (Number(summary.platforms[platform]) || 0) + 1
    await env.DAU_KV.put(seenKey, '1', { expirationTtl: 3 * 24 * 3600 })
  }

  if (events && typeof events === 'object') {
    summary.events = summary.events || {}
    let accepted = 0
    for (const [key, rawCount] of Object.entries(events)) {
      if (accepted >= 30) break
      if (!Object.prototype.hasOwnProperty.call(ALLOWED_EVENTS, key)) continue
      const n = Math.floor(Number(rawCount))
      if (!Number.isFinite(n) || n <= 0) continue
      const capped = Math.min(999, n)
      summary.events[key] = (Number(summary.events[key]) || 0) + capped
      accepted++
    }
  }

  await env.DAU_KV.put(summaryKey, JSON.stringify(summary), { expirationTtl: KV_TTL_SECONDS })
  return { counted: !alreadySeen, day }
}

async function handleIngest(request, env, allowEvents) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown'
  if (!allowRate(`ingest:${ip}`, INGEST_LIMIT_PER_WINDOW)) {
    return json({ ok: false, error: 'rate limited' }, 429, { 'Retry-After': '600' })
  }
  const contentLen = Number(request.headers.get('Content-Length') || 0)
  if (Number.isFinite(contentLen) && contentLen > MAX_INGEST_BYTES) {
    return json({ ok: false, error: 'payload too large' }, 413)
  }
  let body = null
  try {
    const rawText = await request.text()
    if (rawText.length > MAX_INGEST_BYTES) {
      return json({ ok: false, error: 'payload too large' }, 413)
    }
    body = JSON.parse(rawText)
  } catch {
    return json({ ok: false, error: 'invalid json' }, 400)
  }

  const today = todayCN()
  const yesterday = yesterdayCN()
  const rawDay = typeof body?.day === 'string' && DAY_RE.test(body.day) ? body.day : today
  // 仅接受服务器中国时区今日或昨日，防止客户端伪造任意未来/历史日期污染 KV
  const day = rawDay === today || rawDay === yesterday ? rawDay : today
  const vid = typeof body?.vid === 'string' ? body.vid.trim() : ''
  const ver = typeof body?.ver === 'string' && VER_RE.test(body.ver) ? body.ver : 'unknown'
  const platform = typeof body?.platform === 'string' && VER_RE.test(body.platform) ? body.platform : 'android'

  if (!VID_RE.test(vid)) {
    return json({ ok: false, error: 'invalid vid' }, 400)
  }

  const res = await recordActivity(env, {
    day,
    vid,
    ver,
    platform,
    events: allowEvents ? body?.events : null
  })
  return json({ ok: true, ...res })
}

async function loadStats(env, daysCount) {
  const days = recentDays(Math.max(1, Math.min(60, daysCount)))
  const items = await Promise.all(
    days.map(async (day) => {
      const data = await env.DAU_KV.get(`sum:${day}`, 'json')
      if (data && typeof data === 'object') return data
      return { day, dau: 0, pings: 0, versions: {}, platforms: {}, events: {} }
    })
  )
  return items
}

function renderDashboardHtml(items) {
  const today = items[items.length - 1] || { day: todayCN(), dau: 0, pings: 0, versions: {}, platforms: {}, events: {} }
  const yesterday = items[items.length - 2] || { dau: 0 }
  const last7Avg = Math.round(
    items.slice(-7).reduce((acc, it) => acc + (Number(it.dau) || 0), 0) / Math.max(1, Math.min(7, items.length))
  )
  const maxDau = Math.max(1, ...items.map((it) => Number(it.dau) || 0))
  const versions = Object.entries(today.versions || {}).sort((a, b) => b[1] - a[1])

  // 汇总今日与近 7 天功能热度
  const todayEvents = Object.entries(today.events || {})
    .filter(([k, v]) => Object.prototype.hasOwnProperty.call(ALLOWED_EVENTS, k) && Number(v) > 0)
    .sort((a, b) => Number(b[1]) - Number(a[1]))
  const maxEvent = Math.max(1, ...todayEvents.map(([, v]) => Number(v) || 0))

  const bars = items
    .map((it) => {
      const dau = Number(it.dau) || 0
      const pct = Math.max(4, Math.round((dau / maxDau) * 100))
      const shortDay = it.day.slice(5)
      return `<div class="bar-col" title="${it.day}: ${dau} 人">
        <span class="bar-val">${dau || ''}</span>
        <div class="bar-track"><div class="bar-fill" style="height:${pct}%"></div></div>
        <span class="bar-day">${shortDay}</span>
      </div>`
    })
    .join('')

  const eventRows = todayEvents.length
    ? todayEvents
        .map(([k, cnt]) => {
          const label = ALLOWED_EVENTS[k] || k
          const pct = Math.max(6, Math.round((Number(cnt) / maxEvent) * 100))
          return `<div class="ev-row">
            <div class="ev-top"><span>${label}</span><strong>${cnt} 次</strong></div>
            <div class="ev-track"><div class="ev-fill" style="width:${pct}%"></div></div>
          </div>`
        })
        .join('')
    : '<p class="muted">今日暂无功能点击上报记录</p>'

  const versionRows = versions.length
    ? versions
        .map(([v, cnt]) => `<div class="ver-row"><span>v${escapeHtml(v)}</span><strong>${Number(cnt) || 0} 人</strong></div>`)
        .join('')
    : '<p class="muted">今日暂无版本上报记录</p>'

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>科小喵 · 日活与功能热度看板</title>
<style>
  :root { color-scheme: light dark; --bg:#f4f6fb; --card:#fff; --ink:#14192b; --muted:#64748b; --line:#e2e8f0; --brand:#4f46e5; --teal:#0d9488; }
  @media (prefers-color-scheme: dark) {
    :root { --bg:#0f111a; --card:#181b26; --ink:#f1f5f9; --muted:#94a3b8; --line:#272c3f; --brand:#818cf8; --teal:#2dd4bf; }
  }
  * { box-sizing: border-box; }
  body { margin:0; padding:20px 16px 40px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background:var(--bg); color:var(--ink); }
  .wrap { max-width: 760px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }
  h1 { margin: 0; font-size: 22px; }
  .sub { margin: 4px 0 0; font-size: 13px; color: var(--muted); }
  .kpis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
  .card { background: var(--card); border: 1px solid var(--line); border-radius: 16px; padding: 14px 16px; }
  .card-title { font-weight: 700; margin-bottom: 10px; font-size: 15px; }
  .kpi small { display: block; font-size: 12px; color: var(--muted); margin-bottom: 4px; }
  .kpi strong { font-size: 26px; font-weight: 800; font-variant-numeric: tabular-nums; }
  .chart { display: flex; align-items: flex-end; gap: 6px; height: 180px; overflow-x: auto; padding-top: 18px; }
  .bar-col { flex: 1 0 22px; display: flex; flex-direction: column; align-items: center; height: 100%; justify-content: flex-end; gap: 4px; }
  .bar-val { font-size: 10px; color: var(--muted); height: 14px; }
  .bar-track { width: 100%; max-width: 24px; height: 120px; display: flex; align-items: flex-end; background: rgba(148,163,184,0.12); border-radius: 6px; overflow: hidden; }
  .bar-fill { width: 100%; background: var(--brand); border-radius: 6px; }
  .bar-day { font-size: 10px; color: var(--muted); }
  .ev-row { display: flex; flex-direction: column; gap: 5px; margin-bottom: 10px; }
  .ev-row:last-child { margin-bottom: 0; }
  .ev-top { display: flex; justify-content: space-between; font-size: 13.5px; }
  .ev-track { height: 7px; border-radius: 999px; background: rgba(148,163,184,0.14); overflow: hidden; }
  .ev-fill { height: 100%; background: var(--teal); border-radius: 999px; }
  .ver-row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid var(--line); font-size: 14px; }
  .ver-row:last-child { border-bottom: 0; }
  .muted { color: var(--muted); font-size: 13px; margin: 0; }
</style>
</head>
<body>
  <div class="wrap">
    <div>
      <h1>科小喵 · 日活与功能热度看板</h1>
      <p class="sub">统计日期：${today.day}（完全匿名，按随机 ID 去重，无任何个人隐私信息）</p>
    </div>
    <div class="kpis">
      <div class="card kpi"><small>今日日活 (DAU)</small><strong>${today.dau}</strong></div>
      <div class="card kpi"><small>昨日日活</small><strong>${yesterday.dau}</strong></div>
      <div class="card kpi"><small>近 7 日均活</small><strong>${last7Avg}</strong></div>
    </div>
    <div class="card">
      <div class="card-title">今日核心功能热度排行</div>
      ${eventRows}
    </div>
    <div class="card">
      <div class="card-title">近 ${items.length} 天日活趋势</div>
      <div class="chart">${bars}</div>
    </div>
    <div class="card">
      <div class="card-title">今日版本分布</div>
      ${versionRows}
    </div>
  </div>
</body>
</html>`
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders() })
    }

    if (url.pathname === '/api/ping' && request.method === 'POST') {
      return handleIngest(request, env, false)
    }

    if (url.pathname === '/api/events' && request.method === 'POST') {
      return handleIngest(request, env, true)
    }

    if (url.pathname === '/stats' || url.pathname === '/api/stats') {
      const ip = request.headers.get('CF-Connecting-IP') || 'unknown'
      const failKey = `stats-auth-fail:${ip}`
      const now = Date.now()
      const recentFails = (rateBuckets.get(failKey) || []).filter((ts) => now - ts < RATE_WINDOW_MS)
      if (recentFails.length >= AUTH_FAIL_LIMIT_PER_WINDOW) {
        return new Response('Too Many Requests', { status: 429, headers: { 'Retry-After': '600' } })
      }
      const secret = env.STATS_KEY || ''
      const authHeader = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim()
      const provided = authHeader || url.searchParams.get('key') || ''
      if (!secret || !constantTimeEqual(provided, secret)) {
        allowRate(failKey, AUTH_FAIL_LIMIT_PER_WINDOW)
        return new Response('Unauthorized', { status: 401 })
      }
      const days = Number(url.searchParams.get('days')) || 30
      const items = await loadStats(env, days)
      if (url.pathname === '/api/stats') {
        return json({ ok: true, items }, 200, { 'Cache-Control': 'no-store' })
      }
      return new Response(renderDashboardHtml(items), {
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'"
        }
      })
    }

    return json({ ok: true, service: 'kexiaomiao-dau', version: 2 })
  }
}
