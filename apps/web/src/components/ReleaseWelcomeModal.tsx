import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '../icons'
import { haptic } from '../haptics'

export const RELEASE_WELCOME_VERSION = '0.3.3'
export const RELEASE_WELCOME_SEEN_KEY = `haust.release.welcome.seen.v${RELEASE_WELCOME_VERSION}`
const QQ_GROUP_NAME = '科小喵校园助手交流群'
const QQ_GROUP_NUMBER = '1091433495'

export function hasSeenReleaseWelcome(): boolean {
  try {
    if (typeof localStorage === 'undefined') return true
    return localStorage.getItem(RELEASE_WELCOME_SEEN_KEY) === '1'
  } catch {
    return true
  }
}

export function markReleaseWelcomeSeen() {
  try {
    localStorage.setItem(RELEASE_WELCOME_SEEN_KEY, '1')
  } catch {}
}

export function ReleaseWelcomeModal({
  open,
  onClose,
  onOpenFeedback,
  onToast
}: {
  open: boolean
  onClose: () => void
  onOpenFeedback: () => void
  onToast?: (msg: string) => void
}) {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open || typeof document === 'undefined') return null

  const copyGroup = async () => {
    haptic('light')
    let ok = false
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(QQ_GROUP_NUMBER)
        ok = true
      }
    } catch {
      ok = false
    }
    if (!ok) {
      try {
        const el = document.createElement('textarea')
        el.value = QQ_GROUP_NUMBER
        el.setAttribute('readonly', '')
        el.style.position = 'fixed'
        el.style.opacity = '0'
        document.body.appendChild(el)
        el.select()
        ok = document.execCommand('copy')
        document.body.removeChild(el)
      } catch {
        ok = false
      }
    }
    if (ok) {
      haptic('success')
      setCopied(true)
      onToast?.(`已复制 QQ 群号 ${QQ_GROUP_NUMBER}`)
    } else {
      onToast?.(`请手动输入 QQ 群号 ${QQ_GROUP_NUMBER}`)
    }
  }

  return createPortal(
    <div
      className="pf-dialog-scrim"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className="pf-dialog rw-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="rw-title"
      >
        <div className="rw-heart-badge" aria-hidden="true">
          <Icon name="heart" />
        </div>
        <h3 id="rw-title" className="pf-dialog-title">欢迎更新至 v{RELEASE_WELCOME_VERSION}</h3>
        <p className="pf-dialog-body">
          衷心感谢每一位赞助支持科小喵的同学！你们的每一份投喂与鼓励，都是科小喵保持免费开源、无广告并持续更新优化的最大动力。
        </p>

        <div className="rw-group-box">
          <div className="rw-group-head">
            <span className="rw-group-name">{QQ_GROUP_NAME}</span>
            <span className="rw-group-num">QQ 群 {QQ_GROUP_NUMBER}</span>
          </div>
          <p className="rw-group-tip">
            遇到 Bug、想提功能建议，或赞助后想在致谢榜留名，欢迎加入交流群直接反馈，作者会优先关注赞助者的建议。
          </p>
        </div>

        <div className="pf-dialog-actions">
          <button
            type="button"
            className={`pf-dialog-btn is-primary${copied ? ' is-copied' : ''}`}
            onClick={() => void copyGroup()}
          >
            {copied ? `✓ 已复制群号 ${QQ_GROUP_NUMBER}` : `复制 QQ 群号 ${QQ_GROUP_NUMBER}`}
          </button>
          <button
            type="button"
            className="pf-dialog-btn is-secondary"
            onClick={() => {
              haptic('light')
              onOpenFeedback()
            }}
          >
            查看群二维码
          </button>
          <button
            type="button"
            className="rw-dismiss-btn"
            onClick={() => {
              haptic('light')
              onClose()
            }}
          >
            开始使用
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
