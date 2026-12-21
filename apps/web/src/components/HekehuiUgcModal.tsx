import { useMemo, useState } from 'react'
import { Icon } from '../icons'
import { Modal } from './ui'
import { haptic } from '../haptics'
import { data } from '../api'
import { trackAppEvent } from '../lib/dau'
import {
  RESOURCE_MATERIAL_TYPES,
  STUDY_DISCIPLINES,
  UGC_ALLOWED_EXTENSIONS,
  UGC_MAX_FILE_BYTES,
  aggregateContributors,
  appendUgcSubmission,
  buildUgcGithubIssueUrl,
  formatBytes,
  formatUgcReviewText,
  getConfiguredUgcWorkerUrl,
  isValidShareLink,
  readSavedTrustCode,
  readUgcSubmissions,
  submitUgcViaWorker,
  upsertLocalUgcResource,
  validateUgcFile,
  writeSavedTrustCode,
  type LocalUgcSubmissionRecord,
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
  resources: ResourceItem[]
  onClose: () => void
  onToast?: (msg: string) => void
  onPublished?: (resource: ResourceItem) => void
}) {
  if (!props.open) return null
  return (
    <HekehuiUgcModalInner
      prefill={props.prefill}
      resources={props.resources}
      onClose={props.onClose}
      onToast={props.onToast}
      onPublished={props.onPublished}
    />
  )
}

