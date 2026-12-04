'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Files,
  Scissors,
  RotateCw,
  Images,
  FileImage,
  Eraser,
  Download,
  Upload,
  AlertTriangle,
  CheckCircle2,
  ArrowUp,
  ArrowDown,
  Trash2,
  Archive,
  Sparkles,
  Stamp,
} from 'lucide-react';
import {
  cleanPdfWatermarks,
  imagesToPdf,
  mergePdfFiles,
  pdfToImages,
  removeDocxWatermarks,
  rotateAndStampPdf,
  splitPdfFile,
  type PdfImageFormat,
} from '@/shared/engine/pdf-tools';
import { parseFileToDocModel } from '@/shared/engine/parsers';
import { docModelToPlainText } from '@/shared/docmodel/schema';
import type { UserAiProvider } from '@/shared/providers/catalog';
import { packageFilesAsZip } from '@/shared/image/image-tools';
import { saveJob, saveLibraryFile } from '@/lib/cache/offline-db';
import { fileToAiImageInput } from '@/lib/ai/execute-ai-prompt';
import { dispatchSmartNotification } from '@/lib/pwa/notifications';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { usePageOptions } from '@/lib/storage/page-options';
import { TextInput } from '@/components/ui/FormControls';
import { AppSelect } from '@/components/ui/select';
import { AiPromptPanel, type AiPromptBatch } from '@/components/ai/AiPromptPanel';
import dynamic from 'next/dynamic';
import {
  BatchProgressPanel,
  type BatchProgressItem,
  type BatchProgressState,
} from '@/components/ui/BatchProgressPanel';

const PdfSignStampPanel = dynamic(
  () => import('@/components/studio/pdf/PdfSignStampPanel').then((m) => m.PdfSignStampPanel),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-lg border border-slate-200 dark:border-slate-700/60 bg-white/60 dark:bg-slate-900/40 p-6 text-xs text-slate-500">
        Đang tải công cụ Ký &amp; Đóng dấu PDF...
      </div>
    ),
  }
);

type PdfTab =
  | 'merge'
  | 'split'
  | 'rotate'
  | 'sign-stamp'
  | 'img2pdf'
  | 'pdf2img'
  | 'watermark'
  | 'ai-extract';

interface PdfPageOptions extends Record<string, unknown> {
  tab: PdfTab;
  rangeStr: string;
  pdf2ImgRange: string;
  extractPageRange: string;
  extractScale: '1.5' | '2';
  pdf2ImgFormat: PdfImageFormat;
  pdf2ImgScale: 1.5 | 2 | 3;
  pdf2ImgQuality: number;
  rotateDeg: 0 | 90 | 180 | 270;
  stampText: string;
  addPageNums: boolean;
  orientation: 'portrait' | 'landscape';
}

const VALID_PDF_TABS: PdfTab[] = [
  'merge',
  'split',
  'rotate',
  'sign-stamp',
  'img2pdf',
  'pdf2img',
  'watermark',
  'ai-extract',
];

const DEFAULT_PDF_OPTIONS: PdfPageOptions = {
  tab: 'merge',
  rangeStr: '1-2',
  pdf2ImgRange: '',
  extractPageRange: '',
  extractScale: '2',
  pdf2ImgFormat: 'png',
  pdf2ImgScale: 2,
  pdf2ImgQuality: 92,
  rotateDeg: 90,
  stampText: 'BAN SAO',
  addPageNums: true,
  orientation: 'portrait',
};

function validatePdfOptions(raw: Record<string, unknown>): Partial<PdfPageOptions> {
  const out: Partial<PdfPageOptions> = {};
  if (typeof raw.tab === 'string' && VALID_PDF_TABS.includes(raw.tab as PdfTab)) {
    out.tab = raw.tab as PdfTab;
  }
  if (typeof raw.rangeStr === 'string') out.rangeStr = raw.rangeStr.slice(0, 60);
  if (typeof raw.pdf2ImgRange === 'string') out.pdf2ImgRange = raw.pdf2ImgRange.slice(0, 60);
  if (typeof raw.extractPageRange === 'string') out.extractPageRange = raw.extractPageRange.slice(0, 40);
  if (raw.extractScale === '1.5' || raw.extractScale === '2') out.extractScale = raw.extractScale;
  if (raw.pdf2ImgFormat === 'png' || raw.pdf2ImgFormat === 'jpeg' || raw.pdf2ImgFormat === 'webp') {
    out.pdf2ImgFormat = raw.pdf2ImgFormat;
  }
  if (raw.pdf2ImgScale === 1.5 || raw.pdf2ImgScale === 2 || raw.pdf2ImgScale === 3) {
    out.pdf2ImgScale = raw.pdf2ImgScale;
  }
  if (typeof raw.pdf2ImgQuality === 'number' && raw.pdf2ImgQuality >= 50 && raw.pdf2ImgQuality <= 100) {
    out.pdf2ImgQuality = Math.round(raw.pdf2ImgQuality);
  }
  if (raw.rotateDeg === 0 || raw.rotateDeg === 90 || raw.rotateDeg === 180 || raw.rotateDeg === 270) {
    out.rotateDeg = raw.rotateDeg;
  }
  if (typeof raw.stampText === 'string') out.stampText = raw.stampText.slice(0, 60);
  if (typeof raw.addPageNums === 'boolean') out.addPageNums = raw.addPageNums;
  if (raw.orientation === 'portrait' || raw.orientation === 'landscape') {
    out.orientation = raw.orientation;
  }
  return out;
}

interface PdfOutputItem {
  filename: string;
  blob: Blob;
  detail: string;
  sourceKey: string;
  sourceFileName: string;
  sourceBaseName: string;
  previewUrl?: string;
  width?: number;
  height?: number;
  pageNum?: number;
}

interface PdfOutputGroup {
  sourceKey: string;
  sourceFileName: string;
  sourceBaseName: string;
  items: PdfOutputItem[];
}

function stripFileExtension(filename: string): string {
  const cleaned = filename.trim().replace(/\.[^.]+$/, '').trim();
  return cleaned || 'tai-lieu';
}

interface PdfToolsViewProps {
  aiProviders?: UserAiProvider[];
  selectedProviderId?: string;
  selectedModel?: string;
  isOnline?: boolean;
  initialTab?: string;
  onDataChanged: () => Promise<void>;
}

const EMPTY_BATCH_STATE: BatchProgressState = {
  active: false,
  finished: false,
  total: 0,
  completed: 0,
  failed: 0,
  percent: 0,
  items: [],
};

function yieldFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 0);
    }
  });
}

export function PdfToolsView({
  aiProviders = [],
  selectedProviderId,
  selectedModel,
  isOnline = true,
  initialTab,
  onDataChanged,
}: PdfToolsViewProps) {
  const { t, locale } = useI18n();
  const isEn = locale === 'en';
  const { options: pdfOpts, setOption: setPdfOpt } = usePageOptions<PdfPageOptions>(
    'pdf',
    DEFAULT_PDF_OPTIONS,
    validatePdfOptions
  );
  useEffect(() => {
    if (initialTab && VALID_PDF_TABS.includes(initialTab as PdfTab)) {
      setPdfOpt('tab', initialTab as PdfTab);
    }
  }, [initialTab, setPdfOpt]);
  const {
    tab,
    rangeStr,
    pdf2ImgRange,
    extractPageRange,
    extractScale,
    pdf2ImgFormat,
    pdf2ImgScale,
    pdf2ImgQuality,
    rotateDeg,
    stampText,
    addPageNums,
    orientation,
  } = pdfOpts;
  const setTab = (next: PdfTab) => setPdfOpt('tab', next);
  const setRangeStr = (next: string) => setPdfOpt('rangeStr', next);
  const setPdf2ImgRange = (next: string) => setPdfOpt('pdf2ImgRange', next);
  const setExtractPageRange = (next: string) => setPdfOpt('extractPageRange', next);
  const setExtractScale = (next: '1.5' | '2') => setPdfOpt('extractScale', next);
  const setPdf2ImgFormat = (next: PdfImageFormat) => setPdfOpt('pdf2ImgFormat', next);
  const setPdf2ImgScale = (next: 1.5 | 2 | 3) => setPdfOpt('pdf2ImgScale', next);
  const setPdf2ImgQuality = (next: number) => setPdfOpt('pdf2ImgQuality', next);
  const setRotateDeg = (next: 0 | 90 | 180 | 270) => setPdfOpt('rotateDeg', next);
  const setStampText = (next: string) => setPdfOpt('stampText', next);
  const setAddPageNums = (next: boolean) => setPdfOpt('addPageNums', next);
  const setOrientation = (next: 'portrait' | 'landscape') => setPdfOpt('orientation', next);

  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outputs, setOutputs] = useState<PdfOutputItem[]>([]);
  const [batchProgress, setBatchProgress] = useState<BatchProgressState>(EMPTY_BATCH_STATE);

  useEffect(() => {
    return () => {
      outputs.forEach((o) => {
        if (o.previewUrl) URL.revokeObjectURL(o.previewUrl);
      });
    };
  }, [outputs]);

  const clearOutputs = () => {
    outputs.forEach((o) => {
      if (o.previewUrl) URL.revokeObjectURL(o.previewUrl);
    });
    setOutputs([]);
  };

  const resetForTab = (next: PdfTab) => {
    setTab(next);
    setFiles([]);
    setError(null);
    clearOutputs();
    setBatchProgress(EMPTY_BATCH_STATE);
  };

  const moveFile = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= files.length) return;
    const arr = [...files];
    const [item] = arr.splice(idx, 1);
    arr.splice(nextIdx, 0, item);
    setFiles(arr);
  };

  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 3000);
  };

  const groupedOutputs = useMemo<PdfOutputGroup[]>(() => {
    const map = new Map<string, PdfOutputGroup>();
    for (const item of outputs) {
      const existing = map.get(item.sourceKey);
      if (existing) {
        existing.items.push(item);
      } else {
        map.set(item.sourceKey, {
          sourceKey: item.sourceKey,
          sourceFileName: item.sourceFileName,
          sourceBaseName: item.sourceBaseName,
          items: [item],
        });
      }
    }
    return Array.from(map.values());
  }, [outputs]);

  const handleDownloadGroupZip = async (group: PdfOutputGroup) => {
    if (group.items.length === 0) return;
    const zipBlob = await packageFilesAsZip(
      group.items.map((o) => ({ filename: o.filename, blob: o.blob }))
    );
    downloadBlob(zipBlob, `${group.sourceBaseName}.zip`);
  };

  const handleDownloadAllZip = async () => {
    if (outputs.length === 0) return;
    if (groupedOutputs.length === 1) {
      await handleDownloadGroupZip(groupedOutputs[0]);
      return;
    }
    // Multiple source files: organize per-file folders inside the combined ZIP when any group has multiple items
    const useFolders = groupedOutputs.some((g) => g.items.length > 1);
    const seenFolders = new Map<string, number>();
    const entries: Array<{ filename: string; blob: Blob }> = [];
    for (const group of groupedOutputs) {
      const folderKey = group.sourceBaseName.toLowerCase();
      const dupCount = seenFolders.get(folderKey) ?? 0;
      seenFolders.set(folderKey, dupCount + 1);
      const folderName =
        dupCount > 0 ? `${group.sourceBaseName}-${dupCount + 1}` : group.sourceBaseName;
      for (const item of group.items) {
        entries.push({
          filename: useFolders ? `${folderName}/${item.filename}` : item.filename,
          blob: item.blob,
        });
      }
    }
    const zipBlob = await packageFilesAsZip(entries);
    const prefix =
      tab === 'pdf2img'
        ? `pdf-to-images-${pdf2ImgFormat}-${groupedOutputs.length}-files`
        : `tm-pdf-${tab}-${groupedOutputs.length}-files`;
    downloadBlob(zipBlob, `${prefix}.zip`);
  };

  const handleDownloadEachGroupZip = async () => {
    if (groupedOutputs.length === 0) return;
    for (let i = 0; i < groupedOutputs.length; i++) {
      await handleDownloadGroupZip(groupedOutputs[i]);
      if (i < groupedOutputs.length - 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 260));
      }
    }
  };

  const handleRun = async () => {
    if (files.length === 0) {
      setError(t.pdf.noInputError);
      return;
    }

    setBusy(true);
    setError(null);
    clearOutputs();

    const initialItems: BatchProgressItem[] = files.map((f, i) => ({
      id: `${f.name}-${i}`,
      name: f.name,
      status: 'pending',
    }));

    setBatchProgress({
      active: true,
      finished: false,
      total: files.length,
      completed: 0,
      failed: 0,
      percent: 0,
      currentLabel: files[0]?.name,
      items: initialItems,
    });

    const collected: PdfOutputItem[] = [];
    let completedFiles = 0;
    let failedFiles = 0;
    let lastArtifactId: string | undefined;
    let opId = 'pdf.merge';
    let label: string = t.pdf.defaultOpLabel;

    try {
      if (tab === 'merge' || tab === 'img2pdf') {
        opId = tab === 'merge' ? 'pdf.merge' : 'pdf.images-to-pdf';
        label = tab === 'merge' ? t.pdf.tabMerge : t.pdf.tabImg2Pdf;

        const onStep = (
          current: number,
          total: number,
          filename: string,
          status: 'running' | 'done'
        ) => {
          setBatchProgress((prev) => {
            const targetIdx = status === 'running' ? current : Math.max(0, current - 1);
            const items = prev.items.map((item, i) => {
              if (i < targetIdx) return { ...item, status: 'done' as const };
              if (i === targetIdx) {
                return {
                  ...item,
                  status: status === 'running' ? ('running' as const) : ('done' as const),
                };
              }
              return item;
            });
            const doneCount = items.filter((it) => it.status === 'done').length;
            return {
              ...prev,
              completed: doneCount,
              percent: Math.round(
                ((status === 'running' ? current + 0.35 : current) / Math.max(1, total)) * 100
              ),
              currentLabel: filename,
              items,
            };
          });
        };

        const res =
          tab === 'merge'
            ? await mergePdfFiles(files, onStep)
            : await imagesToPdf(files, orientation, onStep);

        const filename =
          tab === 'merge'
            ? `ghep-${files.length}-tep.pdf`
            : `anh-sang-pdf-${res.pageCount}-trang.pdf`;
        const detail =
          tab === 'merge'
            ? t.pdf.mergedDetail
                .replace('{files}', String(files.length))
                .replace('{pages}', String(res.pageCount))
            : t.pdf.img2PdfDetail
                .replace('{pages}', String(res.pageCount))
                .replace(
                  '{orientation}',
                  orientation === 'portrait' ? t.pdf.portraitWord : t.pdf.landscapeWord
                );

        collected.push({
          blob: res.blob,
          filename,
          detail,
          sourceKey: `${tab}-combined`,
          sourceFileName: filename,
          sourceBaseName: stripFileExtension(filename),
        });
        const artifact = await saveLibraryFile({
          root: 'output',
          folder: 'PDF & DOCX',
          name: filename,
          mime: res.blob.type,
          size: res.blob.size,
          format: 'pdf',
          blob: res.blob,
        });
        lastArtifactId = artifact.id;
        completedFiles = files.length;
      } else {
        for (let i = 0; i < files.length; i++) {
          const f = files[i];
          setBatchProgress((prev) => ({
            ...prev,
            currentLabel: f.name,
            percent: Math.round(((i + 0.1) / files.length) * 100),
            items: prev.items.map((it, idx) =>
              idx === i ? { ...it, status: 'running', detail: undefined, error: undefined } : it
            ),
          }));
          await yieldFrame();

          try {
            if (tab === 'pdf2img') {
              opId = 'pdf.pdf-to-images';
              label = t.pdf.tabPdf2Img;

              const res = await pdfToImages(f, {
                format: pdf2ImgFormat,
                scale: pdf2ImgScale,
                quality: pdf2ImgQuality / 100,
                rangeStr: pdf2ImgRange,
                onPageProgress: (donePages, totalPages, pageNum) => {
                  const fileFraction = (i + donePages / Math.max(1, totalPages)) / files.length;
                  const pageStatus = `${f.name} · ${t.pdf.pageLabel.replace('{num}', String(pageNum))} (${donePages}/${totalPages})`;
                  setBatchProgress((prev) => ({
                    ...prev,
                    currentLabel: pageStatus,
                    percent: Math.round(fileFraction * 100),
                    items: prev.items.map((it, idx) =>
                      idx === i
                        ? {
                            ...it,
                            status: 'running',
                            detail: `${donePages}/${totalPages} ${t.pdf.pageLabel.replace('{num}', String(pageNum))}`,
                          }
                        : it
                    ),
                  }));
                },
              });

              const sourceKey = `file-${i}-${f.name}`;
              const sourceBaseName = stripFileExtension(f.name);
              for (const img of res.images) {
                const previewUrl = URL.createObjectURL(img.blob);
                collected.push({
                  filename: img.filename,
                  blob: img.blob,
                  sourceKey,
                  sourceFileName: f.name,
                  sourceBaseName,
                  previewUrl,
                  width: img.width,
                  height: img.height,
                  pageNum: img.pageNum,
                  detail: `${img.width}×${img.height}px · ${(img.blob.size / 1024).toFixed(1)} KB`,
                });
                const artifact = await saveLibraryFile({
                  root: 'output',
                  folder: t.pdf.pdf2ImgFolderName,
                  name: img.filename,
                  mime: img.blob.type,
                  size: img.blob.size,
                  format: pdf2ImgFormat,
                  blob: img.blob,
                });
                lastArtifactId = artifact.id;
              }

              const fileDetail = t.pdf.pdf2ImgDetail
                .replace('{pages}', String(res.images.length))
                .replace('{format}', pdf2ImgFormat.toUpperCase())
                .replace('{scale}', String(pdf2ImgScale));

              completedFiles++;
              setBatchProgress((prev) => ({
                ...prev,
                completed: completedFiles,
                percent: Math.round(((i + 1) / files.length) * 100),
                items: prev.items.map((it, idx) =>
                  idx === i ? { ...it, status: 'done', detail: fileDetail } : it
                ),
              }));
            } else if (tab === 'split') {
              opId = 'pdf.split';
              label = t.pdf.tabSplit;
              const res = await splitPdfFile(f, rangeStr);
              const sourceBaseName = stripFileExtension(f.name);
              const filename = `${sourceBaseName}-tach.pdf`;
              const detail = t.pdf.splitDetail
                .replace('{pages}', String(res.pageCount))
                .replace('{total}', String(res.totalOriginal))
                .replace('{range}', rangeStr);
              collected.push({
                blob: res.blob,
                filename,
                detail,
                sourceKey: `file-${i}-${f.name}`,
                sourceFileName: f.name,
                sourceBaseName,
              });
              const artifact = await saveLibraryFile({
                root: 'output',
                folder: 'PDF & DOCX',
                name: filename,
                mime: res.blob.type,
                size: res.blob.size,
                format: 'pdf',
                blob: res.blob,
              });
              lastArtifactId = artifact.id;
              completedFiles++;
              setBatchProgress((prev) => ({
                ...prev,
                completed: completedFiles,
                percent: Math.round(((i + 1) / files.length) * 100),
                items: prev.items.map((it, idx) =>
                  idx === i ? { ...it, status: 'done', detail } : it
                ),
              }));
            } else if (tab === 'rotate') {
              opId = 'pdf.rotate';
              label = t.pdf.tabRotate;
              const res = await rotateAndStampPdf(f, {
                rotateDeg,
                stampText,
                addPageNumbers: addPageNums,
              });
              const sourceBaseName = stripFileExtension(f.name);
              const filename = `${sourceBaseName}-dong-dau.pdf`;
              const detail = t.pdf.rotateDetail
                .replace('{pages}', String(res.pageCount))
                .replace('{deg}', String(rotateDeg));
              collected.push({
                blob: res.blob,
                filename,
                detail,
                sourceKey: `file-${i}-${f.name}`,
                sourceFileName: f.name,
                sourceBaseName,
              });
              const artifact = await saveLibraryFile({
                root: 'output',
                folder: 'PDF & DOCX',
                name: filename,
                mime: res.blob.type,
                size: res.blob.size,
                format: 'pdf',
                blob: res.blob,
              });
              lastArtifactId = artifact.id;
              completedFiles++;
              setBatchProgress((prev) => ({
                ...prev,
                completed: completedFiles,
                percent: Math.round(((i + 1) / files.length) * 100),
                items: prev.items.map((it, idx) =>
                  idx === i ? { ...it, status: 'done', detail } : it
                ),
              }));
            } else {
              const isDocx = f.name.toLowerCase().endsWith('.docx');
              const sourceBaseName = stripFileExtension(f.name);
              if (isDocx) {
                opId = 'doc.remove-watermark';
                label = t.pdf.docxCleanLabel;
                const res = await removeDocxWatermarks(f);
                const filename = `${sourceBaseName}-sach.docx`;
                const detail = t.pdf.docxCleanDetail.replace('{count}', String(res.removedShapes));
                collected.push({
                  blob: res.blob,
                  filename,
                  detail,
                  sourceKey: `file-${i}-${f.name}`,
                  sourceFileName: f.name,
                  sourceBaseName,
                });
                const artifact = await saveLibraryFile({
                  root: 'output',
                  folder: 'PDF & DOCX',
                  name: filename,
                  mime: res.blob.type,
                  size: res.blob.size,
                  format: 'docx',
                  blob: res.blob,
                });
                lastArtifactId = artifact.id;
                completedFiles++;
                setBatchProgress((prev) => ({
                  ...prev,
                  completed: completedFiles,
                  percent: Math.round(((i + 1) / files.length) * 100),
                  items: prev.items.map((it, idx) =>
                    idx === i ? { ...it, status: 'done', detail } : it
                  ),
                }));
              } else {
                opId = 'pdf.clean-watermark';
                label = t.pdf.pdfCleanLabel;
                const res = await cleanPdfWatermarks(f);
                const filename = `${sourceBaseName}-sach.pdf`;
                const detail = t.pdf.pdfCleanDetail
                  .replace('{pages}', String(res.pageCount))
                  .replace('{count}', String(res.removedCount));
                collected.push({
                  blob: res.blob,
                  filename,
                  detail,
                  sourceKey: `file-${i}-${f.name}`,
                  sourceFileName: f.name,
                  sourceBaseName,
                });
                const artifact = await saveLibraryFile({
                  root: 'output',
                  folder: 'PDF & DOCX',
                  name: filename,
                  mime: res.blob.type,
                  size: res.blob.size,
                  format: 'pdf',
                  blob: res.blob,
                });
                lastArtifactId = artifact.id;
                completedFiles++;
                setBatchProgress((prev) => ({
                  ...prev,
                  completed: completedFiles,
                  percent: Math.round(((i + 1) / files.length) * 100),
                  items: prev.items.map((it, idx) =>
                    idx === i ? { ...it, status: 'done', detail } : it
                  ),
                }));
              }
            }
          } catch (fileErr) {
            failedFiles++;
            const msg = fileErr instanceof Error ? fileErr.message : t.pdf.processError;
            setBatchProgress((prev) => ({
              ...prev,
              failed: failedFiles,
              percent: Math.round(((i + 1) / files.length) * 100),
              items: prev.items.map((it, idx) =>
                idx === i ? { ...it, status: 'error', error: msg } : it
              ),
            }));
          }
          await yieldFrame();
        }
      }

      setOutputs(collected);
      setBatchProgress((prev) => ({
        ...prev,
        active: false,
        finished: true,
        completed: completedFiles,
        failed: failedFiles,
        percent: 100,
        currentLabel: undefined,
      }));

      if (collected.length > 0) {
        const outputSummary =
          collected.length === 1
            ? collected[0].filename
            : `${collected.length} ${t.image.files} (${collected[0].filename}, ...)`;

        await saveJob({
          id: `job-pdf-${Date.now()}`,
          opId,
          label,
          runtime: 'browser',
          status: failedFiles > 0 && completedFiles === 0 ? 'failed' : 'completed',
          progress: 100,
          inputSummary: files.map((f) => f.name).join(', '),
          outputSummary,
          artifactFileId: lastArtifactId,
          createdAt: new Date().toISOString(),
          finishedAt: new Date().toISOString(),
        });
        await onDataChanged();

        await dispatchSmartNotification({
          title: t.pdf.notifDoneTitle.replace('{label}', label),
          body: collected[0].detail,
          category: 'job',
          targetView: 'library',
        });
      } else if (failedFiles > 0) {
        setError(t.pdf.processError);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.pdf.processError;
      setError(msg);
      setBatchProgress((prev) => ({
        ...prev,
        active: false,
        finished: true,
        failed: Math.max(1, prev.failed),
        items: prev.items.map((it) =>
          it.status === 'running' || it.status === 'pending'
            ? { ...it, status: 'error', error: msg }
            : it
        ),
      }));
    } finally {
      setBusy(false);
    }
  };

  const tabs: Array<{ id: PdfTab; label: string; icon: typeof Files }> = [
    { id: 'merge', label: t.pdf.tabMerge, icon: Files },
    { id: 'split', label: t.pdf.tabSplit, icon: Scissors },
    { id: 'rotate', label: t.pdf.tabRotate, icon: RotateCw },
    { id: 'sign-stamp', label: isEn ? 'Sign, Stamp & QR' : 'Ký tên, Đóng dấu & QR', icon: Stamp },
    { id: 'img2pdf', label: t.pdf.tabImg2Pdf, icon: Images },
    { id: 'pdf2img', label: t.pdf.tabPdf2Img, icon: FileImage },
    { id: 'watermark', label: t.pdf.tabWatermark, icon: Eraser },
    { id: 'ai-extract', label: isEn ? 'AI Extract' : 'Trích xuất AI', icon: Sparkles },
  ];

  const accept =
    tab === 'img2pdf'
      ? 'image/png,image/jpeg,image/webp'
      : tab === 'watermark'
      ? '.pdf,.docx'
      : tab === 'ai-extract'
      ? '.pdf,.docx,.txt,.md,.csv,.json,image/png,image/jpeg,image/webp'
      : '.pdf';

  const acceptLabel =
    tab === 'img2pdf'
      ? 'PNG, JPG, WEBP'
      : tab === 'watermark'
      ? 'PDF, DOCX'
      : tab === 'ai-extract'
      ? 'PDF, DOCX, TXT, MD, CSV, JSON, PNG, JPG, WEBP'
      : 'PDF';

  const progressLabels = {
    title: t.pdf.batchQueueTitle,
    running: t.pdf.batchRunning,
    completed: t.pdf.batchCompleted,
    failed: t.pdf.batchFailed,
    itemPending: t.pdf.batchItemPending,
    itemRunning: t.pdf.batchItemProcessing,
    itemDone: t.pdf.batchItemDone,
    itemError: t.pdf.batchItemError,
  };

  return (
    <div className="space-y-5 min-w-0">
      <div>
        <h1 className="text-sm sm:text-base font-medium text-slate-900 dark:text-slate-100">
          {t.pdf.title}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {t.pdf.subtitle}
        </p>
      </div>

      <div className="flex items-center gap-1 overflow-x-auto max-w-full rounded-lg bg-slate-200/70 dark:bg-slate-800/70 p-1 sm:flex-wrap sm:w-fit">
        {tabs.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => resetForTab(item.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-normal transition-colors whitespace-nowrap ${
                tab === item.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {tab === 'watermark' && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 dark:border-amber-900/70 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-900 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <p>
            <strong>{t.pdf.legalNoticeTitle}</strong> {t.pdf.legalNoticeBody}
          </p>
        </div>
      )}

      {tab === 'sign-stamp' ? (
        <PdfSignStampPanel onDataChanged={onDataChanged} />
      ) : (
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
        <div
          className={`${
            tab === 'ai-extract' ? 'lg:col-span-5' : 'lg:col-span-7'
          } min-w-0 glass-surface rounded-2xl p-4 sm:p-5 space-y-4`}
        >
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragOver(false);
              const dropped = Array.from(e.dataTransfer.files || []).filter((f) => {
                const lower = f.name.toLowerCase();
                if (tab === 'img2pdf') {
                  return /\.(png|jpe?g|webp)$/i.test(lower) || f.type.startsWith('image/');
                }
                if (tab === 'watermark') {
                  return lower.endsWith('.pdf') || lower.endsWith('.docx');
                }
                if (tab === 'ai-extract') {
                  return (
                    /\.(pdf|docx|txt|md|csv|json|png|jpe?g|webp)$/i.test(lower) ||
                    f.type.startsWith('image/') ||
                    f.type === 'application/pdf'
                  );
                }
                return lower.endsWith('.pdf') || f.type === 'application/pdf';
              });
              if (dropped.length > 0) {
                setFiles((prev) => [...prev, ...dropped]);
                setBatchProgress(EMPTY_BATCH_STATE);
              }
            }}
            className={`flex flex-col items-center justify-center rounded-xl border border-dashed ${
              tab === 'ai-extract' ? 'p-5 sm:p-6' : 'p-6 sm:p-7'
            } text-center cursor-pointer transition-colors ${
              isDragOver
                ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40 ring-2 ring-blue-500/20'
                : 'border-slate-300 dark:border-slate-700 bg-slate-100/60 dark:bg-slate-950/50 hover:border-blue-500'
            }`}
          >
            <Upload className="h-6 w-6 sm:h-7 sm:w-7 text-blue-600 dark:text-blue-400 mb-2" />
            <span className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100">
              {isDragOver ? t.pdf.dropHintActive : t.pdf.pickMulti}
            </span>
            <span className="mt-1 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 break-words max-w-full px-1">
              {t.pdf.acceptedFormats}: {acceptLabel}
            </span>
            <input
              type="file"
              accept={accept}
              multiple
              className="sr-only"
              onChange={(e) => {
                const picked = Array.from(e.target.files || []);
                if (picked.length > 0) {
                  setFiles((prev) => [...prev, ...picked]);
                  setBatchProgress(EMPTY_BATCH_STATE);
                }
                e.target.value = '';
              }}
            />
          </label>

          {files.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="font-mono-tabular">
                  {files.length} {t.image.files}
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setFiles([]);
                    clearOutputs();
                    setBatchProgress(EMPTY_BATCH_STATE);
                  }}
                  className="btn-glass-ghost h-7 px-2 text-red-600 dark:text-red-400 disabled:opacity-40"
                >
                  {t.pdf.clearFiles}
                </button>
              </div>
              <div className="divide-y divide-slate-200/60 dark:divide-slate-800/70 rounded-xl border border-slate-200/80 dark:border-slate-800/80 max-h-60 overflow-y-auto bg-white/50 dark:bg-slate-950/40">
                {files.map((f, idx) => (
                  <div
                    key={`${f.name}-${idx}`}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        <span className="font-mono-tabular text-slate-400 mr-1">{idx + 1}.</span>
                        {f.name}
                      </p>
                      <p className="font-mono-tabular text-slate-500 dark:text-slate-400">
                        {(f.size / 1024).toFixed(1)} KB
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={busy || idx === 0}
                        onClick={() => moveFile(idx, -1)}
                        className="rounded-md p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30"
                        aria-label="Move up"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={busy || idx === files.length - 1}
                        onClick={() => moveFile(idx, 1)}
                        className="rounded-md p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30"
                        aria-label="Move down"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                        className="rounded-md p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 disabled:opacity-30"
                        aria-label={t.common.delete}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'ai-extract' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-200/70 dark:border-white/[0.06]">
              <TextInput
                label={isEn ? 'PDF page range (optional)' : 'Khoảng trang PDF (tùy chọn)'}
                type="text"
                maxLength={40}
                value={extractPageRange}
                onChange={(e) => setExtractPageRange(e.target.value)}
                placeholder={isEn ? 'All pages (e.g. 1-4)' : 'Tất cả trang (vd: 1-4)'}
                showCount={false}
                className="font-mono-tabular"
              />
              <div className="min-w-0 space-y-1">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  {isEn ? 'PDF image quality' : 'Độ nét trang PDF'}
                </label>
                <AppSelect
                  value={extractScale}
                  onValueChange={(v) => setExtractScale(v as '1.5' | '2')}
                  aria-label={isEn ? 'PDF image quality' : 'Độ nét trang PDF'}
                >
                  <option value="2">
                    {isEn ? '2.0x (Sharp small text)' : '2.0x (Rõ chữ nhỏ)'}
                  </option>
                  <option value="1.5">
                    {isEn ? '1.5x (Faster)' : '1.5x (Nhanh hơn)'}
                  </option>
                </AppSelect>
              </div>
            </div>
          )}

          {tab !== 'ai-extract' && (
            <BatchProgressPanel state={batchProgress} labels={progressLabels} />
          )}
        </div>

        {tab === 'ai-extract' ? (
          <div className="lg:col-span-7 min-w-0">
            <AiPromptPanel
              scope="extract"
              task="ai-extract"
              aiProviders={aiProviders}
              defaultProviderId={selectedProviderId}
              defaultModel={selectedModel}
              isOnline={isOnline}
              onDataChanged={onDataChanged}
              title={
                isEn
                  ? 'AI Extraction (Prompt & Custom Presets)'
                  : 'Trích xuất Dữ liệu AI (Prompt & Presets)'
              }
              subtitle={
                isEn
                  ? 'Create reusable presets (with optional CSV sample & categories) or write a prompt to batch-extract PDF, DOCX & images.'
                  : 'Tạo và quản lý Preset tùy chỉnh (hỗ trợ nạp mẫu CSV & danh mục) hoặc nhập Prompt để trích xuất hàng loạt PDF, DOCX và ảnh.'
              }
              runLabel={
                files.length > 1
                  ? isEn
                    ? `Run AI on ${files.length} files`
                    : `Trích xuất AI (${files.length} tệp)`
                  : isEn
                  ? 'Run AI Extraction'
                  : 'Chạy trích xuất AI'
              }
              quickPrompts={[
                {
                  label: isEn ? 'Price list JSON' : 'Bảng giá JSON',
                  prompt: isEn
                    ? 'Extract all products, SKUs, specifications, units, prices, and variants into valid JSON.'
                    : 'Trích xuất toàn bộ sản phẩm, mã hàng (SKU), quy cách, đơn vị, đơn giá và biến thể sang JSON chuẩn.',
                  outputFormat: 'json',
                },
                {
                  label: isEn ? 'CSV Table' : 'Bảng CSV Excel',
                  prompt: isEn
                    ? 'Extract all rows and columns from tables in these pages into a clean CSV.'
                    : 'Trích xuất toàn bộ các bảng dữ liệu trong tài liệu này thành bảng CSV chuẩn có tiêu đề cột.',
                  outputFormat: 'csv',
                },
                {
                  label: isEn ? 'Markdown OCR' : 'Số hóa Markdown',
                  prompt: isEn
                    ? 'Digitize all text, headings, and tables accurately into clean Markdown.'
                    : 'Số hóa toàn bộ văn bản, tiêu đề và bảng biểu giữ nguyên dấu tiếng Việt sang Markdown sạch.',
                  outputFormat: 'markdown',
                },
                {
                  label: isEn ? 'Summary' : 'Tóm tắt chính',
                  prompt: isEn
                    ? 'Summarize the key points, figures, dates, and action items in this document.'
                    : 'Tóm tắt nội dung cốt lõi, các con số, mốc thời gian và đầu việc quan trọng của tài liệu.',
                  outputFormat: 'markdown',
                },
              ]}
              getBatches={async () => {
                if (files.length === 0) {
                  throw new Error(
                    isEn
                      ? 'Please upload at least one PDF, DOCX, text, or image file first.'
                      : 'Vui lòng tải lên ít nhất một tệp PDF, DOCX, văn bản hoặc ảnh trước khi chạy trích xuất AI.'
                  );
                }

                const scaleNum = Number(extractScale) as 1.5 | 2;
                const pageRange = extractPageRange.trim() || undefined;

                // Lazy per-file batches: renders 1 PDF at a time (prevents GPU canvas memory exhaustion on 40+ PDFs)
                // and attaches BOTH the page image AND the native row-aligned PDF text layer.
                return files.map((f): AiPromptBatch => ({
                  label: f.name,
                  prepare: async (onStep) => {
                    const lower = f.name.toLowerCase();
                    if (lower.endsWith('.pdf') || f.type === 'application/pdf') {
                      const rendered = await pdfToImages(f, {
                        format: 'jpeg',
                        scale: scaleNum,
                        quality: 0.86,
                        rangeStr: pageRange,
                        includeText: true,
                        onPageProgress: (donePages, totalPages, pageNum) => {
                          onStep?.(
                            `${f.name} · ${
                              isEn ? `page ${pageNum}` : `trang ${pageNum}`
                            } (${donePages}/${totalPages})`
                          );
                        },
                      });
                      const subBatches: AiPromptBatch[] = [];
                      for (const page of rendered.images) {
                        const pageLabel =
                          rendered.images.length > 1
                            ? `${f.name} · ${isEn ? 'page' : 'trang'} ${page.pageNum}`
                            : f.name;
                        const imgInput = await fileToAiImageInput(page.blob, pageLabel);
                        subBatches.push({
                          label: pageLabel,
                          images: [imgInput],
                          text: page.text
                            ? `[Văn bản lớp text trích trực tiếp từ ${pageLabel} — đối chiếu với ảnh trang đính kèm để đảm bảo chính xác 100% mã hàng, giá và kích thước]\n${page.text}`
                            : undefined,
                          inputSummary: pageLabel,
                        });
                      }
                      return subBatches;
                    }
                    if (f.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(lower)) {
                      const imgInput = await fileToAiImageInput(f, f.name);
                      return [
                        {
                          label: f.name,
                          images: [imgInput],
                          inputSummary: f.name,
                        },
                      ];
                    }
                    const model = await parseFileToDocModel(f);
                    return [
                      {
                        label: f.name,
                        text: `=== ${f.name} ===\n${docModelToPlainText(model)}`,
                        inputSummary: f.name,
                      },
                    ];
                  },
                }));
              }}
              onApplyResult={async (res) => {
                const ext =
                  res.format === 'json'
                    ? 'json'
                    : res.format === 'csv'
                    ? 'csv'
                    : res.format === 'markdown'
                    ? 'md'
                    : res.format === 'html'
                    ? 'html'
                    : 'txt';
                const mime =
                  ext === 'json'
                    ? 'application/json;charset=utf-8'
                    : ext === 'csv'
                    ? 'text/csv;charset=utf-8'
                    : ext === 'md'
                    ? 'text/markdown;charset=utf-8'
                    : ext === 'html'
                    ? 'text/html;charset=utf-8'
                    : 'text/plain;charset=utf-8';
                const content =
                  ext === 'csv' && !res.outputText.startsWith('\uFEFF')
                    ? `\uFEFF${res.outputText}`
                    : res.outputText;
                const blob = new Blob([content], { type: mime });
                const base = (files[0]?.name || 'ai-extract').replace(/\.[^.]+$/, '');
                const finalName = res.suggestedFilename || `${base}-extracted.${ext}`;
                await saveLibraryFile({
                  root: 'output',
                  folder: 'AI Extract',
                  name: finalName,
                  mime,
                  size: blob.size,
                  format: ext,
                  blob,
                });
                await onDataChanged();
              }}
              applyLabel={isEn ? 'Save to Library' : 'Lưu vào Thư viện'}
            />
          </div>
        ) : (
        <div className="lg:col-span-5 min-w-0 glass-surface rounded-2xl p-4 sm:p-5 space-y-4">
          <h2 className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100">
            {t.pdf.optionsTitle}
          </h2>

          {tab === 'split' && (
            <TextInput
              label={t.pdf.pageRangeLabel}
              type="text"
              maxLength={60}
              value={rangeStr}
              onChange={(e) => setRangeStr(e.target.value)}
              className="font-mono-tabular"
            />
          )}

          {tab === 'rotate' && (
            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t.pdf.rotateAngle}
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {([0, 90, 180, 270] as const).map((deg) => (
                    <button
                      key={deg}
                      type="button"
                      onClick={() => setRotateDeg(deg)}
                      className={`h-7 font-mono-tabular ${
                        rotateDeg === deg ? 'btn-glass-primary' : 'btn-glass'
                      }`}
                    >
                      {deg}°
                    </button>
                  ))}
                </div>
              </div>
              <TextInput
                label={t.pdf.stampLabel}
                type="text"
                maxLength={60}
                value={stampText}
                onChange={(e) => setStampText(e.target.value)}
                placeholder="BAN SAO / INTERNAL"
              />
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={addPageNums}
                  onChange={(e) => setAddPageNums(e.target.checked)}
                  className="h-4 w-4 rounded"
                />
                <span>{t.pdf.pageNumLabel}</span>
              </label>
            </div>
          )}

          {tab === 'img2pdf' && (
            <div className="flex gap-2">
              {(['portrait', 'landscape'] as const).map((o) => (
                <button
                  key={o}
                  type="button"
                  onClick={() => setOrientation(o)}
                  className={`flex-1 h-8 ${
                    orientation === o ? 'btn-glass-primary' : 'btn-glass'
                  }`}
                >
                  {o === 'portrait' ? t.pdf.portrait : t.pdf.landscape}
                </button>
              ))}
            </div>
          )}

          {tab === 'pdf2img' && (
            <div className="space-y-3.5">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t.pdf.pdf2ImgFormat}
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['png', 'jpeg', 'webp'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => setPdf2ImgFormat(fmt)}
                      className={`h-8 uppercase ${
                        pdf2ImgFormat === fmt ? 'btn-glass-primary' : 'btn-glass'
                      }`}
                    >
                      {fmt}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t.pdf.pdf2ImgScale}
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { value: 1.5 as const, label: '1.5x (108 DPI)' },
                      { value: 2 as const, label: '2.0x (144 DPI)' },
                      { value: 3 as const, label: '3.0x (216 DPI)' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setPdf2ImgScale(opt.value)}
                      className={`h-8 text-[11px] font-mono-tabular ${
                        pdf2ImgScale === opt.value ? 'btn-glass-primary' : 'btn-glass'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {pdf2ImgFormat !== 'png' && (
                <div>
                  <div className="flex justify-between text-xs text-slate-600 dark:text-slate-400 mb-1">
                    <span>{t.pdf.pdf2ImgQuality}</span>
                    <span className="font-mono-tabular">{pdf2ImgQuality}%</span>
                  </div>
                  <input
                    type="range"
                    min={50}
                    max={100}
                    value={pdf2ImgQuality}
                    onChange={(e) => setPdf2ImgQuality(Number(e.target.value))}
                    className="w-full accent-blue-600"
                  />
                </div>
              )}

              <TextInput
                label={t.pdf.pdf2ImgRangeLabel}
                type="text"
                maxLength={60}
                value={pdf2ImgRange}
                onChange={(e) => setPdf2ImgRange(e.target.value)}
                placeholder={t.pdf.pdf2ImgRangePh}
                className="font-mono-tabular"
              />
            </div>
          )}

          {error && (
            <p className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 p-3 text-xs text-red-700 dark:text-red-300">
              {error}
            </p>
          )}

          <button
            type="button"
            onClick={handleRun}
            disabled={busy || files.length === 0}
            className="btn-glass-primary h-8 px-3 w-full disabled:opacity-50"
          >
            {busy ? t.pdf.processing : t.pdf.runNow}
          </button>

          {outputs.length > 0 && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                    {outputs.length === 1
                      ? outputs[0].filename
                      : groupedOutputs.length > 1
                      ? `${groupedOutputs.length} ${isEn ? 'source files' : 'tệp nguồn'} · ${outputs.length} ${isEn ? 'outputs' : 'kết quả'}`
                      : t.pdf.batchOutputsTitle.replace('{count}', String(outputs.length))}
                  </span>
                </div>
                {outputs.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleDownloadAllZip}
                      className="btn-glass-primary h-7 px-2.5"
                      title={
                        groupedOutputs.length === 1
                          ? `${groupedOutputs[0].sourceBaseName}.zip`
                          : isEn
                          ? 'Download all outputs in one ZIP'
                          : 'Tải toàn bộ kết quả vào 1 tệp ZIP'
                      }
                    >
                      <Archive className="h-3.5 w-3.5" />
                      <span>
                        {groupedOutputs.length === 1
                          ? isEn
                            ? 'Download ZIP'
                            : 'Tải ZIP'
                          : isEn
                          ? 'ZIP All'
                          : 'ZIP toàn bộ'}
                      </span>
                    </button>
                    {groupedOutputs.length > 1 && (
                      <button
                        type="button"
                        onClick={handleDownloadEachGroupZip}
                        className="btn-glass h-7 px-2.5"
                        title={
                          isEn
                            ? 'Download one ZIP per source file (named after each file)'
                            : 'Tải riêng từng tệp ZIP theo tên từng tệp gốc'
                        }
                      >
                        <Archive className="h-3.5 w-3.5" />
                        <span>{isEn ? 'ZIP per file' : 'ZIP từng file'}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {outputs.length === 1 ? (
                <>
                  <p className="text-xs text-slate-600 dark:text-slate-400">{outputs[0].detail}</p>
                  <button
                    type="button"
                    onClick={() => downloadBlob(outputs[0].blob, outputs[0].filename)}
                    className="btn-glass h-8 px-3 w-full"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{t.pdf.downloadOutput}</span>
                  </button>
                </>
              ) : (
                <div className="max-h-56 overflow-y-auto space-y-2">
                  {groupedOutputs.map((group) => (
                    <div
                      key={group.sourceKey}
                      className="rounded-lg border border-emerald-200/70 dark:border-emerald-900/60 bg-white/75 dark:bg-slate-900/70 p-2 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="truncate font-medium text-slate-900 dark:text-slate-100">
                            {group.sourceFileName}
                          </p>
                          <p className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                            {group.items.length === 1
                              ? group.items[0].detail
                              : `${group.items.length} ${isEn ? 'output files' : 'tệp kết quả'} · ${group.sourceBaseName}.zip`}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {group.items.length === 1 ? (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  downloadBlob(group.items[0].blob, group.items[0].filename)
                                }
                                className="btn-glass h-7 px-2"
                                title={group.items[0].filename}
                              >
                                <Download className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDownloadGroupZip(group)}
                                className="btn-glass h-7 px-2"
                                title={`${group.sourceBaseName}.zip`}
                              >
                                <Archive className="h-3 w-3" />
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleDownloadGroupZip(group)}
                              className="btn-glass h-7 px-2 text-[11px]"
                              title={`${group.sourceBaseName}.zip`}
                            >
                              <Archive className="h-3 w-3" />
                              <span>.zip</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
        )}
      </div>
      )}

      {tab === 'pdf2img' && groupedOutputs.length > 0 && (
        <div className="glass-surface rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100">
                {t.pdf.pdf2ImgPreviewTitle.replace('{count}', String(outputs.length))}
                {groupedOutputs.length > 1
                  ? ` (${groupedOutputs.length} ${isEn ? 'PDF files' : 'tệp PDF'})`
                  : ''}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {groupedOutputs.length > 1
                  ? isEn
                    ? 'Results are grouped per PDF file. Download all in one ZIP (with folders) or download separate ZIPs named after each file.'
                    : 'Kết quả đã được chia riêng theo từng tệp PDF. Bạn có thể tải ZIP toàn bộ (chia thư mục) hoặc tải ZIP riêng theo tên từng tệp.'
                  : `${isEn ? 'Default ZIP name:' : 'Tên tệp ZIP mặc định:'} ${groupedOutputs[0].sourceBaseName}.zip`}
              </p>
            </div>
            {outputs.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleDownloadAllZip}
                  className="btn-glass-primary h-8 px-3"
                >
                  <Archive className="h-3.5 w-3.5" />
                  <span>
                    {groupedOutputs.length > 1
                      ? isEn
                        ? 'Download All ZIP'
                        : 'Tải ZIP toàn bộ'
                      : `${isEn ? 'Download ZIP' : 'Tải ZIP'} (${groupedOutputs[0].sourceBaseName}.zip)`}
                  </span>
                </button>
                {groupedOutputs.length > 1 && (
                  <button
                    type="button"
                    onClick={handleDownloadEachGroupZip}
                    className="btn-glass h-8 px-3"
                  >
                    <Archive className="h-3.5 w-3.5" />
                    <span>{isEn ? 'Download ZIP per File' : 'Tải ZIP từng file'}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="space-y-4">
            {groupedOutputs.map((group) => (
              <div
                key={group.sourceKey}
                className="rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-white/45 dark:bg-slate-950/35 p-3.5 sm:p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200/70 dark:border-slate-800/70">
                  <div className="min-w-0">
                    <h3 className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                      {group.sourceFileName}
                    </h3>
                    <p className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                      {group.items.length} {isEn ? 'page(s)' : 'ảnh'} · {pdf2ImgFormat.toUpperCase()} ·{' '}
                      {group.sourceBaseName}.zip
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {group.items.length === 1 ? (
                      <button
                        type="button"
                        onClick={() => downloadBlob(group.items[0].blob, group.items[0].filename)}
                        className="btn-glass h-7 px-2.5"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>{t.common.download}</span>
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => handleDownloadGroupZip(group)}
                      className="btn-glass h-7 px-2.5"
                      title={`${group.sourceBaseName}.zip`}
                    >
                      <Archive className="h-3.5 w-3.5" />
                      <span>
                        {isEn ? 'Download ZIP' : 'Tải ZIP file này'} ({group.sourceBaseName}.zip)
                      </span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                  {group.items.map((img, idx) => (
                    <div
                      key={`${img.filename}-${idx}`}
                      className="rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-950/70 overflow-hidden flex flex-col"
                    >
                      {img.previewUrl && (
                        <div className="aspect-[3/4] bg-slate-100 dark:bg-slate-900 flex items-center justify-center overflow-hidden p-2">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={img.previewUrl}
                            alt={img.filename}
                            className="max-h-full max-w-full object-contain shadow-xs"
                            referrerPolicy="no-referrer"
                          />
                        </div>
                      )}
                      <div className="p-2.5 flex items-center justify-between gap-2 border-t border-slate-200/70 dark:border-slate-800/80">
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                            {img.pageNum
                              ? t.pdf.pageLabel.replace('{num}', String(img.pageNum))
                              : img.filename}
                          </p>
                          <p className="text-[10px] font-mono-tabular text-slate-500 dark:text-slate-400 truncate">
                            {img.detail}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => downloadBlob(img.blob, img.filename)}
                          className="btn-glass h-7 px-2 shrink-0"
                          aria-label={t.common.download}
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
