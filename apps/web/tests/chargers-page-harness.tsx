/**
 * 隔离组件测试入口（仅 Vite dev + Playwright 使用，不会被打包进生产 dist）。
 *
 * 严格使用合成测试数据验证真实 ChargersPage 组件在边界场景下的渲染与 React key 警告：
 * 1. 全空 connectors（isfdz totalPorts=0 与 totalPorts>0）
 * 2. 部分设备缺失 connectors（含 >12h 真实时长与跨设备重复 connectorId）
 * 3. 多设备重复 connectorId（'0' / '1' / '01' 原号保留与 React key 唯一性）
 * 4. 收藏/提醒回读闭环与 NOTIFY_DISABLED 处理
 */
import React, { useState } from 'react'
import { createRoot } from 'react-dom/client'
import '../src/styles/liquid-glass-tw.css'
import '../src/styles/tokens.css'
import '../src/styles/app-glass-kit.css'
import '../src/app.css'
import { chargerView } from '../src/adapters'
import { aggregate } from '../src/android/lib/chargers'
import { ChargersPage } from '../src/pages/ChargersPage'
import type { SiteDetail, StationItem } from '../src/android/lib/charge-core'
import type { ChargeFavorite, NotifySub } from '../src/android/lib/charge-backend'

const SYNTHETIC_ITEMS: StationItem[] = [
  {
    provider: 'isfdz',
    stationId: 'ISFDZ-EMPTY-1',
    name: '测试大功率全空零口',
    areaId: '9001',
    totalPorts: 0,
    freePorts: 0,
    chargingPorts: 0,
    distanceMeters: null,
    lat: null,
    lng: null,
    maxElapsedMinutes: null,
    online: false,
    connectors: []
  },
  {
    provider: 'isfdz',
    stationId: 'ISFDZ-EMPTY-2',
    name: '测试大功率全空零口',
    areaId: '9001',
    totalPorts: 0,
    freePorts: 0,
    chargingPorts: 0,
    distanceMeters: null,
    lat: null,
    lng: null,
    maxElapsedMinutes: null,
    online: false,
    connectors: []
  },
  {
    provider: 'isfdz',
    stationId: 'ISFDZ-NONZERO-1',
    name: '测试大功率全空有口',
    areaId: '9002',
    totalPorts: 2,
    freePorts: 1,
    chargingPorts: 1,
    distanceMeters: null,
    lat: null,
    lng: null,
    maxElapsedMinutes: null,
    online: true,
    connectors: []
  },
  {
    provider: 'isfdz',
    stationId: 'ISFDZ-NONZERO-2',
    name: '测试大功率全空有口',
    areaId: '9002',
    totalPorts: 2,
    freePorts: 1,
    chargingPorts: 1,
    distanceMeters: null,
    lat: null,
    lng: null,
    maxElapsedMinutes: null,
    online: true,
    connectors: []
  },
  {
    provider: 'isfdz',
    stationId: '2DL-A',
    name: '测试大功率部分缺失',
    areaId: '9003',
    totalPorts: 4,
    freePorts: 2,
    chargingPorts: 2,
    distanceMeters: null,
    lat: null,
    lng: null,
    maxElapsedMinutes: 45,
    online: true,
    connectors: [
      { connectorId: '1', status: 'CHARGING', elapsedMinutes: 45 },
      { connectorId: '2', status: 'AVAILABLE', elapsedMinutes: null }
    ]
  },
  {
    provider: 'isfdz',
    stationId: '2DL-B',
    name: '测试大功率部分缺失',
    areaId: '9003',
    totalPorts: 2,
    freePorts: 0,
    chargingPorts: 2,
    distanceMeters: null,
    lat: null,
    lng: null,
    maxElapsedMinutes: null,
    online: true,
    connectors: []
  },
  {
    provider: 'isfdz',
    stationId: '2DL-C',
    name: '测试大功率部分缺失',
    areaId: '9003',
    totalPorts: 2,
    freePorts: 1,
    chargingPorts: 1,
    distanceMeters: null,
    lat: null,
    lng: null,
    maxElapsedMinutes: 1500,
    online: true,
    connectors: [
      { connectorId: '1', status: 'CHARGING', elapsedMinutes: 1500 }
    ]
  },
  {
    provider: 'isfdz',
    stationId: '2DL-D',
    name: '测试大功率部分缺失',
    areaId: '9003',
    totalPorts: 2,
    freePorts: 0,
    chargingPorts: 2,
    distanceMeters: null,
    lat: null,
    lng: null,
    maxElapsedMinutes: null,
    online: true,
    connectors: []
  },
  {
    provider: 'zzsx',
    stationId: 'SGR-A',
    name: '河科大开元校区乾园8',
    areaId: '27',
    zone: 'north',
    totalPorts: 3,
    freePorts: 1,
    chargingPorts: 2,
    distanceMeters: 65,
    lat: 34.601,
    lng: 112.428,
    maxElapsedMinutes: 120,
    online: true,
    jump: { name: '智惠充电', appId: 'wx' + '0'.repeat(16) },
    connectors: [
      { connectorId: '0', status: 'CHARGING', elapsedMinutes: 120 },
      { connectorId: '1', status: 'AVAILABLE', elapsedMinutes: null },
      { connectorId: '01', status: 'FAULT', elapsedMinutes: null }
    ]
  },
  {
    provider: 'zzsx',
    stationId: 'SGR-B',
    name: '河科大开元校区乾园8',
    areaId: '27',
    zone: 'north',
    totalPorts: 3,
    freePorts: 2,
    chargingPorts: 1,
    distanceMeters: 80,
    lat: 34.6015,
    lng: 112.4285,
    maxElapsedMinutes: 360,
    online: true,
    jump: { name: '智惠充电', appId: 'wx' + '0'.repeat(16) },
    connectors: [
      { connectorId: '0', status: 'AVAILABLE', elapsedMinutes: null },
      { connectorId: '1', status: 'CHARGING', elapsedMinutes: 360 },
      { connectorId: '01', status: 'OFFLINE', elapsedMinutes: null }
    ]
  },
  {
    provider: 'cdz',
    stationId: 'CDZ-5753',
    name: '测试CDZ有坐标站点',
    areaId: '',
    totalPorts: 4,
    freePorts: 2,
    chargingPorts: 2,
    distanceMeters: null,
    lat: 34.597316,
    lng: 112.420035,
    maxElapsedMinutes: 60,
    online: true,
    connectors: [
      { connectorId: '1', status: 'AVAILABLE', elapsedMinutes: null },
      { connectorId: '2', status: 'CHARGING', elapsedMinutes: 60 }
    ]
  }
]

