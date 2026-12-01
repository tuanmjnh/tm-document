import { PDFDocument, degrees } from 'pdf-lib';
import QRCode from 'qrcode';
import { parsePageRange } from '@/shared/engine/pdf-tools';

export type StampAssetKind = 'signature' | 'stamp' | 'qr';

export interface SavedStampAsset {
  id: string;
  name: string;
  kind: StampAssetKind;
  dataUrl: string;
  width: number;
  height: number;
  createdAt: string;
}

export interface OfficeStampConfig {
  shape: 'rect' | 'round';
  title: string;
  subtitle?: string;
  showDate: boolean;
  dateText?: string;
  color: '#dc2626' | '#1d4ed8' | '#047857' | '#0f172a';
}

export type PdfPageScope = 'current' | 'first' | 'last' | 'all' | 'custom';

export interface PdfOverlayPlacement {
  /** Normalized center X (0..1 from left) */
  xRatio: number;
  /** Normalized center Y (0..1 from top) */
  yRatio: number;
  /** Normalized width relative to page width (0.05..0.6) */
  widthRatio: number;
  /** Opacity 0.15..1.0 */
  opacity: number;
  /** Rotation in degrees (-45..45) */
  rotationDeg: number;
  scope: PdfPageScope;
  currentPageNum: number;
  customRange?: string;
}

