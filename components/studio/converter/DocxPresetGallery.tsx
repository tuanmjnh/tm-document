'use client';

import { Eye, SpellCheck2, Sparkles } from 'lucide-react';
import {
  DOCX_LAYOUT_PRESETS,
  type DocxPresetId,
} from '@/shared/engine/docx-presets';

interface DocxPresetGalleryProps {
  value: DocxPresetId;
  recommendedId?: DocxPresetId;
  isEn: boolean;
  canPreview: boolean;
  previewLoading?: boolean;
  spellcheckEnabled: boolean;
  aiPolishEnabled: boolean;
  aiAvailable: boolean;
  onSelect: (id: DocxPresetId) => void;
  onPreview: () => void;
  onToggleSpellcheck: (next: boolean) => void;
  onToggleAiPolish: (next: boolean) => void;
}

export function DocxPresetGallery({
  value,
  recommendedId,
  isEn,
  canPreview,
  previewLoading = false,
  spellcheckEnabled,
  aiPolishEnabled,
  aiAvailable,
  onSelect,
  onPreview,
  onToggleSpellcheck,
  onToggleAiPolish,
}: DocxPresetGalleryProps) {
  return (
    <div className="space-y-3 border-t border-slate-200/80 dark:border-slate-800/80 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
          {isEn ? 'Choose Word Layout Template' : 'Chọn mẫu bố cục Word trực quan'}
        </span>
        <button
          type="button"
          disabled={!canPreview || previewLoading}
          onClick={onPreview}
          className="btn-glass h-7 px-2.5 text-[11px] disabled:opacity-40"
        >
          <Eye className="h-3.5 w-3.5" />
          <span>
            {previewLoading
              ? isEn
                ? 'Rendering...'
                : 'Đang tạo...'
              : isEn
              ? 'Preview A4'
              : 'Xem trước A4'}
          </span>
        </button>
      </div>

      {/* Visual Mini-A4 Cards */}
      <div className="grid grid-cols-2 gap-2">
        {DOCX_LAYOUT_PRESETS.map((preset) => {
          const active = value === preset.id;
          const isRecommended = recommendedId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onSelect(preset.id)}
              className={`group relative flex flex-col gap-2 rounded-xl border p-2.5 text-left transition-all ${
                active
                  ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/35 ring-1 ring-blue-500/30'
                  : 'border-slate-200/80 dark:border-slate-800/80 bg-white/60 dark:bg-slate-950/40 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              {isRecommended && (
                <span className="absolute right-2 top-2 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-medium text-emerald-700 dark:text-emerald-300">
                  {isEn ? 'Auto' : 'Gợi ý'}
                </span>
              )}

              {/* Miniature A4 Skeleton */}
              <div className="mx-auto w-full max-w-[92px] aspect-[210/140] rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5 shadow-2xs flex flex-col gap-1">
                {preset.hasVnHeader ? (
                  <div className="grid grid-cols-2 gap-1 pb-0.5">
                    <div className="space-y-0.5">
                      <div className="h-0.5 w-8 bg-slate-400 dark:bg-slate-500 rounded-full mx-auto" />
                      <div className="h-0.5 w-6 bg-slate-300 dark:bg-slate-600 rounded-full mx-auto" />
                    </div>
                    <div className="space-y-0.5">
                      <div className="h-0.5 w-9 bg-slate-500 dark:bg-slate-400 rounded-full mx-auto" />
                      <div className="h-0.5 w-7 bg-slate-300 dark:bg-slate-600 rounded-full mx-auto" />
                    </div>
                  </div>
                ) : !preset.isTableFirst ? (
                  <div className="space-y-0.5">
                    <div className="h-1 w-10 bg-slate-700 dark:bg-slate-300 rounded-full" />
                    <div className="h-0.5 w-14 bg-slate-300 dark:bg-slate-600 rounded-full" />
                    <div className="h-1 w-8 bg-slate-500 dark:bg-slate-400 rounded-full mx-auto mt-0.5" />
                  </div>
                ) : null}

                {/* Mini Table Grid */}
                <div className="flex-1 rounded-[2px] border border-slate-300 dark:border-slate-600 overflow-hidden flex flex-col">
                  <div
                    className={`h-2 border-b border-slate-300 dark:border-slate-600 grid grid-cols-4 divide-x divide-slate-300 dark:divide-slate-600 ${
                      preset.hasHeaderFill ? 'bg-blue-100 dark:bg-blue-900/60' : 'bg-transparent'
                    }`}
                  >
                    <span />
                    <span />
                    <span />
                    <span />
                  </div>
                  <div className="flex-1 grid grid-cols-4 divide-x divide-slate-200 dark:divide-slate-700">
                    <span />
                    <span />
                    <span />
                    <span />
                  </div>
                  <div className="flex-1 border-t border-slate-200 dark:border-slate-700 grid grid-cols-4 divide-x divide-slate-200 dark:divide-slate-700">
                    <span />
                    <span />
                    <span />
                    <span />
                  </div>
                </div>
              </div>

              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                  {isEn ? preset.nameEn : preset.nameVi}
                </p>
                <p className="text-[10px] leading-snug text-slate-500 dark:text-slate-400 line-clamp-2">
                  {isEn ? preset.descEn : preset.descVi}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Offline Auto-Spellcheck Toggle */}
      <label className="flex items-start gap-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-white/50 dark:bg-slate-950/35 px-3 py-2.5 text-xs cursor-pointer hover:border-emerald-300 dark:hover:border-emerald-800 transition-colors">
        <input
          type="checkbox"
          checked={spellcheckEnabled}
          onChange={(e) => onToggleSpellcheck(e.target.checked)}
          className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-emerald-600"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
            <SpellCheck2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>
              {isEn
                ? 'Auto-fix Vietnamese/English spelling errors (Offline)'
                : 'Tự động sửa lỗi chính tả (VN / EN · Offline)'}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {isEn
              ? 'Fixes common Vietnamese typos, tone marks, and repeated words before preview/export.'
              : 'Tự sửa lỗi dấu thanh, sai phụ âm phổ biến và lặp từ ngay trên máy trước khi xuất.'}
          </p>
        </div>
      </label>

      {/* Optional 1-click AI Polish */}
      <label
        className={`flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-xs transition-colors ${
          aiAvailable
            ? 'border-slate-200/80 dark:border-slate-800/80 bg-white/50 dark:bg-slate-950/35 cursor-pointer hover:border-blue-300 dark:hover:border-blue-800'
            : 'border-slate-200/50 dark:border-slate-800/50 opacity-55 cursor-not-allowed'
        }`}
      >
        <input
          type="checkbox"
          checked={aiPolishEnabled && aiAvailable}
          disabled={!aiAvailable}
          onChange={(e) => onToggleAiPolish(e.target.checked)}
          className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
            <Sparkles className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>
              {isEn
                ? 'Auto-polish headings & Vietnamese spelling with AI'
                : 'Tự động chuẩn hóa tiêu đề & chính tả bằng AI'}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {aiAvailable
              ? isEn
                ? 'Optional: AI refines intro/notes text while preserving all table numbers.'
                : 'Tùy chọn: AI làm sạch tiêu đề và ghi chú, giữ nguyên 100% số liệu bảng.'
              : isEn
              ? 'Requires active AI provider & network connection.'
              : 'Cần có kết nối mạng và nhà cung cấp AI đang bật.'}
          </p>
        </div>
      </label>
    </div>
  );
}
