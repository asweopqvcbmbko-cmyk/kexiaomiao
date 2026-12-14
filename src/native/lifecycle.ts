import { App } from '@capacitor/app';
import { isNativePlatform } from './bridge';

export function registerNativeLifecycle(options: {
  onResumeSync: () => void;
  onBackNavigate?: () => boolean;
}): () => void {
  if (!isNativePlatform()) {
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        options.onResumeSync();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }

  const stateHandlePromise = App.addListener('appStateChange', ({ isActive }) => {
    if (isActive) {
      options.onResumeSync();
    }
  });

  const backHandlePromise = App.addListener('backButton', ({ canGoBack }) => {
    if (options.onBackNavigate && options.onBackNavigate()) {
      return;
    }
    if (canGoBack) {
      window.history.back();
    } else {
      void App.exitApp();
    }
  });

  return () => {
    void stateHandlePromise.then((h) => h.remove());
    void backHandlePromise.then((h) => h.remove());
  };
}
