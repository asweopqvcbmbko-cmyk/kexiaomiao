import { useState, useEffect, useCallback, useMemo } from 'react';
import type {
  CampusItem,
  CategoryConfig,
  ForumComment,
  ForumPost,
  LoginRecord,
  ReportItem,
  SavedLoginProfile,
  SectionType,
  SiteAnnouncement,
  SiteUsageSummary,
  UserAccount,
  VerifyStatus,
} from '../types/campus';
import {
  DEFAULT_CATEGORIES,
  DEMO_USERS,
  INITIAL_CAMPUS_ITEMS,
  INITIAL_FORUM_POSTS,
  INITIAL_LOGIN_RECORDS,
  INITIAL_REPORTS,
} from '../data/mockData';
import { forumApi } from '../services/forumApi';

export const ACTIVE_SECTIONS: SectionType[] = ['study', 'job', 'market', 'official'];

export const ADMIN_ACCESS_CODE = '042214';

const STORAGE_KEYS = {
  items: 'haust_hub_items_v10_empty_init',
  reports: 'haust_hub_reports_v5_empty_init',
  favorites: 'haust_hub_favorites_v5_empty_init',
  categories: 'haust_hub_categories_v6_clean',
  user: 'haust_hub_user_v6_clean',
  forum: 'haust_hub_forum_v4_empty_init',
  loginRecords: 'haust_hub_login_records_v2_empty_init',
  savedAccounts: 'haust_hub_saved_accounts_v2',
  announcement: 'haust_hub_announcement_v2',
  localSiteStats: 'haust_hub_site_stats_v2',
  visitorId: 'haust_hub_visitor_id_v2',
};

const USER_COOKIE_NAME = 'haust_user_backup';
const ADMIN_SESSION_KEY = 'haust_hub_admin_code_session';
const VISIT_SESSION_KEY = 'haust_hub_visit_reported_session';

let visitReportedInRuntime = false;

interface LocalSiteStats {
  totalVisits: number;
  uniqueVisitorIds: string[];
  dailyStats: Record<string, { pv: number; uvIds: string[] }>;
  deviceCounts: Record<string, number>;
  totalDownloads: number;
  itemDownloads: Record<string, number>;
  updatedAt: string;
}

function getBeijingTimeString(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return `${get('year')}-${get('month')}-${get('day')} ${hour}:${get('minute')}`;
}

function getBeijingDateString(date: Date = new Date()): string {
  return getBeijingTimeString(date).slice(0, 10);
}

function createEmptyLocalStats(): LocalSiteStats {
  return {
    totalVisits: 0,
    uniqueVisitorIds: [],
    dailyStats: {},
    deviceCounts: {},
    totalDownloads: 0,
    itemDownloads: {},
    updatedAt: getBeijingTimeString(),
  };
}

function writeUserCookie(user: UserAccount | null): void {
  if (typeof document === 'undefined') return;
  try {
    if (user) {
      const encoded = encodeURIComponent(JSON.stringify(user));
      document.cookie = `${USER_COOKIE_NAME}=${encoded}; Max-Age=15552000; SameSite=Lax; Path=/`;
    } else {
      document.cookie = `${USER_COOKIE_NAME}=; Max-Age=0; SameSite=Lax; Path=/`;
    }
  } catch {
    // 忽略 Cookie 写入限制
  }
}

function readUserCookie(): UserAccount | null {
  if (typeof document === 'undefined') return null;
  try {
    const pairs = document.cookie.split(';');
    for (const pair of pairs) {
      const idx = pair.indexOf('=');
      if (idx === -1) continue;
      const key = pair.slice(0, idx).trim();
      if (key === USER_COOKIE_NAME) {
        const val = decodeURIComponent(pair.slice(idx + 1).trim());
        const parsed = JSON.parse(val);
        if (isUserAccount(parsed)) {
          return parsed;
        }
      }
    }
  } catch {
    return null;
  }
  return null;
}

