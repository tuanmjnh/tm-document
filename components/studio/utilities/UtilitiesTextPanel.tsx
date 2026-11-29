'use client';

import { useCallback, useState } from 'react';
import {
  cleanSpaces,
  decodeBase64Safe,
  decodeUrlSafe,
  encodeBase64Safe,
  encodeUrlSafe,
  escapeHtmlSafe,
  numberLines,
  removeDuplicateLines,
  removeEmptyLines,
  removeVietnameseAccents,
  reverseCharacters,
  reverseLines,
  slugify,
  sortLinesAsc,
  sortLinesDesc,
  toAlternatingCase,
  toCamelCase,
  toCapitalize,
  toConstantCase,
  toInverseCase,
  toKebabCase,
  toLowerCase,
  toPascalCase,
  toSentenceCase,
  toSnakeCase,
  toUpperCase,
  unescapeHtmlSafe,
} from '@tuanmjnh/tm-core';
import {
  AlignLeft,
  ArrowDownAZ,
  ArrowDownZA,
  ArrowLeftRight,
  Binary,
  CaseSensitive,
  FileText,
  Globe,
  Redo2,
  Trash2,
  Undo2,
} from 'lucide-react';
import type { UserAiProvider } from '@/shared/providers/catalog';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { BentoCard, CompactButton } from '@/components/ui/BasePage';
import { AiPromptPanel } from '@/components/ai/AiPromptPanel';
import { UtilitiesTextPane } from './UtilitiesTextPane';

export interface UtilitiesTextPanelProps {
  aiProviders?: UserAiProvider[];
  selectedProviderId?: string;
  selectedModel?: string;
  isOnline?: boolean;
  onDataChanged?: () => Promise<void>;
}

