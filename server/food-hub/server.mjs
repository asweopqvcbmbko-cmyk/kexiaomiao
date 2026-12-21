#!/usr/bin/env node
/**
 * 科小喵「今天吃什么」独立后端服务 + 内置网页审核控制台（零第三方依赖，Node 18+ 直接运行）
 *
 * 环境变量：
 *   PORT=8788
 *   ADMIN_TOKEN=change-me-please
 *   PUBLIC_BASE_URL=https://charge.qianze.top
 *   DATA_DIR=./server/food-hub/data
 *   SEED_CATALOG=./apps/web/src/data/food-catalog.json
 */
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT || 8788)
const ADMIN_TOKEN = (process.env.ADMIN_TOKEN || 'kexiaomiao-admin').trim()
const PUBLIC_BASE_URL = (process.env.PUBLIC_BASE_URL || '').replace(/\/$/, '')
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'))
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads')
const CATALOG_FILE = path.join(DATA_DIR, 'food-catalog.json')
const PENDING_FILE = path.join(DATA_DIR, 'pending.json')
const SEED_CATALOG = path.resolve(
  process.env.SEED_CATALOG || path.join(__dirname, '..', '..', 'apps', 'web', 'src', 'data', 'food-catalog.json')
)

fs.mkdirSync(UPLOADS_DIR, { recursive: true })

function ensureDataFiles() {
  if (!fs.existsSync(CATALOG_FILE)) {
    if (fs.existsSync(SEED_CATALOG)) {
      fs.copyFileSync(SEED_CATALOG, CATALOG_FILE)
    } else {
      fs.writeFileSync(
        CATALOG_FILE,
        JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), items: [] }, null, 2),
        'utf8'
      )
    }
  }
  if (!fs.existsSync(PENDING_FILE)) {
    fs.writeFileSync(PENDING_FILE, '[]', 'utf8')
  }
}

ensureDataFiles()

function readCatalog() {
  try {
    return JSON.parse(fs.readFileSync(CATALOG_FILE, 'utf8'))
  } catch {
    return { version: 1, updatedAt: new Date().toISOString(), items: [] }
  }
}

function writeCatalog(catalog) {
  catalog.version = (Number(catalog.version) || 1) + 1
  catalog.updatedAt = new Date().toISOString()
  fs.writeFileSync(CATALOG_FILE, JSON.stringify(catalog, null, 2), 'utf8')
  return catalog
}

function readPending() {
  try {
    const arr = JSON.parse(fs.readFileSync(PENDING_FILE, 'utf8'))
    return Array.isArray(arr) ? arr : []
  } catch {
    return []
  }
}

function writePending(list) {
  fs.writeFileSync(PENDING_FILE, JSON.stringify(list, null, 2), 'utf8')
}

function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Token, If-None-Match',
    ...extraHeaders
  })
  res.end(body)
}

