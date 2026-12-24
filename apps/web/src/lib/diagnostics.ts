/**
 * 轻量本地脱敏诊断日志环（仅存设备与运行轨迹，严格剔除学号、手机号、密码、Cookie、Token 及 URL 查询参数）。
 * 用于用户在「我的 → 反馈交流」一键复制或附带到 GitHub Issue，加速远程排查登录与同步异常。
 */

const STORAGE_KEY = 'haust.diag.logs.v1'
const MAX_ENTRIES = 120

export interface DiagEntry {
  at: number
  level: 'info' | 'warn' | 'error'
  tag: string
  msg: string
}

/** 严格脱敏任意文本：抹除学号、手机号、邮箱、Cookie、Token 与敏感参数 */
export function sanitizeDiagnosticText(raw: string): string {
  if (!raw) return ''
  // HTTP Cookie headers can contain several credentials separated by semicolons.
  let text = String(raw)
    .replace(/(\b(?:set-cookie|cookie)\s*:[\t ]*)[^\r\n]*/gi, '$1[REDACTED]')
    .replace(/(\bcookie\s*=\s*)[^\s;,"']+(?:\s*;\s*[\w.-]+=[^\s;,"']+)+/gi, '$1[REDACTED]')
    .replace(/\s+/g, ' ').trim()
  // 去掉 URL 查询参数与片段，只保留 origin + pathname
  text = text.replace(/https?:\/\/[^\s"'<>]+/gi, (m) => sanitizeDiagnosticUrl(m))
  // 抹除裸 JWT（如 idToken / Bearer 载荷片段）
  text = text.replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, '[JWT]')
  // 抹除 Bearer / API Key 令牌
  text = text.replace(/\b(?:Bearer\s+|sk-|AIza)[A-Za-z0-9._~+/=-]{6,}/gi, '[REDACTED]')
  // 抹除敏感键值对（兼容普通 key=val 与 JSON "key":"val"）
  text = text.replace(
    /(["']?\b(?:api[_-]?key|stuenc|password|passwd|pwd|cookie|set-cookie|token|idtoken|access_token|refresh_token|secret|authorization|jsessionid|ticket|fid|uid|x-csrftoken|x-id-token)["']?\s*[:=]\s*)("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\[REDACTED\]|[^\s;,&"'}\]]+)/gi,
    (_match, field: string, value: string) => {
      const quote = value[0] === '"' || value[0] === "'" ? value[0] : ''
      return field + quote + '[REDACTED]' + quote
    }
  )
  // 抹除 18 位中国大陆身份证号
  text = text.replace(/\b[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx]\b/g, '[IDCARD]')
  // 抹除中国大陆手机号
  text = text.replace(/(^|[^\d])(1[3-9]\d{9})(?!\d)/g, '$1[PHONE]')
  // 抹除 8~16 位学号/卡号/长数字串（含 user_2024... 等带前缀形式）
  text = text.replace(/(^|[^\d])(\d{8,16})(?!\d)/g, '$1[ID]')
  // 抹除邮箱
  text = text.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[EMAIL]')
  return text.length > 260 ? `${text.slice(0, 260)}…` : text
}

/** 仅保留 URL 的协议 + 域名 + 路径，剔除 ;jsessionid 与 query/hash */
export function sanitizeDiagnosticUrl(url: string): string {
  if (!url) return ''
  try {
    const u = new URL(url)
    const cleanPath = u.pathname.replace(/;jsessionid=[^/?#]*/gi, ';jsessionid=[REDACTED]')
    return `${u.protocol}//${u.host}${cleanPath}`
  } catch {
    return url.split('?')[0].split('#')[0].replace(/;jsessionid=[^/?#]*/gi, ';jsessionid=[REDACTED]').slice(0, 120)
  }
}

function readRaw(): DiagEntry[] {
  try {
    if (typeof localStorage === 'undefined') return []
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.slice(-MAX_ENTRIES) : []
  } catch {
    return []
  }
}

function writeRaw(entries: DiagEntry[]) {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries.slice(-MAX_ENTRIES)))
  } catch {
    // 忽略隐私模式或配额异常
  }
}

export function diagLog(tag: string, msg: string, level: 'info' | 'warn' | 'error' = 'info') {
  const safeTag = sanitizeDiagnosticText(tag).slice(0, 32) || 'app'
  const safeMsg = sanitizeDiagnosticText(msg)
  if (!safeMsg) return
  const entries = readDiagnosticLogs()
  entries.push({ at: Date.now(), level, tag: safeTag, msg: safeMsg })
  writeRaw(entries)
}

export function diagError(tag: string, event: string, err: unknown, extra?: string) {
  const errMsg =
    err instanceof Error
      ? `${err.name}: ${err.message}`
      : typeof err === 'string'
        ? err
        : (() => {
            try {
              return JSON.stringify(err)
            } catch {
              return String(err)
            }
          })()
  const parts = [event, errMsg, extra].filter(Boolean).join(' | ')
  diagLog(tag, parts, 'error')
}

export function readDiagnosticLogs(): DiagEntry[] {
  return readRaw().map((entry) => ({
    ...entry,
    tag: sanitizeDiagnosticText(entry.tag).slice(0, 32) || 'app',
    msg: sanitizeDiagnosticText(entry.msg)
  }))
}

export function clearDiagnosticLogs() {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(STORAGE_KEY)
  } catch {
    // ignore
  }
}

function formatTime(ts: number): string {
  const d = new Date(ts)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

export function buildDiagnosticReport(meta: {
  appVersion: string
  platform?: string
  schoolLoggedIn?: boolean
  chaoxingLoggedIn?: boolean
  maxLines?: number
}): string {
  const entries = readDiagnosticLogs()
  const maxLines = meta.maxLines ?? 40
  const recent = entries.slice(-maxLines)
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown'
  const webviewMatch = ua.match(/Chrome\/[\d.]+/)
  const androidMatch = ua.match(/Android\s+[\d.]+/)
  const online = typeof navigator !== 'undefined' ? String(navigator.onLine) : 'unknown'

  const headerLines = [
    '### 科小喵脱敏诊断报告',
    `- 应用版本：${meta.appVersion || 'unknown'}`,
    `- 运行平台：${meta.platform || 'android'} | ${androidMatch ? androidMatch[0] : 'OS unknown'} | ${webviewMatch ? `WebView ${webviewMatch[0]}` : 'WebView unknown'}`,
    `- 网络状态：online=${online}`,
    `- 会话状态：教务=${meta.schoolLoggedIn ? '已登录' : '未登录'}，学习通=${meta.chaoxingLoggedIn ? '已登录' : '未登录'}`,
    `- 生成时间：${new Date().toISOString()}`,
    '- 隐私声明：已自动剔除学号、手机号、密码、Cookie、Token 与 URL 参数',
    '',
    `#### 最近关键日志（共 ${entries.length} 条，展示最近 ${recent.length} 条）`
  ]

  if (!recent.length) {
    headerLines.push('（暂无异常或登录日志，请先复现一次问题后再复制）')
  } else {
    headerLines.push('```text')
    for (const e of recent) {
      const lv = e.level === 'error' ? 'ERR' : e.level === 'warn' ? 'WRN' : 'INF'
      headerLines.push(`[${formatTime(e.at)}] [${lv}] [${e.tag}] ${e.msg}`)
    }
    headerLines.push('```')
  }

  return headerLines.join('\n')
}

export function buildGitHubIssueUrl(report: string, title = '[Bug] 教务/学习通登录或使用问题反馈'): string {
  let compactReport = report
  if (report.length > 2600) {
    const lines = report.split('\n')
    const kept: string[] = []
    let len = 0
    for (const line of lines) {
      if (len + line.length + 1 > 2500) break
      kept.push(line)
      len += line.length + 1
    }
    const fenceCount = kept.filter((l) => l.trim().startsWith('```')).length
    if (fenceCount % 2 === 1) kept.push('```')
    kept.push('...(已截断，完整日志请粘贴剪贴板)')
    compactReport = kept.join('\n')
  }
  const body = [
    '### 问题描述',
    '（请简述你做了什么操作、遇到了什么提示或现象）',
    '',
    compactReport
  ].join('\n')
  return `https://github.com/asweopqvcbmbko-cmyk/kexiaomiao/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`
}
