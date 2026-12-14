import { FALLBACK_CATALOG } from '../data/fallbackCatalog';
import type { AnnouncementItem, CampusCatalog, ResourceItem } from '../types/catalog';

export const CATALOG_ENDPOINT = 'https://files.luoyangcampus.cn/catalog.json';

const STORAGE_DATA_KEY = 'hekehui:catalog:data:v1';
const STORAGE_ETAG_KEY = 'hekehui:catalog:etag:v1';
const STORAGE_SYNCED_AT_KEY = 'hekehui:catalog:syncedAt:v1';

export interface SyncDiffResult {
  newAnnouncements: AnnouncementItem[];
  newResources: ResourceItem[];
}

export interface CatalogSyncOutcome {
  catalog: CampusCatalog;
  source: 'remote-updated' | 'remote-not-modified' | 'offline-fallback';
  etag: string | null;
  syncedAt: string;
  diff: SyncDiffResult;
  errorMessage?: string;
}

function isValidCatalogShape(value: unknown): value is CampusCatalog {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<CampusCatalog>;
  return (
    typeof candidate.schemaVersion === 'number' &&
    typeof candidate.updatedAt === 'string' &&
    Array.isArray(candidate.featured) &&
    Array.isArray(candidate.announcements) &&
    Array.isArray(candidate.resources) &&
    Array.isArray(candidate.jobs) &&
    Array.isArray(candidate.aiNews)
  );
}

export function readCachedCatalog(): {
  catalog: CampusCatalog;
  etag: string | null;
  syncedAt: string | null;
  hasLocalCache: boolean;
} {
  try {
    const raw = localStorage.getItem(STORAGE_DATA_KEY);
    const etag = localStorage.getItem(STORAGE_ETAG_KEY);
    const syncedAt = localStorage.getItem(STORAGE_SYNCED_AT_KEY);

    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (isValidCatalogShape(parsed)) {
        return {
          catalog: parsed,
          etag,
          syncedAt,
          hasLocalCache: true,
        };
      }
    }
  } catch {
    // 缓存损坏时静默降级至内置兜底快照
  }

  return {
    catalog: FALLBACK_CATALOG,
    etag: null,
    syncedAt: null,
    hasLocalCache: false,
  };
}

export function writeCachedCatalog(catalog: CampusCatalog, etag: string | null, syncedAt: string): void {
  try {
    localStorage.setItem(STORAGE_DATA_KEY, JSON.stringify(catalog));
    if (etag) {
      localStorage.setItem(STORAGE_ETAG_KEY, etag);
    }
    localStorage.setItem(STORAGE_SYNCED_AT_KEY, syncedAt);
  } catch {
    // 存储配额受限时忽略写入错误，保障界面正常运行
  }
}

export function clearCatalogCache(): void {
  try {
    localStorage.removeItem(STORAGE_DATA_KEY);
    localStorage.removeItem(STORAGE_ETAG_KEY);
    localStorage.removeItem(STORAGE_SYNCED_AT_KEY);
  } catch {
    // ignore
  }
}

export function estimateCatalogStorageBytes(): number {
  try {
    const raw = localStorage.getItem(STORAGE_DATA_KEY) ?? '';
    return new Blob([raw]).size;
  } catch {
    return 0;
  }
}

function computeDiff(previous: CampusCatalog, next: CampusCatalog): SyncDiffResult {
  const prevAnnIds = new Set(previous.announcements.map((item) => item.id));
  const prevResIds = new Set(previous.resources.map((item) => item.id));

  return {
    newAnnouncements: next.announcements.filter((item) => !prevAnnIds.has(item.id)),
    newResources: next.resources.filter((item) => !prevResIds.has(item.id)),
  };
}

export async function syncCatalogWithETag(options?: {
  force?: boolean;
  timeoutMs?: number;
}): Promise<CatalogSyncOutcome> {
  const force = options?.force ?? false;
  const timeoutMs = options?.timeoutMs ?? 6500;
  const cached = readCachedCatalog();

  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);

  const requestUrl = force
    ? `${CATALOG_ENDPOINT}?t=${Date.now()}`
    : CATALOG_ENDPOINT;

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (!force && cached.etag && cached.hasLocalCache) {
    headers['If-None-Match'] = cached.etag;
  }

  try {
    const response = await fetch(requestUrl, {
      method: 'GET',
      headers,
      cache: 'no-store',
      signal: controller.signal,
    });

    const nowIso = new Date().toISOString();

    if (response.status === 304) {
      writeCachedCatalog(cached.catalog, cached.etag, nowIso);
      return {
        catalog: cached.catalog,
        source: 'remote-not-modified',
        etag: cached.etag,
        syncedAt: nowIso,
        diff: { newAnnouncements: [], newResources: [] },
      };
    }

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const payload: unknown = await response.json();
    if (!isValidCatalogShape(payload)) {
      throw new Error('远端 catalog.json 格式校验未通过');
    }

    const nextEtag = response.headers.get('ETag') ?? response.headers.get('etag');
    const diff = cached.hasLocalCache
      ? computeDiff(cached.catalog, payload)
      : { newAnnouncements: [], newResources: [] };

    writeCachedCatalog(payload, nextEtag, nowIso);

    return {
      catalog: payload,
      source: 'remote-updated',
      etag: nextEtag,
      syncedAt: nowIso,
      diff,
    };
  } catch (err) {
    const message =
      err instanceof Error
        ? err.name === 'AbortError'
          ? '请求超时，已自动使用本地离线缓存'
          : err.message
        : '网络连接异常，已降级为本地缓存';

    return {
      catalog: cached.catalog,
      source: 'offline-fallback',
      etag: cached.etag,
      syncedAt: cached.syncedAt ?? new Date().toISOString(),
      diff: { newAnnouncements: [], newResources: [] },
      errorMessage: message,
    };
  } finally {
    globalThis.clearTimeout(timer);
  }
}
