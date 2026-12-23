import test from 'node:test'
import assert from 'node:assert/strict'
import worker, {
  checkHardBlockRules,
  isTrustedCode,
  makeEditToken,
  parseAiModerationJson,
  validateMagicBytes
} from '../../../workers/hekehui-ugc-worker/src/index.ts'
import { createR2PresignedPutUrl } from '../../../workers/hekehui-ugc-worker/src/r2-presign.ts'

const PNG_SAMPLE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d])
const JPG_SAMPLE = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01])
const WEBP_SAMPLE = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50])
const PDF_SAMPLE = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37])

test('isTrustedCode 精确匹配免审口令列表并拒绝空值/短值/错码', () => {
  const configured = 'HAUST-MATH, HAUST-CS; LIKE-VIP'
  assert.equal(isTrustedCode('HAUST-MATH', configured), true)
  assert.equal(isTrustedCode('LIKE-VIP', configured), true)
  assert.equal(isTrustedCode('haust-math', configured), false)
  assert.equal(isTrustedCode('WRONG', configured), false)
  assert.equal(isTrustedCode('', configured), false)
  assert.equal(isTrustedCode('HAUST-MATH', ''), false)
})

test('validateMagicBytes 拦截伪装后缀文件并放行合法文档与图片魔数', () => {
  assert.equal(validateMagicBytes('pdf', PDF_SAMPLE), true)
  assert.equal(validateMagicBytes('pdf', new Uint8Array([0x3c, 0x73, 0x63, 0x72, 0x69])), false)
  assert.equal(validateMagicBytes('docx', new Uint8Array([0x50, 0x4b, 0x03, 0x04])), true)
  assert.equal(validateMagicBytes('pptx', new Uint8Array([0x50, 0x4b, 0x03, 0x04])), true)
  assert.equal(validateMagicBytes('zip', new Uint8Array([0x4d, 0x5a, 0x90, 0x00])), false)
  assert.equal(validateMagicBytes('png', PNG_SAMPLE), true)
  assert.equal(validateMagicBytes('jpg', JPG_SAMPLE), true)
  assert.equal(validateMagicBytes('jpeg', JPG_SAMPLE), true)
  assert.equal(validateMagicBytes('webp', WEBP_SAMPLE), true)
  // SVG/HTML 改后缀伪装 PNG/JPG 必须拦截
  assert.equal(validateMagicBytes('png', new Uint8Array([0x3c, 0x73, 0x76, 0x67, 0x20, 0x78, 0x6d, 0x6c])), false)
  assert.equal(validateMagicBytes('webp', new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x41, 0x56, 0x49, 0x20])), false)
})

