'use client';

import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileKey2,
  KeyRound,
  Loader2,
  Printer,
  RefreshCw,
  ShieldCheck,
  Type,
  Upload,
  Usb,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { PDFDocument } from 'pdf-lib';
import {
  inspectPdfSignatures,
  isStrictLocalhostBridgeUrl,
  parsePkcs12Certificate,
  probeLocalUsbTokenBridge,
  probeWebUsbTokenHardware,
  renderDigitalSignatureBoxPng,
  requestUsbTokenPermission,
  signPdfViaLocalUsbTokenBridge,
  signPdfWithPkcs12,
  type DetectedPdfSignature,
  type DigitalCertInfo,
  type UsbTokenBridgeStatus,
  type WebUsbDeviceSummary,
} from '@/lib/pdf/digital-signature-engine';
import { saveJob, saveLibraryFile } from '@/lib/cache/offline-db';
import { TextInput } from '@/components/ui/FormControls';
import { AppSelect } from '@/components/ui/select';
import { useI18n } from '@/lib/i18n/I18nProvider';

interface PdfDirectSignViewerProps {
  file: File;
  fullscreen?: boolean;
  onFileUpdated: (nextFile: File) => void;
  onDataChanged: () => Promise<void>;
}

type SignPanelTab = 'usb-token' | 'pkcs12' | 'annotate';

const BRIDGE_PRESETS = [
  { value: 'wss://127.0.0.1:8987', label: 'VGCA SignService (WSS — 127.0.0.1:8987)' },
  { value: 'ws://127.0.0.1:8987', label: 'VGCA SignService (WS — 127.0.0.1:8987)' },
  { value: 'http://127.0.0.1:18585', label: 'Local PKCS#11 REST Bridge (127.0.0.1:18585)' },
];

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 2500);
}

/**
 * Renders Vietnamese text onto a crisp transparent/opaque PNG canvas so pdf-lib embeds
 * full Unicode Vietnamese diacritics cleanly without WinAnsi font encoding errors.
 */
async function renderTextAnnotationPng(params: {
  text: string;
  fontSizePx: number;
  textColor: string;
  coverBackground: boolean;
}): Promise<{ pngBytes: Uint8Array; width: number; height: number }> {
  const lines = params.text.split(/\r?\n/);
  const scale = 3;
  const fontPx = params.fontSizePx * scale;
  const lineH = Math.round(fontPx * 1.35);
  const padX = 10 * scale;
  const padY = 6 * scale;

  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  if (!mctx) throw new Error('Canvas không khả dụng.');
  mctx.font = `500 ${fontPx}px "Be Vietnam Pro", Arial, sans-serif`;
  let maxW = 120 * scale;
  for (const line of lines) {
    maxW = Math.max(maxW, Math.ceil(mctx.measureText(line || ' ').width));
  }

  const width = maxW + padX * 2;
  const height = lines.length * lineH + padY * 2;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas không khả dụng.');

  if (params.coverBackground) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.fillStyle = params.textColor;
  ctx.font = `500 ${fontPx}px "Be Vietnam Pro", Arial, sans-serif`;
  ctx.textBaseline = 'top';
  lines.forEach((line, i) => {
    ctx.fillText(line, padX, padY + i * lineH);
  });

  const dataUrl = canvas.toDataURL('image/png');
  const b64 = dataUrl.split(',')[1] || '';
  const bin = atob(b64);
  const pngBytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) pngBytes[i] = bin.charCodeAt(i);
  return { pngBytes, width: width / scale, height: height / scale };
}

const PDF_CSS_UNITS = 96 / 72;

