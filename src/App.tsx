import { useState } from 'react';
import { ExternalLink, Sparkles, Star, X } from 'lucide-react';
import { GpaCalculatorSheet } from './components/gpa/GpaCalculatorSheet';
import { BottomSheet } from './components/hig/BottomSheet';
import { GlassTabBar } from './components/hig/GlassTabBar';
import { DocumentPreviewSheet } from './components/preview/DocumentPreviewSheet';
import { openExternalUrl } from './native/browser';
import { AiZonePage } from './pages/AiZonePage';
import { HomePage } from './pages/HomePage';
import { ProfilePage } from './pages/ProfilePage';
import { ResourcesPage } from './pages/ResourcesPage';
import { useAppStore } from './store/useAppStore';
import { useFavorites } from './store/useFavorites';
import { useGpaStore } from './store/useGpaStore';
import { usePreferences } from './store/usePreferences';
import type { AiNewsItem, AnnouncementItem, ResourceItem } from './types/catalog';
import type { TabKey } from './types/settings';

export function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const [gpaOpen, setGpaOpen] = useState(false);

  const {
    prefs,
    resolvedTheme,
    setTheme,
    setAccent,
    setFont,
    setTextSize,
    setNotificationsEnabled,
  } = usePreferences();

  const { favorites, isFavorited, toggleFavorite } = useFavorites();
  const gpaState = useGpaStore();
  const appStore = useAppStore(prefs.notificationsEnabled);

  const [selectedAnnouncement, setSelectedAnnouncement] = useState<AnnouncementItem | null>(null);
  const [selectedResource, setSelectedResource] = useState<ResourceItem | null>(null);
  const [selectedAiNews, setSelectedAiNews] = useState<AiNewsItem | null>(null);

  return (
    <div className="min-h-screen">
      <GlassTabBar
        activeTab={activeTab}
        onChange={setActiveTab}
        resolvedTheme={resolvedTheme}
        onToggleTheme={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
        syncing={appStore.syncing}
        onManualSync={() => void appStore.performSync({ force: true })}
      />

      {/* 应用内自动热更新液态玻璃浮条 */}
      {appStore.pendingOta && (
        <div className="hig-page-enter sticky top-[62px] z-30 mx-auto max-w-2xl px-4 pt-2 md:top-[64px]">
          <div
            className="hig-glass flex items-center justify-between gap-3 rounded-2xl border-[0.5px] px-3.5 py-2.5 shadow-lg"
            style={{
              borderColor: 'var(--hig-accent)',
              boxShadow: 'var(--hig-shadow-card)',
            }}
          >
            <div className="flex min-w-0 items-center gap-2">
              <Sparkles className="h-4 w-4 shrink-0" style={{ color: 'var(--hig-accent)' }} />
              <div className="min-w-0">
                <div className="truncate text-[13px] font-semibold">
                  新版本 v{appStore.pendingOta.version} 已自动下载就绪
                </div>
                <div className="truncate text-[11.5px]" style={{ color: 'var(--hig-text-secondary)' }}>
                  {appStore.pendingOta.notes}
                </div>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => void appStore.applyPendingOtaNow()}
                className="rounded-full px-3 py-1 text-[12px] font-semibold text-white active:scale-95"
                style={{ backgroundColor: 'var(--hig-accent)' }}
              >
                立即更新
              </button>
              <button
                type="button"
                onClick={appStore.dismissPendingOta}
                className="p-1"
                style={{ color: 'var(--hig-text-tertiary)' }}
                aria-label="稍后更新"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-6xl md:px-4 md:pt-4 lg:px-6">
        <div key={activeTab} className="hig-page-enter">
          {activeTab === 'home' && (
            <HomePage
              catalog={appStore.catalog}
              unifiedFeed={appStore.unifiedFeed}
              syncing={appStore.syncing}
              syncStatusText={appStore.syncStatusText}
              isFavorited={isFavorited}
              onToggleFavorite={toggleFavorite}
              onManualSync={() => void appStore.performSync({ force: true })}
              onOpenAnnouncement={setSelectedAnnouncement}
              onOpenResource={setSelectedResource}
              onOpenAiNews={setSelectedAiNews}
              onNavigateResources={() => setActiveTab('resources')}
              onNavigateAiZone={() => setActiveTab('ai')}
              onOpenGpaCalculator={() => setGpaOpen(true)}
            />
          )}

          {activeTab === 'resources' && (
            <ResourcesPage
              resources={appStore.catalog.resources}
              isFavorited={isFavorited}
              onToggleFavorite={(id) => toggleFavorite(id, 'resource')}
              onOpenResource={setSelectedResource}
            />
          )}

          {activeTab === 'ai' && (
            <AiZonePage
              aiNews={appStore.catalog.aiNews}
              isFavorited={isFavorited}
              onToggleFavorite={(id) => toggleFavorite(id, 'ai')}
              onOpenAiNews={setSelectedAiNews}
            />
          )}

          {activeTab === 'profile' && (
            <ProfilePage
              catalog={appStore.catalog}
              prefs={prefs}
              onSetTheme={setTheme}
              onSetAccent={setAccent}
              onSetFont={setFont}
              onSetTextSize={setTextSize}
              onSetNotifications={setNotificationsEnabled}
              favorites={favorites}
              onToggleFavorite={toggleFavorite}
              onOpenResource={setSelectedResource}
              onOpenAiNews={setSelectedAiNews}
              syncing={appStore.syncing}
              syncedAt={appStore.syncedAt}
              etag={appStore.etag}
              cacheBytes={appStore.cacheBytes}
              syncStatusText={appStore.syncStatusText}
              onForceSync={async () => {
                await appStore.performSync({ force: true });
              }}
              onClearCache={appStore.clearCacheAndReload}
            />
          )}
        </div>
      </main>

      {/* GPA 计算器全局抽屉 */}
      <GpaCalculatorSheet
        open={gpaOpen}
        onClose={() => setGpaOpen(false)}
        gpaState={gpaState}
      />

      {/* 公告阅读抽屉 */}
      <BottomSheet
        open={Boolean(selectedAnnouncement)}
        onClose={() => setSelectedAnnouncement(null)}
        title={selectedAnnouncement?.title}
        subtitle={
          selectedAnnouncement
            ? `${selectedAnnouncement.department} · ${selectedAnnouncement.category} · ${selectedAnnouncement.publishedAt}`
            : undefined
        }
      >
        {selectedAnnouncement && (
          <div className="space-y-4">
            <div className="whitespace-pre-wrap text-[14.5px] leading-relaxed">
              {selectedAnnouncement.content}
            </div>
            {selectedAnnouncement.sourceUrl && (
              <button
                type="button"
                onClick={() => void openExternalUrl(selectedAnnouncement.sourceUrl!)}
                className="flex w-full items-center justify-center gap-2 rounded-xl py-3 text-[14.5px] font-semibold"
                style={{
                  backgroundColor: 'var(--hig-fill-pill)',
                  color: 'var(--hig-accent)',
                }}
              >
                <ExternalLink className="h-4 w-4" />
                在系统浏览器查看原文链接
              </button>
            )}
          </div>
        )}
      </BottomSheet>

      {/* 学习资料预览与 R2 下载抽屉 */}
      <DocumentPreviewSheet
        resource={selectedResource}
        isFavorited={selectedResource ? isFavorited(selectedResource.id) : false}
        onToggleFavorite={(id) => toggleFavorite(id, 'resource')}
        onClose={() => setSelectedResource(null)}
      />

      {/* AI 知识详情抽屉 */}
      <BottomSheet
        open={Boolean(selectedAiNews)}
        onClose={() => setSelectedAiNews(null)}
        title={selectedAiNews?.title}
        subtitle={
          selectedAiNews
            ? `${selectedAiNews.category} · ${selectedAiNews.sourceName} · ${selectedAiNews.publishedAt}`
            : undefined
        }
        headerRight={
          selectedAiNews && (
            <button
              type="button"
              onClick={() => toggleFavorite(selectedAiNews.id, 'ai')}
              className="flex h-8 w-8 items-center justify-center rounded-full"
              style={{
                backgroundColor: isFavorited(selectedAiNews.id)
                  ? 'var(--hig-accent-soft)'
                  : 'var(--hig-fill-pill)',
                color: isFavorited(selectedAiNews.id)
                  ? 'var(--hig-accent)'
                  : 'var(--hig-text-secondary)',
              }}
              aria-label="收藏 AI 知识"
            >
              <Star
                className="h-4 w-4"
                fill={isFavorited(selectedAiNews.id) ? 'currentColor' : 'none'}
              />
            </button>
          )
        }
      >
        {selectedAiNews && (
          <div className="space-y-4">
            <div
              className="rounded-2xl p-3.5 space-y-1.5"
              style={{ backgroundColor: 'var(--hig-fill-pill)' }}
            >
              <div className="text-[12px] font-semibold" style={{ color: 'var(--hig-accent)' }}>
                核心要点
              </div>
              <ul className="list-disc space-y-1 pl-4 text-[13px] leading-relaxed">
                {selectedAiNews.keyPoints.map((pt) => (
                  <li key={pt}>{pt}</li>
                ))}
              </ul>
            </div>

            <div className="whitespace-pre-wrap text-[14.5px] leading-relaxed">
              {selectedAiNews.content}
            </div>

            <button
              type="button"
              onClick={() => void openExternalUrl(selectedAiNews.sourceUrl)}
              className="flex w-full items-center justify-center gap-2 rounded-xl py-3 text-[14.5px] font-semibold"
              style={{
                backgroundColor: 'var(--hig-fill-pill)',
                color: 'var(--hig-accent)',
              }}
            >
              <ExternalLink className="h-4 w-4" />
              在系统浏览器阅读来源原文
            </button>
          </div>
        )}
      </BottomSheet>
    </div>
  );
}

export default App;
