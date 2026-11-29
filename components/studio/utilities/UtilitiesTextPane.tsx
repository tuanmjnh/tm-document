'use client';

import type { ReactNode } from 'react';
import { useMemo } from 'react';
import { countStats } from '@tuanmjnh/tm-core';
import { ClipboardPaste, Copy, Download, X } from 'lucide-react';
import { toast } from 'sonner';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { CompactButton } from '@/components/ui/BasePage';
import { TextArea } from '@/components/ui/FormControls';

export interface UtilitiesTextPaneProps {
  label: string;
  value: string;
  onChange?: (next: string) => void;
  placeholder?: string;
  rows?: number;
  readOnly?: boolean;
  allowDownload?: boolean;
  allowCopy?: boolean;
  allowPaste?: boolean;
  allowClear?: boolean;
  showBadge?: boolean;
  showStats?: boolean;
  maxLength?: number;
  headerExtra?: ReactNode;
  headerActions?: ReactNode;
  footer?: ReactNode;
}

export function UtilitiesTextPane({
  label,
  value,
  onChange,
  placeholder = '',
  rows = 7,
  readOnly = false,
  allowDownload = false,
  allowCopy = true,
  allowPaste = true,
  allowClear = true,
  showBadge = true,
  showStats = false,
  maxLength = 100_000,
  headerExtra,
  headerActions,
  footer,
}: UtilitiesTextPaneProps) {
  const { t } = useI18n();
  const stats = useMemo(() => countStats(value || ''), [value]);

  const handleCopy = async () => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      toast.success(t.utilities.copiedToast);
    } catch {
      toast.error(t.utilities.copyFailedToast);
    }
  };

  const handlePaste = async () => {
    if (readOnly || !onChange) return;
    try {
      const text = await navigator.clipboard.readText();
      onChange(text.slice(0, maxLength));
    } catch {
      toast.error(t.utilities.copyFailedToast);
    }
  };

  const handleDownload = () => {
    if (!value) return;
    const blob = new Blob([value], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tm-text-${Date.now()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="glass-surface rounded-lg flex flex-col min-h-0 overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-slate-200/70 dark:border-white/[0.06] bg-slate-50/70 dark:bg-slate-900/40 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-medium text-slate-700 dark:text-slate-200 truncate">
            {label}
          </span>
          {showBadge && (
            <span
              className={`shrink-0 rounded-md px-1.5 py-0.5 font-mono-tabular text-[10px] border ${
                readOnly
                  ? 'border-blue-500/20 bg-blue-500/10 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200/80 dark:border-white/[0.08] bg-white/70 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400'
              }`}
            >
              {stats.chars.toLocaleString()} {t.utilities.text.stats.chars}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {headerExtra}
          {!readOnly && allowPaste && (
            <CompactButton
              type="button"
              variant="ghost"
              size="xs"
              onClick={handlePaste}
              title={t.utilities.text.paste}
              aria-label={t.utilities.text.paste}
            >
              <ClipboardPaste className="h-3.5 w-3.5" />
            </CompactButton>
          )}
          {value && allowCopy && (
            <CompactButton
              type="button"
              variant="ghost"
              size="xs"
              onClick={handleCopy}
              title={t.utilities.text.copy}
              aria-label={t.utilities.text.copy}
            >
              <Copy className="h-3.5 w-3.5" />
            </CompactButton>
          )}
          {!readOnly && value && allowClear && onChange && (
            <CompactButton
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => onChange('')}
              title={t.utilities.text.clear}
              aria-label={t.utilities.text.clear}
            >
              <X className="h-3.5 w-3.5" />
            </CompactButton>
          )}
          {value && allowDownload && (
            <CompactButton
              type="button"
              variant="ghost"
              size="xs"
              onClick={handleDownload}
              title={t.utilities.text.download}
              aria-label={t.utilities.text.download}
            >
              <Download className="h-3.5 w-3.5" />
            </CompactButton>
          )}
          {headerActions}
        </div>
      </div>

      <div className={`p-3 flex-1 flex flex-col min-h-0 ${readOnly ? 'bg-slate-50/30 dark:bg-slate-950/30' : ''}`}>
        <TextArea
          value={value}
          onChange={(e) => onChange?.(e.target.value)}
          placeholder={placeholder}
          readOnly={readOnly}
          rows={rows}
          maxLength={maxLength}
          showCount={false}
          containerClassName="flex-1"
          className="flex-1 min-h-[150px] resize-y font-mono text-xs leading-relaxed"
        />
      </div>

      {(footer || showStats) && (
        <div className="px-3.5 py-2 border-t border-slate-200/70 dark:border-white/[0.06] bg-slate-50/60 dark:bg-slate-950/40 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400 shrink-0">
          {footer ?? (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <span>
                  {stats.words.toLocaleString()} {t.utilities.text.stats.words}
                </span>
                <span>
                  {stats.lines.toLocaleString()} {t.utilities.text.stats.lines}
                </span>
                <span>
                  {stats.paragraphs.toLocaleString()} {t.utilities.text.stats.paragraphs}
                </span>
              </div>
              <span>
                ~{stats.readingTimeMinutes}m {t.utilities.text.stats.readingTime}
              </span>
            </>
          )}
        </div>
      )}
    </div>
  );
}
