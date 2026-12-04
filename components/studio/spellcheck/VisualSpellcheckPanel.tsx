'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  BookPlus,
  Check,
  CheckCheck,
  CheckCircle2,
  Copy,
  Download,
  EyeOff,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Info,
  Loader2,
  Plus,
  RotateCcw,
  Sparkles,
  SpellCheck2,
  Upload,
  X,
} from 'lucide-react';
import { countStats } from '@tuanmjnh/tm-core';
import {
  applyAllSpellFixes,
  applySingleSpellFix,
  buildSpellcheckStats,
  getIssueSignature,
  getSpellLanguagePacks,
  loadCustomSpellDictionary,
  mergeAndSortSpellIssues,
  runLocalSpellcheck,
  saveCustomSpellDictionary,
  subscribeCustomSpellDictionary,
} from '@/shared/spellcheck/registry';
import {
  buildAiSpellcheckPrompt,
  parseAiSpellcheckResponse,
} from '@/shared/spellcheck/ai-spellcheck';
import {
  SPELLCHECK_FILE_ACCEPT,
  exportSpellcheckedFile,
  loadFileForSpellcheck,
  type LoadedSpellDocument,
} from '@/shared/spellcheck/format-adapters';
import type {
  SpellIssue,
  SpellIssueCategory,
  SpellIssueDraft,
} from '@/shared/spellcheck/types';
import { executeAiPrompt, resolveActiveAiProvider } from '@/lib/ai/execute-ai-prompt';
import { chromeProofreadText, getChromeSystemHealth } from '@/lib/ai/chrome-ai-service';
import { isChromeLocalProvider, type UserAiProvider } from '@/shared/providers/catalog';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { BentoCard, CompactButton } from '@/components/ui/BasePage';
import { TextArea, TextInput } from '@/components/ui/FormControls';
import { DropdownActions, Modal, Popover } from '@/components/ui/Overlays';

interface VisualSpellcheckPanelProps {
  /** 'document' = embedded right-pane proofreader for Document Editor; 'standalone' = full 2-col studio */
  mode: 'document' | 'standalone';
  /** Document text (required when mode === 'document') */
  text?: string;
  /** Called when user applies a single fix in 'document' mode */
  onApplySingleFix?: (issue: SpellIssue, replacement: string) => void;
  /** Called when user applies all fixes in 'document' mode */
  onApplyAllFixes?: (issues: SpellIssue[]) => void;
  aiProviders?: UserAiProvider[];
  selectedProviderId?: string;
  selectedModel?: string;
  isOnline?: boolean;
  onDataChanged?: () => Promise<void>;
}

type LanguageFilterMode = 'auto' | 'all' | string;

const SAMPLE_VI_TEXT = `Kính gửi: Ban Giám đốc công ty ,

Phòng Hành chính xin báo cao nhanh tiến độ triển khay kế họach nâng cấp hệ thống nội bộ. Trong tháng qua, đội ngũ kỹ thuật đã tiếp nhận yêu cầu và sử lý kịp thời các phản hồi từ khách hang.

Tuy nhiêm, một số tài liêu hướng dẩn vẫn còn bị lặp từ của của và thiếu dấu  cách sau dấu phẩy,cần được rà soát để bổ xung hoàn thiện trước ngày nghiệm thu. chúng tôi xin chân trọng cảm ơn sự hổ trợ của quý phòng ban.`;

const SAMPLE_EN_TEXT = `Dear team ,

Please recieve teh latest project update for this week. i have attached a email summary covering our developement progress and a issue found during testing.

We definately need to seperate the two tasks and fix the the spacing  before sending the final documnet to our freind at the client office. thank you for your support!`;

const SAMPLE_BILINGUAL_TEXT = `Báo cao tiến độ dự án (Weekly Report) ,

Nhóm đã hoàn thành triển khay tính năng mới và cập nhập tài liêu hướng dẩn. Tuy nhiêm vẫn còn một số lỗi chính tã cần sử lý gấp.

Please recieve teh updated file and check wether there is a issue with the the API managment module. we will send the final documnet tommorow.`;

const SAMPLE_JSON_TEXT = `{
  "title": "Báo cao triển khay dự án",
  "department": "Phòng Hành chính",
  "summary": "Nhóm đã cập nhập tài liêu hướng dẩn và sử lý phản hồi khách hang.",
  "englishNote": "Please recieve teh final documnet and check wether there is a issue."
}`;

function getCategoryLabel(cat: SpellIssueCategory, isEn: boolean): string {
  const map: Record<SpellIssueCategory, { vi: string; en: string }> = {
    spelling: { vi: 'Chính tả', en: 'Spelling' },
    diacritics: { vi: 'Dấu thanh', en: 'Diacritics' },
    grammar: { vi: 'Ngữ pháp', en: 'Grammar' },
    punctuation: { vi: 'Dấu câu', en: 'Punctuation' },
    spacing: { vi: 'Khoảng trắng', en: 'Spacing' },
    capitalization: { vi: 'Viết hoa', en: 'Capitalization' },
    repeated_word: { vi: 'Lặp từ', en: 'Repeated word' },
  };
  return isEn ? map[cat].en : map[cat].vi;
}

