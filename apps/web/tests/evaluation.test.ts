import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  DEFAULT_EVALUATION_RULES,
  generateCompliantScores,
  generateDefaultComments,
  parseEvaluationRuleText,
  parseScoreInput,
  validateEvaluationDraft
} from '../src/lib/evaluation.ts'
import {
  EVALUATION_ANSWER_URL,
  EVALUATION_LIST_URL,
  EVALUATION_SAVE_URL,
  assertEvaluationUrl,
  fetchEvaluationForm,
  parseEvaluationAnswerHtml,
  parseEvaluationListHtml,
  parseEvaluationSaveHtml,
  resetEvaluationMemoryState,
  resolveEvaluationActionUrl,
  submitEvaluationForm,
  type EvaluationTransport
} from '../src/android/lib/eams-evaluation.ts'
import type { EvaluationRow } from '../src/types/evaluation.ts'

function makeSampleRows(count: number): EvaluationRow[] {
  return Array.from({ length: count }, (_, idx) => {
    const tid = String(1000 + idx)
    const lid = String(2000 + Math.floor(idx / 2))
    return {
      index: idx + 1,
      courseNo: `C${String(idx + 1).padStart(3, '0')}`,
      courseName: `示例课程${idx + 1}`,
      category: idx % 2 === 0 ? '理论课' : '实验课',
      teacherName: `教师${idx + 1}`,
      scoreField: `score_${tid}_${lid}`,
      contentField: `content_${tid}_${lid}`,
      teacherId: tid,
      lessonId: lid,
      initialScore: '',
      initialComment: '',
      maxCommentLength: 200
    }
  })
}

const sampleListHtml = `
  <div>2026-2027学年第1学期</div>
  <table id="grid6155337891" class="gridtable">
    <thead class="gridhead"><tr><th>序号</th><th>课程序号</th><th>课程名称</th><th>课程类别</th><th>教师</th></tr></thead>
    <tbody id="grid6155337891_data">
      <tr class="griddata-even"><td>1</td><td>A01</td><td>课程甲</td><td>必修</td><td>张老师</td></tr>
      <tr class="griddata-odd"><td>2</td><td>A02</td><td>课程乙</td><td>实验</td><td>李老师,王老师</td></tr>
    </tbody>
  </table>
  <div id="evalBtn"><input type="button" id="answerBtn" value="终结性评教" onclick="answer()"></div>
`

function buildSampleAnswerHtml(count = 18): string {
  const rowsHtml = Array.from({ length: count }, (_, idx) => {
    const tid = 500 + idx
    const lid = 900 + Math.floor(idx / 2)
    return `<tr class="${idx % 2 === 0 ? 'griddata-even' : 'griddata-odd'}">
      <td>${idx + 1}</td>
      <td>T${idx + 1}</td>
      <td>示例课程${idx + 1}</td>
      <td>理论课</td>
      <td>教师${idx + 1}</td>
      <td><input type="text" name="score_${tid}_${lid}" value="" oninput="value=value.replace(/[^\\d.]/g,'')"></td>
      <td><input type="text" name="content_${tid}_${lid}" maxlength="200" value=""></td>
    </tr>`
  }).join('')
  return `
    <div>满分为100分，打分区间60-100，要求：分差不能小于0.2；90分以上人数占比上限40%。</div>
    <form id="finalEvaluateForm" name="finalEvaluateForm" action="/eams/quality/stdFinishEvaluate!saveAnswer.action" method="post">
      <input type="hidden" name="token" value="AbCd123456">
      <table><tbody>${rowsHtml}</tbody></table>
      <input type="button" value="提交" onclick="saveFinalEvaluates()">
    </form>
  `
}

test('rule parser extracts HAUST scoring rules accurately', () => {
  const parsed = parseEvaluationRuleText('满分为100分，打分区间60-100，要求：分差不能小于0.2；90分以上人数占比上限40%。')
  assert.equal(parsed.minScore, 60)
  assert.equal(parsed.maxScore, 100)
  assert.equal(parsed.minGap, 0.2)
  assert.equal(parsed.highThreshold, 90)
  assert.equal(parsed.maxHighRatio, 0.4)
  assert.ok(parsed.rawRuleText?.includes('上限40%'))
})

