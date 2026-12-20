import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ChargeAdVisit } from '../android/lib/charge-backend'
import { data } from '../api'
import { Icon } from '../icons'
import { readDauEnabled } from '../lib/dau'
import { Modal } from './ui'

const ORIGIN = 'https://charge.qianze.top'

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {}
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function httpsUrl(value: unknown, image = false): string {
  const input = text(value)
  if (!/^https:\/\//i.test(input) && !(image && /^\/(?!\/)/.test(input))) return ''
  try {
    const url = new URL(input, ORIGIN)
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : ''
  } catch {
    return ''
  }
}

type AdPlacement = Pick<ChargeAdVisit, 'campaignId' | 'slot'>
type Announcement = { title: string; image: string; link: string; label: "公告" | "广告"; ad?: AdPlacement }
type AdVisitState = { id: string; sent: Set<ChargeAdVisit['stage']>; opening: boolean }

export function ChargeAnnouncements({ config, toast }: { config: unknown; toast: (message: string) => void }) {
  const settings = record(config)
  const notice = record(settings.announcement)
  const carousel = record(settings.carousel)
  const items: Announcement[] = []
  const noticeTitle = text(notice.text)
  if (carousel.enabled === true && Array.isArray(carousel.items)) {
    for (const entry of carousel.items) {
      const item = record(entry)
      const title = text(item.title)
      const image = httpsUrl(item.image, true)
      const link = httpsUrl(item.link)
      const campaignId = Number(item.campaignId)
      const slot = Number(item.adSlot)
      const ad = item.label === 'ad' && link && Number.isSafeInteger(campaignId) && campaignId > 0 &&
        Number.isInteger(slot) && slot >= 1 && slot <= 3 ? { campaignId, slot } : undefined
      if (title || image) {
        items.push({ title, image, link, label: item.label === 'ad' ? '广告' : '公告', ad })
      }
    }
  }
  if (noticeTitle && !items.some((item) => item.title === noticeTitle)) {
    items.push({ title: noticeTitle, image: '', link: '', label: '公告' })
  }
  const [selected, setSelected] = useState(0)
  const [open, setOpen] = useState<Announcement | null>(null)
  const [paused, setPaused] = useState(false)
  const viewportRef = useRef<HTMLDivElement>(null)
  const adVisits = useRef(new Map<string, AdVisitState>())
  const count = items.length
  const hasImages = items.some((item) => item.image)
  const loop = count > 1
  const copies = loop ? [0, 1, 2] : [0]
  const autoplayPaused = useRef(false)
  const updateAutoplay = useRef<() => void>(() => {})
  const slideToRef = useRef<(index: number) => void>(() => {})

  useLayoutEffect(() => {
    const element = viewportRef.current
    if (!element) return
    const viewport = element
    if (!loop) {
      setSelected(0)
      return
    }

    const measurePageStep = () =>
      viewport.children[1].getBoundingClientRect().left - viewport.children[0].getBoundingClientRect().left
    let pageStep = measurePageStep()
    let position = count
    let touching = false
    let scrolling = false
    let settleTimer = 0
    let autoplayTimer = 0
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const logicalIndex = (index: number) => (index + count) % count
    const move = (index: number, instant = false) => {
      viewport.scrollTo({ left: index * pageStep, behavior: instant || reducedMotion.matches ? 'instant' : 'smooth' })
    }

    function scheduleAutoplay() {
      window.clearTimeout(autoplayTimer)
      if (touching || scrolling || autoplayPaused.current || reducedMotion.matches || document.hidden) return
      autoplayTimer = window.setTimeout(() => move(position + 1), 6500)
    }

    function settle() {
      if (touching || !pageStep) return
      scrolling = false
      const index = Math.round(viewport.scrollLeft / pageStep)
      position = count + logicalIndex(index)
      setSelected(logicalIndex(index))
      // The three copies are identical. Recenter only after native scrolling finishes.
      if (Math.abs(viewport.scrollLeft - position * pageStep) > 1) move(position, true)
      scheduleAutoplay()
    }

    function onScroll() {
      if (!pageStep) return
      scrolling = true
      setSelected(logicalIndex(Math.round(viewport.scrollLeft / pageStep)))
      window.clearTimeout(autoplayTimer)
      window.clearTimeout(settleTimer)
      settleTimer = window.setTimeout(settle, 160)
    }

    function onTouchStart() {
      touching = true
      window.clearTimeout(autoplayTimer)
    }

    function onTouchEnd(event: TouchEvent) {
      if (event.touches.length) return
      touching = false
      window.clearTimeout(settleTimer)
      settleTimer = window.setTimeout(settle, 160)
    }

    slideToRef.current = (index) => {
      if (!pageStep) return
      const nearest = Math.round(viewport.scrollLeft / pageStep)
      let offset = index - logicalIndex(nearest)
      if (offset > count / 2) offset -= count
      if (offset < -count / 2) offset += count
      move(nearest + offset)
    }

    const resize = new ResizeObserver(() => {
      const nextPageStep = measurePageStep()
      if (!nextPageStep || nextPageStep === pageStep) return
      position = count + logicalIndex(position)
      pageStep = nextPageStep
      move(position, true)
    })

    setSelected(0)
    move(position, true)
    resize.observe(viewport)
    viewport.addEventListener('scroll', onScroll, { passive: true })
    viewport.addEventListener('scrollend', settle)
    viewport.addEventListener('touchstart', onTouchStart, { passive: true })
    viewport.addEventListener('touchend', onTouchEnd, { passive: true })
    viewport.addEventListener('touchcancel', onTouchEnd, { passive: true })
    document.addEventListener('visibilitychange', scheduleAutoplay)
    updateAutoplay.current = scheduleAutoplay
    scheduleAutoplay()
    return () => {
      updateAutoplay.current = () => {}
      slideToRef.current = () => {}
      resize.disconnect()
      window.clearTimeout(settleTimer)
      window.clearTimeout(autoplayTimer)
      viewport.removeEventListener('scroll', onScroll)
      viewport.removeEventListener('scrollend', settle)
      viewport.removeEventListener('touchstart', onTouchStart)
      viewport.removeEventListener('touchend', onTouchEnd)
      viewport.removeEventListener('touchcancel', onTouchEnd)
      document.removeEventListener('visibilitychange', scheduleAutoplay)
    }
  }, [count, hasImages, loop])

  useLayoutEffect(() => {
    autoplayPaused.current = Boolean(open || paused)
    updateAutoplay.current()
  }, [open, paused])

  const activeAd = items[selected]?.ad
  const activeCampaign = activeAd?.campaignId
  const activeSlot = activeAd?.slot
  const activeImage = items[selected]?.image
  const showingDialog = Boolean(open)

  useEffect(() => {
    if (!activeCampaign || !activeSlot || showingDialog || !window.haust?.chargeRecordAdVisit || !readDauEnabled()) return
    const card = viewportRef.current?.querySelector('.cc-announcement[aria-hidden="false"]')
    if (!card || !window.IntersectionObserver || typeof window.crypto?.randomUUID !== 'function') return
    const image = card.querySelector('img')
    const ad = { campaignId: activeCampaign, slot: activeSlot }
    const visit = visitFor(ad)
    let ratio = 0
    let timer: number | undefined
    const ready = () => !document.hidden && (!image || (image.complete && image.naturalWidth > 0))
    const send = (stage: 'served' | 'viewed') => {
      if (visit.sent.has(stage)) return
      visit.sent.add(stage)
      void data.chargeRecordAdVisit({ ...ad, visitId: visit.id, stage }).catch(() => visit.sent.delete(stage))
    }
    const update = () => {
      if (!ready() || ratio < 0.5) {
        window.clearTimeout(timer)
        timer = undefined
      }
      if (!ready() || ratio <= 0) return
      send('served')
      if (ratio >= 0.5 && timer === undefined && !visit.sent.has('viewed')) {
        timer = window.setTimeout(() => {
          timer = undefined
          if (ready() && ratio >= 0.5) send('viewed')
        }, 1000)
      }
    }
    const observer = new IntersectionObserver((entries) => {
      ratio = entries.length ? entries[entries.length - 1].intersectionRatio : 0
      update()
    }, { threshold: [0, 0.01, 0.5] })
    observer.observe(card)
    image?.addEventListener('load', update)
    document.addEventListener('visibilitychange', update)
    return () => {
      observer.disconnect()
      window.clearTimeout(timer)
      image?.removeEventListener('load', update)
      document.removeEventListener('visibilitychange', update)
    }
  }, [activeCampaign, activeSlot, activeImage, loop, selected, showingDialog])

  function visitFor(ad: AdPlacement): AdVisitState {
    const key = `${ad.campaignId}:${ad.slot}`
    let visit = adVisits.current.get(key)
    if (!visit) {
      visit = { id: window.crypto.randomUUID(), sent: new Set(), opening: false }
      adVisits.current.set(key, visit)
    }
    return visit
  }

  async function openLinkedCard(item: Announcement) {
    const canTrack = item.ad && window.haust?.chargeRecordAdVisit && typeof window.crypto?.randomUUID === 'function' && readDauEnabled()
    if (!item.ad || !canTrack) {
      if (!await data.openExternal(item.link)) toast('无法打开链接')
      return
    }
    const visit = visitFor(item.ad)
    if (visit.opening) return
    visit.opening = true
    let timer: number | undefined
    try {
      const landing = await Promise.race([
        data.chargeRecordAdVisit({ ...item.ad, visitId: visit.id, stage: 'clicked' })
          .then(result => httpsUrl(result.url)).catch(() => ''),
        new Promise<string>(resolve => { timer = window.setTimeout(() => resolve(''), 1500) }),
      ])
      if (!await data.openExternal(landing || item.link)) toast('无法打开链接')
    } finally {
      window.clearTimeout(timer)
      visit.opening = false
    }
  }

  if (!count) return null
  const cardContent = (item: Announcement) => (
    <>
      {item.image ? <img className="cc-announcement-cover" src={item.image} alt="" draggable={false} /> : null}
      {item.image ? <span className="cc-announcement-cover-label">{item.label}</span> : null}
      {!item.image || item.title ? (
        <span className="cc-announcement-caption">
          {!item.image ? <span className="cc-announcement-label">{item.label}</span> : null}
          {item.title ? <strong>{item.title}</strong> : null}
          {!item.image && (
            item.link ? <span className="cc-announcement-more" aria-hidden="true">›</span> :
              <span className="cc-announcement-more">全文</span>
          )}
        </span>
      ) : null}
      {item.image && item.link ? (
        <span className="cc-announcement-arrow" aria-hidden="true"><Icon name="arrow" /></span>
      ) : null}
    </>
  )
  return (
    <section className="cc-editorial" aria-label="充电公告" onFocus={() => setPaused(true)} onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false)
    }}>
      <div ref={viewportRef} className={`cc-announcement-viewport${hasImages ? ' has-images' : ''}`}>
        {copies.flatMap((copy) => items.map((item, i) => {
          const exposed = copy === (loop ? 1 : 0) && i === selected
          const key = copy * count + i
          const className = `card cc-announcement${item.image ? ' is-pictured' : ''}`
          const tabIndex = exposed ? 0 : -1
          if (item.link) {
            return (
              <a key={key} className={className} aria-hidden={!exposed} tabIndex={tabIndex}
                href={item.link} target="_blank" rel="noopener noreferrer" draggable={false}
                aria-label={item.title ? undefined : `打开${item.label}链接`}
                onClick={(event) => {
                  if (!window.haust?.openExternal) return
                  event.preventDefault()
                  void openLinkedCard(item)
                }}>
                {cardContent(item)}
              </a>
            )
          }
          return (
            <button key={key} className={className} type="button"
              aria-hidden={!exposed} tabIndex={tabIndex} aria-label={item.title ? undefined : `查看${item.label}配图`}
              onClick={() => setOpen(item)}>
              {cardContent(item)}
            </button>
          )
        }))}
      </div>
      {count > 1 ? (
        <div className="cc-announcement-pages" role="group" aria-label="选择公告">
          {items.map((item, i) => (
            <button key={i} type="button" aria-label={item.title || `第 ${i + 1} 张公告`} aria-pressed={i === selected} onClick={() => slideToRef.current(i)} />
          ))}
        </div>
      ) : null}
      {open ? (
        <Modal title={open.label} onClose={() => setOpen(null)}>
          {open.image ? <img className="cc-content-image" src={open.image} alt="公告配图" /> : null}
          {open.title ? <p className="bodycopy cc-content-text">{open.title}</p> : null}
        </Modal>
      ) : null}
    </section>
  )
}

