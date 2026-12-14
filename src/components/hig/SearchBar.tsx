import type { FC } from 'react';
import { Search, X } from 'lucide-react';

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

export const SearchBar: FC<SearchBarProps> = ({
  value,
  onChange,
  placeholder = '搜索公告、学习资料、兼职、AI 前沿...',
}) => {
  return (
    <div
      className="flex items-center gap-2 rounded-[12px] px-3 py-2"
      style={{ backgroundColor: 'var(--hig-fill-pill)' }}
    >
      <Search className="h-4 w-4 shrink-0" style={{ color: 'var(--hig-text-secondary)' }} />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full bg-transparent text-[14.5px] outline-none placeholder:text-[var(--hig-text-tertiary)]"
        style={{ color: 'var(--hig-text-primary)' }}
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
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
  );
};
