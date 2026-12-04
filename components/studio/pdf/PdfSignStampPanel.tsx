'use client';

import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Eraser,
  Loader2,
  PenTool,
  QrCode,
  Stamp,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  applyOverlayToPdf,
  processSignatureImageFile,
  renderOfficeStampPng,
  renderQrCodePng,
  type OfficeStampConfig,
  type PdfPageScope,
  type SavedStampAsset,
  type StampAssetKind,
} from '@/shared/engine/pdf-sign-stamp';
import {
  getKvValue,
  saveJob,
  saveLibraryFile,
  setKvValue,
} from '@/lib/cache/offline-db';
import { dispatchSmartNotification } from '@/lib/pwa/notifications';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { BentoCard, CompactButton } from '@/components/ui/BasePage';
import { TextInput } from '@/components/ui/FormControls';
import { AppSelect } from '@/components/ui/select';
import { consumePendingPdfHandoff } from '@/lib/contracts/pdf-handoff';

interface PdfSignStampPanelProps {
  onDataChanged: () => Promise<void>;
}

const SAVED_STAMPS_KV_KEY = 'pdf_saved_stamps_v1';

const QUICK_POSITIONS: Array<{ id: string; labelVi: string; labelEn: string; x: number; y: number }> = [
  { id: 'tl', labelVi: 'Trên trái', labelEn: 'Top Left', x: 0.18, y: 0.14 },
  { id: 'tr', labelVi: 'Trên phải', labelEn: 'Top Right', x: 0.82, y: 0.14 },
  { id: 'c', labelVi: 'Giữa trang', labelEn: 'Center', x: 0.5, y: 0.5 },
  { id: 'bl', labelVi: 'Dưới trái', labelEn: 'Bottom Left', x: 0.2, y: 0.84 },
  { id: 'br', labelVi: 'Dưới phải (Ký)', labelEn: 'Bottom Right', x: 0.78, y: 0.84 },
];

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 2500);
}

