import assert from 'node:assert/strict'
import {
  CAP_MINUTES,
  capProgress,
  countByStatus,
  distanceLabel,
  elapsedLabel,
  favKeyOf,
  groupByStation,
  isFull,
  isValidFavKey,
  occupancyLabel,
  pinLabel,
  portKeyOf,
  providerLabel,
  sortRows,
  zoneLabel
} from '../src/android/lib/charge-core.ts'
import {
  createCapacitorChargeHttp,
  createChargeBackend,
  createDeviceStore,
  isUuid4,
  makeDeviceUid
} from '../src/android/lib/charge-backend.ts'
import {
  collect,
  shouldRefreshChargersOnFocus,
  shouldRunChargerPollTimer
} from '../src/android/lib/chargers.ts'

/* ------------------------------------------------------------------ */
/* 1. 纯函数：插口原号、12h 文案、满载、分组、主键                      */
/* ------------------------------------------------------------------ */

function testPureCore() {
  // 插口编号保留原始字符串，区分 1 与 01。
  assert.equal(pinLabel('0'), '0')
  assert.equal(pinLabel('1'), '1')
  assert.equal(pinLabel('01'), '01')
  assert.equal(pinLabel('10'), '10')
  assert.equal(pinLabel('123'), '123')
  assert.equal(pinLabel(null), '—')

  // 12 小时：进度封顶但真实时长照实显示（CONTRACT §4.2）
  assert.equal(CAP_MINUTES, 720)
  assert.equal(capProgress(0), 0)
  assert.equal(capProgress(360), 50)
  assert.equal(capProgress(720), 100)
  assert.equal(capProgress(9999), 100)
  assert.equal(capProgress(null), 0)
  assert.match(elapsedLabel(30), /已充 30 分钟 · 预计最多充 12 小时/)
  assert.match(elapsedLabel(720), /已充 12 小时 · 预计最多充 12 小时/)
  assert.match(elapsedLabel(2682), /已充 44 小时 42 分钟（已超过 12 小时）/)
  assert.doesNotMatch(elapsedLabel(2682), /单次上限|单次安全上限/)
  assert.doesNotMatch(elapsedLabel(60), /剩余/)

  // 满载 = freePorts === 0 且 totalPorts > 0（CONTRACT §4.3）
  assert.equal(isFull({ totalPorts: 10, freePorts: 0 }), true)
  assert.equal(isFull({ totalPorts: 0, freePorts: 0 }), false)
  assert.equal(isFull({ totalPorts: 10, freePorts: 1 }), false)
  assert.equal(occupancyLabel({ totalPorts: 10, freePorts: 0 }), '已满 · 无空闲口')
  assert.equal(occupancyLabel({ totalPorts: 0, freePorts: 0 }), '未接入插口数据')
  assert.equal(occupancyLabel({ totalPorts: 10, freePorts: 9 }), '车位极充裕 · 推荐前往')
  assert.equal(occupancyLabel({ totalPorts: 10, freePorts: 1 }), '90% 紧张占用')
  assert.equal(occupancyLabel({ totalPorts: 10, freePorts: 3 }), '70% 占用')

  // 主键（CONTRACT §4.5）
  assert.equal(favKeyOf('zzsx', '河科大开元校区乾园8', '27'), 'zzsx|河科大开元校区乾园8|27')
  assert.equal(favKeyOf('cdz', '科技大学校区（乾元5757）', null), 'cdz|科技大学校区（乾元5757）|')
  assert.equal(isValidFavKey('zzsx|乾园8|27'), true)
  assert.equal(isValidFavKey('cdz|乾元5757|'), true)
  assert.equal(isValidFavKey('||'), false)
  assert.equal(isValidFavKey('zzsx||'), false)
  assert.equal(isValidFavKey(''), false)
  assert.equal(portKeyOf('zzsx', 'SGR00000322', '0'), 'zzsx|port|SGR00000322|0')
  assert.equal(portKeyOf('zzsx', 'SGR00000322', '0') === 'zzsx|port|SGR00000322|1', false)

  // 运营商中文名以后端 alertProviderDisplay 为准
  assert.equal(providerLabel('zzsx'), '双新电器')
  assert.equal(providerLabel('cdz'), '充电桩平台')
  assert.equal(providerLabel('leyaoyao'), '乐摇摇')
  assert.equal(providerLabel('isfdz'), '大功率快充')
  assert.equal(providerLabel('other'), 'other')
  assert.equal(zoneLabel('north'), '北区')
  assert.equal(zoneLabel('south'), '南区')
  assert.equal(zoneLabel(null), undefined)

  // 距离：null 不允许编造
  assert.equal(distanceLabel(null), '距离未知')
  assert.equal(distanceLabel(65), '65 m')
  assert.equal(distanceLabel(1500), '1.5 km')

  // 状态计数
  const counts = countByStatus([
    { connectorId: '0', status: 'AVAILABLE' },
    { connectorId: '1', status: 'CHARGING' },
    { connectorId: '2', status: 'CHARGING' },
    { connectorId: '3', status: 'OFFLINE' }
  ])
  assert.deepEqual(counts, { AVAILABLE: 1, CHARGING: 2, OFFLINE: 1, FAULT: 0, UNKNOWN: 0 })
}

