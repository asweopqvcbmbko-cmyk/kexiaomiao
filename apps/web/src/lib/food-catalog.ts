import { Capacitor, CapacitorHttp } from '@capacitor/core'
import builtinCatalogRaw from '../data/food-catalog.json'

export type FoodCategory =
  | 'canteen'
  | 'offcampus'
  | 'delivery'
  | 'drink'
  | 'wishlist'
  | 'diy'
  | 'dessert'
  | 'fitness'
  | 'quirky'

export type FoodSpicy = 'mild' | 'optional' | 'spicy'

export type FoodContributor = {
  name: string
  avatar?: string
}

export type FoodItem = {
  id: string
  name: string
  category: FoodCategory
  area?: string
  address?: string
  campus?: 'kaiyuan' | 'xiyuan' | 'both'
  price?: string
  recommend?: string
  menu?: string[]
  taste?: string
  spicy?: FoodSpicy
  reviews?: string[]
  photos?: string[]
  source?: string
  custom?: boolean
  contributor?: FoodContributor
  mapBuilding?: string
}

export type FoodCatalogPayload = {
  version: number
  updatedAt: string
  sourceNote?: string
  items: FoodItem[]
}

export type FoodPrimaryTab = 'all' | 'canteen' | 'offcampus' | 'extra' | 'fav'

const REMOTE_CACHE_KEY = 'haust:food:remote:v1'
const REMOTE_ETAG_KEY = 'haust:food:etag:v1'
const CUSTOM_ITEMS_KEY = 'haust:food:custom:v1'
const BLOCKED_IDS_KEY = 'haust:food:blocked:v1'
const FAVORITE_IDS_KEY = 'haust:food:fav:v1'

export const FOOD_API_BASE =
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_FOOD_API_BASE?.trim() ||
  'https://charge.qianze.top/api/v1'

const FOOD_API_ORIGIN = (() => {
  try {
    return new URL(FOOD_API_BASE).origin
  } catch {
    return 'https://charge.qianze.top'
  }
})()

function normalizeFoodPhotoUrl(raw: string): string {
  const s = raw.trim()
  if (!s) return ''
  if (/^(https?:|data:|blob:)/i.test(s)) return s
  // 后端上传图路径如 /api/feedback/image/xxx.webp 在 Android https://localhost 下需补全后端域名
  if (s.startsWith('/api/')) return `${FOOD_API_ORIGIN}${s}`
  return s
}

export const FOOD_CATALOG_ENDPOINT =
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_FOOD_CATALOG_ENDPOINT?.trim() ||
  `${FOOD_API_BASE.replace(/\/$/, '')}/food-catalog`

export const FOOD_SUBMIT_ENDPOINT =
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_FOOD_SUBMIT_ENDPOINT?.trim() ||
  `${FOOD_API_BASE.replace(/\/$/, '')}/food-submissions`

export const FOOD_CATEGORY_LABELS: Record<FoodCategory, string> = {
  canteen: '校内食堂',
  offcampus: '校外美食',
  delivery: '校园外卖',
  drink: '奶茶饮品',
  wishlist: '宝藏待探',
  diy: '宿舍料理',
  dessert: '冰品甜点',
  fitness: '减脂轻食',
  quirky: '猎奇榜单'
}

export const FOOD_SUB_FILTERS: Record<Exclude<FoodPrimaryTab, 'all' | 'fav'>, Array<{ id: string; label: string }>> = {
  canteen: [
    { id: 'all', label: '全部食堂' },
    { id: 'canteen:嘉园', label: '嘉园餐厅' },
    { id: 'canteen:菁园', label: '菁园餐厅' },
    { id: 'canteen:乾园', label: '乾园餐厅' },
    { id: 'canteen:西苑', label: '西苑食堂' }
  ],
  offcampus: [
    { id: 'all', label: '全部校外' },
    { id: 'area:龙翔街', label: '龙翔街' },
    { id: 'area:洛宜路', label: '洛宜路' },
    { id: 'area:学子街', label: '学子街' },
    { id: 'area:泉舜', label: '泉舜/正大' },
    { id: 'cat:wishlist', label: '宝藏待探' }
  ],
  extra: [
    { id: 'all', label: '全部' },
    { id: 'cat:delivery', label: '外卖' },
    { id: 'cat:drink', label: '奶茶' },
    { id: 'cat:dessert', label: '冰品甜点' },
    { id: 'cat:diy', label: '宿舍料理' },
    { id: 'cat:other', label: '减脂/猎奇' }
  ]
}

