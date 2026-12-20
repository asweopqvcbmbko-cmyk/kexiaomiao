import { useEffect, useRef, useState } from 'react'
import { Icon } from '../icons'
import { haptic } from '../haptics'
import { data, supportsSaveImageToGallery } from '../api'
import { Modal } from './ui'
import { SponsorBoard, useSponsorBoard } from './SponsorBoard'
import { AppGlassButton } from './AppGlassKit'
import { getContributor, type ContributorId, type ContributorProfile } from '../contributors'

export async function saveImageAssetToGallery(assetUrl: string, filePrefix: string) {
  const resp = await fetch(assetUrl)
  const blob = await resp.blob()
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('read failed'))
    reader.readAsDataURL(blob)
  })
  return data.saveImageToGallery(dataUrl, filePrefix)
}

export function ContributorSupportModal(props: {
  contributor: ContributorProfile | null
  onClose: () => void
  onToast?: (msg: string) => void
}) {
  const { contributor, onClose, onToast } = props
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const savedTimer = useRef<number | null>(null)

  useEffect(() => {
    setSaving(false)
    setSaved(false)
    return () => {
      if (savedTimer.current !== null) window.clearTimeout(savedTimer.current)
    }
  }, [contributor?.id])

  if (!contributor) return null

  const handleSave = async () => {
    if (!contributor.qrImage || saving) return
    haptic('light')
    setSaving(true)
    try {
      const res = await saveImageAssetToGallery(contributor.qrImage, contributor.qrFilePrefix)
      if (res.saved) {
        haptic('success')
        setSaved(true)
        if (savedTimer.current !== null) window.clearTimeout(savedTimer.current)
        savedTimer.current = window.setTimeout(() => setSaved(false), 2400)
        onToast?.('赞赏码已保存到相册，可打开微信扫一扫识别')
      } else {
        onToast?.(res.message || '保存失败，请直接截屏识别')
      }
    } catch {
      onToast?.('保存失败，请直接截屏识别')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title={`支持 · ${contributor.moduleName}`} onClose={onClose}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            padding: '10px 12px',
            borderRadius: 14,
            background: 'var(--surface-2, rgba(127, 127, 127, 0.08))'
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)' }}>
              {contributor.authorName}
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 2 }}>
              {contributor.tagline}
            </div>
          </div>
          {contributor.github ? (
            <span
              style={{
                flexShrink: 0,
                fontSize: 11.5,
                padding: '4px 9px',
                borderRadius: 999,
                background: 'var(--surface, rgba(255, 255, 255, 0.7))',
                color: 'var(--muted)'
              }}
            >
              @{contributor.github}
            </span>
          ) : null}
        </div>

        <p className="bodycopy" style={{ margin: 0, lineHeight: 1.65 }}>
          {contributor.supportNote}
        </p>

        {contributor.qrImage ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
            <img
              src={contributor.qrImage}
              alt={`${contributor.authorName}微信赞赏码`}
              style={{
                width: '100%',
                maxWidth: 280,
                borderRadius: 16,
                display: 'block',
                objectFit: 'contain'
              }}
            />
            {supportsSaveImageToGallery() ? (
              <AppGlassButton
                variant="primary"
                block
                disabled={saving}
                icon={<Icon name={saved ? 'check' : 'download'} />}
                onClick={() => void handleSave()}
              >
                {saving ? '正在保存到相册…' : saved ? '已保存到系统相册' : '保存赞赏码到相册'}
              </AppGlassButton>
            ) : null}
            <p style={{ margin: 0, fontSize: 12, color: 'var(--muted)', textAlign: 'center' }}>
              保存后打开微信「扫一扫」从相册识别即可，赞赏完全自愿。
            </p>
          </div>
        ) : (
          <div
            style={{
              padding: '22px 16px',
              borderRadius: 16,
              border: '1px dashed var(--border, rgba(127, 127, 127, 0.28))',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 6
            }}
          >
            <Icon name="heart" />
            <strong style={{ fontSize: 14, color: 'var(--text)' }}>
              {contributor.authorName} 的赞赏码即将上线
            </strong>
            <span style={{ fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.55 }}>
              作者正在准备隐藏实名的微信赞赏码，感谢对「{contributor.moduleName}」的认可与支持。
            </span>
          </div>
        )}
      </div>
    </Modal>
  )
}

/**
 * 顶栏右侧轻量「支持作者」玻璃胶囊：零额外垂直高度，点击弹出合作者专属赞赏码。
 */
export function ContributorHeaderPill(props: {
  contributorId: Exclude<ContributorId, 'kexiaomiao'>
  onToast?: (msg: string) => void
}) {
  const [panel, setPanel] = useState<'roster' | 'support' | null>(null)
  const contributor = getContributor(props.contributorId)
  const roster = useSponsorBoard(contributor.sponsorRecipient, panel === 'roster')

  return (
    <>
      <AppGlassButton
        variant="clear"
        size="sm"
        aria-label={`支持${contributor.moduleName}作者 ${contributor.authorName}`}
        icon={<Icon name="heart" />}
        onClick={() => {
          haptic('light')
          setPanel('roster')
        }}
        style={{
          height: 36,
          padding: '0 12px',
          fontSize: 12.5,
          fontWeight: 600,
          whiteSpace: 'nowrap'
        }}
      >
        支持作者
      </AppGlassButton>

      {panel === 'roster' ? (
        <Modal title="捐赠支持" page onClose={() => setPanel(null)}>
          <div className="pf-sponsor-theme cc-sponsor-page">
            <SponsorBoard {...roster} />
            <AppGlassButton variant="secondary" onClick={() => setPanel('support')}>查看赞赏码</AppGlassButton>
          </div>
        </Modal>
      ) : null}
      <ContributorSupportModal
        contributor={panel === 'support' ? contributor : null}
        onClose={() => setPanel('roster')}
        onToast={props.onToast}
      />
    </>
  )
}

/**
 * 模块底部/顶部署名卡片（保留备用）。
 */
export function ContributorBanner(props: {
  contributorId: Exclude<ContributorId, 'kexiaomiao'>
  placement?: 'top' | 'bottom'
  onToast?: (msg: string) => void
}) {
  const [open, setOpen] = useState(false)
  const contributor = getContributor(props.contributorId)
  const placement = props.placement ?? 'top'

  return (
    <>
      <section
        className="card"
        aria-label={`${contributor.moduleName}共建者署名`}
        style={{
          marginTop: placement === 'bottom' ? 14 : 0,
          marginBottom: placement === 'top' ? 12 : 0,
          padding: '12px 14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 13.5, fontWeight: 650, color: 'var(--text)' }}>
            {contributor.moduleName} · 由 {contributor.authorName} 维护
          </div>
          <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
            {contributor.tagline}
          </div>
        </div>
        <button
          type="button"
          className="softbtn"
          style={{
            flexShrink: 0,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            padding: '7px 12px',
            borderRadius: 999,
            fontSize: 12.5,
            fontWeight: 600,
            whiteSpace: 'nowrap'
          }}
          onClick={() => {
            haptic('light')
            setOpen(true)
          }}
        >
          <Icon name="heart" />
          <span>支持作者</span>
        </button>
      </section>

      <ContributorSupportModal
        contributor={open ? contributor : null}
        onClose={() => setOpen(false)}
        onToast={props.onToast}
      />
    </>
  )
}