function getSeverityUnderlineClass(severity: SpellIssue['severity'], selected: boolean): string {
  if (severity === 'error') {
    return selected
      ? 'bg-red-500/20 text-red-900 dark:text-red-100 underline decoration-wavy decoration-red-500 decoration-2 underline-offset-4 rounded-xs px-0.5'
      : 'bg-red-500/10 hover:bg-red-500/20 underline decoration-wavy decoration-red-500 decoration-2 underline-offset-4 rounded-xs px-0.5';
  }
  if (severity === 'warning') {
    return selected
      ? 'bg-amber-500/25 text-amber-950 dark:text-amber-100 underline decoration-wavy decoration-amber-500 decoration-2 underline-offset-4 rounded-xs px-0.5'
      : 'bg-amber-500/12 hover:bg-amber-500/22 underline decoration-wavy decoration-amber-500 decoration-2 underline-offset-4 rounded-xs px-0.5';
  }
  return selected
    ? 'bg-blue-500/20 text-blue-950 dark:text-blue-100 underline decoration-dotted decoration-blue-500 decoration-2 underline-offset-4 rounded-xs px-0.5'
    : 'bg-blue-500/10 hover:bg-blue-500/20 underline decoration-dotted decoration-blue-500 decoration-2 underline-offset-4 rounded-xs px-0.5';
}

function getSeverityBadgeClass(severity: SpellIssue['severity']): string {
  if (severity === 'error') {
    return 'bg-red-500/12 text-red-700 dark:text-red-300 border-red-500/25';
  }
  if (severity === 'warning') {
    return 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30';
  }
  return 'bg-blue-500/12 text-blue-700 dark:text-blue-300 border-blue-500/25';
}

