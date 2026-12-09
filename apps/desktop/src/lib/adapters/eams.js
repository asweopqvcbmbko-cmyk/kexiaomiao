/**
 * 教务系统（EAMS）适配器
 * 所有解析都在页面上下文完成，主进程只拿结构化 JSON。
 */

const COURSE_URL = 'https://jwgl-haust-edu-cn-s.haust.edu.cn/eams/courseTableForStd.action'
const EXAM_URL = 'https://jwgl-haust-edu-cn-s.haust.edu.cn/eams/stdExamTable.action'

// 刚打开时只有"学期日历"两个小表（学年学期还显示 Loading…），
// 必须等真正带"任课教师"表头的课表渲染出来，否则会解析到空数据。
const COURSE_JS = String.raw`(() => {
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const tables = [...document.querySelectorAll('table')];
  const text = document.body.innerText || '';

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
  if (theoryTb) {
    let cur = null;
    let curLastWeeks = '';
    const allRows = [...theoryTb.rows];
    for (const row of allRows) {
      const cells = [...row.cells].map((c) => norm(c.innerText));
      const joined = cells.join(' ');
      if (joined.indexOf('任课教师') >= 0) continue;
      if (joined.indexOf('周次') >= 0 && joined.indexOf('节次') >= 0) continue;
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

function assertSession(url) {
  if (/loginExt|cas(?:-haust-edu-cn-s)?\.haust\.edu\.cn|(?:web)?vpn\.haust\.edu\.cn|auth\.htm|passport/i.test(url || '')) {
    throw Object.assign(new Error('登录已失效'), { code: 'NO_SESSION' })
  }
  if (!String(url).startsWith('https://jwgl-haust-edu-cn-s.haust.edu.cn/eams/')) {
    throw new Error('无法载入教务页面')
  }
}

async function readTable(engine, url, script, ready, empty, timeout) {
  assertSession(await engine.load(url, 15000))
  const raw = await engine.waitFor(
    "(() => { const raw = " + script + "; const data = JSON.parse(raw); " +
    "const text = document.body?.innerText || ''; " +
    "if (/请(?:先|重新)登录|登录已(?:失效|过期)/.test(text) || document.querySelector('input[type=password]')) return 'NO_SESSION'; " +
    "return (" + ready + ") ? raw : false; })()",
    timeout, 300
  )
  if (raw === 'NO_SESSION') throw Object.assign(new Error('登录已失效'), { code: 'NO_SESSION' })
  let data
  try { data = typeof raw === 'string' ? JSON.parse(raw) : raw } catch (_) {}
  if (data) {
    const { recognized, login, ...result } = data
    return { ...result, fetchedAt: new Date().toISOString() }
  }
  let diag
  try {
    const result = await engine.run(DIAG_JS)
    diag = typeof result === 'string' ? JSON.parse(result) : result
  } catch (_) {}
  return { ...empty, term: '', fetchedAt: new Date().toISOString(), error: '无法识别教务表格', diag }
}

function fetchCourseTable(engine) {
  return readTable(engine, COURSE_URL, COURSE_JS,
    "data.courses.length || (data.stats.theoryFound && /暂无(?:课表|课程|数据)|无课程安排/.test(text))",
    { courses: [], labs: [], practice: [] }, 15000)
}

function fetchExams(engine) {
  return readTable(engine, EXAM_URL, EXAM_JS, 'data.recognized', { exams: [] }, 15000)
}

module.exports = { fetchCourseTable, fetchExams, COURSE_URL, EXAM_URL }
