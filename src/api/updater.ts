export const R2_UPDATE_MANIFEST_URL = 'https://files.luoyangcampus.cn/ota/latest.json';
export const GITHUB_LATEST_RELEASE_API =
  'https://api.github.com/repos/yanm50408-ctrl/haust-campus-hub/releases/latest';

export interface AppReleaseInfo {
  latestVersion: string;
  currentVersion: string;
  hasUpdate: boolean;
  releaseName: string;
  releaseNotes: string;
  publishedAt: string;
  apkDownloadUrl: string | null;
  releasePageUrl: string;
}

interface R2UpdatePayload {
  version?: string;
  apkVersion?: string;
  apkUrl?: string;
  notes?: string;
  publishedAt?: string;
}

interface GitHubAsset {
  name?: string;
  browser_download_url?: string;
}

interface GitHubReleasePayload {
  tag_name?: string;
  name?: string;
  body?: string;
  published_at?: string;
  html_url?: string;
  assets?: GitHubAsset[];
}

function normalizeVersion(raw: string): number[] {
  return raw
    .trim()
    .replace(/^v/i, '')
    .split(/[-+]/)[0]
    .split('.')
    .map((part) => {
      const n = Number.parseInt(part, 10);
      return Number.isFinite(n) ? n : 0;
    });
}

export function compareSemver(latest: string, current: string): number {
  const a = normalizeVersion(latest);
  const b = normalizeVersion(current);
  const len = Math.max(a.length, b.length, 3);

  for (let i = 0; i < len; i += 1) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (av > bv) return 1;
    if (av < bv) return -1;
  }
  return 0;
}

export async function checkLatestApkRelease(timeoutMs = 8000): Promise<AppReleaseInfo> {
  const currentVersion = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '1.2.0';
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);

  try {
    // 1. 优先通过自有 Cloudflare R2 清单检查（国内直连极速、零 GitHub API 限流）
    try {
      const r2Res = await fetch(`${R2_UPDATE_MANIFEST_URL}?t=${Date.now()}`, {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      });
      if (r2Res.ok) {
        const r2Data = (await r2Res.json()) as R2UpdatePayload;
        const latestVersion = (r2Data.apkVersion || r2Data.version || currentVersion).replace(
          /^v/i,
          '',
        );
        const apkUrl =
          r2Data.apkUrl ||
          `https://github.com/yanm50408-ctrl/haust-campus-hub/releases/download/v${latestVersion}/hekehui-v${latestVersion}.apk`;

        return {
          latestVersion,
          currentVersion,
          hasUpdate: compareSemver(latestVersion, currentVersion) > 0,
          releaseName: `v${latestVersion}`,
          releaseNotes: r2Data.notes?.trim() || '包含界面动效优化与稳定性提升。',
          publishedAt: r2Data.publishedAt || new Date().toISOString(),
          apkDownloadUrl: apkUrl,
          releasePageUrl: `https://github.com/yanm50408-ctrl/haust-campus-hub/releases/tag/v${latestVersion}`,
        };
      }
    } catch {
      // R2 不可用时降级到 GitHub Releases API
    }

    // 2. 降级：请求 GitHub Releases latest 接口
    const response = await fetch(GITHUB_LATEST_RELEASE_API, {
      method: 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
      },
      signal: controller.signal,
    });

    if (response.status === 404) {
      return {
        latestVersion: currentVersion,
        currentVersion,
        hasUpdate: false,
        releaseName: `v${currentVersion}`,
        releaseNotes: '您正在使用最新版本。',
        publishedAt: new Date().toISOString(),
        apkDownloadUrl: null,
        releasePageUrl: 'https://github.com/yanm50408-ctrl/haust-campus-hub/releases',
      };
    }

    if (!response.ok) {
      throw new Error(`检查更新失败（HTTP ${response.status}）`);
    }

    const data = (await response.json()) as GitHubReleasePayload;
    const latestVersion = (data.tag_name ?? currentVersion).replace(/^v/i, '');
    const apkAsset = (data.assets ?? []).find((asset) =>
      (asset.name ?? '').toLowerCase().endsWith('.apk'),
    );

    return {
      latestVersion,
      currentVersion,
      hasUpdate: compareSemver(latestVersion, currentVersion) > 0,
      releaseName: data.name || `v${latestVersion}`,
      releaseNotes: data.body?.trim() || '包含性能优化与稳定性提升。',
      publishedAt: data.published_at || new Date().toISOString(),
      apkDownloadUrl: apkAsset?.browser_download_url ?? data.html_url ?? null,
      releasePageUrl:
        data.html_url ?? 'https://github.com/yanm50408-ctrl/haust-campus-hub/releases',
    };
  } finally {
    globalThis.clearTimeout(timer);
  }
}
