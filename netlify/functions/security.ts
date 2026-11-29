import crypto from 'node:crypto';

/**
 * 统一防护模块：限流 / 封禁 / 管理员签名令牌 / 输入清洗 / 写锁
 * 设计原则：全部内存态、无外部依赖、失败关闭（fail-closed）。
 */

export interface RateRule {
  /** 窗口内允许的请求数 */
  limit: number;
  /** 窗口长度（毫秒） */
  windowMs: number;
}

export interface RateResult {
  ok: boolean;
  remaining: number;
  retryAfter: number;
}

const WINDOW_STORE = new Map<string, number[]>();
const BAN_STORE = new Map<string, number>();
const MAX_TRACKED_KEYS = 20000;
const BAN_THRESHOLD = 25;
const DEFAULT_BAN_MS = 60 * 60 * 1000;

function sweep(now: number): void {
  if (WINDOW_STORE.size <= MAX_TRACKED_KEYS) return;
  for (const [key, stamps] of WINDOW_STORE) {
    if (stamps.length === 0 || now - stamps[stamps.length - 1] > 10 * 60 * 1000) {
      WINDOW_STORE.delete(key);
    }
    if (WINDOW_STORE.size <= MAX_TRACKED_KEYS / 2) break;
  }
}

/** 固定窗口计数器 + 违规累计封禁 */
export function checkRate(key: string, rule: RateRule): RateResult {
  const now = Date.now();
  const banUntil = BAN_STORE.get(key);
  if (typeof banUntil === 'number') {
    if (banUntil > now) {
      return { ok: false, remaining: 0, retryAfter: Math.ceil((banUntil - now) / 1000) };
    }
    BAN_STORE.delete(key);
  }

  const stamps = WINDOW_STORE.get(key) || [];
  const from = now - rule.windowMs;
  let start = 0;
  while (start < stamps.length && stamps[start] <= from) start += 1;
  const active = start > 0 ? stamps.slice(start) : stamps;

  if (active.length >= rule.limit) {
    WINDOW_STORE.set(key, active);
    return {
      ok: false,
      remaining: 0,
      retryAfter: Math.max(1, Math.ceil((active[0] + rule.windowMs - now) / 1000)),
    };
  }

  active.push(now);
  WINDOW_STORE.set(key, active);
  sweep(now);
  return { ok: true, remaining: rule.limit - active.length, retryAfter: 0 };
}

/** 触发一次违规计数，超过阈值自动封禁该主体 */
export function registerViolation(key: string, banMs: number = DEFAULT_BAN_MS): void {
  const now = Date.now();
  const record = BAN_STORE.get(key);
  if (record && record > now) return;
  const violations = VIOLATION_STORE.get(key) || [];
  const active = violations.filter((t) => now - t < banMs);
  active.push(now);
  VIOLATION_STORE.set(key, active);
  if (active.length >= BAN_THRESHOLD) {
    BAN_STORE.set(key, now + banMs);
    VIOLATION_STORE.delete(key);
  }
}

const VIOLATION_STORE = new Map<string, number[]>();

export function isBanned(key: string): boolean {
  const until = BAN_STORE.get(key);
  if (typeof until !== 'number') return false;
  if (until > Date.now()) return true;
  BAN_STORE.delete(key);
  return false;
}

export function resetViolations(key: string): void {
  VIOLATION_STORE.delete(key);
  BAN_STORE.delete(key);
}

/** 从代理头解析真实客户端 IP，仅信任首段 X-Forwarded-For */
export function getClientIp(req: Request): string {
  const pick = (name: string): string => {
    const raw = req.headers.get(name);
    if (!raw) return '';
    return raw.split(',')[0].trim();
  };
  const candidate =
    pick('cf-connecting-ip') || pick('x-real-ip') || pick('x-forwarded-for') || '';
  const normalized = candidate.replace(/[^0-9a-fA-F:.]/g, '').slice(0, 45);
  return normalized || 'unknown';
}

/** 恒定时间字符串比较，避免口令被时序侧信道逐位猜测 */
export function timingSafeEqualText(input: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(input, 'utf8').digest();
  const b = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(a, b) && input.length === expected.length;
}

export interface TokenPayload {
  role: 'admin';
  iat: number;
  exp: number;
  jti: string;
}