const SITE_DETAILS: Record<string, SiteDetail> = {
  'isfdz|测试大功率全空零口': {
    provider: 'isfdz',
    name: '测试大功率全空零口',
    totalPorts: 0,
    freePorts: 0,
    chargingPorts: 0,
    generatedAt: '2026-12-14T21:00:00+08:00',
    devices: [
      { provider: 'isfdz', stationId: 'ISFDZ-EMPTY-1', name: '测试大功率全空零口', totalPorts: 0, freePorts: 0, connectors: [] },
      { provider: 'isfdz', stationId: 'ISFDZ-EMPTY-2', name: '测试大功率全空零口', totalPorts: 0, freePorts: 0, connectors: [] }
    ]
  },
  'isfdz|测试大功率全空有口': {
    provider: 'isfdz',
    name: '测试大功率全空有口',
    totalPorts: 4,
    freePorts: 2,
    chargingPorts: 2,
    generatedAt: '2026-12-14T21:00:00+08:00',
    devices: [
      { provider: 'isfdz', stationId: 'ISFDZ-NONZERO-1', name: '测试大功率全空有口', totalPorts: 2, freePorts: 1, connectors: [] },
      { provider: 'isfdz', stationId: 'ISFDZ-NONZERO-2', name: '测试大功率全空有口', totalPorts: 2, freePorts: 1, connectors: [] }
    ]
  },
  'isfdz|测试大功率部分缺失': {
    provider: 'isfdz',
    name: '测试大功率部分缺失',
    totalPorts: 10,
    freePorts: 3,
    chargingPorts: 7,
    generatedAt: '2026-12-14T21:00:00+08:00',
    devices: [
      {
        provider: 'isfdz',
        stationId: '2DL-A',
        name: '测试大功率部分缺失',
        totalPorts: 4,
        freePorts: 2,
        connectors: [
          { connectorId: '1', status: 'CHARGING', elapsedMinutes: 45 },
          { connectorId: '2', status: 'AVAILABLE', elapsedMinutes: null }
        ]
      },
      { provider: 'isfdz', stationId: '2DL-B', name: '测试大功率部分缺失', totalPorts: 2, freePorts: 0, connectors: [] },
      {
        provider: 'isfdz',
        stationId: '2DL-C',
        name: '测试大功率部分缺失',
        totalPorts: 2,
        freePorts: 1,
        connectors: [
          { connectorId: '1', status: 'CHARGING', elapsedMinutes: 1500 }
        ]
      },
      { provider: 'isfdz', stationId: '2DL-D', name: '测试大功率部分缺失', totalPorts: 2, freePorts: 0, connectors: [] }
    ]
  },
  'zzsx|河科大开元校区乾园8': {
    provider: 'zzsx',
    name: '河科大开元校区乾园8',
    totalPorts: 6,
    freePorts: 3,
    chargingPorts: 3,
    generatedAt: '2026-12-14T21:00:00+08:00',
    devices: [
      {
        provider: 'zzsx',
        stationId: 'SGR-A',
        name: '河科大开元校区乾园8',
        totalPorts: 3,
        freePorts: 1,
        connectors: [
          { connectorId: '0', status: 'CHARGING', elapsedMinutes: 120 },
          { connectorId: '1', status: 'AVAILABLE', elapsedMinutes: null },
          { connectorId: '01', status: 'FAULT', elapsedMinutes: null }
        ]
      },
      {
        provider: 'zzsx',
        stationId: 'SGR-B',
        name: '河科大开元校区乾园8',
        totalPorts: 3,
        freePorts: 2,
        connectors: [
          { connectorId: '0', status: 'AVAILABLE', elapsedMinutes: null },
          { connectorId: '1', status: 'CHARGING', elapsedMinutes: 360 },
          { connectorId: '01', status: 'OFFLINE', elapsedMinutes: null }
        ]
      }
    ]
  }
}

