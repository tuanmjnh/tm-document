'use client';

import { useState } from 'react';
import {
  Files,
  Scissors,
  RotateCw,
  Images,
  Eraser,
  Download,
  Upload,
  AlertTriangle,
  CheckCircle2,
  ArrowUp,
  ArrowDown,
  Trash2,
} from 'lucide-react';
import {
  cleanPdfWatermarks,
  imagesToPdf,
  mergePdfFiles,
  removeDocxWatermarks,
  rotateAndStampPdf,
  splitPdfFile,
} from '@/shared/engine/pdf-tools';
import { saveJob, saveLibraryFile } from '@/lib/cache/offline-db';
import { dispatchSmartNotification } from '@/lib/pwa/notifications';
import { useI18n } from '@/lib/i18n/I18nProvider';

type PdfTab = 'merge' | 'split' | 'rotate' | 'img2pdf' | 'watermark';

interface PdfToolsViewProps {
  onDataChanged: () => Promise<void>;
}

export function PdfToolsView({ onDataChanged }: PdfToolsViewProps) {
  const { t, locale } = useI18n();
  const [tab, setTab] = useState<PdfTab>('merge');
  const [files, setFiles] = useState<File[]>([]);
  const [rangeStr, setRangeStr] = useState('1-2');
  const [rotateDeg, setRotateDeg] = useState<0 | 90 | 180 | 270>(90);
  const [stampText, setStampText] = useState('BAN SAO');
  const [addPageNums, setAddPageNums] = useState(true);
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [output, setOutput] = useState<{ blob: Blob; filename: string; detail: string } | null>(null);

  const resetForTab = (next: PdfTab) => {
    setTab(next);
    setFiles([]);
    setError(null);
    setOutput(null);
  };

  const moveFile = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= files.length) return;
    const arr = [...files];
    const [item] = arr.splice(idx, 1);
    arr.splice(nextIdx, 0, item);
    setFiles(arr);
  };

  const handleRun = async () => {
    if (files.length === 0) {
      setError(
        locale === 'en'
          ? 'Please select at least one input file.'
          : 'Vui lòng chọn ít nhất một tệp đầu vào.'
      );
      return;
    }
    setBusy(true);
    setError(null);
    setOutput(null);

    try {
      let blob: Blob;
      let filename: string;
      let detail: string;
      let opId = 'pdf.merge';
      let label = locale === 'en' ? 'PDF Operation' : 'Xử lý PDF';

      if (tab === 'merge') {
        const res = await mergePdfFiles(files);
        blob = res.blob;
        filename = `ghep-${files.length}-tep.pdf`;
        detail =
          locale === 'en'
            ? `Merged ${files.length} files into ${res.pageCount} pages.`
            : `Đã ghép ${files.length} tệp thành ${res.pageCount} trang.`;
        opId = 'pdf.merge';
        label = t.pdf.tabMerge;
      } else if (tab === 'split') {
        const res = await splitPdfFile(files[0], rangeStr);
        blob = res.blob;
        filename = `${files[0].name.replace(/\.pdf$/i, '')}-tach.pdf`;
        detail =
          locale === 'en'
            ? `Extracted ${res.pageCount}/${res.totalOriginal} pages (${rangeStr}).`
            : `Đã trích xuất ${res.pageCount}/${res.totalOriginal} trang (${rangeStr}).`;
        opId = 'pdf.split';
        label = t.pdf.tabSplit;
      } else if (tab === 'rotate') {
        const res = await rotateAndStampPdf(files[0], {
          rotateDeg,
          stampText,
          addPageNumbers: addPageNums,
        });
        blob = res.blob;
        filename = `${files[0].name.replace(/\.pdf$/i, '')}-dong-dau.pdf`;
        detail =
          locale === 'en'
            ? `Processed ${res.pageCount} pages (rotated ${rotateDeg}°).`
            : `Đã xử lý ${res.pageCount} trang (xoay ${rotateDeg}°).`;
        opId = 'pdf.rotate';
        label = t.pdf.tabRotate;
      } else if (tab === 'img2pdf') {
        const res = await imagesToPdf(files, orientation);
        blob = res.blob;
        filename = `anh-sang-pdf-${res.pageCount}-trang.pdf`;
        detail =
          locale === 'en'
            ? `Packed ${res.pageCount} images to A4 (${orientation}).`
            : `Đã đóng gói ${res.pageCount} ảnh sang khổ A4 (${orientation === 'portrait' ? 'dọc' : 'ngang'}).`;
        opId = 'pdf.images-to-pdf';
        label = t.pdf.tabImg2Pdf;
      } else {
        const f = files[0];
        if (f.name.toLowerCase().endsWith('.docx')) {
          const res = await removeDocxWatermarks(f);
          blob = res.blob;
          filename = `${f.name.replace(/\.docx$/i, '')}-sach.docx`;
          detail =
            locale === 'en'
              ? `Created clean copy and removed ${res.removedShapes} watermark objects from DOCX headers.`
              : `Đã tạo bản sao mới và gỡ ${res.removedShapes} đối tượng watermark trong header DOCX.`;
          opId = 'doc.remove-watermark';
          label = locale === 'en' ? 'Remove DOCX Watermarks' : 'Gỡ watermark DOCX';
        } else {
          const res = await cleanPdfWatermarks(f);
          blob = res.blob;
          filename = `${f.name.replace(/\.pdf$/i, '')}-sach.pdf`;
          detail =
            locale === 'en'
              ? `Scanned ${res.pageCount} pages and removed ${res.removedCount} Watermark/Stamp annotations.`
              : `Đã quét ${res.pageCount} trang và gỡ ${res.removedCount} chú thích Watermark/Stamp.`;
          opId = 'pdf.clean-watermark';
          label = locale === 'en' ? 'Clean PDF Watermarks' : 'Dọn watermark PDF';
        }
      }

      setOutput({ blob, filename, detail });
      const artifact = await saveLibraryFile({
        root: 'output',
        folder: 'PDF & DOCX',
        name: filename,
        mime: blob.type,
        size: blob.size,
        format: filename.endsWith('.docx') ? 'docx' : 'pdf',
        blob,
      });

      await saveJob({
        id: `job-pdf-${Date.now()}`,
        opId,
        label,
        runtime: 'browser',
        status: 'completed',
        progress: 100,
        inputSummary: files.map((f) => f.name).join(', '),
        outputSummary: filename,
        artifactFileId: artifact.id,
        createdAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
      });
      await onDataChanged();

      await dispatchSmartNotification({
        title: locale === 'en' ? `${label} completed` : `${label} thành công`,
        body: detail,
        category: 'job',
        targetView: 'library',
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : locale === 'en'
          ? 'File processing failed.'
          : 'Xử lý tệp thất bại.'
      );
    } finally {
      setBusy(false);
    }
  };

  const downloadOutput = () => {
    if (!output) return;
    const url = URL.createObjectURL(output.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = output.filename;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 3000);
  };

  const tabs: Array<{ id: PdfTab; label: string; icon: typeof Files }> = [
    { id: 'merge', label: t.pdf.tabMerge, icon: Files },
    { id: 'split', label: t.pdf.tabSplit, icon: Scissors },
    { id: 'rotate', label: t.pdf.tabRotate, icon: RotateCw },
    { id: 'img2pdf', label: t.pdf.tabImg2Pdf, icon: Images },
    { id: 'watermark', label: t.pdf.tabWatermark, icon: Eraser },
  ];

  const accept =
    tab === 'img2pdf'
      ? 'image/png,image/jpeg,image/webp'
      : tab === 'watermark'
      ? '.pdf,.docx'
      : '.pdf';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          {t.pdf.title}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {t.pdf.subtitle}
        </p>
      </div>

      {/* Interactive segmented tabs */}
      <div className="flex flex-wrap gap-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/70 p-1 w-fit">
        {tabs.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => resetForTab(item.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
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
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 dark:border-amber-900/70 bg-amber-50/90 dark:bg-amber-950/35 p-4 text-xs text-amber-900 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <p>
            <strong>{t.pdf.legalNoticeTitle}</strong> {t.pdf.legalNoticeBody}
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Dropzone & file list */}
        <div className="lg:col-span-7 glass-surface rounded-2xl p-5 space-y-4">
          <label className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-100/60 dark:bg-slate-950/50 p-7 text-center cursor-pointer hover:border-blue-500 transition-colors">
            <Upload className="h-7 w-7 text-blue-600 dark:text-blue-400 mb-2" />
            <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
              {tab === 'merge' || tab === 'img2pdf' ? t.pdf.pickMulti : t.pdf.pickSingle}
            </span>
            <span className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {t.pdf.acceptedFormats}: {accept}
            </span>
            <input
              type="file"
              accept={accept}
              multiple={tab === 'merge' || tab === 'img2pdf'}
              className="sr-only"
              onChange={(e) => {
                const picked = Array.from(e.target.files || []);
                if (tab === 'merge' || tab === 'img2pdf') {
                  setFiles((prev) => [...prev, ...picked]);
                } else {
                  setFiles(picked.slice(0, 1));
                }
                e.target.value = '';
              }}
            />
          </label>

          {files.length > 0 && (
            <div className="divide-y divide-slate-200/60 dark:divide-slate-800/70 rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-white/50 dark:bg-slate-950/40">
              {files.map((f, idx) => (
                <div
                  key={`${f.name}-${idx}`}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                      {idx + 1}. {f.name}
                    </p>
                    <p className="font-mono-tabular text-slate-500 dark:text-slate-400">
                      {(f.size / 1024).toFixed(1)} KB
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {(tab === 'merge' || tab === 'img2pdf') && (
                      <>
                        <button
                          type="button"
                          onClick={() => moveFile(idx, -1)}
                          className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
                          aria-label="Move up"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveFile(idx, 1)}
                          className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
                          aria-label="Move down"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                      className="rounded p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                      aria-label={t.common.delete}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Options & Action */}
        <div className="lg:col-span-5 glass-surface rounded-2xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t.pdf.optionsTitle}
          </h2>

          {tab === 'split' && (
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {t.pdf.pageRangeLabel}
              </label>
              <input
                type="text"
                value={rangeStr}
                onChange={(e) => setRangeStr(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-950/80 px-3 py-2 text-sm font-mono-tabular text-slate-900 dark:text-slate-100"
              />
            </div>
          )}

          {tab === 'rotate' && (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t.pdf.rotateAngle}
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {([0, 90, 180, 270] as const).map((deg) => (
                    <button
                      key={deg}
                      type="button"
                      onClick={() => setRotateDeg(deg)}
                      className={`rounded-xl border py-1.5 text-xs font-mono-tabular ${
                        rotateDeg === deg
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {deg}°
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t.pdf.stampLabel}
                </label>
                <input
                  type="text"
                  value={stampText}
                  onChange={(e) => setStampText(e.target.value)}
                  placeholder="BAN SAO / INTERNAL"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-950/80 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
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
                  className={`flex-1 rounded-xl border py-2 text-xs font-medium ${
                    orientation === o
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {o === 'portrait' ? t.pdf.portrait : t.pdf.landscape}
                </button>
              ))}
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
            className="w-full rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
          >
            {busy ? t.pdf.processing : t.pdf.runNow}
          </button>

          {output && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 space-y-3">
              <div className="flex items-start gap-2 text-xs">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    {output.filename}
                  </p>
                  <p className="text-slate-600 dark:text-slate-400 mt-0.5">{output.detail}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={downloadOutput}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-slate-100 py-2 text-xs font-semibold text-white dark:text-slate-900"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{t.pdf.downloadOutput}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
