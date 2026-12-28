// @ts-nocheck —— 从桌面端逐行移植的纯逻辑模块（解析/筛选），保持与桌面版一字不差。
// 移植方式：require → import，module.exports → export；逻辑本身没有改。

/**
 * 教务系统（EAMS）适配器
 * 所有解析都在页面上下文完成，主进程只拿结构化 JSON。
 */

import { parseEamsGradesHtml } from '../../lib/grades.ts'

const COURSE_URL = 'https://jwgl-haust-edu-cn-s.haust.edu.cn/eams/courseTableForStd.action'
const EXAM_URL = 'https://jwgl-haust-edu-cn-s.haust.edu.cn/eams/stdExamTable.action'
const GRADE_HISTORY_URL = 'https://jwgl-haust-edu-cn-s.haust.edu.cn/eams/teach/grade/course/person!historyCourseGrade.action?projectType=MAJOR'
const GRADE_HOME_URL = 'https://jwgl-haust-edu-cn-s.haust.edu.cn/eams/teach/grade/course/person.action'
// 校外访问（aTrust 网关）下，页面自带的 jQuery/bg.js 有时根本没被注入，
// 页面里的 searchTable() 永远不跑，课表/考试表就不会在浏览器端渲染出来。
// 这两个地址是同一个后端直接吐「表格版」HTML 的入口（GET、只读），
// 绕开页面脚本，解析逻辑一行不用改。
const COURSE_TABLE_URL = 'https://jwgl-haust-edu-cn-s.haust.edu.cn/eams/courseTableForStd!courseTable.action'
const EXAM_TABLE_URL = 'https://jwgl-haust-edu-cn-s.haust.edu.cn/eams/stdExamTable!examTable.action'

/** 从课表页里抠出后端要的 ids（角色id）和当前学期 id */
const PAGE_INFO_JS = String.raw`(() => {
  const html = document.documentElement.outerHTML;
  const ids = (html.match(/addInput\(form,\s*"ids",\s*"(\d+)"/) || [])[1] || '';
  const ck = (document.cookie.match(/semester\.id=(\d+)/) || [])[1] || '';
  const hidden = document.querySelector('#semesterCalendar_target');
  const bar = document.querySelector('select[name="project.id"]');
  return JSON.stringify({
    ids: ids,
    semester: ck || (hidden ? hidden.value : '') || (bar ? bar.value : '')
  });
})()`

