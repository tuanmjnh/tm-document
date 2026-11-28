'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useI18n } from '@/lib/i18n/I18nProvider';

export function PWASplashScreen({ ready }: { ready: boolean }) {
  const { t } = useI18n();
  const reducedMotion = useReducedMotion();
  const [visible, setVisible] = useState(true);
  const [progress, setProgress] = useState(18);

  useEffect(() => {
    if (typeof window !== 'undefined' && sessionStorage.getItem('tm_doc_splash_done')) {
      const immediate = window.setTimeout(() => setVisible(false), 0);
      return () => window.clearTimeout(immediate);
    }

    const t1 = window.setTimeout(() => setProgress(64), 160);
    const t2 = window.setTimeout(() => setProgress(100), 420);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const minDelay = reducedMotion ? 120 : 580;
    const timer = window.setTimeout(() => {
      setVisible(false);
      if (typeof window !== 'undefined') {
        sessionStorage.setItem('tm_doc_splash_done', '1');
      }
    }, minDelay);
    return () => window.clearTimeout(timer);
  }, [ready, reducedMotion]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="tm-pwa-splash"
          initial={{ opacity: 1 }}
          exit={{
            opacity: 0,
            transition: { duration: reducedMotion ? 0.1 : 0.3, ease: [0.16, 1, 0.3, 1] },
          }}
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#090D16] text-white select-none"
          role="status"
          aria-label="Loading TM Document"
        >
          <motion.div
            initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: 12, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-col items-center gap-6 px-6 text-center"
          >
            <motion.img
              src="/icon.svg"
              alt="TM Document"
              className="h-20 w-20 rounded-xl shadow-2xl shadow-blue-950/60"
              referrerPolicy="no-referrer"
              animate={reducedMotion ? undefined : { scale: [1, 1.03, 1] }}
              transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
            />

            <div className="space-y-1.5">
              <h1 className="text-sm sm:text-base font-medium tracking-tight text-white">TM Document</h1>
              <p className="text-sm text-slate-400">{t.pwa.splashSubtitle}</p>
            </div>

            <div className="w-56 space-y-2">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <motion.div
                  className="h-full rounded-full bg-blue-500"
                  initial={{ width: '12%' }}
                  animate={{ width: `${progress}%` }}
                  transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono-tabular text-slate-400">
                <span>{t.pwa.splashLoading}</span>
                <span>{progress}%</span>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
