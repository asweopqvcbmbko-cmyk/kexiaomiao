import test from 'node:test'
import assert from 'node:assert/strict'
import worker, {
  checkHardBlockRules,
  isTrustedCode,
  parseAiModerationJson,
  validateMagicBytes
} from '../../../workers/hekehui-ugc-worker/src/index.ts'

test('isTrustedCode 精确匹配免审口令列表并拒绝空值/短值/错码', () => {
  const configured = 'HAUST-MATH, HAUST-CS; LIKE-VIP'
  assert.equal(isTrustedCode('HAUST-MATH', configured), true)
  assert.equal(isTrustedCode('LIKE-VIP', configured), true)
  assert.equal(isTrustedCode('haust-math', configured), false)
  assert.equal(isTrustedCode('WRONG', configured), false)
  assert.equal(isTrustedCode('', configured), false)
  assert.equal(isTrustedCode('HAUST-MATH', ''), false)
})

test('validateMagicBytes 拦截伪装后缀文件并放行合法 PDF/ZIP 容器', () => {
  // %PDF-
  assert.equal(validateMagicBytes('pdf', new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])), true)
  // 假 PDF（实际是 HTML/脚本）
  assert.equal(validateMagicBytes('pdf', new Uint8Array([0x3c, 0x73, 0x63, 0x72, 0x69])), false)
  // PK\x03\x04 (docx/pptx/zip)
  assert.equal(validateMagicBytes('docx', new Uint8Array([0x50, 0x4b, 0x03, 0x04])), true)
  assert.equal(validateMagicBytes('pptx', new Uint8Array([0x50, 0x4b, 0x03, 0x04])), true)
  assert.equal(validateMagicBytes('zip', new Uint8Array([0x4d, 0x5a, 0x90, 0x00])), false)
})

test('checkHardBlockRules 拦截广告、刷单与考试作弊并放行正常课程资料', () => {
  assert.ok(checkHardBlockRules('期末考试代考包过答案加微 abc12345'))
  assert.ok(checkHardBlockRules('兼职日结刷单扫码领红包'))
  assert.equal(checkHardBlockRules('高等数学A(一) 期末微积分重点与近三年真题解析'), null)
  assert.equal(checkHardBlockRules('工程制图截交线与相贯线手写笔记'), null)
})

test('parseAiModerationJson 正确解析合法 JSON 并在模型乱输出时降级为 review', () => {
  const ok = parseAiModerationJson(
    '```json\n{"decision":"approve","confidence":0.91,"reason":"标准大学高数复习提纲","examRelevant":true,"suggestedAliases":["高数","高数上"]}\n```'
  )
  assert.equal(ok.decision, 'approve')
  assert.equal(ok.confidence, 0.91)
  assert.equal(ok.examRelevant, true)
  assert.deepEqual(ok.suggestedAliases, ['高数', '高数上'])

  const fallback = parseAiModerationJson('这是一段没有 JSON 的异常回复')
  assert.equal(fallback.decision, 'review')
  assert.equal(fallback.confidence, 0)
})

