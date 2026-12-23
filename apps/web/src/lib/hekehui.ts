import { Capacitor, CapacitorHttp } from '@capacitor/core'
import fallbackCatalogRaw from '../../../hekehui/data/catalog.json'

export const HEKEHUI_CATALOG_ENDPOINT = 'https://files.luoyangcampus.cn/catalog.json'
export const HEKEHUI_UGC_CATALOG_ENDPOINT = 'https://files.luoyangcampus.cn/ugc-catalog.json'
export const HEKEHUI_DEFAULT_UGC_WORKER_URL = 'https://ugc.luoyangcampus.cn'

export const STUDY_DISCIPLINES = [
  '高等数学与理化',
  '计算机与软件',
  '机械与车辆',
  '电子与电气',
  '外语与四六级',
  '思政与人文通识',
  '经管与法学',
  '医学与农林',
  '考研与学科竞赛'
] as const

export type StudyDiscipline = (typeof STUDY_DISCIPLINES)[number]

export type FeedItemType = 'announcement' | 'resource' | 'job' | 'ai'

export interface FeaturedItem {
  id: string
  tag: string
  title: string
  subtitle: string
  targetType: FeedItemType
  targetId: string
  accentHint?: 'blue' | 'vermilion' | 'celadon' | 'amber' | 'violet'
  publishedAt: string
}

export interface AnnouncementItem {
  id: string
  title: string
  department: string
  category: string
  summary: string
  content: string
  pinned: boolean
  publishedAt: string
  sourceUrl?: string
}

export type ResourceFileType = 'pdf' | 'docx' | 'pptx' | 'zip' | 'image'
export type ResourceSourceType = 'official' | 'ugc' | 'curated'

export const RESOURCE_MATERIAL_TYPES = [
  '期末复习',
  '课程笔记',
  '重点整理',
  '历年真题',
  '刷题码',
  '习题解答',
  '课程课件'
] as const

export type ResourceMaterialType = (typeof RESOURCE_MATERIAL_TYPES)[number]

export const UGC_ALLOWED_EXTENSIONS = ['pdf', 'docx', 'pptx', 'zip'] as const
export const UGC_ALLOWED_IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp'] as const
export const UGC_MAX_FILE_BYTES = 25 * 1024 * 1024 // 25 MB
export const UGC_MAX_IMAGE_BYTES = 10 * 1024 * 1024 // 10 MB
export const UGC_MAX_BATCH_FILES = 10
export const UGC_MAX_IMAGES = 9
export const UGC_REPO_ISSUE_BASE = 'https://github.com/yanm50408-ctrl/haust-campus-hub/issues/new'

export interface ResourceImageItem {
  url: string
  caption?: string
  sizeBytes?: number
}

export interface ResourceItem {
  id: string
  title: string
  discipline: StudyDiscipline
  course: string
  courseCode?: string
  aliases?: string[]
  examRelevant?: boolean
  materialType: string
  fileType: ResourceFileType
  fileSizeBytes: number
  year: string
  summary: string
  r2Url: string
  images?: ResourceImageItem[]
  contributor?: string
  sourceType?: ResourceSourceType
  publishedAt: string
  updatedAt?: string
}

export interface UgcSubmissionPayload {
  kind: 'submit' | 'request'
  course: string
  courseCode?: string
  discipline: StudyDiscipline
  termYear: string
  materialType: string
  title: string
  resourceLink?: string
  extractCode?: string
  aliases?: string[]
  summary?: string
  contributor?: string
  trustCode?: string
  sampleText?: string
  pendingObjectKey?: string
  existingImages?: ResourceImageItem[]
  fileName?: string
  fileSizeBytes?: number
  fileType?: ResourceFileType
}

export interface LocalUgcSubmissionRecord extends UgcSubmissionPayload {
  id: string
  editToken?: string
  images?: ResourceImageItem[]
  channel: 'worker' | 'github-issue' | 'clipboard'
  status: 'pending' | 'published'
  reviewMode?: 'trust-code' | 'ai-auto' | 'manual-queue' | 'request'
  submittedAt: string
  updatedAt?: string
}

export interface WorkerUgcSubmitResult {
  status: 'published' | 'pending'
  reviewMode?: 'trust-code' | 'ai-auto' | 'manual-queue' | 'request'
  submissionId: string
  editToken?: string
  reason?: string
  pendingObjectKey?: string
  resource?: ResourceItem
}

export interface WorkerUgcEditPayload {
  resourceId: string
  editToken: string
  trustCode?: string
  course?: string
  courseCode?: string
  discipline?: StudyDiscipline
  termYear?: string
  materialType?: string
  title?: string
  summary?: string
  contributor?: string
  aliases?: string[]
  removeImageUrls?: string[]
}

export interface ContributorStat {
  name: string
  count: number
  latestAt: string
}

export interface JobItem {
  id: string
  title: string
  company: string
  tier: 'A' | 'B' | 'C'
  isVacationSpecial: boolean
  salaryText: string
  settlement: string
  location: string
  workTime: string
  summary: string
  requirements: string
  contact: string
  licenseImageUrl: string
  auditNote: string
  publishedAt: string
}

