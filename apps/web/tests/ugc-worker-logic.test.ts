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
