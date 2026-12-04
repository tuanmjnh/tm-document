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
  Trash2,
  Archive,
  Workflow,
  ScanText,
  Printer,
  Eye,
  ShieldCheck,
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
import {
  buildPrintFidelityHtmlForSource,
  convertSourcePreservingFormat,
  openNativePrintDialogForHtml,
  renderHtmlToPrintFidelityPdf,
} from '@/lib/convert/print-fidelity-engine';
import {
  detectRecommendedDocxPreset,
  getDocxPreset,
  type DocxPresetId,
} from '@/shared/engine/docx-presets';
import { executeAiPrompt, resolveActiveAiProvider } from '@/lib/ai/execute-ai-prompt';
import { Modal } from '@/components/ui/Overlays';
import { DocxPresetGallery } from '@/components/studio/converter/DocxPresetGallery';
import { autoFixDocModelSpelling } from '@/shared/spellcheck/docmodel-apply';
import { loadCustomSpellDictionary } from '@/shared/spellcheck/registry';
import { packageFilesAsZip } from '@/shared/image/image-tools';
import { autoFixDocModel, type StyleProfile } from '@/shared/profiles/vn-profiles';
import type { DocModel } from '@/shared/docmodel/schema';
import { docModelToPlainText } from '@/shared/docmodel/schema';
import type { UserAiProvider } from '@/shared/providers/catalog';
import { saveJob, saveLibraryFile } from '@/lib/cache/offline-db';
import { dispatchSmartNotification } from '@/lib/pwa/notifications';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { usePageOptions } from '@/lib/storage/page-options';
import { TextArea } from '@/components/ui/FormControls';
import { AppSelect } from '@/components/ui/select';
import { AiPromptPanel } from '@/components/ai/AiPromptPanel';
import dynamic from 'next/dynamic';
import {
  BatchProgressPanel,
  type BatchProgressState,
} from '@/components/ui/BatchProgressPanel';

const BatchWorkflowPipelinePanel = dynamic(
  () =>
    import('@/components/studio/converter/BatchWorkflowPipelinePanel').then(
      (m) => m.BatchWorkflowPipelinePanel
    ),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-lg border border-slate-200 dark:border-slate-700/60 bg-white/60 dark:bg-slate-900/40 p-6 text-xs text-slate-500">
        Đang tải quy trình xử lý hàng loạt...
      </div>
    ),
  }
);

const OcrToExcelPanel = dynamic(
  () =>
    import('@/components/studio/converter/OcrToExcelPanel').then((m) => m.OcrToExcelPanel),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-lg border border-slate-200 dark:border-slate-700/60 bg-white/60 dark:bg-slate-900/40 p-6 text-xs text-slate-500">
        Đang tải phân hệ OCR sang Excel...
      </div>
    ),
  }
);

export type ConverterSubTab = 'convert' | 'workflow' | 'ocr-excel';

interface ConverterPageOptions extends Record<string, unknown> {
  pasteFormat: FormatId;
  targetFormat: FormatId;
  applyVnProfile: boolean;
  selectedProfileId: string;
  xlsxLayout: 'smart' | 'table';
  docxOrientation: 'auto' | 'portrait' | 'landscape';
  docxTableStyle: 'original' | 'styled';
  docxPreset: DocxPresetId;
}

const VALID_PASTE_FORMATS: FormatId[] = ['md', 'txt', 'html', 'json', 'csv'];

function validateConverterOptions(raw: Record<string, unknown>): Partial<ConverterPageOptions> {
  const out: Partial<ConverterPageOptions> = {};
  if (typeof raw.pasteFormat === 'string' && VALID_PASTE_FORMATS.includes(raw.pasteFormat as FormatId)) {
    out.pasteFormat = raw.pasteFormat as FormatId;
  }
  if (
    typeof raw.targetFormat === 'string' &&
    (DOC_OUTPUT_FORMATS as readonly string[]).includes(raw.targetFormat)
  ) {
    out.targetFormat = raw.targetFormat as FormatId;
  }
  if (typeof raw.applyVnProfile === 'boolean') out.applyVnProfile = raw.applyVnProfile;
  if (typeof raw.selectedProfileId === 'string') out.selectedProfileId = raw.selectedProfileId;
  if (raw.xlsxLayout === 'smart' || raw.xlsxLayout === 'table') out.xlsxLayout = raw.xlsxLayout;
  if (
    raw.docxOrientation === 'auto' ||
    raw.docxOrientation === 'portrait' ||
    raw.docxOrientation === 'landscape'
  ) {
    out.docxOrientation = raw.docxOrientation;
  }
  if (raw.docxTableStyle === 'original' || raw.docxTableStyle === 'styled') {
    out.docxTableStyle = raw.docxTableStyle;
  }
  if (
    raw.docxPreset === 'original' ||
    raw.docxPreset === 'quotation' ||
    raw.docxPreset === 'official_vn' ||
    raw.docxPreset === 'modern_table'
  ) {
    out.docxPreset = raw.docxPreset;
  }
  return out;
}

interface ConverterStudioViewProps {
  profiles: StyleProfile[];
  aiProviders?: UserAiProvider[];
  selectedProviderId?: string;
  selectedModel?: string;
  isOnline?: boolean;
  activeSubTab?: ConverterSubTab;
  onChangeSubTab?: (tab: ConverterSubTab) => void;
  onDataChanged: () => Promise<void>;
}

