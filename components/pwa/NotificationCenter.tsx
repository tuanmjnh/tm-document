'use client';

import { useEffect, useRef, useState } from 'react';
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
  const rootRef = useRef<HTMLDivElement>(null);

  const refresh = async () => {
    const list = await listNotifications();
    setItems(list);
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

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
      <div ref={rootRef} className="relative">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white/75 dark:bg-slate-900/75 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition-colors"
          aria-label={t.notifications.ariaOpen}
          aria-expanded={open}
        >
          <Bell className="h-4 w-4" />
          {unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-semibold text-white tabular-nums">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>

        <AnimatePresence>
          {open && (
            <motion.div
              initial={{ opacity: 0, y: 6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.98 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="glass-overlay absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl shadow-2xl z-40 overflow-hidden"
            >
              <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-slate-800/80 px-4 py-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {t.notifications.title}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {unreadCount > 0
                      ? `${unreadCount} ${t.notifications.unread}`
                      : t.notifications.allRead}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100"
                    title={t.notifications.markAllRead}
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleClear}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-red-600"
                    title={t.notifications.clearHistory}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {permission === 'default' && (
                <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800/80 bg-slate-100/80 dark:bg-slate-800/70 px-4 py-2.5">
                  <div className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
                    <BellRing className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    <span>{t.notifications.enablePrompt}</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleEnablePush}
                    className="rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
                  >
                    {t.notifications.enableNow}
                  </button>
                </div>
              )}

              <div className="max-h-80 overflow-y-auto divide-y divide-slate-200/60 dark:divide-slate-800/70">
                {items.length === 0 ? (
                  <div className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    {t.notifications.empty}
                  </div>
                ) : (
                  items.slice(0, 20).map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        if (n.targetView) onNavigate(n.targetView);
                        setOpen(false);
                      }}
                      className={`w-full text-left px-4 py-3 hover:bg-slate-100/60 dark:hover:bg-slate-800/60 transition-colors ${
                        !n.read ? 'bg-blue-50/50 dark:bg-blue-950/30' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 line-clamp-1">
                          {n.title}
                        </span>
                        <span className="text-[11px] font-mono-tabular text-slate-400 shrink-0">
                          {new Date(n.createdAt).toLocaleTimeString(dateLocale, {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                        {n.body}
                      </p>
                    </button>
                  ))
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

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
              className="glass-overlay pointer-events-auto flex items-start gap-3 rounded-2xl p-3.5 shadow-xl"
            >
              <img
                src="/icon.svg"
                alt=""
                className="h-8 w-8 rounded-lg shrink-0 mt-0.5"
                referrerPolicy="no-referrer"
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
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
