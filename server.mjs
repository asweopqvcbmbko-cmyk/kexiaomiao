import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkRate, isBanned, registerViolation } from './netlify/functions/security.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.join(__dirname, 'dist');
const uploadsDir = path.join(__dirname, 'data', 'uploads');
const port = Number(process.env.PORT || 3000);
const MAX_UPLOAD_BYTES = 30 * 1024 * 1024; // 单个 PDF 最大 30MB
/** API 请求体上限：论坛/管理接口只收 JSON，限 256KB 防内存放大 */
const MAX_API_BODY_BYTES = 256 * 1024;

fs.mkdirSync(uploadsDir, { recursive: true });

// 兼容 Node 20 (编译后的 dist/forum.js) 与 Node 22.18+ (直接运行 forum.ts)
const compiledForumPath = path.join(__dirname, 'netlify', 'functions', 'dist', 'forum.js');
const forumModule = fs.existsSync(compiledForumPath)
  ? await import('./netlify/functions/dist/forum.js')
  : await import('./netlify/functions/forum.ts');
const forumHandler = forumModule.default;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

/** 统一安全响应头（对静态、API、上传下载全部生效） */
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self'",
};

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    ...SECURITY_HEADERS,
    ...extraHeaders,
  });
  res.end(body);
}

/** 带大小上限的请求体读取；超限立即断连并标记 FILE_TOO_LARGE */
function readRequestBody(req, maxBytes = MAX_API_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;
    const fail = (error) => {
      if (settled) return;
      settled = true;
      req.destroy();
      reject(error);
    };
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        fail(Object.assign(new Error('FILE_TOO_LARGE'), { code: 'FILE_TOO_LARGE', statusCode: 413 }));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks));
    });
    req.on('error', (err) => fail(err));
  });
}

function formatFileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readClientIp(req) {
  const pick = (name) => {
    const raw = req.headers[name];
    if (typeof raw !== 'string') return '';
    return raw.split(',')[0].trim();
  };
  const candidate =
    pick('cf-connecting-ip') || pick('x-real-ip') || pick('x-forwarded-for') || req.socket.remoteAddress || 'unknown';
  return candidate.replace(/[^0-9a-fA-F:.]/g, '').slice(0, 45) || 'unknown';
}

/** 路径安全校验：拒绝空字节、上级目录穿越与非法编码 */
function resolveInside(rootDir, pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  const segments = decoded.split(/[\\/]+/);
  if (segments.some((seg) => seg === '..')) return null;
  const target = path.resolve(rootDir, `.${decoded}`);
  if (target !== rootDir && !target.startsWith(rootDir + path.sep)) return null;
  return target;
}