const COURSE_JS = String.raw`(() => {
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const tables = [...document.querySelectorAll('table')];
  const text = document.body.innerText || '';
  const login = /请(?:先|重新)登录|登录已(?:失效|过期)/.test(text) || !!document.querySelector('input[type="password"]');

  const termMatch = text.match(/20\d\d-20\d\d学年\s*\d\s*学期/);
  const term = termMatch ? termMatch[0].replace(/\s+/g, '') : '';

  const parsePeriods = (s) =>
    String(s || '')
      .replace(/[第节]/g, '')
      .replace(/\s*([-~～—–至])\s*/g, '$1')
      .split(/[，,、\s]+/)
      .flatMap((part) => {
        const clean = part.trim();
        if (!clean) return [];
        const m = clean.match(/^(\d+)\s*[-~～—–至]\s*(\d+)$/);
        if (m) {
          const from = Number(m[1]);
          const to = Number(m[2]);
          const out = [];
          if (Number.isFinite(from) && Number.isFinite(to) && from > 0 && to >= from && to <= 20) {
            for (let i = from; i <= to; i++) out.push(i);
          }
          return out;
        }
        const n = Number(clean);
        return Number.isFinite(n) && n > 0 && n <= 20 ? [n] : [];
      });

  const parseWeekday = (token) => {
    const t = String(token || '').trim();
    if (/^[1-7]$/.test(t)) return Number(t);
    if (t === '天') return 7;
    const idx = '一二三四五六日'.indexOf(t);
    return idx >= 0 ? idx + 1 : 0;
  };

  const extractWhenMatches = (raw) => {
    const s = String(raw || '');
    const out = [];
    const seen = new Set();
    const patterns = [
      /(?:星期|周)([一二三四五六日天1-7])[\s,，、:：]*[\[【(（]\s*([^\]】)）]+?)\s*节?\s*[\]】)）]/g,
      /(?:星期|周)([一二三四五六日天1-7])[\s,，、:：]*(?:第\s*)?(\d+(?:\s*[-~～—–至,，、]\s*\d+)*)\s*节/g,
      /(?:星期|周)([一二三四五六日天1-7])[\s,，、:：]+(\d+(?:\s*[-~～—–至,，、]\s*\d+)+)(?!\s*周)/g
    ];
    for (const re of patterns) {
      let m;
      while ((m = re.exec(s)) !== null) {
        const weekday = parseWeekday(m[1]);
        const periods = parsePeriods(m[2]);
        if (!weekday || !periods.length) continue;
        const key = weekday + '|' + periods.join(',');
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ weekday, periods });
      }
      if (out.length) break;
    }
    return out;
  };

  const parseSlots = (cells, fallbackWeeks) => {
    const slots = [];
    let lastWeeks = fallbackWeeks || '';
    let i = 0;
    while (i < cells.length) {
      const c0 = cells[i] || '';
      const c1 = cells[i + 1] || '';
      const c2 = cells[i + 2] || '';
      const m0 = extractWhenMatches(c0);
      if (m0.length) {
        const nextIsWhen = i + 1 < cells.length && extractWhenMatches(c1).length > 0;
        const room = !nextIsWhen ? c1 : '';
        const weeks = lastWeeks || '';
        for (const item of m0) {
          slots.push({ weeks, weekday: item.weekday, periods: item.periods, room });
        }
        i += !nextIsWhen && i + 1 < cells.length ? 2 : 1;
        continue;
      }
      const m1 = extractWhenMatches(c1);
      if (m1.length) {
        const weeks = c0 || lastWeeks || '';
        if (c0) lastWeeks = c0;
        const nextIsWhen = i + 2 < cells.length && extractWhenMatches(c2).length > 0;
        const room = !nextIsWhen ? c2 : '';
        for (const item of m1) {
          slots.push({ weeks, weekday: item.weekday, periods: item.periods, room });
        }
        i += !nextIsWhen && i + 2 < cells.length ? 3 : 2;
        continue;
      }
      i += 1;
    }
    return { slots, lastWeeks };
  };

  const theoryTb = tables.find((t) => {
    if (!t.rows[0]) return false;
    const head = [...t.rows[0].cells].map((c) => norm(c.innerText));
    return head.some((h) => h === '任课教师') && head.some((h) => h === '学分');
  });

  const courses = [];
  let invalidRow = false;
  if (theoryTb) {
    let cur = null;
    let curLastWeeks = '';
    const allRows = [...theoryTb.rows];
    for (const row of allRows) {
      const cells = [...row.cells].map((c) => norm(c.innerText));
      const joined = cells.join(' ');
      if (joined.indexOf('任课教师') >= 0) continue;
      if (joined.indexOf('周次') >= 0 && joined.indexOf('节次') >= 0) continue;
      // 新课程行的第一个格子是「序号」，且整行有 12 列以上；
      // 续行（第 13 周、星期四[5-8节]、教室，或因 rowspan 省略周次的 2 格续行）不能当课程号。
      if (cells.length >= 12 && /^\d+$/.test(cells[0] || '')) {
        const nameCell = cells[1] || '';
        const codeMatch = nameCell.match(/\[([^\]]+)\]/);
        cur = {
          no: cells[0],
          code: codeMatch ? codeMatch[1] : '',
          name: nameCell.replace(/^\[[^\]]+\]/, '').trim(),
          teacher: cells[2] || '',
          credits: cells[3] || '',
          hours: [cells[4], cells[5], cells[6]].filter((x) => x && x !== '0').join('/'),
          weeks: cells[7] || '',
          attendees: cells[8] || '',
          category: cells[9] || '',
          examType: cells[10] || '',
          slots: []
        };
        courses.push(cur);
        const parsed = parseSlots(cells.slice(11), cur.weeks);
        cur.slots = parsed.slots;
        curLastWeeks = parsed.lastWeeks || cur.weeks;
      } else if (cells.length >= 12 && cells.some(Boolean)) {
        invalidRow = true;
      } else if (cur) {
        const parsed = parseSlots(cells, curLastWeeks || cur.weeks);
        if (parsed.slots.length) cur.slots = cur.slots.concat(parsed.slots);
        if (parsed.lastWeeks) curLastWeeks = parsed.lastWeeks;
      }
    }
  }

  const expandTableRows = (tb) => {
    const grid = [];
    const rows = [...tb.rows];
    for (let r = 0; r < rows.length; r++) {
      if (!grid[r]) grid[r] = [];
      let c = 0;
      for (const cell of [...rows[r].cells]) {
        while (grid[r][c] !== undefined) c++;
        const text = norm(cell.innerText);
        const rs = Math.max(1, Number(cell.rowSpan) || 1);
        const cs = Math.max(1, Number(cell.colSpan) || 1);
        for (let dr = 0; dr < rs; dr++) {
          if (!grid[r + dr]) grid[r + dr] = [];
          for (let dc = 0; dc < cs; dc++) {
            grid[r + dr][c + dc] = text;
          }
        }
        c += cs;
      }
    }
    return grid;
  };

  const findTableByHeaders = (keyGroups, excludeTb) => {
    for (const keys of keyGroups) {
      for (const t of tables) {
        if (t === excludeTb || !t.rows.length) continue;
        const limit = Math.min(3, t.rows.length);
        for (let r = 0; r < limit; r++) {
          const head = [...t.rows[r].cells].map((c) => norm(c.innerText));
          if (head.length < 2) continue;
          if (keys.every((k) => head.some((h) => h.indexOf(k) >= 0))) {
            return { table: t, headerRow: r };
          }
        }
      }
    }
    return null;
  };

  const rowsToObjects = (found) => {
    if (!found || !found.table) return [];
    const grid = expandTableRows(found.table);
    const head = (grid[found.headerRow] || []).map((h) => norm(h));
    const out = [];
    for (const cells of grid.slice(found.headerRow + 1)) {
      if (!cells || !cells.some(Boolean)) continue;
      const sameAsHead = head.filter((h, i) => h && cells[i] === h).length;
      if (sameAsHead >= 2) continue;
      const joined = cells.join('');
      if (/^(?:暂无|没有)(?:相关|任何)?(?:数据|记录|安排|实验|实践)/.test(joined)) continue;
      const obj = {};
      head.forEach((h, i) => {
        if (!h) return;
        const val = cells[i] || '';
        if (obj[h] && val && obj[h] !== val) obj[h] = obj[h] + ' ' + val;
        else if (!obj[h]) obj[h] = val;
      });
      if (Object.values(obj).some(Boolean)) out.push(obj);
    }
    return out;
  };

  const labFound = findTableByHeaders(
    [
      ['实验项目', '实验地点'],
      ['实验项目', '实验室'],
      ['实验名称', '实验地点'],
      ['实验名称', '实验室'],
      ['实验项目', '时间'],
      ['实验项目', '周次'],
      ['实验课程', '实验项目']
    ],
    theoryTb
  );
  const practiceFound = findTableByHeaders(
    [
      ['课程代码', '起止周', '备注'],
      ['实践', '起止周'],
      ['课程名称', '起止周', '指导教师']
    ],
    theoryTb
  );

  return JSON.stringify({
    login,
    recognized: !!theoryTb && !invalidRow && (courses.length > 0 || theoryTb.rows.length === 1 || /暂无(?:课表|课程|数据)|无课程安排/.test(theoryTb.innerText)),
    term: term,
    courses: courses,
    labs: rowsToObjects(labFound),
    practice: rowsToObjects(practiceFound),
    stats: {
      tableCount: tables.length,
      theoryFound: !!theoryTb,
      theoryRows: theoryTb ? theoryTb.rows.length : 0,
      heads: tables.map((t) => (t.rows[0] ? norm(t.rows[0].innerText).slice(0, 36) : ''))
    }
  });
})()`