function createMockEnv(opts?: { aiDecision?: string; seedCatalog?: Array<Record<string, unknown>> }) {
  const store = new Map<string, { data: Uint8Array; etag: string }>()
  let seq = 1
  if (opts?.seedCatalog) {
    const raw = new TextEncoder().encode(
      JSON.stringify({ schemaVersion: 1, updatedAt: new Date().toISOString(), resources: opts.seedCatalog })
    )
    store.set('ugc-catalog.json', { data: raw, etag: `e-${seq++}` })
  }
  const bucket = {
    async get(key: string) {
      const hit = store.get(key)
      if (!hit) return null
      return {
        etag: hit.etag,
        httpMetadata: {},
        async json() {
          return JSON.parse(new TextDecoder().decode(hit.data))
        },
        async arrayBuffer() {
          return hit.data.buffer.slice(hit.data.byteOffset, hit.data.byteOffset + hit.data.byteLength)
        }
      }
    },
    async head(key: string) {
      const hit = store.get(key)
      return hit ? { etag: hit.etag } : null
    },
    async put(key: string, value: string | ArrayBuffer | Uint8Array, putOpts?: { onlyIf?: { etagMatches?: string; etagDoesNotMatch?: string } }) {
      const current = store.get(key)
      if (putOpts?.onlyIf?.etagMatches && current?.etag !== putOpts.onlyIf.etagMatches) return null
      if (putOpts?.onlyIf?.etagDoesNotMatch === '*' && current) return null
      const bytes =
        typeof value === 'string'
          ? new TextEncoder().encode(value)
          : value instanceof Uint8Array
            ? value
            : new Uint8Array(value)
      const next = { data: bytes, etag: `e-${seq++}` }
      store.set(key, next)
      return { etag: next.etag }
    },
    async delete(key: string) {
      store.delete(key)
    }
  }
  const env = {
    HEKEHUI_R2: bucket,
    UGC_SIGNING_SECRET: 'unit-test-hmac-secret-32bytes-minimum',
    UGC_ADMIN_KEY: 'admin-secret-key',
    AI: {
      async run() {
        return {
          response:
            opts?.aiDecision ||
            '{"decision":"approve","confidence":0.95,"reason":"ok","examRelevant":true}'
        }
      }
    }
  } as unknown as Parameters<typeof worker.fetch>[1]
  return { env, store }
}