export function PdfDirectSignViewer({
  file,
  fullscreen = false,
  onFileUpdated,
  onDataChanged,
}: PdfDirectSignViewerProps) {
  const { locale } = useI18n();
  const isEn = locale === 'en';

  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [totalPages, setTotalPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [zoomInput, setZoomInput] = useState('100');
  const [rendering, setRendering] = useState(false);
  const [hasRenderedOnce, setHasRenderedOnce] = useState(false);
  const [pageSizePt, setPageSizePt] = useState<{ w: number; h: number }>({ w: 595.28, h: 841.89 });
  const [pageCssSize, setPageCssSize] = useState<{ w: number; h: number }>({
    w: Math.floor(595.28 * PDF_CSS_UNITS),
    h: Math.floor(841.89 * PDF_CSS_UNITS),
  });
  const [detectedSigs, setDetectedSigs] = useState<DetectedPdfSignature[]>([]);

  // Right panel tab & status
  const [activeTab, setActiveTab] = useState<SignPanelTab>('usb-token');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Interactive placement on PDF page
  const [xRatio, setXRatio] = useState(0.72);
  const [yRatio, setYRatio] = useState(0.82);
  const [widthRatio, setWidthRatio] = useState(0.32);
  const [visibleBox, setVisibleBox] = useState(true);
  const [signReason, setSignReason] = useState('Phê duyệt và ký số tài liệu');
  const [signLocation, setSignLocation] = useState('Hà Nội, Việt Nam');
  const [sigPreviewUrl, setSigPreviewUrl] = useState<string>('');

  // USB Token Bridge state
  const [bridgeEndpoint, setBridgeEndpoint] = useState('wss://127.0.0.1:8987');
  const [bridgeStatus, setBridgeStatus] = useState<UsbTokenBridgeStatus | null>(null);
  const [selectedBridgeCert, setSelectedBridgeCert] = useState('');
  const [usbDevices, setUsbDevices] = useState<WebUsbDeviceSummary[]>([]);
  const [webUsbSupported, setWebUsbSupported] = useState(false);

  // PKCS#12 (.p12 / .pfx) state
  const [p12File, setP12File] = useState<File | null>(null);
  const [p12Buffer, setP12Buffer] = useState<ArrayBuffer | null>(null);
  const [p12Password, setP12Password] = useState('');
  const [unlockedCert, setUnlockedCert] = useState<DigitalCertInfo | null>(null);

  // Direct PDF Text Annotation state
  const [annotText, setAnnotText] = useState('Đã kiểm tra và xác nhận');
  const [annotColor, setAnnotColor] = useState('#1d4ed8');
  const [annotFontSize, setAnnotFontSize] = useState(13);
  const [annotCoverBg, setAnnotCoverBg] = useState(false);

  const pdfStageRef = useRef<HTMLDivElement | null>(null);
  const pdfCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pageBoxRef = useRef<HTMLDivElement | null>(null);
  const dragModeRef = useRef<'move' | 'resize' | null>(null);
  const dragOriginRef = useRef<{
    clientX: number;
    clientY: number;
    startX: number;
    startY: number;
    startW: number;
  }>({ clientX: 0, clientY: 0, startX: 0.72, startY: 0.82, startW: 0.32 });
  const suppressNextClickRef = useRef(false);
  const [draggingKind, setDraggingKind] = useState<'move' | 'resize' | null>(null);

  const applyZoom = (nextZoom: number) => {
    const clamped = Math.max(0.4, Math.min(2.5, Number(nextZoom.toFixed(2))));
    setZoom(clamped);
    setZoomInput(String(Math.round(clamped * 100)));
  };

  const handleFitPdfWidth = () => {
    const stageW = pdfStageRef.current?.clientWidth ?? 0;
    if (stageW <= 80 || pageSizePt.w <= 0) return;
    const availW = stageW - 48;
    const nextZoom = availW / (pageSizePt.w * PDF_CSS_UNITS);
    applyZoom(nextZoom);
  };

  // Load PDF binary + inspect existing signatures when `file` changes
  useEffect(() => {
    let cancelled = false;
    file
      .arrayBuffer()
      .then((buf) => {
        if (cancelled) return;
        const u8 = new Uint8Array(buf);
        setErrorMsg(null);
        setHasRenderedOnce(false);
        setPdfBytes(u8);
        setDetectedSigs(inspectPdfSignatures(u8));
      })
      .catch(() => {
        if (!cancelled) setErrorMsg('Không thể đọc dữ liệu tệp PDF.');
      });
    return () => {
      cancelled = true;
    };
  }, [file]);

  // Check already-permitted WebUSB devices on mount
  useEffect(() => {
    probeWebUsbTokenHardware()
      .then((res) => {
        setWebUsbSupported(res.supported);
        setUsbDevices(res.devices);
      })
      .catch(() => undefined);
  }, []);

  // Render active page directly onto HiDPI canvas using PDF.js at true 96/72 DPI scale (zero distortion)
  useEffect(() => {
    if (!pdfBytes) return;
    let cancelled = false;
    let activeRenderTask: { cancel: () => void; promise: Promise<void> } | null = null;
    let activeLoadingTask: { destroy: () => Promise<void> } | null = null;

    const runRender = async () => {
      setRendering(true);
      try {
        const pdfjs = await import('pdfjs-dist');
        pdfjs.GlobalWorkerOptions.workerSrc = '/api/pdf-worker';
        const loadingTask = pdfjs.getDocument({ data: pdfBytes.slice() });
        activeLoadingTask = loadingTask;
        const pdf = await loadingTask.promise;
        if (cancelled) {
          await loadingTask.destroy();
          return;
        }
        setTotalPages(pdf.numPages);
        const safePage = Math.max(1, Math.min(pdf.numPages, currentPage));
        if (safePage !== currentPage) setCurrentPage(safePage);

        const page = await pdf.getPage(safePage);
        const baseViewport = page.getViewport({ scale: 1 });
        const displayScale = zoom * PDF_CSS_UNITS;
        const viewport = page.getViewport({ scale: displayScale });
        const cssW = Math.floor(viewport.width);
        const cssH = Math.floor(viewport.height);

        if (!cancelled) {
          setPageSizePt({ w: baseViewport.width, h: baseViewport.height });
          setPageCssSize({ w: cssW, h: cssH });
        }

        const canvas = pdfCanvasRef.current;
        if (canvas && !cancelled) {
          const outputScale = Math.min(window.devicePixelRatio || 1, 2.5);
          canvas.width = Math.floor(viewport.width * outputScale);
          canvas.height = Math.floor(viewport.height * outputScale);
          canvas.style.width = `${cssW}px`;
          canvas.style.height = `${cssH}px`;

          const ctx = canvas.getContext('2d', { alpha: false });
          if (ctx) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            const transform =
              outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : undefined;
            const renderTask = page.render({
              canvasContext: ctx,
              viewport,
              transform,
              canvas,
            });
            activeRenderTask = renderTask;
            await renderTask.promise;
            if (!cancelled) {
              setHasRenderedOnce(true);
            }
          }
        }
        await loadingTask.destroy();
      } catch (err) {
        const isCancelledErr =
          err instanceof Error &&
          (err.name === 'RenderingCancelledException' ||
            err.message.toLowerCase().includes('cancel'));
        if (!cancelled && !isCancelledErr) {
          setErrorMsg(
            err instanceof Error ? err.message : 'Không thể hiển thị trang PDF bằng PDF.js.'
          );
        }
      } finally {
        if (!cancelled) setRendering(false);
      }
    };

    void runRender();
    return () => {
      cancelled = true;
      try {
        activeRenderTask?.cancel();
      } catch {
        // ignore cancel error
      }
      if (activeLoadingTask) {
        void activeLoadingTask.destroy().catch(() => undefined);
      }
    };
  }, [pdfBytes, currentPage, zoom]);

  // Keep live signature box visual preview updated
  useEffect(() => {
    if (!visibleBox || activeTab === 'annotate') return;
    let active = true;
    const signerName =
      unlockedCert?.subjectCn ||
      bridgeStatus?.certificates.find((c) => c.serialNumber === selectedBridgeCert)?.subjectCn ||
      'NGUYỄN VĂN A (USB TOKEN)';
    const issuer =
      unlockedCert?.issuerCn ||
      bridgeStatus?.certificates.find((c) => c.serialNumber === selectedBridgeCert)?.issuerCn ||
      'VNPT-CA / Viettel-CA / VGCA';
    renderDigitalSignatureBoxPng({
      signerName,
      organization: unlockedCert?.subjectOrg || 'Đơn vị ký số',
      issuer,
      serialNumber: unlockedCert?.serialNumber || selectedBridgeCert,
      reason: signReason,
      location: signLocation,
    })
      .then((res) => {
        if (active) setSigPreviewUrl(res.dataUrl);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [
    visibleBox,
    activeTab,
    unlockedCert,
    bridgeStatus,
    selectedBridgeCert,
    signReason,
    signLocation,
  ]);

  const handlePageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    const rect = pageBoxRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    const nx = Math.max(0.06, Math.min(0.94, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0.05, Math.min(0.95, (e.clientY - rect.top) / rect.height));
    setXRatio(Number(nx.toFixed(3)));
    setYRatio(Number(ny.toFixed(3)));
  };

  const startOverlayDrag = (
    mode: 'move' | 'resize',
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    e.stopPropagation();
    e.preventDefault();
    dragModeRef.current = mode;
    setDraggingKind(mode);
    dragOriginRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      startX: xRatio,
      startY: yRatio,
      startW: widthRatio,
    };
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
  };

  const handleOverlayPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const mode = dragModeRef.current;
    if (!mode) return;
    const rect = pageBoxRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    const dx = e.clientX - dragOriginRef.current.clientX;
    const dy = e.clientY - dragOriginRef.current.clientY;
    if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
      suppressNextClickRef.current = true;
    }
    if (mode === 'move') {
      const nextX = Math.max(
        0.05,
        Math.min(0.95, dragOriginRef.current.startX + dx / rect.width)
      );
      const nextY = Math.max(
        0.04,
        Math.min(0.96, dragOriginRef.current.startY + dy / rect.height)
      );
      setXRatio(Number(nextX.toFixed(3)));
      setYRatio(Number(nextY.toFixed(3)));
    } else {
      const nextW = Math.max(
        0.14,
        Math.min(0.65, dragOriginRef.current.startW + (dx * 2) / rect.width)
      );
      setWidthRatio(Number(nextW.toFixed(3)));
    }
  };

  const handleOverlayPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragModeRef.current) return;
    dragModeRef.current = null;
    setDraggingKind(null);
    try {
      (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handlePrintPdf = () => {
    if (!pdfBytes) return;
    const blob = new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '1px';
    iframe.style.height = '1px';
    iframe.style.border = '0';
    iframe.style.opacity = '0';
    iframe.src = url;
    document.body.appendChild(iframe);
    iframe.onload = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        window.setTimeout(() => {
          iframe.remove();
          URL.revokeObjectURL(url);
        }, 60_000);
      }
    };
  };

  const handleProbeBridge = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    if (!isStrictLocalhostBridgeUrl(bridgeEndpoint)) {
      setErrorMsg('Địa chỉ cổng ký số bắt buộc phải là localhost hoặc 127.0.0.1.');
      return;
    }
    setBusy(true);
    try {
      const status = await probeLocalUsbTokenBridge(bridgeEndpoint);
      setBridgeStatus(status);
      if (status.certificates.length > 0 && !selectedBridgeCert) {
        setSelectedBridgeCert(status.certificates[0].serialNumber);
      }
      if (status.connected) {
        setStatusMsg(status.message);
      } else {
        setErrorMsg(status.message);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDetectWebUsb = async () => {
    setErrorMsg(null);
    try {
      const dev = await requestUsbTokenPermission();
      if (dev) {
        setUsbDevices((prev) => {
          const exists = prev.some(
            (d) => d.vendorId === dev.vendorId && d.productId === dev.productId
          );
          return exists ? prev : [dev, ...prev];
        });
        setStatusMsg(
          `Đã nhận diện thiết bị USB: ${dev.productName} (${dev.vendorId}:${dev.productId}). Hãy đảm bảo VGCA SignService hoặc Local PKCS#11 Bridge đang chạy để ký số.`
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể quét USB Token.');
    }
  };

  const handleSignWithUsbBridge = async () => {
    if (!pdfBytes) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const signed = await signPdfViaLocalUsbTokenBridge(
        bridgeEndpoint,
        pdfBytes,
        {
          enabled: visibleBox,
          pageNumber: currentPage,
          xRatio,
          yRatio,
          widthRatio,
          reason: signReason,
          location: signLocation,
        },
        selectedBridgeCert,
        file.name
      );
      const nextFile = new File([signed.blob], signed.filename, { type: 'application/pdf' });
      onFileUpdated(nextFile);
      const saved = await saveLibraryFile({
        root: 'output',
        folder: 'Signed PDF',
        name: signed.filename,
        mime: 'application/pdf',
        size: signed.blob.size,
        format: 'pdf',
        blob: signed.blob,
      });
      await saveJob({
        id: `job-usbsign-${Date.now()}`,
        opId: 'pdf.sign.usb_token',
        label: `Ký số USB Token: ${file.name}`,
        runtime: 'browser',
        status: 'completed',
        progress: 100,
        inputSummary: file.name,
        outputSummary: signed.filename,
        artifactFileId: saved.id,
        createdAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
      });
      await onDataChanged();
      setStatusMsg(`Đã ký số USB Token thành công và lưu "${signed.filename}" vào Thư viện.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ký số USB Token thất bại.');
    } finally {
      setBusy(false);
    }
  };

  const handleUnlockP12 = async () => {
    if (!p12Buffer) {
      setErrorMsg('Hãy chọn tệp chứng thư số .p12 hoặc .pfx trước.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const parsed = await parsePkcs12Certificate(p12Buffer, p12Password);
      setUnlockedCert(parsed.certInfo);
      setStatusMsg(`Đã mở khóa chứng thư số của "${parsed.certInfo.subjectCn}".`);
    } catch (err) {
      setUnlockedCert(null);
      setErrorMsg(err instanceof Error ? err.message : 'Không thể mở khóa chứng thư .p12/.pfx.');
    } finally {
      setBusy(false);
    }
  };

  const handleSignWithP12 = async () => {
    if (!pdfBytes || !p12Buffer || !unlockedCert) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const signed = await signPdfWithPkcs12(
        pdfBytes,
        p12Buffer,
        p12Password,
        {
          enabled: visibleBox,
          pageNumber: currentPage,
          xRatio,
          yRatio,
          widthRatio,
          reason: signReason,
          location: signLocation,
        },
        file.name
      );
      const nextFile = new File([signed.blob], signed.filename, { type: 'application/pdf' });
      onFileUpdated(nextFile);
      const saved = await saveLibraryFile({
        root: 'output',
        folder: 'Signed PDF',
        name: signed.filename,
        mime: 'application/pdf',
        size: signed.blob.size,
        format: 'pdf',
        blob: signed.blob,
      });
      await saveJob({
        id: `job-p12sign-${Date.now()}`,
        opId: 'pdf.sign.pkcs12',
        label: `Ký số PKCS#12 (${signed.certInfo.subjectCn})`,
        runtime: 'browser',
        status: 'completed',
        progress: 100,
        inputSummary: file.name,
        outputSummary: signed.filename,
        artifactFileId: saved.id,
        createdAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
      });
      await onDataChanged();
      setStatusMsg(
        `Đã ký số PAdES/PKCS#7 thành công bởi "${signed.certInfo.subjectCn}" và lưu vào Thư viện.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ký số PDF thất bại.');
    } finally {
      setBusy(false);
    }
  };

  const handleEmbedTextAnnotation = async () => {
    if (!pdfBytes || !annotText.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
      const pages = pdfDoc.getPages();
      const targetPage = pages[Math.max(0, Math.min(pages.length - 1, currentPage - 1))];
      const { width: pageW, height: pageH } = targetPage.getSize();
      const rendered = await renderTextAnnotationPng({
        text: annotText,
        fontSizePx: annotFontSize,
        textColor: annotColor,
        coverBackground: annotCoverBg,
      });
      const png = await pdfDoc.embedPng(rendered.pngBytes);
      const drawW = Math.min(pageW * 0.8, rendered.width * 0.75);
      const drawH = (drawW * rendered.height) / rendered.width;
      const cx = xRatio * pageW;
      const cy = (1 - yRatio) * pageH;
      targetPage.drawImage(png, {
        x: Math.max(8, Math.min(pageW - drawW - 8, cx - drawW / 2)),
        y: Math.max(8, Math.min(pageH - drawH - 8, cy - drawH / 2)),
        width: drawW,
        height: drawH,
      });
      const outBytes = await pdfDoc.save();
      const outBlob = new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' });
      const outName = file.name.replace(/\.pdf$/i, '') + '-edited.pdf';
      onFileUpdated(new File([outBlob], outName, { type: 'application/pdf' }));
      await saveLibraryFile({
        root: 'output',
        folder: 'Edited PDF',
        name: outName,
        mime: 'application/pdf',
        size: outBlob.size,
        format: 'pdf',
        blob: outBlob,
      });
      await onDataChanged();
      setStatusMsg(`Đã chèn nội dung trực tiếp lên trang ${currentPage} và cập nhật PDF.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể chèn nội dung vào PDF.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-start">
      {/* Left: Interactive PDF Canvas Viewer */}
      <div className="lg:col-span-8 glass-surface rounded-xl overflow-hidden">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-white/[0.08] px-3 py-2 bg-slate-50/80 dark:bg-slate-900/60">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="btn-glass h-7 w-7 p-0 disabled:opacity-40"
              aria-label="Trang trước"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="font-mono-tabular text-xs text-slate-700 dark:text-slate-300 px-1.5">
              {currentPage} / {totalPages || 1}
            </span>
            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="btn-glass h-7 w-7 p-0 disabled:opacity-40"
              aria-label="Trang sau"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => applyZoom(zoom - 0.1)}
              className="btn-glass h-7 w-7 p-0"
              aria-label="Thu nhỏ"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <input
              type="range"
              min={50}
              max={250}
              step={5}
              value={Math.round(zoom * 100)}
              onChange={(e) => applyZoom(Number(e.target.value) / 100)}
              aria-label="Thanh kéo thu phóng PDF"
              className="w-20 sm:w-24 accent-blue-600 cursor-pointer"
            />
            <div className="inline-flex items-center rounded-md border border-slate-200/90 dark:border-white/[0.1] bg-white/85 dark:bg-slate-950/75 px-1.5 h-7">
              <input
                type="number"
                min={40}
                max={250}
                value={zoomInput}
                onChange={(e) => {
                  setZoomInput(e.target.value);
                  const num = Number(e.target.value);
                  if (Number.isFinite(num) && num >= 40 && num <= 250) {
                    setZoom(Number((num / 100).toFixed(2)));
                  }
                }}
                onBlur={() => {
                  const num = Number(zoomInput);
                  if (!Number.isFinite(num) || num < 40 || num > 250) {
                    setZoomInput(String(Math.round(zoom * 100)));
                  } else {
                    applyZoom(num / 100);
                  }
                }}
                aria-label="Nhập phần trăm thu phóng"
                className="w-10 bg-transparent text-right font-mono-tabular text-xs text-slate-800 dark:text-slate-100 outline-none"
              />
              <span className="text-[11px] text-slate-400 ml-0.5">%</span>
            </div>
            <button
              type="button"
              onClick={() => applyZoom(zoom + 0.1)}
              className="btn-glass h-7 w-7 p-0"
              aria-label="Phóng to"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleFitPdfWidth}
              className="btn-glass h-7 px-2 text-[11px]"
              title="Thu phóng vừa chiều rộng khung xem"
            >
              Vừa khung
            </button>
            <button
              type="button"
              onClick={() => applyZoom(1)}
              className={`btn-glass h-7 px-2 text-[11px] ${
                Math.round(zoom * 100) === 100
                  ? 'border-blue-500/45 text-blue-700 dark:text-blue-300'
                  : ''
              }`}
              title="Đặt lại tỷ lệ chuẩn 100%"
            >
              100%
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button type="button" onClick={handlePrintPdf} className="btn-glass h-7 px-2.5">
              <Printer className="h-3.5 w-3.5" />
              <span>{isEn ? 'Print' : 'In PDF'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (pdfBytes)
                  triggerDownload(
                    new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' }),
                    file.name
                  );
              }}
              className="btn-glass-primary h-7 px-2.5"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{isEn ? 'Download' : 'Tải PDF'}</span>
            </button>
          </div>
        </div>

        {/* Detected Digital Signatures Banner */}
        {detectedSigs.length > 0 && (
          <div className="border-b border-emerald-500/25 bg-emerald-50/80 dark:bg-emerald-950/30 px-3.5 py-2 flex flex-wrap items-center gap-2 text-xs text-emerald-800 dark:text-emerald-200">
            <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="font-medium">
              Phát hiện {detectedSigs.length} chữ ký số nhúng trong tệp PDF:
            </span>
            {detectedSigs.map((s, idx) => (
              <span
                key={idx}
                className="inline-flex items-center gap-1 rounded bg-white/80 dark:bg-slate-900/70 px-2 py-0.5 text-[11px] border border-emerald-500/25"
              >
                {s.signerName}
                {s.reason ? ` · ${s.reason}` : ''}
                {s.hasByteRange ? ' (ByteRange PKCS#7)' : ''}
              </span>
            ))}
          </div>
        )}

        {/* Interactive Click-or-Drag PDF Stage (Block scroll prevents flexbox vertical stretch distortion) */}
        <div
          ref={pdfStageRef}
          className={`relative bg-slate-200/75 dark:bg-slate-950/75 p-4 sm:p-6 overflow-auto ${
            fullscreen ? 'h-[calc(100vh-195px)]' : 'h-[74vh]'
          }`}
        >
          <div
            ref={pageBoxRef}
            onClick={handlePageClick}
            style={{
              width: `${pageCssSize.w}px`,
              height: `${pageCssSize.h}px`,
            }}
            className="relative mx-auto bg-white shadow-lg ring-1 ring-slate-900/10 cursor-crosshair select-none"
            title="Nhấn hoặc kéo trực tiếp khung chữ ký / ghi chú để căn chỉnh vị trí trên trang PDF"
          >
            <canvas
              ref={pdfCanvasRef}
              className="block pointer-events-none"
              style={{
                width: `${pageCssSize.w}px`,
                height: `${pageCssSize.h}px`,
              }}
            />

            {rendering && !hasRenderedOnce && (
              <div className="absolute inset-0 flex items-center justify-center bg-white/85 text-xs text-slate-500 gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Đang dựng trang PDF chuẩn nét...
              </div>
            )}

            {/* Draggable & Resizable Live Signature Box Overlay */}
            {activeTab !== 'annotate' && visibleBox && sigPreviewUrl && (
              <div
                onPointerDown={(e) => startOverlayDrag('move', e)}
                onPointerMove={handleOverlayPointerMove}
                onPointerUp={handleOverlayPointerUp}
                onClick={(e) => e.stopPropagation()}
                style={{
                  left: `${xRatio * 100}%`,
                  top: `${yRatio * 100}%`,
                  width: `${widthRatio * 100}%`,
                  transform: 'translate(-50%, -50%)',
                  touchAction: 'none',
                }}
                className={`absolute ring-2 ring-emerald-500/90 ring-offset-1 rounded-sm shadow-md ${
                  draggingKind === 'move' ? 'cursor-grabbing' : 'cursor-grab'
                }`}
                title="Kéo để di chuyển khung chữ ký số · Kéo góc dưới phải để đổi kích thước"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={sigPreviewUrl}
                  alt="Khung chữ ký số"
                  className="w-full h-auto block pointer-events-none"
                />
                {/* Bottom-right corner resize handle */}
                <div
                  onPointerDown={(e) => startOverlayDrag('resize', e)}
                  onPointerMove={handleOverlayPointerMove}
                  onPointerUp={handleOverlayPointerUp}
                  onClick={(e) => e.stopPropagation()}
                  style={{ touchAction: 'none' }}
                  title="Kéo để thay đổi kích thước khung chữ ký"
                  className="absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 rounded-sm bg-emerald-600 border-2 border-white shadow cursor-nwse-resize"
                />
              </div>
            )}

            {/* Draggable Live Text Annotation Overlay */}
            {activeTab === 'annotate' && annotText.trim() && (
              <div
                onPointerDown={(e) => startOverlayDrag('move', e)}
                onPointerMove={handleOverlayPointerMove}
                onPointerUp={handleOverlayPointerUp}
                onClick={(e) => e.stopPropagation()}
                style={{
                  left: `${xRatio * 100}%`,
                  top: `${yRatio * 100}%`,
                  transform: 'translate(-50%, -50%)',
                  color: annotColor,
                  fontSize: `${Math.max(10, Math.round(annotFontSize * zoom * PDF_CSS_UNITS))}px`,
                  backgroundColor: annotCoverBg ? '#FFFFFF' : 'rgba(255,255,255,0.65)',
                  touchAction: 'none',
                }}
                className={`absolute px-2 py-1 border border-dashed border-blue-500 rounded whitespace-pre-wrap leading-snug ${
                  draggingKind === 'move' ? 'cursor-grabbing' : 'cursor-grab'
                }`}
                title="Kéo trực tiếp để di chuyển vị trí nội dung trên trang PDF"
              >
                {annotText}
              </div>
            )}
          </div>
        </div>

        {/* Bottom Interactive Coordinates & Size Quick Bar */}
        <div className="px-3.5 py-2 border-t border-slate-200/70 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
          <span>Kéo thả trực tiếp khung trên trang PDF hoặc nhập tọa độ chính xác:</span>
          <div className="flex flex-wrap items-center gap-2 font-mono-tabular">
            <label className="inline-flex items-center gap-1">
              <span>X</span>
              <input
                type="number"
                min={5}
                max={95}
                value={Math.round(xRatio * 100)}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) setXRatio(Math.max(0.05, Math.min(0.95, v / 100)));
                }}
                className="w-12 h-6 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1 text-right text-[11px] text-slate-800 dark:text-slate-100 outline-none"
              />
              <span>%</span>
            </label>
            <label className="inline-flex items-center gap-1">
              <span>Y</span>
              <input
                type="number"
                min={4}
                max={96}
                value={Math.round(yRatio * 100)}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) setYRatio(Math.max(0.04, Math.min(0.96, v / 100)));
                }}
                className="w-12 h-6 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1 text-right text-[11px] text-slate-800 dark:text-slate-100 outline-none"
              />
              <span>%</span>
            </label>
            {activeTab !== 'annotate' && visibleBox && (
              <label className="inline-flex items-center gap-1">
                <span>Rộng</span>
                <input
                  type="number"
                  min={14}
                  max={65}
                  value={Math.round(widthRatio * 100)}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v)) setWidthRatio(Math.max(0.14, Math.min(0.65, v / 100)));
                  }}
                  className="w-12 h-6 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1 text-right text-[11px] text-slate-800 dark:text-slate-100 outline-none"
                />
                <span>%</span>
              </label>
            )}
          </div>
        </div>
      </div>

      {/* Right: Digital Signature (USB Token + PKCS#12) & Direct PDF Edit Panel */}
      <div className="lg:col-span-4 space-y-3">
        <div className="glass-surface rounded-xl p-4 space-y-3.5">
          {/* Sub-tabs */}
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab('usb-token')}
              className={`h-8 rounded-md border text-xs font-normal inline-flex items-center justify-center gap-1 transition-colors ${
                activeTab === 'usb-token'
                  ? 'border-blue-500/50 bg-blue-600/12 text-blue-700 dark:text-blue-300'
                  : 'btn-glass'
              }`}
            >
              <Usb className="h-3.5 w-3.5" />
              <span>USB Token</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('pkcs12')}
              className={`h-8 rounded-md border text-xs font-normal inline-flex items-center justify-center gap-1 transition-colors ${
                activeTab === 'pkcs12'
                  ? 'border-blue-500/50 bg-blue-600/12 text-blue-700 dark:text-blue-300'
                  : 'btn-glass'
              }`}
            >
              <FileKey2 className="h-3.5 w-3.5" />
              <span>File .p12</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('annotate')}
              className={`h-8 rounded-md border text-xs font-normal inline-flex items-center justify-center gap-1 transition-colors ${
                activeTab === 'annotate'
                  ? 'border-blue-500/50 bg-blue-600/12 text-blue-700 dark:text-blue-300'
                  : 'btn-glass'
              }`}
            >
              <Type className="h-3.5 w-3.5" />
              <span>Sửa PDF</span>
            </button>
          </div>

          {statusMsg && (
            <div className="rounded-md border border-emerald-500/30 bg-emerald-50/80 dark:bg-emerald-950/30 p-2.5 text-xs text-emerald-800 dark:text-emerald-200 flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
              <span>{statusMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-md border border-red-500/30 bg-red-50/80 dark:bg-red-950/30 p-2.5 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-500" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* TAB 1: USB TOKEN SIGNING */}
          {activeTab === 'usb-token' && (
            <div className="space-y-3">
              <div className="rounded-md border border-blue-500/20 bg-blue-50/60 dark:bg-blue-950/25 p-2.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                Trình duyệt web không đọc trực tiếp chip PKCS#11 trên USB Token (VNPT-CA, Viettel-CA, BKAV-CA, FPT-CA) vì lý do bảo mật. Để ký bằng USB Token, hãy bật phần mềm cầu nối cục bộ (<strong>VGCA SignService</strong> hoặc <strong>Local PKCS#11 Bridge</strong>) rồi bấm kết nối bên dưới.
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] text-slate-600 dark:text-slate-400">
                  Cổng dịch vụ ký USB Token (chỉ localhost)
                </label>
                <AppSelect
                  value={
                    BRIDGE_PRESETS.some((p) => p.value === bridgeEndpoint)
                      ? bridgeEndpoint
                      : BRIDGE_PRESETS[0].value
                  }
                  onValueChange={(v) => setBridgeEndpoint(v)}
                >
                  {BRIDGE_PRESETS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </AppSelect>
                <TextInput
                  value={bridgeEndpoint}
                  onChange={(e) => setBridgeEndpoint(e.target.value)}
                  maxLength={120}
                  placeholder="wss://127.0.0.1:8987 hoặc http://127.0.0.1:18585"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleProbeBridge}
                  className="btn-glass h-8 px-2.5 flex-1"
                >
                  {busy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  <span>Kiểm tra cổng ký</span>
                </button>
                {webUsbSupported && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleDetectWebUsb}
                    className="btn-glass h-8 px-2.5"
                  >
                    <Usb className="h-3.5 w-3.5" />
                    <span>Quét USB</span>
                  </button>
                )}
              </div>

              {usbDevices.length > 0 && (
                <div className="rounded-md border border-slate-200/80 dark:border-white/[0.08] p-2 text-[11px] space-y-1 bg-white/50 dark:bg-slate-950/40">
                  <p className="text-slate-500">Thiết bị USB đã nhận diện:</p>
                  {usbDevices.map((d, i) => (
                    <p key={i} className="font-mono-tabular text-slate-800 dark:text-slate-200">
                      • {d.productName} ({d.vendorId}:{d.productId})
                    </p>
                  ))}
                </div>
              )}

              {bridgeStatus && bridgeStatus.certificates.length > 0 && (
                <div className="space-y-1">
                  <label className="text-[11px] text-slate-600 dark:text-slate-400">
                    Chứng thư trên USB Token
                  </label>
                  <AppSelect
                    value={selectedBridgeCert}
                    onValueChange={setSelectedBridgeCert}
                  >
                    {bridgeStatus.certificates.map((c) => (
                      <option key={c.serialNumber} value={c.serialNumber}>
                        {c.subjectCn} ({c.issuerCn})
                      </option>
                    ))}
                  </AppSelect>
                </div>
              )}

              <div className="grid grid-cols-1 gap-2 pt-1 border-t border-slate-200/70 dark:border-white/[0.06]">
                <TextInput
                  label="Lý do ký"
                  value={signReason}
                  onChange={(e) => setSignReason(e.target.value)}
                  maxLength={120}
                />
                <TextInput
                  label="Địa điểm ký"
                  value={signLocation}
                  onChange={(e) => setSignLocation(e.target.value)}
                  maxLength={80}
                />
                <div className="flex items-center justify-between text-xs pt-1">
                  <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={visibleBox}
                      onChange={(e) => setVisibleBox(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    <span>Hiển thị khung chữ ký trên trang {currentPage}</span>
                  </label>
                </div>
                {visibleBox && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>Kích thước khung chữ ký</span>
                      <div className="inline-flex items-center gap-1 font-mono-tabular">
                        <input
                          type="number"
                          min={14}
                          max={65}
                          value={Math.round(widthRatio * 100)}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            if (Number.isFinite(v)) {
                              setWidthRatio(Math.max(0.14, Math.min(0.65, v / 100)));
                            }
                          }}
                          className="w-12 h-6 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1 text-right text-[11px] text-slate-800 dark:text-slate-100 outline-none"
                        />
                        <span>%</span>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={14}
                      max={65}
                      step={1}
                      value={Math.round(widthRatio * 100)}
                      onChange={(e) => setWidthRatio(Number(e.target.value) / 100)}
                      className="w-full accent-blue-600"
                    />
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={busy || !bridgeStatus?.connected}
                onClick={handleSignWithUsbBridge}
                className="btn-glass-primary h-8 w-full disabled:opacity-45"
              >
                {busy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ShieldCheck className="h-3.5 w-3.5" />
                )}
                <span>Ký số PDF qua USB Token</span>
              </button>
            </div>
          )}

          {/* TAB 2: CLIENT-SIDE PKCS#12 (.p12 / .pfx) DIGITAL SIGNING */}
          {activeTab === 'pkcs12' && (
            <div className="space-y-3">
              <div className="rounded-md border border-emerald-500/20 bg-emerald-50/60 dark:bg-emerald-950/25 p-2.5 text-[11px] leading-relaxed text-slate-700 dark:text-slate-300">
                Ký số chuẩn mật mã <strong>PAdES / PKCS#7 (SHA-256)</strong> trực tiếp 100% trên trình duyệt bằng tệp chứng thư số <strong>.p12 / .pfx</strong>. Khóa bí mật và mã PIN không bao giờ gửi ra ngoài máy của bạn.
              </div>

              <label className="flex flex-col items-center justify-center rounded-md border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/40 p-3 text-center cursor-pointer hover:border-blue-500 transition-colors">
                <Upload className="h-4 w-4 text-blue-600 dark:text-blue-400 mb-1" />
                <span className="text-xs text-slate-700 dark:text-slate-200 truncate max-w-full">
                  {p12File ? p12File.name : 'Chọn tệp chứng thư số (.p12 / .pfx)'}
                </span>
                <input
                  type="file"
                  accept=".p12,.pfx"
                  className="sr-only"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    setP12File(f);
                    setUnlockedCert(null);
                    setP12Buffer(await f.arrayBuffer());
                    e.target.value = '';
                  }}
                />
              </label>

              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <TextInput
                    label="Mật khẩu / Mã PIN chứng thư"
                    type="password"
                    value={p12Password}
                    onChange={(e) => setP12Password(e.target.value)}
                    maxLength={128}
                    placeholder="Nhập PIN mở khóa .p12/.pfx"
                  />
                </div>
                <button
                  type="button"
                  disabled={busy || !p12Buffer}
                  onClick={handleUnlockP12}
                  className="btn-glass h-8 px-3 shrink-0 disabled:opacity-45"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>Mở khóa</span>
                </button>
              </div>

              {unlockedCert && (
                <div className="rounded-md border border-emerald-500/30 bg-white/70 dark:bg-slate-950/50 p-2.5 text-[11px] space-y-1">
                  <p className="font-medium text-emerald-700 dark:text-emerald-300">
                    {unlockedCert.subjectCn}
                  </p>
                  {unlockedCert.subjectOrg && (
                    <p className="text-slate-600 dark:text-slate-400">
                      Đơn vị: {unlockedCert.subjectOrg}
                    </p>
                  )}
                  <p className="text-slate-600 dark:text-slate-400">
                    CA: {unlockedCert.issuerCn}
                  </p>
                  <p className="font-mono-tabular text-[10px] text-slate-500 truncate">
                    Serial: {unlockedCert.serialNumber}
                  </p>
                  <p
                    className={`text-[10px] ${
                      unlockedCert.isExpired ? 'text-amber-600' : 'text-emerald-600'
                    }`}
                  >
                    Hiệu lực đến: {new Date(unlockedCert.validTo).toLocaleDateString('vi-VN')}
                    {unlockedCert.isExpired ? ' (Đã hết hạn)' : ' (Còn hiệu lực)'}
                  </p>
                </div>
              )}

              <div className="space-y-2 pt-1 border-t border-slate-200/70 dark:border-white/[0.06]">
                <TextInput
                  label="Lý do ký"
                  value={signReason}
                  onChange={(e) => setSignReason(e.target.value)}
                  maxLength={120}
                />
                <TextInput
                  label="Địa điểm"
                  value={signLocation}
                  onChange={(e) => setSignLocation(e.target.value)}
                  maxLength={80}
                />
                <label className="inline-flex items-center gap-2 cursor-pointer text-xs text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={visibleBox}
                    onChange={(e) => setVisibleBox(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>Hiển thị khung chữ ký số trên trang {currentPage}</span>
                </label>
                {visibleBox && (
                  <div className="space-y-1 pt-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>Kích thước khung chữ ký</span>
                      <div className="inline-flex items-center gap-1 font-mono-tabular">
                        <input
                          type="number"
                          min={14}
                          max={65}
                          value={Math.round(widthRatio * 100)}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            if (Number.isFinite(v)) {
                              setWidthRatio(Math.max(0.14, Math.min(0.65, v / 100)));
                            }
                          }}
                          className="w-12 h-6 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1 text-right text-[11px] text-slate-800 dark:text-slate-100 outline-none"
                        />
                        <span>%</span>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={14}
                      max={65}
                      step={1}
                      value={Math.round(widthRatio * 100)}
                      onChange={(e) => setWidthRatio(Number(e.target.value) / 100)}
                      className="w-full accent-blue-600"
                    />
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={busy || !unlockedCert}
                onClick={handleSignWithP12}
                className="btn-glass-primary h-8 w-full disabled:opacity-45"
              >
                {busy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ShieldCheck className="h-3.5 w-3.5" />
                )}
                <span>Ký số PDF ngay (PAdES / PKCS#7)</span>
              </button>
            </div>
          )}

          {/* TAB 3: DIRECT PDF ANNOTATION / TEXT EDIT */}
          {activeTab === 'annotate' && (
            <div className="space-y-3">
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                Nhấn lên trang PDF bên trái để chọn vị trí, nhập chữ cần chèn hoặc bật nền trắng để che &amp; ghi đè nội dung cũ.
              </p>

              <TextInput
                label="Nội dung chèn lên PDF"
                value={annotText}
                onChange={(e) => setAnnotText(e.target.value)}
                maxLength={240}
              />

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[11px] text-slate-500">Màu chữ</label>
                  <AppSelect value={annotColor} onValueChange={setAnnotColor}>
                    <option value="#0f172a">Đen (Mặc định)</option>
                    <option value="#1d4ed8">Xanh dương (Bút ký)</option>
                    <option value="#dc2626">Đỏ (Phê duyệt)</option>
                    <option value="#15803d">Xanh lá (Xác nhận)</option>
                  </AppSelect>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>Cỡ chữ</span>
                    <div className="inline-flex items-center gap-1 font-mono-tabular">
                      <input
                        type="number"
                        min={8}
                        max={48}
                        value={annotFontSize}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (Number.isFinite(v)) setAnnotFontSize(Math.max(8, Math.min(48, Math.round(v))));
                        }}
                        className="w-12 h-6 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1 text-right text-[11px] text-slate-800 dark:text-slate-100 outline-none"
                      />
                      <span>pt</span>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={8}
                    max={48}
                    value={annotFontSize}
                    onChange={(e) => setAnnotFontSize(Number(e.target.value))}
                    className="w-full accent-blue-600 mt-1"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 cursor-pointer text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={annotCoverBg}
                  onChange={(e) => setAnnotCoverBg(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Che nền trắng phía sau (ghi đè nội dung cũ)</span>
              </label>

              <button
                type="button"
                disabled={busy || !annotText.trim()}
                onClick={handleEmbedTextAnnotation}
                className="btn-glass-primary h-8 w-full disabled:opacity-45"
              >
                {busy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Type className="h-3.5 w-3.5" />
                )}
                <span>Áp dụng chỉnh sửa lên trang {currentPage}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
