import { SplashScreen } from '@capacitor/splash-screen';
import { isNativePlatform } from './bridge';

let hasHidden = false;

export async function hideSplashGracefully(): Promise<void> {
  if (hasHidden) return;
  hasHidden = true;
  if (!isNativePlatform()) return;
  try {
    await SplashScreen.hide({ fadeOutDuration: 320 });
  } catch {
    // 非原生环境或已隐藏时静默忽略
  }
}
