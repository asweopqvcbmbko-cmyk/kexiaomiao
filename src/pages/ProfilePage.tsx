import { useMemo, useState } from 'react';
import type { FC } from 'react';
import {
  ArrowUpRight,
  Bell,
  BookOpen,
  Check,
  ChevronRight,
  Heart,
  RefreshCw,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import { SongSealLogo } from '../components/brand/SongSealLogo';
import donateQrUrl from '../assets/donate-qr.jpg';
import { BottomSheet } from '../components/hig/BottomSheet';
import { InsetGroupedList, InsetGroupedRow } from '../components/hig/InsetGroupedList';
import { SegmentedControl } from '../components/hig/SegmentedControl';
import { formatBytes } from '../components/preview/DocumentPreviewSheet';
import { requestNotificationPermission } from '../native/notifications';
import { checkAndApplyOtaUpdate } from '../native/otaUpdater';
import type { AiNewsItem, CampusCatalog, ResourceItem } from '../types/catalog';
import type {
  AccentColorKey,
  FavoriteEntry,
  FavoriteTargetType,
  FontFamilyKey,
  TextSizeKey,
  ThemeMode,
  UserPreferences,
} from '../types/settings';

interface ProfilePageProps {
  catalog: CampusCatalog;
  prefs: UserPreferences;
  onSetTheme: (theme: ThemeMode) => void;
  onSetAccent: (accent: AccentColorKey) => void;
  onSetFont: (font: FontFamilyKey) => void;
  onSetTextSize: (size: TextSizeKey) => void;
  onSetNotifications: (enabled: boolean) => void;
  favorites: FavoriteEntry[];
  onToggleFavorite: (id: string, type: FavoriteTargetType) => void;
  onOpenResource: (item: ResourceItem) => void;
  onOpenAiNews: (item: AiNewsItem) => void;
  syncing: boolean;
  syncedAt: string | null;
  etag: string | null;
  cacheBytes: number;
  syncStatusText: string;
  onForceSync: () => Promise<void>;
  onClearCache: () => void;
}

const ACCENT_OPTIONS: readonly { key: AccentColorKey; label: string; color: string }[] = [
  { key: 'blue', label: '系统蓝', color: '#007AFF' },
  { key: 'indigo', label: '靛青蓝', color: '#4F46E5' },
  { key: 'celadon', label: '青瓷绿', color: '#248A6D' },
  { key: 'amber', label: '暖琥珀', color: '#D97706' },
  { key: 'violet', label: '烟霞紫', color: '#8944AB' },
];

export const ProfilePage: FC<ProfilePageProps> = ({
  catalog,
  prefs,
  onSetTheme,
  onSetAccent,
  onSetFont,
  onSetTextSize,
  onSetNotifications,
  favorites,
  onToggleFavorite,
  onOpenResource,
  onOpenAiNews,
  syncing,
  syncedAt,
  etag,
  cacheBytes,
  syncStatusText,
  onForceSync,
  onClearCache,
}) => {
  const [favoritesOpen, setFavoritesOpen] = useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [donateOpen, setDonateOpen] = useState(false);
  const [checkingOta, setCheckingOta] = useState(false);
  const [otaMessage, setOtaMessage] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  const currentVersion = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '1.2.2';

  const resolvedFavorites = useMemo(() => {
    return favorites.map((fav) => {
      if (fav.type === 'resource') {
        const item = catalog.resources.find((r) => r.id === fav.id);
        return item
          ? { fav, title: item.title, sub: `${item.discipline} · ${item.course}`, item, missing: false }
          : { fav, title: `学习资料（${fav.id}）`, sub: '条目已更新或下线，点击右侧可移除', item: null, missing: true };
      }
      const item = catalog.aiNews.find((a) => a.id === fav.id);
      return item
        ? { fav, title: item.title, sub: `AI 知识 · ${item.category}`, item, missing: false }
        : { fav, title: `AI 知识（${fav.id}）`, sub: '条目已更新或下线，点击右侧可移除', item: null, missing: true };
    });
  }, [favorites, catalog]);

  const handleToggleNotify = async () => {
    if (!prefs.notificationsEnabled) {
      await requestNotificationPermission();
      onSetNotifications(true);
    } else {
      onSetNotifications(false);
    }
  };

  const handleForceSyncClick = async () => {
    setActionFeedback(null);
    await onForceSync();
    setActionFeedback('已完成 Cloudflare R2 目录同步');
  };

  const handleCheckOta = async () => {
    setCheckingOta(true);
    setOtaMessage(null);
    try {
      const res = await checkAndApplyOtaUpdate({ applyImmediately: true });
      setOtaMessage(res.message);
    } finally {
      setCheckingOta(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5 pt-3.5 pb-28 md:pt-0 md:pb-12">
      <header
        className="mx-4 rounded-[20px] border-[0.5px] px-4 py-3.5 md:mx-0"
        style={{
          borderColor: 'var(--hig-separator)',
          backgroundColor: 'var(--hig-bg-card)',
        }}
      >
        <h1 className="text-[22px] font-bold tracking-tight">我的</h1>
      </header>

      {/* 流体极光品牌 Hero 卡 */}
      <section className="px-4 md:px-0">
        <div
          className="relative overflow-hidden rounded-[28px] border-[0.5px] px-6 py-8 text-center text-white"
          style={{
            borderColor: 'rgba(255, 255, 255, 0.16)',
            background:
              'linear-gradient(145deg, #1E2761 0%, #374291 48%, #212A63 100%)',
            boxShadow: '0 14px 36px -10px rgba(30, 39, 97, 0.5)',
          }}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-20 -right-16 h-64 w-64 rounded-full opacity-45 blur-xl"
            style={{
              background:
                'radial-gradient(circle, rgba(165, 180, 252, 0.85) 0%, rgba(99, 102, 241, 0) 70%)',
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -left-12 h-64 w-64 rounded-full opacity-40 blur-xl"
            style={{
              background:
                'radial-gradient(circle, rgba(147, 197, 253, 0.8) 0%, rgba(59, 130, 246, 0) 70%)',
            }}
          />

          <div className="relative z-10 flex flex-col items-center">
            <SongSealLogo size={56} className="shadow-md ring-2 ring-white/25" />
            <h2 className="mt-3.5 text-[24px] font-bold tracking-wide">河科汇</h2>
            <p className="tabular-nums mt-1 text-[13.5px] font-medium text-white/80">
              v{currentVersion} · 知其所来，明其所往
            </p>
            <button
              type="button"
              onClick={() => void handleCheckOta()}
              disabled={checkingOta}
              className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-5 py-2 text-[13.5px] font-semibold text-white backdrop-blur-md active:scale-95"
            >
              <span>{checkingOta ? '正在检查热更新...' : '检查更新'}</span>
              <ArrowUpRight className="h-4 w-4" />
            </button>
            {otaMessage && (
              <p className="mt-2.5 text-[12px] text-white/85">{otaMessage}</p>
            )}
          </div>
        </div>
      </section>

      {/* 分组 1：本地收藏夹 */}
      <InsetGroupedList header="本地收藏夹">
        <InsetGroupedRow
          showDivider={false}
          icon={
            <div
              className="flex h-8 w-8 items-center justify-center rounded-lg text-white"
              style={{ backgroundColor: '#D97706' }}
            >
              <Star className="h-4 w-4" fill="currentColor" />
            </div>
          }
          title="我的星标收藏"
          subtitle="无需登录，学习资料与 AI 知识均保存在本机"
          trailing={
            <div className="flex items-center gap-1.5">
              <span className="tabular-nums text-[14px]" style={{ color: 'var(--hig-text-secondary)' }}>
                {resolvedFavorites.length}
              </span>
              <ChevronRight className="h-4 w-4" style={{ color: 'var(--hig-text-tertiary)' }} />
            </div>
          }
          onClick={() => setFavoritesOpen(true)}
        />
      </InsetGroupedList>

      {/* 分组 2：Apple HIG 外观与阅读设置 */}
      <InsetGroupedList header="Apple HIG 外观与阅读设置">
        <div className="space-y-4 p-4">
          <div>
            <div className="mb-2 text-[13px] font-medium" style={{ color: 'var(--hig-text-secondary)' }}>
              外观主题
            </div>
            <SegmentedControl<ThemeMode>
              options={[
                { value: 'system', label: '跟随系统' },
                { value: 'light', label: '浅色' },
                { value: 'dark', label: '深色' },
              ]}
              value={prefs.theme}
              onChange={onSetTheme}
            />
          </div>

          <div>
            <div className="mb-2 text-[13px] font-medium" style={{ color: 'var(--hig-text-secondary)' }}>
              强调色
            </div>
            <div className="flex items-center justify-between gap-2">
              {ACCENT_OPTIONS.map((opt) => {
                const selected = prefs.accent === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => onSetAccent(opt.key)}
                    className="flex flex-1 flex-col items-center gap-1.5 rounded-xl py-2 transition-colors"
                    style={{
                      backgroundColor: selected ? 'var(--hig-fill-pill)' : 'transparent',
                    }}
                  >
                    <span
                      className="flex h-7 w-7 items-center justify-center rounded-full text-white shadow-sm"
                      style={{ backgroundColor: opt.color }}
                    >
                      {selected && <Check className="h-4 w-4" />}
                    </span>
                    <span className="text-[11px]" style={{ color: 'var(--hig-text-secondary)' }}>
                      {opt.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="mb-2 text-[13px] font-medium" style={{ color: 'var(--hig-text-secondary)' }}>
              阅读字体
            </div>
            <SegmentedControl<FontFamilyKey>
              options={[
                { value: 'kai', label: '楷体' },
                { value: 'system', label: '系统黑体' },
                { value: 'mono', label: '等宽字体' },
              ]}
              value={prefs.font}
              onChange={onSetFont}
            />
          </div>

          <div>
            <div className="mb-2 text-[13px] font-medium" style={{ color: 'var(--hig-text-secondary)' }}>
              阅读字号
            </div>
            <SegmentedControl<TextSizeKey>
              options={[
                { value: 'compact', label: '紧凑' },
                { value: 'standard', label: '标准' },
                { value: 'comfortable', label: '舒适' },
              ]}
              value={prefs.textSize}
              onChange={onSetTextSize}
            />
          </div>
        </div>
      </InsetGroupedList>

      {/* 分组 3：离线数据与通知 */}
      <InsetGroupedList
        header="离线缓存与同步"
        footer={`当前状态：${actionFeedback ?? syncStatusText}${etag ? ` · ETag ${etag.slice(0, 10)}` : ''}`}
      >
        <InsetGroupedRow
          icon={
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-500 text-white">
              <Bell className="h-4 w-4" />
            </div>
          }
          title="新资料与新知识本地通知"
          subtitle={prefs.notificationsEnabled ? '后台同步到新内容时推送通知' : '已关闭本地通知提醒'}
          trailing={
            <span
              className="rounded-full px-2.5 py-1 text-[12px] font-semibold"
              style={{
                backgroundColor: prefs.notificationsEnabled
                  ? 'var(--hig-accent-soft)'
                  : 'var(--hig-fill-pill)',
                color: prefs.notificationsEnabled
                  ? 'var(--hig-accent)'
                  : 'var(--hig-text-secondary)',
              }}
            >
              {prefs.notificationsEnabled ? '已开启' : '已关闭'}
            </span>
          }
          onClick={() => void handleToggleNotify()}
        />

        <InsetGroupedRow
          icon={
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500 text-white">
              <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
            </div>
          }
          title="手动强制同步 R2 目录"
          subtitle={
            <span className="tabular-nums">
              {syncedAt ? `上次同步：${new Date(syncedAt).toLocaleString('zh-CN')}` : '尚未联网同步'}
            </span>
          }
          trailing={
            <ChevronRight className="h-4 w-4" style={{ color: 'var(--hig-text-tertiary)' }} />
          }
          onClick={() => void handleForceSyncClick()}
        />

        <InsetGroupedRow
          showDivider={false}
          icon={
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-neutral-500 text-white">
              <Trash2 className="h-4 w-4" />
            </div>
          }
          title="清除本地目录缓存"
          subtitle={<span className="tabular-nums">当前目录缓存占用 {formatBytes(cacheBytes)}</span>}
          onClick={() => setClearConfirmOpen(true)}
        />
      </InsetGroupedList>

      {/* 分组 4：公益维护赞赏 */}
      <InsetGroupedList
        header="支持公益维护"
        footer="河科汇是学生自建的公益项目：免费、无广告、无需登录。赞赏完全自愿、金额随意，仅用于域名、Cloudflare 存储与流量等维护成本，不赞赏也不影响任何功能。"
      >
        <InsetGroupedRow
          showDivider={false}
          icon={
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500 text-white">
              <Heart className="h-4 w-4" fill="currentColor" />
            </div>
          }
          title="赞赏支持公益维护"
          subtitle="自愿随意，感谢每一份心意"
          trailing={
            <ChevronRight className="h-4 w-4" style={{ color: 'var(--hig-text-tertiary)' }} />
          }
          onClick={() => setDonateOpen(true)}
        />
      </InsetGroupedList>

      {/* 赞赏码抽屉 */}
      <BottomSheet
        open={donateOpen}
        onClose={() => setDonateOpen(false)}
        title="赞赏支持 · 公益维护"
        subtitle="河科汇完全免费、无广告，赞赏仅用于域名与云存储等维护成本"
      >
        <div className="flex flex-col items-center pb-2">
          <div
            className="rounded-[22px] bg-white p-3 shadow-lg ring-1 ring-black/5"
            style={{ boxShadow: 'var(--hig-shadow-card)' }}
          >
            <img
              src={donateQrUrl}
              alt="deepsleep 的赞赏码"
              className="h-60 w-60 rounded-xl object-contain"
              draggable={false}
            />
          </div>
          <div className="mt-3 text-[14px] font-semibold">deepsleep 的赞赏码</div>
          <ol
            className="mt-3 w-full list-decimal space-y-1 rounded-2xl py-3 pr-4 pl-8 text-[12.5px] leading-relaxed"
            style={{
              backgroundColor: 'var(--hig-fill-pill)',
              color: 'var(--hig-text-secondary)',
            }}
          >
            <li>按手机截图键保存本页面（或用另一部设备直接扫码）。</li>
            <li>打开微信「扫一扫」，点右上角「相册」选择刚才的截图。</li>
            <li>金额随意，感谢你对河科汇公益维护的支持。</li>
          </ol>
        </div>
      </BottomSheet>

      {/* 收藏夹抽屉 */}
      <BottomSheet
        open={favoritesOpen}
        onClose={() => setFavoritesOpen(false)}
        title="我的本地收藏"
        subtitle={`共 ${resolvedFavorites.length} 条本地收藏`}
      >
        {resolvedFavorites.length === 0 ? (
          <div className="py-12 text-center text-[13.5px]" style={{ color: 'var(--hig-text-secondary)' }}>
            还没有收藏内容，可在「资料」或「AI 专区」中点击星标/书签保存。
          </div>
        ) : (
          <div className="space-y-2.5">
            {resolvedFavorites.map(({ fav, title, sub, item, missing }) => {
              const Icon = fav.type === 'resource' ? BookOpen : Sparkles;
              return (
                <div
                  key={`${fav.type}-${fav.id}`}
                  className="flex items-center gap-3 rounded-2xl p-3"
                  style={{ backgroundColor: 'var(--hig-fill-pill)' }}
                >
                  <Icon className="h-4 w-4 shrink-0" style={{ color: 'var(--hig-accent)' }} />
                  <button
                    type="button"
                    disabled={missing}
                    className="min-w-0 flex-1 text-left disabled:opacity-60"
                    onClick={() => {
                      if (!item) return;
                      setFavoritesOpen(false);
                      if (fav.type === 'resource') onOpenResource(item as ResourceItem);
                      else onOpenAiNews(item as AiNewsItem);
                    }}
                  >
                    <div className="truncate text-[14px] font-medium">{title}</div>
                    <div className="truncate text-[12px]" style={{ color: 'var(--hig-text-secondary)' }}>
                      {sub}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(fav.id, fav.type)}
                    className="p-1.5"
                    style={{ color: 'var(--hig-accent)' }}
                    aria-label="取消收藏"
                  >
                    <Star className="h-4 w-4" fill="currentColor" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </BottomSheet>

      {/* 清除缓存确认抽屉 */}
      <BottomSheet
        open={clearConfirmOpen}
        onClose={() => setClearConfirmOpen(false)}
        title="清除本地目录缓存"
        subtitle="将删除已缓存的 catalog.json 与 ETag，并恢复为内置初始快照（不会删除您的收藏与 GPA 成绩）。"
      >
        <div className="flex gap-3 pt-2">
          <button
            type="button"
            onClick={() => setClearConfirmOpen(false)}
            className="flex-1 rounded-xl py-3 text-[14.5px] font-semibold"
            style={{ backgroundColor: 'var(--hig-fill-pill)' }}
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => {
              onClearCache();
              setClearConfirmOpen(false);
              setActionFeedback('已清除本地缓存');
            }}
            className="flex-1 rounded-xl py-3 text-[14.5px] font-semibold text-white"
            style={{ backgroundColor: 'var(--hig-accent)' }}
          >
            确认清除
          </button>
        </div>
      </BottomSheet>
    </div>
  );
};
