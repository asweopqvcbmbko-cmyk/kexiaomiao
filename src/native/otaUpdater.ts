import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { compareSemver } from '../api/updater';
import { isNativePlatform } from './bridge';
import { notifySimpleMessage } from './notifications';

export const OTA_MANIFEST_URL = 'https://files.luoyangcampus.cn/ota/latest.json';

export interface OtaManifest {
  version: string;
  url: string;
  checksum?: string;
  notes?: string;
  publishedAt?: string;
}

export interface PendingOtaBundle {
  id: string;
  version: string;
  notes: string;
}

export interface OtaCheckResult {
  status: 'updated' | 'ready-to-apply' | 'up-to-date' | 'web-only' | 'error';
  currentVersion: string;
  latestVersion?: string;
  pendingBundle?: PendingOtaBundle;
  message: string;
}

let notifiedReady = false;

export async function markOtaBundleReady(): Promise<void> {
  if (notifiedReady || !isNativePlatform()) return;
  notifiedReady = true;
  try {
    await CapacitorUpdater.notifyAppReady();
  } catch {
    // ignore
  }
}

export async function applyPendingOtaBundle(bundleId: string): Promise<void> {
  if (!isNativePlatform()) return;
  await CapacitorUpdater.set({ id: bundleId });
}

export async function checkAndApplyOtaUpdate(options?: {
  applyImmediately?: boolean;
}): Promise<OtaCheckResult> {
  const currentVersion = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '1.1.4';
  if (!isNativePlatform()) {
    return {
      status: 'web-only',
      currentVersion,
      message: '内置热更新仅在 Android App 内生效',
    };
  }

  try {
    const res = await fetch(`${OTA_MANIFEST_URL}?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) {
      return {
        status: 'up-to-date',
        currentVersion,
        message: '当前已是最新内置界面版本',
      };
    }

    const manifest = (await res.json()) as Partial<OtaManifest>;
    if (!manifest.version || !manifest.url) {
      return {
        status: 'up-to-date',
        currentVersion,
        message: '未检测到可用的热更新包',
      };
    }

    const currentInfo = await CapacitorUpdater.current();
    const activeVersion =
      currentInfo.bundle.version && currentInfo.bundle.version !== 'builtin'
        ? currentInfo.bundle.version
        : currentVersion;

    if (compareSemver(manifest.version, activeVersion) <= 0) {
      return {
        status: 'up-to-date',
        currentVersion: activeVersion,
        latestVersion: manifest.version,
        message: `已是最新热更新版本 v${activeVersion}`,
      };
    }

    const downloaded = await CapacitorUpdater.download({
      url: manifest.url,
      version: manifest.version,
      checksum: manifest.checksum,
    });

    const notes = manifest.notes || `界面与功能已更新至 v${manifest.version}`;

    if (options?.applyImmediately) {
      await CapacitorUpdater.set(downloaded);
      return {
        status: 'updated',
        currentVersion: activeVersion,
        latestVersion: manifest.version,
        message: `已热更新至 v${manifest.version}（免重装生效）`,
      };
    }

    await CapacitorUpdater.next({ id: downloaded.id });
    void notifySimpleMessage(
      `河科汇新版本 v${manifest.version} 已就绪`,
      `${notes}（点击应用内「立即更新」或重启生效）`,
    );

    return {
      status: 'ready-to-apply',
      currentVersion: activeVersion,
      latestVersion: manifest.version,
      pendingBundle: {
        id: downloaded.id,
        version: manifest.version,
        notes,
      },
      message: `新版本 v${manifest.version} 已下载，点击立即生效`,
    };
  } catch (err) {
    return {
      status: 'error',
      currentVersion,
      message: err instanceof Error ? err.message : '热更新检查失败',
    };
  }
}