export type AiCategory = '全部' | '模型动态' | '科研效率' | '编程工具' | '校园实践'

export interface AiNewsItem {
  id: string
  title: string
  category: Exclude<AiCategory, '全部'>
  summary: string
  keyPoints: string[]
  content: string
  sourceName: string
  sourceUrl: string
  publishedAt: string
}

export interface CampusCatalog {
  schemaVersion: number
  updatedAt: string
  featured: FeaturedItem[]
  announcements: AnnouncementItem[]
  resources: ResourceItem[]
  jobs: JobItem[]
  aiNews: AiNewsItem[]
}

export interface GpaCourseEntry {
  id: string
  name: string
  credits: number
  score: number
}

const CATALOG_DATA_KEY = 'hekehui:catalog:data:v1'
const CATALOG_OFFICIAL_DATA_KEY = 'hekehui:catalog:official:v1'
const CATALOG_ETAG_KEY = 'hekehui:catalog:etag:v1'
const CATALOG_SYNCED_AT_KEY = 'hekehui:catalog:syncedAt:v1'
const FAVORITES_KEY = 'hekehui:favorites:v1'
const GPA_COURSES_KEY = 'hekehui:gpa:courses:v1'
const UGC_SUBMISSIONS_KEY = 'hekehui:ugc:submissions:v1'
const UGC_TRUST_CODE_KEY = 'hekehui:ugc:trustCode:v1'
const UGC_CONTRIBUTOR_KEY = 'hekehui:ugc:contributor:v1'
const CATALOG_SYNC_COOLDOWN_MS = 5 * 60 * 1000

export const FALLBACK_CATALOG = fallbackCatalogRaw as unknown as CampusCatalog

let memoryCatalogState: {
  catalog: CampusCatalog
  officialCatalog: CampusCatalog
  etag: string | null
  syncedAt: string | null
  hasLocalCache: boolean
  lastCheckMs: number
} | null = null

