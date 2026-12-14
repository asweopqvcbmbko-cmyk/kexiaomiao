import assert from 'node:assert/strict'
import { createChargeNotifyPoller, createNativeNotifier } from '../src/android/lib/charge-notify-poller.ts'
import {
  formatChargeLiveChip,
  formatChargeLiveSummary,
  isSameChargeLiveTarget,
  resolveLiveIslandPermissionGuide,
  resolvePostSubscribeGuide
} from '../src/android/lib/charge-live-island.ts'
import {
  capProgress,
  countByStatus,
  describeCharge,
  deviceLongestCharging,
  elapsedLabel,
  fullStationHint,
  gcj02ToWgs84Coord,
  haversineMeters,
  occupancyLabel,
  occupancyPercent,
  pinLabel,
  recommendPort,
  resolveStationCoord,
  sitePorts,
  providerLabel,
  walkingHint,
  STATUS_COLORS,
  STATUS_LABELS
} from '../src/android/lib/charge-core.ts'

/* 1. 前台轮询：不可见时不轮询，回前台立即补一次，后台停表 */
async function testPollerVisibility() {
  let visible = true
  const listeners = new Map()
  const doc = {
    visibilityState: 'visible',
    addEventListener(type, fn) { listeners.set(type, fn) },
    removeEventListener(type) { listeners.delete(type) }
  }
  let polls = 0
  let acked = []
  let notified = 0
  const poller = createChargeNotifyPoller({
    intervalMs: 60_000,
    doc,
    visibility: () => visible,
    hooks: {
      poll: async () => {
        polls += 1
        return [{ id: 7, title: '有插口空出来了', stationName: '乾园8' }]
      },
      ack: async (ids) => { acked.push(...ids) },
      notify: async () => { notified += 1; return [7] }
    }
  })

  poller.start()
  // start 会立即拉一次
  await new Promise((r) => setTimeout(r, 0))
  assert.equal(polls, 1)
  assert.deepEqual(acked, [7])
  assert.equal(notified, 1)

  // 切后台：停表，且手动 tick 也不应发请求
  visible = false
  doc.visibilityState = 'hidden'
  listeners.get('visibilitychange')?.()
  const beforeHidden = polls
  await poller.tick()
  assert.equal(polls, beforeHidden, 'hidden tab must not poll')

  // 回前台：立即补一次
  visible = true
  doc.visibilityState = 'visible'
  listeners.get('visibilitychange')?.()
  await new Promise((r) => setTimeout(r, 0))
  assert.equal(polls, beforeHidden + 1, 'returning to foreground must poll immediately')

  poller.dispose()
  assert.equal(listeners.has('visibilitychange'), false)
}

/* 2. 空事件不 ack、不弹通知 */
async function testPollerNoEvents() {
  let acked = 0
  let notified = 0
  const poller = createChargeNotifyPoller({
    intervalMs: 60_000,
    doc: null,
    visibility: () => true,
    hooks: {
      poll: async () => [],
      ack: async () => { acked += 1 },
      notify: async () => { notified += 1; return [] }
    }
  })
  await poller.tick()
  assert.equal(acked, 0)
  assert.equal(notified, 0)
  poller.dispose()
}

/* 3. 轮询错误不抛出，走 onError */
async function testPollerError() {
  const errors = []
  const poller = createChargeNotifyPoller({
    intervalMs: 60_000,
    doc: null,
    visibility: () => true,
    hooks: {
      poll: async () => { throw new Error('network down') },
      ack: async () => {},
      notify: async () => [],
      onError: (e) => errors.push(String(e?.message || e))
    }
  })
  await poller.tick()
  assert.deepEqual(errors, ['network down'])
  poller.dispose()
}

async function testNotificationReceipts() {
  const acks = []
  const batches = []
  const errors = []
  let mode = 'denied'
  let requests = 0
  const notifier = createNativeNotifier({
    async checkPermissions() { return { display: mode === 'denied' ? 'denied' : 'granted' } },
    async requestPermissions() { requests++; return { display: 'denied' } },
    async schedule({ notifications }) {
      batches.push(notifications)
      if (mode === 'failed') throw new Error('通知失败')
      return { notifications: mode === 'partial' ? [notifications[0], notifications[0], { id: 99 }] : notifications }
    }
  }, true)
  const poller = createChargeNotifyPoller({
    hooks: {
      poll: async () => [0, -1, 3_000_000_001, 2, 3, 4, 5, 6].map((id) => ({ id })),
      notify: async (events) => await notifier.ensurePermission() ? notifier.notify(events) : [],
      ack: async (ids) => { acks.push(ids) },
      onError: (error) => { errors.push(error.message) }
    }
  })
  await poller.tick()
  assert.equal(requests, 0, '拒绝后不应重复请求权限')
  assert.deepEqual(batches, [])
  assert.deepEqual(acks, [])
  mode = 'failed'
  await poller.tick()
  assert.deepEqual(errors, ['通知失败'])
  assert.deepEqual(acks, [])
  mode = 'partial'
  await poller.tick()
  assert.deepEqual(acks, [[3_000_000_001]])
  mode = 'delivered'
  await poller.tick()
  assert.deepEqual(acks[1], [3_000_000_001, 2, 3, 4, 5])
  assert.equal(batches.at(-1).length, 5)
  for (const n of batches.at(-1)) {
    assert.ok(n.id >= 2_000_000_000 && n.id <= 2_147_483_647)
    assert.equal(n.channelId, undefined)
    assert.equal(n.schedule, undefined)
    assert.equal(n.isExactNotification, false)
  }
  assert.deepEqual(await notifier.notify([{ id: 1 }, { id: 2_000_000_001 }]), [1])
  poller.dispose()
}

