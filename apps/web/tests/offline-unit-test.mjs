import assert from 'node:assert/strict'
import vm from 'node:vm'
import { registerHooks } from 'node:module'
import desktopClassrooms from '../../desktop/src/lib/adapters/classrooms.js'
import desktopChargers from '../../desktop/src/lib/chargers/zzsx.js'
import desktopCard from '../../desktop/src/lib/adapters/card.js'
import desktopEams from '../../desktop/src/lib/adapters/eams.js'
import { fetchCard } from '../src/android/lib/card.ts'
import {
  fetchList,
  fetchListFast,
  fetchBody,
  fetchBodyFast,
  isDecorativeNoticeImage,
  parseJwcListHtml,
  parseCollegeListHtml,
  parseNoticeBodyHtml,
  toWebVpnUrl,
  toDirectUrl,
  buildCandidateUrls
} from '../src/android/lib/notices.ts'
import {
  COLLEGES,
  MAX_SUBSCRIBED_COLLEGES,
  SUBSCRIBED_COLLEGES_KEY,
  readSubscribedColleges,
  sanitizeCollegeIds,
  writeSubscribedColleges
} from '../src/college-notices.ts'
import { createCloudPaymentSession } from '../../desktop/src/lib/aircon-session.mjs'
import {
  NOTICE_DB_NAME,
  NOTICE_DB_VERSION,
  WebVpnAuthError,
  collectIncrementalPages,
  getAllNotices,
  getCachedNoticeBody,
  normalizeNoticeKey,
  saveNoticeBody,
  upsertNotices
} from '../src/notice-db.ts'
import {
  CHAOXING_MANUAL_DONE_TTL_MS,
  ChaoxingRiskError,
  buildChaoxingTodos,
  createChaoxingCourseLoader,
  enrichChaoxingDashboard,
  fetchChaoxingActivities,
  fetchChaoxingActivitiesFast,
  fetchChaoxingDashboard,
  fetchChaoxingProgress,
  fetchChaoxingProgressFast,
  filterByIgnoredCourses,
  getChaoxingActivityKey,
  getChaoxingExamKey,
  getChaoxingTodoKey,
  getChaoxingWorkKey,
  hasActiveChaoxingExam,
  isChaoxingExamInProgress,
  isChaoxingLoginUrl,
  isNonTaskChaoxingActivity,
  matchChaoxingCourseToTimetable,
  mergeChaoxingExams,
  mergeDashboardCache,
  normalizeChaoxingDownloadHistory,
  parseChaoxingMaterialsHtml,
  parseCourseListJson,
  parseLeftTimeMinutes,
  pruneChaoxingManualDone,
  resolveChaoxingMaterialDownload,
  shouldBlockChaoxingSilentRelogin
} from '../src/android/lib/chaoxing.ts'
import { authPageScript, classifyAuthError, classifyAuthRisk } from '../src/android/lib/auth-flow.ts'
import {
  CHAOXING_LAST_ACCOUNT_KEY,
  classifyChaoxingQrStatus,
  driveChaoxingAuth,
  isChaoxingDestination,
  readChaoxingAccount,
  rememberChaoxingAccount
} from '../src/android/lib/chaoxing-auth.ts'
import { buildApkDownloadUrls, buildManifestUrls, isUpdateRepoConfigured } from '../src/update-config.ts'
import { blocksSchoolAutoLogin, classifySchoolPage } from '../src/android/lib/eams.ts'
import {
  fetchRemoteSponsors,
  parseSponsorRoster,
  readCachedSponsors
} from '../src/sponsors-remote.ts'
import { compareSemver, pickBestRelease, shouldAutoCheckToday } from '../src/updater.ts'
import { hasExistingUserConfig, readChaoxingSnapshot } from '../src/snapshot.ts'

async function testRefreshAdapters() {
  const heldQueue = (await import('../src/android/lib/engine-queue.ts')).createEngineQueue()
  const running = Promise.withResolvers()
  const order = []
  const active = heldQueue.enqueue(() => running.promise)
  const ordinary = heldQueue.enqueue(async () => order.push('normal'))
  const recovery = heldQueue.enqueue(async () => order.push('recovery'), 'low', 'notice-recovery')
  heldQueue.promote('notice-recovery', 'high')
  running.resolve()
  await Promise.all([active, ordinary, recovery])
  assert.deepEqual(order, ['recovery', 'normal'])

  for (const adapter of [fetchCard, desktopCard.fetchCard]) {
    const result = await adapter({
      load: async (url, timeout) => {
        assert.equal(timeout, 12000)
        return url
      },
      waitFor: async (script, timeout, interval) => {
        assert.deepEqual([timeout, interval], [12000, 300])
        const run = (innerText) => vm.runInNewContext(script, { document: { body: { innerText } }, location: { href: desktopCard.URL_INDEX } })
        assert.equal(run('校园卡余额 -元'), false)
        return run('校园卡余额 0.00元')
      },
      run: async () => assert.fail('a recognized balance must not trigger another eval')
    })
    assert.equal(result.balance, '0.00')
  }
  const desktopExam = await desktopEams.fetchExams({
    load: async (url) => url,
    waitFor: async (script) => vm.runInNewContext(script, {
      document: { body: { innerText: '暂无考试安排' }, querySelectorAll: () => [], querySelector: () => null }
    })
  })
  assert.deepEqual(desktopExam.exams, [])
  assert.equal(desktopExam.error, undefined)

  const slowNotice = Promise.withResolvers()
  const notice = { source: 'news', id: '555', title: '校园通知', url: 'https://news.haust.edu.cn/info/1001/555.htm' }
  const noticeResult = await fetchBodyFast({
    getCookies: async () => 'fixture=1',
    get: async (url) => url === notice.url ? slowNotice.promise : {
      status: 200, url, data: '<div id="vsb_content"><h1>校园通知</h1><p>备用线路正文</p></div>'
    }
  }, notice)
  assert.match(noticeResult.text, /备用线路正文/)
  slowNotice.resolve({ status: 500, url: notice.url, data: '' })

  let catalogRequests = 0
  const firstCatalog = Promise.withResolvers()
  const catalog = createChaoxingCourseLoader({
    get: async (url) => {
      catalogRequests += 1
      if (catalogRequests === 1) await firstCatalog.promise
      return { status: 200, url, data: JSON.stringify({ channelList: [] }) }
    }
  })
  const oldCatalog = catalog.load()
  assert.equal(oldCatalog, catalog.load())
  catalog.reset()
  const newCatalog = await catalog.load()
  firstCatalog.resolve()
  await oldCatalog
  assert.equal(await catalog.load(), newCatalog)
  assert.equal(catalogRequests, 2)
  await enrichChaoxingDashboard({ works: [], exams: [] }, async () => assert.fail('empty dashboard needs no catalog'))

  const roomState = 'https://h5cloud.17wanxiao.com:18443/CloudPayment/user/getRoomState.do'
  const paymentRequest = Promise.withResolvers()
  const paymentStarted = Promise.withResolvers()
  let payments = 0
  const payment = createCloudPaymentSession(async (url, headers) => {
    if (url.includes('selectPayProject')) return { status: 200, data: '', setCookies: 'SESSION=fixture; Path=/CloudPayment' }
    if (url.includes('checkRoomCount')) return { status: 200, data: '' }
    payments += 1
    assert.match(headers.Cookie, /SESSION=fixture/)
    if (payments === 1) {
      paymentStarted.resolve()
      return paymentRequest.promise
    }
    return { status: 200, data: 'fresh' }
  })
  const oldPayment = payment(roomState)
  assert.equal(payment(roomState), oldPayment)
  await paymentStarted.promise
  payment.reset()
  const newPayment = payment(roomState)
  paymentRequest.resolve({ status: 200, data: 'old', setCookies: 'SESSION=old; Path=/CloudPayment' })
  assert.equal((await oldPayment).status, 401)
  assert.deepEqual(await newPayment, { status: 200, data: 'fresh' })
  assert.equal(payments, 2)

  const { createDormElectricityService } = await import('../src/android/lib/dorm-electricity.ts')
  const csrfStarted = Promise.withResolvers()
  const oldCsrf = Promise.withResolvers()
  let csrfCalls = 0
  const dorm = createDormElectricityService({}, {
    post: async (url, _body, headers) => {
      if (url.endsWith('/Csrf')) {
        if (++csrfCalls === 1) {
          csrfStarted.resolve()
          return oldCsrf.promise
        }
        return { status: 200, data: 'new-csrf' }
      }
      assert.equal(headers['x-csrfToken'], 'new-csrf')
      return { status: 503, data: '' }
    },
    ensureSession: async () => assert.fail('a transport error must not trigger reauthentication')
  })
  const dormQuery = { stage: 'areas' }
  const oldDorm = dorm.listRooms(dormQuery)
  const joinedDorm = dorm.listRooms(dormQuery)
  await csrfStarted.promise
  dorm.resetSession()
  oldCsrf.resolve({ status: 200, data: 'old-csrf' })
  for (const result of await Promise.all([oldDorm, joinedDorm])) assert.match(result.message, /会话已重置/)
  assert.match((await dorm.listRooms(dormQuery)).message, /503/)
  assert.equal(csrfCalls, 2)

  const slots = { campus: '开元校区', building: '公教1', date: '2026-12-09', weekOfSemester: '14', weekday: 3,
    startDateOfWeek: '2026-12-07', endDateOfWeek: '2026-12-13', force: true }
  const classroomBody = JSON.stringify({ code: 200, data: { records: [], pages: 1 } })
  let desktopLoads = 0
  let desktopReads = 0
  const desktopSlots = Promise.withResolvers()
  const desktopEngine = {
    load: async (url) => { desktopLoads += 1; return url },
    waitFor: async () => JSON.stringify({ token: 'desktop-fixture' }),
    requestClassroom: async () => {
      if (++desktopReads === 5) desktopSlots.resolve()
      await desktopSlots.promise
      return { status: 200, text: classroomBody }
    }
  }
  const desktopRun = desktopClassrooms.fetchClassroomFreeDay(desktopEngine, slots)
  assert.equal(desktopClassrooms.fetchClassroomFreeDay(desktopEngine, slots), desktopRun)
  assert.deepEqual((await desktopRun).rooms, [])
  assert.deepEqual([desktopLoads, desktopReads], [1, 5])
  desktopClassrooms.resetClassroomCache()

  const chargerPages = []
  const chargerBatch = Promise.withResolvers()
  const chargerData = (page) => ({ code: 200, count: 7, data: page === 4 ? [7] : [page * 2 - 1, page * 2] })
  const chargers = await desktopChargers.fetchRaw({ limit: 2 }, { lat: 0, lng: 0 }, 100, {
    post: async (_url, { page }, options) => {
      assert.deepEqual([options.timeoutMs, options.retries], [6500, 2])
      chargerPages.push(page)
      if (page === 4) chargerBatch.resolve()
      if (page > 1) await chargerBatch.promise
      return chargerData(page)
    }
  })
  assert.deepEqual(chargerPages, [1, 2, 3, 4])
  assert.deepEqual(chargers.rows, [1, 2, 3, 4, 5, 6, 7])

  // Exercise the actual Android facade with native plugin fixtures and Vite-style TS resolution.
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const store = new Map()
  const storage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
    key: (index) => [...store.keys()][index] ?? null,
    get length() { return store.size }
  }
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage })
  storage.setItem('haust.school.session-account', 'fixture')
  let current = 'https://jwgl-haust-edu-cn-s.haust.edu.cn/eams/homeExt.action'
  const loads = []
  let directCalls = 0
  let nativeReads = 0
  let chargerReads = 0
  const rejectedSlots = Promise.withResolvers()
  const oldSlotsStarted = Promise.withResolvers()
  const oldSlots = Promise.withResolvers()
  let blockClassrooms = false
  const plugins = {
    SchoolCredentials: { read: async () => ({ username: 'fixture', password: 'synthetic' }) },
    DeviceAuth: {
      load: async () => ({ value: null }),
      save: async () => {},
      clear: async () => {}
    },
    SchoolBrowser: {
      currentUrl: async () => ({ url: current }),
      load: async ({ url }) => { loads.push(url); current = url; return { url } },
      eval: async ({ js }) => ({ value: vm.runInNewContext(js, {
        location: new URL(current),
        URLSearchParams,
        document: {
          readyState: 'complete', cookie: 'semester.id=42',
          body: { innerText: current.includes('stdExamTable') ? '暂无考试安排' : '' },
          querySelector: () => null, querySelectorAll: () => []
        },
        localStorage: { getItem: () => 'classroom-fixture' }
      }) }),
      casTokenLogin: async () => { directCalls += 1; return { status: 200, data: '{"idToken":"direct-fixture"}' } },
      clearWebCache: async () => ({ ok: true })
    }
  }
  globalThis.__haustRefreshFixture = {
    plugins,
    http: {
      get: async ({ url, headers }) => {
        if (url?.endsWith('/Home/QueryScore')) {
          return { status: 200, data: '<div>立定跳远：2.22m</div><div>身高：1.75</div><div>体重：65</div>' }
        }
        nativeReads += 1
        if (blockClassrooms) {
          oldSlotsStarted.resolve()
          await oldSlots.promise
        }
        if (headers['X-Id-Token'] === 'direct-fixture') {
          if (nativeReads === 5) rejectedSlots.resolve()
          await rejectedSlots.promise
          return { status: 403, data: '' }
        }
        assert.equal(headers['X-Id-Token'], 'classroom-fixture')
        return { status: 200, data: classroomBody }
      },
      request: async ({ url }) => {
        // 充电后端：注册 + 站点列表（fixture 只有一条 zzsx 站点）
        if (url.endsWith('/devices/register')) {
          return { status: 200, data: { deviceToken: 'cc_dev_' + 'f'.repeat(43), userId: 199 } }
        }
        if (url.includes('/stations')) {
          chargerReads += 1
          const connectors = Array.from({ length: 10 }, (_, i) => ({
            connectorId: String(i), status: 'CHARGING', elapsedMinutes: i * 10
          }))
          return {
            status: 200,
            data: {
              ageSec: 15, stale: false, total: 1, totalPorts: 10, freePorts: 0, chargingPorts: 10,
              items: [{
                provider: 'zzsx', stationId: 'SGR00000322', name: '河科大开元校区乾园8', areaId: '27',
                zone: 'north', totalPorts: 10, freePorts: 0, chargingPorts: 10,
                lat: 34.601311, lng: 112.42863, distanceMeters: 65, online: true,
                maxElapsedMinutes: 90, connectors,
                jump: { name: '中州充电', appId: 'wx' + '0'.repeat(16) }
              }]
            }
          }
        }
        throw new Error('unexpected ' + url)
      }
    }
  }
  const fixtureModule = 'data:text/javascript,' + encodeURIComponent(
    "const fixture = globalThis.__haustRefreshFixture; export const registerPlugin = name => fixture.plugins[name] || {}; " +
    "export const CapacitorHttp = fixture.http; export const ExceptionCode = { Unimplemented: 'UNIMPLEMENTED' };"
  )
  const hook = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === '@capacitor/core' && context.parentURL?.includes('/src/android/')) {
        return { url: fixtureModule, shortCircuit: true }
      }
      if (specifier.startsWith('.') && !/\.[cm]?[jt]s$/.test(specifier)) {
        try { return nextResolve(specifier, context) } catch (error) {
          if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error
          return nextResolve(specifier + '.ts', context)
        }
      }
      return nextResolve(specifier, context)
    }
  })
  try {
    const { androidApi } = await import('../src/android/api.ts')
    plugins.SchoolBrowser.cookies = async () => ({ cookies: 'offline-fixture' })
    const fitness = await androidApi.syncFitness()
    delete plugins.SchoolBrowser.cookies
    assert.equal(fitness.ok, true)
    assert.deepEqual(fitness.data.records[0].metrics.map(m => m.rawValue), ['222 cm', '175 cm', '65 kg'])
    const exams = await androidApi.refreshExams()
    assert.deepEqual(exams.exams, [])
    assert.equal(loads.length, 1)
    assert.match(loads[0], /stdExamTable!examTable\.action\?.*semester\.id=42/)
    const first = androidApi.classroomFree(slots)
    assert.equal(androidApi.classroomFree(slots), first)
    assert.deepEqual((await first).rooms, [])
    assert.deepEqual([directCalls, nativeReads, loads.length], [1, 10, 2])
    assert.match(loads[1], /idle-classroom/)
    const chargerData = await androidApi.refreshChargers()
    assert.equal(chargerData.rawDevices, 1)
    assert.equal(chargerData.rows.length, 1)
    assert.equal(chargerData.rows[0].free, 0)
    assert.equal(chargerData.rows[0].total, 10)
    assert.equal(chargerData.rows[0].connectors[0].connectorId, '0')
    assert.equal(chargerData.rows[0].zoneLabel, '北区')
    assert.equal(chargerReads, 1)

    blockClassrooms = true
    const oldClassroom = androidApi.classroomFree(slots)
    await oldSlotsStarted.promise
    const schoolKeys = ['haust.cache.courses', 'haust.cache.grades', 'haust:fitness:lastUrl',
      'haust:schedule:edits:v1', 'haust.grades.draft.v1', 'haust:home_snapshot_v1', 'hekehui:gpa:courses:v1']
    for (const key of schoolKeys) storage.setItem(key, 'old fixture')
    storage.setItem('haust:dau_enabled_v1', '0')
    await androidApi.clearCache()
    for (const key of schoolKeys) assert.equal(storage.getItem(key), null, key)
    assert.equal(storage.getItem('haust:dau_enabled_v1'), '0')
    oldSlots.resolve()
    await assert.rejects(oldClassroom, { name: 'AbortError' })
    assert.equal(storage.getItem('haust.idle_classroom.day.v3'), null)
    assert.equal(storage.getItem('haust.idle_classroom.token.v1'), null)

    // Manual WebView sign-in has no verified username, even if both accounts display the same name.
    const accountKey = 'haust.school.session-account'
    const cachedGradesKey = 'haust.cache.grades'
    const paymentCookie = 'cwpay.haust.edu.cn'
    const schoolHome = 'https://jwgl-haust-edu-cn-s.haust.edu.cn/eams/homeExt.action'
    const casLogin = 'https://cas.haust.edu.cn/cas/login'
    const clearedHosts = []
    const tokenAccounts = []
    let overlayChecks = 0
    let credentialFills = 0
    let credentialClears = 0
    plugins.SchoolCredentials.clear = async () => {
      credentialClears += 1
      throw new Error('fixture key store unavailable')
    }
    plugins.SchoolBrowser.clearCookiesForHosts = async ({ hosts }) => {
      clearedHosts.push(...hosts.split(','))
      return { ok: true }
    }
    plugins.SchoolBrowser.open = async ({ url }) => {
      current = url.includes(paymentCookie) ? casLogin : schoolHome
      overlayChecks = 0
    }
    plugins.SchoolBrowser.isOpen = async () => ({ open: current === casLogin && overlayChecks++ === 0 })
    plugins.SchoolBrowser.close = async () => {}
    plugins.SchoolBrowser.cookies = async () => ({ cookies: '' })
    plugins.SchoolBrowser.load = async ({ url }) => {
      current = url.includes(paymentCookie) ? casLogin : url
      return { url: current }
    }
    plugins.SchoolBrowser.eval = async ({ js }) => {
      if (js.includes('setVal(pwd')) {
        credentialFills += 1
        return { value: 'no-form' }
      }
      return { value: JSON.stringify({ ok: true, url: current, name: '同名同学', week: 4 }) }
    }
    plugins.SchoolBrowser.casTokenLogin = async ({ username }) => {
      tokenAccounts.push(username)
      return { status: 401, data: '{}' }
    }
    storage.setItem(accountKey, 'fixture')
    storage.setItem('haust.cache.session', JSON.stringify({ loggedIn: true, studentName: '同名同学' }))
    storage.setItem(cachedGradesKey, JSON.stringify({ fixture: 'account-A' }))
    assert.equal((await androidApi.login()).loggedIn, true)
    assert.equal(await androidApi.authorizeDormElectricity(), false)
    assert.deepEqual(tokenAccounts, [], '手动切号后，即使旧密钥未删除也不能用于电费换令牌')
    assert.equal(credentialFills, 0, '电费静默和交互授权均不能自动填旧账号')
    assert.equal(credentialClears, 1, '应清理来源身份未核实的旧记住密码')
    assert.equal(storage.getItem(cachedGradesKey), null, '同名账号也必须清掉旧成绩')
    assert.ok(clearedHosts.includes(paymentCookie), '手动切号前必须清掉旧支付 Cookie')

    storage.setItem(accountKey, 'fixture')
    assert.equal(await androidApi.authorizeDormElectricity(), false)
    assert.deepEqual(tokenAccounts, ['fixture'], '身份明确匹配时应继续支持电费续登')

  } finally {
    hook.deregister()
    delete globalThis.__haustRefreshFixture
    if (previousStorage) Object.defineProperty(globalThis, 'localStorage', previousStorage)
    else delete globalThis.localStorage
  }
}