function readBody(req, maxBytes = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let total = 0
    req.on('data', (chunk) => {
      total += chunk.length
      if (total > maxBytes) {
        reject(new Error('请求体过大（上限 2MB）'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

// 简单 IP 限流（每 10 分钟最多投稿 8 次）
const rateMap = new Map()
function checkSubmitRate(ip) {
  const now = Date.now()
  const windowMs = 10 * 60 * 1000
  const hits = (rateMap.get(ip) || []).filter((t) => now - t < windowMs)
  if (hits.length >= 8) return false
  hits.push(now)
  rateMap.set(ip, hits)
  return true
}

function saveDataUrlImage(dataUrl, req) {
  if (!dataUrl || typeof dataUrl !== 'string') return ''
  const m = /^data:image\/(webp|jpeg|jpg|png);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl)
  if (!m) return ''
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1]
  const buf = Buffer.from(m[2], 'base64')
  if (buf.length > 1.5 * 1024 * 1024) throw new Error('单张图片不能超过 1.5MB')
  const name = `ugc-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}.${ext}`
  fs.writeFileSync(path.join(UPLOADS_DIR, name), buf)
  const base = PUBLIC_BASE_URL || `http://${req.headers.host || `127.0.0.1:${PORT}`}`
  return `${base}/static/food-photos/${name}`
}

function isAdmin(req) {
  const token = String(req.headers['x-admin-token'] || '').trim()
  return Boolean(ADMIN_TOKEN && token && token === ADMIN_TOKEN)
}

const ADMIN_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>科小喵 · 美食清单审核控制台</title>
<style>
  :root { --bg:#f4f6fb; --card:#fff; --ink:#111827; --muted:#6b7280; --brand:#5548d9; --line:#e5e7eb; --ok:#059669; --bad:#dc2626; }
  * { box-sizing:border-box; }
  body { margin:0; font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif; background:var(--bg); color:var(--ink); }
  header { position:sticky; top:0; z-index:10; background:#fff; border-bottom:1px solid var(--line); padding:12px 18px; display:flex; align-items:center; justify-content:space-between; gap:12px; }
  header h1 { margin:0; font-size:17px; }
  main { max-width:980px; margin:18px auto; padding:0 14px 48px; }
  .card { background:var(--card); border:1px solid var(--line); border-radius:16px; padding:16px; margin-bottom:14px; }
  .tabs { display:flex; gap:8px; margin-bottom:14px; flex-wrap:wrap; }
  .tab { border:1px solid var(--line); background:#fff; padding:8px 14px; border-radius:999px; font-weight:600; cursor:pointer; }
  .tab.on { background:var(--brand); color:#fff; border-color:var(--brand); }
  .row { display:flex; gap:14px; align-items:flex-start; border-bottom:1px solid var(--line); padding:12px 0; }
  .row:last-child { border-bottom:0; }
  .thumb { width:84px; height:84px; border-radius:12px; object-fit:cover; background:#eef2ff; flex-shrink:0; }
  .copy { flex:1; min-width:0; }
  .copy h3 { margin:0 0 4px; font-size:15px; }
  .meta { font-size:12px; color:var(--muted); margin-bottom:6px; }
  .desc { font-size:13px; margin:4px 0; white-space:pre-line; }
  .actions { display:flex; gap:8px; flex-shrink:0; flex-wrap:wrap; }
  button.btn { border:0; border-radius:10px; padding:8px 12px; font-weight:600; cursor:pointer; font-size:13px; }
  .btn-ok { background:var(--ok); color:#fff; }
  .btn-bad { background:#fee2e2; color:var(--bad); }
  .btn-primary { background:var(--brand); color:#fff; }
  input, select, textarea { width:100%; padding:9px 11px; border:1px solid var(--line); border-radius:10px; font:inherit; margin-top:4px; }
  .grid2 { display:grid; grid-template-columns:1fr 1fr; gap:10px; }
  @media (max-width:640px) { .row { flex-direction:column; } .grid2 { grid-template-columns:1fr; } }
</style>
</head>
<body>
<header>
  <h1>🍜 科小喵美食审核控制台</h1>
  <div id="statusBar" style="font-size:12px;color:#6b7280">未登录</div>
</header>
<main>
  <div id="loginBox" class="card" style="max-width:420px;margin:40px auto">
    <h2 style="margin:0 0 10px;font-size:16px">管理员登录</h2>
    <input id="tokenInput" type="password" placeholder="输入 ADMIN_TOKEN 管理员口令" />
    <button class="btn btn-primary" style="width:100%;margin-top:12px" onclick="doLogin()">进入控制台</button>
  </div>

  <div id="appBox" style="display:none">
    <div class="tabs">
      <button id="tPending" class="tab on" onclick="showTab('pending')">待审核投稿 (<span id="cPending">0</span>)</button>
      <button id="tCatalog" class="tab" onclick="showTab('catalog')">已上架美食 (<span id="cCatalog">0</span>)</button>
      <button id="tAdd" class="tab" onclick="showTab('add')">+ 直接新增窗口/店铺</button>
      <button class="tab" style="margin-left:auto" onclick="refreshAll()">刷新</button>
    </div>

    <div id="vPending" class="card"></div>
    <div id="vCatalog" class="card" style="display:none"></div>
    <div id="vAdd" class="card" style="display:none">
      <h3 style="margin-top:0">直接新增并上架</h3>
      <div class="grid2">
        <label>窗口/店名 *<input id="fName" placeholder="如：嘉园二楼隆江猪脚饭" /></label>
        <label>分类<select id="fCat">
          <option value="canteen">校内食堂</option><option value="offcampus">校外美食</option>
          <option value="delivery">校园外卖</option><option value="drink">奶茶饮品</option>
          <option value="wishlist">宝藏待探</option><option value="diy">宿舍料理</option>
          <option value="dessert">冰品甜点</option><option value="fitness">减脂轻食</option>
        </select></label>
        <label>所属食堂/区域<input id="fArea" placeholder="开元 · 嘉园 / 龙翔街 / 西苑食堂" /></label>
        <label>人均价格<input id="fPrice" placeholder="12-16元" /></label>
        <label>辣度<select id="fSpicy"><option value="mild">不辣</option><option value="optional" selected>微辣/可选</option><option value="spicy">偏辣</option></select></label>
        <label>推荐菜单（逗号分隔）<input id="fMenu" placeholder="猪脚饭, 卤蛋, 酸菜" /></label>
      </div>
      <label style="display:block;margin-top:10px">推荐理由<textarea id="fRec" rows="2"></textarea></label>
      <label style="display:block;margin-top:10px">贡献者昵称（选填）<input id="fContrib" placeholder="如：开元干饭王" /></label>
      <button class="btn btn-primary" style="margin-top:12px" onclick="directAdd()">保存并立即上架</button>
    </div>
  </div>
</main>
<script>
let TOKEN = localStorage.getItem('food_admin_token') || '';
let STATE = { pending: [], catalog: { items: [], version: 1 } };

async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', 'X-Admin-Token': TOKEN, ...(opts.headers || {}) }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
  return data;
}

async function doLogin() {
  TOKEN = document.getElementById('tokenInput').value.trim();
  if (!TOKEN) return alert('请输入口令');
  try {
    await refreshAll();
    localStorage.setItem('food_admin_token', TOKEN);
    document.getElementById('loginBox').style.display = 'none';
    document.getElementById('appBox').style.display = 'block';
  } catch (e) {
    alert('登录失败：' + e.message);
  }
}

async function refreshAll() {
  STATE = await api('/api/admin/state');
  document.getElementById('cPending').textContent = STATE.pending.length;
  document.getElementById('cCatalog').textContent = STATE.catalog.items.length;
  document.getElementById('statusBar').textContent = '目录版本 v' + STATE.catalog.version + ' · 共 ' + STATE.catalog.items.length + ' 条';
  renderPending();
  renderCatalog();
}

function showTab(name) {
  ['pending', 'catalog', 'add'].forEach((k) => {
    document.getElementById('v' + k[0].toUpperCase() + k.slice(1)).style.display = k === name ? 'block' : 'none';
    document.getElementById('t' + k[0].toUpperCase() + k.slice(1)).classList.toggle('on', k === name);
  });
}

function esc(s) { return String(s || '').replace(/[&<>"']/g, (c) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c])); }

function renderPending() {
  const el = document.getElementById('vPending');
  if (!STATE.pending.length) { el.innerHTML = '<p style="color:#6b7280;text-align:center">暂无待审核投稿 🎉</p>'; return; }
  el.innerHTML = STATE.pending.map((item) => \`
    <div class="row">
      \${item.photos?.[0] ? '<img class="thumb" src="' + esc(item.photos[0]) + '" />' : '<div class="thumb" style="display:grid;place-items:center;font-size:26px">🍜</div>'}
      <div class="copy">
        <h3>\${esc(item.name)}</h3>
        <div class="meta">\${esc(item.category)} · \${esc(item.area)} · \${esc(item.price || '价格未填')} · 贡献者：\${esc((item.contributor?.avatar || '') + ' ' + (item.contributor?.name || '匿名'))}</div>
        \${item.menu?.length ? '<div class="meta">菜单：' + esc(item.menu.join(' / ')) + '</div>' : ''}
        <div class="desc">\${esc(item.recommend || '')}</div>
      </div>
      <div class="actions">
        <button class="btn btn-ok" onclick="approve('\${esc(item.id)}')">通过上架</button>
        <button class="btn btn-bad" onclick="rejectItem('\${esc(item.id)}')">驳回</button>
      </div>
    </div>\`).join('');
}

function renderCatalog() {
  const el = document.getElementById('vCatalog');
  const q = (document.getElementById('catSearch')?.value || '').trim().toLowerCase();
  const list = STATE.catalog.items.filter((x) => !q || (x.name + x.area + (x.recommend || '')).toLowerCase().includes(q));
  el.innerHTML = '<input id="catSearch" placeholder="搜索已上架窗口/店铺..." value="' + esc(q) + '" oninput="renderCatalog()" style="margin-bottom:10px" />' +
    list.slice(0, 120).map((item) => \`
      <div class="row">
        \${item.photos?.[0] ? '<img class="thumb" src="' + esc(item.photos[0]) + '" />' : '<div class="thumb" style="display:grid;place-items:center;font-size:24px">🍽️</div>'}
        <div class="copy">
          <h3>\${esc(item.name)}</h3>
          <div class="meta">\${esc(item.category)} · \${esc(item.area)} · \${esc(item.price || '')} \${item.contributor?.name ? ' · by ' + esc(item.contributor.name) : ''}</div>
          <div class="desc">\${esc(item.recommend || '')}</div>
        </div>
        <div class="actions">
          <button class="btn btn-bad" onclick="removeItem('\${esc(item.id)}')">下架</button>
        </div>
      </div>\`).join('');
}

async function approve(id) {
  await api('/api/admin/approve/' + encodeURIComponent(id), { method: 'POST' });
  await refreshAll();
}
async function rejectItem(id) {
  if (!confirm('确定驳回该投稿？')) return;
  await api('/api/admin/reject/' + encodeURIComponent(id), { method: 'POST' });
  await refreshAll();
}
async function removeItem(id) {
  if (!confirm('确定从线上清单下架该条目？')) return;
  await api('/api/admin/items/' + encodeURIComponent(id), { method: 'DELETE' });
  await refreshAll();
}
async function directAdd() {
  const name = document.getElementById('fName').value.trim();
  if (!name) return alert('请填写名称');
  const menu = document.getElementById('fMenu').value.split(/[,，、]/).map((s) => s.trim()).filter(Boolean);
  const contrib = document.getElementById('fContrib').value.trim();
  await api('/api/admin/items', {
    method: 'POST',
    body: JSON.stringify({
      name,
      category: document.getElementById('fCat').value,
      area: document.getElementById('fArea').value.trim(),
      price: document.getElementById('fPrice').value.trim(),
      spicy: document.getElementById('fSpicy').value,
      menu,
      recommend: document.getElementById('fRec').value.trim(),
      contributor: contrib ? { name: contrib, avatar: '🐱' } : undefined
    })
  });
  document.getElementById('fName').value = '';
  document.getElementById('fRec').value = '';
  await refreshAll();
  showTab('catalog');
}

if (TOKEN) {
  document.getElementById('tokenInput').value = TOKEN;
  doLogin();
}
</script>
</body>
</html>`

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`)
    const pathname = url.pathname

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Token, If-None-Match'
      })
      res.end()
      return
    }

    // 1. 网页审核控制台
    if (req.method === 'GET' && (pathname === '/admin' || pathname === '/admin/')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(ADMIN_HTML)
      return
    }

    // 2. 静态实拍图访问
    if (req.method === 'GET' && pathname.startsWith('/static/food-photos/')) {
      const safeName = path.basename(pathname)
      const filePath = path.join(UPLOADS_DIR, safeName)
      if (!fs.existsSync(filePath)) {
        res.writeHead(404)
        res.end('Not found')
        return
      }
      const ext = path.extname(safeName).toLowerCase()
      const mime = ext === '.webp' ? 'image/webp' : ext === '.png' ? 'image/png' : 'image/jpeg'
      res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'public, max-age=2592000' })
      fs.createReadStream(filePath).pipe(res)
      return
    }

    // 3. 公开目录接口（支持 ETag 304）
    if (req.method === 'GET' && pathname === '/api/v1/food-catalog') {
      const raw = fs.readFileSync(CATALOG_FILE, 'utf8')
      const etag = `"${crypto.createHash('md5').update(raw).digest('hex')}"`
      if (req.headers['if-none-match'] === etag) {
        res.writeHead(304, { ETag: etag, 'Access-Control-Allow-Origin': '*' })
        res.end()
        return
      }
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        ETag: etag,
        'Cache-Control': 'no-cache'
      })
      res.end(raw)
      return
    }

    // 4. 同学投稿接口（进入待审核队列）
    if (req.method === 'POST' && pathname === '/api/v1/food-submissions') {
      const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').split(',')[0].trim()
      if (!checkSubmitRate(ip)) {
        sendJson(res, 429, { ok: false, error: '提交太频繁了，请 10 分钟后再试' })
        return
      }
      const body = JSON.parse((await readBody(req)) || '{}')
      const name = String(body.name || '').trim().slice(0, 50)
      if (!name) {
        sendJson(res, 400, { ok: false, error: '请填写店名或食堂窗口名' })
        return
      }
      const photoUrl = body.photoDataUrl ? saveDataUrlImage(body.photoDataUrl, req) : ''
      const pending = readPending()
      const item = {
        id: `ugc-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
        name,
        category: String(body.category || 'canteen'),
        area: String(body.area || '').trim().slice(0, 40),
        address: String(body.address || body.area || '').trim().slice(0, 60),
        campus: /西苑/.test(String(body.area || '')) ? 'xiyuan' : /嘉园|菁园|乾园/.test(String(body.area || '')) ? 'kaiyuan' : 'both',
        price: String(body.price || '').trim().slice(0, 30),
        recommend: String(body.recommend || '').trim().slice(0, 400),
        menu: Array.isArray(body.menu) ? body.menu.map((x) => String(x).trim()).filter(Boolean).slice(0, 12) : [],
        taste: body.spicy === 'mild' ? '不辣' : body.spicy === 'spicy' ? '偏辣' : '辣度自选',
        spicy: body.spicy === 'mild' || body.spicy === 'spicy' ? body.spicy : 'optional',
        reviews: [],
        photos: photoUrl ? [photoUrl] : [],
        contributor: {
          name: String(body.contributor?.name || '热心同学').trim().slice(0, 24),
          avatar: String(body.contributor?.avatar || '🐱').trim().slice(0, 8)
        },
        source: 'ugc',
        submittedAt: new Date().toISOString()
      }
      pending.unshift(item)
      writePending(pending)
      sendJson(res, 200, { ok: true, id: item.id, message: '投稿已提交，审核通过后全校同学即可看到！' })
      return
    }

    // 5. 以下为管理员接口
    if (pathname.startsWith('/api/admin/')) {
      if (!isAdmin(req)) {
        sendJson(res, 401, { ok: false, error: '管理员口令错误' })
        return
      }
      if (req.method === 'GET' && pathname === '/api/admin/state') {
        sendJson(res, 200, { ok: true, pending: readPending(), catalog: readCatalog() })
        return
      }
      if (req.method === 'POST' && pathname.startsWith('/api/admin/approve/')) {
        const id = decodeURIComponent(pathname.slice('/api/admin/approve/'.length))
        const pending = readPending()
        const idx = pending.findIndex((x) => x.id === id)
        if (idx < 0) {
          sendJson(res, 404, { ok: false, error: '未找到该待审记录' })
          return
        }
        const [approved] = pending.splice(idx, 1)
        const catalog = readCatalog()
        catalog.items.unshift(approved)
        writeCatalog(catalog)
        writePending(pending)
        sendJson(res, 200, { ok: true, version: catalog.version })
        return
      }
      if (req.method === 'POST' && pathname.startsWith('/api/admin/reject/')) {
        const id = decodeURIComponent(pathname.slice('/api/admin/reject/'.length))
        const pending = readPending().filter((x) => x.id !== id)
        writePending(pending)
        sendJson(res, 200, { ok: true })
        return
      }
      if (req.method === 'POST' && pathname === '/api/admin/items') {
        const body = JSON.parse((await readBody(req)) || '{}')
        const catalog = readCatalog()
        const item = {
          id: `admin-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
          name: String(body.name || '').trim(),
          category: String(body.category || 'canteen'),
          area: String(body.area || '').trim(),
          address: String(body.area || '').trim(),
          campus: /西苑/.test(String(body.area || '')) ? 'xiyuan' : /嘉园|菁园|乾园/.test(String(body.area || '')) ? 'kaiyuan' : 'both',
          price: String(body.price || '').trim(),
          recommend: String(body.recommend || '').trim(),
          menu: Array.isArray(body.menu) ? body.menu : [],
          spicy: body.spicy || 'optional',
          reviews: [],
          photos: [],
          contributor: body.contributor,
          source: 'admin'
        }
        catalog.items.unshift(item)
        writeCatalog(catalog)
        sendJson(res, 200, { ok: true, id: item.id, version: catalog.version })
        return
      }
      if (req.method === 'DELETE' && pathname.startsWith('/api/admin/items/')) {
        const id = decodeURIComponent(pathname.slice('/api/admin/items/'.length))
        const catalog = readCatalog()
        catalog.items = catalog.items.filter((x) => x.id !== id)
        writeCatalog(catalog)
        sendJson(res, 200, { ok: true, version: catalog.version })
        return
      }
    }

    sendJson(res, 404, { ok: false, error: 'Not found' })
  } catch (err) {
    sendJson(res, 500, { ok: false, error: String(err?.message || err) })
  }
})

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[food-hub] listening on http://0.0.0.0:${PORT}`)
  console.log(`[food-hub] admin console: http://127.0.0.1:${PORT}/admin`)
})