function stripRemoteUgcFromCatalog(catalog: CampusCatalog): CampusCatalog {
  return {
    ...catalog,
    resources: catalog.resources.filter(
      (r) => !(r.sourceType === 'ugc' && /^https:\/\/files\.luoyangcampus\.cn\/uploads\/ugc\//i.test(r.r2Url))
    )
  }
}

function isValidCatalogShape(value: unknown): value is CampusCatalog {
  if (!value || typeof value !== 'object') return false
  const c = value as Partial<CampusCatalog>
  return (
    typeof c.schemaVersion === 'number' &&
    typeof c.updatedAt === 'string' &&
    Array.isArray(c.featured) &&
    Array.isArray(c.announcements) &&
    Array.isArray(c.resources) &&
    Array.isArray(c.jobs) &&
    Array.isArray(c.aiNews)
  )
}

export function readCachedHekehuiCatalog(): {
  catalog: CampusCatalog
  etag: string | null
  syncedAt: string | null
  hasLocalCache: boolean
} {
  if (memoryCatalogState) {
    return {
      catalog: memoryCatalogState.catalog,
      etag: memoryCatalogState.etag,
      syncedAt: memoryCatalogState.syncedAt,
      hasLocalCache: memoryCatalogState.hasLocalCache
    }
  }
  try {
    const raw = localStorage.getItem(CATALOG_DATA_KEY)
    const rawOfficial = localStorage.getItem(CATALOG_OFFICIAL_DATA_KEY)
    const etag = localStorage.getItem(CATALOG_ETAG_KEY)
    const syncedAt = localStorage.getItem(CATALOG_SYNCED_AT_KEY)
    if (raw) {
      const parsed: unknown = JSON.parse(raw)
      if (isValidCatalogShape(parsed)) {
        let officialCatalog = stripRemoteUgcFromCatalog(parsed)
        if (rawOfficial) {
          try {
            const parsedOfficial: unknown = JSON.parse(rawOfficial)
            if (isValidCatalogShape(parsedOfficial)) officialCatalog = parsedOfficial
          } catch {
            // ignore corrupted official cache
          }
        }
        memoryCatalogState = { catalog: parsed, officialCatalog, etag, syncedAt, hasLocalCache: true, lastCheckMs: 0 }
        return { catalog: parsed, etag, syncedAt, hasLocalCache: true }
      }
    }
  } catch {
    // ignore storage errors
  }
  memoryCatalogState = {
    catalog: FALLBACK_CATALOG,
    officialCatalog: FALLBACK_CATALOG,
    etag: null,
    syncedAt: null,
    hasLocalCache: false,
    lastCheckMs: 0
  }
  return { catalog: FALLBACK_CATALOG, etag: null, syncedAt: null, hasLocalCache: false }
}

function saveCatalogCache(
  catalog: CampusCatalog,
  etag: string | null,
  syncedAt: string,
  officialCatalog?: CampusCatalog
): void {
  const nextOfficial = officialCatalog ?? memoryCatalogState?.officialCatalog ?? stripRemoteUgcFromCatalog(catalog)
  memoryCatalogState = {
    catalog,
    officialCatalog: nextOfficial,
    etag,
    syncedAt,
    hasLocalCache: true,
    lastCheckMs: Date.now()
  }
  try {
    localStorage.setItem(CATALOG_DATA_KEY, JSON.stringify(catalog))
    localStorage.setItem(CATALOG_OFFICIAL_DATA_KEY, JSON.stringify(nextOfficial))
    localStorage.setItem(CATALOG_SYNCED_AT_KEY, syncedAt)
    if (etag) localStorage.setItem(CATALOG_ETAG_KEY, etag)
  } catch {
    // ignore quota errors
  }
}

export function shouldAutoSyncHekehui(): boolean {
  if (!memoryCatalogState) return true
  return Date.now() - memoryCatalogState.lastCheckMs >= CATALOG_SYNC_COOLDOWN_MS
}

export interface HekehuiSyncResult {
  catalog: CampusCatalog
  source: 'remote-updated' | 'remote-not-modified' | 'offline-fallback'
  syncedAt: string
  error?: string
}

export function mergeOfficialAndUgcCatalog(
  official: CampusCatalog,
  ugcResources: ResourceItem[],
  ugcUpdatedAt?: string
): CampusCatalog {
  if (!ugcResources.length) return official
  const officialIds = new Set(official.resources.map((r) => r.id))
  const cleanUgc = ugcResources.filter(
    (r) =>
      r &&
      typeof r.id === 'string' &&
      typeof r.title === 'string' &&
      typeof r.r2Url === 'string' &&
      /^https:\/\/files\.luoyangcampus\.cn\/uploads\//i.test(r.r2Url) &&
      !officialIds.has(r.id)
  )
  if (!cleanUgc.length) return official
  const mergedUpdatedAt =
    ugcUpdatedAt && ugcUpdatedAt > official.updatedAt ? ugcUpdatedAt : official.updatedAt
  return {
    ...official,
    updatedAt: mergedUpdatedAt,
    resources: [...cleanUgc, ...official.resources]
  }
}

async function fetchRemoteUgcCatalog(): Promise<{ ok: boolean; resources: ResourceItem[]; updatedAt?: string }> {
  try {
    let status = 0
    let payload: unknown = null
    if (Capacitor.isNativePlatform()) {
      const res = await CapacitorHttp.get({
        url: HEKEHUI_UGC_CATALOG_ENDPOINT,
        headers: { Accept: 'application/json' },
        connectTimeout: 8000,
        readTimeout: 8000
      })
      status = res.status
      if (status === 200) {
        payload = typeof res.data === 'string' ? JSON.parse(res.data) : res.data
      }
    } else {
      const res = await fetch(HEKEHUI_UGC_CATALOG_ENDPOINT, {
        headers: { Accept: 'application/json' },
        cache: 'no-store'
      })
      status = res.status
      if (status === 200) payload = await res.json()
    }
    if (status === 404) {
      return { ok: true, resources: [] }
    }
    if (status === 200 && payload && typeof payload === 'object') {
      const doc = payload as { resources?: unknown; updatedAt?: unknown }
      if (Array.isArray(doc.resources)) {
        return {
          ok: true,
          resources: doc.resources as ResourceItem[],
          updatedAt: typeof doc.updatedAt === 'string' ? doc.updatedAt : undefined
        }
      }
    }
  } catch {
    // network/parse error: preserve existing cached UGC rather than wiping it
  }
  return { ok: false, resources: [] }
}

export function upsertLocalUgcResource(resource: ResourceItem): CampusCatalog {
  const cached = readCachedHekehuiCatalog()
  const nowIso = new Date().toISOString()
  const nextCatalog: CampusCatalog = {
    ...cached.catalog,
    updatedAt: nowIso,
    resources: [resource, ...cached.catalog.resources.filter((r) => r.id !== resource.id)]
  }
  saveCatalogCache(nextCatalog, cached.etag, nowIso)
  return nextCatalog
}

export function removeLocalUgcResource(resourceId: string): CampusCatalog {
  const cached = readCachedHekehuiCatalog()
  const nextCatalog: CampusCatalog = {
    ...cached.catalog,
    resources: cached.catalog.resources.filter((r) => r.id !== resourceId)
  }
  saveCatalogCache(nextCatalog, cached.etag, cached.syncedAt || new Date().toISOString())
  return nextCatalog
}

export async function syncHekehuiCatalog(force = false): Promise<HekehuiSyncResult> {
  const cached = readCachedHekehuiCatalog()
  const nowIso = new Date().toISOString()
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (!force && cached.etag) headers['If-None-Match'] = cached.etag

  try {
    const ugcPromise = fetchRemoteUgcCatalog()
    let status = 0
    let payload: unknown = null
    let nextEtag: string | null = cached.etag

    if (Capacitor.isNativePlatform()) {
      const res = await CapacitorHttp.get({
        url: HEKEHUI_CATALOG_ENDPOINT,
        headers,
        connectTimeout: 10000,
        readTimeout: 10000
      })
      status = res.status
      const resHeaders = res.headers || {}
      const rawEtag = resHeaders.etag || resHeaders.ETag || resHeaders.Etag
      if (typeof rawEtag === 'string' && rawEtag) nextEtag = rawEtag
      if (status === 200) {
        payload = typeof res.data === 'string' ? JSON.parse(res.data) : res.data
      }
    } else {
      const res = await fetch(HEKEHUI_CATALOG_ENDPOINT, {
        headers,
        cache: 'no-store'
      })
      status = res.status
      const rawEtag = res.headers.get('etag')
      if (rawEtag) nextEtag = rawEtag
      if (status === 200) {
        payload = await res.json()
      }
    }

    const ugc = await ugcPromise
    const fallbackCachedUgc = cached.catalog.resources.filter(
      (r) => r.sourceType === 'ugc' && /^https:\/\/files\.luoyangcampus\.cn\/uploads\/ugc\//i.test(r.r2Url)
    )
    const effectiveUgcResources = ugc.ok ? ugc.resources : fallbackCachedUgc
    const effectiveUgcUpdatedAt = ugc.ok ? ugc.updatedAt : undefined

    if (status === 304) {
      const baseOfficial = memoryCatalogState?.officialCatalog ?? stripRemoteUgcFromCatalog(cached.catalog)
      const merged = mergeOfficialAndUgcCatalog(baseOfficial, effectiveUgcResources, effectiveUgcUpdatedAt)
      const prevIds = cached.catalog.resources.map((r) => r.id).join(',')
      const nextIds = merged.resources.map((r) => r.id).join(',')
      saveCatalogCache(merged, nextEtag, nowIso, baseOfficial)
      return {
        catalog: merged,
        source: prevIds !== nextIds ? 'remote-updated' : 'remote-not-modified',
        syncedAt: nowIso
      }
    }
    if (status === 200 && isValidCatalogShape(payload)) {
      const merged = mergeOfficialAndUgcCatalog(payload, effectiveUgcResources, effectiveUgcUpdatedAt)
      saveCatalogCache(merged, nextEtag, nowIso, payload)
      return { catalog: merged, source: 'remote-updated', syncedAt: nowIso }
    }
    throw new Error(`HTTP ${status || 'ERR'}`)
  } catch (err) {
    return {
      catalog: cached.catalog,
      source: 'offline-fallback',
      syncedAt: cached.syncedAt || nowIso,
      error: err instanceof Error ? err.message : '网络暂不可用，已展示缓存资料'
    }
  }
}

/** 拉取远程文档二进制（优先 fetch，Android WebView 如遇 CORS 限制自动回退 CapacitorHttp） */
export async function fetchDocumentArrayBuffer(url: string, signal?: AbortSignal): Promise<ArrayBuffer> {
  if (!/^https:\/\/files\.luoyangcampus\.cn\//i.test(url)) {
    throw new Error('不支持的文档来源地址')
  }
  try {
    const res = await fetch(url, { signal })
    if (res.ok) {
      return await res.arrayBuffer()
    }
    if (!Capacitor.isNativePlatform()) {
      throw new Error(`文件拉取失败（HTTP ${res.status}）`)
    }
  } catch (err) {
    if (signal?.aborted) throw err
    if (!Capacitor.isNativePlatform()) throw err
  }

  // Android 原生兜底：绕过 WebView CORS
  const nativeRes = await CapacitorHttp.get({
    url,
    responseType: 'arraybuffer',
    connectTimeout: 20000,
    readTimeout: 30000
  })
  if (nativeRes.status < 200 || nativeRes.status >= 300) {
    throw new Error(`文件拉取失败（HTTP ${nativeRes.status}）`)
  }
  const raw = nativeRes.data
  if (raw instanceof ArrayBuffer) return raw
  if (typeof raw === 'string') {
    const binary = atob(raw)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    return bytes.buffer
  }
  throw new Error('文档数据格式异常')
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '未知大小'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export function readHekehuiFavorites(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(FAVORITES_KEY) || '[]')
    return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : []
  } catch {
    return []
  }
}

