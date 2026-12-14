import type { FC } from 'react';
import { BookOpen, Compass, Home, Moon, RefreshCw, Sun, User } from 'lucide-react';
import { SongSealLogo } from '../brand/SongSealLogo';
import type { TabKey } from '../../types/settings';

interface GlassTabBarProps {
  activeTab: TabKey;
  onChange: (tab: TabKey) => void;
  resolvedTheme: 'light' | 'dark';
  onToggleTheme: () => void;
  syncing: boolean;
  onManualSync: () => void;
}

const TABS: readonly { key: TabKey; label: string; Icon: typeof Home }[] = [
  { key: 'home', label: '首页', Icon: Home },
  { key: 'resources', label: '资料', Icon: BookOpen },
  { key: 'discover', label: '发现', Icon: Compass },
  { key: 'profile', label: '我的', Icon: User },
];

export const GlassTabBar: FC<GlassTabBarProps> = ({
  activeTab,
  onChange,
  resolvedTheme,
  onToggleTheme,
  syncing,
  onManualSync,
}) => {
  return (
    <>
      {/* 手机端（< 768px）：极简品牌顶栏（左 Logo+河科汇，右 主题切换 + 同步图标按钮） */}
      <header
        className="hig-glass sticky top-0 z-40 border-b-[0.5px] safe-top-pad md:hidden"
        style={{ borderColor: 'var(--hig-separator)' }}
      >
        <div className="flex items-center justify-between px-4 pb-2.5">
          <button
            type="button"
            onClick={() => onChange('home')}
            className="flex items-center gap-2.5 text-left"
          >
            <SongSealLogo size={36} className="shrink-0" />
            <span className="text-[18px] font-bold tracking-tight">河科汇</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleTheme}
              className="flex h-9 w-9 items-center justify-center rounded-[11px] border-[0.5px] transition-opacity active:opacity-70"
              style={{
                borderColor: 'var(--hig-separator)',
                backgroundColor: 'var(--hig-bg-card)',
                color: resolvedTheme === 'dark' ? '#F59E0B' : 'var(--hig-text-secondary)',
              }}
              aria-label="切换浅色或深色主题"
            >
              {resolvedTheme === 'dark' ? (
                <Sun className="h-[18px] w-[18px]" />
              ) : (
                <Moon className="h-[18px] w-[18px]" />
              )}
            </button>
            <button
              type="button"
              onClick={onManualSync}
              disabled={syncing}
              className="flex h-9 w-9 items-center justify-center rounded-[11px] border-[0.5px] transition-opacity active:opacity-70"
              style={{
                borderColor: 'var(--hig-separator)',
                backgroundColor: 'var(--hig-bg-card)',
                color: 'var(--hig-text-secondary)',
              }}
              aria-label="同步目录"
            >
              <RefreshCw className={`h-[17px] w-[17px] ${syncing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </header>

      {/* 平板 & 桌面端（>= 768px）：顶部毛玻璃居中胶囊导航栏 */}
      <header
        className="hig-glass sticky top-0 z-40 hidden border-b-[0.5px] md:block"
        style={{ borderColor: 'var(--hig-separator)' }}
      >
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-2.5 lg:px-8">
          <button
            type="button"
            onClick={() => onChange('home')}
            className="flex items-center gap-3 text-left transition-opacity hover:opacity-85"
          >
            <SongSealLogo size={36} className="shrink-0" />
            <div>
              <div className="text-[16px] font-bold leading-tight">河科汇</div>
              <div className="text-[11px]" style={{ color: 'var(--hig-text-secondary)' }}>
                知其所来，明其所往
              </div>
            </div>
          </button>

          <nav
            className="flex items-center gap-1 rounded-full p-1"
            style={{ backgroundColor: 'var(--hig-fill-pill)' }}
            aria-label="桌面主导航"
          >
            {TABS.map(({ key, label, Icon }) => {
              const isActive = activeTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onChange(key)}
                  className="flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[13.5px] font-medium transition-all"
                  style={{
                    backgroundColor: isActive ? 'var(--hig-accent)' : 'transparent',
                    color: isActive ? '#FFFFFF' : 'var(--hig-text-secondary)',
                  }}
                >
                  <Icon className="h-4 w-4" strokeWidth={isActive ? 2.2 : 1.8} />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleTheme}
              className="flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:opacity-80"
              style={{
                backgroundColor: 'var(--hig-fill-pill)',
                color: resolvedTheme === 'dark' ? '#F59E0B' : 'var(--hig-text-secondary)',
              }}
              aria-label="切换浅色或深色主题"
            >
              {resolvedTheme === 'dark' ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
            <button
              type="button"
              onClick={onManualSync}
              disabled={syncing}
              className="flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-semibold text-white transition-opacity active:opacity-80"
              style={{ backgroundColor: 'var(--hig-accent)' }}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? '同步中' : '同步目录'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* 手机端（< 768px）：底部毛玻璃 4 Tab 栏（选中带胶囊光晕） */}
      <nav
        className="hig-glass fixed right-0 bottom-0 left-0 z-40 border-t-[0.5px] safe-bottom-pad md:hidden"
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
                className="flex flex-col items-center justify-center gap-0.5 py-0.5 transition-transform active:scale-95"
                style={{
                  color: isActive ? 'var(--hig-accent)' : 'var(--hig-text-secondary)',
                }}
                aria-current={isActive ? 'page' : undefined}
              >
                <span
                  className="flex items-center justify-center rounded-full px-4 py-1 transition-colors"
                  style={{
                    backgroundColor: isActive ? 'var(--hig-accent-soft)' : 'transparent',
                  }}
                >
                  <Icon className="h-[20px] w-[20px]" strokeWidth={isActive ? 2.2 : 1.75} />
                </span>
                <span className="text-[10.5px] font-medium tracking-tight">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
