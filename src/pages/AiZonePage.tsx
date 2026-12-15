import { useMemo, useState } from 'react';
import type { FC } from 'react';
import { Bookmark, CheckCircle2, Sparkles } from 'lucide-react';
import { SearchBar } from '../components/hig/SearchBar';
import type { AiCategory, AiNewsItem } from '../types/catalog';

interface AiZonePageProps {
  aiNews: AiNewsItem[];
  isFavorited: (id: string) => boolean;
  onToggleFavorite: (id: string) => void;
  onOpenAiNews: (item: AiNewsItem) => void;
}

const AI_CATEGORIES: readonly AiCategory[] = ['全部', '模型动态', '科研效率', '编程工具', '校园实践'];

export const AiZonePage: FC<AiZonePageProps> = ({
  aiNews,
  isFavorited,
  onToggleFavorite,
  onOpenAiNews,
}) => {
  const [aiCategory, setAiCategory] = useState<AiCategory>('全部');
  const [query, setQuery] = useState('');

  const normalizedQuery = query.trim().toLowerCase();

  const filteredAi = useMemo(() => {
    return aiNews.filter((item) => {
      if (aiCategory !== '全部' && item.category !== aiCategory) return false;
      if (!normalizedQuery) return true;
      return (
        item.title.toLowerCase().includes(normalizedQuery) ||
        item.summary.toLowerCase().includes(normalizedQuery) ||
        item.category.toLowerCase().includes(normalizedQuery) ||
        item.keyPoints.some((pt) => pt.toLowerCase().includes(normalizedQuery))
      );
    });
  }, [aiNews, aiCategory, normalizedQuery]);

  return (
    <div className="space-y-4 pt-3.5 pb-28 md:pt-0 md:pb-12">
      <header
        className="mx-4 rounded-[20px] border-[0.5px] px-4 py-3.5 md:mx-0"
        style={{
          borderColor: 'var(--hig-separator)',
          backgroundColor: 'var(--hig-bg-card)',
        }}
      >
        <div className="flex items-baseline justify-between gap-2">
          <div className="flex items-center gap-2">
            <h1 className="text-[22px] font-bold tracking-tight">AI 专区</h1>
            <span
              className="tabular-nums rounded-full px-2 py-0.5 text-[11.5px] font-medium"
              style={{
                backgroundColor: 'var(--hig-accent-soft)',
                color: 'var(--hig-accent)',
              }}
            >
              {filteredAi.length} 篇
            </span>
          </div>
          <span className="text-[12px]" style={{ color: 'var(--hig-text-secondary)' }}>
            大模型 · 科研提效 · 校园实践
          </span>
        </div>

        <div className="mt-3">
          <SearchBar
            value={query}
            onChange={setQuery}
            placeholder="搜索 AI 知识、工具链或科研工作流..."
          />
        </div>

        <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto md:flex-wrap md:overflow-visible">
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
      </header>

      {filteredAi.length === 0 ? (
        <div
          className="mx-4 rounded-[20px] border-[0.5px] px-4 py-12 text-center text-[13.5px] md:mx-0"
          style={{
            borderColor: 'var(--hig-separator)',
            backgroundColor: 'var(--hig-bg-card)',
            color: 'var(--hig-text-secondary)',
          }}
        >
          当前分类或检索词下暂无 AI 知识。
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
                      onClick={() => onToggleFavorite(item.id)}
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
                    {item.keyPoints[1] && (
                      <div
                        className="mt-1.5 rounded-xl px-3 py-1.5 text-[11.5px] leading-snug line-clamp-1"
                        style={{
                          backgroundColor: 'var(--hig-fill-pill)',
                          color: 'var(--hig-text-secondary)',
                        }}
                      >
                        {item.keyPoints[1]}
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
      )}
    </div>
  );
};
