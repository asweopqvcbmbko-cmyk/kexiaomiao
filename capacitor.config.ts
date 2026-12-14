import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'cn.luoyangcampus.hekehui',
  appName: '河科汇',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: false,
      backgroundColor: '#F2F2F7',
      androidSplashResourceName: 'splash',
      showSpinner: false,
    },
    LocalNotifications: {
      iconColor: '#007AFF',
    },
    CapacitorUpdater: {
      autoUpdate: false,
    },
  },
};

export default config;
