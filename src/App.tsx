import { useState } from 'react';
import { ExternalLink, ShieldCheck, Sparkles, Star, X } from 'lucide-react';
import { BottomSheet } from './components/hig/BottomSheet';
import { GlassTabBar } from './components/hig/GlassTabBar';
import { ImageLightbox } from './components/hig/ImageLightbox';
import { DocumentPreviewSheet } from './components/preview/DocumentPreviewSheet';
import { openExternalUrl } from './native/browser';
import { DiscoverPage } from './pages/DiscoverPage';
import { HomePage } from './pages/HomePage';
import { ProfilePage } from './pages/ProfilePage';
import { ResourcesPage } from './pages/ResourcesPage';
import type { ResourcesSubTab } from './pages/ResourcesPage';
import { useAppStore } from './store/useAppStore';
import { useFavorites } from './store/useFavorites';
import { useGpaStore } from './store/useGpaStore';
import { usePreferences } from './store/usePreferences';
import type { AiNewsItem, AnnouncementItem, JobItem, ResourceItem } from './types/catalog';
import type { TabKey } from './types/settings';

export type DiscoverSubTab = 'jobs' | 'ai' | 'gpa';

export function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const [resourcesInitialSection, setResourcesInitialSection] = useState<ResourcesSubTab>('study');
  const [discoverInitialModule, setDiscoverInitialModule] = useState<DiscoverSubTab>('jobs');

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

  // 全局详情抽屉状态
  const [selectedAnnouncement, setSelectedAnnouncement] = useState<AnnouncementItem | null>(null);
  const [selectedResource, setSelectedResource] = useState<ResourceItem | null>(null);
  const [selectedJob, setSelectedJob] = useState<JobItem | null>(null);
  const [selectedAiNews, setSelectedAiNews] = useState<AiNewsItem | null>(null);
  const [lightboxJob, setLightboxJob] = useState<JobItem | null>(null);

  const navigateToResources = (section: ResourcesSubTab = 'study') => {
    setResourcesInitialSection(section);
    setActiveTab('resources');
  };

  const navigateToDiscover = (module: DiscoverSubTab) => {
    setDiscoverInitialModule(module);
    setActiveTab('discover');
  };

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
            onOpenJob={setSelectedJob}
            onOpenAiNews={setSelectedAiNews}
            onNavigateResources={navigateToResources}
            onNavigateDiscover={navigateToDiscover}
          />
        )}

        {activeTab === 'resources' && (
          <ResourcesPage
            key={resourcesInitialSection}
            initialSection={resourcesInitialSection}
            resources={appStore.catalog.resources}
            aiNews={appStore.catalog.aiNews}
            isFavorited={isFavorited}
            onToggleFavorite={(id, type) => toggleFavorite(id, type)}
            onOpenResource={setSelectedResource}
            onOpenAiNews={setSelectedAiNews}
          />
        )}

        {activeTab === 'discover' && (
          <DiscoverPage
            key={discoverInitialModule}
            initialModule={discoverInitialModule}
            jobs={appStore.catalog.jobs}
            aiNews={appStore.catalog.aiNews}
            isFavorited={isFavorited}
            onToggleFavorite={(id, type) => toggleFavorite(id, type)}
            onOpenJob={setSelectedJob}
            onOpenJobLicense={setLightboxJob}
            onOpenAiNews={setSelectedAiNews}
            gpaState={gpaState}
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
            onOpenJob={setSelectedJob}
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

      {/* 兼职详情抽屉 */}
      <BottomSheet
        open={Boolean(selectedJob)}
        onClose={() => setSelectedJob(null)}
        title={selectedJob?.title}
        subtitle={
          selectedJob
            ? `${selectedJob.company} · ${selectedJob.tier} 级认证 · ${selectedJob.publishedAt}`
            : undefined
        }
        headerRight={
          selectedJob && (
            <button
              type="button"
              onClick={() => toggleFavorite(selectedJob.id, 'job')}
              className="flex h-8 w-8 items-center justify-center rounded-full"
              style={{
                backgroundColor: isFavorited(selectedJob.id)
                  ? 'var(--hig-accent-soft)'
                  : 'var(--hig-fill-pill)',
                color: isFavorited(selectedJob.id)
                  ? 'var(--hig-accent)'
                  : 'var(--hig-text-secondary)',
              }}
              aria-label="收藏兼职"
            >
              <Star
                className="h-4 w-4"
                fill={isFavorited(selectedJob.id) ? 'currentColor' : 'none'}
              />
            </button>
          )
        }
      >
        {selectedJob && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl p-3" style={{ backgroundColor: 'var(--hig-fill-pill)' }}>
                <div className="text-[11.5px]" style={{ color: 'var(--hig-text-secondary)' }}>
                  薪资待遇
                </div>
                <div
                  className="tabular-nums mt-0.5 text-[15px] font-bold"
                  style={{ color: 'var(--hig-accent)' }}
                >
                  {selectedJob.salaryText}
                </div>
              </div>
              <div className="rounded-xl p-3" style={{ backgroundColor: 'var(--hig-fill-pill)' }}>
                <div className="text-[11.5px]" style={{ color: 'var(--hig-text-secondary)' }}>
                  结算方式
                </div>
                <div className="mt-0.5 text-[15px] font-semibold">{selectedJob.settlement}</div>
              </div>
            </div>

            <div className="space-y-2 text-[14px] leading-relaxed">
              <div>
                <span className="font-semibold">工作地点：</span>
                {selectedJob.location}
              </div>
              <div>
                <span className="font-semibold">工作时间：</span>
                <span className="tabular-nums">{selectedJob.workTime}</span>
              </div>
              <div>
                <span className="font-semibold">岗位内容：</span>
                {selectedJob.summary}
              </div>
              <div>
                <span className="font-semibold">应聘要求：</span>
                {selectedJob.requirements}
              </div>
              <div>
                <span className="font-semibold">联系方式：</span>
                {selectedJob.contact}
              </div>
            </div>

            <div
              className="rounded-xl p-3 text-[12.5px] leading-relaxed text-emerald-700 dark:text-emerald-300"
              style={{ backgroundColor: 'rgba(36, 138, 109, 0.12)' }}
            >
              {selectedJob.auditNote}
            </div>

            <button
              type="button"
              onClick={() => setLightboxJob(selectedJob)}
              className="flex w-full items-center justify-center gap-2 rounded-xl py-3 text-[14.5px] font-semibold"
              style={{
                backgroundColor: 'var(--hig-accent)',
                color: 'var(--hig-accent-contrast)',
              }}
            >
              <ShieldCheck className="h-4 w-4" />
              查看企业营业执照 / 资质核验原图
            </button>
          </div>
        )}
      </BottomSheet>

      {/* AI 前沿详情抽屉 */}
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
              aria-label="收藏资讯"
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

      {/* 企业营业执照 / 资质原图灯箱 */}
      <ImageLightbox
        open={Boolean(lightboxJob)}
        imageUrl={lightboxJob?.licenseImageUrl ?? ''}
        title={lightboxJob ? `${lightboxJob.company} · 资质核验原图` : ''}
        note={lightboxJob?.auditNote}
        onClose={() => setLightboxJob(null)}
        onOpenExternal={(url) => void openExternalUrl(url)}
      />
    </div>
  );
}

export default App;
