import { DEFAULT_EVALUATION_RULES, parseEvaluationRuleText, validateEvaluationDraft } from '../../lib/evaluation.ts'
import type {
  EvaluationFormResult,
  EvaluationRow,
  EvaluationSubmitPayload,
  EvaluationSubmitResult
} from '../../types/evaluation.ts'

const base = 'https://jwgl-haust-edu-cn-s.haust.edu.cn/eams/'
export const EVALUATION_LIST_URL = base + 'quality/stdFinishEvaluate.action'
export const EVALUATION_ANSWER_URL = base + 'quality/stdFinishEvaluate!answer.action'
export const EVALUATION_SAVE_URL = base + 'quality/stdFinishEvaluate!saveAnswer.action'

export function assertEvaluationUrl(url: string): string {
  const parsed = new URL(url)
  if (!url.startsWith(base) || !parsed.href.startsWith(base) || /%2f|%5c/i.test(parsed.pathname)) {
    throw new Error('评教地址不在教务系统内')
  }
  return parsed.href
}

export function resolveEvaluationActionUrl(actionPath: string): string {
  const trimmed = (actionPath || '').trim()
  if (!trimmed) return EVALUATION_SAVE_URL
  const resolved = new URL(trimmed, EVALUATION_ANSWER_URL).href
  return assertEvaluationUrl(resolved)
}

function decodeEntities(value: string): string {
  return value.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (original, key: string) => {
    if (key.startsWith('#')) {
      const hex = key[1]?.toLowerCase() === 'x'
      const code = Number.parseInt(key.slice(hex ? 2 : 1), hex ? 16 : 10)
      return code <= 0x10ffff ? String.fromCodePoint(code) : original
    }
    const known: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
    return known[key.toLowerCase()] ?? original
  })
}

