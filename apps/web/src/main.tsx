import React from 'react'
import { createRoot } from 'react-dom/client'
import { Capacitor } from '@capacitor/core'
import App from './App'
import { diagLog } from './lib/diagnostics'
import { notifyNativeFirstPaint } from './theme'
import './styles/liquid-glass-tw.css'
import './styles/tokens.css'
import './styles/app-glass-kit.css'
import './app.css'

class ErrorBoundary extends React.Component<React.PropsWithChildren, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch() { diagLog('ui', 'render failed', 'error') }
  render() {
    if (!this.state.failed) return this.props.children
    return <main className="card" role="alert" style={{ margin: '15vh auto', maxWidth: 420, padding: 24 }}>
      <h2>页面暂时无法显示</h2>
      <p>请重新加载。未发送页面内容或错误详情。</p>
      <button className="primary" onClick={() => location.reload()}>重新加载</button>
    </main>
  }
}

// Only record fixed local categories. Exception messages may contain personal data.
window.addEventListener('error', () => diagLog('ui', 'runtime error', 'error'))
window.addEventListener('unhandledrejection', () => diagLog('ui', 'async failure', 'error'))

// Android 先注入数据适配器，Electron 由 preload 提供。
async function boot() {
  try {
    if (Capacitor.isNativePlatform()) {
      const { androidApi } = await import('./android/api')
      ;(window as any).haust = androidApi
    } else if (import.meta.env.DEV && !(window as any).haust && new URLSearchParams(location.search).has('preview')) {
      const { createDevPreviewHaust } = await import('./dev-preview')
      ;(window as any).haust = createDevPreviewHaust()
    }
  } catch (_) {
    // 没有 Capacitor 运行时（桌面/浏览器）时静默跳过
  }
  createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <ErrorBoundary><App /></ErrorBoundary>
    </React.StrictMode>
  )
  requestAnimationFrame(() => {
    requestAnimationFrame(() => notifyNativeFirstPaint())
  })
}

boot()
