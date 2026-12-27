import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  buildParcelDismissalSchedules,
  evaluateAfterClassParcels,
  formatParcelNotification,
  mergeParsedParcels,
  mergeParcelNotices,
  writeStoredParcels,
  type ParcelNotice,
  parseParcelText,
  redactParcelHint,
  SAMPLE_PARCEL_SMS
} from '../src/lib/parcels.ts'
import { buildNativePushSchedules, DEFAULT_NATIVE_PUSH_PREFS } from '../src/android/lib/native-push.ts'
import type { CourseTable } from '../src/types.ts'

const MOCK_DORM_QIANYUAN_5 = { name: '乾园5号楼', center: [112.4265, 34.6022] as [number, number], campusId: 'kaiyuan' as const, exact: true }
import type { Sess } from '../src/adapters.ts'

const delivery: ParcelNotice = {
  id: 'test-a', code: '12-3-4088', station: '', source: 'taobao', time: Date.parse('2026-12-25T10:00:00+08:00')
}

test('自动识别：无站点时不猜驿站、不展示虚构步行时间，只保留结构化字段', () => {
  const withExtra = { ...delivery, title: '不应保存', text: '模拟手机号 13800138000' }
  const rows = mergeParcelNotices([], [withExtra], 'kaiyuan')
  assert.equal(rows.length, 1)
  assert.equal(rows[0].brand, 'taobao')
  assert.equal(rows[0].stationName, '取件点待确认')
  assert.equal(rows[0].poiId, undefined)
  assert.doesNotMatch(JSON.stringify(rows), /不应保存|13800138000/)
  const plan = evaluateAfterClassParcels({
    parcels: rows, campusId: 'kaiyuan', todaySessions: [],
    dormOrigin: MOCK_DORM_QIANYUAN_5
  })
  assert.equal(plan.primaryGroup?.poi, undefined)
  assert.equal(plan.nearbyGroup, null)
  assert.match(formatParcelNotification(plan.primaryGroup!).body, /淘宝：12-3-4088/)
})

test('自动识别：两平台重复推送只保留一个，精确地点可补全，允许异站同码', () => {
  const second = { ...delivery, id: 'test-b', source: 'cainiao' as const, station: '乾园' }
  const rows = mergeParcelNotices([], [delivery, second, delivery], 'kaiyuan')
  assert.equal(rows.length, 1)
  assert.equal(rows[0].poiId, 'poi-express-qianyuan-street')
  assert.equal(mergeParcelNotices(rows, [second], 'kaiyuan').length, 1)
  const other = mergeParcelNotices(rows, [{ ...second, id: 'test-c', station: '西苑北院' }], 'kaiyuan')
  assert.equal(other.length, 2)
  assert.equal(other[0].campusId, 'xiyuan')
  assert.equal(other[0].poiId, 'poi-xiyuan-express-49')
})

test('自动识别：手动已添加或刚取走的包裹不会被通知重新加入', () => {
  const saved = parseParcelText(SAMPLE_PARCEL_SMS)
  const rows = mergeParcelNotices(saved, [delivery], 'kaiyuan')
  assert.deepEqual(rows, saved)
  const picked = rows.map((item) => ({ ...item, pickedUpAt: new Date(delivery.time + 3600000).toISOString() }))
  assert.deepEqual(mergeParcelNotices(picked, [delivery], 'kaiyuan'), picked)
  assert.equal(mergeParcelNotices(picked, [{ ...delivery, id: 'later', time: delivery.time + 172800000 }], 'kaiyuan').length, picked.length + 1)
})

test('自动识别：异常来源、手机号和遮挡号码拒绝入库，存储失败不可确认队列', () => {
  assert.deepEqual(mergeParcelNotices([], [
    { ...delivery, source: 'sms' } as unknown as ParcelNotice,
    { ...delivery, code: '13800138000' }, { ...delivery, code: '12-**-07' }
  ], 'kaiyuan'), [])
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  try {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
      setItem() { throw new Error('空间不足') }
    } })
    assert.throws(() => writeStoredParcels([], true), /空间不足/)
  } finally {
    if (saved) Object.defineProperty(globalThis, 'localStorage', saved)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  }
})

