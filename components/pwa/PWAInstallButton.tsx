'use client';

import { useState } from 'react';
import { Download, Share, CheckCircle2, Smartphone } from 'lucide-react';
import { usePWAInstall } from '@/hooks/usePWAInstall';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { Modal } from '@/components/ui/Overlays';

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const { t } = useI18n();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    if (compact) return null;
    return (
      <div className="flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400">
        <CheckCircle2 className="h-4 w-4 shrink-0" />
        <span>{t.pwa.installed}</span>
      </div>
    );
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={
          compact
            ? 'inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/75 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-white dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0'
            : 'inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0'
        }
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span>
          {isInstallable ? t.pwa.installApp : isIOS ? t.pwa.installIos : t.pwa.installPwa}
        </span>
      </button>

      <Modal
        open={showGuide}
        onClose={() => setShowGuide(false)}
        title={t.pwa.guideTitle}
        subtitle={t.pwa.guideSub}
        footer={
          <button
            type="button"
            onClick={() => setShowGuide(false)}
            className="rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2 text-xs font-medium text-white dark:text-slate-900 hover:opacity-90 transition-opacity"
          >
            {t.common.understand}
          </button>
        }
      >
        <div className="space-y-3 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
          {isIOS ? (
            <ol className="space-y-2 list-decimal pl-5">
              <li className="flex items-start gap-1.5">
                <Share className="h-3.5 w-3.5 mt-0.5 text-blue-600 shrink-0" />
                <span>{t.pwa.iosStep1}</span>
              </li>
              <li>{t.pwa.iosStep2}</li>
              <li>{t.pwa.iosStep3}</li>
            </ol>
          ) : (
            <div className="space-y-2.5">
              <p className="flex items-start gap-2">
                <Smartphone className="h-4 w-4 mt-0.5 text-blue-600 shrink-0" />
                <span>{t.pwa.desktopHint}</span>
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {t.pwa.previewHint}
              </p>
            </div>
          )}
        </div>
      </Modal>
    </>
  );
}