function testGrouping() {
  const items = [
    {
      provider: 'zzsx', stationId: 'A', name: '乾园8', areaId: '27', zone: 'north',
      totalPorts: 10, freePorts: 0, chargingPorts: 10, distanceMeters: 65,
      lat: 34.601, lng: 112.428, maxElapsedMinutes: 258, online: true,
      connectors: [{ connectorId: '0', status: 'CHARGING', elapsedMinutes: 258 }]
    },
    {
      provider: 'zzsx', stationId: 'B', name: '乾园8', areaId: '27', zone: 'north',
      totalPorts: 10, freePorts: 1, chargingPorts: 9, distanceMeters: 40,
      lat: 34.602, lng: 112.429, maxElapsedMinutes: 313, online: true,
      connectors: [{ connectorId: '01', status: 'AVAILABLE', elapsedMinutes: null }]
    },
    {
      provider: 'zzsx', stationId: 'C', name: '乾园8', areaId: '27', zone: 'north',
      totalPorts: 10, freePorts: 0, chargingPorts: 10, distanceMeters: 90,
      lat: 34.600, lng: 112.427, maxElapsedMinutes: null, online: true,
      connectors: []
    },
    {
      provider: 'isfdz', stationId: 'D', name: '河科大大功率', areaId: '10810',
      totalPorts: 0, freePorts: 0, chargingPorts: 0, distanceMeters: null,
      lat: null, lng: null, maxElapsedMinutes: null, online: false, connectors: []
    }
  ]

  const rows = groupByStation(items)
  const dry = rows.find((row) => row.key === 'zzsx|乾园8|27')
  assert.ok(dry, '乾园8 should group all 3 devices')
  assert.equal(dry.deviceCount, 3)
  assert.equal(dry.totalPorts, 30)
  assert.equal(dry.freePorts, 1)
  assert.equal(dry.chargingPorts, 29)
  // 距离取 min
  assert.equal(dry.distanceMeters, 40)
  // 最长已充取 max，且区分 null 与 0
  assert.equal(dry.maxElapsedMinutes, 313)
  // ≥3 台有坐标 → 中位数
  assert.equal(dry.lat, 34.601)
  assert.equal(dry.lng, 112.428)
  // 插口原号保留，并回填 stationId
  assert.deepEqual(dry.connectors.map((c) => c.connectorId), ['0', '01'])
  assert.deepEqual(dry.connectors.map((c) => c.stationId), ['A', 'B'])
  assert.equal(dry.zoneLabel, '北区')
  assert.equal(dry.full, false)

  const power = rows.find((row) => row.key === 'isfdz|河科大大功率|10810')
  assert.ok(power, 'isfdz with zero ports must still exist')
  assert.equal(power.totalPorts, 0)
  assert.equal(power.full, false, 'totalPorts=0 is not full')
  assert.equal(power.distanceMeters, null)
  assert.equal(power.lat, null)

  // 排序：有空闲在前，再按距离；无距离视为 999999
  const sorted = sortRows(rows, 'distance')
  assert.equal(sorted[0].key, 'zzsx|乾园8|27')
  assert.equal(sorted[sorted.length - 1].key, 'isfdz|河科大大功率|10810')

  const byFree = sortRows(rows, 'free')
  assert.equal(byFree[0].freePorts, 1)

  const byElapsed = sortRows(rows, 'elapsed')
  assert.equal(byElapsed[0].maxElapsedMinutes, 313)

  // 少于 3 个坐标 → 取最近一台
  const twoCoords = groupByStation([
    { provider: 'cdz', stationId: 'X', name: '保障楼后01', areaId: null, totalPorts: 10, freePorts: 5, lat: 34.61, lng: 112.43, distanceMeters: 120, connectors: [] },
    { provider: 'cdz', stationId: 'Y', name: '保障楼后01', areaId: null, totalPorts: 10, freePorts: 5, lat: 34.62, lng: 112.44, distanceMeters: 80, connectors: [] }
  ])
  assert.equal(twoCoords[0].lat, 34.62)
  assert.equal(twoCoords[0].lng, 112.44)
}

/* ------------------------------------------------------------------ */
/* 2. 后端客户端：注册 / 401 续期 / 吊销终态 / 429                      */
/* ------------------------------------------------------------------ */