export function writeHekehuiFavorites(ids: string[]): string[] {
  const unique = [...new Set(ids)]
  try {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify(unique))
  } catch {
    // ignore
  }
  return unique
}

const DEFAULT_GPA_COURSES: GpaCourseEntry[] = [
  { id: 'gpa-1', name: '高等数学 A', credits: 5.5, score: 86 },
  { id: 'gpa-2', name: '大学英语', credits: 3.5, score: 84 },
  { id: 'gpa-3', name: '程序设计基础', credits: 3.0, score: 91 }
]

export function readGpaCourses(): GpaCourseEntry[] {
  try {
    const raw = JSON.parse(localStorage.getItem(GPA_COURSES_KEY) || 'null')
    if (Array.isArray(raw)) {
      return raw.filter(
        (c): c is GpaCourseEntry =>
          c && typeof c.id === 'string' && typeof c.name === 'string' && Number.isFinite(c.credits) && Number.isFinite(c.score)
      )
    }
  } catch {
    // ignore
  }
  return DEFAULT_GPA_COURSES
}

export function writeGpaCourses(list: GpaCourseEntry[]): void {
  try {
    localStorage.setItem(GPA_COURSES_KEY, JSON.stringify(list))
  } catch {
    // ignore
  }
}

/** 河科大标准 5.0 绩点换算（60 分对应 1.0，每 +1 分 +0.1，最高 5.0；不及格 0）与 4.0 换算 */
export function scoreToGpa5(score: number): number {
  if (!Number.isFinite(score) || score < 60) return 0
  return Math.min(5, Math.max(1, (score - 50) / 10))
}