export function PdfSignStampPanel({ onDataChanged }: PdfSignStampPanelProps) {
  const { locale } = useI18n();
  const isEn = locale === 'en';

  // PDF file & live preview page canvas
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [totalPages, setTotalPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [renderingPage, setRenderingPage] = useState(false);
  const [pagePreviewUrl, setPagePreviewUrl] = useState<string>('');
  const [pageAspect, setPageAspect] = useState(1.414);

  // Asset creator mode
  const [mode, setMode] = useState<StampAssetKind>('signature');
  const [activeOverlay, setActiveOverlay] = useState<{
    dataUrl: string;
    width: number;
    height: number;
    label: string;
  } | null>(null);

  // Signature draw canvas
  const sigCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const [penColor, setPenColor] = useState<'#0f172a' | '#1d4ed8' | '#dc2626'>('#1d4ed8');
  const [penWidth, setPenWidth] = useState(3);
  const [removeWhiteBg, setRemoveWhiteBg] = useState(true);
  const sigUploadRef = useRef<HTMLInputElement | null>(null);

  // Office Stamp builder
  const [stampConfig, setStampConfig] = useState<OfficeStampConfig>({
    shape: 'rect',
    title: 'ĐÃ DUYỆT',
    subtitle: 'TM DOCUMENT',
    showDate: true,
    dateText: '',
    color: '#dc2626',
  });

  // QR builder
  const [qrPayload, setQrPayload] = useState('https://tm-document.app/verify');
  const [qrCaption, setQrCaption] = useState('Quét kiểm tra bản gốc');

  // Saved asset library (IndexedDB)
  const [savedAssets, setSavedAssets] = useState<SavedStampAsset[]>([]);
  const [saveAssetName, setSaveAssetName] = useState('');

  // Placement settings
  const [xRatio, setXRatio] = useState(0.76);
  const [yRatio, setYRatio] = useState(0.82);
  const [widthRatio, setWidthRatio] = useState(0.24);
  const [opacity, setOpacity] = useState(0.95);
  const [rotationDeg, setRotationDeg] = useState(0);
  const [scope, setScope] = useState<PdfPageScope>('last');
  const [customRange, setCustomRange] = useState('1');

  const [exporting, setExporting] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const pdfInputRef = useRef<HTMLInputElement | null>(null);

  // Load saved signature/stamp assets & any pending PDF handoff from Contract Studio
  useEffect(() => {
    let active = true;
    Promise.resolve()
      .then(async () => {
        const [list, handoff] = await Promise.all([
          getKvValue<SavedStampAsset[]>(SAVED_STAMPS_KV_KEY, []),
          consumePendingPdfHandoff(),
        ]);
        if (!active) return;
        if (Array.isArray(list)) setSavedAssets(list);
        if (handoff) {
          setPdfFile(handoff.file);
          setCurrentPage(1);
          setStatusBanner({
            type: 'ok',
            text: isEn
              ? `Loaded "${handoff.sourceLabel}" from Contract Studio — ready to sign & stamp.`
              : `Đã tự động nạp "${handoff.sourceLabel}" từ Bộ Hợp đồng — sẵn sàng ký tên & đóng dấu đỏ.`,
          });
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [isEn]);

  // Render current PDF page preview whenever file or page changes
  useEffect(() => {
    if (!pdfFile) {
      Promise.resolve().then(() => {
        setPagePreviewUrl('');
        setTotalPages(0);
      });
      return;
    }

    let cancelled = false;
    Promise.resolve().then(async () => {
      setRenderingPage(true);
      try {
        const pdfjs = await import('pdfjs-dist');
        pdfjs.GlobalWorkerOptions.workerSrc = '/api/pdf-worker';
        const buffer = await pdfFile.arrayBuffer();
        const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer) });
        const pdf = await loadingTask.promise;
        if (cancelled) {
          await loadingTask.destroy();
          return;
        }
        setTotalPages(pdf.numPages);
        const safePage = Math.max(1, Math.min(pdf.numPages, currentPage));
        const page = await pdf.getPage(safePage);
        const viewport = page.getViewport({ scale: 1.4 });

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({
            canvasContext: ctx,
            viewport,
            canvas,
          } as Parameters<typeof page.render>[0]).promise;
          if (!cancelled) {
            setPageAspect(canvas.height / Math.max(1, canvas.width));
            setPagePreviewUrl(canvas.toDataURL('image/jpeg', 0.88));
          }
        }
        page.cleanup();
        await loadingTask.destroy();
      } catch (err) {
        if (!cancelled) {
          setStatusBanner({
            type: 'err',
            text: err instanceof Error ? err.message : 'Không thể hiển thị xem trước trang PDF.',
          });
        }
      } finally {
        if (!cancelled) setRenderingPage(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [pdfFile, currentPage]);

  // --- Signature Canvas Pointer Drawing ---
  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handleSigPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sigCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    canvas.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getCanvasPoint(e);
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    ctx.strokeStyle = penColor;
    ctx.lineWidth = penWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  };

  const handleSigPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const ctx = sigCanvasRef.current?.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const handleSigPointerUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    setActiveOverlay({
      dataUrl: canvas.toDataURL('image/png'),
      width: canvas.width,
      height: canvas.height,
      label: isEn ? 'Handwritten Signature' : 'Chữ ký tay',
    });
  };

  const handleClearSignatureCanvas = () => {
    const canvas = sigCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  };

  const handleUploadSignatureImage = async (file: File) => {
    try {
      const processed = await processSignatureImageFile(file, removeWhiteBg);
      setActiveOverlay({
        ...processed,
        label: file.name,
      });
      setStatusBanner({
        type: 'ok',
        text: isEn
          ? `Loaded signature image ${file.name}.`
          : `Đã nạp ảnh chữ ký ${file.name}${removeWhiteBg ? ' (đã tách nền trắng)' : ''}.`,
      });
    } catch (err) {
      setStatusBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không thể đọc tệp ảnh chữ ký.',
      });
    }
  };

  const handleGenerateStamp = (nextCfg?: OfficeStampConfig) => {
    const cfg = nextCfg || stampConfig;
    const res = renderOfficeStampPng(cfg);
    setActiveOverlay({
      ...res,
      label: cfg.title || 'Con dấu',
    });
  };

  const handleGenerateQr = async () => {
    try {
      const res = await renderQrCodePng(qrPayload, { caption: qrCaption });
      setActiveOverlay({
        ...res,
        label: `QR: ${qrCaption || qrPayload.slice(0, 24)}`,
      });
      setWidthRatio(0.16);
      setRotationDeg(0);
    } catch (err) {
      setStatusBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không thể tạo mã QR.',
      });
    }
  };

  const handleSaveCurrentAsset = async () => {
    if (!activeOverlay) return;
    const asset: SavedStampAsset = {
      id: `stamp-${Date.now()}`,
      name: saveAssetName.trim() || activeOverlay.label || 'Mẫu dấu',
      kind: mode,
      dataUrl: activeOverlay.dataUrl,
      width: activeOverlay.width,
      height: activeOverlay.height,
      createdAt: new Date().toISOString(),
    };
    const next = [asset, ...savedAssets].slice(0, 24);
    setSavedAssets(next);
    setSaveAssetName('');
    await setKvValue(SAVED_STAMPS_KV_KEY, next);
    setStatusBanner({
      type: 'ok',
      text: isEn ? `Saved "${asset.name}" to your stamp library.` : `Đã lưu "${asset.name}" vào bộ chữ ký / con dấu của bạn.`,
    });
  };

  const handleDeleteSavedAsset = async (id: string) => {
    const next = savedAssets.filter((a) => a.id !== id);
    setSavedAssets(next);
    await setKvValue(SAVED_STAMPS_KV_KEY, next);
  };

  const handlePreviewClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = Math.max(0.05, Math.min(0.95, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0.05, Math.min(0.95, (e.clientY - rect.top) / rect.height));
    setXRatio(Number(nx.toFixed(3)));
    setYRatio(Number(ny.toFixed(3)));
  };

  const handleApplyAndExportPdf = async () => {
    if (!pdfFile || !activeOverlay || exporting) return;
    setExporting(true);
    setStatusBanner(null);
    const startedAt = new Date().toISOString();
    try {
      const res = await applyOverlayToPdf(pdfFile, activeOverlay.dataUrl, {
        xRatio,
        yRatio,
        widthRatio,
        opacity,
        rotationDeg,
        scope,
        currentPageNum: currentPage,
        customRange,
      });

      const outName = `${pdfFile.name.replace(/\.pdf$/i, '')}-da-ky-dau.pdf`;
      triggerBlobDownload(res.blob, outName);

      const savedFile = await saveLibraryFile({
        root: 'output',
        folder: 'PDF & DOCX',
        name: outName,
        mime: 'application/pdf',
        size: res.blob.size,
        format: 'pdf',
        blob: res.blob,
      });

      await saveJob({
        id: `job-pdf-sign-${Date.now()}`,
        opId: 'pdf.sign-stamp-qr',
        label: isEn ? 'Sign / Stamp / QR PDF' : 'Ký tên, Đóng dấu & QR trên PDF',
        runtime: 'browser',
        status: 'completed',
        progress: 100,
        inputSummary: `${pdfFile.name} (${res.totalPages} trang)`,
        outputSummary: `${outName} (${res.stampedPages} trang đã đóng)`,
        artifactFileId: savedFile.id,
        createdAt: startedAt,
        finishedAt: new Date().toISOString(),
      });

      await onDataChanged();
      await dispatchSmartNotification({
        title: isEn ? 'PDF Signed & Exported' : 'Đã ký / đóng dấu PDF thành công',
        body: isEn
          ? `Applied to ${res.stampedPages}/${res.totalPages} pages and saved ${outName} to Library.`
          : `Đã đóng lên ${res.stampedPages}/${res.totalPages} trang và lưu ${outName} vào Thư viện.`,
        category: 'job',
        targetView: 'library',
      });
      setStatusBanner({
        type: 'ok',
        text: isEn
          ? `Exported ${outName} (${res.stampedPages}/${res.totalPages} pages stamped) and saved to Library.`
          : `Đã xuất ${outName} (đóng lên ${res.stampedPages}/${res.totalPages} trang) và lưu vào Thư viện.`,
      });
    } catch (err) {
      setStatusBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không thể ký / đóng dấu lên PDF.',
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      {statusBanner && (
        <div
          className={`glass-surface flex items-center justify-between gap-3 rounded-lg px-3.5 py-2 text-xs ${
            statusBanner.type === 'err'
              ? 'border-red-300/80 dark:border-red-900/70 text-red-700 dark:text-red-300'
              : 'text-slate-700 dark:text-slate-200'
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            {statusBanner.type === 'err' ? (
              <AlertTriangle className="h-3.5 w-3.5 text-red-600 dark:text-red-400 shrink-0" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            )}
            <span className="truncate">{statusBanner.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-[11px] text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
          >
            {isEn ? 'Dismiss' : 'Đóng'}
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-start">
        {/* LEFT: Signature / Stamp / QR Creator + Saved Library */}
        <div className="lg:col-span-5 space-y-4">
          <BentoCard
            title={isEn ? '1. Create Signature, Stamp, or QR' : '1. Tạo Chữ ký, Con dấu hoặc Mã QR'}
            subtitle={
              isEn
                ? 'All overlays are rendered locally at high DPI with full Vietnamese accents.'
                : 'Tự vẽ chữ ký, tách nền ảnh chữ ký, tạo dấu văn bản tiếng Việt hoặc mã QR tra cứu.'
            }
            bodyClassName="space-y-3.5"
          >
            {/* Mode tabs */}
            <div className="grid grid-cols-3 gap-0.5 rounded-md bg-slate-200/70 dark:bg-slate-800/80 p-0.5">
              {(
                [
                  { id: 'signature', label: isEn ? 'Signature' : 'Chữ ký tay', icon: PenTool },
                  { id: 'stamp', label: isEn ? 'VN Stamp' : 'Con dấu VN', icon: Stamp },
                  { id: 'qr', label: 'Mã QR', icon: QrCode },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setMode(item.id)}
                    className={`inline-flex items-center justify-center gap-1.5 rounded px-2 py-1.5 text-xs font-normal transition-colors whitespace-nowrap ${
                      mode === item.id
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            {/* MODE A: Handwritten Signature + Image Upload */}
            {mode === 'signature' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {(
                      [
                        { hex: '#1d4ed8', label: 'Xanh bút bi' },
                        { hex: '#0f172a', label: 'Đen' },
                        { hex: '#dc2626', label: 'Đỏ' },
                      ] as const
                    ).map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        onClick={() => setPenColor(c.hex)}
                        title={c.label}
                        className={`h-6 px-2 rounded-md border text-[11px] font-normal transition-colors ${
                          penColor === c.hex
                            ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40 text-slate-900 dark:text-slate-100'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-slate-500">{isEn ? 'Stroke' : 'Nét'}:</span>
                    <input
                      type="range"
                      min={1}
                      max={7}
                      value={penWidth}
                      onChange={(e) => setPenWidth(Number(e.target.value))}
                      className="w-16 accent-blue-600"
                    />
                    <CompactButton
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleClearSignatureCanvas}
                    >
                      <Eraser className="h-3 w-3" />
                      <span>{isEn ? 'Clear' : 'Xóa'}</span>
                    </CompactButton>
                  </div>
                </div>

                <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-white overflow-hidden">
                  <canvas
                    ref={sigCanvasRef}
                    width={560}
                    height={200}
                    onPointerDown={handleSigPointerDown}
                    onPointerMove={handleSigPointerMove}
                    onPointerUp={handleSigPointerUp}
                    onPointerLeave={handleSigPointerUp}
                    className="w-full h-36 touch-none cursor-crosshair block"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={removeWhiteBg}
                      onChange={(e) => setRemoveWhiteBg(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                    />
                    <span>{isEn ? 'Auto remove white bg' : 'Tự tách nền trắng ảnh chữ ký'}</span>
                  </label>
                  <input
                    ref={sigUploadRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUploadSignatureImage(f);
                      e.target.value = '';
                    }}
                  />
                  <CompactButton
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => sigUploadRef.current?.click()}
                  >
                    <Upload className="h-3 w-3" />
                    <span>{isEn ? 'Upload signature image' : 'Tải ảnh chữ ký'}</span>
                  </CompactButton>
                </div>
              </div>
            )}

            {/* MODE B: Vietnamese Office Stamp Builder */}
            {mode === 'stamp' && (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {(['ĐÃ DUYỆT', 'BẢN SAO Y BẢN CHÍNH', 'KHẨN', 'ĐÃ THANH TOÁN', 'ĐÃ NHẬN'] as const).map(
                    (preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          const next = { ...stampConfig, title: preset };
                          setStampConfig(next);
                          handleGenerateStamp(next);
                        }}
                        className="btn-glass h-6 px-2 text-[10px]"
                      >
                        {preset}
                      </button>
                    )
                  )}
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <TextInput
                    label={isEn ? 'Stamp Text' : 'Nội dung con dấu'}
                    value={stampConfig.title}
                    onChange={(e) => setStampConfig((p) => ({ ...p, title: e.target.value }))}
                    maxLength={40}
                    showCount={false}
                  />
                  <TextInput
                    label={isEn ? 'Organization / Subtitle' : 'Tên đơn vị / Dòng phụ'}
                    value={stampConfig.subtitle || ''}
                    onChange={(e) => setStampConfig((p) => ({ ...p, subtitle: e.target.value }))}
                    maxLength={40}
                    showCount={false}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      {isEn ? 'Shape' : 'Kiểu khung dấu'}
                    </label>
                    <AppSelect
                      value={stampConfig.shape}
                      onValueChange={(v) =>
                        setStampConfig((p) => ({ ...p, shape: v as 'rect' | 'round' }))
                      }
                    >
                      <option value="rect">{isEn ? 'Rectangular stamp' : 'Dấu chữ nhật'}</option>
                      <option value="round">{isEn ? 'Circular stamp' : 'Dấu tròn nội bộ'}</option>
                    </AppSelect>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      {isEn ? 'Ink Color' : 'Màu mực dấu'}
                    </label>
                    <AppSelect
                      value={stampConfig.color}
                      onValueChange={(v) =>
                        setStampConfig((p) => ({
                          ...p,
                          color: v as OfficeStampConfig['color'],
                        }))
                      }
                    >
                      <option value="#dc2626">{isEn ? 'Official Red' : 'Đỏ son'}</option>
                      <option value="#1d4ed8">{isEn ? 'Blue' : 'Xanh dương'}</option>
                      <option value="#047857">{isEn ? 'Green' : 'Xanh lá'}</option>
                      <option value="#0f172a">{isEn ? 'Black' : 'Đen'}</option>
                    </AppSelect>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={stampConfig.showDate}
                      onChange={(e) =>
                        setStampConfig((p) => ({ ...p, showDate: e.target.checked }))
                      }
                      className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                    />
                    <span>{isEn ? 'Include current date' : 'Kèm ngày tháng đóng dấu'}</span>
                  </label>
                  <CompactButton
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => handleGenerateStamp()}
                  >
                    <Stamp className="h-3 w-3" />
                    <span>{isEn ? 'Render Stamp' : 'Tạo con dấu'}</span>
                  </CompactButton>
                </div>
              </div>
            )}

            {/* MODE C: QR Code Builder */}
            {mode === 'qr' && (
              <div className="space-y-3">
                <TextInput
                  label={isEn ? 'QR Content (URL, Doc Code, Verification Info)' : 'Nội dung mã QR (Link hồ sơ, Số ký hiệu...)'}
                  value={qrPayload}
                  onChange={(e) => setQrPayload(e.target.value)}
                  maxLength={500}
                  showCount={false}
                />
                <TextInput
                  label={isEn ? 'Caption under QR (optional)' : 'Chú thích dưới mã QR (tùy chọn)'}
                  value={qrCaption}
                  onChange={(e) => setQrCaption(e.target.value)}
                  maxLength={40}
                  showCount={false}
                />
                <div className="flex justify-end">
                  <CompactButton
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={handleGenerateQr}
                  >
                    <QrCode className="h-3 w-3" />
                    <span>{isEn ? 'Generate QR Stamp' : 'Tạo mã QR'}</span>
                  </CompactButton>
                </div>
              </div>
            )}

            {/* Active Overlay Preview + Save to Library */}
            {activeOverlay && (
              <div className="space-y-2.5 border-t border-slate-200/70 dark:border-white/[0.06] pt-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-slate-700 dark:text-slate-200">
                    {isEn ? 'Active overlay ready to place:' : 'Mẫu đang chọn để đóng lên PDF:'}
                  </span>
                  <span className="font-mono-tabular text-[10px] text-slate-500">
                    {activeOverlay.width}×{activeOverlay.height}px
                  </span>
                </div>
                <div className="flex items-center justify-center rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-slate-50 dark:bg-slate-900/60 p-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={activeOverlay.dataUrl}
                    alt={activeOverlay.label}
                    className="max-h-24 object-contain"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <TextInput
                    containerClassName="flex-1"
                    value={saveAssetName}
                    onChange={(e) => setSaveAssetName(e.target.value)}
                    placeholder={isEn ? 'Name to save for reuse...' : 'Đặt tên để lưu dùng lại...'}
                    maxLength={60}
                    showCount={false}
                  />
                  <CompactButton
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={handleSaveCurrentAsset}
                  >
                    <BookmarkPlus className="h-3 w-3" />
                    <span>{isEn ? 'Save' : 'Lưu mẫu'}</span>
                  </CompactButton>
                </div>
              </div>
            )}
          </BentoCard>

          {/* Saved Signatures / Stamps Shelf */}
          {savedAssets.length > 0 && (
            <BentoCard
              title={isEn ? 'Saved Signatures & Stamps' : 'Bộ Chữ ký & Con dấu đã lưu'}
              subtitle={isEn ? `${savedAssets.length} items stored offline` : `${savedAssets.length} mẫu lưu cục bộ trên máy`}
              bodyClassName="space-y-2"
            >
              <div className="grid grid-cols-2 gap-2 max-h-52 overflow-y-auto pr-0.5">
                {savedAssets.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-white/60 dark:bg-slate-900/50 p-2 flex flex-col gap-1.5"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setActiveOverlay({
                          dataUrl: item.dataUrl,
                          width: item.width,
                          height: item.height,
                          label: item.name,
                        })
                      }
                      className="flex h-12 items-center justify-center rounded bg-slate-50 dark:bg-slate-950/60 p-1 hover:ring-1 hover:ring-blue-500 transition-all"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.dataUrl}
                        alt={item.name}
                        className="max-h-10 max-w-full object-contain"
                      />
                    </button>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] text-slate-700 dark:text-slate-200 truncate">
                        {item.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteSavedAsset(item.id)}
                        className="text-slate-400 hover:text-red-600 p-0.5 shrink-0"
                        title={isEn ? 'Delete' : 'Xóa'}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </BentoCard>
          )}
        </div>

        {/* RIGHT: PDF Upload + Interactive Page Placement + Export */}
        <div className="lg:col-span-7 space-y-4">
          <BentoCard
            title={isEn ? '2. Place on PDF & Export' : '2. Chọn vị trí trên PDF & Xuất tệp'}
            subtitle={
              pdfFile
                ? `${pdfFile.name} · ${totalPages} ${isEn ? 'pages' : 'trang'} · ${isEn ? 'Click anywhere on the page to move the stamp' : 'Bấm trực tiếp lên trang để đặt vị trí'}`
                : isEn
                ? 'Upload a PDF file to preview pages and position your signature, stamp, or QR code.'
                : 'Tải lên tệp PDF để xem trước từng trang và bấm chọn vị trí ký/đóng dấu chính xác.'
            }
            actions={
              <>
                <input
                  ref={pdfInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      setPdfFile(f);
                      setCurrentPage(1);
                    }
                    e.target.value = '';
                  }}
                />
                <CompactButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => pdfInputRef.current?.click()}
                >
                  <Upload className="h-3 w-3" />
                  <span>{pdfFile ? (isEn ? 'Change PDF' : 'Đổi tệp PDF') : isEn ? 'Select PDF' : 'Chọn tệp PDF'}</span>
                </CompactButton>
              </>
            }
            bodyClassName="space-y-3.5"
          >
            {/* Interactive Preview Area */}
            {!pdfFile ? (
              <button
                type="button"
                onClick={() => pdfInputRef.current?.click()}
                className="w-full rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/40 hover:border-blue-500/70 py-14 px-4 text-center transition-colors"
              >
                <Upload className="h-6 w-6 mx-auto text-slate-400" />
                <p className="mt-2 text-xs font-medium text-slate-800 dark:text-slate-100">
                  {isEn ? 'Click to upload a PDF document' : 'Bấm để chọn tệp PDF cần ký tên, đóng dấu hoặc chèn QR'}
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  {isEn ? 'Processed 100% locally in your browser — works offline.' : 'Xử lý hoàn toàn cục bộ trên máy bạn — hoạt động mượt mà khi offline.'}
                </p>
              </button>
            ) : (
              <div className="space-y-3">
                {/* Page Navigation + Quick Positions */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={currentPage <= 1}
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      className="btn-glass h-7 px-2 disabled:opacity-40"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                    <span className="font-mono-tabular text-xs text-slate-700 dark:text-slate-200 px-1.5">
                      {isEn ? 'Page' : 'Trang'} {currentPage} / {totalPages || 1}
                    </span>
                    <button
                      type="button"
                      disabled={currentPage >= totalPages}
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                      className="btn-glass h-7 px-2 disabled:opacity-40"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1">
                    {QUICK_POSITIONS.map((pos) => (
                      <button
                        key={pos.id}
                        type="button"
                        onClick={() => {
                          setXRatio(pos.x);
                          setYRatio(pos.y);
                        }}
                        className="btn-glass h-6 px-2 text-[10px]"
                      >
                        {isEn ? pos.labelEn : pos.labelVi}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Clickable PDF Page Canvas with Live Positioned Overlay */}
                <div className="flex justify-center rounded-lg border border-slate-200/80 dark:border-white/[0.08] bg-slate-100/80 dark:bg-slate-950/70 p-3 overflow-hidden">
                  <div
                    onClick={handlePreviewClick}
                    style={{ aspectRatio: `${1 / Math.max(0.5, pageAspect)}` }}
                    className="relative w-full max-w-[440px] bg-white shadow-sm border border-slate-300/80 cursor-crosshair select-none overflow-hidden"
                  >
                    {renderingPage ? (
                      <div className="absolute inset-0 flex items-center justify-center bg-white/80">
                        <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
                      </div>
                    ) : pagePreviewUrl ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={pagePreviewUrl}
                        alt={`Trang ${currentPage}`}
                        className="h-full w-full object-contain pointer-events-none"
                      />
                    ) : null}

                    {activeOverlay && (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={activeOverlay.dataUrl}
                        alt={activeOverlay.label}
                        style={{
                          left: `${xRatio * 100}%`,
                          top: `${yRatio * 100}%`,
                          width: `${widthRatio * 100}%`,
                          opacity,
                          transform: `translate(-50%, -50%) rotate(${-rotationDeg}deg)`,
                        }}
                        className="absolute pointer-events-none ring-1 ring-blue-500/70 ring-dashed rounded-xs"
                      />
                    )}
                  </div>
                </div>

                {/* Fine-tune Sliders & Page Scope */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 border-t border-slate-200/70 dark:border-white/[0.06] pt-3">
                  <label className="space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                    <div className="flex justify-between font-mono-tabular">
                      <span>{isEn ? 'Width' : 'Kích thước'}</span>
                      <span>{Math.round(widthRatio * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={8}
                      max={50}
                      value={Math.round(widthRatio * 100)}
                      onChange={(e) => setWidthRatio(Number(e.target.value) / 100)}
                      className="w-full accent-blue-600"
                    />
                  </label>
                  <label className="space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                    <div className="flex justify-between font-mono-tabular">
                      <span>{isEn ? 'Opacity' : 'Độ rõ (Opacity)'}</span>
                      <span>{Math.round(opacity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={20}
                      max={100}
                      value={Math.round(opacity * 100)}
                      onChange={(e) => setOpacity(Number(e.target.value) / 100)}
                      className="w-full accent-blue-600"
                    />
                  </label>
                  <label className="space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                    <div className="flex justify-between font-mono-tabular">
                      <span>{isEn ? 'Rotation' : 'Góc xoay'}</span>
                      <span>{rotationDeg}°</span>
                    </div>
                    <input
                      type="range"
                      min={-45}
                      max={45}
                      value={rotationDeg}
                      onChange={(e) => setRotationDeg(Number(e.target.value))}
                      className="w-full accent-blue-600"
                    />
                  </label>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-end gap-2.5 pt-2 border-t border-slate-200/70 dark:border-white/[0.06]">
                  <div className="flex-1 space-y-1">
                    <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      {isEn ? 'Apply to pages' : 'Áp dụng cho trang'}
                    </label>
                    <AppSelect
                      value={scope}
                      onValueChange={(v) => setScope(v as PdfPageScope)}
                    >
                      <option value="last">{isEn ? 'Last page (default for signatures)' : 'Trang cuối (mặc định khi ký)'}</option>
                      <option value="current">
                        {isEn ? `Current page (${currentPage})` : `Chỉ trang đang xem (Trang ${currentPage})`}
                      </option>
                      <option value="first">{isEn ? 'First page' : 'Chỉ trang đầu (Trang 1)'}</option>
                      <option value="all">{isEn ? 'All pages (header/stamp/QR)' : 'Tất cả các trang'}</option>
                      <option value="custom">{isEn ? 'Custom page range' : 'Khoảng trang tùy chọn (VD: 1,3-5)'}</option>
                    </AppSelect>
                  </div>

                  {scope === 'custom' && (
                    <TextInput
                      containerClassName="sm:w-36"
                      label={isEn ? 'Pages' : 'Khoảng trang'}
                      value={customRange}
                      onChange={(e) => setCustomRange(e.target.value)}
                      placeholder="1,3-5"
                      maxLength={40}
                      showCount={false}
                    />
                  )}

                  <CompactButton
                    type="button"
                    variant="primary"
                    size="md"
                    disabled={!activeOverlay || exporting}
                    onClick={handleApplyAndExportPdf}
                  >
                    {exporting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    <span>{isEn ? 'Sign / Stamp & Export PDF' : 'Đóng dấu & Xuất PDF'}</span>
                  </CompactButton>
                </div>
              </div>
            )}
          </BentoCard>
        </div>
      </div>
    </div>
  );
}