test('generateCompliantScores satisfies all rules across sizes and presets', () => {
  const sizes = [1, 2, 5, 10, 18, 35, 60]
  const presets = ['high_gradient', 'balanced_gradient', 'gentle_gradient'] as const
  for (const size of sizes) {
    const rows = makeSampleRows(size)
    const comments = generateDefaultComments(rows)
    for (const preset of presets) {
      const scores = generateCompliantScores(rows, preset, DEFAULT_EVALUATION_RULES)
      const check = validateEvaluationDraft(rows, scores, comments, DEFAULT_EVALUATION_RULES)
      assert.equal(check.valid, true, `size=${size} preset=${preset} issues=${check.issues.join('; ')}`)
      assert.equal(check.filledCount, size)
      assert.ok(check.highCount <= Math.floor(size * 0.4 + 1e-9))
      assert.equal(check.gapConflictPairs.length, 0)
    }
  }
})

test('validation handles decimal precision and catches range, gap, quota and comment errors', () => {
  const rows = makeSampleRows(5)
  // Exact 0.2 gap (89.6 vs 89.4) must pass without IEEE-754 float error
  const exactScores = {
    [rows[0].scoreField]: '95',
    [rows[1].scoreField]: '92',
    [rows[2].scoreField]: '89.6',
    [rows[3].scoreField]: '89.4',
    [rows[4].scoreField]: '88'
  }
  assert.equal(validateEvaluationDraft(rows, exactScores, {}).valid, true)

  // Gap 0.1 must fail
  const badGap = { ...exactScores, [rows[3].scoreField]: '89.5' }
  const gapCheck = validateEvaluationDraft(rows, badGap, {})
  assert.equal(gapCheck.valid, false)
  assert.equal(gapCheck.gapConflictPairs.length, 1)

  // 3 of 5 >= 90 exceeds 40% quota (max 2)
  const overQuota = { ...exactScores, [rows[2].scoreField]: '90' }
  assert.equal(validateEvaluationDraft(rows, overQuota, {}).overHighQuota, true)

  // Out of range & comment length
  const outRange = { ...exactScores, [rows[4].scoreField]: '59.9' }
  assert.equal(validateEvaluationDraft(rows, outRange, {}).outOfRangeFields.length, 1)
  assert.equal(parseScoreInput('95.5'), 95.5)
  assert.equal(parseScoreInput('abc'), null)
  assert.equal(validateEvaluationDraft(rows, exactScores, { [rows[0].contentField]: '好'.repeat(201) }).tooLongCommentFields.length, 1)
})

test('EAMS evaluation HTML parsers match HAUST live stdFinishEvaluate structure', () => {
  const list = parseEvaluationListHtml(sampleListHtml)
  assert.equal(list.term, '2026-2027学年第1学期')
  assert.equal(list.rowCount, 2)
  assert.equal(list.hasAnswerButton, true)
  assert.equal(list.alreadyDone, false)

  const form = parseEvaluationAnswerHtml(buildSampleAnswerHtml(18))
  assert.equal(form.status, 'ok')
  assert.equal(form.token, 'AbCd123456')
  assert.equal(form.rows.length, 18)
  assert.equal(form.actionPath, '/eams/quality/stdFinishEvaluate!saveAnswer.action')
  assert.equal(form.rows[0].scoreField, 'score_500_900')
  assert.equal(form.rows[1].scoreField, 'score_501_900')
  assert.equal(form.rows[1].contentField, 'content_501_900')
  assert.equal(form.rows[0].maxCommentLength, 200)

  assert.equal(parseEvaluationSaveHtml('<p>提交成功，感谢参与评教</p>').ok, true)
  assert.equal(parseEvaluationSaveHtml('<p>提交失败：分差不能小于0.2</p>').status, 'rejected')
  assert.equal(parseEvaluationSaveHtml('<p>请不要过快点击</p>').status, 'rate_limited')
  assert.equal(parseEvaluationSaveHtml('<input type="password">').status, 'auth_required')

  assert.equal(resolveEvaluationActionUrl('/eams/quality/stdFinishEvaluate!saveAnswer.action'), EVALUATION_SAVE_URL)
  assert.throws(() => assertEvaluationUrl('https://example.org/eams/quality/stdFinishEvaluate.action'))
  assert.throws(() => resolveEvaluationActionUrl('https://evil.example/steal'))
})