export function scoreToGpa4(score: number): number {
  if (!Number.isFinite(score) || score < 60) return 0
  if (score >= 90) return 4.0
  if (score >= 85) return 3.7
  if (score >= 82) return 3.3
  if (score >= 78) return 3.0
  if (score >= 75) return 2.7
  if (score >= 72) return 2.3
  if (score >= 68) return 2.0
  if (score >= 64) return 1.5
  return 1.0
}

export function summarizeGpa(courses: GpaCourseEntry[]) {
  let totalCredits = 0
  let weightedScore = 0
  let weightedGpa5 = 0
  let weightedGpa4 = 0
  for (const c of courses) {
    if (c.credits <= 0) continue
    totalCredits += c.credits
    weightedScore += c.score * c.credits
    weightedGpa5 += scoreToGpa5(c.score) * c.credits
    weightedGpa4 += scoreToGpa4(c.score) * c.credits
  }
  return {
    totalCredits,
    avgScore: totalCredits > 0 ? weightedScore / totalCredits : 0,
    gpa5: totalCredits > 0 ? weightedGpa5 / totalCredits : 0,
    gpa4: totalCredits > 0 ? weightedGpa4 / totalCredits : 0
  }
}

export function formatResourceAttribution(item: ResourceItem): {
  label: string
  tone: 'ugc' | 'official' | 'curated'
} | null {
  const contributor = item.contributor?.trim()
  if (contributor) {
    const isTeam = /河科汇|官方/.test(contributor)
    return {
      label: isTeam ? contributor : `贡献 · ${contributor}`,
      tone: item.sourceType === 'ugc' || !isTeam ? 'ugc' : item.sourceType === 'curated' ? 'curated' : 'official'
    }
  }
  if (item.sourceType === 'ugc') return { label: '同学投稿', tone: 'ugc' }
  if (item.sourceType === 'official') return { label: '官方整理', tone: 'official' }
  if (item.sourceType === 'curated') return { label: '精选收录', tone: 'curated' }
  return null
}

