import { Capacitor, CapacitorHttp } from '@capacitor/core'
import type { ChargeSponsorEntry } from './types'

export type SponsorRecipient = 'qianze' | 'shiyun' | 'weiming'

const cacheKey = (recipient: SponsorRecipient) => `haust:server-sponsors:v1:${recipient}`

export function parseSponsorRoster(value: unknown, recipient: SponsorRecipient): ChargeSponsorEntry[] {
  const roster = value as { recipient?: unknown; entries?: unknown } | null
  if (roster?.recipient !== recipient || !Array.isArray(roster.entries)) {
    throw new Error('贡献名单格式无效')
  }
  return roster.entries.map((entry) => {
    if (typeof entry?.displayName !== 'string' || !entry.displayName.trim()
      || typeof entry.amountText !== 'string' || !/^\d+\.\d{2}$/.test(entry.amountText)
      || !Number.isFinite(Number(entry.amountText))) {
      throw new Error('贡献名单格式无效')
    }
    return {
      name: entry.displayName,
      amount: Number(entry.amountText),
      date: typeof entry.paidAt === 'string' ? entry.paidAt : undefined,
      note: typeof entry.note === 'string' ? entry.note : undefined
    }
  })
}

export function readCachedSponsors(recipient: SponsorRecipient): ChargeSponsorEntry[] | null {
  try {
    const raw = localStorage.getItem(cacheKey(recipient))
    return raw === null ? null : parseSponsorRoster(JSON.parse(raw), recipient)
  } catch {
    return null
  }
}

function assertNotAborted(signal?: AbortSignal): void {
  if (!signal?.aborted) return
  if (typeof DOMException !== 'undefined') throw new DOMException('Aborted', 'AbortError')
  const err = new Error('Aborted')
  err.name = 'AbortError'
  throw err
}

export async function fetchRemoteSponsors(recipient: SponsorRecipient, signal?: AbortSignal): Promise<ChargeSponsorEntry[]> {
  assertNotAborted(signal)
  const url = `https://charge.qianze.top/api/public/sponsors?recipient=${recipient}`
  let payload: unknown
  if (Capacitor.isNativePlatform()) {
    const response = await CapacitorHttp.get({ url, connectTimeout: 6000, readTimeout: 6000 })
    if (response.status !== 200) throw new Error(`HTTP ${response.status}`)
    payload = typeof response.data === 'string' ? JSON.parse(response.data) : response.data
  } else {
    const controller = new AbortController()
    const onAbort = () => controller.abort()
    signal?.addEventListener('abort', onAbort, { once: true })
    const timer = setTimeout(() => controller.abort(), 6000)
    try {
      const response = await fetch(url, {
        credentials: 'omit', cache: 'no-store', signal: controller.signal
      })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      payload = await response.json()
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
    }
  }
  assertNotAborted(signal)
  const entries = parseSponsorRoster(payload, recipient)
  try {
    localStorage.setItem(cacheKey(recipient), JSON.stringify(payload))
  } catch {
    // The roster can still be displayed when storage is unavailable.
  }
  return entries
}
