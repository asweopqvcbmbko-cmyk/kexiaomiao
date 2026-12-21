import { useMemo, useState } from 'react';
import type { FC } from 'react';
import { FileText, Star, Upload } from 'lucide-react';
import { openExternalUrl } from '../native/browser';
import { SearchBar } from '../components/hig/SearchBar';
import { formatBytes } from '../components/preview/DocumentPreviewSheet';
import { STUDY_DISCIPLINES } from '../types/catalog';
import type { ResourceItem, StudyDiscipline } from '../types/catalog';

interface ResourcesPageProps {
  resources: ResourceItem[];
  isFavorited: (id: string) => boolean;
  onToggleFavorite: (id: string) => void;
  onOpenResource: (item: ResourceItem) => void;
}

export const ResourcesPage: FC<ResourcesPageProps> = ({
  resources,
  isFavorited,
  onToggleFavorite,
  onOpenResource,
}) => {
  const [selectedDiscipline, setSelectedDiscipline] = useState<'全部' | StudyDiscipline>('全部');
  const [query, setQuery] = useState('');

  const normalizedQuery = query.trim().toLowerCase();

  const filteredResources = useMemo(() => {
    return resources.filter((item) => {
      if (selectedDiscipline !== '全部' && item.discipline !== selectedDiscipline) return false;
      if (!normalizedQuery) return true;
      return (
        item.title.toLowerCase().includes(normalizedQuery) ||
        item.course.toLowerCase().includes(normalizedQuery) ||
        item.summary.toLowerCase().includes(normalizedQuery) ||
        Boolean(item.courseCode && item.courseCode.toLowerCase().includes(normalizedQuery)) ||
        Boolean(item.contributor && item.contributor.toLowerCase().includes(normalizedQuery)) ||
        Boolean(item.aliases?.some((a) => a.toLowerCase().includes(normalizedQuery)))
      );
    });
  }, [resources, selectedDiscipline, normalizedQuery]);

  return (
    <div className="space-y-4 pt-3.5 pb-28 md:pt-0 md:pb-12">
      <header
        className="mx-4 rounded-[20px] border-[0.5px] py-3.5 md:mx-0"
        style={{
          borderColor: 'var(--hig-separator)',
          backgroundColor: 'var(--hig-bg-card)',
        }}
      >
        <div className="flex items-center justify-between gap-2 px-4">
          <div className="flex items-baseline gap-2.5">
            <h1 className="text-[22px] font-bold tracking-tight">学习资料</h1>
            <span className="tabular-nums text-[12px]" style={{ color: 'var(--hig-text-secondary)' }}>
              {filteredResources.length} / {resources.length} 份
            </span>
          </div>
          <button
            type="button"
            onClick={() =>
              void openExternalUrl(
                'https://github.com/yanm50408-ctrl/haust-campus-hub/issues/new?template=resource-submission.yml'
              )
            }
            className="inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1 text-[12px] font-semibold transition-transform active:scale-95"
            style={{
              backgroundColor: 'var(--hig-fill-pill)',
              color: 'var(--hig-text-primary)',
            }}
          >
            <Upload className="h-3.5 w-3.5" />
            我要投稿
          </button>
        </div>

        <div className="mt-2.5 px-4">
          <SearchBar value={query} onChange={setQuery} placeholder="搜索课程讲义、词汇汇编或真题..." />
        </div>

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
      </header>

      {filteredResources.length === 0 ? (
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
                      {item.contributor ? (
                        <span
                          className="truncate rounded-md px-2 py-0.5 text-[10.5px] font-medium"
                          style={{
                            backgroundColor: 'rgba(217, 169, 92, 0.14)',
                            color: '#b47824',
                          }}
                        >
                          {/河科汇|官方/.test(item.contributor) ? item.contributor : `贡献 · ${item.contributor}`}
                        </span>
                      ) : null}
                    </div>

                    <button
                      type="button"
                      onClick={() => onToggleFavorite(item.id)}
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
      )}
    </div>
  );
};