const EXAM_JS = String.raw`(() => {
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const tables = [...document.querySelectorAll('table')];
  const tb = tables.find((t) => {
    const head = t.rows[0] ? norm(t.rows[0].innerText) : '';
    return head.indexOf('考试批次') >= 0 && head.indexOf('课程名称') >= 0;
  });
  const exams = [];
  const emptyPattern = /(?:暂无|没有)(?:相关|任何)?考试(?:安排|数据)?|无考试安排/;
  let invalidRow = false;
  if (tb) {
    const head = [...tb.rows[0].cells].map((c) => norm(c.innerText));
    for (const row of [...tb.rows].slice(1)) {
      const cells = [...row.cells].map((c) => norm(c.innerText));
      if (!cells.some(Boolean)) continue;
      const rowText = cells.join('');
      if (rowText.indexOf('考试批次') >= 0 || /^(?:暂无数据|没有数据)$/.test(rowText) || emptyPattern.test(rowText)) continue;
      const o = {};
      head.forEach((h, i) => {
        o[h] = cells[i] || '';
      });
      if (cells.length !== head.length || !o['课程名称']) {
        invalidRow = true;
        continue;
      }
      exams.push({
        batch: o['考试批次'] || '',
        code: o['课程序号'] || '',
        name: o['课程名称'] || '',
        type: o['考试类别'] || '',
        date: o['考试日期'] || '',
        time: o['考试安排'] || '',
        room: o['考试地点'] || '',
        seat: o['考场座位号'] || '',
        status: o['考试情况'] || '',
        note: o['其它说明'] || ''
      });
    }
  }
  const text = document.body.innerText || '';
  const termMatch = text.match(/20\d\d-20\d\d学年\s*\d\s*学期/);
  return JSON.stringify({
    term: termMatch ? termMatch[0].replace(/\s+/g, '') : '',
    exams,
    recognized: tb ? !invalidRow : emptyPattern.test(text),
    login: /请(?:先|重新)登录|登录已(?:失效|过期)/.test(text)
  });
})()`

const DIAG_JS = String.raw`(() => {
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const tables = [...document.querySelectorAll('table')];
  return JSON.stringify({
    url: location.href,
    readyState: document.readyState,
    tableCount: tables.length,
    bodyLen: (document.body.innerText || '').length,
    heads: tables.map((t, i) => ({
      i: i,
      id: t.id || '',
      rows: t.rows.length,
      head: norm((t.rows[0] ? t.rows[0].innerText : '').slice(0, 80))
    }))
  });
})()`

export function classifySchoolPage(url: string): 'eams' | 'expired' | 'network' | 'timeout' | 'cancelled' | 'unexpected' {
  if (!url || /^(?:load-error:|chrome-error:|about:blank$)/i.test(url)) return 'network'
  if (url === 'load-timeout:') return 'timeout'
  if (url === 'load-cancelled:') return 'cancelled'
  try {
    const { hostname, pathname, protocol } = new URL(url)
    if (protocol !== 'https:' && protocol !== 'http:') return 'unexpected'
    if (/^cas(?:-haust-edu-cn-s)?\.haust\.edu\.cn$/.test(hostname) &&
        /^\/(?:cas|authserver)\/login(?:;[^/]*)?\/?$/i.test(pathname)) return 'expired'
    if (/^(?:vpn|webvpn)\.haust\.edu\.cn$/.test(hostname) &&
        /^\/(?:auth\.htm|login(?:\.html?)?)?\/?$/i.test(pathname)) return 'expired'
    if (hostname === 'jwgl-haust-edu-cn-s.haust.edu.cn' && pathname.startsWith('/eams/')) {
      return /\/[^/]*login[^/]*\/?$/i.test(pathname) ? 'expired' : 'eams'
    }
  } catch {}
  return 'unexpected'
}

export function blocksSchoolAutoLogin(reason: string): boolean {
  return reason === 'credentials' || reason === 'locked' || reason === 'captcha' || reason === 'rate_limit'
}

