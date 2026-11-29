import { useState, useMemo, useEffect } from 'react';
import {
  ShieldCheck,
  BarChart3,
  CheckCircle2,
  Trash2,
  Clock,
  Flag,
  FolderCog,
  Plus,
  X,
  RotateCcw,
  Users,
  Search,
  Laptop,
  Smartphone,
  Megaphone,
  RefreshCw,
  EyeOff,
  Send,
  TrendingUp,
} from 'lucide-react';
import type {
  CampusItem,
  CategoryConfig,
  LoginRecord,
  ReportItem,
  SiteAnnouncement,
  SiteUsageSummary,
  UserAccount,
  VerifyStatus,
} from '../types/campus';
import { SECTION_META } from '../hooks/useCampusStore';
import type { SnapshotMeta } from '../services/forumApi';
import { StatusBadge } from './StatusBadge';

function countPublishedByUser(items: CampusItem[], user: LoginRecord): number {
  return items.filter((item) => {
    if (user.userId) {
      return item.authorId === user.userId;
    }
    if (user.role === 'admin') {
      return !item.authorId.startsWith('stu_') && item.authorName === user.name;
    }
    if (item.authorId.startsWith('stu_') || item.authorId.startsWith('admin')) {
      return false;
    }
    if (item.authorName !== user.name) {
      return false;
    }
    if (item.study?.college && item.study.college !== user.college) {
      return false;
    }
    return true;
  }).length;
}

interface AdminDashboardViewProps {
  currentUser: UserAccount | null;
  items: CampusItem[];
  reports: ReportItem[];
  categories: CategoryConfig;
  loginRecords?: LoginRecord[];
  siteSummary: SiteUsageSummary;
  siteAnnouncement: SiteAnnouncement | null;
  isLoadingSummary?: boolean;
  onRefreshSummary?: () => void;
  onPublishAnnouncement: (
    title: string,
    content: string
  ) => Promise<{ ok: boolean; error?: string }> | void;
  onWithdrawAnnouncement: () => Promise<{ ok: boolean; error?: string }> | void;
  onDeleteLoginRecord?: (id: string) => void;
  onLoginAdminWithCode: (code: string) => Promise<{ ok: boolean; error?: string }>;
  onUpdateStatus: (id: string, status: VerifyStatus) => void;
  onUpdateExpiry: (id: string, expiresAt: string) => void;
  onDeleteItem: (id: string) => void;
  onResolveReport: (
    reportId: string,
    resolution: string,
    markItemStatus?: VerifyStatus
  ) => void;
  onAddCategory: (key: keyof CategoryConfig, value: string) => void;
  onRemoveCategory: (key: keyof CategoryConfig, value: string) => void;
  onClearAllMock?: () => void;
  onSelectItem: (item: CampusItem) => void;
  onListSnapshots?: () => Promise<{
    snapshots: SnapshotMeta[];
    total: number;
    keep: number;
    autoIntervalMinutes: number;
    storage: string;
    error?: string;
  }>;
  onCreateSnapshot?: () => Promise<{ ok: boolean; snapshot?: SnapshotMeta; error?: string }>;
  onRestoreSnapshot?: (
    snapshotId: string
  ) => Promise<{ ok: boolean; posts?: number; campusItems?: number; error?: string }>;
  onAfterRestore?: () => void;
}

