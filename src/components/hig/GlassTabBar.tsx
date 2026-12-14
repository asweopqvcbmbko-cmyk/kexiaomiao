import type { FC } from 'react';
import { BookOpen, Compass, Home, User } from 'lucide-react';
import type { TabKey } from '../../types/settings';

interface GlassTabBarProps {
  activeTab: TabKey;
  onChange: (tab: TabKey) => void;
}

const TABS: readonly { key: TabKey; label: string; Icon: typeof Home }[] = [
  { key: 'home', label: '首页', Icon: Home },
  { key: 'resources', label: '资料', Icon: BookOpen },
  { key: 'discover', label: '发现', Icon: Compass },
  { key: 'profile', label: '我的', Icon: User },
];

export const GlassTabBar: FC<GlassTabBarProps> = ({ activeTab, onChange }) => {
  return (
    <nav
      className="hig-glass fixed right-0 bottom-0 left-0 z-40 border-t-[0.5px] safe-bottom-pad"
      style={{ borderColor: 'var(--hig-separator)' }}
      aria-label="主导航栏"
    >
      <div className="mx-auto grid max-w-2xl grid-cols-4 px-2 pt-1.5 pb-1">
        {TABS.map(({ key, label, Icon }) => {
          const isActive = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onChange(key)}
              className="flex flex-col items-center justify-center gap-0.5 py-1 transition-transform active:scale-95"
              style={{
                color: isActive ? 'var(--hig-accent)' : 'var(--hig-text-secondary)',
              }}
              aria-current={isActive ? 'page' : undefined}
            >
              <Icon className="h-[22px] w-[22px]" strokeWidth={isActive ? 2.2 : 1.75} />
              <span className="text-[10.5px] font-medium tracking-tight">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
