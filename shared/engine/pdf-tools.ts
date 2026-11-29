import { PDFDocument, PDFName, StandardFonts, degrees, rgb } from 'pdf-lib';
import JSZip from 'jszip';

function yieldToFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 0);
    }
  });
}

export async function mergePdfFiles(
  files: File[],
  onProgress?: (current: number, total: number, filename: string, status: 'running' | 'done') => void
): Promise<{ blob: Blob; pageCount: number }> {
  const merged = await PDFDocument.create();
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    onProgress?.(i, files.length, file.name, 'running');
    await yieldToFrame();
    const bytes = await file.arrayBuffer();
    const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const indices = src.getPageIndices();
    const copied = await merged.copyPages(src, indices);
    copied.forEach((p) => merged.addPage(p));
    onProgress?.(i + 1, files.length, file.name, 'done');
    await yieldToFrame();
  }
  const out = await merged.save();
  return {
    blob: new Blob([out as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }),
    pageCount: merged.getPageCount(),
  };
}

export function parsePageRange(rangeStr: string, totalPages: number): number[] {
  const result = new Set<number>();
  const parts = rangeStr
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  for (const part of parts) {
    if (part.includes('-')) {
      const [aStr, bStr] = part.split('-');
      const a = Math.max(1, parseInt(aStr, 10) || 1);
      const b = Math.min(totalPages, parseInt(bStr, 10) || totalPages);
      for (let i = Math.min(a, b); i <= Math.max(a, b); i++) {
        result.add(i - 1);
      }
    } else {
      const n = parseInt(part, 10);
      if (n >= 1 && n <= totalPages) result.add(n - 1);
    }
  }
  return Array.from(result).sort((a, b) => a - b);
}

export async function splitPdfFile(
  file: File,
  rangeStr: string
): Promise<{ blob: Blob; pageCount: number; totalOriginal: number }> {
  const bytes = await file.arrayBuffer();
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const totalOriginal = src.getPageCount();
  const indices = parsePageRange(rangeStr, totalOriginal);
  if (indices.length === 0) {
    throw new Error(`Khoảng trang "${rangeStr}" không hợp lệ (tệp có ${totalOriginal} trang).`);
  }
  const dest = await PDFDocument.create();
  const copied = await dest.copyPages(src, indices);
  copied.forEach((p) => dest.addPage(p));
  const out = await dest.save();
  return {
    blob: new Blob([out as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }),
    pageCount: dest.getPageCount(),
    totalOriginal,
  };
}

export async function rotateAndStampPdf(
  file: File,
  opts: { rotateDeg: 0 | 90 | 180 | 270; stampText?: string; addPageNumbers?: boolean }
): Promise<{ blob: Blob; pageCount: number }> {
  const bytes = await file.arrayBuffer();
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const pages = doc.getPages();

  // Strip non-WinAnsi chars for standard Helvetica stamp fallback
  const safeAscii = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .replace(/[^\x20-\x7E]/g, '');

  pages.forEach((page, idx) => {
    if (opts.rotateDeg !== 0) {
      const cur = page.getRotation().angle;
      page.setRotation(degrees((cur + opts.rotateDeg) % 360));
    }
    const { width, height } = page.getSize();
    if (opts.stampText?.trim()) {
      const label = safeAscii(opts.stampText.trim());
      if (label) {
        page.drawText(label, {
          x: width * 0.18,
          y: height * 0.45,
          size: 38,
          font,
          color: rgb(0.55, 0.58, 0.65),
          opacity: 0.28,
          rotate: degrees(32),
        });
      }
    }
    if (opts.addPageNumbers && idx > 0) {
      page.drawText(`${idx + 1}`, {
        x: width / 2 - 4,
        y: height - 32,
        size: 12,
        font,
        color: rgb(0.15, 0.15, 0.15),
      });
    }
  });

  const out = await doc.save();
  return {
    blob: new Blob([out as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }),
    pageCount: pages.length,
  };
}