async function testNotificationCleanup() {
  let visible = true
  let notified = 0
  let acked = 0
  const poller = createChargeNotifyPoller({
    visibility: () => visible,
    hooks: {
      poll: async () => [{ id: 1 }],
      notify: async () => { notified += 1; return [1] },
      ack: async () => { acked += 1 }
    }
  })
  const backgrounded = poller.tick()
  visible = false
  await backgrounded
  assert.equal(notified, 0)
  visible = true
  const pending = poller.tick()
  await Promise.resolve()
  assert.equal(notified, 1)
  poller.dispose()
  await pending
  await poller.tick()
  assert.equal(notified, 1)
  assert.equal(acked, 0)
}

/* 4. isfdz 场景：0 插口 → 不渲染网格，用站级文案；状态色与标签齐全 */
function testDetailRenderingRules() {
  assert.equal(pinLabel('0'), '0')
  assert.equal(pinLabel('01'), '01')
  assert.equal(capProgress(360), 50)
  assert.equal(capProgress(720), 100)
  assert.match(elapsedLabel(2682), /已超过 12 小时/)
  assert.equal(occupancyLabel({ totalPorts: 0, freePorts: 0 }), '未接入插口数据')
  assert.equal(providerLabel('isfdz'), '大功率快充')
  assert.equal(countByStatus([]).AVAILABLE, 0)
  assert.deepEqual(Object.keys(STATUS_COLORS).sort(), ['AVAILABLE', 'CHARGING', 'FAULT', 'OFFLINE', 'UNKNOWN'])
  assert.equal(STATUS_LABELS.CHARGING, '充电中')
}

/* 5. 回归：多设备楼栋拍平必须回填 stationId，否则 key 冲突（缺陷 1） */
function testFlattenKeepsStationId() {
  const devices = [
    { stationId: 'SGR-A', connectors: [{ connectorId: '0' }, { connectorId: '1' }] },
    { stationId: 'SGR-B', connectors: [{ connectorId: '0' }, { connectorId: '1' }] }
  ]
  const { connectors: flat, notice } = sitePorts({ devices })
  assert.equal(notice, '')
  assert.equal(flat.length, 4)
  // connectorId 会跨设备重复，但拼上 stationId 后唯一
  const keys = new Set(flat.map((c) => `${c.stationId || ''}:${c.connectorId}`))
  assert.equal(keys.size, 4, 'flattened connector keys must be unique')
  assert.deepEqual(flat.map((c) => c.stationId), ['SGR-A', 'SGR-A', 'SGR-B', 'SGR-B'])
}

/* 6. 回归：aggregate 不得把 999999 哨兵值透传给 UI（缺陷 2） */
async function testNoDistanceSentinel() {
  const { aggregate } = await import('../src/android/lib/chargers.ts')
  const result = aggregate([
    { provider: 'zzsx', stationId: 'A', name: '河科大开元校区乾园8', areaId: '27', totalPorts: 10, freePorts: 5, distanceMeters: null, connectors: [] },
    { provider: 'cdz', stationId: 'B', name: '保障楼后01', areaId: null, totalPorts: 10, freePorts: 5, distanceMeters: 120, connectors: [] }
  ])
  const unknown = result.rows.find((r) => r.provider === 'zzsx')
  const known = result.rows.find((r) => r.provider === 'cdz')
  assert.equal(unknown.distance, null, 'unknown distance must stay null, not 999999')
  assert.equal(known.distance, 120)
  assert.ok(result.rows.every(r => r.distance !== 999999 && r.distanceMeters !== 999999))
}

