'use client';

import { useEffect, useMemo, useState } from 'react';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { countStats } from '@tuanmjnh/tm-core';
import {
  Check,
  Code2,
  Columns2,
  Copy,
  Download,
  Eye,
  FileCode2,
  FileText,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import type { UserAiProvider } from '@/shared/providers/catalog';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { usePageOptions } from '@/lib/storage/page-options';
import { BentoCard, CompactButton } from '@/components/ui/BasePage';
import { TextArea } from '@/components/ui/FormControls';
import { ConfirmModal } from '@/components/ui/Overlays';
import dynamic from 'next/dynamic';
import { AiPromptPanel } from '@/components/ai/AiPromptPanel';

const TiptapRichEditor = dynamic(
  () => import('./TiptapRichEditor').then((m) => m.TiptapRichEditor),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-lg border border-slate-200 dark:border-slate-700/60 bg-white/60 dark:bg-slate-900/40 p-6 text-xs text-slate-500">
        Đang tải trình soạn thảo Tiptap...
      </div>
    ),
  }
);

const TinyMceRichEditor = dynamic(
  () => import('./TinyMceRichEditor').then((m) => m.TinyMceRichEditor),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-lg border border-slate-200 dark:border-slate-700/60 bg-white/60 dark:bg-slate-900/40 p-6 text-xs text-slate-500">
        Đang tải trình soạn thảo TinyMCE...
      </div>
    ),
  }
);

type EditorEngine = 'tiptap' | 'tinymce';
type EditorViewMode = 'visual' | 'split' | 'source';

const ENGINE_STORAGE_KEY = 'tm_doc_util_editor_engine_v1';
const DRAFT_STORAGE_KEY = 'tm_doc_util_editor_draft_v1';

function sanitizeRichHtml(rawHtml: string): string {
  if (typeof window === 'undefined') return rawHtml;
  return DOMPurify.sanitize(rawHtml, {
    USE_PROFILES: { html: true },
    ADD_ATTR: ['target', 'rel', 'data-type', 'data-checked', 'colspan', 'rowspan', 'style'],
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel):|data:image\/(?:png|jpeg|jpg|webp|gif);base64,)/i,
  });
}

