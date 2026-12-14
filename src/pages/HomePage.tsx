import { useMemo, useState } from 'react';
import type { FC } from 'react';
import {
  ArrowRight,
  Bookmark,
  BookOpen,
  Calculator,
  CheckCircle2,
  ChevronRight,
  FileText,
  Flame,
  Megaphone,
  Search,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { formatBytes } from '../components/preview/DocumentPreviewSheet';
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
  isFavorited: (id: string) => boolean;
  onToggleFavorite: (id: string, type: 'resource' | 'job' | 'ai') => void;
  onManualSync: () => void;
  onOpenAnnouncement: (item: AnnouncementItem) => void;
  onOpenResource: (item: ResourceItem) => void;
  onOpenJob: (item: JobItem) => void;
  onOpenAiNews: (item: AiNewsItem) => void;
  onNavigateResources: () => void;
  onNavigateDiscover: (module: 'jobs' | 'ai' | 'gpa') => void;
}

const FEED_FILTERS: readonly { key: 'all' | FeedItemType; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'resource', label: '资料' },
  { key: 'ai', label: 'AI' },
  { key: 'job', label: '兼职' },
  { key: 'announcement', label: '公告' },
];

const HOT_KEYWORDS: readonly string[] = [
  '高等数学',
  'AI工具',
  '数据结构',
  '大学物理',
  '四六级',
  '寒假',
];

const TYPE_STYLE: Record<FeedItemType, { label: string; dotColor: string }> = {
  announcement: { label: '校园公告', dotColor: '#C83E37' },
  resource: { label: '学习资料', dotColor: '#2563EB' },
  job: { label: '兼职认证', dotColor: '#248A6D' },
  ai: { label: 'AI 前沿', dotColor: '#8944AB' },
};

const FEATURED_ACCENT_BG: Record<NonNullable<FeaturedItem['accentHint']>, string> = {
  vermilion: 'linear-gradient(135deg, #C83E37 0%, #9E2A2B 100%)',
  celadon: 'linear-gradient(135deg, #248A6D 0%, #196452 100%)',
  blue: 'linear-gradient(135deg, #007AFF 0%, #0051B3 100%)',
  amber: 'linear-gradient(135deg, #D97706 0%, #B45309 100%)',
  violet: 'linear-gradient(135deg, #8944AB 0%, #652B82 100%)',
};

function formatTodayLabel(): string {
  const now = new Date();
  const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  return `${now.getMonth() + 1} 月 ${now.getDate()} 日 · ${weekdays[now.getDay()]}`;
}

