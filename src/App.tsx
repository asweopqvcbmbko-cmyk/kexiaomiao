import { useState } from 'react';
import {
  Home,
  BookOpen,
  User,
  Shield,
  Plus,
  GraduationCap,
  Megaphone,
  MessageSquare,
  ShoppingBag,
} from 'lucide-react';
import type { CampusItem, SectionType } from './types/campus';
import { useCampusStore } from './hooks/useCampusStore';
import { HomeView } from './components/HomeView';
import { SectionExplorer } from './components/SectionExplorer';
import { LifeHubView } from './components/LifeHubView';
import { ItemDetailModal } from './components/ItemDetailModal';
import { PublishModal } from './components/PublishModal';
import { UserCenterView } from './components/UserCenterView';
import { AdminDashboardView } from './components/AdminDashboardView';
import { ForumView } from './components/ForumView';

type NavTab = 'home' | SectionType | 'life' | 'forum' | 'user' | 'admin';

const isSectionTab = (tab: NavTab): tab is SectionType =>
  tab === 'study' || tab === 'competition' || tab === 'job' || tab === 'market' || tab === 'official';

export function App() {
  const store = useCampusStore();
  const [activeTab, setActiveTabRaw] = useState<NavTab>(() => {
    if (typeof window !== 'undefined' && window.location.search.includes('admin')) {
      return 'admin';
    }
    return 'home';
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishSection, setPublishSection] = useState<SectionType>('study');
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const setActiveTab = (tab: NavTab) => {
    setActiveTabRaw(tab);
    if (tab !== 'user') {
      setAuthNotice(null);
    }
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
  };

  const requireLogin = (reason: string) => {
    setSelectedItemId(null);
    setPublishOpen(false);
    setAuthNotice(reason);
    setActiveTabRaw('user');
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
  };

  const selectedItem = store.items.find((i) => i.id === selectedItemId) || null;

  const handleSelectItem = (item: CampusItem) => {
    store.incrementView(item.id);
    setSelectedItemId(item.id);
  };

  const handleOpenPublish = (sec: SectionType = 'study') => {
    if (!store.currentUser) {
      requireLogin('请先完成校园账号登录后再投稿或发布信息');
      return;
    }
    setPublishSection(sec);
    setPublishOpen(true);
  };

  const navItems: { key: NavTab; label: string; icon: typeof Home }[] = [
    { key: 'home', label: '首页', icon: Home },
    { key: 'study', label: '学习资料', icon: BookOpen },
    { key: 'life', label: '兼职/二手', icon: ShoppingBag },
    { key: 'forum', label: '校园论坛', icon: MessageSquare },
    { key: 'official', label: '校园通知', icon: Megaphone },
  ];

  const mobileNavItems: { key: NavTab; label: string; icon: typeof Home }[] = [
    { key: 'home', label: '首页', icon: Home },
    { key: 'study', label: '资料', icon: BookOpen },
    { key: 'life', label: '兼职二手', icon: ShoppingBag },
    { key: 'forum', label: '论坛', icon: MessageSquare },
    { key: 'user', label: '我的', icon: User },
  ];

  const isAdmin = store.currentUser?.role === 'admin';

  const pendingCount =
    store.items.filter((i) => i.status === 'pending').length +
    store.reports.filter((r) => r.status === 'pending').length;

  return (
    <div className="min-h-screen bg-slate-50 pb-[calc(5.25rem+env(safe-area-inset-bottom))] md:pb-0">
      {/* 顶部导航栏：手机精简 / 平板与电脑完整导航 */}
      <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 md:h-16 md:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="flex min-w-0 items-center gap-2.5 text-left"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-cyan-500 text-white shadow-sm shadow-blue-600/20">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[15px] font-bold tracking-tight text-zinc-950">
                河科汇
              </div>
              <div className="hidden truncate text-[11px] text-slate-500 lg:block">
                学生自建校园资料与生活互助社区（非官方）
              </div>
            </div>
          </button>

          {/* 平板 / 电脑主导航（分段控件） */}
          <nav className="hidden items-center gap-1 rounded-2xl bg-slate-100/80 p-1 md:flex">
            {navItems.map((nav) => {
              const Icon = nav.icon;
              const isActive = activeTab === nav.key;
              return (
                <button
                  key={nav.key}
                  type="button"
                  onClick={() => setActiveTab(nav.key)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-[13px] font-semibold transition-all ${
                    isActive
                      ? 'bg-white text-zinc-950 shadow-sm'
                      : 'text-slate-500 hover:text-zinc-950'
                  }`}
                >
                  <Icon className={`h-4 w-4 ${isActive ? 'text-blue-600' : ''}`} />
                  {nav.label}
                </button>
              );
            })}
          </nav>

          {/* 右侧操作区 */}
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => handleOpenPublish(isSectionTab(activeTab) ? activeTab : 'study')}
              className="inline-flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl bg-blue-600 px-3 text-xs font-semibold text-white shadow-sm shadow-blue-600/20 transition hover:bg-blue-500 md:h-auto md:gap-1.5 md:px-3.5 md:py-2 md:text-[13px]"
            >
              <Plus className="h-3.5 w-3.5 md:h-4 md:w-4" />
              投稿
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={() => setActiveTab('admin')}
                className={`relative inline-flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border px-2.5 text-xs font-semibold transition ${
                  activeTab === 'admin'
                    ? 'border-zinc-950 bg-zinc-950 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Shield className="h-4 w-4" />
                <span className="hidden lg:inline">管理后台</span>
                {pendingCount > 0 && (
                  <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white lg:static">
                    {pendingCount}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveTab('user')}
              aria-label="个人中心"
              className={`hidden h-9 items-center gap-2 rounded-xl border pl-1 pr-3 text-[13px] font-semibold transition md:inline-flex ${
                activeTab === 'user'
                  ? 'border-zinc-950 bg-zinc-950 text-white'
                  : 'border-slate-200 bg-white text-zinc-900 hover:bg-slate-50'
              }`}
            >
              <span
                className={`flex h-7 w-7 items-center justify-center rounded-lg text-xs font-bold ${
                  activeTab === 'user' ? 'bg-white/15' : 'bg-blue-50 text-blue-700'
                }`}
              >
                {store.currentUser?.avatarText || <User className="h-3.5 w-3.5" />}
              </span>
              <span className="max-w-[72px] truncate">
                {store.currentUser ? store.currentUser.name : '登录'}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* 主内容容器 */}
      <main className="mx-auto max-w-7xl px-4 pt-4 md:px-6 md:pt-6 lg:px-8 lg:pt-8">
        {activeTab === 'home' && (
          <HomeView
            items={store.items}
            announcement={store.siteAnnouncement}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            onNavigateSection={(sec) => setActiveTab(sec)}
            favorites={store.favorites}
            onToggleFavorite={store.toggleFavorite}
            onSelectItem={handleSelectItem}
            onOpenPublish={() => handleOpenPublish('study')}
            forumCount={store.forumPosts.length}
          />
        )}

        {activeTab === 'life' && (
          <LifeHubView
            items={store.items}
            categories={store.categories}
            favorites={store.favorites}
            onToggleFavorite={store.toggleFavorite}
            onSelectItem={handleSelectItem}
            onOpenPublish={(sec) => handleOpenPublish(sec)}
          />
        )}

        {activeTab === 'forum' && (
          <ForumView
            posts={store.forumPosts}
            currentUser={store.currentUser}
            isRemoteForum={store.isRemoteForum}
            isSyncingForum={store.isSyncingForum}
            onRefreshPosts={store.refreshForumPosts}
            onAddPost={store.addForumPost}
            onLikePost={store.likeForumPost}
            onIncrementView={store.incrementForumView}
            onAddComment={store.addForumComment}
            onDeletePost={store.deleteForumPost}
            onRequireLogin={(reason) =>
              requireLogin(reason || '请先完成校园账号登录后再发帖或参与讨论')
            }
          />
        )}

        {isSectionTab(activeTab) && (
          <SectionExplorer
            key={activeTab}
            section={activeTab}
            items={store.items}
            categories={store.categories}
            favorites={store.favorites}
            onToggleFavorite={store.toggleFavorite}
            onSelectItem={handleSelectItem}
            onOpenPublish={(sec) => handleOpenPublish(sec)}
          />
        )}

        {activeTab === 'user' && (
          <UserCenterView
            currentUser={store.currentUser}
            items={store.items}
            favorites={store.favorites}
            reports={store.reports}
            colleges={store.categories.studyColleges}
            authNotice={authNotice}
            onDismissAuthNotice={() => setAuthNotice(null)}
            savedAccounts={store.savedAccounts}
            onLoginSavedAccount={(profile) => {
              store.loginWithSavedAccount(profile);
              setAuthNotice(null);
            }}
            onRemoveSavedAccount={store.removeSavedAccount}
            onLoginDemo={(role) => {
              store.loginAsDemo(role);
              setAuthNotice(null);
            }}
            onRegisterStudent={(name, college) => {
              store.registerStudent(name, college);
              setAuthNotice(null);
            }}
            onLogout={store.logout}
            onToggleFavorite={store.toggleFavorite}
            onSelectItem={handleSelectItem}
            onUpdateStatus={store.updateItemStatus}
            onDeleteItem={store.deleteItem}
            onOpenPublish={() => handleOpenPublish('study')}
            onGoAdmin={() => setActiveTab('admin')}
          />
        )}

        {activeTab === 'admin' && (
          <AdminDashboardView
            currentUser={store.currentUser}
            items={store.items}
            reports={store.reports}
            categories={store.categories}
            loginRecords={store.loginRecords}
            siteSummary={store.siteSummary}
            siteAnnouncement={store.siteAnnouncement}
            isLoadingSummary={store.isLoadingSummary}
            onRefreshSummary={() => void store.refreshAdminSummary()}
            onPublishAnnouncement={store.publishAnnouncement}
            onWithdrawAnnouncement={store.withdrawAnnouncement}
            onDeleteLoginRecord={store.deleteLoginRecord}
            onLoginAdminWithCode={store.loginAdminWithCode}
            onUpdateStatus={store.updateItemStatus}
            onUpdateExpiry={(id, expiresAt) => store.updateItem(id, { expiresAt })}
            onDeleteItem={store.deleteItem}
            onResolveReport={store.resolveReport}
            onAddCategory={store.addCategoryOption}
            onRemoveCategory={store.removeCategoryOption}
            onClearAllMock={() => void store.clearAllMockData()}
            onSelectItem={handleSelectItem}
            onListSnapshots={store.listSnapshots}
            onCreateSnapshot={store.createDataSnapshot}
            onRestoreSnapshot={store.restoreDataSnapshot}
            onAfterRestore={() => {
              window.setTimeout(() => window.location.reload(), 800);
            }}
          />
        )}
      </main>

      {/* 平板 / 电脑页脚 */}
      <footer className="mx-auto mt-10 hidden max-w-7xl border-t border-slate-200 px-6 py-6 text-xs text-slate-400 md:flex md:items-center md:justify-between lg:px-8">
        <span>© 2026 河科汇 · 学生自建校园资料与生活互助社区（非官方平台）</span>
        <span>开元校区 · 西苑校区 ｜ 资料仅供校内学习交流</span>
      </footer>

      {/* 手机端底部固定导航栏（严格 5 栏单排，绝不换行） */}
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/80 bg-white/95 backdrop-blur-xl md:hidden">
        <div className="grid grid-cols-5">
          {mobileNavItems.map((nav) => {
            const Icon = nav.icon;
            const isActive = activeTab === nav.key;
            return (
              <button
                key={nav.key}
                type="button"
                onClick={() => setActiveTab(nav.key)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                  isActive ? 'text-blue-600' : 'text-slate-500'
                }`}
              >
                {isActive && (
                  <span className="absolute top-0 h-0.5 w-7 rounded-full bg-blue-600" />
                )}
                <Icon className="h-[19px] w-[19px]" />
                <span className="leading-none">{nav.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* 信息详情弹窗 */}
      <ItemDetailModal
        key={selectedItem?.id || 'none'}
        item={selectedItem}
        currentUser={store.currentUser}
        isFavorite={selectedItem ? store.favorites.includes(selectedItem.id) : false}
        onClose={() => setSelectedItemId(null)}
        onToggleFavorite={store.toggleFavorite}
        onDownload={store.incrementDownload}
        onRequireLogin={requireLogin}
        onSubmitReport={(item, reason, detail) =>
          store.addReport({
            itemId: item.id,
            itemTitle: item.title,
            section: item.section,
            reason,
            detail,
            reporterName: store.currentUser?.name || '热心同学',
          })
        }
      />

      {/* 投稿发布弹窗 */}
      <PublishModal
        key={publishOpen ? `${publishSection}-open` : 'closed'}
        isOpen={publishOpen}
        defaultSection={publishSection}
        categories={store.categories}
        currentUser={store.currentUser}
        onClose={() => setPublishOpen(false)}
        onRequireLogin={requireLogin}
        onPublish={(newItem) => {
          store.addItem(newItem);
          setActiveTab(newItem.section);
        }}
      />
    </div>
  );
}

export default App;
