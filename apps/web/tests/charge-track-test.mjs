import assert from 'node:assert/strict'
import {
  ALLOWED_CHARGE_EVENTS,
  TRACK_QUEUE_KEY,
  VISITOR_ID_KEY,
  createChargeTracker,
  getOrCreateVisitorId
} from '../src/android/lib/charge-track.ts'
import { ChargeApiError, createChargeBackend } from '../src/android/lib/charge-backend.ts'

function makeMemoryStorage() {
  const map = new Map()
  return {
    getItem(k) {
      return map.has(k) ? map.get(k) : null
    },
    setItem(k, v) {
      map.set(k, String(v))
    },
    removeItem(k) {
      map.delete(k)
    },
    dump() {
      return Object.fromEntries(map.entries())
    }
  }
}

function makeDeviceStore(saved) {
  let value = saved || null
  return {
    async load() {
      return value
    },
    async save(v) {
      value = v
    },
    async clear() {
      value = null
    }
  }
}

async function testVisitorIdStability() {
  const storage = makeMemoryStorage()
  const first = getOrCreateVisitorId(storage)
  assert.match(first, /^kxm-[0-9a-f]{24}$/)
  assert.equal(getOrCreateVisitorId(storage), first, 'visitor id must persist stably')
  assert.equal(storage.getItem(VISITOR_ID_KEY), first)
}

async function testWhitelistAndPiiStripping() {
  const storage = makeMemoryStorage()
  const sent = []
  const tracker = createChargeTracker({
    storage,
    device: 'android',
    source: 'kexiaomiao-android',
    flushIntervalMs: 60_000,
    now: () => 1763000000000,
    send: async (payload) => {
      sent.push(payload)
      return { ok: true, accepted: payload.events.length }
    }
  })

  // 非白名单事件静默丢弃
  assert.equal(tracker.track('evil_event'), false)
  assert.equal(tracker.pendingCount(), 0)
  assert.ok(ALLOWED_CHARGE_EVENTS.has('station_view'))

  // 白名单事件必须剔除 GPS / 学号 / 令牌等敏感键
  assert.equal(
    tracker.track('station_view', {
      page: 'app/station',
      campus: 'kaiyuan',
      provider: 'zzsx',
      stationId: 'SGR00000322',
      props: {
        tab: 'devices',
        lat: 34.5969,
        lng: 112.4208,
        studentId: '20230001',
        username: 'alice',
        password: 'secret',
        cookie: 'JSESSIONID=1',
        token: 'cc_dev_secret'
      }
    }),
    true
  )
  assert.equal(tracker.pendingCount(), 1)
  await tracker.flush()
  assert.equal(tracker.pendingCount(), 0)
  assert.equal(sent.length, 1)
  assert.equal(sent[0].device, 'android')
  assert.equal(sent[0].source, 'kexiaomiao-android')
  assert.equal(sent[0].events.length, 1)
  assert.deepEqual(sent[0].events[0].props, { tab: 'devices' })
  tracker.dispose()
}

async function testQueueCapPersistenceAndVisibilityFlush() {
  const storage = makeMemoryStorage()
  const listeners = new Map()
  const fakeDoc = {
    visibilityState: 'visible',
    addEventListener(type, fn) {
      listeners.set(type, fn)
    },
    removeEventListener(type) {
      listeners.delete(type)
    }
  }

  // 先模拟离线写入 95 条，队列上限必须截断在 80 条并持久化
  const offline = createChargeTracker({
    storage,
    flushIntervalMs: 60_000,
    doc: fakeDoc,
    send: async () => {
      throw new Error('offline')
    }
  })
  for (let i = 0; i < 95; i++) {
    offline.track('page_view', { page: `app/p-${i}` })
  }
  await new Promise((r) => setImmediate(r))
  assert.equal(offline.pendingCount(), 80, 'queue must be capped at 80 events')
  const storedRaw = JSON.parse(storage.getItem(TRACK_QUEUE_KEY))
  assert.equal(storedRaw.length, 80)
  assert.equal(storedRaw[0].page, 'app/p-15')
  assert.equal(storedRaw[79].page, 'app/p-94')
  offline.dispose()

  // 重启后恢复队列，切后台触发一次 20 条批次上报
  const batches = []
  const online = createChargeTracker({
    storage,
    flushIntervalMs: 60_000,
    doc: fakeDoc,
    send: async (payload) => {
      batches.push(payload.events.length)
      return { ok: true }
    }
  })
  assert.equal(online.pendingCount(), 80)
  online.start()
  await new Promise((r) => setImmediate(r))
  assert.equal(batches[0], 20)
  assert.equal(online.pendingCount(), 60)

  fakeDoc.visibilityState = 'hidden'
  listeners.get('visibilitychange')?.()
  await new Promise((r) => setImmediate(r))
  assert.equal(batches.length, 2)
  assert.equal(online.pendingCount(), 40)
  online.dispose()
}