test('checkHardBlockRules 拦截广告、刷单与考试作弊并放行正常课程资料', () => {
  assert.ok(checkHardBlockRules('期末考试代考包过答案加微 abc12345'))
  assert.ok(checkHardBlockRules('兼职日结刷单扫码领红包'))
  assert.equal(checkHardBlockRules('高等数学A(一) 期末微积分重点与近三年真题解析'), null)
  assert.equal(checkHardBlockRules('社会医学 考试宝复习题汇总 2.0 刷题码'), null)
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

function createMockEnv(opts?: {
  aiDecision?: string
  visionDecision?: string
  seedCatalog?: Array<Record<string, unknown>>
}) {
  const store = new Map<string, { data: Uint8Array; etag: string }>()
  let seq = 1
  if (opts?.seedCatalog) {
    const raw = new TextEncoder().encode(
      JSON.stringify({ schemaVersion: 1, updatedAt: new Date().toISOString(), resources: opts.seedCatalog })
    )
    store.set('ugc-catalog.json', { data: raw, etag: `e-${seq++}` })
  }
  const bucket = {
    async get(key: string, getOpts?: { range?: { offset?: number; length?: number } }) {
      const hit = store.get(key)
      if (!hit) return null
      const offset = getOpts?.range?.offset ?? 0
      const end =
        typeof getOpts?.range?.length === 'number'
          ? Math.min(hit.data.byteLength, offset + getOpts.range.length)
          : hit.data.byteLength
      const slice = hit.data.subarray(offset, end)
      return {
        etag: hit.etag,
        size: hit.data.byteLength,
        httpMetadata: {},
        body: new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new Uint8Array(slice))
            controller.close()
          }
        }),
        async json() {
          return JSON.parse(new TextDecoder().decode(slice))
        },
        async arrayBuffer() {
          return slice.buffer.slice(slice.byteOffset, slice.byteOffset + slice.byteLength)
        }
      }
    },
    async head(key: string) {
      const hit = store.get(key)
      return hit ? { etag: hit.etag, size: hit.data.byteLength } : null
    },
    async put(
      key: string,
      value: string | ArrayBuffer | Uint8Array | ReadableStream<Uint8Array>,
      putOpts?: { onlyIf?: { etagMatches?: string; etagDoesNotMatch?: string } }
    ) {
      const current = store.get(key)
      if (putOpts?.onlyIf?.etagMatches && current?.etag !== putOpts.onlyIf.etagMatches) return null
      if (putOpts?.onlyIf?.etagDoesNotMatch === '*' && current) return null
      let bytes: Uint8Array
      if (typeof value === 'string') {
        bytes = new TextEncoder().encode(value)
      } else if (value instanceof Uint8Array) {
        bytes = value
      } else if (value instanceof ReadableStream) {
        const reader = value.getReader()
        const chunks: Uint8Array[] = []
        let total = 0
        for (;;) {
          const { done, value: chunk } = await reader.read()
          if (done) break
          if (chunk) {
            chunks.push(chunk)
            total += chunk.byteLength
          }
        }
        bytes = new Uint8Array(total)
        let pos = 0
        for (const c of chunks) {
          bytes.set(c, pos)
          pos += c.byteLength
        }
      } else {
        bytes = new Uint8Array(value)
      }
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
    UGC_TRUST_CODES: 'HAUST-VIP',
    AI: {
      async run(model: string, input: Record<string, unknown>) {
        if (input.image || /vision/i.test(model)) {
          return {
            response:
              opts?.visionDecision ||
              '{"decision":"approve","confidence":0.93,"reason":"合规备考刷题小程序码"}'
          }
        }
        return {
          response:
            opts?.aiDecision ||
            '{"decision":"approve","confidence":0.95,"reason":"合规高校复习资料","examRelevant":true}'
        }
      }
    }
  } as unknown as Parameters<typeof worker.fetch>[1]
  return { env, store }
}