export const CONTRIBUTOR_AVATARS = ['🐱', '🐶', '🦊', '🐼', '🐰', '🐻', '🍜', '🧋', '🍰', '🌶️']

const BUILTIN_CATALOG = builtinCatalogRaw as unknown as FoodCatalogPayload

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function safeWriteJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // ignore
  }
}

/** 根据食堂名称/区域自动解析 3D 校园地图建筑名 */
export function resolveFoodMapBuilding(item: Pick<FoodItem, 'category' | 'name' | 'area' | 'address' | 'mapBuilding'>): string {
  if (item.mapBuilding) return item.mapBuilding
  const hay = `${item.name || ''} ${item.area || ''} ${item.address || ''}`
  if (/嘉园/.test(hay)) return '嘉园餐厅'
  if (/菁园/.test(hay)) return '菁园餐厅'
  if (/乾园/.test(hay)) return '乾园餐厅'
  if (/西苑/.test(hay)) return '北苑餐厅'
  return ''
}

function sanitizeFoodItem(raw: unknown): FoodItem | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const id = typeof r.id === 'string' && r.id.trim() ? r.id.trim() : ''
  const name = typeof r.name === 'string' && r.name.trim() ? r.name.trim() : ''
  const category = typeof r.category === 'string' ? (r.category as FoodCategory) : 'offcampus'
  if (!id || !name) return null
  const validCat: FoodCategory = category in FOOD_CATEGORY_LABELS ? category : 'offcampus'
  const spicyRaw = typeof r.spicy === 'string' ? r.spicy : 'optional'
  const spicy: FoodSpicy = spicyRaw === 'mild' || spicyRaw === 'spicy' ? spicyRaw : 'optional'
  const reviews = Array.isArray(r.reviews)
    ? r.reviews.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim())
    : []
  const photos = Array.isArray(r.photos)
    ? r.photos
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        .map(normalizeFoodPhotoUrl)
        .filter(Boolean)
    : []
  const menu = Array.isArray(r.menu)
    ? r.menu.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim())
    : []
  let contributor: FoodContributor | undefined
  if (r.contributor && typeof r.contributor === 'object') {
    const c = r.contributor as Record<string, unknown>
    if (typeof c.name === 'string' && c.name.trim()) {
      contributor = {
        name: c.name.trim().slice(0, 24),
        avatar: typeof c.avatar === 'string' ? c.avatar.trim() : undefined
      }
    }
  }
  return {
    id,
    name,
    category: validCat,
    area: typeof r.area === 'string' ? r.area.trim() : '',
    address: typeof r.address === 'string' ? r.address.trim() : '',
    campus: r.campus === 'kaiyuan' || r.campus === 'xiyuan' ? r.campus : 'both',
    price: typeof r.price === 'string' ? r.price.trim() : '',
    recommend: typeof r.recommend === 'string' ? r.recommend.trim() : '',
    menu,
    taste: typeof r.taste === 'string' ? r.taste.trim() : '',
    spicy,
    reviews,
    photos,
    source: typeof r.source === 'string' ? r.source : undefined,
    custom: Boolean(r.custom),
    contributor,
    mapBuilding: typeof r.mapBuilding === 'string' ? r.mapBuilding.trim() : undefined
  }
}

export function getBuiltinFoodCatalog(): FoodCatalogPayload {
  return BUILTIN_CATALOG
}

