import { Browser } from '@capacitor/browser';
import { isNativePlatform } from './bridge';

export async function openExternalUrl(url: string): Promise<void> {
  if (!url) return;
  if (isNativePlatform()) {
    try {
      await Browser.open({ url });
      return;
    } catch {
      // 降级到 window.open
    }
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}
