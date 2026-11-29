import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { getStore } from '@netlify/blobs';
import { FORUM_SEED_POSTS } from '../../src/data/forumSeed.ts';
import {
  acquireLock,
  checkRate,
  getClientIp,
  isBanned,
  registerViolation,
  resetViolations,
  sanitizeId,
  sanitizeLine,
  sanitizeText,
  signAdminToken,
  stripUnsafeKeys,
  timingSafeEqualText,
  verifyAdminToken,
  withLock,
} from './security.ts';
import type { RateRule } from './security.ts';
import type {
  CampusItem,
  ForumComment,
  ForumPost,
  LoginRecord,
  SiteAnnouncement,
  SiteUsageSummary,
} from '../../src/types/campus.ts';

const envProcess = (
  globalThis as { process?: { env?: Record<string, string | undefined> } }
).process;
const readEnv = (key: string): string => {
  const raw = envProcess?.env?.[key];
  return typeof raw === 'string' ? raw.trim() : '';
};

/** 管理员口令只从环境变量读取，代码中不再保留任何默认口令（防止源码泄露即失守） */
const ADMIN_ACCESS_CODE = readEnv('ADMIN_ACCESS_CODE');
/** 令牌签名密钥；未配置时回退为进程内随机密钥（重启后旧令牌自动失效，属安全侧降级） */
const ADMIN_TOKEN_SECRET =
  readEnv('ADMIN_TOKEN_SECRET') ||
  crypto.randomBytes(32).toString('hex') + `|${ADMIN_ACCESS_CODE ? 'configured' : 'unconfigured'}`;
/** 口令最短长度，低于该长度直接视为未启用管理员功能 */
const ADMIN_ENABLED = ADMIN_ACCESS_CODE.length >= 6;
/** 仅用于平滑迁移的兼容开关，默认关闭：置 1 后才接受明文口令调用管理接口 */
const ALLOW_LEGACY_ADMIN_CODE = readEnv('ALLOW_LEGACY_ADMIN_CODE') === '1';

if (!ADMIN_ENABLED) {
  console.warn('[security] 未配置 ADMIN_ACCESS_CODE，管理员功能已关闭（fail-closed）');
}
if (!readEnv('ADMIN_TOKEN_SECRET')) {
  console.warn('[security] 未配置 ADMIN_TOKEN_SECRET，使用进程内随机密钥，重启后需重新登录');
}

/** 允许的跨域来源白名单，留空表示只允许同源访问 */
const ALLOWED_ORIGINS = readEnv('ALLOWED_ORIGINS')
  .split(',')
  .map((v) => v.trim())
  .filter(Boolean);

const RATE_RULES: Record<string, RateRule> = {
  visit: { limit: 12, windowMs: 60_000 },
  login_record: { limit: 10, windowMs: 60_000 },
  download: { limit: 30, windowMs: 60_000 },
  create: { limit: 5, windowMs: 10 * 60_000 },
  comment: { limit: 12, windowMs: 5 * 60_000 },
  like: { limit: 40, windowMs: 60_000 },
  view: { limit: 90, windowMs: 60_000 },
  delete: { limit: 20, windowMs: 60_000 },
  create_item: { limit: 6, windowMs: 10 * 60_000 },
  delete_item: { limit: 20, windowMs: 60_000 },
  admin_summary: { limit: 30, windowMs: 60_000 },
  set_announcement: { limit: 20, windowMs: 60_000 },
  delete_login_record: { limit: 20, windowMs: 60_000 },
  snapshot_list: { limit: 20, windowMs: 60_000 },
  snapshot_create: { limit: 3, windowMs: 10 * 60_000 },
  snapshot_restore: { limit: 5, windowMs: 10 * 60_000 },
};
const DEFAULT_POST_RULE: RateRule = { limit: 60, windowMs: 60_000 };
const GLOBAL_RULE: RateRule = { limit: 240, windowMs: 60_000 };
const ADMIN_LOGIN_RULE: RateRule = { limit: 5, windowMs: 15 * 60_000 };
const MAX_TEXT_LEN = 5000;
const MAX_TITLE_LEN = 120;
const MAX_TAGS = 8;
const MAX_POSTS = 3000;
const MAX_CAMPUS_ITEMS = 2000;
const MAX_COMMENTS_PER_POST = 500;
const VALID_SECTIONS = ['study', 'competition', 'job', 'market', 'official'] as const;
const VALID_FORUM_CATEGORIES = ['学习交流', '校园生活', '组队打卡', '失物互助'] as const;
const VALID_CAMPUS = ['开元校区', '西苑校区', '全部校区'] as const;

/** 白名单式字段清洗：丢弃未声明的键，阻断参数注入与超长字段撑爆存储 */
function sanitizeMeta(raw: unknown, fields: Record<string, number>): Record<string, unknown> {
  const output: Record<string, unknown> = {};
  if (!isPlainObject(raw)) return output;
  for (const [key, maxLen] of Object.entries(fields)) {
    const value = raw[key];
    if (typeof value === 'string') {
      const cleaned = sanitizeText(value, maxLen);
      if (cleaned) output[key] = cleaned;
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      output[key] = Math.max(0, Math.min(value, 1e9));
    } else if (typeof value === 'boolean') {
      output[key] = value;
    } else if (Array.isArray(value)) {
      output[key] = value
        .filter((v): v is string => typeof v === 'string')
        .map((v) => sanitizeLine(v, 40))
        .filter(Boolean)
        .slice(0, 12);
    }
  }
  return output;
}

interface PersistedDailyBucket {
  pv: number;
  uvIds: string[];
}

interface PersistedSiteStats {
  totalVisits: number;
  uniqueVisitorIds: string[];
  dailyStats: Record<string, PersistedDailyBucket>;
  deviceCounts: Record<string, number>;
  totalDownloads: number;
  itemDownloads: Record<string, number>;
  updatedAt: string;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isValidLoggedInUserId(value: unknown): value is string {
  if (!isNonEmptyString(value)) return false;
  const normalized = value.trim().toLowerCase();
  return normalized !== 'guest' && !normalized.startsWith('guest_');
}

function isAdminAuthorized(code: unknown): boolean {
  if (!ADMIN_ENABLED || !ALLOW_LEGACY_ADMIN_CODE) return false;
  return typeof code === 'string' && timingSafeEqualText(code.trim(), ADMIN_ACCESS_CODE);
}

/** 从请求头或请求体解析管理员令牌；校验签名与有效期 */
function hasValidAdminToken(req: Request, body: Record<string, unknown> | null): boolean {
  const headerToken = req.headers.get('x-admin-token') || '';
  const token = sanitizeLine(headerToken || body?.adminToken || '', 4096);
  if (token && verifyAdminToken(token, ADMIN_TOKEN_SECRET)) return true;
  return false;
}

/** 管理员鉴权总入口：令牌优先，明文口令仅在兼容开关开启时可用 */
function isAdminRequest(req: Request, body: Record<string, unknown> | null): boolean {
  if (hasValidAdminToken(req, body)) return true;
  return isAdminAuthorized(body?.adminCode);
}

function buildCorsHeaders(req: Request): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate, private',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    Vary: 'Origin',
    'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Token',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Max-Age': '600',
  };
  const origin = req.headers.get('origin') || '';
  if (origin && (ALLOWED_ORIGINS.includes(origin) || ALLOWED_ORIGINS.includes('*'))) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

function jsonBody(payload: unknown, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(payload), { status, headers });
}

function rateLimitedResponse(
  headers: Record<string, string>,
  retryAfter: number,
  subject: string
): Response {
  registerViolation(subject);
  return new Response(
    JSON.stringify({
      success: false,
      error: '请求过于频繁，请稍后再试',
      message: '请求过于频繁，请稍后再试',
      retryAfter,
    }),
    { status: 429, headers: { ...headers, 'Retry-After': String(retryAfter) } }
  );
}

