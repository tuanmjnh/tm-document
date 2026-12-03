'use client';

import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  AlertTriangle,
  BookPlus,
  Check,
  CheckCheck,
  EyeOff,
  Info,
  SpellCheck2,
  X,
} from 'lucide-react';
import { CompactButton } from '@/components/ui/BasePage';
import { AppSelect } from '@/components/ui/select';
import type {
  InlineSpellIssue,
  InlineSpellLangMode,
} from '@/components/studio/editor/tiptap-spellcheck';

export interface ActiveInlineSpellPopup {
  issue: InlineSpellIssue;
  rect: { top: number; bottom: number; left: number; width: number };
}

interface TiptapInlineSpellPopoverProps {
  active: ActiveInlineSpellPopup | null;
  isEn: boolean;
  onApply: (issue: InlineSpellIssue, replacement: string) => void;
  onIgnore: (issue: InlineSpellIssue) => void;
  onAddToDictionary: (word: string) => void;
  onClose: () => void;
}

export function TiptapInlineSpellPopover({
  active,
  isEn,
  onApply,
  onIgnore,
  onAddToDictionary,
  onClose,
}: TiptapInlineSpellPopoverProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!active) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const handleMouseDown = (e: MouseEvent) => {
      if (cardRef.current && !cardRef.current.contains(e.target as Node)) {
        const targetEl = e.target as HTMLElement | null;
        if (targetEl?.closest?.('[data-spell-issue-id]')) return;
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('mousedown', handleMouseDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('mousedown', handleMouseDown);
    };
  }, [active, onClose]);

  if (!active || typeof document === 'undefined') return null;

  const { issue, rect } = active;
  const POPOVER_W = 296;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 768;

  const left = Math.max(12, Math.min(rect.left, vw - POPOVER_W - 12));
  const openAbove = rect.bottom + 210 > vh && rect.top > 210;
  const top = openAbove ? Math.max(12, rect.top - 8) : Math.min(vh - 180, rect.bottom + 6);

  const SeverityIcon =
    issue.severity === 'error'
      ? AlertCircle
      : issue.severity === 'warning'
      ? AlertTriangle
      : Info;

  const severityColor =
    issue.severity === 'error'
      ? 'text-red-600 dark:text-red-400'
      : issue.severity === 'warning'
      ? 'text-amber-600 dark:text-amber-400'
      : 'text-blue-600 dark:text-blue-400';

  const cleanWord = issue.original.trim();
  const canAddDict =
    cleanWord.length >= 2 &&
    cleanWord.length <= 40 &&
    issue.category !== 'spacing' &&
    issue.category !== 'punctuation';

  return createPortal(
    <div
      ref={cardRef}
      role="dialog"
      aria-label={isEn ? 'Spellcheck suggestion' : 'Gợi ý sửa chính tả'}
      style={{
        position: 'fixed',
        top,
        left,
        width: POPOVER_W,
        transform: openAbove ? 'translateY(-100%)' : undefined,
        zIndex: 70,
      }}
      className="glass-overlay rounded-lg shadow-xl p-3 text-xs text-slate-800 dark:text-slate-100 space-y-2.5 animate-in fade-in-0 zoom-in-95 duration-100"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <SeverityIcon className={`h-3.5 w-3.5 shrink-0 ${severityColor}`} />
          <span className="font-mono-tabular px-1.5 py-0.5 rounded bg-red-500/10 text-red-700 dark:text-red-300 truncate max-w-[190px]">
            {issue.original === ' ' || /^\s+$/.test(issue.original)
              ? isEn
                ? '(extra spaces)'
                : '(dư khoảng trắng)'
              : issue.original}
          </span>
          <span className="text-[10px] uppercase text-slate-400 shrink-0">
            {issue.language}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="btn-glass-ghost h-6 w-6 p-0 shrink-0"
          aria-label={isEn ? 'Close' : 'Đóng'}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Reason */}
      <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
        {isEn ? issue.reasonEn : issue.reason}
      </p>

      {/* Suggestions */}
      {issue.suggestions.length > 0 ? (
        <div className="space-y-1">
          <span className="text-[10px] text-slate-400">
            {isEn ? 'Replace with:' : 'Thay thế bằng:'}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {issue.suggestions.slice(0, 4).map((suggestion, idx) => (
              <button
                key={`${suggestion}-${idx}`}
                type="button"
                onClick={() => onApply(issue, suggestion)}
                className={
                  idx === 0
                    ? 'btn-glass-primary h-7 px-2.5 text-xs'
                    : 'btn-glass h-7 px-2.5 text-xs'
                }
              >
                <Check className="h-3 w-3 shrink-0" />
                <span>
                  {suggestion === ' '
                    ? isEn
                      ? '(1 space)'
                      : '(1 khoảng trắng)'
                    : suggestion}
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <p className="text-[11px] italic text-slate-400">
          {isEn ? 'No automatic replacement suggestion.' : 'Chưa có gợi ý thay thế tự động.'}
        </p>
      )}

      {/* Footer actions: Ignore / Add to Dictionary */}
      <div className="flex items-center justify-between gap-1.5 border-t border-slate-200/70 dark:border-white/[0.08] pt-2">
        <button
          type="button"
          onClick={() => onIgnore(issue)}
          className="btn-glass-ghost h-7 px-2 text-[11px]"
        >
          <EyeOff className="h-3 w-3 shrink-0" />
          <span>{isEn ? 'Ignore once' : 'Bỏ qua'}</span>
        </button>

        {canAddDict && (
          <button
            type="button"
            onClick={() => onAddToDictionary(cleanWord)}
            className="btn-glass h-7 px-2 text-[11px]"
            title={
              isEn
                ? 'Save this word to your organization dictionary so it will not be flagged again'
                : 'Lưu vào từ điển đơn vị để các lần sau không báo lỗi từ này'
            }
          >
            <BookPlus className="h-3 w-3 shrink-0 text-blue-600 dark:text-blue-400" />
            <span>{isEn ? '+ Dictionary' : '+ Từ điển đơn vị'}</span>
          </button>
        )}
      </div>
    </div>,
    document.body
  );
}

interface TiptapSpellcheckControlsProps {
  enabled: boolean;
  onToggleEnabled: () => void;
  langMode: InlineSpellLangMode;
  onLangModeChange: (next: InlineSpellLangMode) => void;
  issueCount: number;
  fixableCount: number;
  onFixAll: () => void;
  isEn: boolean;
}

export function TiptapSpellcheckControls({
  enabled,
  onToggleEnabled,
  langMode,
  onLangModeChange,
  issueCount,
  fixableCount,
  onFixAll,
  isEn,
}: TiptapSpellcheckControlsProps) {
  return (
    <div className="inline-flex flex-wrap items-center gap-1.5">
      <CompactButton
        type="button"
        variant={enabled ? 'primary' : 'ghost'}
        size="xs"
        onClick={onToggleEnabled}
        title={
          isEn
            ? 'Toggle live inline spellcheck underlines inside editor'
            : 'Bật/tắt gạch chân soát lỗi chính tả trực tiếp trong khung soạn thảo'
        }
      >
        <SpellCheck2 className="h-3.5 w-3.5 shrink-0" />
        <span>{isEn ? 'Live Spell' : 'Soát trực tiếp'}</span>
        {enabled && (
          <span
            className={`font-mono-tabular px-1 rounded text-[10px] ${
              issueCount > 0
                ? 'bg-red-500/20 text-red-100 dark:text-red-300'
                : 'bg-emerald-500/25 text-emerald-50 dark:text-emerald-300'
            }`}
          >
            {issueCount}
          </span>
        )}
      </CompactButton>

      {enabled && (
        <>
          <AppSelect
            value={langMode}
            onValueChange={(v) => onLangModeChange(v as InlineSpellLangMode)}
            className="w-28 h-7"
            aria-label={isEn ? 'Spellcheck language' : 'Ngôn ngữ soát chính tả'}
          >
            <option value="auto">{isEn ? 'Auto VI/EN' : 'Tự động'}</option>
            <option value="vi">{isEn ? 'Vietnamese' : 'Tiếng Việt'}</option>
            <option value="en">English</option>
            <option value="all">{isEn ? 'VI + EN' : 'Việt + Anh'}</option>
          </AppSelect>

          {fixableCount > 0 && (
            <CompactButton
              type="button"
              variant="secondary"
              size="xs"
              onClick={onFixAll}
              title={
                isEn
                  ? `Fix all ${fixableCount} highlighted issues in one step (Ctrl+Z to undo)`
                  : `Sửa nhanh toàn bộ ${fixableCount} lỗi có gợi ý (Ctrl+Z để hoàn tác)`
              }
            >
              <CheckCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>
                {isEn ? `Fix all (${fixableCount})` : `Sửa nhanh (${fixableCount})`}
              </span>
            </CompactButton>
          )}
        </>
      )}
    </div>
  );
}