export function aggregateContributors(resources: ResourceItem[]): ContributorStat[] {
  const map = new Map<string, ContributorStat>()
  for (const r of resources) {
    const name = r.contributor?.trim()
    if (!name || name === '匿名' || name === '匿名同学') continue
    const prev = map.get(name)
    if (!prev) {
      map.set(name, { name, count: 1, latestAt: r.publishedAt || '' })
    } else {
      prev.count += 1
      if ((r.publishedAt || '') > prev.latestAt) prev.latestAt = r.publishedAt || ''
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count || b.latestAt.localeCompare(a.latestAt))
}

export function readUgcSubmissions(): LocalUgcSubmissionRecord[] {
  try {
    const raw = JSON.parse(localStorage.getItem(UGC_SUBMISSIONS_KEY) || '[]')
    if (!Array.isArray(raw)) return []
    return raw.filter((item): item is LocalUgcSubmissionRecord => Boolean(item && typeof item.id === 'string' && typeof item.course === 'string'))
  } catch {
    return []
  }
}

export function appendUgcSubmission(record: LocalUgcSubmissionRecord): LocalUgcSubmissionRecord[] {
  const prev = readUgcSubmissions()
  const next = [record, ...prev.filter((r) => r.id !== record.id)].slice(0, 50)
  try {
    localStorage.setItem(UGC_SUBMISSIONS_KEY, JSON.stringify(next))
  } catch {
    // ignore quota
  }
  return next
}

export function updateUgcSubmissionRecord(
  id: string,
  patch: Partial<LocalUgcSubmissionRecord>
): LocalUgcSubmissionRecord[] {
  const prev = readUgcSubmissions()
  const next = prev.map((r) => (r.id === id ? { ...r, ...patch } : r))
  try {
    localStorage.setItem(UGC_SUBMISSIONS_KEY, JSON.stringify(next))
  } catch {
    // ignore quota
  }
  return next
}

export function findEditableSubmissionRecord(resourceId: string): LocalUgcSubmissionRecord | null {
  return readUgcSubmissions().find((r) => r.id === resourceId && Boolean(r.editToken)) || null
}

export function readSavedContributor(): string {
  try {
    return localStorage.getItem(UGC_CONTRIBUTOR_KEY) || ''
  } catch {
    return ''
  }
}

export function writeSavedContributor(name: string): void {
  try {
    const clean = name.trim().slice(0, 32)
    if (clean && clean !== '热心同学') localStorage.setItem(UGC_CONTRIBUTOR_KEY, clean)
    else if (!clean) localStorage.removeItem(UGC_CONTRIBUTOR_KEY)
  } catch {
    // ignore
  }
}

export function validateUgcImageFile(file: { name: string; size: number }): {
  ok: true
  ext: 'png' | 'jpg' | 'jpeg' | 'webp'
} | {
  ok: false
  reason: string
} {
  const ext = (file.name.split('.').pop() || '').toLowerCase()
  if (!UGC_ALLOWED_IMAGE_EXTENSIONS.includes(ext as 'png' | 'jpg' | 'jpeg' | 'webp')) {
    return { ok: false, reason: `图片仅支持 ${UGC_ALLOWED_IMAGE_EXTENSIONS.map((x) => x.toUpperCase()).join(' / ')} 格式` }
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return { ok: false, reason: '图片内容为空，请重新选择' }
  }
  if (file.size > UGC_MAX_IMAGE_BYTES) {
    return { ok: false, reason: `单张图片不能超过 ${Math.round(UGC_MAX_IMAGE_BYTES / 1024 / 1024)} MB` }
  }
  return { ok: true, ext: ext as 'png' | 'jpg' | 'jpeg' | 'webp' }
}

export function validateUgcFile(file: { name: string; size: number }): {
  ok: true
  ext: ResourceFileType
} | {
  ok: false
  reason: string
} {
  const ext = (file.name.split('.').pop() || '').toLowerCase()
  if (!UGC_ALLOWED_EXTENSIONS.includes(ext as (typeof UGC_ALLOWED_EXTENSIONS)[number])) {
    return { ok: false, reason: `仅支持 ${UGC_ALLOWED_EXTENSIONS.map((x) => x.toUpperCase()).join(' / ')} 格式文件` }
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return { ok: false, reason: '文件内容为空，请重新选择' }
  }
  if (file.size > UGC_MAX_FILE_BYTES) {
    return { ok: false, reason: `单文件不能超过 ${Math.round(UGC_MAX_FILE_BYTES / 1024 / 1024)} MB，超大文件请改填网盘分享链接` }
  }
  return { ok: true, ext: ext as ResourceFileType }
}

export function isValidShareLink(raw: string): boolean {
  const text = raw.trim()
  if (!text) return false
  return /https?:\/\/[^\s]+/i.test(text)
}

export function formatUgcReviewText(payload: UgcSubmissionPayload): string {
  const kindLabel = payload.kind === 'request' ? '缺课求资料' : 'UGC 复习资料投稿'
  const linkLine = payload.resourceLink
    ? `${payload.resourceLink}${payload.extractCode ? `（提取码：${payload.extractCode}）` : ''}`
    : payload.pendingObjectKey
      ? `R2 隔离区对象：${payload.pendingObjectKey}`
      : '（暂无链接 / 求资料登记）'

  const reviewJson = {
    kind: payload.kind,
    course: payload.course,
    ...(payload.courseCode ? { courseCode: payload.courseCode } : {}),
    discipline: payload.discipline,
    termYear: payload.termYear,
    materialType: payload.materialType,
    title: payload.title,
    ...(payload.aliases?.length ? { aliases: payload.aliases } : {}),
    ...(payload.resourceLink ? { resourceLink: payload.resourceLink } : {}),
    ...(payload.extractCode ? { extractCode: payload.extractCode } : {}),
    ...(payload.pendingObjectKey ? { pendingObjectKey: payload.pendingObjectKey } : {}),
    ...(payload.fileType ? { fileType: payload.fileType } : {}),
    ...(payload.fileSizeBytes ? { fileSizeBytes: payload.fileSizeBytes } : {}),
    ...(payload.summary ? { summary: payload.summary } : {}),
    contributor: payload.contributor || '热心同学',
    sourceType: 'ugc'
  }

  return [
    `【河科汇 · ${kindLabel}】`,
    `课程名称：${payload.course}${payload.courseCode ? ` (${payload.courseCode})` : ''}`,
    `学科分类：${payload.discipline}`,
    `学期/年份：${payload.termYear}`,
    `资料类型：${payload.materialType}`,
    `资料标题：${payload.title}`,
    `资料来源：${linkLine}`,
    `贡献者署名：${payload.contributor || '热心同学（匿名）'}`,
    ...(payload.summary ? [`简介备注：${payload.summary}`] : []),
    '',
    '```json',
    JSON.stringify(reviewJson, null, 2),
    '```'
  ].join('\n')
}

export function buildUgcGithubIssueUrl(payload: UgcSubmissionPayload): string {
  const prefix = payload.kind === 'request' ? '[求资料]' : '[投稿]'
  const params = new URLSearchParams({
    template: 'resource-submission.yml',
    title: `${prefix} ${payload.course} - ${payload.title}`.slice(0, 110),
    kind: payload.kind === 'request' ? '缺课求资料（登记需求）' : '贡献复习资料（UGC 投稿）',
    course: payload.course,
    discipline: payload.discipline,
    term_year: payload.termYear,
    material_type: payload.materialType,
    summary: formatUgcReviewText(payload)
  })
  if (payload.courseCode) params.set('course_code', payload.courseCode)
  if (payload.resourceLink) {
    params.set('resource_link', payload.extractCode ? `${payload.resourceLink} 提取码: ${payload.extractCode}` : payload.resourceLink)
  }
  if (payload.aliases?.length) params.set('aliases', payload.aliases.join(', '))
  if (payload.contributor) params.set('contributor', payload.contributor)
  return `${UGC_REPO_ISSUE_BASE}?${params.toString()}`
}

export function getConfiguredUgcWorkerUrl(): string {
  const envUrl = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_HEKEHUI_UGC_WORKER_URL
  if (typeof envUrl === 'string' && envUrl.trim()) {
    return envUrl.trim().replace(/\/+$/, '')
  }
  return HEKEHUI_DEFAULT_UGC_WORKER_URL
}

export function readSavedTrustCode(): string {
  try {
    return localStorage.getItem(UGC_TRUST_CODE_KEY) || ''
  } catch {
    return ''
  }
}

export function writeSavedTrustCode(code: string): void {
  try {
    const clean = code.trim()
    if (clean) localStorage.setItem(UGC_TRUST_CODE_KEY, clean)
    else localStorage.removeItem(UGC_TRUST_CODE_KEY)
  } catch {
    // ignore
  }
}

export async function extractSampleTextForAiReview(file: File): Promise<string> {
  const ext = (file.name.split('.').pop() || '').toLowerCase()
  try {
    const buf = await file.arrayBuffer()
    if (ext === 'docx') {
      const mammoth = await import('mammoth')
      const res = await mammoth.extractRawText({ arrayBuffer: buf })
      return String(res.value || '').replace(/\s+/g, ' ').trim().slice(0, 1200)
    }
    if (ext === 'pdf') {
      const pdfjs = await import('pdfjs-dist')
      const workerModule = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
      pdfjs.GlobalWorkerOptions.workerSrc = workerModule.default
      const doc = await pdfjs.getDocument({ data: buf }).promise
      try {
        const chunks: string[] = []
        const maxPages = Math.min(2, doc.numPages)
        for (let p = 1; p <= maxPages; p++) {
          const page = await doc.getPage(p)
          const content = await page.getTextContent()
          const pageText = (content.items as Array<{ str?: string }>)
            .map((it) => it.str || '')
            .join(' ')
          if (pageText.trim()) chunks.push(pageText.trim())
        }
        return chunks.join('\n').replace(/\s+/g, ' ').trim().slice(0, 1200)
      } finally {
        void (doc as { destroy?: () => Promise<void> }).destroy?.()
      }
    }
  } catch {
    // ignore extraction errors
  }
  return ''
}

async function fetchWithTimeout(input: string, init: RequestInit, timeoutMs: number, timeoutMessage: string): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(input, { ...init, signal: controller.signal })
  } catch (err) {
    if (controller.signal.aborted) {
      throw new Error(timeoutMessage)
    }
    throw err
  } finally {
    clearTimeout(timer)
  }
}

