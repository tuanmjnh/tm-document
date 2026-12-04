'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  DownloadCloud,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Star,
  AlertTriangle,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  createChromeLocalDefaultProvider,
  isChromeLocalProvider,
  type UserAiProvider,
} from '@/shared/providers/catalog';
import {
  downloadChromeModels,
  formatChromeAiError,
  getChromeSystemHealth,
  type ChromeAIDownloadProgress,
  type ChromeAITaskType,
  type SystemHealthReport,
} from '@/lib/ai/chrome-ai-service';
import { saveAiProvider, setDefaultAiProvider } from '@/lib/cache/offline-db';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { BentoCard, CompactButton } from '@/components/ui/BasePage';

interface ChromeAiStatusCardProps {
  aiProviders: UserAiProvider[];
  onDataChanged: () => Promise<void>;
}

const TASK_META: Array<{
  key: ChromeAITaskType;
  labelVi: string;
  labelEn: string;
  descVi: string;
  descEn: string;
}> = [
  {
    key: 'language-model',
    labelVi: 'Gemini Nano',
    labelEn: 'Gemini Nano',
    descVi: 'Chat & Trợ lý AI',
    descEn: 'Chat & Assistant',
  },
  {
    key: 'translator',
    labelVi: 'Dịch vi ↔ en',
    labelEn: 'Translator vi ↔ en',
    descVi: 'Dịch giữ nguyên {{biến}}',
    descEn: 'Preserves {{vars}}',
  },
  {
    key: 'summarizer',
    labelVi: 'Tóm tắt nhanh',
    labelEn: 'Summarizer',
    descVi: 'Small Expert Model',
    descEn: 'Small Expert Model',
  },
  {
    key: 'rewriter',
    labelVi: 'Viết lại văn phong',
    labelEn: 'Rewriter',
    descVi: 'Chỉnh trang trọng',
    descEn: 'Formal polish',
  },
  {
    key: 'proofreader',
    labelVi: 'Soát lỗi chính tả',
    labelEn: 'Proofreader',
    descVi: 'Kiểm tra cục bộ',
    descEn: 'Local spellcheck',
  },
  {
    key: 'writer',
    labelVi: 'Soạn thảo',
    labelEn: 'Writer',
    descVi: 'Tạo nháp nhanh',
    descEn: 'Quick draft',
  },
];

