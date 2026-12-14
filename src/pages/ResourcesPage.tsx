import { useMemo, useState } from 'react';
import type { FC } from 'react';
import { Bookmark, CheckCircle2, FileText, Sparkles, Star } from 'lucide-react';
import { SearchBar } from '../components/hig/SearchBar';
import { SegmentedControl } from '../components/hig/SegmentedControl';
import { formatBytes } from '../components/preview/DocumentPreviewSheet';
import { STUDY_DISCIPLINES } from '../types/catalog';
import type { AiCategory, AiNewsItem, ResourceItem, StudyDiscipline } from '../types/catalog';

export type ResourcesSubTab = 'study' | 'ai';

interface ResourcesPageProps {
  initialSection?: ResourcesSubTab;
  resources: ResourceItem[];
  aiNews: AiNewsItem[];
  isFavorited: (id: string) => boolean;
  onToggleFavorite: (id: string, type: 'resource' | 'ai') => void;
  onOpenResource: (item: ResourceItem) => void;
  onOpenAiNews: (item: AiNewsItem) => void;
}

const SECTION_OPTIONS: readonly { value: ResourcesSubTab; label: string }[] = [
  { value: 'study', label: '学习资料' },
  { value: 'ai', label: 'AI 知识' },
];

const AI_CATEGORIES: readonly AiCategory[] = ['全部', '模型动态', '科研效率', '编程工具', '校园实践'];