function htmlToPlainText(html: string): string {
  if (!html) return '';
  if (typeof window !== 'undefined' && typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    return (doc.body.textContent || '').replace(/\u00a0/g, ' ').trim();
  }
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

export interface UtilitiesEditorPanelProps {
  aiProviders?: UserAiProvider[];
  selectedProviderId?: string;
  selectedModel?: string;
  isOnline?: boolean;
  onDataChanged?: () => Promise<void>;
}

export function UtilitiesEditorPanel({
  aiProviders = [],
  selectedProviderId,
  selectedModel,
  isOnline = true,
  onDataChanged,
}: UtilitiesEditorPanelProps) {
  const { t, locale } = useI18n();
  const isEn = locale === 'en';
  const { options: editorPanelOpts, setOption: setEditorPanelOpt } = usePageOptions<{
    viewMode: EditorViewMode;
  }>('util_editor', { viewMode: 'visual' }, (raw) => {
    if (raw.viewMode === 'visual' || raw.viewMode === 'split' || raw.viewMode === 'source') {
      return { viewMode: raw.viewMode };
    }
    return {};
  });
  const viewMode = editorPanelOpts.viewMode;
  const setViewMode = (next: EditorViewMode) => setEditorPanelOpt('viewMode', next);
  const [engine, setEngine] = useState<EditorEngine>('tiptap');
  const [html, setHtml] = useState<string>('');
  const [sourceDraft, setSourceDraft] = useState<string>('');
  const [hydrated, setHydrated] = useState(false);
  const [clearModalOpen, setClearModalOpen] = useState(false);

  // Restore saved engine preference & draft once on mount
  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      try {
        const savedEngine = localStorage.getItem(ENGINE_STORAGE_KEY);
        if (savedEngine === 'tinymce' || savedEngine === 'tiptap') {
          setEngine(savedEngine);
        }
        const savedDraft = localStorage.getItem(DRAFT_STORAGE_KEY);
        const initial = savedDraft !== null ? sanitizeRichHtml(savedDraft) : t.utilities.editor.sampleHtml;
        setHtml(initial);
        setSourceDraft(initial);
      } catch {
        setHtml(t.utilities.editor.sampleHtml);
        setSourceDraft(t.utilities.editor.sampleHtml);
      } finally {
        setHydrated(true);
      }
    });
    return () => {
      active = false;
    };
  }, [t.utilities.editor.sampleHtml]);

  // Persist draft locally (debounced 400ms)
  useEffect(() => {
    if (!hydrated) return;
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(DRAFT_STORAGE_KEY, html);
      } catch {
        // ignore storage quota errors
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [html, hydrated]);

  const handleSwitchEngine = (next: EditorEngine) => {
    setEngine(next);
    try {
      localStorage.setItem(ENGINE_STORAGE_KEY, next);
    } catch {
      // ignore
    }
  };

  const handleEditorChange = (nextHtml: string) => {
    setHtml(nextHtml);
    setSourceDraft(nextHtml);
  };

  const handleApplyHtmlSource = () => {
    const clean = sanitizeRichHtml(sourceDraft);
    setHtml(clean);
    setSourceDraft(clean);
    toast.success(t.utilities.editor.htmlAppliedToast);
  };

  const handleLoadSample = () => {
    const sample = sanitizeRichHtml(t.utilities.editor.sampleHtml);
    setHtml(sample);
    setSourceDraft(sample);
  };

  const handleClear = () => {
    setHtml('');
    setSourceDraft('');
    setClearModalOpen(false);
  };

  const handleImportFile = async (file: File) => {
    try {
      const text = await file.text();
      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      let converted = '';
      if (ext === 'md' || ext === 'markdown') {
        const rendered = await marked.parse(text);
        converted = sanitizeRichHtml(rendered);
      } else if (ext === 'html' || ext === 'htm') {
        converted = sanitizeRichHtml(text);
      } else {
        const escaped = text
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');
        converted = escaped
          .split(/\n\s*\n/)
          .map((p) => `<p>${p.replace(/\n/g, '<br />')}</p>`)
          .join('');
      }
      setHtml(converted);
      setSourceDraft(converted);
      toast.success(t.utilities.editor.importedToast.replace('{name}', file.name));
    } catch {
      toast.error(t.utilities.copyFailedToast);
    }
  };

  const plainText = useMemo(() => htmlToPlainText(html), [html]);
  const stats = useMemo(() => countStats(plainText), [plainText]);

  const copyText = async (content: string) => {
    if (!content) return;
    try {
      await navigator.clipboard.writeText(content);
      toast.success(t.utilities.copiedToast);
    } catch {
      toast.error(t.utilities.copyFailedToast);
    }
  };

  const downloadFile = (content: string, ext: 'html' | 'txt', mime: string) => {
    const payload =
      ext === 'html'
        ? `<!doctype html>\n<html lang="vi">\n<head>\n  <meta charset="utf-8" />\n  <title>TM Document Export</title>\n</head>\n<body>\n${sanitizeRichHtml(content)}\n</body>\n</html>\n`
        : content;
    const blob = new Blob([payload], { type: `${mime};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tm-editor-${Date.now()}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <BentoCard
        title={t.utilities.editor.title}
        subtitle={t.utilities.editor.subtitle}
        bodyClassName="space-y-3.5"
      >
        {/* Top Controls Row: Engine Switcher + View Mode + File Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {/* Engine Switcher */}
            <div className="flex items-center gap-1 rounded-lg border border-slate-200/80 dark:border-white/[0.08] bg-slate-100/70 dark:bg-slate-900/60 p-0.5">
              <button
                type="button"
                onClick={() => handleSwitchEngine('tiptap')}
                className={`h-7 px-2.5 rounded-md text-xs font-normal transition-colors ${
                  engine === 'tiptap'
                    ? 'bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {t.utilities.editor.engineTiptap}
              </button>
              <button
                type="button"
                onClick={() => handleSwitchEngine('tinymce')}
                className={`h-7 px-2.5 rounded-md text-xs font-normal transition-colors ${
                  engine === 'tinymce'
                    ? 'bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {t.utilities.editor.engineTinymce}
              </button>
            </div>

            {/* View Mode Switcher */}
            <div className="flex items-center gap-1 rounded-lg border border-slate-200/80 dark:border-white/[0.08] bg-slate-100/70 dark:bg-slate-900/60 p-0.5">
              {(
                [
                  { id: 'visual', label: t.utilities.editor.viewVisual, icon: Eye },
                  { id: 'split', label: t.utilities.editor.viewSplit, icon: Columns2 },
                  { id: 'source', label: t.utilities.editor.viewSource, icon: Code2 },
                ] as const
              ).map((m) => {
                const Icon = m.icon;
                const active = viewMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setViewMode(m.id)}
                    className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-xs font-normal transition-colors ${
                      active
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-1.5">
            <CompactButton type="button" variant="secondary" size="sm" onClick={handleLoadSample}>
              <FileText className="h-3.5 w-3.5" />
              <span>{t.utilities.editor.loadSample}</span>
            </CompactButton>

            <label className="btn-glass h-7 px-2.5 cursor-pointer">
              <Upload className="h-3.5 w-3.5" />
              <span>{t.utilities.editor.importBtn}</span>
              <input
                type="file"
                accept=".html,.htm,.md,.markdown,.txt"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleImportFile(file);
                  e.target.value = '';
                }}
              />
            </label>

            <CompactButton
              type="button"
              variant="secondary"
              size="sm"
              disabled={!html}
              onClick={() => copyText(html)}
            >
              <FileCode2 className="h-3.5 w-3.5" />
              <span>{t.utilities.editor.copyHtml}</span>
            </CompactButton>

            <CompactButton
              type="button"
              variant="secondary"
              size="sm"
              disabled={!plainText}
              onClick={() => copyText(plainText)}
            >
              <Copy className="h-3.5 w-3.5" />
              <span>{t.utilities.editor.copyText}</span>
            </CompactButton>

            <CompactButton
              type="button"
              variant="secondary"
              size="sm"
              disabled={!html}
              onClick={() => downloadFile(html, 'html', 'text/html')}
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t.utilities.editor.exportHtml}</span>
            </CompactButton>

            <CompactButton
              type="button"
              variant="secondary"
              size="sm"
              disabled={!plainText}
              onClick={() => downloadFile(plainText, 'txt', 'text/plain')}
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t.utilities.editor.exportTxt}</span>
            </CompactButton>

            <CompactButton
              type="button"
              variant="danger"
              size="sm"
              disabled={!html}
              onClick={() => setClearModalOpen(true)}
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{t.utilities.editor.clearBtn}</span>
            </CompactButton>
          </div>
        </div>

        {/* Main Editor Workspace */}
        <div
          className={
            viewMode === 'split' ? 'grid grid-cols-1 xl:grid-cols-2 gap-3.5' : 'space-y-3.5'
          }
        >
          {viewMode !== 'source' && (
            <div className="min-w-0">
              {engine === 'tiptap' ? (
                <TiptapRichEditor
                  value={html}
                  onChange={handleEditorChange}
                  placeholder={t.utilities.editor.placeholder}
                />
              ) : (
                <TinyMceRichEditor
                  value={html}
                  onChange={handleEditorChange}
                  placeholder={t.utilities.editor.placeholder}
                />
              )}
            </div>
          )}

          {viewMode !== 'visual' && (
            <div className="flex flex-col rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-white/80 dark:bg-slate-950/60 overflow-hidden">
              <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-200/70 dark:border-white/[0.06] bg-slate-50/80 dark:bg-slate-900/50">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">
                  {t.utilities.editor.htmlSourceLabel}
                </span>
                <CompactButton
                  type="button"
                  variant="primary"
                  size="xs"
                  onClick={handleApplyHtmlSource}
                >
                  <Check className="h-3 w-3" />
                  <span>{t.utilities.editor.applyHtml}</span>
                </CompactButton>
              </div>
              <div className="p-3 flex-1 flex flex-col">
                <TextArea
                  value={sourceDraft}
                  onChange={(e) => setSourceDraft(e.target.value)}
                  rows={18}
                  maxLength={250_000}
                  showCount={false}
                  containerClassName="flex-1"
                  className="flex-1 min-h-[380px] font-mono text-xs leading-relaxed resize-y"
                />
              </div>
            </div>
          )}
        </div>

        {/* Live Stats Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-white/[0.06] text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-3">
            <span>
              {stats.chars.toLocaleString()} {t.utilities.text.stats.chars}
            </span>
            <span>
              {stats.words.toLocaleString()} {t.utilities.text.stats.words}
            </span>
            <span>
              {stats.lines.toLocaleString()} {t.utilities.text.stats.lines}
            </span>
            <span>
              ~{stats.readingTimeMinutes}m {t.utilities.text.stats.readingTime}
            </span>
          </div>
          <span>
            {engine === 'tiptap' ? 'Tiptap v3' : 'TinyMCE 8 (GPL)'} · {t.utilities.editor.autoSavedHint}
          </span>
        </div>
      </BentoCard>

      {/* AI Writing & Formatting Workbench synced with Tiptap / TinyMCE */}
      <AiPromptPanel
        scope="utilities"
        aiProviders={aiProviders}
        defaultProviderId={selectedProviderId}
        defaultModel={selectedModel}
        isOnline={isOnline}
        onDataChanged={onDataChanged}
        collapsible
        defaultCollapsed={false}
        title={
          isEn
            ? 'AI Rich-Text Assistant (Prompt & Presets)'
            : 'Biên tập Nội dung với AI (Prompt & Presets)'
        }
        subtitle={
          isEn
            ? 'Generate, rewrite, or format rich HTML content and apply directly into Tiptap or TinyMCE.'
            : 'Nhập prompt hoặc chọn preset để soạn mới, viết lại, trình bày HTML/bảng biểu và áp dụng trực tiếp vào Tiptap hoặc TinyMCE.'
        }
        quickPrompts={[
          {
            label: isEn ? 'Format clean HTML' : 'Trình bày HTML đẹp',
            prompt: isEn
              ? 'Reformat this content into clean semantic HTML with headings, bullet points, and highlighted key terms.'
              : 'Tổ chức lại nội dung sau thành HTML ngữ nghĩa sạch có tiêu đề, gạch đầu dòng và nhấn mạnh từ khóa quan trọng.',
            outputFormat: 'html',
          },
          {
            label: isEn ? 'Rewrite professionally' : 'Viết lại chuyên nghiệp',
            prompt: isEn
              ? 'Rewrite the content in a clear, polished professional tone as clean HTML.'
              : 'Viết lại toàn bộ nội dung theo văn phong chuyên nghiệp, rõ ràng, trả về mã HTML sạch.',
            outputFormat: 'html',
          },
          {
            label: isEn ? 'Build comparison table' : 'Tạo bảng tổng hợp',
            prompt: isEn
              ? 'Summarize the key items in this content into a clean HTML <table>.'
              : 'Tổng hợp các hạng mục/số liệu chính trong nội dung thành một bảng HTML <table> chuẩn.',
            outputFormat: 'html',
          },
          {
            label: isEn ? 'Translate VI ↔ EN' : 'Dịch Việt ↔ Anh (HTML)',
            prompt: isEn
              ? 'Translate the content between Vietnamese and English while preserving HTML structure.'
              : 'Dịch nội dung giữa tiếng Việt và tiếng Anh, giữ nguyên toàn bộ cấu trúc thẻ HTML.',
            outputFormat: 'html',
          },
        ]}
        getPayload={() => ({
          text: plainText || html,
          inputSummary: engine === 'tiptap' ? 'Tiptap Rich Editor' : 'TinyMCE Rich Editor',
        })}
        onApplyResult={(res) => {
          const raw = res.outputText.trim();
          const hasHtmlTags = /<[a-z][\s\S]*>/i.test(raw);
          const rendered = hasHtmlTags
            ? raw
            : String(marked.parse(raw, { async: false }));
          const safe = sanitizeRichHtml(rendered);
          setHtml(safe);
          setSourceDraft(safe);
          toast.success(
            isEn ? 'Applied AI content to editor.' : 'Đã áp dụng nội dung AI vào trình soạn thảo.'
          );
        }}
        applyLabel={isEn ? 'Replace editor content' : 'Thay thế trong trình soạn thảo'}
        onAppendResult={(res) => {
          const raw = res.outputText.trim();
          const hasHtmlTags = /<[a-z][\s\S]*>/i.test(raw);
          const rendered = hasHtmlTags
            ? raw
            : String(marked.parse(raw, { async: false }));
          const safe = sanitizeRichHtml(`${html}\n${rendered}`);
          setHtml(safe);
          setSourceDraft(safe);
          toast.success(
            isEn ? 'Appended AI content to editor.' : 'Đã chèn thêm nội dung AI vào cuối bài.'
          );
        }}
        appendLabel={isEn ? 'Append to editor' : 'Chèn vào cuối'}
      />

      <ConfirmModal
        open={clearModalOpen}
        onClose={() => setClearModalOpen(false)}
        onConfirm={handleClear}
        variant="danger"
        title={t.utilities.editor.clearTitle}
        description={t.utilities.editor.clearBody}
        confirmLabel={t.utilities.editor.clearBtn}
      />
    </div>
  );
}