async function presignAndUploadPendingFile(
  baseUrl: string,
  file: File,
  trustCode?: string
): Promise<{ objectKey: string; submitToken?: string }> {
  const presignRes = await fetchWithTimeout(
    `${baseUrl}/api/ugc/presign`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName: file.name,
        fileSizeBytes: file.size,
        contentType: file.type || 'application/octet-stream',
        trustCode: trustCode || undefined
      })
    },
    15000,
    '申请上传凭证超时，请检查网络后重试或改用复制发群审核'
  )
  const presignJson = (await presignRes.json().catch(() => ({}))) as {
    uploadUrl?: string
    objectKey?: string
    submitToken?: string
    error?: string
  }
  if (!presignRes.ok || !presignJson.uploadUrl || !presignJson.objectKey) {
    throw new Error(presignJson.error || `申请隔离区上传凭证失败（HTTP ${presignRes.status}）`)
  }
  if (!presignJson.objectKey.startsWith('pending/')) {
    throw new Error('安全校验失败：目标路径必须位于 pending/ 隔离区')
  }

  const putRes = await fetchWithTimeout(
    presignJson.uploadUrl,
    {
      method: 'PUT',
      headers: { 'Content-Type': file.type || 'application/octet-stream' },
      body: file
    },
    60000,
    '文件上传超时，请稍后重试或改填网盘分享链接'
  )
  if (!putRes.ok) {
    const errBody = (await putRes.json().catch(() => ({}))) as { error?: string }
    throw new Error(errBody.error || `文件上传至隔离区失败（HTTP ${putRes.status}）`)
  }
  return { objectKey: presignJson.objectKey, submitToken: presignJson.submitToken }
}

