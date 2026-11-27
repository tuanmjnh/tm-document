'use client';

import { useState } from 'react';
import {
  Upload,
  ArrowRightLeft,
  Download,
  CheckCircle2,
  AlertCircle,
  Wand2,
  FileCode2,
} from 'lucide-react';
import {
  DOC_OUTPUT_FORMATS,
  FORMAT_META,
  type FormatId,
} from '@/shared/engine/registry';
import {
  detectFormatFromFilename,
  parseFileToDocModel,
  parseTextToDocModel,
} from '@/shared/engine/parsers';
import { renderDocModel, type RenderResult } from '@/shared/engine/renderers';
import { autoFixDocModel, type StyleProfile } from '@/shared/profiles/vn-profiles';
import type { DocModel } from '@/shared/docmodel/schema';
import { saveJob, saveLibraryFile } from '@/lib/cache/offline-db';
import { dispatchSmartNotification } from '@/lib/pwa/notifications';
import { useI18n } from '@/lib/i18n/I18nProvider';

interface ConverterStudioViewProps {
  profiles: StyleProfile[];
  onDataChanged: () => Promise<void>;
}

export function ConverterStudioView({ profiles, onDataChanged }: ConverterStudioViewProps) {
  const { t, locale } = useI18n();
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [pasteText, setPasteText] = useState('');
  const [pasteFormat, setPasteFormat] = useState<FormatId>('md');
  const [targetFormat, setTargetFormat] = useState<FormatId>('docx');
  const [applyVnProfile, setApplyVnProfile] = useState(true);
  const [selectedProfileId, setSelectedProfileId] = useState(profiles[0]?.id || 'vn-nd30-2020');

  const [parsedModel, setParsedModel] = useState<DocModel | null>(null);
  const [result, setResult] = useState<RenderResult | null>(null);
  const [appliedFixCount, setAppliedFixCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleConvert = async () => {
    setBusy(true);
    setError(null);
    setResult(null);
    setAppliedFixCount(0);

    try {
      let model: DocModel;
      let inputSummary = '';

      if (sourceFile) {
        model = await parseFileToDocModel(sourceFile);
        inputSummary = sourceFile.name;
        await saveLibraryFile({
          root: 'input',
          folder: locale === 'en' ? 'Conversions' : 'Chuyển đổi',
          name: sourceFile.name,
          mime: sourceFile.type || 'application/octet-stream',
          size: sourceFile.size,
          format: detectFormatFromFilename(sourceFile.name),
          blob: sourceFile,
        });
      } else if (pasteText.trim()) {
        model = parseTextToDocModel(pasteText, pasteFormat, 'tai-lieu-chuyen-doi');
        inputSummary =
          locale === 'en'
            ? `Pasted content (${pasteFormat.toUpperCase()})`
            : `Nội dung dán (${pasteFormat.toUpperCase()})`;
      } else {
        throw new Error(
          locale === 'en'
            ? 'Please choose a source file or paste content to convert.'
            : 'Vui lòng chọn tệp nguồn hoặc dán nội dung văn bản cần chuyển đổi.'
        );
      }

      const profile = profiles.find((p) => p.id === selectedProfileId) || profiles[0];
      if (applyVnProfile && profile) {
        const fixed = autoFixDocModel(model, profile);
        model = fixed.model;
        setAppliedFixCount(fixed.applied.length);
      }

      setParsedModel(model);
      const rendered = await renderDocModel(model, targetFormat, applyVnProfile ? profile : undefined);
      setResult(rendered);

      const artifact = await saveLibraryFile({
        root: 'output',
        folder: locale === 'en' ? 'Conversions' : 'Chuyển đổi',
        name: rendered.filename,
        mime: rendered.mime,
        size: rendered.blob.size,
        format: targetFormat,
        blob: rendered.blob,
      });

      await saveJob({
        id: `job-conv-${Date.now()}`,
        opId: 'doc.convert',
        label:
          locale === 'en'
            ? `Convert to ${FORMAT_META[targetFormat].label}`
            : `Chuyển đổi sang ${FORMAT_META[targetFormat].label}`,
        runtime: 'browser',
        status: 'completed',
        progress: 100,
        inputSummary,
        outputSummary: rendered.filename,
        artifactFileId: artifact.id,
        createdAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
      });
      await onDataChanged();

      await dispatchSmartNotification({
        title: locale === 'en' ? 'Document conversion complete' : 'Chuyển đổi tài liệu hoàn tất',
        body:
          locale === 'en'
            ? `${inputSummary} → ${rendered.filename} (processed locally on your device).`
            : `${inputSummary} → ${rendered.filename} (xử lý hoàn toàn trên máy bạn).`,
        category: 'job',
        targetView: 'library',
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : locale === 'en'
          ? 'Conversion failed.'
          : 'Chuyển đổi thất bại.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDownload = () => {
    if (!result) return;
    const url = URL.createObjectURL(result.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = result.filename;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 3000);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          {t.converter.title}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {t.converter.subtitle}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Source Input (7 cols) */}
        <div className="lg:col-span-7 glass-surface rounded-2xl p-5 space-y-4">
          <label className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-100/60 dark:bg-slate-950/50 p-7 text-center cursor-pointer hover:border-blue-500 transition-colors">
            <Upload className="h-7 w-7 text-blue-600 dark:text-blue-400 mb-2" />
            <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
              {sourceFile ? sourceFile.name : t.converter.pickFile}
            </span>
            <span className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {sourceFile
                ? `${(sourceFile.size / 1024).toFixed(1)} KB · ${detectFormatFromFilename(sourceFile.name).toUpperCase()}`
                : t.converter.localSafe}
            </span>
            <input
              type="file"
              accept=".docx,.xlsx,.csv,.md,.markdown,.html,.htm,.json,.xml,.txt"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0] || null;
                setSourceFile(f);
              }}
            />
          </label>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {t.converter.orPaste}
              </span>
              <select
                value={pasteFormat}
                onChange={(e) => setPasteFormat(e.target.value as FormatId)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900 px-2.5 py-1 text-xs text-slate-800 dark:text-slate-200"
              >
                <option value="md">Markdown</option>
                <option value="html">HTML</option>
                <option value="csv">CSV</option>
                <option value="json">JSON</option>
                <option value="xml">XML</option>
                <option value="txt">{t.converter.plainText}</option>
              </select>
            </div>
            <textarea
              rows={7}
              value={pasteText}
              onChange={(e) => {
                setPasteText(e.target.value);
                if (e.target.value.trim()) setSourceFile(null);
              }}
              placeholder={t.converter.pastePlaceholder}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-950/80 p-3 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Target Options & Execution (5 cols) */}
        <div className="lg:col-span-5 glass-surface rounded-2xl p-5 space-y-5">
          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              {t.converter.targetFormat}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {DOC_OUTPUT_FORMATS.map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setTargetFormat(fmt)}
                  className={`rounded-xl border px-3 py-2 text-xs font-medium uppercase transition-colors ${
                    targetFormat === fmt
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-slate-200 dark:border-slate-700 bg-white/70 dark:bg-slate-950/60 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {fmt}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3 border-t border-slate-200/80 dark:border-slate-800/80 pt-4">
            <label className="flex items-center gap-2.5 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={applyVnProfile}
                onChange={(e) => setApplyVnProfile(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              <Wand2 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              <span>{t.converter.applyVnStyle}</span>
            </label>

            {applyVnProfile && (
              <select
                value={selectedProfileId}
                onChange={(e) => setSelectedProfileId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-700 dark:text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleConvert}
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 transition-colors"
          >
            <ArrowRightLeft className="h-4 w-4" />
            <span>
              {busy
                ? t.converter.converting
                : `${t.converter.convertTo} ${targetFormat.toUpperCase()}`}
            </span>
          </button>

          {result && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 space-y-3">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1 text-xs">
                  <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {result.filename}
                  </p>
                  <p className="text-slate-600 dark:text-slate-400 font-mono-tabular mt-0.5">
                    {(result.blob.size / 1024).toFixed(1)} KB · {parsedModel?.body.length || 0}{' '}
                    {t.converter.blocks}
                    {appliedFixCount > 0
                      ? locale === 'en'
                        ? ` · Applied ${appliedFixCount} style fixes`
                        : ` · Đã chuẩn hóa ${appliedFixCount} mục thể thức`
                      : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleDownload}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-slate-100 px-3 py-2 text-xs font-semibold text-white dark:text-slate-900 hover:opacity-90"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{t.converter.downloadResult}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Text preview when target is text-based */}
      {result?.previewText && (
        <div className="glass-surface rounded-2xl overflow-hidden">
          <div className="flex items-center gap-2 border-b border-slate-200/80 dark:border-slate-800/80 px-4 py-3 text-xs font-semibold text-slate-800 dark:text-slate-200">
            <FileCode2 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <span>
              {t.converter.previewResult} ({result.filename})
            </span>
          </div>
          <pre className="max-h-80 overflow-auto p-4 text-xs font-mono text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
            {result.previewText}
          </pre>
        </div>
      )}
    </div>
  );
}
