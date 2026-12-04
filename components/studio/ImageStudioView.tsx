'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Image as ImageIcon,
  Scissors,
  Eraser,
  Upload,
  Download,
  Archive,
  Pipette,
  AlertTriangle,
  RotateCcw,
  CheckCircle2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  convertImageFile,
  detectSupportedImageEncoders,
  inpaintMaskedRegions,
  packageFilesAsZip,
  removeBackgroundChroma,
  type RasterTarget,
} from '@/shared/image/image-tools';
import type { UserAiProvider } from '@/shared/providers/catalog';
import { saveJob, saveLibraryFile } from '@/lib/cache/offline-db';
import { fileToAiImageInput, type AiImageInput } from '@/lib/ai/execute-ai-prompt';
import { dispatchSmartNotification } from '@/lib/pwa/notifications';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { usePageOptions } from '@/lib/storage/page-options';
import { TextInput } from '@/components/ui/FormControls';
import { AiPromptPanel } from '@/components/ai/AiPromptPanel';
import {
  BatchProgressPanel,
  type BatchProgressState,
} from '@/components/ui/BatchProgressPanel';

type ImageTab = 'convert' | 'remove-bg' | 'inpaint' | 'ai-vision';

interface ImagePageOptions extends Record<string, unknown> {
  tab: ImageTab;
  target: RasterTarget;
  quality: number;
  maxWidth: string;
  keyHex: string;
  tolerance: number;
  feather: number;
  brushSize: number;
}

const VALID_IMAGE_TABS: ImageTab[] = ['convert', 'remove-bg', 'inpaint', 'ai-vision'];
const VALID_RASTER_TARGETS: RasterTarget[] = ['png', 'jpeg', 'webp', 'avif', 'ico'];

const DEFAULT_IMAGE_OPTIONS: ImagePageOptions = {
  tab: 'convert',
  target: 'webp',
  quality: 90,
  maxWidth: '',
  keyHex: '#FFFFFF',
  tolerance: 28,
  feather: 12,
  brushSize: 24,
};

function validateImageOptions(raw: Record<string, unknown>): Partial<ImagePageOptions> {
  const out: Partial<ImagePageOptions> = {};
  if (typeof raw.tab === 'string' && VALID_IMAGE_TABS.includes(raw.tab as ImageTab)) {
    out.tab = raw.tab as ImageTab;
  }
  if (typeof raw.target === 'string' && VALID_RASTER_TARGETS.includes(raw.target as RasterTarget)) {
    out.target = raw.target as RasterTarget;
  }
  if (typeof raw.quality === 'number' && raw.quality >= 10 && raw.quality <= 100) {
    out.quality = Math.round(raw.quality);
  }
  if (typeof raw.maxWidth === 'string') out.maxWidth = raw.maxWidth.slice(0, 10);
  if (typeof raw.keyHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.keyHex)) {
    out.keyHex = raw.keyHex;
  }
  if (typeof raw.tolerance === 'number' && raw.tolerance >= 0 && raw.tolerance <= 255) {
    out.tolerance = Math.round(raw.tolerance);
  }
  if (typeof raw.feather === 'number' && raw.feather >= 0 && raw.feather <= 100) {
    out.feather = Math.round(raw.feather);
  }
  if (typeof raw.brushSize === 'number' && raw.brushSize >= 4 && raw.brushSize <= 120) {
    out.brushSize = Math.round(raw.brushSize);
  }
  return out;
}

interface ImageStudioViewProps {
  aiProviders?: UserAiProvider[];
  selectedProviderId?: string;
  selectedModel?: string;
  isOnline?: boolean;
  onDataChanged: () => Promise<void>;
}

