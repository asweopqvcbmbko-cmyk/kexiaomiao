import { useCallback, useEffect, useRef, useState } from 'react'

/** 轻提示：新提示会顶掉旧提示并重新计时，卸载时清理定时器 */
export function useToast(duration = 2400) {
  const [message, setMessage] = useState('')
  const timer = useRef<number | undefined>(undefined)
  const toast = useCallback(
    (msg: string) => {
      setMessage(msg)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setMessage(''), duration)
    },
    [duration]
  )
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return { message, toast }
}

const backHandlers: Array<() => boolean> = []

function dispatchAndroidBack(): boolean {
  for (let i = backHandlers.length - 1; i >= 0; i--) {
    if (backHandlers[i]()) return true
  }
  return false
}

/** 原生 MainActivity 会把 Android 返回键转到 window.__haustBack；按 LIFO 栈分发，返回 true 表示已消费 */
export function useAndroidBack(handler: () => boolean, fallback = false) {
  const ref = useRef(handler)
  ref.current = handler
  useEffect(() => {
    const entry = () => ref.current()
    if (fallback) backHandlers.unshift(entry)
    else backHandlers.push(entry)
    ;(window as any).__haustBack = dispatchAndroidBack
    return () => {
      const idx = backHandlers.lastIndexOf(entry)
      if (idx >= 0) backHandlers.splice(idx, 1)
      if (backHandlers.length === 0) {
        delete (window as any).__haustBack
      }
    }
  }, [fallback])
}
