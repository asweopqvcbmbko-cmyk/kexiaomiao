const BASE = 'http://127.0.0.1:3111';
const CODE = 'Haust#2026!Sec';
const results = [];

function record(name, pass, detail) {
  results.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${detail ?? ''}`);
}

async function post(body, headers = {}) {
  const res = await fetch(`${BASE}/api/forum`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* ignore */ }
  return { status: res.status, json, headers: res.headers };
}

const ip = (n) => ({ 'x-forwarded-for': `10.9.0.${n}` });

(async () => {
  // 1. 前端产物不含明文口令
  const fs = await import('node:fs');
  const assets = fs.readdirSync('dist/assets').filter((f) => f.endsWith('.js'));
  const bundle = assets.map((f) => fs.readFileSync(`dist/assets/${f}`, 'utf8')).join('');
  record('产物无明文口令 042214', !bundle.includes('042214'), `bundle=${assets.join(',')}`);

  // 2. 未授权访问管理汇总
  const r2 = await post({ action: 'admin_summary' }, ip(1));
  record('无令牌访问 admin_summary 被拒', r2.status === 403, `status=${r2.status}`);

  // 3. 兼容开关默认关闭：直接提交旧口令无效
  const r3 = await post({ action: 'admin_summary', adminCode: CODE }, ip(2));
  record('旧口令直连管理接口被拒', r3.status === 403, `status=${r3.status}`);

  // 4. 错误口令连续尝试触发限流
  const wrongs = [];
  for (let i = 0; i < 6; i += 1) {
    const r = await post({ action: 'admin_login', code: 'guess-' + i }, ip(3));
    wrongs.push(r.status);
  }
  record('口令爆破被限流(429)', wrongs.includes(429), `codes=${wrongs.join(',')}`);

  // 5. 正确口令换令牌，且其他 IP 不受影响
  const login = await post({ action: 'admin_login', code: CODE }, ip(4));
  const token = login.json?.token;
  record('正确口令签发令牌', login.status === 200 && typeof token === 'string', `status=${login.status}`);
  record('响应不回显口令', !JSON.stringify(login.json).includes(CODE), 'token-only');

  // 6. 令牌可访问管理接口
  const r6 = await post({ action: 'admin_summary' }, { ...ip(4), 'X-Admin-Token': token });
  record('令牌访问 admin_summary 成功', r6.status === 200 && r6.json?.success === true, `status=${r6.status}`);

  // 7. 篡改令牌被拒
  const tampered = token.slice(0, -3) + 'AAA';
  const r7 = await post({ action: 'admin_summary' }, { ...ip(5), 'X-Admin-Token': tampered });
  record('篡改令牌被拒', r7.status === 403, `status=${r7.status}`);

  // 8. 路径穿越（使用原始请求行，绕过 fetch 的路径归一化）
  const http = await import('node:http');
  const rawGet = (rawPath) =>
    new Promise((resolve) => {
      const req = http.request(
        { host: '127.0.0.1', port: 3111, method: 'GET', path: rawPath },
        (res) => {
          res.resume();
          resolve(res.statusCode);
        }
      );
      req.on('error', () => resolve(0));
      req.end();
    });
  for (const p of ['/../package.json', '/%2e%2e/package.json', '/..%2fserver.mjs', '/data/campus_hub_db.json', '/%00index.html']) {
    const status = await rawGet(p);
    record(`路径穿越 ${p} 被拒`, status === 400 || status === 404, `status=${status}`);
  }

  // 9. 超大请求体
  const big = await fetch(`${BASE}/api/forum`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...ip(6) },
    body: JSON.stringify({ action: 'visit', visitorId: 'x'.repeat(400 * 1024) }),
  }).catch((e) => ({ status: 'reset:' + e.code }));
  record('超大请求体被拒', big.status === 413 || String(big.status).startsWith('reset'), `status=${big.status}`);

  // 10. 存储型 XSS 清洗
  const xss = await post({
    action: 'create',
    post: {
      title: '<script>alert(1)</script>考研资料交换',
      content: '正文<img src=x onerror=alert(2)>结束 javascript:alert(3)',
      authorId: 'stu_sec_test',
      authorName: '测试同学',
      college: '信息工程学院',
      category: '学习交流',
      campus: '开元校区',
      tags: ['<b>标签</b>'],
    },
  }, ip(7));
  const createdTitle = xss.json?.post?.title || '';
  const createdContent = xss.json?.post?.content || '';
  record(
    '脚本标签被剥离',
    !/<script/i.test(createdTitle) && !/onerror/i.test(createdContent) && !/javascript:/i.test(createdContent),
    `title=${createdTitle} content=${createdContent.slice(0, 40)}`
  );

  // 11. 重复刷屏拦截
  const dupStatuses = [];
  for (let i = 0; i < 3; i += 1) {
    const r = await post({
      action: 'create',
      post: { title: '同一标题刷屏测试', content: '内容', authorId: 'stu_spam_test', authorName: '刷屏', college: '信息工程学院' },
    }, ip(8));
    dupStatuses.push(r.status);
  }
  record('重复内容被拦截', dupStatuses.includes(429), `codes=${dupStatuses.join(',')}`);

  // 12. 匿名删除他人帖子
  const postId = xss.json?.post?.id;
  if (postId) {
    const del = await fetch(`${BASE}/api/forum?postId=${encodeURIComponent(postId)}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', ...ip(9) },
      body: JSON.stringify({ postId, authorId: 'stu_attacker' }),
    });
    record('越权删除帖子被拒', del.status === 403, `status=${del.status}`);
  } else {
    record('越权删除帖子被拒', false, '无可用 postId');
  }

  // 13. 并发点赞不丢计数
  const likePost = await post({
    action: 'create',
    post: { title: '并发计数测试帖', content: '并发点赞验证', authorId: 'stu_race_test', authorName: '并发', college: '信息工程学院' },
  }, ip(10));
  const likePostId = likePost.json?.post?.id;
  const before = likePost.json?.post?.likes ?? 0;
  if (likePostId) {
    await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        post({ action: 'like', postId: likePostId }, ip(11 + (i % 5)))
      )
    );
    const after = await (await fetch(`${BASE}/api/forum`)).json();
    const target = (after.posts || []).find((p) => p.id === likePostId);
    record(
      '并发点赞计数无丢失(20)',
      (target?.likes ?? 0) - before === 20,
      `likes=${target?.likes} before=${before}`
    );
  } else {
    record('并发点赞计数无丢失(20)', false, '发帖失败');
  }

  // 14. 安全响应头
  const head = await fetch(`${BASE}/api/forum`);
  record(
    '安全响应头齐全',
    (head.headers.get('x-content-type-options') || '').includes('nosniff') &&
      Boolean(head.headers.get('content-security-policy')) &&
      head.headers.get('access-control-allow-origin') === null,
    `csp=${Boolean(head.headers.get('content-security-policy'))}`
  );

  const failed = results.filter((r) => !r.pass);
  console.log(`\n== 汇总: ${results.length - failed.length}/${results.length} 通过 ==`);
  if (failed.length) process.exitCode = 1;
})();