function getOrCreateVisitorId(): string {
  if (typeof window === 'undefined') return 'vis-ssr';
  try {
    const existing = localStorage.getItem(STORAGE_KEYS.visitorId);
    if (existing && existing.trim().length > 0) {
      return existing.trim();
    }
    const created = `vis-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(STORAGE_KEYS.visitorId, created);
    return created;
  } catch {
    return `vis-mem-${Date.now()}`;
  }
}

export function getDaysRemaining(expiresAt: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(expiresAt);
  target.setHours(0, 0, 0, 0);
  return Math.ceil((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCategoryConfig(value: unknown): value is CategoryConfig {
  if (!isPlainObject(value)) {
    return false;
  }
  const requiredKeys: (keyof CategoryConfig)[] = [
    'studyColleges',
    'competitionLevels',
    'jobTypes',
    'marketCategories',
    'officialDepartments',
  ];
  return requiredKeys.every(
    (k) => Array.isArray(value[k]) && (value[k] as unknown[]).every((v) => typeof v === 'string')
  );
}

function isUserAccount(value: unknown): value is UserAccount {
  if (!isPlainObject(value)) {
    return false;
  }
  return (
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.college === 'string' &&
    (value.role === 'student' || value.role === 'admin') &&
    typeof value.avatarText === 'string'
  );
}

const VALID_SECTIONS = new Set<SectionType>(['study', 'competition', 'job', 'market', 'official']);
const VALID_STATUSES = new Set<VerifyStatus>(['verified', 'pending', 'expired']);
const VALID_FORUM_CATEGORIES = new Set(['学习交流', '校园生活', '组队打卡', '失物互助']);
const VALID_CAMPUSES = new Set(['开元校区', '西苑校区', '全部校区']);

function isCampusItem(value: unknown): value is CampusItem {
  if (!isPlainObject(value)) {
    return false;
  }
  if (
    typeof value.id !== 'string' ||
    value.id.length === 0 ||
    typeof value.section !== 'string' ||
    !VALID_SECTIONS.has(value.section as SectionType) ||
    typeof value.title !== 'string' ||
    typeof value.summary !== 'string' ||
    typeof value.content !== 'string' ||
    typeof value.authorId !== 'string' ||
    typeof value.authorName !== 'string' ||
    typeof value.source !== 'string' ||
    typeof value.publishedAt !== 'string' ||
    typeof value.expiresAt !== 'string' ||
    typeof value.status !== 'string' ||
    !VALID_STATUSES.has(value.status as VerifyStatus) ||
    typeof value.views !== 'number' ||
    !Number.isFinite(value.views) ||
    !Array.isArray(value.tags) ||
    !value.tags.every((t) => typeof t === 'string')
  ) {
    return false;
  }
  if (value.study !== undefined && !isPlainObject(value.study)) return false;
  if (value.competition !== undefined && !isPlainObject(value.competition)) return false;
  if (value.job !== undefined && !isPlainObject(value.job)) return false;
  if (value.market !== undefined && !isPlainObject(value.market)) return false;
  if (value.official !== undefined && !isPlainObject(value.official)) return false;
  return true;
}

function isReportItem(value: unknown): value is ReportItem {
  if (!isPlainObject(value)) {
    return false;
  }
  return (
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    typeof value.itemId === 'string' &&
    typeof value.itemTitle === 'string' &&
    typeof value.section === 'string' &&
    VALID_SECTIONS.has(value.section as SectionType) &&
    typeof value.reason === 'string' &&
    typeof value.detail === 'string' &&
    typeof value.reporterName === 'string' &&
    typeof value.createdAt === 'string' &&
    (value.status === 'pending' || value.status === 'resolved') &&
    (value.resolution === undefined || typeof value.resolution === 'string')
  );
}

function isForumComment(value: unknown): value is ForumComment {
  if (!isPlainObject(value)) {
    return false;
  }
  return (
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    typeof value.authorId === 'string' &&
    typeof value.authorName === 'string' &&
    typeof value.avatarText === 'string' &&
    typeof value.content === 'string' &&
    typeof value.createdAt === 'string' &&
    (value.college === undefined || typeof value.college === 'string') &&
    (value.likes === undefined || (typeof value.likes === 'number' && Number.isFinite(value.likes)))
  );
}

function isForumPost(value: unknown): value is ForumPost {
  if (!isPlainObject(value)) {
    return false;
  }
  return (
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    typeof value.title === 'string' &&
    typeof value.content === 'string' &&
    typeof value.category === 'string' &&
    VALID_FORUM_CATEGORIES.has(value.category) &&
    typeof value.campus === 'string' &&
    VALID_CAMPUSES.has(value.campus) &&
    typeof value.authorId === 'string' &&
    typeof value.authorName === 'string' &&
    typeof value.college === 'string' &&
    typeof value.avatarText === 'string' &&
    (value.isAnonymous === undefined || typeof value.isAnonymous === 'boolean') &&
    typeof value.createdAt === 'string' &&
    typeof value.views === 'number' &&
    Number.isFinite(value.views) &&
    typeof value.likes === 'number' &&
    Number.isFinite(value.likes) &&
    Array.isArray(value.tags) &&
    value.tags.every((t) => typeof t === 'string') &&
    Array.isArray(value.comments) &&
    value.comments.every(isForumComment)
  );
}

function isLoginRecord(value: unknown): value is LoginRecord {
  if (!isPlainObject(value)) {
    return false;
  }
  return (
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    (value.userId === undefined || typeof value.userId === 'string') &&
    typeof value.name === 'string' &&
    typeof value.college === 'string' &&
    (value.role === 'student' || value.role === 'admin') &&
    typeof value.loginTime === 'string' &&
    typeof value.device === 'string' &&
    typeof value.avatarText === 'string'
  );
}

function isSavedLoginProfile(value: unknown): value is SavedLoginProfile {
  if (!isPlainObject(value)) return false;
  return (
    typeof value.userId === 'string' &&
    value.userId.length > 0 &&
    typeof value.name === 'string' &&
    value.name.length > 0 &&
    typeof value.college === 'string' &&
    (value.role === 'student' || value.role === 'admin') &&
    typeof value.avatarText === 'string' &&
    typeof value.lastLoginAt === 'string' &&
    typeof value.device === 'string'
  );
}

function isSiteAnnouncement(value: unknown): value is SiteAnnouncement {
  if (!isPlainObject(value)) return false;
  return (
    typeof value.id === 'string' &&
    typeof value.title === 'string' &&
    typeof value.content === 'string' &&
    typeof value.isActive === 'boolean' &&
    typeof value.publishedAt === 'string' &&
    typeof value.updatedAt === 'string' &&
    typeof value.authorName === 'string'
  );
}

function isLocalSiteStats(value: unknown): value is LocalSiteStats {
  if (!isPlainObject(value)) return false;
  return (
    typeof value.totalVisits === 'number' &&
    Number.isFinite(value.totalVisits) &&
    Array.isArray(value.uniqueVisitorIds) &&
    isPlainObject(value.dailyStats) &&
    isPlainObject(value.deviceCounts) &&
    typeof value.totalDownloads === 'number' &&
    Number.isFinite(value.totalDownloads) &&
    isPlainObject(value.itemDownloads)
  );
}

function getClientDevice(): string {
  if (typeof window === 'undefined') return '网页端';
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return 'Android 移动端 (微信/浏览器)';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS 移动端 (Safari)';
  if (/Mac/i.test(ua)) return 'macOS 桌面端 (Chrome)';
  if (/Windows/i.test(ua)) return 'Windows 桌面端 (Edge/Chrome)';
  return 'Web 浏览器';
}

function mergeLoginRecords(cloud: LoginRecord[], local: LoginRecord[]): LoginRecord[] {
  const seen = new Map<string, LoginRecord>();
  const keyOf = (r: LoginRecord) =>
    r.userId ? `uid:${r.userId}` : `name:${r.role}:${r.name}:${r.college}`;
  for (const rec of [...cloud, ...local]) {
    const k = keyOf(rec);
    const existing = seen.get(k);
    if (!existing || rec.loginTime.localeCompare(existing.loginTime) > 0) {
      seen.set(k, rec);
    }
  }
  return Array.from(seen.values()).sort((a, b) =>
    b.loginTime.localeCompare(a.loginTime)
  );
}

export function useCampusStore() {
  const [items, setItems] = useState<CampusItem[]>(() => {
    try {
      if (typeof window !== 'undefined') {
        localStorage.removeItem('haust_hub_items_v6_expanded');
        localStorage.removeItem('haust_hub_items_v7_complete_engineering_notes');
      }
      const saved = localStorage.getItem(STORAGE_KEYS.items);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0 && parsed.every(isCampusItem)) {
          return parsed;
        }
      }
      return INITIAL_CAMPUS_ITEMS;
    } catch {
      return INITIAL_CAMPUS_ITEMS;
    }
  });

  const [reports, setReports] = useState<ReportItem[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.reports);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.every(isReportItem)) {
          return parsed;
        }
      }
      return INITIAL_REPORTS;
    } catch {
      return INITIAL_REPORTS;
    }
  });

  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.favorites);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.every((id) => typeof id === 'string')) {
          return parsed;
        }
      }
      return [];
    } catch {
      return [];
    }
  });

  const [categories, setCategories] = useState<CategoryConfig>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.categories);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (isCategoryConfig(parsed)) {
          return parsed;
        }
      }
      return DEFAULT_CATEGORIES;
    } catch {
      return DEFAULT_CATEGORIES;
    }
  });

  const [currentUser, setCurrentUser] = useState<UserAccount | null>(() => {
    try {
      if (typeof window !== 'undefined') {
        localStorage.removeItem('haust_hub_user_v4_clean');
      }
      const saved = localStorage.getItem(STORAGE_KEYS.user);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (isUserAccount(parsed)) {
          return parsed;
        }
      }
      // localStorage 丢失或被清理时尝试从持久化 Cookie 自动恢复会话
      const fromCookie = readUserCookie();
      if (fromCookie) {
        return fromCookie;
      }
      return null;
    } catch {
      return readUserCookie();
    }
  });

  const [verifiedAdminCode, setVerifiedAdminCode] = useState<string>(() => {
    try {
      if (typeof sessionStorage !== 'undefined') {
        return sessionStorage.getItem(ADMIN_SESSION_KEY) || '';
      }
      return '';
    } catch {
      return '';
    }
  });

  const [savedAccounts, setSavedAccounts] = useState<SavedLoginProfile[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.savedAccounts);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.every(isSavedLoginProfile)) {
          return parsed.filter((a) => a.role === 'student');
        }
      }
      return [];
    } catch {
      return [];
    }
  });

  const [siteAnnouncement, setSiteAnnouncement] = useState<SiteAnnouncement | null>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.announcement);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (isSiteAnnouncement(parsed) && parsed.isActive && parsed.content.trim().length > 0) {
          return parsed;
        }
      }
      return null;
    } catch {
      return null;
    }
  });

  const [localSiteStats, setLocalSiteStats] = useState<LocalSiteStats>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.localSiteStats);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (isLocalSiteStats(parsed)) {
          return parsed;
        }
      }
      return createEmptyLocalStats();
    } catch {
      return createEmptyLocalStats();
    }
  });

  const [remoteSummary, setRemoteSummary] = useState<SiteUsageSummary | null>(null);
  const [isLoadingSummary, setIsLoadingSummary] = useState(false);

  const [forumPosts, setForumPosts] = useState<ForumPost[]>(() => {
    try {
      if (typeof window !== 'undefined') {
        localStorage.removeItem('haust_hub_forum_v1');
        localStorage.removeItem('haust_hub_forum_v2_clean');
      }
      const saved = localStorage.getItem(STORAGE_KEYS.forum);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0 && parsed.every(isForumPost)) {
          return parsed;
        }
      }
      return INITIAL_FORUM_POSTS;
    } catch {
      return INITIAL_FORUM_POSTS;
    }
  });

  const [isRemoteForum, setIsRemoteForum] = useState(false);
  const [isSyncingForum, setIsSyncingForum] = useState(false);

  // 页面挂载、标签页激活与定时同步真实论坛后端 + 站主公告 + 公开下载统计
  const refreshForumPosts = useCallback(async () => {
    setIsSyncingForum(true);
    try {
      const { posts, campusItems, announcement, publicStats, isRemote } = await forumApi.getPosts();
      setIsRemoteForum(isRemote);
      if (isRemote) {
        if (Array.isArray(posts) && posts.every(isForumPost)) {
          setForumPosts(posts);
        }
        if (Array.isArray(campusItems) && campusItems.length > 0) {
          setItems((prev) => {
            const existingIds = new Set(prev.map((i) => i.id));
            const newRemoteItems = campusItems.filter((ci) => ci && ci.id && !existingIds.has(ci.id));
            return newRemoteItems.length > 0 ? [...newRemoteItems, ...prev] : prev;
          });
        }
        setSiteAnnouncement(announcement);
        if (publicStats) {
          setLocalSiteStats((prev) => ({
            ...prev,
            totalDownloads: Math.max(prev.totalDownloads, publicStats.totalDownloads),
            itemDownloads: { ...prev.itemDownloads, ...publicStats.itemDownloads },
          }));
          setItems((prev) =>
            prev.map((it) => {
              if (!it.study) return it;
              const remoteDl = publicStats.itemDownloads[it.id];
              if (typeof remoteDl === 'number' && remoteDl > it.study.downloads) {
                return { ...it, study: { ...it.study, downloads: remoteDl } };
              }
              return it;
            })
          );
        }
      }
    } catch (err) {
      console.warn('获取论坛数据失败:', err);
      setIsRemoteForum(false);
    } finally {
      setIsSyncingForum(false);
    }
  }, []);

  useEffect(() => {
    const initTimer = window.setTimeout(() => {
      void refreshForumPosts();
    }, 0);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refreshForumPosts();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    const pollTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshForumPosts();
      }
    }, 30000);

    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(pollTimer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [refreshForumPosts]);

  // 上报页面访问（每个浏览器会话上报一次 PV，并使用持久化 visitorId 去重计 UV）
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (visitReportedInRuntime) return;
      try {
        if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(VISIT_SESSION_KEY)) {
          visitReportedInRuntime = true;
          return;
        }
        visitReportedInRuntime = true;
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.setItem(VISIT_SESSION_KEY, '1');
        }
      } catch {
        visitReportedInRuntime = true;
      }

      const visitorId = getOrCreateVisitorId();
      const device = getClientDevice();
      const today = getBeijingDateString();
      const nowTime = getBeijingTimeString();

      setLocalSiteStats((prev) => {
        const isNewVisitor = !prev.uniqueVisitorIds.includes(visitorId);
        const nextUniqueIds = isNewVisitor
          ? [...prev.uniqueVisitorIds, visitorId]
          : prev.uniqueVisitorIds;
        const nextDeviceCounts = { ...prev.deviceCounts };
        if (isNewVisitor || Object.keys(nextDeviceCounts).length === 0) {
          const prevDeviceCount = Object.hasOwn(nextDeviceCounts, device)
            ? nextDeviceCounts[device]
            : 0;
          nextDeviceCounts[device] = prevDeviceCount + 1;
        }
        const prevBucket = prev.dailyStats[today] || { pv: 0, uvIds: [] };
        const nextUvIds = prevBucket.uvIds.includes(visitorId)
          ? prevBucket.uvIds
          : [...prevBucket.uvIds, visitorId];
        return {
          ...prev,
          totalVisits: prev.totalVisits + 1,
          uniqueVisitorIds: nextUniqueIds,
          deviceCounts: nextDeviceCounts,
          dailyStats: {
            ...prev.dailyStats,
            [today]: {
              pv: prevBucket.pv + 1,
              uvIds: nextUvIds,
            },
          },
          updatedAt: nowTime,
        };
      });

      void forumApi.reportVisit(visitorId, device);
    }, 0);

    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.items, JSON.stringify(items));
  }, [items]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.reports, JSON.stringify(reports));
  }, [reports]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify(favorites));
  }, [favorites]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.categories, JSON.stringify(categories));
  }, [categories]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.forum, JSON.stringify(forumPosts));
  }, [forumPosts]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.savedAccounts, JSON.stringify(savedAccounts));
  }, [savedAccounts]);

  useEffect(() => {
    if (siteAnnouncement && siteAnnouncement.isActive && siteAnnouncement.content.trim()) {
      localStorage.setItem(STORAGE_KEYS.announcement, JSON.stringify(siteAnnouncement));
    } else {
      localStorage.removeItem(STORAGE_KEYS.announcement);
    }
  }, [siteAnnouncement]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.localSiteStats, JSON.stringify(localSiteStats));
  }, [localSiteStats]);

  const [loginRecords, setLoginRecords] = useState<LoginRecord[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.loginRecords);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.every(isLoginRecord)) {
          return parsed;
        }
      }
      return INITIAL_LOGIN_RECORDS;
    } catch {
      return INITIAL_LOGIN_RECORDS;
    }
  });

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.loginRecords, JSON.stringify(loginRecords));
  }, [loginRecords]);

  const upsertSavedAccount = useCallback((user: UserAccount, device: string, timeStr: string) => {
    if (user.role !== 'student') return;
    const profile: SavedLoginProfile = {
      userId: user.id,
      studentId: user.studentId,
      name: user.name,
      college: user.college,
      role: user.role,
      avatarText: user.avatarText,
      lastLoginAt: timeStr,
      device,
    };
    setSavedAccounts((prev) => {
      const filtered = prev.filter(
        (p) => !(p.userId === user.id || (p.name === user.name && p.college === user.college))
      );
      return [profile, ...filtered].slice(0, 8);
    });
  }, []);

  const recordLogin = useCallback(
    (user: UserAccount, explicitAdminCode?: string) => {
      const timeStr = getBeijingTimeString();
      const device = getClientDevice();
      const newRecord: LoginRecord = {
        id: `rec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        userId: user.id,
        name: user.name,
        college: user.college,
        role: user.role,
        loginTime: timeStr,
        device,
        avatarText: user.avatarText,
      };
      setLoginRecords((prev) => {
        const filtered = prev.filter(
          (r) =>
            !(
              (r.userId && r.userId === user.id) ||
              (r.name === user.name && r.college === user.college && r.role === user.role)
            )
        );
        return [newRecord, ...filtered];
      });
      upsertSavedAccount(user, device, timeStr);
      const adminCodeToSend =
        user.role === 'admin'
          ? explicitAdminCode || verifiedAdminCode || ADMIN_ACCESS_CODE
          : undefined;
      void forumApi.syncLoginRecord({
        userId: user.id,
        name: user.name,
        college: user.college,
        role: user.role,
        device,
        avatarText: user.avatarText,
        ...(adminCodeToSend ? { adminCode: adminCodeToSend } : {}),
      });
    },
    [upsertSavedAccount, verifiedAdminCode]
  );

  useEffect(() => {
    if (currentUser) {
      localStorage.setItem(STORAGE_KEYS.user, JSON.stringify(currentUser));
      writeUserCookie(currentUser);
    } else {
      localStorage.removeItem(STORAGE_KEYS.user);
      writeUserCookie(null);
    }
  }, [currentUser]);

  const toggleFavorite = useCallback((id: string) => {
    setFavorites((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }, []);

  const incrementView = useCallback((id: string) => {
    setItems((prev) =>
      prev.map((it) => (it.id === id ? { ...it, views: it.views + 1 } : it))
    );
  }, []);

  const incrementDownload = useCallback(
    (id: string) => {
      if (!currentUser) return;
      setItems((prev) =>
        prev.map((it) =>
          it.id === id && it.study
            ? {
                ...it,
                study: { ...it.study, downloads: it.study.downloads + 1 },
              }
            : it
        )
      );
      setLocalSiteStats((prev) => {
        const prevItemDownloads = Object.hasOwn(prev.itemDownloads, id)
          ? prev.itemDownloads[id]
          : 0;
        return {
          ...prev,
          totalDownloads: prev.totalDownloads + 1,
          itemDownloads: {
            ...prev.itemDownloads,
            [id]: prevItemDownloads + 1,
          },
          updatedAt: getBeijingTimeString(),
        };
      });
      void forumApi.recordDownload(id, currentUser.id, currentUser.name);
    },
    [currentUser]
  );

  const addItem = useCallback((newItem: CampusItem) => {
    setItems((prev) => [newItem, ...prev]);
    void forumApi.createCampusItem(newItem);
  }, []);

  const updateItem = useCallback((id: string, patch: Partial<CampusItem>) => {
    setItems((prev) =>
      prev.map((it) => (it.id === id ? { ...it, ...patch } : it))
    );
  }, []);

  const updateItemStatus = useCallback((id: string, status: VerifyStatus) => {
    setItems((prev) =>
      prev.map((it) => (it.id === id ? { ...it, status } : it))
    );
  }, []);

  const deleteItem = useCallback((id: string) => {
    setItems((prev) => prev.filter((it) => it.id !== id));
  }, []);

  const addReport = useCallback((report: Omit<ReportItem, 'id' | 'createdAt' | 'status'>) => {
    const newReport: ReportItem = {
      ...report,
      id: `rep-${Date.now()}`,
      createdAt: new Date().toISOString().slice(0, 10),
      status: 'pending',
    };
    setReports((prev) => [newReport, ...prev]);
  }, []);

  const resolveReport = useCallback(
    (reportId: string, resolution: string, markItemStatus?: VerifyStatus) => {
      const target = reports.find((r) => r.id === reportId);
      setReports((prev) =>
        prev.map((r) =>
          r.id === reportId ? { ...r, status: 'resolved', resolution } : r
        )
      );
      if (target && markItemStatus) {
        setItems((prev) =>
          prev.map((it) =>
            it.id === target.itemId ? { ...it, status: markItemStatus } : it
          )
        );
      }
    },
    [reports]
  );

  const addCategoryOption = useCallback(
    (key: keyof CategoryConfig, value: string) => {
      const trimmed = value.trim();
      if (!trimmed) return;
      setCategories((prev) => ({
        ...prev,
        [key]: prev[key].includes(trimmed) ? prev[key] : [...prev[key], trimmed],
      }));
    },
    []
  );

  const removeCategoryOption = useCallback(
    (key: keyof CategoryConfig, value: string) => {
      setCategories((prev) => ({
        ...prev,
        [key]: prev[key].filter((v) => v !== value),
      }));
    },
    []
  );

  const loginAsDemo = useCallback(
    (role: 'student') => {
      const found = DEMO_USERS.find((u) => u.role === role);
      if (found) {
        setCurrentUser(found);
        recordLogin(found);
      }
    },
    [recordLogin]
  );

  const refreshAdminSummary = useCallback(
    async (explicitCode?: string) => {
      const fallbackCode = currentUser?.role === 'admin' ? ADMIN_ACCESS_CODE : '';
      const codeToUse = (explicitCode ?? (verifiedAdminCode || fallbackCode)).trim();
      if (!codeToUse) return;
      setIsLoadingSummary(true);
      try {
        const res = await forumApi.getAdminSummary(codeToUse);
        if (res.isRemote && !res.unauthorized) {
          if (res.summary) {
            setRemoteSummary(res.summary);
          }
          if (Array.isArray(res.loginRecords)) {
            setLoginRecords((prev) => mergeLoginRecords(res.loginRecords!, prev));
          }
          setSiteAnnouncement(res.announcement);
        }
      } finally {
        setIsLoadingSummary(false);
      }
    },
    [currentUser?.role, verifiedAdminCode]
  );

  useEffect(() => {
    if (currentUser?.role === 'admin') {
      const codeToUse = verifiedAdminCode || ADMIN_ACCESS_CODE;
      const timer = window.setTimeout(() => {
        void refreshAdminSummary(codeToUse);
      }, 0);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [currentUser?.role, verifiedAdminCode, refreshAdminSummary]);

  const loginAdminWithCode = useCallback(
    (code: string): boolean => {
      const trimmed = code.trim();
      if (trimmed !== ADMIN_ACCESS_CODE) return false;
      setVerifiedAdminCode(trimmed);
      try {
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.setItem(ADMIN_SESSION_KEY, trimmed);
        }
      } catch {
        // 忽略 sessionStorage 限制
      }
      const admin = DEMO_USERS.find((u) => u.role === 'admin');
      if (admin) {
        setCurrentUser(admin);
        recordLogin(admin, trimmed);
      }
      void refreshAdminSummary(trimmed);
      return true;
    },
    [recordLogin, refreshAdminSummary]
  );

  const registerStudent = useCallback(
    (name: string, college: string) => {
      const trimmedName = name.trim();
      const trimmedCollege = college.trim();
      if (!trimmedName) return;

      // 优先复用同一姓名+学院的已有 userId，保障历史发帖/归属不丢失
      const matchedSaved = savedAccounts.find(
        (p) => p.role === 'student' && p.name === trimmedName && p.college === trimmedCollege
      );
      const matchedRecord = loginRecords.find(
        (r) =>
          r.role === 'student' &&
          r.name === trimmedName &&
          r.college === trimmedCollege &&
          Boolean(r.userId)
      );
      const stableId = matchedSaved?.userId || matchedRecord?.userId || `stu_${Date.now()}`;

      const user: UserAccount = {
        id: stableId,
        studentId: matchedSaved?.studentId,
        name: trimmedName,
        college: trimmedCollege,
        role: 'student',
        avatarText: trimmedName.slice(0, 1) || '同',
      };
      setCurrentUser(user);
      recordLogin(user);
    },
    [loginRecords, recordLogin, savedAccounts]
  );

  const loginWithSavedAccount = useCallback(
    (profile: SavedLoginProfile) => {
      const user: UserAccount = {
        id: profile.userId,
        studentId: profile.studentId,
        name: profile.name,
        college: profile.college,
        role: profile.role,
        avatarText: profile.avatarText,
      };
      setCurrentUser(user);
      recordLogin(user);
    },
    [recordLogin]
  );

  const removeSavedAccount = useCallback((userId: string) => {
    setSavedAccounts((prev) => prev.filter((p) => p.userId !== userId));
  }, []);

  const logout = useCallback(() => {
    setCurrentUser(null);
    setVerifiedAdminCode('');
    setRemoteSummary(null);
    writeUserCookie(null);
    try {
      localStorage.removeItem(STORAGE_KEYS.user);
    } catch {
      // ignore
    }
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem(ADMIN_SESSION_KEY);
      }
    } catch {
      // ignore
    }
  }, []);

  const publishAnnouncement = useCallback(
    async (title: string, content: string): Promise<{ ok: boolean; error?: string }> => {
      const trimmedContent = content.trim();
      if (!trimmedContent) {
        return { ok: false, error: '公告正文不能为空' };
      }
      const trimmedTitle = title.trim() || '站主公告';
      const now = getBeijingTimeString();
      const codeToUse = verifiedAdminCode || (currentUser?.role === 'admin' ? ADMIN_ACCESS_CODE : '');
      if (!codeToUse) {
        return { ok: false, error: '请重新验证管理员口令后再发布公告' };
      }

      const nextLocal: SiteAnnouncement = {
        id: siteAnnouncement?.id || `ann-${Date.now()}`,
        title: trimmedTitle,
        content: trimmedContent,
        isActive: true,
        publishedAt: siteAnnouncement?.isActive ? siteAnnouncement.publishedAt : now,
        updatedAt: now,
        authorName: currentUser?.name || '站主',
      };

      const res = await forumApi.setAnnouncement(codeToUse, {
        title: trimmedTitle,
        content: trimmedContent,
        isActive: true,
        authorName: currentUser?.name || '站主',
      });

      if (res.isRemote && res.unauthorized) {
        return { ok: false, error: '管理员口令校验失败，无权发布公告' };
      }

      setSiteAnnouncement(res.isRemote ? res.announcement || nextLocal : nextLocal);
      return { ok: true };
    },
    [currentUser, siteAnnouncement, verifiedAdminCode]
  );

  const withdrawAnnouncement = useCallback(async (): Promise<{
    ok: boolean;
    error?: string;
  }> => {
    const codeToUse = verifiedAdminCode || (currentUser?.role === 'admin' ? ADMIN_ACCESS_CODE : '');
    if (!codeToUse) {
      return { ok: false, error: '请重新验证管理员口令后再撤回公告' };
    }
    const res = await forumApi.setAnnouncement(codeToUse, null);
    if (res.isRemote && res.unauthorized) {
      return { ok: false, error: '管理员口令校验失败，无权撤回公告' };
    }
    setSiteAnnouncement(null);
    return { ok: true };
  }, [currentUser, verifiedAdminCode]);

  const resolveAdminCode = useCallback(() => {
    return verifiedAdminCode || (currentUser?.role === 'admin' ? ADMIN_ACCESS_CODE : '');
  }, [currentUser?.role, verifiedAdminCode]);

  const listSnapshots = useCallback(async () => {
    const codeToUse = resolveAdminCode();
    if (!codeToUse) {
      return {
        snapshots: [],
        total: 0,
        keep: 0,
        autoIntervalMinutes: 0,
        storage: 'unknown',
        error: '请先验证管理员口令',
      };
    }
    return forumApi.listSnapshots(codeToUse);
  }, [resolveAdminCode]);

  const createDataSnapshot = useCallback(async () => {
    const codeToUse = resolveAdminCode();
    if (!codeToUse) {
      return { ok: false, error: '请先验证管理员口令' };
    }
    return forumApi.createSnapshot(codeToUse);
  }, [resolveAdminCode]);

  const restoreDataSnapshot = useCallback(
    async (snapshotId: string) => {
      const codeToUse = resolveAdminCode();
      if (!codeToUse) {
        return { ok: false, error: '请先验证管理员口令' };
      }
      return forumApi.restoreSnapshot(codeToUse, snapshotId);
    },
    [resolveAdminCode]
  );

  const addForumPost = useCallback(
    async (
      postData: Omit<ForumPost, 'id' | 'createdAt' | 'views' | 'likes' | 'comments'>
    ): Promise<boolean> => {
      if (!currentUser) {
        return false;
      }
      // 乐观即时写入视图
      const timeStr = getBeijingTimeString();
      const tempId = `post-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const newPost: ForumPost = {
        ...postData,
        authorId: currentUser.id,
        id: tempId,
        createdAt: timeStr,
        views: 1,
        likes: 0,
        comments: [],
      };
      setForumPosts((prev) => [newPost, ...prev]);

      // 同步提交到后端云数据库
      try {
        const { post, isRemote } = await forumApi.createPost({
          ...postData,
          authorId: currentUser.id,
        });
        if (isRemote) {
          if (post) {
            setForumPosts((prev) => prev.map((p) => (p.id === tempId ? post : p)));
            setIsRemoteForum(true);
            return true;
          }
          setForumPosts((prev) => prev.filter((p) => p.id !== tempId));
          return false;
        }
        setIsRemoteForum(false);
        return true;
      } catch (e) {
        console.warn('后端发帖同步失败，保存在本地:', e);
        return true;
      }
    },
    [currentUser]
  );

  const likeForumPost = useCallback((postId: string) => {
    setForumPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, likes: p.likes + 1 } : p))
    );
    forumApi.likePost(postId).catch(() => {});
  }, []);

  const incrementForumView = useCallback((postId: string) => {
    setForumPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, views: p.views + 1 } : p))
    );
    forumApi.incrementView(postId).catch(() => {});
  }, []);

  const addForumComment = useCallback(
    async (
      postId: string,
      commentData: Omit<ForumComment, 'id' | 'createdAt' | 'likes'>
    ): Promise<boolean> => {
      if (!currentUser) {
        return false;
      }
      const timeStr = getBeijingTimeString();
      const tempCommentId = `comm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const newComment: ForumComment = {
        ...commentData,
        authorId: currentUser.id,
        id: tempCommentId,
        createdAt: timeStr,
        likes: 0,
      };
      setForumPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? { ...p, comments: [...(p.comments || []), newComment] }
            : p
        )
      );

      // 同步到后端
      try {
        const { comment, isRemote } = await forumApi.addComment(postId, {
          ...commentData,
          authorId: currentUser.id,
        });
        if (isRemote) {
          if (comment) {
            setForumPosts((prev) =>
              prev.map((p) =>
                p.id === postId
                  ? {
                      ...p,
                      comments: (p.comments || []).map((c) =>
                        c.id === tempCommentId ? comment : c
                      ),
                    }
                  : p
              )
            );
            setIsRemoteForum(true);
            return true;
          }
          setForumPosts((prev) =>
            prev.map((p) =>
              p.id === postId
                ? {
                    ...p,
                    comments: (p.comments || []).filter((c) => c.id !== tempCommentId),
                  }
                : p
            )
          );
          return false;
        }
        return true;
      } catch (e) {
        console.warn('后端评论同步异常:', e);
        return true;
      }
    },
    [currentUser]
  );

  const deleteForumPost = useCallback(
    (postId: string) => {
      setForumPosts((prev) => prev.filter((p) => p.id !== postId));
      const codeToUse =
        verifiedAdminCode || (currentUser?.role === 'admin' ? ADMIN_ACCESS_CODE : undefined);
      forumApi
        .deletePost(postId, {
          authorId: currentUser?.id,
          adminCode: codeToUse,
        })
        .catch(() => {});
    },
    [currentUser, verifiedAdminCode]
  );

  const deleteLoginRecord = useCallback(
    (id: string) => {
      setLoginRecords((prev) => prev.filter((r) => r.id !== id));
      const codeToUse =
        verifiedAdminCode || (currentUser?.role === 'admin' ? ADMIN_ACCESS_CODE : '');
      if (codeToUse) {
        void forumApi.deleteLoginRecord(codeToUse, id);
      }
    },
    [currentUser, verifiedAdminCode]
  );

  const localSummary = useMemo<SiteUsageSummary>(() => {
    const todayDate = getBeijingDateString();
    const todayBucket = localSiteStats.dailyStats[todayDate];
    const studentRecords = loginRecords.filter((r) => r.role !== 'admin');

    const collegeMap = new Map<string, number>();
    for (const rec of studentRecords) {
      collegeMap.set(rec.college, (collegeMap.get(rec.college) || 0) + 1);
    }
    const collegeBreakdown = Array.from(collegeMap.entries())
      .map(([college, count]) => ({ college, count }))
      .sort((a, b) => b.count - a.count);

    const deviceBreakdown = Object.entries(localSiteStats.deviceCounts)
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count);

    const dailyHistory = Object.entries(localSiteStats.dailyStats)
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-7)
      .map(([date, bucket]) => ({
        date,
        uv: bucket.uvIds.length,
        pv: bucket.pv,
      }));

    const itemStudyDownloads = items.reduce((sum, it) => sum + (it.study?.downloads || 0), 0);
    const totalForumComments = forumPosts.reduce(
      (sum, p) => sum + (Array.isArray(p.comments) ? p.comments.length : 0),
      0
    );

    return {
      totalUniqueVisitors: Math.max(localSiteStats.uniqueVisitorIds.length, 1),
      totalPageViews: Math.max(localSiteStats.totalVisits, 1),
      todayUniqueVisitors: todayBucket ? todayBucket.uvIds.length : 1,
      todayPageViews: todayBucket ? todayBucket.pv : 1,
      todayDate,
      registeredUsersCount: studentRecords.length,
      totalDownloads: Math.max(localSiteStats.totalDownloads, itemStudyDownloads),
      totalForumPosts: forumPosts.length,
      totalForumComments,
      collegeCount: collegeMap.size,
      deviceBreakdown,
      collegeBreakdown,
      dailyHistory,
      source: 'local',
      updatedAt: localSiteStats.updatedAt,
    };
  }, [forumPosts, items, localSiteStats, loginRecords]);

  const siteSummary = useMemo<SiteUsageSummary>(() => {
    if (!remoteSummary) return localSummary;
    return {
      ...remoteSummary,
      totalUniqueVisitors: Math.max(
        remoteSummary.totalUniqueVisitors,
        localSummary.totalUniqueVisitors
      ),
      totalPageViews: Math.max(remoteSummary.totalPageViews, localSummary.totalPageViews),
      todayUniqueVisitors: Math.max(
        remoteSummary.todayUniqueVisitors,
        localSummary.todayUniqueVisitors
      ),
      todayPageViews: Math.max(remoteSummary.todayPageViews, localSummary.todayPageViews),
      registeredUsersCount: Math.max(
        remoteSummary.registeredUsersCount,
        localSummary.registeredUsersCount
      ),
      totalDownloads: Math.max(remoteSummary.totalDownloads, localSummary.totalDownloads),
      collegeCount: Math.max(remoteSummary.collegeCount, localSummary.collegeCount),
      collegeBreakdown:
        remoteSummary.collegeBreakdown.length > 0
          ? remoteSummary.collegeBreakdown
          : localSummary.collegeBreakdown,
      deviceBreakdown:
        remoteSummary.deviceBreakdown.length > 0
          ? remoteSummary.deviceBreakdown
          : localSummary.deviceBreakdown,
      dailyHistory:
        remoteSummary.dailyHistory.length > 0
          ? remoteSummary.dailyHistory
          : localSummary.dailyHistory,
    };
  }, [localSummary, remoteSummary]);

  const clearAllMockData = useCallback(async () => {
    setItems([]);
    setReports([]);
    setCategories(DEFAULT_CATEGORIES);
    setFavorites([]);
    setForumPosts([]);
    setLoginRecords([]);
    setSavedAccounts([]);
    setSiteAnnouncement(null);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEYS.items, JSON.stringify([]));
        localStorage.setItem(STORAGE_KEYS.reports, JSON.stringify([]));
        localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify([]));
        localStorage.setItem(STORAGE_KEYS.forum, JSON.stringify([]));
        localStorage.setItem(STORAGE_KEYS.loginRecords, JSON.stringify([]));
        localStorage.setItem(STORAGE_KEYS.savedAccounts, JSON.stringify([]));
        localStorage.removeItem(STORAGE_KEYS.announcement);
      }
    } catch {
      // ignore
    }
    // 同步清空云端/服务器本地数据库
    await forumApi.clearAllMockData(ADMIN_ACCESS_CODE);
  }, []);

  const resetDemoData = useCallback(() => {
    setItems(INITIAL_CAMPUS_ITEMS);
    setReports(INITIAL_REPORTS);
    setCategories(DEFAULT_CATEGORIES);
    setFavorites([]);
    setForumPosts(INITIAL_FORUM_POSTS);
    setLoginRecords(INITIAL_LOGIN_RECORDS);
  }, []);

  return {
    items,
    reports,
    favorites,
    categories,
    currentUser,
    savedAccounts,
    siteAnnouncement,
    siteSummary,
    isLoadingSummary,
    forumPosts,
    loginRecords,
    isRemoteForum,
    isSyncingForum,
    refreshForumPosts,
    refreshAdminSummary,
    publishAnnouncement,
    withdrawAnnouncement,
    listSnapshots,
    createDataSnapshot,
    restoreDataSnapshot,
    toggleFavorite,
    incrementView,
    incrementDownload,
    addItem,
    updateItem,
    updateItemStatus,
    deleteItem,
    addReport,
    resolveReport,
    addCategoryOption,
    removeCategoryOption,
    loginAsDemo,
    loginAdminWithCode,
    registerStudent,
    loginWithSavedAccount,
    removeSavedAccount,
    logout,
    clearAllMockData,
    resetDemoData,
    addForumPost,
    likeForumPost,
    incrementForumView,
    addForumComment,
    deleteForumPost,
    deleteLoginRecord,
  };
}