export async function imagesToPdf(
  files: File[],
  orientation: 'portrait' | 'landscape' = 'portrait',
  onProgress?: (current: number, total: number, filename: string, status: 'running' | 'done') => void
): Promise<{ blob: Blob; pageCount: number }> {
  const doc = await PDFDocument.create();
  const pageW = orientation === 'portrait' ? 595.28 : 841.89;
  const pageH = orientation === 'portrait' ? 841.89 : 595.28;
  const margin = 28;

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    onProgress?.(i, files.length, file.name, 'running');
    await yieldToFrame();

    // Normalize any image (webp/png/jpeg) via canvas to PNG/JPEG bytes for pdf-lib
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0);
    const isJpeg = file.type === 'image/jpeg';
    const dataUrl = canvas.toDataURL(isJpeg ? 'image/jpeg' : 'image/png', 0.92);
    const arr = await fetch(dataUrl).then((r) => r.arrayBuffer());
    const embedded = isJpeg ? await doc.embedJpg(arr) : await doc.embedPng(arr);

    const availW = pageW - margin * 2;
    const availH = pageH - margin * 2;
    const ratio = Math.min(availW / bitmap.width, availH / bitmap.height, 1);
    const drawW = bitmap.width * ratio;
    const drawH = bitmap.height * ratio;

    const page = doc.addPage([pageW, pageH]);
    page.drawImage(embedded, {
      x: (pageW - drawW) / 2,
      y: (pageH - drawH) / 2,
      width: drawW,
      height: drawH,
    });
    bitmap.close();
    canvas.width = 0;
    canvas.height = 0;

    onProgress?.(i + 1, files.length, file.name, 'done');
    await yieldToFrame();
  }

  const out = await doc.save();
  return {
    blob: new Blob([out as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }),
    pageCount: doc.getPageCount(),
  };
}

export type PdfImageFormat = 'png' | 'jpeg' | 'webp';

export interface PdfPageImageResult {
  filename: string;
  pageNum: number;
  blob: Blob;
  width: number;
  height: number;
  text?: string;
}

export interface PdfToImagesOptions {
  format: PdfImageFormat;
  quality?: number;
  scale?: number;
  rangeStr?: string;
  includeText?: boolean;
  onPageProgress?: (done: number, total: number, pageNum: number) => void;
}

export async function pdfToImages(
  file: File,
  opts: PdfToImagesOptions
): Promise<{ images: PdfPageImageResult[]; totalOriginalPages: number }> {
  if (typeof window === 'undefined') {
    throw new Error('Tính năng tách PDF sang ảnh chỉ hoạt động trên trình duyệt.');
  }

  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = '/api/pdf-worker';

  const bytes = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjs.getDocument({ data: bytes, useSystemFonts: true });
  const pdf = await loadingTask.promise;

  try {
    const totalOriginalPages = pdf.numPages;
    const pageIndices = opts.rangeStr?.trim()
      ? parsePageRange(opts.rangeStr.trim(), totalOriginalPages)
      : Array.from({ length: totalOriginalPages }, (_, i) => i);

    if (pageIndices.length === 0) {
      throw new Error(
        `Khoảng trang "${opts.rangeStr}" không hợp lệ (tệp có ${totalOriginalPages} trang).`
      );
    }

    const baseName = file.name.replace(/\.pdf$/i, '');
    const ext = opts.format === 'jpeg' ? 'jpg' : opts.format;
    const mime =
      opts.format === 'jpeg'
        ? 'image/jpeg'
        : opts.format === 'webp'
        ? 'image/webp'
        : 'image/png';
    const scale = opts.scale ?? 2;
    const quality = opts.quality ?? 0.92;
    const padLen = Math.max(2, String(totalOriginalPages).length);

    const images: PdfPageImageResult[] = [];

    for (let idx = 0; idx < pageIndices.length; idx++) {
      const pageNum = pageIndices[idx] + 1;
      opts.onPageProgress?.(idx, pageIndices.length, pageNum);
      await yieldToFrame();

      const page = await pdf.getPage(pageNum);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        page.cleanup();
        throw new Error('Không thể khởi tạo Canvas 2D để dựng trang PDF.');
      }

      if (opts.format === 'jpeg') {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }

      await page.render({
        canvasContext: ctx,
        viewport,
        canvas,
      } as Parameters<typeof page.render>[0]).promise;

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => {
            if (b) resolve(b);
            else reject(new Error(`Không thể xuất ảnh trang ${pageNum}.`));
          },
          mime,
          opts.format === 'png' ? undefined : quality
        );
      });

      let pageText: string | undefined;
      if (opts.includeText) {
        try {
          const textContent = await page.getTextContent();
          const lines: Array<{ y: number; parts: Array<{ x: number; str: string }> }> = [];
          for (const raw of textContent.items) {
            if (!('str' in raw)) continue;
            const s = String(raw.str || '').trim();
            if (!s) continue;
            const transform = Array.isArray(raw.transform) ? raw.transform : [1, 0, 0, 1, 0, 0];
            const x = Number(transform[4] || 0);
            const y = Math.round(Number(transform[5] || 0) / 4) * 4;
            let line = lines.find((l) => Math.abs(l.y - y) <= 4);
            if (!line) {
              line = { y, parts: [] };
              lines.push(line);
            }
            line.parts.push({ x, str: s });
          }
          lines.sort((a, b) => b.y - a.y);
          const joined = lines
            .map((l) =>
              l.parts
                .sort((a, b) => a.x - b.x)
                .map((p) => p.str)
                .join(' | ')
            )
            .join('\n')
            .trim();
          if (joined) pageText = joined;
        } catch {
          // Ignore text extraction error on pure scanned PDFs; image is still available
        }
      }

      images.push({
        filename: `${baseName}-trang-${String(pageNum).padStart(padLen, '0')}.${ext}`,
        pageNum,
        blob,
        width: canvas.width,
        height: canvas.height,
        ...(pageText ? { text: pageText } : {}),
      });

      canvas.width = 0;
      canvas.height = 0;
      page.cleanup();

      opts.onPageProgress?.(idx + 1, pageIndices.length, pageNum);
      await yieldToFrame();
    }

    return { images, totalOriginalPages };
  } finally {
    await pdf.cleanup();
    await loadingTask.destroy();
  }
}

