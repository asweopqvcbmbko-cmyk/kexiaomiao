import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { pathToFileURL } from 'node:url'
import { mkdtempSync, rmSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createChatReader, endpoint, presets, redactAI } from '../src/lib/ai.ts'
import { readAIProfiles, writeAIProfiles } from '../src/lib/ai-profiles.ts'
import { readGradeDraft, saveGradeDraft, clearGradeDraft } from '../src/lib/grade-draft.ts'
import registerAI from '../../desktop/src/lib/ai.js'

test('AI presets and custom URLs exclude school, payment, local and credential-bearing endpoints', () => {
  assert.equal(presets.length, 10)
  for (const [, url] of presets) assert.equal(endpoint(endpoint(url)), endpoint(url))
  for (const url of ['http://example.com', 'https://localhost', 'https://127.0.0.1',
    'https://cas.haust.edu.cn', 'https://HAUST.EDU.CN.', 'https://passport2.chaoxing.com',
    'https://api.17wanxiao.com', 'https://sso.example.net', 'https://user@example.com',
    'https://example.com/v1?key=sample', 'https://example.com/#test']) assert.throws(() => endpoint(url))
  assert.equal(endpoint('https://example.com/v1/'), 'https://example.com/v1/chat/completions')
})

test('redaction strips contact, identity, credentials and complete course URLs', () => {
  const input = '示例同学 202612345678 13800000000 a@sample.org https://example.org/?stuenc=private\nAuthorization: Bearer test\nsk-example\n正常问题'
  const safe = redactAI(input, '示例同学')
  assert.doesNotMatch(safe, /示例|2026|138|sample|private|test|sk-/)
  assert.match(safe, /正常问题/)
})

test('SSE parser preserves split lines and separates provider reasoning from answers', () => {
  let answer = '', thought = ''
  const reader = createChatReader((a, t) => { answer += a; thought += t })
  for (const c of ': ping\r\ndata: {"choices":[{"delta":{"reasoning_content":"步骤"}}]}\r\n\r\ndata: {"choices":[{"delta":{"content":"你好"}}]}\n\ndata: [DONE]') reader.push(c)
  reader.finish()
  assert.equal(answer, '你好')
  assert.equal(thought, '步骤')
  assert.throws(() => createChatReader(() => {}).finish())
  assert.throws(() => createChatReader(() => {}).push('data: {"error":{}}\n'))
})

test('desktop bridge binds destination, refuses redirects, aborts and never stores messages', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'campus-test-'))
  const page = join(dir, 'index.html')
  const handlers = new Map()
  const sender = Object.assign(new EventEmitter(), { mainFrame: {}, getURL: () => pathToFileURL(page).href })
  const event = { sender, senderFrame: sender.mainFrame }
  const vault = new Map()
  const original = globalThis.fetch
  const pending = Promise.withResolvers<void>()
  let requests = 0
  try {
    registerAI(() => ({ webContents: sender }), page, {
      app: { getPath: () => dir },
      ipcMain: { handle: (name, fn) => handlers.set(name, fn) },
      safeStorage: {
        isEncryptionAvailable: () => true, getSelectedStorageBackend: () => 'mock',
        encryptString: data => { vault.set('opaque', data); return Buffer.from('opaque') },
        decryptString: data => vault.get(data.toString())
      }
    })
    const cfg = { id: 'test', url: 'https://example.org/v1' }
    const call = (method, input) => handlers.get('ai:' + method)(event, input)
    globalThis.fetch = async (_, init) => {
      requests++
      assert.equal(init.redirect, 'error')
      assert.equal(init.body, 'test-body')
      pending.resolve()
      return new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new Error())))
    }
    await call('save', { ...cfg, key: crypto.randomUUID() })
    await assert.rejects(call('start', { ...cfg, url: 'https://other.example.org', body: 'test-body' }))
    assert.equal(requests, 0)
    const task = call('start', { ...cfg, body: 'test-body' })
    await pending.promise
    await call('stop', cfg)
    await assert.rejects(task)
    assert.equal(requests, 1)
    assert.equal(readFileSync(join(dir, 'ai-test.enc'), 'utf8'), 'opaque')
    await call('remove', cfg)
    assert.deepEqual(readdirSync(dir), [])
  } finally {
    globalThis.fetch = original
    rmSync(dir, { recursive: true, force: true })
  }
})

function withLocalStorage(run: (storage: Map<string, string>) => void) {
  const storage = new Map()
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    setItem: (k, v) => storage.set(k, v), getItem: k => storage.get(k), removeItem: k => storage.delete(k)
  } })
  try {
    run(storage)
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  }
}

test('AI profiles restore the last selection locally without credentials or conversations', () => {
  withLocalStorage(storage => {
    const first = { id: 'a', name: 'A', model: 'first', url: endpoint('https://example.org/v1') }
    const second = { ...first, id: 'b', model: 'second' }
    const form = { ...second, key: 'private', messages: ['private'], draft: 'private' }
    writeAIProfiles([form, first])
    assert.deepEqual(readAIProfiles(), [second, first])
    assert.doesNotMatch([...storage.values()].join(''), /private/)
    writeAIProfiles([first, second])
    assert.equal(readAIProfiles()[0].id, 'a')
    writeAIProfiles([])
    assert.equal(storage.size, 0)
  })
})

test('grade drafts are term scoped and removed with previous identity', () => {
  withLocalStorage(storage => {
    storage.set('hekehui:gpa:courses:v1', JSON.stringify([{ id: 'old', name: '课程', credits: 2, score: 88 }]))
    const migrated = readGradeDraft('A')!
    assert.equal(migrated.rows[0].id, 'fc-manual-old')
    assert.equal(migrated.rows[0].enabled, false)
    assert.equal(migrated.rows[0].scoreText, '88')
    saveGradeDraft('A', migrated.rows, '3.80')
    assert.equal(storage.has('hekehui:gpa:courses:v1'), false)
    assert.equal(readGradeDraft('A')?.legacy, false)
    assert.equal(readGradeDraft('A')?.target, '3.80')
    assert.equal(readGradeDraft('B'), null)
    clearGradeDraft()
    assert.equal(readGradeDraft('A'), null)
  })
})