export function UtilitiesTextPanel({
  aiProviders = [],
  selectedProviderId,
  selectedModel,
  isOnline = true,
  onDataChanged,
}: UtilitiesTextPanelProps) {
  const { t, locale } = useI18n();
  const isEn = locale === 'en';
  const [inputText, setInputText] = useState('');
  const [outputText, setOutputText] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);

  const recordState = useCallback((nextOutput: string) => {
    setHistory((prev) => {
      const sliced = prev.slice(0, historyIndex + 1);
      const updated = [...sliced, nextOutput].slice(-50);
      setHistoryIndex(updated.length - 1);
      return updated;
    });
  }, [historyIndex]);

  const applyTransform = useCallback(
    (fn: (text: string) => string) => {
      const source = outputText && !inputText ? outputText : inputText || outputText;
      if (!source) return;
      const result = fn(source);
      setOutputText(result);
      recordState(result);
    },
    [inputText, outputText, recordState]
  );

  const handleUndo = () => {
    if (historyIndex <= 0) return;
    const nextIdx = historyIndex - 1;
    setHistoryIndex(nextIdx);
    setOutputText(history[nextIdx] ?? '');
  };

  const handleRedo = () => {
    if (historyIndex >= history.length - 1) return;
    const nextIdx = historyIndex + 1;
    setHistoryIndex(nextIdx);
    setOutputText(history[nextIdx] ?? '');
  };

  const handleSwap = () => {
    const nextInput = outputText;
    const nextOutput = inputText;
    setInputText(nextInput);
    setOutputText(nextOutput);
    recordState(nextOutput);
  };

  const handleClearAll = () => {
    setInputText('');
    setOutputText('');
    setHistory([]);
    setHistoryIndex(-1);
  };

  const handleLoadSample = () => {
    const sample = t.utilities.text.sampleContent;
    setInputText(sample);
    setOutputText(sample);
    setHistory([sample]);
    setHistoryIndex(0);
  };

  const caseActions = [
    { id: 'upper', label: t.utilities.text.actions.upper, fn: toUpperCase, mono: false },
    { id: 'lower', label: t.utilities.text.actions.lower, fn: toLowerCase, mono: false },
    { id: 'capitalize', label: t.utilities.text.actions.capitalize, fn: toCapitalize, mono: false },
    { id: 'sentence', label: t.utilities.text.actions.sentence, fn: toSentenceCase, mono: false },
    { id: 'camel', label: t.utilities.text.actions.camel, fn: toCamelCase, mono: true },
    { id: 'pascal', label: t.utilities.text.actions.pascal, fn: toPascalCase, mono: true },
    { id: 'kebab', label: t.utilities.text.actions.kebab, fn: toKebabCase, mono: true },
    { id: 'snake', label: t.utilities.text.actions.snake, fn: toSnakeCase, mono: true },
    { id: 'constant', label: t.utilities.text.actions.constant, fn: toConstantCase, mono: true },
    { id: 'alternating', label: t.utilities.text.actions.alternating, fn: toAlternatingCase, mono: false },
    { id: 'inverse', label: t.utilities.text.actions.inverse, fn: toInverseCase, mono: false },
  ];

  const hasText = Boolean(inputText || outputText);

  return (
    <div className="space-y-4">
      <BentoCard bodyClassName="space-y-4">
        {/* 1. Case Conversions */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
              <CaseSensitive className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <span>{t.utilities.text.categories.case}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <CompactButton type="button" variant="secondary" size="sm" onClick={handleLoadSample}>
                <FileText className="h-3.5 w-3.5" />
                <span>{t.utilities.text.sampleText}</span>
              </CompactButton>
              <CompactButton
                type="button"
                variant="danger"
                size="sm"
                onClick={handleClearAll}
                disabled={!hasText}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{t.utilities.text.clear}</span>
              </CompactButton>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {caseActions.map((act) => (
              <CompactButton
                key={act.id}
                type="button"
                variant="secondary"
                size="sm"
                disabled={!hasText}
                onClick={() => applyTransform(act.fn)}
                className={act.mono ? 'font-mono' : ''}
              >
                {act.label}
              </CompactButton>
            ))}
          </div>
        </div>

        {/* 2. Vietnamese & SEO / Lines / Quick Encodings */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-slate-200/70 dark:border-white/[0.06]">
          {/* Vietnamese & SEO */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
              <Globe className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span>{t.utilities.text.categories.vietnamese}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <CompactButton
                type="button"
                variant="primary"
                size="sm"
                disabled={!hasText}
                onClick={() => applyTransform(removeVietnameseAccents)}
              >
                {t.utilities.text.actions.removeAccents}
              </CompactButton>
              <CompactButton
                type="button"
                variant="primary"
                size="sm"
                disabled={!hasText}
                onClick={() => applyTransform(slugify)}
              >
                {t.utilities.text.actions.slug}
              </CompactButton>
            </div>
          </div>

          {/* Lines & Whitespace */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
              <AlignLeft className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <span>{t.utilities.text.categories.lines}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <CompactButton
                type="button"
                variant="secondary"
                size="sm"
                disabled={!hasText}
                onClick={() => applyTransform(cleanSpaces)}
              >
                {t.utilities.text.actions.cleanSpaces}
              </CompactButton>
              <CompactButton
                type="button"
                variant="secondary"
                size="sm"
                disabled={!hasText}
                onClick={() => applyTransform(removeEmptyLines)}
              >
                {t.utilities.text.actions.removeEmptyLines}
              </CompactButton>
              <CompactButton
                type="button"
                variant="secondary"
                size="sm"
                disabled={!hasText}
                onClick={() => applyTransform(removeDuplicateLines)}
              >
                {t.utilities.text.actions.removeDuplicates}
              </CompactButton>
              <CompactButton
                type="button"
                variant="secondary"
                size="sm"
                disabled={!hasText}
                onClick={() => applyTransform(sortLinesAsc)}
              >
                <ArrowDownAZ className="h-3.5 w-3.5" />
                <span>{t.utilities.text.actions.sortAsc}</span>
              </CompactButton>
              <CompactButton
                type="button"
                variant="secondary"
                size="sm"
                disabled={!hasText}
                onClick={() => applyTransform(sortLinesDesc)}
              >
                <ArrowDownZA className="h-3.5 w-3.5" />
                <span>{t.utilities.text.actions.sortDesc}</span>
              </CompactButton>
              <CompactButton
                type="button"
                variant="secondary"
                size="sm"
                disabled={!hasText}
                onClick={() => applyTransform(reverseLines)}
              >
                {t.utilities.text.actions.reverseLines}
              </CompactButton>
              <CompactButton
                type="button"
                variant="secondary"
                size="sm"
                disabled={!hasText}
                onClick={() => applyTransform(reverseCharacters)}
              >
                {t.utilities.text.actions.reverseCharacters}
              </CompactButton>
              <CompactButton
                type="button"
                variant="secondary"
                size="sm"
                disabled={!hasText}
                onClick={() => applyTransform(numberLines)}
              >
                {t.utilities.text.actions.numberLines}
              </CompactButton>
            </div>
          </div>

          {/* Quick Encodings */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
              <Binary className="h-4 w-4 text-violet-600 dark:text-violet-400" />
              <span>{t.utilities.text.categories.encode}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <CompactButton
                type="button"
                variant="secondary"
                size="sm"
                disabled={!hasText}
                onClick={() => applyTransform(encodeBase64Safe)}
              >
                {t.utilities.text.actions.base64Encode}
              </CompactButton>
              <CompactButton
                type="button"
                variant="secondary"
                size="sm"
                disabled={!hasText}
                onClick={() => applyTransform(decodeBase64Safe)}
              >
                {t.utilities.text.actions.base64Decode}
              </CompactButton>
              <CompactButton
                type="button"
                variant="secondary"
                size="sm"
                disabled={!hasText}
                onClick={() => applyTransform(encodeUrlSafe)}
              >
                {t.utilities.text.actions.urlEncode}
              </CompactButton>
              <CompactButton
                type="button"
                variant="secondary"
                size="sm"
                disabled={!hasText}
                onClick={() => applyTransform(decodeUrlSafe)}
              >
                {t.utilities.text.actions.urlDecode}
              </CompactButton>
              <CompactButton
                type="button"
                variant="secondary"
                size="sm"
                disabled={!hasText}
                onClick={() => applyTransform(escapeHtmlSafe)}
              >
                {t.utilities.text.actions.htmlEscape}
              </CompactButton>
              <CompactButton
                type="button"
                variant="secondary"
                size="sm"
                disabled={!hasText}
                onClick={() => applyTransform(unescapeHtmlSafe)}
              >
                {t.utilities.text.actions.htmlUnescape}
              </CompactButton>
            </div>
          </div>
        </div>
      </BentoCard>

      {/* Dual Pane Input / Output */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <UtilitiesTextPane
          label={t.utilities.text.inputLabel}
          value={inputText}
          onChange={setInputText}
          placeholder={t.utilities.text.inputPlaceholder}
          rows={10}
          showStats
          headerActions={
            <CompactButton
              type="button"
              variant="ghost"
              size="xs"
              onClick={handleSwap}
              disabled={!hasText}
              title={t.utilities.text.swap}
              aria-label={t.utilities.text.swap}
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
            </CompactButton>
          }
        />

        <UtilitiesTextPane
          label={t.utilities.text.outputLabel}
          value={outputText}
          onChange={setOutputText}
          placeholder={t.utilities.text.outputPlaceholder}
          rows={10}
          allowPaste={false}
          allowClear={false}
          allowDownload
          showStats
          headerExtra={
            <>
              <CompactButton
                type="button"
                variant="ghost"
                size="xs"
                onClick={handleUndo}
                disabled={historyIndex <= 0}
                title={t.utilities.text.undo}
                aria-label={t.utilities.text.undo}
              >
                <Undo2 className="h-3.5 w-3.5" />
              </CompactButton>
              <CompactButton
                type="button"
                variant="ghost"
                size="xs"
                onClick={handleRedo}
                disabled={historyIndex >= history.length - 1}
                title={t.utilities.text.redo}
                aria-label={t.utilities.text.redo}
              >
                <Redo2 className="h-3.5 w-3.5" />
              </CompactButton>
            </>
          }
        />
      </div>

      {/* AI Prompt & Preset Workbench for Text Utilities */}
      <AiPromptPanel
        scope="utilities"
        aiProviders={aiProviders}
        defaultProviderId={selectedProviderId}
        defaultModel={selectedModel}
        isOnline={isOnline}
        onDataChanged={onDataChanged}
        collapsible
        defaultCollapsed={false}
        title={isEn ? 'AI Text Processing (Prompt & Presets)' : 'Xử lý Văn bản với AI (Prompt & Presets)'}
        subtitle={
          isEn
            ? 'Run custom prompts or reusable presets on your input text and apply directly to Output.'
            : 'Nhập prompt tùy chỉnh hoặc chọn preset để chuẩn hóa, dịch thuật, tóm tắt, chuyển đổi cấu trúc và đẩy thẳng ra khung Kết quả.'
        }
        quickPrompts={[
          {
            label: isEn ? 'Proofread & polish' : 'Sửa lỗi & trau chuốt',
            prompt: isEn
              ? 'Fix spelling, grammar, and polish clarity while preserving original meaning.'
              : 'Rà soát chính tả, câu chữ và diễn đạt lại tự nhiên, mạch lạc, giữ nguyên ý gốc.',
            outputFormat: 'text',
          },
          {
            label: isEn ? 'Summarize bullets' : 'Tóm tắt ý chính',
            prompt: isEn
              ? 'Summarize the key points as concise bullet points.'
              : 'Tóm tắt các ý trọng tâm thành gạch đầu dòng ngắn gọn, dễ theo dõi.',
            outputFormat: 'markdown',
          },
          {
            label: isEn ? 'Translate VI ↔ EN' : 'Dịch Việt ↔ Anh',
            prompt: isEn
              ? 'Auto-detect language and translate accurately between Vietnamese and English.'
              : 'Tự nhận diện ngôn ngữ và dịch tự nhiên, chuẩn thuật ngữ giữa tiếng Việt và tiếng Anh.',
            outputFormat: 'text',
          },
          {
            label: isEn ? 'Extract JSON' : 'Trích xuất JSON',
            prompt: isEn
              ? 'Extract structured fields and entities from this text as valid JSON.'
              : 'Trích xuất các thông tin, thực thể và số liệu chính trong văn bản thành JSON hợp lệ.',
            outputFormat: 'json',
          },
        ]}
        getPayload={() => ({
          text: inputText || outputText,
          inputSummary: 'Utilities Text',
        })}
        onApplyResult={(res) => {
          setOutputText(res.outputText);
          recordState(res.outputText);
        }}
        applyLabel={isEn ? 'Apply to Output' : 'Đưa vào Kết quả'}
      />
    </div>
  );
}