export const ResourcesPage: FC<ResourcesPageProps> = ({
  initialSection = 'study',
  resources,
  aiNews,
  isFavorited,
  onToggleFavorite,
  onOpenResource,
  onOpenAiNews,
}) => {
  const [section, setSection] = useState<ResourcesSubTab>(initialSection);
  const [selectedDiscipline, setSelectedDiscipline] = useState<'全部' | StudyDiscipline>('全部');
  const [aiCategory, setAiCategory] = useState<AiCategory>('全部');
  const [query, setQuery] = useState('');

  const normalizedQuery = query.trim().toLowerCase();

  const filteredResources = useMemo(() => {
    return resources.filter((item) => {
      if (selectedDiscipline !== '全部' && item.discipline !== selectedDiscipline) return false;
      if (!normalizedQuery) return true;
      return (
        item.title.toLowerCase().includes(normalizedQuery) ||
        item.course.toLowerCase().includes(normalizedQuery) ||
        item.summary.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [resources, selectedDiscipline, normalizedQuery]);

  const filteredAi = useMemo(() => {
    return aiNews.filter((item) => {
      if (aiCategory !== '全部' && item.category !== aiCategory) return false;
      if (!normalizedQuery) return true;
      return (
        item.title.toLowerCase().includes(normalizedQuery) ||
        item.summary.toLowerCase().includes(normalizedQuery) ||
        item.category.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [aiNews, aiCategory, normalizedQuery]);

  return (
    <div className="space-y-4 pt-3.5 pb-28 md:pt-0 md:pb-12">
      <header
        className="mx-4 rounded-[20px] border-[0.5px] py-3.5 md:mx-0"
        style={{
          borderColor: 'var(--hig-separator)',
          backgroundColor: 'var(--hig-bg-card)',
        }}
      >
        <div className="flex flex-col gap-3 px-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-baseline gap-2.5">
            <h1 className="text-[22px] font-bold tracking-tight">
              {section === 'study' ? '学习资料' : 'AI 知识'}
            </h1>
            <span
              className="tabular-nums rounded-full px-2 py-0.5 text-[11.5px] font-medium"
              style={{
                backgroundColor: 'var(--hig-fill-pill)',
                color: 'var(--hig-text-secondary)',
              }}
            >
              {section === 'study' ? `${filteredResources.length} 份` : `${filteredAi.length} 篇`}
            </span>
          </div>

          <div className="md:w-64">
            <SegmentedControl<ResourcesSubTab>
              options={SECTION_OPTIONS}
              value={section}
              onChange={(next) => {
                setSection(next);
                setQuery('');
              }}
            />
          </div>
        </div>

        <div className="mt-3 px-4">
          <SearchBar
            value={query}
            onChange={setQuery}
            placeholder={
              section === 'study'
                ? '搜索课程讲义、词汇汇编或真题...'
                : '搜索 AI 知识、科研工作流或编程工具...'
            }
          />
        </div>

        {/* 分类筛选胶囊 */}
        {section === 'study' ? (
          <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto px-4 md:flex-wrap md:overflow-visible">
            <button
              type="button"
              onClick={() => setSelectedDiscipline('全部')}
              className="shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors"
              style={{
                backgroundColor:
                  selectedDiscipline === '全部' ? 'var(--hig-accent)' : 'var(--hig-fill-pill)',
                color:
                  selectedDiscipline === '全部'
                    ? 'var(--hig-accent-contrast)'
                    : 'var(--hig-text-secondary)',
              }}
            >
              全部学科
            </button>
            {STUDY_DISCIPLINES.map((discipline) => {
              const active = selectedDiscipline === discipline;
              return (
                <button
                  key={discipline}
                  type="button"
                  onClick={() => setSelectedDiscipline(discipline)}
                  className="shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--hig-accent)' : 'var(--hig-fill-pill)',
                    color: active ? 'var(--hig-accent-contrast)' : 'var(--hig-text-secondary)',
                  }}
                >
                  {discipline}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto px-4 md:flex-wrap md:overflow-visible">
            {AI_CATEGORIES.map((cat) => {
              const active = aiCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setAiCategory(cat)}
                  className="shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--hig-accent)' : 'var(--hig-fill-pill)',
                    color: active ? 'var(--hig-accent-contrast)' : 'var(--hig-text-secondary)',
                  }}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        )}
      </header>

      {/* 子板块一：学习资料 */}
      {section === 'study' &&
        (filteredResources.length === 0 ? (
          <div
            className="mx-4 rounded-[20px] border-[0.5px] px-4 py-12 text-center text-[13.5px] md:mx-0"
            style={{
              borderColor: 'var(--hig-separator)',
              backgroundColor: 'var(--hig-bg-card)',
              color: 'var(--hig-text-secondary)',
            }}
          >
            当前学科或检索词下暂无学习资料。
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 px-4 md:grid-cols-2 md:px-0 lg:grid-cols-3">
            {filteredResources.map((item) => {
              const fav = isFavorited(item.id);
              return (
                <div
                  key={item.id}
                  className="flex flex-col justify-between rounded-[18px] border-[0.5px] p-4 transition-transform active:scale-[0.99]"
                  style={{
                    backgroundColor: 'var(--hig-bg-card)',
                    borderColor: 'var(--hig-separator)',
                    boxShadow: 'var(--hig-shadow-card)',
                  }}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold uppercase"
                          style={{
                            backgroundColor:
                              item.fileType === 'docx'
                                ? 'rgba(0, 122, 255, 0.14)'
                                : 'rgba(79, 70, 229, 0.14)',
                            color: item.fileType === 'docx' ? '#007AFF' : '#4F46E5',
                          }}
                        >
                          <FileText className="h-3 w-3" />
                          {item.fileType}
                        </span>
                        <span
                          className="truncate rounded-md px-2 py-0.5 text-[11px] font-medium"
                          style={{
                            backgroundColor: 'var(--hig-fill-pill)',
                            color: 'var(--hig-text-secondary)',
                          }}
                        >
                          {item.discipline}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => onToggleFavorite(item.id, 'resource')}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-transform active:scale-90"
                        style={{
                          color: fav ? 'var(--hig-accent)' : 'var(--hig-text-tertiary)',
                        }}
                        aria-label={fav ? '取消收藏' : '星标收藏'}
                      >
                        <Star className="h-[18px] w-[18px]" fill={fav ? 'currentColor' : 'none'} />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenResource(item)}
                      className="mt-2 w-full text-left"
                    >
                      <h3 className="text-[15.5px] font-semibold leading-snug line-clamp-2">
                        {item.title}
                      </h3>
                      <p
                        className="mt-1 text-[12.5px] leading-relaxed line-clamp-2"
                        style={{ color: 'var(--hig-text-secondary)' }}
                      >
                        {item.summary}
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
                    <span>
                      {item.course} · {item.materialType} · {item.year}
                    </span>
                    <span>{formatBytes(item.fileSizeBytes)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        ))}

      {/* 子板块二：AI 知识 */}
      {section === 'ai' &&
        (filteredAi.length === 0 ? (
          <div
            className="mx-4 rounded-[20px] border-[0.5px] px-4 py-12 text-center text-[13.5px] md:mx-0"
            style={{
              borderColor: 'var(--hig-separator)',
              backgroundColor: 'var(--hig-bg-card)',
              color: 'var(--hig-text-secondary)',
            }}
          >
            当前分类下暂无 AI 知识文章。
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 px-4 md:grid-cols-2 md:px-0 lg:grid-cols-3">
            {filteredAi.map((item) => {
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
                            color: '#8B5CF6',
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
                        aria-label={fav ? '取消收藏' : '收藏 AI 知识'}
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
        ))}
    </div>
  );
};