function memoryStore() {
  let saved = null
  return {
    get value() { return saved },
    async load() { return saved },
    async save(value) { saved = value },
    async clear() { saved = null }
  }
}

function jsonResponse(status, data, headers = {}) {
  return { status, headers, data }
}

function testBackendClient() {
  // UUIDv4 格式与服务端正则一致
  const uid = makeDeviceUid()
  assert.match(uid, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  assert.equal(isUuid4(uid), true)
  assert.equal(isUuid4('not-a-uuid'), false)

  // 首次无令牌 → 注册 → 落库 → 后续直接用令牌
  const calls = []
  const store = memoryStore()
  const backend = createChargeBackend({
    store,
    http: async (req) => {
      calls.push({ url: req.url, method: req.method, auth: req.headers.Authorization })
      if (req.url.endsWith('/devices/register')) {
        assert.equal(req.headers.Authorization, undefined, 'register must not send auth header')
        assert.equal(req.body.platform, 'android')
        return jsonResponse(200, { deviceToken: 'cc_dev_' + 'x'.repeat(43), userId: 199, expiresAt: '2027-06-12T14:39:01+08:00' })
      }
      if (req.url.includes('/stations')) {
        return jsonResponse(200, { ageSec: 12, items: [{ provider: 'zzsx', stationId: 'A', name: '乾园8' }], total: 1 })
      }
      throw new Error('unexpected ' + req.url)
    }
  })

  return (async () => {
    const list = await backend.fetchStations({})
    assert.equal(list.items.length, 1)
    assert.equal(list.ageSec, 12)
    assert.equal(calls.filter((c) => c.url.endsWith('/devices/register')).length, 1)
    assert.equal(calls.filter((c) => c.url.includes('/stations')).length, 1)
    assert.equal(calls.find((c) => c.url.includes('/stations')).auth, 'Bearer cc_dev_' + 'x'.repeat(43))
    assert.equal(store.value.token, 'cc_dev_' + 'x'.repeat(43))
    assert.equal(store.value.userId, 199)

    // 第二次请求不再注册
    await backend.fetchStations({ slim: true })
    assert.equal(calls.filter((c) => c.url.endsWith('/devices/register')).length, 1)

    // 401 DEVICE_INVALID → 清令牌、换新 UID 重注册，至多 1 次，然后重试成功
    let stationHits = 0
    const store2 = memoryStore()
    const calls2 = []
    const backend2 = createChargeBackend({
      store: store2,
      http: async (req) => {
        calls2.push(req.url)
        if (req.url.endsWith('/devices/register')) {
          return jsonResponse(200, { deviceToken: 'cc_dev_' + 'y'.repeat(43), userId: 200 })
        }
        stationHits += 1
        if (stationHits === 1) {
          return jsonResponse(401, { code: 'DEVICE_INVALID', error: '设备凭证无效或已过期，请重新注册' })
        }
        return jsonResponse(200, { items: [{ provider: 'zzsx', stationId: 'A', name: '乾园8' }] })
      }
    })
    const retried = await backend2.fetchStations({})
    assert.equal(retried.items.length, 1)
    assert.equal(stationHits, 2)
    assert.equal(calls2.filter((u) => u.endsWith('/devices/register')).length, 2)
    assert.equal(store2.value.token, 'cc_dev_' + 'y'.repeat(43))

    // 401 DEVICE_REVOKED → 终态，不重注册、不再发请求
    const store3 = memoryStore()
    await store3.save({ token: 'cc_dev_' + 'z'.repeat(43), uid: '11111111-1111-4111-8111-111111111111', userId: 201 })
    const calls3 = []
    const backend3 = createChargeBackend({
      store: store3,
      http: async (req) => {
        calls3.push(req.url)
        return jsonResponse(401, { code: 'DEVICE_REVOKED', error: '设备授权已被吊销' })
      }
    })
    await assert.rejects(() => backend3.fetchStations({}), (err) => err.code === 'DEVICE_REVOKED')
    assert.equal(calls3.filter((u) => u.endsWith('/devices/register')).length, 0, 'revoked must never auto-register')
    assert.deepEqual(store3.value, { revoked: true }, 'revocation must persist without any credential')
    const state = await backend3.deviceState()
    assert.equal(state.revoked, true)
    assert.equal(state.activated, false)
    // 后续调用直接失败，不再发请求
    const before = calls3.length
    await assert.rejects(() => backend3.fetchStations({}), (err) => err.code === 'DEVICE_REVOKED')
    assert.equal(calls3.length, before, 'revoked backend must not hit network again')

    // 429 → 读取 Retry-After 并给出冷却
    const store4 = memoryStore()
    await store4.save({ token: 'cc_dev_' + 'q'.repeat(43), uid: '22222222-2222-4222-8222-222222222222', userId: 202 })
    const backend4 = createChargeBackend({
      store: store4,
      http: async () => jsonResponse(429, { code: 'DEVICE_RATE_LIMITED', error: '请求过于频繁，请稍后再试' }, { 'Retry-After': '60' })
    })
    await assert.rejects(
      () => backend4.fetchStations({}),
      (err) => err.status === 429 && err.retryAfterSec === 60 && /请求过于频繁/.test(err.message)
    )
    // 冷却期内直接失败，不再发请求
    const cooldownHits = { count: 0 }
    const backend4b = createChargeBackend({
      store: store4,
      http: async () => {
        cooldownHits.count += 1
        return jsonResponse(429, { code: 'DEVICE_RATE_LIMITED', error: '请求过于频繁，请稍后再试' }, { 'Retry-After': '60' })
      }
    })
    await assert.rejects(() => backend4b.fetchStations({}))
    const hitsAfterFirst = cooldownHits.count
    await assert.rejects(
      () => backend4b.fetchStations({}),
      (err) => err.status === 429 && /秒后再试/.test(err.message)
    )
    assert.equal(cooldownHits.count, hitsAfterFirst, 'cooldown must not hit network')

    // 收藏 / 提醒：body 键名与后端 Go 结构体一致（Key/Provider/AreaID/StationIDs）
    const store5 = memoryStore()
    await store5.save({ token: 'cc_dev_' + 'w'.repeat(43), uid: '33333333-3333-4333-8333-333333333333', userId: 203 })
    let posted = null
    let deleteUrl = ''
    const backend5 = createChargeBackend({
      store: store5,
      http: async (req) => {
        if (req.url.endsWith('/favorites') && req.method === 'POST') {
          posted = req.body
          return jsonResponse(200, { ok: true })
        }
        if (req.url.includes('/favorites') && req.method === 'DELETE') {
          deleteUrl = req.url
          return jsonResponse(200, { ok: true })
        }
        if (req.url.endsWith('/notify/subscriptions') && req.method === 'POST') {
          posted = req.body
          return jsonResponse(200, { item: { id: 1, favKey: req.body.Key, provider: req.body.Provider, name: req.body.Name, kind: req.body.Kind, threshold: 1, status: 'pending' } })
        }
        if (req.url.includes('/notify/subscriptions') && req.method === 'DELETE') {
          deleteUrl = req.url
          return jsonResponse(200, { ok: true })
        }
        if (req.url.endsWith('/notify/pending')) {
          return jsonResponse(200, { items: [{ id: 7, favKey: 'zzsx|乾园8|27', title: '空了', body: '现在有 1 个空闲口' }] })
        }
        if (req.url.endsWith('/notify/pending/ack')) {
          posted = req.body
          return jsonResponse(200, { ok: true })
        }
        throw new Error('unexpected ' + req.url)
      }
    })
    await backend5.addFavorite({ key: 'zzsx|乾园8|27', provider: 'zzsx', name: '乾园8', areaId: '27', stationIds: ['A'] })
    assert.deepEqual(posted, { key: 'zzsx|乾园8|27', provider: 'zzsx', providerName: '', name: '乾园8', areaId: '27', stationIds: ['A'] })
    await backend5.removeFavorite('zzsx|乾园8|27')
    assert.match(deleteUrl, /\/favorites\?key=/)
    assert.match(decodeURIComponent(deleteUrl), /key=zzsx\|乾园8\|27/)

    await backend5.addNotifySub({ key: 'zzsx|乾园8|27', provider: 'zzsx', name: '乾园8', areaId: '27', stationIds: ['A'] })
    assert.deepEqual(posted, {
      Key: 'zzsx|乾园8|27', Provider: 'zzsx', Name: '乾园8', AreaID: '27',
      Kind: 'station', StationID: '', ConnectorID: '', StationIDs: ['A'], Threshold: 1
    })
    const events = await backend5.pollNotifyPending()
    assert.equal(events[0].id, 7)
    await backend5.ackNotifyEvents([7, 0, -1])
    assert.deepEqual(posted, { ids: [7] })
    await backend5.removeNotifySub('zzsx|乾园8|27')
    assert.match(decodeURIComponent(deleteUrl), /notify\/subscriptions\?key=zzsx\|乾园8\|27/)

    // site 详情：中文 name 必须 UTF-8 百分号编码
    let siteUrl = ''
    const store6 = memoryStore()
    await store6.save({ token: 'cc_dev_' + 'e'.repeat(43), uid: '44444444-4444-4444-8444-444444444444', userId: 204 })
    const backend6 = createChargeBackend({
      store: store6,
      http: async (req) => {
        siteUrl = req.url
        return jsonResponse(200, {
          name: '乾园8', provider: 'zzsx', totalPorts: 100, freePorts: 1, generatedAt: '2026-12-14T15:00:00+08:00',
          devices: [{ provider: 'zzsx', stationId: 'A', name: '乾园8', connectors: [{ connectorId: '0', status: 'CHARGING' }] }]
        })
      }
    })
    const site = await backend6.fetchSiteDetail('河科大开元校区乾园8', 'zzsx')
    assert.ok(siteUrl.includes(encodeURIComponent('河科大开元校区乾园8')))
    assert.doesNotMatch(siteUrl, /[一-龥]/, 'URL must not contain raw Chinese')
    assert.equal(site.devices.length, 1)
    assert.equal(site.devices[0].connectors[0].connectorId, '0')
    assert.equal(site.generatedAt, '2026-12-14T15:00:00+08:00')

    // isfdz 空插口：返回空数组而不是崩溃
    const store7 = memoryStore()
    await store7.save({ token: 'cc_dev_' + 'r'.repeat(43), uid: '55555555-5555-4555-8555-555555555555', userId: 205 })
    const backend7 = createChargeBackend({
      store: store7,
      http: async () => jsonResponse(200, {
        name: '河科大大功率', provider: 'isfdz', totalPorts: 0, freePorts: 0,
        devices: [{ provider: 'isfdz', stationId: 'D', name: '河科大大功率', totalPorts: 0, freePorts: 0 }]
      })
    })
    const empty = await backend7.fetchSiteDetail('河科大大功率', 'isfdz')
    assert.deepEqual(empty.devices[0].connectors, [])
  })()
}

async function testConcurrentIdentity() {
  const store = memoryStore()
  const saved = { token: 'old', uid: makeDeviceUid(), userId: 18 }
  await store.save(saved)
  const loading = Promise.withResolvers()
  let loads = 0
  store.load = async () => {
    loads++
    await loading.promise
    return store.value
  }
  let registrations = 0
  const delayed = Promise.withResolvers()
  const backend = createChargeBackend({
    store,
    http: async req => {
      if (req.url.endsWith('/devices/register')) {
        registrations++
        return jsonResponse(200, { deviceToken: 'next', userId: 19 })
      }
      if (req.headers.Authorization === 'Bearer old') {
        if (req.url.endsWith('/favorites')) await delayed.promise
        return jsonResponse(401, { code: 'DEVICE_INVALID' })
      }
      assert.equal(req.headers.Authorization, 'Bearer next')
      return jsonResponse(200, { items: [] })
    }
  })
  const startup = Promise.all([backend.fetchStations(), backend.pollNotifyPending(), backend.deviceState()])
  const late = backend.listFavorites()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(loads, 1)
  assert.equal(registrations, 0, 'all callers must wait for the native store')
  loading.resolve()
  await startup
  assert.equal(registrations, 1, 'simultaneous 401 responses share one replacement')
  delayed.resolve()
  assert.deepEqual(await late, [])
  assert.equal(registrations, 1, 'a late 401 cannot replace the new credential')
  assert.equal(store.value.userId, 19)

  const offline = createChargeBackend({
    store,
    http: async () => jsonResponse(503, { error: '稍后重试' })
  })
  await assert.rejects(offline.revokeDevice(), /稍后重试/)
  assert.equal((await offline.deviceState()).activated, true)
  assert.equal(store.value.userId, 19)

  const revoked = createChargeBackend({
    store,
    http: async () => jsonResponse(403, { code: 'DEVICE_REVOKED', error: '凭证被吊销' })
  })
  await assert.rejects(revoked.listFavorites(), /凭证被吊销/)
  const restarted = createChargeBackend({ store, http: async () => assert.fail('must not register on restart') })
  await assert.rejects(restarted.pollNotifyPending(), { code: 'DEVICE_REVOKED' })
  assert.deepEqual(store.value, { revoked: true })
}

async function testRevokeDuringRequest() {
  const store = memoryStore()
  await store.save({ token: 'current', uid: makeDeviceUid(), userId: 20 })
  const started = Promise.withResolvers()
  const response = Promise.withResolvers()
  const backend = createChargeBackend({
    store,
    http: async req => {
      if (req.url.endsWith('/devices/current')) return jsonResponse(200, { ok: true })
      started.resolve()
      return response.promise
    }
  })
  const pending = backend.listFavorites()
  await started.promise
  await backend.revokeDevice()
  response.resolve(jsonResponse(200, { items: [{ key: 'zzsx|乾园8|27' }] }))
  await assert.rejects(pending, /状态已变更/)
  assert.equal(store.value, null)
  assert.equal((await backend.deviceState()).activated, false)
}

async function testRotationDuringRequest() {
  const store = memoryStore()
  await store.save({ token: 'before', uid: makeDeviceUid(), userId: 22 })
  const started = Promise.withResolvers()
  const response = Promise.withResolvers()
  const backend = createChargeBackend({
    store,
    http: async req => {
      if (req.url.endsWith('/devices/refresh')) return jsonResponse(200, { deviceToken: 'after' })
      started.resolve()
      return response.promise
    }
  })
  const pending = backend.listFavorites()
  await started.promise
  await backend.rotateDeviceToken()
  response.resolve(jsonResponse(401, { code: 'DEVICE_REVOKED' }))
  await assert.rejects(pending, { code: 'DEVICE_REVOKED' })
  assert.equal(store.value.token, 'after')
  assert.equal((await backend.deviceState()).activated, true)
}

async function testBackendBoundaries() {
  const store = memoryStore()
  await store.save({ token: 'test', uid: makeDeviceUid(), userId: 21 })
  let body = {}
  const http = createCapacitorChargeHttp({
    async request(req) {
      assert.equal(req.disableRedirects, true)
      return jsonResponse(200, body)
    }
  })
  await assert.rejects(http({ url: 'https://example.invalid', method: 'GET', headers: {} }), /不受信任/)
  const backend = createChargeBackend({ store, http })
  await assert.rejects(backend.listFavorites(), { code: 'INVALID_RESPONSE' })
  await assert.rejects(backend.listNotifySubs(), { code: 'INVALID_RESPONSE' })
  await assert.rejects(backend.fetchSiteDetail('大功率', 'isfdz'), { code: 'INVALID_RESPONSE' })
  body = { items: [], devices: [] }
  assert.deepEqual(await backend.listFavorites(), [])
  assert.deepEqual(await backend.listNotifySubs(), [])
  assert.deepEqual((await backend.fetchSiteDetail('大功率', 'isfdz')).devices, [])
  body = { devices: [{ stationId: 'A', connectors: {} }] }
  await assert.rejects(backend.fetchSiteDetail('大功率', 'isfdz'), { code: 'INVALID_RESPONSE' })

  body = { items: ['匿名同学'] }
  assert.deepEqual(await backend.appSponsors(), [{ name: '匿名同学', amount: null }])
  body = { items: ['匿名同学'], entries: [{
    displayName: '匿名同学', amountText: '12.50', paidAt: '2026-12-18', note: '支持'
  }] }
  assert.deepEqual(await backend.appSponsors(), [{
    name: '匿名同学', amount: 12.5, date: '2026-12-18', note: '支持'
  }])
  body = { items: [], entries: [] }
  assert.deepEqual(await backend.appSponsors(), [])
  body = { items: ['匿名同学'], entries: [{ displayName: '匿名同学', amountText: '' }] }
  await assert.rejects(backend.appSponsors(), { code: 'INVALID_RESPONSE' })

  await assert.rejects(createDeviceStore(null).save(store.value), /安全存储不可用/)
  let native = {}
  const secure = createDeviceStore({
    async load() { return native },
    async save(entry) { native = entry },
    async clear() { native = {} }
  })
  await secure.save(store.value)
  assert.equal((await secure.load()).userId, 21)
  await secure.save({ revoked: true })
  assert.deepEqual(await secure.load(), { revoked: true })
  await secure.clear()
  assert.equal(await secure.load(), null)
}

async function testStationReadRouting() {
  const store = memoryStore()
  const token = 'cc_dev_' + 'x'.repeat(43)
  const edgeUrl = 'https://charge-read-9028.qianze.top/v1/stations'
  const ticket = 'short.test-grant'
  const calls = []
  let routeUrl = edgeUrl
  let edgeStatus = 200
  await store.save({ token, userId: 199, expiresAt: '2099-06-12T14:39:01+08:00', deviceUid: makeDeviceUid() })
  const backend = createChargeBackend({
    store,
    async http(req) {
      assert.equal(req.headers.Authorization, 'Bearer ' + token)
      calls.push(new URL(req.url).pathname)
      if (req.url.endsWith('/station-read/route')) return jsonResponse(200, { url: routeUrl, ticket })
      return jsonResponse(200, { ageSec: 10, items: [{ provider: 'zzsx', stationId: 'primary' }] })
    },
    async stationReadHttp(req) {
      calls.push(req.url)
      assert.equal(req.url, edgeUrl)
      assert.equal(req.method, 'GET')
      assert.deepEqual(req.headers, { Accept: 'application/json', 'X-Station-Read-Grant': ticket })
      return jsonResponse(edgeStatus, { ageSec: 15, stale: true, items: [{ provider: 'zzsx', stationId: 'edge' }] })
    }
  })
  assert.equal((await backend.fetchStations()).items[0].stationId, 'edge')
  assert.deepEqual(calls.splice(0), ['/api/v1/station-read/route', edgeUrl])
  edgeStatus = 503
  assert.equal((await backend.fetchStations()).items[0].stationId, 'primary')
  assert.deepEqual(calls.splice(0), ['/api/v1/station-read/route', edgeUrl, '/api/v1/stations'])
  routeUrl = 'https://untrusted.example/v1/stations'
  assert.equal((await backend.fetchStations()).items[0].stationId, 'primary')
  assert.deepEqual(calls, ['/api/v1/station-read/route', '/api/v1/stations'])
}

async function testSlimETagAndNightAgeWindow() {
  const store = memoryStore()
  const token = 'cc_dev_' + 's'.repeat(43)
  const edgeUrl = 'https://charge-read-1101.qianze.top/v1/stations'
  const ticket = 'short.slim-grant'
  await store.save({ token, userId: 300, expiresAt: '2099-06-12T14:39:01+08:00', deviceUid: makeDeviceUid() })

  // 1. Primary /stations?slim=1 ETag -> 304 cache hit with updated X-Data-Age
  const primaryReqs = []
  let primaryStep = 0
  const primaryOnly = createChargeBackend({
    store,
    async http(req) {
      primaryReqs.push({ url: req.url, inm: req.headers['If-None-Match'] })
      primaryStep += 1
      if (primaryStep === 1) {
        return jsonResponse(200, { ageSec: 6, totalPorts: 10, freePorts: 3, items: [{ provider: 'cdz', stationId: 'P1', name: '站1', totalPorts: 10, freePorts: 3 }] }, { ETag: '"p-etag-1"' })
      }
      return jsonResponse(304, '', { 'X-Data-Age': '18' })
    }
  })
  const p1 = await primaryOnly.fetchStations({ slim: true })
  assert.equal(p1.items[0].stationId, 'P1')
  assert.equal(p1.ageSec, 6)
  const p2 = await primaryOnly.fetchStations({ slim: true })
  assert.equal(primaryReqs[1].inm, '"p-etag-1"')
  assert.equal(p2.items[0].stationId, 'P1')
  assert.equal(p2.ageSec, 18)

  // 2. Slim + provider routing through station-read edge (with Capacitor whitelist check), ETag/304, and 180s/240s age window
  const edgeRoutes = []
  const edgeReqs = []
  let edgeStep = 0
  const edgeCapHttp = createCapacitorChargeHttp({
    async request(req) {
      edgeReqs.push({ url: req.url, inm: req.headers['If-None-Match'] })
      edgeStep += 1
      if (edgeStep === 1) {
        // 180s is valid during night 120s collection window (< 240s)
        return jsonResponse(200, { ageSec: 180, items: [{ provider: 'zzsx', stationId: 'E1', name: '乾园8', totalPorts: 10, freePorts: 2 }] }, { ETag: '"e-etag-1"' })
      }
      if (edgeStep === 2) {
        return jsonResponse(304, '', { 'X-Data-Age': '195' })
      }
      if (edgeStep === 3) {
        // 240s must be treated as expired and fall back to primary
        return jsonResponse(200, { ageSec: 240, items: [{ provider: 'zzsx', stationId: 'STALE', name: '乾园8' }] })
      }
      return jsonResponse(503, '')
    }
  }, 'station-read')

  const backend = createChargeBackend({
    store,
    stationReadHttp: edgeCapHttp,
    async http(req) {
      edgeRoutes.push(req.url)
      if (req.url.includes('/station-read/route')) {
        return jsonResponse(200, { url: edgeUrl, ticket })
      }
      return jsonResponse(200, { ageSec: 5, items: [{ provider: 'zzsx', stationId: 'FALLBACK', name: '乾园8' }] })
    }
  })

  const e1 = await backend.fetchStations({ slim: true, provider: 'zzsx' })
  assert.match(edgeRoutes[0], /\/station-read\/route\?slim=1&provider=zzsx$/)
  assert.equal(e1.items[0].stationId, 'E1')
  assert.equal(e1.ageSec, 180)

  const e2 = await backend.fetchStations({ slim: true, provider: 'zzsx' })
  assert.equal(edgeReqs[1].inm, '"e-etag-1"')
  assert.equal(e2.items[0].stationId, 'E1')
  assert.equal(e2.ageSec, 195)

  const e3 = await backend.fetchStations({ slim: true, provider: 'zzsx' })
  assert.equal(e3.items[0].stationId, 'FALLBACK')

  const e4 = await backend.fetchStations({ slim: true })
  assert.equal(e4.items[0].stationId, 'FALLBACK')
  assert.match(edgeRoutes[edgeRoutes.length - 1], /\/stations\?slim=1$/)

  // 3. Verify chargers.ts collect() calls fetchStations with slim: true
  let collectOpts = null
  const collected = await collect({
    poll: true,
    backend: {
      async fetchStations(opts) {
        collectOpts = opts
        return {
          ageSec: 7, stale: false, total: 1, totalPorts: 10, freePorts: 3, chargingPorts: 7,
          items: [{ provider: 'zzsx', stationId: 'S1', name: '乾园8', totalPorts: 10, freePorts: 3, chargingPorts: 7 }]
        }
      }
    }
  })
  assert.deepEqual(collectOpts, { slim: true, poll: true })
  assert.equal(collected.rows[0].free, 3)
  assert.equal(collected.rows[0].total, 10)
}

function testChargerPollVisibilityPolicy() {
  // 后台不可见：无论哪个 tab 都不启定时器、不补刷
  assert.equal(shouldRunChargerPollTimer({ onboardingOpen: false, visible: false, tab: 'chargers', sub: null }), false)
  assert.equal(shouldRunChargerPollTimer({ onboardingOpen: false, visible: false, tab: 'home', sub: null }), false)
  assert.equal(
    shouldRefreshChargersOnFocus({ onboardingOpen: false, visible: false, tab: 'chargers', sub: null, lastSyncMs: 0, nowMs: 90_000, minIntervalMs: 60_000 }),
    false
  )
  assert.equal(
    shouldRefreshChargersOnFocus({ onboardingOpen: false, visible: false, tab: 'home', sub: null, lastSyncMs: 0, nowMs: 90_000, minIntervalMs: 60_000 }),
    false
  )

  // 前台定时器：仅在 chargers 主 Tab 且无子页、非引导态时运行
  assert.equal(shouldRunChargerPollTimer({ onboardingOpen: false, visible: true, tab: 'chargers', sub: null }), true)
  assert.equal(shouldRunChargerPollTimer({ onboardingOpen: true, visible: true, tab: 'chargers', sub: null }), false)
  assert.equal(shouldRunChargerPollTimer({ onboardingOpen: false, visible: true, tab: 'chargers', sub: 'notices' }), false)
  for (const tab of ['home', 'dashboard', 'resources', 'profile']) {
    assert.equal(shouldRunChargerPollTimer({ onboardingOpen: false, visible: true, tab, sub: null }), false)
  }

  // 回到前台或切回 home/chargers 补刷策略
  assert.equal(
    shouldRefreshChargersOnFocus({ onboardingOpen: false, visible: true, tab: 'home', sub: null, lastSyncMs: 0, nowMs: 1000, minIntervalMs: 60_000 }),
    true
  )
  assert.equal(
    shouldRefreshChargersOnFocus({ onboardingOpen: false, visible: true, tab: 'home', sub: null, lastSyncMs: 1000, nowMs: 61_000, minIntervalMs: 60_000 }),
    true
  )
  assert.equal(
    shouldRefreshChargersOnFocus({ onboardingOpen: false, visible: true, tab: 'chargers', sub: null, lastSyncMs: 1000, nowMs: 61_000, minIntervalMs: 60_000 }),
    true
  )
  assert.equal(
    shouldRefreshChargersOnFocus({ onboardingOpen: false, visible: true, tab: 'home', sub: null, lastSyncMs: 1000, nowMs: 60_999, minIntervalMs: 60_000 }),
    false
  )
  assert.equal(
    shouldRefreshChargersOnFocus({ onboardingOpen: false, visible: true, tab: 'chargers', sub: null, lastSyncMs: 1000, nowMs: 30_000, minIntervalMs: 60_000 }),
    false
  )
  assert.equal(
    shouldRefreshChargersOnFocus({ onboardingOpen: true, visible: true, tab: 'home', sub: null, lastSyncMs: 0, nowMs: 120_000, minIntervalMs: 60_000 }),
    false
  )
  assert.equal(
    shouldRefreshChargersOnFocus({ onboardingOpen: false, visible: true, tab: 'home', sub: 'food', lastSyncMs: 0, nowMs: 120_000, minIntervalMs: 60_000 }),
    false
  )
  for (const tab of ['dashboard', 'resources', 'profile']) {
    assert.equal(
      shouldRefreshChargersOnFocus({ onboardingOpen: false, visible: true, tab, sub: null, lastSyncMs: 0, nowMs: 120_000, minIntervalMs: 60_000 }),
      false
    )
  }
}

async function run() {
  testPureCore()
  testGrouping()
  await testBackendClient()
  await testConcurrentIdentity()
  await testRevokeDuringRequest()
  await testRotationDuringRequest()
  await testBackendBoundaries()
  await testStationReadRouting()
  await testSlimETagAndNightAgeWindow()
  testChargerPollVisibilityPolicy()
  console.log('CHARGE BACKEND TESTS PASSED')
}

run().catch((err) => {
  console.error(err)
  process.exit(1)
})
