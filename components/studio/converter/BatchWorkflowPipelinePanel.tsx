'use client';

import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  CheckCircle2,
  Download,
  FileArchive,
  Layers,
  Loader2,
  Play,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  Workflow,
} from 'lucide-react';
import { parseFileToDocModel } from '@/shared/engine/parsers';
import { renderDocModel } from '@/shared/engine/renderers';
import {
  imagesToPdf,
  mergePdfFiles,
  rotateAndStampPdf,
} from '@/shared/engine/pdf-tools';
import { packageFilesAsZip } from '@/shared/image/image-tools';
import { autoFixDocModel, type StyleProfile } from '@/shared/profiles/vn-profiles';
import { saveJob, saveLibraryFile } from '@/lib/cache/offline-db';
import { dispatchSmartNotification } from '@/lib/pwa/notifications';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { TextInput } from '@/components/ui/FormControls';
import { AppSelect } from '@/components/ui/select';

interface WorkflowConfig {
  id: string;
  name: string;
  applyVnProfile: boolean;
  outputMode: 'merge-pdf' | 'zip-pdf' | 'zip-docx';
  addPageNumbers: boolean;
  watermarkText: string;
  rotateDeg: 0 | 90 | 180 | 270;
  imageOrientation: 'portrait' | 'landscape';
}

interface BatchWorkflowPipelinePanelProps {
  profiles: StyleProfile[];
  onDataChanged: () => Promise<void>;
}

const CUSTOM_WORKFLOWS_STORAGE_KEY = 'tm_doc_workflow_presets_v1';

const BUILTIN_WORKFLOWS: WorkflowConfig[] = [
  {
    id: 'builtin-dossier-pdf-original',
    name: 'Hồ sơ tổng hợp PDF (Giữ nguyên định dạng gốc + Gộp + Số trang)',
    applyVnProfile: false,
    outputMode: 'merge-pdf',
    addPageNumbers: true,
    watermarkText: '',
    rotateDeg: 0,
    imageOrientation: 'portrait',
  },
  {
    id: 'builtin-dossier-pdf',
    name: 'Hồ sơ tổng hợp PDF (Chuẩn hóa NĐ 30 + Gộp + Số trang)',
    applyVnProfile: true,
    outputMode: 'merge-pdf',
    addPageNumbers: true,
    watermarkText: '',
    rotateDeg: 0,
    imageOrientation: 'portrait',
  },
  {
    id: 'builtin-stamp-pdf',
    name: 'Đóng dấu & Gộp hồ sơ PDF (Watermark + Số trang)',
    applyVnProfile: false,
    outputMode: 'merge-pdf',
    addPageNumbers: true,
    watermarkText: 'BAN SAO',
    rotateDeg: 0,
    imageOrientation: 'portrait',
  },
  {
    id: 'builtin-zip-docx',
    name: 'Chuẩn hóa hàng loạt Word NĐ 30 & Đóng gói ZIP',
    applyVnProfile: true,
    outputMode: 'zip-docx',
    addPageNumbers: false,
    watermarkText: '',
    rotateDeg: 0,
    imageOrientation: 'portrait',
  },
];

function loadSavedWorkflows(): WorkflowConfig[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_WORKFLOWS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 10) : [];
  } catch {
    return [];
  }
}

function isImageFile(file: File): boolean {
  return (
    file.type.startsWith('image/') ||
    /\.(png|jpe?g|webp|bmp)$/i.test(file.name)
  );
}

function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
}