export function renderOfficeStampPng(
  cfg: OfficeStampConfig
): { dataUrl: string; width: number; height: number } {
  const canvas = document.createElement('canvas');
  const today =
    cfg.dateText?.trim() ||
    new Date().toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });

  if (cfg.shape === 'round') {
    const size = 440;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Không thể khởi tạo Canvas 2D.');

    const cx = size / 2;
    const cy = size / 2;
    ctx.strokeStyle = cfg.color;
    ctx.fillStyle = cfg.color;

    // Outer double ring
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(cx, cy, 198, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, 184, 0, Math.PI * 2);
    ctx.stroke();

    // Inner ring
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 128, 0, Math.PI * 2);
    ctx.stroke();

    // Center title
    const title = (cfg.title || 'ĐÃ DUYỆT').trim().toUpperCase();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${title.length > 14 ? 24 : 30}px "Be Vietnam Pro", Arial, sans-serif`;
    ctx.fillText(title, cx, cfg.showDate ? cy - 16 : cy, 230);

    if (cfg.showDate) {
      ctx.font = '600 20px "JetBrains Mono", monospace';
      ctx.fillText(today, cx, cy + 26, 220);
    }

    if (cfg.subtitle?.trim()) {
      ctx.font = '700 18px "Be Vietnam Pro", Arial, sans-serif';
      ctx.fillText(cfg.subtitle.trim().toUpperCase(), cx, 78, 230);
    }

    return { dataUrl: canvas.toDataURL('image/png'), width: size, height: size };
  }

  // Rectangular Vietnamese office stamp
  const w = 520;
  const h = cfg.subtitle?.trim() || cfg.showDate ? 210 : 150;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Không thể khởi tạo Canvas 2D.');

  ctx.strokeStyle = cfg.color;
  ctx.fillStyle = cfg.color;

  // Outer border
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, w - 20, h - 20);
  // Inner hairline border
  ctx.lineWidth = 2.5;
  ctx.strokeRect(22, 22, w - 44, h - 44);

  const title = (cfg.title || 'ĐÃ DUYỆT').trim().toUpperCase();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const hasBottom = Boolean(cfg.subtitle?.trim() || cfg.showDate);
  ctx.font = `700 ${title.length > 18 ? 30 : 40}px "Be Vietnam Pro", Arial, sans-serif`;
  ctx.fillText(title, w / 2, hasBottom ? h * 0.42 : h / 2, w - 72);

  if (hasBottom) {
    const subParts = [cfg.subtitle?.trim(), cfg.showDate ? `Ngày ${today}` : ''].filter(Boolean);
    ctx.font = '600 21px "Be Vietnam Pro", Arial, sans-serif';
    ctx.fillText(subParts.join(' · '), w / 2, h * 0.74, w - 72);
  }

  return { dataUrl: canvas.toDataURL('image/png'), width: w, height: h };
}

export async function renderQrCodePng(
  payload: string,
  opts?: { caption?: string; darkColor?: string }
): Promise<{ dataUrl: string; width: number; height: number }> {
  const cleanPayload = payload.trim() || 'https://tm-document.local';
  const qrSize = 320;
  const qrDataUrl = await QRCode.toDataURL(cleanPayload, {
    width: qrSize,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: opts?.darkColor || '#0f172a',
      light: '#ffffff',
    },
  });

  const caption = opts?.caption?.trim() || '';
  if (!caption) {
    return { dataUrl: qrDataUrl, width: qrSize, height: qrSize };
  }

  const canvas = document.createElement('canvas');
  canvas.width = qrSize;
  canvas.height = qrSize + 44;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { dataUrl: qrDataUrl, width: qrSize, height: qrSize };

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Không thể dựng ảnh mã QR.'));
    img.src = qrDataUrl;
  });
  ctx.drawImage(img, 0, 0, qrSize, qrSize);

  ctx.fillStyle = opts?.darkColor || '#0f172a';
  ctx.font = '600 18px "Be Vietnam Pro", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(caption, qrSize / 2, qrSize + 20, qrSize - 16);

  return {
    dataUrl: canvas.toDataURL('image/png'),
    width: canvas.width,
    height: canvas.height,
  };
}

/**
 * Loads an uploaded image file and optionally removes light/white background
 * so scanned/photographed handwritten signatures blend cleanly onto PDF pages.
 */
export async function processSignatureImageFile(
  file: File,
  removeWhiteBg: boolean
): Promise<{ dataUrl: string; width: number; height: number }> {
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Không thể đọc tệp ảnh chữ ký.'));
      img.src = bitmapUrl;
    });

    const maxDim = 900;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Không thể khởi tạo Canvas 2D.');
    ctx.drawImage(img, 0, 0, w, h);

    if (removeWhiteBg) {
      const imageData = ctx.getImageData(0, 0, w, h);
      const d = imageData.data;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i];
        const g = d[i + 1];
        const b = d[i + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        if (lum > 235) {
          d[i + 3] = 0;
        } else if (lum > 205) {
          const factor = (235 - lum) / 30;
          d[i + 3] = Math.round(d[i + 3] * factor);
        }
      }
      ctx.putImageData(imageData, 0, 0);
    }

    return { dataUrl: canvas.toDataURL('image/png'), width: w, height: h };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] || '';
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

export async function applyOverlayToPdf(
  pdfFile: File,
  overlayPngDataUrl: string,
  placement: PdfOverlayPlacement
): Promise<{ blob: Blob; stampedPages: number; totalPages: number }> {
  const pdfBytes = await pdfFile.arrayBuffer();
  const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const pages = doc.getPages();
  const totalPages = pages.length;

  let targetIndices: number[] = [];
  if (placement.scope === 'all') {
    targetIndices = pages.map((_, idx) => idx);
  } else if (placement.scope === 'first') {
    targetIndices = [0];
  } else if (placement.scope === 'last') {
    targetIndices = [Math.max(0, totalPages - 1)];
  } else if (placement.scope === 'custom') {
    targetIndices = parsePageRange(placement.customRange || '1', totalPages);
  } else {
    const idx = Math.max(0, Math.min(totalPages - 1, placement.currentPageNum - 1));
    targetIndices = [idx];
  }

  if (targetIndices.length === 0) {
    throw new Error('Không tìm thấy trang hợp lệ để ký/đóng dấu.');
  }

  const pngBytes = dataUrlToUint8Array(overlayPngDataUrl);
  const pngImage = await doc.embedPng(pngBytes);
  const aspect = pngImage.height / Math.max(1, pngImage.width);

  for (const idx of targetIndices) {
    const page = pages[idx];
    const { width: pageW, height: pageH } = page.getSize();
    const drawW = Math.max(24, pageW * placement.widthRatio);
    const drawH = drawW * aspect;

    // PDF coordinate origin is bottom-left; UI yRatio is top-down (0 = top, 1 = bottom)
    const centerX = pageW * placement.xRatio;
    const centerY = pageH * (1 - placement.yRatio);

    const rad = (placement.rotationDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    // Keep visual center anchored when rotated
    const dx = -drawW / 2;
    const dy = -drawH / 2;
    const x = centerX + dx * cos - dy * sin;
    const y = centerY + dx * sin + dy * cos;

    page.drawImage(pngImage, {
      x,
      y,
      width: drawW,
      height: drawH,
      opacity: Math.max(0.15, Math.min(1, placement.opacity)),
      rotate: degrees(placement.rotationDeg),
    });
  }

  const saved = await doc.save();
  return {
    blob: new Blob([saved as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }),
    stampedPages: targetIndices.length,
    totalPages,
  };
}
