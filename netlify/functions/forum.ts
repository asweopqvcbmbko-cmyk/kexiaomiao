import fs from 'node:fs';
import path from 'node:path';
import { getStore } from '@netlify/blobs';
import { FORUM_SEED_POSTS } from '../../src/data/forumSeed.ts';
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
const ADMIN_ACCESS_CODE = envProcess?.env?.ADMIN_ACCESS_CODE || '042214';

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
  return typeof code === 'string' && code.trim() === ADMIN_ACCESS_CODE;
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
  const responseHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
  };

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: responseHeaders });
  }

  try {
    if (req.method === 'GET') {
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
      let postId = (url.searchParams.get('postId') || '').trim();
      let adminCode = (url.searchParams.get('adminCode') || '').trim();
      let authorId = (url.searchParams.get('authorId') || '').trim();
      const rawDeleteBody = await req.json().catch(() => null);
      if (isPlainObject(rawDeleteBody)) {
        if (!postId && isNonEmptyString(rawDeleteBody.postId)) {
          postId = rawDeleteBody.postId.trim();
        }
        if (!adminCode && isNonEmptyString(rawDeleteBody.adminCode)) {
          adminCode = rawDeleteBody.adminCode.trim();
        }
        if (!authorId && isNonEmptyString(rawDeleteBody.authorId)) {
          authorId = rawDeleteBody.authorId.trim();
        }
      }
      if (!postId) {
        return new Response(
          JSON.stringify({ success: false, error: '缺少 postId 参数', message: '缺少 postId 参数' }),
          { status: 400, headers: responseHeaders }
        );
      }
      const { posts } = await getLivePosts();
      const targetPost = posts.find((p) => p.id === postId);
      const isAdmin = isAdminAuthorized(adminCode);
      const isOwner =
        isValidLoggedInUserId(authorId) && Boolean(targetPost && targetPost.authorId === authorId);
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

      const body = rawBody;
      const action = typeof body.action === 'string' ? body.action.trim() : '';

      if (action === 'visit') {
        if (!isNonEmptyString(body.visitorId)) {
          return new Response(
            JSON.stringify({ success: false, error: '缺少 visitorId 参数' }),
            { status: 400, headers: responseHeaders }
          );
        }
        const visitorId = body.visitorId.trim();
        const device = isNonEmptyString(body.device) ? body.device.trim() : 'Web 浏览器';
        const today = formatBeijingDate();
        const { stats } = await getSiteStats();

        stats.totalVisits += 1;
        const isNewVisitor = !stats.uniqueVisitorIds.includes(visitorId);
        if (isNewVisitor) {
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
        const name = body.name.trim();
        const college = body.college.trim();
        const role = body.role === 'admin' ? 'admin' : 'student';
        if (role === 'admin' && !isAdminAuthorized(body.adminCode)) {
          return new Response(
            JSON.stringify({ success: false, error: '管理员口令错误，无权同步管理员登录记录' }),
            { status: 403, headers: responseHeaders }
          );
        }
        const device = isNonEmptyString(body.device) ? body.device.trim() : 'Web 浏览器';
        const avatarText = isNonEmptyString(body.avatarText)
          ? body.avatarText.trim()
          : name.slice(0, 1) || '同';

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
        const updated = [record, ...filtered];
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
        if (!isAdminAuthorized(body.adminCode)) {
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
        if (!isAdminAuthorized(body.adminCode)) {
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
        if (!isAdminAuthorized(body.adminCode)) {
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
        if (!isAdminAuthorized(body.adminCode)) {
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
        if (!isAdminAuthorized(body.adminCode)) {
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
        if (!isAdminAuthorized(body.adminCode)) {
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

        const category = isNonEmptyString(postInput.category)
          ? (postInput.category.trim() as ForumPost['category'])
          : '校园生活';
        const campus = isNonEmptyString(postInput.campus)
          ? (postInput.campus.trim() as ForumPost['campus'])
          : '全部校区';
        const authorId = postInput.authorId.trim();
        const authorName = isNonEmptyString(postInput.authorName)
          ? postInput.authorName.trim()
          : '实名同学';
        const college = isNonEmptyString(postInput.college)
          ? postInput.college.trim()
          : '校内同学';
        const avatarText = isNonEmptyString(postInput.avatarText)
          ? postInput.avatarText.trim()
          : authorName.slice(0, 1) || '友';
        const tags = Array.isArray(postInput.tags)
          ? postInput.tags
              .filter((t): t is string => isNonEmptyString(t))
              .map((t) => t.trim())
          : [];

        const newPost: ForumPost = {
          id: `post-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          title: postInput.title.trim(),
          content: postInput.content.trim(),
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
        const updated = [newPost, ...posts];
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

        const authorName = isNonEmptyString(commentInput.authorName)
          ? commentInput.authorName.trim()
          : '实名同学';
        const newComment: ForumComment = {
          id: `c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          authorId: commentInput.authorId.trim(),
          authorName,
          college: isNonEmptyString(commentInput.college)
            ? commentInput.college.trim()
            : undefined,
          avatarText: isNonEmptyString(commentInput.avatarText)
            ? commentInput.avatarText.trim()
            : authorName.slice(0, 1) || '同',
          content: commentInput.content.trim(),
          createdAt: formatBeijingTime(),
          likes: 0,
        };
        target.comments = Array.isArray(target.comments)
          ? [...target.comments, newComment]
          : [newComment];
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
        const isAdmin = isAdminAuthorized(body.adminCode);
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
        if (!rawItem || !isNonEmptyString(rawItem.title) || !isNonEmptyString(rawItem.content)) {
          return new Response(
            JSON.stringify({ success: false, error: '请填写完整的信息标题和详细描述', message: '请填写完整的信息标题和详细描述' }),
            { status: 400, headers: responseHeaders }
          );
        }
        if (!isValidLoggedInUserId(rawItem.authorId)) {
          return new Response(
            JSON.stringify({ success: false, error: '请先登录后再发布信息', message: '请先登录后再发布信息' }),
            { status: 401, headers: responseHeaders }
          );
        }
        const existingRes = await getCampusItems();
        const newItem: CampusItem = {
          ...(rawItem as unknown as CampusItem),
          id: isNonEmptyString(rawItem.id) ? rawItem.id.trim() : `campus-item-${Date.now()}`,
          publishedAt: formatBeijingDate(),
          views: 1,
          status: 'verified',
        };
        const updated = [newItem, ...existingRes.items];
        const source = await saveCampusItems(updated);
        return new Response(
          JSON.stringify({ success: true, item: newItem, campusItems: updated, source }),
          { status: 201, headers: responseHeaders }
        );
      }

      if (action === 'delete_item') {
        const rawItemId = body.itemId;
        if (!isNonEmptyString(rawItemId)) {
          return new Response(
            JSON.stringify({ success: false, error: '缺少 itemId 参数', message: '缺少 itemId 参数' }),
            { status: 400, headers: responseHeaders }
          );
        }
        const existingRes = await getCampusItems();
        const target = existingRes.items.find((i) => i.id === rawItemId.trim());
        const isAdmin = isAdminAuthorized(body.adminCode);
        const isOwner =
          isValidLoggedInUserId(body.authorId) &&
          Boolean(target && target.authorId === body.authorId.trim());
        if (!isAdmin && !isOwner) {
          return new Response(
            JSON.stringify({ success: false, error: '无权删除该条信息', message: '无权删除该条信息' }),
            { status: 403, headers: responseHeaders }
          );
        }
        const filtered = existingRes.items.filter((i) => i.id !== rawItemId.trim());
        const source = await saveCampusItems(filtered);
        return new Response(
          JSON.stringify({ success: true, campusItems: filtered, source }),
          { status: 200, headers: responseHeaders }
        );
      }

      if (action === 'clear_all_mock_data') {
        if (!isAdminAuthorized(body.adminCode)) {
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
    }

    return new Response(
      JSON.stringify({ success: false, message: '不支持的请求方法' }),
      { status: 405, headers: responseHeaders }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : '服务器内部异常';
    return new Response(JSON.stringify({ success: false, error: message }), {
      status: 500,
      headers: responseHeaders,
    });
  }
};
