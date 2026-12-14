import { StatusBar, Style } from '@capacitor/status-bar';
import { isNativePlatform } from './bridge';

export async function syncNativeStatusBar(resolvedTheme: 'light' | 'dark'): Promise<void> {
  const bgColor = resolvedTheme === 'dark' ? '#000000' : '#F2F2F7';

  // 同步 WebView meta theme-color
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', bgColor);
  }

  if (!isNativePlatform()) return;

  try {
    await StatusBar.setStyle({
      style: resolvedTheme === 'dark' ? Style.Dark : Style.Light,
    });
    await StatusBar.setBackgroundColor({ color: bgColor });
  } catch {
    // 忽略不支持状态栏颜色的设备异常
  }
}