function base64url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function fromBase64url(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(padded, 'base64');
}

function hmac(data: string, secret: string): string {
  return base64url(crypto.createHmac('sha256', secret).update(data, 'utf8').digest());
}

/** 签发管理员会话令牌（HMAC-SHA256，默认 8 小时） */
export function signAdminToken(secret: string, ttlMs = 8 * 60 * 60 * 1000): {
  token: string;
  expiresAt: number;
} {
  const now = Date.now();
  const payload: TokenPayload = {
    role: 'admin',
    iat: now,
    exp: now + ttlMs,
    jti: crypto.randomBytes(12).toString('hex'),
  };
  const body = base64url(JSON.stringify(payload));
  const signature = hmac(body, secret);
  return { token: `${body}.${signature}`, expiresAt: payload.exp };
}

/** 校验令牌签名与有效期 */
export function verifyAdminToken(token: string, secret: string): TokenPayload | null {
  if (typeof token !== 'string' || token.length < 20 || token.length > 4096) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, signature] = parts;
  const expected = hmac(body, secret);
  const sigBuf = fromBase64url(signature);
  const expBuf = fromBase64url(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(fromBase64url(body).toString('utf8')) as Partial<TokenPayload>;
    if (parsed.role !== 'admin') return null;
    if (typeof parsed.exp !== 'number' || parsed.exp <= Date.now()) return null;
    if (typeof parsed.iat !== 'number' || parsed.iat > Date.now() + 60_000) return null;
    return {
      role: 'admin',
      iat: parsed.iat,
      exp: parsed.exp,
      jti: typeof parsed.jti === 'string' ? parsed.jti : '',
    };
  } catch {
    return null;
  }
}

// oxlint-disable-next-line no-control-regex -- 需要主动剔除控制字符
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const ZERO_WIDTH = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/g;
const DANGEROUS_MARKUP =
  /<\/?[a-zA-Z][^>]{0,400}>|javascript\s*:|data\s*:\s*text\/html|on[a-zA-Z]{2,20}\s*=/gi;

/**
 * 文本清洗：Unicode 归一化、去控制字符与零宽字符、剥离可执行标记、限制长度。
 * 说明：前端 React 默认转义；此处额外剥离标签，防止小程序 rich-text 等场景触发存储型 XSS。
 */
export function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  let text = value.normalize('NFKC').replace(/\r\n?/g, '\n');
  text = text.replace(CONTROL_CHARS, '').replace(ZERO_WIDTH, '');
  text = text.replace(DANGEROUS_MARKUP, '');
  text = text.replace(/\n{4,}/g, '\n\n\n');
  text = text.trim();
  if (text.length > maxLen) text = text.slice(0, maxLen).trim();
  return text;
}

/** 单行文本（标题、姓名、分类等）：额外折叠内部换行 */
export function sanitizeLine(value: unknown, maxLen: number): string {
  return sanitizeText(value, maxLen).replace(/\s*\n+\s*/g, ' ');
}

/** 限制长度与类型的 id 清洗 */
export function sanitizeId(value: unknown, maxLen = 80): string {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/[^A-Za-z0-9_.:@-]/g, '').slice(0, maxLen);
}

/** 简易 HTML 转义（供非 React 渲染场景的兜底使用） */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const LOCK_TAILS = new Map<string, Promise<void>>();

/**
 * 获取命名写锁：同一 key 上的写操作严格串行，避免读-改-写竞态覆盖。
 * 返回 release 函数，必须在 finally 中调用。
 */
export async function acquireLock(key: string): Promise<() => void> {
  const previous = LOCK_TAILS.get(key) || Promise.resolve();
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const tail = previous.then(() => gate);
  LOCK_TAILS.set(
    key,
    tail.catch(() => undefined)
  );
  await previous.catch(() => undefined);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    release();
    if (LOCK_TAILS.get(key) === tail) LOCK_TAILS.delete(key);
  };
}

/**
 * 串行化同一资源的读-改-写，避免并发覆盖导致数据丢失。
 */
export async function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const release = await acquireLock(key);
  try {
    return await fn();
  } finally {
    release();
  }
}

/** 批量删除对象中的危险键，阻断原型污染写入 */
export function stripUnsafeKeys<T extends Record<string, unknown>>(input: T): T {
  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    output[key] = value;
  }
  return output as T;
}
