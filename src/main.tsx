import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

/** 楷体网络字体（霞鹜文楷 LXGW WenKai，SIL OFL 许可），自托管于 Cloudflare R2，按 unicode-range 分片按需加载。 */
const KAI_FONT_CSS_URL = 'https://files.luoyangcampus.cn/fonts/lxgw-wenkai.css';

function injectKaiFontStylesheet(): void {
  if (document.getElementById('hekehui-kai-font')) return;
  const link = document.createElement('link');
  link.id = 'hekehui-kai-font';
  link.rel = 'stylesheet';
  link.href = KAI_FONT_CSS_URL;
  link.crossOrigin = 'anonymous';
  document.head.appendChild(link);
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// 首屏渲染完成后再异步加载字体样式，离线时自动回退系统楷体 / 衬线，不阻塞秒开
if (document.readyState === 'complete') {
  injectKaiFontStylesheet();
} else {
  window.addEventListener('load', injectKaiFontStylesheet, { once: true });
}