async function uploadFile(
  env: Parameters<typeof worker.fetch>[1],
  fileName: string,
  bytes: Uint8Array,
  ip: string,
  trustCode?: string
) {
  const base = 'https://ugc.luoyangcampus.cn'
  const presignRes = await worker.fetch(
    new Request(`${base}/api/ugc/presign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
      body: JSON.stringify({ fileName, fileSizeBytes: bytes.byteLength, trustCode })
    }),
    env
  )
  assert.equal(presignRes.status, 200)
  const presign = (await presignRes.json()) as { uploadUrl: string; objectKey: string; submitToken: string }
  const putRes = await worker.fetch(
    new Request(presign.uploadUrl, { method: 'PUT', body: bytes }),
    env
  )
  assert.equal(putRes.status, 200)
  return presign
}

test('GET / 与 GET /upload 返回支持多文档、刷题码图片与编辑的网页投稿门户', async () => {
  const res = await worker.fetch(new Request('https://ugc.luoyangcampus.cn/'), {} as any)
  assert.equal(res.status, 200)
  assert.match(res.headers.get('Content-Type') || '', /text\/html/i)
  const html = await res.text()
  assert.match(html, /河科汇 · 电脑端复习资料投稿/)
  assert.match(html, /\/api\/ugc\/presign/)
  assert.match(html, /\/api\/ugc\/edit/)
  assert.match(html, /multiple/)
  assert.match(html, /刷题码/)

  const res2 = await worker.fetch(new Request('https://ugc.luoyangcampus.cn/upload'), {} as any)
  assert.equal(res2.status, 200)
})

test('纯图片刷题码投稿 + 上架后 editToken 自助补署名与附图编辑 + 管理员代改老记录', async () => {
  const base = 'https://ugc.luoyangcampus.cn'
  const { env, store } = createMockEnv({
    seedCatalog: [
      {
        id: 'ugc-20261223-legacy',
        title: '社会医学 期末复习资料',
        discipline: '医学与农林',
        course: '社会医学',
        materialType: '重点整理',
        fileType: 'docx',
        fileSizeBytes: 75746,
        year: '2026-2027-1',
        summary: '法医学适用',
        r2Url: 'https://files.luoyangcampus.cn/uploads/ugc/2026-12/ugc-20261223-legacy.docx',
        contributor: '热心同学',
        sourceType: 'ugc',
        publishedAt: '2026-12-23'
      }
    ]
  })

  // 1. 普通同学上传纯刷题码图片，经视觉 AI 自动上架并拿到 editToken
  const img1 = await uploadFile(env, 'kaoshibao-qr.png', PNG_SAMPLE, '10.10.0.1')
  const submitRes = await worker.fetch(
    new Request(`${base}/api/ugc/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.10.0.1' },
      body: JSON.stringify({
        kind: 'submit',
        course: '社会医学',
        discipline: '医学与农林',
        materialType: '刷题码',
        title: '红红社会医学复习题汇总 2.0 刷题码',
        summary: '考试宝小程序码，微信扫码刷题',
        pendingImages: [{ objectKey: img1.objectKey, submitToken: img1.submitToken }]
      })
    }),
    env
  )
  assert.equal(submitRes.status, 200)
  const submitted = (await submitRes.json()) as {
    status: string
    reviewMode: string
    submissionId: string
    editToken?: string
    resource: { id: string; fileType: string; contributor: string; images?: Array<{ url: string }> }
  }
  assert.equal(submitted.status, 'published')
  assert.equal(submitted.reviewMode, 'ai-auto')
  assert.equal(submitted.resource.fileType, 'image')
  assert.equal(submitted.resource.contributor, '热心同学')
  assert.equal(submitted.resource.images?.length, 1)
  assert.ok(submitted.editToken && submitted.editToken.length === 32)
  assert.equal(submitted.editToken, await makeEditToken('unit-test-hmac-secret-32bytes-minimum', submitted.submissionId))

  // 2. 篡改 editToken 必须 403
  const badEdit = await worker.fetch(
    new Request(`${base}/api/ugc/edit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.10.0.2' },
      body: JSON.stringify({
        resourceId: submitted.submissionId,
        editToken: '00000000000000000000000000000000',
        contributor: '冒充者'
      })
    }),
    env
  )
  assert.equal(badEdit.status, 403)

  // 3. 投稿本人持 editToken 补署名并追加第 2 张图片
  const img2 = await uploadFile(env, 'notes-2.jpg', JPG_SAMPLE, '10.10.0.1')
  const okEdit = await worker.fetch(
    new Request(`${base}/api/ugc/edit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.10.0.1' },
      body: JSON.stringify({
        resourceId: submitted.submissionId,
        editToken: submitted.editToken,
        contributor: '鸷鸟',
        aliases: ['社医刷题', '社医复习'],
        addImages: [{ objectKey: img2.objectKey, submitToken: img2.submitToken }]
      })
    }),
    env
  )
  assert.equal(okEdit.status, 200)
  const edited = (await okEdit.json()) as {
    ok: boolean
    resource: { contributor: string; aliases: string[]; images: Array<{ url: string }> }
  }
  assert.equal(edited.resource.contributor, '鸷鸟')
  assert.deepEqual(edited.resource.aliases, ['社医刷题', '社医复习'])
  assert.equal(edited.resource.images.length, 2)

  // 4. 编辑注入违规广告词必须 400 拦截
  const spamEdit = await worker.fetch(
    new Request(`${base}/api/ugc/edit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.10.0.1' },
      body: JSON.stringify({
        resourceId: submitted.submissionId,
        editToken: submitted.editToken,
        summary: '兼职日结刷单扫码领红包'
      })
    }),
    env
  )
  assert.equal(spamEdit.status, 400)

  // 5. 管理员可代改历史老记录署名并挂刷题码
  const img3 = await uploadFile(env, 'legacy-qr.webp', WEBP_SAMPLE, '10.10.0.9')
  const adminEdit = await worker.fetch(
    new Request(`${base}/api/ugc/edit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer admin-secret-key',
        'CF-Connecting-IP': '10.10.0.9'
      },
      body: JSON.stringify({
        resourceId: 'ugc-20261223-legacy',
        contributor: '鸷鸟',
        addImages: [{ objectKey: img3.objectKey, submitToken: img3.submitToken }]
      })
    }),
    env
  )
  assert.equal(adminEdit.status, 200)
  const adminJson = (await adminEdit.json()) as { resource: { contributor: string; images: Array<{ url: string }> } }
  assert.equal(adminJson.resource.contributor, '鸷鸟')
  assert.equal(adminJson.resource.images.length, 1)
  assert.ok(store.has('ugc-catalog.json'))
})

