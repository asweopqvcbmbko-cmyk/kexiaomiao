import test from 'node:test'
import assert from 'node:assert/strict'
import worker, {
  checkHardBlockRules,
  isTrustedCode,
  parseAiModerationJson,
  validateMagicBytes
} from '../../../workers/hekehui-ugc-worker/src/index.ts'
import { createR2PresignedPutUrl } from '../../../workers/hekehui-ugc-worker/src/r2-presign.ts'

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

test('GET / 与 GET /upload 返回电脑端网页资料投稿页面', async () => {
  const res = await worker.fetch(new Request('https://ugc.luoyangcampus.cn/'), {} as any)
  assert.equal(res.status, 200)
  assert.match(res.headers.get('Content-Type') || '', /text\/html/i)
  const html = await res.text()
  assert.match(html, /河科汇 · 电脑端复习资料投稿/)
  assert.match(html, /\/api\/ugc\/presign/)

  const res2 = await worker.fetch(new Request('https://ugc.luoyangcampus.cn/upload'), {} as any)
  assert.equal(res2.status, 200)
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

test('/api/ugc/presign 在配置 R2 S3 凭证时返回 r2-direct 直传模式', async () => {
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
  const data = (await res.json()) as { uploadMode: string; uploadUrl: string; objectKey: string }
  assert.equal(data.uploadMode, 'r2-direct')
  assert.match(data.uploadUrl, /^https:\/\/71fef378596b02e47818d895a4864ebf\.r2\.cloudflarestorage\.com\/haust\/pending\/files\//)
  assert.match(data.objectKey, /^pending\/files\/.*\.pdf$/)
})