test('parseParcelText: 多条快递短信自动识别品牌、提取多取件码并按开元驿站分组且脱敏手机号', () => {
  const items = parseParcelText(SAMPLE_PARCEL_SMS, 'kaiyuan', '2026-12-25T10:00:00.000Z')
  assert.equal(items.length, 4)

  const cainiaoCodes = items.filter((i) => i.brand === 'cainiao').map((i) => i.code)
  assert.deepEqual(cainiaoCodes, ['12-3-4088', '12-3-4089'])
  assert.ok(items.filter((i) => i.brand === 'cainiao').every((i) => i.poiId === 'poi-express-qianyuan-street'))

  const sf = items.find((i) => i.brand === 'sf')
  assert.ok(sf)
  assert.equal(sf.code, 'SF6829')
  assert.equal(sf.poiId, 'poi-express-jingyuan11')

  const jitu = items.find((i) => i.brand === 'jitu')
  assert.ok(jitu)
  assert.equal(jitu.code, '6-2-1095')
  assert.equal(jitu.poiId, 'poi-express-jiayuan')

  // 确认手机号 13800138000 绝不会出现在取件码或地址提示中
  for (const item of items) {
    assert.ok(!item.code.includes('13800138000'))
    assert.ok(!(item.locationHint || '').includes('13800138000'))
  }
})

test('parseParcelText: 排除日期、时间、手机尾号与超长运单号等误判', () => {
  const noisy =
    '【顺丰速运】2026-12-25 14:30 运单号 123456789012 已到河科大西苑49号院，尾号 8899，联系电话 13912345678，请凭取件码 A3-12-09 领取。'
  const items = parseParcelText(noisy, 'kaiyuan')
  assert.equal(items.length, 1)
  assert.equal(items[0].code, 'A3-12-09')
  assert.equal(items[0].campusId, 'xiyuan')
  assert.equal(items[0].poiId, 'poi-xiyuan-express-49')
  assert.equal(redactParcelHint('联系 13912345678 或 400-811-1111 取件'), '联系 或 取件')
})

test('mergeParsedParcels: 同一驿站相同待取件码自动去重，已取记录不阻塞重新录入', () => {
  const first = parseParcelText('【菜鸟驿站】河科大乾园商业街，取件码 12-3-4088', 'kaiyuan')
  const second = parseParcelText('【菜鸟驿站】河科大乾园商业街，取件码 12-3-4088、12-3-4090', 'kaiyuan')
  const merged = mergeParsedParcels(first, second)
  assert.equal(merged.added.length, 1)
  assert.equal(merged.added[0].code, '12-3-4090')
  assert.equal(merged.next.length, 2)
})

test('evaluateAfterClassParcels: 结合下课教学楼与宿舍判断顺路驿站，并在靠近时置顶附近驿站', () => {
  const items = parseParcelText(SAMPLE_PARCEL_SMS, 'kaiyuan')
  const dorm = MOCK_DORM_QIANYUAN_5
  const todaySessions: Sess[] = [
    {
      id: 'c1',
      name: '大学物理',
      room: '公教2-301',
      teacher: '王老师',
      day: 5,
      start: 3,
      end: 4,
      weeks: '1-16',
      no: 'PHY101',
      cat: 'req',
      kind: 'course',
      conflictIds: []
    }
  ]
  // 11:30 正在上第 3-4 节（11:50 下课）
  const inClassMs = new Date(2026, 11, 25, 11, 30, 0).getTime()
  const plan = evaluateAfterClassParcels({
    parcels: items,
    campusId: 'kaiyuan',
    todaySessions,
    dormOrigin: dorm,
    nowMs: inClassMs
  })

  assert.equal(plan.pendingCount, 4)
  assert.equal(plan.groups.length, 3)
  assert.ok(plan.dismissal)
  assert.equal(plan.dismissal.courseName, '大学物理')
  assert.equal(plan.dismissal.phase, 'in_class')
  assert.ok(plan.primaryGroup)
  assert.equal(plan.primaryGroup.poiId, 'poi-express-qianyuan-street')
  assert.equal(plan.primaryGroup.isOnTheWay, true)

  // 当实时 GPS 位于嘉园12号楼快递点门口时，应立即将嘉园驿站标记为 nearbyGroup 并排第一
  const jiayuanGroup = plan.groups.find((g) => g.poiId === 'poi-express-jiayuan')!
  assert.ok(jiayuanGroup.poi)
  const nearPlan = evaluateAfterClassParcels({
    parcels: items,
    campusId: 'kaiyuan',
    todaySessions,
    dormOrigin: dorm,
    userLocation: jiayuanGroup.poi.center,
    nowMs: inClassMs
  })
  assert.ok(nearPlan.nearbyGroup)
  assert.equal(nearPlan.nearbyGroup.poiId, 'poi-express-jiayuan')
  assert.equal(nearPlan.primaryGroup?.poiId, 'poi-express-jiayuan')

  const note = formatParcelNotification(nearPlan.primaryGroup!, nearPlan.dismissal, dorm.name)
  assert.ok(note.title.includes('嘉园快递点'))
  assert.ok(note.body.includes('极兔：6-2-1095'))
})

