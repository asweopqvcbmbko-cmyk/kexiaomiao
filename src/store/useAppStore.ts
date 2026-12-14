import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  clearCatalogCache,
  estimateCatalogStorageBytes,
  readCachedCatalog,
  syncCatalogWithETag,
} from '../api/catalogClient';
import type { CatalogSyncOutcome } from '../api/catalogClient';
import { notifyCatalogDiff, requestNotificationPermission } from '../native/notifications';
import { checkAndApplyOtaUpdate, markOtaBundleReady } from '../native/otaUpdater';
import { hideSplashGracefully } from '../native/splash';
import { registerNativeLifecycle } from '../native/lifecycle';
import type { CampusCatalog, UnifiedFeedEntry } from '../types/catalog';

const RESUME_SYNC_COOLDOWN_MS = 5 * 60 * 1000;

export function useAppStore(notificationsEnabled: boolean) {
  const initialCache = useMemo(() => readCachedCatalog(), []);
  const [catalog, setCatalog] = useState<CampusCatalog>(initialCache.catalog);
  const [etag, setEtag] = useState<string | null>(initialCache.etag);
  const [syncedAt, setSyncedAt] = useState<string | null>(initialCache.syncedAt);
  const [syncing, setSyncing] = useState(false);
  const [syncStatusText, setSyncStatusText] = useState<string>(
    initialCache.hasLocalCache ? '离线缓存已就绪' : '内置快照已就绪',
  );
  const [cacheBytes, setCacheBytes] = useState<number>(() => estimateCatalogStorageBytes());

  const lastSyncTimestampRef = useRef<number>(0);

  const performSync = useCallback(
    async (options?: { force?: boolean }): Promise<CatalogSyncOutcome> => {
      setSyncing(true);
      try {
        const result = await syncCatalogWithETag({ force: options?.force });
        lastSyncTimestampRef.current = Date.now();
        setCatalog(result.catalog);
        setEtag(result.etag);
        setSyncedAt(result.syncedAt);
        setCacheBytes(estimateCatalogStorageBytes());

        if (result.source === 'remote-updated') {
          setSyncStatusText('已同步至最新目录');
          if (notificationsEnabled) {
            void notifyCatalogDiff(result.diff);
          }
        } else if (result.source === 'remote-not-modified') {
          setSyncStatusText('已是最新版本（304）');
        } else {
          setSyncStatusText(result.errorMessage ?? '离线缓存模式');
        }
        return result;
      } finally {
        setSyncing(false);
      }
    },
    [notificationsEnabled],
  );

  // 首屏缓存渲染完成后平滑淡出启动屏，标记热更新包就绪，申请通知权限，并静默执行 ETag 同步与 OTA 检查
  useEffect(() => {
    void markOtaBundleReady();
    void hideSplashGracefully();
    if (notificationsEnabled) {
      void requestNotificationPermission();
    }
    void performSync({ force: false });
    void checkAndApplyOtaUpdate({ applyImmediately: false });
  }, [performSync, notificationsEnabled]);

  // 监听原生切回前台与物理返回键
  useEffect(() => {
    return registerNativeLifecycle({
      onResumeSync: () => {
        if (Date.now() - lastSyncTimestampRef.current >= RESUME_SYNC_COOLDOWN_MS) {
          void performSync({ force: false });
        }
      },
    });
  }, [performSync]);

  const clearCacheAndReload = useCallback(() => {
    clearCatalogCache();
    const fresh = readCachedCatalog();
    setCatalog(fresh.catalog);
    setEtag(fresh.etag);
    setSyncedAt(fresh.syncedAt);
    setCacheBytes(estimateCatalogStorageBytes());
    setSyncStatusText('已清除缓存并恢复内置快照');
  }, []);

  const unifiedFeed = useMemo<UnifiedFeedEntry[]>(() => {
    const entries: UnifiedFeedEntry[] = [
      ...catalog.announcements.map((item) => ({
        id: item.id,
        type: 'announcement' as const,
        title: item.title,
        summary: item.summary,
        badge: item.department,
        publishedAt: item.publishedAt,
        raw: item,
      })),
      ...catalog.resources.map((item) => ({
        id: item.id,
        type: 'resource' as const,
        title: item.title,
        summary: item.summary,
        badge: `${item.discipline} · ${item.fileType.toUpperCase()}`,
        publishedAt: item.publishedAt,
        raw: item,
      })),
      ...catalog.jobs.map((item) => ({
        id: item.id,
        type: 'job' as const,
        title: item.title,
        summary: `${item.salaryText} · ${item.location}`,
        badge: `${item.tier} 级兼职`,
        publishedAt: item.publishedAt,
        raw: item,
      })),
      ...catalog.aiNews.map((item) => ({
        id: item.id,
        type: 'ai' as const,
        title: item.title,
        summary: item.summary,
        badge: item.category,
        publishedAt: item.publishedAt,
        raw: item,
      })),
    ];

    return entries.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  }, [catalog]);

  return {
    catalog,
    unifiedFeed,
    etag,
    syncedAt,
    syncing,
    syncStatusText,
    cacheBytes,
    performSync,
    clearCacheAndReload,
  };
}