export function ChromeAiStatusCard({ aiProviders, onDataChanged }: ChromeAiStatusCardProps) {
  const { locale } = useI18n();
  const isEn = locale === 'en';

  const [health, setHealth] = useState<SystemHealthReport | null>(null);
  const [checking, setChecking] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState<ChromeAIDownloadProgress | null>(null);
  const [savingProvider, setSavingProvider] = useState(false);

  const chromeProvider = aiProviders.find((p) => isChromeLocalProvider(p));

  const runHealthCheck = useCallback(async () => {
    setChecking(true);
    try {
      const report = await getChromeSystemHealth();
      setHealth(report);
    } catch {
      setHealth(null);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    getChromeSystemHealth()
      .then((report) => {
        if (active) setHealth(report);
      })
      .catch(() => {
        if (active) setHealth(null);
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleEnsureProviderSaved = async (makeDefault = false) => {
    setSavingProvider(true);
    try {
      const base = chromeProvider || createChromeLocalDefaultProvider();
      const updated: UserAiProvider = {
        ...base,
        isActive: true,
        isDefault: makeDefault ? true : base.isDefault,
        health:
          health?.overallStatus === 'READY'
            ? {
                status: 'healthy',
                message: isEn
                  ? `Chrome Built-in AI ready (${health.readyTasks.length}/7 APIs · 100% offline)`
                  : `Chrome Built-in AI sẵn sàng (${health.readyTasks.length}/7 API · 100% offline)`,
                checkedAt: new Date().toISOString(),
              }
            : base.health,
      };
      await saveAiProvider(updated);
      if (makeDefault) {
        await setDefaultAiProvider(updated.id);
      }
      await onDataChanged();
      toast.success(
        makeDefault
          ? isEn
            ? 'Chrome Built-in AI set as default provider.'
            : 'Đã đặt Chrome Built-in AI làm nhà cung cấp mặc định.'
          : isEn
          ? 'Chrome Built-in AI added to your providers.'
          : 'Đã bật nhà cung cấp Chrome Built-in AI (Gemini Nano).'
      );
    } finally {
      setSavingProvider(false);
    }
  };

  const handleDownloadModels = async () => {
    setDownloading(true);
    setProgress(null);
    try {
      const finalStatus = await downloadChromeModels((p) => {
        setProgress(p);
      });
      await runHealthCheck();
      if (finalStatus.overallStatus === 'READY') {
        toast.success(
          isEn
            ? 'Chrome Built-in AI models downloaded and ready offline!'
            : 'Đã tải xong model Chrome Built-in AI — sẵn sàng chạy 100% ngoại tuyến!'
        );
        if (!chromeProvider) {
          await handleEnsureProviderSaved(false);
        }
      } else {
        toast.message(
          finalStatus.reason ||
            (isEn
              ? 'Model download initiated. Check back shortly.'
              : 'Đã khởi tạo tải model. Vui lòng kiểm tra lại sau giây lát.')
        );
      }
    } catch (err) {
      toast.error(formatChromeAiError(err));
    } finally {
      setDownloading(false);
      setProgress(null);
    }
  };

  const overallStatus = health?.overallStatus || 'UNSUPPORTED';
  const statusTone =
    overallStatus === 'READY'
      ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border-emerald-500/25'
      : overallStatus === 'NEEDS_DOWNLOAD' || overallStatus === 'DOWNLOADING'
      ? 'text-amber-700 dark:text-amber-300 bg-amber-500/10 border-amber-500/25'
      : 'text-slate-600 dark:text-slate-300 bg-slate-500/10 border-slate-400/25';

  const statusLabel =
    overallStatus === 'READY'
      ? isEn
        ? 'Ready (100% Offline)'
        : 'Sẵn sàng (100% Offline)'
      : overallStatus === 'NEEDS_DOWNLOAD'
      ? isEn
        ? 'Needs Model Download'
        : 'Cần tải model về máy'
      : overallStatus === 'DOWNLOADING'
      ? isEn
        ? 'Downloading...'
        : 'Đang tải model...'
      : isEn
      ? 'Browser Not Supported'
      : 'Trình duyệt chưa hỗ trợ';

  return (
    <BentoCard bodyClassName="space-y-3.5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="h-9 w-9 rounded-md bg-emerald-600/12 border border-emerald-600/20 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
            <Cpu className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100">
                {isEn
                  ? 'Chrome Built-in AI (On-Device Gemini Nano)'
                  : 'Chrome Built-in AI (Gemini Nano cục bộ trên máy)'}
              </h2>
              <span
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-normal ${statusTone}`}
              >
                {checking ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : overallStatus === 'READY' ? (
                  <CheckCircle2 className="h-3 w-3" />
                ) : overallStatus === 'NEEDS_DOWNLOAD' || overallStatus === 'DOWNLOADING' ? (
                  <AlertTriangle className="h-3 w-3" />
                ) : (
                  <ShieldCheck className="h-3 w-3" />
                )}
                <span>{checking ? (isEn ? 'Checking...' : 'Đang kiểm tra...') : statusLabel}</span>
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              {isEn
                ? 'Zero API key, $0 cost, zero data leaving your device. Runs Vietnamese ↔ English pipeline, proofreading, summarization, translation, and offline fallback automatically.'
                : 'Không cần API key, miễn phí hoàn toàn, dữ liệu tài liệu & hợp đồng không rời khỏi máy. Hỗ trợ tự động vi ↔ en, tóm tắt, viết lại, soát lỗi, dịch giữ nguyên {{biến}} và chạy dự phòng khi mất mạng.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <CompactButton
            type="button"
            variant="secondary"
            size="sm"
            disabled={checking || downloading}
            onClick={() => void runHealthCheck()}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
            <span>{isEn ? 'Recheck' : 'Kiểm tra lại'}</span>
          </CompactButton>

          {(overallStatus === 'NEEDS_DOWNLOAD' || overallStatus === 'DOWNLOADING') && (
            <CompactButton
              type="button"
              variant="primary"
              size="sm"
              disabled={downloading}
              onClick={() => void handleDownloadModels()}
            >
              {downloading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <DownloadCloud className="h-3.5 w-3.5" />
              )}
              <span>
                {downloading
                  ? `${progress?.overallPercent ?? 0}%`
                  : isEn
                  ? 'Download Chrome AI'
                  : 'Tải model Chrome AI'}
              </span>
            </CompactButton>
          )}

          {!chromeProvider ? (
            <CompactButton
              type="button"
              variant="secondary"
              size="sm"
              disabled={savingProvider}
              onClick={() => void handleEnsureProviderSaved(false)}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{isEn ? 'Enable Provider' : 'Thêm vào danh sách'}</span>
            </CompactButton>
          ) : overallStatus === 'READY' && !chromeProvider.isDefault ? (
            <CompactButton
              type="button"
              variant="primary"
              size="sm"
              disabled={savingProvider}
              onClick={() => void handleEnsureProviderSaved(true)}
            >
              <Star className="h-3.5 w-3.5" />
              <span>{isEn ? 'Set as Default' : 'Đặt làm mặc định'}</span>
            </CompactButton>
          ) : null}
        </div>
      </div>

      {downloading && progress && (
        <div className="rounded-md border border-blue-500/20 bg-blue-500/5 p-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-200">
            <span className="truncate">{progress.label}</span>
            <span className="font-mono-tabular shrink-0">{progress.overallPercent}%</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-blue-600 transition-all duration-200"
              style={{ width: `${Math.min(100, Math.max(2, progress.overallPercent))}%` }}
            />
          </div>
        </div>
      )}

      {health && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {TASK_META.map((item) => {
            const task = health.tasks[item.key];
            const avail = task?.availability || 'unavailable';
            const dotClass =
              avail === 'available'
                ? 'bg-emerald-500'
                : avail === 'downloadable' || avail === 'downloading'
                ? 'bg-amber-500'
                : 'bg-slate-400 dark:bg-slate-600';
            const availText =
              avail === 'available'
                ? isEn
                  ? 'Ready'
                  : 'Sẵn sàng'
                : avail === 'downloadable'
                ? isEn
                  ? 'Downloadable'
                  : 'Có thể tải'
                : avail === 'downloading'
                ? isEn
                  ? 'Downloading'
                  : 'Đang tải'
                : isEn
                ? 'Unavailable'
                : 'Chưa hỗ trợ';

            return (
              <div
                key={item.key}
                className="rounded-md border border-slate-200/80 dark:border-slate-800/80 bg-white/60 dark:bg-slate-900/40 px-2.5 py-2 min-w-0"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className={`h-2 w-2 rounded-full shrink-0 ${dotClass}`} />
                  <span className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                    {isEn ? item.labelEn : item.labelVi}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {availText}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {!checking && overallStatus === 'UNSUPPORTED' && (
        <div className="flex items-start gap-2 rounded-md border border-slate-200/80 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-900/50 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
          <Sparkles className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
          <span>
            {isEn
              ? 'Chrome Built-in AI requires desktop Chrome 138+ with Gemini Nano enabled. On other browsers (Safari, Firefox, mobile), TM Document seamlessly uses your Cloud AI (Gemini/OpenAI/Anthropic) or local Ollama providers.'
              : 'Chrome Built-in AI hoạt động trên Chrome Desktop 138+ có bật Gemini Nano. Trên trình duyệt khác (Safari, Firefox, di động), TM Document vẫn hoạt động bình thường qua Gemini Cloud, OpenAI/Anthropic hoặc Ollama cục bộ.'}
          </span>
        </div>
      )}
    </BentoCard>
  );
}