async function runTests() {
  assert.equal(COLLEGES.length, 30)
  assert.equal(new Set(COLLEGES.map(({ id }) => id)).size, 30)
  for (const college of COLLEGES) {
    const url = new URL(college.listUrl)
    assert.equal(url.protocol, 'https:')
    assert.match(url.hostname, /^[a-z0-9-]+\.haust\.edu\.cn$/)
    assert.equal(url.hostname, college.host)
  }
  assert.equal(MAX_SUBSCRIBED_COLLEGES, 5)
  const collegeIds = [' jd ', 'jd', 'unknown', 'cl', 'ng', 'dx', 'wl', 'ty']
  const cleanCollegeIds = ['jd', 'cl', 'ng', 'dx', 'wl']
  assert.deepEqual(sanitizeCollegeIds(collegeIds), cleanCollegeIds)
  assert.deepEqual(sanitizeCollegeIds('jd'), [])
  const subscriptionStorage = new Map()
  const collegeStorage = {
    getItem: (key) => subscriptionStorage.get(key) ?? null,
    setItem: (key, value) => subscriptionStorage.set(key, value)
  }
  assert.deepEqual(readSubscribedColleges(collegeStorage), [])
  assert.deepEqual(writeSubscribedColleges(collegeIds, collegeStorage), cleanCollegeIds)
  assert.deepEqual(readSubscribedColleges(collegeStorage), cleanCollegeIds)
  assert.deepEqual(writeSubscribedColleges([], collegeStorage), [])
  assert.deepEqual(readSubscribedColleges(collegeStorage), [])
  collegeStorage.setItem(SUBSCRIBED_COLLEGES_KEY, 'invalid JSON')
  assert.deepEqual(readSubscribedColleges(collegeStorage), [])

  // 1. card.ts: 落地到登录页应立刻抛出 NO_SESSION
  await assert.rejects(
    () =>
      fetchCard({
        load: async () => 'https://cas-haust-edu-cn-s.haust.edu.cn/cas/login?service=...',
        waitFor: async () => {
          throw new Error('should not wait after login redirect')
        },
        run: async () => {
          throw new Error('should not run after login redirect')
        }
      }),
    (err) => err && err.code === 'NO_SESSION'
  )

  // 2. card.ts: load-error 快速失败（非 NO_SESSION）
  await assert.rejects(
    () =>
      fetchCard({
        load: async () => 'load-error:-2:ERR_INTERNET_DISCONNECTED',
        waitFor: async () => false,
        run: async () => '{}'
      }),
    (err) => err && err.code !== 'NO_SESSION'
  )

  // 3. card.ts: 正文渲染出登录页时应抛出 NO_SESSION
  await assert.rejects(
    () =>
      fetchCard({
        load: async () => 'https://i-haust-edu-cn-s.haust.edu.cn/main.html#/Index',
        waitFor: async () => false,
        run: async () =>
          JSON.stringify({
            balance: null,
            isLogin: true,
            url: 'https://cas.haust.edu.cn/cas/login',
            context: ''
          })
      }),
    (err) => err && err.code === 'NO_SESSION'
  )

  // 4. card.ts: 正常返回余额
  const cardRes = await fetchCard({
    load: async () => 'https://i-haust-edu-cn-s.haust.edu.cn/main.html#/Index',
    waitFor: async () =>
      JSON.stringify({
        balance: '128.50',
        isLogin: false,
        url: 'https://i-haust-edu-cn-s.haust.edu.cn/main.html#/Index',
        context: '校园卡余额 128.50元'
      })
  })
  assert.equal(cardRes.balance, '128.50')

  // 5. notices.ts: 全部通知源失败时必须抛错，不能返回空数组
  await assert.rejects(
    () =>
      fetchList({
        load: async () => 'load-error:-2:ERR_NAME_NOT_RESOLVED',
        run: async () => '',
        waitFor: async () => ''
      }),
    /全部通知源抓取失败/
  )

  // 6. notices.ts: PORTAL 异步启动 + waitFor 取数正常，且自动为教务处匹配镜像
  let portalStarted = false
  const listRes = await fetchList({
    load: async (url) => url,
    run: async (js) => {
      if (js.includes('__haustPortalNotices')) {
        assert.ok(js.includes('new XMLHttpRequest()'), 'PORTAL_LIST_START_JS must use async XHR for WebVPN hook')
        assert.ok(!js.includes(', false)'), 'PORTAL_LIST_START_JS must not use synchronous XHR')
        portalStarted = true
        return 'started'
      }
      if (js.includes("source: 'jwc'")) {
        return JSON.stringify([
          {
            source: 'jwc',
            sourceName: '教务处',
            id: '101',
            title: '关于期末考试安排的通知',
            date: '2026-11-20',
            dept: '教务处',
            url: 'https://jwc-haust-edu-cn-s.haust.edu.cn/info/101.htm'
          }
        ])
      }
      return JSON.stringify([])
    },
    waitFor: async () => {
      assert.equal(portalStarted, true)
      return JSON.stringify({
        done: true,
        okCount: 1,
        items: [
          {
            source: 'school',
            sourceName: '全校通知',
            id: '201',
            title: '关于期末考试安排的通知',
            date: '2026-11-21',
            dept: '校办',
            url: 'https://www.haust.edu.cn/info/201.htm'
          }
        ]
      })
    }
  })
  assert.equal(listRes.items.length, 2)
  const jwcItem = listRes.items.find((x) => x.source === 'jwc')
  assert.equal(jwcItem.mirrorUrl, 'https://www.haust.edu.cn/info/201.htm')

  // Android 隐藏 WebView 注入的学院列表脚本：静态/动态链接、日期、翻页和故障隔离。
  const jd = COLLEGES.find(({ id }) => id === 'jd')
  const ng = COLLEGES.find(({ id }) => id === 'ng')
  const cl = COLLEGES.find(({ id }) => id === 'cl')
  const jdNext = 'https://jd.haust.edu.cn/xwtz/tzgg/2.htm'
  const collegeLink = (href, title, date, tag = 'li') => {
    const row = { innerText: `${title} ${date}`, matches: () => false }
    return {
      getAttribute: () => href,
      title: '',
      textContent: title,
      parentElement: row,
      closest: () => tag === 'div' ? null : row
    }
  }
  const collegePages = new Map([
    [jd.listUrl, [
      collegeLink('../info/1001/1.htm', '首页', ''),
      collegeLink('../info/1001/1.htm', '机电学院公告一', '2026-1-2'),
      collegeLink('list.jsp?wbnewsid=1', '重复的动态链接', '2026-1-2')
    ]],
    [jdNext, [
      collegeLink('http://jd.haust.edu.cn/info/1001/2.htm', '机电学院公告二', '2026/2/3', 'tr'),
      collegeLink('/info/1001/3.htm', '机电学院公告三', '2026.3.4', 'div')
    ]],
    [ng.listUrl, [
      collegeLink('article.jsp?urltype=news.NewsContentUrl&wbnewsid=4', '农业装备学院公告四', '2026年4月5日'),
      collegeLink('/info/1037/5.htm', '农业装备学院公告五', '5-6')
    ]]
  ])
  const collegeLoads = []
  let collegePageUrl
  const collegeEngine = {
    load: async (url) => {
      collegeLoads.push(url)
      if (url === cl.listUrl) throw new Error('timeout')
      collegePageUrl = url
      return url
    },
    run: async (js) => {
      if (js.includes('__haustPortalNotices')) return 'started'
      if (js.includes("source: 'jwc'")) return JSON.stringify([jwcItem])
      const links = js.includes('const next =') ? (
        collegePageUrl === jd.listUrl ? [collegeLink('tzgg/2.htm', '下一页', '')] : []
      ) : collegePages.get(collegePageUrl)
      return vm.runInNewContext(js, {
        URL,
        location: new URL(collegePageUrl),
        document: { querySelectorAll: () => links }
      })
    },
    waitFor: async () => ({ okCount: 2, items: [
      { source: 'school', id: '201', title: '全校通知测试' },
      { source: 'news', id: '202', title: '校园新闻测试' }
    ] })
  }
  const coreKeys = ['school:201', 'news:202', 'jwc:101']
  const coreList = await fetchList(collegeEngine, { existingKeys: coreKeys })
  const coreLoads = collegeLoads.splice(0)
  assert.equal(coreLoads.length, 2)
  assert.deepEqual(coreList.items.map(({ source }) => source).sort(), ['jwc', 'news', 'school'])
  const subscribedList = await fetchList(collegeEngine, {
    existingKeys: coreKeys,
    collegeIds: ['jd', 'cl', 'ng', 'jd', 'unknown']
  })
  assert.deepEqual(collegeLoads.splice(0), [...coreLoads, jd.listUrl, jdNext, cl.listUrl, ng.listUrl])
  const jdItems = subscribedList.items.filter(({ source }) => source === 'jd').reverse()
  assert.deepEqual(jdItems.map(({ date, url }) => [date, url]), [
    ['2026-01-02', 'https://jd.haust.edu.cn/info/1001/1.htm'],
    ['2026-02-03', 'https://jd.haust.edu.cn/info/1001/2.htm'],
    ['2026-03-04', 'https://jd.haust.edu.cn/info/1001/3.htm']
  ])
  assert.equal(jdItems[0].sourceName, jd.shortName)
  assert.equal(jdItems[0].dept, jd.fullName)
  const ngItems = subscribedList.items.filter(({ source }) => source === 'ng')
  assert.equal(ngItems.find(({ id }) => id === '4').date, '2026-04-05')
  assert.equal(ngItems.find(({ id }) => id === '1037_5').date, `${new Date().getFullYear()}-05-06`)
  await fetchList(collegeEngine, { existingKeys: [...coreKeys, 'jd:1001_1'], collegeIds: ['jd'] })
  assert.deepEqual(collegeLoads.splice(0), [...coreLoads, jd.listUrl])

  const publicBodyUrl = jdItems[0].url
  const collegeBody = await fetchBody({
    load: async (url) => {
      collegeLoads.push(url)
      return url
    },
    run: async (js) => {
      const domEl = (tag, attrs = {}, children = []) => ({
        nodeType: 1,
        localName: tag,
        attributes: Object.entries(attrs).map(([name, value]) => ({ name, value })),
        childNodes: children
      })
      const domText = (value) => ({ nodeType: 3, nodeValue: value })
      return vm.runInNewContext(js, {
        location: new URL(publicBodyUrl),
        URL,
        document: {
          documentElement: domEl('html', {}, [
            domEl('head', {}, [domEl('title', {}, [domText('机电工程学院')])]),
            domEl('body', {}, [
              domEl('header', { class: 'site-header' }, [domEl('a', {}, [domText('统一身份认证')])]),
              domEl('div', { id: 'vsb_content' }, [
                domEl('h1', {}, [domText(jdItems[0].title)]),
                domEl('p', {}, [domText('学院公告正文')])
              ])
            ])
          ])
        }
      })
    }
  }, { ...jdItems[0], url: publicBodyUrl.replace('https:', 'http:') })
  assert.deepEqual(collegeLoads, [publicBodyUrl])
  assert.equal(collegeBody.sourceUrl, publicBodyUrl)
  assert.equal(collegeBody.text, '学院公告正文')

  // 7. notices.ts: 校内域名 <-> WebVPN 代理域名双向转换
  assert.equal(
    toWebVpnUrl('http://jwc.haust.edu.cn/info/1001/2026.htm'),
    'https://jwc-haust-edu-cn-s.haust.edu.cn/info/1001/2026.htm'
  )
  assert.equal(
    toWebVpnUrl('https://cl.haust.edu.cn/index/tzgg.htm'),
    'https://cl-haust-edu-cn-s.haust.edu.cn/index/tzgg.htm'
  )
  assert.equal(
    toWebVpnUrl('https://cas.haust.edu.cn/cas/login'),
    'https://cas.haust.edu.cn/cas/login'
  )
  assert.equal(
    toDirectUrl('https://jwc-haust-edu-cn-s.haust.edu.cn/tzgg.htm'),
    'https://jwc.haust.edu.cn/tzgg.htm'
  )
  assert.deepEqual(buildCandidateUrls('https://jwc.haust.edu.cn/tzgg.htm', false), [
    'https://jwc.haust.edu.cn/tzgg.htm',
    'https://jwc-haust-edu-cn-s.haust.edu.cn/tzgg.htm'
  ])

  // 8. notices.ts: 非校园网下教务处直连失败(load-error)自动回退 WebVPN 拉取列表与正文并转换资源链接
  const loadedUrls = []
  const vpnListRes = await fetchList({
    load: async (url) => {
      loadedUrls.push(url)
      if (url.includes('://jwc.haust.edu.cn/') || url.includes('://cl.haust.edu.cn/')) {
        return 'load-error:-2:ERR_CONNECTION_TIMED_OUT'
      }
      return url
    },
    run: async (js) => {
      if (js.includes('__haustPortalNotices')) return 'started'
      if (js.includes("source: 'jwc'")) {
        return JSON.stringify([
          {
            source: 'jwc',
            sourceName: '教务处',
            id: '888',
            title: '关于选课的通知',
            date: '2026-11-22',
            dept: '教务处',
            url: 'http://jwc.haust.edu.cn/info/1001/888.htm'
          }
        ])
      }
      return JSON.stringify([])
    },
    waitFor: async () => JSON.stringify({ done: true, okCount: 0, items: [] })
  })
  assert.ok(loadedUrls.includes('https://jwc-haust-edu-cn-s.haust.edu.cn/tzgg.htm'))
  assert.equal(vpnListRes.items.length, 1)

  let bodyReferer = ''
  const vpnBodyRes = await fetchBody(
    {
      load: async (url, _timeout, referer) => {
        if (url.includes('://jwc.haust.edu.cn/')) return 'load-error:-2:ERR_CONNECTION_TIMED_OUT'
        bodyReferer = referer || ''
        return url
      },
      run: async () =>
        JSON.stringify({
          title: '关于选课的通知',
          text: '请按时完成选课。',
          imgs: ['http://jwc.haust.edu.cn/_upload/a.png'],
          attachments: [{ name: '选课手册.pdf', url: 'https://jwc.haust.edu.cn/_upload/guide.pdf' }],
          date: '2026-11-22',
          url: 'https://jwc-haust-edu-cn-s.haust.edu.cn/info/1001/888.htm',
          pageType: 'article',
          articleMatch: true
        })
    },
    {
      source: 'jwc',
      sourceName: '教务处',
      id: '888',
      title: '关于选课的通知',
      date: '2026-11-22',
      dept: '教务处',
      url: 'http://jwc.haust.edu.cn/info/1001/888.htm'
    }
  )
  assert.equal(vpnBodyRes.failure, undefined)
  assert.equal(bodyReferer, 'https://jwc-haust-edu-cn-s.haust.edu.cn/tzgg.htm')
  assert.equal(vpnBodyRes.imgs[0], 'https://jwc-haust-edu-cn-s.haust.edu.cn/_upload/a.png')
  assert.equal(vpnBodyRes.attachments[0].url, 'https://jwc-haust-edu-cn-s.haust.edu.cn/_upload/guide.pdf')

  // 9. aircon-session.mjs: 显式透传 Set-Cookie: JSESSIONID 与移动端请求头
  const airconCalls = []
  const airconSession = createCloudPaymentSession(async (url, headers) => {
    airconCalls.push({ url, headers })
    if (url.includes('selectPayProject.do')) {
      assert.ok(url.includes('payProId=4620'))
      return {
        status: 200,
        data: '<html>ok</html>',
        location: '',
        setCookies: ['JSESSIONID=TEST_SID_123; Path=/CloudPayment; HttpOnly']
      }
    }
    assert.equal(headers.Cookie, 'JSESSIONID=TEST_SID_123')
    assert.equal(headers['X-Requested-With'], 'XMLHttpRequest')
    assert.ok(headers.Referer && headers.Referer.includes('selectPayProject.do'))
    assert.ok(headers['User-Agent'] && headers['User-Agent'].includes('SuperApp'))
    if (url.includes('checkRoomCount.do')) {
      return { status: 200, data: '{"code":"SUCCESS"}', location: '', setCookies: [] }
    }
    return { status: 200, data: '{"returncode":"100","quantity":"42.5","quantityunit":"度"}', location: '', setCookies: [] }
  })
  const airconRes = await airconSession(
    'https://h5cloud.17wanxiao.com:18443/CloudPayment/user/getRoomState.do?payProId=4620&schoolcode=1007&businesstype=2&roomverify=12345'
  )
  assert.equal(airconRes.status, 200)
  assert.equal(airconCalls.length, 3)

  // 10. aircon-session.mjs: 直连无 Set-Cookie 时走 bootstrapBrowser 并透传失败阶段与状态码
  const failedSession = createCloudPaymentSession(
    async () => ({ status: 502, data: 'Bad Gateway', location: '', setCookies: [] }),
    async () => ({ cookies: '', mode: 'default-cookie-backup', httpStatus: 502, error: 'HTTP 502' })
  )
  const failedRes = await failedSession(
    'https://h5cloud.17wanxiao.com:18443/CloudPayment/user/getRoom.do?payProId=4620&schoolcode=1007&businesstype=2&optype=2&areaid=1&buildid=0&unitid=0&levelid=0'
  )
  assert.equal(failedRes.status, 502)
  assert.ok(String(failedRes.data?.msg || '').includes('selectPayProject HTTP 502'))
  assert.ok(String(failedRes.data?.msg || '').includes('default-cookie-backup'))

  // 11. aircon-session.mjs: 直连 TLS 重置抛出异常时自动回退 webViewFallback 并成功返回
  let webViewCalled = false
  const fallbackSession = createCloudPaymentSession(
    async () => {
      throw new Error('ECONNRESET')
    },
    async () => ({ cookies: '', mode: 'default-cookie-backup', error: 'timeout' }),
    async (_project, _activate, targetUrl) => {
      webViewCalled = true
      assert.ok(targetUrl.includes('getRoomState.do'))
      return { status: 200, data: '{"returncode":"100","quantity":"33.8","quantityunit":"度"}' }
    }
  )
  const fallbackRes = await fallbackSession(
    'https://h5cloud.17wanxiao.com:18443/CloudPayment/user/getRoomState.do?payProId=4620&schoolcode=1007&businesstype=2&roomverify=12345'
  )
  assert.equal(webViewCalled, true)
  assert.equal(fallbackRes.status, 200)
  assert.ok(String(fallbackRes.data).includes('33.8'))

  // 12. notices.ts: 全校通知落地到 CAS 登录页时标记 portalAuthRequired=true
  const authListRes = await fetchList({
    load: async (url) => {
      if (url.includes('i-haust-edu-cn-s')) return 'https://cas.haust.edu.cn/cas/login?service=https://vpn.haust.edu.cn/'
      return url
    },
    run: async (js) => {
      if (js.includes("source: 'jwc'")) {
        return JSON.stringify([
          { source: 'jwc', sourceName: '教务处', id: '999', title: '测试通知', date: '2026-11-24', dept: '教务处', url: 'https://jwc.haust.edu.cn/info/999.htm' }
        ])
      }
      return JSON.stringify([])
    },
    waitFor: async () => ''
  })
  assert.equal(authListRes.portalAuthRequired, true)
  assert.equal(authListRes.items.length, 1)

  // 13. aircon-session.mjs: 已认证 SESSION Cookie 引导 + 未保存凭据返回 401 引导
  const noCredSession = createCloudPaymentSession(
    async () => {
      throw new Error('should not hit network when credential is missing')
    },
    async () => ({ cookies: '', error: 'NO_SAVED_CREDENTIAL' })
  )
  const noCredRes = await noCredSession(
    'https://h5cloud.17wanxiao.com:18443/CloudPayment/user/getRoomState.do?payProId=4620&schoolcode=1007&businesstype=2&roomverify=12345'
  )
  assert.equal(noCredRes.status, 401)
  assert.ok(String(noCredRes.data?.msg || '').includes('保存密码'))

  const authSessionCalls = []
  const authSession = createCloudPaymentSession(
    async (url, headers) => {
      authSessionCalls.push({ url, headers })
      assert.equal(headers.Cookie, 'SESSION=AUTH_UUID_999')
      if (url.includes('selectPayProject.do')) {
        return { status: 200, data: '<html>ok</html>', location: '', setCookies: [] }
      }
      return { status: 200, data: '{"returncode":"100","quantity":"18.6","quantityunit":"度"}', location: '', setCookies: [] }
    },
    async () => ({ cookies: 'SESSION=AUTH_UUID_999', mode: 'auth-multi-profile' })
  )
  const authAirconRes = await authSession(
    'https://h5cloud.17wanxiao.com:18443/CloudPayment/user/getRoomState.do?payProId=4620&schoolcode=1007&businesstype=2&roomverify=12345'
  )
  assert.equal(authAirconRes.status, 200)
  assert.equal(authSessionCalls.length, 2)

  // 14. notice-db.ts: 双网 ID 归一化（校内直连与 WebVPN 代理产出完全相同的主键）
  const kDirect = normalizeNoticeKey({
    source: 'jwc',
    id: '5678',
    title: '期末考试安排',
    url: 'https://jwc.haust.edu.cn/info/1024/5678.htm'
  })
  const kVpn = normalizeNoticeKey({
    source: 'jwc',
    id: '5678',
    title: '期末考试安排',
    url: 'https://jwc-haust-edu-cn-s.haust.edu.cn/content.jsp?wbtreeid=1024&wbnewsid=5678'
  })
  assert.equal(kDirect, 'jwc:1024_5678')
  assert.equal(kVpn, 'jwc:1024_5678')

  // 15. notice-db.ts: 首次建库最多 3 页；日常刷新仅第 1 页且置顶历史通知不会误截断新通知
  const makeNotice = (id, date) => ({
    source: 'jwc',
    sourceName: '教务处',
    id: String(id),
    title: `通知 ${id}`,
    date,
    dept: '教务处',
    url: `https://jwc.haust.edu.cn/info/1024/${id}.htm`
  })
  const initPlan = collectIncrementalPages(
    [
      [makeNotice(101, '2026-11-24')],
      [makeNotice(102, '2026-11-23')],
      [makeNotice(103, '2026-11-22')],
      [makeNotice(104, '2026-11-21')]
    ],
    new Set(),
    3
  )
  assert.equal(initPlan.pagesProcessed, 3)
  assert.equal(initPlan.newItems.length, 3)

  const dailyPlan = collectIncrementalPages(
    [
      // 第 0 条是历史置顶，第 1 条是新通知，第 2 条是已缓存旧通知
      [makeNotice(101, '2026-10-01'), makeNotice(201, '2026-11-25'), makeNotice(102, '2026-11-23')],
      [makeNotice(202, '2026-11-20')]
    ],
    new Set(['jwc:1024_101', 'jwc:1024_102']),
    3
  )
  assert.equal(dailyPlan.pagesProcessed, 1)
  assert.equal(dailyPlan.hitExisting, true)
  assert.deepEqual(dailyPlan.newItems.map((n) => n.id), ['1024_201'])

  // 16. notice-db.ts + notices.ts: 全部源重定向到 CAS 登录时抛出 WebVpnAuthError，正文缓存可离线直读
  await assert.rejects(
    () =>
      fetchList({
        load: async () => 'https://cas.haust.edu.cn/cas/login?service=https://vpn.haust.edu.cn/',
        run: async () => '',
        waitFor: async () => ''
      }),
    (err) => err instanceof WebVpnAuthError && err.code === 'WEBVPN_AUTH_REQUIRED'
  )

  const savedItem = makeNotice(301, '2026-11-25')
  await upsertNotices([savedItem])
  await saveNoticeBody(savedItem, { title: '通知 301', text: '离线正文内容', date: '2026-11-25' })
  const offlineBody = await getCachedNoticeBody({
    ...savedItem,
    url: 'https://jwc-haust-edu-cn-s.haust.edu.cn/info/1024/301.htm'
  })
  assert.equal(offlineBody?.text, '离线正文内容')

  // 17. chaoxing.ts: 登录页识别、剩余时间解析与待办汇总排序
  assert.equal(isChaoxingLoginUrl('https://passport2.chaoxing.com/login?fid=&newversion=true'), true)
  assert.equal(isChaoxingLoginUrl('https://mooc1-api.chaoxing.com/work/stu-work'), false)
  assert.equal(parseLeftTimeMinutes('剩余271小时7分钟'), 271 * 60 + 7)
  assert.equal(parseLeftTimeMinutes('剩余3天2小时'), 3 * 1440 + 2 * 60)
  assert.equal(parseLeftTimeMinutes('剩余45分钟'), 45)
  assert.equal(parseLeftTimeMinutes('已截止'), null)

  const todos = buildChaoxingTodos(
    [
      { workId: 'w1', courseId: 'c1', clazzId: 'z1', title: '作业A', course: '高数', leftTime: '剩余10小时', status: '待提交', uncommitted: true, url: 'https://mooc1-api.chaoxing.com/work/1' },
      { workId: 'w2', courseId: 'c1', clazzId: 'z1', title: '作业B', course: '高数', leftTime: '', status: '已提交', uncommitted: false, url: 'https://mooc1-api.chaoxing.com/work/2' }
    ],
    [
      { examId: 'e1', courseId: 'c2', classId: 'z2', title: '考试A', course: '线代', timeLeft: '剩余2小时', status: '进行中', finished: false, expired: false, url: 'https://mooc1-api.chaoxing.com/exam/1' },
      { examId: 'e2', courseId: 'c2', classId: 'z2', title: '考试B', course: '线代', timeLeft: '', status: '已完成', finished: true, expired: false, url: 'https://mooc1-api.chaoxing.com/exam/2' }
    ]
  )
  assert.equal(todos.length, 2)
  assert.equal(todos[0].title, '考试A')
  assert.equal(todos[0].urgent, true)
  assert.equal(todos[1].title, '作业A')

  // 18. chaoxing.ts: 重定向到超星登录页时优雅返回 authRequired=true
  const cxAuth = await fetchChaoxingDashboard({
    load: async () => 'https://passport2.chaoxing.com/login?fid=&newversion=true',
    run: async () => {
      throw new Error('should not run on login page')
    }
  })
  assert.equal(cxAuth.loggedIn, false)
  assert.equal(cxAuth.authRequired, true)

  // Synthetic Android dashboard fixtures. Exercise the actual injected list reader.
  const workUrl = 'https://mooc1-api.chaoxing.com/work/stu-work'
  const child = (textContent, className = '') => ({ textContent, className })
  const workRow = {
    getAttribute: key => key === 'data' ? '/work/task?workId=123&courseId=456' : null,
    hasAttribute: key => key === 'data',
    querySelector: css => {
      if (css === 'p') return child('本周练习')
      if (css.includes('status')) return child('未提交')
      if (css === 'span:nth-of-type(2)') return child('测试课程')
      return null
    }
  }
  const listFixture = {
    querySelector: () => workRow,
    querySelectorAll: () => [workRow, { hasAttribute: () => false, querySelector: () => null, textContent: '' }]
  }
  const doc = {
    querySelector: () => null,
    querySelectorAll: css => css === 'ul.nav' ? [listFixture] : [],
    textContent: '本周练习 未提交'
  }
  const partial = await fetchChaoxingDashboard({
    load: async url => {
      if (url !== workUrl) throw new Error('offline exam fixture')
      return url
    },
    run: async js => vm.runInNewContext(js, { document: doc, location: { href: workUrl }, URL, URLSearchParams })
  }, false)
  assert.equal(partial.failedSection, 'exams')
  assert.equal(partial.works[0].uncommitted, true)
  assert.equal(partial.works[0].workId, '123')
  const previous = { loggedIn: true, works: [{ title: '旧作业' }], exams: [{ title: '原考试' }], fetchedAt: '2026-12-01T10:00:00Z' }
  const mixed = mergeDashboardCache(partial, previous)
  assert.equal(mixed.works[0].title, '本周练习')
  assert.equal(mixed.exams[0].title, '原考试')
  assert.equal(mergeDashboardCache(partial, mixed).cachedSectionAt, previous.fetchedAt)
  assert.deepEqual(mergeDashboardCache({ ...partial, works: [] }, previous).works, [])
  assert.equal(mergeDashboardCache(partial, null).cachedSectionAt, undefined)
  assert.deepEqual(mergeDashboardCache({ ...partial, failedSection: 'works', exams: [] }, mixed).exams, [])
  const started = []
  const blocked = await fetchChaoxingDashboard({}, false, {
    http: { get: async url => {
      started.push(url)
      await Promise.resolve()
      assert.equal(started.length, 3)
      return { status: 429, url, data: '' }
    } },
    withWebView: () => assert.fail('rate limited requests must not retry in the WebView')
  }).catch(error => error)
  assert.ok(blocked instanceof ChaoxingRiskError)

  // 19. Preserve primary exams and merge distinct rows from the table.
  const primary = { ...todos[0], course: '' }
  const named = { ...primary, examId: '', title: '无编号考试' }
  const extra = { ...primary, examId: 'e3', title: '补充考试' }
  const merged = mergeChaoxingExams(
    [primary, named], [{ ...primary, course: '线代', finished: true }, { ...named }, extra]
  )
  assert.deepEqual(merged.map(({ title }) => title), ['考试A', '无编号考试', '补充考试'])
  assert.equal(merged[0].course, '线代')
  assert.equal(merged[0].finished, false)
  assert.equal(primary.course, '')

  // 20. Parse class identities, skip unrelated channels, and deduplicate by course and class.
  const courseChannel = (id, name = ' Linear Algebra ') => ({
    cataid: '100000002',
    content: { clazz: { data: [{ id }] }, cpi: 42, enc: 'example', course: {
      data: [{ id: 12, name, teacherfactor: '张老师' }]
    } }
  })
  const rawCourses = { channelList: [courseChannel(7), courseChannel(7), courseChannel(8, '高等数学'),
    { ...courseChannel(9), cataid: 'other' }, { cataid: '100000002' }, null] }
  const courses = parseCourseListJson(rawCourses)
  assert.deepEqual(courses, [
    { courseId: '12', clazzId: '7', cpi: '42', enc: 'example', pEnc: undefined, courseName: 'Linear Algebra', teacherName: '张老师' },
    { courseId: '12', clazzId: '8', cpi: '42', enc: 'example', pEnc: undefined, courseName: '高等数学', teacherName: '张老师' }
  ])
  assert.deepEqual(parseCourseListJson(null), [])

  // 21. Match normalized names exactly, leaving unknown and similarly named courses visible.
  assert.deepEqual(filterByIgnoredCourses(
    [' Linear Algebra ', 'Linear Algebra II', '', '高等数学'], [' linear ALGEBRA ', '  '], (name) => name
  ), ['Linear Algebra II', '', '高等数学'])

  // 22. Exercise the Android course loaders with the same load/evaluate contract as SchoolBrowser.
  const requests = []
  let response
  const courseEngine = {
    load: async (url) => (requests.push(url), url),
    run: async (js) => {
      const target = /fetch\((".*?"),/.exec(js)?.[1]
      if (target) {
        const url = JSON.parse(target)
        requests.push(url)
        response = url.includes('backclazzdata') ? rawCourses : {
          data: { activeList: [{ id: 1, nameOne: '课堂签到', activeType: 2, status: 1 }] }
        }
        return true
      }
      if (js.includes('__haustCourseFetch')) return JSON.stringify({ data: response })
      return JSON.stringify({ counts: ['7', '12'], login: false })
    }
  }
  const activities = await fetchChaoxingActivities(courseEngine, ['linear algebra'], 0)
  assert.equal(activities.activities[0].type, '签到')
  assert.equal(activities.activities[0].ongoing, true)
  assert.equal(activities.courses.length, 2)
  assert.equal(requests.filter((url) => url.includes('activelist')).length, 1)
  assert.ok(requests.some((url) => url.includes('classId=8')))
  const progress = await fetchChaoxingProgress(courseEngine, ['高等数学'], 0)
  assert.equal(progress.progress[0].percent, 58)
  assert.equal(new URL(progress.progress[0].url).searchParams.get('stuenc'), 'example')
  assert.equal(requests.filter((url) => url.includes('/study-data/index')).length, 1)

  // 23. auth-flow.ts: 错误文案分类与分级风控判定（图形验证码 vs 滑块复杂风控）
  assert.equal(classifyAuthError('用户名或密码错误，请重试')?.reason, 'credentials')
  assert.equal(classifyAuthError('该账号已被锁定，请10分钟后再试')?.reason, 'locked')
  assert.equal(classifyAuthError('短信验证码已过期')?.reason, 'sms_code')
  assert.equal(classifyAuthError('图形验证码输入有误')?.reason, 'captcha')
  assert.equal(classifyAuthRisk({ captcha: true, image: true }), 'image')
  assert.equal(classifyAuthRisk({ complex: true, captcha: true, image: true }), 'complex')
  assert.equal(classifyAuthRisk({ text: '请拖动滑块完成拼图验证' }), 'complex')
  assert.equal(classifyAuthRisk({ text: '请输入手机号和密码' }), 'none')

  // 24. chaoxing-auth.ts: 登录目标页与二维码状态判定
  assert.equal(isChaoxingDestination('https://i.chaoxing.com/base'), true)
  assert.equal(isChaoxingDestination('https://passport2.chaoxing.com/login'), false)
  assert.equal(isChaoxingDestination('https://mooc1.chaoxing.com/verify/slider'), false)
  assert.equal(classifyChaoxingQrStatus('https://passport2.chaoxing.com/login', '请使用学习通扫码'), 'waiting')
  assert.equal(classifyChaoxingQrStatus('https://passport2.chaoxing.com/login', '已扫码，请在学习通确认'), 'scanned')
  assert.equal(classifyChaoxingQrStatus('https://passport2.chaoxing.com/login', '二维码已过期，请刷新二维码'), 'expired')
  assert.equal(classifyChaoxingQrStatus('https://i.chaoxing.com/base', ''), 'confirmed')

  // 25. chaoxing-auth.ts: 仅记住学习通账号，绝不落盘密码
  const mem = new Map()
  const mockStorage = {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => mem.set(k, v)
  }
  rememberChaoxingAccount(mockStorage, ' 13800138000 ')
  assert.equal(readChaoxingAccount(mockStorage), '13800138000')
  assert.deepEqual([...mem.keys()], [CHAOXING_LAST_ACCOUNT_KEY])

  // 26. authPageScript 真实超星 DOM 回归：密码(#phone/#pwd/#loginBtn)、短信(#phone/#sendCodeBtn/#vercode/#loginBtn)、二维码(img#quickCode)
  class MockInput {
    constructor(id, type = 'text', extra = {}) {
      this.id = id
      this.type = type
      this.name = extra.name || ''
      this.placeholder = extra.placeholder || ''
      this.events = []
      this._v = ''
    }
    get value() { return this._v }
    set value(v) { this._v = v }
    closest() { return null }
    getAttribute() { return null }
    getClientRects() { return [{}] }
    dispatchEvent(e) { this.events.push(e.type) }
  }
  const cxPhone = new MockInput('phone', 'text', { placeholder: '手机号/超星号' })
  const cxPwd = new MockInput('pwd', 'password', { placeholder: '学习通密码' })
  const cxVercode = new MockInput('vercode', 'text', { placeholder: '验证码' })
  const cxClicks = []
  const mkBtn = (label) => ({
    innerText: label,
    getClientRects: () => [{}],
    closest: () => null,
    getAttribute: () => null,
    click: () => cxClicks.push([label, cxPhone.value, cxPwd.value, cxVercode.value])
  })
  const cxLoginBtn = mkBtn('登录')
  const cxSendBtn = mkBtn('获取验证码')
  const cxQrImg = {
    id: 'quickCode',
    src: 'data:image/png;base64,iVBORw0KGgo=',
    complete: true,
    naturalWidth: 180,
    naturalHeight: 180,
    clientWidth: 180,
    clientHeight: 180,
    closest: (sel) => (sel.includes('hidden') ? null : {}),
    getAttribute: (k) => (k === 'src' ? '/createqr?uuid=abc&fid=-1' : null),
    getClientRects: () => [{}]
  }
  const runCxDom = (mode, command, fields = {}, scanQr = false) =>
    vm.runInNewContext(authPageScript(false, command, fields, scanQr), {
      location: { protocol: 'https:', hostname: 'passport2.chaoxing.com', pathname: '/login' },
      document: {
        body: { innerText: '使用学习通APP扫码登录' },
        querySelectorAll: (sel) => {
          if (sel === 'input') return mode === 'sms' ? [cxPhone, cxVercode] : [cxPhone, cxPwd]
          if (sel === '#phone') return [cxPhone]
          if (sel === '#vercode') return mode === 'sms' ? [cxVercode] : []
          if (sel === '#loginBtn') return [cxLoginBtn]
          if (sel === '#sendCodeBtn') return mode === 'sms' ? [cxSendBtn] : []
          if (sel.includes('img#quickCode')) return [cxQrImg]
          return []
        }
      },
      getComputedStyle: () => ({ visibility: 'visible' }),
      HTMLInputElement: MockInput,
      HTMLCanvasElement: class {},
      Event
    })
  assert.equal(runCxDom('password', 'password', { account: '13800001111', password: 'secret' }), 'submitted')
  assert.deepEqual(cxClicks[0], ['登录', '13800001111', 'secret', ''])
  assert.equal(runCxDom('sms', 'sms_send', { account: '13900002222' }), 'submitted')
  assert.deepEqual(cxClicks[1], ['获取验证码', '13900002222', 'secret', ''])
  const smsInspect = JSON.parse(runCxDom('sms', 'inspect'))
  assert.equal(smsInspect.captcha, false)
  assert.equal(runCxDom('sms', 'sms_submit', { code: '654321' }), 'submitted')
  assert.equal(cxClicks[2][3], '654321')
  const qrInspect = JSON.parse(runCxDom('password', 'inspect', {}, true))
  assert.equal(qrInspect.qr, 'data:image/png;base64,iVBORw0KGgo=')
  assert.equal(qrInspect.qrVisible, true)

  // 27. driveChaoxingAuth: 开启 desktopUa、正常提取二维码并在跳转 https://i.chaoxing.com/base 后收窗成功
  let openedOpts = null
  let closedCount = 0
  let step = 0
  const qrEvents = []
  await driveChaoxingAuth(
    {
      open: async (opts) => ((openedOpts = opts), { shown: true }),
      isOpen: async () => ({ open: true }),
      currentUrl: async () => ({
        url: ++step >= 2 ? 'https://i.chaoxing.com/base?ws=1' : 'https://passport2.chaoxing.com/login?newversion=true'
      }),
      reveal: async () => ({ revealed: true }),
      conceal: async () => ({ concealed: true }),
      close: async () => { closedCount += 1 }
    },
    async () =>
      JSON.stringify({
        text: '使用学习通APP扫码登录',
        error: '',
        complex: false,
        captcha: false,
        image: false,
        qr: 'data:image/png;base64,iVBORw0KGgo=',
        qrVisible: true,
        qrText: '使用学习通APP扫码登录',
        smsSent: false
      }),
    { platform: 'chaoxing', mode: 'qr' },
    {
      signal: new AbortController().signal,
      onProgress: (ev) => { if (ev.type === 'qr') qrEvents.push(ev.status) }
    }
  )
  assert.equal(openedOpts?.silent, true)
  assert.equal(openedOpts?.desktopUa, true)
  assert.deepEqual(qrEvents, ['waiting', 'confirmed'])
  assert.equal(closedCount, 1)

  // 28. updater.ts: SemVer 比较与同版本正式版升级提示（0.2.0 > 0.2.0-beta.2 > 0.2.0-beta.1）
  assert.ok(compareSemver('0.2.0', '0.2.0-beta.2') > 0)
  assert.ok(compareSemver('0.2.0-beta.2', '0.2.0-beta.1') > 0)
  assert.equal(compareSemver('0.2.0', 'v0.2.0'), 0)

  const sampleManifest = {
    stable: { versionCode: 20, versionName: '0.2.0', channel: 'stable', apkUrl: 'https://github.com/a/b/releases/download/v0.2.0/app.apk', sha256: 'aaa', notes: 'stable' },
    beta: { versionCode: 21, versionName: '0.2.1-beta.1', channel: 'beta', apkUrl: 'https://github.com/a/b/releases/download/v0.2.1-beta.1/app.apk', sha256: 'bbb', notes: 'beta' }
  }
  // 关闭 Beta：仅收正式版
  assert.equal(pickBestRelease(sampleManifest, { versionCode: 11, versionName: '0.1.10' }, false)?.versionName, '0.2.0')
  // 开启 Beta：收更高的 Beta 版
  assert.equal(pickBestRelease(sampleManifest, { versionCode: 11, versionName: '0.1.10' }, true)?.versionName, '0.2.1-beta.1')
  // 同版本正式版发布时，Beta 用户也会收到正式版升级提示
  const sameVerManifest = {
    stable: { versionCode: 20, versionName: '0.2.0', channel: 'stable', apkUrl: 'https://github.com/a/b/releases/download/v0.2.0/app.apk', sha256: 'aaa', notes: 'stable' },
    beta: { versionCode: 19, versionName: '0.2.0-beta.2', channel: 'beta', apkUrl: 'https://github.com/a/b/releases/download/v0.2.0-beta.2/app.apk', sha256: 'bbb', notes: 'beta' }
  }
  assert.equal(pickBestRelease(sameVerManifest, { versionCode: 19, versionName: '0.2.0-beta.2' }, true)?.versionName, '0.2.0')

  // 29. update-config.ts: 占位仓库检测与多路镜像回退 URL 构造
  assert.equal(isUpdateRepoConfigured('YOUR_GITHUB_USER/kexiaomiao-releases'), false)
  assert.equal(isUpdateRepoConfigured('alice/kexiaomiao-releases'), true)
  const manifestUrls = buildManifestUrls('alice/kexiaomiao-releases', 'main', 123456)
  assert.ok(manifestUrls.length >= 4)
  assert.ok(manifestUrls[0].includes('raw.githubusercontent.com') && manifestUrls[0].includes('t=123456'))
  assert.ok(manifestUrls[manifestUrls.length - 1].startsWith('https://cdn.jsdelivr.net/'))
  const apkUrls = buildApkDownloadUrls('https://github.com/alice/kexiaomiao-releases/releases/download/v0.2.0/app.apk')
  assert.ok(apkUrls.length >= 4)
  assert.equal(apkUrls[apkUrls.length - 1], 'https://github.com/alice/kexiaomiao-releases/releases/download/v0.2.0/app.apk')

  // 30. updater.ts: 每天首次打开应用自动检查节流
  assert.equal(shouldAutoCheckToday({ autoCheck: true, includeBeta: false, lastAutoCheckDay: '2026-11-23', ignoredVersion: '' }, new Date('2026-11-24T09:00:00')), true)
  assert.equal(shouldAutoCheckToday({ autoCheck: true, includeBeta: false, lastAutoCheckDay: '2026-11-24', ignoredVersion: '' }, new Date('2026-11-24T21:00:00')), false)
  assert.equal(shouldAutoCheckToday({ autoCheck: false, includeBeta: false, lastAutoCheckDay: '', ignoredVersion: '' }, new Date('2026-11-24T09:00:00')), false)

  const storageDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const snapshotStorage = new Map()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (key) => snapshotStorage.get(key) ?? null }
  })
  try {
    const expired = { loggedIn: false, authRequired: true, works: [{ title: '作业A' }], exams: [] }
    const legacy = { loggedIn: true, works: [], exams: [] }
    snapshotStorage.set('haust.cache.chaoxing', JSON.stringify(expired))
    snapshotStorage.set('haust.cache.v1.chaoxing', JSON.stringify(legacy))
    assert.deepEqual(readChaoxingSnapshot(), { ...expired, loggedIn: true, stale: true })
    snapshotStorage.delete('haust.cache.chaoxing')
    assert.deepEqual(readChaoxingSnapshot(), { ...legacy, stale: true })
    snapshotStorage.clear()
    assert.equal(readChaoxingSnapshot(), null)
    assert.equal(hasExistingUserConfig(), false)
    snapshotStorage.set('haust.cache.session', JSON.stringify({ loggedIn: true }))
    assert.equal(hasExistingUserConfig(), true)
    snapshotStorage.set('haust.cache.session', JSON.stringify({ loggedIn: false }))
    snapshotStorage.set('haust.cache.courses', JSON.stringify({ courses: [{ name: '高数' }] }))
    assert.equal(hasExistingUserConfig(), true)
  } finally {
    if (storageDescriptor) Object.defineProperty(globalThis, 'localStorage', storageDescriptor)
    else delete globalThis.localStorage
  }

  // 31. notices.ts: 纯 HTML 列表/正文解析
  const jwcParsed = parseJwcListHtml(
    '<ul><li><a href="info/1001/901.htm?wbnewsid=901" title="关于2026年期末考试安排">关于2026年期末考试安排</a><span>2026年11月24日</span></li></ul><a href="tzgg/2.htm">下页</a>',
    'https://jwc.haust.edu.cn/tzgg.htm'
  )
  assert.equal(jwcParsed.items.length, 1)
  assert.equal(jwcParsed.items[0].id, '901')
  assert.equal(jwcParsed.items[0].date, '2026-11-24')
  assert.equal(jwcParsed.nextPageUrl, 'https://jwc.haust.edu.cn/tzgg/2.htm')

  const firstCollege = COLLEGES[0]
  const secondCollege = COLLEGES[1]
  const colParsed = parseCollegeListHtml(
    `<ul><li><a href="http://${firstCollege.host}/info/1045/7777.htm">学院学术报告通知</a><span>2026-11-25</span></li></ul>`,
    firstCollege.listUrl,
    firstCollege
  )
  assert.equal(colParsed.items.length, 1)
  assert.equal(colParsed.items[0].url, `https://${firstCollege.host}/info/1045/7777.htm`)
  assert.equal(colParsed.items[0].date, '2026-11-25')

  const bodyParsed = parseNoticeBodyHtml(
    '<html><head><title>学院学术报告通知</title></head><body><div id="vsb_content"><h1>学院学术报告通知</h1><p>时间：2026年11月25日下午</p><img src="/_upload/pic.png" /><a href="/_upload/file.pdf">报告日程.pdf</a></div></body></html>',
    `https://${firstCollege.host}/info/1045/7777.htm`,
    { expectedTitle: '学院学术报告通知', expectedId: '7777', publicCollege: true }
  )
  assert.equal(bodyParsed.pageType, 'article')
  assert.equal(bodyParsed.articleMatch, true)
  assert.ok(bodyParsed.text.includes('2026年11月25日下午'))
  assert.equal(bodyParsed.imgs[0], `https://${firstCollege.host}/_upload/pic.png`)
  assert.equal(bodyParsed.attachments[0].url, `https://${firstCollege.host}/_upload/file.pdf`)

  const loginParsed = parseNoticeBodyHtml(
    '<html><body><h1>统一身份认证</h1><form><input type="password" /></form></body></html>',
    'https://cas.haust.edu.cn/cas/login',
    { expectedTitle: '通知', expectedId: '1', publicCollege: false }
  )
  assert.equal(loginParsed.pageType, 'login')

  // 32. notices.ts: fetchListFast 多源并发、故障隔离与无 Cookie 认证判定
  const fastRes = await fetchListFast(
    {
      getCookies: async () => 'wengine_vpn_ticket=OK',
      get: async (url) => {
        if (url.includes('remote-1120073')) {
          return {
            status: 200,
            url,
            data: JSON.stringify({
              data: {
                totalPages: 1,
                allContents: [{ id: '101', title: '全校大会通知', releaseStartTime: '2026-11-25', releaseDeptName: '党政办', url: 'https://www.haust.edu.cn/info/1/101.htm' }]
              }
            })
          }
        }
        if (url.includes('remote-1120074')) {
          return { status: 200, url, data: JSON.stringify({ data: { totalPages: 1, allContents: [] } }) }
        }
        if (url.includes('jwc.haust.edu.cn')) {
          return {
            status: 200,
            url,
            data: '<ul><li><a href="info/1001/202.htm?wbnewsid=202">全校大会通知</a><span>2026年11月25日</span></li></ul>'
          }
        }
        if (url.includes(firstCollege.host)) {
          return {
            status: 200,
            url,
            data: '<ul><li><a href="/info/1045/303.htm">学院同步测试通知</a><span>2026-11-24</span></li></ul>'
          }
        }
        throw new Error('timeout')
      }
    },
    { collegeIds: [firstCollege.id, secondCollege.id], maxInitialPages: 1 }
  )
  assert.equal(fastRes.portalAuthRequired, false)
  assert.ok(fastRes.items.some((x) => x.source === 'school' && x.title === '全校大会通知'))
  assert.ok(fastRes.items.some((x) => x.source === 'jwc' && x.mirrorUrl === 'https://www.haust.edu.cn/info/1/101.htm'))
  assert.ok(fastRes.items.some((x) => x.source === firstCollege.id && x.title === '学院同步测试通知'))
  assert.ok(fastRes.failedSources.includes(secondCollege.id))

  const fastNoCookie = await fetchListFast(
    {
      getCookies: async () => '',
      get: async (url) => ({
        status: 200,
        url,
        data: '<ul><li><a href="info/1001/202.htm?wbnewsid=202">教务直连通知</a><span>2026年11月25日</span></li></ul>'
      })
    },
    { collegeIds: [], maxInitialPages: 1 }
  )
  assert.equal(fastNoCookie.portalAuthRequired, true)
  assert.equal(fastNoCookie.items.length, 1)

  // 33. notices.ts: fetchBodyFast 正文极速提取与登录拦截
  const fastBodyOk = await fetchBodyFast(
    {
      get: async (url) => ({
        status: 200,
        url,
        data: '<html><body><div id="vsb_content"><h1>学院同步测试通知</h1><p>这是极速 HTTP 正文</p></div></body></html>'
      })
    },
    { source: firstCollege.id, sourceName: firstCollege.shortName, id: '303', title: '学院同步测试通知', date: '2026-11-24', dept: firstCollege.fullName, url: `https://${firstCollege.host}/info/1045/303.htm` }
  )
  assert.equal(fastBodyOk.failure, undefined)
  assert.ok(fastBodyOk.text.includes('这是极速 HTTP 正文'))

  const fastBodyAuth = await fetchBodyFast(
    {
      getCookies: async () => '',
      get: async () => ({ status: 302, url: 'https://cas.haust.edu.cn/cas/login', data: '' })
    },
    { source: 'school', sourceName: '全校通知', id: '101', title: '全校大会通知', date: '2026-11-25', dept: '党政办', url: 'https://www.haust.edu.cn/info/1/101.htm' }
  )
  assert.equal(fastBodyAuth.failure, 'auth')

  // 34. chaoxing.ts: 忽略课程同时匹配全称、去书名号与旧版截断前缀
  const filteredCourses = filterByIgnoredCourses(
    [
      { courseName: '工程图学2026-2027-1' },
      { courseName: '高等数学A(一)' },
      { courseName: '大学物理(下)' }
    ],
    ['《工程图学20...》', '《高等数学A(一)》'],
    (c) => c.courseName
  )
  assert.deepEqual(filteredCourses.map((c) => c.courseName), ['大学物理(下)'])

  // 35. updater.ts: 跨版本更新日志自动聚合
  const multiVerManifest = {
    stable: { versionCode: 23, versionName: '0.2.2', channel: 'stable', apkUrl: 'https://example.com/0.2.2.apk', sha256: 'ccc', notes: '最新0.2.2特性' },
    changelog: [
      { versionCode: 16, versionName: '0.2.1', channel: 'stable', notes: '更名为科小喵，更新桌面图标' },
      { versionCode: 22, versionName: '0.2.2-beta.6', channel: 'beta', notes: '测试版课表重构' },
      { versionCode: 23, versionName: '0.2.2', channel: 'stable', notes: '全源通知并发提速与课程表重构' }
    ]
  }
  const jumpStable = pickBestRelease(multiVerManifest, { versionCode: 11, versionName: '0.1.10' }, false)
  assert.ok(jumpStable?.notes.includes('【v0.2.2】') && jumpStable?.notes.includes('【v0.2.1】'))
  assert.ok(!jumpStable?.notes.includes('0.2.2-beta.6'))

  // 36. notices.ts: 过滤校徽/轮播/导航装饰图，保留真实正文上传图
  assert.equal(isDecorativeNoticeImage('https://cl.haust.edu.cn/images/logo.png'), true)
  assert.equal(isDecorativeNoticeImage('https://cl.haust.edu.cn/images/banner1.jpg'), true)
  assert.equal(isDecorativeNoticeImage('https://cl.haust.edu.cn/images/xiaohui.png'), true)
  assert.equal(isDecorativeNoticeImage('https://cl.haust.edu.cn/__local/A/B/C/content.jpg'), false)
  assert.equal(isDecorativeNoticeImage('https://news.haust.edu.cn/_upload/article/images/photo1.jpg'), false)
  const decorHtml = `
    <html><body>
      <header class="header"><img src="/images/logo.png" alt="校徽"><div class="banner"><img src="/images/banner1.jpg" alt="轮播"></div></header>
      <div id="vsb_content">
        <h1>关于体测补考的通知</h1>
        <p>请同学们按时参加补考。</p>
        <img src="/images/logo.png" alt="校徽">
        <img src="/__local/1/2/3/notice-table.jpg" alt="补考时间表">
      </div>
    </body></html>
  `
  const decorParsed = parseNoticeBodyHtml(decorHtml, 'https://cl.haust.edu.cn/info/1045/888.htm', {
    expectedTitle: '关于体测补考的通知',
    expectedId: '888',
    expectedUrl: 'https://cl.haust.edu.cn/info/1045/888.htm',
    publicCollege: true
  })
  assert.equal(decorParsed.articleMatch, true)
  assert.deepEqual(decorParsed.imgs, ['https://cl.haust.edu.cn/__local/1/2/3/notice-table.jpg'])

  // 37. notices.ts: 严格拒绝标题不匹配或仅有装饰图的错乱页面
  const mismatchedHtml = `
    <html><body>
      <div class="content"><img src="/images/banner1.jpg" alt="轮播"></div>
      <div id="vsb_content"><h1>完全不同的另一篇通知</h1><p>错误文章内容</p></div>
    </body></html>
  `
  const mismatchedParsed = parseNoticeBodyHtml(mismatchedHtml, 'https://cl.haust.edu.cn/info/1045/999.htm', {
    expectedTitle: '关于体测补考的通知',
    expectedId: '888',
    expectedUrl: 'https://cl.haust.edu.cn/info/1045/888.htm',
    publicCollege: true
  })
  assert.equal(mismatchedParsed.articleMatch, false)
  assert.equal(mismatchedParsed.imgs.length, 0)

  // 38. notice-db.ts: 正文缓存读写强校验标题一致性，拒绝并自动淘汰错乱正文
  const cacheItemA = { source: 'cl', sourceName: '材料学院', id: '1045_777', title: '关于体测补考的通知', date: '2026-11-25', dept: '材料学院', url: 'https://cl.haust.edu.cn/info/1045/777.htm' }
  await saveNoticeBody(cacheItemA, { title: '另一篇完全无关的通知', text: '错乱正文', imgs: [], articleMatch: true })
  assert.equal(await getCachedNoticeBody(cacheItemA), null)
  await saveNoticeBody(cacheItemA, { title: '关于体测补考的通知', text: '正确正文', imgs: [], articleMatch: true })
  const hitA = await getCachedNoticeBody(cacheItemA)
  assert.equal(hitA?.text, '正确正文')
  assert.equal(await getCachedNoticeBody({ ...cacheItemA, title: '被替换成另一个标题的通知' }), null)

  // 39. notices.ts: fetchBodyFast 不把非登录 3xx 误判为 auth，且 school/news 支持公网直连优先 + WebVPN 回退
  const newsTried = []
  const fastNewsFallback = await fetchBodyFast(
    {
      getCookies: async () => 'wengine_vpn_ticket=ok',
      get: async (url) => {
        newsTried.push(url)
        if (url === 'https://news.haust.edu.cn/info/1001/555.htm') {
          return { status: 302, url, headers: { Location: 'https://news.haust.edu.cn/info/1001/555.htm/' }, data: '' }
        }
        return {
          status: 200,
          url,
          data: '<html><body><div id="vsb_content"><h1>喜报：我校获奖名单</h1><p>新闻正文内容</p></div></body></html>'
        }
      }
    },
    { source: 'news', sourceName: '校园新闻', id: '555', title: '喜报：我校获奖名单', date: '2026-11-25', dept: '宣传部', url: 'https://news.haust.edu.cn/info/1001/555.htm' }
  )
  assert.equal(fastNewsFallback.failure, undefined)
  assert.ok(fastNewsFallback.text.includes('新闻正文内容'))
  assert.deepEqual(newsTried, [
    'https://news.haust.edu.cn/info/1001/555.htm',
    'https://news-haust-edu-cn-s.haust.edu.cn/info/1001/555.htm'
  ])

  // 40. chaoxing.ts: 原生 2 路小并发 HTTP 拉取 + 遇 403/429 风控立刻熔断停止后续课程
  const fastCoursesPayload = JSON.stringify({
    channelList: [
      { cataid: '100000002', content: { cpi: '1', clazz: { data: [{ id: 'c1' }] }, pEnc: 'enc1', course: { data: [{ id: '101', name: '高等数学' }] } } },
      { cataid: '100000002', content: { cpi: '1', clazz: { data: [{ id: 'c2' }] }, pEnc: 'enc2', course: { data: [{ id: '102', name: '大学物理' }] } } },
      { cataid: '100000002', content: { cpi: '1', clazz: { data: [{ id: 'c3' }] }, pEnc: 'enc3', course: { data: [{ id: '103', name: '线性代数' }] } } },
      { cataid: '100000002', content: { cpi: '1', clazz: { data: [{ id: 'c4' }] }, pEnc: 'enc4', course: { data: [{ id: '104', name: '工程图学' }] } } }
    ]
  })
  const fastProgress = await fetchChaoxingProgressFast(
    {
      getCookies: async () => 'UID=1',
      get: async (url) => {
        if (url.includes('backclazzdata')) return { status: 200, url, data: fastCoursesPayload }
        return { status: 200, url, data: JSON.stringify({ status: true, data: { job: 8, publishJobNum: 10 } }) }
      }
    },
    ['工程图学'],
    { concurrency: 2, delayMs: 0 }
  )
  assert.equal(fastProgress.progress.length, 3)
  assert.equal(fastProgress.progress[0].percent, 80)

  const riskCalls = []
  await assert.rejects(
    () => fetchChaoxingActivitiesFast(
      {
        getCookies: async () => 'UID=1',
        get: async (url) => {
          riskCalls.push(url)
          if (url.includes('backclazzdata')) return { status: 200, url, data: fastCoursesPayload }
          if (url.includes('courseId=101')) return { status: 429, url, data: 'Too Many Requests' }
          return { status: 200, url, data: JSON.stringify({ data: { activeList: [] } }) }
        }
      },
      [],
      { concurrency: 2, delayMs: 0 }
    ),
    (err) => err instanceof ChaoxingRiskError && err.status === 429
  )
  // 第 1 批（courseId 101 & 102）触发 429 熔断后，绝不能再请求第 2 批（courseId 103 & 104）
  assert.equal(riskCalls.some((u) => u.includes('courseId=103') || u.includes('courseId=104')), false)

  // 41. notices.ts: VSB 真实模板（<h1>标题</h1> + <h2>发布时间：...</h2> + vsb_content）毫秒级精准命中
  const vsbMetaH2Html = `
    <html><head><title>2026年材料科学与工程学院刘嵩博士论文答辩预告-河南科技大学材料科学与工程学院</title></head><body>
      <form name="_newscontent_fromname">
        <h1>2026年材料科学与工程学院刘嵩博士论文答辩预告</h1>
        <h2>发布时间：2026年11月18日 | 点击：123 次</h2>
        <div class="txts"><div id="vsb_content"><div class="v_news_content">
          <p><img src="/__local/F/85/2C/poster.jpg" width="500"></p>
        </div></div></div>
      </form>
    </body></html>
  `
  const vsbMetaParsed = parseNoticeBodyHtml(vsbMetaH2Html, 'https://cl.haust.edu.cn/info/1204/21939.htm', {
    expectedTitle: '2026年材料科学与工程学院刘嵩博士论文答辩预告',
    expectedId: '21939',
    expectedUrl: 'https://cl.haust.edu.cn/info/1204/21939.htm',
    publicCollege: true
  })
  assert.equal(vsbMetaParsed.articleMatch, true)
  assert.deepEqual(vsbMetaParsed.imgs, ['https://cl.haust.edu.cn/__local/F/85/2C/poster.jpg'])

  // 42. notices.ts: 公网直连返回「系统提示：您无权访问此页面」时自动切去 WebVPN 读取正文
  const jdTried = []
  const jdVpnFallback = await fetchBodyFast(
    {
      getCookies: async () => 'wengine_vpn_ticket=ok',
      get: async (url) => {
        jdTried.push(url)
        if (url === 'https://jd.haust.edu.cn/info/1001/901.htm') {
          return { status: 200, url, data: '<html><head><title>系统提示</title></head><body><p>您无权访问此页面</p></body></html>' }
        }
        return {
          status: 200,
          url,
          data: '<html><body><form name="_newscontent_fromname"><h1>机电学院退学公示</h1><h2>发布时间：2026-11-25</h2><div id="vsb_content"><p>校内公示正文</p></div></form></body></html>'
        }
      }
    },
    { source: 'jd', sourceName: '机电学院', id: '901', title: '机电学院退学公示', date: '2026-11-25', dept: '机电工程学院', url: 'https://jd.haust.edu.cn/info/1001/901.htm' }
  )
  assert.equal(jdVpnFallback.failure, undefined)
  assert.ok(jdVpnFallback.text.includes('校内公示正文'))
  assert.deepEqual(jdTried, [
    'https://jd.haust.edu.cn/info/1001/901.htm',
    'https://jd-haust-edu-cn-s.haust.edu.cn/info/1001/901.htm'
  ])

  // 43. Notice schema v4 clears both stores on upgrade without changing read state.
  assert.equal(NOTICE_DB_VERSION, 4)
  const stores = new Map([
    ['notices', new Map([['cl:1204_21939', { title: 'Legacy metadata' }]])],
    ['bodies', new Map([['cl:1204_21939', { text: 'Legacy body' }]])]
  ])
  const readStateKey = 'haust-kxm-read-v1'
  const readState = JSON.stringify(['cl:1204_21939'])
  const storage = new Map([[readStateKey, readState]])
  const testGlobals = {
    localStorage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key)
    },
    indexedDB: {
      open(name, version) {
        assert.equal(name, NOTICE_DB_NAME)
        assert.equal(version, 4)
        const request = {
          result: {
            objectStoreNames: { contains: (name) => stores.has(name) },
            transaction: () => ({
              objectStore: () => ({
                getAll() {
                  const read = { result: [...stores.get('notices').values()] }
                  queueMicrotask(() => read.onsuccess())
                  return read
                }
              })
            })
          },
          transaction: { objectStore: (name) => stores.get(name) }
        }
        queueMicrotask(() => {
          request.onupgradeneeded({ oldVersion: 3 })
          request.onsuccess()
        })
        return request
      }
    }
  }
  const descriptors = Object.keys(testGlobals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)])
  try {
    for (const [key, value] of Object.entries(testGlobals)) {
      Object.defineProperty(globalThis, key, { configurable: true, value })
    }
    const { getAllNotices: openUpgradedNotices } = await import('../src/notice-db.ts?upgrade-v3')
    assert.deepEqual(await openUpgradedNotices(), [])
    assert.equal(stores.get('bodies').size, 0)
    assert.equal(localStorage.getItem(readStateKey), readState)
  } finally {
    for (const [key, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor)
      else delete globalThis[key]
    }
  }

  // 44. Fresh metadata replaces the stored row, including a mirror that has disappeared.
  const oldNotice = { ...makeNotice(302, '2026-11-23'), mirrorUrl: 'https://i.haust.edu.cn/view/302' }
  const freshNotice = {
    ...makeNotice(302, '2026-11-25'),
    url: 'https://jwc-haust-edu-cn-s.haust.edu.cn/content.jsp?wbtreeid=1024&wbnewsid=302',
    title: 'Updated title',
    sourceName: 'Updated source',
    dept: 'Updated department'
  }
  const noticeKey = normalizeNoticeKey(oldNotice)
  assert.equal(normalizeNoticeKey(freshNotice), noticeKey)
  await upsertNotices([oldNotice])
  await upsertNotices([freshNotice])
  const rows = (await getAllNotices()).filter((item) => normalizeNoticeKey(item) === noticeKey)
  assert.equal(rows.length, 1)
  assert.deepEqual(rows.map(({ key, cachedAt, ...metadata }) => metadata), [
    { ...freshNotice, id: '1024_302' }
  ])

  // 45. notices.ts: parseCollegeListHtml 自动跳过导航栏菜单链接（如农学院 #nav 里的学院简介/现任领导）
  const nxCollege = COLLEGES.find((c) => c.id === 'nx')
  const nxNavHtml = `
    <html><body>
      <div id="nav"><a href="../info/1264/23986.htm">学院简介</a><a href="../content.jsp?wbnewsid=8266">现任领导</a></div>
      <div id="passage"><ul>
        <li><a href="../content.jsp?wbtreeid=1096&wbnewsid=31356" title="农学院2026年研究生评优公示">农学院2026年研究生评优公示</a></li>
      </ul></div>
    </body></html>
  `
  const nxParsed = parseCollegeListHtml(nxNavHtml, 'https://nx.haust.edu.cn/index/tzgg.htm', nxCollege)
  assert.deepEqual(nxParsed.items.map((x) => x.title), ['农学院2026年研究生评优公示'])

  // 46. chaoxing.ts: 课堂活动 URL 净化，杜绝回退到 /v2/apis/ JSON 接口导致 WebView 乱码
  const {
    sanitizeChaoxingActivityUrl,
    isChaoxingWorkExpired
  } = await import('../src/android/lib/chaoxing.ts')
  const actCourse = { courseId: '24001', clazzId: '88001' }
  const expectedActPage = 'https://mobilelearn.chaoxing.com/widget/pcpick/stu/index?courseId=24001&jclassId=88001'
  assert.equal(sanitizeChaoxingActivityUrl('', actCourse), expectedActPage)
  assert.equal(
    sanitizeChaoxingActivityUrl('https://mobilelearn.chaoxing.com/v2/apis/active/student/activelist?courseId=24001&classId=88001', actCourse),
    expectedActPage
  )
  assert.equal(
    sanitizeChaoxingActivityUrl('http://mobilelearn.chaoxing.com/newsign/preSign?activePrimaryId=123', actCourse),
    'https://mobilelearn.chaoxing.com/newsign/preSign?activePrimaryId=123'
  )

  // 47. chaoxing.ts: 待办列表自动过滤已过期/无法提交的旧作业，保留正常未交与不限时作业
  const sampleWorks = [
    { title: '正常作业', course: '高数', courseId: '1', workId: 'w1', clazzId: 'c1', status: '未交', leftTime: '剩余2天3小时', uncommitted: true, url: 'https://mooc1-api.chaoxing.com/work/1' },
    { title: '不限时作业', course: '高数', courseId: '1', workId: 'w2', clazzId: 'c1', status: '未交', leftTime: '', uncommitted: true, url: 'https://mooc1-api.chaoxing.com/work/2' },
    { title: '已过期旧作业', course: '高数', courseId: '1', workId: 'w3', clazzId: 'c1', status: '未交', leftTime: '已过期', uncommitted: true, url: 'https://mooc1-api.chaoxing.com/work/3' },
    { title: '已截止作业', course: '高数', courseId: '1', workId: 'w4', clazzId: 'c1', status: '已截止', leftTime: '', uncommitted: true, url: 'https://mooc1-api.chaoxing.com/work/4' },
    { title: '剩余0分钟', course: '高数', courseId: '1', workId: 'w5', clazzId: 'c1', status: '未交', leftTime: '剩余0分钟', uncommitted: true, url: 'https://mooc1-api.chaoxing.com/work/5' },
    { title: '已提交作业', course: '高数', courseId: '1', workId: 'w6', clazzId: 'c1', status: '已完成', leftTime: '', uncommitted: false, url: 'https://mooc1-api.chaoxing.com/work/6' }
  ]
  assert.equal(isChaoxingWorkExpired(sampleWorks[0]), false)
  assert.equal(isChaoxingWorkExpired(sampleWorks[1]), false)
  assert.equal(isChaoxingWorkExpired(sampleWorks[2]), true)
  assert.equal(isChaoxingWorkExpired(sampleWorks[3]), true)
  assert.equal(isChaoxingWorkExpired(sampleWorks[4]), true)
  assert.equal(isChaoxingWorkExpired(sampleWorks[5]), false)
  assert.deepEqual(
    buildChaoxingTodos(sampleWorks, []).map((t) => t.title),
    ['正常作业', '不限时作业']
  )

  // 48. dorm-electricity.ts: 统一支付平台 (cwpay) 园区选项解析、电量解析与 401 自动续登重试
  const {
    parseDormOptions,
    parseDormRechargeInfo,
    createDormElectricityService
  } = await import('../src/android/lib/dorm-electricity.ts')
  const areaParsed = parseDormOptions({
    IsSuccess: true,
    Content: [
      { label: '请选择', value: '-1' },
      { label: '乾园宿舍', value: '101' },
      { label: '嘉园宿舍', value: '103' }
    ]
  })
  assert.equal(areaParsed.ok, true)
  assert.deepEqual(areaParsed.options, [
    { id: '101', name: '乾园宿舍' },
    { id: '103', name: '嘉园宿舍' }
  ])
  const sampleDormRoom = {
    areaId: '101', areaName: '乾园宿舍', buildId: '6', buildName: '乾园6#楼', roomId: '6105', roomName: '6105房间'
  }
  const infoParsed = parseDormRechargeInfo({
    d: {
      RetCode: 'T',
      Content: {
        Succ: true,
        CzThirdInfo: { Czxm: '乾园宿舍/乾园6#楼/6105房间', State: '4616.07', DepName: '27.53' }
      }
    }
  }, sampleDormRoom)
  assert.equal(infoParsed.ok, true)
  assert.equal(infoParsed.remainingKwh, 27.53)
  assert.equal(infoParsed.usedKwh, 4616.07)

  const dormMem = new Map()
  const dormStorage = {
    getItem: (k) => dormMem.get(k) ?? null,
    setItem: (k, v) => dormMem.set(k, v),
    removeItem: (k) => dormMem.delete(k)
  }
  let dormAuthed = false
  let dormEnsureCalls = 0
  const dormSvc = createDormElectricityService(dormStorage, {
    async post(url, body, headers) {
      if (!dormAuthed) return { status: 401, url, data: '' }
      if (url.endsWith('/Token/Csrf')) return { status: 200, url, data: '"csrf-ok"' }
      assert.equal(headers['x-csrfToken'], 'csrf-ok')
      if (url.endsWith('/GetRechargeInfo')) {
        return {
          status: 200,
          url,
          data: { d: { RetCode: 'T', Content: { Succ: true, CzThirdInfo: { Czxm: '乾园宿舍/乾园6#楼/6105房间', State: '100.5', DepName: '45.2' } } } }
        }
      }
      return { status: 200, url, data: { IsSuccess: true, Content: [{ label: '乾园宿舍', value: '101' }] } }
    },
    async ensureSession() {
      dormEnsureCalls += 1
      dormAuthed = true
      return true
    }
  })
  assert.equal(await dormSvc.saveRoom(sampleDormRoom), true)
  const dormQuery = await dormSvc.query()
  assert.equal(dormEnsureCalls, 1)
  assert.equal(dormQuery.status, 'ok')
  assert.equal(dormQuery.reading.remainingKwh, 45.2)
  assert.equal(dormQuery.reading.usedKwh, 100.5)

  // 49. adapters.ts: 9-12 节晚课完整解析与作息时间映射
  const { sessionsForWeek, periodTime } = await import('../src/adapters.ts')
  const nightTable = {
    fetchedAt: '2026-11-26T00:00:00Z',
    term: '2026-2027学年1学期',
    courses: [{
      no: '99', code: 'NIGHT01', name: '大学英语晚课', teacher: '王老师',
      credits: '2', hours: '32', weeks: '1-16', attendees: '60', category: '通识', examType: '考查',
      slots: [{ weeks: '1-16', weekday: 3, periods: [9, 10, 11, 12], room: '公教1-101' }]
    }],
    labs: [],
    practice: []
  }
  const nightSessions = sessionsForWeek(nightTable, 5)
  assert.equal(nightSessions.length, 1)
  assert.equal(nightSessions[0].start, 9)
  assert.equal(nightSessions[0].end, 12)
  assert.deepEqual(periodTime(12, new Date('2026-11-26T12:00:00+08:00')), ['20:40', '21:25'])

  // 50. eams.ts: 带空格的节次区间（"9 - 12" / "9 至 12"）应连续展开不丢中间节次
  const { readFileSync } = await import('node:fs')
  const eamsSrc = readFileSync(new URL('../src/android/lib/eams.ts', import.meta.url), 'utf8')
  const parsePeriodsMatch = eamsSrc.match(/const parsePeriods = \(s\) =>[\s\S]*?\.flatMap\([\s\S]*?\}\);/)
  assert.ok(parsePeriodsMatch, 'parsePeriods definition must exist in eams.ts')
  const parsePeriodsFn = new Function(`${parsePeriodsMatch[0]}\nreturn parsePeriods;`)()
  assert.deepEqual(parsePeriodsFn('9 - 12'), [9, 10, 11, 12])
  assert.deepEqual(parsePeriodsFn('9 至 12节'), [9, 10, 11, 12])
  assert.deepEqual(parsePeriodsFn('10-12节'), [10, 11, 12])
  assert.deepEqual(parsePeriodsFn('1, 2, 9 - 11'), [1, 2, 9, 10, 11])

  // 51. chaoxing.ts: 回归验证「截止提交」不误判过期、非默认端口与无尾斜杠 /api 被清洗
  assert.equal(isChaoxingWorkExpired({ status: '未交', leftTime: '12月1日截止提交', uncommitted: true }), false)
  assert.equal(isChaoxingWorkExpired({ status: '待提交', leftTime: '0', uncommitted: true }), false)
  assert.equal(isChaoxingWorkExpired({ status: '待提交', leftTime: '剩余0分钟', uncommitted: true }), true)
  const fallbackAct = sanitizeChaoxingActivityUrl('https://mobilelearn.chaoxing.com:8443/widget/pcpick/stu/index?courseId=1', { courseId: '1', clazzId: '2' })
  assert.equal(fallbackAct, 'https://mobilelearn.chaoxing.com/widget/pcpick/stu/index?courseId=1&jclassId=2')
  const fallbackNoSlashApi = sanitizeChaoxingActivityUrl('https://mobilelearn.chaoxing.com/v2/api', { courseId: '1', clazzId: '2' })
  assert.equal(fallbackNoSlashApi, 'https://mobilelearn.chaoxing.com/widget/pcpick/stu/index?courseId=1&jclassId=2')

  // 52. dorm-electricity.ts: CSRF 504/超时不误报 auth_required、resetSession 清令牌与 runTransaction 串行包裹
  let csrfFetchCount = 0
  let txCount = 0
  let forceTimeout = true
  const dormSvc2 = createDormElectricityService(dormStorage, {
    async runTransaction(fn) {
      txCount += 1
      return fn()
    },
    async post(url, _body, headers) {
      if (url.endsWith('/Token/Csrf')) {
        csrfFetchCount += 1
        if (forceTimeout) return { status: 504, url, data: '', error: 'timeout' }
        return { status: 200, url, data: `"csrf-${csrfFetchCount}"` }
      }
      assert.equal(headers['x-csrfToken'], `csrf-${csrfFetchCount}`)
      return {
        status: 200,
        url,
        data: { d: { RetCode: 'T', Content: { Succ: true, CzThirdInfo: { Czxm: '乾园宿舍/乾园6#楼/6105房间', State: '10', DepName: '20' } } } }
      }
    },
    async ensureSession() {
      return false
    }
  })
  const timeoutRes = await dormSvc2.query()
  assert.equal(timeoutRes.status, 'query_failed')
  forceTimeout = false
  const okRes1 = await dormSvc2.query()
  assert.equal(okRes1.status, 'ok')
  const okRes2 = await dormSvc2.query()
  assert.equal(okRes2.status, 'ok')
  assert.equal(csrfFetchCount, 2) // 1st was timeout, 2nd succeeded and cached
  dormSvc2.resetSession?.()
  const okRes3 = await dormSvc2.query()
  assert.equal(okRes3.status, 'ok')
  assert.equal(csrfFetchCount, 3) // resetSession forced fresh CSRF fetch
  assert.equal(txCount, 4)

  // 53. 贡献名单：只请求校园充电服务器，分作者缓存，区分断网和空名单。
  const sponsorPayload = {
    recipient: 'shiyun',
    entries: [{ displayName: '已公示同学', amountText: '18.88', note: '好用', paidAt: '2026-11-26' }]
  }
  const expectedSponsors = [{ name: '已公示同学', amount: 18.88, note: '好用', date: '2026-11-26' }]
  assert.deepEqual(parseSponsorRoster(sponsorPayload, 'shiyun'), expectedSponsors)
  assert.throws(() => parseSponsorRoster(sponsorPayload, 'qianze'))
  assert.throws(() => parseSponsorRoster({ recipient: 'shiyun', entries: [null] }, 'shiyun'))
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const previousFetch = globalThis.fetch
  const sponsorMem = new Map()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => sponsorMem.get(key) ?? null,
      setItem: (key, value) => sponsorMem.set(key, value)
    }
  })
  try {
    globalThis.fetch = async (url, options) => {
      assert.equal(url, 'https://charge.qianze.top/api/public/sponsors?recipient=shiyun')
      assert.equal(options.credentials, 'omit')
      return Response.json(sponsorPayload)
    }
    assert.deepEqual(await fetchRemoteSponsors('shiyun'), expectedSponsors)
    assert.deepEqual(readCachedSponsors('shiyun'), expectedSponsors)
    assert.equal(readCachedSponsors('weiming'), null)

    globalThis.fetch = async () => { throw new Error('network down') }
    await assert.rejects(fetchRemoteSponsors('shiyun'), /network down/)
    assert.deepEqual(readCachedSponsors('shiyun'), expectedSponsors)

    globalThis.fetch = async () => Response.json({ recipient: 'shiyun', entries: [] })
    assert.deepEqual(await fetchRemoteSponsors('shiyun'), [])
    assert.deepEqual(readCachedSponsors('shiyun'), [])
  } finally {
    globalThis.fetch = previousFetch
    if (previousStorage) Object.defineProperty(globalThis, 'localStorage', previousStorage)
    else delete globalThis.localStorage
  }

  // 54. 无感登录抗抖动与空调账号隔离回归（eams.ts + aircon-session.mjs）
  assert.equal(classifySchoolPage('https://jwgl-haust-edu-cn-s.haust.edu.cn/eams/homeExt.action'), 'eams')
  assert.equal(classifySchoolPage('https://cas.haust.edu.cn/cas/login'), 'expired')
  assert.equal(classifySchoolPage('https://jwgl-haust-edu-cn-s.haust.edu.cn/eams/loginExt.action'), 'expired')
  assert.equal(classifySchoolPage('load-error:-2:ERR_INTERNET_DISCONNECTED'), 'network')
  assert.equal(classifySchoolPage('load-timeout:'), 'timeout')
  assert.equal(classifySchoolPage('load-cancelled:'), 'cancelled')
  assert.equal(blocksSchoolAutoLogin('credentials'), true)
  assert.equal(blocksSchoolAutoLogin('locked'), true)
  assert.equal(blocksSchoolAutoLogin('captcha'), true)
  assert.equal(blocksSchoolAutoLogin('network'), false)
  assert.equal(blocksSchoolAutoLogin('timeout'), false)
  assert.equal(blocksSchoolAutoLogin('cancelled'), false)

  let airconBootstrapCalls = 0
  const airconSess = createCloudPaymentSession(
    async (url, headers) => {
      if (url.includes('checkRoomCount.do')) {
        return { status: 200, data: 'ok', location: '', setCookies: ['SESSION=sid-' + airconBootstrapCalls + '; Path=/CloudPayment'] }
      }
      return { status: 200, data: JSON.stringify({ cookie: headers.Cookie || '' }), location: '', setCookies: [] }
    },
    async () => {
      airconBootstrapCalls += 1
      return { cookies: `SESSION=boot-${airconBootstrapCalls}` }
    }
  )
  const airconA = await airconSess('https://h5cloud.17wanxiao.com:18443/CloudPayment/user/getRoomState.do')
  assert.equal(airconBootstrapCalls, 1)
  assert.ok(String(airconA.data).includes('1'))
  airconSess.reset()
  const airconB = await airconSess('https://h5cloud.17wanxiao.com:18443/CloudPayment/user/getRoomState.do')
  assert.equal(airconBootstrapCalls, 2)
  assert.ok(String(airconB.data).includes('2'))
  assert.notEqual(airconA.data, airconB.data)

  // 55. 仪表盘待办手动完成键、过期清理与非任务类活动过滤
  assert.equal(isNonTaskChaoxingActivity({ activeType: '2', type: '签到' }), true)
  assert.equal(isNonTaskChaoxingActivity({ activeType: '45', type: '通知' }), true)
  assert.equal(isNonTaskChaoxingActivity({ activeType: '48', type: '资料' }), true)
  assert.equal(isNonTaskChaoxingActivity({ activeType: '43', type: '投票' }), true)
  assert.equal(isNonTaskChaoxingActivity({ activeType: '42', type: '随堂测验' }), false)
  assert.equal(isNonTaskChaoxingActivity({ activeType: '77', type: '练习' }), false)
  assert.equal(isNonTaskChaoxingActivity({ activeType: '14', type: '问卷' }), false)
  assert.equal(isNonTaskChaoxingActivity({ activeType: '35', type: '分组任务' }), false)
  assert.equal(isNonTaskChaoxingActivity({ type: '签到' }), true)
  assert.equal(isNonTaskChaoxingActivity({ type: '随堂测验' }), false)

  const sampleWork = { courseId: 'c1', workId: 'w1', title: '实验一', course: '高数', status: '待提交', url: 'https://mooc1-api.chaoxing.com/w1', clazzId: 'cl1', leftTime: '剩余2小时', uncommitted: true }
  const sampleExam = { courseId: 'c2', examId: 'e1', title: '期中测试', course: '线代', status: '进行中', url: 'https://mooc1-api.chaoxing.com/e1', classId: 'cl2', timeLeft: '剩余1小时', finished: false, expired: false }
  const sampleAct = { courseId: 'c3', activeId: 'a1', title: '随堂练习', type: '随堂测验', status: '进行中', courseName: '概统', clazzId: 'cl3', ongoing: true, finished: false, url: 'https://mobilelearn.chaoxing.com/a1' }
  const builtSampleTodos = buildChaoxingTodos([sampleWork], [sampleExam])
  assert.equal(getChaoxingTodoKey(builtSampleTodos.find((t) => t.kind === 'work')), getChaoxingWorkKey(sampleWork))
  assert.equal(getChaoxingTodoKey(builtSampleTodos.find((t) => t.kind === 'exam')), getChaoxingExamKey(sampleExam))
  assert.equal(
    getChaoxingTodoKey({ ...sampleAct, kind: 'activity', course: sampleAct.courseName, minutes: 30, urgent: true }),
    getChaoxingActivityKey(sampleAct)
  )

  const nowTs = 2_000_000_000_000
  const prunedDone = pruneChaoxingManualDone({
    'work:c1:w1': nowTs - 1000,
    'activity:c3:old': nowTs - CHAOXING_MANUAL_DONE_TTL_MS - 1000,
    'bad:zero': 0,
    'bad:nan': 'not-a-number',
    '': nowTs
  }, nowTs)
  assert.deepEqual(Object.keys(prunedDone), ['work:c1:w1'])

  const expandedActRes = await fetchChaoxingActivitiesFast({
    get: async (url) => {
      if (url.includes('backclazzdata')) {
        return {
          status: 200,
          url,
          data: JSON.stringify({
            channelList: [{ cataid: '100000002', content: { clazz: { data: [{ id: '99' }] }, course: { data: [{ id: '88', name: '高数' }] } } }]
          })
        }
      }
      return {
        status: 200,
        url,
        data: JSON.stringify({
          data: {
            activeList: [
              { id: '1001', activeType: 45, status: 1, nameOne: '停课通知' },
              { id: '1002', activeType: 77, status: 1, nameOne: '微积分练习' }
            ]
          }
        })
      }
    }
  })
  assert.equal(expandedActRes.activities.length, 2)
  assert.equal(expandedActRes.activities[0].activeType, '45')
  assert.equal(expandedActRes.activities[0].type, '通知')
  assert.equal(isNonTaskChaoxingActivity(expandedActRes.activities[0]), true)
  assert.equal(expandedActRes.activities[1].activeType, '77')
  assert.equal(expandedActRes.activities[1].type, '练习')
  assert.equal(isNonTaskChaoxingActivity(expandedActRes.activities[1]), false)

  // 56. 考试安全模式与进行中考试精准窗口判定（排除未开始考试）
  const activeExamDash = { exams: [{ ...sampleExam, status: '进行中', timeLeft: '剩余1小时', finished: false, expired: false }] }
  const notStartedExamDash = { exams: [{ ...sampleExam, status: '未开始', timeLeft: '距离开始还有3天', finished: false, expired: false }] }
  const soonStartExam = { ...sampleExam, status: '未开始', timeLeft: '距离开始还有20分钟', finished: false, expired: false }
  const scheduledExam = { ...sampleExam, status: '待考试', timeLeft: '2026-12-10 09:00 ~ 11:00', finished: false, expired: false }
  const finishedExamDash = { exams: [{ ...sampleExam, finished: true, expired: false }, { ...sampleExam, examId: 'e2', finished: false, expired: true }] }
  assert.equal(hasActiveChaoxingExam(null), false)
  assert.equal(hasActiveChaoxingExam(finishedExamDash), false)
  assert.equal(hasActiveChaoxingExam(notStartedExamDash), false)
  assert.equal(hasActiveChaoxingExam(activeExamDash), true)
  assert.equal(isChaoxingExamInProgress(soonStartExam), true)
  assert.equal(isChaoxingExamInProgress(scheduledExam, new Date(2026, 11, 10, 8, 29, 0).getTime()), false)
  assert.equal(isChaoxingExamInProgress(scheduledExam, new Date(2026, 11, 10, 8, 35, 0).getTime()), true)
  assert.equal(isChaoxingExamInProgress(scheduledExam, new Date(2026, 11, 10, 10, 0, 0).getTime()), true)
  assert.equal(isChaoxingExamInProgress(scheduledExam, new Date(2026, 11, 10, 11, 5, 0).getTime()), false)
  assert.equal(shouldBlockChaoxingSilentRelogin({ examSafeMode: true, dash: null }), 'exam_safe')
  assert.equal(shouldBlockChaoxingSilentRelogin({ examSafeMode: true, dash: activeExamDash }), 'exam_safe')
  assert.equal(shouldBlockChaoxingSilentRelogin({ examSafeMode: false, dash: activeExamDash }), 'active_exam')
  assert.equal(shouldBlockChaoxingSilentRelogin({ examSafeMode: false, dash: notStartedExamDash }), null)
  assert.equal(shouldBlockChaoxingSilentRelogin({ examSafeMode: false, dash: finishedExamDash }), null)
  assert.equal(
    shouldBlockChaoxingSilentRelogin({
      examSafeMode: false,
      dash: activeExamDash,
      manualDone: { [getChaoxingExamKey(sampleExam)]: Date.now() }
    }),
    null
  )

  // 57. 学习通课程资料课表匹配、目录 HTML 解析与直链下载解析
  assert.equal(matchChaoxingCourseToTimetable('2026-2027-1高等数学A(1)-2026级', ['高等数学A(1)', '大学英语']), true)
  assert.equal(matchChaoxingCourseToTimetable('《毛泽东思想和中国特色社会主义理论体系概论》', ['毛泽东思想和中国特色社会主义理论体系概论']), true)
  assert.equal(matchChaoxingCourseToTimetable('大学体育(3)', ['高等数学A(1)', '线性代数']), false)

  const sampleMaterialsHtml = `
    <table>
      <tr dataid="f101" objectid="abcdef1234567890abcdef12" type="file" dataname="第1章讲义.pdf">
        <td><a class="dataName" href="/mooc2-ans/coursedata/view?dataId=f101">第1章讲义.pdf</a></td>
        <td>2.4 MB</td>
        <td>2026-11-20 10:30</td>
      </tr>
      <tr dataid="d201" type="afolder" enc="enc999">
        <td><a class="folderName" href="javascript:void(0)">期末复习资料</a></td>
      </tr>
    </table>
  `
  const parsedMaterials = parseChaoxingMaterialsHtml(sampleMaterialsHtml, { courseId: 'c10', clazzId: 'cl20', cpi: 'cpi30' })
  assert.equal(parsedMaterials.length, 2)
  assert.equal(parsedMaterials[0].kind, 'folder')
  assert.equal(parsedMaterials[0].name, '期末复习资料')
  assert.equal(parsedMaterials[0].folderEnc, 'enc999')
  assert.equal(parsedMaterials[1].kind, 'file')
  assert.equal(parsedMaterials[1].ext, 'pdf')
  assert.equal(parsedMaterials[1].sizeText, '2.4 MB')
  assert.equal(parsedMaterials[1].objectId, 'abcdef1234567890abcdef12')
  assert.ok(parsedMaterials[1].downloadUrl.includes('dataId=f101'))

  const nestedDivMaterialsHtml = `
    <div class="dataBody">
      <div class="dataBody_td" dataid="f888" type="file">
        <div class="dataBody_file"><a class="overHidden" href="javascript:void(0)" onclick="toOpen('f888')">高等数学期中复习.pptx</a></div>
        <div class="size">5.6 MB</div>
        <div class="time">2026-11-29 14:20</div>
      </div>
    </div>
  `
  const parsedDivMaterials = parseChaoxingMaterialsHtml(nestedDivMaterialsHtml, { courseId: 'c10', clazzId: 'cl20', cpi: 'cpi30' })
  assert.equal(parsedDivMaterials.length, 1)
  assert.equal(parsedDivMaterials[0].name, '高等数学期中复习.pptx')
  assert.equal(parsedDivMaterials[0].ext, 'pptx')
  assert.equal(parsedDivMaterials[0].sizeText, '5.6 MB')

  const toOpenMaterialsHtml = `
    <ul class="list">
      <li><a onclick="toOpen('900123','afolder')" href="javascript:void(0)">实验指导书目录</a></li>
      <li><a onclick="toOpen('900456','file','abcdef1234567890abcdef12')" href="javascript:void(0)">线性代数总复习.pdf</a></li>
    </ul>
  `
  const parsedToOpen = parseChaoxingMaterialsHtml(toOpenMaterialsHtml, { courseId: 'c10', clazzId: 'cl20', cpi: 'cpi30' })
  assert.equal(parsedToOpen.length, 2)
  assert.equal(parsedToOpen[0].kind, 'folder')
  assert.equal(parsedToOpen[0].dataId, '900123')
  assert.equal(parsedToOpen[1].kind, 'file')
  assert.equal(parsedToOpen[1].dataId, '900456')
  assert.equal(parsedToOpen[1].objectId, 'abcdef1234567890abcdef12')

  const resolvedDirect = await resolveChaoxingMaterialDownload(
    {
      get: async () => ({
        status: 200,
        url: 'https://mooc1-1.chaoxing.com/ananas/status/abcdef1234567890abcdef12?flag=normal',
        data: JSON.stringify({ download: 'http://d0.cldisk.com/download/abc.pdf', filename: '第1章讲义.pdf' })
      })
    },
    { courseId: 'c10', clazzId: 'cl20', cpi: 'cpi30' },
    parsedMaterials[1]
  )
  assert.equal(resolvedDirect.url, 'https://d0.cldisk.com/download/abc.pdf')
  assert.equal(resolvedDirect.referer, 'https://pan-yz.chaoxing.com/')

  const hist = normalizeChaoxingDownloadHistory([
    { fileName: '旧讲义.pdf', courseName: '高数', size: 1024, uri: 'content://downloads/1', savedAt: 1000 },
    { fileName: '', uri: 'content://downloads/bad', savedAt: 2000 },
    { fileName: '新讲义.pptx', courseName: '线代', size: 2048, uri: 'content://downloads/2', savedAt: 3000 }
  ])
  assert.equal(hist.length, 2)
  assert.equal(hist[0].fileName, '新讲义.pptx')
  assert.equal(hist[1].fileName, '旧讲义.pdf')

  console.log('58. Testing weekend courses, Chinese/odd-even weeks, and lab/practice schedule integration...')
  const {
    weeksInclude,
    weekRange,
    sessionsForWeek: sessionsForWeekExt,
    scheduleExtras
  } = await import('../src/adapters.ts')

  assert.equal(weeksInclude('第13周', 13), true)
  assert.equal(weeksInclude('第 13 周', 12), false)
  assert.equal(weeksInclude('1-15周(单)', 5), true)
  assert.equal(weeksInclude('1-15周(单)', 6), false)
  assert.equal(weeksInclude('双2-16', 8), true)
  assert.equal(weeksInclude('双2-16', 9), false)
  assert.equal(weeksInclude('12，14、16', 14), true)
  assert.deepEqual(weekRange('第 2-6 周(双), 第13周'), [2, 13])

  const weekendAndLabTable = {
    fetchedAt: '2026-12-03T00:00:00.000Z',
    term: '2026-2027学年1学期',
    courses: [
      {
        no: '101',
        code: 'CS101',
        name: '周末选修课',
        teacher: '张老师',
        credits: '2',
        hours: '32',
        weeks: '第1-16周(双)',
        attendees: '60',
        category: '公选',
        examType: '考查',
        slots: [
          { weeks: '第1-16周(双)', weekday: 6, periods: [3, 4], room: '公教1-201' },
          { weeks: '第12周', weekday: 7, periods: [5, 6], room: '公教2-105' }
        ]
      }
    ],
    labs: [
      {
        课程名称: '[PH101]大学物理实验',
        实验项目: '示波器的使用',
        指导教师: '李老师',
        实验地点: '工科楼B302',
        实验时间: '第12周 星期六[5-6节]',
        批号: '第2批'
      },
      {
        课程名称: '数字逻辑实验',
        实验项目: '计数器设计',
        指导教师: '王老师',
        实验地点: '信息楼401',
        周次: '10-12周(双)',
        星期: '周日',
        节次: '1-4节'
      },
      {
        课程名称: '综合开放实验',
        实验项目: '自主预约项目',
        指导教师: '赵老师',
        实验地点: '实验中心',
        周次: '第12-14周',
        备注: '实验系统预约后参加'
      },
      {
        课程名称: 'C语言程序设计',
        实验项目: '实验八 二维数组程序设计',
        指导教师: '薛冰冰',
        实验地点: '计算机基础机房1(开元公教5-515)',
        实验时间: '14周,星期日,3-4节'
      },
      {
        课程名称: '电工与电子技术B',
        实验项目: '时序逻辑电路',
        指导教师: '郑建华',
        实验地点: '电子技术实验室(开元工科2-307)',
        实验时间: '14周,星期二,1-2节',
        批次: '22'
      }
    ],
    practice: [
      {
        课程代码: 'PR01',
        课程名称: '金工实习',
        起止周: '第17-18周',
        指导教师: '陈老师',
        备注: '工程训练中心'
      }
    ]
  }

  const w12 = sessionsForWeekExt(weekendAndLabTable, 12)
  assert.equal(w12.length, 4)
  assert.equal(w12.some((s) => s.day === 6 && s.start === 3 && s.name === '周末选修课'), true)
  assert.equal(w12.some((s) => s.day === 7 && s.start === 5 && s.name === '周末选修课'), true)
  const satLab = w12.find((s) => s.day === 6 && s.start === 5)
  assert.equal(satLab?.kind, 'lab')
  assert.equal(satLab?.cat, 'lab')
  assert.equal(satLab?.labCourse, '大学物理实验')
  assert.equal(satLab?.labProject, '示波器的使用')
  assert.equal(satLab?.labBatch, '第2批')
  const sunLab = w12.find((s) => s.day === 7 && s.start === 1 && s.end === 4)
  assert.equal(sunLab?.kind, 'lab')
  assert.equal(sunLab?.room, '信息楼401')

  const w11 = sessionsForWeekExt(weekendAndLabTable, 11)
  assert.equal(w11.length, 0)

  const extras12 = scheduleExtras(weekendAndLabTable, 12)
  assert.equal(extras12.length, 6)
  assert.equal(extras12.filter((e) => e.scheduled).length, 4)
  assert.equal(extras12.filter((e) => !e.scheduled && e.activeInWeek).length, 1)
  assert.equal(extras12.find((e) => e.kind === 'practice')?.activeInWeek, false)
  assert.equal(scheduleExtras(weekendAndLabTable, 17).find((e) => e.kind === 'practice')?.activeInWeek, true)

  const w14 = sessionsForWeekExt(weekendAndLabTable, 14)
  assert.equal(w14.some((s) => s.day === 7 && s.start === 3 && s.end === 4 && s.kind === 'lab' && s.labCourse === 'C语言程序设计'), true)
  assert.equal(w14.some((s) => s.day === 2 && s.start === 1 && s.end === 2 && s.kind === 'lab' && s.labBatch === '22'), true)

  console.log('59. Testing cross-week session anchor and currentWeek calculation (Issue #2)...')
  const { anchorFromSession, computeCurrentWeek, localMondayString } = await import('../src/adapters.ts')
  const sunNight = new Date(2026, 10, 29, 22, 30, 0)
  const monEarly = new Date(2026, 10, 30, 0, 5, 0)
  const thuMorning = new Date(2026, 11, 3, 9, 51, 0)
  assert.equal(localMondayString(sunNight), '2026-11-23')
  assert.equal(localMondayString(monEarly), '2026-11-30')

  // Last Sunday cached week 13 must anchor to 2026-11-23 and advance to week 14 on Monday 11-30
  const staleSundayAnchor = anchorFromSession({
    currentWeek: 13,
    checkedAt: sunNight.toISOString(),
    verified: true
  })
  assert.deepEqual(staleSundayAnchor, { week: 13, monday: '2026-11-23' })
  assert.equal(computeCurrentWeek(staleSundayAnchor, monEarly), 14)
  assert.equal(computeCurrentWeek(staleSundayAnchor, thuMorning), 14)

  // Unverified or missing checkedAt session must NOT overwrite anchor
  assert.equal(anchorFromSession({ currentWeek: 13, checkedAt: '', verified: false }), null)
  assert.equal(anchorFromSession({ currentWeek: 13, checkedAt: sunNight.toISOString(), verified: false }), null)
  assert.equal(anchorFromSession({ currentWeek: null, checkedAt: thuMorning.toISOString(), verified: true }), null)

  console.log('60. Testing Phase 1 stability: priority engine queue, openInApp busy guard, and per-step retireStudyData...')
  const { createEngineQueue, canOpenInAppOverlay, runRetirementSteps } = await import('../src/android/lib/engine-queue.ts')
  const eq = createEngineQueue()
  const order = []
  let releaseFirst
  const firstHold = new Promise((resolve) => { releaseFirst = resolve })

  const p1 = eq.enqueue(async () => {
    order.push('in-flight')
    await firstHold
    return 'done-1'
  }, 'low')
  assert.equal(eq.isBusy(), true)

  const pLow = eq.enqueue(async () => { order.push('low'); return 'low' }, 'low')
  const pNorm1 = eq.enqueue(async () => { order.push('norm-1'); throw new Error('isolated-boom') }, 'normal')
  const pNorm2 = eq.enqueue(async () => { order.push('norm-2'); return 'norm-2' }, 'normal')
  const pHigh = eq.enqueue(async () => { order.push('high'); return 'high' }, 'high')

  assert.equal(eq.hasPendingHigherThan('low'), true)
  assert.equal(eq.pendingCount('normal'), 3)
  assert.equal(eq.pendingCount('low'), 4)

  releaseFirst()
  assert.equal(await p1, 'done-1')
  assert.equal(await pHigh, 'high')
  await assert.rejects(pNorm1, /isolated-boom/)
  assert.equal(await pNorm2, 'norm-2')
  assert.equal(await pLow, 'low')
  assert.deepEqual(order, ['in-flight', 'high', 'norm-1', 'norm-2', 'low'])
  assert.equal(eq.isBusy(), false)
  assert.equal(eq.hasPendingHigherThan('low'), false)

  assert.equal(canOpenInAppOverlay({ opening: false, authOverlayBusy: false }), true)
  assert.equal(canOpenInAppOverlay({ opening: true, authOverlayBusy: false }), false)
  assert.equal(canOpenInAppOverlay({ opening: false, authOverlayBusy: true }), false)

  const memStore = new Map()
  const retireStorage = {
    getItem: (k) => (memStore.has(k) ? memStore.get(k) : null),
    setItem: (k, v) => { memStore.set(k, String(v)) }
  }
  const runs = { reminders: 0, credentials: 0, cookies: 0 }
  let failCookies = true
  const makeSteps = () => [
    ['reminders', async () => { runs.reminders += 1 }],
    ['credentials', async () => { runs.credentials += 1 }],
    ['cookies', async () => {
      runs.cookies += 1
      if (failCookies) throw new Error('cookie jar busy')
    }]
  ]
  const firstPass = await runRetirementSteps(retireStorage, makeSteps())
  assert.equal(firstPass, false)
  assert.equal(retireStorage.getItem('haust.storage.retirement.v1'), null)
  assert.deepEqual(runs, { reminders: 1, credentials: 1, cookies: 1 })

  // Second pass retries ONLY cookies; reminders & credentials are already marked done
  failCookies = false
  const secondPass = await runRetirementSteps(retireStorage, makeSteps())
  assert.equal(secondPass, true)
  assert.equal(retireStorage.getItem('haust.storage.retirement.v1'), 'complete')
  assert.deepEqual(runs, { reminders: 1, credentials: 1, cookies: 2 })

  // Third pass is a complete no-op
  const thirdPass = await runRetirementSteps(retireStorage, makeSteps())
  assert.equal(thirdPass, true)
  assert.deepEqual(runs, { reminders: 1, credentials: 1, cookies: 2 })

  console.log('61. Testing Phase 3 offline 3D campus map GeoJSON & classroom-to-building matcher...')
  const {
    KAIYUAN_BUILDINGS,
    KAIYUAN_POIS,
    matchRoomToBuilding,
    buildExternalNavUrl
  } = await import('../src/campus-map.ts')
  assert.equal(KAIYUAN_BUILDINGS.length >= 65, true)
  assert.equal(KAIYUAN_POIS.filter((p) => p.category === 'express').length >= 5, true)
  assert.equal(KAIYUAN_POIS.filter((p) => p.category === 'bath').length >= 3, true)
  assert.equal(matchRoomToBuilding('博园')?.name, '博园')
  assert.equal(matchRoomToBuilding('开元公教5-515')?.name, '公教5教学楼')
  assert.equal(matchRoomToBuilding('计算机基础机房1(开元公教5-515)')?.name, '公教5教学楼')
  assert.equal(matchRoomToBuilding('开元工科6号楼工6-103多媒体')?.name, '工科6号楼')
  assert.equal(matchRoomToBuilding('电子技术实验室(开元工科2-307)')?.name, '工科2号楼')
  assert.equal(matchRoomToBuilding('河南科技大学图书馆')?.name, '图书馆')
  assert.equal(matchRoomToBuilding('校医院')?.name, '校医院')
  assert.equal(matchRoomToBuilding('文科一号楼203')?.name, '文科1号楼')
  assert.equal(matchRoomToBuilding('工程训练中心')?.name, '工程试验中心')
  assert.equal(matchRoomToBuilding('嘉园4号楼')?.name, '嘉园4号楼')
  assert.equal(matchRoomToBuilding('嘉园6号楼')?.name, '嘉园6号楼')
  assert.equal(matchRoomToBuilding('菁园餐厅')?.name, '菁园餐厅')
  assert.equal(matchRoomToBuilding('乾元餐厅')?.name, '乾元餐厅')
  assert.equal(matchRoomToBuilding('体育(1)')?.name, '体育馆')
  assert.match(buildExternalNavUrl('博园', [112.415, 34.603]), /^https:\/\/uri\.amap\.com\/marker\?position=112\.415,34\.603/)

  console.log('62. Testing idle classrooms slot merger, free-run calculator, and building matcher...')
  const {
    getDefaultSlotIndex,
    findWeekForDate,
    mergeClassroomDaySlots,
    describeFreeRun,
    matchBuildingOption,
    extractClassroomFloor,
    compactClassroomName,
    normalizeApiDate,
    sortBuildings
  } = await import('../src/android/lib/classrooms.ts')
  assert.equal(getDefaultSlotIndex(new Date(2026, 11, 9, 8, 30)), 0)
  assert.equal(getDefaultSlotIndex(new Date(2026, 11, 9, 10, 20)), 1)
  assert.equal(getDefaultSlotIndex(new Date(2026, 11, 9, 14, 15)), 2)
  assert.equal(getDefaultSlotIndex(new Date(2026, 11, 9, 16, 10)), 3)
  assert.equal(getDefaultSlotIndex(new Date(2026, 11, 9, 19, 5)), 4)
  assert.equal(getDefaultSlotIndex(new Date(2026, 11, 9, 21, 0)), 0)

  const matchedWeek = findWeekForDate(
    [
      { weekOfSemester: '14', startDay: '2026-12-07', endDay: '2026-12-13' },
      { weekOfSemester: '15', startDay: '2026-12-14', endDay: '2026-12-20' }
    ],
    '2026-12-09'
  )
  assert.deepEqual(matchedWeek, {
    weekOfSemester: '14',
    startDay: '2026-12-07',
    endDay: '2026-12-13',
    weekday: 3
  })

  const mergedRooms = mergeClassroomDaySlots(
    [
      [{ building: '公教1', classroom: '1-201', campus: '开元校区', roomType: '多媒体', seat: 120 }],
      [
        { building: '公教1', classroom: '1-201', campus: '开元校区', roomType: '多媒体', seat: 120 },
        { building: '公教1', classroom: '1-101', campus: '开元校区', roomType: '普通', seat: 60 }
      ],
      [{ building: '公教1', classroom: '1-201', campus: '开元校区', roomType: '多媒体', seat: 120 }],
      [],
      [{ building: '公教1', classroom: '1-101', campus: '开元校区', roomType: '普通', seat: 60 }]
    ],
    '开元校区',
    '公教1'
  )
  assert.equal(mergedRooms.length, 2)
  assert.equal(mergedRooms[0].classroom, '1-101')
  assert.deepEqual(mergedRooms[0].freeSlots, [false, true, false, false, true])
  assert.equal(mergedRooms[1].classroom, '1-201')
  assert.deepEqual(mergedRooms[1].freeSlots, [true, true, true, false, false])

  assert.equal(describeFreeRun([true, true, true, true, true], 1).label, '全天空闲')
  assert.equal(describeFreeRun([true, true, true, false, false], 1).label, '第 1–6 节连空 · 至 15:40')
  assert.equal(describeFreeRun([false, true, false, false, true], 1).label, '第 3–4 节空闲 · 至 11:50')

  assert.equal(matchBuildingOption(['公教1', '公教2', '工科2号楼'], '公教1教学楼'), '公教1')
  assert.equal(matchBuildingOption(['公教1', '公教2', '工科2号楼'], '开元工科2'), '工科2号楼')
  assert.deepEqual(extractClassroomFloor('公教1-305'), { order: 3, label: '3 楼' })
  assert.deepEqual(extractClassroomFloor('B102'), { order: 0, label: '地下层' })
  assert.equal(compactClassroomName('开元公教1号楼', '开元公教1-402多媒体*'), '402')
  assert.deepEqual(sortBuildings(['开元工科5号楼', '开元公教2号楼', '开元公教1号楼']), ['开元公教1号楼', '开元公教2号楼', '开元工科5号楼'])
  assert.equal(normalizeApiDate(new Date(2026, 11, 7).getTime()), '2026-12-07')
  assert.equal(normalizeApiDate(String(new Date(2026, 11, 13).getTime())), '2026-12-13')
  assert.equal(normalizeApiDate('2026-12-09T00:00:00Z'), '2026-12-09')

  console.log('63. Testing adapter refresh budgets, request coalescing, and account reset races...')
  await testRefreshAdapters()

  console.log('64. Testing query speed optimizations: persisted aircon session & Chaoxing pEnc cache...')
  {
    const { createCloudPaymentSession } = await import('../../desktop/src/lib/aircon-session.mjs')
    let persisted = { cookies: 'SESSION=persisted-abc', activatedAt: Date.now() - 30_000 }
    let bootstrapCalls = 0
    const seenUrls = []
    const session = createCloudPaymentSession(
      async (url, headers) => {
        seenUrls.push({ url, cookie: headers.Cookie || '' })
        return { status: 200, data: JSON.stringify({ returncode: '100', quantity: '42.5', quantityunit: '度' }) }
      },
      async () => {
        bootstrapCalls += 1
        return { cookies: 'SESSION=fresh-xyz', mode: 'auth-http-fast' }
      },
      undefined,
      {
        read: () => persisted,
        write: (val) => { persisted = val }
      }
    )
    const res = await session('https://h5cloud.17wanxiao.com:18443/CloudPayment/user/getRoomState.do?roomverify=1')
    assert.equal(res.status, 200)
    assert.equal(bootstrapCalls, 0, 'persisted valid aircon session must skip bootstrap')
    assert.equal(seenUrls.length, 1)
    assert.match(seenUrls[0].cookie, /SESSION=persisted-abc/)
    session.reset()
    assert.equal(persisted, null, 'reset must clear persisted aircon session')

    const { fetchChaoxingProgressFast, clearChaoxingPencCache } = await import('../src/android/lib/chaoxing.ts')
    const memStore = new Map()
    const prevStorage = globalThis.localStorage
    globalThis.localStorage = {
      getItem: (k) => (memStore.has(k) ? memStore.get(k) : null),
      setItem: (k, v) => { memStore.set(k, String(v)) },
      removeItem: (k) => { memStore.delete(k) },
      clear: () => memStore.clear()
    }
    try {
      clearChaoxingPencCache()
      let indexHits = 0
      let jobHits = 0
      const mockCourses = [
        { courseId: '101', clazzId: '201', cpi: '301', enc: 'a+b/c=', courseName: '高数', teacherName: '张老师', url: 'https://mooc1.chaoxing.com/c1' }
      ]
      const mockHttp = {
        getCookies: async () => 'UID=1',
        get: async (url) => {
          if (url.includes('/study-data/index')) {
            indexHits += 1
            return { status: 200, url, data: '<input id="pEnc" value="cached-enc-1" />' }
          }
          if (url.includes('/stat2/study-data/job')) {
            jobHits += 1
            return { status: 200, url, data: JSON.stringify({ status: true, data: { job: 5, publishJobNum: 10 } }) }
          }
          throw new Error('unexpected url: ' + url)
        }
      }
      const first = await fetchChaoxingProgressFast(mockHttp, [], { loadCourses: async () => mockCourses, delayMs: 0 })
      assert.equal(first.progress[0].completedTasks, 5)
      assert.equal(indexHits, 1)
      assert.equal(jobHits, 1)

      const second = await fetchChaoxingProgressFast(mockHttp, [], { loadCourses: async () => mockCourses, delayMs: 0 })
      assert.equal(second.progress[0].completedTasks, 5)
      assert.equal(new URL(first.progress[0].url).searchParams.get('stuenc'), 'a+b/c=')
      assert.equal(second.progress[0].url, first.progress[0].url)
      assert.equal(indexHits, 1, 'second progress fetch should reuse cached pEnc without hitting /study-data/index')
      assert.equal(jobHits, 2)
    } finally {
      globalThis.localStorage = prevStorage
    }
  }

  console.log('65. Testing Android native push scheduler and low-power dedup alerts...')
  {
    const {
      buildLiveCourseSessions,
      buildNativePushSchedules,
      checkAndNotifyLowPower,
      DEFAULT_NATIVE_PUSH_PREFS,
      getNativePushStatus,
      NATIVE_PUSH_PREFS_KEY,
      openNativeBatterySettings,
      readNativePushPrefs,
      writeNativePushPrefs
    } = await import('../src/android/lib/native-push.ts')
    assert.equal((await getNativePushStatus()).ignoringBatteryOptimizations, false)
    assert.equal(await openNativeBatterySettings(), false)
    // 固定基准时间：2026-12-14（周一）07:00
    const baseNow = new Date(2026, 11, 14, 7, 0, 0, 0).getTime()
    const sampleTable = {
      fetchedAt: new Date(baseNow).toISOString(),
      term: '2026-2027学年1学期',
      courses: [
        {
          no: '1',
          code: 'CS101',
          name: '高等数学',
          teacher: '李老师',
          credits: '4',
          hours: '64',
          weeks: '1-16',
          attendees: '60',
          category: '必修',
          examType: '考试',
          slots: [{ weeks: '1-16', weekday: 1, periods: [1, 2], room: '开元公教1-201' }]
        }
      ]
    }
    const sampleExams = [
      { batch: '期末', code: 'CS101', name: '高等数学', type: '笔试', date: '2026-12-16', time: '09:00-11:00', room: '公教2-311', seat: '12', status: '', note: '' }
    ]
    const sampleCx = {
      loggedIn: true,
      fetchedAt: new Date(baseNow).toISOString(),
      works: [
        { courseId: 'c1', workId: 'w1', clazzId: 'cl1', course: '大学物理', title: '第5章作业', status: '未交', uncommitted: true, expired: false, leftTime: '剩余 1天15小时', url: '' }
      ],
      exams: []
    }
    const enabledPrefs = { ...DEFAULT_NATIVE_PUSH_PREFS, enabled: true, liveCourse: true, courseLeadMinutes: 15, digestTime: '07:30' }
    assert.equal(buildNativePushSchedules({ table: sampleTable, currentWeek: 15, exams: sampleExams, chaoxingDash: sampleCx }, DEFAULT_NATIVE_PUSH_PREFS, baseNow).length, 0)

    const items = buildNativePushSchedules(
      { table: sampleTable, currentWeek: 15, exams: sampleExams, chaoxingDash: sampleCx },
      enabledPrefs,
      baseNow
    )
    const liveSessions = buildLiveCourseSessions({ table: sampleTable, currentWeek: 15 }, enabledPrefs, baseNow)
    assert.equal(liveSessions.length, 1, 'live course sessions should cover upcoming class with startAt/endAt')
    assert.equal(liveSessions[0].name, '高等数学')
    assert.equal(liveSessions[0].startAt - liveSessions[0].remindAt, 15 * 60_000)
    const mondayAt = (hour, minute) => new Date(2026, 11, 14, hour, minute).getTime()
    assert.deepEqual(liveSessions[0].segments, [
      { startAt: mondayAt(8, 0), endAt: mondayAt(8, 45) },
      { startAt: mondayAt(8, 55), endAt: mondayAt(9, 40) }
    ], 'consecutive periods within one slot retain the intervening break')

    const splitTable = {
      ...sampleTable,
      courses: [{
        ...sampleTable.courses[0],
        slots: [
          ...sampleTable.courses[0].slots,
          { weeks: '1-16', weekday: 1, periods: [3, 4, 5], room: '开元公教1-201' },
          { weeks: '1-16', weekday: 2, periods: [1], room: '开元公教1-201' }
        ]
      }]
    }
    const splitInput = { table: splitTable, currentWeek: 15 }
    const splitSessions = buildLiveCourseSessions(splitInput, enabledPrefs, baseNow)
    assert.deepEqual(splitSessions.map((s) => s.segments.length), [4, 1, 1],
      'adjacent same-course slots merge across short gaps and split across lunch and different days')
    assert.equal(splitSessions[0].endAt, mondayAt(11, 40))
    assert.deepEqual(buildLiveCourseSessions(splitInput, enabledPrefs, mondayAt(8, 50))[0], splitSessions[0],
      'syncing during a break preserves the full session and mute key')
    assert.deepEqual(buildLiveCourseSessions(splitInput, { ...enabledPrefs, course: false, liveCourse: false, bedtime: true }, baseNow), splitSessions,
      'bedtime can read the timetable with live and standard course reminders disabled')
    assert.deepEqual(buildLiveCourseSessions(splitInput, {
      ...enabledPrefs, course: false, liveCourse: false, autoMuteMedia: true, quietDelayRestoreMinutes: 5
    }, mondayAt(11, 43))[0], splitSessions[0], 'quiet-only sync retains sessions in the restore delay')
    assert.deepEqual(buildLiveCourseSessions(splitInput, {
      ...enabledPrefs, autoDnd: true, quietDelayRestoreMinutes: 5
    }, mondayAt(11, 45))[0], splitSessions[1], 'quiet data expires at the restore boundary')
    assert.ok(!items.some((it) => it.channel === 'haust_course'), 'liveCourse=true must suppress duplicate standard course alarms')
    assert.ok(items.some((it) => it.channel === 'haust_digest' && it.body.includes('高等数学')))
    assert.ok(items.some((it) => it.channel === 'haust_exam' && it.route === 'exam' && it.title.includes('高等数学')))
    assert.ok(items.some((it) => it.channel === 'haust_exam' && it.route === 'dashboard' && it.title.includes('第5章作业')))

    const standardOnlyItems = buildNativePushSchedules(
      { table: sampleTable, currentWeek: 15, exams: sampleExams, chaoxingDash: sampleCx },
      { ...enabledPrefs, liveCourse: false },
      baseNow
    )
    assert.ok(standardOnlyItems.some((it) => it.channel === 'haust_course' && it.title.includes('高等数学') && it.route === 'schedule'))

    const memStore = new Map()
    const prevStorage = globalThis.localStorage
    globalThis.localStorage = {
      getItem: (k) => (memStore.has(k) ? memStore.get(k) : null),
      setItem: (k, v) => { memStore.set(k, String(v)) },
      removeItem: (k) => { memStore.delete(k) },
      clear: () => memStore.clear()
    }
    try {
      const newPrefs = {
        autoMuteMedia: false,
        soundMode: 'silent',
        quietLeadMinutes: 0,
        quietDelayRestoreMinutes: 0,
        showLiveActions: true,
        duringClassLive: true,
        breakLive: true,
        bedtime: false,
        bedtimeTime: '22:00'
      }
      assert.deepEqual(readNativePushPrefs(), DEFAULT_NATIVE_PUSH_PREFS)
      memStore.set(NATIVE_PUSH_PREFS_KEY, JSON.stringify({ enabled: true, autoDnd: true }))
      const migrated = readNativePushPrefs()
      assert.deepEqual(Object.fromEntries(Object.keys(newPrefs).map((key) => [key, migrated[key]])), newPrefs)
      assert.equal(migrated.autoDnd, true)
      const customPrefs = {
        ...enabledPrefs,
        autoDnd: true,
        autoMuteMedia: true,
        soundMode: 'vibrate',
        quietLeadMinutes: 5,
        quietDelayRestoreMinutes: 10,
        showLiveActions: false,
        duringClassLive: false,
        breakLive: false,
        bedtime: true,
        bedtimeTime: '21:45'
      }
      writeNativePushPrefs(customPrefs)
      assert.deepEqual(readNativePushPrefs(), customPrefs)
      writeNativePushPrefs({ ...enabledPrefs, quietLeadMinutes: 7, quietDelayRestoreMinutes: -5, soundMode: 'loud', bedtimeTime: '25:00' })
      assert.deepEqual(readNativePushPrefs(), enabledPrefs)

      const sent = []
      const lowDorm = {
        status: 'ok',
        reading: {
          room: { areaId: '1', areaName: '开元', buildId: '2', buildName: '菁园1号楼', roomId: '305', roomName: '305' },
          remainingKwh: 6.4,
          usedKwh: 100,
          quantityUnit: '度',
          fetchedAt: new Date(baseNow).toISOString()
        }
      }
      const c1 = await checkAndNotifyLowPower({ dormElectricity: lowDorm, airconElectricity: null }, enabledPrefs, baseNow, async (p) => { sent.push(p) })
      assert.equal(c1, 1)
      assert.equal(sent[0].channel, 'haust_power')
      const c2 = await checkAndNotifyLowPower({ dormElectricity: lowDorm, airconElectricity: null }, enabledPrefs, baseNow + 3600_000, async (p) => { sent.push(p) })
      assert.equal(c2, 0, 'low-power alert should deduplicate within 24h')
      const recoveredDorm = { ...lowDorm, reading: { ...lowDorm.reading, remainingKwh: 35 } }
      await checkAndNotifyLowPower({ dormElectricity: recoveredDorm, airconElectricity: null }, enabledPrefs, baseNow + 7200_000, async (p) => { sent.push(p) })
      const c3 = await checkAndNotifyLowPower({ dormElectricity: lowDorm, airconElectricity: null }, enabledPrefs, baseNow + 10800_000, async (p) => { sent.push(p) })
      assert.equal(c3, 1, 'low-power alert should re-arm after balance recovers above threshold')
    } finally {
      globalThis.localStorage = prevStorage
    }
  }

  // 西苑校区离线地图、自动识别与跨校区教室匹配单测
  {
    const {
      XIYUAN_CAMPUS,
      XIYUAN_BUILDINGS,
      XIYUAN_POIS,
      detectCampusFromText,
      detectDefaultCampus,
      matchRoomToCampusBuilding,
      buildAmapAppUrl,
      buildBaiduAppUrl
    } = await import('../src/campus-map.ts')
    assert.equal(XIYUAN_CAMPUS.campusId, 'xiyuan')
    assert.equal(XIYUAN_CAMPUS.campus.features.length, 2, 'Xiyuan campus should include both north and south yards')
    assert.ok(XIYUAN_BUILDINGS.length >= 70, 'Xiyuan should have full OSM building footprints')
    assert.ok(XIYUAN_POIS.some((p) => p.category === 'gate') && XIYUAN_POIS.some((p) => p.category === 'express'))

    assert.equal(detectCampusFromText('西苑北院10号楼-201'), 'xiyuan')
    assert.equal(detectCampusFromText('南院3号学生公寓'), 'xiyuan')
    assert.equal(detectCampusFromText('开元公教2-311'), 'kaiyuan')
    assert.equal(detectCampusFromText('乾园8号楼'), 'kaiyuan')
    assert.equal(detectDefaultCampus({ rooms: ['西苑北院10-201', '西苑南院2-103'] }), 'xiyuan')
    assert.equal(detectDefaultCampus({ rooms: ['开元公教1-101'], dormRoom: '嘉园10号楼' }), 'kaiyuan')
    assert.equal(detectDefaultCampus({ rooms: [] }), 'kaiyuan')

    const m1 = matchRoomToCampusBuilding('西苑北院10号楼102')
    assert.equal(m1?.campusId, 'xiyuan')
    assert.equal(m1?.building.name, '10号楼')
    const m2 = matchRoomToCampusBuilding('西苑图书馆')
    assert.equal(m2?.campusId, 'xiyuan')
    assert.equal(m2?.building.name, '图书馆')
    const m3 = matchRoomToCampusBuilding('开元公教5-515', 'xiyuan')
    assert.equal(m3?.campusId, 'kaiyuan')
    assert.equal(m3?.building.name, '公教5教学楼')
    const m4 = matchRoomToCampusBuilding('开元嘉园17号楼')
    assert.equal(m4?.campusId, 'kaiyuan')
    assert.equal(m4?.building.name, '嘉园17号楼')
    const m5 = matchRoomToCampusBuilding('龙门实验室')
    assert.equal(m5?.campusId, 'kaiyuan')
    assert.equal(m5?.building.name, '龙门实验室')

    assert.ok(decodeURIComponent(buildAmapAppUrl('北院10号楼', [112.367, 34.666], 'xiyuan')).includes('西苑校区'))
    assert.ok(decodeURIComponent(buildBaiduAppUrl('西苑图书馆', [112.369, 34.662], 'xiyuan')).includes('西苑校区'))

    const { KAIYUAN_CAMPUS } = await import('../src/campus-map.ts')
    const { getCampusMapDetails } = await import('../src/map-details.ts')
    const kyDetails = getCampusMapDetails('kaiyuan', KAIYUAN_CAMPUS)
    const xyDetails = getCampusMapDetails('xiyuan', XIYUAN_CAMPUS)
    assert.ok(kyDetails.sportsLines.features.some((f) => f.properties.kind === 'track-lane'))
    assert.ok(kyDetails.sportsLines.features.some((f) => f.properties.kind === 'pitch-line'))
    assert.ok(kyDetails.sportsLines.features.some((f) => f.properties.kind === 'court-line'))
    assert.ok(kyDetails.elevated.features.some((f) => f.properties.kind === 'bridge-deck'))
    assert.ok(xyDetails.sportsLines.features.some((f) => f.properties.kind === 'track-lane'))
    assert.ok(xyDetails.sportsLines.features.some((f) => f.properties.kind === 'court-line'))
    assert.ok(xyDetails.elevated.features.some((f) => f.properties.kind === 'overpass-deck'))
    assert.ok(xyDetails.elevated.features.some((f) => f.properties.kind === 'overpass-stair'))
    assert.ok(kyDetails.roadLabels.length >= 6 && xyDetails.roadLabels.length >= 6)
  }

  console.log('66. Testing Chaoxing exam window expiration/countdown & updated dual-campus labels...')
  {
    const { isChaoxingExamExpired, parseExamWindowMs } = await import('../src/android/lib/chaoxing.ts')
    const now = new Date(2026, 11, 16, 16, 45, 0).getTime()
    const pastExam = {
      examId: 'old-1', courseId: 'c1', classId: 'cl1', title: '2022-2023-1试题(A)',
      course: '程序设计', status: '进行中', timeLeft: '2026-01-05 16:38 至 2026-01-06 23:38',
      finished: false, expired: false, url: 'https://mooc1.chaoxing.com/exam/1'
    }
    const activeExam = {
      examId: 'cur-1', courseId: 'c1', classId: 'cl1', title: '《C语言程序设计》模拟试卷',
      course: 'C语言', status: '进行中', timeLeft: '2026-12-13 08:45 至 2026-12-18 08:45',
      finished: false, expired: false, url: 'https://mooc1.chaoxing.com/exam/2'
    }
    assert.equal(isChaoxingExamExpired(pastExam, now), true)
    assert.equal(isChaoxingExamExpired(activeExam, now), false)
    assert.ok(parseExamWindowMs(activeExam.timeLeft)?.endMs)
    const filteredTodos = buildChaoxingTodos([], [pastExam, activeExam], now)
    assert.equal(filteredTodos.length, 1)
    assert.equal(filteredTodos[0].title, activeExam.title)
    assert.equal(filteredTodos[0].minutes, 40 * 60)

    const { KAIYUAN_BUILDINGS, XIYUAN_BUILDINGS, matchRoomToCampusBuilding } = await import('../src/campus-map.ts')
    assert.equal(XIYUAN_BUILDINGS.some((b) => b.name === '12号公寓楼'), false)
    assert.equal(XIYUAN_BUILDINGS.some((b) => b.id === 'w-370032591'), false)
    assert.equal(matchRoomToCampusBuilding('西苑南院食堂')?.building.name, '南院食堂（南苑餐厅）')
    assert.equal(matchRoomToCampusBuilding('西苑大学生活动中心')?.building.name, '南院食堂（南苑餐厅）')
    const jy4 = KAIYUAN_BUILDINGS.find((b) => b.name === '嘉园4号楼')
    const jy8 = KAIYUAN_BUILDINGS.find((b) => b.name === '嘉园8号楼')
    assert.ok(jy4 && jy8 && jy4.center[0] > jy8.center[0], '嘉园4号楼应在东侧、嘉园8号楼应在西侧')

    // 宿舍电费三级选项缓存 & 高/低优先级验证
    const { createDormElectricityService } = await import('../src/android/lib/dorm-electricity.ts')
    const dormStore = new Map()
    const storageMock = {
      getItem: (k) => (dormStore.has(k) ? dormStore.get(k) : null),
      setItem: (k, v) => { dormStore.set(k, String(v)) },
      removeItem: (k) => { dormStore.delete(k) }
    }
    let postCalls = 0
    const priorities = []
    let authed = false
    const dormSvc = createDormElectricityService(storageMock, {
      async post(url) {
        postCalls += 1
        if (!authed) return { status: 401, data: '', error: 'auth' }
        if (url.includes('Token/Csrf')) return { status: 200, data: '"csrf-ok"' }
        return { status: 200, data: JSON.stringify({ IsSuccess: true, Content: [{ value: '1', label: '开元嘉园' }] }) }
      },
      async ensureSession(priority) {
        priorities.push(priority)
        authed = true
        return true
      }
    })
    const r1 = await dormSvc.listRooms({ stage: 'areas' }, { priority: 'low' })
    assert.equal(r1.status, 'ok')
    assert.equal(r1.options[0].name, '开元嘉园')
    assert.equal(priorities[0], 'low')
    const callsAfterFirst = postCalls
    const r2 = await dormSvc.listRooms({ stage: 'areas' })
    assert.equal(r2.status, 'ok')
    assert.equal(postCalls, callsAfterFirst, '命中 7 天缓存后不应重复请求')
    const r3 = await dormSvc.listRooms({ stage: 'areas' }, { force: true })
    assert.equal(r3.status, 'ok')
    assert.ok(postCalls > callsAfterFirst, 'force=true 应绕过缓存重新拉取')
  }

  console.log('67. Testing diagnostic PII redaction & GitHub Issue builder...')
  {
    const { sanitizeDiagnosticText, sanitizeDiagnosticUrl, buildGitHubIssueUrl } = await import('../src/lib/diagnostics.ts')
    const dirty = 'login fail user=202412345678 phone=13812345678 password=MySecret! cookie=JSESSIONID=abc123 eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIyMDI0MTIzNDU2NzgifQ.signaturePayload123 https://cas.haust.edu.cn/cas/login;jsessionid=XYZ?service=foo&ticket=ST-999'
    const clean = sanitizeDiagnosticText(dirty)
    assert.ok(!clean.includes('202412345678'), '学号必须被脱敏')
    assert.ok(!clean.includes('13812345678'), '手机号必须被脱敏')
    assert.ok(!clean.includes('MySecret!'), '密码必须被脱敏')
    assert.ok(!clean.includes('signaturePayload123'), '裸 JWT 必须被脱敏')
    assert.ok(clean.includes('[JWT]'), '裸 JWT 应替换为 [JWT]')
    assert.ok(!clean.includes('XYZ'), 'jsessionid 必须被脱敏')
    assert.ok(!clean.includes('ST-999'), 'URL ticket 参数必须被剥离')
    const jsonDirty = JSON.stringify({
      password: 'JsonPassword99',
      idToken: 'tok_secret_value_abc',
      authorization: 'Bearer cc_dev_live_token_98765',
      user: 'user_202498765432',
      idCard: '41030520040516123X'
    })
    const jsonClean = sanitizeDiagnosticText(jsonDirty)
    assert.ok(!jsonClean.includes('JsonPassword99'), 'JSON 引号密码必须被脱敏')
    assert.ok(!jsonClean.includes('tok_secret_value_abc'), 'JSON idToken 必须被脱敏')
    assert.ok(!jsonClean.includes('cc_dev_live_token_98765'), 'Bearer 令牌必须被脱敏')
    assert.ok(!jsonClean.includes('202498765432'), '带前缀学号必须被脱敏')
    assert.ok(!jsonClean.includes('41030520040516123X'), '18位身份证号必须被脱敏')

    const { diagLog, buildDiagnosticReport } = await import('../src/lib/diagnostics.ts')
    const logKey = 'haust.diag.logs.v1'
    const previousLogs = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
    const records = new Map()
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
      getItem: (key) => records.get(key) ?? null,
      setItem: (key, value) => records.set(key, value)
    } })
    try {
      const samples = [
        ['HTTP 401 Cookie: pref=first-fixture; CASTGC=second-cookie-fixture', 'second-cookie-fixture'],
        [JSON.stringify({ password: "quote'password-fixture" }), 'password-fixture'],
        [JSON.stringify({ token: 'escaped"token-fixture' }), 'token-fixture']
      ]
      for (const [message, secret] of samples) {
        diagLog('auth:fixture', message, 'error')
        assert.ok(!records.get(logKey).includes(secret), '写入本地时必须删掉敏感值')
      }
      const existing = JSON.parse(records.get(logKey))
      existing.push({ at: Date.now(), level: 'error', tag: 'auth:legacy', msg: 'Cookie: p=legacy-first; sid=legacy-secret-fixture' })
      records.set(logKey, JSON.stringify(existing))
      const report = buildDiagnosticReport({ appVersion: 'fixture' })
      const feedback = new URL(buildGitHubIssueUrl(report)).searchParams.get('body')
      for (const text of [report, feedback]) {
        assert.match(text, /auth:fixture.*HTTP 401/, '保留模块和错误状态')
        for (const [, secret] of samples) assert.ok(!text.includes(secret))
        assert.ok(!text.includes('legacy-secret-fixture'), '覆盖升级后的历史日志也必须脱敏')
      }
    } finally {
      if (previousLogs) Object.defineProperty(globalThis, 'localStorage', previousLogs)
      else delete globalThis.localStorage
    }

    const { isValidSha256Hex } = await import('../src/updater.ts')
    assert.ok(compareSemver('0.3.9-beta10', '0.3.9-beta2') > 0, 'SemVer beta10 应大于 beta2')
    assert.equal(isValidSha256Hex(''), false)
    assert.equal(isValidSha256Hex('aaa'), false)
    assert.equal(isValidSha256Hex('a'.repeat(64)), true)
    assert.equal(
      sanitizeDiagnosticUrl('https://cas.haust.edu.cn/cas/login;jsessionid=ABCDEF?service=http://jwgl.haust.edu.cn'),
      'https://cas.haust.edu.cn/cas/login;jsessionid=[REDACTED]'
    )
    const issueUrl = buildGitHubIssueUrl('### test report')
    assert.ok(issueUrl.startsWith('https://github.com/asweopqvcbmbko-cmyk/kexiaomiao/issues/new?'))
    assert.equal(
      classifySchoolPage('https://cas-haust-edu-cn-s.haust.edu.cn/cas/login;jsessionid=ABCDEF?service=https://jwgl-haust-edu-cn-s.haust.edu.cn/eams/'),
      'expired',
      '带 jsessionid 的 CAS 登录页必须识别为 expired'
    )
    assert.equal(
      classifySchoolPage('https://cas.haust.edu.cn/authserver/login?service=https://jwgl.haust.edu.cn/'),
      'expired',
      'authserver 登录页必须识别为 expired'
    )
  }

  console.log('68. Testing Umami DAU daily event deduplication & cache token persistence...')
  {
    const mem = new Map()
    const origLS = globalThis.localStorage
    const origFetch = globalThis.fetch
    const origWindow = globalThis.window
    const requests = []
    globalThis.localStorage = {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => mem.set(k, String(v)),
      removeItem: (k) => mem.delete(k)
    }
    globalThis.window = {
      screen: { width: 412, height: 915 },
      setTimeout,
      clearTimeout,
      addEventListener() {},
      removeEventListener() {}
    }
    globalThis.fetch = async (url, init) => {
      requests.push({ url, headers: init?.headers || {}, body: JSON.parse(String(init?.body || '{}')) })
      return { ok: true, status: 200, json: async () => ({ cache: 'umami-daily-token-1' }) }
    }
    try {
      const dau = await import('../src/lib/dau.ts?t=' + Date.now())
      dau.writeDauEnabled(true)
      dau.setDauAppVersion('0.3.7')
      dau.trackAppEvent('tab_home')
      await new Promise((r) => setTimeout(r, 30))
      assert.equal(requests.length, 1, '首次事件应发送 1 次')
      assert.equal(requests[0].body.payload.tag, 'v0.3.7', '版本号 tag 应准确携带')
      dau.trackAppEvent('tab_home')
      await new Promise((r) => setTimeout(r, 30))
      assert.equal(requests.length, 1, '同日重复事件必须去重')
      dau.trackAppEvent('tab_dashboard')
      await new Promise((r) => setTimeout(r, 30))
      assert.equal(requests.length, 2, '不同功能应正常发送')
      assert.equal(requests[1].headers['x-umami-cache'], 'umami-daily-token-1', '应复用持久化的 x-umami-cache')
      // 模拟关闭统计时清理所有本地持久化标识与队列（含充电访客 ID 和埋点队列）
      mem.set('haust:dau_last_day_v2', '2026-12-21')
      mem.set('haust.charge.visitor.v1', 'kxm-test-visitor')
      mem.set('haust.charge.track.queue.v1', '[{"id":"e1","name":"app_launch","at":1}]')
      dau.writeDauEnabled(false)
      assert.equal(mem.get('haust:dau_last_day_v2'), undefined, '关闭统计应清除 dau_last_day_v2')
      assert.equal(mem.get('haust:dau_umami_cache_v1'), undefined, '关闭统计应清除 x-umami-cache')
      assert.equal(mem.get('haust:dau_events_day_v1'), undefined, '关闭统计应清除当日事件去重缓存')
      assert.equal(mem.get('haust.charge.visitor.v1'), undefined, '关闭统计应清除匿名充电访客 ID')
      assert.equal(mem.get('haust.charge.track.queue.v1'), undefined, '关闭统计应清除待发充电埋点队列')
      // 即使 activeTracker 为 null，clearChargeTrackerQueue 也必须直接清除持久化队列
      const { setChargeTracker, clearChargeTrackerQueue } = await import('../src/android/lib/charge-track.ts')
      setChargeTracker(null)
      mem.set('haust.charge.track.queue.v1', '[{"id":"e2","name":"page_view","at":2}]')
      clearChargeTrackerQueue()
      assert.equal(mem.get('haust.charge.track.queue.v1'), undefined, 'activeTracker=null 时也应彻底清理 localStorage 埋点队列')
    } finally {
      globalThis.localStorage = origLS
      globalThis.fetch = origFetch
      globalThis.window = origWindow
    }
  }

  console.log('69. Testing Hekehui URL whitelist, 304 UGC takedown purge & DAU worker rate limit...')
  {
    const {
      isTrustedHekehuiFileUrl,
      isSafeExternalHttpsUrl,
      mergeOfficialAndUgcCatalog
    } = await import('../src/lib/hekehui.ts')
    assert.equal(isTrustedHekehuiFileUrl('https://files.luoyangcampus.cn/uploads/ugc/2026-12/a.pdf'), true)
    assert.equal(isTrustedHekehuiFileUrl('https://files.luoyangcampus.cn/pending/files/a.pdf'), false)
    assert.equal(isTrustedHekehuiFileUrl('https://files.luoyangcampus.cn/uploads/../pending/a.pdf'), false)
    assert.equal(isTrustedHekehuiFileUrl('https://files.luoyangcampus.cn@evil.com/uploads/a.pdf'), false)
    assert.equal(isTrustedHekehuiFileUrl('http://files.luoyangcampus.cn/uploads/a.pdf'), false)
    assert.equal(isSafeExternalHttpsUrl('https://www.haust.edu.cn/info/1.htm'), true)
    assert.equal(isSafeExternalHttpsUrl('javascript:alert(1)'), false)
    assert.equal(isSafeExternalHttpsUrl('http://evil.com/phish'), false)

    const cachedWithOldUgc = {
      schemaVersion: 1,
      updatedAt: '2026-12-20T00:00:00Z',
      featured: [],
      announcements: [],
      jobs: [],
      aiNews: [],
      resources: [
        {
          id: 'ugc-removed',
          title: '已被下架的异常投稿',
          discipline: '高等数学与理化',
          course: '高数',
          materialType: '笔记',
          fileType: 'pdf',
          fileSizeBytes: 100,
          year: '2026',
          summary: 'old',
          r2Url: 'https://files.luoyangcampus.cn/uploads/ugc/2026-12/old.pdf',
          sourceType: 'ugc',
          publishedAt: '2026-12-20'
        },
        {
          id: 'official-1',
          title: '官方高数',
          discipline: '高等数学与理化',
          course: '高数',
          materialType: '笔记',
          fileType: 'pdf',
          fileSizeBytes: 100,
          year: '2026',
          summary: 'official',
          r2Url: 'https://files.luoyangcampus.cn/uploads/official.pdf',
          publishedAt: '2026-12-20'
        }
      ]
    }
    const purged = mergeOfficialAndUgcCatalog(cachedWithOldUgc, [])
    assert.deepEqual(purged.resources.map((r) => r.id), ['official-1'], '重新合并空 UGC 列表必须清除已下架的旧 UGC')

    // 验证 DAU Worker 写入限流、超大请求体拦截与 stats 防爆破锁定
    const { default: dauWorker } = await import('../../../infra/dau-worker/worker.js')
    const kv = new Map()
    const dauEnv = {
      STATS_KEY: 'super-secret-stats-key',
      DAU_KV: {
        async get(k, type) {
          const v = kv.get(k)
          if (v == null) return null
          return type === 'json' ? JSON.parse(v) : v
        },
        async put(k, v) { kv.set(k, String(v)) }
      }
    }
    const bigRes = await dauWorker.fetch(
      new Request('https://dau.example/api/ping', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.9.0.1' },
        body: JSON.stringify({ vid: 'v12345678', pad: 'x'.repeat(9000) })
      }),
      dauEnv
    )
    assert.equal(bigRes.status, 413, '超大请求体必须返回 413')

    let hit429 = false
    for (let i = 0; i < 25; i++) {
      const r = await dauWorker.fetch(
        new Request('https://dau.example/api/ping', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.9.0.2' },
          body: JSON.stringify({ vid: `vid_test_${i}` })
        }),
        dauEnv
      )
      if (r.status === 429) { hit429 = true; break }
    }
    assert.equal(hit429, true, 'DAU 写入接口高频刷量必须触发 429 限流')

    for (let i = 0; i < 10; i++) {
      const r = await dauWorker.fetch(
        new Request('https://dau.example/api/stats?key=wrong', {
          headers: { 'CF-Connecting-IP': '10.9.0.3' }
        }),
        dauEnv
      )
      assert.equal(r.status, 401)
    }
    const locked = await dauWorker.fetch(
      new Request('https://dau.example/api/stats', {
        headers: { 'CF-Connecting-IP': '10.9.0.3', Authorization: 'Bearer super-secret-stats-key' }
      }),
      dauEnv
    )
    assert.equal(locked.status, 429, '连续鉴权失败 10 次后应临时锁定 429')

    const validStats = await dauWorker.fetch(
      new Request('https://dau.example/api/stats', {
        headers: { 'CF-Connecting-IP': '10.9.0.4', Authorization: 'Bearer super-secret-stats-key' }
      }),
      dauEnv
    )
    assert.equal(validStats.status, 200)
    assert.equal(validStats.headers.get('Cache-Control'), 'no-store')
    assert.equal(validStats.headers.get('X-Content-Type-Options'), 'nosniff')
  }

  console.log('ALL OFFLINE UNIT TESTS PASSED')
}

runTests().catch((err) => {
  console.error(err)
  process.exit(1)
})