export function readCachedRemoteFoodCatalog(): FoodCatalogPayload | null {
  const cached = safeReadJson<FoodCatalogPayload | null>(REMOTE_CACHE_KEY, null)
  if (!cached || !Array.isArray(cached.items) || !cached.items.length) return null
  return cached
}

export function readCustomFoodItems(): FoodItem[] {
  const arr = safeReadJson<unknown[]>(CUSTOM_ITEMS_KEY, [])
  if (!Array.isArray(arr)) return []
  return arr
    .map(sanitizeFoodItem)
    .filter((x): x is FoodItem => x !== null)
    .map((x) => ({ ...x, custom: true }))
}

export function addCustomFoodItem(input: {
  name: string
  category: FoodCategory
  area?: string
  price?: string
  recommend?: string
  menu?: string[]
  spicy?: FoodSpicy
  photos?: string[]
  contributor?: FoodContributor
}): FoodItem[] {
  const current = readCustomFoodItems()
  const item: FoodItem = {
    id: `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: input.name.trim(),
    category: input.category,
    area: input.area?.trim() || FOOD_CATEGORY_LABELS[input.category],
    address: input.area?.trim() || '',
    campus: /西苑/.test(input.area || '') ? 'xiyuan' : /嘉园|菁园|乾园/.test(input.area || '') ? 'kaiyuan' : 'both',
    price: input.price?.trim() || '',
    recommend: input.recommend?.trim() || '',
    menu: input.menu || [],
    taste: input.spicy === 'mild' ? '不辣' : input.spicy === 'spicy' ? '偏辣' : '辣度自选',
    spicy: input.spicy || 'optional',
    reviews: [],
    photos: input.photos || [],
    source: 'user',
    custom: true,
    contributor: input.contributor
  }
  const next = [item, ...current]
  safeWriteJson(CUSTOM_ITEMS_KEY, next)
  return next
}

export function removeCustomFoodItem(id: string): FoodItem[] {
  const next = readCustomFoodItems().filter((x) => x.id !== id)
  safeWriteJson(CUSTOM_ITEMS_KEY, next)
  return next
}

export function readBlockedFoodIds(): string[] {
  const arr = safeReadJson<unknown[]>(BLOCKED_IDS_KEY, [])
  return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : []
}

export function toggleBlockedFoodId(id: string): string[] {
  const set = new Set(readBlockedFoodIds())
  if (set.has(id)) set.delete(id)
  else set.add(id)
  const next = [...set]
  safeWriteJson(BLOCKED_IDS_KEY, next)
  return next
}

export function readFavoriteFoodIds(): string[] {
  const arr = safeReadJson<unknown[]>(FAVORITE_IDS_KEY, [])
  return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : []
}

export function toggleFavoriteFoodId(id: string): string[] {
  const set = new Set(readFavoriteFoodIds())
  if (set.has(id)) set.delete(id)
  else set.add(id)
  const next = [...set]
  safeWriteJson(FAVORITE_IDS_KEY, next)
  return next
}

function foodDedupKey(item: Pick<FoodItem, 'name' | 'area'>): string {
  return `${item.name.trim().toLowerCase()}@@${(item.area || '').trim().toLowerCase()}`
}

export function mergeFoodCatalog(remote: FoodCatalogPayload | null, customItems: FoodItem[]): FoodItem[] {
  const baseItems = remote && remote.items.length > 0 ? remote.items : BUILTIN_CATALOG.items
  const map = new Map<string, FoodItem>()
  const seenNameArea = new Set<string>()
  // 先放入远程/基础库（确保审核通过上架后以正式版为准，不与本地投稿副本重复）
  for (const item of baseItems) {
    const normalizedPhotos = (item.photos || []).map(normalizeFoodPhotoUrl).filter(Boolean)
    const normalized = normalizedPhotos.length ? { ...item, photos: normalizedPhotos } : item
    map.set(normalized.id, normalized)
    seenNameArea.add(foodDedupKey(normalized))
  }
  const mergedCustom: FoodItem[] = []
  for (const item of customItems) {
    if (map.has(item.id)) continue
    if (seenNameArea.has(foodDedupKey(item))) continue
    mergedCustom.push({ ...item, custom: true })
  }
  return [...mergedCustom, ...map.values()]
}

export function filterFoodItemsByHierarchy(
  items: FoodItem[],
  opts: {
    primaryTab: FoodPrimaryTab
    subFilter: string
    noSpicyOnly: boolean
    blockedIds: Set<string>
    favoriteIds: Set<string>
    query?: string
  }
): FoodItem[] {
  const q = (opts.query || '').trim().toLowerCase()
  return items.filter((item) => {
    if (opts.blockedIds.has(item.id)) return false
    if (opts.noSpicyOnly && item.spicy === 'spicy') return false

    if (opts.primaryTab === 'fav') {
      if (!opts.favoriteIds.has(item.id)) return false
    } else if (opts.primaryTab === 'canteen') {
      if (item.category !== 'canteen') return false
      if (opts.subFilter.startsWith('canteen:')) {
        const kw = opts.subFilter.slice(8)
        const hay = `${item.name} ${item.area || ''} ${item.address || ''}`
        if (!hay.includes(kw)) return false
      }
    } else if (opts.primaryTab === 'offcampus') {
      if (item.category !== 'offcampus' && item.category !== 'wishlist') return false
      if (opts.subFilter === 'cat:wishlist') {
        if (item.category !== 'wishlist') return false
      } else if (opts.subFilter.startsWith('area:')) {
        const kw = opts.subFilter.slice(5)
        const hay = `${item.area || ''} ${item.address || ''} ${item.name}`
        if (!hay.includes(kw)) return false
      }
    } else if (opts.primaryTab === 'extra') {
      if (!['delivery', 'drink', 'dessert', 'diy', 'fitness', 'quirky'].includes(item.category)) return false
      if (opts.subFilter === 'cat:other') {
        if (item.category !== 'fitness' && item.category !== 'quirky') return false
      } else if (opts.subFilter.startsWith('cat:')) {
        const target = opts.subFilter.slice(4)
        if (item.category !== target) return false
      }
    }

    if (q) {
      const hay = `${item.name} ${item.area || ''} ${item.address || ''} ${item.recommend || ''} ${(item.menu || []).join(' ')} ${(item.reviews || []).join(' ')}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })
}