/* 7. 回归：多设备详情要能标出哪些设备没有插口级数据 */
function testPartialConnectorCoverage() {
  const devices = [
    { stationId: 'A', connectors: [{ connectorId: '0' }] },
    { stationId: 'B', connectors: [] },
    { stationId: 'C', connectors: [{ connectorId: '0' }] }
  ]
  const partial = sitePorts({ devices, freePorts: 1, totalPorts: 2 })
  assert.equal(partial.deviceCount, 3)
  assert.equal(partial.connectors.length, 2)
  assert.match(partial.notice, /站级数据.*空闲 1.*总端口 2.*1 台设备.*指示灯/)
  for (const totalPorts of [0, 2]) {
    const result = sitePorts({ provider: 'isfdz', devices: [{ stationId: 'D', connectors: [] }], freePorts: 0, totalPorts })
    assert.equal(result.connectors.length, 0)
    assert.ok(result.notice.includes('总端口 ' + totalPorts))
    assert.match(result.notice, /未提供插口明细.*现场设备指示灯/)
  }
}

/* 8. 小程序对齐：单口三段时长、设备最久已充、推荐空闲口、满载真实文案 */
function testMiniProgramHelpers() {
  const normal = describeCharge({ elapsedMinutes: 185 })
  assert.equal(normal.minutes, 185)
  assert.equal(normal.overtime, false)
  assert.equal(normal.elapsed, '3 小时 5 分钟')
  assert.equal(normal.remaining, '8 小时 55 分钟')
  assert.equal(normal.sub, '预计最多剩余 8 小时 55 分钟')
  assert.doesNotMatch(normal.sub, /单次上限|单次安全上限|排队/)

  const over = describeCharge({ elapsedMinutes: 1500 })
  assert.equal(over.overtime, true)
  assert.equal(over.percent, 100)
  assert.equal(over.elapsed, '25 小时')
  assert.equal(over.remaining, '')
  assert.match(over.sub, /已超过预计的 12 小时/)

  const longest = deviceLongestCharging([
    { connectorId: '0', status: 'CHARGING', elapsedMinutes: 40 },
    { connectorId: '1', status: 'CHARGING', elapsedMinutes: 300 },
    { connectorId: '2', status: 'AVAILABLE', elapsedMinutes: null }
  ])
  assert.ok(longest)
  assert.equal(longest.minutes, 300)
  assert.equal(longest.remaining, '7 小时')

  assert.equal(recommendPort([
    { connectorId: '0', status: 'CHARGING' },
    { connectorId: '01', status: 'AVAILABLE' },
    { connectorId: '2', status: 'AVAILABLE' }
  ]), '01')
  assert.equal(recommendPort([{ connectorId: '0', status: 'CHARGING' }]), '')

  assert.equal(fullStationHint(null), '已满 · 无空闲口')
  assert.equal(fullStationHint(120), '最久已充 2 小时 · 预计最多再 10 小时')
  assert.match(fullStationHint(900), /已超过 12 小时/)
  assert.doesNotMatch(fullStationHint(120), /排队/)

  assert.equal(occupancyPercent({ totalPorts: 0, freePorts: 0 }), 0)
  assert.equal(occupancyPercent({ totalPorts: 10, freePorts: 0 }), 100)
  assert.equal(occupancyPercent({ totalPorts: 10, freePorts: 3 }), 70)
}

/* 9. 矢量图 WGS-84 实时测距 + GCJ-02 纠偏 + 无坐标绝不编造 */
function testVectorMapDistanceAndCoords() {
  // 乾园1号楼后端 GCJ-02 (112.427, 34.602028) 纠偏后应逼近实测 WGS-84 标定点 (112.42082, 34.60305)
  const wgs = gcj02ToWgs84Coord(112.427, 34.602028)
  assert.ok(wgs)
  const drift = haversineMeters(wgs, [112.42082, 34.60305])
  assert.ok(drift !== null && drift < 30, `expected <30m after GCJ-02->WGS-84, got ${drift}m`)

  assert.equal(gcj02ToWgs84Coord(null, 34.6), null)
  assert.equal(gcj02ToWgs84Coord(0, 0), null)
  assert.equal(gcj02ToWgs84Coord(200, 34.6), null)
  assert.equal(haversineMeters([112.42082, 34.60305], [112.42082, 34.60305]), 0)
  assert.equal(haversineMeters(null, [112.42082, 34.60305]), null)

  // resolveStationCoord: 优先标定坐标 -> 其次后端 GCJ-02 纠偏 -> isfdz 无坐标返回 null
  const calibrated = { 乾园8号楼: [112.422179, 34.60178] }
  assert.deepEqual(
    resolveStationCoord({ name: '乾园8号楼', lng: 112.42863, lat: 34.601311 }, calibrated),
    [112.422179, 34.60178]
  )
  const cdzCoord = resolveStationCoord({ name: '菁园2台5753', lng: 112.420035, lat: 34.597316 }, calibrated)
  assert.ok(cdzCoord && cdzCoord[0] < 112.416 && cdzCoord[1] > 34.5975)
  assert.equal(resolveStationCoord({ name: '大功率', lng: null, lat: null }, calibrated), null)

  assert.equal(walkingHint(null), '')
  assert.equal(walkingHint(4500), '')
  assert.equal(walkingHint(30), '步行约 1 分钟')
  assert.equal(walkingHint(300), '步行约 4 分钟')
}

