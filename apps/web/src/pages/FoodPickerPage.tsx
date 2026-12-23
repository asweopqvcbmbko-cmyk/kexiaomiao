import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Icon } from '../icons'
import { Empty, Modal, PageHeader } from '../components/ui'
import { haptic } from '../haptics'
import {
  CONTRIBUTOR_AVATARS,
  FOOD_CATEGORY_LABELS,
  FOOD_SUB_FILTERS,
  addCustomFoodItem,
  compressImageFileToDataUrl,
  filterFoodItemsByHierarchy,
  mergeFoodCatalog,
  readBlockedFoodIds,
  readCachedRemoteFoodCatalog,
  readCustomFoodItems,
  readFavoriteFoodIds,
  removeCustomFoodItem,
  resolveFoodMapBuilding,
  submitFoodContribution,
  syncRemoteFoodCatalog,
  toggleBlockedFoodId,
  toggleFavoriteFoodId,
  type FoodCategory,
  type FoodItem,
  type FoodPrimaryTab,
  type FoodSpicy
} from '../lib/food-catalog'
import '../components/food-picker.css'

const CATEGORY_EMOJI: Record<FoodCategory, string> = {
  canteen: '🍱',
  offcampus: '🍜',
  delivery: '🛵',
  drink: '🧋',
  wishlist: '✨',
  diy: '🍳',
  dessert: '🍨',
  fitness: '🥗',
  quirky: '🌶️'
}

const CANTEEN_AREA_OPTIONS = ['开元 · 嘉园', '开元 · 菁园', '开元 · 乾园', '西苑食堂']

// 高食欲协调色盘（8 扇区交替，随浅/深色主题自动切换）
const WHEEL_SLICE_COLORS = [
  'var(--food-slice-0)',
  'var(--food-slice-1)',
  'var(--food-slice-2)',
  'var(--food-slice-3)',
  'var(--food-slice-4)',
  'var(--food-slice-5)',
  'var(--food-slice-6)',
  'var(--food-slice-7)'
]

const CONFETTI_COLORS = ['#f43f5e', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ec4899', '#fbbf24']

function sampleWheelSlices(pool: FoodItem[], count = 8): FoodItem[] {
  if (!pool.length) return []
  const copy = [...pool]
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy.slice(0, Math.min(count, copy.length))
}

function shortWheelLabel(name: string): string {
  const cleaned = name
    .replace(/^(嘉园|菁园|乾园|西苑)(餐厅|食堂)\s*[·・]\s*/, '')
    .replace(/（[^）]*）|\([^)]*\)/g, '')
    .trim()
  return cleaned.length > 7 ? `${cleaned.slice(0, 6)}…` : cleaned
}

function describeArcPath(cx: number, cy: number, r: number, startAngleDeg: number, endAngleDeg: number): string {
  const toRad = (deg: number) => ((deg - 90) * Math.PI) / 180
  const x1 = cx + r * Math.cos(toRad(startAngleDeg))
  const y1 = cy + r * Math.sin(toRad(startAngleDeg))
  const x2 = cx + r * Math.cos(toRad(endAngleDeg))
  const y2 = cy + r * Math.sin(toRad(endAngleDeg))
  const largeArc = endAngleDeg - startAngleDeg > 180 ? 1 : 0
  return `M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`
}