test('Worker 接口加固：拦截篡改 submitToken、超大 Content-Length、空抽样文本自动上架及伪造举报 ID', async () => {
  const { env, store } = createMockEnv()
  const base = 'https://ugc.luoyangcampus.cn'

  // 1. presign 颁发 submitToken；upload 遇到超大 Content-Length 必须直接返回 413
  const presignRes = await worker.fetch(
    new Request(`${base}/api/ugc/presign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.0.1' },
      body: JSON.stringify({ fileName: 'math.pdf', fileSizeBytes: 1024 })
    }),
    env
  )
  assert.equal(presignRes.status, 200)
  const presign = (await presignRes.json()) as { uploadUrl: string; objectKey: string; submitToken: string }
  assert.ok(presign.submitToken && presign.objectKey.startsWith('pending/files/'))

  const tooBigRes = await worker.fetch(
    new Request(presign.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Length': String(30 * 1024 * 1024) },
      body: new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])
    }),
    env
  )
  assert.equal(tooBigRes.status, 413)

  // 正常上传 PDF（%PDF- 魔数）
  const okUpload = await worker.fetch(
    new Request(presign.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/pdf' },
      body: new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37])
    }),
    env
  )
  assert.equal(okUpload.status, 200)

  // 2. 篡改 submitToken 必须返回 403
  const badTokenRes = await worker.fetch(
    new Request(`${base}/api/ugc/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.0.2' },
      body: JSON.stringify({
        course: '高等数学',
        discipline: '高等数学与理化',
        pendingObjectKey: presign.objectKey,
        submitToken: presign.submitToken + 'tamper'
      })
    }),
    env
  )
  assert.equal(badTokenRes.status, 403)

  // 3. 抽样文本不足 40 字时，即便 AI 返回 approve 也必须降级为 pending 隔离待审
  const shortSampleRes = await worker.fetch(
    new Request(`${base}/api/ugc/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.0.3' },
      body: JSON.stringify({
        course: '高等数学',
        discipline: '高等数学与理化',
        title: '高数期末复习',
        pendingObjectKey: presign.objectKey,
        submitToken: presign.submitToken,
        sampleText: '只有十来个字'
      })
    }),
    env
  )
  assert.equal(shortSampleRes.status, 200)
  const shortPayload = (await shortSampleRes.json()) as { status: string }
  assert.equal(shortPayload.status, 'pending')

  // 4. 举报非法 ID 返回 400；举报不存在于 ugc-catalog.json 的 ID 返回 404 且不写 R2
  const badIdReport = await worker.fetch(
    new Request(`${base}/api/ugc/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.0.4' },
      body: JSON.stringify({ resourceId: '../evil', reason: '广告' })
    }),
    env
  )
  assert.equal(badIdReport.status, 400)

  const missingReport = await worker.fetch(
    new Request(`${base}/api/ugc/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.0.4' },
      body: JSON.stringify({ resourceId: 'ugc-20261221-abcdef', reason: '广告' })
    }),
    env
  )
  assert.equal(missingReport.status, 404)
  assert.equal(store.has('pending/reports/ugc-20261221-abcdef.json'), false)
})

test('Worker 防武器化举报：2 个 IP 不能秒删普通 UGC，免审口令资源达 4 次仅标记待审不自动清空', async () => {
  const base = 'https://ugc.luoyangcampus.cn'
  const { env, store } = createMockEnv({
    seedCatalog: [
      {
        id: 'ugc-20261221-norm01',
        title: '普通高数笔记',
        discipline: '高等数学与理化',
        course: '高等数学',
        materialType: '期末复习',
        fileType: 'pdf',
        fileSizeBytes: 1024,
        year: '2026',
        summary: '笔记',
        r2Url: 'https://files.luoyangcampus.cn/uploads/ugc/2026-12/ugc-20261221-norm01.pdf',
        sourceType: 'ugc',
        publishedAt: '2026-12-21'
      },
      {
        id: 'ugc-20261221-trst01',
        title: '学委精选真题',
        discipline: '高等数学与理化',
        course: '高等数学',
        materialType: '历年真题',
        fileType: 'pdf',
        fileSizeBytes: 1024,
        year: '2026',
        summary: '真题',
        r2Url: 'https://files.luoyangcampus.cn/uploads/ugc/2026-12/ugc-20261221-trst01.pdf',
        sourceType: 'ugc',
        trusted: true,
        publishedAt: '2026-12-21'
      }
    ]
  })

  const reportFrom = async (resourceId: string, ip: string) => {
    const res = await worker.fetch(
      new Request(`${base}/api/ugc/report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
        body: JSON.stringify({ resourceId, reason: '广告引流' })
      }),
      env
    )
    assert.equal(res.status, 200)
    return (await res.json()) as { reportCount: number; quarantined: boolean; needsAdminReview: boolean }
  }

  // 普通 UGC：前 2 次不能下架，第 4 次才触发自动隔离
  const r1 = await reportFrom('ugc-20261221-norm01', '10.1.0.1')
  const r2 = await reportFrom('ugc-20261221-norm01', '10.1.0.2')
  assert.equal(r1.quarantined, false)
  assert.equal(r2.quarantined, false)
  await reportFrom('ugc-20261221-norm01', '10.1.0.3')
  const r4 = await reportFrom('ugc-20261221-norm01', '10.1.0.4')
  assert.equal(r4.reportCount, 4)
  assert.equal(r4.quarantined, true)

  // 免审口令（trusted）资源：4 个不同 IP 举报后仅标 needsAdminReview=true，不能被直接清空
  let t4 = { reportCount: 0, quarantined: false, needsAdminReview: false }
  for (let i = 1; i <= 4; i++) {
    t4 = await reportFrom('ugc-20261221-trst01', `10.2.0.${i}`)
  }
  assert.equal(t4.reportCount, 4)
  assert.equal(t4.quarantined, false)
  assert.equal(t4.needsAdminReview, true)
  const catalogRaw = store.get('ugc-catalog.json')
  assert.ok(catalogRaw)
  const catalogDoc = JSON.parse(new TextDecoder().decode(catalogRaw.data)) as { resources: Array<{ id: string }> }
  assert.equal(catalogDoc.resources.some((r) => r.id === 'ugc-20261221-norm01'), false)
  assert.equal(catalogDoc.resources.some((r) => r.id === 'ugc-20261221-trst01'), true)
})