/* 10. Stage 3 充电灵动岛纯函数口径（原号精确匹配 + <=7 字短胶囊 + 12h 封顶） */
function testStage3LiveIslandHelpers() {
  const a = { provider: 'zzsx', stationId: 'SGR-1', connectorId: '0' }
  assert.equal(isSameChargeLiveTarget(a, { provider: 'zzsx', stationId: 'SGR-1', connectorId: '0' }), true)
  assert.equal(isSameChargeLiveTarget(a, { provider: 'zzsx', stationId: 'SGR-1', connectorId: '00' }), false)
  assert.equal(isSameChargeLiveTarget(a, { provider: 'zzsx', stationId: 'SGR-1', connectorId: '1' }), false)
  assert.equal(isSameChargeLiveTarget(a, { provider: 'zzsx', stationId: 'SGR-1', connectorId: '' }), false)

  assert.equal(formatChargeLiveChip('CHARGING', 45), '充45分')
  assert.equal(formatChargeLiveChip('CHARGING', 120), '充2h')
  assert.equal(formatChargeLiveChip('CHARGING', 135), '充2h15m')
  assert.equal(formatChargeLiveChip('CHARGING', 721), '超12h')
  assert.equal(formatChargeLiveChip('CHARGING', null), '充电中')
  assert.equal(formatChargeLiveChip('AVAILABLE', null), '已空闲')
  for (const m of [0, 15, 60, 135, 659, 720, 999]) {
    assert.ok(formatChargeLiveChip('CHARGING', m).length <= 7)
  }

  const summary = formatChargeLiveSummary({
    provider: 'zzsx',
    stationName: '河科大开元校区乾园8',
    displayName: '乾园8号楼',
    stationId: 'SGR-1',
    connectorId: '0',
    status: 'CHARGING',
    elapsedMinutes: 90
  })
  assert.equal(summary, '乾园8号楼 · 0 号口（充1h30m）')

  // 引导决策纯函数：桌面端不打扰；充电单口优先引导灵动岛；楼栋未开后台轮询引导开启；已就绪不重复弹
  const baseSt = {
    supported: true,
    sdkInt: 36,
    notificationsEnabled: true,
    permissionGranted: true,
    promotedAllowed: true,
    backgroundPollEnabled: false
  }
  assert.equal(resolvePostSubscribeGuide({ ...baseSt, supported: false }, { kind: 'station' }), null)
  assert.equal(resolvePostSubscribeGuide(baseSt, { kind: 'station' }), 'subscribe_bg')
  assert.equal(resolvePostSubscribeGuide({ ...baseSt, backgroundPollEnabled: true }, { kind: 'station' }), null)
  assert.equal(
    resolvePostSubscribeGuide(baseSt, { kind: 'port', portStatus: 'CHARGING', isAlreadyLiveOnPort: false }),
    'subscribe_port'
  )
  assert.equal(
    resolvePostSubscribeGuide(
      { ...baseSt, backgroundPollEnabled: true },
      { kind: 'port', portStatus: 'CHARGING', isAlreadyLiveOnPort: true }
    ),
    null
  )
  assert.equal(
    resolvePostSubscribeGuide(baseSt, { kind: 'port', portStatus: 'AVAILABLE', isAlreadyLiveOnPort: false }),
    'subscribe_bg'
  )

  assert.equal(resolveLiveIslandPermissionGuide({ ...baseSt, notificationsEnabled: false }), 'live_permission')
  assert.equal(resolveLiveIslandPermissionGuide({ ...baseSt, permissionGranted: false }), 'live_permission')
  assert.equal(resolveLiveIslandPermissionGuide({ ...baseSt, sdkInt: 36, promotedAllowed: false }), 'live_promoted')
  assert.equal(resolveLiveIslandPermissionGuide({ ...baseSt, sdkInt: 35, promotedAllowed: false }), null)
  assert.equal(resolveLiveIslandPermissionGuide(baseSt), null)
}

async function run() {
  await testPollerVisibility()
  await testPollerNoEvents()
  await testPollerError()
  await testNotificationReceipts()
  await testNotificationCleanup()
  testDetailRenderingRules()
  testFlattenKeepsStationId()
  await testNoDistanceSentinel()
  testPartialConnectorCoverage()
  testMiniProgramHelpers()
  testVectorMapDistanceAndCoords()
  testStage3LiveIslandHelpers()
  console.log('CHARGE STAGE2 TESTS PASSED')
}

run().catch((err) => {
  console.error(err)
  process.exit(1)
})
