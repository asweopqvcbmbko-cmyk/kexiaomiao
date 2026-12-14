import { LocalNotifications } from '@capacitor/local-notifications';
import type { SyncDiffResult } from '../api/catalogClient';
import { isNativeAndroid, isNativePlatform } from './bridge';

const CHANNEL_ID = 'hekehui_updates';
let channelReady = false;

export async function requestNotificationPermission(): Promise<boolean> {
  if (!isNativePlatform()) {
    if ('Notification' in window) {
      const perm = await Notification.requestPermission();
      return perm === 'granted';
    }
    return false;
  }

  try {
    const status = await LocalNotifications.checkPermissions();
    if (status.display === 'granted') return true;
    const requested = await LocalNotifications.requestPermissions();
    return requested.display === 'granted';
  } catch {
    return false;
  }
}

async function ensureChannel(): Promise<void> {
  if (channelReady || !isNativeAndroid()) return;
  try {
    await LocalNotifications.createChannel({
      id: CHANNEL_ID,
      name: '河科汇内容更新',
      description: '当有新的校园公告或学习资料同步到达时提醒',
      importance: 4,
      visibility: 1,
    });
    channelReady = true;
  } catch {
    // ignore
  }
}

export async function notifySimpleMessage(title: string, body: string): Promise<void> {
  if (!isNativePlatform()) {
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(title, { body });
    }
    return;
  }

  try {
    const status = await LocalNotifications.checkPermissions();
    if (status.display !== 'granted') return;
    await ensureChannel();
    await LocalNotifications.schedule({
      notifications: [
        {
          id: Math.floor((Date.now() + 7) % 2_000_000_000),
          title,
          body,
          channelId: CHANNEL_ID,
          schedule: { at: new Date(Date.now() + 250) },
        },
      ],
    });
  } catch {
    // ignore
  }
}

export async function notifyCatalogDiff(diff: SyncDiffResult): Promise<void> {
  const annCount = diff.newAnnouncements.length;
  const resCount = diff.newResources.length;
  if (annCount === 0 && resCount === 0) return;

  const title =
    annCount > 0 && resCount > 0
      ? `河科汇更新：${annCount} 条新公告 · ${resCount} 份新资料`
      : annCount > 0
        ? `新校园公告：${diff.newAnnouncements[0]?.title ?? '点击查看'}`
        : `新学习资料：${diff.newResources[0]?.title ?? '点击查看'}`;

  const body =
    annCount > 0
      ? diff.newAnnouncements[0]?.summary ?? '已为你同步最新校内公告与资料目录。'
      : diff.newResources[0]?.summary ?? '已为你同步最新学科复习资料。';

  if (!isNativePlatform()) {
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(title, { body });
    }
    return;
  }

  try {
    const status = await LocalNotifications.checkPermissions();
    if (status.display !== 'granted') return;
    await ensureChannel();
    await LocalNotifications.schedule({
      notifications: [
        {
          id: Math.floor(Date.now() % 2_000_000_000),
          title,
          body,
          channelId: CHANNEL_ID,
          schedule: { at: new Date(Date.now() + 250) },
        },
      ],
    });
  } catch {
    // 推送失败不影响主流程
  }
}