let favorites: ChargeFavorite[] = []
let subs: NotifySub[] = []
let notifyDisabledMode = false

const urlParams = new URLSearchParams(window.location.search)
const staleMode = urlParams.get('stale') === '1'
const localCacheMode = urlParams.get('localCache') === '1'
const errorParam = urlParams.get('error') || ''

;(window as any).__HARNESS_DEV_MODE__ = Boolean(import.meta.env.DEV)
;(window as any).__SET_NOTIFY_DISABLED__ = (flag: boolean) => {
  notifyDisabledMode = flag
}
;(window as any).haust = {
  chargeSiteDetail: async (name: string, provider: string) => {
    const found = SITE_DETAILS[`${provider}|${name}`]
    if (!found) throw new Error(`站点不存在: ${provider}|${name}`)
    return found
  },
  chargeFavorites: async () => [...favorites],
  chargeAddFavorite: async (fav: ChargeFavorite) => {
    if (!favorites.some((item) => item.key === fav.key)) favorites.push(fav)
    return true
  },
  chargeRemoveFavorite: async (key: string) => {
    favorites = favorites.filter((item) => item.key !== key)
    return true
  },
  chargeNotifySubs: async () => [...subs],
  chargeAddNotifySub: async (sub: any) => {
    if (notifyDisabledMode) {
      const err: any = new Error('提醒功能未启用')
      err.code = 'NOTIFY_DISABLED'
      throw err
    }
    const created: NotifySub = {
      id: subs.length + 1,
      favKey: sub.key,
      provider: sub.provider,
      name: sub.name,
      areaId: sub.areaId,
      kind: sub.kind || 'station',
      stationIds: sub.stationIds || [],
      threshold: 1,
      status: 'pending'
    }
    if (!subs.some((item) => item.favKey === sub.key)) subs.push(created)
    return created
  },
  chargeRemoveNotifySub: async (key: string) => {
    subs = subs.filter((item) => item.favKey !== key)
    return true
  },
  openExternal: async () => true
}

const agg = aggregate(SYNTHETIC_ITEMS)
const initialView = chargerView({
  fetchedAt: '2026-12-14T21:00:00+08:00',
  anchor: { name: '河南科技大学开元校区', lat: 34.59693, lng: 112.4208 },
  rawDevices: SYNTHETIC_ITEMS.length,
  ageSec: 12,
  stale: staleMode,
  localCache: localCacheMode,
  error: errorParam || undefined,
  providers: ['zzsx', 'cdz', 'isfdz'],
  rows: agg.rows,
  byArea: agg.byArea,
  totals: agg.totals,
  coverageNote: '隔离测试数据'
} as any)!

function HarnessApp() {
  const [openKey, setOpenKey] = useState<string | null>(null)
  const [toastMsg, setToastMsg] = useState('')
  const [userLocation, setUserLocation] = useState<[number, number] | null>(null)
  return (
    <main className="content" id="content">
      <div className="page">
        <ChargersPage
          view={initialView}
          refreshing={false}
          onRefresh={() => {}}
          onBack={() => setOpenKey(null)}
          toast={(m) => setToastMsg(m)}
          openKey={openKey}
          onOpenKey={setOpenKey}
          userLocation={userLocation}
          onLocate={() => setUserLocation([112.4215, 34.6020])}
        />
        {toastMsg ? (
          <div className="toast" role="status" data-testid="harness-toast">
            {toastMsg}
          </div>
        ) : null}
      </div>
    </main>
  )
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <HarnessApp />
  </React.StrictMode>
)
