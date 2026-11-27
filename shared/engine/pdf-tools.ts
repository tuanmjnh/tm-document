import { PDFDocument, PDFName, StandardFonts, degrees, rgb } from 'pdf-lib';
import JSZip from 'jszip';

export async function mergePdfFiles(files: File[]): Promise<{ blob: Blob; pageCount: number }> {
  const merged = await PDFDocument.create();
  for (const file of files) {
    const bytes = await file.arrayBuffer();
    const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const indices = src.getPageIndices();
    const copied = await merged.copyPages(src, indices);
    copied.forEach((p) => merged.addPage(p));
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
  orientation: 'portrait' | 'landscape' = 'portrait'
): Promise<{ blob: Blob; pageCount: number }> {
  const doc = await PDFDocument.create();
  const pageW = orientation === 'portrait' ? 595.28 : 841.89;
  const pageH = orientation === 'portrait' ? 841.89 : 595.28;
  const margin = 28;

  for (const file of files) {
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
  }

  const out = await doc.save();
  return {
    blob: new Blob([out as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }),
    pageCount: doc.getPageCount(),
  };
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