function visibleText(html: string): string {
  return decodeEntities(html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim()
}

function attributes(tag: string): Record<string, string> {
  const result: Record<string, string> = Object.create(null)
  for (const match of tag.matchAll(/([\w.:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    result[match[1].toLowerCase()] = decodeEntities(match[2] ?? match[3] ?? match[4])
  }
  return result
}

const ratePattern = /请不要过快点击|操作(?:过于)?频繁|请求过于频繁/
const authPattern = /<input\b[^>]*type=["']?password\b|统一身份认证|请(?:先|重新)登录|(?:会话|登录)已(?:过期|失效)|已在其他(?:地方|设备|处)登录|异地登录|被迫下线|强制下线|loginForm/i
const donePattern = /已完成[^。\n<]{0,20}评教|评教已完成|已提交评教|无(?:需|待)评教|没有需要评教/
const notOpenPattern = /不在评教时间|评教(?:尚未开始|未开始|已结束|未开放)|尚未开放|暂无.*评教/
const rejectPattern = /失败|错误|不能小于|上限|超过|重复|token|失效|未填|区间|不合法|异常|请重新|不可为空|不能为空/i
const successPattern = /提交成功|保存成功|评教成功|已完成评教|评教完成/

export function parseEvaluationListHtml(html: string): {
  term?: string
  rowCount: number
  hasAnswerButton: boolean
  alreadyDone: boolean
  notOpen: boolean
} {
  const plain = visibleText(html)
  const term = plain.match(/\d{4}\s*[-–/]\s*\d{4}(?:\s*学年)?\s*第?\s*[12一二]\s*学期/)?.[0]?.replace(/\s+/g, ' ').trim()
  const hasAnswerButton = /id=["']?answerBtn["']?|onclick=["'][^"']*answer\s*\(|stdFinishEvaluate!answer\.action/i.test(html)
  const tbodyMatch = html.match(/<tbody\b[^>]*id=["']?grid\d+_data["']?[^>]*>([\s\S]*?)<\/tbody>/i)
    ?? html.match(/<table\b[^>]*class=["'][^"']*gridtable[^"']*["'][^>]*>[\s\S]*?<tbody\b[^>]*>([\s\S]*?)<\/tbody>/i)
  const rowCount = tbodyMatch ? [...tbodyMatch[1].matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi)].filter((m) => /<td\b/i.test(m[0])).length : 0
  return {
    term,
    rowCount,
    hasAnswerButton,
    alreadyDone: donePattern.test(plain),
    notOpen: notOpenPattern.test(plain)
  }
}

export function parseEvaluationAnswerHtml(html: string): EvaluationFormResult {
  const fetchedAt = new Date().toISOString()
  const plain = visibleText(html)
  const rules = parseEvaluationRuleText(plain)
  const term = plain.match(/\d{4}\s*[-–/]\s*\d{4}(?:\s*学年)?\s*第?\s*[12一二]\s*学期/)?.[0]?.replace(/\s+/g, ' ').trim()

  const formMatch = html.match(/<form\b[^>]*id=["']?finalEvaluateForm["']?[^>]*>[\s\S]*?<\/form>/i)
    ?? html.match(/<form\b[^>]*action=["'][^"']*saveAnswer\.action[^"']*["'][^>]*>[\s\S]*?<\/form>/i)
    ?? html.match(/<form\b[^>]*>[\s\S]*?score_\d+_\d+[\s\S]*?<\/form>/i)

  const scope = formMatch ? formMatch[0] : html
  const formTag = formMatch ? (formMatch[0].match(/^<form\b[^>]*>/i)?.[0] ?? '') : ''
  const formAttrs = attributes(formTag)
  const actionPath = formAttrs.action || '/eams/quality/stdFinishEvaluate!saveAnswer.action'

  let token = ''
  const hiddenFields: Record<string, string> = {}
  for (const match of scope.matchAll(/<input\b[^>]*>/gi)) {
    const attrs = attributes(match[0])
    if ((attrs.type || '').toLowerCase() !== 'hidden' || !attrs.name) continue
    if (attrs.name === 'token') {
      token = attrs.value ?? ''
    } else if (!/^score_\d+_\d+$/.test(attrs.name) && !/^content_\d+_\d+$/.test(attrs.name)) {
      hiddenFields[attrs.name] = attrs.value ?? ''
    }
  }

  const rows: EvaluationRow[] = []
  const seenFields = new Set<string>()
  for (const trMatch of scope.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const trHtml = trMatch[1]
    const inputs = [...trHtml.matchAll(/<input\b[^>]*>/gi)].map((m) => attributes(m[0]))
    const scoreInput = inputs.find((attrs) => /^score_(\d+)_(\d+)$/.test(attrs.name ?? ''))
    if (!scoreInput?.name) continue
    if (seenFields.has(scoreInput.name)) continue
    seenFields.add(scoreInput.name)

    const idMatch = scoreInput.name.match(/^score_(\d+)_(\d+)$/)!
    const teacherId = idMatch[1]
    const lessonId = idMatch[2]
    const expectedContentField = `content_${teacherId}_${lessonId}`

    const contentInput = inputs.find((attrs) => attrs.name === expectedContentField)
    const textareaMatch = [...trHtml.matchAll(/<textarea\b[^>]*>([\s\S]*?)<\/textarea>/gi)]
      .map((m) => ({ attrs: attributes(m[0].match(/^<textarea\b[^>]*>/i)?.[0] ?? ''), value: decodeEntities(m[1]).trim() }))
      .find((item) => item.attrs.name === expectedContentField)

    const cells = [...trHtml.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => visibleText(m[1]))
    const parsedIndex = Number.parseInt(cells[0] ?? '', 10)
    const maxLenRaw = Number.parseInt(contentInput?.maxlength ?? textareaMatch?.attrs.maxlength ?? '', 10)

    rows.push({
      index: Number.isFinite(parsedIndex) && parsedIndex > 0 ? parsedIndex : rows.length + 1,
      courseNo: cells[1] ?? '',
      courseName: cells[2] ?? '',
      category: cells[3] ?? '',
      teacherName: cells[4] ?? '',
      scoreField: scoreInput.name,
      contentField: expectedContentField,
      teacherId,
      lessonId,
      initialScore: (scoreInput.value ?? '').trim(),
      initialComment: (contentInput?.value ?? textareaMatch?.value ?? '').trim(),
      maxCommentLength: Number.isFinite(maxLenRaw) && maxLenRaw > 0 ? maxLenRaw : 200
    })
  }

  if (rows.length === 0) {
    if (donePattern.test(plain)) {
      return {
        fetchedAt,
        status: 'done',
        term,
        token: '',
        actionPath,
        hiddenFields: {},
        rows: [],
        rules,
        portalUrl: EVALUATION_LIST_URL,
        message: '本学期终结性评教已完成，可以直接前往选课。'
      }
    }
    if (notOpenPattern.test(plain)) {
      return {
        fetchedAt,
        status: 'not_open',
        term,
        token: '',
        actionPath,
        hiddenFields: {},
        rows: [],
        rules,
        portalUrl: EVALUATION_LIST_URL,
        message: '当前不在终结性评教开放时间。'
      }
    }
    return {
      fetchedAt,
      status: 'error',
      term,
      token: '',
      actionPath,
      hiddenFields: {},
      rows: [],
      rules,
      portalUrl: EVALUATION_LIST_URL,
      message: '未能识别评教打分表单，请点击「官方原页」查看。'
    }
  }

  return {
    fetchedAt,
    status: 'ok',
    term,
    token,
    actionPath,
    hiddenFields,
    rows,
    rules,
    portalUrl: EVALUATION_ANSWER_URL
  }
}

export function parseEvaluationSaveHtml(html: string): EvaluationSubmitResult {
  const plain = visibleText(html)
  const scripts = [...html.matchAll(/\balert\(\s*(['"])([^'"\\]*)\1\s*\)/g)].map((m) => decodeEntities(m[2]))
  const message = [plain, ...scripts].filter(Boolean).join(' ').trim()
  const snippet = (scripts[0] || plain).slice(0, 120)

  if (ratePattern.test(message)) {
    return { ok: false, status: 'rate_limited', message: '教务系统提示操作过快，请稍后重试', portalUrl: EVALUATION_LIST_URL }
  }
  if (authPattern.test(html)) {
    return { ok: false, status: 'auth_required', message: '教务登录已失效，请重新登录', portalUrl: EVALUATION_LIST_URL }
  }
  if (rejectPattern.test(message)) {
    return {
      ok: false,
      status: 'rejected',
      message: snippet ? `教务拒绝提交：${snippet}` : '教务系统拒绝了本次评教提交，请到官方原页检查',
      portalUrl: EVALUATION_ANSWER_URL
    }
  }
  if (successPattern.test(message)) {
    return { ok: true, status: 'ok', message: '终结性评教已提交完成', portalUrl: EVALUATION_LIST_URL }
  }
  return { ok: false, status: 'error', message: '教务未明确确认提交结果，请刷新核对', portalUrl: EVALUATION_LIST_URL }
}

export type EvaluationRequestOptions = { referer?: string; xhr?: boolean }
type HttpResponse = { status: number; body: string; url?: string; headers?: Record<string, string> }
export type EvaluationTransport = {
  request: (url: string, method: 'GET' | 'POST', body?: string, opts?: EvaluationRequestOptions) => Promise<HttpResponse>
  checkSession: () => void
  recoverSession?: () => Promise<boolean>
  readPortalFallback?: (url: string, signal: AbortSignal) => Promise<HttpResponse>
}

type ReadStatus = 'not_open' | 'auth_required' | 'rate_limited' | 'error'
class EvaluationReadError extends Error {
  readonly status: ReadStatus

  constructor(status: ReadStatus) {
    super(status)
    this.status = status
  }
}

let session = new AbortController()
let tail: Promise<unknown> = Promise.resolve()
let submitting = false

export function resetEvaluationMemoryState(): void {
  session.abort()
  session = new AbortController()
  submitting = false
}

function run<T>(job: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const signal = session.signal
  const task = tail.then(() => {
    signal.throwIfAborted()
    return job(signal)
  })
  tail = task.catch(() => undefined)
  if (signal.aborted) return Promise.reject(new DOMException('校园会话已切换', 'AbortError'))
  return new Promise((resolve, reject) => {
    const abort = () => reject(new DOMException('校园会话已切换', 'AbortError'))
    signal.addEventListener('abort', abort, { once: true })
    void task.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort))
  })
}

function validateSession(transport: EvaluationTransport, signal: AbortSignal) {
  signal.throwIfAborted()
  transport.checkSession()
}

function responseHeader(headers: Record<string, string> | undefined, name: string): string {
  if (!headers) return ''
  const lower = name.toLowerCase()
  const key = Object.keys(headers).find((k) => k.toLowerCase() === lower)
  return key ? String(headers[key] ?? '') : ''
}

function responseStatus(response: HttpResponse): ReadStatus | null {
  if (response.status === 429 || ratePattern.test(visibleText(response.body))) return 'rate_limited'
  if (response.status === 401 || response.status === 403 || authPattern.test(response.body)) return 'auth_required'
  if (response.status >= 300 && response.status < 400) {
    const location = responseHeader(response.headers, 'location')
    if (/cas|login|sso|authserver|webvpn|vpn_key/i.test(location)) return 'auth_required'
    return 'error'
  }
  if (response.status < 200 || response.status >= 300) return 'error'
  return null
}

function statusFor(error: unknown): ReadStatus {
  if (error instanceof EvaluationReadError) return error.status
  if (error instanceof DOMException && error.name === 'AbortError') return 'auth_required'
  return 'error'
}

const statusMessage: Record<ReadStatus, string> = {
  not_open: '当前不在终结性评教开放时间',
  auth_required: '请重新登录教务系统',
  rate_limited: '教务系统提示操作过快，请稍后重试',
  error: '无法读取评教页面，请稍后重试或打开官方原页'
}

async function readPage(
  transport: EvaluationTransport,
  signal: AbortSignal,
  url: string,
  opts?: EvaluationRequestOptions,
  fallback = false
): Promise<string> {
  const checked = assertEvaluationUrl(url)
  validateSession(transport, signal)
  const response = fallback && transport.readPortalFallback
    ? await transport.readPortalFallback(checked, signal)
    : await transport.request(checked, 'GET', undefined, opts)
  validateSession(transport, signal)
  if (response.url && !response.url.startsWith(base)) throw new EvaluationReadError('auth_required')
  const status = responseStatus(response)
  if (status) throw new EvaluationReadError(status)
  return response.body
}

export function fetchEvaluationForm(transport: EvaluationTransport): Promise<EvaluationFormResult> {
  return run(async (signal): Promise<EvaluationFormResult> => {
    const load = async (fallback = false): Promise<EvaluationFormResult> => {
      const listHtml = await readPage(transport, signal, EVALUATION_LIST_URL, undefined, fallback)
      const listInfo = parseEvaluationListHtml(listHtml)
      if (listInfo.alreadyDone && !listInfo.hasAnswerButton) {
        return {
          fetchedAt: new Date().toISOString(),
          status: 'done',
          term: listInfo.term,
          token: '',
          actionPath: '/eams/quality/stdFinishEvaluate!saveAnswer.action',
          hiddenFields: {},
          rows: [],
          rules: DEFAULT_EVALUATION_RULES,
          portalUrl: EVALUATION_LIST_URL,
          message: '本学期终结性评教已完成，可以直接前往选课。'
        }
      }
      if (listInfo.notOpen && !listInfo.hasAnswerButton) {
        return {
          fetchedAt: new Date().toISOString(),
          status: 'not_open',
          term: listInfo.term,
          token: '',
          actionPath: '/eams/quality/stdFinishEvaluate!saveAnswer.action',
          hiddenFields: {},
          rows: [],
          rules: DEFAULT_EVALUATION_RULES,
          portalUrl: EVALUATION_LIST_URL,
          message: '当前不在终结性评教开放时间。'
        }
      }
      const answerHtml = await readPage(transport, signal, EVALUATION_ANSWER_URL, { referer: EVALUATION_LIST_URL }, fallback)
      const parsed = parseEvaluationAnswerHtml(answerHtml)
      return {
        ...parsed,
        term: parsed.term || listInfo.term
      }
    }

    try {
      return await load(false)
    } catch (error) {
      validateSession(transport, signal)
      if (statusFor(error) === 'auth_required' && transport.recoverSession) {
        const recovered = await transport.recoverSession()
        validateSession(transport, signal)
        if (!recovered) throw error
        try {
          return await load(false)
        } catch (retryError) {
          if (statusFor(retryError) !== 'error' || !transport.readPortalFallback) throw retryError
          return load(true)
        }
      }
      if (statusFor(error) === 'error' && transport.readPortalFallback) return load(true)
      throw error
    }
  }).catch((error): EvaluationFormResult => {
    const status = statusFor(error)
    return {
      fetchedAt: new Date().toISOString(),
      status,
      token: '',
      actionPath: '/eams/quality/stdFinishEvaluate!saveAnswer.action',
      hiddenFields: {},
      rows: [],
      rules: DEFAULT_EVALUATION_RULES,
      portalUrl: EVALUATION_LIST_URL,
      message: statusMessage[status]
    }
  })
}

export function submitEvaluationForm(
  transport: EvaluationTransport,
  payload: EvaluationSubmitPayload
): Promise<EvaluationSubmitResult> {
  const fail = (status: EvaluationSubmitResult['status'], message: string, portalUrl = EVALUATION_ANSWER_URL): EvaluationSubmitResult => ({
    ok: false,
    status,
    message,
    portalUrl
  })
  if (!payload.entries?.length) return Promise.resolve(fail('rejected', '暂无可提交的评教项'))

  const scoreMap: Record<string, string> = {}
  const commentMap: Record<string, string> = {}
  const fakeRows: EvaluationRow[] = payload.entries.map((entry, idx) => {
    scoreMap[entry.scoreField] = entry.score
    commentMap[entry.contentField] = entry.comment
    return {
      index: idx + 1,
      courseNo: '',
      courseName: `第 ${idx + 1} 项`,
      category: '',
      teacherName: '',
      scoreField: entry.scoreField,
      contentField: entry.contentField,
      teacherId: '',
      lessonId: '',
      initialScore: '',
      initialComment: '',
      maxCommentLength: 200
    }
  })
  const validation = validateEvaluationDraft(fakeRows, scoreMap, commentMap, payload.rules ?? DEFAULT_EVALUATION_RULES)
  if (!validation.valid) {
    return Promise.resolve(fail('rejected', validation.issues[0] || '请先修正不符合规则的打分'))
  }
  if (submitting) return Promise.resolve(fail('rate_limited', '正在提交评教，请勿重复点击'))

  submitting = true
  const started = session
  let targetUrl: string
  try {
    targetUrl = resolveEvaluationActionUrl(payload.actionPath)
  } catch {
    submitting = false
    return Promise.resolve(fail('error', '评教提交地址无效'))
  }

  const form = new URLSearchParams()
  for (const [k, v] of Object.entries(payload.hiddenFields ?? {})) {
    form.set(k, v)
  }
  if (payload.token) form.set('token', payload.token)
  for (const entry of payload.entries) {
    if (!/^score_\d+_\d+$/.test(entry.scoreField) || !/^content_\d+_\d+$/.test(entry.contentField)) {
      submitting = false
      return Promise.resolve(fail('error', '评教字段格式异常'))
    }
    form.set(entry.scoreField, entry.score.trim())
    form.set(entry.contentField, (entry.comment ?? '').trim())
  }

  return run(async (signal): Promise<EvaluationSubmitResult> => {
    validateSession(transport, signal)
    const response = await transport.request(targetUrl, 'POST', form.toString(), { referer: EVALUATION_ANSWER_URL })
    validateSession(transport, signal)

    if (response.status === 429) return fail('rate_limited', statusMessage.rate_limited)
    if (response.status === 401 || response.status === 403) return fail('auth_required', statusMessage.auth_required)

    // Struts2 often returns 302/303 redirect on saveAnswer.action
    if (response.status >= 300 && response.status < 400) {
      const location = responseHeader(response.headers, 'location')
      if (/cas|login|sso/i.test(location)) return fail('auth_required', statusMessage.auth_required)
      if (!location) return fail('error', '教务未返回确认页面，请刷新核对', EVALUATION_LIST_URL)
      const redirectUrl = assertEvaluationUrl(new URL(location, targetUrl).href)
      const landed = await transport.request(redirectUrl, 'GET', undefined, { referer: EVALUATION_ANSWER_URL })
      validateSession(transport, signal)
      if (landed.status === 401 || landed.status === 403 || authPattern.test(landed.body)) {
        return fail('auth_required', statusMessage.auth_required)
      }
      const parsedLanded = parseEvaluationSaveHtml(landed.body)
      if (parsedLanded.status === 'ok' || parsedLanded.status === 'rejected' || parsedLanded.status === 'rate_limited') {
        return parsedLanded
      }
      const landedList = parseEvaluationListHtml(landed.body)
      if (landedList.alreadyDone && !landedList.hasAnswerButton) {
        return { ok: true, status: 'ok', message: '终结性评教已提交完成', portalUrl: EVALUATION_LIST_URL }
      }
      return fail('error', '教务未明确确认提交结果，请刷新核对', EVALUATION_LIST_URL)
    }

    if (response.status < 200 || response.status >= 300) {
      return fail('error', `教务接口异常（HTTP ${response.status}），请前往官方原页核对`)
    }

    const parsed = parseEvaluationSaveHtml(response.body)
    if (parsed.status !== 'error') return parsed

    // Ambiguous 200 page: verify once against evaluation list
    try {
      const verifyHtml = await readPage(transport, signal, EVALUATION_LIST_URL, { referer: EVALUATION_ANSWER_URL })
      const verifyInfo = parseEvaluationListHtml(verifyHtml)
      if (verifyInfo.alreadyDone && !verifyInfo.hasAnswerButton) {
        return { ok: true, status: 'ok', message: '终结性评教已提交完成', portalUrl: EVALUATION_LIST_URL }
      }
    } catch {
      // keep original ambiguous error
    }
    return parsed
  }).catch((error): EvaluationSubmitResult => {
    const status = statusFor(error)
    return fail(status === 'not_open' ? 'rejected' : status, statusMessage[status])
  }).finally(() => {
    if (session === started) submitting = false
  })
}
