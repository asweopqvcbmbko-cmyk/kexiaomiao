import { useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '../icons'
import { Modal } from './ui'
import { haptic } from '../haptics'
import { data } from '../api'
import { trackAppEvent } from '../lib/dau'
import {
  RESOURCE_MATERIAL_TYPES,
  STUDY_DISCIPLINES,
  UGC_ALLOWED_EXTENSIONS,
  UGC_ALLOWED_IMAGE_EXTENSIONS,
  UGC_MAX_BATCH_FILES,
  UGC_MAX_FILE_BYTES,
  UGC_MAX_IMAGE_BYTES,
  UGC_MAX_IMAGES,
  aggregateContributors,
  appendUgcSubmission,
  buildUgcGithubIssueUrl,
  editUgcViaWorker,
  formatBytes,
  formatUgcReviewText,
  getConfiguredUgcWorkerUrl,
  isValidShareLink,
  readSavedContributor,
  readSavedTrustCode,
  readUgcSubmissions,
  submitUgcViaWorker,
  updateUgcSubmissionRecord,
  upsertLocalUgcResource,
  validateUgcFile,
  validateUgcImageFile,
  writeSavedContributor,
  writeSavedTrustCode,
  type LocalUgcSubmissionRecord,
  type ResourceImageItem,
  type ResourceItem,
  type StudyDiscipline,
  type UgcSubmissionPayload
} from '../lib/hekehui'

export interface UgcPrefill {
  kind?: 'submit' | 'request'
  course?: string
  courseCode?: string
  discipline?: StudyDiscipline
}

interface QueuedDocFile {
  id: string
  file: File
  title: string
}

interface QueuedImageFile {
  id: string
  file: File
  previewUrl: string
}

function stripExtension(name: string): string {
  return name.replace(/\.[^.]+$/, '').trim()
}

function guessDiscipline(courseName: string): StudyDiscipline {
  const s = courseName.toLowerCase()
  if (/高数|微积分|线代|线性代数|概率|数理统计|大学物理|大物|物理|化学|数学/.test(s)) return '高等数学与理化'
  if (/c语言|python|java|数据结构|计算机|操作系统|网络|数据库|软件|算法|程序设计|编译/.test(s)) return '计算机与软件'
  if (/机械|工程制图|画法几何|理论力学|材料力学|车辆|汽车|制造|公差|热力学/.test(s)) return '机械与车辆'
  if (/电路|模电|数电|电子|电气|信号|自动控制|单片机|通信|电磁/.test(s)) return '电子与电气'
  if (/英语|四级|六级|cet|日语|外语|口语/.test(s)) return '外语与四六级'
  if (/马原|毛概|习概|近代史|思修|马克思主义|思想道德|形势与政策|人文|历史/.test(s)) return '思政与人文通识'
  if (/经济|管理|会计|金融|财务|法学|法律|营销|统计/.test(s)) return '经管与法学'
  if (/医学|解剖|生理|药理|临床|农学|园艺|生物|食品|林学/.test(s)) return '医学与农林'
  if (/考研|竞赛|数模|数学建模|蓝桥|电子设计/.test(s)) return '考研与学科竞赛'
  return '高等数学与理化'
}

function defaultTermYear(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = now.getMonth() + 1
  if (m >= 8) return `${y}-${y + 1}-1`
  return `${y - 1}-${y}-2`
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // fallback below
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch {
    return false
  }
}

export function HekehuiUgcModal(props: {
  open: boolean
  prefill?: UgcPrefill | null
  editTarget?: LocalUgcSubmissionRecord | null
  resources: ResourceItem[]
  onClose: () => void
  onToast?: (msg: string) => void
  onPublished?: (resource: ResourceItem) => void
  onUpdated?: (resource: ResourceItem) => void
}) {
  if (!props.open) return null
  return (
    <HekehuiUgcModalInner
      prefill={props.prefill}
      editTarget={props.editTarget}
      resources={props.resources}
      onClose={props.onClose}
      onToast={props.onToast}
      onPublished={props.onPublished}
      onUpdated={props.onUpdated}
    />
  )
}

function HekehuiUgcModalInner(props: {
  prefill?: UgcPrefill | null
  editTarget?: LocalUgcSubmissionRecord | null
  resources: ResourceItem[]
  onClose: () => void
  onToast?: (msg: string) => void
  onPublished?: (resource: ResourceItem) => void
  onUpdated?: (resource: ResourceItem) => void
}) {
  const pf = props.prefill
  const initCourse = pf?.course || ''
  const workerUrl = useMemo(() => getConfiguredUgcWorkerUrl(), [])

  const [editingRecord, setEditingRecord] = useState<LocalUgcSubmissionRecord | null>(null)
  const [kind, setKind] = useState<'submit' | 'request'>(() => pf?.kind || 'submit')
  const [course, setCourse] = useState(() => initCourse)
  const [courseCode, setCourseCode] = useState(() => pf?.courseCode || '')
  const [discipline, setDiscipline] = useState<StudyDiscipline>(() =>
    pf?.discipline || (initCourse ? guessDiscipline(initCourse) : '高等数学与理化')
  )
  const [termYear, setTermYear] = useState(defaultTermYear)
  const [materialType, setMaterialType] = useState<string>('期末复习')
  const [title, setTitle] = useState(() =>
    initCourse ? `${initCourse} ${pf?.kind === 'request' ? '期末复习资料求助' : '期末复习重点整理'}` : ''
  )
  const [resourceLink, setResourceLink] = useState('')
  const [extractCode, setExtractCode] = useState('')
  const [aliasesInput, setAliasesInput] = useState('')
  const [contributor, setContributor] = useState(readSavedContributor)
  const [trustCode, setTrustCode] = useState(readSavedTrustCode)
  const [summary, setSummary] = useState('')
  const [docQueue, setDocQueue] = useState<QueuedDocFile[]>([])
  const [newImages, setNewImages] = useState<QueuedImageFile[]>([])
  const [existingImages, setExistingImages] = useState<ResourceImageItem[]>([])
  const [removedImageUrls, setRemovedImageUrls] = useState<string[]>([])
  const [agreed, setAgreed] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [progressText, setProgressText] = useState('')
  const [errorMsg, setErrorMsg] = useState('')
  const [showMetaPanel, setShowMetaPanel] = useState<'none' | 'contributors' | 'history'>('none')
  const [history, setHistory] = useState<LocalUgcSubmissionRecord[]>(readUgcSubmissions)

  const newImagesRef = useRef<QueuedImageFile[]>(newImages)
  newImagesRef.current = newImages
  useEffect(() => {
    return () => {
      for (const img of newImagesRef.current) {
        URL.revokeObjectURL(img.previewUrl)
      }
    }
  }, [])

  const contributors = useMemo(() => aggregateContributors(props.resources), [props.resources])

  const enterEditMode = (rec: LocalUgcSubmissionRecord) => {
    if (!rec.editToken) {
      props.onToast?.('该条为旧版上架记录，暂未签发自助编辑凭证；可联系管理员代补署名，后续新投稿均支持随时编辑')
      return
    }
    const live = props.resources.find((r) => r.id === rec.id)
    for (const img of newImagesRef.current) URL.revokeObjectURL(img.previewUrl)
    setNewImages([])
    setDocQueue([])
    setEditingRecord(rec)
    setKind('submit')
    setCourse(live?.course || rec.course || '')
    setCourseCode(live?.courseCode ?? rec.courseCode ?? '')
    setDiscipline((live?.discipline || rec.discipline || '高等数学与理化') as StudyDiscipline)
    setTermYear(live?.year || rec.termYear || defaultTermYear())
    setMaterialType(live?.materialType || rec.materialType || '期末复习')
    setTitle(live?.title || rec.title || '')
    const liveContributor = live?.contributor || rec.contributor || ''
    setContributor(liveContributor === '热心同学' ? readSavedContributor() : liveContributor)
    const liveAliases = live?.aliases || rec.aliases || []
    setAliasesInput(liveAliases.join(', '))
    setSummary(live?.summary ?? rec.summary ?? '')
    setExistingImages(live?.images ? [...live.images] : rec.images ? [...rec.images] : [])
    setRemovedImageUrls([])
    setErrorMsg('')
    setShowMetaPanel('none')
  }

  const exitEditMode = () => {
    for (const img of newImagesRef.current) URL.revokeObjectURL(img.previewUrl)
    setNewImages([])
    setExistingImages([])
    setRemovedImageUrls([])
    setEditingRecord(null)
    setErrorMsg('')
  }

  useEffect(() => {
    if (props.editTarget) {
      enterEditMode(props.editTarget)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.editTarget?.id])

  const addImageFiles = (files: FileList | File[]) => {
    const arr = Array.from(files)
    if (!arr.length) return
    const errors: string[] = []
    const added: QueuedImageFile[] = []
    let remainingSlots = UGC_MAX_IMAGES - existingImages.length - newImages.length
    for (const f of arr) {
      const check = validateUgcImageFile(f)
      if (!check.ok) {
        errors.push(`${f.name}：${check.reason}`)
        continue
      }
      if (remainingSlots <= 0) {
        errors.push(`最多上传 ${UGC_MAX_IMAGES} 张图片`)
        break
      }
      remainingSlots -= 1
      added.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        file: f,
        previewUrl: URL.createObjectURL(f)
      })
    }
    if (added.length) {
      setNewImages((prev) => [...prev, ...added])
    }
    setErrorMsg(errors.join('；'))
  }

  const addDocFiles = (files: FileList | null) => {
    if (!files || !files.length) return
    const arr = Array.from(files)
    const errors: string[] = []
    const addedDocs: QueuedDocFile[] = []
    const routedImages: File[] = []
    let remainingDocs = UGC_MAX_BATCH_FILES - docQueue.length

    for (const f of arr) {
      const ext = (f.name.split('.').pop() || '').toLowerCase()
      if ((UGC_ALLOWED_IMAGE_EXTENSIONS as readonly string[]).includes(ext)) {
        routedImages.push(f)
        continue
      }
      const check = validateUgcFile(f)
      if (!check.ok) {
        errors.push(`${f.name}：${check.reason}`)
        continue
      }
      if (remainingDocs <= 0) {
        errors.push(`单次最多选择 ${UGC_MAX_BATCH_FILES} 个文档`)
        break
      }
      remainingDocs -= 1
      addedDocs.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        file: f,
        title: stripExtension(f.name)
      })
    }

    if (addedDocs.length) {
      setDocQueue((prev) => [...prev, ...addedDocs])
    }
    if (routedImages.length) {
      addImageFiles(routedImages)
    }
    if (errors.length) {
      setErrorMsg(errors.join('；'))
    } else if (addedDocs.length || routedImages.length) {
      setErrorMsg('')
    }
  }

  const removeDocFile = (id: string) => {
    setDocQueue((prev) => prev.filter((item) => item.id !== id))
  }

  const updateDocTitle = (id: string, nextTitle: string) => {
    setDocQueue((prev) => prev.map((item) => (item.id === id ? { ...item, title: nextTitle } : item)))
  }

  const removeNewImage = (id: string) => {
    setNewImages((prev) => {
      const target = prev.find((i) => i.id === id)
      if (target) URL.revokeObjectURL(target.previewUrl)
      return prev.filter((i) => i.id !== id)
    })
  }

  const removeExistingImage = (url: string) => {
    setExistingImages((prev) => prev.filter((img) => img.url !== url))
    setRemovedImageUrls((prev) => (prev.includes(url) ? prev : [...prev, url]))
  }

  const parseAliases = () =>
    aliasesInput
      .split(/[|,，、]/)
      .map((s) => s.trim())
      .filter(Boolean)

  const buildValidatedPayload = (): UgcSubmissionPayload | null => {
    const cleanCourse = course.trim()
    const cleanTerm = termYear.trim() || defaultTermYear()
    const cleanTitle = title.trim() || (docQueue.length === 1 ? docQueue[0].title : '') || `${cleanCourse} ${materialType}`
    const cleanLink = resourceLink.trim()

    if (!cleanCourse) {
      setErrorMsg('请填写课程名称（例如：社会医学、高等数学A(一)）')
      return null
    }
    if (!agreed) {
      setErrorMsg('请先确认版权与禁传合规声明')
      return null
    }
    if (kind === 'submit') {
      if (docQueue.length === 0 && newImages.length === 0) {
        if (!cleanLink) {
          setErrorMsg('请至少选择本地文档、上传刷题码/笔记图片，或填写网盘分享链接')
          return null
        }
        if (!isValidShareLink(cleanLink)) {
          setErrorMsg('分享链接格式无效，请粘贴完整的 http:// 或 https:// 链接')
          return null
        }
      }
    }

    setErrorMsg('')
    const aliases = parseAliases()

    return {
      kind,
      course: cleanCourse,
      courseCode: courseCode.trim() || undefined,
      discipline,
      termYear: cleanTerm,
      materialType,
      title: cleanTitle,
      resourceLink: cleanLink || undefined,
      extractCode: extractCode.trim() || undefined,
      aliases: aliases.length ? aliases : undefined,
      summary: summary.trim() || undefined,
      contributor: contributor.trim() || undefined,
      trustCode: trustCode.trim() || undefined
    }
  }

  const recordSubmission = (
    payload: UgcSubmissionPayload,
    channel: LocalUgcSubmissionRecord['channel'],
    opts?: {
      id?: string
      editToken?: string
      images?: ResourceImageItem[]
      status?: 'pending' | 'published'
      reviewMode?: LocalUgcSubmissionRecord['reviewMode']
    }
  ) => {
    const safePayload = { ...payload }
    delete safePayload.trustCode
    delete safePayload.sampleText
    delete safePayload.existingImages
    const next = appendUgcSubmission({
      ...safePayload,
      id: opts?.id || `ugc-${Date.now().toString(36)}`,
      editToken: opts?.editToken,
      images: opts?.images,
      channel,
      status: opts?.status || 'pending',
      reviewMode: opts?.reviewMode,
      submittedAt: new Date().toISOString()
    })
    setHistory(next)
  }

  const handleSaveEdit = async () => {
    if (submitting || !editingRecord?.editToken) return
    const cleanCourse = course.trim()
    if (!cleanCourse) {
      setErrorMsg('请填写课程名称')
      return
    }
    setErrorMsg('')
    setSubmitting(true)
    setProgressText(newImages.length ? `正在上传 ${newImages.length} 张新增图片并保存…` : '正在保存修改…')
    haptic('light')
    writeSavedContributor(contributor)
    try {
      const updated = await editUgcViaWorker(
        {
          resourceId: editingRecord.id,
          editToken: editingRecord.editToken,
          trustCode: trustCode.trim() || undefined,
          course: cleanCourse,
          courseCode: courseCode.trim(),
          discipline,
          termYear: termYear.trim() || defaultTermYear(),
          materialType,
          title: title.trim() || editingRecord.title,
          summary: summary.trim(),
          contributor: contributor.trim(),
          aliases: parseAliases(),
          removeImageUrls: removedImageUrls.length ? removedImageUrls : undefined
        },
        newImages.map((i) => i.file)
      )
      if (!trustCode.trim()) writeSavedTrustCode('')
      upsertLocalUgcResource(updated)
      const nextHistory = updateUgcSubmissionRecord(editingRecord.id, {
        course: updated.course,
        courseCode: updated.courseCode,
        discipline: updated.discipline,
        termYear: updated.year,
        materialType: updated.materialType,
        title: updated.title,
        summary: updated.summary,
        contributor: updated.contributor,
        aliases: updated.aliases,
        images: updated.images,
        updatedAt: updated.updatedAt
      })
      setHistory(nextHistory)
      props.onUpdated?.(updated)
      props.onPublished?.(updated)
      props.onToast?.('修改已保存！署名与附图约 30 秒内全校同步生效')
      props.onClose()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '保存修改失败，请稍后重试')
    } finally {
      setSubmitting(false)
      setProgressText('')
    }
  }

  const handleWorkerSubmit = async () => {
    if (submitting) return
    const payload = buildValidatedPayload()
    if (!payload) return
    setSubmitting(true)
    haptic('light')
    writeSavedContributor(contributor)

    try {
      // 1. 缺课求资料 / 单文档 / 纯图片 / 纯网盘外链
      if (payload.kind === 'request' || docQueue.length <= 1) {
        const singleDoc = payload.kind === 'submit' ? docQueue[0]?.file ?? null : null
        const uploadImgs = payload.kind === 'submit' ? newImages.map((i) => i.file) : []
        setProgressText(
          payload.kind === 'request'
            ? '正在登记求资料…'
            : uploadImgs.length && !singleDoc
              ? `正在上传 ${uploadImgs.length} 张图片并审核…`
              : '正在上传并自动审核…'
        )
        const res = await submitUgcViaWorker(payload, singleDoc, uploadImgs)
        // 仅在免审口令实际验证通过时才持久化保存，避免失败/误输的敏感字符串落盘明文
        if (res.reviewMode === 'trust-code' && trustCode.trim()) {
          writeSavedTrustCode(trustCode)
        } else if (!trustCode.trim()) {
          writeSavedTrustCode('')
        }
        recordSubmission(
          {
            ...payload,
            pendingObjectKey: res.pendingObjectKey,
            fileName: singleDoc?.name || uploadImgs[0]?.name,
            fileSizeBytes: singleDoc?.size || (uploadImgs.length ? uploadImgs.reduce((a, f) => a + f.size, 0) : undefined)
          },
          'worker',
          {
            id: res.submissionId,
            editToken: res.editToken,
            images: res.resource?.images,
            status: res.status,
            reviewMode: res.reviewMode
          }
        )
        trackAppEvent('hk_ugc_submit')
        if (res.status === 'published' && res.resource) {
          upsertLocalUgcResource(res.resource)
          props.onPublished?.(res.resource)
          props.onToast?.(
            res.reviewMode === 'trust-code'
              ? '免审口令通过，资料已自动上架！后续可在投稿记录随时编辑'
              : 'AI 初审通过，资料已自动上架（约 30 秒全校同步，随时可编辑）'
          )
        } else {
          props.onToast?.(
            res.reason
              ? `已进入隔离区待复核（${res.reason}）`
              : `已提交至待审核队列（单号 ${res.submissionId}）`
          )
        }
        props.onClose()
        return
      }

      // 2. 一次性多文档批量上传（docQueue.length >= 2）
      const total = docQueue.length
      let publishedCount = 0
      let pendingCount = 0
      let sharedPublishedImages: ResourceImageItem[] = []
      const failedItems: Array<{ item: QueuedDocFile; reason: string }> = []

      for (let idx = 0; idx < total; idx++) {
        const docItem = docQueue[idx]
        const itemTitle = docItem.title.trim() || stripExtension(docItem.file.name) || `${payload.course} ${payload.materialType}`
        setProgressText(`批量上传中 (${idx + 1}/${total})：${docItem.file.name}`)
        try {
          const itemPayload: UgcSubmissionPayload = {
            ...payload,
            title: itemTitle,
            ...(idx > 0 && sharedPublishedImages.length ? { existingImages: sharedPublishedImages } : {})
          }
          const imgsForThisDoc = idx === 0 ? newImages.map((i) => i.file) : []
          const res = await submitUgcViaWorker(itemPayload, docItem.file, imgsForThisDoc)
          recordSubmission(
            {
              ...itemPayload,
              pendingObjectKey: res.pendingObjectKey,
              fileName: docItem.file.name,
              fileSizeBytes: docItem.file.size
            },
            'worker',
            {
              id: res.submissionId,
              editToken: res.editToken,
              images: res.resource?.images,
              status: res.status,
              reviewMode: res.reviewMode
            }
          )
          trackAppEvent('hk_ugc_submit')
          if (res.status === 'published' && res.resource) {
            publishedCount += 1
            upsertLocalUgcResource(res.resource)
            props.onPublished?.(res.resource)
            if (idx === 0 && res.resource.images?.length) {
              sharedPublishedImages = res.resource.images
            }
          } else {
            pendingCount += 1
          }
        } catch (err) {
          failedItems.push({
            item: docItem,
            reason: err instanceof Error ? err.message : '上传失败'
          })
        }
      }

      if (failedItems.length > 0) {
        setDocQueue(failedItems.map((f) => f.item))
        setErrorMsg(
          `批量提交完成：自动上架 ${publishedCount} 份、待复核 ${pendingCount} 份、失败 ${failedItems.length} 份（已保留失败项可重试）：${failedItems
            .map((f) => `${f.item.file.name}（${f.reason}）`)
            .join('；')}`
        )
        return
      }

      props.onToast?.(
        pendingCount > 0
          ? `批量上传完成：自动上架 ${publishedCount} 份，待复核 ${pendingCount} 份`
          : `批量上传全部完成！已自动上架 ${publishedCount} 份资料`
      )
      props.onClose()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '提交失败，请稍后重试或改用复制投稿')
    } finally {
      setSubmitting(false)
      setProgressText('')
    }
  }

  const handleGithubSubmit = async () => {
    const payload = buildValidatedPayload()
    if (!payload) return
    haptic('light')
    writeSavedContributor(contributor)
    const url = buildUgcGithubIssueUrl(payload)
    recordSubmission(payload, 'github-issue')
    trackAppEvent('hk_ugc_submit')
    const opened = await data.openExternal(url).then(() => true).catch(() => false)
    if (opened) {
      props.onToast?.('已打开投稿审核单并预填信息，提交后等待审核收录')
    } else {
      const copied = await copyText(formatUgcReviewText(payload))
      props.onToast?.(copied ? '已复制投稿审核文本，可粘贴至群聊或 GitHub 提交' : '请手动复制内容提交')
    }
    props.onClose()
  }

  const handleCopySubmit = async () => {
    const payload = buildValidatedPayload()
    if (!payload) return
    haptic('light')
    writeSavedContributor(contributor)
    const text = formatUgcReviewText(payload)
    const ok = await copyText(text)
    if (ok) {
      recordSubmission(payload, 'clipboard')
      trackAppEvent('hk_ugc_submit')
      props.onToast?.('已复制结构化投稿单，发给管理员审核后将自动署名收录')
      props.onClose()
    } else {
      setErrorMsg('当前环境不支持自动复制，请改用「打开审核单提交」')
    }
  }

  const isEditing = Boolean(editingRecord)
  const totalImageCount = existingImages.length + newImages.length

  return (
    <Modal title={isEditing ? '编辑已上架资料' : '贡献资料 / 缺课求资料'} onClose={props.onClose}>
      {isEditing ? (
        <div className="hk-ugc-edit-banner">
          <span>正在编辑：{editingRecord?.title || editingRecord?.course}</span>
          <button type="button" onClick={exitEditMode}>
            取消编辑
          </button>
        </div>
      ) : (
        <div className="hk-ugc-mode-bar" role="tablist" aria-label="投稿模式">
          <button
            type="button"
            className={`hk-ugc-mode-btn${kind === 'submit' ? ' is-active' : ''}`}
            onClick={() => {
              haptic('light')
              setKind('submit')
              setErrorMsg('')
            }}
          >
            <Icon name="upload" /> 我要投稿
          </button>
          <button
            type="button"
            className={`hk-ugc-mode-btn${kind === 'request' ? ' is-active' : ''}`}
            onClick={() => {
              haptic('light')
              setKind('request')
              setDocQueue([])
              setErrorMsg('')
            }}
          >
            <Icon name="chat" /> 缺课求资料
          </button>
        </div>
      )}

      <p className="hk-ugc-lead">
        {isEditing
          ? '可随时补充或修改贡献者署名、资料标题、课程别名、简介备注，以及增删刷题码/笔记附图。'
          : kind === 'submit'
            ? workerUrl
              ? trustCode.trim()
                ? '已填免审口令：支持一次多选多个文档或上传刷题码图片，免审秒上架且支持上架后编辑。'
                : '支持一次多选多个文档、或直接上传考试宝刷题码/笔记图片，AI 自动初审通过后 30 秒上架。'
              : '所有投稿均先进入待审核队列，经核验后合入资料库并同步至 Cloudflare R2。'
            : '找不到某门考试课的复习资料？登记课程信息，学长学姐看到后会优先补录。'}
      </p>

      <div className="hk-ugc-form">
        <div className="hk-ugc-grid-2">
          <label className="hk-ugc-field">
            <span>课程名称 <em>*</em></span>
            <input
              type="text"
              value={course}
              onChange={(e) => {
                const v = e.target.value
                setCourse(v)
                if (!isEditing && v.trim().length >= 2) setDiscipline(guessDiscipline(v))
              }}
              placeholder="如：社会医学、高等数学A(一)"
            />
          </label>
          <label className="hk-ugc-field">
            <span>课程代码（可选）</span>
            <input
              type="text"
              value={courseCode}
              onChange={(e) => setCourseCode(e.target.value)}
              placeholder="如：ME101"
            />
          </label>
        </div>

        <div className="hk-ugc-grid-2">
          <label className="hk-ugc-field">
            <span>学科分类</span>
            <select
              value={discipline}
              onChange={(e) => setDiscipline(e.target.value as StudyDiscipline)}
            >
              {STUDY_DISCIPLINES.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </label>
          <label className="hk-ugc-field">
            <span>学期 / 年份</span>
            <input
              type="text"
              value={termYear}
              onChange={(e) => setTermYear(e.target.value)}
              placeholder="如：2026-2027-1"
            />
          </label>
        </div>

        <div className="hk-ugc-field">
          <span>资料类型</span>
          <div className="hk-ugc-pill-group">
            {RESOURCE_MATERIAL_TYPES.map((mt) => (
              <button
                key={mt}
                type="button"
                className={`hk-ugc-type-chip${materialType === mt ? ' is-active' : ''}`}
                onClick={() => {
                  haptic('light')
                  setMaterialType(mt)
                }}
              >
                {mt}
              </button>
            ))}
          </div>
        </div>

        {docQueue.length <= 1 ? (
          <label className="hk-ugc-field">
            <span>资料标题</span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={course ? `${course} ${materialType}` : '简明描述这份资料的核心内容'}
            />
          </label>
        ) : null}

        {kind === 'submit' ? (
          <>
            {workerUrl ? (
              <>
                {!isEditing ? (
                  <div className="hk-ugc-field">
                    <span>
                      直传本地文档（可一次多选 ≤ {UGC_MAX_BATCH_FILES} 份，支持 {UGC_ALLOWED_EXTENSIONS.join('/').toUpperCase()}，单文件 ≤ {Math.round(UGC_MAX_FILE_BYTES / 1024 / 1024)}MB）
                    </span>
                    <label className="hk-ugc-file-drop">
                      <input
                        type="file"
                        multiple
                        accept=".pdf,.docx,.pptx,.zip,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/zip"
                        onChange={(e) => {
                          addDocFiles(e.target.files)
                          e.currentTarget.value = ''
                        }}
                      />
                      <Icon name="upload" />
                      <span>
                        {docQueue.length > 0
                          ? `已选 ${docQueue.length} 份文档 · 点击继续追加`
                          : '点击选择 1 个或多个文档（仅传刷题码可跳过）'}
                      </span>
                    </label>

                    {docQueue.length > 0 ? (
                      <div className="hk-ugc-file-list">
                        {docQueue.map((item) => {
                          const ext = (item.file.name.split('.').pop() || 'file').toLowerCase()
                          return (
                            <div key={item.id} className="hk-ugc-file-row">
                              <div className="hk-ugc-file-row-top">
                                <span className={`hk-type-pill is-${ext}`}>{ext.toUpperCase()}</span>
                                <span className="hk-ugc-file-name">{item.file.name}</span>
                                <small>{formatBytes(item.file.size)}</small>
                                <button
                                  type="button"
                                  className="hk-ugc-file-rm"
                                  onClick={() => removeDocFile(item.id)}
                                >
                                  移除
                                </button>
                              </div>
                              {docQueue.length > 1 ? (
                                <input
                                  type="text"
                                  className="hk-ugc-file-title-input"
                                  value={item.title}
                                  onChange={(e) => updateDocTitle(item.id, e.target.value)}
                                  placeholder="此文档标题（留空按文件名）"
                                />
                              ) : null}
                            </div>
                          )
                        })}
                      </div>
                    ) : null}
                  </div>
                ) : null}

                <div className="hk-ugc-field">
                  <span>
                    上传图片 / 刷题码（支持 {UGC_ALLOWED_IMAGE_EXTENSIONS.map((x) => x.toUpperCase()).join('/')}，单图 ≤ {Math.round(UGC_MAX_IMAGE_BYTES / 1024 / 1024)}MB，最多 {UGC_MAX_IMAGES} 张）
                  </span>
                  <label className="hk-ugc-file-drop is-image">
                    <input
                      type="file"
                      multiple
                      accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                      onChange={(e) => {
                        if (e.target.files) addImageFiles(e.target.files)
                        e.currentTarget.value = ''
                      }}
                    />
                    <Icon name="upload" />
                    <span>
                      {totalImageCount > 0
                        ? `已添加 ${totalImageCount} / ${UGC_MAX_IMAGES} 张图片 · 点击继续添加`
                        : isEditing
                          ? '点击追加刷题码或笔记图片'
                          : '点击上传考试宝刷题码、笔记图（可纯图投稿或作文档附图）'}
                    </span>
                  </label>

                  {totalImageCount > 0 ? (
                    <div className="hk-ugc-img-grid">
                      {existingImages.map((img) => (
                        <div key={img.url} className="hk-ugc-img-thumb">
                          <img src={img.url} alt={img.caption || '已上架附图'} />
                          <span className="hk-ugc-img-badge">已上架</span>
                          <button
                            type="button"
                            aria-label="移除已上架图片"
                            onClick={() => removeExistingImage(img.url)}
                          >
                            ×
                          </button>
                        </div>
                      ))}
                      {newImages.map((img) => (
                        <div key={img.id} className="hk-ugc-img-thumb">
                          <img src={img.previewUrl} alt={img.file.name} />
                          <span className="hk-ugc-img-badge">待上传</span>
                          <button
                            type="button"
                            aria-label="移除待上传图片"
                            onClick={() => removeNewImage(img.id)}
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>

                {!isEditing ? (
                  <label className="hk-ugc-field">
                    <span>贡献者免审口令（学委 / 特邀学长专属，选填）</span>
                    <input
                      type="password"
                      autoComplete="off"
                      value={trustCode}
                      onChange={(e) => setTrustCode(e.target.value)}
                      placeholder="有口令可直通免审秒上架；留空则走 AI 自动初审"
                    />
                  </label>
                ) : null}
              </>
            ) : null}

            {!isEditing ? (
              <div className="hk-ugc-grid-link">
                <label className="hk-ugc-field">
                  <span>文件或网盘分享链接 {docQueue.length > 0 || newImages.length > 0 ? '（选填）' : <em>*</em>}</span>
                  <input
                    type="url"
                    value={resourceLink}
                    onChange={(e) => setResourceLink(e.target.value)}
                    placeholder="https://pan.baidu.com/... 或 夸克/阿里云盘链接"
                  />
                </label>
                <label className="hk-ugc-field">
                  <span>提取码</span>
                  <input
                    type="text"
                    value={extractCode}
                    onChange={(e) => setExtractCode(e.target.value)}
                    placeholder="可选"
                  />
                </label>
              </div>
            ) : null}
          </>
        ) : null}

        <div className="hk-ugc-grid-2">
          <label className="hk-ugc-field">
            <span>贡献者署名昵称（会自动记住）</span>
            <input
              type="text"
              value={contributor}
              onChange={(e) => setContributor(e.target.value)}
              placeholder="收录后展示于卡片，留空匿名"
            />
          </label>
          <label className="hk-ugc-field">
            <span>课程别名（可选）</span>
            <input
              type="text"
              value={aliasesInput}
              onChange={(e) => setAliasesInput(e.target.value)}
              placeholder="逗号分隔，如：社医, 高数上"
            />
          </label>
        </div>

        <label className="hk-ugc-field">
          <span>资料简介 / 备注（可选）</span>
          <textarea
            rows={2}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder={
              kind === 'submit'
                ? '可注明适用专业、任课老师或包含的重点章节'
                : '可说明具体需要的年份、题型或考试范围'
            }
          />
        </label>

        {!isEditing ? (
          <label className="hk-ugc-agree">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
            />
            <span>
              我确认内容为本人整理笔记或合规分享资料，不含整本侵权教材扫描件、考试泄题或涉密信息。
            </span>
          </label>
        ) : null}

        {errorMsg ? <p className="hk-ugc-error">{errorMsg}</p> : null}

        <div className="hk-ugc-actions">
          {isEditing ? (
            <>
              <button
                type="button"
                className="primary"
                disabled={submitting}
                onClick={() => void handleSaveEdit()}
              >
                <Icon name="upload" /> {submitting ? progressText || '正在保存…' : '保存修改'}
              </button>
              <button type="button" className="softbtn" disabled={submitting} onClick={exitEditMode}>
                取消
              </button>
            </>
          ) : (
            <>
              {workerUrl ? (
                <button
                  type="button"
                  className="primary"
                  disabled={submitting}
                  onClick={() => void handleWorkerSubmit()}
                >
                  <Icon name={kind === 'request' ? 'chat' : 'upload'} />{' '}
                  {submitting
                    ? progressText || (kind === 'request' ? '正在登记求资料…' : '正在上传并审核…')
                    : kind === 'request'
                      ? '提交求资料需求'
                      : docQueue.length > 1
                        ? `批量上传 ${docQueue.length} 份文档`
                        : trustCode.trim()
                          ? '免审直传上架'
                          : '上传并自动初审'}
                </button>
              ) : (
                <button
                  type="button"
                  className="primary"
                  onClick={() => void handleGithubSubmit()}
                >
                  <Icon name="external" /> 打开审核单提交
                </button>
              )}
              <button
                type="button"
                className="softbtn"
                disabled={submitting}
                onClick={() => void handleCopySubmit()}
              >
                <Icon name="copy" /> 复制发群审核
              </button>
            </>
          )}
        </div>
      </div>

      <div className="hk-ugc-meta-tabs">
        <button
          type="button"
          className={`hk-ugc-meta-tab${showMetaPanel === 'contributors' ? ' is-active' : ''}`}
          onClick={() => setShowMetaPanel((p) => (p === 'contributors' ? 'none' : 'contributors'))}
        >
          已收录贡献者 ({contributors.length})
        </button>
        <button
          type="button"
          className={`hk-ugc-meta-tab${showMetaPanel === 'history' ? ' is-active' : ''}`}
          onClick={() => setShowMetaPanel((p) => (p === 'history' ? 'none' : 'history'))}
        >
          我的投稿记录 ({history.length})
        </button>
      </div>

      {showMetaPanel === 'contributors' ? (
        <div className="hk-ugc-panel">
          {contributors.length === 0 ? (
            <small>虚位以待，成为第一位署名的河科汇资料贡献者！</small>
          ) : (
            <div className="hk-ugc-contrib-list">
              {contributors.slice(0, 12).map((c) => (
                <span key={c.name} className="hk-ugc-contrib-pill">
                  <b>{c.name}</b>
                  <em>{c.count} 份</em>
                </span>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {showMetaPanel === 'history' ? (
        <div className="hk-ugc-panel">
          {history.length === 0 ? (
            <small>暂无本地投稿记录。提交后可在此追踪审核单状态或编辑已上架资料。</small>
          ) : (
            <div className="hk-ugc-history-list">
              {history.slice(0, 12).map((item) => (
                <div key={item.id} className="hk-ugc-history-item">
                  <div>
                    <b>{item.course} · {item.materialType}</b>
                    <small>
                      {item.kind === 'request' ? '求资料' : '投稿'} · {item.submittedAt.slice(0, 10)} ·{' '}
                      {item.contributor || '热心同学'} ·{' '}
                      {item.channel === 'worker'
                        ? item.status === 'published'
                          ? '自动上架'
                          : item.kind === 'request'
                            ? '已登记需求'
                            : '已入隔离区'
                        : item.channel === 'github-issue'
                          ? 'GitHub 审核单'
                          : '已复制发群'}
                    </small>
                  </div>
                  <div className="hk-ugc-history-ops">
                    {item.status === 'published' ? (
                      <button
                        type="button"
                        className={`hk-ugc-edit-chip${item.editToken ? '' : ' is-legacy'}`}
                        onClick={() => enterEditMode(item)}
                      >
                        {item.editToken ? '编辑' : '旧版'}
                      </button>
                    ) : null}
                    <span className={item.status === 'published' ? 'hk-ugc-published-badge' : 'hk-ugc-pending-badge'}>
                      {item.status === 'published'
                        ? item.reviewMode === 'trust-code'
                          ? '免审已上架'
                          : 'AI 已上架'
                        : '待审核'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </Modal>
  )
}
