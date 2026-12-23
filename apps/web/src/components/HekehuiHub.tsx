import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '../icons'
import { Empty, Modal } from './ui'
import { LiquidSegmented } from './LiquidSegmented'
import { haptic } from '../haptics'
import { data } from '../api'
import { trackAppEvent } from '../lib/dau'
import {
  STUDY_DISCIPLINES,
  fetchDocumentArrayBuffer,
  findEditableSubmissionRecord,
  formatBytes,
  formatResourceAttribution,
  getConfiguredUgcWorkerUrl,
  readCachedHekehuiCatalog,
  readGpaCourses,
  readHekehuiFavorites,
  removeLocalUgcResource,
  reportUgcResource,
  scoreToGpa5,
  shouldAutoSyncHekehui,
  summarizeGpa,
  syncHekehuiCatalog,
  writeGpaCourses,
  writeHekehuiFavorites,
  type AiCategory,
  type AiNewsItem,
  type AnnouncementItem,
  type CampusCatalog,
  type GpaCourseEntry,
  type JobItem,
  type LocalUgcSubmissionRecord,
  type ResourceItem,
  type StudyDiscipline
} from '../lib/hekehui'
import {
  buildExamResourceRecommendations,
  readDismissedExamRecs,
  readManualExamBindings,
  writeDismissedExamRecs,
  writeManualExamBindings
} from '../lib/exam-resource-match'
import { HekehuiUgcModal, type UgcPrefill } from './HekehuiUgcModal'
import { ExamResourcePinSection } from './ExamResourcePinSection'
import type { ChaoxingCourse, ChaoxingExam, Course, Exam } from '../types'

type HubTab = 'resources' | 'ai' | 'gpa' | 'campus'

const AI_CATEGORIES: AiCategory[] = ['全部', '模型动态', '科研效率', '编程工具', '校园实践']
const RESOURCE_PAGE_SIZE = 24

const SAFE_DOCX_TAGS = new Set([
  'P', 'BR', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
  'STRONG', 'B', 'EM', 'I', 'U', 'S', 'DEL', 'SUP', 'SUB',
  'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE', 'CODE', 'HR',
  'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TH', 'TD',
  'SPAN', 'DIV', 'A'
])

/** 使用 DOMParser 白名单过滤 mammoth 转出的 DOCX HTML，彻底杜绝脚本/事件/危险协议注入 */
function sanitizeDocxHtml(raw: string): string {
  if (typeof DOMParser === 'undefined') {
    return raw.replace(/<[^>]+>/g, '')
  }
  const doc = new DOMParser().parseFromString(raw, 'text/html')
  const walk = (node: Node): void => {
    const children = Array.from(node.childNodes)
    for (const child of children) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        const el = child as HTMLElement
        const tag = el.tagName.toUpperCase()
        if (!SAFE_DOCX_TAGS.has(tag)) {
          if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'IFRAME' || tag === 'OBJECT' || tag === 'EMBED' || tag === 'SVG') {
            el.remove()
          } else {
            walk(el)
            while (el.firstChild) node.insertBefore(el.firstChild, el)
            el.remove()
          }
          continue
        }
        for (const attr of Array.from(el.attributes)) {
          const name = attr.name.toLowerCase()
          if (tag === 'A' && name === 'href') {
            const href = attr.value.trim()
            if (/^https?:\/\//i.test(href)) {
              el.setAttribute('rel', 'noopener noreferrer')
              el.setAttribute('target', '_blank')
            } else {
              el.removeAttribute('href')
            }
          } else if ((tag === 'TD' || tag === 'TH') && (name === 'colspan' || name === 'rowspan')) {
            if (!/^\d{1,2}$/.test(attr.value.trim())) el.removeAttribute(attr.name)
          } else {
            el.removeAttribute(attr.name)
          }
        }
        walk(el)
      } else if (child.nodeType === Node.COMMENT_NODE) {
        child.remove()
      }
    }
  }
  walk(doc.body)
  return doc.body.innerHTML
}

