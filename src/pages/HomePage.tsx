import { useMemo, useState } from 'react';
import type { FC } from 'react';
import { Bell, BookOpen, Briefcase, ChevronRight, RefreshCw, Sparkles } from 'lucide-react';
import { SongSealLogo } from '../components/brand/SongSealLogo';
import { InsetGroupedList, InsetGroupedRow } from '../components/hig/InsetGroupedList';
import { SearchBar } from '../components/hig/SearchBar';
import type {
  AiNewsItem,
  AnnouncementItem,
  CampusCatalog,
  FeaturedItem,
  FeedItemType,
  JobItem,
  ResourceItem,
  UnifiedFeedEntry,
} from '../types/catalog';

interface HomePageProps {
  catalog: CampusCatalog;
  unifiedFeed: UnifiedFeedEntry[];
  syncing: boolean;
  syncStatusText: string;
  onManualSync: () => void;
  onOpenAnnouncement: (item: AnnouncementItem) => void;
  onOpenResource: (item: ResourceItem) => void;
  onOpenJob: (item: JobItem) => void;
  onOpenAiNews: (item: AiNewsItem) => void;
}

const FEED_FILTERS: readonly { key: 'all' | FeedItemType; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'announcement', label: '公告' },
  { key: 'resource', label: '资料' },
  { key: 'job', label: '兼职' },
  { key: 'ai', label: 'AI 前沿' },
];

const FEATURED_ACCENT_BG: Record<NonNullable<FeaturedItem['accentHint']>, string> = {
  vermilion: 'linear-gradient(135deg, #C83E37 0%, #9E2A2B 100%)',
  celadon: 'linear-gradient(135deg, #248A6D 0%, #196452 100%)',
  blue: 'linear-gradient(135deg, #007AFF 0%, #0051B3 100%)',
  amber: 'linear-gradient(135deg, #D97706 0%, #B45309 100%)',
  violet: 'linear-gradient(135deg, #8944AB 0%, #652B82 100%)',
};

function renderTypeBadge(type: FeedItemType) {
  switch (type) {
    case 'announcement':
      return { label: '公告', Icon: Bell, color: '#C83E37' };
    case 'resource':
      return { label: '资料', Icon: BookOpen, color: '#007AFF' };
    case 'job':
      return { label: '兼职', Icon: Briefcase, color: '#248A6D' };
    case 'ai':
      return { label: 'AI', Icon: Sparkles, color: '#8944AB' };
  }
}