export async function cleanPdfWatermarks(file: File): Promise<{ blob: Blob; removedCount: number; pageCount: number }> {
  const bytes = await file.arrayBuffer();
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  let removedCount = 0;

  for (const page of doc.getPages()) {
    const annots = page.node.Annots();
    if (annots) {
      const count = annots.size();
      for (let i = count - 1; i >= 0; i--) {
        const ref = annots.get(i);
        const obj = doc.context.lookup(ref);
        const subtype = obj && 'get' in obj ? (obj as { get: (k: PDFName) => unknown }).get(PDFName.of('Subtype')) : null;
        const subtypeStr = subtype ? String(subtype) : '';
        if (subtypeStr.includes('Watermark') || subtypeStr.includes('Stamp')) {
          annots.remove(i);
          removedCount++;
        }
      }
    }
  }

  const out = await doc.save();
  return {
    blob: new Blob([out as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }),
    removedCount,
    pageCount: doc.getPageCount(),
  };
}

export async function removeDocxWatermarks(file: File): Promise<{ blob: Blob; removedShapes: number }> {
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);
  let removedShapes = 0;

  const headerFiles = Object.keys(zip.files).filter((name) => /^word\/header\d*\.xml$/i.test(name));
  for (const path of headerFiles) {
    const xml = await zip.file(path)?.async('string');
    if (!xml) continue;
    let updated = xml;
    const vmlMatches = updated.match(/<w:pict>[\s\S]*?<\/w:pict>/gi) || [];
    for (const m of vmlMatches) {
      if (/PowerPlusWaterMarkObject|WordPictureWatermark|watermark/i.test(m)) {
        updated = updated.replace(m, '');
        removedShapes++;
      }
    }
    const drawingMatches = updated.match(/<w:drawing>[\s\S]*?<\/w:drawing>/gi) || [];
    for (const m of drawingMatches) {
      if (/watermark|behindDoc="1"/i.test(m)) {
        updated = updated.replace(m, '');
        removedShapes++;
      }
    }
    zip.file(path, updated);
  }

  // Also strip w:background in document.xml if present
  const docXml = await zip.file('word/document.xml')?.async('string');
  if (docXml && /<w:background\b[^>]*\/>/i.test(docXml)) {
    zip.file('word/document.xml', docXml.replace(/<w:background\b[^>]*\/>/gi, ''));
    removedShapes++;
  }

  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  return { blob, removedShapes };
}
