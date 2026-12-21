/**
 * 河科汇 UGC 投稿隔离区 Cloudflare Worker（P1 极简零成本方案）
 *
 * 安全设计：
 * 1. 严禁任何匿名请求写入正式目录 `uploads/`，所有文件与审核元数据一律写入 `pending/` 隔离区。
 * 2. 扩展名白名单（pdf / docx / pptx / zip）+ 文件魔数校验 + 单文件体积上限 25MB。
 * 3. 单次限时 HMAC-SHA256 上传凭证（默认 10 分钟过期）+ IP 滑动窗口频控。
 * 4. 仅接收用户主动提交的公开资料元数据，不接收、不转发任何教务/学习通账号、Cookie 或课表。
 */

export interface Env {
  HEKEHUI_R2: R2Bucket
  UGC_SIGNING_SECRET: string
  ALLOWED_ORIGIN?: string
}

const ALLOWED_EXTS = new Set(['pdf', 'docx', 'pptx', 'zip'])
const MAX_FILE_BYTES = 25 * 1024 * 1024
const TOKEN_TTL_MS = 10 * 60 * 1000
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000
const RATE_LIMIT_MAX = 10

// 单实例内存滑窗频控（轻量防刷；如需跨节点强一致可升级为 Cloudflare Rate Limiting / KV）
const ipBuckets = new Map<string, number[]>()

function checkRateLimit(ip: string): boolean {
  const now = Date.now()
  const hits = (ipBuckets.get(ip) || []).filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS)
  if (hits.length >= RATE_LIMIT_MAX) {
    ipBuckets.set(ip, hits)
    return false
  }
  hits.push(now)
  ipBuckets.set(ip, hits)
  return true
}

function corsHeaders(env: Env): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN || '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  }
}

function jsonResponse(body: unknown, status: number, env: Env): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders(env)
    }
  })
}

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message))
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

function validateMagicBytes(ext: string, bytes: Uint8Array): boolean {
  if (bytes.length < 4) return false
  if (ext === 'pdf') {
    // %PDF
    return bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46
  }
  // docx / pptx / zip 均为 PK ZIP 容器头
  return bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05)
}