export const HomePage: FC<HomePageProps> = ({
  catalog,
  unifiedFeed,
  syncing,
  syncStatusText,
  onManualSync,
  onOpenAnnouncement,
  onOpenResource,
  onOpenJob,
  onOpenAiNews,
}) => {
  const [query, setQuery] = useState('');
  const [feedFilter, setFeedFilter] = useState<'all' | FeedItemType>('all');

  const pinnedAnnouncements = useMemo(
    () => catalog.announcements.filter((item) => item.pinned),
    [catalog.announcements],
  );

  const openEntry = (entry: UnifiedFeedEntry) => {
    if (entry.type === 'announcement') onOpenAnnouncement(entry.raw as AnnouncementItem);
    else if (entry.type === 'resource') onOpenResource(entry.raw as ResourceItem);
    else if (entry.type === 'job') onOpenJob(entry.raw as JobItem);
    else onOpenAiNews(entry.raw as AiNewsItem);
  };

  const handleOpenFeatured = (feat: FeaturedItem) => {
    if (feat.targetType === 'resource') {
      const target = catalog.resources.find((r) => r.id === feat.targetId);
      if (target) onOpenResource(target);
    } else if (feat.targetType === 'job') {
      const target = catalog.jobs.find((j) => j.id === feat.targetId);
      if (target) onOpenJob(target);
    } else if (feat.targetType === 'ai') {
      const target = catalog.aiNews.find((a) => a.id === feat.targetId);
      if (target) onOpenAiNews(target);
    } else {
      const target = catalog.announcements.find((a) => a.id === feat.targetId);
      if (target) onOpenAnnouncement(target);
    }
  };

  const normalizedQuery = query.trim().toLowerCase();

  const filteredFeed = useMemo(() => {
    return unifiedFeed.filter((item) => {
      if (feedFilter !== 'all' && item.type !== feedFilter) return false;
      if (!normalizedQuery) return true;
      return (
        item.title.toLowerCase().includes(normalizedQuery) ||
        item.summary.toLowerCase().includes(normalizedQuery) ||
        item.badge.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [unifiedFeed, feedFilter, normalizedQuery]);

  return (
    <div className="space-y-5 pb-28">
      {/* 宋代印章品牌顶栏 */}
      <header className="hig-glass sticky top-0 z-30 border-b-[0.5px] safe-top-pad px-4 pb-3" style={{ borderColor: 'var(--hig-separator)' }}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <SongSealLogo size={42} className="shrink-0 shadow-sm" />
            <div className="min-w-0">
              <h1 className="text-[20px] font-bold tracking-tight leading-tight">河科汇</h1>
              <p className="text-[12px] tracking-wide" style={{ color: 'var(--hig-text-secondary)' }}>
                知其所来，明其所往
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onManualSync}
            disabled={syncing}
            className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium transition-opacity active:opacity-70"
            style={{
              backgroundColor: 'var(--hig-fill-pill)',
              color: 'var(--hig-text-secondary)',
            }}
            title={syncStatusText}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span className="max-w-[96px] truncate">{syncing ? '同步中' : '同步目录'}</span>
          </button>
        </div>

        <div className="mt-3">
          <SearchBar value={query} onChange={setQuery} />
        </div>
      </header>

      {/* 搜索未激活时展示本周精选与置顶公告 */}
      {!normalizedQuery && (
        <>
          {/* 本周精选横滑卡片 */}
          <section className="space-y-2.5">
            <div className="flex items-baseline justify-between px-5">
              <h2 className="text-[17px] font-bold tracking-tight">本周精选</h2>
              <span className="tabular-nums text-[12px]" style={{ color: 'var(--hig-text-tertiary)' }}>
                {catalog.featured.length} 项推荐
              </span>
            </div>
            <div className="no-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1">
              {catalog.featured.map((feat) => (
                <button
                  key={feat.id}
                  type="button"
                  onClick={() => handleOpenFeatured(feat)}
                  className="w-[82%] max-w-[320px] shrink-0 snap-start rounded-[18px] p-4 text-left text-white shadow-sm transition-transform active:scale-[0.98]"
                  style={{
                    background: FEATURED_ACCENT_BG[feat.accentHint ?? 'vermilion'],
                  }}
                >
                  <span className="inline-block rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide">
                    {feat.tag}
                  </span>
                  <h3 className="mt-2.5 text-[16px] font-bold leading-snug line-clamp-2">
                    {feat.title}
                  </h3>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-white/85 line-clamp-2">
                    {feat.subtitle}
                  </p>
                </button>
              ))}
            </div>
          </section>

          {/* 置顶公告列表 */}
          {pinnedAnnouncements.length > 0 && (
            <InsetGroupedList header="置顶公告">
              {pinnedAnnouncements.map((ann, idx) => (
                <InsetGroupedRow
                  key={ann.id}
                  showDivider={idx < pinnedAnnouncements.length - 1}
                  icon={
                    <div
                      className="flex h-8 w-8 items-center justify-center rounded-lg"
                      style={{
                        backgroundColor: 'var(--hig-accent-soft)',
                        color: 'var(--hig-accent)',
                      }}
                    >
                      <Bell className="h-4 w-4" />
                    </div>
                  }
                  title={ann.title}
                  subtitle={
                    <span className="tabular-nums">
                      {ann.department} · {ann.publishedAt}
                    </span>
                  }
                  trailing={
                    <ChevronRight className="h-4 w-4" style={{ color: 'var(--hig-text-tertiary)' }} />
                  }
                  onClick={() => onOpenAnnouncement(ann)}
                />
              ))}
            </InsetGroupedList>
          )}
        </>
      )}

      {/* 最新动态聚合流 */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-5">
          <h2 className="text-[17px] font-bold tracking-tight">
            {normalizedQuery ? `搜索结果（${filteredFeed.length}）` : '最新动态'}
          </h2>
          <span className="tabular-nums text-[12px]" style={{ color: 'var(--hig-text-tertiary)' }}>
            共 {filteredFeed.length} 条
          </span>
        </div>

        <div className="no-scrollbar flex gap-2 overflow-x-auto px-4">
          {FEED_FILTERS.map((f) => {
            const active = feedFilter === f.key;
            return (
              <button
                key={f.key}
                type="button"
                onClick={() => setFeedFilter(f.key)}
                className="shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors"
                style={{
                  backgroundColor: active ? 'var(--hig-accent)' : 'var(--hig-fill-pill)',
                  color: active ? 'var(--hig-accent-contrast)' : 'var(--hig-text-secondary)',
                }}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        {filteredFeed.length === 0 ? (
          <div className="px-4 py-10 text-center text-[13.5px]" style={{ color: 'var(--hig-text-secondary)' }}>
            没有找到匹配的校园动态，试试更换关键词或筛选条件。
          </div>
        ) : (
          <InsetGroupedList>
            {filteredFeed.map((entry, idx) => {
              const { label, Icon, color } = renderTypeBadge(entry.type);
              return (
                <InsetGroupedRow
                  key={`${entry.type}-${entry.id}`}
                  showDivider={idx < filteredFeed.length - 1}
                  icon={
                    <div
                      className="flex h-9 w-9 items-center justify-center rounded-xl text-white"
                      style={{ backgroundColor: color }}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                  }
                  title={entry.title}
                  subtitle={
                    <div className="space-y-1">
                      <p className="line-clamp-2">{entry.summary}</p>
                      <div className="flex items-center gap-2 text-[11.5px]" style={{ color: 'var(--hig-text-tertiary)' }}>
                        <span className="font-medium" style={{ color }}>
                          {label}
                        </span>
                        <span>·</span>
                        <span className="truncate">{entry.badge}</span>
                        <span>·</span>
                        <span className="tabular-nums shrink-0">{entry.publishedAt}</span>
                      </div>
                    </div>
                  }
                  trailing={
                    <ChevronRight className="h-4 w-4" style={{ color: 'var(--hig-text-tertiary)' }} />
                  }
                  onClick={() => openEntry(entry)}
                />
              );
            })}
          </InsetGroupedList>
        )}
      </section>
    </div>
  );
};