export function FoodPickerPage(props: {
  onBack: () => void
  onLocateBuilding?: (buildingName: string) => void
  onToast?: (msg: string) => void
}) {
  const [remoteCatalog, setRemoteCatalog] = useState(() => readCachedRemoteFoodCatalog())
  const [customItems, setCustomItems] = useState(() => readCustomFoodItems())
  const [blockedIds, setBlockedIds] = useState(() => readBlockedFoodIds())
  const [favoriteIds, setFavoriteIds] = useState(() => readFavoriteFoodIds())

  const [mode, setMode] = useState<'wheel' | 'list'>('wheel')
  const [primaryTab, setPrimaryTab] = useState<FoodPrimaryTab>('all')
  const [subFilter, setSubFilter] = useState('all')
  const [noSpicyOnly, setNoSpicyOnly] = useState(false)
  const [query, setQuery] = useState('')
  const [showBlocked, setShowBlocked] = useState(false)

  // 转盘状态
  const [wheelSeed, setWheelSeed] = useState(0)
  const [wheelAngle, setWheelAngle] = useState(0)
  const [spinning, setSpinning] = useState(false)
  const [pointerTick, setPointerTick] = useState(false)
  const [revealed, setRevealed] = useState<FoodItem | null>(null)
  const [photoIdx, setPhotoIdx] = useState(0)
  const [brokenPhotoUrls, setBrokenPhotoUrls] = useState<Record<string, true>>({})
  const [lightboxPhotos, setLightboxPhotos] = useState<string[] | null>(null)
  const [lightboxIdx, setLightboxIdx] = useState(0)
  const [lightboxZoom, setLightboxZoom] = useState(false)
  const [confettiKey, setConfettiKey] = useState(0)

  // 投稿/私藏弹窗状态
  const [addOpen, setAddOpen] = useState(false)
  const [submitMode, setSubmitMode] = useState<'ugc' | 'local'>('ugc')
  const [submitting, setSubmitting] = useState(false)
  const [newName, setNewName] = useState('')
  const [newCategory, setNewCategory] = useState<FoodCategory>('canteen')
  const [newArea, setNewArea] = useState('开元 · 嘉园')
  const [newPrice, setNewPrice] = useState('')
  const [newMenuText, setNewMenuText] = useState('')
  const [newRecommend, setNewRecommend] = useState('')
  const [newSpicy, setNewSpicy] = useState<FoodSpicy>('optional')
  const [newPhotoDataUrl, setNewPhotoDataUrl] = useState('')
  const [contributorName, setContributorName] = useState('')
  const [contributorAvatar, setContributorAvatar] = useState('🐱')

  const spinTimersRef = useRef<number[]>([])
  const lastShakeRef = useRef(0)
  const photoInputRef = useRef<HTMLInputElement | null>(null)

  const openLightbox = (photos: string[], startIndex = 0) => {
    if (!photos.length) return
    haptic('light')
    setLightboxPhotos(photos)
    setLightboxIdx(Math.max(0, Math.min(startIndex, photos.length - 1)))
    setLightboxZoom(false)
  }

  const closeLightbox = () => {
    setLightboxPhotos(null)
    setLightboxZoom(false)
  }

  const blockedSet = useMemo(() => new Set(blockedIds), [blockedIds])
  const favSet = useMemo(() => new Set(favoriteIds), [favoriteIds])
  const allItems = useMemo(() => mergeFoodCatalog(remoteCatalog, customItems), [remoteCatalog, customItems])

  const pool = useMemo(
    () =>
      filterFoodItemsByHierarchy(allItems, {
        primaryTab,
        subFilter,
        noSpicyOnly,
        blockedIds: blockedSet,
        favoriteIds: favSet,
        query: mode === 'list' ? query : ''
      }),
    [allItems, primaryTab, subFilter, noSpicyOnly, blockedSet, favSet, mode, query]
  )

  const blockedItems = useMemo(
    () => allItems.filter((item) => blockedSet.has(item.id)),
    [allItems, blockedSet]
  )

  // 当前装填到转盘上的 8 个扇区
  const wheelSlices = useMemo(() => {
    void wheelSeed
    return sampleWheelSlices(pool, 8)
  }, [pool, wheelSeed])

  const subFilters = primaryTab === 'all' || primaryTab === 'fav' ? [] : FOOD_SUB_FILTERS[primaryTab]

  const currentScopeLabel = useMemo(() => {
    if (primaryTab === 'all') return '全部美食'
    if (primaryTab === 'fav') return '我的收藏'
    const found = subFilters.find((x) => x.id === subFilter)
    if (found && found.id !== 'all') return found.label
    if (primaryTab === 'canteen') return '校内食堂'
    if (primaryTab === 'offcampus') return '校外周边'
    return '外卖/饮品'
  }, [primaryTab, subFilter, subFilters])

  const clearSpinTimers = () => {
    for (const t of spinTimersRef.current) window.clearTimeout(t)
    spinTimersRef.current = []
  }

  useEffect(() => {
    let alive = true
    void syncRemoteFoodCatalog(false).then((res) => {
      if (!alive) return
      if (res.updated && res.catalog) setRemoteCatalog(res.catalog)
    })
    return () => {
      alive = false
      clearSpinTimers()
    }
  }, [])

  const triggerConfetti = () => {
    setConfettiKey((k) => k + 1)
    const t = window.setTimeout(() => setConfettiKey(0), 1200)
    spinTimersRef.current.push(t)
  }

  const startSpin = useCallback(() => {
    if (!wheelSlices.length) {
      props.onToast?.('当前分类下暂无候选，换个分类或关闭「不吃辣」试试')
      return
    }
    if (spinning) return
    clearSpinTimers()
    setRevealed(null)
    setSpinning(true)
    haptic('medium')

    const count = wheelSlices.length
    const sliceDeg = 360 / count
    const winnerIndex = Math.floor(Math.random() * count)
    const winner = wheelSlices[winnerIndex]

    // 扇区 winnerIndex 的中心角在 winnerIndex * sliceDeg + sliceDeg / 2
    // 要让该中心停到 0°（正上方指针），转盘目标 mod 360 需为 (360 - centerDeg) % 360
    const centerDeg = winnerIndex * sliceDeg + sliceDeg / 2
    const jitter = (Math.random() - 0.5) * sliceDeg * 0.45
    const desiredMod = (360 - (centerDeg + jitter) + 360) % 360
    const currentMod = ((wheelAngle % 360) + 360) % 360
    const delta = (desiredMod - currentMod + 360) % 360
    const extraSpins = (5 + Math.floor(Math.random() * 2)) * 360
    const targetAngle = wheelAngle + extraSpins + delta

    setWheelAngle(targetAngle)

    // 模拟减速逐格咔哒震动 + 指针轻拨
    const tickMoments = [180, 340, 520, 740, 1000, 1320, 1700, 2150, 2650]
    for (const ms of tickMoments) {
      const t = window.setTimeout(() => {
        haptic('light')
        setPointerTick(true)
        const off = window.setTimeout(() => setPointerTick(false), 90)
        spinTimersRef.current.push(off)
      }, ms)
      spinTimersRef.current.push(t)
    }

    const doneTimer = window.setTimeout(() => {
      setSpinning(false)
      setPhotoIdx(0)
      setRevealed(winner)
      haptic('medium')
      triggerConfetti()
    }, 3250)
    spinTimersRef.current.push(doneTimer)
  }, [wheelSlices, spinning, wheelAngle, props])

  // 摇一摇开转
  useEffect(() => {
    if (mode !== 'wheel' || addOpen) return
    const onMotion = (e: DeviceMotionEvent) => {
      const acc = e.accelerationIncludingGravity
      if (!acc) return
      const mag = Math.abs(acc.x || 0) + Math.abs(acc.y || 0) + Math.abs(acc.z || 0)
      const now = Date.now()
      if (mag > 32 && now - lastShakeRef.current > 2000) {
        lastShakeRef.current = now
        startSpin()
      }
    }
    window.addEventListener('devicemotion', onMotion)
    return () => window.removeEventListener('devicemotion', onMotion)
  }, [mode, addOpen, startSpin])

  const selectPrimaryTab = (tab: FoodPrimaryTab) => {
    haptic('light')
    setPrimaryTab(tab)
    setSubFilter('all')
    setShowBlocked(false)
    if (tab === 'fav') setMode('list')
  }

  const handleToggleFav = (item: FoodItem) => {
    haptic('light')
    const next = toggleFavoriteFoodId(item.id)
    setFavoriteIds(next)
    const added = next.includes(item.id)
    props.onToast?.(added ? `已加入收藏夹：${item.name}` : `已移出收藏夹：${item.name}`)
  }

  const handleToggleBlock = (item: FoodItem) => {
    haptic('light')
    const next = toggleBlockedFoodId(item.id)
    setBlockedIds(next)
    const blocked = next.includes(item.id)
    if (blocked) {
      props.onToast?.(`已拉黑「${item.name}」，可在榜单管理恢复`)
      if (revealed?.id === item.id) setRevealed(null)
    } else {
      props.onToast?.(`已恢复「${item.name}」`)
      if (next.length === 0) setShowBlocked(false)
    }
  }

  const handlePickPhoto = async (file: File | null) => {
    if (!file) return
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 720, 0.76)
      setNewPhotoDataUrl(dataUrl)
    } catch {
      props.onToast?.('图片压缩失败，请换一张试试')
    }
  }

  const handleAddSubmit = async () => {
    if (!newName.trim()) {
      props.onToast?.('请填写店名或食堂窗口名')
      return
    }
    const menuList = newMenuText
      .split(/[,，、\n]/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 12)
    const contributor = contributorName.trim()
      ? { name: contributorName.trim(), avatar: contributorAvatar }
      : undefined

    const next = addCustomFoodItem({
      name: newName,
      category: newCategory,
      area: newArea,
      price: newPrice,
      recommend: newRecommend,
      menu: menuList,
      spicy: newSpicy,
      photos: newPhotoDataUrl ? [newPhotoDataUrl] : [],
      contributor
    })
    setCustomItems(next)
    setWheelSeed((s) => s + 1)

    if (submitMode === 'ugc') {
      setSubmitting(true)
      try {
        const res = await submitFoodContribution({
          name: newName.trim(),
          category: newCategory,
          area: newArea.trim() || FOOD_CATEGORY_LABELS[newCategory],
          address: newArea.trim(),
          price: newPrice.trim(),
          recommend: newRecommend.trim(),
          menu: menuList,
          spicy: newSpicy,
          photoDataUrl: newPhotoDataUrl || undefined,
          contributor: contributor || { name: '热心同学', avatar: contributorAvatar }
        })
        props.onToast?.(res.message)
      } finally {
        setSubmitting(false)
      }
    } else {
      props.onToast?.(`已将「${next[0].name}」存入私藏候选池`)
    }

    setAddOpen(false)
    setNewName('')
    setNewPrice('')
    setNewMenuText('')
    setNewRecommend('')
    setNewPhotoDataUrl('')
  }

  const handleDeleteCustom = (item: FoodItem) => {
    haptic('light')
    const next = removeCustomFoodItem(item.id)
    setCustomItems(next)
    props.onToast?.(`已删除「${item.name}」`)
  }

  const confettiPieces = useMemo(() => {
    if (!confettiKey) return []
    return Array.from({ length: 28 }, (_, i) => {
      const angle = (i / 28) * Math.PI * 2 + (Math.random() - 0.5) * 0.25
      const dist = 90 + Math.random() * 145
      return {
        id: i,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        tx: `${Math.round(Math.cos(angle) * dist)}px`,
        ty: `${Math.round(Math.sin(angle) * dist - 40)}px`,
        rot: `${Math.round((Math.random() - 0.5) * 720)}deg`
      }
    })
  }, [confettiKey])

  const revealedPhotos = (revealed?.photos || []).filter((url) => !brokenPhotoUrls[url])
  const activePhoto = revealedPhotos[photoIdx] || revealedPhotos[0] || ''
  const revealedBuilding = revealed ? resolveFoodMapBuilding(revealed) : ''
  const showingBlocked = showBlocked && blockedItems.length > 0

  // 16 颗走马灯外圈灯珠坐标
  const bulbs = useMemo(
    () =>
      Array.from({ length: 16 }, (_, i) => {
        const rad = ((i * 22.5 - 90) * Math.PI) / 180
        return { left: `${50 + 48 * Math.cos(rad)}%`, top: `${50 + 48 * Math.sin(rad)}%` }
      }),
    []
  )

  return (
    <div className="subpage food-page">
      <PageHeader
        title="今天吃什么"
        sub={`${currentScopeLabel} · ${pool.length} 家候选`}
        refreshing={false}
        onRefresh={() => {
          void syncRemoteFoodCatalog(true).then((res) => {
            if (res.catalog) setRemoteCatalog(res.catalog)
            props.onToast?.(res.status === 'ok' ? '已同步最新美食清单' : '当前使用本地内置清单')
          })
        }}
        onBack={props.onBack}
        action={{
          icon: 'plus',
          label: '投稿或添加窗口',
          onClick: () => {
            haptic('light')
            setAddOpen(true)
          }
        }}
        extra={
          <button
            type="button"
            className="food-mini-btn"
            onClick={() => {
              haptic('light')
              setMode((m) => (m === 'wheel' ? 'list' : 'wheel'))
            }}
          >
            {mode === 'wheel' ? '全部榜单' : '回转盘'}
          </button>
        }
      />

      {/* 一级 5 等分全屏分段条（零滑动、绝不裁切） */}
      <div className="food-primary-grid" role="tablist" aria-label="美食大类">
        <button
          type="button"
          className={`food-primary-tab${primaryTab === 'all' ? ' is-on' : ''}`}
          onClick={() => selectPrimaryTab('all')}
        >
          全部
        </button>
        <button
          type="button"
          className={`food-primary-tab${primaryTab === 'canteen' ? ' is-on' : ''}`}
          onClick={() => selectPrimaryTab('canteen')}
        >
          食堂
        </button>
        <button
          type="button"
          className={`food-primary-tab${primaryTab === 'offcampus' ? ' is-on' : ''}`}
          onClick={() => selectPrimaryTab('offcampus')}
        >
          校外
        </button>
        <button
          type="button"
          className={`food-primary-tab${primaryTab === 'extra' ? ' is-on' : ''}`}
          onClick={() => selectPrimaryTab('extra')}
        >
          外卖饮
        </button>
        <button
          type="button"
          className={`food-primary-tab${primaryTab === 'fav' ? ' is-on' : ''}`}
          onClick={() => selectPrimaryTab('fav')}
        >
          ❤️收藏
          {favoriteIds.length > 0 ? <span className="food-fav-dot">{favoriteIds.length}</span> : null}
        </button>
      </div>

      {/* 二级自动换行紧凑子分类 + 不吃辣开关 */}
      <div className="food-sub-wrap">
        {subFilters.map((sf) => (
          <button
            key={sf.id}
            type="button"
            className={`food-chip${subFilter === sf.id ? ' is-on' : ''}`}
            onClick={() => {
              haptic('light')
              setSubFilter(sf.id)
            }}
          >
            {sf.label}
          </button>
        ))}
        <button
          type="button"
          className={`food-mild-toggle${noSpicyOnly ? ' is-on' : ''}`}
          onClick={() => {
            haptic('light')
            setNoSpicyOnly((v) => !v)
          }}
        >
          {noSpicyOnly ? '✓ 不吃辣' : '不吃辣'}
        </button>
      </div>

      {mode === 'wheel' ? (
        <div className="food-wheel-stage">
          <div className="food-wheel-header">
            <div className="food-wheel-scope">
              <b>{currentScopeLabel}幸运转盘</b>
              <small>
                当前已装填 {wheelSlices.length} / {pool.length} 家候选 · 摇晃手机也能转
              </small>
            </div>
            {pool.length > 8 ? (
              <button
                type="button"
                className="food-mini-btn"
                disabled={spinning}
                onClick={() => {
                  haptic('light')
                  setWheelSeed((s) => s + 1)
                }}
              >
                换一批上盘
              </button>
            ) : null}
          </div>

          {wheelSlices.length > 0 ? (
            <>
              <div className="food-wheel-shell">
                {/* 顶部水滴指针 */}
                <svg
                  className={`food-wheel-pointer${pointerTick ? ' is-tick' : ''}`}
                  viewBox="0 0 30 36"
                  aria-hidden="true"
                >
                  <path
                    d="M15 35 L3 12 A12 12 0 1 1 27 12 Z"
                    fill="#5b57d6"
                    stroke="#ffffff"
                    strokeWidth="2.2"
                  />
                  <circle cx="15" cy="12" r="4" fill="#ffffff" stroke="none" />
                </svg>

                {/* 外圈走马灯 + 旋转扇区 */}
                <div className={`food-wheel-rim${spinning ? ' is-spinning' : ''}`}>
                  <div className="food-wheel-lights">
                    {bulbs.map((b, idx) => (
                      <span key={idx} className="food-wheel-bulb" style={{ left: b.left, top: b.top }} />
                    ))}
                  </div>
                  <div
                    className="food-wheel-rotor"
                    style={{
                      transform: `rotate(${wheelAngle}deg)`,
                      transition: spinning ? 'transform 3.2s cubic-bezier(0.14, 0.85, 0.16, 1)' : 'none'
                    }}
                  >
                    <svg viewBox="0 0 300 300" className="food-wheel-svg">
                      {wheelSlices.length === 1 ? (
                        <>
                          <circle
                            className="food-wheel-slice"
                            cx="150"
                            cy="150"
                            r="148"
                            fill={WHEEL_SLICE_COLORS[0]}
                          />
                          <text
                            className="food-wheel-label"
                            x="150"
                            y="92"
                            textAnchor="middle"
                            fontSize="13.5"
                            fontWeight="600"
                            fill="var(--food-wheel-ink)"
                            stroke="none"
                            strokeWidth="0"
                          >
                            {shortWheelLabel(wheelSlices[0].name)}
                          </text>
                        </>
                      ) : (
                        wheelSlices.map((item, idx) => {
                          const step = 360 / wheelSlices.length
                          const startDeg = idx * step
                          const endDeg = startDeg + step
                          const midDeg = startDeg + step / 2
                          const rad = ((midDeg - 90) * Math.PI) / 180
                          const tx = 150 + 96 * Math.cos(rad)
                          const ty = 150 + 96 * Math.sin(rad)
                          const emojiX = 150 + 60 * Math.cos(rad)
                          const emojiY = 150 + 60 * Math.sin(rad)
                          return (
                            <g key={item.id}>
                              <path
                                className="food-wheel-slice"
                                d={describeArcPath(150, 150, 148, startDeg, endDeg)}
                                fill={WHEEL_SLICE_COLORS[idx % WHEEL_SLICE_COLORS.length]}
                              />
                              <text
                                className="food-wheel-emoji"
                                x={emojiX}
                                y={emojiY}
                                textAnchor="middle"
                                dominantBaseline="central"
                                fontSize="14"
                                stroke="none"
                                transform={`rotate(${midDeg}, ${emojiX}, ${emojiY})`}
                              >
                                {CATEGORY_EMOJI[item.category]}
                              </text>
                              <text
                                className="food-wheel-label"
                                x={tx}
                                y={ty}
                                textAnchor="middle"
                                dominantBaseline="central"
                                fontSize="11"
                                fontWeight="600"
                                fill="var(--food-wheel-ink)"
                                stroke="none"
                                strokeWidth="0"
                                transform={`rotate(${midDeg}, ${tx}, ${ty})`}
                              >
                                {shortWheelLabel(item.name)}
                              </text>
                            </g>
                          )
                        })
                      )}
                    </svg>
                  </div>
                </div>

                {/* 中心开吃按钮 */}
                <button
                  type="button"
                  className="food-wheel-hub"
                  disabled={spinning}
                  onClick={startSpin}
                >
                  <span>{spinning ? '转动' : '开吃'}</span>
                  <small>{spinning ? '好运中' : 'GO'}</small>
                </button>
              </div>

              {/* 盘面候选快捷标签 + 主按钮（视觉饱满，点任意标签也能直接看详情） */}
              <div className="food-wheel-footer">
                <div className="food-wheel-preview-pills">
                  {wheelSlices.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`food-wheel-preview-pill${revealed?.id === item.id ? ' is-hit' : ''}`}
                      onClick={() => {
                        haptic('light')
                        setPhotoIdx(0)
                        setRevealed(item)
                      }}
                    >
                      {CATEGORY_EMOJI[item.category]} {shortWheelLabel(item.name)}
                    </button>
                  ))}
                </div>
                <div className="food-wheel-actions">
                  <button
                    type="button"
                    className="food-spin-cta"
                    disabled={spinning}
                    onClick={startSpin}
                  >
                    <Icon name="dice" />
                    <span>{spinning ? '转盘飞速旋转中…' : `开始转「${currentScopeLabel}」`}</span>
                  </button>
                </div>
              </div>
            </>
          ) : (
            <Empty
              title={primaryTab === 'fav' ? '收藏夹还是空的' : '当前分类暂无候选'}
              sub={
                primaryTab === 'fav'
                  ? '看到心仪的食堂窗口或小店，点右上角爱心即可收藏'
                  : '试试切换分类、关闭「不吃辣」或点右上角 + 投稿添加'
              }
            />
          )}
        </div>
      ) : (
        <div className="food-list-wrap">
          <input
            type="search"
            className="food-search-input"
            placeholder="搜店名、菜品、嘉园、菁园、龙翔街、洛宜路…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />

          {blockedItems.length > 0 ? (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 2px' }}>
              <span className="small muted">已屏蔽 {blockedItems.length} 家不想吃的店</span>
              <button
                type="button"
                className="food-mini-btn"
                onClick={() => setShowBlocked((v) => !v)}
              >
                {showingBlocked ? '返回正常榜单' : '管理已屏蔽'}
              </button>
            </div>
          ) : null}

          {showingBlocked ? (
            blockedItems.map((item) => (
              <div key={item.id} className="food-list-row">
                <div className="food-list-thumb">{CATEGORY_EMOJI[item.category]}</div>
                <div className="food-list-copy">
                  <b>{item.name}</b>
                  <small>{item.area || FOOD_CATEGORY_LABELS[item.category]}</small>
                </div>
                <button
                  type="button"
                  className="food-mini-btn"
                  onClick={() => handleToggleBlock(item)}
                >
                  恢复
                </button>
              </div>
            ))
          ) : pool.length ? (
            pool.map((item) => {
              const bld = resolveFoodMapBuilding(item)
              return (
                <div
                  key={item.id}
                  className="food-list-row"
                  onClick={() => {
                    haptic('light')
                    setPhotoIdx(0)
                    setRevealed(item)
                  }}
                >
                  {item.photos?.[0] && !brokenPhotoUrls[item.photos[0]] ? (
                    <img
                      src={item.photos[0]}
                      alt=""
                      className="food-list-thumb"
                      loading="lazy"
                      onError={() => {
                        const bad = item.photos?.[0]
                        if (bad) setBrokenPhotoUrls((prev) => (prev[bad] ? prev : { ...prev, [bad]: true }))
                      }}
                    />
                  ) : (
                    <div className="food-list-thumb">{CATEGORY_EMOJI[item.category]}</div>
                  )}
                  <div className="food-list-copy">
                    <b>{item.name}</b>
                    <small>
                      {[
                        item.area || FOOD_CATEGORY_LABELS[item.category],
                        item.price,
                        item.contributor?.name ? `by ${item.contributor.name}` : '',
                        item.recommend
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  </div>
                  <div className="food-list-right" onClick={(e) => e.stopPropagation()}>
                    {bld && props.onLocateBuilding ? (
                      <button
                        type="button"
                        className="food-mini-btn"
                        onClick={() => props.onLocateBuilding?.(bld)}
                      >
                        3D地图
                      </button>
                    ) : null}
                    {primaryTab === 'fav' ? (
                      <button
                        type="button"
                        className="food-mini-btn"
                        onClick={() => handleToggleFav(item)}
                      >
                        移出
                      </button>
                    ) : item.custom ? (
                      <button
                        type="button"
                        className="food-mini-btn"
                        onClick={() => handleDeleteCustom(item)}
                      >
                        删除
                      </button>
                    ) : null}
                  </div>
                </div>
              )
            })
          ) : (
            <Empty
              title={primaryTab === 'fav' ? '还没有收藏任何店铺' : '没有找到匹配的美食'}
              sub={
                primaryTab === 'fav'
                  ? '在转盘揭晓卡片上点爱心即可加入收藏夹'
                  : '换个关键词试试，或点右上角 + 投稿推荐给大家'
              }
            />
          )}
        </div>
      )}

      {/* 礼花彩带粒子层 */}
      {confettiKey > 0 ? (
        <div key={confettiKey} className="food-confetti-layer" aria-hidden="true">
          {confettiPieces.map((p) => (
            <span
              key={p.id}
              className="food-confetti-piece"
              style={
                {
                  background: p.color,
                  '--tx': p.tx,
                  '--ty': p.ty,
                  '--rot': p.rot
                } as CSSProperties
              }
            />
          ))}
        </div>
      ) : null}

      {/* 转盘揭晓 / 美食详情盲盒弹窗 */}
      {revealed ? (
        <Modal title="🎉 就决定吃这家！" onClose={() => setRevealed(null)}>
          <div className="food-reveal-card">
            <div
              className={`food-card-hero${activePhoto ? ' is-clickable' : ''}`}
              role={activePhoto ? 'button' : undefined}
              tabIndex={activePhoto ? 0 : undefined}
              aria-label={activePhoto ? `查看大图：${revealed.name}` : undefined}
              onClick={() => {
                if (activePhoto) {
                  openLightbox(revealedPhotos, photoIdx)
                }
              }}
              onKeyDown={(e) => {
                if (activePhoto && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault()
                  openLightbox(revealedPhotos, photoIdx)
                }
              }}
            >
              {activePhoto ? (
                <img
                  src={activePhoto}
                  alt={revealed.name}
                  className="food-card-photo"
                  onError={() => {
                    setBrokenPhotoUrls((prev) => (prev[activePhoto] ? prev : { ...prev, [activePhoto]: true }))
                  }}
                />
              ) : (
                <div className="food-card-placeholder">
                  <div className="food-emoji">{CATEGORY_EMOJI[revealed.category]}</div>
                  <span>{revealed.area || FOOD_CATEGORY_LABELS[revealed.category]}</span>
                </div>
              )}
              <div className="food-card-hero-top">
                <span className="food-badge-pill">
                  {FOOD_CATEGORY_LABELS[revealed.category]}
                  {revealed.area && revealed.area !== FOOD_CATEGORY_LABELS[revealed.category]
                    ? ` · ${revealed.area}`
                    : ''}
                </span>
                <div className="food-hero-actions">
                  <button
                    type="button"
                    className={`food-hero-btn${favSet.has(revealed.id) ? ' is-fav' : ''}`}
                    aria-label="收藏"
                    onClick={(e) => {
                      e.stopPropagation()
                      handleToggleFav(revealed)
                    }}
                  >
                    <Icon name="heart" />
                  </button>
                  <button
                    type="button"
                    className="food-hero-btn"
                    aria-label="拉黑"
                    onClick={(e) => {
                      e.stopPropagation()
                      handleToggleBlock(revealed)
                    }}
                  >
                    <Icon name="eyeOff" />
                  </button>
                </div>
              </div>
              {activePhoto ? (
                <span className="food-zoom-hint" aria-hidden="true">
                  <Icon name="search" />
                  <span>
                    {revealedPhotos.length > 1
                      ? `${photoIdx + 1}/${revealedPhotos.length} · 点击查看大图`
                      : '点击查看大图'}
                  </span>
                </span>
              ) : null}
              {revealedPhotos.length > 1 ? (
                <div className="food-photo-dots">
                  {revealedPhotos.map((_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className={`food-photo-dot${idx === photoIdx ? ' is-on' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation()
                        setPhotoIdx(idx)
                      }}
                    />
                  ))}
                </div>
              ) : null}
            </div>

            <h3 className="food-card-title">{revealed.name}</h3>

            <div className="food-meta-row">
              {revealed.price ? <span className="food-price-tag">💰 {revealed.price}</span> : null}
              {revealed.address ? <span className="food-meta-tag">📍 {revealed.address}</span> : null}
              {revealed.taste ? <span className="food-meta-tag">👅 {revealed.taste}</span> : null}
              {revealed.contributor?.name ? (
                <span className="food-contributor-tag">
                  <span>{revealed.contributor.avatar || '🐱'}</span>
                  <span>由 {revealed.contributor.name} 贡献</span>
                </span>
              ) : null}
            </div>

            {revealedBuilding && props.onLocateBuilding ? (
              <button
                type="button"
                className="food-map-btn"
                onClick={() => {
                  haptic('light')
                  setRevealed(null)
                  props.onLocateBuilding?.(revealedBuilding)
                }}
              >
                <Icon name="pin" /> 在 3D 校园地图查看「{revealedBuilding}」
              </button>
            ) : null}

            {revealed.menu && revealed.menu.length > 0 ? (
              <div className="food-menu-chips">
                {revealed.menu.map((dish, idx) => (
                  <span key={idx} className="food-menu-chip">
                    {dish}
                  </span>
                ))}
              </div>
            ) : null}

            {revealed.recommend ? <p className="food-recommend">{revealed.recommend}</p> : null}

            {revealed.reviews && revealed.reviews.length > 0 ? (
              <div className="food-reviews">
                {revealed.reviews.slice(0, 3).map((rev, idx) => (
                  <div key={idx} className="food-review-item">
                    「{rev}」
                  </div>
                ))}
              </div>
            ) : null}

            <div className="sheet-actions">
              <button
                type="button"
                className="sheet-btn sheet-btn-cancel"
                style={{ flex: 1 }}
                onClick={() => {
                  setRevealed(null)
                  if (mode === 'wheel') {
                    window.setTimeout(() => startSpin(), 120)
                  }
                }}
              >
                🔄 再转一次
              </button>
              <button
                type="button"
                className="sheet-btn sheet-btn-primary"
                style={{ flex: 1 }}
                onClick={() => setRevealed(null)}
              >
                😋 就吃这家
              </button>
            </div>
          </div>
        </Modal>
      ) : null}

      {/* 投稿全校审核 / 添加本地私藏弹窗 */}
      {addOpen ? (
        <Modal title="投稿食堂 / 推荐美食" onClose={() => setAddOpen(false)}>
          <div className="sheet-form">
            <div className="food-mode-switch">
              <button
                type="button"
                className={submitMode === 'ugc' ? 'is-on' : ''}
                onClick={() => setSubmitMode('ugc')}
              >
                投稿全校（审核上架）
              </button>
              <button
                type="button"
                className={submitMode === 'local' ? 'is-on' : ''}
                onClick={() => setSubmitMode('local')}
              >
                仅存本地私藏
              </button>
            </div>

            <section className="sheet-section">
              <div className="sheet-section-head">
                <span className="sheet-section-title">基本信息</span>
                <span className="sheet-section-badge">
                  {submitMode === 'ugc' ? '审核通过全校可见' : '仅保存在本机'}
                </span>
              </div>

              <label className="sheet-field">
                <span>
                  窗口名或店名<em>*</em>
                </span>
                <input
                  type="text"
                  placeholder="例如：嘉园二楼隆江猪脚饭 / 龙翔街蛋炒饭"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  autoFocus
                />
              </label>

              <div className="sheet-grid-2">
                <label className="sheet-field">
                  <span>分类</span>
                  <select
                    value={newCategory}
                    onChange={(e) => {
                      const cat = e.target.value as FoodCategory
                      setNewCategory(cat)
                      if (cat === 'canteen' && !CANTEEN_AREA_OPTIONS.includes(newArea)) {
                        setNewArea('开元 · 嘉园')
                      }
                    }}
                  >
                    {Object.entries(FOOD_CATEGORY_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="sheet-field">
                  <span>{newCategory === 'canteen' ? '所属食堂' : '位置 / 区域'}</span>
                  {newCategory === 'canteen' ? (
                    <select value={newArea} onChange={(e) => setNewArea(e.target.value)}>
                      {CANTEEN_AREA_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      placeholder="龙翔街 / 洛宜路 / 美团"
                      value={newArea}
                      onChange={(e) => setNewArea(e.target.value)}
                    />
                  )}
                </label>
              </div>

              <label className="sheet-field">
                <span>人均 / 价格（选填）</span>
                <input
                  type="text"
                  placeholder="例如：12-15元"
                  value={newPrice}
                  onChange={(e) => setNewPrice(e.target.value)}
                />
              </label>

              <div className="sheet-field">
                <span>辣度</span>
                <div className="sheet-seg-3" role="radiogroup" aria-label="辣度">
                  {(
                    [
                      { value: 'mild' as const, label: '🍃 不辣' },
                      { value: 'optional' as const, label: '🌶️ 微辣可选' },
                      { value: 'spicy' as const, label: '🔥 偏辣' }
                    ]
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`sheet-seg-btn${newSpicy === opt.value ? ' is-on' : ''}`}
                      aria-pressed={newSpicy === opt.value}
                      onClick={() => setNewSpicy(opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            <section className="sheet-section">
              <div className="sheet-section-head">
                <span className="sheet-section-title">菜品与实拍</span>
                <span className="small muted">选填</span>
              </div>

              <label className="sheet-field">
                <span>推荐菜单（用逗号分隔）</span>
                <input
                  type="text"
                  placeholder="例如：猪脚饭, 卤蛋, 免费例汤"
                  value={newMenuText}
                  onChange={(e) => setNewMenuText(e.target.value)}
                />
              </label>

              <label className="sheet-field">
                <span>推荐理由 / 避坑指南</span>
                <textarea
                  rows={2}
                  placeholder="写一句口感、份量或点单技巧"
                  value={newRecommend}
                  onChange={(e) => setNewRecommend(e.target.value)}
                />
              </label>

              <div className="sheet-field">
                <span>实拍图（菜单 / 窗口 / 菜品）</span>
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    void handlePickPhoto(e.target.files?.[0] || null)
                    e.target.value = ''
                  }}
                />
                {newPhotoDataUrl ? (
                  <div className="sheet-upload-preview-box">
                    <img
                      src={newPhotoDataUrl}
                      alt="实拍图预览"
                      className="sheet-upload-thumb"
                      onClick={() => openLightbox([newPhotoDataUrl], 0)}
                    />
                    <div className="sheet-upload-copy">
                      <b>已添加实拍图</b>
                      <small>点击缩略图可放大预览，已自动压缩</small>
                    </div>
                    <div className="sheet-upload-actions">
                      <button
                        type="button"
                        className="food-mini-btn"
                        onClick={() => photoInputRef.current?.click()}
                      >
                        换一张
                      </button>
                      <button
                        type="button"
                        className="food-mini-btn"
                        style={{ color: '#ef4444' }}
                        onClick={() => setNewPhotoDataUrl('')}
                      >
                        移除
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="sheet-upload-card"
                    onClick={() => photoInputRef.current?.click()}
                  >
                    <span className="sheet-upload-icon" aria-hidden="true">
                      <Icon name="upload" />
                    </span>
                    <span className="sheet-upload-copy" style={{ textAlign: 'left' }}>
                      <b>点击选择实拍照片</b>
                      <small>支持从相册选取或拍照，自动压缩上传</small>
                    </span>
                  </button>
                )}
              </div>
            </section>

            {submitMode === 'ugc' ? (
              <section className="sheet-section">
                <div className="sheet-section-head">
                  <span className="sheet-section-title">贡献者署名</span>
                  <span className="small muted">审核通过后展示</span>
                </div>
                <label className="sheet-field">
                  <span>昵称 / ID（留空显示热心同学）</span>
                  <input
                    type="text"
                    placeholder="例如：开元干饭王"
                    value={contributorName}
                    onChange={(e) => setContributorName(e.target.value)}
                  />
                </label>
                <div className="food-avatar-row">
                  {CONTRIBUTOR_AVATARS.map((emo) => (
                    <button
                      key={emo}
                      type="button"
                      className={`food-avatar-btn${contributorAvatar === emo ? ' is-on' : ''}`}
                      onClick={() => setContributorAvatar(emo)}
                    >
                      {emo}
                    </button>
                  ))}
                </div>
              </section>
            ) : null}

            <div className="sheet-actions">
              <button type="button" className="sheet-btn sheet-btn-cancel" onClick={() => setAddOpen(false)}>
                取消
              </button>
              <button
                type="button"
                className="sheet-btn sheet-btn-primary"
                disabled={submitting}
                onClick={() => void handleAddSubmit()}
              >
                {submitting ? '正在提交…' : submitMode === 'ugc' ? '提交审核' : '存入私藏'}
              </button>
            </div>
          </div>
        </Modal>
      ) : null}

      {/* 全屏大图预览灯箱（支持点击放大查看食堂菜单价目表 + 多图切换） */}
      {lightboxPhotos && lightboxPhotos.length > 0 ? (
        <div
          className="food-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label="实拍大图预览"
          onClick={closeLightbox}
        >
          <div className="food-lightbox-bar" onClick={(e) => e.stopPropagation()}>
            <span className="food-lightbox-meta">
              {lightboxPhotos.length > 1
                ? `${lightboxIdx + 1} / ${lightboxPhotos.length} · `
                : ''}
              {lightboxZoom ? '已放大 · 拖动查看细节' : '轻点图片放大查看细节'}
            </span>
            <button
              type="button"
              className="food-lightbox-close"
              aria-label="关闭大图预览"
              onClick={closeLightbox}
            >
              <Icon name="close" />
            </button>
          </div>

          <div
            className={`food-lightbox-stage${lightboxZoom ? ' is-zoomed' : ''}`}
            onClick={(e) => {
              if (e.target === e.currentTarget) closeLightbox()
            }}
          >
            <img
              src={lightboxPhotos[lightboxIdx] || lightboxPhotos[0]}
              alt="美食实拍大图"
              className={`food-lightbox-img${lightboxZoom ? ' is-zoomed' : ''}`}
              onClick={(e) => {
                e.stopPropagation()
                haptic('light')
                setLightboxZoom((z) => !z)
              }}
            />
          </div>

          {lightboxPhotos.length > 1 ? (
            <div className="food-lightbox-nav" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="food-lightbox-arrow"
                aria-label="上一张"
                onClick={() => {
                  haptic('light')
                  setLightboxZoom(false)
                  setLightboxIdx((i) => (i - 1 + lightboxPhotos.length) % lightboxPhotos.length)
                }}
              >
                <Icon name="left" />
              </button>
              <button
                type="button"
                className="food-lightbox-arrow"
                aria-label="下一张"
                onClick={() => {
                  haptic('light')
                  setLightboxZoom(false)
                  setLightboxIdx((i) => (i + 1) % lightboxPhotos.length)
                }}
              >
                <Icon name="arrow" />
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
