import { useMemo, useState } from 'react';
import type { FC } from 'react';
import { FileText, Star } from 'lucide-react';
import { InsetGroupedList, InsetGroupedRow } from '../components/hig/InsetGroupedList';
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

  const filteredResources = useMemo(() => {
    const q = query.trim().toLowerCase();
    return resources.filter((item) => {
      if (selectedDiscipline !== '全部' && item.discipline !== selectedDiscipline) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.course.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q)
      );
    });
  }, [resources, selectedDiscipline, query]);

  return (
    <div className="space-y-4 pb-28">
      <header
        className="hig-glass sticky top-0 z-30 border-b-[0.5px] safe-top-pad pb-3"
        style={{ borderColor: 'var(--hig-separator)' }}
      >
        <div className="flex items-baseline justify-between px-4">
          <h1 className="text-[22px] font-bold tracking-tight">学习资料</h1>
          <span className="tabular-nums text-[12px]" style={{ color: 'var(--hig-text-secondary)' }}>
            9 大学科 · {resources.length} 份
          </span>
        </div>

        <div className="mt-2.5 px-4">
          <SearchBar value={query} onChange={setQuery} placeholder="搜索课程、复习纲要或真题..." />
        </div>

        {/* 9 大学科分区横滑筛选 */}
        <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto px-4">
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
        <div className="px-4 py-12 text-center text-[13.5px]" style={{ color: 'var(--hig-text-secondary)' }}>
          当前学科或检索词下暂无资料。
        </div>
      ) : (
        <InsetGroupedList
          header={selectedDiscipline === '全部' ? '全部资料（按最新整理）' : selectedDiscipline}
          footer="点击任意资料即可在线分页预览，或调用系统浏览器从 Cloudflare R2 高速下载。"
        >
          {filteredResources.map((item, idx) => {
            const fav = isFavorited(item.id);
            return (
              <InsetGroupedRow
                key={item.id}
                showDivider={idx < filteredResources.length - 1}
                icon={
                  <div
                    className="flex h-10 w-10 flex-col items-center justify-center rounded-xl text-[10px] font-bold uppercase"
                    style={{
                      backgroundColor:
                        item.fileType === 'docx'
                          ? 'rgba(0, 122, 255, 0.14)'
                          : 'rgba(200, 62, 55, 0.14)',
                      color: item.fileType === 'docx' ? '#007AFF' : '#C83E37',
                    }}
                  >
                    <FileText className="h-4 w-4" />
                    <span className="mt-0.5 leading-none">{item.fileType}</span>
                  </div>
                }
                title={item.title}
                subtitle={
                  <div className="space-y-0.5">
                    <p className="line-clamp-1">{item.summary}</p>
                    <div className="tabular-nums flex flex-wrap items-center gap-1.5 text-[11.5px]" style={{ color: 'var(--hig-text-tertiary)' }}>
                      <span>{item.course}</span>
                      <span>·</span>
                      <span>{item.materialType}</span>
                      <span>·</span>
                      <span>{item.year}</span>
                      <span>·</span>
                      <span>{formatBytes(item.fileSizeBytes)}</span>
                    </div>
                  </div>
                }
                trailing={
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavorite(item.id);
                    }}
                    className="flex h-8 w-8 items-center justify-center rounded-full transition-transform active:scale-90"
                    style={{
                      color: fav ? 'var(--hig-accent)' : 'var(--hig-text-tertiary)',
                    }}
                    aria-label={fav ? '取消收藏' : '星标收藏'}
                  >
                    <Star className="h-[18px] w-[18px]" fill={fav ? 'currentColor' : 'none'} />
                  </button>
                }
                onClick={() => onOpenResource(item)}
              />
            );
          })}
        </InsetGroupedList>
      )}
    </div>
  );
};