function HekehuiUgcModalInner(props: {
  prefill?: UgcPrefill | null
  resources: ResourceItem[]
  onClose: () => void
  onToast?: (msg: string) => void
  onPublished?: (resource: ResourceItem) => void
}) {
  const pf = props.prefill
  const initCourse = pf?.course || ''
  const workerUrl = useMemo(() => getConfiguredUgcWorkerUrl(), [])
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
  const [contributor, setContributor] = useState('')
  const [trustCode, setTrustCode] = useState(readSavedTrustCode)
  const [summary, setSummary] = useState('')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [agreed, setAgreed] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [showMetaPanel, setShowMetaPanel] = useState<'none' | 'contributors' | 'history'>('none')
  const [history, setHistory] = useState<LocalUgcSubmissionRecord[]>(readUgcSubmissions)

  const contributors = useMemo(() => aggregateContributors(props.resources), [props.resources])

  const buildValidatedPayload = (): UgcSubmissionPayload | null => {
    const cleanCourse = course.trim()
    const cleanTerm = termYear.trim() || defaultTermYear()
    const cleanTitle = title.trim() || `${cleanCourse} ${materialType}`
    const cleanLink = resourceLink.trim()

    if (!cleanCourse) {
      setErrorMsg('请填写课程名称（例如：高等数学A(一)、工程制图）')
      return null
    }
    if (!agreed) {
      setErrorMsg('请先确认版权与禁传合规声明')
      return null
    }
    if (kind === 'submit') {
      if (selectedFile) {
        const check = validateUgcFile(selectedFile)
        if (!check.ok) {
          setErrorMsg(check.reason)
          return null
        }
      } else if (!cleanLink) {
        setErrorMsg('请填写文件或网盘分享链接（或切换到「缺课求资料」）')
        return null
      } else if (!isValidShareLink(cleanLink)) {
        setErrorMsg('分享链接格式无效，请粘贴完整的 http:// 或 https:// 链接')
        return null
      }
    }

    setErrorMsg('')
    const aliases = aliasesInput
      .split(/[|,，、]/)
      .map((s) => s.trim())
      .filter(Boolean)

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
    opts?: { id?: string; status?: 'pending' | 'published'; reviewMode?: LocalUgcSubmissionRecord['reviewMode'] }
  ) => {
    const safePayload = { ...payload }
    delete safePayload.trustCode
    delete safePayload.sampleText
    const next = appendUgcSubmission({
      ...safePayload,
      id: opts?.id || `ugc-${Date.now().toString(36)}`,
      channel,
      status: opts?.status || 'pending',
      reviewMode: opts?.reviewMode,
      submittedAt: new Date().toISOString()
    })
    setHistory(next)
  }

  const handleWorkerSubmit = async () => {
    const payload = buildValidatedPayload()
    if (!payload) return
    const uploadFile = payload.kind === 'submit' ? selectedFile : null
    setSubmitting(true)
    haptic('light')
    writeSavedTrustCode(trustCode)
    try {
      const res = await submitUgcViaWorker(payload, uploadFile)
      recordSubmission(
        {
          ...payload,
          pendingObjectKey: res.pendingObjectKey,
          fileName: uploadFile?.name,
          fileSizeBytes: uploadFile?.size
        },
        'worker',
        { id: res.submissionId, status: res.status, reviewMode: res.reviewMode }
      )
      trackAppEvent('hk_ugc_submit')
      if (res.status === 'published' && res.resource) {
        upsertLocalUgcResource(res.resource)
        props.onPublished?.(res.resource)
        props.onToast?.(
          res.reviewMode === 'trust-code'
            ? '免审口令通过，资料已自动上架并署名！'
            : 'AI 初审通过，资料已自动上架（约 30 秒同步全校）'
        )
      } else {
        props.onToast?.(
          res.reason
            ? `已进入隔离区待复核（${res.reason}）`
            : `已提交至待审核队列（单号 ${res.submissionId}）`
        )
      }
      props.onClose()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '提交失败，请稍后重试或改用复制投稿')
    } finally {
      setSubmitting(false)
    }
  }

  const handleGithubSubmit = async () => {
    const payload = buildValidatedPayload()
    if (!payload) return
    haptic('light')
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

  const handleFileChange = (file: File | null) => {
    if (!file) {
      setSelectedFile(null)
      return
    }
    const check = validateUgcFile(file)
    if (!check.ok) {
      setErrorMsg(check.reason)
      setSelectedFile(null)
      return
    }
    setErrorMsg('')
    setSelectedFile(file)
  }

  return (
    <Modal title="贡献资料 / 缺课求资料" onClose={props.onClose}>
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
            setSelectedFile(null)
            setErrorMsg('')
          }}
        >
          <Icon name="chat" /> 缺课求资料
        </button>
      </div>

      <p className="hk-ugc-lead">
        {kind === 'submit'
          ? workerUrl
            ? trustCode.trim()
              ? '已填免审口令：选择本地文件验证通过后将直接免审上架，约 30 秒全校可见。'
              : '支持本地文件上传经 AI 自动初审通过后 30 秒自动上架；存疑内容进入 pending/ 隔离区复核。'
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
                if (v.trim().length >= 2) setDiscipline(guessDiscipline(v))
              }}
              placeholder="如：高等数学A(一)"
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

        <label className="hk-ugc-field">
          <span>资料标题</span>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={course ? `${course} ${materialType}` : '简明描述这份资料的核心内容'}
          />
        </label>

        {kind === 'submit' ? (
          <>
            {workerUrl ? (
              <>
                <div className="hk-ugc-field">
                  <span>直传本地文件（支持 {UGC_ALLOWED_EXTENSIONS.join('/').toUpperCase()}，≤ {Math.round(UGC_MAX_FILE_BYTES / 1024 / 1024)}MB）</span>
                  <label className="hk-ugc-file-drop">
                    <input
                      type="file"
                      accept=".pdf,.docx,.pptx,.zip,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/zip"
                      onChange={(e) => {
                        handleFileChange(e.target.files?.[0] || null)
                        e.currentTarget.value = ''
                      }}
                    />
                    <Icon name="upload" />
                    <span>
                      {selectedFile
                        ? `${selectedFile.name}（${formatBytes(selectedFile.size)}）`
                        : '点击选择本地文件（AI 自动初审 / 口令免审秒上架）'}
                    </span>
                  </label>
                </div>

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
              </>
            ) : null}

            <div className="hk-ugc-grid-link">
              <label className="hk-ugc-field">
                <span>文件或网盘分享链接 {selectedFile ? '（选填）' : <em>*</em>}</span>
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
          </>
        ) : null}

        <div className="hk-ugc-grid-2">
          <label className="hk-ugc-field">
            <span>贡献者署名昵称（可选）</span>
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
              placeholder="逗号分隔，如：高数, 高数上"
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

        {errorMsg ? <p className="hk-ugc-error">{errorMsg}</p> : null}

        <div className="hk-ugc-actions">
          {workerUrl ? (
            <button
              type="button"
              className="primary"
              disabled={submitting}
              onClick={() => void handleWorkerSubmit()}
            >
              <Icon name={kind === 'request' ? 'chat' : 'upload'} />{' '}
              {submitting
                ? kind === 'request'
                  ? '正在登记求资料…'
                  : '正在上传并审核…'
                : kind === 'request'
                  ? '提交求资料需求'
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
            onClick={() => void handleCopySubmit()}
          >
            <Icon name="copy" /> 复制发群审核
          </button>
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
            <small>暂无本地投稿记录。提交后可在此追踪审核单状态。</small>
          ) : (
            <div className="hk-ugc-history-list">
              {history.slice(0, 8).map((item) => (
                <div key={item.id} className="hk-ugc-history-item">
                  <div>
                    <b>{item.course} · {item.materialType}</b>
                    <small>
                      {item.kind === 'request' ? '求资料' : '投稿'} · {item.submittedAt.slice(0, 10)} ·{' '}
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
                  <span className={item.status === 'published' ? 'hk-ugc-published-badge' : 'hk-ugc-pending-badge'}>
                    {item.status === 'published'
                      ? item.reviewMode === 'trust-code'
                        ? '免审已上架'
                        : 'AI 已上架'
                      : '待审核'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </Modal>
  )
}