export async function submitUgcViaWorker(
  payload: UgcSubmissionPayload,
  file?: File | null,
  imageFiles?: File[]
): Promise<WorkerUgcSubmitResult> {
  const baseUrl = getConfiguredUgcWorkerUrl()
  if (!baseUrl) {
    throw new Error('未配置直传 Worker，请使用表单投稿通道')
  }

  let pendingObjectKey: string | undefined
  let submitToken: string | undefined
  let fileType = payload.fileType
  let fileSizeBytes = payload.fileSizeBytes
  let fileName = payload.fileName
  let sampleText = payload.sampleText

  if (file) {
    const check = validateUgcFile(file)
    if (!check.ok) throw new Error(check.reason)
    fileType = check.ext
    fileSizeBytes = file.size
    fileName = file.name

    if (!payload.trustCode?.trim() && !sampleText) {
      sampleText = await extractSampleTextForAiReview(file)
    }

    const uploaded = await presignAndUploadPendingFile(baseUrl, file, payload.trustCode)
    pendingObjectKey = uploaded.objectKey
    submitToken = uploaded.submitToken
  }

  const pendingImages: Array<{ objectKey: string; submitToken?: string }> = []
  if (imageFiles && imageFiles.length > 0) {
    for (const img of imageFiles.slice(0, UGC_MAX_IMAGES)) {
      const check = validateUgcImageFile(img)
      if (!check.ok) throw new Error(check.reason)
      const uploadedImg = await presignAndUploadPendingFile(baseUrl, img, payload.trustCode)
      pendingImages.push(uploadedImg)
    }
    if (!file) {
      fileType = 'image'
      fileName = imageFiles[0].name
      fileSizeBytes = imageFiles.reduce((acc, f) => acc + f.size, 0)
    }
  }

  const submitRes = await fetchWithTimeout(
    `${baseUrl}/api/ugc/submit`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        pendingObjectKey,
        submitToken,
        pendingImages: pendingImages.length ? pendingImages : undefined,
        fileName,
        fileType,
        fileSizeBytes,
        sampleText
      })
    },
    60000,
    '投稿审核请求超时，请稍后重试或改用复制发群审核'
  )
  const submitJson = (await submitRes.json().catch(() => ({}))) as {
    status?: 'published' | 'pending' | 'rejected'
    reviewMode?: WorkerUgcSubmitResult['reviewMode']
    submissionId?: string
    editToken?: string
    reason?: string
    resource?: ResourceItem
    error?: string
  }
  if (!submitRes.ok || !submitJson.submissionId) {
    throw new Error(submitJson.error || `投稿提交失败（HTTP ${submitRes.status}）`)
  }
  return {
    status: submitJson.status === 'published' ? 'published' : 'pending',
    reviewMode: submitJson.reviewMode,
    submissionId: submitJson.submissionId,
    editToken: submitJson.editToken,
    reason: submitJson.reason,
    pendingObjectKey,
    resource: submitJson.resource
  }
}

export async function editUgcViaWorker(
  payload: WorkerUgcEditPayload,
  addImageFiles?: File[]
): Promise<ResourceItem> {
  const baseUrl = getConfiguredUgcWorkerUrl()
  if (!baseUrl) {
    throw new Error('未配置直传 Worker，暂无法在线编辑')
  }

  const addImages: Array<{ objectKey: string; submitToken?: string }> = []
  if (addImageFiles && addImageFiles.length > 0) {
    for (const img of addImageFiles.slice(0, UGC_MAX_IMAGES)) {
      const check = validateUgcImageFile(img)
      if (!check.ok) throw new Error(check.reason)
      const uploaded = await presignAndUploadPendingFile(baseUrl, img, payload.trustCode)
      addImages.push(uploaded)
    }
  }

  const res = await fetchWithTimeout(
    `${baseUrl}/api/ugc/edit`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        addImages: addImages.length ? addImages : undefined
      })
    },
    45000,
    '保存修改超时，请稍后重试'
  )
  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean
    resource?: ResourceItem
    error?: string
  }
  if (!res.ok || !json.resource) {
    throw new Error(json.error || `保存修改失败（HTTP ${res.status}）`)
  }
  return json.resource
}

export async function reportUgcResource(
  resourceId: string,
  reason: string,
  detail?: string
): Promise<{ ok: boolean; quarantined: boolean; message: string }> {
  const baseUrl = getConfiguredUgcWorkerUrl()
  if (!baseUrl) {
    return {
      ok: false,
      quarantined: false,
      message: '当前版本未启用在线举报通道，请在群内反馈管理员处理'
    }
  }
  const res = await fetchWithTimeout(
    `${baseUrl}/api/ugc/report`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resourceId, reason, detail })
    },
    15000,
    '举报请求超时，请稍后重试'
  )
  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean
    quarantined?: boolean
    message?: string
    error?: string
  }
  if (!res.ok) {
    throw new Error(json.error || `举报提交失败（HTTP ${res.status}）`)
  }
  return {
    ok: Boolean(json.ok),
    quarantined: Boolean(json.quarantined),
    message: json.message || '已收到反馈'
  }
}
