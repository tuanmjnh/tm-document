import {
  addNotificationRecord,
  getKvValue,
  setKvValue,
  type AppNotification,
  type NotificationSettings,
} from '@/lib/cache/offline-db';

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  enabled: true,
  onJobComplete: true,
  onStyleIssues: true,
  onOfflineChange: true,
  autoReminderMinutes: 0,
};

type NotificationListener = (notif: AppNotification) => void;
const listeners = new Set<NotificationListener>();

export function subscribeInAppNotifications(cb: NotificationListener) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function getBrowserNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  const perm = await Notification.requestPermission();
  return perm;
}

export async function getNotificationSettings(): Promise<NotificationSettings> {
  return getKvValue<NotificationSettings>('notification_settings', DEFAULT_NOTIFICATION_SETTINGS);
}

export async function saveNotificationSettings(next: NotificationSettings): Promise<void> {
  await setKvValue('notification_settings', next);
}

export async function dispatchSmartNotification(params: {
  title: string;
  body: string;
  category: AppNotification['category'];
  targetView?: string;
  forcePush?: boolean;
}): Promise<AppNotification | null> {
  const settings = await getNotificationSettings();
  if (!settings.enabled && !params.forcePush) return null;

  if (!params.forcePush) {
    if (params.category === 'job' && !settings.onJobComplete) return null;
    if (params.category === 'style' && !settings.onStyleIssues) return null;
    if (params.category === 'offline' && !settings.onOfflineChange) return null;
  }

  const record = await addNotificationRecord({
    title: params.title,
    body: params.body,
    category: params.category,
    targetView: params.targetView,
  });

  // Notify in-app listeners (toasts + bell badge)
  listeners.forEach((cb) => cb(record));

  // Dispatch OS-level push via Service Worker if permission granted
  if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
    try {
      if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({
          type: 'SHOW_NOTIFICATION',
          payload: {
            title: params.title,
            body: params.body,
            url: params.targetView ? `/?view=${params.targetView}` : '/',
            tag: `tm-doc-${params.category}`,
          },
        });
      } else {
        new Notification(params.title, {
          body: params.body,
          icon: '/pwa-192x192.png',
          badge: '/favicon-32x32.png',
        });
      }
    } catch {
      // Fallback gracefully if OS notification blocked inside iframe
    }
  }

  return record;
}