/** 对指定动作做限流：IP 维度 + 账号维度双层 */
function guardPostRate(
  headers: Record<string, string>,
  ip: string,
  action: string,
  actorId: string
): Response | null {
  const rule = RATE_RULES[action] || DEFAULT_POST_RULE;
  const ipKey = `act:${action}:ip:${ip}`;
  const ipResult = checkRate(ipKey, rule);
  if (!ipResult.ok) return rateLimitedResponse(headers, ipResult.retryAfter, ipKey);
  if (actorId) {
    const actorKey = `act:${action}:uid:${actorId}`;
    const actorResult = checkRate(actorKey, rule);
    if (!actorResult.ok) return rateLimitedResponse(headers, actorResult.retryAfter, actorKey);
  }
  return null;
}

function isUnsafeObjectKey(key: string): boolean {
  return key === '__proto__' || key === 'constructor' || key === 'prototype';
}

function getSafeCount(record: Record<string, number>, key: string): number {
  if (isUnsafeObjectKey(key) || !Object.hasOwn(record, key)) {
    return 0;
  }
  const val = record[key];
  return typeof val === 'number' && Number.isFinite(val) ? val : 0;
}

function setSafeCount(record: Record<string, number>, key: string, value: number): void {
  if (isUnsafeObjectKey(key) || !Number.isFinite(value)) return;
  Object.defineProperty(record, key, {
    value,
    writable: true,
    enumerable: true,
    configurable: true,
  });
}

function incrementSafeCount(record: Record<string, number>, key: string): void {
  if (isUnsafeObjectKey(key)) return;
  setSafeCount(record, key, getSafeCount(record, key) + 1);
}

function cloneSeedPosts(): ForumPost[] {
  return FORUM_SEED_POSTS.map((p) => ({
    ...p,
    tags: [...p.tags],
    comments: p.comments.map((c) => ({ ...c })),
  }));
}

function formatBeijingTime(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return `${get('year')}-${get('month')}-${get('day')} ${hour}:${get('minute')}`;
}

function formatBeijingDate(date: Date = new Date()): string {
  return formatBeijingTime(date).slice(0, 10);
}

function createEmptyStats(): PersistedSiteStats {
  return {
    totalVisits: 0,
    uniqueVisitorIds: [],
    dailyStats: {},
    deviceCounts: {},
    totalDownloads: 0,
    itemDownloads: {},
    updatedAt: formatBeijingTime(),
  };
}

function normalizeStats(raw: unknown): PersistedSiteStats {
  if (!isPlainObject(raw)) return createEmptyStats();
  const dailyStats: Record<string, PersistedDailyBucket> = {};
  if (isPlainObject(raw.dailyStats)) {
    for (const [dateKey, bucket] of Object.entries(raw.dailyStats)) {
      if (!isUnsafeObjectKey(dateKey) && isPlainObject(bucket)) {
        Object.defineProperty(dailyStats, dateKey, {
          value: {
            pv: typeof bucket.pv === 'number' && Number.isFinite(bucket.pv) ? bucket.pv : 0,
            uvIds: Array.isArray(bucket.uvIds)
              ? bucket.uvIds.filter((v): v is string => isNonEmptyString(v))
              : [],
          },
          writable: true,
          enumerable: true,
          configurable: true,
        });
      }
    }
  }
  const deviceCounts: Record<string, number> = {};
  if (isPlainObject(raw.deviceCounts)) {
    for (const [k, v] of Object.entries(raw.deviceCounts)) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        setSafeCount(deviceCounts, k, v);
      }
    }
  }
  const itemDownloads: Record<string, number> = {};
  if (isPlainObject(raw.itemDownloads)) {
    for (const [k, v] of Object.entries(raw.itemDownloads)) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        setSafeCount(itemDownloads, k, v);
      }
    }
  }
  return {
    totalVisits:
      typeof raw.totalVisits === 'number' && Number.isFinite(raw.totalVisits)
        ? raw.totalVisits
        : 0,
    uniqueVisitorIds: Array.isArray(raw.uniqueVisitorIds)
      ? raw.uniqueVisitorIds.filter((v): v is string => isNonEmptyString(v))
      : [],
    dailyStats,
    deviceCounts,
    totalDownloads:
      typeof raw.totalDownloads === 'number' && Number.isFinite(raw.totalDownloads)
        ? raw.totalDownloads
        : 0,
    itemDownloads,
    updatedAt: isNonEmptyString(raw.updatedAt) ? raw.updatedAt : formatBeijingTime(),
  };
}

function normalizeAnnouncement(raw: unknown): SiteAnnouncement | null {
  if (!isPlainObject(raw)) return null;
  if (!isNonEmptyString(raw.content)) return null;
  return {
    id: isNonEmptyString(raw.id) ? raw.id : 'site-announcement',
    title: isNonEmptyString(raw.title) ? raw.title.trim() : '站主公告',
    content: raw.content.trim(),
    isActive: Boolean(raw.isActive),
    publishedAt: isNonEmptyString(raw.publishedAt) ? raw.publishedAt : formatBeijingTime(),
    updatedAt: isNonEmptyString(raw.updatedAt) ? raw.updatedAt : formatBeijingTime(),
    authorName: isNonEmptyString(raw.authorName) ? raw.authorName.trim() : '站主',
  };
}

// 内存与本地磁盘 JSON 持久化缓存（支持阿里云服务器永久保存）
let inMemoryPosts: ForumPost[] = cloneSeedPosts();
let inMemoryCampusItems: CampusItem[] = [];
let inMemoryAnnouncement: SiteAnnouncement | null = null;
let inMemoryStats: PersistedSiteStats = createEmptyStats();
let inMemoryLoginRecords: LoginRecord[] = [];
let blobsDisabled = false;

interface LocalDbSnapshot {
  posts: ForumPost[];
  campusItems: CampusItem[];
  announcement: SiteAnnouncement | null;
  stats: PersistedSiteStats;
  loginRecords: LoginRecord[];
}

function getLocalDbPath(): string {
  const cwd = envProcess && typeof (envProcess as { cwd?: () => string }).cwd === 'function'
    ? (envProcess as { cwd: () => string }).cwd()
    : '.';
  return path.join(cwd, 'data', 'campus_hub_db.json');
}

function loadLocalDb(): void {
  try {
    const dbPath = getLocalDbPath();
    if (!fs.existsSync(dbPath)) return;
    const raw = JSON.parse(fs.readFileSync(dbPath, 'utf8')) as Partial<LocalDbSnapshot>;
    if (Array.isArray(raw.posts)) inMemoryPosts = raw.posts;
    if (Array.isArray(raw.campusItems)) inMemoryCampusItems = raw.campusItems;
    if (raw.announcement !== undefined) inMemoryAnnouncement = normalizeAnnouncement(raw.announcement);
    if (raw.stats) inMemoryStats = normalizeStats(raw.stats);
    if (Array.isArray(raw.loginRecords)) inMemoryLoginRecords = raw.loginRecords;
  } catch (err) {
    console.warn('读取本地持久化数据失败:', err);
  }
}