test('buildParcelDismissalSchedules & buildNativePushSchedules: 下课前 3 分钟生成 haust_parcel 常驻置顶通知', () => {
  const items = parseParcelText(SAMPLE_PARCEL_SMS, 'kaiyuan')
  const dorm = MOCK_DORM_QIANYUAN_5
  // 2026-12-25 是周五 (day=5)
  const nowMs = new Date(2026, 11, 25, 9, 0, 0).getTime()
  const table: CourseTable = {
    term: '2026-2027-1',
    courses: [
      {
        name: '高等数学A',
        teacher: '李老师',
        no: 'MATH101',
        slots: [
          { weekday: 5, periods: [3, 4], weeks: '1-18', room: '公教2-205' }
        ]
      }
    ],
    labs: [],
    practice: []
  }

  const parcelOnly = buildParcelDismissalSchedules({
    parcels: items,
    prefs: { autoAfterClassNotify: true, leadMinutesBeforeEnd: 3 },
    table,
    currentWeek: 12,
    campusId: 'kaiyuan',
    dormOrigin: dorm,
    nowMs
  })
  assert.equal(parcelOnly.length, 1)
  assert.equal(parcelOnly[0].ongoing, true)
  assert.ok(parcelOnly[0].body.includes('12-3-4088'))
  assert.ok(parcelOnly[0].body.includes('高等数学A'))

  const allSchedules = buildNativePushSchedules(
    {
      table,
      currentWeek: 12,
      exams: [],
      chaoxingDash: null,
      dormElectricity: null,
      airconElectricity: null,
      parcels: items,
      parcelPrefs: { autoAfterClassNotify: true, leadMinutesBeforeEnd: 3 },
      campusId: 'kaiyuan',
      dormOrigin: dorm
    },
    DEFAULT_NATIVE_PUSH_PREFS,
    nowMs
  )
  const parcelPush = allSchedules.find((s) => s.channel === 'haust_parcel')
  assert.ok(parcelPush)
  assert.equal(parcelPush.route, 'parcels')
  assert.equal(parcelPush.ongoing, true)

  // 开启全局推送时同样正常共存
  const enabledSchedules = buildNativePushSchedules(
    {
      table,
      currentWeek: 12,
      exams: [],
      chaoxingDash: null,
      dormElectricity: null,
      airconElectricity: null,
      parcels: items,
      parcelPrefs: { autoAfterClassNotify: true, leadMinutesBeforeEnd: 3 },
      campusId: 'kaiyuan',
      dormOrigin: dorm
    },
    { ...DEFAULT_NATIVE_PUSH_PREFS, enabled: true },
    nowMs
  )
  assert.ok(enabledSchedules.some((s) => s.channel === 'haust_parcel' && s.ongoing === true))
})

test('Android NotificationListenerService 配置正确（exported=true + BIND_NOTIFICATION_LISTENER_SERVICE + 插件注册）', () => {
  const manifest = readFileSync(new URL('../../../mobile/android/app/src/main/AndroidManifest.xml', import.meta.url), 'utf8')
  const mainAct = readFileSync(new URL('../../../mobile/android/app/src/main/java/cn/edu/haust/campusassistant/MainActivity.java', import.meta.url), 'utf8')
  const serviceBlock = /<service[\s\S]*?\.ParcelNotificationListener[\s\S]*?<\/service>/.exec(manifest)?.[0] || ''
  assert.ok(serviceBlock.includes('android:exported="true"'), 'NotificationListenerService must be exported=true for system_server to bind')
  assert.ok(serviceBlock.includes('android.permission.BIND_NOTIFICATION_LISTENER_SERVICE'))
  assert.ok(mainAct.includes('registerPlugin(ParcelImportPlugin.class)'))
})