test('fetchEvaluationForm and submitEvaluationForm handle 200, 302 PRG, validation block, and session switch', async () => {
  resetEvaluationMemoryState()
  const calls: Array<{ url: string; method: string; body?: string; referer?: string }> = []
  let mode: 'ok' | 'redirect_ok' | 'reject' = 'ok'
  const transport: EvaluationTransport = {
    checkSession() {},
    async request(url, method, body, opts) {
      calls.push({ url, method, body, referer: opts?.referer })
      if (url === EVALUATION_LIST_URL) {
        return { status: 200, body: mode === 'redirect_ok' ? '<p>已完成本学期评教</p>' : sampleListHtml }
      }
      if (url === EVALUATION_ANSWER_URL) {
        return { status: 200, body: buildSampleAnswerHtml(5) }
      }
      if (method === 'POST' && url === EVALUATION_SAVE_URL) {
        if (mode === 'reject') return { status: 200, body: '<div>90分以上人数占比超过上限</div>' }
        if (mode === 'redirect_ok') {
          return { status: 302, body: '', headers: { Location: '/eams/quality/stdFinishEvaluate.action' } }
        }
        return { status: 200, body: '<script>alert("提交成功")</script>' }
      }
      return { status: 404, body: '' }
    }
  }

  const form = await fetchEvaluationForm(transport)
  assert.equal(form.status, 'ok')
  assert.equal(form.rows.length, 5)
  assert.equal(calls.find((c) => c.url === EVALUATION_ANSWER_URL)?.referer, EVALUATION_LIST_URL)

  // Invalid draft blocked locally without sending POST
  const preCount = calls.filter((c) => c.method === 'POST').length
  const badRes = await submitEvaluationForm(transport, {
    token: form.token,
    actionPath: form.actionPath,
    entries: form.rows.map((r) => ({ scoreField: r.scoreField, contentField: r.contentField, score: '95', comment: '' }))
  })
  assert.equal(badRes.status, 'rejected')
  assert.equal(calls.filter((c) => c.method === 'POST').length, preCount)

  // Valid draft submits with token & Referer
  const goodScores = generateCompliantScores(form.rows, 'high_gradient', form.rules)
  const payload = {
    token: form.token,
    actionPath: form.actionPath,
    entries: form.rows.map((r) => ({ scoreField: r.scoreField, contentField: r.contentField, score: goodScores[r.scoreField], comment: '讲解清晰' }))
  }
  const okRes = await submitEvaluationForm(transport, payload)
  assert.equal(okRes.ok, true)
  const postCall = calls.find((c) => c.method === 'POST')!
  assert.equal(postCall.referer, EVALUATION_ANSWER_URL)
  assert.ok(postCall.body?.includes('token=AbCd123456'))
  assert.ok(postCall.body?.includes(form.rows[0].scoreField + '='))

  // 302 PRG redirect confirms completion on landed list page
  mode = 'redirect_ok'
  assert.equal((await submitEvaluationForm(transport, payload)).ok, true)

  // Rejection preserves EAMS message
  mode = 'reject'
  const rej = await submitEvaluationForm(transport, payload)
  assert.equal(rej.status, 'rejected')
  assert.ok(rej.message.includes('90分以上'))

  // Session switch aborts in-flight fetch
  const pending = Promise.withResolvers<{ status: number; body: string }>()
  const started = Promise.withResolvers<void>()
  const slowTransport: EvaluationTransport = {
    checkSession() {},
    request() { started.resolve(); return pending.promise }
  }
  const inflight = fetchEvaluationForm(slowTransport)
  await started.promise
  resetEvaluationMemoryState()
  assert.equal((await inflight).status, 'auth_required')
  pending.resolve({ status: 200, body: sampleListHtml })
})

test('evaluation domain and transport modules contain no persistence or dynamic script execution', () => {
  for (const path of ['../src/lib/evaluation.ts', '../src/android/lib/eams-evaluation.ts']) {
    const source = readFileSync(new URL(path, import.meta.url), 'utf8')
    assert.doesNotMatch(source, /\b(?:localStorage|sessionStorage|indexedDB|SQLite|eval)\b|\bnew\s+Function\b/)
  }
})
