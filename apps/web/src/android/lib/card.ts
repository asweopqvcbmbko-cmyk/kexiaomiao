// @ts-nocheck —— 从桌面端逐行移植的纯逻辑模块（解析/筛选），保持与桌面版一字不差。
// 移植方式：require → import，module.exports → export；逻辑本身没有改。

/**
 * 校园卡余额适配器（i 科大首页「热点数据」卡片）
 */

const URL_INDEX = 'https://i-haust-edu-cn-s.haust.edu.cn/main.html#/Index'

const EXTRACT_JS = String.raw`(() => {
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const text = document.body?.innerText || '';
  const url = location.href || '';
  const isLogin = /统一身份认证|统一认证|用户登录|忘记密码/.test(text) || /\/cas\/|loginExt|passport/i.test(url);
  const patterns = [
    /校园卡[\s\S]{0,30}?余额[：:\s]*([\d]+(?:\.[\d]+)?)\s*元/,
    /余额[：:\s]*([\d]+(?:\.[\d]+)?)\s*元/
  ];
  let balance = null;
  for (const re of patterns) {
    const m = text.match(re);
    if (m) {
      balance = m[1];
      break;
    }
  }
  const i = text.indexOf('校园卡');
  return JSON.stringify({
    balance: balance,
    isLogin: isLogin,
    url: url,
    context: i >= 0 ? norm(text.slice(i, i + 60)) : ''
  });
})()`

function isLoginUrl(url) {
  return /loginExt|cas(?:-haust-edu-cn-s)?\.haust\.edu\.cn|vpn\.haust\.edu\.cn|auth\.htm|passport/i.test(url || '')
}

function assertSession(url) {
  if (!url || String(url).startsWith('load-error')) {
    throw new Error('校园卡页面加载失败 ' + String(url || '').slice(0, 120))
  }
  if (isLoginUrl(url)) {
    const err = new Error('校园卡登录已失效 ' + String(url || '').slice(0, 140))
    err.code = 'NO_SESSION'
    throw err
  }
}

async function fetchCard(engine) {
  const landed = await engine.load(URL_INDEX, 12000)
  assertSession(landed)
  const waitForBalance = "(() => { const raw = " + EXTRACT_JS + "; const data = JSON.parse(raw); " +
    'return data.isLogin || data.balance !== null ? raw : false; })()'
  const raw = await engine.waitFor(waitForBalance, 8000, 250) || await engine.run(EXTRACT_JS)
  const data = typeof raw === 'string' ? JSON.parse(raw) : raw
  if (data?.url) assertSession(data.url)
  if (data?.isLogin) {
    throw Object.assign(new Error('校园卡登录已失效'), { code: 'NO_SESSION' })
  }
  if (data?.balance == null) {
    throw Object.assign(new Error('校园卡页面未返回有效余额'), { code: 'CARD_DATA_UNAVAILABLE' })
  }
  return { fetchedAt: new Date().toISOString(), balance: data.balance, context: data.context || '' }
}

export { fetchCard, URL_INDEX }