export const HomePage: FC<HomePageProps> = ({
  catalog,
  unifiedFeed,
  isFavorited,
  onToggleFavorite,
  onOpenAnnouncement,
  onOpenResource,
  onOpenJob,
  onOpenAiNews,
  onNavigateResources,
  onNavigateDiscover,
}) => {
  const [query, setQuery] = useState('');
  const [feedFilter, setFeedFilter] = useState<'all' | FeedItemType>('all');

  const todayLabel = useMemo(() => formatTodayLabel(), []);
  const pinnedAnnouncements = useMemo(
    () => catalog.announcements.filter((item) => item.pinned),
    [catalog.announcements],
  );
  const topPinned = pinnedAnnouncements[0] ?? catalog.announcements[0];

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

  const latestFeedSlice = normalizedQuery ? filteredFeed : filteredFeed.slice(0, 6);
  const aiHighlight = catalog.aiNews.slice(0, 3);
  const latestResources = catalog.resources.slice(0, 6);

  return (
    <div className="space-y-4 pt-3.5 pb-28 md:space-y-5 md:pt-0 md:pb-12">
      {/* Hero 搜索横幅卡片（手机紧凑圆角卡片 + 桌面宽画布） */}
      <section className="px-4 md:px-0">
        <div
          className="rounded-[22px] border-[0.5px] p-5 md:p-7"
          style={{
            backgroundColor: 'var(--hig-bg-card)',
            borderColor: 'var(--hig-separator)',
            boxShadow: 'var(--hig-shadow-card)',
          }}
        >
          <div className="tabular-nums text-[12px] font-medium" style={{ color: 'var(--hig-text-secondary)' }}>
            {todayLabel}
          </div>
          <h1
            className="mt-1.5 text-[24px] font-bold tracking-wide md:text-[30px]"
            style={{ fontFamily: "'Noto Serif SC', 'Songti SC', serif" }}
          >
            知其所来，明其所往
          </h1>

          {/* 搜索框（手机端纯搜索框，平板/桌面端右侧并排入口按钮） */}
          <div className="mt-4 flex items-center gap-2.5">
            <div
              className="flex flex-1 items-center gap-2.5 rounded-[14px] px-3.5 py-2.5"
              style={{ backgroundColor: 'var(--hig-fill-pill)' }}
            >
              <Search className="h-4 w-4 shrink-0" style={{ color: 'var(--hig-text-secondary)' }} />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索课程资料、AI 前沿"
                className="w-full bg-transparent text-[14.5px] outline-none placeholder:text-[var(--hig-text-tertiary)]"
                style={{ color: 'var(--hig-text-primary)' }}
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full"
                  style={{
                    backgroundColor: 'var(--hig-text-tertiary)',
                    color: 'var(--hig-bg-card)',
                  }}
                  aria-label="清空搜索"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onNavigateResources}
              className="hidden shrink-0 items-center justify-center gap-1.5 rounded-[14px] px-5 py-2.5 text-[14px] font-semibold text-white transition-opacity active:opacity-80 sm:inline-flex"
              style={{ backgroundColor: 'var(--hig-accent)' }}
            >
              <span>浏览资料库</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          {/* 热门检索词：单行横向滚动胶囊 */}
          <div className="no-scrollbar mt-3.5 flex flex-nowrap items-center gap-2 overflow-x-auto">
            <span className="shrink-0 text-[12px]" style={{ color: 'var(--hig-text-tertiary)' }}>
              热门：
            </span>
            {HOT_KEYWORDS.map((kw) => (
              <button
                key={kw}
                type="button"
                onClick={() => setQuery(kw)}
                className="shrink-0 rounded-full px-3 py-1 text-[12px] font-medium transition-opacity hover:opacity-80"
                style={{
                  backgroundColor: 'var(--hig-fill-pill)',
                  color: 'var(--hig-text-secondary)',
                }}
              >
                {kw}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 未搜索时展示高亮公告条与本周精选 */}
      {!normalizedQuery && (
        <>
          {/* 高亮置顶公告条（对齐截图深蓝微光公告卡片） */}
          {topPinned && (
            <section className="px-4 md:px-0">
              <button
                type="button"
                onClick={() => onOpenAnnouncement(topPinned)}
                className="flex w-full items-start gap-3.5 rounded-[22px] border-[0.5px] p-4 text-left transition-transform active:scale-[0.995]"
                style={{
                  borderColor: 'rgba(59, 130, 246, 0.35)',
                  backgroundColor: 'rgba(37, 99, 235, 0.11)',
                }}
              >
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white shadow-sm">
                  <Megaphone className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-blue-600 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                      站主公告
                    </span>
                    <span className="text-[15px] font-bold leading-snug">
                      {topPinned.title}
                    </span>
                  </div>
                  <div className="tabular-nums mt-1 text-[11.5px]" style={{ color: 'var(--hig-text-secondary)' }}>
                    {topPinned.publishedAt} · {topPinned.department}
                  </div>
                  <p className="mt-1.5 text-[13px] leading-relaxed line-clamp-2" style={{ color: 'var(--hig-text-primary)', opacity: 0.88 }}>
                    {topPinned.summary}
                  </p>
                </div>
              </button>
            </section>
          )}

          {/* 最新动态紧凑列表 + GPA 计算器快捷入口 */}
          <section className="px-4 md:px-0">
            <div
              className="overflow-hidden rounded-[22px] border-[0.5px]"
              style={{
                backgroundColor: 'var(--hig-bg-card)',
                borderColor: 'var(--hig-separator)',
                boxShadow: 'var(--hig-shadow-card)',
              }}
            >
              <div
                className="space-y-2.5 border-b-[0.5px] px-4 py-3.5 md:flex md:items-center md:justify-between md:space-y-0"
                style={{ borderColor: 'var(--hig-separator)' }}
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="flex items-center gap-1.5 text-[15px] font-bold">
                    <Flame className="h-4 w-4 text-rose-500" />
                    <span>最新动态</span>
                  </div>
                  <div
                    className="no-scrollbar flex items-center gap-0.5 overflow-x-auto rounded-xl p-0.5"
                    style={{ backgroundColor: 'var(--hig-fill-pill)' }}
                  >
                    {FEED_FILTERS.map((f) => {
                      const active = feedFilter === f.key;
                      return (
                        <button
                          key={f.key}
                          type="button"
                          onClick={() => setFeedFilter(f.key)}
                          className="shrink-0 rounded-[9px] px-2.5 py-1 text-[12px] font-medium transition-colors"
                          style={{
                            backgroundColor: active ? 'var(--hig-segment-thumb)' : 'transparent',
                            color: active ? 'var(--hig-text-primary)' : 'var(--hig-text-secondary)',
                          }}
                        >
                          {f.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => onNavigateDiscover('gpa')}
                    className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12.5px] font-medium transition-opacity hover:opacity-80"
                    style={{
                      backgroundColor: 'var(--hig-fill-pill)',
                      color: 'var(--hig-text-primary)',
                    }}
                  >
                    <Calculator className="h-3.5 w-3.5" style={{ color: 'var(--hig-text-secondary)' }} />
                    <span>GPA 计算器</span>
                  </button>
                </div>
              </div>

              <div>
                {latestFeedSlice.map((entry, idx) => {
                  const style = TYPE_STYLE[entry.type];
                  return (
                    <button
                      key={`${entry.type}-${entry.id}`}
                      type="button"
                      onClick={() => openEntry(entry)}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--hig-fill-press)] active:bg-[var(--hig-fill-press)]"
                      style={{
                        borderBottom:
                          idx < latestFeedSlice.length - 1
                            ? '0.5px solid var(--hig-separator)'
                            : 'none',
                      }}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <span
                          className="h-1.5 w-1.5 shrink-0 rounded-full"
                          style={{ backgroundColor: style.dotColor }}
                        />
                        <span
                          className="shrink-0 text-[12px] font-semibold"
                          style={{ color: style.dotColor }}
                        >
                          {style.label}
                        </span>
                        <span className="truncate text-[14px] font-medium">
                          {entry.title}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1 text-[12px]" style={{ color: 'var(--hig-text-tertiary)' }}>
                        <span className="tabular-nums">{entry.publishedAt.slice(5)}</span>
                        <ChevronRight className="h-3.5 w-3.5" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* 本周精选：手机横滑，平板/桌面 3 列 */}
          <section className="space-y-2.5">
            <div className="flex items-baseline justify-between px-4 md:px-1">
              <h2 className="text-[17px] font-bold tracking-tight">本周精选</h2>
              <span className="tabular-nums text-[12px]" style={{ color: 'var(--hig-text-tertiary)' }}>
                {catalog.featured.length} 项推荐
              </span>
            </div>
            <div className="no-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 md:grid md:grid-cols-3 md:overflow-visible md:px-0">
              {catalog.featured.map((feat) => (
                <button
                  key={feat.id}
                  type="button"
                  onClick={() => handleOpenFeatured(feat)}
                  className="w-[82%] max-w-[340px] shrink-0 snap-start rounded-[18px] p-4 text-left text-white shadow-sm transition-transform active:scale-[0.98] md:w-full md:max-w-none"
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

          {/* AI 前沿精选（对齐图 2 卡片风格：分类徽标 + 已核实 + 要点高亮条） */}
          <section className="space-y-3 px-4 md:px-0">
            <div className="flex items-end justify-between">
              <div>
                <div className="flex items-center gap-1.5 text-[17px] font-bold">
                  <Sparkles className="h-4 w-4 text-purple-500" />
                  <span>AI 前沿精选</span>
                </div>
                <p className="mt-0.5 text-[12px]" style={{ color: 'var(--hig-text-secondary)' }}>
                  大模型动态、科研提效工具与校园 AI 实践
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateDiscover('ai')}
                className="inline-flex items-center gap-0.5 text-[13px] font-medium"
                style={{ color: 'var(--hig-accent)' }}
              >
                进入 AI 前沿 <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {aiHighlight.map((item) => {
                const fav = isFavorited(item.id);
                return (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between rounded-[20px] border-[0.5px] p-4 transition-transform active:scale-[0.99]"
                    style={{
                      backgroundColor: 'var(--hig-bg-card)',
                      borderColor: 'var(--hig-separator)',
                      boxShadow: 'var(--hig-shadow-card)',
                    }}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                            style={{
                              backgroundColor: 'rgba(139, 92, 246, 0.16)',
                              color: '#A78BFA',
                            }}
                          >
                            <Sparkles className="h-3 w-3" />
                            {item.category}
                          </span>
                          <span
                            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
                            style={{
                              backgroundColor: 'rgba(16, 185, 129, 0.14)',
                              color: '#10B981',
                            }}
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            已核实
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onToggleFavorite(item.id, 'ai')}
                          className="p-1"
                          style={{ color: fav ? 'var(--hig-accent)' : 'var(--hig-text-tertiary)' }}
                          aria-label="收藏 AI 资讯"
                        >
                          <Bookmark className="h-4 w-4" fill={fav ? 'currentColor' : 'none'} />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => onOpenAiNews(item)}
                        className="mt-2.5 w-full text-left"
                      >
                        <h3 className="text-[16px] font-bold leading-snug line-clamp-2">
                          {item.title}
                        </h3>
                        <p
                          className="mt-1.5 text-[12.5px] leading-relaxed line-clamp-2"
                          style={{ color: 'var(--hig-text-secondary)' }}
                        >
                          {item.summary}
                        </p>
                        {item.keyPoints[0] && (
                          <div
                            className="mt-2.5 rounded-xl px-3 py-2 text-[12px] leading-snug line-clamp-2"
                            style={{
                              backgroundColor: 'rgba(139, 92, 246, 0.11)',
                              color: 'var(--hig-text-primary)',
                            }}
                          >
                            {item.keyPoints[0]}
                          </div>
                        )}
                      </button>
                    </div>

                    <div
                      className="tabular-nums mt-3 flex items-center justify-between pt-2 text-[11.5px]"
                      style={{ color: 'var(--hig-text-tertiary)' }}
                    >
                      <span>{item.sourceName}</span>
                      <span>{item.publishedAt}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 最新学习资料（手机 1 列 / 平板 2 列 / 桌面 3 列） */}
          <section className="space-y-3 px-4 md:px-0">
            <div className="flex items-end justify-between">
              <div>
                <div className="flex items-center gap-1.5 text-[17px] font-bold">
                  <BookOpen className="h-4 w-4" style={{ color: 'var(--hig-accent)' }} />
                  <span>最新学习资料</span>
                </div>
                <p className="mt-0.5 text-[12px]" style={{ color: 'var(--hig-text-secondary)' }}>
                  支持在线分页预览与 Cloudflare R2 高速下载
                </p>
              </div>
              <button
                type="button"
                onClick={onNavigateResources}
                className="inline-flex items-center gap-0.5 text-[13px] font-medium"
                style={{ color: 'var(--hig-accent)' }}
              >
                全部资料 <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {latestResources.map((res) => {
                const fav = isFavorited(res.id);
                return (
                  <div
                    key={res.id}
                    className="flex flex-col justify-between rounded-[18px] border-[0.5px] p-4 transition-transform active:scale-[0.99]"
                    style={{
                      backgroundColor: 'var(--hig-bg-card)',
                      borderColor: 'var(--hig-separator)',
                      boxShadow: 'var(--hig-shadow-card)',
                    }}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold uppercase"
                            style={{
                              backgroundColor:
                                res.fileType === 'docx'
                                  ? 'rgba(0, 122, 255, 0.14)'
                                  : 'rgba(200, 62, 55, 0.14)',
                              color: res.fileType === 'docx' ? '#007AFF' : '#C83E37',
                            }}
                          >
                            <FileText className="h-3 w-3" />
                            {res.fileType}
                          </span>
                          <span
                            className="rounded-md px-2 py-0.5 text-[11px] font-medium"
                            style={{
                              backgroundColor: 'var(--hig-fill-pill)',
                              color: 'var(--hig-text-secondary)',
                            }}
                          >
                            {res.discipline}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onToggleFavorite(res.id, 'resource')}
                          className="p-1"
                          style={{ color: fav ? 'var(--hig-accent)' : 'var(--hig-text-tertiary)' }}
                          aria-label="收藏资料"
                        >
                          <Star className="h-4 w-4" fill={fav ? 'currentColor' : 'none'} />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => onOpenResource(res)}
                        className="mt-2 w-full text-left"
                      >
                        <h3 className="text-[15px] font-bold leading-snug line-clamp-2">
                          {res.title}
                        </h3>
                        <p
                          className="mt-1 text-[12.5px] leading-relaxed line-clamp-2"
                          style={{ color: 'var(--hig-text-secondary)' }}
                        >
                          {res.summary}
                        </p>
                      </button>
                    </div>

                    <div
                      className="tabular-nums mt-3 flex items-center justify-between border-t-[0.5px] pt-2.5 text-[11.5px]"
                      style={{
                        borderColor: 'var(--hig-separator)',
                        color: 'var(--hig-text-tertiary)',
                      }}
                    >
                      <span>{res.course} · {res.materialType}</span>
                      <span>{formatBytes(res.fileSizeBytes)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}

      {/* 搜索激活时展示结果列表 */}
      {normalizedQuery && (
        <section className="px-4 md:px-0">
          <div
            className="overflow-hidden rounded-[20px] border-[0.5px]"
            style={{
              backgroundColor: 'var(--hig-bg-card)',
              borderColor: 'var(--hig-separator)',
            }}
          >
            <div
              className="flex items-center justify-between border-b-[0.5px] px-4 py-3"
              style={{ borderColor: 'var(--hig-separator)' }}
            >
              <span className="text-[14px] font-bold">搜索结果（{filteredFeed.length}）</span>
              <button
                type="button"
                onClick={() => setQuery('')}
                className="text-[12.5px]"
                style={{ color: 'var(--hig-accent)' }}
              >
                返回首页
              </button>
            </div>
            {latestFeedSlice.length === 0 ? (
              <div className="py-10 text-center text-[13.5px]" style={{ color: 'var(--hig-text-secondary)' }}>
                没有找到匹配的校园信息。
              </div>
            ) : (
              latestFeedSlice.map((entry, idx) => {
                const style = TYPE_STYLE[entry.type];
                return (
                  <button
                    key={`${entry.type}-${entry.id}`}
                    type="button"
                    onClick={() => openEntry(entry)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left active:bg-[var(--hig-fill-press)]"
                    style={{
                      borderBottom:
                        idx < latestFeedSlice.length - 1
                          ? '0.5px solid var(--hig-separator)'
                          : 'none',
                    }}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <span
                        className="h-1.5 w-1.5 shrink-0 rounded-full"
                        style={{ backgroundColor: style.dotColor }}
                      />
                      <span className="shrink-0 text-[12px] font-semibold" style={{ color: style.dotColor }}>
                        {style.label}
                      </span>
                      <span className="truncate text-[14px] font-medium">{entry.title}</span>
                    </div>
                    <ChevronRight className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--hig-text-tertiary)' }} />
                  </button>
                );
              })
            )}
          </div>
        </section>
      )}
    </div>
  );
};