export function AdminDashboardView({
  currentUser,
  items,
  reports,
  categories,
  loginRecords = [],
  siteSummary,
  siteAnnouncement,
  isLoadingSummary = false,
  onRefreshSummary,
  onPublishAnnouncement,
  onWithdrawAnnouncement,
  onDeleteLoginRecord,
  onLoginAdminWithCode,
  onUpdateStatus,
  onUpdateExpiry,
  onDeleteItem,
  onResolveReport,
  onAddCategory,
  onRemoveCategory,
  onClearAllMock,
  onSelectItem,
  onListSnapshots,
  onCreateSnapshot,
  onRestoreSnapshot,
  onAfterRestore,
}: AdminDashboardViewProps) {
  const [adminTab, setAdminTab] = useState<
    'review' | 'all' | 'reports' | 'categories' | 'users' | 'announcement' | 'backup'
  >('review');
  const [newCatValue, setNewCatValue] = useState('');
  const [activeCatKey, setActiveCatKey] = useState<keyof CategoryConfig>('studyColleges');
  const [adminCode, setAdminCode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authPending, setAuthPending] = useState(false);
  const [userQuery, setUserQuery] = useState('');
  const [userCollegeFilter, setUserCollegeFilter] = useState('全部学院');
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | 'student' | 'admin'>('all');
  const [annTitleDraft, setAnnTitleDraft] = useState<string | null>(null);
  const [annContentDraft, setAnnContentDraft] = useState<string | null>(null);
  const [annSaving, setAnnSaving] = useState(false);
  const [annFeedback, setAnnFeedback] = useState<string | null>(null);
  const [snapshots, setSnapshots] = useState<SnapshotMeta[]>([]);
  const [snapshotInfo, setSnapshotInfo] = useState<{
    total: number;
    keep: number;
    autoIntervalMinutes: number;
    storage: string;
  } | null>(null);
  const [snapshotLoading, setSnapshotLoading] = useState(false);
  const [snapshotBusyId, setSnapshotBusyId] = useState<string | null>(null);
  const [snapshotFeedback, setSnapshotFeedback] = useState<string | null>(null);

  const loadSnapshots = async () => {
    if (!onListSnapshots) return;
    setSnapshotLoading(true);
    try {
      const res = await onListSnapshots();
      setSnapshots(res.snapshots);
      setSnapshotInfo({
        total: res.total,
        keep: res.keep,
        autoIntervalMinutes: res.autoIntervalMinutes,
        storage: res.storage,
      });
      if (res.error) setSnapshotFeedback(res.error);
    } finally {
      setSnapshotLoading(false);
    }
  };

  useEffect(() => {
    if (adminTab === 'backup') {
      void loadSnapshots();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminTab]);

  const handleCreateSnapshot = async () => {
    if (!onCreateSnapshot) return;
    setSnapshotLoading(true);
    setSnapshotFeedback(null);
    try {
      const res = await onCreateSnapshot();
      if (res.ok && res.snapshot) {
        setSnapshotFeedback(`已创建快照 ${res.snapshot.id}`);
        await loadSnapshots();
      } else {
        setSnapshotFeedback(res.error || '创建快照失败');
      }
    } finally {
      setSnapshotLoading(false);
    }
  };

  const handleRestoreSnapshot = async (snapshot: SnapshotMeta) => {
    if (!onRestoreSnapshot) return;
    const confirmed = window.confirm(
      `确认回档到 ${snapshot.createdAt} 的快照？\n\n资料 ${snapshot.items} 条 · 帖子 ${snapshot.posts} 条\n当前数据会先自动存一份快照，回档后可再次回退。`
    );
    if (!confirmed) return;
    setSnapshotBusyId(snapshot.id);
    setSnapshotFeedback(null);
    try {
      const res = await onRestoreSnapshot(snapshot.id);
      if (res.ok) {
        setSnapshotFeedback(
          `回档成功：资料 ${res.campusItems ?? snapshot.items} 条 · 帖子 ${res.posts ?? snapshot.posts} 条`
        );
        await loadSnapshots();
        onAfterRestore?.();
      } else {
        setSnapshotFeedback(res.error || '回档失败');
      }
    } finally {
      setSnapshotBusyId(null);
    }
  };

  const annTitle = annTitleDraft ?? (siteAnnouncement?.title || '站主公告');
  const annContent = annContentDraft ?? (siteAnnouncement?.content || '');

  const studentLoginRecords = useMemo(
    () => loginRecords.filter((r) => r.role !== 'admin'),
    [loginRecords]
  );

  const filteredUsers = useMemo(() => {
    return loginRecords.filter((user) => {
      const matchRole = userRoleFilter === 'all' || user.role === userRoleFilter;
      const matchCollege =
        userCollegeFilter === '全部学院' || user.college === userCollegeFilter;
      const matchSearch =
        !userQuery.trim() ||
        user.name.toLowerCase().includes(userQuery.trim().toLowerCase()) ||
        user.college.toLowerCase().includes(userQuery.trim().toLowerCase()) ||
        user.device.toLowerCase().includes(userQuery.trim().toLowerCase());
      return matchRole && matchCollege && matchSearch;
    });
  }, [loginRecords, userRoleFilter, userCollegeFilter, userQuery]);

  const handleAdminAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authPending) return;
    setAuthPending(true);
    try {
      const result = await onLoginAdminWithCode(adminCode);
      if (!result.ok) {
        setAuthError(result.error || '口令错误，拒绝访问管理后台');
      } else {
        setAuthError(null);
        setAdminCode('');
      }
    } finally {
      setAuthPending(false);
    }
  };

  if (!currentUser || currentUser.role !== 'admin') {
    return (
      <div className="mx-auto max-w-md py-10">
        <form
          onSubmit={handleAdminAuth}
          className="rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm"
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-950 text-cyan-300">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-lg font-bold text-zinc-950">站长管理后台鉴权</h1>
          <p className="mt-1.5 text-xs text-slate-500">
            本后台仅限站长本人访问，普通学生无权进入。请输入站长管理口令：
          </p>
          <input
            type="password"
            required
            value={adminCode}
            onChange={(e) => {
              setAdminCode(e.target.value);
              setAuthError(null);
            }}
            placeholder="请输入站长管理口令"
            className="mt-4 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500"
          />
          {authError && (
            <p className="mt-2 text-xs font-medium text-rose-600">{authError}</p>
          )}
          <button
            type="submit"
            disabled={authPending}
            className="mt-4 w-full rounded-xl bg-zinc-950 py-2.5 text-sm font-semibold text-white hover:bg-blue-600 disabled:opacity-60"
          >
            {authPending ? '验证中…' : '验证并进入管理后台'}
          </button>
        </form>
      </div>
    );
  }

  const pendingItems = items.filter((i) => i.status === 'pending');
  const verifiedItems = items.filter((i) => i.status === 'verified');
  const expiredItems = items.filter((i) => i.status === 'expired');
  const pendingReports = reports.filter((r) => r.status === 'pending');
  const isAnnouncementActive = Boolean(
    siteAnnouncement && siteAnnouncement.isActive && siteAnnouncement.content.trim().length > 0
  );

  const handleAddCat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatValue.trim()) return;
    onAddCategory(activeCatKey, newCatValue);
    setNewCatValue('');
  };

  const handlePublishAnn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annContent.trim() || annSaving) return;
    setAnnSaving(true);
    setAnnFeedback(null);
    try {
      const res = await onPublishAnnouncement(annTitle.trim() || '站主公告', annContent.trim());
      if (res && !res.ok) {
        setAnnFeedback(res.error || '发布公告失败');
      } else {
        setAnnTitleDraft(null);
        setAnnContentDraft(null);
        setAnnFeedback('公告已发布，首页已立即展示');
      }
    } finally {
      setAnnSaving(false);
    }
  };

  const handleWithdrawAnn = async () => {
    if (annSaving) return;
    setAnnSaving(true);
    setAnnFeedback(null);
    try {
      const res = await onWithdrawAnnouncement();
      if (res && !res.ok) {
        setAnnFeedback(res.error || '撤回公告失败');
      } else {
        setAnnTitleDraft(null);
        setAnnContentDraft(null);
        setAnnFeedback('公告已撤回，首页已隐藏');
      }
    } finally {
      setAnnSaving(false);
    }
  };

  return (
    <div className="space-y-6 pb-8">
      {/* 顶部标题 */}
      <div className="flex flex-col justify-between gap-3 rounded-3xl bg-zinc-950 p-5 text-white sm:flex-row sm:items-center sm:p-6">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-300">
            <ShieldCheck className="h-4 w-4" />
            河科汇 · 校园信息管理后台
          </div>
          <h1 className="mt-1 text-xl font-bold">内容审核、使用人数汇总与公告中心</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAdminTab('announcement')}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500"
          >
            <Megaphone className="h-3.5 w-3.5" />
            {isAnnouncementActive ? '管理站主公告' : '发布站主公告'}
          </button>
          <button
            type="button"
            onClick={() => {
              if (window.confirm('确定要彻底清空全站所有虚拟生成的测试帖子、资料和兼职数据吗？\n清空后将完全是一张干净的白纸，由真实的校园用户发帖与投稿。')) {
                onClearAllMock?.();
              }
            }}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/20 px-3.5 py-2 text-xs font-semibold text-red-200 hover:bg-red-500/30"
          >
            <Trash2 className="h-3.5 w-3.5" />
            清空所有虚拟数据
          </button>
        </div>
      </div>

      {/* 网站使用人数数据汇总（管理员专属） */}
      <section
        aria-label="网站使用人数数据汇总"
        className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
          <div>
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-blue-600" />
              <h2 className="text-sm font-bold text-zinc-950 md:text-base">
                网站使用人数数据汇总
              </h2>
              <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                {siteSummary.source === 'blobs' ? '云端实时汇总' : '本地+实时统计'}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500">
              统计周期截至 {siteSummary.updatedAt || siteSummary.todayDate} · 独立访客 UV 去重统计与实名档案合并
            </p>
          </div>
          {onRefreshSummary && (
            <button
              type="button"
              onClick={onRefreshSummary}
              disabled={isLoadingSummary}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoadingSummary ? 'animate-spin text-blue-600' : ''}`} />
              {isLoadingSummary ? '刷新中...' : '刷新汇总数据'}
            </button>
          )}
        </div>

        {/* 核心人数与使用指标 */}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-2xl bg-blue-50/70 p-3.5">
            <div className="text-[11px] font-medium text-blue-700">累计使用人数 (UV)</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-zinc-950">
              {siteSummary.totalUniqueVisitors}
            </div>
            <div className="mt-0.5 text-[10px] text-slate-500">独立浏览器去重</div>
          </div>
          <div className="rounded-2xl bg-cyan-50/70 p-3.5">
            <div className="text-[11px] font-medium text-cyan-700">今日活跃人数 (UV)</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-zinc-950">
              {siteSummary.todayUniqueVisitors}
            </div>
            <div className="mt-0.5 text-[10px] text-slate-500">
              今日访问 {siteSummary.todayPageViews} 人次
            </div>
          </div>
          <div className="rounded-2xl bg-slate-50 p-3.5">
            <div className="text-[11px] font-medium text-slate-600">全站累计访问 (PV)</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-zinc-950">
              {siteSummary.totalPageViews}
            </div>
            <div className="mt-0.5 text-[10px] text-slate-500">会话级访问总量</div>
          </div>
          <div className="rounded-2xl bg-indigo-50/70 p-3.5">
            <div className="text-[11px] font-medium text-indigo-700">实名登录学生数</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-indigo-700">
              {siteSummary.registeredUsersCount}
            </div>
            <div className="mt-0.5 text-[10px] text-slate-500">
              覆盖 {siteSummary.collegeCount} 个学院
            </div>
          </div>
          <div className="rounded-2xl bg-emerald-50/70 p-3.5">
            <div className="text-[11px] font-medium text-emerald-700">资料下载总次</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-emerald-700">
              {siteSummary.totalDownloads}
            </div>
            <div className="mt-0.5 text-[10px] text-slate-500">登录后强制下载</div>
          </div>
          <div className="rounded-2xl bg-violet-50/70 p-3.5">
            <div className="text-[11px] font-medium text-violet-700">论坛互动总量</div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-violet-700">
              {siteSummary.totalForumPosts}
            </div>
            <div className="mt-0.5 text-[10px] text-slate-500">
              含 {siteSummary.totalForumComments} 条评论
            </div>
          </div>
        </div>

        {/* 终端占比 + 学院分布 + 近 7 日趋势 */}
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="rounded-2xl border border-slate-100 bg-slate-50/60 p-3.5">
            <div className="mb-2.5 text-xs font-bold text-zinc-900">访问终端分布</div>
            {siteSummary.deviceBreakdown.length === 0 ? (
              <div className="text-xs text-slate-400">暂无终端统计数据</div>
            ) : (
              <div className="space-y-2">
                {siteSummary.deviceBreakdown.slice(0, 4).map((d) => {
                  const total = siteSummary.deviceBreakdown.reduce((s, x) => s + x.count, 0) || 1;
                  const pct = Math.round((d.count / total) * 100);
                  return (
                    <div key={d.label}>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="truncate font-medium text-zinc-800">{d.label}</span>
                        <span className="shrink-0 tabular-nums text-slate-500">
                          {d.count} 人 ({pct}%)
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                        <div className="h-full rounded-full bg-blue-600" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-100 bg-slate-50/60 p-3.5">
            <div className="mb-2.5 text-xs font-bold text-zinc-900">实名用户学院分布（Top 5）</div>
            {siteSummary.collegeBreakdown.length === 0 ? (
              <div className="text-xs text-slate-400">暂无学院统计数据</div>
            ) : (
              <div className="space-y-2">
                {siteSummary.collegeBreakdown.slice(0, 5).map((c) => {
                  const maxCount = siteSummary.collegeBreakdown[0]?.count || 1;
                  const pct = Math.round((c.count / maxCount) * 100);
                  return (
                    <div key={c.college}>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="truncate font-medium text-zinc-800">{c.college}</span>
                        <span className="shrink-0 tabular-nums text-slate-500">{c.count} 人</span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                        <div className="h-full rounded-full bg-indigo-600" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-100 bg-slate-50/60 p-3.5">
            <div className="mb-2.5 text-xs font-bold text-zinc-900">近 7 日访问趋势</div>
            {siteSummary.dailyHistory.length === 0 ? (
              <div className="text-xs text-slate-400">暂无按日趋势记录</div>
            ) : (
              <div className="space-y-1.5">
                {siteSummary.dailyHistory.map((day) => (
                  <div
                    key={day.date}
                    className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 text-[11px]"
                  >
                    <span className="font-mono text-slate-600">{day.date}</span>
                    <span className="tabular-nums text-zinc-900">
                      UV <strong className="text-blue-600">{day.uv}</strong> · PV{' '}
                      <strong>{day.pv}</strong>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 运营数据统计卡片 */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">全站信息总量</div>
          <div className="mt-1 text-2xl font-bold text-zinc-950">{items.length}</div>
          <div className="mt-1 text-[11px] text-emerald-600">
            已核实 {verifiedItems.length} · 已过期 {expiredItems.length}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">待审核投稿</div>
          <div className="mt-1 text-2xl font-bold text-amber-600">{pendingItems.length}</div>
          <div className="mt-1 text-[11px] text-slate-500">需人工核验来源与真实性</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">待处理举报/纠错</div>
          <div className="mt-1 text-2xl font-bold text-rose-600">{pendingReports.length}</div>
          <div className="mt-1 text-[11px] text-slate-500">累计反馈 {reports.length} 条</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">站主公告状态</div>
          <div
            className={`mt-1 text-lg font-bold ${
              isAnnouncementActive ? 'text-emerald-600' : 'text-slate-400'
            }`}
          >
            {isAnnouncementActive ? '首页展示中' : '未发布/已隐藏'}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            仅在发布时对首页访客可见
          </div>
        </div>
      </div>

      {/* 板块分布统计条 */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="mb-3 flex items-center gap-1.5 text-xs font-bold text-zinc-900">
          <BarChart3 className="h-4 w-4 text-blue-600" />
          各板块信息占比分布
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {(['study', 'competition', 'official'] as const).map((sec) => {
            const count = items.filter((i) => i.section === sec).length;
            const pct = items.length ? Math.round((count / items.length) * 100) : 0;
            return (
              <div key={sec} className="rounded-xl bg-slate-50 p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-zinc-800">{SECTION_META[sec].shortLabel}</span>
                  <span className="text-slate-500">{count} 条 ({pct}%)</span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full rounded-full bg-zinc-950"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 管理功能选项卡 */}
      <div className="flex gap-2 overflow-x-auto border-b border-slate-200 pb-2 no-scrollbar">
        <button
          type="button"
          onClick={() => setAdminTab('review')}
          className={`shrink-0 rounded-xl px-4 py-2 text-xs font-semibold ${
            adminTab === 'review' ? 'bg-zinc-950 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          投稿审核队列 ({pendingItems.length})
        </button>
        <button
          type="button"
          onClick={() => setAdminTab('announcement')}
          className={`shrink-0 rounded-xl px-4 py-2 text-xs font-semibold ${
            adminTab === 'announcement'
              ? 'bg-zinc-950 text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          站主公告管理 {isAnnouncementActive ? '· 展示中' : ''}
        </button>
        <button
          type="button"
          onClick={() => setAdminTab('backup')}
          className={`shrink-0 rounded-xl px-4 py-2 text-xs font-semibold ${
            adminTab === 'backup' ? 'bg-zinc-950 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          数据快照与回档 {snapshots.length ? `(${snapshots.length})` : ''}
        </button>
        <button
          type="button"
          onClick={() => setAdminTab('all')}
          className={`shrink-0 rounded-xl px-4 py-2 text-xs font-semibold ${
            adminTab === 'all' ? 'bg-zinc-950 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          全量信息与有效期管理 ({items.length})
        </button>
        <button
          type="button"
          onClick={() => setAdminTab('reports')}
          className={`shrink-0 rounded-xl px-4 py-2 text-xs font-semibold ${
            adminTab === 'reports' ? 'bg-zinc-950 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          举报与纠错处理 ({pendingReports.length})
        </button>
        <button
          type="button"
          onClick={() => setAdminTab('categories')}
          className={`shrink-0 rounded-xl px-4 py-2 text-xs font-semibold ${
            adminTab === 'categories'
              ? 'bg-zinc-950 text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          信息分类管理
        </button>
        <button
          type="button"
          onClick={() => setAdminTab('users')}
          className={`shrink-0 rounded-xl px-4 py-2 text-xs font-semibold ${
            adminTab === 'users'
              ? 'bg-zinc-950 text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          登录者与访客档案 ({loginRecords.length})
        </button>
      </div>

      {/* 0. 站主公告管理 */}
      {adminTab === 'announcement' && (
        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2">
              <Megaphone className="h-5 w-5 text-blue-600" />
              <div>
                <h2 className="text-base font-bold text-zinc-950">首页“站主公告”管理</h2>
                <p className="text-xs text-slate-500">
                  仅在站主发布公告后才会显示在首页顶部；未发布或撤回后首页完全隐藏，不占页面空间。
                </p>
              </div>
            </div>
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                isAnnouncementActive
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-slate-100 text-slate-500'
              }`}
            >
              {isAnnouncementActive ? '当前状态：首页展示中' : '当前状态：未发布 / 已隐藏'}
            </span>
          </div>

          <form onSubmit={handlePublishAnn} className="mt-4 space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-800">
                公告标题
              </label>
              <input
                type="text"
                value={annTitle}
                onChange={(e) => setAnnTitleDraft(e.target.value)}
                placeholder="例如：期末资料更新通知 / 网站维护说明"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-800">
                公告正文 *
              </label>
              <textarea
                rows={4}
                required
                value={annContent}
                onChange={(e) => setAnnContentDraft(e.target.value)}
                placeholder="输入希望所有访问首页的同学看到的站主公告内容..."
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500"
              />
            </div>

            {annFeedback && (
              <div className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-medium text-blue-800">
                {annFeedback}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleWithdrawAnn()}
                disabled={!isAnnouncementActive || annSaving}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-40"
              >
                <EyeOff className="h-3.5 w-3.5" />
                撤回 / 隐藏首页公告
              </button>
              <button
                type="submit"
                disabled={!annContent.trim() || annSaving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-600 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                {annSaving
                  ? '同步发布中...'
                  : isAnnouncementActive
                    ? '更新并发布到首页'
                    : '发布并显示到首页'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 0.5 数据快照与回档 */}
      {adminTab === 'backup' && (
        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2">
              <RotateCcw className="h-5 w-5 text-blue-600" />
              <div>
                <h2 className="text-base font-bold text-zinc-950">数据快照与回档</h2>
                <p className="text-xs text-slate-500">
                  每次数据变更前自动留档（{snapshotInfo?.autoIntervalMinutes || 3} 分钟一份，最多保留{' '}
                  {snapshotInfo?.keep || 120} 份）。回档前会先把当前状态再存一份，回错了可以再回退。
                </p>
              </div>
            </div>
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                snapshotInfo?.storage === 'disk'
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-slate-100 text-slate-500'
              }`}
            >
              {snapshotInfo?.storage === 'disk'
                ? `当前存储：服务器磁盘 · 共 ${snapshotInfo?.total || 0} 份`
                : '当前存储：未检测到数据文件'}
            </span>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCreateSnapshot()}
              disabled={snapshotLoading}
              className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-600 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              立即创建快照
            </button>
            <button
              type="button"
              onClick={() => void loadSnapshots()}
              disabled={snapshotLoading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${snapshotLoading ? 'animate-spin' : ''}`} />
              刷新快照列表
            </button>
            {snapshotFeedback && (
              <span className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-medium text-blue-800">
                {snapshotFeedback}
              </span>
            )}
          </div>

          <div className="mt-4 space-y-2">
            {snapshotLoading && snapshots.length === 0 && (
              <p className="text-xs text-slate-500">正在读取快照…</p>
            )}
            {!snapshotLoading && snapshots.length === 0 && (
              <p className="rounded-xl border border-dashed border-slate-200 px-3.5 py-6 text-center text-xs text-slate-500">
                还没有快照。站点产生第一条数据变更后会自动生成，也可以点上方「立即创建快照」。
              </p>
            )}
            {snapshots.map((snapshot) => (
              <div
                key={snapshot.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-zinc-950">
                      {snapshot.id}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        snapshot.reason === 'manual'
                          ? 'bg-blue-50 text-blue-700'
                          : snapshot.reason === 'pre-restore'
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {snapshot.reason === 'manual'
                        ? '手动'
                        : snapshot.reason === 'pre-restore'
                          ? '回档前留存'
                          : '自动'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {snapshot.createdAt} · 资料 {snapshot.items} 条 · 帖子 {snapshot.posts} 条 · 下载{' '}
                    {snapshot.downloads} 次 ·{' '}
                    {snapshot.sizeBytes < 1024
                      ? `${snapshot.sizeBytes} B`
                      : `${(snapshot.sizeBytes / 1024).toFixed(1)} KB`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRestoreSnapshot(snapshot)}
                  disabled={snapshotBusyId === snapshot.id}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-40"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {snapshotBusyId === snapshot.id ? '回档中…' : '回档到此处'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 1. 投稿审核 */}
      {adminTab === 'review' && (
        <div className="space-y-3">
          {pendingItems.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-12 text-center text-sm text-slate-500">
              当前暂无待审核的用户投稿，所有信息均已核验完毕。
            </div>
          ) : (
            pendingItems.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-amber-200 bg-white p-4 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 flex-1 cursor-pointer" onClick={() => onSelectItem(item)}>
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                      {SECTION_META[item.section].shortLabel}
                    </span>
                    <StatusBadge status={item.status} />
                    <span className="text-xs text-slate-400">投稿人：{item.authorName}</span>
                  </div>
                  <h3 className="mt-1.5 text-sm font-bold text-zinc-950">{item.title}</h3>
                  <p className="mt-1 text-xs text-slate-500">{item.summary}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onUpdateStatus(item.id, 'verified')}
                    className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    核实通过
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateStatus(item.id, 'expired')}
                    className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100"
                  >
                    驳回/下架
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* 2. 全量管理与有效期 */}
      {adminTab === 'all' && (
        <div className="space-y-3">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 lg:flex-row lg:items-center"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                    {SECTION_META[item.section].shortLabel}
                  </span>
                  <StatusBadge status={item.status} />
                  <span className="text-xs text-slate-400">来源：{item.source}</span>
                </div>
                <h3
                  onClick={() => onSelectItem(item)}
                  className="mt-1.5 cursor-pointer truncate text-sm font-bold text-zinc-950 hover:text-blue-600"
                >
                  {item.title}
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600">
                  <Clock className="h-3.5 w-3.5" />
                  有效期
                  <input
                    type="date"
                    value={item.expiresAt}
                    onChange={(e) => onUpdateExpiry(item.id, e.target.value)}
                    className="bg-transparent font-medium text-zinc-900 outline-none"
                  />
                </label>

                <select
                  value={item.status}
                  onChange={(e) => onUpdateStatus(item.id, e.target.value as VerifyStatus)}
                  className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-800"
                >
                  <option value="verified">已核实</option>
                  <option value="pending">待核实</option>
                  <option value="expired">已过期/下架</option>
                </select>

                <button
                  type="button"
                  onClick={() => onDeleteItem(item.id)}
                  className="inline-flex items-center gap-1 rounded-xl border border-rose-200 px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  删除
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 3. 举报处理 */}
      {adminTab === 'reports' && (
        <div className="space-y-3">
          {reports.map((rep) => (
            <div key={rep.id} className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Flag className="h-4 w-4 text-rose-500" />
                  <span className="rounded bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700">
                    {rep.reason}
                  </span>
                  <span className="text-xs text-slate-400">
                    举报人：{rep.reporterName} · {rep.createdAt}
                  </span>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    rep.status === 'resolved'
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-amber-50 text-amber-700'
                  }`}
                >
                  {rep.status === 'resolved' ? '已处理' : '待处理'}
                </span>
              </div>
              <div className="mt-2 text-sm font-bold text-zinc-950">{rep.itemTitle}</div>
              <p className="mt-1 text-xs text-slate-600">{rep.detail}</p>

              {rep.status === 'pending' ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onResolveReport(rep.id, '管理员已核实问题并将原信息下架处理。', 'expired')
                    }
                    className="rounded-xl bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                  >
                    核实并下架原信息
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onResolveReport(rep.id, '已核对并修正信息内容，恢复「已核实」状态。', 'verified')
                    }
                    className="rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    纠错并标记已核实
                  </button>
                </div>
              ) : (
                <div className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-emerald-700">
                  处理记录：{rep.resolution}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* 4. 分类管理 */}
      {adminTab === 'categories' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="mb-4 flex items-center gap-2 text-sm font-bold text-zinc-950">
            <FolderCog className="h-4 w-4 text-blue-600" />
            四大板块分类标签配置
          </div>

          <div className="mb-4 flex flex-wrap gap-2">
            {(
              [
                ['studyColleges', '学习资料 · 学院'],
                ['competitionLevels', '竞赛项目 · 级别'],
                ['jobTypes', '兼职就业 · 类型'],
                ['marketCategories', '二手交易 · 分类'],
                ['officialDepartments', '校园通知 · 分类'],
              ] as [keyof CategoryConfig, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveCatKey(key)}
                className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold ${
                  activeCatKey === key
                    ? 'bg-zinc-950 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            {categories[activeCatKey].map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-zinc-800"
              >
                {tag}
                <button
                  type="button"
                  onClick={() => onRemoveCategory(activeCatKey, tag)}
                  className="text-slate-400 hover:text-rose-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            ))}
          </div>

          <form onSubmit={handleAddCat} className="mt-4 flex gap-2">
            <input
              type="text"
              value={newCatValue}
              onChange={(e) => setNewCatValue(e.target.value)}
              placeholder="输入新分类名称（如：农学院 / 校级重点实验室）"
              className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-blue-500"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-xl bg-zinc-950 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-600"
            >
              <Plus className="h-3.5 w-3.5" />
              添加分类
            </button>
          </form>
        </div>
      )}

      {/* 5. 登录者与访客档案 */}
      {adminTab === 'users' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-1 flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[180px] max-w-xs">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={userQuery}
                  onChange={(e) => setUserQuery(e.target.value)}
                  placeholder="搜索学生姓名、学院或访问设备..."
                  className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-xs outline-none focus:border-blue-500"
                />
              </div>
              <select
                value={userRoleFilter}
                onChange={(e) => setUserRoleFilter(e.target.value as 'all' | 'student' | 'admin')}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-blue-500 bg-white"
              >
                <option value="all">全部角色</option>
                <option value="student">仅看学生</option>
                <option value="admin">仅看站长</option>
              </select>
              <select
                value={userCollegeFilter}
                onChange={(e) => setUserCollegeFilter(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-blue-500 bg-white"
              >
                <option value="全部学院">全部学院</option>
                {Array.from(new Set(loginRecords.map((r) => r.college))).map((col) => (
                  <option key={col} value={col}>
                    {col}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-500">
              <span>
                共记录 <strong className="text-zinc-950">{studentLoginRecords.length}</strong> 位学生
              </span>
              <span>•</span>
              <span>
                覆盖 <strong className="text-zinc-950">{new Set(studentLoginRecords.map((r) => r.college)).size}</strong> 个学院
              </span>
              {loginRecords.length > studentLoginRecords.length && (
                <>
                  <span>•</span>
                  <span className="text-purple-700">
                    站长 {loginRecords.length - studentLoginRecords.length} 条
                  </span>
                </>
              )}
            </div>
          </div>

          {filteredUsers.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-200 bg-white py-12 text-center">
              <Users className="mx-auto h-8 w-8 text-slate-300" />
              <p className="mt-2 text-sm font-semibold text-slate-600">未找到符合条件的登录记录</p>
              {(userQuery || userCollegeFilter !== '全部学院' || userRoleFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setUserQuery('');
                    setUserCollegeFilter('全部学院');
                    setUserRoleFilter('all');
                  }}
                  className="mt-3 inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  重置筛选
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filteredUsers.map((user) => {
                const publishedCount = countPublishedByUser(items, user);
                return (
                  <div
                    key={user.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 transition-all hover:border-slate-300 hover:shadow-xs"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-sm font-bold text-white shadow-xs">
                            {user.avatarText}
                          </div>
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-sm text-zinc-950">{user.name}</span>
                              <span
                                className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                                  user.role === 'admin'
                                    ? 'bg-purple-100 text-purple-700'
                                    : 'bg-emerald-50 text-emerald-700'
                                }`}
                              >
                                {user.role === 'admin' ? '站长' : '实名认证'}
                              </span>
                            </div>
                            <div className="mt-0.5 text-xs text-slate-500 truncate max-w-[180px]">
                              {user.college}
                            </div>
                          </div>
                        </div>

                        {onDeleteLoginRecord && (
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm(`确认删除 ${user.name} 的登录记录吗？`)) {
                                onDeleteLoginRecord(user.id);
                              }
                            }}
                            className="rounded-lg p-1 text-slate-300 hover:bg-rose-50 hover:text-rose-600"
                            title="移除记录"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>

                      <div className="mt-3.5 space-y-1.5 rounded-xl bg-slate-50 p-2.5 text-[11px] text-slate-600">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400">最近登录</span>
                          <span className="font-medium text-zinc-700">{user.loginTime}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400">访问设备</span>
                          <span className="inline-flex items-center gap-1 font-medium text-zinc-700 truncate max-w-[150px]">
                            {user.device.includes('移动') ? (
                              <Smartphone className="h-3 w-3 text-slate-500" />
                            ) : (
                              <Laptop className="h-3 w-3 text-slate-500" />
                            )}
                            {user.device}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400">站内投稿</span>
                          <span className="font-semibold text-blue-600">
                            {publishedCount > 0 ? `${publishedCount} 篇发布` : '暂无投稿'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
