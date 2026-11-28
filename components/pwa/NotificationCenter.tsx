'use client';

import { useEffect, useState } from 'react';
import { Bell, Check, Trash2, BellRing, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  clearNotifications,
  listNotifications,
  markAllNotificationsRead,
  type AppNotification,
} from '@/lib/cache/offline-db';
import {
  dispatchSmartNotification,
  getBrowserNotificationPermission,
  requestBrowserNotificationPermission,
  subscribeInAppNotifications,
} from '@/lib/pwa/notifications';
import { Slideover } from '@/components/ui/Overlays';
import { useI18n } from '@/lib/i18n/I18nProvider';

export function NotificationCenter({
  onNavigate,
}: {
  onNavigate: (view: string) => void;
}) {
  const { t, dateLocale } = useI18n();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [toasts, setToasts] = useState<AppNotification[]>([]);
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>('default');

  const refresh = async () => {
    const list = await listNotifications();
    setItems(list);
  };

  useEffect(() => {
    let active = true;
    listNotifications()
      .then((list) => {
        if (!active) return;
        setItems(list);
        setPermission(getBrowserNotificationPermission());
      })
      .catch(() => undefined);

    const unsub = subscribeInAppNotifications((notif) => {
      setItems((prev) => [notif, ...prev]);
      setToasts((prev) => [notif, ...prev].slice(0, 3));
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((x) => x.id !== notif.id));
      }, 4500);
    });

    return () => {
      active = false;
      unsub();
    };
  }, []);

  const unreadCount = items.filter((n) => !n.read).length;

  const handleEnablePush = async () => {
    const perm = await requestBrowserNotificationPermission();
    setPermission(perm);
    if (perm === 'granted') {
      await dispatchSmartNotification({
        title: t.notifications.enabledTitle,
        body: t.notifications.enabledBody,
        category: 'system',
        forcePush: true,
      });
    }
  };

  const handleMarkAllRead = async () => {
    await markAllNotificationsRead();
    await refresh();
  };

  const handleClear = async () => {
    await clearNotifications();
    setItems([]);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="btn-glass relative h-8 w-8 p-0"
        aria-label={t.notifications.ariaOpen}
        aria-expanded={open}
      >
        <Bell className="h-3.5 w-3.5" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-medium text-white tabular-nums">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      <Slideover
        open={open}
        onClose={() => setOpen(false)}
        title={t.notifications.title}
        subtitle={
          unreadCount > 0 ? `${unreadCount} ${t.notifications.unread}` : t.notifications.allRead
        }
        widthClass="sm:max-w-md"
        footer={
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleMarkAllRead}
              disabled={items.length === 0 || unreadCount === 0}
              className="btn-glass h-7 px-2.5"
            >
              <Check className="h-3.5 w-3.5" />
              <span>{t.notifications.markAllRead}</span>
            </button>
            <button
              type="button"
              onClick={handleClear}
              disabled={items.length === 0}
              className="btn-glass-danger h-7 px-2.5"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{t.notifications.clearHistory}</span>
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          {permission === 'default' && (
            <div className="glass-surface flex items-center justify-between gap-3 rounded-lg p-3">
              <div className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 min-w-0">
                <BellRing className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <span>{t.notifications.enablePrompt}</span>
              </div>
              <button
                type="button"
                onClick={handleEnablePush}
                className="btn-glass-primary h-7 px-2.5 shrink-0"
              >
                {t.notifications.enableNow}
              </button>
            </div>
          )}

          {items.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
              {t.notifications.empty}
            </div>
          ) : (
            <div className="space-y-2">
              {items.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    if (n.targetView) onNavigate(n.targetView);
                    setOpen(false);
                  }}
                  className={`w-full rounded-lg border p-3 text-left transition-colors ${
                    !n.read
                      ? 'border-blue-500/30 bg-blue-50/50 dark:bg-blue-950/30 hover:bg-blue-50/80 dark:hover:bg-blue-950/45'
                      : 'border-slate-200/70 dark:border-white/[0.06] bg-white/50 dark:bg-slate-900/40 hover:bg-slate-100/70 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-900 dark:text-slate-100 line-clamp-1">
                      {n.title}
                    </span>
                    <span className="text-[11px] font-mono-tabular text-slate-400 shrink-0">
                      {new Date(n.createdAt).toLocaleTimeString(dateLocale, {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                    {n.body}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>
      </Slideover>

      {/* Live non-intrusive toast stack */}
      <div
        className="fixed bottom-20 lg:bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
        aria-live="polite"
      >
        <AnimatePresence>
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 14, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="glass-overlay pointer-events-auto flex items-start gap-3 rounded-lg p-3.5 shadow-xl"
            >
              <img
                src="/icon.svg"
                alt=""
                className="h-8 w-8 rounded-md shrink-0 mt-0.5"
                referrerPolicy="no-referrer"
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                  {toast.title}
                </p>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                  {toast.body}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((x) => x.id !== toast.id))}
                className="rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                aria-label={t.notifications.closeToast}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </>
  );
}
