import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ParcelNotice } from '../../lib/parcels'

type Access = { enabled: boolean; granted: boolean; connected: boolean }
type ParcelImportPlugin = {
  snapshot(): Promise<Access & { pending: ParcelNotice[] }>
  acknowledge(options: { ids: string[] }): Promise<void>
  setEnabled(options: { enabled: boolean }): Promise<void>
  openSettings(): Promise<void>
  addListener(event: 'parcelChanged', callback: () => void): Promise<PluginListenerHandle>
}

const native = registerPlugin<ParcelImportPlugin>('ParcelImport')

export function useParcelImport(active: boolean, save: (pending: ParcelNotice[]) => void) {
  const available = Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('ParcelImport')
  const [access, setAccess] = useState<Access>({ enabled: false, granted: false, connected: false })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const generation = useRef(0)

  const refresh = useCallback(async (): Promise<Access | null> => {
    if (!available || !active) return null
    const current = ++generation.current
    try {
      const { enabled, granted, connected, pending } = await native.snapshot()
      if (generation.current !== current) return null
      const latest: Access = { enabled, granted, connected }
      setAccess(latest)
      setError('')
      if (enabled && granted && pending.length) {
        save(pending)
        await native.acknowledge({ ids: pending.map((row) => row.id) })
      }
      return latest
    } catch {
      if (generation.current === current) setError('暂时无法同步取件码，请检查本机空间后重试。')
      return null
    }
  }, [available, active, save])

  useEffect(() => {
    if (!available || !active) return
    let disposed = false
    let subscription: PluginListenerHandle | undefined
    // 先注册再读取，覆盖冷启动期间到达的通知。原生恢复前台时也会触发一次。
    void native.addListener('parcelChanged', () => {
      if (!disposed) void refresh()
    }).then((handle) => {
      if (disposed) void handle.remove()
      else {
        subscription = handle
        void refresh()
      }
    }).catch(() => {
      if (!disposed) setError('无法连接系统通知服务，请重新打开应用。')
    })
    return () => {
      disposed = true
      generation.current++
      void subscription?.remove()
    }
  }, [available, active, refresh])

  const configure = async (enabled?: boolean) => {
    if (!available || busy) return
    generation.current++
    setBusy(true)
    try {
      if (enabled !== undefined) await native.setEnabled({ enabled })
      const latest = await refresh()
      const isGranted = latest ? latest.granted : access.granted
      if (enabled === undefined || (enabled && !isGranted)) await native.openSettings()
    } catch {
      setError('请在系统设置中搜索「通知使用权」，选择河科汇。')
    } finally {
      setBusy(false)
    }
  }

  return {
    controls: available && active ? { ...access, busy, error, configure, refresh } : null,
    disable: async () => {
      generation.current++
      if (available) {
        await native.setEnabled({ enabled: false })
        setAccess((old) => ({ ...old, enabled: false }))
      }
    }
  }
}

export type ParcelImportControls = ReturnType<typeof useParcelImport>['controls']