export function ImageStudioView({
  aiProviders = [],
  selectedProviderId,
  selectedModel,
  isOnline = true,
  onDataChanged,
}: ImageStudioViewProps) {
  const { t, locale } = useI18n();
  const isEn = locale === 'en';
  const { options: imgOpts, setOption: setImgOpt } = usePageOptions<ImagePageOptions>(
    'image',
    DEFAULT_IMAGE_OPTIONS,
    validateImageOptions
  );
  const { tab, target, quality, maxWidth, keyHex, tolerance, feather, brushSize } = imgOpts;
  const setTab = (next: ImageTab) => setImgOpt('tab', next);
  const setTarget = (next: RasterTarget) => setImgOpt('target', next);
  const setQuality = (next: number) => setImgOpt('quality', next);
  const setMaxWidth = (next: string) => setImgOpt('maxWidth', next);
  const setKeyHex = (next: string) => setImgOpt('keyHex', next);
  const setTolerance = (next: number) => setImgOpt('tolerance', next);
  const setFeather = (next: number) => setImgOpt('feather', next);
  const setBrushSize = (next: number) => setImgOpt('brushSize', next);

  const [visionFiles, setVisionFiles] = useState<File[]>([]);
  const [encoders, setEncoders] = useState({ png: true, jpeg: true, webp: true, avif: false });

  // Batch Convert state
  const [batchFiles, setBatchFiles] = useState<File[]>([]);
  const [isDragOver, setIsDragOver] = useState(false);
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchOutputs, setBatchOutputs] = useState<
    Array<{ filename: string; blob: Blob; sourceBaseName: string }>
  >([]);
  const [batchProgress, setBatchProgress] = useState<BatchProgressState>({
    active: false,
    finished: false,
    total: 0,
    completed: 0,
    failed: 0,
    percent: 0,
    items: [],
  });

  // Canvas Studio state (shared by Remove BG & Inpaint)
  const [studioFile, setStudioFile] = useState<File | null>(null);
  const [studioImgEl, setStudioImgEl] = useState<HTMLImageElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [processedDataUrl, setProcessedDataUrl] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setEncoders(detectSupportedImageEncoders());
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  // Load studio image onto canvases
  useEffect(() => {
    if (!studioFile) return;
    let active = true;
    const url = URL.createObjectURL(studioFile);
    const img = new Image();
    img.onload = () => {
      if (active) {
        setStudioImgEl(img);
        setProcessedDataUrl(null);
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
    return () => {
      active = false;
      URL.revokeObjectURL(url);
    };
  }, [studioFile]);

  // Draw base image into canvas
  useEffect(() => {
    if (!studioImgEl || !previewCanvasRef.current) return;
    const canvas = previewCanvasRef.current;
    const maxDim = 960;
    const ratio = Math.min(maxDim / studioImgEl.naturalWidth, maxDim / studioImgEl.naturalHeight, 1);
    const w = Math.max(1, Math.round(studioImgEl.naturalWidth * ratio));
    const h = Math.max(1, Math.round(studioImgEl.naturalHeight * ratio));
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(studioImgEl, 0, 0, w, h);

    if (maskCanvasRef.current) {
      maskCanvasRef.current.width = w;
      maskCanvasRef.current.height = h;
      maskCanvasRef.current.getContext('2d')!.clearRect(0, 0, w, h);
    }
  }, [studioImgEl, tab]);

  const handleBatchConvert = async () => {
    if (batchFiles.length === 0) return;
    setBatchBusy(true);
    setBatchOutputs([]);
    setBatchProgress({
      active: true,
      finished: false,
      total: batchFiles.length,
      completed: 0,
      failed: 0,
      percent: 0,
      currentLabel: batchFiles[0]?.name,
      items: batchFiles.map((f, i) => ({
        id: `${f.name}-${i}`,
        name: f.name,
        status: 'pending',
      })),
    });

    const results: Array<{ filename: string; blob: Blob; sourceBaseName: string }> = [];
    let completed = 0;
    let failed = 0;

    try {
      const mw = parseInt(maxWidth, 10) || undefined;
      for (let i = 0; i < batchFiles.length; i++) {
        const f = batchFiles[i];
        setBatchProgress((prev) => ({
          ...prev,
          currentLabel: f.name,
          percent: Math.round(((i + 0.15) / batchFiles.length) * 100),
          items: prev.items.map((it, idx) =>
            idx === i ? { ...it, status: 'running', error: undefined } : it
          ),
        }));
        await new Promise((r) => window.requestAnimationFrame(() => r(undefined)));

        try {
          const res = await convertImageFile(f, target, {
            quality: quality / 100,
            maxWidth: mw,
          });
          const sourceBaseName = f.name.trim().replace(/\.[^.]+$/, '').trim() || 'image';
          results.push({ ...res, sourceBaseName });
          await saveLibraryFile({
            root: 'output',
            folder: t.image.folderName,
            name: res.filename,
            mime: res.blob.type,
            size: res.blob.size,
            format: target,
            blob: res.blob,
          });
          completed++;
          setBatchProgress((prev) => ({
            ...prev,
            completed,
            percent: Math.round(((i + 1) / batchFiles.length) * 100),
            items: prev.items.map((it, idx) =>
              idx === i
                ? { ...it, status: 'done', detail: `${res.filename} · ${(res.blob.size / 1024).toFixed(1)} KB` }
                : it
            ),
          }));
        } catch (err) {
          failed++;
          const msg = err instanceof Error ? err.message : t.pdf.processError;
          setBatchProgress((prev) => ({
            ...prev,
            failed,
            percent: Math.round(((i + 1) / batchFiles.length) * 100),
            items: prev.items.map((it, idx) =>
              idx === i ? { ...it, status: 'error', error: msg } : it
            ),
          }));
        }
        await new Promise((r) => window.requestAnimationFrame(() => r(undefined)));
      }

      setBatchOutputs(results);
      setBatchProgress((prev) => ({
        ...prev,
        active: false,
        finished: true,
        completed,
        failed,
        percent: 100,
        currentLabel: undefined,
      }));

      if (results.length > 0) {
        await saveJob({
          id: `job-img-${Date.now()}`,
          opId: 'image.convert',
          label: t.image.convertJobLabel
            .replace('{count}', String(results.length))
            .replace('{format}', target.toUpperCase()),
          runtime: 'browser',
          status: 'completed',
          progress: 100,
          inputSummary: `${batchFiles.length} ${t.image.images}`,
          outputSummary: results.map((r) => r.filename).slice(0, 2).join(', '),
          createdAt: new Date().toISOString(),
          finishedAt: new Date().toISOString(),
        });
        await onDataChanged();
        await dispatchSmartNotification({
          title: t.image.convertNotifTitle.replace('{count}', String(results.length)),
          body: t.image.convertNotifBody.replace('{format}', target.toUpperCase()),
          category: 'job',
          targetView: 'image',
        });
      }
    } finally {
      setBatchBusy(false);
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

  const handleDownloadItemZip = async (item: {
    filename: string;
    blob: Blob;
    sourceBaseName: string;
  }) => {
    const zipBlob = await packageFilesAsZip([{ filename: item.filename, blob: item.blob }]);
    downloadBlob(zipBlob, `${item.sourceBaseName}.zip`);
  };

  const handleDownloadZip = async () => {
    if (batchOutputs.length === 0) return;
    if (batchOutputs.length === 1) {
      await handleDownloadItemZip(batchOutputs[0]);
      return;
    }
    const zipBlob = await packageFilesAsZip(
      batchOutputs.map((o) => ({ filename: o.filename, blob: o.blob }))
    );
    downloadBlob(zipBlob, `tm-document-images-${target}-${batchOutputs.length}-files.zip`);
  };

  const handleDownloadEachZip = async () => {
    if (batchOutputs.length === 0) return;
    for (let i = 0; i < batchOutputs.length; i++) {
      await handleDownloadItemZip(batchOutputs[i]);
      if (i < batchOutputs.length - 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 260));
      }
    }
  };

  const handleCanvasClickEyedropper = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (tab !== 'remove-bg' || !previewCanvasRef.current) return;
    const canvas = previewCanvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const x = Math.floor(((e.clientX - rect.left) / rect.width) * canvas.width);
    const y = Math.floor(((e.clientY - rect.top) / rect.height) * canvas.height);
    const px = canvas.getContext('2d')!.getImageData(x, y, 1, 1).data;
    const hex =
      '#' +
      [px[0], px[1], px[2]]
        .map((v) => v.toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase();
    setKeyHex(hex);
  };

  const handleRunChromaRemoveBg = () => {
    if (!previewCanvasRef.current) return;
    const resultCanvas = removeBackgroundChroma(previewCanvasRef.current, keyHex, tolerance, feather);
    setProcessedDataUrl(resultCanvas.toDataURL('image/png'));
    setStatusMsg(
      t.image.removeBgStatus
        .replace('{hex}', keyHex)
        .replace('{tolerance}', String(tolerance))
        .replace('{feather}', String(feather))
    );
  };

  const paintMaskAt = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!maskCanvasRef.current) return;
    const canvas = maskCanvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'rgba(239, 68, 68, 0.55)';
    ctx.beginPath();
    ctx.arc(x, y, brushSize / 2, 0, Math.PI * 2);
    ctx.fill();
  };

  const handleRunInpaint = () => {
    if (!previewCanvasRef.current || !maskCanvasRef.current) return;
    const outCanvas = inpaintMaskedRegions(previewCanvasRef.current, maskCanvasRef.current, 45);
    setProcessedDataUrl(outCanvas.toDataURL('image/png'));
    setStatusMsg(t.image.inpaintStatus);
  };

  const handleSaveCanvasResult = async () => {
    if (!processedDataUrl || !studioFile) return;
    const blob = await fetch(processedDataUrl).then((r) => r.blob());
    const suffix = tab === 'remove-bg' ? 'tach-nen' : 'xoa-watermark';
    const filename = `${studioFile.name.replace(/\.[^.]+$/, '')}-${suffix}.png`;
    await saveLibraryFile({
      root: 'output',
      folder: t.image.folderName,
      name: filename,
      mime: 'image/png',
      size: blob.size,
      format: 'png',
      blob,
    });
    await saveJob({
      id: `job-studio-${Date.now()}`,
      opId: tab === 'remove-bg' ? 'image.remove-bg' : 'image.inpaint',
      label: tab === 'remove-bg' ? t.image.removeBgJobLabel : t.image.inpaintJobLabel,
      runtime: 'browser',
      status: 'completed',
      progress: 100,
      inputSummary: studioFile.name,
      outputSummary: filename,
      createdAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
    });
    await onDataChanged();
    downloadBlob(blob, filename);
    await dispatchSmartNotification({
      title: t.image.exportedNotifTitle,
      body: t.image.exportedNotifBody.replace('{name}', filename),
      category: 'job',
      targetView: 'library',
    });
  };

  const availableTargets: RasterTarget[] = [
    'png',
    'jpeg',
    ...(encoders.webp ? (['webp'] as const) : []),
    ...(encoders.avif ? (['avif'] as const) : []),
    'ico',
    'icns',
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-sm sm:text-base font-medium text-slate-900 dark:text-slate-100">
          {t.image.title}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {t.image.subtitle}
        </p>
      </div>

      {/* Mode Tabs */}
      <div className="flex flex-wrap gap-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/70 p-1 w-fit">
        {(
          [
            { id: 'convert', label: t.image.tabConvert, icon: ImageIcon },
            { id: 'remove-bg', label: t.image.tabRemoveBg, icon: Scissors },
            { id: 'inpaint', label: t.image.tabInpaint, icon: Eraser },
            { id: 'ai-vision', label: isEn ? 'AI Vision & OCR' : 'Phân tích & OCR AI', icon: Sparkles },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setProcessedDataUrl(null);
                setStatusMsg(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-normal transition-colors whitespace-nowrap ${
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

      {tab === 'ai-vision' ? (
        <div className="space-y-4">
          <div className="glass-surface rounded-2xl p-5 space-y-4">
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOver(true);
              }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragOver(false);
                const dropped = Array.from(e.dataTransfer.files || []).filter(
                  (f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(f.name)
                );
                if (dropped.length > 0) {
                  setVisionFiles((prev) => [...prev, ...dropped].slice(0, 6));
                }
              }}
              className={`flex flex-col items-center justify-center rounded-xl border border-dashed p-6 text-center cursor-pointer transition-colors ${
                isDragOver
                  ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40 ring-2 ring-blue-500/20'
                  : 'border-slate-300 dark:border-slate-700 bg-slate-100/60 dark:bg-slate-950/50 hover:border-blue-500'
              }`}
            >
              <Upload className="h-6 w-6 text-blue-600 dark:text-blue-400 mb-2" />
              <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                {isEn
                  ? 'Drop or select images for AI Vision / OCR (up to 6 images)'
                  : 'Kéo thả hoặc chọn ảnh để phân tích / OCR bằng AI (tối đa 6 ảnh)'}
              </span>
              <span className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                PNG, JPG, WEBP
              </span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                className="sr-only"
                onChange={(e) => {
                  const picked = Array.from(e.target.files || []);
                  if (picked.length > 0) {
                    setVisionFiles((prev) => [...prev, ...picked].slice(0, 6));
                  }
                  e.target.value = '';
                }}
              />
            </label>

            {visionFiles.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-mono-tabular">
                    {isEn
                      ? `${visionFiles.length}/6 image(s) selected`
                      : `Đã chọn ${visionFiles.length}/6 ảnh`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setVisionFiles([])}
                    className="btn-glass-ghost h-7 px-2 text-red-600 dark:text-red-400"
                  >
                    {t.image.clearList}
                  </button>
                </div>
                <div className="divide-y divide-slate-200/60 dark:divide-slate-800/70 rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-white/50 dark:bg-slate-950/40">
                  {visionFiles.map((f, idx) => (
                    <div
                      key={`${f.name}-${idx}`}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                    >
                      <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                        <span className="font-mono-tabular text-slate-400 mr-1.5">{idx + 1}.</span>
                        {f.name} · {(f.size / 1024).toFixed(1)} KB
                      </span>
                      <button
                        type="button"
                        onClick={() => setVisionFiles((prev) => prev.filter((_, i) => i !== idx))}
                        className="rounded-md p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                        aria-label={t.common.delete}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <AiPromptPanel
            scope="image"
            task="ai-extract"
            aiProviders={aiProviders}
            defaultProviderId={selectedProviderId}
            defaultModel={selectedModel}
            isOnline={isOnline}
            onDataChanged={onDataChanged}
            title={
              isEn
                ? 'AI Image Vision, OCR & Data Extraction (Prompt & Presets)'
                : 'Phân tích Ảnh, OCR & Trích xuất Dữ liệu AI (Prompt & Presets)'
            }
            subtitle={
              isEn
                ? 'Run OCR, extract invoices/tables to JSON/CSV, translate text in images, or generate descriptions using custom prompts or presets.'
                : 'Nhận dạng chữ tiếng Việt (OCR), trích xuất hóa đơn/bảng giá ra JSON/CSV, dịch chữ trên ảnh hoặc tạo mô tả SEO bằng Prompt và Preset.'
            }
            runLabel={isEn ? 'Analyze with AI' : 'Phân tích ảnh với AI'}
            quickPrompts={[
              {
                label: isEn ? 'Vietnamese OCR' : 'OCR trích xuất chữ',
                prompt: isEn
                  ? 'Extract all visible text accurately, preserving layout, tables, and Vietnamese diacritics.'
                  : 'Trích xuất nguyên văn toàn bộ chữ, số hiệu và bảng biểu có trong ảnh, giữ chính xác dấu tiếng Việt.',
                outputFormat: 'markdown',
              },
              {
                label: isEn ? 'Invoice / Receipt JSON' : 'Trích xuất hóa đơn / bảng giá JSON',
                prompt: isEn
                  ? 'Extract all items, quantities, unit prices, totals, dates, and vendor info into valid JSON.'
                  : 'Trích xuất thông tin đơn vị, ngày tháng, danh sách hạng mục, đơn giá và tổng tiền sang định dạng JSON chuẩn.',
                outputFormat: 'json',
              },
              {
                label: isEn ? 'Translate text in image' : 'Dịch chữ trên ảnh (VI ↔ EN)',
                prompt: isEn
                  ? 'Read all text in the image and translate it cleanly between Vietnamese and English.'
                  : 'Đọc toàn bộ nội dung chữ trong ảnh và dịch chuẩn xác giữa tiếng Việt và tiếng Anh.',
                outputFormat: 'text',
              },
              {
                label: isEn ? 'SEO caption & Alt-Text' : 'Viết mô tả & Alt-Text SEO',
                prompt: isEn
                  ? 'Describe this image clearly and provide concise SEO alt-text and caption suggestions.'
                  : 'Mô tả chi tiết nội dung ảnh và đề xuất 3 dòng Alt-Text / chú thích ngắn gọn chuẩn SEO.',
                outputFormat: 'markdown',
              },
            ]}
            getPayload={async () => {
              const targetFiles =
                visionFiles.length > 0
                  ? visionFiles
                  : studioFile
                  ? [studioFile]
                  : batchFiles.slice(0, 6);
              if (targetFiles.length === 0) {
                throw new Error(
                  isEn
                    ? 'Please select at least one image first.'
                    : 'Vui lòng chọn ít nhất một tệp ảnh để phân tích với AI.'
                );
              }
              const images: AiImageInput[] = [];
              for (const f of targetFiles.slice(0, 6)) {
                images.push(await fileToAiImageInput(f, f.name));
              }
              return {
                images,
                inputSummary: targetFiles.map((f) => f.name).join(', '),
              };
            }}
            onApplyResult={async (res) => {
              const ext =
                res.format === 'json'
                  ? 'json'
                  : res.format === 'csv'
                  ? 'csv'
                  : res.format === 'markdown'
                  ? 'md'
                  : 'txt';
              const blob = new Blob([res.outputText], { type: 'text/plain;charset=utf-8' });
              await saveLibraryFile({
                root: 'output',
                folder: 'AI Vision',
                name: `image-vision-${Date.now()}.${ext}`,
                mime: blob.type,
                size: blob.size,
                format: ext,
                blob,
              });
              await onDataChanged();
            }}
            applyLabel={isEn ? 'Save to Library' : 'Lưu vào Thư viện'}
          />
        </div>
      ) : tab === 'convert' ? (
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
                const dropped = Array.from(e.dataTransfer.files || []).filter(
                  (f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|svg)$/i.test(f.name)
                );
                if (dropped.length > 0) {
                  setBatchFiles((prev) => [...prev, ...dropped]);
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
                {isDragOver ? t.pdf.dropHintActive : t.image.pickImages}
              </span>
              <span className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {t.image.svgNote}
              </span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg"
                multiple
                className="sr-only"
                onChange={(e) => {
                  const picked = Array.from(e.target.files || []);
                  setBatchFiles((prev) => [...prev, ...picked]);
                  e.target.value = '';
                }}
              />
            </label>

            {batchFiles.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>
                    {t.image.selectedCount} {batchFiles.length} {t.image.images}
                  </span>
                  <button
                    type="button"
                    disabled={batchBusy}
                    onClick={() => {
                      setBatchFiles([]);
                      setBatchOutputs([]);
                      setBatchProgress({
                        active: false,
                        finished: false,
                        total: 0,
                        completed: 0,
                        failed: 0,
                        percent: 0,
                        items: [],
                      });
                    }}
                    className="btn-glass-ghost h-7 px-2 text-red-600 dark:text-red-400 disabled:opacity-40"
                  >
                    {t.image.clearList}
                  </button>
                </div>
                <div className="divide-y divide-slate-200/60 dark:divide-slate-800/70 rounded-xl border border-slate-200/80 dark:border-slate-800/80 max-h-56 overflow-y-auto bg-white/50 dark:bg-slate-950/40">
                  {batchFiles.map((f, i) => (
                    <div
                      key={`${f.name}-${i}`}
                      className="flex items-center justify-between px-3 py-2 text-xs"
                    >
                      <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                        {f.name}
                      </span>
                      <span className="font-mono-tabular text-slate-500 dark:text-slate-400 shrink-0">
                        {(f.size / 1024).toFixed(1)} KB
                      </span>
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
          </div>

          <div className="lg:col-span-5 glass-surface rounded-2xl p-5 space-y-4">
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.image.targetFormat}
              </label>
              <div className="grid grid-cols-3 gap-2">
                {availableTargets.map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setTarget(fmt)}
                    className={`h-8 uppercase ${
                      target === fmt ? 'btn-glass-primary' : 'btn-glass'
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
              </div>
            </div>

            {(target === 'jpeg' || target === 'webp' || target === 'avif') && (
              <div>
                <div className="flex justify-between text-xs text-slate-600 dark:text-slate-400 mb-1">
                  <span>{t.image.quality}</span>
                  <span className="font-mono-tabular">{quality}%</span>
                </div>
                <input
                  type="range"
                  min={40}
                  max={100}
                  value={quality}
                  onChange={(e) => setQuality(Number(e.target.value))}
                  className="w-full accent-blue-600"
                />
              </div>
            )}

            <TextInput
              label={t.image.maxWidth}
              type="number"
              showCount={false}
              value={maxWidth}
              onChange={(e) => setMaxWidth(e.target.value)}
              placeholder="1024"
              className="font-mono-tabular"
            />

            <button
              type="button"
              onClick={handleBatchConvert}
              disabled={batchBusy || batchFiles.length === 0}
              className="btn-glass-primary h-8 px-3 w-full disabled:opacity-50"
            >
              {batchBusy
                ? t.image.converting
                : `${t.image.convertBtn} (${batchFiles.length} ${t.image.images})`}
            </button>

            {batchOutputs.length > 0 && (
              <div className="space-y-2.5 border-t border-slate-200/80 dark:border-slate-800/80 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4" />
                    {t.image.completedFiles} {batchOutputs.length} {t.image.files}
                  </span>
                  {batchOutputs.length > 1 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleDownloadZip}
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
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {batchOutputs.map((o, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-2 text-xs rounded-lg bg-slate-100/80 dark:bg-slate-800/70 px-3 py-1.5"
                    >
                      <span className="truncate">{o.filename}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => downloadBlob(o.blob, o.filename)}
                          className="btn-glass h-7 px-2"
                          title={o.filename}
                        >
                          <Download className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadItemZip(o)}
                          className="btn-glass h-7 px-2"
                          title={`${o.sourceBaseName}.zip`}
                        >
                          <Archive className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Remove BG or Watermark Inpaint Canvas Studio */
        <div className="space-y-4">
          {tab === 'inpaint' && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 dark:border-amber-900/70 bg-amber-50/90 dark:bg-amber-950/35 p-3.5 text-xs text-amber-900 dark:text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <p>
                <strong>{t.image.copyrightTitle}</strong> {t.image.copyrightBody}
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-8 glass-surface rounded-2xl p-4 space-y-3">
              {!studioImgEl ? (
                <label className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-100/60 dark:bg-slate-950/50 p-12 text-center cursor-pointer hover:border-blue-500">
                  <Upload className="h-8 w-8 text-blue-600 dark:text-blue-400 mb-2" />
                  <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {tab === 'remove-bg' ? t.image.pickRemoveBg : t.image.pickInpaint}
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      setStudioFile(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>
                      {tab === 'remove-bg' ? t.image.eyedropperHint : t.image.brushHint}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setStudioFile(null);
                        setStudioImgEl(null);
                        setProcessedDataUrl(null);
                      }}
                      className="text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      {t.image.pickAnother}
                    </button>
                  </div>

                  <div className="relative overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-checkerboard flex items-center justify-center p-2">
                    {processedDataUrl ? (
                      <img
                        src={processedDataUrl}
                        alt={t.converter.previewResult}
                        className="max-h-[460px] w-auto object-contain"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="relative inline-block max-w-full">
                        <canvas
                          ref={previewCanvasRef}
                          onClick={handleCanvasClickEyedropper}
                          className={`max-h-[460px] max-w-full h-auto w-auto block ${
                            tab === 'remove-bg' ? 'cursor-crosshair' : ''
                          }`}
                        />
                        {tab === 'inpaint' && (
                          <canvas
                            ref={maskCanvasRef}
                            onPointerDown={(e) => {
                              setIsDrawing(true);
                              paintMaskAt(e);
                            }}
                            onPointerMove={(e) => {
                              if (isDrawing) paintMaskAt(e);
                            }}
                            onPointerUp={() => setIsDrawing(false)}
                            onPointerLeave={() => setIsDrawing(false)}
                            className="absolute inset-0 h-full w-full cursor-crosshair touch-none"
                          />
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="lg:col-span-4 glass-surface rounded-2xl p-5 space-y-4">
              <h2 className="text-sm font-medium text-slate-900 dark:text-slate-100">
                {tab === 'remove-bg' ? t.image.removeBgParams : t.image.brushParams}
              </h2>

              {tab === 'remove-bg' ? (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                      <Pipette className="h-3.5 w-3.5" /> {t.image.bgColor}
                    </span>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={keyHex}
                        onChange={(e) => setKeyHex(e.target.value.toUpperCase())}
                        className="h-7 w-9 rounded border border-slate-300 cursor-pointer"
                      />
                      <span className="text-xs font-mono-tabular">{keyHex}</span>
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs text-slate-600 dark:text-slate-400 mb-1">
                      <span>{t.image.tolerance}</span>
                      <span className="font-mono-tabular">{tolerance}</span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={85}
                      value={tolerance}
                      onChange={(e) => setTolerance(Number(e.target.value))}
                      className="w-full accent-blue-600"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs text-slate-600 dark:text-slate-400 mb-1">
                      <span>{t.image.feather}</span>
                      <span className="font-mono-tabular">{feather}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={40}
                      value={feather}
                      onChange={(e) => setFeather(Number(e.target.value))}
                      className="w-full accent-blue-600"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={!studioImgEl}
                    onClick={handleRunChromaRemoveBg}
                    className="btn-glass-primary h-8 px-3 w-full disabled:opacity-50"
                  >
                    {t.image.runRemoveBg}
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div>
                    <div className="flex justify-between text-xs text-slate-600 dark:text-slate-400 mb-1">
                      <span>{t.image.brushSize}</span>
                      <span className="font-mono-tabular">{brushSize}px</span>
                    </div>
                    <input
                      type="range"
                      min={8}
                      max={64}
                      value={brushSize}
                      onChange={(e) => setBrushSize(Number(e.target.value))}
                      className="w-full accent-blue-600"
                    />
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={!studioImgEl}
                      onClick={() => {
                        setProcessedDataUrl(null);
                        if (maskCanvasRef.current) {
                          maskCanvasRef.current
                            .getContext('2d')!
                            .clearRect(0, 0, maskCanvasRef.current.width, maskCanvasRef.current.height);
                        }
                      }}
                      className="btn-glass h-8 px-3 disabled:opacity-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>{t.image.repaint}</span>
                    </button>
                    <button
                      type="button"
                      disabled={!studioImgEl}
                      onClick={handleRunInpaint}
                      className="btn-glass-primary h-8 px-3 flex-1 disabled:opacity-50"
                    >
                      {t.image.runInpaint}
                    </button>
                  </div>
                </div>
              )}

              {statusMsg && (
                <p className="text-xs text-slate-600 dark:text-slate-400 border-t border-slate-200/80 dark:border-slate-800/80 pt-3">
                  {statusMsg}
                </p>
              )}

              {processedDataUrl && (
                <div className="flex flex-col gap-2 pt-2">
                  <button
                    type="button"
                    onClick={handleSaveCanvasResult}
                    className="btn-glass h-8 px-3 w-full"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{t.image.saveTransparent}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setProcessedDataUrl(null)}
                    className="text-xs text-slate-500 dark:text-slate-400 hover:underline"
                  >
                    {t.image.backToOriginal}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