function isDocLikeFile(file: File): boolean {
  return /\.(docx|xlsx|md|markdown|html?|txt|csv|json|xml)$/i.test(file.name);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function BatchWorkflowPipelinePanel({
  profiles,
  onDataChanged,
}: BatchWorkflowPipelinePanelProps) {
  const { locale } = useI18n();
  const isEn = locale === 'en';

  const [files, setFiles] = useState<File[]>([]);
  const [isDragOver, setIsDragOver] = useState(false);
  const [customPresets, setCustomPresets] = useState<WorkflowConfig[]>(() =>
    loadSavedWorkflows()
  );
  const [config, setConfig] = useState<WorkflowConfig>(BUILTIN_WORKFLOWS[0]);
  const [selectedProfileId, setSelectedProfileId] = useState<string>(
    profiles[0]?.id || 'vn-nd30-2020'
  );
  const [presetNameInput, setPresetNameInput] = useState('');
  const [running, setRunning] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [logs, setLogs] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [outputArtifact, setOutputArtifact] = useState<{
    filename: string;
    blob: Blob;
    summary: string;
    items?: Array<{ sourceBaseName: string; filename: string; blob: Blob }>;
  } | null>(null);

  const stripExt = (name: string) => name.trim().replace(/\.[^.]+$/, '').trim() || 'tai-lieu';

  const triggerDownloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2500);
  };

  const handleDownloadSingleItemZip = async (item: {
    sourceBaseName: string;
    filename: string;
    blob: Blob;
  }) => {
    const zipBlob = await packageFilesAsZip([{ filename: item.filename, blob: item.blob }]);
    triggerDownloadBlob(zipBlob, `${item.sourceBaseName}.zip`);
  };

  const handleDownloadEachItemZip = async () => {
    const list = outputArtifact?.items || [];
    for (let i = 0; i < list.length; i++) {
      await handleDownloadSingleItemZip(list[i]);
      if (i < list.length - 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 260));
      }
    }
  };

  const appendLog = (msg: string) => {
    setLogs((prev) => [...prev, msg]);
  };

  const handleAddFiles = (picked: File[]) => {
    const valid = picked.filter((f) => isPdfFile(f) || isImageFile(f) || isDocLikeFile(f));
    if (valid.length > 0) {
      setFiles((prev) => [...prev, ...valid]);
      setOutputArtifact(null);
      setError(null);
    }
  };

  const moveFile = (idx: number, dir: -1 | 1) => {
    setFiles((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const handleSaveCustomPreset = () => {
    const cleanName = presetNameInput.trim();
    if (!cleanName) return;
    const nextItem: WorkflowConfig = {
      ...config,
      id: `custom-wf-${Date.now()}`,
      name: cleanName,
    };
    const nextList = [nextItem, ...customPresets].slice(0, 10);
    setCustomPresets(nextList);
    setPresetNameInput('');
    try {
      window.localStorage.setItem(CUSTOM_WORKFLOWS_STORAGE_KEY, JSON.stringify(nextList));
    } catch {
      // ignore quota errors
    }
  };

  const handleDeleteCustomPreset = (id: string) => {
    const nextList = customPresets.filter((p) => p.id !== id);
    setCustomPresets(nextList);
    try {
      window.localStorage.setItem(CUSTOM_WORKFLOWS_STORAGE_KEY, JSON.stringify(nextList));
    } catch {
      // ignore
    }
  };

  const handleRunPipeline = async () => {
    if (files.length === 0 || running) return;
    setRunning(true);
    setProgressPct(5);
    setLogs([]);
    setError(null);
    setOutputArtifact(null);

    const activeProfile =
      profiles.find((p) => p.id === selectedProfileId) || profiles[0];

    try {
      appendLog(
        isEn
          ? `Starting pipeline on ${files.length} file(s)...`
          : `Bắt đầu chạy chuỗi xử lý cho ${files.length} tệp đầu vào...`
      );

      if (config.outputMode === 'zip-docx') {
        const renderedEntries: Array<{ filename: string; blob: Blob }> = [];
        const docFiles = files.filter((f) => isDocLikeFile(f));
        if (docFiles.length === 0) {
          throw new Error(
            isEn
              ? 'ZIP DOCX workflow requires Word/MD/HTML/TXT files.'
              : 'Chế độ Đóng gói ZIP Word cần tệp đầu vào dạng DOCX, MD, HTML hoặc TXT.'
          );
        }

        const renderedItems: Array<{ sourceBaseName: string; filename: string; blob: Blob }> = [];
        for (let i = 0; i < docFiles.length; i++) {
          const f = docFiles[i];
          appendLog(
            isEn ? `[${i + 1}/${docFiles.length}] Converting ${f.name} -> DOCX` : `[${i + 1}/${docFiles.length}] Chuẩn hóa & xuất DOCX: ${f.name}`
          );
          let model = await parseFileToDocModel(f);
          if (config.applyVnProfile && activeProfile) {
            const fixed = autoFixDocModel(model, activeProfile);
            model = fixed.model;
          }
          const rendered = await renderDocModel(model, 'docx', activeProfile);
          const entry = {
            sourceBaseName: stripExt(f.name),
            filename: rendered.filename,
            blob: rendered.blob,
          };
          renderedEntries.push({ filename: entry.filename, blob: entry.blob });
          renderedItems.push(entry);
          setProgressPct(Math.round(((i + 1) / docFiles.length) * 85));
        }

        appendLog(isEn ? 'Packaging DOCX outputs into ZIP archive...' : 'Đang đóng gói toàn bộ tệp DOCX vào file .zip...');
        const zipBlob = await packageFilesAsZip(renderedEntries);
        const filename =
          renderedItems.length === 1
            ? `${renderedItems[0].sourceBaseName}.zip`
            : `tm-workflow-docx-${renderedItems.length}-files.zip`;
        const saved = await saveLibraryFile({
          root: 'output',
          folder: 'Workflow',
          name: filename,
          mime: 'application/zip',
          size: zipBlob.size,
          format: 'zip',
          blob: zipBlob,
        });
        await saveJob({
          id: `job-wf-${Date.now()}`,
          opId: 'workflow.batch',
          label: isEn ? 'Batch Workflow (ZIP DOCX)' : 'Chuỗi tự động (ZIP Word NĐ 30)',
          runtime: 'browser',
          status: 'completed',
          progress: 100,
          inputSummary: `${docFiles.length} tệp`,
          outputSummary: filename,
          artifactFileId: saved.id,
          createdAt: new Date().toISOString(),
          finishedAt: new Date().toISOString(),
        });
        await onDataChanged();
        setProgressPct(100);
        setOutputArtifact({
          filename,
          blob: zipBlob,
          summary: isEn
            ? `Packaged ${renderedEntries.length} DOCX file(s) (${formatBytes(zipBlob.size)})`
            : `Đã đóng gói ${renderedEntries.length} tệp DOCX (${formatBytes(zipBlob.size)})`,
          items: renderedItems,
        });
        appendLog(isEn ? 'Pipeline completed successfully.' : 'Hoàn tất chuỗi xử lý tự động!');
        return;
      }

      // PDF-based pipelines: convert every input file (PDF / Image / Doc) into a PDF File
      const pdfUnits: File[] = [];
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        const baseStep = Math.round(((i + 1) / files.length) * 65);

        if (isPdfFile(f)) {
          appendLog(isEn ? `[${i + 1}/${files.length}] Queued PDF: ${f.name}` : `[${i + 1}/${files.length}] Nạp trực tiếp PDF: ${f.name}`);
          pdfUnits.push(f);
        } else if (isImageFile(f)) {
          appendLog(isEn ? `[${i + 1}/${files.length}] Converting image -> PDF: ${f.name}` : `[${i + 1}/${files.length}] Chuyển ảnh sang PDF: ${f.name}`);
          const res = await imagesToPdf([f], config.imageOrientation);
          pdfUnits.push(
            new File([res.blob], f.name.replace(/\.[^.]+$/, '') + '.pdf', {
              type: 'application/pdf',
            })
          );
        } else if (isDocLikeFile(f)) {
          appendLog(
            isEn
              ? `[${i + 1}/${files.length}] Converting document -> PDF (Print-Fidelity): ${f.name}`
              : `[${i + 1}/${files.length}] Chuyển đổi tài liệu sang PDF (chuẩn In gốc): ${f.name}`
          );
          const { convertFileToPdfPrintFidelity, renderHtmlToPrintFidelityPdf } = await import(
            '@/lib/convert/print-fidelity-engine'
          );
          if (!config.applyVnProfile) {
            const rendered = await convertFileToPdfPrintFidelity(f);
            pdfUnits.push(
              new File([rendered.blob], rendered.filename, { type: 'application/pdf' })
            );
          } else {
            let model = await parseFileToDocModel(f);
            if (activeProfile) {
              const fixed = autoFixDocModel(model, activeProfile);
              model = fixed.model;
            }
            const htmlRendered = await renderDocModel(model, 'html', activeProfile);
            const pdfBlob = await renderHtmlToPrintFidelityPdf(
              htmlRendered.previewText || '',
              model.meta.title || f.name,
              {
                orientation: model.page.orientation === 'landscape' ? 'landscape' : 'portrait',
                marginsMm: activeProfile?.page.marginsMm || model.page.marginsMm,
              }
            );
            pdfUnits.push(
              new File([pdfBlob], htmlRendered.filename.replace(/\.html$/i, '.pdf'), {
                type: 'application/pdf',
              })
            );
          }
        }
        setProgressPct(baseStep);
      }

      if (pdfUnits.length === 0) {
        throw new Error(
          isEn ? 'No supported files found in queue.' : 'Không có tệp hợp lệ nào để xử lý.'
        );
      }

      const needsPostStamp =
        config.rotateDeg !== 0 ||
        config.addPageNumbers ||
        config.watermarkText.trim().length > 0;

      if (config.outputMode === 'merge-pdf') {
        appendLog(
          isEn
            ? `Merging ${pdfUnits.length} PDF document(s) into a single dossier...`
            : `Đang gộp ${pdfUnits.length} tệp PDF thành 1 hồ sơ duy nhất...`
        );
        const merged = await mergePdfFiles(pdfUnits);
        let finalBlob = merged.blob;
        let finalPages = merged.pageCount;
        setProgressPct(82);

        if (needsPostStamp) {
          appendLog(
            isEn
              ? 'Applying rotation / watermark / page numbers...'
              : 'Đang áp dụng xoay trang / đóng dấu chữ chìm / đánh số trang...'
          );
          const mergedFile = new File([finalBlob], 'merged.pdf', { type: 'application/pdf' });
          const stamped = await rotateAndStampPdf(mergedFile, {
            rotateDeg: config.rotateDeg,
            stampText: config.watermarkText.trim() || undefined,
            addPageNumbers: config.addPageNumbers,
          });
          finalBlob = stamped.blob;
          finalPages = stamped.pageCount;
        }

        const filename = `tm-workflow-dossier-${Date.now()}.pdf`;
        const saved = await saveLibraryFile({
          root: 'output',
          folder: 'Workflow',
          name: filename,
          mime: 'application/pdf',
          size: finalBlob.size,
          format: 'pdf',
          blob: finalBlob,
        });
        await saveJob({
          id: `job-wf-${Date.now()}`,
          opId: 'workflow.batch',
          label: isEn ? 'Batch Workflow (Merged PDF)' : 'Chuỗi tự động (Hồ sơ PDF tổng hợp)',
          runtime: 'browser',
          status: 'completed',
          progress: 100,
          inputSummary: `${files.length} tệp`,
          outputSummary: `${filename} (${finalPages} trang)`,
          artifactFileId: saved.id,
          createdAt: new Date().toISOString(),
          finishedAt: new Date().toISOString(),
        });
        await onDataChanged();
        await dispatchSmartNotification({
          title: isEn ? 'Workflow completed' : 'Hoàn tất chuỗi tự động hóa',
          body: isEn
            ? `Created ${filename} (${finalPages} pages).`
            : `Đã xuất ${filename} (${finalPages} trang) và lưu vào Thư viện.`,
          category: 'job',
          targetView: 'library',
        });

        setProgressPct(100);
        setOutputArtifact({
          filename,
          blob: finalBlob,
          summary: isEn
            ? `Merged ${files.length} file(s) → ${finalPages} pages (${formatBytes(finalBlob.size)})`
            : `Đã gộp ${files.length} tệp → ${finalPages} trang (${formatBytes(finalBlob.size)})`,
        });
        appendLog(isEn ? 'Pipeline completed successfully.' : 'Hoàn tất chuỗi xử lý tự động!');
      } else {
        // zip-pdf: optionally stamp each individual PDF, then pack all into ZIP
        const entries: Array<{ filename: string; blob: Blob }> = [];
        const renderedItems: Array<{ sourceBaseName: string; filename: string; blob: Blob }> = [];
        for (let i = 0; i < pdfUnits.length; i++) {
          const unit = pdfUnits[i];
          let outBlob: Blob = unit;
          if (needsPostStamp) {
            const stamped = await rotateAndStampPdf(unit, {
              rotateDeg: config.rotateDeg,
              stampText: config.watermarkText.trim() || undefined,
              addPageNumbers: config.addPageNumbers,
            });
            outBlob = stamped.blob;
          }
          entries.push({ filename: unit.name, blob: outBlob });
          renderedItems.push({
            sourceBaseName: stripExt(unit.name),
            filename: unit.name,
            blob: outBlob,
          });
          setProgressPct(65 + Math.round(((i + 1) / pdfUnits.length) * 25));
        }

        appendLog(isEn ? 'Packaging processed PDFs into ZIP...' : 'Đang nén tất cả tệp PDF đã xử lý thành .zip...');
        const zipBlob = await packageFilesAsZip(entries);
        const filename =
          renderedItems.length === 1
            ? `${renderedItems[0].sourceBaseName}.zip`
            : `tm-workflow-pdfs-${renderedItems.length}-files.zip`;
        const saved = await saveLibraryFile({
          root: 'output',
          folder: 'Workflow',
          name: filename,
          mime: 'application/zip',
          size: zipBlob.size,
          format: 'zip',
          blob: zipBlob,
        });
        await saveJob({
          id: `job-wf-${Date.now()}`,
          opId: 'workflow.batch',
          label: isEn ? 'Batch Workflow (ZIP PDFs)' : 'Chuỗi tự động (ZIP nhiều PDF)',
          runtime: 'browser',
          status: 'completed',
          progress: 100,
          inputSummary: `${files.length} tệp`,
          outputSummary: filename,
          artifactFileId: saved.id,
          createdAt: new Date().toISOString(),
          finishedAt: new Date().toISOString(),
        });
        await onDataChanged();
        setProgressPct(100);
        setOutputArtifact({
          filename,
          blob: zipBlob,
          summary: isEn
            ? `Packaged ${entries.length} PDF file(s) (${formatBytes(zipBlob.size)})`
            : `Đã đóng gói ${entries.length} tệp PDF (${formatBytes(zipBlob.size)})`,
          items: renderedItems,
        });
        appendLog(isEn ? 'Pipeline completed successfully.' : 'Hoàn tất chuỗi xử lý tự động!');
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isEn
          ? 'Workflow execution failed.'
          : 'Không thể hoàn tất chuỗi xử lý.'
      );
    } finally {
      setRunning(false);
    }
  };

  const handleDownloadOutput = () => {
    if (!outputArtifact) return;
    const url = URL.createObjectURL(outputArtifact.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = outputArtifact.filename;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 3000);
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
      {/* Left: Input Queue & Step Builder */}
      <div className="lg:col-span-7 space-y-4">
        {/* Preset Selector Strip */}
        <div className="glass-surface rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Workflow className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <h2 className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100">
                {isEn ? 'Workflow Presets' : 'Quy trình mẫu có sẵn & Đã lưu'}
              </h2>
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {isEn ? '100% browser-local' : 'Chạy cục bộ trên trình duyệt'}
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {BUILTIN_WORKFLOWS.map((wf) => (
              <button
                key={wf.id}
                type="button"
                onClick={() => setConfig(wf)}
                className={`btn-glass h-7 px-2.5 text-[11px] ${
                  config.id === wf.id
                    ? 'border-blue-500/50 bg-blue-600/10 text-blue-700 dark:text-blue-300'
                    : ''
                }`}
              >
                <Sparkles className="h-3 w-3" />
                <span className="truncate max-w-[240px]">{wf.name}</span>
              </button>
            ))}
            {customPresets.map((wf) => (
              <div key={wf.id} className="inline-flex items-center">
                <button
                  type="button"
                  onClick={() => setConfig(wf)}
                  className={`btn-glass h-7 px-2.5 text-[11px] rounded-r-none ${
                    config.id === wf.id
                      ? 'border-blue-500/50 bg-blue-600/10 text-blue-700 dark:text-blue-300'
                      : ''
                  }`}
                >
                  <Layers className="h-3 w-3" />
                  <span className="truncate max-w-[180px]">{wf.name}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteCustomPreset(wf.id)}
                  className="btn-glass h-7 w-6 p-0 rounded-l-none border-l-0 text-slate-400 hover:text-red-500"
                  aria-label={isEn ? 'Delete preset' : 'Xóa quy trình'}
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* File Dropzone & Ordering Queue */}
        <div className="glass-surface rounded-xl p-4 sm:p-5 space-y-4">
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragOver(false);
              handleAddFiles(Array.from(e.dataTransfer.files || []));
            }}
            className={`flex flex-col items-center justify-center rounded-lg border border-dashed p-6 text-center cursor-pointer transition-colors ${
              isDragOver
                ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40'
                : 'border-slate-300 dark:border-slate-700 bg-slate-100/50 dark:bg-slate-950/40 hover:border-blue-500'
            }`}
          >
            <Upload className="h-6 w-6 text-blue-600 dark:text-blue-400 mb-2" />
            <span className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100">
              {isEn
                ? 'Drop mixed files (PDF, Word, Excel, Markdown, HTML, CSV, Images)'
                : 'Kéo thả nhiều tệp bất kỳ (PDF, Word, Excel, Ảnh chụp, HTML, MD, CSV, TXT)'}
            </span>
            <span className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              {isEn
                ? 'Reorder files below before executing the pipeline.'
                : 'Có thể sắp xếp thứ tự trước khi chạy chuỗi tự động.'}
            </span>
            <input
              type="file"
              multiple
              accept=".pdf,.docx,.xlsx,.md,.markdown,.html,.htm,.txt,.csv,.json,.xml,.png,.jpg,.jpeg,.webp"
              className="sr-only"
              onChange={(e) => {
                handleAddFiles(Array.from(e.target.files || []));
                e.target.value = '';
              }}
            />
          </label>

          {files.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="font-mono-tabular">
                  {files.length} {isEn ? 'file(s) queued' : 'tệp trong hàng đợi'}
                </span>
                <button
                  type="button"
                  disabled={running}
                  onClick={() => {
                    setFiles([]);
                    setOutputArtifact(null);
                    setLogs([]);
                  }}
                  className="btn-glass-ghost h-7 px-2 text-red-600 dark:text-red-400 disabled:opacity-40"
                >
                  {isEn ? 'Clear all' : 'Xóa danh sách'}
                </button>
              </div>

              <div className="divide-y divide-slate-200/70 dark:divide-white/[0.06] rounded-md border border-slate-200/80 dark:border-white/[0.08] max-h-56 overflow-y-auto bg-white/50 dark:bg-slate-950/40">
                {files.map((f, idx) => (
                  <div
                    key={`${f.name}-${idx}`}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-slate-800 dark:text-slate-200">
                        <span className="font-mono-tabular text-slate-400 mr-1.5">
                          {idx + 1}.
                        </span>
                        {f.name}
                      </p>
                      <p className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                        {formatBytes(f.size)} ·{' '}
                        {isPdfFile(f) ? 'PDF' : isImageFile(f) ? 'IMAGE' : 'DOC'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={running || idx === 0}
                        onClick={() => moveFile(idx, -1)}
                        className="btn-glass h-6 w-6 p-0 disabled:opacity-35"
                        aria-label={isEn ? 'Move up' : 'Lên trên'}
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={running || idx === files.length - 1}
                        onClick={() => moveFile(idx, 1)}
                        className="btn-glass h-6 w-6 p-0 disabled:opacity-35"
                        aria-label={isEn ? 'Move down' : 'Xuống dưới'}
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={running}
                        onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                        className="btn-glass-ghost h-6 w-6 p-0 text-slate-400 hover:text-red-500 disabled:opacity-35"
                        aria-label={isEn ? 'Remove' : 'Xóa'}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right: Pipeline Steps Configuration & Execution Result */}
      <div className="lg:col-span-5 space-y-4">
        <div className="glass-surface rounded-xl p-4 sm:p-5 space-y-4">
          <h2 className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100">
            {isEn ? 'Configure Pipeline Steps' : 'Cấu hình các bước xử lý'}
          </h2>

          <div className="space-y-3 text-xs">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {isEn ? 'Output Mode' : 'Định dạng đầu ra'}
              </label>
              <AppSelect
                value={config.outputMode}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    id: 'custom-unsaved',
                    outputMode: e.target.value as WorkflowConfig['outputMode'],
                  }))
                }
              >
                <option value="merge-pdf">
                  {isEn
                    ? 'Convert all → Merge into 1 PDF dossier'
                    : 'Chuyển đổi tất cả → Gộp thành 1 PDF duy nhất'}
                </option>
                <option value="zip-pdf">
                  {isEn
                    ? 'Convert & stamp each → Package as ZIP (PDFs)'
                    : 'Xử lý từng tệp sang PDF → Đóng gói ZIP'}
                </option>
                <option value="zip-docx">
                  {isEn
                    ? 'Normalize Word docs → Package as ZIP (DOCX)'
                    : 'Chuẩn hóa văn bản sang Word (.docx) → Đóng gói ZIP'}
                </option>
              </AppSelect>
            </div>

            <label className="flex items-center justify-between gap-2 cursor-pointer py-1">
              <span className="text-slate-700 dark:text-slate-300">
                {isEn
                  ? 'Auto-apply VN Decree 30/2020 style to Word/MD/TXT'
                  : 'Tự động chuẩn hóa thể thức NĐ 30/2020 cho Word/MD/TXT'}
              </span>
              <input
                type="checkbox"
                checked={config.applyVnProfile}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    id: 'custom-unsaved',
                    applyVnProfile: e.target.checked,
                  }))
                }
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
            </label>

            {config.applyVnProfile && profiles.length > 0 && (
              <AppSelect
                value={selectedProfileId}
                onChange={(e) => setSelectedProfileId(e.target.value)}
                aria-label="Style Profile"
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </AppSelect>
            )}

            {config.outputMode !== 'zip-docx' && (
              <>
                <label className="flex items-center justify-between gap-2 cursor-pointer py-1">
                  <span className="text-slate-700 dark:text-slate-300">
                    {isEn ? 'Add automatic page numbers (from page 2)' : 'Đánh số trang tự động (từ trang 2)'}
                  </span>
                  <input
                    type="checkbox"
                    checked={config.addPageNumbers}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        id: 'custom-unsaved',
                        addPageNumbers: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                </label>

                <TextInput
                  label={isEn ? 'Watermark Stamp (optional)' : 'Đóng dấu chữ chìm Watermark (tùy chọn)'}
                  value={config.watermarkText}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      id: 'custom-unsaved',
                      watermarkText: e.target.value,
                    }))
                  }
                  maxLength={40}
                  placeholder={isEn ? 'e.g. CONFIDENTIAL / COPY' : 'VD: BAN SAO / NOI BO (bỏ trống nếu không đóng dấu)'}
                />

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {isEn ? 'Rotate PDF' : 'Xoay trang PDF'}
                    </label>
                    <AppSelect
                      value={config.rotateDeg}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          id: 'custom-unsaved',
                          rotateDeg: Number(e.target.value) as 0 | 90 | 180 | 270,
                        }))
                      }
                    >
                      <option value={0}>0°</option>
                      <option value={90}>90°</option>
                      <option value={180}>180°</option>
                      <option value={270}>270°</option>
                    </AppSelect>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {isEn ? 'Image Page Layout' : 'Khổ giấy ảnh → PDF'}
                    </label>
                    <AppSelect
                      value={config.imageOrientation}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          id: 'custom-unsaved',
                          imageOrientation: e.target.value as 'portrait' | 'landscape',
                        }))
                      }
                    >
                      <option value="portrait">{isEn ? 'A4 Portrait' : 'A4 Dọc'}</option>
                      <option value="landscape">{isEn ? 'A4 Landscape' : 'A4 Ngang'}</option>
                    </AppSelect>
                  </div>
                </div>
              </>
            )}

            {/* Save custom preset */}
            <div className="flex items-center gap-1.5 pt-2 border-t border-slate-200/70 dark:border-white/[0.06]">
              <TextInput
                value={presetNameInput}
                onChange={(e) => setPresetNameInput(e.target.value)}
                maxLength={40}
                placeholder={isEn ? 'Save current steps as preset...' : 'Lưu cấu hình này làm mẫu...'}
                containerClassName="flex-1 min-w-0"
              />
              <button
                type="button"
                disabled={!presetNameInput.trim()}
                onClick={handleSaveCustomPreset}
                className="btn-glass h-8 px-2.5 shrink-0 disabled:opacity-45"
              >
                <BookmarkPlus className="h-3.5 w-3.5" />
                <span>{isEn ? 'Save' : 'Lưu mẫu'}</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            disabled={files.length === 0 || running}
            onClick={handleRunPipeline}
            className="btn-glass-primary h-8 w-full justify-center disabled:opacity-50"
          >
            {running ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>
                  {isEn ? `Running pipeline (${progressPct}%)...` : `Đang chạy chuỗi (${progressPct}%)...`}
                </span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" />
                <span>
                  {isEn
                    ? `Run Pipeline (${files.length} file${files.length === 1 ? '' : 's'})`
                    : `Chạy chuỗi tự động (${files.length} tệp)`}
                </span>
              </>
            )}
          </button>

          {error && (
            <div className="flex items-start gap-2 rounded-md border border-red-200 dark:border-red-900 bg-red-50/90 dark:bg-red-950/40 p-2.5 text-xs text-red-700 dark:text-red-300">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {logs.length > 0 && (
            <div className="rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/80 dark:bg-slate-950/50 p-2.5 space-y-1 max-h-36 overflow-y-auto font-mono-tabular text-[11px] text-slate-600 dark:text-slate-300">
              {logs.map((line, i) => (
                <p key={i} className="truncate">
                  • {line}
                </p>
              ))}
            </div>
          )}

          {outputArtifact && (
            <div className="rounded-md border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/80 dark:bg-emerald-950/35 p-3 space-y-2.5">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-emerald-900 dark:text-emerald-200 truncate">
                    {outputArtifact.filename}
                  </p>
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                    {outputArtifact.summary}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={handleDownloadOutput}
                  className="btn-glass-primary h-8 flex-1 justify-center"
                >
                  {outputArtifact.filename.endsWith('.zip') ? (
                    <FileArchive className="h-3.5 w-3.5" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {outputArtifact.items && outputArtifact.items.length > 1
                      ? isEn
                        ? 'Download All ZIP'
                        : 'Tải ZIP toàn bộ'
                      : isEn
                      ? 'Download Output'
                      : 'Tải tệp kết quả'}
                  </span>
                </button>
                {outputArtifact.items && outputArtifact.items.length > 1 && (
                  <button
                    type="button"
                    onClick={handleDownloadEachItemZip}
                    className="btn-glass h-8 px-2.5 justify-center"
                  >
                    <FileArchive className="h-3.5 w-3.5" />
                    <span>{isEn ? 'ZIP per file' : 'ZIP từng file'}</span>
                  </button>
                )}
              </div>
              {outputArtifact.items && outputArtifact.items.length > 1 && (
                <div className="max-h-40 overflow-y-auto space-y-1.5 pt-1 border-t border-emerald-200/70 dark:border-emerald-900/60">
                  {outputArtifact.items.map((item, idx) => (
                    <div
                      key={`${item.filename}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded bg-white/80 dark:bg-slate-900/70 px-2 py-1 text-[11px]"
                    >
                      <span className="truncate text-slate-800 dark:text-slate-200">
                        {item.filename}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => triggerDownloadBlob(item.blob, item.filename)}
                          className="btn-glass h-6 px-1.5"
                          title={item.filename}
                        >
                          <Download className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadSingleItemZip(item)}
                          className="btn-glass h-6 px-1.5"
                          title={`${item.sourceBaseName}.zip`}
                        >
                          <FileArchive className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
