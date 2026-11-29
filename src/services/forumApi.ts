import type {
  CampusItem,
  ForumComment,
  ForumPost,
  LoginRecord,
  SiteAnnouncement,
  SiteUsageSummary,
} from '../types/campus';

const API_BASE = '/api/forum';

/**
 * 管理员令牌只保存在内存中：口令仅用于换取令牌，之后所有请求自动附带
 * X-Admin-Token 头，避免明文口令在每次请求中重复传输。
 */
let adminTokenCache = '';

export function setForumAdminToken(token: string): void {
  adminTokenCache = token || '';
}

function forumFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (adminTokenCache) headers.set('X-Admin-Token', adminTokenCache);
  return fetch(input, { ...init, headers });
}

function formatBeijingTime(date: Date = new Date()): string {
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

function isJsonResponse(res: Response): boolean {
  const ct = res.headers.get('content-type') || '';
  return res.ok && ct.includes('application/json');
}

function hasJsonPayload(res: Response): boolean {
  const ct = res.headers.get('content-type') || '';
  return ct.includes('application/json');
}

function normalizePost(raw: ForumPost): ForumPost {
  return {
    ...raw,
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    comments: Array.isArray(raw.comments)
      ? raw.comments.map((c) => ({ ...c, likes: c.likes ?? 0 }))
      : [],
  };
}

export interface ForumBundleResult {
  posts: ForumPost[] | null;
  campusItems: CampusItem[] | null;
  announcement: SiteAnnouncement | null;
  publicStats: {
    totalDownloads: number;
    itemDownloads: Record<string, number>;
  } | null;
  isRemote: boolean;
}

export const forumApi = {
  /**
   * 用站长口令换取短期签名令牌（口令只传输一次，不在前端常驻）
   */
  async adminLogin(code: string): Promise<{ ok: boolean; token?: string; error?: string }> {
    try {
      const res = await forumFetch(API_BASE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ action: 'admin_login', code }),
      });
      const json = hasJsonPayload(res) ? await res.json() : null;
      if (res.ok && json?.success && typeof json.token === 'string') {
        return { ok: true, token: json.token };
      }
      const error =
        res.status === 429
          ? '尝试次数过多，请稍后再试'
          : typeof json?.error === 'string'
            ? json.error
            : '口令校验失败';
      return { ok: false, error };
    } catch {
      return { ok: false, error: '网络异常，请稍后重试' };
    }
  },

  /**
   * 从后端拉取最新全局真实帖子、站主公告及公开下载统计；不可达或非 JSON 响应时返回 isRemote: false
   */
  async getPosts(): Promise<ForumBundleResult> {
    try {
      const res = await forumFetch(API_BASE, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      });
      if (!isJsonResponse(res)) {
        return { posts: null, campusItems: null, announcement: null, publicStats: null, isRemote: false };
      }
      const json = await res.json();
      const rawList = Array.isArray(json.posts)
        ? json.posts
        : Array.isArray(json.data)
          ? json.data
          : null;
      if (rawList) {
        const announcement: SiteAnnouncement | null =
          json.announcement &&
          typeof json.announcement === 'object' &&
          json.announcement.isActive &&
          typeof json.announcement.content === 'string' &&
          json.announcement.content.trim().length > 0
            ? (json.announcement as SiteAnnouncement)
            : null;
        const publicStats =
          json.publicStats && typeof json.publicStats === 'object'
            ? {
                totalDownloads:
                  typeof json.publicStats.totalDownloads === 'number'
                    ? json.publicStats.totalDownloads
                    : 0,
                itemDownloads:
                  json.publicStats.itemDownloads &&
                  typeof json.publicStats.itemDownloads === 'object'
                    ? (json.publicStats.itemDownloads as Record<string, number>)
                    : {},
              }
            : null;
        return {
          posts: rawList.map(normalizePost),
          campusItems: Array.isArray(json.campusItems) ? (json.campusItems as CampusItem[]) : null,
          announcement,
          publicStats,
          isRemote: true,
        };
      }
      return { posts: null, campusItems: null, announcement: null, publicStats: null, isRemote: false };
    } catch (err) {
      console.warn('后端论坛服务不可达，保持本地缓存:', err);
      return { posts: null, campusItems: null, announcement: null, publicStats: null, isRemote: false };
    }
  },

  /**
   * 发布新话题帖子到云端后端
   */
  async createPost(
    post: Omit<ForumPost, 'id' | 'createdAt' | 'views' | 'likes' | 'comments'>
  ): Promise<{ post: ForumPost | null; isRemote: boolean; error?: string }> {
    try {
      const res = await forumFetch(API_BASE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ action: 'create', post }),
      });
      if (hasJsonPayload(res)) {
        const json = await res.json();
        if (res.ok && json.success && json.post) {
          return { post: normalizePost(json.post), isRemote: true };
        }
        return {
          post: null,
          isRemote: true,
          error: typeof json.error === 'string' ? json.error : '发帖失败，请先登录',
        };
      }
    } catch (err) {
      console.warn('云端发帖失败，转本地保存:', err);
    }

    const localPost: ForumPost = {
      ...post,
      tags: Array.isArray(post.tags) ? post.tags : [],
      id: `post-local-${Date.now()}`,
      createdAt: formatBeijingTime(),
      views: 1,
      likes: 0,
      comments: [],
    };
    return { post: localPost, isRemote: false };
  },

  /**
   * 提交评论到云端后端
   */
  async addComment(
    postId: string,
    comment: Omit<ForumComment, 'id' | 'createdAt' | 'likes'>
  ): Promise<{ comment: ForumComment | null; isRemote: boolean; error?: string }> {
    try {
      const res = await forumFetch(API_BASE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ action: 'comment', postId, comment }),
      });
      if (hasJsonPayload(res)) {
        const json = await res.json();
        if (res.ok && json.success && json.comment) {
          return {
            comment: { ...json.comment, likes: json.comment.likes ?? 0 },
            isRemote: true,
          };
        }
        return {
          comment: null,
          isRemote: true,
          error: typeof json.error === 'string' ? json.error : '评论失败，请先登录',
        };
      }
    } catch (err) {
      console.warn('云端评论失败，转本地记录:', err);
    }

    const localComment: ForumComment = {
      ...comment,
      id: `c-local-${Date.now()}`,
      createdAt: formatBeijingTime(),
      likes: 0,
    };
    return { comment: localComment, isRemote: false };
  },

  /**
   * 点赞帖子
   */
  async likePost(postId: string): Promise<boolean> {
    try {
      const res = await forumFetch(API_BASE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ action: 'like', postId }),
      });
      if (!isJsonResponse(res)) return false;
      const json = await res.json();
      return Boolean(json.success);
    } catch {
      return false;
    }
  },

  /**
   * 累加帖子围观次数
   */
  async incrementView(postId: string): Promise<boolean> {
    try {
      const res = await forumFetch(API_BASE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ action: 'view', postId }),
      });
      if (!isJsonResponse(res)) return false;
      const json = await res.json();
      return Boolean(json.success);
    } catch {
      return false;
    }
  },

  /**
   * 删除帖子（支持发帖人本人或管理员鉴权）
   */
  async deletePost(
    postId: string,
    auth?: { authorId?: string; adminCode?: string }
  ): Promise<boolean> {
    try {
      const res = await forumFetch(`${API_BASE}?postId=${encodeURIComponent(postId)}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          postId,
          authorId: auth?.authorId,
          adminCode: auth?.adminCode,
        }),
      });
      if (!isJsonResponse(res)) return false;
      const json = await res.json();
      return Boolean(json.success);
    } catch {
      return false;
    }
  },

  /**
   * 上报匿名访客访问（用于网站使用人数 PV/UV 汇总）
   */
  async reportVisit(visitorId: string, device: string): Promise<boolean> {
    try {
      const res = await forumFetch(API_BASE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ action: 'visit', visitorId, device }),
      });
      if (!isJsonResponse(res)) return false;
      const json = await res.json();
      return Boolean(json.success);
    } catch {
      return false;
    }
  },

  /**
   * 同步实名/管理员登录记录至云端
   */
  async syncLoginRecord(record: {
    userId: string;
    name: string;
    college: string;
    role: string;
    device: string;
    avatarText: string;
    adminCode?: string;
  }): Promise<boolean> {
    try {
      const res = await forumFetch(API_BASE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ action: 'login_record', ...record }),
      });
      if (!isJsonResponse(res)) return false;
      const json = await res.json();
      return Boolean(json.success);
    } catch {
      return false;
    }
  },

  /**
   * 上报资料下载记录（后端强校验已登录 userId）
   */
  async recordDownload(
    itemId: string,
    userId: string,
    userName: string
  ): Promise<{ isRemote: boolean; authorized: boolean }> {
    try {
      const res = await forumFetch(API_BASE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ action: 'download', itemId, userId, userName }),
      });
      if (hasJsonPayload(res)) {
        const json = await res.json();
        return { isRemote: true, authorized: Boolean(res.ok && json.success) };
      }
      return { isRemote: false, authorized: true };
    } catch {
      return { isRemote: false, authorized: true };
    }
  },

  /**
   * 管理员拉取网站使用人数汇总与云端登录档案
   */
  async getAdminSummary(adminCode: string): Promise<{
    isRemote: boolean;
    unauthorized?: boolean;
    summary: SiteUsageSummary | null;
    loginRecords: LoginRecord[] | null;
    announcement: SiteAnnouncement | null;
  }> {
    try {
      const res = await forumFetch(API_BASE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ action: 'admin_summary', adminCode }),
      });
      if (hasJsonPayload(res)) {
        const json = await res.json();
        if (res.status === 403) {
          return {
            isRemote: true,
            unauthorized: true,
            summary: null,
            loginRecords: null,
            announcement: null,
          };
        }
        if (res.ok && json.success) {
          return {
            isRemote: true,
            summary: (json.summary as SiteUsageSummary) || null,
            loginRecords: Array.isArray(json.loginRecords)
              ? (json.loginRecords as LoginRecord[])
              : null,
            announcement: (json.announcement as SiteAnnouncement | null) || null,
          };
        }
      }
    } catch {
      // 忽略网络错误走本地汇总
    }
    return { isRemote: false, summary: null, loginRecords: null, announcement: null };
  },

  /**
   * 管理员发布、更新或撤回首页“站主公告”
   */
  async setAnnouncement(
    adminCode: string,
    announcement: {
      title: string;
      content: string;
      isActive: boolean;
      authorName?: string;
    } | null
  ): Promise<{
    isRemote: boolean;
    unauthorized?: boolean;
    announcement: SiteAnnouncement | null;
  }> {
    try {
      const res = await forumFetch(API_BASE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ action: 'set_announcement', adminCode, announcement }),
      });
      if (hasJsonPayload(res)) {
        const json = await res.json();
        if (res.status === 403) {
          return { isRemote: true, unauthorized: true, announcement: null };
        }
        if (res.ok && json.success) {
          return {
            isRemote: true,
            announcement: (json.announcement as SiteAnnouncement | null) || null,
          };
        }
      }
    } catch {
      // 本地降级
    }
    return { isRemote: false, announcement: null };
  },

  /**
   * 管理员删除云端登录记录
   */
  async deleteLoginRecord(adminCode: string, id: string): Promise<boolean> {
    try {
      const res = await forumFetch(API_BASE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ action: 'delete_login_record', adminCode, id }),
      });
      if (!isJsonResponse(res)) return false;
      const json = await res.json();
      return Boolean(json.success);
    } catch {
      return false;
    }
  },

  /**
   * 发布校园兼职/二手/资料条目到云端后端
   */
  async createCampusItem(
    item: CampusItem
  ): Promise<{ item: CampusItem | null; isRemote: boolean; error?: string }> {
    try {
      const res = await forumFetch(API_BASE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ action: 'create_item', item }),
      });
      if (hasJsonPayload(res)) {
        const json = await res.json();
        if (res.ok && json.success && json.item) {
          return { item: json.item as CampusItem, isRemote: true };
        }
        return {
          item: null,
          isRemote: true,
          error: typeof json.error === 'string' ? json.error : '发布失败',
        };
      }
    } catch {
      // 降级本地保存
    }
    return { item: null, isRemote: false };
  },

  /**
   * 成员上传真实 PDF 学习资料文件到服务器
   */
  async uploadPdf(
    file: File,
    userId: string
  ): Promise<{
    ok: boolean;
    url?: string;
    fileName?: string;
    fileSize?: string;
    error?: string;
  }> {
    try {
      const res = await forumFetch('/api/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/pdf',
          'X-File-Name': encodeURIComponent(file.name),
          'X-User-Id': userId,
        },
        body: file,
      });
      if (hasJsonPayload(res)) {
        const json = await res.json();
        if (res.ok && json.success && typeof json.url === 'string') {
          return {
            ok: true,
            url: json.url,
            fileName: typeof json.fileName === 'string' ? json.fileName : file.name,
            fileSize: typeof json.fileSize === 'string' ? json.fileSize : undefined,
          };
        }
        return {
          ok: false,
          error: typeof json.error === 'string' ? json.error : '上传 PDF 失败',
        };
      }
      return { ok: false, error: `服务器返回异常 (${res.status})` };
    } catch (e) {
      return {
        ok: false,
        error: e instanceof Error ? e.message : '网络异常，上传失败',
      };
    }
  },

  /**
   * 清空云端所有虚拟/演示数据
   */
  async clearAllMockData(
    adminCode: string
  ): Promise<{ ok: boolean; error?: string }> {
    try {
      const res = await forumFetch(API_BASE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ action: 'clear_all_mock_data', adminCode }),
      });
      if (hasJsonPayload(res)) {
        const json = await res.json();
        if (res.ok && json.success) {
          return { ok: true };
        }
        return { ok: false, error: typeof json.error === 'string' ? json.error : '清空失败' };
      }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : '网络异常' };
    }
    return { ok: false, error: '请求未送达' };
  },

  /**
   * 读取后台数据快照列表（用于回档）
   */
  async listSnapshots(
    adminCode: string
  ): Promise<{
    snapshots: SnapshotMeta[];
    total: number;
    keep: number;
    autoIntervalMinutes: number;
    storage: string;
    error?: string;
  }> {
    try {
      const res = await forumFetch(API_BASE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ action: 'snapshot_list', adminCode }),
      });
      if (hasJsonPayload(res)) {
        const json = await res.json();
        if (res.ok && json.success) {
          return {
            snapshots: Array.isArray(json.snapshots) ? (json.snapshots as SnapshotMeta[]) : [],
            total: typeof json.total === 'number' ? json.total : 0,
            keep: typeof json.keep === 'number' ? json.keep : 0,
            autoIntervalMinutes:
              typeof json.autoIntervalMinutes === 'number' ? json.autoIntervalMinutes : 0,
            storage: typeof json.storage === 'string' ? json.storage : 'unknown',
          };
        }
        return {
          snapshots: [],
          total: 0,
          keep: 0,
          autoIntervalMinutes: 0,
          storage: 'unknown',
          error: typeof json.error === 'string' ? json.error : '读取快照失败',
        };
      }
      return { snapshots: [], total: 0, keep: 0, autoIntervalMinutes: 0, storage: 'unknown', error: '服务器未返回 JSON' };
    } catch (e) {
      return {
        snapshots: [],
        total: 0,
        keep: 0,
        autoIntervalMinutes: 0,
        storage: 'unknown',
        error: e instanceof Error ? e.message : '网络异常',
      };
    }
  },

  /**
   * 手动创建一份数据快照
   */
  async createSnapshot(
    adminCode: string
  ): Promise<{ ok: boolean; snapshot?: SnapshotMeta; error?: string }> {
    try {
      const res = await forumFetch(API_BASE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ action: 'snapshot_create', adminCode }),
      });
      if (hasJsonPayload(res)) {
        const json = await res.json();
        if (res.ok && json.success && json.snapshot) {
          return { ok: true, snapshot: json.snapshot as SnapshotMeta };
        }
        return { ok: false, error: typeof json.error === 'string' ? json.error : '创建快照失败' };
      }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : '网络异常' };
    }
    return { ok: false, error: '请求未送达' };
  },

  /**
   * 回档到指定快照
   */
  async restoreSnapshot(
    adminCode: string,
    snapshotId: string
  ): Promise<{ ok: boolean; posts?: number; campusItems?: number; error?: string }> {
    try {
      const res = await forumFetch(API_BASE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ action: 'snapshot_restore', adminCode, snapshotId }),
      });
      if (hasJsonPayload(res)) {
        const json = await res.json();
        if (res.ok && json.success) {
          return {
            ok: true,
            posts: typeof json.posts === 'number' ? json.posts : undefined,
            campusItems: typeof json.campusItems === 'number' ? json.campusItems : undefined,
          };
        }
        return { ok: false, error: typeof json.error === 'string' ? json.error : '回档失败' };
      }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : '网络异常' };
    }
    return { ok: false, error: '请求未送达' };
  },
};

export interface SnapshotMeta {
  id: string;
  createdAt: string;
  reason: string;
  sizeBytes: number;
  posts: number;
  items: number;
  downloads: number;
}
