import { useAndroidBack } from '../hooks'
﻿import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { haptic } from '../haptics'
import { Icon } from '../icons'
import { trackAppEvent } from '../lib/dau'

type FastCodeEntry = {
  id: string
  title: string
  sub: string
  badge: string
  accent: string
  urls: string[]
}

const IDENTITY_CODES: FastCodeEntry[] = [
  {
    id: 'tb-id',
    title: '淘宝 / 菜鸟身份码',
    sub: '驿站扫码免开屏直达',
    badge: '淘',
    accent: '#ff5000',
    urls: [
      'taobao://m.taobao.com/tbopen/index.html?h5Url=https%3A%2F%2Fpages-fast.m.taobao.com%2Fwow%2Fz%2Funiapp%2F1011717%2Flast-mile-fe%2Fend-collect-platform%2Fidentity-code%3Fx-ssr%3Dtrue',
      'tbopen://m.taobao.com/tbopen/index.html?h5Url=https%3A%2F%2Fpages-fast.m.taobao.com%2Fwow%2Fz%2Funiapp%2F1011717%2Flast-mile-fe%2Fend-collect-platform%2Fidentity-code%3Fx-ssr%3Dtrue',
      'https://pages-fast.m.taobao.com/wow/z/uniapp/1011717/last-mile-fe/end-collect-platform/identity-code?x-ssr=true'
    ]
  },
  {
    id: 'pdd-id',
    title: '拼多多身份码',
    sub: '多多驿站一键亮码',
    badge: '拼',
    accent: '#e02e24',
    urls: [
      'pinduoduo://com.xunmeng.pinduoduo/mdkd/package?tab=ID_CODE&entry_source=11&refer_page_name=login&refer_page_sn=10169',
      'pinduoduo://com.xunmeng.pinduoduo/mdkd/package?tab=ID_CODE&entry_source=11',
      'pinduoduo://com.xunmeng.pinduoduo/mdkd/package',
      'https://m.pinduoduo.net/mdkd/package?entry_source=18&extra_params=from_wx_jump%3D1&p_channel=0'
    ]
  }
]

const ORDER_ENTRIES: FastCodeEntry[] = [
  {
    id: 'tb-orders',
    title: '淘宝待收货',
    sub: '物流与取件码',
    badge: '淘',
    accent: '#ff5000',
    urls: [
      'taobao://m.taobao.com/tbopen/index.html?action=ali.open.nav&h5Url=https%3A%2F%2Fh5.m.taobao.com%2Fawp%2Fmtb%2Folist.htm%3FtabCode%3DwaitConfirm',
      'tbopen://m.taobao.com/tbopen/index.html?action=ali.open.nav&h5Url=https%3A%2F%2Fh5.m.taobao.com%2Fawp%2Fmtb%2Folist.htm%3FtabCode%3DwaitConfirm',
      'https://h5.m.taobao.com/awp/mtb/olist.htm?tabCode=waitConfirm'
    ]
  },
  {
    id: 'pdd-orders',
    title: '拼多多待收货',
    sub: '订单与包裹',
    badge: '拼',
    accent: '#e02e24',
    urls: [
      'pinduoduo://com.xunmeng.pinduoduo/orders.html?status=wait_receive',
      'pinduoduo://com.xunmeng.pinduoduo/orders.html',
      'https://mobile.yangkeduo.com/orders.html'
    ]
  },
  {
    id: 'jd-orders',
    title: '京东订单',
    sub: '快递与签收',
    badge: '京',
    accent: '#e1251b',
    urls: [
      'openjd://virtual?params=%7B%22category%22%3A%22jump%22%2C%22des%22%3A%22orderlist%22%7D',
      'openapp.jdmobile://',
      'https://order.jd.com/center/list.action'
    ]
  },
  {
    id: 'dy-orders',
    title: '抖音订单',
    sub: '主版 / 极速版',
    badge: '抖',
    accent: '#111827',
    urls: [
      'snssdk1128://ecom_order_list',
      'snssdk2329://ecom_order_list'
    ]
  },
  {
    id: 'ks-orders',
    title: '快手订单',
    sub: '主版 / 极速版',
    badge: '快',
    accent: '#ff4906',
    urls: [
      'kwai://webview?url=https%3A%2F%2Fapp.kwaixiaodian.com%2Fpage%2Fkwaishop-trade-order-list-app%3FlayoutType%3D4%26hyId%3DkwaishopOrder',
      'ksnebula://webview?url=https%3A%2F%2Fapp.kwaixiaodian.com%2Fpage%2Fkwaishop-trade-order-list-app%3FlayoutType%3D4%26hyId%3DkwaishopOrder',
      'https://app.kwaixiaodian.com/page/kwaishop-trade-order-list-app?layoutType=4&hyId=kwaishopOrder'
    ]
  },
  {
    id: 'dw-orders',
    title: '得物订单',
    sub: '买家待收货',
    badge: '得',
    accent: '#00c2c7',
    urls: [
      'dewuapp://m.dewu.com/router/order/buyer/orderList?tabId=0',
      'https://m.dewu.com/'
    ]
  }
]

export function FastCodeModal({
  open,
  onClose,
  onOpenExternal,
  onToast
}: {
  open: boolean
  onClose: () => void
  onOpenExternal?: (url: string) => void | Promise<boolean>
  onToast?: (msg: string) => void
}) {
  useAndroidBack(() => {
    if (!open) return false
    onClose()
    return true
  })
  useEffect(() => {
    if (!open) return
    trackAppEvent('open_fastcode')
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open || typeof document === 'undefined') return null

  const launch = async (entry: FastCodeEntry) => {
    haptic('light')
    if (!onOpenExternal) {
      onToast?.('当前环境暂不支持唤起外部应用')
      return
    }
    for (const url of entry.urls) {
      const ok = await Promise.resolve(onOpenExternal(url)).then((r) => r !== false).catch(() => false)
      if (ok) {
        onClose()
        return
      }
    }
    onToast?.(`未检测到对应 App，无法打开「${entry.title}」`)
  }

  return createPortal(
    <div
      className="pf-dialog-scrim"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="pf-dialog fc-dialog" role="dialog" aria-modal="true" aria-labelledby="fc-title">
        <div className="fc-head">
          <div>
            <h3 id="fc-title" className="pf-dialog-title">取件快码</h3>
            <p className="fc-sub">免开屏一键亮身份码 · 直达各平台待收货</p>
          </div>
          <button type="button" className="iconbtn fc-close" aria-label="关闭取件快码" onClick={onClose}>
            <Icon name="close" />
          </button>
        </div>

        <div className="fc-hero-grid">
          {IDENTITY_CODES.map((item) => (
            <button
              key={item.id}
              type="button"
              className="fc-hero-btn"
              style={{ ['--fc-accent' as string]: item.accent }}
              onClick={() => void launch(item)}
            >
              <span className="fc-badge">{item.badge}</span>
              <span className="fc-hero-copy">
                <strong>{item.title}</strong>
                <small>{item.sub}</small>
              </span>
            </button>
          ))}
        </div>

        <div className="fc-order-grid">
          {ORDER_ENTRIES.map((item) => (
            <button
              key={item.id}
              type="button"
              className="fc-order-btn"
              style={{ ['--fc-accent' as string]: item.accent }}
              onClick={() => void launch(item)}
            >
              <span className="fc-mini-badge">{item.badge}</span>
              <strong>{item.title}</strong>
              <small>{item.sub}</small>
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body
  )
}