interface BatchConvertedItem {
  result: RenderResult;
  blocksCount: number;
  appliedFixCount: number;
}

const EMPTY_PROGRESS: BatchProgressState = {
  active: false,
  finished: false,
  total: 0,
  completed: 0,
  failed: 0,
  percent: 0,
  items: [],
};

export function ConverterStudioView({
  profiles,
  aiProviders = [],
  selectedProviderId,
  selectedModel,
  isOnline = true,
  activeSubTab,
  onChangeSubTab,
  onDataChanged,
}: ConverterStudioViewProps) {
  const { t, locale } = useI18n();
  const isEn = locale === 'en';
  const [localSubTab, setLocalSubTab] = useState<ConverterSubTab>('convert');
  const currentSubTab: ConverterSubTab = activeSubTab || localSubTab;
  const handleSubTabChange = (next: ConverterSubTab) => {
    setLocalSubTab(next);
    onChangeSubTab?.(next);
  };
  const { options: convOpts, setOption: setConvOpt } = usePageOptions<ConverterPageOptions>(
    'convert-v2',
    {
      pasteFormat: 'md',
      targetFormat: 'pdf',
      applyVnProfile: false,
      selectedProfileId: profiles[0]?.id || 'vn-nd30-2020',
      xlsxLayout: 'smart',
      docxOrientation: 'auto',
      docxTableStyle: 'original',
      docxPreset: 'original',
    },
    validateConverterOptions
  );
  const {
    pasteFormat,
    targetFormat,
    applyVnProfile,
    xlsxLayout,
    docxOrientation,
    docxTableStyle,
    docxPreset,
  } = convOpts;
  const selectedProfileId =
    profiles.some((p) => p.id === convOpts.selectedProfileId)
      ? convOpts.selectedProfileId
      : profiles[0]?.id || 'vn-nd30-2020';
  const setPasteFormat = (next: FormatId) => setConvOpt('pasteFormat', next);
  const setTargetFormat = (next: FormatId) => setConvOpt('targetFormat', next);
  const setApplyVnProfile = (next: boolean) => setConvOpt('applyVnProfile', next);
  const setSelectedProfileId = (next: string) => setConvOpt('selectedProfileId', next);
  const setXlsxLayout = (next: 'smart' | 'table') => setConvOpt('xlsxLayout', next);
  const setDocxOrientation = (next: 'auto' | 'portrait' | 'landscape') =>
    setConvOpt('docxOrientation', next);
  const setDocxTableStyle = (next: 'original' | 'styled') =>
    setConvOpt('docxTableStyle', next);

  const handleSelectDocxPreset = (presetId: DocxPresetId) => {
    const preset = getDocxPreset(presetId);
    setConvOpt('docxPreset', preset.id);
    setXlsxLayout(preset.xlsxLayout);
    setDocxTableStyle(preset.tableStyle);
    setDocxOrientation(preset.orientation);
    setApplyVnProfile(preset.applyVnProfile);
  };

  const [spellcheckEnabled, setSpellcheckEnabled] = useState(true);
  const [aiPolishEnabled, setAiPolishEnabled] = useState(false);
  const [a4PreviewOpen, setA4PreviewOpen] = useState(false);
  const [a4PreviewHtml, setA4PreviewHtml] = useState('');
  const [a4PreviewLoading, setA4PreviewLoading] = useState(false);

  const [sourceFiles, setSourceFiles] = useState<File[]>([]);
  const [pasteText, setPasteText] = useState('');

  const [results, setResults] = useState<BatchConvertedItem[]>([]);
  const [previewIdx, setPreviewIdx] = useState(0);
  const [busy, setBusy] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [batchProgress, setBatchProgress] = useState<BatchProgressState>(EMPTY_PROGRESS);

  const activeAiProvider = resolveActiveAiProvider(aiProviders, selectedProviderId);
  const recommendedDocxPreset = detectRecommendedDocxPreset(sourceFiles[0]?.name);

  function autoFixSpellcheckInDocModel(inputModel: DocModel): { model: DocModel; fixedCount: number } {
    return autoFixDocModelSpelling(inputModel, loadCustomSpellDictionary());
  }

  async function polishDocModelHeadingsWithAi(inputModel: DocModel): Promise<DocModel> {
    if (!activeAiProvider) return inputModel;
    const textEntries: Array<{ index: number; text: string }> = [];
    inputModel.body.forEach((blk, idx) => {
      if (blk.type === 'heading' || blk.type === 'paragraph') {
        const line = blk.content
          .map((n) => (n.type === 'text' ? n.text : n.type === 'break' ? '\n' : ''))
          .join('')
          .trim();
        if (line) textEntries.push({ index: idx, text: line });
      }
    });
    if (textEntries.length === 0) return inputModel;

    try {
      const prompt =
        'Hãy chuẩn hóa chính tả, dấu câu và cách viết hoa tiếng Việt cho danh sách các dòng tiêu đề/ghi chú JSON sau đây (giữ nguyên số điện thoại, email, tên riêng, số tiền). Chỉ trả về đúng JSON array chuỗi string cùng số lượng phần tử:\n' +
        JSON.stringify(textEntries.map((e) => e.text));
      const res = await executeAiPrompt({
        aiProviders,
        providerId: selectedProviderId,
        model: selectedModel,
        prompt,
        isOnline,
        jobLabel: isEn ? 'AI Layout Polish' : 'AI chuẩn hóa tiêu đề',
        onDataChanged,
      });
      const jsonMatch = res.outputText.match(/\[[\s\S]*\]/);
      if (!jsonMatch) return inputModel;
      const polished = JSON.parse(jsonMatch[0]) as unknown;
      if (!Array.isArray(polished) || polished.length !== textEntries.length) return inputModel;

      const cloned = structuredClone(inputModel);
      textEntries.forEach((entry, i) => {
        const nextText = typeof polished[i] === 'string' ? polished[i].trim() : '';
        if (!nextText) return;
        const target = cloned.body[entry.index];
        if (target && (target.type === 'heading' || target.type === 'paragraph')) {
          const isBold = target.content.some((n) => n.type === 'text' && n.marks?.includes('bold'));
          target.content = [{ type: 'text', text: nextText, marks: isBold ? ['bold'] : undefined }];
        }
      });
      return cloned;
    } catch {
      return inputModel;
    }
  }

  const handleOpenA4Preview = async () => {
    setA4PreviewLoading(true);
    setError(null);
    try {
      const activeProfile = profiles.find((p) => p.id === selectedProfileId) || profiles[0];
      if (!applyVnProfile) {
        const built = await buildPrintFidelityHtmlForSource({
          file: sourceFiles[0] || null,
          text: pasteText,
          format: sourceFiles[0] ? detectFormatFromFilename(sourceFiles[0].name) : pasteFormat,
          title: sourceFiles[0]?.name || 'Preview',
        });
        setA4PreviewHtml(built.html);
        setA4PreviewOpen(true);
        return;
      }

      let model: DocModel;
      if (sourceFiles.length > 0) {
        model = await parseFileToDocModel(sourceFiles[0], undefined, { layout: xlsxLayout });
      } else if (pasteText.trim()) {
        model = parseTextToDocModel(pasteText, pasteFormat, 'preview');
      } else {
        return;
      }
      if (applyVnProfile && activeProfile) {
        model = autoFixDocModel(model, activeProfile).model;
      }
      if (spellcheckEnabled) {
        model = autoFixSpellcheckInDocModel(model).model;
      }
      const rendered = await renderDocModel(
        model,
        'html',
        applyVnProfile ? activeProfile : undefined,
        { orientation: docxOrientation, tableStyle: docxTableStyle }
      );
      setA4PreviewHtml(rendered.previewText || '');
      setA4PreviewOpen(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.converter.convertError);
    } finally {
      setA4PreviewLoading(false);
    }
  };

  const handleNativePrintToPdf = async () => {
    setA4PreviewLoading(true);
    setError(null);
    try {
      const built = await buildPrintFidelityHtmlForSource({
        file: sourceFiles[0] || null,
        text: pasteText,
        format: sourceFiles[0] ? detectFormatFromFilename(sourceFiles[0].name) : pasteFormat,
        title: sourceFiles[0]?.name || 'tai-lieu',
      });
      openNativePrintDialogForHtml(built.html);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.converter.convertError);
    } finally {
      setA4PreviewLoading(false);
    }
  };

  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 3000);
  };

  const stripExt = (name: string) => name.trim().replace(/\.[^.]+$/, '').trim() || 'tai-lieu';

  const handleDownloadItemZip = async (item: BatchConvertedItem) => {
    const base = stripExt(item.result.filename);
    const zipBlob = await packageFilesAsZip([
      { filename: item.result.filename, blob: item.result.blob },
    ]);
    downloadBlob(zipBlob, `${base}.zip`);
  };

  const handleDownloadAllZip = async () => {
    if (results.length === 0) return;
    if (results.length === 1) {
      await handleDownloadItemZip(results[0]);
      return;
    }
    const zipBlob = await packageFilesAsZip(
      results.map((r) => ({ filename: r.result.filename, blob: r.result.blob }))
    );
    downloadBlob(zipBlob, `tm-document-converted-${targetFormat}-${results.length}-files.zip`);
  };

  const handleDownloadEachZip = async () => {
    if (results.length === 0) return;
    for (let i = 0; i < results.length; i++) {
      await handleDownloadItemZip(results[i]);
      if (i < results.length - 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 260));
      }
    }
  };

  const handleConvert = async () => {
    if (sourceFiles.length === 0 && !pasteText.trim()) {
      setError(t.converter.emptySourceError);
      return;
    }

    setBusy(true);
    setError(null);
    setResults([]);
    setPreviewIdx(0);

    const profile = profiles.find((p) => p.id === selectedProfileId) || profiles[0];
    const itemsToProcess =
      sourceFiles.length > 0
        ? sourceFiles.map((f, i) => ({ id: `${f.name}-${i}`, name: f.name, file: f }))
        : [
            {
              id: 'pasted-0',
              name: t.converter.pastedLabel.replace('{format}', pasteFormat.toUpperCase()),
              file: null as File | null,
            },
          ];

    setBatchProgress({
      active: true,
      finished: false,
      total: itemsToProcess.length,
      completed: 0,
      failed: 0,
      percent: 0,
      currentLabel: itemsToProcess[0]?.name,
      items: itemsToProcess.map((it) => ({
        id: it.id,
        name: it.name,
        status: 'pending',
      })),
    });

    const converted: BatchConvertedItem[] = [];
    let completed = 0;
    let failed = 0;
    let lastArtifactId: string | undefined;

    try {
      for (let i = 0; i < itemsToProcess.length; i++) {
        const entry = itemsToProcess[i];
        setBatchProgress((prev) => ({
          ...prev,
          currentLabel: entry.name,
          percent: Math.round(((i + 0.15) / itemsToProcess.length) * 100),
          items: prev.items.map((it, idx) =>
            idx === i ? { ...it, status: 'running', error: undefined } : it
          ),
        }));
        await new Promise((r) => window.requestAnimationFrame(() => r(undefined)));

        try {
          const sourceFmt: FormatId = entry.file
            ? detectFormatFromFilename(entry.file.name)
            : pasteFormat;

          if (entry.file) {
            await saveLibraryFile({
              root: 'input',
              folder: t.converter.folderName,
              name: entry.file.name,
              mime: entry.file.type || 'application/octet-stream',
              size: entry.file.size,
              format: sourceFmt,
              blob: entry.file,
            });
          }

          let rendered: RenderResult | null = null;
          let blocksCount = 1;
          let fixCount = 0;

          // Print-Fidelity / Format-Preserving direct pipeline (DEFAULT when VN Profile is OFF)
          const canUseDirectPreserve =
            !applyVnProfile &&
            !(targetFormat === 'docx' && (spellcheckEnabled || aiPolishEnabled));

          if (canUseDirectPreserve) {
            rendered = await convertSourcePreservingFormat({
              file: entry.file,
              text: entry.file ? undefined : pasteText,
              sourceFormat: sourceFmt,
              targetFormat,
              title: entry.file ? entry.file.name.replace(/\.[^.]+$/, '') : 'tai-lieu-chuyen-doi',
              orientation: docxOrientation,
            });
          }

          if (!rendered) {
            let model: DocModel;
            if (entry.file) {
              model = await parseFileToDocModel(entry.file, undefined, { layout: xlsxLayout });
            } else {
              model = parseTextToDocModel(pasteText, pasteFormat, 'tai-lieu-chuyen-doi');
            }
            blocksCount = model.body.length;

            if (applyVnProfile && profile) {
              const fixed = autoFixDocModel(model, profile);
              model = fixed.model;
              fixCount = fixed.applied.length;
            }

            if (targetFormat === 'docx' && spellcheckEnabled) {
              const spellRes = autoFixSpellcheckInDocModel(model);
              model = spellRes.model;
              fixCount += spellRes.fixedCount;
            }

            if (
              targetFormat === 'docx' &&
              aiPolishEnabled &&
              isOnline &&
              resolveActiveAiProvider(aiProviders, selectedProviderId)
            ) {
              model = await polishDocModelHeadingsWithAi(model);
            }

            if (targetFormat === 'pdf') {
              // Render VN-styled HTML -> Print-Fidelity PDF (full tables, zero 32-char truncation)
              const htmlRendered = await renderDocModel(
                model,
                'html',
                applyVnProfile ? profile : undefined,
                { orientation: docxOrientation, tableStyle: docxTableStyle }
              );
              const pdfMargins =
                (applyVnProfile ? profile?.page.marginsMm : undefined) || model.page.marginsMm;
              const pdfBlob = await renderHtmlToPrintFidelityPdf(
                htmlRendered.previewText || '',
                model.meta.title || 'tai-lieu',
                {
                  orientation:
                    docxOrientation === 'landscape'
                      ? 'landscape'
                      : docxOrientation === 'portrait'
                      ? 'portrait'
                      : model.page.orientation === 'landscape'
                      ? 'landscape'
                      : 'portrait',
                  marginsMm: pdfMargins,
                }
              );
              rendered = {
                blob: pdfBlob,
                filename: htmlRendered.filename.replace(/\.html$/i, '.pdf'),
                mime: 'application/pdf',
              };
            } else {
              rendered = await renderDocModel(
                model,
                targetFormat,
                applyVnProfile ? profile : undefined,
                { orientation: docxOrientation, tableStyle: docxTableStyle }
              );
            }
          }

          const artifact = await saveLibraryFile({
            root: 'output',
            folder: t.converter.folderName,
            name: rendered.filename,
            mime: rendered.mime,
            size: rendered.blob.size,
            format: targetFormat,
            blob: rendered.blob,
          });
          lastArtifactId = artifact.id;

          converted.push({
            result: rendered,
            blocksCount,
            appliedFixCount: fixCount,
          });
          completed++;

          setBatchProgress((prev) => ({
            ...prev,
            completed,
            percent: Math.round(((i + 1) / itemsToProcess.length) * 100),
            items: prev.items.map((it, idx) =>
              idx === i
                ? {
                    ...it,
                    status: 'done',
                    detail: `${rendered.filename} · ${(rendered.blob.size / 1024).toFixed(1)} KB`,
                  }
                : it
            ),
          }));
        } catch (itemErr) {
          failed++;
          const msg = itemErr instanceof Error ? itemErr.message : t.converter.convertError;
          setBatchProgress((prev) => ({
            ...prev,
            failed,
            percent: Math.round(((i + 1) / itemsToProcess.length) * 100),
            items: prev.items.map((it, idx) =>
              idx === i ? { ...it, status: 'error', error: msg } : it
            ),
          }));
        }
        await new Promise((r) => window.requestAnimationFrame(() => r(undefined)));
      }

      setResults(converted);
      setBatchProgress((prev) => ({
        ...prev,
        active: false,
        finished: true,
        completed,
        failed,
        percent: 100,
        currentLabel: undefined,
      }));

      if (converted.length > 0) {
        const inputSummary =
          itemsToProcess.length === 1
            ? itemsToProcess[0].name
            : `${itemsToProcess.length} ${t.image.files}`;
        const outputSummary =
          converted.length === 1
            ? converted[0].result.filename
            : `${converted.length} ${t.image.files} (${targetFormat.toUpperCase()})`;

        await saveJob({
          id: `job-conv-${Date.now()}`,
          opId: 'doc.convert',
          label: t.converter.jobLabel.replace('{format}', FORMAT_META[targetFormat].label),
          runtime: 'browser',
          status: 'completed',
          progress: 100,
          inputSummary,
          outputSummary,
          artifactFileId: lastArtifactId,
          createdAt: new Date().toISOString(),
          finishedAt: new Date().toISOString(),
        });
        await onDataChanged();

        await dispatchSmartNotification({
          title: t.converter.notifTitle,
          body: t.converter.notifBody
            .replace('{input}', inputSummary)
            .replace('{output}', outputSummary),
          category: 'job',
          targetView: 'library',
        });
      } else if (failed > 0) {
        setError(t.converter.convertError);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t.converter.convertError);
    } finally {
      setBusy(false);
    }
  };

  const activePreview = results[previewIdx]?.result;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-sm sm:text-base font-medium text-slate-900 dark:text-slate-100">
            {currentSubTab === 'workflow'
              ? isEn
                ? 'Batch Workflow Automation Pipeline'
                : 'Chuỗi tự động hóa xử lý tài liệu hàng loạt'
              : currentSubTab === 'ocr-excel'
              ? isEn
                ? 'OCR Scan → Editable Excel Table'
                : 'OCR Ảnh / PDF Scan → Bảng tính Excel AI'
              : t.converter.title}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {currentSubTab === 'workflow'
              ? isEn
                ? 'Chain Decree 30/2020 auto-fix, PDF merge/ZIP bundle, page numbering, and watermark stamping in one click.'
                : 'Kéo thả nhiều tệp hỗn hợp (PDF, Word, MD, Ảnh) để chuẩn hóa NĐ 30/2020, gộp PDF/ZIP, đánh số trang & đóng dấu hàng loạt.'
              : currentSubTab === 'ocr-excel'
              ? isEn
                ? 'Extract tables from scanned receipts, price lists, or PDFs using Vision AI, edit inline, and export real .xlsx / .csv.'
                : 'Nhận diện bảng biểu từ ảnh chụp hóa đơn, bảng giá hoặc PDF scan bằng AI Vision, chỉnh sửa trực tiếp và xuất tệp .xlsx / .csv.'
              : t.converter.subtitle}
          </p>
        </div>

        <div className="inline-flex flex-wrap items-center gap-0.5 self-start rounded-lg bg-slate-200/70 dark:bg-slate-800/80 p-0.5 shrink-0">
          <button
            type="button"
            onClick={() => handleSubTabChange('convert')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 h-7 text-xs font-normal transition-colors ${
              currentSubTab === 'convert'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <ArrowRightLeft className="h-3.5 w-3.5" />
            <span>{isEn ? 'Converter' : 'Chuyển đổi'}</span>
          </button>
          <button
            type="button"
            onClick={() => handleSubTabChange('workflow')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 h-7 text-xs font-normal transition-colors ${
              currentSubTab === 'workflow'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Workflow className="h-3.5 w-3.5" />
            <span>{isEn ? 'Batch Workflow' : 'Chuỗi tự động'}</span>
          </button>
          <button
            type="button"
            onClick={() => handleSubTabChange('ocr-excel')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 h-7 text-xs font-normal transition-colors ${
              currentSubTab === 'ocr-excel'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <ScanText className="h-3.5 w-3.5" />
            <span>{isEn ? 'OCR → Excel' : 'OCR → Excel'}</span>
          </button>
        </div>
      </div>

      {currentSubTab === 'workflow' && (
        <BatchWorkflowPipelinePanel
          profiles={profiles}
          onDataChanged={onDataChanged}
        />
      )}

      {currentSubTab === 'ocr-excel' && (
        <OcrToExcelPanel
          aiProviders={aiProviders}
          selectedProviderId={selectedProviderId}
          selectedModel={selectedModel}
          isOnline={isOnline}
          onDataChanged={onDataChanged}
        />
      )}

      {currentSubTab === 'convert' && (
        <>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 glass-surface rounded-2xl p-5 space-y-4">
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragOver(false);
              const dropped = Array.from(e.dataTransfer.files || []).filter((f) =>
                /\.(docx|xlsx|csv|md|markdown|html?|json|xml|txt)$/i.test(f.name)
              );
              if (dropped.length > 0) {
                setSourceFiles((prev) => [...prev, ...dropped]);
                setBatchProgress(EMPTY_PROGRESS);
              }
            }}
            className={`flex flex-col items-center justify-center rounded-xl border border-dashed p-7 text-center cursor-pointer transition-colors ${
              isDragOver
                ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40 ring-2 ring-blue-500/20'
                : 'border-slate-300 dark:border-slate-700 bg-slate-100/60 dark:bg-slate-950/50 hover:border-blue-500'
            }`}
          >
            <Upload className="h-7 w-7 text-blue-600 dark:text-blue-400 mb-2" />
            <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
              {isDragOver
                ? t.pdf.dropHintActive
                : sourceFiles.length > 0
                ? t.converter.selectedFilesCount.replace('{count}', String(sourceFiles.length))
                : t.converter.pickFile}
            </span>
            <span className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {t.converter.localSafe}
            </span>
            <input
              type="file"
              accept=".docx,.xlsx,.csv,.md,.markdown,.html,.htm,.json,.xml,.txt"
              multiple
              className="sr-only"
              onChange={(e) => {
                const picked = Array.from(e.target.files || []);
                if (picked.length > 0) {
                  setSourceFiles((prev) => [...prev, ...picked]);
                  setBatchProgress(EMPTY_PROGRESS);
                }
                e.target.value = '';
              }}
            />
          </label>

          {sourceFiles.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="font-mono-tabular">
                  {t.converter.selectedFilesCount.replace('{count}', String(sourceFiles.length))}
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setSourceFiles([]);
                    setResults([]);
                    setBatchProgress(EMPTY_PROGRESS);
                  }}
                  className="btn-glass-ghost h-7 px-2 text-red-600 dark:text-red-400 disabled:opacity-40"
                >
                  {t.converter.clearFiles}
                </button>
              </div>
              <div className="divide-y divide-slate-200/60 dark:divide-slate-800/70 rounded-xl border border-slate-200/80 dark:border-slate-800/80 max-h-48 overflow-y-auto bg-white/50 dark:bg-slate-950/40">
                {sourceFiles.map((f, idx) => (
                  <div
                    key={`${f.name}-${idx}`}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-800 dark:text-slate-200">
                        <span className="font-mono-tabular text-slate-400 mr-1">{idx + 1}.</span>
                        {f.name}
                      </p>
                      <p className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                        {(f.size / 1024).toFixed(1)} KB · {detectFormatFromFilename(f.name).toUpperCase()}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setSourceFiles((prev) => prev.filter((_, i) => i !== idx))}
                      className="rounded-md p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 disabled:opacity-30"
                      aria-label={t.common.delete}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <BatchProgressPanel
            state={batchProgress}
            labels={{
              title: t.pdf.batchQueueTitle,
              running: t.pdf.batchRunning,
              completed: t.pdf.batchCompleted,
              failed: t.pdf.batchFailed,
              itemPending: t.pdf.batchItemPending,
              itemRunning: t.pdf.batchItemProcessing,
              itemDone: t.pdf.batchItemDone,
              itemError: t.pdf.batchItemError,
            }}
          />

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {t.converter.orPaste}
              </span>
              <AppSelect
                value={pasteFormat}
                onChange={(e) => setPasteFormat(e.target.value as FormatId)}
                className="w-auto min-w-[110px] h-7"
              >
                <option value="md">Markdown</option>
                <option value="html">HTML</option>
                <option value="csv">CSV</option>
                <option value="json">JSON</option>
                <option value="xml">XML</option>
                <option value="txt">{t.converter.plainText}</option>
              </AppSelect>
            </div>
            <TextArea
              rows={6}
              maxLength={50000}
              value={pasteText}
              onChange={(e) => {
                setPasteText(e.target.value);
                if (e.target.value.trim()) setSourceFiles([]);
              }}
              placeholder={t.converter.pastePlaceholder}
              className="font-mono-tabular"
            />
          </div>
        </div>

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
                  className={`h-8 px-3 uppercase ${
                    targetFormat === fmt ? 'btn-glass-primary' : 'btn-glass'
                  }`}
                >
                  {fmt}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3 border-t border-slate-200/80 dark:border-slate-800/80 pt-4">
            {/* Print-Fidelity Original Mode Banner */}
            {!applyVnProfile && (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-950/25 px-3 py-2.5 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-800 dark:text-emerald-300">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {isEn
                      ? 'Print-Fidelity Original Mode (Active)'
                      : 'Chế độ chuẩn In gốc (Print-Fidelity — Đang bật)'}
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed text-emerald-700/90 dark:text-emerald-300/80">
                  {isEn
                    ? 'Preserves original Word/Excel/HTML/CSV/Code layout, fonts, borders, colors, merged cells, and page setup exactly like Print-to-PDF without reformatting.'
                    : 'Giữ nguyên 100% bố cục, phông chữ, màu nền, đường viền, ô gộp (colSpan/rowSpan), độ rộng cột và khổ giấy của file Word/Excel/HTML/CSV/Code giống hệt chế độ Print to PDF.'}
                </p>
              </div>
            )}

            {targetFormat === 'pdf' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {isEn ? 'Page Orientation' : 'Khổ giấy PDF'}
                  </label>
                  <AppSelect
                    value={docxOrientation}
                    onChange={(e) =>
                      setDocxOrientation(e.target.value as 'auto' | 'portrait' | 'landscape')
                    }
                    className="w-48 h-7"
                  >
                    <option value="auto">
                      {isEn ? 'Auto (Match Original File)' : 'Tự động theo file gốc'}
                    </option>
                    <option value="portrait">{isEn ? 'Portrait (A4)' : 'Trang dọc (A4 Portrait)'}</option>
                    <option value="landscape">{isEn ? 'Landscape (A4)' : 'Trang ngang (A4 Landscape)'}</option>
                  </AppSelect>
                </div>

                {(sourceFiles.length > 0 || Boolean(pasteText.trim())) && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={a4PreviewLoading || busy}
                      onClick={handleOpenA4Preview}
                      className="btn-glass h-7 px-2.5 text-xs flex-1"
                    >
                      <Eye className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                      <span>{isEn ? 'Print Preview' : 'Xem trước bản In'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={a4PreviewLoading || busy}
                      onClick={handleNativePrintToPdf}
                      className="btn-glass h-7 px-2.5 text-xs flex-1"
                      title={
                        isEn
                          ? 'Open browser Print dialog to save as 100% selectable Vector PDF'
                          : 'Mở hộp thoại In trình duyệt để lưu PDF Vector (chọn được chữ 100%)'
                      }
                    >
                      <Printer className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>{isEn ? 'Native Print / Vector PDF' : 'In / Lưu PDF Vector'}</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            <label className="flex items-center gap-2.5 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={applyVnProfile}
                onChange={(e) => setApplyVnProfile(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              <Wand2 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              <span>
                {isEn
                  ? 'Reformat with VN Administrative Profile (Decree 30/2020)'
                  : 'Định dạng lại theo Thể thức NĐ 30/2020 (chỉ bật khi muốn chuẩn hóa lại)'}
              </span>
            </label>

            {applyVnProfile && (
              <AppSelect
                value={selectedProfileId}
                onChange={(e) => setSelectedProfileId(e.target.value)}
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </AppSelect>
            )}

            {targetFormat === 'docx' && (
              <DocxPresetGallery
                value={docxPreset}
                recommendedId={recommendedDocxPreset}
                isEn={isEn}
                canPreview={sourceFiles.length > 0 || Boolean(pasteText.trim())}
                previewLoading={a4PreviewLoading}
                spellcheckEnabled={spellcheckEnabled}
                aiPolishEnabled={aiPolishEnabled}
                aiAvailable={Boolean(isOnline && activeAiProvider)}
                onSelect={handleSelectDocxPreset}
                onPreview={handleOpenA4Preview}
                onToggleSpellcheck={setSpellcheckEnabled}
                onToggleAiPolish={setAiPolishEnabled}
              />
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
            className="btn-glass-primary h-8 px-3 w-full disabled:opacity-60"
          >
            <ArrowRightLeft className="h-4 w-4" />
            <span>
              {busy
                ? t.converter.converting
                : `${t.converter.convertTo} ${targetFormat.toUpperCase()}${
                    sourceFiles.length > 1 ? ` (${sourceFiles.length})` : ''
                  }`}
            </span>
          </button>

          {results.length > 0 && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                    {results.length === 1
                      ? results[0].result.filename
                      : t.converter.batchDoneSummary
                          .replace('{ok}', String(results.length))
                          .replace('{total}', String(batchProgress.total || results.length))}
                  </span>
                </div>
                {results.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleDownloadAllZip}
                      className="btn-glass-primary h-7 px-2.5"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      <span>{isEn ? 'ZIP All' : 'ZIP toàn bộ'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadEachZip}
                      className="btn-glass h-7 px-2.5"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      <span>{isEn ? 'ZIP per file' : 'ZIP từng file'}</span>
                    </button>
                  </div>
                )}
              </div>

              {results.length === 1 ? (
                <>
                  <p className="text-slate-600 dark:text-slate-400 font-mono-tabular text-xs">
                    {(results[0].result.blob.size / 1024).toFixed(1)} KB · {results[0].blocksCount}{' '}
                    {t.converter.blocks}
                    {results[0].appliedFixCount > 0
                      ? t.converter.appliedFixesSuffix.replace(
                          '{count}',
                          String(results[0].appliedFixCount)
                        )
                      : ''}
                  </p>
                  <button
                    type="button"
                    onClick={() => downloadBlob(results[0].result.blob, results[0].result.filename)}
                    className="btn-glass h-8 px-3 w-full"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{t.converter.downloadResult}</span>
                  </button>
                </>
              ) : (
                <div className="max-h-48 overflow-y-auto space-y-1.5">
                  {results.map((item, idx) => {
                    const base = stripExt(item.result.filename);
                    return (
                      <div
                        key={`${item.result.filename}-${idx}`}
                        className="flex items-center justify-between gap-2 rounded-md bg-white/75 dark:bg-slate-900/70 px-2.5 py-1.5 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => setPreviewIdx(idx)}
                          className="min-w-0 text-left flex-1"
                        >
                          <p className="truncate font-medium text-slate-800 dark:text-slate-200">
                            {item.result.filename}
                          </p>
                          <p className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                            {(item.result.blob.size / 1024).toFixed(1)} KB · {item.blocksCount}{' '}
                            {t.converter.blocks}
                          </p>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => downloadBlob(item.result.blob, item.result.filename)}
                            className="btn-glass h-7 px-2"
                            aria-label={t.common.download}
                            title={item.result.filename}
                          >
                            <Download className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadItemZip(item)}
                            className="btn-glass h-7 px-2"
                            aria-label={`${base}.zip`}
                            title={`${base}.zip`}
                          >
                            <Archive className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {activePreview?.previewText && (
        <div className="glass-surface rounded-2xl overflow-hidden">
          <div className="flex items-center gap-2 border-b border-slate-200/80 dark:border-slate-800/80 px-4 py-3 text-xs font-medium text-slate-800 dark:text-slate-200">
            <FileCode2 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <span>
              {t.converter.previewResult} ({activePreview.filename})
            </span>
          </div>
          <pre className="max-h-80 overflow-auto p-4 text-xs font-mono text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
            {activePreview.previewText}
          </pre>
        </div>
      )}

      {/* AI Prompt & Preset Pre/Post-Processing Workbench */}
      <AiPromptPanel
        scope="convert"
        aiProviders={aiProviders}
        defaultProviderId={selectedProviderId}
        defaultModel={selectedModel}
        isOnline={isOnline}
        onDataChanged={onDataChanged}
        collapsible
        defaultCollapsed={false}
        title={
          isEn
            ? 'AI Document Processing & Restructuring (Prompt & Presets)'
            : 'Xử lý & Chuẩn hóa Tài liệu với AI (Prompt & Presets)'
        }
        subtitle={
          isEn
            ? 'Run a prompt or preset on your uploaded file(s) or pasted text, then load the AI output directly into the converter to export DOCX/PDF/HTML/Markdown/JSON.'
            : 'Chạy prompt hoặc preset trực tiếp trên tệp đã chọn hoặc nội dung dán, sau đó nạp kết quả AI vào khung chuyển đổi để xuất sang DOCX/PDF/HTML/Markdown/JSON.'
        }
        quickPrompts={[
          {
            label: isEn ? 'Clean & structure Markdown' : 'Cấu trúc lại Markdown',
            prompt: isEn
              ? 'Clean up formatting and restructure this document into well-organized Markdown with clear headings and tables.'
              : 'Làm sạch định dạng và tổ chức lại nội dung tài liệu thành Markdown chuẩn có đề mục và bảng biểu rõ ràng.',
            outputFormat: 'markdown',
          },
          {
            label: isEn ? 'Extract structured JSON' : 'Trích xuất bảng dữ liệu JSON',
            prompt: isEn
              ? 'Extract all structured records, tables, and key metadata from this document into valid JSON.'
              : 'Trích xuất toàn bộ bảng dữ liệu, danh mục và thông tin chính của tài liệu thành JSON cấu trúc chuẩn.',
            outputFormat: 'json',
          },
          {
            label: isEn ? 'Convert to CSV table' : 'Trích xuất bảng CSV',
            prompt: isEn
              ? 'Extract tabular data from this document into a clean CSV with header row.'
              : 'Trích xuất toàn bộ dữ liệu dạng bảng trong tài liệu thành định dạng CSV có dòng tiêu đề.',
            outputFormat: 'csv',
          },
          {
            label: isEn ? 'Translate before export' : 'Dịch Việt ↔ Anh trước khi xuất',
            prompt: isEn
              ? 'Translate this document between Vietnamese and English while preserving headings, lists, and tables.'
              : 'Dịch nội dung tài liệu giữa tiếng Việt và tiếng Anh, giữ nguyên tiêu đề, danh sách và bảng biểu.',
            outputFormat: 'markdown',
          },
        ]}
        getPayload={async () => {
          if (sourceFiles.length > 0) {
            const chunks: string[] = [];
            for (const file of sourceFiles.slice(0, 3)) {
              const model = await parseFileToDocModel(file);
              chunks.push(`=== ${file.name} ===\n${docModelToPlainText(model)}`);
            }
            return {
              text: chunks.join('\n\n'),
              inputSummary: sourceFiles.map((f) => f.name).join(', '),
            };
          }
          return {
            text: pasteText || activePreview?.previewText || '',
            inputSummary: `Converter (${pasteFormat.toUpperCase()})`,
          };
        }}
        onApplyResult={(res) => {
          setSourceFiles([]);
          setPasteText(res.outputText);
          if (res.format === 'json') setPasteFormat('json');
          else if (res.format === 'csv') setPasteFormat('csv');
          else if (res.format === 'html') setPasteFormat('html');
          else if (res.format === 'markdown') setPasteFormat('md');
          else setPasteFormat('txt');
        }}
        applyLabel={isEn ? 'Load into Converter Input' : 'Nạp vào khung Chuyển đổi'}
      />

      <Modal
        open={a4PreviewOpen}
        onClose={() => setA4PreviewOpen(false)}
        title={
          applyVnProfile
            ? isEn
              ? 'A4 Decree 30/2020 Layout Preview'
              : 'Xem trước bố cục trang A4 (NĐ 30/2020)'
            : isEn
            ? 'Print-Fidelity Original Preview'
            : 'Xem trước chuẩn In gốc (Print-Fidelity)'
        }
        subtitle={sourceFiles[0]?.name || 'Preview'}
        maxWidthClass="max-w-5xl"
        footer={
          <div className="flex items-center justify-end gap-2 w-full">
            <button
              type="button"
              onClick={() => openNativePrintDialogForHtml(a4PreviewHtml)}
              className="btn-glass-primary h-8 px-3 text-xs"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>{isEn ? 'Print / Save Vector PDF' : 'In / Lưu PDF Vector'}</span>
            </button>
            <button
              type="button"
              onClick={() => setA4PreviewOpen(false)}
              className="btn-glass h-8 px-3 text-xs"
            >
              {isEn ? 'Close' : 'Đóng'}
            </button>
          </div>
        }
      >
        <iframe
          title="Print Fidelity Preview"
          srcDoc={a4PreviewHtml}
          sandbox=""
          className="h-[72vh] w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white"
        />
      </Modal>
        </>
      )}
    </div>
  );
}