function DocumentPreviewModal(props: {
  resource: ResourceItem | null
  isFavorited: boolean
  onToggleFavorite: (id: string) => void
  onClose: () => void
  onToast?: (msg: string) => void
  onQuarantined?: (id: string) => void
  onEditSubmission?: (record: LocalUgcSubmissionRecord) => void
}) {
  const { resource } = props
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [docxHtml, setDocxHtml] = useState('')
  const [pdfPageDataUrl, setPdfPageDataUrl] = useState('')
  const [pdfPage, setPdfPage] = useState(1)
  const [pdfTotalPages, setPdfTotalPages] = useState(0)
  const [previewMode, setPreviewMode] = useState<'doc' | 'images'>('doc')
  const [reportOpen, setReportOpen] = useState(false)
  const [reporting, setReporting] = useState(false)
  const pdfDocRef = useRef<any>(null)

  const galleryImages = useMemo(() => {
    if (!resource) return []
    if (resource.images && resource.images.length > 0) {
      return resource.images.filter((img) => /^https:\/\/files\.luoyangcampus\.cn\/uploads\//i.test(img.url))
    }
    if (resource.fileType === 'image' && /^https:\/\/files\.luoyangcampus\.cn\/uploads\//i.test(resource.r2Url)) {
      return [{ url: resource.r2Url }]
    }
    return []
  }, [resource])

  const editableRecord = useMemo(
    () => (resource ? findEditableSubmissionRecord(resource.id) : null),
    [resource]
  )

  const renderPdfPage = useCallback(async (doc: any, pageNum: number) => {
    const safePage = Math.min(Math.max(1, pageNum), doc.numPages)
    const page = await doc.getPage(safePage)
    const viewport = page.getViewport({ scale: 1.5 })
    const canvas = document.createElement('canvas')
    canvas.width = viewport.width
    canvas.height = viewport.height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('无法初始化预览画布')
    await page.render({ canvasContext: ctx, viewport, canvas }).promise
    return { dataUrl: canvas.toDataURL('image/png'), safePage }
  }, [])

  useEffect(() => {
    setReportOpen(false)
    if (!resource) {
      pdfDocRef.current?.destroy?.().catch(() => {})
      pdfDocRef.current = null
      setDocxHtml('')
      setPdfPageDataUrl('')
      setPdfPage(1)
      setPdfTotalPages(0)
      setErrorMsg('')
      return
    }

    if (resource.fileType === 'image') {
      pdfDocRef.current?.destroy?.().catch(() => {})
      pdfDocRef.current = null
      setPreviewMode('images')
      setDocxHtml('')
      setPdfPageDataUrl('')
      setPdfTotalPages(0)
      setLoading(false)
      setErrorMsg('')
      return
    }

    setPreviewMode('doc')

    if (resource.fileType !== 'pdf' && resource.fileType !== 'docx') {
      setLoading(false)
      setErrorMsg(`${resource.fileType.toUpperCase()} 格式暂不支持应用内直接渲染，请点击下方「应用内打开」或「下载原文件」查看`)
      return
    }

    let cancelled = false
    const controller = new AbortController()
    setLoading(true)
    setErrorMsg('')
    setDocxHtml('')
    setPdfPageDataUrl('')
    setPdfPage(1)
    setPdfTotalPages(0)

    void (async () => {
      try {
        const buffer = await fetchDocumentArrayBuffer(resource.r2Url, controller.signal)
        if (cancelled) return

        if (resource.fileType === 'docx') {
          const mammoth = await import('mammoth')
          const result = await mammoth.convertToHtml({ arrayBuffer: buffer })
          if (!cancelled) {
            setDocxHtml(sanitizeDocxHtml(result.value || '<p>文档内容为空</p>'))
          }
        } else {
          const pdfjs = await import('pdfjs-dist')
          const workerModule = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
          pdfjs.GlobalWorkerOptions.workerSrc = workerModule.default
          const doc = await pdfjs.getDocument({ data: buffer }).promise
          if (cancelled) {
            void (doc as { destroy?: () => Promise<void> }).destroy?.()
            return
          }
          pdfDocRef.current?.destroy?.().catch(() => {})
          pdfDocRef.current = doc
          setPdfTotalPages(doc.numPages)
          const rendered = await renderPdfPage(doc, 1)
          if (!cancelled) {
            setPdfPage(rendered.safePage)
            setPdfPageDataUrl(rendered.dataUrl)
          }
        }
      } catch (err) {
        if (cancelled) return
        if (err instanceof Error && err.name === 'AbortError') return
        setErrorMsg(err instanceof Error ? err.message : '在线预览加载失败，可直接下载查看')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [resource, renderPdfPage])

  const changePdfPage = useCallback(async (delta: number) => {
    const doc = pdfDocRef.current
    if (!doc) return
    const next = Math.min(Math.max(1, pdfPage + delta), doc.numPages)
    if (next === pdfPage) return
    haptic('light')
    setLoading(true)
    try {
      const rendered = await renderPdfPage(doc, next)
      setPdfPage(rendered.safePage)
      setPdfPageDataUrl(rendered.dataUrl)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '页面渲染失败')
    } finally {
      setLoading(false)
    }
  }, [pdfPage, renderPdfPage])

  if (!resource) return null
  const previewAttr = formatResourceAttribution(resource)
  const canReportUgc = resource.sourceType === 'ugc' && Boolean(getConfiguredUgcWorkerUrl())

  const handleReportReason = async (reason: string) => {
    if (reporting) return
    setReporting(true)
    haptic('light')
    try {
      const res = await reportUgcResource(resource.id, reason)
      props.onToast?.(res.message)
      setReportOpen(false)
      if (res.quarantined) {
        props.onQuarantined?.(resource.id)
        props.onClose()
      }
    } catch (err) {
      props.onToast?.(err instanceof Error ? err.message : '举报提交失败')
    } finally {
      setReporting(false)
    }
  }

  return (
    <Modal title={resource.title} onClose={props.onClose}>
      <div className="hk-preview-meta">
        <span className={`hk-type-pill is-${resource.fileType}`}>
          {resource.fileType === 'image' ? '图片' : resource.fileType.toUpperCase()}
        </span>
        <span>{resource.discipline}</span>
        <span>·</span>
        <span>{resource.course}</span>
        <span>·</span>
        <span>{formatBytes(resource.fileSizeBytes)}</span>
        {previewAttr ? <span className={`hk-contrib-pill is-${previewAttr.tone}`}>{previewAttr.label}</span> : null}
      </div>
      {resource.summary ? <p className="hk-preview-summary">{resource.summary}</p> : null}

      {resource.fileType !== 'image' && galleryImages.length > 0 ? (
        <div className="hk-preview-tabs" role="tablist">
          <button
            type="button"
            className={`hk-preview-tab${previewMode === 'doc' ? ' is-active' : ''}`}
            onClick={() => setPreviewMode('doc')}
          >
            文档预览
          </button>
          <button
            type="button"
            className={`hk-preview-tab${previewMode === 'images' ? ' is-active' : ''}`}
            onClick={() => setPreviewMode('images')}
          >
            附图 / 刷题码 ({galleryImages.length})
          </button>
        </div>
      ) : null}

      <div className="hk-preview-box">
        {previewMode === 'images' && galleryImages.length > 0 ? (
          <div className="hk-img-gallery">
            <p className="hk-img-gallery-tip">长按图片或点击保存原图，可在微信中扫码/识别刷题</p>
            {galleryImages.map((img, idx) => (
              <figure key={img.url} className="hk-img-gallery-item">
                <img src={img.url} alt={img.caption || `${resource.title} 图 ${idx + 1}`} loading="lazy" />
                <div className="hk-img-gallery-foot">
                  <span>{img.caption || `图 ${idx + 1} / ${galleryImages.length}`}</span>
                  <button
                    type="button"
                    className="softbtn"
                    onClick={() => {
                      haptic('light')
                      void data.openInApp(img.url, `${resource.title}-图${idx + 1}`, '河科汇').then((ok) => {
                        if (!ok) void data.openExternal(img.url)
                        else props.onToast?.('已在应用内打开图片，可保存到相册/下载目录')
                      })
                    }}
                  >
                    保存原图
                  </button>
                </div>
              </figure>
            ))}
          </div>
        ) : loading ? (
          <div className="hk-preview-state">
            <span className="hk-spinner" aria-hidden="true" />
            <span>正在加载在线预览…</span>
          </div>
        ) : errorMsg ? (
          <div className="hk-preview-state">
            <Icon name="warning" />
            <b>暂无法加载在线预览</b>
            <small>{errorMsg}</small>
          </div>
        ) : resource.fileType === 'docx' && docxHtml ? (
          <article className="hk-docx-view" dangerouslySetInnerHTML={{ __html: docxHtml }} />
        ) : pdfPageDataUrl ? (
          <div className="hk-pdf-view">
            <img src={pdfPageDataUrl} alt={`${resource.title} 第 ${pdfPage} 页`} />
            {pdfTotalPages > 1 ? (
              <div className="hk-pdf-pager">
                <button
                  type="button"
                  className="softbtn"
                  disabled={pdfPage <= 1 || loading}
                  onClick={() => void changePdfPage(-1)}
                >
                  上一页
                </button>
                <span>
                  第 {pdfPage} / {pdfTotalPages} 页
                </span>
                <button
                  type="button"
                  className="softbtn"
                  disabled={pdfPage >= pdfTotalPages || loading}
                  onClick={() => void changePdfPage(1)}
                >
                  下一页
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="hk-preview-actions">
        <button
          type="button"
          className="softbtn"
          onClick={() => {
            haptic('light')
            props.onToggleFavorite(resource.id)
          }}
        >
          <Icon name="heart" /> {props.isFavorited ? '已收藏' : '收藏'}
        </button>
        {editableRecord && props.onEditSubmission ? (
          <button
            type="button"
            className="softbtn"
            onClick={() => {
              haptic('light')
              props.onEditSubmission?.(editableRecord)
            }}
          >
            编辑投稿
          </button>
        ) : null}
        <button
          type="button"
          className="softbtn"
          onClick={() => {
            haptic('light')
            void data.openInApp(resource.r2Url, resource.title, '河科汇').then((ok) => {
              if (!ok) {
                void data.openExternal(resource.r2Url)
              } else {
                props.onToast?.('已在应用内打开，可保存到 Download/科小喵/河科汇')
              }
            })
          }}
        >
          应用内打开
        </button>
        <button
          type="button"
          className="primary"
          onClick={() => {
            haptic('light')
            void data.openExternal(resource.r2Url)
          }}
        >
          <Icon name="external" /> {resource.fileType === 'image' ? '下载原图' : '下载原文件'}
        </button>
      </div>

      {canReportUgc ? (
        <div className="hk-report-bar">
          <button
            type="button"
            className="hk-report-toggle"
            onClick={() => setReportOpen((v) => !v)}
          >
            <Icon name="warning" /> {reportOpen ? '收起举报' : '内容异常？举报该投稿'}
          </button>
          {reportOpen ? (
            <div className="hk-report-reasons">
              {['广告引流', '疑似侵权教材', '文件损坏/打不开', '与课程不符'].map((reason) => (
                <button
                  key={reason}
                  type="button"
                  disabled={reporting}
                  className="hk-report-chip"
                  onClick={() => void handleReportReason(reason)}
                >
                  {reason}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </Modal>
  )
}

export function HekehuiHub(props: {
  onToast?: (msg: string) => void
  exams?: Exam[]
  chaoxingExams?: ChaoxingExam[]
  chaoxingCourses?: ChaoxingCourse[]
  timetableCourses?: Course[]
  onOpenChaoxingCourse?: (course?: ChaoxingCourse, examUrl?: string) => void
}) {
  const { onToast } = props
  const initialCache = useMemo(() => readCachedHekehuiCatalog(), [])
  const [catalog, setCatalog] = useState<CampusCatalog>(initialCache.catalog)
  const [syncing, setSyncing] = useState(false)
  const [syncNote, setSyncNote] = useState<string>(initialCache.hasLocalCache ? '本地缓存' : '内置目录')
  const [hubTab, setHubTab] = useState<HubTab>('resources')

  // 资料库状态
  const [query, setQuery] = useState('')
  const [discipline, setDiscipline] = useState<'全部' | '收藏' | StudyDiscipline>('全部')
  const [visibleCount, setVisibleCount] = useState(RESOURCE_PAGE_SIZE)
  const [favorites, setFavorites] = useState<string[]>(readHekehuiFavorites)
  const [previewItem, setPreviewItem] = useState<ResourceItem | null>(null)
  const [ugcOpen, setUgcOpen] = useState(false)
  const [ugcPrefill, setUgcPrefill] = useState<UgcPrefill | null>(null)
  const [ugcEditTarget, setUgcEditTarget] = useState<LocalUgcSubmissionRecord | null>(null)
  const [dismissedExamRecs, setDismissedExamRecs] = useState<string[]>(readDismissedExamRecs)
  const [manualExamBindings, setManualExamBindings] = useState<Record<string, string[]>>(readManualExamBindings)
  const loadMoreRef = useRef<HTMLDivElement | null>(null)

  // AI 专区状态
  const [aiCategory, setAiCategory] = useState<AiCategory>('全部')
  const [openAiItem, setOpenAiItem] = useState<AiNewsItem | null>(null)

  // 公告/兼职弹窗
  const [openNotice, setOpenNotice] = useState<AnnouncementItem | null>(null)
  const [openJob, setOpenJob] = useState<JobItem | null>(null)

  // GPA 计算器状态
  const [gpaCourses, setGpaCourses] = useState<GpaCourseEntry[]>(readGpaCourses)
  const [newCourseName, setNewCourseName] = useState('')
  const [newCourseCredits, setNewCourseCredits] = useState('3')
  const [newCourseScore, setNewCourseScore] = useState('85')

  const refreshCatalog = useCallback(async (force = false) => {
    setSyncing(true)
    const res = await syncHekehuiCatalog(force)
    setCatalog(res.catalog)
    setSyncing(false)
    if (res.source === 'remote-updated') {
      setSyncNote('已同步最新')
      if (force) onToast?.('河科汇目录已更新')
    } else if (res.source === 'remote-not-modified') {
      setSyncNote('已是最新')
      if (force) onToast?.('河科汇目录已是最新')
    } else {
      setSyncNote('离线缓存')
      if (force) onToast?.('网络暂不可用，当前显示离线缓存')
    }
  }, [onToast])

  useEffect(() => {
    if (shouldAutoSyncHekehui()) {
      void refreshCatalog(false)
    }
  }, [refreshCatalog])

  useEffect(() => {
    setVisibleCount(RESOURCE_PAGE_SIZE)
  }, [query, discipline, catalog])

  const favSet = useMemo(() => new Set(favorites), [favorites])
  const toggleFavorite = useCallback((id: string) => {
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
      return writeHekehuiFavorites(next)
    })
  }, [])

  const disciplineCounts = useMemo(() => {
    const map = new Map<string, number>()
    for (const r of catalog.resources) {
      map.set(r.discipline, (map.get(r.discipline) || 0) + 1)
    }
    return map
  }, [catalog.resources])

  const openUgcModal = useCallback((prefill?: UgcPrefill) => {
    haptic('light')
    setUgcEditTarget(null)
    setUgcPrefill(prefill ?? null)
    setUgcOpen(true)
  }, [])

  const handleDismissExamGroup = useCallback((key: string) => {
    setDismissedExamRecs((prev) => writeDismissedExamRecs([...prev, key]))
    onToast?.('已隐藏该课程考前推荐，可随时点击「恢复隐藏」')
  }, [onToast])

  const handleRestoreDismissed = useCallback(() => {
    setDismissedExamRecs(writeDismissedExamRecs([]))
    onToast?.('已恢复全部考前推荐')
  }, [onToast])

  const handleUpdateManualBinding = useCallback((key: string, resourceIds: string[]) => {
    setManualExamBindings((prev) => {
      const next = { ...prev }
      if (resourceIds.length === 0) {
        delete next[key]
      } else {
        next[key] = resourceIds
      }
      return writeManualExamBindings(next)
    })
    onToast?.(resourceIds.length ? '已绑定所选资料至该考前课程' : '已恢复自动匹配')
  }, [onToast])

  const examRecommendations = useMemo(
    () =>
      buildExamResourceRecommendations({
        exams: props.exams || [],
        chaoxingExams: props.chaoxingExams || [],
        chaoxingCourses: props.chaoxingCourses || [],
        timetableCourses: props.timetableCourses || [],
        resources: catalog.resources,
        dismissedKeys: dismissedExamRecs,
        manualBindings: manualExamBindings
      }),
    [
      props.exams,
      props.chaoxingExams,
      props.chaoxingCourses,
      props.timetableCourses,
      catalog.resources,
      dismissedExamRecs,
      manualExamBindings
    ]
  )

  const filteredResources = useMemo(() => {
    const term = query.trim().toLowerCase()
    return catalog.resources.filter((item) => {
      if (discipline === '收藏' && !favSet.has(item.id)) return false
      if (discipline !== '全部' && discipline !== '收藏' && item.discipline !== discipline) return false
      if (!term) return true
      return (
        item.title.toLowerCase().includes(term) ||
        item.course.toLowerCase().includes(term) ||
        item.discipline.toLowerCase().includes(term) ||
        item.summary.toLowerCase().includes(term) ||
        Boolean(item.courseCode && item.courseCode.toLowerCase().includes(term)) ||
        Boolean(item.contributor && item.contributor.toLowerCase().includes(term)) ||
        Boolean(item.aliases?.some((a) => a.toLowerCase().includes(term)))
      )
    })
  }, [catalog.resources, discipline, favSet, query])

  const visibleResources = useMemo(
    () => filteredResources.slice(0, visibleCount),
    [filteredResources, visibleCount]
  )
  const hasMoreResources = visibleCount < filteredResources.length

  useEffect(() => {
    if (hubTab !== 'resources' || !hasMoreResources) return
    const node = loadMoreRef.current
    if (!node || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleCount((prev) => Math.min(prev + RESOURCE_PAGE_SIZE, filteredResources.length))
        }
      },
      { rootMargin: '280px 0px' }
    )
    io.observe(node)
    return () => io.disconnect()
  }, [hubTab, hasMoreResources, filteredResources.length])

  const filteredAi = useMemo(() => {
    if (aiCategory === '全部') return catalog.aiNews
    return catalog.aiNews.filter((item) => item.category === aiCategory)
  }, [catalog.aiNews, aiCategory])

  const hasCampusExtras = catalog.announcements.length > 0 || catalog.jobs.length > 0
  const gpaSummary = useMemo(() => summarizeGpa(gpaCourses), [gpaCourses])

  const handleAddGpaCourse = () => {
    const name = newCourseName.trim() || `课程 ${gpaCourses.length + 1}`
    const credits = Number(newCourseCredits)
    const score = Number(newCourseScore)
    if (!Number.isFinite(credits) || credits <= 0 || credits > 20) {
      props.onToast?.('请输入有效学分（0.5 ~ 20）')
      return
    }
    if (!Number.isFinite(score) || score < 0 || score > 100) {
      props.onToast?.('请输入有效百分制成绩（0 ~ 100）')
      return
    }
    haptic('light')
    const next = [
      { id: `gpa-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, name, credits, score },
      ...gpaCourses
    ]
    setGpaCourses(next)
    writeGpaCourses(next)
    setNewCourseName('')
  }

  const handleRemoveGpaCourse = (id: string) => {
    haptic('light')
    const next = gpaCourses.filter((c) => c.id !== id)
    setGpaCourses(next)
    writeGpaCourses(next)
  }

  const hubOptions: { value: HubTab; label: string }[] = [
    { value: 'resources', label: `资料 (${catalog.resources.length})` },
    { value: 'ai', label: `AI (${catalog.aiNews.length})` },
    { value: 'gpa', label: 'GPA' },
    ...(hasCampusExtras ? [{ value: 'campus' as const, label: '资讯' }] : [])
  ]

  return (
    <div className="hk-hub">
      <div className="hk-toolbar">
        <LiquidSegmented
          ariaLabel="河科汇内容分类"
          size="sm"
          options={hubOptions}
          value={hubTab}
          onChange={(v) => {
            setHubTab(v)
            if (v === 'ai') trackAppEvent('hk_ai')
            else if (v === 'gpa') trackAppEvent('hk_gpa')
          }}
        />
        <button
          type="button"
          className={`iconbtn hk-sync-btn${syncing ? ' spin' : ''}`}
          aria-label="刷新河科汇目录"
          disabled={syncing}
          onClick={() => {
            haptic('light')
            void refreshCatalog(true)
          }}
        >
          <Icon name="refresh" />
        </button>
      </div>

      <div className="hk-status-row">
        <span>河科汇 · 原生资料与工具</span>
        <span>
          {syncNote} · 更新于 {catalog.updatedAt.slice(0, 10)}
        </span>
      </div>

      {hubTab === 'resources' ? (
        <div className="hk-section">
          <div className="hk-res-search-bar">
            <div className="hk-search-wrap">
              <Icon name="search" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索课程名、别名、代码或真题…"
                aria-label="搜索学习资料"
              />
              {query ? (
                <button
                  type="button"
                  className="hk-search-clear"
                  aria-label="清空搜索"
                  onClick={() => setQuery('')}
                >
                  <Icon name="close" />
                </button>
              ) : null}
            </div>
            <button
              type="button"
              className="hk-ugc-trigger"
              onClick={() => openUgcModal({ kind: 'submit' })}
            >
              <Icon name="upload" />
              <span>投稿</span>
            </button>
          </div>

          {!query.trim() && discipline === '全部' ? (
            <ExamResourcePinSection
              groups={examRecommendations}
              allResources={catalog.resources}
              dismissedCount={dismissedExamRecs.length}
              favSet={favSet}
              onPreviewResource={(item) => {
                trackAppEvent('hk_preview')
                setPreviewItem(item)
              }}
              onToggleFavorite={toggleFavorite}
              onDismissGroup={handleDismissExamGroup}
              onRestoreDismissed={handleRestoreDismissed}
              onUpdateManualBinding={handleUpdateManualBinding}
              onOpenRequestUgc={(courseName, courseCode) =>
                openUgcModal({ kind: 'request', course: courseName, courseCode })
              }
              onOpenChaoxingCourse={props.onOpenChaoxingCourse}
            />
          ) : null}

          <div className="hk-chip-row" role="tablist" aria-label="学科筛选">
            <button
              type="button"
              className={`hk-chip${discipline === '全部' ? ' is-active' : ''}`}
              onClick={() => {
                haptic('light')
                setDiscipline('全部')
              }}
            >
              全部 ({catalog.resources.length})
            </button>
            <button
              type="button"
              className={`hk-chip${discipline === '收藏' ? ' is-active' : ''}`}
              onClick={() => {
                haptic('light')
                setDiscipline('收藏')
              }}
            >
              收藏 ({favorites.length})
            </button>
            {STUDY_DISCIPLINES.map((d) => {
              const cnt = disciplineCounts.get(d) || 0
              return (
                <button
                  key={d}
                  type="button"
                  className={`hk-chip${discipline === d ? ' is-active' : ''}${cnt === 0 ? ' is-empty' : ''}`}
                  onClick={() => {
                    haptic('light')
                    setDiscipline(d)
                  }}
                >
                  {d}
                  {cnt > 0 ? ` (${cnt})` : ''}
                </button>
              )
            })}
          </div>

          {filteredResources.length === 0 ? (
            <Empty
              title={discipline === '收藏' ? '暂无收藏资料' : '当前条件下暂无学习资料'}
              sub="可切换学科、清空关键词，或直接发起缺课求资料 / 贡献笔记。"
              icon="book"
            >
              {discipline !== '收藏' ? (
                <button
                  type="button"
                  className="softbtn"
                  onClick={() => openUgcModal({ kind: 'request', course: query.trim() || undefined })}
                >
                  <Icon name="upload" /> 去求资料 / 贡献资料
                </button>
              ) : null}
            </Empty>
          ) : (
            <div className="hk-card-list">
              {visibleResources.map((item) => {
                const fav = favSet.has(item.id)
                const attr = formatResourceAttribution(item)
                return (
                  <article key={item.id} className="card hk-res-card">
                    <div className="hk-res-top">
                      <div className="hk-res-badges">
                        <span className={`hk-type-pill is-${item.fileType}`}>
                          {item.fileType === 'image' ? '图片' : item.fileType.toUpperCase()}
                        </span>
                        <span className="hk-tag-pill">{item.discipline}</span>
                        <span className="hk-tag-pill">{item.materialType}</span>
                        {item.fileType !== 'image' && item.images && item.images.length > 0 ? (
                          <span className="hk-img-attach-pill">含 {item.images.length} 张图</span>
                        ) : null}
                        {item.examRelevant ? <span className="hk-exam-tag-pill">考前高频</span> : null}
                        {attr ? <span className={`hk-contrib-pill is-${attr.tone}`}>{attr.label}</span> : null}
                      </div>
                      <button
                        type="button"
                        className={`hk-fav-btn${fav ? ' is-fav' : ''}`}
                        aria-label={fav ? '取消收藏' : '收藏资料'}
                        onClick={() => {
                          haptic('light')
                          toggleFavorite(item.id)
                        }}
                      >
                        <Icon name="heart" />
                      </button>
                    </div>
                    <button
                      type="button"
                      className="hk-res-body"
                      onClick={() => {
                        haptic('light')
                        trackAppEvent('hk_preview')
                        setPreviewItem(item)
                      }}
                    >
                      <h3>{item.title}</h3>
                      <p>{item.summary}</p>
                      <div className="hk-res-foot">
                        <span>
                          {item.course} · {item.year}
                        </span>
                        <span>{formatBytes(item.fileSizeBytes)} · 点击预览 ›</span>
                      </div>
                    </button>
                  </article>
                )
              })}
              {hasMoreResources ? (
                <div ref={loadMoreRef} className="hk-load-more">
                  <button
                    type="button"
                    className="softbtn"
                    onClick={() =>
                      setVisibleCount((prev) => Math.min(prev + RESOURCE_PAGE_SIZE, filteredResources.length))
                    }
                  >
                    已显示 {visibleResources.length} / {filteredResources.length} 份 · 加载更多
                  </button>
                </div>
              ) : null}
            </div>
          )}
        </div>
      ) : null}

      {hubTab === 'ai' ? (
        <div className="hk-section">
          <div className="hk-chip-row" role="tablist" aria-label="AI 专区分类">
            {AI_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`hk-chip${aiCategory === cat ? ' is-active' : ''}`}
                onClick={() => {
                  haptic('light')
                  setAiCategory(cat)
                }}
              >
                {cat}
              </button>
            ))}
          </div>

          {filteredAi.length === 0 ? (
            <Empty title="当前分类暂无文章" sub="稍后刷新同步最新 AI 学习与科研动态。" icon="sparkles" />
          ) : (
            <div className="hk-card-list">
              {filteredAi.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="card hk-ai-card"
                  onClick={() => {
                    haptic('light')
                    setOpenAiItem(item)
                  }}
                >
                  <div className="hk-res-badges">
                    <span className="hk-type-pill is-ai">{item.category}</span>
                    <span className="hk-tag-pill">{item.publishedAt}</span>
                  </div>
                  <h3>{item.title}</h3>
                  <p>{item.summary}</p>
                  <div className="hk-res-foot">
                    <span>{item.sourceName}</span>
                    <span>阅读全文 ›</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {hubTab === 'gpa' ? (
        <div className="hk-section">
          <div className="hk-gpa-summary">
            <div className="card hk-gpa-stat">
              <small>河科大 5.0 绩点</small>
              <strong>{gpaSummary.gpa5.toFixed(3)}</strong>
            </div>
            <div className="card hk-gpa-stat">
              <small>标准 4.0 绩点</small>
              <strong>{gpaSummary.gpa4.toFixed(3)}</strong>
            </div>
            <div className="card hk-gpa-stat">
              <small>加权均分 / 学分</small>
              <strong>
                {gpaSummary.avgScore.toFixed(1)}
                <em> / {gpaSummary.totalCredits.toFixed(1)}</em>
              </strong>
            </div>
          </div>

          <div className="card hk-gpa-form">
            <input
              type="text"
              value={newCourseName}
              onChange={(e) => setNewCourseName(e.target.value)}
              placeholder="课程名称（如 线性代数）"
              aria-label="课程名称"
            />
            <div className="hk-gpa-row">
              <label>
                <span>学分</span>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="20"
                  value={newCourseCredits}
                  onChange={(e) => setNewCourseCredits(e.target.value)}
                />
              </label>
              <label>
                <span>成绩</span>
                <input
                  type="number"
                  step="1"
                  min="0"
                  max="100"
                  value={newCourseScore}
                  onChange={(e) => setNewCourseScore(e.target.value)}
                />
              </label>
              <button type="button" className="primary hk-gpa-add" onClick={handleAddGpaCourse}>
                添加
              </button>
            </div>
          </div>

          {gpaCourses.length === 0 ? (
            <Empty title="还没有课程记录" sub="在上方输入课程学分与百分制成绩即可实时试算绩点。" icon="cap" />
          ) : (
            <div className="hk-card-list">
              {gpaCourses.map((c) => (
                <div key={c.id} className="card hk-gpa-item">
                  <div className="hk-gpa-item-main">
                    <b>{c.name}</b>
                    <small>
                      {c.credits} 学分 · {c.score} 分 · 5.0 绩点 {scoreToGpa5(c.score).toFixed(2)}
                    </small>
                  </div>
                  <button
                    type="button"
                    className="iconbtn"
                    aria-label={`删除 ${c.name}`}
                    onClick={() => handleRemoveGpaCourse(c.id)}
                  >
                    <Icon name="close" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {hubTab === 'campus' && hasCampusExtras ? (
        <div className="hk-section">
          {catalog.announcements.map((a) => (
            <button key={a.id} type="button" className="card hk-ai-card" onClick={() => setOpenNotice(a)}>
              <div className="hk-res-badges">
                <span className="hk-type-pill is-pdf">{a.category}</span>
                <span className="hk-tag-pill">{a.department}</span>
              </div>
              <h3>{a.title}</h3>
              <p>{a.summary}</p>
            </button>
          ))}
          {catalog.jobs.map((j) => (
            <button key={j.id} type="button" className="card hk-ai-card" onClick={() => setOpenJob(j)}>
              <div className="hk-res-badges">
                <span className="hk-type-pill is-docx">{j.salaryText}</span>
                <span className="hk-tag-pill">{j.company}</span>
              </div>
              <h3>{j.title}</h3>
              <p>{j.summary}</p>
            </button>
          ))}
        </div>
      ) : null}

      <DocumentPreviewModal
        resource={previewItem}
        isFavorited={previewItem ? favSet.has(previewItem.id) : false}
        onToggleFavorite={toggleFavorite}
        onClose={() => setPreviewItem(null)}
        onToast={props.onToast}
        onQuarantined={(id) => {
          const updated = removeLocalUgcResource(id)
          setCatalog(updated)
        }}
        onEditSubmission={(record) => {
          setPreviewItem(null)
          setUgcPrefill(null)
          setUgcEditTarget(record)
          setUgcOpen(true)
        }}
      />

      <HekehuiUgcModal
        open={ugcOpen}
        prefill={ugcPrefill}
        editTarget={ugcEditTarget}
        resources={catalog.resources}
        onClose={() => {
          setUgcOpen(false)
          setUgcEditTarget(null)
        }}
        onToast={props.onToast}
        onPublished={(resource) => {
          setCatalog((prev) => ({
            ...prev,
            updatedAt: new Date().toISOString(),
            resources: [resource, ...prev.resources.filter((r) => r.id !== resource.id)]
          }))
        }}
        onUpdated={(resource) => {
          setCatalog((prev) => ({
            ...prev,
            updatedAt: new Date().toISOString(),
            resources: prev.resources.map((r) => (r.id === resource.id ? resource : r))
          }))
        }}
      />

      {openAiItem ? (
        <Modal title={openAiItem.title} onClose={() => setOpenAiItem(null)}>
          <div className="hk-preview-meta">
            <span className="hk-type-pill is-ai">{openAiItem.category}</span>
            <span>{openAiItem.sourceName}</span>
            <span>·</span>
            <span>{openAiItem.publishedAt}</span>
          </div>
          {openAiItem.keyPoints.length > 0 ? (
            <ul className="hk-keypoints">
              {openAiItem.keyPoints.map((pt, idx) => (
                <li key={idx}>{pt}</li>
              ))}
            </ul>
          ) : null}
          <div className="hk-article-body">
            {openAiItem.content.split(/\n+/).map((para, idx) => (
              <p key={idx}>{para}</p>
            ))}
          </div>
          {openAiItem.sourceUrl ? (
            <div className="hk-preview-actions">
              <button
                type="button"
                className="primary"
                onClick={() => void data.openExternal(openAiItem.sourceUrl)}
              >
                <Icon name="external" /> 查看参考来源
              </button>
            </div>
          ) : null}
        </Modal>
      ) : null}

      {openNotice ? (
        <Modal title={openNotice.title} onClose={() => setOpenNotice(null)}>
          <div className="hk-preview-meta">
            <span className="hk-type-pill is-pdf">{openNotice.category}</span>
            <span>{openNotice.department}</span>
            <span>·</span>
            <span>{openNotice.publishedAt}</span>
          </div>
          <div className="hk-article-body">
            {openNotice.content.split(/\n+/).map((p, idx) => (
              <p key={idx}>{p}</p>
            ))}
          </div>
          {openNotice.sourceUrl ? (
            <div className="hk-preview-actions">
              <button type="button" className="primary" onClick={() => void data.openExternal(openNotice.sourceUrl!)}>
                <Icon name="external" /> 打开原文链接
              </button>
            </div>
          ) : null}
        </Modal>
      ) : null}

      {openJob ? (
        <Modal title={openJob.title} onClose={() => setOpenJob(null)}>
          <div className="hk-preview-meta">
            <span className="hk-type-pill is-docx">{openJob.salaryText}</span>
            <span>{openJob.company}</span>
            <span>·</span>
            <span>{openJob.location}</span>
          </div>
          <div className="hk-article-body">
            <p>{openJob.summary}</p>
            {openJob.requirements ? <p>要求：{openJob.requirements}</p> : null}
            {openJob.workTime ? <p>时间：{openJob.workTime}</p> : null}
            {openJob.contact ? <p>联系：{openJob.contact}</p> : null}
          </div>
        </Modal>
      ) : null}
    </div>
  )
}