const server = http.createServer(async (req, res) => {
  res.removeHeader('X-Powered-By');

  let reqUrl;
  try {
    reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  } catch {
    sendJson(res, 400, { success: false, error: '非法请求地址' });
    return;
  }
  const method = (req.method || 'GET').toUpperCase();
  const clientIp = readClientIp(req);

  // 全站入口防护：封禁名单 + 单 IP 请求频率上限
  if (isBanned(`http:${clientIp}`)) {
    sendJson(res, 403, { success: false, error: '访问已被临时限制' });
    return;
  }
  const edgeLimit = reqUrl.pathname === '/api/upload' ? 60 : 300;
  const edgeRate = checkRate(`http:${clientIp}`, { limit: edgeLimit, windowMs: 60_000 });
  if (!edgeRate.ok) {
    registerViolation(`http:${clientIp}`);
    sendJson(
      res,
      429,
      { success: false, error: '请求过于频繁，请稍后再试' },
      { 'Retry-After': String(edgeRate.retryAfter) }
    );
    return;
  }

  // 0. 成员上传 PDF 文件接口：POST /api/upload
  if (reqUrl.pathname === '/api/upload') {
    if (method === 'OPTIONS') {
      res.writeHead(204, { ...SECURITY_HEADERS, Allow: 'POST, OPTIONS' });
      res.end();
      return;
    }
    if (method !== 'POST') {
      sendJson(res, 405, { success: false, error: '仅支持 POST 上传' }, { Allow: 'POST, OPTIONS' });
      return;
    }

    const userId = String(req.headers['x-user-id'] || '').trim();
    if (!userId || userId.toLowerCase() === 'guest' || userId.toLowerCase().startsWith('guest_')) {
      sendJson(res, 401, { success: false, error: '请先登录后再上传 PDF 文件' });
      return;
    }

    // 上传接口单独限流：每 IP 每小时 20 次，防占满磁盘
    const uploadRate = checkRate(`upload:${clientIp}`, { limit: 20, windowMs: 60 * 60_000 });
    if (!uploadRate.ok) {
      sendJson(
        res,
        429,
        { success: false, error: '上传过于频繁，请稍后再试' },
        { 'Retry-After': String(uploadRate.retryAfter) }
      );
      return;
    }

    let originalName = '学习资料.pdf';
    try {
      const rawHeaderName = String(req.headers['x-file-name'] || '');
      if (rawHeaderName) {
        originalName = decodeURIComponent(rawHeaderName)
          .replace(/[\\/:*?"<>|\r\n]/g, '')
          .trim()
          .slice(0, 120) || originalName;
      }
    } catch {
      // keep default
    }

    try {
      const buf = await readRequestBody(req, MAX_UPLOAD_BYTES);
      if (!buf || buf.length < 5) {
        sendJson(res, 400, { success: false, error: '上传的文件内容为空' });
        return;
      }

      // 校验 PDF 文件魔数 (%PDF)
      const headerMagic = buf.subarray(0, 4).toString('ascii');
      if (headerMagic !== '%PDF') {
        sendJson(res, 400, { success: false, error: '仅支持上传有效的 PDF 格式文件' });
        return;
      }

      const storedName = `pdf-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.pdf`;
      const destPath = path.join(uploadsDir, storedName);
      fs.writeFileSync(destPath, buf);

      sendJson(res, 201, {
        success: true,
        url: `/uploads/${storedName}`,
        fileName: originalName,
        fileSize: formatFileSize(buf.length),
        sizeBytes: buf.length,
      });
    } catch (err) {
      if (err && err.code === 'FILE_TOO_LARGE') {
        sendJson(res, 413, { success: false, error: 'PDF 文件大小不能超过 30 MB' });
      } else {
        console.error('[server] 上传失败:', err);
        sendJson(res, 500, { success: false, error: '上传保存失败' });
      }
    }
    return;
  }

  // 0.5 已上传 PDF 静态下载服务：GET /uploads/<filename>
  if (reqUrl.pathname.startsWith('/uploads/')) {
    if (method !== 'GET' && method !== 'HEAD') {
      sendJson(res, 405, { success: false, error: '不支持的请求方法' }, { Allow: 'GET, HEAD' });
      return;
    }
    const fileName = path.basename(reqUrl.pathname);
    if (!fileName || !/^[A-Za-z0-9._-]+\.pdf$/.test(fileName)) {
      sendJson(res, 403, { success: false, error: '非法文件名' });
      return;
    }
    const filePath = path.join(uploadsDir, fileName);
    if (!filePath.startsWith(uploadsDir) || !fs.existsSync(filePath)) {
      sendJson(res, 404, { success: false, error: '文件不存在' });
      return;
    }
    const stat = fs.statSync(filePath);
    res.writeHead(200, {
      'Content-Type': 'application/pdf',
      'Content-Length': stat.size,
      'Cache-Control': 'public, max-age=86400',
      ...SECURITY_HEADERS,
    });
    if (method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(filePath).pipe(res);
    return;
  }

  // 1. 转发 /api/forum 与 /.netlify/functions/forum 到 forum.ts 处理器
  if (reqUrl.pathname === '/api/forum' || reqUrl.pathname === '/.netlify/functions/forum') {
    if (!['GET', 'POST', 'DELETE', 'OPTIONS'].includes(method)) {
      sendJson(
        res,
        405,
        { success: false, error: '不支持的请求方法' },
        { Allow: 'GET, POST, DELETE, OPTIONS' }
      );
      return;
    }
    try {
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (typeof v === 'string') headers.set(k, v);
        else if (Array.isArray(v)) headers.set(k, v.join(', '));
      }
      if (!headers.has('x-forwarded-for')) {
        headers.set('x-forwarded-for', req.socket.remoteAddress || 'unknown');
      }
      const body =
        method === 'GET' || method === 'HEAD'
          ? undefined
          : await readRequestBody(req, MAX_API_BODY_BYTES);
      const webReq = new Request(reqUrl.toString(), {
        method,
        headers,
        body: body && body.length > 0 ? body : undefined,
      });
      const webRes = await forumHandler(webReq);
      const resBuf = Buffer.from(await webRes.arrayBuffer());
      res.writeHead(webRes.status, {
        ...SECURITY_HEADERS,
        ...Object.fromEntries(webRes.headers.entries()),
        'Content-Length': resBuf.length,
      });
      res.end(resBuf);
    } catch (err) {
      const statusCode = typeof err?.statusCode === 'number' ? err.statusCode : 500;
      if (statusCode >= 500) console.error('[server] API 处理异常:', err);
      sendJson(res, statusCode, {
        success: false,
        error: statusCode === 413 ? '请求体过大' : '服务器内部异常',
      });
    }
    return;
  }

  // 2. 静态资源服务（dist 目录），仅允许只读方法
  if (method !== 'GET' && method !== 'HEAD') {
    sendJson(res, 405, { success: false, error: '不支持的请求方法' }, { Allow: 'GET, HEAD' });
    return;
  }

  const resolvedRoot = reqUrl.pathname === '/' ? path.join(distDir, 'index.html') : resolveInside(distDir, reqUrl.pathname);
  if (!resolvedRoot) {
    sendJson(res, 400, { success: false, error: '非法路径' });
    return;
  }

  let fileToServe = resolvedRoot;
  let stat = null;
  try {
    stat = fs.statSync(fileToServe);
  } catch {
    stat = null;
  }
  if (!stat || stat.isDirectory()) {
    // 带扩展名的请求视为静态资源缺失，直接 404，避免把 index.html 伪装成任意文件
    const requestedExt = path.extname(fileToServe).toLowerCase();
    if (requestedExt) {
      sendJson(res, 404, { success: false, error: '文件不存在' });
      return;
    }
    fileToServe = path.join(distDir, 'index.html');
    try {
      stat = fs.statSync(fileToServe);
    } catch {
      sendJson(res, 404, { success: false, error: '页面不存在' });
      return;
    }
  }

  const ext = path.extname(fileToServe).toLowerCase();
  const isHashedAsset = /[\\/]assets[\\/]/.test(fileToServe);
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Content-Length': stat.size,
    'Cache-Control': isHashedAsset ? 'public, max-age=31536000, immutable' : 'no-cache, must-revalidate',
    ...SECURITY_HEADERS,
  });
  if (method === 'HEAD') {
    res.end();
    return;
  }
  const stream = fs.createReadStream(fileToServe);
  stream.on('error', () => {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
  stream.pipe(res);
});

// 超时防护：缓解 Slowloris 慢速攻击
server.headersTimeout = 20_000;
server.requestTimeout = 30_000;
server.keepAliveTimeout = 15_000;
server.maxHeadersCount = 80;

server.on('clientError', (_err, socket) => {
  if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
  else socket.destroy();
});

server.listen(port, '0.0.0.0', () => {
  console.log(`Server listening on http://0.0.0.0:${port}`);
});