function persistLocalDb(): void {
  try {
    const dbPath = getLocalDbPath();
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    // 覆盖写入前先留一份历史快照，保证任何一次写坏都能回到上一版
    maybeAutoSnapshot();
    const payload: LocalDbSnapshot = {
      posts: inMemoryPosts,
      campusItems: inMemoryCampusItems,
      announcement: inMemoryAnnouncement,
      stats: inMemoryStats,
      loginRecords: inMemoryLoginRecords,
    };
    const tmpPath = `${dbPath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(tmpPath, dbPath);
  } catch (err) {
    // Netlify 只读文件系统环境忽略写盘错误
    if (!blobsDisabled) console.warn('本地磁盘写入跳过:', err);
  }
}

loadLocalDb();

// ==================== 数据快照与回档（站点数据版本管理） ====================

interface SnapshotMeta {
  id: string;
  createdAt: string;
  reason: string;
  sizeBytes: number;
  posts: number;
  items: number;
  downloads: number;
}

const SNAPSHOT_KEEP = 240;
const SNAPSHOT_AUTO_INTERVAL_MS = 5 * 60 * 1000;

function getSnapshotDir(): string {
  return path.join(path.dirname(getLocalDbPath()), 'snapshots');
}

function ensureSnapshotDir(): string {
  const dir = getSnapshotDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function makeSnapshotId(): string {
  // 2026-11-29 12:55:07 -> db-20261129-125507
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const get = (type: string) => (parts.find((part) => part.type === type)?.value || '00').padStart(2, '0');
  return `db-${get('year')}${get('month')}${get('day')}-${get('hour')}${get('minute')}${get('second')}`;
}

function snapshotDisplayTime(id: string): string {
  const matched = /^db-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})/.exec(id);
  if (!matched) return formatBeijingTime();
  return `${matched[1]}-${matched[2]}-${matched[3]} ${matched[4]}:${matched[5]}:${matched[6]}`;
}

function readSnapshotMetas(): SnapshotMeta[] {  try {
    const dir = getSnapshotDir();
    if (!fs.existsSync(dir)) return [];
    return fs
      .readdirSync(dir)
      .filter((file) => file.endsWith('.meta.json'))
      .map((file) => {
        try {
          return JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as SnapshotMeta;
        } catch {
          return null;
        }
      })
      .filter((meta): meta is SnapshotMeta => Boolean(meta && meta.id))
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
  } catch (err) {
    console.warn('读取快照列表失败:', err);
    return [];
  }
}

function pruneSnapshots(): void {
  try {
    const metas = readSnapshotMetas();
    if (metas.length <= SNAPSHOT_KEEP) return;
    const dir = getSnapshotDir();
    for (const meta of metas.slice(SNAPSHOT_KEEP)) {
      for (const name of [`${meta.id}.json`, `${meta.id}.meta.json`]) {
        try {
          fs.unlinkSync(path.join(dir, name));
        } catch {
          /* 已被清理 */
        }
      }
    }
  } catch (err) {
    console.warn('清理历史快照失败:', err);
  }
}

function createSnapshot(reason = 'manual'): SnapshotMeta | null {
  try {
    const dbPath = getLocalDbPath();
    if (!fs.existsSync(dbPath)) return null;
    const raw = fs.readFileSync(dbPath, 'utf8');
    const data = JSON.parse(raw) as LocalDbSnapshot;
    const dir = ensureSnapshotDir();
    let id = makeSnapshotId();
    let suffix = 1;
    while (fs.existsSync(path.join(dir, `${id}.json`))) {
      id = `${makeSnapshotId()}-${suffix}`;
      suffix += 1;
    }
    const createdAt = snapshotDisplayTime(id);
    const payload = { ...data, __snapshot: { id, createdAt, reason } };
    fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify(payload, null, 2), 'utf8');
    const meta: SnapshotMeta = {
      id,
      createdAt,
      reason,
      sizeBytes: typeof Buffer !== 'undefined' ? Buffer.byteLength(raw, 'utf8') : raw.length,
      posts: Array.isArray(data.posts) ? data.posts.length : 0,
      items: Array.isArray(data.campusItems) ? data.campusItems.length : 0,
      downloads:
        data.stats && typeof data.stats.totalDownloads === 'number' ? data.stats.totalDownloads : 0,
    };
    fs.writeFileSync(path.join(dir, `${id}.meta.json`), JSON.stringify(meta, null, 2), 'utf8');
    pruneSnapshots();
    return meta;
  } catch (err) {
    console.warn('创建数据快照失败:', err);
    return null;
  }
}

function maybeAutoSnapshot(): void {
  try {
    const newest = readSnapshotMetas().find((meta) => meta.reason === 'auto');
    if (!newest) {
      createSnapshot('auto');
      return;
    }
    const last = new Date(`${newest.createdAt.replace(' ', 'T')}+08:00`).getTime();
    if (!Number.isFinite(last) || Date.now() - last > SNAPSHOT_AUTO_INTERVAL_MS) {
      createSnapshot('auto');
    }
  } catch (err) {
    console.warn('自动快照跳过:', err);
  }
}

function readSnapshotFile(id: string): (LocalDbSnapshot & { __snapshot?: unknown }) | null {
  try {
    if (!/^[A-Za-z0-9_-]{4,80}$/.test(id)) return null;
    const file = path.join(getSnapshotDir(), `${id}.json`);
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, 'utf8')) as LocalDbSnapshot & { __snapshot?: unknown };
  } catch (err) {
    console.warn('读取快照失败:', err);
    return null;
  }
}

async function restoreSnapshot(id: string): Promise<SnapshotMeta | null> {
  const snapshot = readSnapshotFile(id);
  if (!snapshot) return null;
  // 回档前把“当前状态”也存一份，回错了还能再回退
  createSnapshot('pre-restore');
  if (Array.isArray(snapshot.posts)) inMemoryPosts = snapshot.posts;
  if (Array.isArray(snapshot.campusItems)) inMemoryCampusItems = snapshot.campusItems;
  if (snapshot.announcement !== undefined) {
    inMemoryAnnouncement = normalizeAnnouncement(snapshot.announcement);
  }
  if (snapshot.stats) inMemoryStats = normalizeStats(snapshot.stats);
  if (Array.isArray(snapshot.loginRecords)) inMemoryLoginRecords = snapshot.loginRecords;

  persistLocalDb();
  if (!blobsDisabled) {
    await Promise.all([
      saveLivePosts(inMemoryPosts),
      saveCampusItems(inMemoryCampusItems),
      saveSiteAnnouncement(inMemoryAnnouncement),
      saveSiteStats(inMemoryStats),
      saveLoginRecords(inMemoryLoginRecords),
    ]).catch(() => {
      blobsDisabled = true;
    });
  }
  return {
    id,
    createdAt: formatBeijingTime(),
    reason: 'restored',
    sizeBytes: 0,
    posts: inMemoryPosts.length,
    items: inMemoryCampusItems.length,
    downloads: inMemoryStats.totalDownloads,
  };
}

async function getCampusItems(): Promise<{ items: CampusItem[]; source: 'blobs' | 'memory' }> {
  if (blobsDisabled) return { items: inMemoryCampusItems, source: 'memory' };
  try {
    const store = getStore({ name: 'haust_forum_store', consistency: 'strong' });
    const saved = await store.get('campus_items', { type: 'json' });
    if (Array.isArray(saved)) {
      inMemoryCampusItems = saved as CampusItem[];
      return { items: inMemoryCampusItems, source: 'blobs' };
    }
    return { items: inMemoryCampusItems, source: 'blobs' };
  } catch {
    blobsDisabled = true;
    return { items: inMemoryCampusItems, source: 'memory' };
  }
}

async function saveCampusItems(items: CampusItem[]): Promise<'blobs' | 'memory'> {
  inMemoryCampusItems = items;
  persistLocalDb();
  if (blobsDisabled) return 'memory';
  try {
    const store = getStore({ name: 'haust_forum_store', consistency: 'strong' });
    await store.setJSON('campus_items', items);
    return 'blobs';
  } catch {
    blobsDisabled = true;
    return 'memory';
  }
}

const SEED_VERSION = 'v4_empty_init';

async function getLivePosts(): Promise<{ posts: ForumPost[]; source: 'blobs' | 'memory' }> {
  if (blobsDisabled) return { posts: inMemoryPosts, source: 'memory' };
  try {
    const store = getStore({ name: 'haust_forum_store', consistency: 'strong' });
    const saved = await store.get('posts', { type: 'json' });
    if (Array.isArray(saved)) {
      const seedVersion = await store.get('seed_version', { type: 'text' });
      if (seedVersion !== SEED_VERSION) {
        const seedById = new Map(cloneSeedPosts().map((p) => [p.id, p]));
        const migrated = (saved as ForumPost[]).map((existing) => {
          const seedPost = seedById.get(existing.id);
          if (!seedPost) {
            return existing;
          }
          const existingComments = Array.isArray(existing.comments) ? existing.comments : [];
          const seedCommentIds = new Set(seedPost.comments.map((c) => c.id));
          const extraComments = existingComments
            .filter((c) => !seedCommentIds.has(c.id))
            .map((c) => ({ ...c, likes: typeof c.likes === 'number' ? c.likes : 0 }));
          return {
            ...seedPost,
            views: Math.max(seedPost.views, existing.views || 0),
            likes: Math.max(seedPost.likes, existing.likes || 0),
            comments: [...seedPost.comments, ...extraComments],
          };
        });
        await store.setJSON('posts', migrated);
        await store.set('seed_version', SEED_VERSION);
        inMemoryPosts = migrated;
        return { posts: migrated, source: 'blobs' };
      }
      return { posts: saved as ForumPost[], source: 'blobs' };
    }
    // 仅当 Blob 为 null / undefined（首次初始化）时写入种子帖
    const seed = cloneSeedPosts();
    await store.setJSON('posts', seed);
    await store.set('seed_version', SEED_VERSION);
    return { posts: seed, source: 'blobs' };
  } catch {
    blobsDisabled = true;
    return { posts: inMemoryPosts, source: 'memory' };
  }
}

async function saveLivePosts(posts: ForumPost[]): Promise<'blobs' | 'memory'> {
  inMemoryPosts = posts;
  persistLocalDb();
  if (blobsDisabled) return 'memory';
  try {
    const store = getStore({ name: 'haust_forum_store', consistency: 'strong' });
    await store.setJSON('posts', posts);
    return 'blobs';
  } catch {
    blobsDisabled = true;
    return 'memory';
  }
}

async function getSiteAnnouncement(): Promise<{
  announcement: SiteAnnouncement | null;
  source: 'blobs' | 'memory';
}> {
  if (blobsDisabled) return { announcement: inMemoryAnnouncement, source: 'memory' };
  try {
    const store = getStore({ name: 'haust_forum_store', consistency: 'strong' });
    const saved = await store.get('site_announcement', { type: 'json' });
    const normalized = normalizeAnnouncement(saved);
    inMemoryAnnouncement = normalized;
    return { announcement: normalized, source: 'blobs' };
  } catch {
    blobsDisabled = true;
    return { announcement: inMemoryAnnouncement, source: 'memory' };
  }
}

async function saveSiteAnnouncement(
  announcement: SiteAnnouncement | null
): Promise<'blobs' | 'memory'> {
  inMemoryAnnouncement = announcement;
  persistLocalDb();
  if (blobsDisabled) return 'memory';
  try {
    const store = getStore({ name: 'haust_forum_store', consistency: 'strong' });
    if (announcement === null) {
      await store.setJSON('site_announcement', { isActive: false, content: '' });
    } else {
      await store.setJSON('site_announcement', announcement);
    }
    return 'blobs';
  } catch {
    blobsDisabled = true;
    return 'memory';
  }
}

async function getSiteStats(): Promise<{
  stats: PersistedSiteStats;
  source: 'blobs' | 'memory';
}> {
  if (blobsDisabled) return { stats: inMemoryStats, source: 'memory' };
  try {
    const store = getStore({ name: 'haust_forum_store', consistency: 'strong' });
    const saved = await store.get('site_stats', { type: 'json' });
    if (saved) {
      const normalized = normalizeStats(saved);
      inMemoryStats = normalized;
      return { stats: normalized, source: 'blobs' };
    }
    return { stats: inMemoryStats, source: 'blobs' };
  } catch {
    blobsDisabled = true;
    return { stats: inMemoryStats, source: 'memory' };
  }
}

async function saveSiteStats(stats: PersistedSiteStats): Promise<'blobs' | 'memory'> {
  inMemoryStats = stats;
  persistLocalDb();
  if (blobsDisabled) return 'memory';
  try {
    const store = getStore({ name: 'haust_forum_store', consistency: 'strong' });
    await store.setJSON('site_stats', stats);
    return 'blobs';
  } catch {
    blobsDisabled = true;
    return 'memory';
  }
}

async function getLoginRecords(): Promise<{
  records: LoginRecord[];
  source: 'blobs' | 'memory';
}> {
  if (blobsDisabled) return { records: inMemoryLoginRecords, source: 'memory' };
  try {
    const store = getStore({ name: 'haust_forum_store', consistency: 'strong' });
    const saved = await store.get('login_records', { type: 'json' });
    if (Array.isArray(saved)) {
      inMemoryLoginRecords = saved as LoginRecord[];
      return { records: inMemoryLoginRecords, source: 'blobs' };
    }
    return { records: inMemoryLoginRecords, source: 'blobs' };
  } catch {
    blobsDisabled = true;
    return { records: inMemoryLoginRecords, source: 'memory' };
  }
}

async function saveLoginRecords(records: LoginRecord[]): Promise<'blobs' | 'memory'> {
  inMemoryLoginRecords = records;
  persistLocalDb();
  if (blobsDisabled) return 'memory';
  try {
    const store = getStore({ name: 'haust_forum_store', consistency: 'strong' });
    await store.setJSON('login_records', records);
    return 'blobs';
  } catch {
    blobsDisabled = true;
    return 'memory';
  }
}

function buildUsageSummary(
  stats: PersistedSiteStats,
  loginRecords: LoginRecord[],
  posts: ForumPost[],
  source: 'blobs' | 'memory'
): SiteUsageSummary {
  const todayDate = formatBeijingDate();
  const todayBucket = Object.hasOwn(stats.dailyStats, todayDate)
    ? stats.dailyStats[todayDate]
    : undefined;
  const studentRecords = loginRecords.filter((r) => r.role !== 'admin');

  const collegeMap = new Map<string, number>();
  for (const rec of studentRecords) {
    collegeMap.set(rec.college, (collegeMap.get(rec.college) || 0) + 1);
  }
  const collegeBreakdown = Array.from(collegeMap.entries())
    .map(([college, count]) => ({ college, count }))
    .sort((a, b) => b.count - a.count);

  const deviceBreakdown = Object.entries(stats.deviceCounts)
    .filter(
      ([label, count]) =>
        !isUnsafeObjectKey(label) && typeof count === 'number' && Number.isFinite(count)
    )
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count);

  const dailyHistory = Object.entries(stats.dailyStats)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-7)
    .map(([date, bucket]) => ({
      date,
      uv: bucket.uvIds.length,
      pv: bucket.pv,
    }));

  const totalForumComments = posts.reduce(
    (sum, p) => sum + (Array.isArray(p.comments) ? p.comments.length : 0),
    0
  );

  return {
    totalUniqueVisitors: stats.uniqueVisitorIds.length,
    totalPageViews: stats.totalVisits,
    todayUniqueVisitors: todayBucket ? todayBucket.uvIds.length : 0,
    todayPageViews: todayBucket ? todayBucket.pv : 0,
    todayDate,
    registeredUsersCount: studentRecords.length,
    totalDownloads: stats.totalDownloads,
    totalForumPosts: posts.length,
    totalForumComments,
    collegeCount: collegeMap.size,
    deviceBreakdown,
    collegeBreakdown,
    dailyHistory,
    source,
    updatedAt: stats.updatedAt,
  };
}

export default async (req: Request) => {
  const responseHeaders = buildCorsHeaders(req);
  const clientIp = getClientIp(req);

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: responseHeaders });
  }

  // 已封禁来源直接拒绝，避免继续消耗 CPU 与存储
  if (isBanned(`ip:${clientIp}`)) {
    return jsonBody({ success: false, error: '访问已被临时限制' }, 403, responseHeaders);
  }

  // 全局请求频率上限（防洪水攻击）
  const globalRate = checkRate(`global:${clientIp}`, GLOBAL_RULE);
  if (!globalRate.ok) {
    return rateLimitedResponse(responseHeaders, globalRate.retryAfter, `global:${clientIp}`);
  }

  try {
    if (req.method === 'GET') {
      const readRate = checkRate(`get:${clientIp}`, { limit: 120, windowMs: 60_000 });
      if (!readRate.ok) {
        return rateLimitedResponse(responseHeaders, readRate.retryAfter, `get:${clientIp}`);
      }
      const [{ posts, source }, { announcement }, { stats }, { items: campusItems }] = await Promise.all([
        getLivePosts(),
        getSiteAnnouncement(),
        getSiteStats(),
        getCampusItems(),
      ]);
      const publicAnnouncement =
        announcement && announcement.isActive && announcement.content.trim().length > 0
          ? announcement
          : null;
      return new Response(
        JSON.stringify({
          success: true,
          count: posts.length,
          data: posts,
          posts,
          campusItems,
          announcement: publicAnnouncement,
          publicStats: {
            totalDownloads: stats.totalDownloads,
            itemDownloads: stats.itemDownloads,
          },
          source,
        }),
        { status: 200, headers: responseHeaders }
      );
    }

    if (req.method === 'DELETE') {
      const url = new URL(req.url);
      const rawDeleteBody = await req.json().catch(() => null);
      const deleteBody = isPlainObject(rawDeleteBody) ? stripUnsafeKeys(rawDeleteBody) : null;
      const postId = sanitizeId(url.searchParams.get('postId') || (deleteBody?.postId as string) || '');
      const authorId = sanitizeId(url.searchParams.get('authorId') || (deleteBody?.authorId as string) || '');
      if (!postId) {
        return jsonBody(
          { success: false, error: '缺少 postId 参数', message: '缺少 postId 参数' },
          400,
          responseHeaders
        );
      }
      const deleteGuard = guardPostRate(responseHeaders, clientIp, 'delete', authorId);
      if (deleteGuard) return deleteGuard;

      const isAdmin = isAdminRequest(req, deleteBody);
      const outcome = await withLock('campus-write', async () => {
        const { posts } = await getLivePosts();
        const targetPost = posts.find((p) => p.id === postId);
        const isOwner =
          isValidLoggedInUserId(authorId) && Boolean(targetPost && targetPost.authorId === authorId);
        if (!isAdmin && !isOwner) {
          return { forbidden: true as const, posts };
        }
        const filtered = posts.filter((p) => p.id !== postId);
        const source = await saveLivePosts(filtered);
        return { forbidden: false as const, posts: filtered, source };
      });
      if (outcome.forbidden) {
        registerViolation(`ip:${clientIp}`);
        return jsonBody(
          { success: false, error: '无权删除该帖子', message: '无权删除该帖子' },
          403,
          responseHeaders
        );
      }
      return jsonBody(
        {
          success: true,
          count: outcome.posts.length,
          posts: outcome.posts,
          source: 'source' in outcome ? outcome.source : undefined,
        },
        200,
        responseHeaders
      );
    }

    if (req.method === 'POST') {
      let rawBody: unknown;
      try {
        rawBody = await req.json();
      } catch {
        return new Response(
          JSON.stringify({ success: false, error: '请求体 JSON 格式错误' }),
          { status: 400, headers: responseHeaders }
        );
      }
      if (!isPlainObject(rawBody)) {
        return new Response(
          JSON.stringify({ success: false, error: '请求体 JSON 格式错误' }),
          { status: 400, headers: responseHeaders }
        );
      }

      const body = stripUnsafeKeys(rawBody);
      const action = typeof body.action === 'string' ? body.action.trim() : '';

      const rawActorId =
        (isPlainObject(body.post) && body.post.authorId) ||
        (isPlainObject(body.comment) && body.comment.authorId) ||
        (isPlainObject(body.item) && body.item.authorId) ||
        body.authorId ||
        body.userId;
      const actorId = sanitizeId(rawActorId, 80);

      const postRate = guardPostRate(responseHeaders, clientIp, action, actorId);
      if (postRate) return postRate;

      // 管理员登录：口令换签名令牌，口令不在前端常驻
      if (action === 'admin_login') {
        if (!ADMIN_ENABLED) {
          return jsonBody(
            { success: false, error: '管理员功能未启用', message: '管理员功能未启用' },
            503,
            responseHeaders
          );
        }
        const loginKey = `adminlogin:${clientIp}`;
        const loginRate = checkRate(loginKey, ADMIN_LOGIN_RULE);
        if (!loginRate.ok) {
          return rateLimitedResponse(responseHeaders, loginRate.retryAfter, `ip:${clientIp}`);
        }
        const inputCode = sanitizeLine(body.code, 128);
        if (!timingSafeEqualText(inputCode, ADMIN_ACCESS_CODE)) {
          registerViolation(loginKey);
          registerViolation(`ip:${clientIp}`);
          return jsonBody(
            { success: false, error: '管理员口令错误', message: '管理员口令错误' },
            401,
            responseHeaders
          );
        }
        resetViolations(loginKey);
        const { token, expiresAt } = signAdminToken(ADMIN_TOKEN_SECRET);
        return jsonBody({ success: true, token, expiresAt }, 200, responseHeaders);
      }

      // 写操作串行化：消除并发读-改-写覆盖
      const release = await acquireLock('campus-write');
      try {

      if (action === 'visit') {
        const visitorId = sanitizeId(body.visitorId, 64);
        if (!visitorId) {
          return new Response(
            JSON.stringify({ success: false, error: '缺少 visitorId 参数' }),
            { status: 400, headers: responseHeaders }
          );
        }
        const device = sanitizeLine(body.device, 30) || 'Web 浏览器';
        const today = formatBeijingDate();
        const { stats } = await getSiteStats();

        stats.totalVisits += 1;
        const isNewVisitor = !stats.uniqueVisitorIds.includes(visitorId);
        if (isNewVisitor && stats.uniqueVisitorIds.length < 200000) {
          stats.uniqueVisitorIds.push(visitorId);
          incrementSafeCount(stats.deviceCounts, device);
        } else if (Object.keys(stats.deviceCounts).length === 0) {
          setSafeCount(stats.deviceCounts, device, 1);
        }

        const bucket = Object.hasOwn(stats.dailyStats, today)
          ? stats.dailyStats[today]
          : { pv: 0, uvIds: [] };
        bucket.pv += 1;
        if (!bucket.uvIds.includes(visitorId)) {
          bucket.uvIds.push(visitorId);
        }
        stats.dailyStats[today] = bucket;

        // 保留最近 60 天按日数据避免体积膨胀
        const dateKeys = Object.keys(stats.dailyStats).sort();
        if (dateKeys.length > 60) {
          for (const oldKey of dateKeys.slice(0, dateKeys.length - 60)) {
            delete stats.dailyStats[oldKey];
          }
        }
        stats.updatedAt = formatBeijingTime();
        const source = await saveSiteStats(stats);
        return new Response(
          JSON.stringify({
            success: true,
            todayDate: today,
            totalUniqueVisitors: stats.uniqueVisitorIds.length,
            totalPageViews: stats.totalVisits,
            source,
          }),
          { status: 200, headers: responseHeaders }
        );
      }

      if (action === 'login_record') {
        const userId = isValidLoggedInUserId(body.userId) ? body.userId.trim() : '';
        if (!userId || !isNonEmptyString(body.name) || !isNonEmptyString(body.college)) {
          return new Response(
            JSON.stringify({ success: false, error: '登录档案参数不完整' }),
            { status: 400, headers: responseHeaders }
          );
        }
        const name = sanitizeLine(body.name, 40);
        const college = sanitizeLine(body.college, 60);
        if (!name || !college) {
          return jsonBody({ success: false, error: '登录档案参数不完整' }, 400, responseHeaders);
        }
        const role = body.role === 'admin' ? 'admin' : 'student';
        if (role === 'admin' && !isAdminRequest(req, body)) {
          return new Response(
            JSON.stringify({ success: false, error: '管理员口令错误，无权同步管理员登录记录' }),
            { status: 403, headers: responseHeaders }
          );
        }
        const device = sanitizeLine(body.device, 30) || 'Web 浏览器';
        const avatarText = sanitizeLine(body.avatarText, 4) || name.slice(0, 1) || '同';

        const { records } = await getLoginRecords();
        const record: LoginRecord = {
          id: `rec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          userId,
          name,
          college,
          role,
          loginTime: formatBeijingTime(),
          device,
          avatarText,
        };
        const filtered = records.filter(
          (r) =>
            !(
              (r.userId && r.userId === userId) ||
              (r.name === name && r.college === college && r.role === role)
            )
        );
        const updated = [record, ...filtered].slice(0, 5000);
        const source = await saveLoginRecords(updated);
        return new Response(
          JSON.stringify({ success: true, record, totalRecords: updated.length, source }),
          { status: 200, headers: responseHeaders }
        );
      }

      if (action === 'download') {
        if (!isValidLoggedInUserId(body.userId)) {
          return new Response(
            JSON.stringify({
              success: false,
              error: '请先登录后再下载学习资料',
              message: '请先登录后再下载学习资料',
            }),
            { status: 401, headers: responseHeaders }
          );
        }
        if (!isNonEmptyString(body.itemId)) {
          return new Response(
            JSON.stringify({ success: false, error: '缺少 itemId 参数' }),
            { status: 400, headers: responseHeaders }
          );
        }
        const itemId = body.itemId.trim();
        const { stats } = await getSiteStats();
        stats.totalDownloads += 1;
        incrementSafeCount(stats.itemDownloads, itemId);
        stats.updatedAt = formatBeijingTime();
        const source = await saveSiteStats(stats);
        return new Response(
          JSON.stringify({
            success: true,
            totalDownloads: stats.totalDownloads,
            itemDownloads: stats.itemDownloads,
            source,
          }),
          { status: 200, headers: responseHeaders }
        );
      }

      if (action === 'admin_summary') {
        if (!isAdminRequest(req, body)) {
          return new Response(
            JSON.stringify({ success: false, error: '管理员口令错误，无权查看网站汇总数据' }),
            { status: 403, headers: responseHeaders }
          );
        }
        const [{ stats, source }, { records }, { posts }, { announcement }] = await Promise.all([
          getSiteStats(),
          getLoginRecords(),
          getLivePosts(),
          getSiteAnnouncement(),
        ]);
        const summary = buildUsageSummary(stats, records, posts, source);
        const activeAnnouncement =
          announcement && announcement.isActive && announcement.content.trim().length > 0
            ? announcement
            : null;
        return new Response(
          JSON.stringify({
            success: true,
            summary,
            loginRecords: records,
            announcement: activeAnnouncement,
            source,
          }),
          { status: 200, headers: responseHeaders }
        );
      }

      if (action === 'set_announcement') {
        if (!isAdminRequest(req, body)) {
          return new Response(
            JSON.stringify({ success: false, error: '管理员口令错误，无权管理站主公告' }),
            { status: 403, headers: responseHeaders }
          );
        }
        const input = body.announcement;
        const now = formatBeijingTime();
        if (input === null || input === undefined) {
          const source = await saveSiteAnnouncement(null);
          return new Response(
            JSON.stringify({ success: true, announcement: null, source }),
            { status: 200, headers: responseHeaders }
          );
        }
        if (!isPlainObject(input)) {
          return new Response(
            JSON.stringify({ success: false, error: '公告参数格式错误' }),
            { status: 400, headers: responseHeaders }
          );
        }
        const isActive = Boolean(input.isActive);
        const content = isNonEmptyString(input.content) ? input.content.trim() : '';
        if (!isActive || !content) {
          const source = await saveSiteAnnouncement(null);
          return new Response(
            JSON.stringify({ success: true, announcement: null, source }),
            { status: 200, headers: responseHeaders }
          );
        }
        const { announcement: existing } = await getSiteAnnouncement();
        const nextAnnouncement: SiteAnnouncement = {
          id: existing?.id || `ann-${Date.now()}`,
          title: isNonEmptyString(input.title) ? input.title.trim() : '站主公告',
          content,
          isActive: true,
          publishedAt: existing?.isActive ? existing.publishedAt : now,
          updatedAt: now,
          authorName: isNonEmptyString(input.authorName) ? input.authorName.trim() : '站主',
        };
        const source = await saveSiteAnnouncement(nextAnnouncement);
        return new Response(
          JSON.stringify({ success: true, announcement: nextAnnouncement, source }),
          { status: 200, headers: responseHeaders }
        );
      }

      if (action === 'delete_login_record') {
        if (!isAdminRequest(req, body)) {
          return new Response(
            JSON.stringify({ success: false, error: '管理员口令错误，无权删除登录记录' }),
            { status: 403, headers: responseHeaders }
          );
        }
        if (!isNonEmptyString(body.id)) {
          return new Response(
            JSON.stringify({ success: false, error: '缺少记录 id 参数' }),
            { status: 400, headers: responseHeaders }
          );
        }
        const targetId = body.id.trim();
        const { records } = await getLoginRecords();
        const updated = records.filter((r) => r.id !== targetId);
        const source = await saveLoginRecords(updated);
        return new Response(
          JSON.stringify({ success: true, loginRecords: updated, source }),
          { status: 200, headers: responseHeaders }
        );
      }

      if (action === 'snapshot_list') {
        if (!isAdminRequest(req, body)) {
          return new Response(
            JSON.stringify({ success: false, error: '管理员口令错误，无权查看数据快照' }),
            { status: 403, headers: responseHeaders }
          );
        }
        const metas = readSnapshotMetas();
        return new Response(
          JSON.stringify({
            success: true,
            snapshots: metas.slice(0, 60),
            total: metas.length,
            keep: SNAPSHOT_KEEP,
            autoIntervalMinutes: Math.round(SNAPSHOT_AUTO_INTERVAL_MS / 60000),
            storage: fs.existsSync(getLocalDbPath()) ? 'disk' : 'none',
          }),
          { status: 200, headers: responseHeaders }
        );
      }

      if (action === 'snapshot_create') {
        if (!isAdminRequest(req, body)) {
          return new Response(
            JSON.stringify({ success: false, error: '管理员口令错误，无权创建数据快照' }),
            { status: 403, headers: responseHeaders }
          );
        }
        if (!fs.existsSync(getLocalDbPath())) {
          persistLocalDb();
        }
        const meta = createSnapshot('manual');
        if (!meta) {
          return new Response(
            JSON.stringify({ success: false, error: '当前没有可快照的数据文件' }),
            { status: 400, headers: responseHeaders }
          );
        }
        return new Response(JSON.stringify({ success: true, snapshot: meta }), {
          status: 200,
          headers: responseHeaders,
        });
      }

      if (action === 'snapshot_restore') {
        if (!isAdminRequest(req, body)) {
          return new Response(
            JSON.stringify({ success: false, error: '管理员口令错误，无权回档数据' }),
            { status: 403, headers: responseHeaders }
          );
        }
        const snapshotId = isNonEmptyString(body.snapshotId) ? body.snapshotId.trim() : '';
        if (!snapshotId) {
          return new Response(
            JSON.stringify({ success: false, error: '缺少 snapshotId 参数' }),
            { status: 400, headers: responseHeaders }
          );
        }
        const restored = await restoreSnapshot(snapshotId);
        if (!restored) {
          return new Response(
            JSON.stringify({ success: false, error: '快照不存在或已损坏' }),
            { status: 404, headers: responseHeaders }
          );
        }
        return new Response(
          JSON.stringify({
            success: true,
            snapshot: restored,
            posts: inMemoryPosts.length,
            campusItems: inMemoryCampusItems.length,
          }),
          { status: 200, headers: responseHeaders }
        );
      }

      const { posts } = await getLivePosts();

      if (action === 'create') {
        const postInput = body.post;
        if (!isPlainObject(postInput)) {
          return new Response(
            JSON.stringify({ success: false, error: '帖子参数格式错误', message: '帖子参数格式错误' }),
            { status: 400, headers: responseHeaders }
          );
        }
        if (!isValidLoggedInUserId(postInput.authorId)) {
          return new Response(
            JSON.stringify({
              success: false,
              error: '请先登录后再发布帖子',
              message: '请先登录后再发布帖子',
            }),
            { status: 401, headers: responseHeaders }
          );
        }
        if (!isNonEmptyString(postInput.title) || !isNonEmptyString(postInput.content)) {
          return new Response(
            JSON.stringify({ success: false, error: '标题与正文不能为空', message: '标题与正文不能为空' }),
            { status: 400, headers: responseHeaders }
          );
        }
        if (postInput.category !== undefined && !isNonEmptyString(postInput.category)) {
          return new Response(
            JSON.stringify({ success: false, error: '帖子分类格式错误', message: '帖子分类格式错误' }),
            { status: 400, headers: responseHeaders }
          );
        }
        if (postInput.campus !== undefined && !isNonEmptyString(postInput.campus)) {
          return new Response(
            JSON.stringify({ success: false, error: '校区参数格式错误', message: '校区参数格式错误' }),
            { status: 400, headers: responseHeaders }
          );
        }
        for (const field of ['authorId', 'authorName', 'college', 'avatarText'] as const) {
          if (postInput[field] !== undefined && typeof postInput[field] !== 'string') {
            return new Response(
              JSON.stringify({ success: false, error: '发帖人信息格式错误', message: '发帖人信息格式错误' }),
              { status: 400, headers: responseHeaders }
            );
          }
        }
        if (postInput.isAnonymous !== undefined && typeof postInput.isAnonymous !== 'boolean') {
          return new Response(
            JSON.stringify({ success: false, error: '匿名标志格式错误', message: '匿名标志格式错误' }),
            { status: 400, headers: responseHeaders }
          );
        }
        if (postInput.tags !== undefined && !Array.isArray(postInput.tags)) {
          return new Response(
            JSON.stringify({ success: false, error: '标签格式错误', message: '标签格式错误' }),
            { status: 400, headers: responseHeaders }
          );
        }

        const categoryInput = sanitizeLine(postInput.category, 20);
        const category = (VALID_FORUM_CATEGORIES as readonly string[]).includes(categoryInput)
          ? (categoryInput as ForumPost['category'])
          : '校园生活';
        const campusInput = sanitizeLine(postInput.campus, 20);
        const campus = (VALID_CAMPUS as readonly string[]).includes(campusInput)
          ? (campusInput as ForumPost['campus'])
          : '全部校区';
        const authorId = sanitizeId(postInput.authorId, 80);
        const authorName = sanitizeLine(postInput.authorName, 40) || '实名同学';
        const college = sanitizeLine(postInput.college, 60) || '校内同学';
        const avatarText = sanitizeLine(postInput.avatarText, 4) || authorName.slice(0, 1) || '友';
        const title = sanitizeLine(postInput.title, MAX_TITLE_LEN);
        const content = sanitizeText(postInput.content, MAX_TEXT_LEN);
        if (!title || !content) {
          return jsonBody(
            { success: false, error: '标题与正文不能为空', message: '标题与正文不能为空' },
            400,
            responseHeaders
          );
        }
        const tags = Array.isArray(postInput.tags)
          ? postInput.tags
              .filter((t): t is string => typeof t === 'string')
              .map((t) => sanitizeLine(t, 24))
              .filter(Boolean)
              .slice(0, MAX_TAGS)
          : [];

        // 同账号同标题 5 分钟内重复提交视为刷屏
        const duplicateKey = `post-dup:${authorId}:${title.slice(0, 50)}`;
        const duplicateCheck = checkRate(duplicateKey, { limit: 1, windowMs: 5 * 60_000 });
        if (!duplicateCheck.ok) {
          registerViolation(`dup:${authorId}`);
          return jsonBody(
            { success: false, error: '内容重复提交过快，请稍后再试', message: '内容重复提交过快，请稍后再试' },
            429,
            { ...responseHeaders, 'Retry-After': String(duplicateCheck.retryAfter) }
          );
        }

        const newPost: ForumPost = {
          id: `post-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          title,
          content,
          category,
          campus,
          authorId,
          authorName,
          college,
          avatarText,
          isAnonymous: Boolean(postInput.isAnonymous),
          tags,
          createdAt: formatBeijingTime(),
          views: 1,
          likes: 0,
          comments: [],
        };
        const updated = [newPost, ...posts].slice(0, MAX_POSTS);
        const source = await saveLivePosts(updated);
        return new Response(
          JSON.stringify({
            success: true,
            post: newPost,
            posts: updated,
            total: updated.length,
            source,
          }),
          { status: 201, headers: responseHeaders }
        );
      }

      if (action === 'comment') {
        const rawPostId = body.postId;
        const commentInput = body.comment;
        if (!isNonEmptyString(rawPostId)) {
          return new Response(
            JSON.stringify({ success: false, error: '缺少有效的 postId 参数', message: '缺少有效的 postId 参数' }),
            { status: 400, headers: responseHeaders }
          );
        }
        if (!isPlainObject(commentInput)) {
          return new Response(
            JSON.stringify({ success: false, error: '评论参数格式错误', message: '评论参数格式错误' }),
            { status: 400, headers: responseHeaders }
          );
        }
        if (!isValidLoggedInUserId(commentInput.authorId)) {
          return new Response(
            JSON.stringify({
              success: false,
              error: '请先登录后再发表评论',
              message: '请先登录后再发表评论',
            }),
            { status: 401, headers: responseHeaders }
          );
        }
        if (!isNonEmptyString(commentInput.content)) {
          return new Response(
            JSON.stringify({ success: false, error: '评论内容不能为空', message: '评论内容不能为空' }),
            { status: 400, headers: responseHeaders }
          );
        }
        for (const field of ['authorId', 'authorName', 'college', 'avatarText'] as const) {
          if (commentInput[field] !== undefined && typeof commentInput[field] !== 'string') {
            return new Response(
              JSON.stringify({ success: false, error: '评论者信息格式错误', message: '评论者信息格式错误' }),
              { status: 400, headers: responseHeaders }
            );
          }
        }

        const postId = rawPostId.trim();
        const target = posts.find((p) => p.id === postId);
        if (!target) {
          return new Response(
            JSON.stringify({ success: false, error: '帖子不存在', message: '帖子不存在' }),
            { status: 404, headers: responseHeaders }
          );
        }

        const authorName = sanitizeLine(commentInput.authorName, 40) || '实名同学';
        const commentContent = sanitizeText(commentInput.content, 1000);
        if (!commentContent) {
          return jsonBody(
            { success: false, error: '评论内容不能为空', message: '评论内容不能为空' },
            400,
            responseHeaders
          );
        }
        const newComment: ForumComment = {
          id: `c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          authorId: sanitizeId(commentInput.authorId, 80),
          authorName,
          college: sanitizeLine(commentInput.college, 60) || undefined,
          avatarText: sanitizeLine(commentInput.avatarText, 4) || authorName.slice(0, 1) || '同',
          content: commentContent,
          createdAt: formatBeijingTime(),
          likes: 0,
        };
        const existingComments = Array.isArray(target.comments) ? target.comments : [];
        if (existingComments.length >= MAX_COMMENTS_PER_POST) {
          return jsonBody(
            { success: false, error: '该主题评论数已达上限', message: '该主题评论数已达上限' },
            429,
            responseHeaders
          );
        }
        target.comments = [...existingComments, newComment];
        const source = await saveLivePosts(posts);
        return new Response(
          JSON.stringify({
            success: true,
            comment: newComment,
            post: target,
            posts,
            source,
          }),
          { status: 200, headers: responseHeaders }
        );
      }

      if (action === 'like') {
        const rawPostId = body.postId;
        if (!isNonEmptyString(rawPostId)) {
          return new Response(
            JSON.stringify({ success: false, error: '缺少有效的 postId 参数', message: '缺少有效的 postId 参数' }),
            { status: 400, headers: responseHeaders }
          );
        }
        const postId = rawPostId.trim();
        const target = posts.find((p) => p.id === postId);
        if (!target) {
          return new Response(
            JSON.stringify({ success: false, error: '未找到该帖子', message: '未找到该帖子' }),
            { status: 404, headers: responseHeaders }
          );
        }
        target.likes = (target.likes || 0) + 1;
        const source = await saveLivePosts(posts);
        return new Response(
          JSON.stringify({
            success: true,
            likes: target.likes,
            post: target,
            posts,
            source,
          }),
          { status: 200, headers: responseHeaders }
        );
      }

      if (action === 'view') {
        const rawPostId = body.postId;
        if (!isNonEmptyString(rawPostId)) {
          return new Response(
            JSON.stringify({ success: false, error: '缺少有效的 postId 参数', message: '缺少有效的 postId 参数' }),
            { status: 400, headers: responseHeaders }
          );
        }
        const postId = rawPostId.trim();
        const target = posts.find((p) => p.id === postId);
        if (!target) {
          return new Response(
            JSON.stringify({ success: false, error: '未找到该帖子', message: '未找到该帖子' }),
            { status: 404, headers: responseHeaders }
          );
        }
        target.views = (target.views || 0) + 1;
        const source = await saveLivePosts(posts);
        return new Response(
          JSON.stringify({
            success: true,
            views: target.views,
            post: target,
            posts,
            source,
          }),
          { status: 200, headers: responseHeaders }
        );
      }

      if (action === 'delete') {
        const rawPostId = body.postId;
        if (!isNonEmptyString(rawPostId)) {
          return new Response(
            JSON.stringify({ success: false, error: '缺少 postId 参数', message: '缺少 postId 参数' }),
            { status: 400, headers: responseHeaders }
          );
        }
        const postId = rawPostId.trim();
        const targetPost = posts.find((p) => p.id === postId);
        const isAdmin = isAdminRequest(req, body);
        const isOwner =
          isValidLoggedInUserId(body.authorId) &&
          Boolean(targetPost && targetPost.authorId === body.authorId.trim());
        if (!isAdmin && !isOwner) {
          return new Response(
            JSON.stringify({ success: false, error: '无权删除该帖子', message: '无权删除该帖子' }),
            { status: 403, headers: responseHeaders }
          );
        }
        const filtered = posts.filter((p) => p.id !== postId);
        const source = await saveLivePosts(filtered);
        return new Response(
          JSON.stringify({ success: true, count: filtered.length, posts: filtered, source }),
          { status: 200, headers: responseHeaders }
        );
      }

      if (action === 'create_item') {
        const rawItem = isPlainObject(body.item) ? body.item : null;
        const title = sanitizeLine(rawItem?.title, MAX_TITLE_LEN);
        const content = sanitizeText(rawItem?.content, MAX_TEXT_LEN);
        const authorId = sanitizeId(rawItem?.authorId, 80);
        if (!title || !content) {
          return jsonBody(
            {
              success: false,
              error: '请填写完整的信息标题和详细描述',
              message: '请填写完整的信息标题和详细描述',
            },
            400,
            responseHeaders
          );
        }
        if (!isValidLoggedInUserId(authorId)) {
          return jsonBody(
            { success: false, error: '请先登录后再发布信息', message: '请先登录后再发布信息' },
            401,
            responseHeaders
          );
        }
        const section = (VALID_SECTIONS as readonly string[]).includes(String(rawItem?.section))
          ? (rawItem?.section as CampusItem['section'])
          : 'study';
        const tags = Array.isArray(rawItem?.tags)
          ? rawItem.tags
              .filter((t): t is string => typeof t === 'string')
              .map((t) => sanitizeLine(t, 24))
              .filter(Boolean)
              .slice(0, MAX_TAGS)
          : [];
        const metaFields: Record<string, number> = {
          college: 60,
          major: 60,
          course: 80,
          year: 20,
          materialType: 20,
          fileFormat: 20,
          fileSize: 20,
          downloadUrl: 500,
          level: 20,
          organizer: 80,
          regStart: 20,
          regDeadline: 20,
          requirements: 1000,
          officialUrl: 500,
          experienceGuide: 2000,
          teamNeeded: 500,
          jobType: 20,
          workContent: 1000,
          location: 100,
          salary: 60,
          contact: 120,
          tradeType: 10,
          category: 20,
          condition: 20,
          campus: 20,
          coverColor: 20,
          department: 40,
          docNumber: 60,
        };
        const meta = sanitizeMeta(isPlainObject(rawItem) ? rawItem[section] : undefined, metaFields);
        const newItem = {
          id: `campus-item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          section,
          title,
          summary: sanitizeText(rawItem?.summary, 300),
          content,
          authorId,
          authorName: sanitizeLine(rawItem?.authorName, 40) || '实名同学',
          source: sanitizeLine(rawItem?.source, 40) || '学生投稿',
          publishedAt: formatBeijingDate(),
          expiresAt: sanitizeLine(rawItem?.expiresAt, 10),
          // 学生投稿一律进入待审核队列，管理员核验后才对全站展示
          status: 'pending',
          views: 1,
          tags,
        } as CampusItem;
        if (Object.keys(meta).length > 0) {
          (newItem as Record<string, unknown>)[section] = meta;
        }
        const existingRes = await getCampusItems();
        const updated = [newItem, ...existingRes.items].slice(0, MAX_CAMPUS_ITEMS);
        const source = await saveCampusItems(updated);
        return jsonBody(
          { success: true, item: newItem, campusItems: updated, source },
          201,
          responseHeaders
        );
      }

      if (action === 'delete_item') {
        const itemId = sanitizeId(body.itemId, 80);
        const authorId = sanitizeId(body.authorId, 80);
        if (!itemId) {
          return new Response(
            JSON.stringify({ success: false, error: '缺少 itemId 参数', message: '缺少 itemId 参数' }),
            { status: 400, headers: responseHeaders }
          );
        }
        const existingRes = await getCampusItems();
        const target = existingRes.items.find((i) => i.id === itemId);
        const isAdmin = isAdminRequest(req, body);
        const isOwner = isValidLoggedInUserId(authorId) && Boolean(target && target.authorId === authorId);
        if (!isAdmin && !isOwner) {
          return new Response(
            JSON.stringify({ success: false, error: '无权删除该条信息', message: '无权删除该条信息' }),
            { status: 403, headers: responseHeaders }
          );
        }
        const filtered = existingRes.items.filter((i) => i.id !== itemId);
        const source = await saveCampusItems(filtered);
        return new Response(
          JSON.stringify({ success: true, campusItems: filtered, source }),
          { status: 200, headers: responseHeaders }
        );
      }

      if (action === 'clear_all_mock_data') {
        if (!isAdminRequest(req, body)) {
          return new Response(
            JSON.stringify({ success: false, error: '管理员口令错误，无权清理全站数据' }),
            { status: 403, headers: responseHeaders }
          );
        }
        await saveLivePosts([]);
        await saveCampusItems([]);
        await saveLoginRecords([]);
        await saveSiteAnnouncement(null);
        return new Response(
          JSON.stringify({
            success: true,
            message: '已彻底清空所有虚拟/演示数据',
            posts: [],
            campusItems: [],
            loginRecords: [],
            announcement: null,
          }),
          { status: 200, headers: responseHeaders }
        );
      }

      return new Response(
        JSON.stringify({ success: false, error: '未知操作指令', message: '未知操作指令' }),
        { status: 400, headers: responseHeaders }
      );
      } finally {
        release();
      }
    }

    return new Response(
      JSON.stringify({ success: false, message: '不支持的请求方法' }),
      { status: 405, headers: responseHeaders }
    );
  } catch (error: unknown) {
    // 不向前端回显内部异常细节，避免泄露文件路径与实现信息
    console.error('[forum] 请求处理异常:', error);
    return new Response(JSON.stringify({ success: false, error: '服务器内部异常' }), {
      status: 500,
      headers: responseHeaders,
    });
  }
};
