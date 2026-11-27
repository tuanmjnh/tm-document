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
} from 'lucide-react';
import {
  convertImageFile,
  detectSupportedImageEncoders,
  inpaintMaskedRegions,
  packageFilesAsZip,
  removeBackgroundChroma,
  type RasterTarget,
} from '@/shared/image/image-tools';
import { saveJob, saveLibraryFile } from '@/lib/cache/offline-db';
import { dispatchSmartNotification } from '@/lib/pwa/notifications';
import { useI18n } from '@/lib/i18n/I18nProvider';

type ImageTab = 'convert' | 'remove-bg' | 'inpaint';

interface ImageStudioViewProps {
  onDataChanged: () => Promise<void>;
}

export function ImageStudioView({ onDataChanged }: ImageStudioViewProps) {
  const { t, locale } = useI18n();
  const [tab, setTab] = useState<ImageTab>('convert');
  const [encoders, setEncoders] = useState({ png: true, jpeg: true, webp: true, avif: false });

  // Batch Convert state
  const [batchFiles, setBatchFiles] = useState<File[]>([]);
  const [target, setTarget] = useState<RasterTarget>('webp');
  const [quality, setQuality] = useState(90);
  const [maxWidth, setMaxWidth] = useState<string>('');
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchOutputs, setBatchOutputs] = useState<Array<{ filename: string; blob: Blob }>>([]);

  // Canvas Studio state (shared by Remove BG & Inpaint)
  const [studioFile, setStudioFile] = useState<File | null>(null);
  const [studioImgEl, setStudioImgEl] = useState<HTMLImageElement | null>(null);
  const [keyHex, setKeyHex] = useState('#FFFFFF');
  const [tolerance, setTolerance] = useState(28);
  const [feather, setFeather] = useState(12);
  const [brushSize, setBrushSize] = useState(24);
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
    try {
      const results: Array<{ filename: string; blob: Blob }> = [];
      const mw = parseInt(maxWidth, 10) || undefined;
      for (const f of batchFiles) {
        const res = await convertImageFile(f, target, {
          quality: quality / 100,
          maxWidth: mw,
        });
        results.push(res);
        await saveLibraryFile({
          root: 'output',
          folder: locale === 'en' ? 'Images & Icons' : 'Ảnh & Icon',
          name: res.filename,
          mime: res.blob.type,
          size: res.blob.size,
          format: target,
          blob: res.blob,
        });
      }
      setBatchOutputs(results);
      await saveJob({
        id: `job-img-${Date.now()}`,
        opId: 'image.convert',
        label:
          locale === 'en'
            ? `Convert ${results.length} images to ${target.toUpperCase()}`
            : `Chuyển đổi ${results.length} ảnh sang ${target.toUpperCase()}`,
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
        title:
          locale === 'en'
            ? `Converted ${results.length} images`
            : `Đã chuyển đổi ${results.length} tệp ảnh`,
        body:
          locale === 'en'
            ? `Exported to ${target.toUpperCase()} locally on your device.`
            : `Xuất định dạng ${target.toUpperCase()} thành công ngay trên thiết bị.`,
        category: 'job',
        targetView: 'image',
      });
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

  const handleDownloadZip = async () => {
    if (batchOutputs.length === 0) return;
    const zipBlob = await packageFilesAsZip(batchOutputs);
    downloadBlob(zipBlob, `tm-document-images-${target}.zip`);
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
      locale === 'en'
        ? `Removed key color ${keyHex} (tolerance ${tolerance}, feather ${feather}).`
        : `Đã tách màu nền ${keyHex} (dung sai ${tolerance}, làm mịn ${feather}).`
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
    setStatusMsg(
      locale === 'en'
        ? 'Restored selected mask locally using inpainting. Original image remains untouched.'
        : 'Đã phục hồi vùng chọn bằng thuật toán inpaint cục bộ. Bản gốc được giữ nguyên.'
    );
  };

  const handleSaveCanvasResult = async () => {
    if (!processedDataUrl || !studioFile) return;
    const blob = await fetch(processedDataUrl).then((r) => r.blob());
    const suffix = tab === 'remove-bg' ? 'tach-nen' : 'xoa-watermark';
    const filename = `${studioFile.name.replace(/\.[^.]+$/, '')}-${suffix}.png`;
    await saveLibraryFile({
      root: 'output',
      folder: locale === 'en' ? 'Images & Icons' : 'Ảnh & Icon',
      name: filename,
      mime: 'image/png',
      size: blob.size,
      format: 'png',
      blob,
    });
    await saveJob({
      id: `job-studio-${Date.now()}`,
      opId: tab === 'remove-bg' ? 'image.remove-bg' : 'image.inpaint',
      label:
        tab === 'remove-bg'
          ? locale === 'en'
            ? 'Local background removal'
            : 'Tách nền ảnh cục bộ'
          : locale === 'en'
          ? 'Clean image watermark (Inpaint)'
          : 'Xóa watermark ảnh (Inpaint)',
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
      title: locale === 'en' ? 'Edited image exported' : 'Xuất ảnh đã chỉnh sửa thành công',
      body:
        locale === 'en'
          ? `"${filename}" was downloaded and saved to Library.`
          : `Tệp "${filename}" đã tải xuống và lưu vào Thư viện.`,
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
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          {t.image.title}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {t.image.subtitle}
        </p>
      </div>

      {/* Mode Tabs */}
      <div className="flex flex-wrap gap-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/70 p-1 w-fit">
        {(
          [
            { id: 'convert', label: t.image.tabConvert, icon: ImageIcon },
            { id: 'remove-bg', label: t.image.tabRemoveBg, icon: Scissors },
            { id: 'inpaint', label: t.image.tabInpaint, icon: Eraser },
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

      {tab === 'convert' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7 glass-surface rounded-2xl p-5 space-y-4">
            <label className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-100/60 dark:bg-slate-950/50 p-7 text-center cursor-pointer hover:border-blue-500 transition-colors">
              <Upload className="h-7 w-7 text-blue-600 dark:text-blue-400 mb-2" />
              <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                {t.image.pickImages}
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
                    onClick={() => {
                      setBatchFiles([]);
                      setBatchOutputs([]);
                    }}
                    className="text-red-600 dark:text-red-400 hover:underline"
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
                    className={`rounded-xl border py-2 text-xs font-medium uppercase ${
                      target === fmt
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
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

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {t.image.maxWidth}
              </label>
              <input
                type="number"
                value={maxWidth}
                onChange={(e) => setMaxWidth(e.target.value)}
                placeholder="1024"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-950/80 px-3 py-2 text-sm font-mono-tabular text-slate-900 dark:text-slate-100"
              />
            </div>

            <button
              type="button"
              onClick={handleBatchConvert}
              disabled={batchBusy || batchFiles.length === 0}
              className="w-full rounded-xl bg-blue-600 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {batchBusy
                ? t.image.converting
                : `${t.image.convertBtn} (${batchFiles.length} ${t.image.images})`}
            </button>

            {batchOutputs.length > 0 && (
              <div className="space-y-2.5 border-t border-slate-200/80 dark:border-slate-800/80 pt-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4" />
                    {t.image.completedFiles} {batchOutputs.length} {t.image.files}
                  </span>
                  {batchOutputs.length > 1 && (
                    <button
                      type="button"
                      onClick={handleDownloadZip}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 dark:bg-slate-100 px-2.5 py-1 text-xs font-medium text-white dark:text-slate-900"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      <span>{t.image.downloadZip}</span>
                    </button>
                  )}
                </div>
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {batchOutputs.map((o, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between text-xs rounded-lg bg-slate-100/80 dark:bg-slate-800/70 px-3 py-1.5"
                    >
                      <span className="truncate">{o.filename}</span>
                      <button
                        type="button"
                        onClick={() => downloadBlob(o.blob, o.filename)}
                        className="text-blue-600 dark:text-blue-400 font-medium hover:underline shrink-0 ml-2"
                      >
                        {t.common.download}
                      </button>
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
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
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
                    className="w-full rounded-xl bg-blue-600 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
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
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>{t.image.repaint}</span>
                    </button>
                    <button
                      type="button"
                      disabled={!studioImgEl}
                      onClick={handleRunInpaint}
                      className="flex-1 rounded-xl bg-blue-600 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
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
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-slate-100 py-2.5 text-xs font-semibold text-white dark:text-slate-900"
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
