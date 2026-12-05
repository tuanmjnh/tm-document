'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  DownloadCloud,
  Info,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Star,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  createChromeLocalDefaultProvider,
  isChromeLocalProvider,
  type UserAiProvider,
} from '@/shared/providers/catalog';
import {
  downloadChromeModelById,
  downloadChromeModels,
  formatChromeAiError,
  formatChromeAvailabilityLabel,
  formatChromeDownloadStageLabel,
  formatChromeOverallStatusReason,
  getChromeAllModelsStatus,
  getChromeModelCatalogMeta,
  getChromeSystemReservedNote,
  type AllModelsStatusReport,
  type ChromeAIDownloadProgress,
  type ChromeAITaskType,
} from '@/lib/ai/chrome-ai-service';
import { saveAiProvider, setDefaultAiProvider } from '@/lib/cache/offline-db';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { BentoCard, CompactButton } from '@/components/ui/BasePage';

interface ChromeAiStatusCardProps {
  aiProviders: UserAiProvider[];
  onDataChanged: () => Promise<void>;
}

export function ChromeAiStatusCard({ aiProviders, onDataChanged }: ChromeAiStatusCardProps) {
  const { locale } = useI18n();
  const isEn = locale === 'en';

  const [report, setReport] = useState<AllModelsStatusReport | null>(null);
  const [checking, setChecking] = useState(true);
  const [downloadingAll, setDownloadingAll] = useState(false);
  const [progress, setProgress] = useState<ChromeAIDownloadProgress | null>(null);
  const [downloadingModelId, setDownloadingModelId] = useState<ChromeAITaskType | null>(null);
  const [modelProgressPct, setModelProgressPct] = useState<number>(0);
  const [savingProvider, setSavingProvider] = useState(false);

  const chromeProvider = aiProviders.find((p) => isChromeLocalProvider(p));

  const runHealthCheck = useCallback(async () => {
    setChecking(true);
    try {
      const nextReport = await getChromeAllModelsStatus();
      setReport(nextReport);
    } catch {
      setReport(null);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    getChromeAllModelsStatus()
      .then((nextReport) => {
        if (active) setReport(nextReport);
      })
      .catch(() => {
        if (active) setReport(null);
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const readyCount = report ? report.models.filter((m) => m.ready).length : 0;
  const totalCount = report ? report.models.length : 7;
  const browserSupported = report ? report.models.some((m) => m.supported) : false;

  const handleEnsureProviderSaved = async (makeDefault = false) => {
    setSavingProvider(true);
    try {
      const defaults = createChromeLocalDefaultProvider();
      const base = chromeProvider || defaults;
      const mergedModels = Array.from(new Set([...(base.models || []), ...defaults.models]));
      const updated: UserAiProvider = {
        ...base,
        models: mergedModels,
        selectedModel: base.selectedModel || 'gemini-nano',
        isActive: true,
        isDefault: makeDefault ? true : base.isDefault,
        health:
          report?.overallStatus === 'READY'
            ? {
                status: 'healthy',
                message: isEn
                  ? `Chrome Built-in AI ready (${readyCount}/${totalCount} models · 100% offline)`
                  : `Chrome Built-in AI sẵn sàng (${readyCount}/${totalCount} mô hình · 100% offline)`,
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

  const handleDownloadAllModels = async () => {
    setDownloadingAll(true);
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
            : 'Đã tải xong mô hình Chrome Built-in AI — sẵn sàng chạy 100% ngoại tuyến!'
        );
        if (!chromeProvider) {
          await handleEnsureProviderSaved(false);
        }
      } else {
        toast.message(
          formatChromeOverallStatusReason(
            finalStatus.overallStatus,
            finalStatus.browserSupported,
            locale
          )
        );
      }
    } catch (err) {
      toast.error(formatChromeAiError(err, locale));
    } finally {
      setDownloadingAll(false);
      setProgress(null);
    }
  };

  const handleDownloadSingleModel = async (taskId: ChromeAITaskType) => {
    if (downloadingAll || downloadingModelId) return;
    setDownloadingModelId(taskId);
    setModelProgressPct(0);
    const meta = getChromeModelCatalogMeta(taskId, locale);
    try {
      const entry = await downloadChromeModelById(taskId, (pct) => {
        setModelProgressPct(pct);
      });
      await runHealthCheck();
      if (entry?.ready) {
        toast.success(
          isEn
            ? `${meta.title} (${meta.estimatedSize}) is downloaded and ready!`
            : `Đã tải xong ${meta.title} (${meta.estimatedSize}) — sẵn sàng sử dụng!`
        );
      } else {
        toast.message(
          isEn
            ? `${meta.title} download initiated.`
            : `Đã bắt đầu tải ${meta.title}.`
        );
      }
    } catch (err) {
      toast.error(formatChromeAiError(err, locale));
    } finally {
      setDownloadingModelId(null);
      setModelProgressPct(0);
    }
  };

  const overallStatus = report?.overallStatus || 'UNSUPPORTED';
  const statusTone =
    overallStatus === 'READY'
      ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border-emerald-500/25'
      : overallStatus === 'NEEDS_DOWNLOAD' || overallStatus === 'DOWNLOADING'
      ? 'text-amber-700 dark:text-amber-300 bg-amber-500/10 border-amber-500/25'
      : 'text-slate-600 dark:text-slate-300 bg-slate-500/10 border-slate-400/25';

  const statusLabel =
    overallStatus === 'READY'
      ? isEn
        ? `Ready (${readyCount}/${totalCount} Offline)`
        : `Sẵn sàng (${readyCount}/${totalCount} Offline)`
      : overallStatus === 'NEEDS_DOWNLOAD'
      ? isEn
        ? 'Needs Model Download'
        : 'Cần tải mô hình về máy'
      : overallStatus === 'DOWNLOADING'
      ? isEn
        ? 'Downloading...'
        : 'Đang tải mô hình...'
      : isEn
      ? 'Browser Not Supported'
      : 'Trình duyệt chưa hỗ trợ';

  const busy = checking || downloadingAll || Boolean(downloadingModelId);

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
                  ? 'Chrome Built-in AI (Gemini Nano & Small Expert Models)'
                  : 'Chrome Built-in AI (Gemini Nano & Mô hình chuyên biệt cục bộ)'}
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
                ? 'Zero API key, $0 cost, zero data leaving your device. Includes Gemini Nano (~4 GB) plus lightweight Small Expert Models (30–300 MB) that you can download individually.'
                : 'Không cần API key, miễn phí hoàn toàn, dữ liệu tài liệu & hợp đồng không rời khỏi máy. Hỗ trợ Gemini Nano (~4 GB) cùng 6 mô hình chuyên biệt nhỏ (30–300 MB) có thể tải riêng lẻ từng mô hình.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <CompactButton
            type="button"
            variant="secondary"
            size="sm"
            disabled={busy}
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
              disabled={downloadingAll || Boolean(downloadingModelId)}
              onClick={() => void handleDownloadAllModels()}
            >
              {downloadingAll ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <DownloadCloud className="h-3.5 w-3.5" />
              )}
              <span>
                {downloadingAll
                  ? `${progress?.overallPercent ?? 0}%`
                  : isEn
                  ? 'Download Gemini Nano + vi↔en'
                  : 'Tải Gemini Nano + vi↔en'}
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

      {downloadingAll && progress && (
        <div className="rounded-md border border-blue-500/20 bg-blue-500/5 p-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-200">
            <span className="truncate">
              {formatChromeDownloadStageLabel(progress.stage, locale)}
            </span>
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

      {report && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
            {report.models.map((entry) => {
              const meta = getChromeModelCatalogMeta(entry.id, locale);
              const avail = entry.status;
              const isThisDownloading = downloadingModelId === entry.id;
              const dotClass =
                avail === 'available'
                  ? 'bg-emerald-500'
                  : avail === 'downloadable' || avail === 'downloading'
                  ? 'bg-amber-500'
                  : 'bg-slate-400 dark:bg-slate-600';
              const availText = formatChromeAvailabilityLabel(avail, locale);
              const langsText =
                entry.supportedLanguages.includes('*')
                  ? isEn
                    ? 'All major languages'
                    : 'Đa ngôn ngữ'
                  : entry.supportedLanguages.join(', ');

              return (
                <div
                  key={entry.id}
                  className="rounded-md border border-slate-200/80 dark:border-slate-800/80 bg-white/60 dark:bg-slate-900/40 p-2.5 min-w-0 flex flex-col justify-between gap-2"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-start justify-between gap-1.5 min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className={`h-2 w-2 rounded-full shrink-0 ${dotClass}`} />
                        <span className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                          {meta.title}
                        </span>
                      </div>
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] border ${
                          entry.modelCategory === 'foundation'
                            ? 'border-blue-500/25 bg-blue-500/10 text-blue-700 dark:text-blue-300'
                            : 'border-slate-300/70 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {meta.categoryLabel}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                      <span className="truncate" title={entry.internalModelName}>
                        {entry.internalModelName}
                      </span>
                      <span className="text-slate-400 dark:text-slate-600">·</span>
                      <span className="shrink-0 text-slate-700 dark:text-slate-300">
                        {entry.estimatedSize}
                      </span>
                    </div>

                    <p
                      className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400 line-clamp-3"
                      title={meta.note}
                    >
                      {meta.note}
                    </p>
                  </div>

                  <div className="space-y-1.5 pt-1 border-t border-slate-200/60 dark:border-slate-800/60">
                    {entry.id === 'translator' && (
                      <div className="flex items-center justify-between gap-1 text-[10px] font-mono-tabular text-slate-500 dark:text-slate-400">
                        <span>
                          vi→en: {formatChromeAvailabilityLabel(report.translatorPairs.viToEn, locale)}
                        </span>
                        <span>
                          en→vi: {formatChromeAvailabilityLabel(report.translatorPairs.enToVi, locale)}
                        </span>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="text-[11px] text-slate-500 dark:text-slate-400 truncate"
                        title={langsText}
                      >
                        {availText} · {langsText}
                      </span>

                      {(entry.needsDownload || entry.downloading) && (
                        <CompactButton
                          type="button"
                          variant="secondary"
                          size="xs"
                          disabled={downloadingAll || Boolean(downloadingModelId)}
                          onClick={() => void handleDownloadSingleModel(entry.id)}
                          className="shrink-0"
                        >
                          {isThisDownloading ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Download className="h-3 w-3" />
                          )}
                          <span className="font-mono-tabular">
                            {isThisDownloading
                              ? `${modelProgressPct}%`
                              : isEn
                              ? 'Download'
                              : 'Tải lẻ'}
                          </span>
                        </CompactButton>
                      )}
                    </div>

                    {isThisDownloading && (
                      <div className="h-1 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-blue-600 transition-all duration-200"
                          style={{ width: `${Math.min(100, Math.max(4, modelProgressPct))}%` }}
                        />
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {report.systemModels && report.systemModels.length > 0 && (
            <div className="space-y-2">
              {report.systemModels.map((sysModel) => {
                const sysInfo = getChromeSystemReservedNote(sysModel, locale);
                return (
                  <div
                    key={sysModel.id}
                    className="flex items-start gap-2.5 rounded-md border border-slate-200/80 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-900/50 px-3 py-2 text-xs text-slate-600 dark:text-slate-300"
                  >
                    <Lock className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400 shrink-0 mt-0.5" />
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {sysInfo.title}
                        </span>
                        <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                          {sysModel.internalModelName} · {sysModel.estimatedSize}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded border border-slate-300/70 dark:border-slate-700 bg-white/70 dark:bg-slate-800/70 px-1.5 py-0.5 text-[10px] text-slate-600 dark:text-slate-300">
                          <Info className="h-2.5 w-2.5" />
                          <span>{sysInfo.badge}</span>
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                        {sysInfo.note}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {!checking && overallStatus === 'UNSUPPORTED' && (
        <div className="flex items-start gap-2 rounded-md border border-slate-200/80 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-900/50 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
          <Sparkles className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p>{formatChromeOverallStatusReason(overallStatus, browserSupported, locale)}</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isEn
                ? 'On other browsers (Safari, Firefox, mobile), TM Document seamlessly uses your Cloud AI (Gemini/OpenAI/Anthropic) or local Ollama providers.'
                : 'Trên trình duyệt khác (Safari, Firefox, di động), TM Document vẫn hoạt động bình thường qua Gemini Cloud, OpenAI/Anthropic hoặc Ollama cục bộ.'}
            </p>
          </div>
        </div>
      )}
    </BentoCard>
  );
}