function assertSession(url) {
  const page = classifySchoolPage(url)
  if (page === 'eams') return
  const err = new Error(page === 'expired' ? '教务登录已失效' : '无法载入教务页面')
  err.code = page === 'expired' ? 'NO_SESSION' : page
  throw err
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/**
 * 打开页面 → 抠 ids/学期 → 直接取服务端渲染好的表格页。
 * 两次 load 之间留个间隔：教务对背靠背请求有反刷（返回「请不要过快点击」空页面）。
 */
async function loadTablePage(engine, infoUrl, tableUrl) {
  let info = { ids: '', semester: '' }
  const current = await engine.url?.() || ''
  const readInfo = async (script) => {
    try {
      const raw = await engine.run(script)
      return typeof raw === 'string' ? JSON.parse(raw) : raw
    } catch { return null }
  }
  if (tableUrl === EXAM_TABLE_URL && classifySchoolPage(current) === 'eams') {
    // The exam entry reads this same semester cookie and needs no course role ID.
    const semester = await readInfo(String.raw`(() => location.origin === "https://jwgl-haust-edu-cn-s.haust.edu.cn"
      && document.readyState !== "loading" && !document.querySelector('input[type="password"]')
      ? JSON.stringify((document.cookie.match(/(?:^|;\s*)semester\.id=(\d+)/) || [])[1] || "") : "")()`)
    if (/^\d+$/.test(semester || '')) info.semester = semester
  }
  if (!info.semester) {
    if (current.split(/[?#]/)[0] === infoUrl) info = await readInfo(PAGE_INFO_JS) || info
    if (!info.semester || (tableUrl === COURSE_TABLE_URL && !info.ids)) {
      assertSession(await engine.load(infoUrl, 15000))
      info = await readInfo(PAGE_INFO_JS) || { ids: '', semester: '' }
      await sleep(700)
    }
  }
  const q = []
  q.push('ignoreHead=1')
  if (info.semester) q.push('semester.id=' + encodeURIComponent(info.semester))
  if (tableUrl === COURSE_TABLE_URL) {
    q.push('setting.kind=std')
    q.push('startWeek=')
    if (info.ids) q.push('ids=' + encodeURIComponent(info.ids))
  }
  const url = tableUrl + '?' + q.join('&')
  let landed2 = await engine.load(url, 15000)
  assertSession(landed2)
  // 撞反刷：等一下再试一次（只重试一次）
  if (await tooFast(engine)) {
    await sleep(2500)
    landed2 = await engine.load(url, 15000)
    assertSession(landed2)
  }
  return { url: landed2, info }
}

/** 当前页是不是教务的「请不要过快点击」反刷页 */
async function tooFast(engine) {
  try {
    const raw = await engine.run(`(() => ((document.body.innerText || '').indexOf('请不要过快点击') >= 0))()`)
    return raw === true || raw === 'true'
  } catch (_) {
    return false
  }
}

async function fetchCourseTable(engine) {
  const { url, info } = await loadTablePage(engine, COURSE_URL, COURSE_TABLE_URL)

  const raw = await engine.waitFor("(() => { const raw = " + COURSE_JS + "; const data = JSON.parse(raw); " +
    'return data.recognized || data.login ? raw : false; })()', 8000, 300)
  const data = typeof raw === 'string' ? JSON.parse(raw) : raw
  if (data?.login) {
    throw Object.assign(new Error('教务登录已失效'), { code: 'NO_SESSION' })
  }
  if (!data?.recognized || !Array.isArray(data.courses)) {
    return { fetchedAt: new Date().toISOString(), pageUrl: url, ids: info.ids, courses: [], labs: [], practice: [], term: '', error: '无法识别教务课表' }
  }
  const { recognized, login, ...table } = data
  return { ...table, fetchedAt: new Date().toISOString(), pageUrl: url, ids: info.ids }
}

async function fetchExams(engine) {
  const { url } = await loadTablePage(engine, EXAM_URL, EXAM_TABLE_URL)
  const raw = await engine.waitFor(`(() => {
    const raw = ${EXAM_JS};
    const result = JSON.parse(raw);
    return result.recognized || result.login ? raw : false;
  })()`, 8000, 300)
  let data
  try {
    data = typeof raw === 'string' ? JSON.parse(raw) : raw
  } catch (_) {}
  if (data?.login) {
    const error = new Error('教务登录已失效')
    error.code = 'NO_SESSION'
    throw error
  }

  const fetchedAt = new Date().toISOString()
  if (!data?.recognized || !Array.isArray(data.exams)) {
    let diag
    try {
      const diagRaw = await engine.run(DIAG_JS)
      diag = typeof diagRaw === 'string' ? JSON.parse(diagRaw) : diagRaw
    } catch (e) {
      diag = { error: String(e && e.message) }
    }
    return { fetchedAt, pageUrl: url, term: '', exams: [], error: '无法识别教务考试安排', diag }
  }
  return { fetchedAt, pageUrl: url, term: data.term, exams: data.exams }
}

const EAMS_META_KEY = 'haust.cache.eams.meta'

export type EamsHttpResponse = {
  status: number
  url: string
  data: string
  headers?: Record<string, string>
}

export type EamsHttpClient = {
  get(url: string, opts?: { headers?: Record<string, string>; timeoutMs?: number }): Promise<EamsHttpResponse>
  getCookies?(url: string): Promise<string>
}

export function readCachedEamsMeta(): { ids: string; semester: string } {
  try {
    if (typeof localStorage === 'undefined') return { ids: '', semester: '' }
    const raw = localStorage.getItem(EAMS_META_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    if (parsed && typeof parsed === 'object') {
      return {
        ids: /^\d+$/.test(String(parsed.ids || '')) ? String(parsed.ids) : '',
        semester: /^\d+$/.test(String(parsed.semester || '')) ? String(parsed.semester) : ''
      }
    }
  } catch (_) {}
  return { ids: '', semester: '' }
}

export function writeCachedEamsMeta(meta: { ids?: string; semester?: string }) {
  try {
    if (typeof localStorage === 'undefined') return
    const prev = readCachedEamsMeta()
    const next = {
      ids: /^\d+$/.test(String(meta.ids || '')) ? String(meta.ids) : prev.ids,
      semester: /^\d+$/.test(String(meta.semester || '')) ? String(meta.semester) : prev.semester
    }
    if (next.ids || next.semester) localStorage.setItem(EAMS_META_KEY, JSON.stringify(next))
  } catch (_) {}
}

export function clearCachedEamsMeta() {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(EAMS_META_KEY)
  } catch (_) {}
}

function readHeader(headers: Record<string, string> | undefined, name: string): string {
  if (!headers) return ''
  const target = name.toLowerCase()
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) return String(v || '')
  }
  return ''
}

function extractEamsPageMeta(html: string, cookieStr = '', setCookieStr = ''): { ids: string; semester: string } {
  const ids = (String(html || '').match(/addInput\(form,\s*["']ids["'],\s*["'](\d+)["']/) || [])[1] || ''
  const fromSetCookie = (String(setCookieStr || '').match(/(?:^|[;\s,])semester\.id=(\d+)/) || [])[1] || ''
  const fromCookie = (String(cookieStr || '').match(/(?:^|;\s*)semester\.id=(\d+)/) || [])[1] || ''
  const fromHidden = (String(html || '').match(/id=["']semesterCalendar_target["'][^>]*value=["'](\d+)["']/i) ||
    String(html || '').match(/value=["'](\d+)["'][^>]*id=["']semesterCalendar_target["']/i) || [])[1] || ''
  const fromSelect = (String(html || '').match(/name=["']semester\.id["'][^>]*value=["'](\d+)["']/i) || [])[1] || ''
  return {
    ids,
    semester: fromSetCookie || fromCookie || fromHidden || fromSelect || ''
  }
}

function isEamsAuthFailure(res: EamsHttpResponse): boolean {
  if (res.status === 401 || res.status === 403) return true
  if (classifySchoolPage(res.url) === 'expired') return true
  if (res.status >= 300 && res.status < 400) {
    const loc = readHeader(res.headers, 'location')
    if (!loc || classifySchoolPage(loc) === 'expired') return true
  }
  const body = String(res.data || '')
  if (/input[^>]+type=["']password["']/i.test(body) || /统一身份认证|请(?:先|重新)登录|(?:会话|登录)已(?:失效|过期)|已在其他(?:地方|设备|处)登录|异地登录|被迫下线|强制下线/.test(body)) {
    return true
  }
  return false
}

function parseDocFromHtml(html: string): Document | null {
  if (typeof DOMParser === 'undefined') return null
  try {
    return new DOMParser().parseFromString(String(html || ''), 'text/html')
  } catch (_) {
    return null
  }
}

export function parseCourseTableHtml(html: string, pageUrl = COURSE_TABLE_URL, ids = '') {
  const doc = parseDocFromHtml(html)
  if (!doc) return null
  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim()
  const cellText = (el) => norm(el?.textContent || '')
  const tables = [...doc.querySelectorAll('table')]
  const text = doc.body?.textContent || ''
  const login = /请(?:先|重新)登录|登录已(?:失效|过期)/.test(text) || !!doc.querySelector('input[type="password"]')
  const termMatch = text.match(/20\d\d-20\d\d学年\s*\d\s*学期/)
  const term = termMatch ? termMatch[0].replace(/\s+/g, '') : ''

  const parsePeriods = (s) =>
    String(s || '')
      .replace(/[第节]/g, '')
      .replace(/\s*([-~～—–至])\s*/g, '$1')
      .split(/[，,、\s]+/)
      .flatMap((part) => {
        const clean = part.trim()
        if (!clean) return []
        const m = clean.match(/^(\d+)\s*[-~～—–至]\s*(\d+)$/)
        if (m) {
          const from = Number(m[1])
          const to = Number(m[2])
          const out = []
          if (Number.isFinite(from) && Number.isFinite(to) && from > 0 && to >= from && to <= 20) {
            for (let i = from; i <= to; i++) out.push(i)
          }
          return out
        }
        const n = Number(clean)
        return Number.isFinite(n) && n > 0 && n <= 20 ? [n] : []
      })

  const parseWeekday = (token) => {
    const t = String(token || '').trim()
    if (/^[1-7]$/.test(t)) return Number(t)
    if (t === '天') return 7
    const idx = '一二三四五六日'.indexOf(t)
    return idx >= 0 ? idx + 1 : 0
  }

  const extractWhenMatches = (raw) => {
    const s = String(raw || '')
    const out = []
    const seen = new Set()
    const patterns = [
      /(?:星期|周)([一二三四五六日天1-7])[\s,，、:：]*[\[【(（]\s*([^\]】)）]+?)\s*节?\s*[\]】)）]/g,
      /(?:星期|周)([一二三四五六日天1-7])[\s,，、:：]*(?:第\s*)?(\d+(?:\s*[-~～—–至,，、]\s*\d+)*)\s*节/g,
      /(?:星期|周)([一二三四五六日天1-7])[\s,，、:：]+(\d+(?:\s*[-~～—–至,，、]\s*\d+)+)(?!\s*周)/g
    ]
    for (const re of patterns) {
      let m
      while ((m = re.exec(s)) !== null) {
        const weekday = parseWeekday(m[1])
        const periods = parsePeriods(m[2])
        if (!weekday || !periods.length) continue
        const key = weekday + '|' + periods.join(',')
        if (seen.has(key)) continue
        seen.add(key)
        out.push({ weekday, periods })
      }
      if (out.length) break
    }
    return out
  }

  const parseSlots = (cells, fallbackWeeks) => {
    const slots = []
    let lastWeeks = fallbackWeeks || ''
    let i = 0
    while (i < cells.length) {
      const c0 = cells[i] || ''
      const c1 = cells[i + 1] || ''
      const c2 = cells[i + 2] || ''
      const m0 = extractWhenMatches(c0)
      if (m0.length) {
        const nextIsWhen = i + 1 < cells.length && extractWhenMatches(c1).length > 0
        const room = !nextIsWhen ? c1 : ''
        const weeks = lastWeeks || ''
        for (const item of m0) slots.push({ weeks, weekday: item.weekday, periods: item.periods, room })
        i += !nextIsWhen && i + 1 < cells.length ? 2 : 1
        continue
      }
      const m1 = extractWhenMatches(c1)
      if (m1.length) {
        const weeks = c0 || lastWeeks || ''
        if (c0) lastWeeks = c0
        const nextIsWhen = i + 2 < cells.length && extractWhenMatches(c2).length > 0
        const room = !nextIsWhen ? c2 : ''
        for (const item of m1) slots.push({ weeks, weekday: item.weekday, periods: item.periods, room })
        i += !nextIsWhen && i + 2 < cells.length ? 3 : 2
        continue
      }
      i += 1
    }
    return { slots, lastWeeks }
  }

  const theoryTb = tables.find((t) => {
    if (!t.rows[0]) return false
    const head = [...t.rows[0].cells].map(cellText)
    return head.some((h) => h === '任课教师') && head.some((h) => h === '学分')
  })

  const courses = []
  let invalidRow = false
  if (theoryTb) {
    let cur = null
    let curLastWeeks = ''
    for (const row of [...theoryTb.rows]) {
      const cells = [...row.cells].map(cellText)
      const joined = cells.join(' ')
      if (joined.indexOf('任课教师') >= 0) continue
      if (joined.indexOf('周次') >= 0 && joined.indexOf('节次') >= 0) continue
      if (cells.length >= 12 && /^\d+$/.test(cells[0] || '')) {
        const nameCell = cells[1] || ''
        const codeMatch = nameCell.match(/\[([^\]]+)\]/)
        cur = {
          no: cells[0],
          code: codeMatch ? codeMatch[1] : '',
          name: nameCell.replace(/^\[[^\]]+\]/, '').trim(),
          teacher: cells[2] || '',
          credits: cells[3] || '',
          hours: [cells[4], cells[5], cells[6]].filter((x) => x && x !== '0').join('/'),
          weeks: cells[7] || '',
          attendees: cells[8] || '',
          category: cells[9] || '',
          examType: cells[10] || '',
          slots: []
        }
        courses.push(cur)
        const parsed = parseSlots(cells.slice(11), cur.weeks)
        cur.slots = parsed.slots
        curLastWeeks = parsed.lastWeeks || cur.weeks
      } else if (cells.length >= 12 && cells.some(Boolean)) {
        invalidRow = true
      } else if (cur) {
        const parsed = parseSlots(cells, curLastWeeks || cur.weeks)
        if (parsed.slots.length) cur.slots = cur.slots.concat(parsed.slots)
        if (parsed.lastWeeks) curLastWeeks = parsed.lastWeeks
      }
    }
  }

  const expandTableRows = (tb) => {
    const grid = []
    const rows = [...tb.rows]
    for (let r = 0; r < rows.length; r++) {
      if (!grid[r]) grid[r] = []
      let c = 0
      for (const cell of [...rows[r].cells]) {
        while (grid[r][c] !== undefined) c++
        const val = cellText(cell)
        const rs = Math.max(1, Number(cell.rowSpan) || 1)
        const cs = Math.max(1, Number(cell.colSpan) || 1)
        for (let dr = 0; dr < rs; dr++) {
          if (!grid[r + dr]) grid[r + dr] = []
          for (let dc = 0; dc < cs; dc++) grid[r + dr][c + dc] = val
        }
        c += cs
      }
    }
    return grid
  }

  const findTableByHeaders = (keyGroups, excludeTb) => {
    for (const keys of keyGroups) {
      for (const t of tables) {
        if (t === excludeTb || !t.rows.length) continue
        const limit = Math.min(3, t.rows.length)
        for (let r = 0; r < limit; r++) {
          const head = [...t.rows[r].cells].map(cellText)
          if (head.length < 2) continue
          if (keys.every((k) => head.some((h) => h.indexOf(k) >= 0))) return { table: t, headerRow: r }
        }
      }
    }
    return null
  }

  const rowsToObjects = (found) => {
    if (!found || !found.table) return []
    const grid = expandTableRows(found.table)
    const head = (grid[found.headerRow] || []).map(norm)
    const out = []
    for (const cells of grid.slice(found.headerRow + 1)) {
      if (!cells || !cells.some(Boolean)) continue
      const sameAsHead = head.filter((h, i) => h && cells[i] === h).length
      if (sameAsHead >= 2) continue
      const joined = cells.join('')
      if (/^(?:暂无|没有)(?:相关|任何)?(?:数据|记录|安排|实验|实践)/.test(joined)) continue
      const obj = {}
      head.forEach((h, i) => {
        if (!h) return
        const val = cells[i] || ''
        if (obj[h] && val && obj[h] !== val) obj[h] = obj[h] + ' ' + val
        else if (!obj[h]) obj[h] = val
      })
      if (Object.values(obj).some(Boolean)) out.push(obj)
    }
    return out
  }

  const labFound = findTableByHeaders(
    [
      ['实验项目', '实验地点'], ['实验项目', '实验室'], ['实验名称', '实验地点'],
      ['实验名称', '实验室'], ['实验项目', '时间'], ['实验项目', '周次'], ['实验课程', '实验项目']
    ],
    theoryTb
  )
  const practiceFound = findTableByHeaders(
    [['课程代码', '起止周', '备注'], ['实践', '起止周'], ['课程名称', '起止周', '指导教师']],
    theoryTb
  )

  const recognized = !!theoryTb && !invalidRow &&
    (courses.length > 0 || theoryTb.rows.length === 1 || /暂无(?:课表|课程|数据)|无课程安排/.test(theoryTb.textContent || ''))

  return {
    login,
    recognized,
    term,
    courses,
    labs: rowsToObjects(labFound),
    practice: rowsToObjects(practiceFound),
    fetchedAt: new Date().toISOString(),
    pageUrl,
    ids
  }
}

export function parseExamsHtml(html: string, pageUrl = EXAM_TABLE_URL) {
  const doc = parseDocFromHtml(html)
  if (!doc) return null
  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim()
  const cellText = (el) => norm(el?.textContent || '')
  const tables = [...doc.querySelectorAll('table')]
  const tb = tables.find((t) => {
    const head = t.rows[0] ? norm(t.rows[0].textContent || '') : ''
    return head.indexOf('考试批次') >= 0 && head.indexOf('课程名称') >= 0
  })
  const exams = []
  const emptyPattern = /(?:暂无|没有)(?:相关|任何)?考试(?:安排|数据)?|无考试安排/
  let invalidRow = false
  if (tb) {
    const head = [...tb.rows[0].cells].map(cellText)
    for (const row of [...tb.rows].slice(1)) {
      const cells = [...row.cells].map(cellText)
      if (!cells.some(Boolean)) continue
      const rowText = cells.join('')
      if (rowText.indexOf('考试批次') >= 0 || /^(?:暂无数据|没有数据)$/.test(rowText) || emptyPattern.test(rowText)) continue
      const o = {}
      head.forEach((h, i) => { o[h] = cells[i] || '' })
      if (cells.length !== head.length || !o['课程名称']) {
        invalidRow = true
        continue
      }
      exams.push({
        batch: o['考试批次'] || '',
        code: o['课程序号'] || '',
        name: o['课程名称'] || '',
        type: o['考试类别'] || '',
        date: o['考试日期'] || '',
        time: o['考试安排'] || '',
        room: o['考试地点'] || '',
        seat: o['考场座位号'] || '',
        status: o['考试情况'] || '',
        note: o['其它说明'] || ''
      })
    }
  }
  const text = doc.body?.textContent || ''
  const termMatch = text.match(/20\d\d-20\d\d学年\s*\d\s*学期/)
  return {
    term: termMatch ? termMatch[0].replace(/\s+/g, '') : '',
    exams,
    recognized: tb ? !invalidRow : emptyPattern.test(text),
    login: /请(?:先|重新)登录|登录已(?:失效|过期)/.test(text) || !!doc.querySelector('input[type="password"]'),
    fetchedAt: new Date().toISOString(),
    pageUrl
  }
}

async function loadTableHtmlFast(http: EamsHttpClient, infoUrl: string, tableUrl: string) {
  const cookie = (await http.getCookies?.(infoUrl)) || ''
  if (!cookie.trim()) {
    throw Object.assign(new Error('教务登录已失效'), { code: 'NO_SESSION' })
  }
  let meta = readCachedEamsMeta()
  const cookieSemester = (cookie.match(/(?:^|;\s*)semester\.id=(\d+)/) || [])[1] || ''
  if (cookieSemester && !meta.semester) meta = { ...meta, semester: cookieSemester }

  const needIds = tableUrl === COURSE_TABLE_URL && !meta.ids
  if (!meta.semester || needIds) {
    const infoRes = await http.get(infoUrl, { headers: { Cookie: cookie, Referer: infoUrl }, timeoutMs: 8000 })
    if (isEamsAuthFailure(infoRes)) {
      throw Object.assign(new Error('教务登录已失效'), { code: 'NO_SESSION' })
    }
    if (infoRes.status < 200 || infoRes.status >= 300) {
      throw new Error('EAMS info page HTTP ' + infoRes.status)
    }
    const extracted = extractEamsPageMeta(infoRes.data, cookie, readHeader(infoRes.headers, 'set-cookie'))
    meta = {
      ids: extracted.ids || meta.ids,
      semester: extracted.semester || meta.semester
    }
    writeCachedEamsMeta(meta)
    // 避开教务背靠背反刷
    await sleep(500)
  }

  const q = ['ignoreHead=1']
  if (meta.semester) q.push('semester.id=' + encodeURIComponent(meta.semester))
  if (tableUrl === COURSE_TABLE_URL) {
    q.push('setting.kind=std')
    q.push('startWeek=')
    if (meta.ids) q.push('ids=' + encodeURIComponent(meta.ids))
  }
  const url = tableUrl + '?' + q.join('&')
  const headers = { Cookie: cookie, Referer: infoUrl }
  let res = await http.get(url, { headers, timeoutMs: 10000 })
  if (isEamsAuthFailure(res)) {
    throw Object.assign(new Error('教务登录已失效'), { code: 'NO_SESSION' })
  }
  if (String(res.data || '').includes('请不要过快点击')) {
    await sleep(2200)
    res = await http.get(url, { headers, timeoutMs: 10000 })
    if (isEamsAuthFailure(res)) {
      throw Object.assign(new Error('教务登录已失效'), { code: 'NO_SESSION' })
    }
  }
  if (res.status < 200 || res.status >= 300) {
    throw new Error('EAMS table HTTP ' + res.status)
  }
  return { html: res.data, url: res.url || url, meta }
}

async function fetchCourseTableFast(http: EamsHttpClient) {
  const { html, url, meta } = await loadTableHtmlFast(http, COURSE_URL, COURSE_TABLE_URL)
  const parsed = parseCourseTableHtml(html, url, meta.ids)
  if (!parsed) throw new Error('DOMParser unavailable')
  if (parsed.login) throw Object.assign(new Error('教务登录已失效'), { code: 'NO_SESSION' })
  if (!parsed.recognized) throw new Error('EAMS course HTML unrecognized')
  const { recognized, login, ...table } = parsed
  return table
}

async function fetchExamsFast(http: EamsHttpClient) {
  const { html, url } = await loadTableHtmlFast(http, EXAM_URL, EXAM_TABLE_URL)
  const parsed = parseExamsHtml(html, url)
  if (!parsed) throw new Error('DOMParser unavailable')
  if (parsed.login) throw Object.assign(new Error('教务登录已失效'), { code: 'NO_SESSION' })
  if (!parsed.recognized) throw new Error('EAMS exam HTML unrecognized')
  return { fetchedAt: parsed.fetchedAt, pageUrl: parsed.pageUrl, term: parsed.term, exams: parsed.exams }
}

async function fetchGradesFast(http: EamsHttpClient) {
  const cookie = (await http.getCookies?.(GRADE_HOME_URL)) || (await http.getCookies?.(COURSE_URL)) || ''
  if (!cookie.trim()) {
    throw Object.assign(new Error('教务登录已失效'), { code: 'NO_SESSION' })
  }
  const headers = { Cookie: cookie, Referer: GRADE_HOME_URL }
  let res = await http.get(GRADE_HISTORY_URL, { headers, timeoutMs: 12000 })
  if (isEamsAuthFailure(res)) {
    throw Object.assign(new Error('教务登录已失效'), { code: 'NO_SESSION' })
  }
  if (String(res.data || '').includes('请不要过快点击')) {
    await sleep(2200)
    res = await http.get(GRADE_HISTORY_URL, { headers, timeoutMs: 12000 })
    if (isEamsAuthFailure(res)) {
      throw Object.assign(new Error('教务登录已失效'), { code: 'NO_SESSION' })
    }
  }
  if (res.status < 200 || res.status >= 300) {
    throw new Error('EAMS grade HTTP ' + res.status)
  }
  const parsed = parseEamsGradesHtml(res.data, res.url || GRADE_HISTORY_URL)
  if (parsed.login) throw Object.assign(new Error('教务登录已失效'), { code: 'NO_SESSION' })
  if (!parsed.recognized) throw new Error('EAMS grade HTML unrecognized')
  return { fetchedAt: parsed.fetchedAt, pageUrl: parsed.pageUrl, grades: parsed.grades }
}

async function fetchGrades(win) {
  await win.load(GRADE_HISTORY_URL)
  const html = await (typeof win.run === 'function' ? win.run(`document.documentElement.outerHTML`) : win.eval(`document.documentElement.outerHTML`))
  const url = await win.url()
  const parsed = parseEamsGradesHtml(String(html || ''), String(url || GRADE_HISTORY_URL))
  if (parsed.login) throw Object.assign(new Error('教务登录已失效'), { code: 'NO_SESSION' })
  if (!parsed.recognized) throw new Error('暂未解析到教务成绩表，请确认已登录教务系统')
  return { fetchedAt: parsed.fetchedAt, pageUrl: parsed.pageUrl, grades: parsed.grades }
}

export {
  fetchCourseTable,
  fetchExams,
  fetchGrades,
  fetchCourseTableFast,
  fetchExamsFast,
  fetchGradesFast,
  COURSE_URL,
  EXAM_URL,
  GRADE_HISTORY_URL
}