function todayStamp(): string {
  return new Date().toISOString().slice(0, 10)
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(env) })
    }

    const url = new URL(request.url)
    const clientIp = request.headers.get('CF-Connecting-IP') || 'unknown'

    if (request.method === 'GET' && url.pathname === '/health') {
      return jsonResponse({ ok: true, service: 'hekehui-ugc-worker' }, 200, env)
    }

    if (!env.UGC_SIGNING_SECRET) {
      return jsonResponse({ error: 'Worker 缺少 UGC_SIGNING_SECRET 密钥配置' }, 500, env)
    }

    // 1. 申请单次限时 pending/ 上传地址
    if (request.method === 'POST' && url.pathname === '/api/ugc/presign') {
      if (!checkRateLimit(clientIp)) {
        return jsonResponse({ error: '提交过于频繁，请稍后再试（每小时上限 10 次）' }, 429, env)
      }
      const body = (await request.json().catch(() => null)) as {
        fileName?: string
        fileSizeBytes?: number
        contentType?: string
      } | null
      const fileName = String(body?.fileName || '').trim()
      const fileSizeBytes = Number(body?.fileSizeBytes || 0)
      const ext = (fileName.split('.').pop() || '').toLowerCase()

      if (!ALLOWED_EXTS.has(ext)) {
        return jsonResponse({ error: '仅支持 PDF / DOCX / PPTX / ZIP 格式文件' }, 400, env)
      }
      if (!Number.isFinite(fileSizeBytes) || fileSizeBytes <= 0 || fileSizeBytes > MAX_FILE_BYTES) {
        return jsonResponse({ error: '单文件大小必须在 1B ~ 25MB 之间' }, 400, env)
      }

      const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      const objectKey = `pending/files/${todayStamp()}/${id}.${ext}`
      const exp = Date.now() + TOKEN_TTL_MS
      const payload = `${objectKey}|${fileSizeBytes}|${exp}`
      const sig = await hmacHex(env.UGC_SIGNING_SECRET, payload)
      const token = btoa(`${payload}|${sig}`)

      const uploadUrl = `${url.origin}/api/ugc/upload?token=${encodeURIComponent(token)}`
      return jsonResponse({ uploadUrl, objectKey, expiresAt: new Date(exp).toISOString() }, 200, env)
    }

    // 2. 携带限时签名 Token 将文件本体写入 R2 pending/ 隔离区
    if (request.method === 'PUT' && url.pathname === '/api/ugc/upload') {
      const token = url.searchParams.get('token') || ''
      let decoded = ''
      try {
        decoded = atob(token)
      } catch {
        return jsonResponse({ error: '无效的上传凭证' }, 401, env)
      }
      const parts = decoded.split('|')
      if (parts.length !== 4) {
        return jsonResponse({ error: '上传凭证格式错误' }, 401, env)
      }
      const [objectKey, maxSizeStr, expStr, sig] = parts
      const expectedSize = Number(maxSizeStr)
      const exp = Number(expStr)

      if (!objectKey.startsWith('pending/files/')) {
        return jsonResponse({ error: '禁止写入非 pending/ 隔离路径' }, 403, env)
      }
      if (!Number.isFinite(exp) || Date.now() > exp) {
        return jsonResponse({ error: '上传凭证已过期，请重新提交' }, 401, env)
      }
      const expectedSig = await hmacHex(env.UGC_SIGNING_SECRET, `${objectKey}|${maxSizeStr}|${expStr}`)
      if (!constantTimeEqual(sig, expectedSig)) {
        return jsonResponse({ error: '上传凭证签名校验失败' }, 403, env)
      }

      const buf = await request.arrayBuffer()
      if (buf.byteLength <= 0 || buf.byteLength > MAX_FILE_BYTES || buf.byteLength > expectedSize + 1024) {
        return jsonResponse({ error: '文件体积超出限制或与申请不符' }, 400, env)
      }

      const ext = (objectKey.split('.').pop() || '').toLowerCase()
      if (!validateMagicBytes(ext, new Uint8Array(buf.slice(0, 8)))) {
        return jsonResponse({ error: '文件内容校验未通过，请确认未修改后缀伪装格式' }, 400, env)
      }

      // 防重复覆盖（单次上传语义）
      const existing = await env.HEKEHUI_R2.head(objectKey)
      if (existing) {
        return jsonResponse({ error: '该上传凭证已使用，请重新申请' }, 409, env)
      }

      await env.HEKEHUI_R2.put(objectKey, buf, {
        httpMetadata: {
          contentType: request.headers.get('Content-Type') || 'application/octet-stream'
        },
        customMetadata: {
          status: 'pending-review',
          uploadedAt: new Date().toISOString()
        }
      })

      return jsonResponse({ ok: true, objectKey, size: buf.byteLength }, 200, env)
    }

    // 3. 提交投稿审核元数据（落盘至 R2 pending/submissions/）
    if (request.method === 'POST' && url.pathname === '/api/ugc/submit') {
      if (!checkRateLimit(clientIp)) {
        return jsonResponse({ error: '提交过于频繁，请稍后再试' }, 429, env)
      }
      const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
      if (!body || typeof body.course !== 'string' || !body.course.trim()) {
        return jsonResponse({ error: '缺少必填字段 course' }, 400, env)
      }
      if (
        body.pendingObjectKey !== undefined &&
        (typeof body.pendingObjectKey !== 'string' || !body.pendingObjectKey.startsWith('pending/'))
      ) {
        return jsonResponse({ error: '非法对象路径：仅允许引用 pending/ 隔离区文件' }, 400, env)
      }

      const submissionId = `sub-${todayStamp().replace(/-/g, '')}-${crypto.randomUUID().slice(0, 6)}`
      const record = {
        submissionId,
        status: 'pending',
        submittedAt: new Date().toISOString(),
        kind: body.kind === 'request' ? 'request' : 'submit',
        course: String(body.course).trim().slice(0, 80),
        courseCode: typeof body.courseCode === 'string' ? body.courseCode.trim().slice(0, 32) : undefined,
        discipline: typeof body.discipline === 'string' ? body.discipline.trim().slice(0, 40) : undefined,
        termYear: typeof body.termYear === 'string' ? body.termYear.trim().slice(0, 24) : undefined,
        materialType: typeof body.materialType === 'string' ? body.materialType.trim().slice(0, 24) : '期末复习',
        title: typeof body.title === 'string' ? body.title.trim().slice(0, 120) : String(body.course).trim(),
        resourceLink: typeof body.resourceLink === 'string' ? body.resourceLink.trim().slice(0, 500) : undefined,
        extractCode: typeof body.extractCode === 'string' ? body.extractCode.trim().slice(0, 32) : undefined,
        aliases: Array.isArray(body.aliases)
          ? body.aliases.filter((v): v is string => typeof v === 'string').slice(0, 12)
          : undefined,
        summary: typeof body.summary === 'string' ? body.summary.trim().slice(0, 400) : undefined,
        contributor: typeof body.contributor === 'string' ? body.contributor.trim().slice(0, 32) : undefined,
        pendingObjectKey: typeof body.pendingObjectKey === 'string' ? body.pendingObjectKey : undefined,
        fileName: typeof body.fileName === 'string' ? body.fileName.trim().slice(0, 160) : undefined,
        fileType: typeof body.fileType === 'string' ? body.fileType.trim().slice(0, 10) : undefined,
        fileSizeBytes: typeof body.fileSizeBytes === 'number' ? body.fileSizeBytes : undefined
      }

      const metaKey = `pending/submissions/${todayStamp()}/${submissionId}.json`
      await env.HEKEHUI_R2.put(metaKey, JSON.stringify(record, null, 2), {
        httpMetadata: { contentType: 'application/json; charset=utf-8' }
      })

      return jsonResponse({ ok: true, submissionId, metaKey }, 200, env)
    }

    return jsonResponse({ error: 'Not Found' }, 404, env)
  }
}