async function testGracefulDisableOn404AndRevoked() {
  for (const err of [
    new ChargeApiError('not found', 404, ''),
    new ChargeApiError('method not allowed', 405, ''),
    new ChargeApiError('revoked', 401, 'DEVICE_REVOKED')
  ]) {
    const storage = makeMemoryStorage()
    let calls = 0
    const tracker = createChargeTracker({
      storage,
      flushIntervalMs: 60_000,
      send: async () => {
        calls++
        throw err
      }
    })
    tracker.track('page_view', { page: 'app/chargers' })
    await tracker.flush()
    assert.equal(calls, 1)
    assert.equal(tracker.isDisabled(), true)
    assert.equal(tracker.pendingCount(), 0)
    // 停用后不再入队也不再发请求
    assert.equal(tracker.track('page_view', { page: 'app/station' }), false)
    await tracker.flush()
    assert.equal(calls, 1)
    tracker.dispose()
  }
}

async function testBackendSourceHeadersPollAndTrackEvents() {
  const requests = []
  const store = makeDeviceStore({
    token: 'cc_dev_' + 'a'.repeat(43),
    uid: '11111111-1111-4111-8111-111111111111',
    userId: 88
  })
  const backend = createChargeBackend({
    store,
    platform: 'android',
    appVersion: '0.3.4',
    clientSource: 'kexiaomiao-android',
    visitorId: 'kxm-testvisitor0001',
    http: async (req) => {
      requests.push(req)
      if (req.url.includes('/stations')) {
        return {
          status: 200,
          headers: {},
          data: { items: [{ provider: 'zzsx', stationId: 'S1', name: '乾园8' }] }
        }
      }
      if (req.url.includes('/site')) {
        return {
          status: 200,
          headers: {},
          data: { name: '乾园8', provider: 'zzsx', devices: [{ provider: 'zzsx', stationId: 'S1', name: '乾园8', connectors: [] }] }
        }
      }
      if (req.url.endsWith('/events')) {
        return { status: 200, headers: {}, data: { ok: true, accepted: req.body.events.length } }
      }
      throw new Error('unexpected ' + req.url)
    }
  })

  // 1. 用户主动打开列表：带来源头和 X-Visitor，不带 poll=1 / X-Poll
  await backend.fetchStations({ slim: false, poll: false })
  const rUser = requests[0]
  assert.equal(rUser.headers['User-Agent'], 'KeXiaoMiao/0.3.4 (Android)')
  assert.equal(rUser.headers['X-Client-Source'], 'kexiaomiao-android')
  assert.equal(rUser.headers['X-Visitor'], 'kxm-testvisitor0001')
  assert.equal(rUser.headers['X-Poll'], undefined)
  assert.doesNotMatch(rUser.url, /poll=1/)

  // 2. 60s 自动轮询列表：显式带 poll=1 和 X-Poll: 1
  await backend.fetchStations({ slim: false, poll: true })
  const rPoll = requests[1]
  assert.equal(rPoll.headers['X-Poll'], '1')
  assert.match(rPoll.url, /[?&]poll=1\b/)

  // 3. 用户主动打开站点详情 vs 轮询站点详情
  await backend.fetchSiteDetail('乾园8', 'zzsx')
  assert.equal(requests[2].headers['X-Poll'], undefined)
  assert.doesNotMatch(requests[2].url, /poll=1/)
  await backend.fetchSiteDetail('乾园8', 'zzsx', { poll: true })
  assert.equal(requests[3].headers['X-Poll'], '1')
  assert.match(requests[3].url, /[?&]poll=1\b/)

  // 4. POST /api/v1/events 走 cc_dev_ 鉴权并携带来源头
  const res = await backend.trackEvents({
    deviceId: 'kxm-testvisitor0001',
    device: 'android',
    source: 'kexiaomiao-android',
    events: [{ id: 'ev-1', name: 'page_view', at: 1763000000000, page: 'app/chargers' }]
  })
  assert.equal(res.ok, true)
  assert.equal(res.accepted, 1)
  const rEv = requests[4]
  assert.equal(rEv.method, 'POST')
  assert.equal(rEv.url, 'https://charge.qianze.top/api/v1/events')
  assert.equal(rEv.headers.Authorization, 'Bearer ' + 'cc_dev_' + 'a'.repeat(43))
  assert.equal(rEv.headers['X-Client-Source'], 'kexiaomiao-android')
}

await testVisitorIdStability()
await testWhitelistAndPiiStripping()
await testQueueCapPersistenceAndVisibilityFlush()
await testGracefulDisableOn404AndRevoked()
await testBackendSourceHeadersPollAndTrackEvents()

console.log('CHARGE TRACK TESTS PASSED')