test('视觉 AI 拦截违规图片并清理 pending 临时文件', async () => {
  const base = 'https://ugc.luoyangcampus.cn'
  const { env, store } = createMockEnv({
    visionDecision: '{"decision":"reject","confidence":0.98,"reason":"个人微商商业引流二维码"}'
  })
  const img = await uploadFile(env, 'ad.png', PNG_SAMPLE, '10.11.0.1')
  assert.equal(store.has(img.objectKey), true)

  const submitRes = await worker.fetch(
    new Request(`${base}/api/ugc/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.11.0.1' },
      body: JSON.stringify({
        kind: 'submit',
        course: '社会医学',
        discipline: '医学与农林',
        materialType: '刷题码',
        title: '社会医学刷题码',
        pendingImages: [{ objectKey: img.objectKey, submitToken: img.submitToken }]
      })
    }),
    env
  )
  assert.equal(submitRes.status, 400)
  assert.equal(store.has(img.objectKey), false)
})

test('批量多文档复用刷题码图片 + 下架时保留同批其他文档仍在引用的图片', async () => {
  const base = 'https://ugc.luoyangcampus.cn'
  const { env, store } = createMockEnv()

  const doc1 = await uploadFile(env, 'ch1.pdf', PDF_SAMPLE, '10.12.0.1', 'HAUST-VIP')
  const imgShared = await uploadFile(env, 'qr.png', PNG_SAMPLE, '10.12.0.1', 'HAUST-VIP')
  const r1Res = await worker.fetch(
    new Request(`${base}/api/ugc/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.12.0.1' },
      body: JSON.stringify({
        kind: 'submit',
        course: '社会医学',
        discipline: '医学与农林',
        materialType: '期末复习',
        title: '社会医学 第一章',
        trustCode: 'HAUST-VIP',
        pendingObjectKey: doc1.objectKey,
        submitToken: doc1.submitToken,
        pendingImages: [{ objectKey: imgShared.objectKey, submitToken: imgShared.submitToken }]
      })
    }),
    env
  )
  assert.equal(r1Res.status, 200)
  const r1 = (await r1Res.json()) as { submissionId: string; resource: { images: Array<{ url: string; sizeBytes?: number }> } }
  assert.equal(r1.resource.images.length, 1)

  const doc2 = await uploadFile(env, 'ch2.pdf', PDF_SAMPLE, '10.12.0.1', 'HAUST-VIP')
  const r2Res = await worker.fetch(
    new Request(`${base}/api/ugc/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.12.0.1' },
      body: JSON.stringify({
        kind: 'submit',
        course: '社会医学',
        discipline: '医学与农林',
        materialType: '期末复习',
        title: '社会医学 第二章',
        trustCode: 'HAUST-VIP',
        pendingObjectKey: doc2.objectKey,
        submitToken: doc2.submitToken,
        existingImages: r1.resource.images
      })
    }),
    env
  )
  assert.equal(r2Res.status, 200)
  const r2 = (await r2Res.json()) as { resource: { images: Array<{ url: string }> } }
  assert.equal(r2.resource.images[0].url, r1.resource.images[0].url)

  // 下架第 1 份文档时，第 2 份文档仍在引用共享刷题码图片，不能删除共享图片对象
  const sharedKey = r1.resource.images[0].url.replace('https://files.luoyangcampus.cn/', '')
  assert.equal(store.has(sharedKey), true)
  const tdRes = await worker.fetch(
    new Request(`${base}/api/ugc/admin/takedown`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-secret-key' },
      body: JSON.stringify({ resourceId: r1.submissionId, reason: '测试下架' })
    }),
    env
  )
  assert.equal(tdRes.status, 200)
  assert.equal(store.has(sharedKey), true)
})

test('Worker 接口加固：拦截篡改 submitToken、超大 Content-Length、空抽样文本自动上架及伪造举报 ID', async () => {
  const { env, store } = createMockEnv()
  const base = 'https://ugc.luoyangcampus.cn'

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
      body: PDF_SAMPLE
    }),
    env
  )
  assert.equal(tooBigRes.status, 413)

  const okUpload = await worker.fetch(
    new Request(presign.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/pdf' },
      body: PDF_SAMPLE
    }),
    env
  )
  assert.equal(okUpload.status, 200)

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

  const r1 = await reportFrom('ugc-20261221-norm01', '10.1.0.1')
  const r2 = await reportFrom('ugc-20261221-norm01', '10.1.0.2')
  assert.equal(r1.quarantined, false)
  assert.equal(r2.quarantined, false)
  await reportFrom('ugc-20261221-norm01', '10.1.0.3')
  const r4 = await reportFrom('ugc-20261221-norm01', '10.1.0.4')
  assert.equal(r4.reportCount, 4)
  assert.equal(r4.quarantined, true)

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

test('createR2PresignedPutUrl 生成标准 AWS4-HMAC-SHA256 R2 直传预签名 URL', async () => {
  const fixedNow = new Date('2026-12-22T15:00:00.000Z')
  const urlStr = await createR2PresignedPutUrl({
    accountId: '71fef378596b02e47818d895a4864ebf',
    bucket: 'haust',
    objectKey: 'pending/files/2026-12-22/abc12345.pdf',
    accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
    secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
    expiresSeconds: 600,
    now: fixedNow
  })
  const u = new URL(urlStr)
  assert.equal(u.hostname, '71fef378596b02e47818d895a4864ebf.r2.cloudflarestorage.com')
  assert.equal(u.pathname, '/haust/pending/files/2026-12-22/abc12345.pdf')
  assert.equal(u.searchParams.get('X-Amz-Algorithm'), 'AWS4-HMAC-SHA256')
  assert.equal(u.searchParams.get('X-Amz-Date'), '20261222T150000Z')
  assert.equal(u.searchParams.get('X-Amz-Expires'), '600')
  assert.equal(u.searchParams.get('X-Amz-SignedHeaders'), 'host')
  assert.equal(u.searchParams.get('X-Amz-Credential'), 'AKIAIOSFODNN7EXAMPLE/20261222/auto/s3/aws4_request')
  assert.match(u.searchParams.get('X-Amz-Signature') || '', /^[0-9a-f]{64}$/)
})

test('/api/ugc/presign 在配置 R2 S3 凭证时返回 r2-direct 直传模式与 submitToken', async () => {
  const req = new Request('https://ugc.luoyangcampus.cn/api/ugc/presign', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '1.2.3.4' },
    body: JSON.stringify({ fileName: 'notes.pdf', fileSizeBytes: 1024 * 1024 })
  })
  const res = await worker.fetch(req, {
    UGC_SIGNING_SECRET: 'test-signing-secret',
    R2_ACCOUNT_ID: '71fef378596b02e47818d895a4864ebf',
    R2_BUCKET_NAME: 'haust',
    R2_ACCESS_KEY_ID: 'AKIAIOSFODNN7EXAMPLE',
    R2_SECRET_ACCESS_KEY: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY'
  } as any)
  assert.equal(res.status, 200)
  const data = (await res.json()) as {
    uploadMode: string
    uploadUrl: string
    objectKey: string
    submitToken: string
  }
  assert.equal(data.uploadMode, 'r2-direct')
  assert.ok(data.submitToken && data.submitToken.length > 10)
  assert.match(data.uploadUrl, /^https:\/\/71fef378596b02e47818d895a4864ebf\.r2\.cloudflarestorage\.com\/haust\/pending\/files\//)
  assert.match(data.objectKey, /^pending\/files\/.*\.pdf$/)
})

test('R2 直传路径在 /api/ugc/submit 拦截伪装魔数文件并清理，合法文件流式上架', async () => {
  const base = 'https://ugc.luoyangcampus.cn'
  const { env, store } = createMockEnv()
  const directEnv = {
    ...(env as Record<string, unknown>),
    R2_ACCOUNT_ID: '71fef378596b02e47818d895a4864ebf',
    R2_BUCKET_NAME: 'haust',
    R2_ACCESS_KEY_ID: 'AKIAIOSFODNN7EXAMPLE',
    R2_SECRET_ACCESS_KEY: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY'
  } as unknown as Parameters<typeof worker.fetch>[1]

  const presignRes = await worker.fetch(
    new Request(`${base}/api/ugc/presign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.20.0.1' },
      body: JSON.stringify({ fileName: 'fake.pdf', fileSizeBytes: 64, trustCode: 'HAUST-VIP' })
    }),
    directEnv
  )
  assert.equal(presignRes.status, 200)
  const fakePresign = (await presignRes.json()) as { uploadMode: string; objectKey: string; submitToken: string }
  assert.equal(fakePresign.uploadMode, 'r2-direct')

  // 模拟绕过 /api/ugc/upload 直接 PUT 伪装成 PDF 的 HTML 到 R2
  store.set(fakePresign.objectKey, {
    data: new TextEncoder().encode('<html>not-a-pdf</html>'),
    etag: 'direct-fake-1'
  })
  const badRes = await worker.fetch(
    new Request(`${base}/api/ugc/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.20.0.1' },
      body: JSON.stringify({
        course: '高等数学',
        discipline: '高等数学与理化',
        title: '伪装 PDF 测试',
        trustCode: 'HAUST-VIP',
        pendingObjectKey: fakePresign.objectKey,
        submitToken: fakePresign.submitToken
      })
    }),
    directEnv
  )
  assert.equal(badRes.status, 400)
  assert.equal(store.has(fakePresign.objectKey), false)

  // 合法 PDF 直传后应流式上架成功
  const okPresignRes = await worker.fetch(
    new Request(`${base}/api/ugc/presign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.20.0.1' },
      body: JSON.stringify({ fileName: 'real.pdf', fileSizeBytes: PDF_SAMPLE.byteLength, trustCode: 'HAUST-VIP' })
    }),
    directEnv
  )
  const okPresign = (await okPresignRes.json()) as { objectKey: string; submitToken: string }
  store.set(okPresign.objectKey, { data: PDF_SAMPLE, etag: 'direct-real-1' })

  const okRes = await worker.fetch(
    new Request(`${base}/api/ugc/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.20.0.1' },
      body: JSON.stringify({
        course: '高等数学',
        discipline: '高等数学与理化',
        title: '高数直传流式上架测试',
        trustCode: 'HAUST-VIP',
        pendingObjectKey: okPresign.objectKey,
        submitToken: okPresign.submitToken
      })
    }),
    directEnv
  )
  assert.equal(okRes.status, 200)
  const okData = (await okRes.json()) as { status: string; resource: { fileSizeBytes: number; r2Url: string } }
  assert.equal(okData.status, 'published')
  assert.equal(okData.resource.fileSizeBytes, PDF_SAMPLE.byteLength)
  assert.equal(store.has(okPresign.objectKey), false)
  const finalKey = okData.resource.r2Url.replace('https://files.luoyangcampus.cn/', '')
  assert.equal(store.has(finalKey), true)
})