export function VisualSpellcheckPanel({
  mode,
  text: externalText,
  onApplySingleFix,
  onApplyAllFixes,
  aiProviders = [],
  selectedProviderId,
  selectedModel,
  isOnline = true,
  onDataChanged,
}: VisualSpellcheckPanelProps) {
  const { locale } = useI18n();
  const isEn = locale === 'en';

  const registeredPacks = useMemo(() => getSpellLanguagePacks(), []);

  // Standalone local text state (used when mode === 'standalone')
  const [localText, setLocalText] = useState<string>(SAMPLE_BILINGUAL_TEXT);
  const [loadedMeta, setLoadedMeta] = useState<Pick<LoadedSpellDocument, 'fileName' | 'format' | 'badge' | 'sheetName'> | null>(null);
  const [loadingFile, setLoadingFile] = useState(false);
  const [exportingFile, setExportingFile] = useState(false);
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);

  const activeText = mode === 'document' ? externalText || '' : localText;

  // Language, filters, custom dictionary & ignored rules
  const [langMode, setLangMode] = useState<LanguageFilterMode>('auto');
  const [categoryFilter, setCategoryFilter] = useState<SpellIssueCategory | 'all'>('all');
  const [customDict, setCustomDict] = useState<string[]>(() => loadCustomSpellDictionary());
  useEffect(() => subscribeCustomSpellDictionary(setCustomDict), []);
  const [ignoredSigs, setIgnoredSigs] = useState<string[]>([]);
  const [activeIssueId, setActiveIssueId] = useState<string | null>(null);

  // Dictionary modal state
  const [dictModalOpen, setDictModalOpen] = useState(false);
  const [newDictWord, setNewDictWord] = useState('');

  // Optional AI deep spellcheck state
  const [aiDrafts, setAiDrafts] = useState<SpellIssueDraft[]>([]);
  const [aiScannedText, setAiScannedText] = useState<string>('');
  const [aiScanning, setAiScanning] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const ignoredSet = useMemo(() => new Set(ignoredSigs), [ignoredSigs]);

  const resolvedLanguages = useMemo<string[] | 'auto'>(() => {
    if (langMode === 'auto') return 'auto';
    if (langMode === 'all') return registeredPacks.map((p) => p.code);
    return [langMode];
  }, [langMode, registeredPacks]);

  const localResult = useMemo(
    () =>
      runLocalSpellcheck(activeText, {
        languages: resolvedLanguages,
        customDictionary: customDict,
        ignoredSignatures: ignoredSet,
      }),
    [activeText, resolvedLanguages, customDict, ignoredSet]
  );

  // Merge local issues + AI deep issues (only if text hasn't diverged from AI scan)
  const mergedIssues = useMemo(() => {
    const validAiDrafts = aiScannedText === activeText ? aiDrafts : [];
    if (validAiDrafts.length === 0) return localResult.issues;
    const localAsDrafts: SpellIssueDraft[] = localResult.issues.map((item) => ({
      language: item.language,
      start: item.start,
      end: item.end,
      original: item.original,
      suggestions: item.suggestions,
      category: item.category,
      severity: item.severity,
      reason: item.reason,
      reasonEn: item.reasonEn,
      source: item.source,
      ruleId: item.ruleId,
    }));
    return mergeAndSortSpellIssues([...localAsDrafts, ...validAiDrafts], ignoredSet);
  }, [localResult.issues, aiDrafts, aiScannedText, activeText, ignoredSet]);

  const stats = useMemo(() => buildSpellcheckStats(mergedIssues), [mergedIssues]);

  const visibleIssues = useMemo(() => {
    if (categoryFilter === 'all') return mergedIssues;
    return mergedIssues.filter((i) => i.category === categoryFilter);
  }, [mergedIssues, categoryFilter]);

  // Split activeText into plain text + highlighted issue segments for visual inline rendering
  const visualSegments = useMemo(() => {
    const segments: Array<
      | { kind: 'text'; key: string; content: string }
      | { kind: 'issue'; key: string; issue: SpellIssue }
    > = [];
    let cursor = 0;
    for (const issue of visibleIssues) {
      if (issue.start > cursor) {
        segments.push({
          kind: 'text',
          key: `txt-${cursor}-${issue.start}`,
          content: activeText.slice(cursor, issue.start),
        });
      }
      segments.push({
        kind: 'issue',
        key: issue.id,
        issue,
      });
      cursor = issue.end;
    }
    if (cursor < activeText.length) {
      segments.push({
        kind: 'text',
        key: `txt-${cursor}-end`,
        content: activeText.slice(cursor),
      });
    }
    return segments;
  }, [activeText, visibleIssues]);

  const textStats = useMemo(() => countStats(activeText), [activeText]);

  const updateStandaloneText = (next: string, pushUndo = true) => {
    if (pushUndo && next !== localText) {
      setUndoStack((prev) => [...prev.slice(-19), localText]);
    }
    setLocalText(next);
    setAiDrafts([]);
    setAiScannedText('');
  };

  const handleApplyOne = (issue: SpellIssue, replacement: string) => {
    setActiveIssueId(null);
    if (mode === 'document') {
      onApplySingleFix?.(issue, replacement);
      setAiDrafts([]);
      setAiScannedText('');
    } else {
      const next = applySingleSpellFix(localText, issue, replacement);
      updateStandaloneText(next, true);
    }
    setStatusNotice(
      isEn
        ? `Replaced "${issue.original}" → "${replacement}"`
        : `Đã sửa "${issue.original}" → "${replacement}"`
    );
  };

  const handleApplyAll = () => {
    const fixable = visibleIssues.filter((i) => i.suggestions.length > 0);
    if (fixable.length === 0) return;
    setActiveIssueId(null);
    if (mode === 'document') {
      onApplyAllFixes?.(fixable);
      setAiDrafts([]);
      setAiScannedText('');
    } else {
      const next = applyAllSpellFixes(localText, fixable);
      updateStandaloneText(next, true);
    }
    setStatusNotice(
      isEn
        ? `Fixed ${fixable.length} issue(s) automatically.`
        : `Đã tự động sửa ${fixable.length} lỗi chính tả.`
    );
  };

  const handleIgnoreIssue = (issue: SpellIssue) => {
    const sig = getIssueSignature(issue);
    setIgnoredSigs((prev) => (prev.includes(sig) ? prev : [...prev, sig]));
    setActiveIssueId(null);
  };

  const handleAddWordToDict = (rawWord: string) => {
    const clean = rawWord.trim().toLowerCase();
    if (!clean) return;
    const updated = saveCustomSpellDictionary([...customDict, clean]);
    setCustomDict(updated);
    setActiveIssueId(null);
    setStatusNotice(
      isEn
        ? `Added "${clean}" to personal dictionary.`
        : `Đã thêm "${clean}" vào từ điển cá nhân.`
    );
  };

  const handleRemoveWordFromDict = (word: string) => {
    const updated = saveCustomSpellDictionary(customDict.filter((w) => w !== word));
    setCustomDict(updated);
  };

  const handleRunAiDeepCheck = async () => {
    if (!activeText.trim() || aiScanning) return;
    setAiScanning(true);
    setAiError(null);
    setStatusNotice(null);
    try {
      const targetLangs =
        localResult.activeLanguages.length > 0
          ? localResult.activeLanguages
          : registeredPacks.map((p) => p.code);
      const activeProvider = resolveActiveAiProvider(aiProviders, selectedProviderId);
      const dictSet = new Set(customDict.map((w) => w.toLowerCase()));

      // Fast on-device path: Chrome Built-in AI Proofreader Small Expert Model
      const preferChromeProofreader =
        Boolean(activeProvider && isChromeLocalProvider(activeProvider)) || !isOnline;

      if (preferChromeProofreader) {
        try {
          const health = await getChromeSystemHealth();
          if (health.tasks.proofreader?.ready) {
            const proof = await chromeProofreadText(activeText.slice(0, 12_000));
            if (proof.corrections.length > 0) {
              const chromeDrafts: SpellIssueDraft[] = [];
              for (const item of proof.corrections) {
                const start = Math.max(0, Math.min(activeText.length, item.startIndex));
                const end = Math.max(start, Math.min(activeText.length, item.endIndex));
                const original = activeText.slice(start, end);
                if (!original || dictSet.has(original.toLowerCase())) continue;
                const suggestion = (item.correction || '').trim();
                if (!suggestion || suggestion === original) continue;
                chromeDrafts.push({
                  language: targetLangs[0] || 'vi',
                  start,
                  end,
                  original,
                  suggestions: [suggestion],
                  category: item.types?.some((tp) => tp.toLowerCase().includes('punct'))
                    ? 'punctuation'
                    : item.types?.some((tp) => tp.toLowerCase().includes('gram'))
                    ? 'grammar'
                    : 'spelling',
                  severity: 'warning',
                  reason: item.explanation || 'Đề xuất chỉnh sửa từ Chrome Proofreader cục bộ.',
                  reasonEn: item.explanation || 'Suggestion from on-device Chrome Proofreader.',
                  source: 'ai',
                  ruleId: 'chrome-proofreader',
                });
              }
              setAiDrafts(chromeDrafts);
              setAiScannedText(activeText);
              setStatusNotice(
                chromeDrafts.length > 0
                  ? isEn
                    ? `Chrome Proofreader (Offline) found ${chromeDrafts.length} suggestion(s).`
                    : `Chrome Proofreader cục bộ phát hiện ${chromeDrafts.length} đề xuất chỉnh sửa (100% offline).`
                  : isEn
                  ? 'Chrome Proofreader (Offline) complete — no extra issues found.'
                  : 'Chrome Proofreader cục bộ hoàn tất — không phát hiện thêm lỗi mới.'
              );
              return;
            }
          }
        } catch {
          // Fall through cleanly to executeAiPrompt (which also supports Chrome Gemini Nano & Cloud)
        }
      }

      const prompt = buildAiSpellcheckPrompt(targetLangs, isEn);
      const res = await executeAiPrompt({
        aiProviders,
        providerId: selectedProviderId,
        model: selectedModel,
        task: 'custom-prompt',
        prompt,
        text: activeText.slice(0, 14_000),
        outputFormat: 'json',
        isOnline,
        jobLabel: isEn ? 'AI Deep Spellcheck' : 'Soát lỗi chính tả sâu bằng AI',
        inputSummary: `${targetLangs.join('+').toUpperCase()} · ${textStats.words} từ`,
        onDataChanged,
      });

      const parsed = parseAiSpellcheckResponse(res.outputText, activeText, dictSet);
      setAiDrafts(parsed);
      setAiScannedText(activeText);
      setStatusNotice(
        parsed.length > 0
          ? isEn
            ? `AI found ${parsed.length} additional suggestion(s) (${res.modelUsed}).`
            : `AI phát hiện thêm ${parsed.length} đề xuất chỉnh sửa (${res.modelUsed}).`
          : isEn
          ? `AI deep check complete — no extra issues found (${res.modelUsed}).`
          : `Soát sâu AI hoàn tất — không phát hiện thêm lỗi mới (${res.modelUsed}).`
      );
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : isEn
          ? 'Could not complete AI deep spellcheck.'
          : 'Không thể hoàn tất soát lỗi sâu bằng AI.'
      );
    } finally {
      setAiScanning(false);
    }
  };

  const handleCopyResult = async () => {
    try {
      await navigator.clipboard.writeText(activeText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleUploadTextFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoadingFile(true);
    setAiError(null);
    try {
      const loaded = await loadFileForSpellcheck(file);
      updateStandaloneText(loaded.text, true);
      setLoadedMeta({
        fileName: loaded.fileName,
        format: loaded.format,
        badge: loaded.badge,
        sheetName: loaded.sheetName,
      });
      setIgnoredSigs([]);
      setStatusNotice(
        isEn
          ? `Loaded ${loaded.fileName} (${loaded.badge}) for visual spellcheck.`
          : `Đã nạp tệp ${loaded.fileName} (${loaded.badge}) để soát chính tả trực quan.`
      );
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : isEn
          ? 'Could not read selected file format.'
          : 'Không thể đọc định dạng tệp vừa chọn.'
      );
    } finally {
      setLoadingFile(false);
      e.target.value = '';
    }
  };

  const handleExportCorrected = async (
    targetFormat: 'docx' | 'xlsx' | 'json' | 'csv' | 'md' | 'txt'
  ) => {
    if (!activeText.trim() || exportingFile) return;
    setExportingFile(true);
    try {
      const { blob, fileName } = await exportSpellcheckedFile(
        activeText,
        targetFormat,
        loadedMeta?.fileName || 'van-ban-da-soat-loi',
        loadedMeta?.sheetName || 'Sheet1'
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
      setStatusNotice(
        isEn ? `Exported corrected file: ${fileName}` : `Đã xuất tệp sau khi sửa lỗi: ${fileName}`
      );
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : isEn
          ? 'Failed to export corrected file.'
          : 'Không thể xuất tệp sau khi sửa lỗi.'
      );
    } finally {
      setExportingFile(false);
    }
  };

  const renderIssueHighlightSpan = (issue: SpellIssue) => {
    const isSelected = activeIssueId === issue.id;
    return (
      <Popover
        key={issue.id}
        open={isSelected}
        onOpenChange={(open) => setActiveIssueId(open ? issue.id : null)}
        side="bottom"
        align="start"
        sideOffset={6}
        contentClassName="w-72 p-3"
        trigger={
          <button
            type="button"
            onClick={() => setActiveIssueId(isSelected ? null : issue.id)}
            className={`inline font-inherit text-left cursor-pointer transition-colors ${getSeverityUnderlineClass(
              issue.severity,
              isSelected
            )}`}
            title={isEn ? issue.reasonEn : issue.reason}
          >
            {issue.original === '  ' || /^\s+$/.test(issue.original)
              ? issue.original.replace(/ /g, '·')
              : issue.original}
          </button>
        }
      >
        <div className="space-y-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] ${getSeverityBadgeClass(
                issue.severity
              )}`}
            >
              {issue.severity === 'error' ? (
                <AlertCircle className="h-3 w-3" />
              ) : issue.severity === 'warning' ? (
                <AlertTriangle className="h-3 w-3" />
              ) : (
                <Info className="h-3 w-3" />
              )}
              <span>{getCategoryLabel(issue.category, isEn)}</span>
            </span>
            <span className="font-mono-tabular text-[10px] uppercase text-slate-400">
              {issue.source === 'ai' ? 'AI' : issue.language}
            </span>
          </div>

          <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
            {isEn ? issue.reasonEn : issue.reason}
          </p>

          {issue.suggestions.length > 0 && (
            <div className="space-y-1.5">
              <span className="block text-[10px] text-slate-400">
                {isEn ? 'Click to replace:' : 'Bấm để sửa ngay:'}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {issue.suggestions.map((sug, idx) => (
                  <button
                    key={`${sug}-${idx}`}
                    type="button"
                    onClick={() => handleApplyOne(issue, sug)}
                    className="btn-glass-primary h-7 px-2.5 text-xs font-normal"
                  >
                    <Check className="h-3 w-3" />
                    <span>{sug === ' ' ? (isEn ? '[1 space]' : '[1 khoảng trắng]') : sug}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-1.5 border-t border-slate-200/70 dark:border-slate-800/70 pt-2">
            <button
              type="button"
              onClick={() => handleIgnoreIssue(issue)}
              className="btn-glass-ghost h-7 px-2 text-[11px] text-slate-600 dark:text-slate-400"
            >
              <EyeOff className="h-3 w-3" />
              <span>{isEn ? 'Ignore' : 'Bỏ qua'}</span>
            </button>
            {!/^\s+$/.test(issue.original) && (
              <button
                type="button"
                onClick={() => handleAddWordToDict(issue.original)}
                className="btn-glass-ghost h-7 px-2 text-[11px] text-slate-600 dark:text-slate-400"
              >
                <BookPlus className="h-3 w-3" />
                <span>{isEn ? 'Add to dict' : 'Thêm từ điển'}</span>
              </button>
            )}
          </div>
        </div>
      </Popover>
    );
  };

  const languageBar = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="inline-flex flex-wrap items-center gap-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 p-0.5">
        <button
          type="button"
          onClick={() => setLangMode('auto')}
          className={`rounded-md px-2 h-7 text-[11px] font-normal transition-colors ${
            langMode === 'auto'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          {isEn ? 'Auto' : 'Tự động'}
          {langMode === 'auto' && localResult.detectedLanguages.length > 0 && (
            <span className="ml-1 font-mono-tabular text-[10px] text-blue-600 dark:text-blue-400 uppercase">
              ({localResult.detectedLanguages.join('+')})
            </span>
          )}
        </button>
        {registeredPacks.map((pack) => (
          <button
            key={pack.code}
            type="button"
            onClick={() => setLangMode(pack.code)}
            className={`rounded-md px-2 h-7 text-[11px] font-normal transition-colors ${
              langMode === pack.code
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {isEn ? pack.nativeName : pack.name}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setLangMode('all')}
          className={`rounded-md px-2 h-7 text-[11px] font-normal transition-colors ${
            langMode === 'all'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          {registeredPacks.map((p) => p.badge).join(' + ')}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <CompactButton
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => setDictModalOpen(true)}
        >
          <BookOpen className="h-3.5 w-3.5" />
          <span>
            {isEn ? 'Dictionary' : 'Từ điển'} ({customDict.length})
          </span>
        </CompactButton>
        <CompactButton
          type="button"
          variant="secondary"
          size="sm"
          disabled={aiScanning || !activeText.trim()}
          onClick={handleRunAiDeepCheck}
        >
          {aiScanning ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Sparkles className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
          )}
          <span>{aiScanning ? (isEn ? 'Checking...' : 'Đang soát AI...') : isEn ? 'AI Deep Check' : 'Soát sâu AI'}</span>
        </CompactButton>
        <CompactButton
          type="button"
          variant="primary"
          size="sm"
          disabled={visibleIssues.filter((i) => i.suggestions.length > 0).length === 0}
          onClick={handleApplyAll}
        >
          <CheckCheck className="h-3.5 w-3.5" />
          <span>
            {isEn ? 'Fix all' : 'Sửa tất cả'} ({visibleIssues.length})
          </span>
        </CompactButton>
      </div>
    </div>
  );

  const summaryAndFilters = (
    <div className="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        onClick={() => setCategoryFilter('all')}
        className={`rounded-md border px-2 h-7 text-[11px] font-normal transition-colors ${
          categoryFilter === 'all'
            ? 'border-blue-500/40 bg-blue-500/12 text-blue-700 dark:text-blue-300'
            : 'border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-400'
        }`}
      >
        {isEn ? 'All' : 'Tất cả'} ({stats.total})
      </button>
      {(
        [
          'spelling',
          'diacritics',
          'grammar',
          'punctuation',
          'spacing',
          'repeated_word',
          'capitalization',
        ] as SpellIssueCategory[]
      )
        .filter((cat) => stats.byCategory[cat] > 0)
        .map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(categoryFilter === cat ? 'all' : cat)}
            className={`rounded-md border px-2 h-7 text-[11px] font-normal transition-colors ${
              categoryFilter === cat
                ? 'border-blue-500/40 bg-blue-500/12 text-blue-700 dark:text-blue-300'
                : 'border-slate-200/80 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {getCategoryLabel(cat, isEn)} ({stats.byCategory[cat]})
          </button>
        ))}
    </div>
  );

  const visualSurface = (
    <div className="rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-white/85 dark:bg-slate-950/60 p-4">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 dark:border-slate-800/70 pb-2 text-[11px] text-slate-500 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <SpellCheck2 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
          <span>
            {isEn
              ? 'Click any underlined word to fix immediately'
              : 'Bấm trực tiếp vào từ gạch chân màu để xem gợi ý và sửa ngay'}
          </span>
        </span>
        <div className="flex items-center gap-2.5 text-[10px]">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-red-500" />
            {isEn ? 'Error' : 'Lỗi chính tả'} ({stats.errors})
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-amber-500" />
            {isEn ? 'Warning' : 'Dấu câu / Lặp từ'} ({stats.warnings})
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-blue-500" />
            {isEn ? 'Style' : 'Kiểu dấu / Viết hoa'} ({stats.style})
          </span>
        </div>
      </div>

      {!activeText.trim() ? (
        <div className="py-8 text-center text-xs text-slate-400">
          {isEn
            ? 'No text to check yet. Type or paste content to begin visual spellchecking.'
            : 'Chưa có nội dung để soát lỗi. Nhập hoặc dán văn bản để kiểm tra chính tả trực quan.'}
        </div>
      ) : (
        <div
          className={`whitespace-pre-wrap break-words text-sm leading-7 text-slate-800 dark:text-slate-100 ${
            mode === 'document' ? 'max-h-72 overflow-y-auto pr-1' : 'min-h-[240px] max-h-[440px] overflow-y-auto pr-1'
          }`}
        >
          {visualSegments.map((seg) =>
            seg.kind === 'text' ? (
              <React.Fragment key={seg.key}>{seg.content}</React.Fragment>
            ) : (
              renderIssueHighlightSpan(seg.issue)
            )
          )}
        </div>
      )}
    </div>
  );

  const issueCardsList = (
    <div className="space-y-2">
      {visibleIssues.length === 0 ? (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200/80 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 px-3.5 py-3 text-xs text-emerald-800 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>
            {isEn
              ? 'No spelling or punctuation errors detected with current language rules.'
              : 'Tuyệt vời! Không phát hiện lỗi chính tả hoặc dấu câu nào theo bộ quy tắc hiện tại.'}
          </span>
        </div>
      ) : (
        <div
          className={`space-y-2 overflow-y-auto pr-0.5 ${
            mode === 'document' ? 'max-h-80' : 'max-h-[380px]'
          }`}
        >
          {visibleIssues.map((issue) => (
            <div
              key={issue.id}
              className={`rounded-xl border p-2.5 transition-colors ${
                activeIssueId === issue.id
                  ? 'border-blue-500/60 bg-blue-50/50 dark:bg-blue-950/30'
                  : 'border-slate-200/80 dark:border-slate-800/80 bg-white/70 dark:bg-slate-900/50'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setActiveIssueId(issue.id)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] ${getSeverityBadgeClass(
                        issue.severity
                      )}`}
                    >
                      {getCategoryLabel(issue.category, isEn)}
                    </span>
                    <span className="font-mono-tabular text-[10px] uppercase text-slate-400">
                      {issue.source === 'ai' ? 'AI' : issue.language}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-900 dark:text-slate-100">
                    <span className="line-through text-red-600 dark:text-red-400">
                      {issue.original.trim() ? issue.original : '[khoảng trắng dư]'}
                    </span>
                    {issue.suggestions[0] && (
                      <>
                        <span className="mx-1.5 text-slate-400">→</span>
                        <span className="text-emerald-700 dark:text-emerald-300">
                          {issue.suggestions[0] === ' ' ? '[1 khoảng trắng]' : issue.suggestions[0]}
                        </span>
                      </>
                    )}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {isEn ? issue.reasonEn : issue.reason}
                  </p>
                </button>

                <div className="flex items-center gap-1 shrink-0">
                  {issue.suggestions[0] && (
                    <CompactButton
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={() => handleApplyOne(issue, issue.suggestions[0])}
                    >
                      <Check className="h-3 w-3" />
                      <span>{isEn ? 'Fix' : 'Sửa'}</span>
                    </CompactButton>
                  )}
                  <button
                    type="button"
                    onClick={() => handleIgnoreIssue(issue)}
                    className="btn-glass-ghost h-7 w-7 p-0 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    title={isEn ? 'Ignore' : 'Bỏ qua'}
                    aria-label={isEn ? 'Ignore' : 'Bỏ qua'}
                  >
                    <EyeOff className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const dictionaryModal = (
    <Modal
      open={dictModalOpen}
      onClose={() => setDictModalOpen(false)}
      title={isEn ? 'Personal Spellcheck Dictionary' : 'Từ điển cá nhân & Ngôn ngữ hỗ trợ'}
      subtitle={
        isEn
          ? 'Words added here will never be flagged as spelling errors on this device.'
          : 'Các từ riêng, tên thương hiệu hoặc thuật ngữ thêm vào đây sẽ được bỏ qua khi soát chính tả.'
      }
      maxWidthClass="max-w-lg"
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-950/40 p-3">
          <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
            {isEn ? 'Active Language Packs (Plugin Registry)' : 'Gói ngôn ngữ đang kích hoạt (Kiến trúc mở rộng)'}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {registeredPacks.map((pack) => (
              <span
                key={pack.code}
                className="inline-flex items-center gap-1.5 rounded-md border border-blue-500/25 bg-blue-500/10 px-2 py-1 text-[11px] text-blue-700 dark:text-blue-300"
              >
                <span className="font-mono-tabular uppercase">{pack.badge}</span>
                <span>{pack.nativeName}</span>
              </span>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
            {isEn
              ? 'Built with a modular language pack registry so additional languages (FR, JA, KO, DE...) can be registered cleanly later.'
              : 'Thiết kế theo dạng gói ngôn ngữ rời (registry), sẵn sàng bổ sung thêm Pháp, Nhật, Hàn, Đức... sau này mà không phải sửa giao diện.'}
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newDictWord.trim()) return;
            handleAddWordToDict(newDictWord);
            setNewDictWord('');
          }}
          className="flex items-center gap-2"
        >
          <div className="flex-1">
            <TextInput
              value={newDictWord}
              onChange={(e) => setNewDictWord(e.target.value)}
              maxLength={60}
              placeholder={isEn ? 'Add custom word or acronym...' : 'Nhập từ riêng, tên công ty hoặc thuật ngữ...'}
            />
          </div>
          <CompactButton type="submit" variant="primary" size="md">
            <Plus className="h-3.5 w-3.5" />
            <span>{isEn ? 'Add' : 'Thêm'}</span>
          </CompactButton>
        </form>

        {customDict.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-400">
            {isEn ? 'No custom words saved yet.' : 'Chưa có từ nào trong từ điển cá nhân.'}
          </p>
        ) : (
          <div className="flex flex-wrap gap-1.5 max-h-48 overflow-y-auto">
            {customDict.map((word) => (
              <span
                key={word}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs text-slate-700 dark:text-slate-200"
              >
                <span>{word}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveWordFromDict(word)}
                  className="text-slate-400 hover:text-red-500"
                  aria-label={`Remove ${word}`}
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );

  // Embedded mode inside DocumentEditorView right inspector panel
  if (mode === 'document') {
    return (
      <div className="p-4 space-y-3.5">
        {languageBar}
        {summaryAndFilters}

        {statusNotice && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-blue-200/80 dark:border-blue-800/60 bg-blue-50/70 dark:bg-blue-950/30 px-2.5 py-2 text-[11px] text-blue-800 dark:text-blue-200">
            <span>{statusNotice}</span>
            <button
              type="button"
              onClick={() => setStatusNotice(null)}
              className="text-blue-600 dark:text-blue-300 shrink-0"
              aria-label="Close"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {aiError && (
          <div className="rounded-lg border border-red-200 dark:border-red-800/60 bg-red-50/80 dark:bg-red-950/30 px-2.5 py-2 text-[11px] text-red-700 dark:text-red-300">
            {aiError}
          </div>
        )}

        {visualSurface}
        {issueCardsList}
        {dictionaryModal}
      </div>
    );
  }

  // Standalone full-page studio mode inside Utilities -> Soát chính tả
  return (
    <div className="space-y-4">
      <BentoCard
        title={isEn ? 'Visual Spellcheck & Proofreader' : 'Soát & Sửa lỗi chính tả trực quan'}
        subtitle={
          isEn
            ? 'Instant offline Vietnamese & English detection + optional AI deep review. Extensible language architecture.'
            : 'Phát hiện tức thì lỗi chính tả Tiếng Việt & Tiếng Anh trực tiếp trên trình duyệt + tùy chọn soát sâu bằng AI.'
        }
        bodyClassName="space-y-3.5"
      >
        {languageBar}
        {summaryAndFilters}

        {statusNotice && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-blue-200/80 dark:border-blue-800/60 bg-blue-50/70 dark:bg-blue-950/30 px-3 py-2 text-xs text-blue-800 dark:text-blue-200">
            <span>{statusNotice}</span>
            <button
              type="button"
              onClick={() => setStatusNotice(null)}
              className="text-blue-600 dark:text-blue-300 shrink-0"
              aria-label="Close"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {aiError && (
          <div className="rounded-lg border border-red-200 dark:border-red-800/60 bg-red-50/80 dark:bg-red-950/30 px-3 py-2 text-xs text-red-700 dark:text-red-300">
            {aiError}
          </div>
        )}
      </BentoCard>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Input editor */}
        <BentoCard
          className="lg:col-span-6"
          title={isEn ? 'Source Content (Word / Excel / JSON / Text)' : 'Nội dung nguồn (Word / Excel / JSON / Text)'}
          subtitle={
            loadedMeta
              ? `${loadedMeta.badge} · ${textStats.words} ${isEn ? 'words' : 'từ'}`
              : `${textStats.words} ${isEn ? 'words' : 'từ'} · ${textStats.chars} ${isEn ? 'chars' : 'ký tự'}`
          }
          actions={
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                ref={fileInputRef}
                type="file"
                accept={SPELLCHECK_FILE_ACCEPT}
                className="sr-only"
                onChange={handleUploadTextFile}
              />
              <CompactButton
                type="button"
                variant="secondary"
                size="sm"
                disabled={loadingFile}
                onClick={() => fileInputRef.current?.click()}
              >
                {loadingFile ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                <span>{isEn ? 'Open file' : 'Mở tệp'}</span>
              </CompactButton>
              <CompactButton
                type="button"
                variant="secondary"
                size="sm"
                disabled={undoStack.length === 0}
                onClick={() => {
                  const prev = undoStack[undoStack.length - 1];
                  if (prev !== undefined) {
                    setUndoStack((s) => s.slice(0, -1));
                    updateStandaloneText(prev, false);
                  }
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{isEn ? 'Undo' : 'Hoàn tác'}</span>
              </CompactButton>
              <CompactButton
                type="button"
                variant="secondary"
                size="sm"
                disabled={!activeText}
                onClick={handleCopyResult}
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copied ? (isEn ? 'Copied' : 'Đã chép') : isEn ? 'Copy' : 'Sao chép'}</span>
              </CompactButton>
              <DropdownActions
                trigger={
                  <CompactButton
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={!activeText.trim() || exportingFile}
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{isEn ? 'Export' : 'Xuất tệp'}</span>
                  </CompactButton>
                }
                items={[
                  {
                    id: 'export-docx',
                    label: isEn ? 'Export Word (.docx)' : 'Xuất Word (.docx)',
                    icon: FileText,
                    onClick: () => void handleExportCorrected('docx'),
                  },
                  {
                    id: 'export-xlsx',
                    label: isEn ? 'Export Excel (.xlsx)' : 'Xuất Excel (.xlsx)',
                    icon: FileSpreadsheet,
                    onClick: () => void handleExportCorrected('xlsx'),
                  },
                  {
                    id: 'export-json',
                    label: isEn ? 'Export JSON (.json)' : 'Xuất JSON (.json)',
                    icon: FileCode2,
                    onClick: () => void handleExportCorrected('json'),
                  },
                  {
                    id: 'export-csv',
                    label: isEn ? 'Export CSV (.csv)' : 'Xuất CSV (.csv)',
                    icon: FileSpreadsheet,
                    onClick: () => void handleExportCorrected('csv'),
                  },
                  {
                    id: 'export-md',
                    label: isEn ? 'Export Markdown (.md)' : 'Xuất Markdown (.md)',
                    icon: FileText,
                    onClick: () => void handleExportCorrected('md'),
                  },
                  {
                    id: 'export-txt',
                    label: isEn ? 'Export Text (.txt)' : 'Xuất Text (.txt)',
                    icon: FileText,
                    onClick: () => void handleExportCorrected('txt'),
                  },
                ]}
              />
            </div>
          }
          bodyClassName="space-y-3"
        >
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-slate-400">{isEn ? 'Samples:' : 'Mẫu thử:'}</span>
            <button
              type="button"
              onClick={() => {
                updateStandaloneText(SAMPLE_VI_TEXT, true);
                setLoadedMeta(null);
                setLangMode('vi');
              }}
              className="btn-glass h-7 px-2 text-[11px]"
            >
              <FileText className="h-3 w-3" />
              <span>Tiếng Việt</span>
            </button>
            <button
              type="button"
              onClick={() => {
                updateStandaloneText(SAMPLE_EN_TEXT, true);
                setLoadedMeta(null);
                setLangMode('en');
              }}
              className="btn-glass h-7 px-2 text-[11px]"
            >
              <FileText className="h-3 w-3" />
              <span>English</span>
            </button>
            <button
              type="button"
              onClick={() => {
                updateStandaloneText(SAMPLE_BILINGUAL_TEXT, true);
                setLoadedMeta(null);
                setLangMode('auto');
              }}
              className="btn-glass h-7 px-2 text-[11px]"
            >
              <FileText className="h-3 w-3" />
              <span>{isEn ? 'Bilingual VI+EN' : 'Song ngữ VI + EN'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                updateStandaloneText(SAMPLE_JSON_TEXT, true);
                setLoadedMeta({ fileName: 'sample.json', format: 'json', badge: 'JSON (.json)' });
                setLangMode('auto');
              }}
              className="btn-glass h-7 px-2 text-[11px]"
            >
              <FileCode2 className="h-3 w-3" />
              <span>JSON</span>
            </button>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {isEn
              ? 'Supports uploading .docx, .xlsx, .csv, .json, .html, .xml, .md, and .txt files locally.'
              : 'Hỗ trợ mở trực tiếp tệp Word (.docx), Excel (.xlsx), CSV, JSON, HTML, XML, Markdown và TXT hoàn toàn cục bộ.'}
          </p>

          <TextArea
            value={localText}
            onChange={(e) => {
              setLocalText(e.target.value);
              setAiDrafts([]);
              setAiScannedText('');
            }}
            rows={14}
            maxLength={100_000}
            placeholder={
              isEn
                ? 'Paste Vietnamese/English text or open a Word, Excel, JSON, CSV, or Markdown file...'
                : 'Dán văn bản Tiếng Việt/Tiếng Anh hoặc bấm Mở tệp Word, Excel, JSON, CSV, Markdown...'
            }
          />
        </BentoCard>

        {/* Right: Visual Highlighted Proofreader + Issue Cards */}
        <div className="lg:col-span-6 space-y-4">
          {visualSurface}

          <BentoCard
            title={isEn ? 'Detected Issues & Suggestions' : 'Danh sách lỗi & Gợi ý sửa nhanh'}
            subtitle={`${visibleIssues.length} ${isEn ? 'issue(s)' : 'lỗi'}`}
            bodyClassName="space-y-2.5"
          >
            {issueCardsList}
          </BentoCard>
        </div>
      </div>

      {dictionaryModal}
    </div>
  );
}