export const SECTION_META: Record<
  SectionType,
  { label: string; shortLabel: string; accent: string; badgeBg: string; desc: string }
> = {
  study: {
    label: '学习资料区',
    shortLabel: '学习资料',
    accent: 'text-blue-600',
    badgeBg: 'bg-blue-50 text-blue-700 border-blue-200',
    desc: '期末试题 · 课程笔记 · 考研真题',
  },
  competition: {
    label: '竞赛项目区',
    shortLabel: '竞赛项目',
    accent: 'text-indigo-600',
    badgeBg: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    desc: '学科竞赛 · 科研招募 · 队友匹配',
  },
  job: {
    label: '兼职就业区',
    shortLabel: '兼职就业',
    accent: 'text-emerald-600',
    badgeBg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    desc: '校内勤工 · 家教直聘 · 名企实习',
  },
  market: {
    label: '二手交易区',
    shortLabel: '二手交易',
    accent: 'text-amber-600',
    badgeBg: 'bg-amber-50 text-amber-700 border-amber-200',
    desc: '教材书籍 · 数码外设 · 校内面交',
  },
  official: {
    label: '校园通知聚合',
    shortLabel: '校园通知',
    accent: 'text-cyan-600',
    badgeBg: 'bg-cyan-50 text-cyan-700 border-cyan-200',
    desc: '教务考务 · 评奖评优 · 校内动态转发',
  },
};