export function ChargeSiteContent({ config, provider }: { config: unknown; provider: string }) {
  const settings = record(config)
  const banner = record(record(settings.siteBannerByProvider)[provider] ?? settings.siteBanner)
  const notice = record(record(settings.chargeNoticeByProvider)[provider] ?? settings.chargeNotice)
  const bannerImage = httpsUrl(banner.url, true)
  const bannerTitle = text(banner.title)
  const rate = text(banner.rate)
  const rates = text(banner.rateDetail).split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  const noticeImage = httpsUrl(notice.image, true)
  const noticeLines = text(notice.text).split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  const [zoomedImage, setZoomedImage] = useState<{ url: string; title: string } | null>(null)

  if (!bannerImage && !bannerTitle && !rate && !rates.length && !noticeImage && !noticeLines.length) return null
  return (
    <div className="cc-editorial cc-site-editorial">
      {bannerImage || bannerTitle || rate ? (
        <div className={`card cc-site-banner${bannerImage ? ' is-pictured' : ''}`}>
          {bannerImage ? <img src={bannerImage} alt="" loading="lazy" /> : null}
          <div className="cc-site-banner-caption">
            <strong>{bannerTitle}</strong>
            {rate ? <span>{rate}</span> : null}
          </div>
        </div>
      ) : null}
      {rates.length ? (
        <section className="card cc-content-card">
          <h2>充电资费</h2>
          <ul>{rates.map((line, i) => <li key={i}>{line}</li>)}</ul>
        </section>
      ) : null}
      {noticeLines.length || noticeImage ? (
        <section className="card cc-content-card">
          <h2>{text(notice.title) || '充电须知'}</h2>
          {noticeLines.length ? <ul>{noticeLines.map((line, i) => <li key={i}>{line}</li>)}</ul> : null}
          {noticeImage ? (
            <button className="cc-image-button" type="button" aria-label="放大充电须知配图"
              onClick={() => setZoomedImage({ url: noticeImage, title: text(notice.title) || '充电须知' })}>
              <img className="cc-content-image cc-notice-thumb" src={noticeImage} alt="充电须知配图" loading="lazy" />
            </button>
          ) : null}
        </section>
      ) : null}
      {zoomedImage ? (
        <Modal title={zoomedImage.title} onClose={() => setZoomedImage(null)}>
          <img className="cc-content-image" src={zoomedImage.url} alt="充电须知配图" />
        </Modal>
      ) : null}
    </div>
  )
}