export function pickRandomFood(pool: FoodItem[], excludeId?: string | null): FoodItem | null {
  if (!pool.length) return null
  if (pool.length === 1) return pool[0]
  const candidates = excludeId ? pool.filter((x) => x.id !== excludeId) : pool
  const list = candidates.length ? candidates : pool
  return list[Math.floor(Math.random() * list.length)]
}

/** 前端本地把用户选择的图片压缩成 ≤ 720px 的 JPEG/WebP DataURL，减小上传体积 */
export async function compressImageFileToDataUrl(file: File, maxSide = 720, quality = 0.76): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('读取图片失败'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('解析图片失败'))
      img.onload = () => {
        const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1))
        const w = Math.max(1, Math.round(img.width * scale))
        const h = Math.max(1, Math.round(img.height * scale))
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          reject(new Error('浏览器不支持图片压缩'))
          return
        }
        ctx.drawImage(img, 0, 0, w, h)
        let dataUrl = canvas.toDataURL('image/webp', quality)
        if (!dataUrl.startsWith('data:image/webp')) {
          dataUrl = canvas.toDataURL('image/jpeg', quality)
        }
        resolve(dataUrl)
      }
      img.src = String(reader.result || '')
    }
    reader.readAsDataURL(file)
  })
}

export type FoodSubmissionPayload = {
  name: string
  category: FoodCategory
  area: string
  address?: string
  price?: string
  recommend?: string
  menu?: string[]
  spicy: FoodSpicy
  photoDataUrl?: string
  contributor: FoodContributor
}

