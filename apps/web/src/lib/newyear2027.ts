const STORAGE_KEY = 'haust-ny2027-splash-seen-day'

function formatLocalDay(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/**
 * 2027 元旦跨年定时窗口（本地时间）：
 * 2027-01-01 00:00:00 至 2027-01-03 23:59:59（严格从跨年 0 点开始，不提前）
 */
export function isNewYear2027Window(now = new Date()): boolean {
  const start = new Date(2027, 0, 1, 0, 0, 0, 0).getTime()
  const end = new Date(2027, 0, 3, 23, 59, 59, 999).getTime()
  const t = now.getTime()
  return t >= start && t <= end
}

/**
 * 在元旦窗口期内，每天首次打开 App 自动展示一次
 */
export function shouldAutoShowNewYear2027(now = new Date()): boolean {
  if (!isNewYear2027Window(now)) return false
  try {
    return localStorage.getItem(STORAGE_KEY) !== formatLocalDay(now)
  } catch {
    return true
  }
}

export function markNewYear2027Seen(now = new Date()): void {
  try {
    localStorage.setItem(STORAGE_KEY, formatLocalDay(now))
  } catch {
    /* ignore */
  }
}