/** 提交同学投稿到自建审核后台（进入待审核队列） */
export async function submitFoodContribution(
  payload: FoodSubmissionPayload
): Promise<{ ok: boolean; id?: string; message: string }> {
  try {
    let status = 0
    let data: Record<string, unknown> = {}
    if (Capacitor.isNativePlatform()) {
      const res = await CapacitorHttp.post({
        url: FOOD_SUBMIT_ENDPOINT,
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        data: payload,
        connectTimeout: 8000,
        readTimeout: 15000
      })
      status = res.status
      data = (res.data && typeof res.data === 'object' ? res.data : {}) as Record<string, unknown>
    } else {
      const controller = new AbortController()
      const timer = window.setTimeout(() => controller.abort(), 15000)
      try {
        const res = await fetch(FOOD_SUBMIT_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(payload),
          signal: controller.signal
        })
        status = res.status
        data = (await res.json().catch(() => ({}))) as Record<string, unknown>
      } finally {
        window.clearTimeout(timer)
      }
    }

    if (status >= 200 && status < 300 && data.ok !== false) {
      return {
        ok: true,
        id: typeof data.id === 'string' ? data.id : undefined,
        message: typeof data.message === 'string' ? data.message : '已提交审核，通过后全校同学即可看到！'
      }
    }
    return {
      ok: false,
      message: typeof data.error === 'string' ? data.error : `审核服务暂未上线（HTTP ${status || '离线'}），已先存入你的本地私藏`
    }
  } catch {
    return {
      ok: false,
      message: '审核服务暂未连接，已先帮你保存到本地私藏候选池'
    }
  }
}

export async function syncRemoteFoodCatalog(force = false): Promise<{
  updated: boolean
  catalog: FoodCatalogPayload | null
  status: 'ok' | 'not_modified' | 'offline'
}> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  const cachedEtag = !force ? localStorage.getItem(REMOTE_ETAG_KEY) : null
  if (cachedEtag) headers['If-None-Match'] = cachedEtag

  try {
    let status = 0
    let data: unknown = null
    let etag = ''

    if (Capacitor.isNativePlatform()) {
      const res = await CapacitorHttp.get({
        url: FOOD_CATALOG_ENDPOINT,
        headers,
        connectTimeout: 7000,
        readTimeout: 8000
      })
      status = res.status
      data = res.data
      const resHeaders = res.headers || {}
      etag = resHeaders.etag || resHeaders.ETag || ''
    } else {
      const controller = new AbortController()
      const timer = window.setTimeout(() => controller.abort(), 8000)
      try {
        const res = await fetch(FOOD_CATALOG_ENDPOINT, { headers, signal: controller.signal })
        status = res.status
        etag = res.headers.get('etag') || ''
        if (status === 200) {
          data = await res.json()
        }
      } finally {
        window.clearTimeout(timer)
      }
    }

    if (status === 304) {
      return { updated: false, catalog: readCachedRemoteFoodCatalog(), status: 'not_modified' }
    }
    if (status !== 200 || !data || typeof data !== 'object') {
      return { updated: false, catalog: readCachedRemoteFoodCatalog(), status: 'offline' }
    }
    const payload = data as Record<string, unknown>
    const rawItems = Array.isArray(payload.items) ? payload.items : []
    const items = rawItems.map(sanitizeFoodItem).filter((x): x is FoodItem => x !== null)
    if (!items.length) {
      return { updated: false, catalog: readCachedRemoteFoodCatalog(), status: 'offline' }
    }
    const normalized: FoodCatalogPayload = {
      version: typeof payload.version === 'number' ? payload.version : 1,
      updatedAt: typeof payload.updatedAt === 'string' ? payload.updatedAt : new Date().toISOString(),
      sourceNote: typeof payload.sourceNote === 'string' ? payload.sourceNote : undefined,
      items
    }
    safeWriteJson(REMOTE_CACHE_KEY, normalized)
    if (etag) {
      try {
        localStorage.setItem(REMOTE_ETAG_KEY, etag)
      } catch {
        // ignore
      }
    }
    return { updated: true, catalog: normalized, status: 'ok' }
  } catch {
    return { updated: false, catalog: readCachedRemoteFoodCatalog(), status: 'offline' }
  }
}
