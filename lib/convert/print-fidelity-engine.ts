'use client';

import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { PDFDocument } from 'pdf-lib';
import type { FormatId } from '@/shared/engine/registry';
import type { RenderResult } from '@/shared/engine/renderers';
import { detectFormatFromFilename } from '@/shared/engine/parsers';
import { renderXlsxToPrintHtml } from '@/shared/excel/xlsx-print-html';

const PX_PER_MM = 96 / 25.4; // ~3.779527559
const PT_PER_PX = 72 / 96; // 0.75
const A4_PORTRAIT_PT = { w: 595.28, h: 841.89 };
const A4_LANDSCAPE_PT = { w: 841.89, h: 595.28 };

function slugifyBaseName(raw: string): string {
  return (
    raw
      .replace(/\.[^.]+$/, '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase() || 'tai-lieu'
  );
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function waitForImagesAndFonts(root: HTMLElement): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // ignore font readiness errors
    }
  }
  const imgs = Array.from(root.querySelectorAll('img'));
  await Promise.all(
    imgs.map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete) {
            resolve();
            return;
          }
          const done = () => resolve();
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
          window.setTimeout(done, 2500);
        })
    )
  );
  await new Promise((r) => window.requestAnimationFrame(() => r(undefined)));
}

/**
 * Finds the whitest horizontal scanline near `targetY` inside `canvas` so multi-page
 * slicing cleanly breaks in blank gaps between lines or table rows rather than cutting text.
 */
function findSmartPageCutY(
  ctx: CanvasRenderingContext2D,
  width: number,
  targetY: number,
  minY: number,
  maxY: number
): number {
  const searchAbove = Math.max(minY, Math.floor(targetY - 90));
  const searchBelow = Math.min(maxY, Math.floor(targetY + 18));
  if (searchBelow <= searchAbove) return Math.min(maxY, Math.floor(targetY));

  const bandHeight = searchBelow - searchAbove;
  const imgData = ctx.getImageData(0, searchAbove, width, bandHeight).data;
  const stepX = Math.max(1, Math.floor(width / 220));

  let bestY = Math.min(maxY, Math.floor(targetY));
  let bestDarkScore = Number.POSITIVE_INFINITY;

  for (let row = bandHeight - 1; row >= 0; row--) {
    let darkPixels = 0;
    const rowOffset = row * width * 4;
    for (let x = 0; x < width; x += stepX) {
      const idx = rowOffset + x * 4;
      const r = imgData[idx];
      const g = imgData[idx + 1];
      const b = imgData[idx + 2];
      if (r < 245 || g < 245 || b < 245) {
        darkPixels++;
      }
    }
    if (darkPixels === 0) {
      return searchAbove + row;
    }
    if (darkPixels < bestDarkScore) {
      bestDarkScore = darkPixels;
      bestY = searchAbove + row;
    }
  }
  return bestY;
}

async function canvasSliceToJpegOrPngBytes(
  sourceCanvas: HTMLCanvasElement,
  sy: number,
  sh: number
): Promise<{ bytes: Uint8Array; isPng: boolean }> {
  const slice = document.createElement('canvas');
  slice.width = sourceCanvas.width;
  slice.height = Math.max(1, Math.round(sh));
  const sctx = slice.getContext('2d')!;
  sctx.fillStyle = '#FFFFFF';
  sctx.fillRect(0, 0, slice.width, slice.height);
  sctx.drawImage(
    sourceCanvas,
    0,
    sy,
    sourceCanvas.width,
    sh,
    0,
    0,
    slice.width,
    slice.height
  );

  // Use PNG for lossless ultra-crisp text & thin table borders
  const blob = await new Promise<Blob>((resolve, reject) => {
    slice.toBlob((b) => (b ? resolve(b) : reject(new Error('Không xuất được ảnh trang PDF.'))), 'image/png');
  });
  slice.width = 0;
  slice.height = 0;
  return { bytes: new Uint8Array(await blob.arrayBuffer()), isPng: true };
}

async function appendTallCanvasToPdf(
  pdfDoc: PDFDocument,
  canvas: HTMLCanvasElement,
  pageWpt: number,
  pageHpt: number,
  marginsPt: { top: number; right: number; bottom: number; left: number }
): Promise<void> {
  const printableWpt = Math.max(100, pageWpt - marginsPt.left - marginsPt.right);
  const printableHpt = Math.max(100, pageHpt - marginsPt.top - marginsPt.bottom);

  const pxPerPt = canvas.width / printableWpt;
  const maxSlicePx = Math.max(100, Math.floor(printableHpt * pxPerPt));

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let curY = 0;

  while (curY < canvas.height - 2) {
    let endY = Math.min(canvas.height, curY + maxSlicePx);
    if (endY < canvas.height - 4 && ctx) {
      endY = findSmartPageCutY(
        ctx,
        canvas.width,
        endY,
        curY + Math.floor(maxSlicePx * 0.55),
        Math.min(canvas.height, curY + maxSlicePx)
      );
      if (endY <= curY + 20) {
        endY = Math.min(canvas.height, curY + maxSlicePx);
      }
    }

    const sliceH = endY - curY;
    const { bytes } = await canvasSliceToJpegOrPngBytes(canvas, curY, sliceH);
    const pngImg = await pdfDoc.embedPng(bytes);
    const page = pdfDoc.addPage([pageWpt, pageHpt]);
    const drawHpt = sliceH / pxPerPt;
    page.drawImage(pngImg, {
      x: marginsPt.left,
      y: pageHpt - marginsPt.top - drawHpt,
      width: printableWpt,
      height: drawHpt,
    });

    curY = endY;
  }
}

function createOffscreenStage(widthPx?: number): HTMLDivElement {
  const stage = document.createElement('div');
  stage.setAttribute('data-tm-print-stage', '1');
  stage.style.position = 'fixed';
  stage.style.left = '-100000px';
  stage.style.top = '0';
  stage.style.zIndex = '-1';
  stage.style.background = '#ffffff';
  stage.style.color = '#000000';
  stage.style.pointerEvents = 'none';
  if (widthPx) {
    stage.style.width = `${widthPx}px`;
  }
  document.body.appendChild(stage);
  return stage;
}

/**
 * Renders a raw `.docx` ArrayBuffer directly to a print-fidelity PDF using `docx-preview`
 * + `html2canvas-pro` + `pdf-lib`. Preserves exact Word pages, margins, orientation,
 * fonts, tables, borders, colors, merged cells, headers/footers, and embedded images.
 */
export async function renderDocxBufferToPdf(
  buffer: ArrayBuffer,
  title = 'document'
): Promise<Blob> {
  const [{ renderAsync }, html2canvasMod] = await Promise.all([
    import('docx-preview'),
    import('html2canvas-pro'),
  ]);
  const html2canvas = html2canvasMod.default || html2canvasMod.html2canvas;

  const stage = createOffscreenStage();
  const styleHost = document.createElement('div');
  const bodyHost = document.createElement('div');
  stage.appendChild(styleHost);
  stage.appendChild(bodyHost);

  try {
    await renderAsync(buffer, bodyHost, styleHost, {
      inWrapper: false,
      hideWrapperOnPrint: false,
      ignoreWidth: false,
      ignoreHeight: false,
      ignoreFonts: false,
      breakPages: true,
      renderHeaders: true,
      renderFooters: true,
      renderFootnotes: true,
      renderEndnotes: true,
      ignoreLastRenderedPageBreak: false,
      useBase64URL: true,
      className: 'tm-docx',
    });

    // Clean shadows/margins so captured pages are pure print surfaces
    const overrideStyle = document.createElement('style');
    overrideStyle.textContent = `
      section.tm-docx {
        box-shadow: none !important;
        margin: 0 !important;
        background: #ffffff !important;
        color: #000000;
      }
      section.tm-docx * {
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
    `;
    styleHost.appendChild(overrideStyle);

    await waitForImagesAndFonts(bodyHost);

    const sections = Array.from(bodyHost.querySelectorAll('section.tm-docx')) as HTMLElement[];
    const targets = sections.length > 0 ? sections : [bodyHost];

    const pdfDoc = await PDFDocument.create();
    pdfDoc.setTitle(title);
    pdfDoc.setCreator('TM Document Print-Fidelity Engine');

    for (const sec of targets) {
      const rect = sec.getBoundingClientRect();
      const computed = window.getComputedStyle(sec);
      const secWpx = Math.max(200, Math.round(rect.width || sec.offsetWidth || 794));
      const declaredMinHpx = parseFloat(computed.minHeight) || 0;
      const nominalPageHpx =
        declaredMinHpx > 300
          ? Math.round(declaredMinHpx)
          : secWpx > 950
          ? Math.round((210 * PX_PER_MM)) // A4 landscape height
          : Math.round((297 * PX_PER_MM)); // A4 portrait height

      const pageWpt = secWpx * PT_PER_PX;
      const pageHpt = nominalPageHpx * PT_PER_PX;

      const canvas = await html2canvas(sec, {
        backgroundColor: '#ffffff',
        scale: 2,
        useCORS: true,
        logging: false,
        windowWidth: secWpx,
      });

      // Single exact page vs overflowing section without cached Word page breaks
      if (canvas.height <= nominalPageHpx * 2 + 16) {
        const blob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob(
            (b) => (b ? resolve(b) : reject(new Error('Không xuất được trang DOCX sang PNG.'))),
            'image/png'
          );
        });
        const pngImg = await pdfDoc.embedPng(new Uint8Array(await blob.arrayBuffer()));
        const actualHpt = Math.max(pageHpt, (canvas.height / 2) * PT_PER_PX);
        const page = pdfDoc.addPage([pageWpt, actualHpt]);
        page.drawImage(pngImg, { x: 0, y: 0, width: pageWpt, height: actualHpt });
      } else {
        await appendTallCanvasToPdf(pdfDoc, canvas, pageWpt, pageHpt, {
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
        });
      }
      canvas.width = 0;
      canvas.height = 0;
    }

    const pdfBytes = await pdfDoc.save();
    return new Blob([pdfBytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' });
  } finally {
    stage.remove();
  }
}

/**
 * Renders a raw `.docx` ArrayBuffer into a standalone print-ready HTML string via `docx-preview`.
 */
export async function renderDocxBufferToStandaloneHtml(
  buffer: ArrayBuffer,
  title = 'document'
): Promise<{ html: string; orientation: 'portrait' | 'landscape' }> {
  const { renderAsync } = await import('docx-preview');
  const stage = createOffscreenStage();
  const styleHost = document.createElement('div');
  const bodyHost = document.createElement('div');
  stage.appendChild(styleHost);
  stage.appendChild(bodyHost);

  try {
    await renderAsync(buffer, bodyHost, styleHost, {
      inWrapper: false,
      hideWrapperOnPrint: false,
      ignoreWidth: false,
      ignoreHeight: false,
      ignoreFonts: false,
      breakPages: true,
      renderHeaders: true,
      renderFooters: true,
      renderFootnotes: true,
      renderEndnotes: true,
      ignoreLastRenderedPageBreak: false,
      useBase64URL: true,
      className: 'tm-docx',
    });

    const firstSec = bodyHost.querySelector('section.tm-docx') as HTMLElement | null;
    const isLandscape = firstSec ? firstSec.getBoundingClientRect().width > 950 : false;
    const stylesHtml = styleHost.innerHTML;
    const bodyHtml = bodyHost.innerHTML;

    const standalone = `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  ${stylesHtml}
  <style>
    @page { size: A4 ${isLandscape ? 'landscape' : 'portrait'}; margin: 0; }
    html, body { margin: 0; padding: 0; background: #e2e8f0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    section.tm-docx { margin: 12px auto !important; background: #ffffff !important; box-shadow: 0 2px 10px rgba(0,0,0,0.12); page-break-after: always; break-after: page; }
    section.tm-docx:last-child { page-break-after: auto; break-after: auto; }
    @media print {
      html, body { background: #ffffff; }
      section.tm-docx { margin: 0 !important; box-shadow: none !important; }
    }
  </style>
</head>
<body>${bodyHtml}</body>
</html>`;

    return { html: standalone, orientation: isLandscape ? 'landscape' : 'portrait' };
  } finally {
    stage.remove();
  }
}

/**
 * Renders a raw `.xlsx` ArrayBuffer directly to a print-fidelity PDF preserving
 * Excel fonts, colors, fills, borders, merged cells (rowSpan + colSpan), column widths,
 * row heights, sheet page orientation, and fit-to-width scaling.
 */
export async function renderXlsxBufferToPdf(
  buffer: ArrayBuffer,
  title = 'spreadsheet',
  forcedOrientation: 'auto' | 'portrait' | 'landscape' = 'auto'
): Promise<Blob> {
  const [bundle, html2canvasMod] = await Promise.all([
    renderXlsxToPrintHtml(buffer, title),
    import('html2canvas-pro'),
  ]);
  const html2canvas = html2canvasMod.default || html2canvasMod.html2canvas;

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(title);
  pdfDoc.setCreator('TM Document Print-Fidelity Engine');

  if (bundle.sheets.length === 0) {
    return renderHtmlToPrintFidelityPdf(
      '<p style="font-family:Arial,sans-serif;font-size:12pt;">Tệp Excel không có dữ liệu hiển thị.</p>',
      title
    );
  }

  for (const sheet of bundle.sheets) {
    const orient = forcedOrientation === 'auto' ? sheet.orientation : forcedOrientation;
    const pagePt = orient === 'landscape' ? A4_LANDSCAPE_PT : A4_PORTRAIT_PT;
    const marginsPt = {
      top: sheet.marginsMm.top * (72 / 25.4),
      right: sheet.marginsMm.right * (72 / 25.4),
      bottom: sheet.marginsMm.bottom * (72 / 25.4),
      left: sheet.marginsMm.left * (72 / 25.4),
    };

    const stage = createOffscreenStage();
    try {
      const styleEl = document.createElement('style');
      styleEl.textContent = `
        * { box-sizing: border-box; }
        table.xlsx-grid { border-collapse: collapse; border-spacing: 0; background: #ffffff; }
        table.xlsx-grid td { padding: 2px 4px; line-height: 1.25; overflow-wrap: break-word; }
      `;
      stage.appendChild(styleEl);

      const contentDiv = document.createElement('div');
      contentDiv.innerHTML = sheet.html;
      stage.appendChild(contentDiv);

      const sectionEl = contentDiv.querySelector('section.xlsx-sheet-print') as HTMLElement | null;
      const targetEl = sectionEl || contentDiv;

      await waitForImagesAndFonts(targetEl);

      const targetW = Math.max(300, Math.round(targetEl.scrollWidth || targetEl.offsetWidth || 794));
      const canvas = await html2canvas(targetEl, {
        backgroundColor: '#ffffff',
        scale: 2,
        useCORS: true,
        logging: false,
        windowWidth: targetW,
      });

      await appendTallCanvasToPdf(pdfDoc, canvas, pagePt.w, pagePt.h, marginsPt);
      canvas.width = 0;
      canvas.height = 0;
    } finally {
      stage.remove();
    }
  }

  const pdfBytes = await pdfDoc.save();
  return new Blob([pdfBytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' });
}

/**
 * Renders any sanitized HTML document (or HTML fragment) directly to a crisp, multi-page A4 PDF
 * using browser CSS layout + `html2canvas-pro` + `pdf-lib` with smart row/line break detection.
 */
export async function renderHtmlToPrintFidelityPdf(
  rawHtml: string,
  title = 'document',
  opts?: {
    orientation?: 'portrait' | 'landscape';
    marginsMm?: { top: number; right: number; bottom: number; left: number };
    preserveRawStyles?: boolean;
  }
): Promise<Blob> {
  const html2canvasMod = await import('html2canvas-pro');
  const html2canvas = html2canvasMod.default || html2canvasMod.html2canvas;

  const orientation = opts?.orientation || 'portrait';
  const pagePt = orientation === 'landscape' ? A4_LANDSCAPE_PT : A4_PORTRAIT_PT;
  const pageWidthMm = orientation === 'landscape' ? 297 : 210;
  const marginsMm = opts?.marginsMm || { top: 15, right: 15, bottom: 15, left: 15 };
  const marginsPt = {
    top: marginsMm.top * (72 / 25.4),
    right: marginsMm.right * (72 / 25.4),
    bottom: marginsMm.bottom * (72 / 25.4),
    left: marginsMm.left * (72 / 25.4),
  };

  const printableWidthPx = Math.round(
    (pageWidthMm - marginsMm.left - marginsMm.right) * PX_PER_MM
  );

  // Extract safe <style> blocks + sanitized body HTML
  const parser = new DOMParser();
  const parsedDoc = parser.parseFromString(rawHtml, 'text/html');
  const styleTexts = Array.from(parsedDoc.querySelectorAll('style'))
    .map((s) => s.textContent || '')
    .filter(Boolean);
  const safeBody = DOMPurify.sanitize(parsedDoc.body.innerHTML, {
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed'],
  });

  const stage = createOffscreenStage(printableWidthPx);
  try {
    const scopeId = `tm-pf-${Math.random().toString(36).slice(2, 8)}`;
    stage.id = scopeId;
    stage.style.width = `${printableWidthPx}px`;
    stage.style.padding = '0';
    stage.style.background = '#ffffff';
    stage.style.color = '#000000';

    const baseStyle = document.createElement('style');
    baseStyle.textContent = `
      #${scopeId} {
        font-family: "Times New Roman", "Be Vietnam Pro", Arial, serif;
        font-size: 13pt;
        line-height: 1.45;
        color: #000000;
        background: #ffffff;
        box-sizing: border-box;
      }
      #${scopeId} *, #${scopeId} *::before, #${scopeId} *::after {
        box-sizing: border-box;
      }
      #${scopeId} table {
        max-width: 100%;
        border-collapse: collapse;
      }
      #${scopeId} img {
        max-width: 100%;
        height: auto;
      }
      #${scopeId} pre {
        white-space: pre-wrap;
        word-break: break-word;
      }
    `;
    stage.appendChild(baseStyle);

    if (styleTexts.length > 0) {
      const userStyle = document.createElement('style');
      // Neutralize body padding/max-width so margins aren't doubled inside printable stage
      userStyle.textContent = styleTexts
        .join('\n')
        .replace(/@page\s*\{[^}]*\}/gi, '')
        .replace(/\bbody\b/gi, `#${scopeId}`);
      stage.appendChild(userStyle);
    }

    const contentWrap = document.createElement('div');
    contentWrap.innerHTML = safeBody;
    stage.appendChild(contentWrap);

    await waitForImagesAndFonts(stage);

    const canvas = await html2canvas(stage, {
      backgroundColor: '#ffffff',
      scale: 2,
      useCORS: true,
      logging: false,
      windowWidth: printableWidthPx,
    });

    const pdfDoc = await PDFDocument.create();
    pdfDoc.setTitle(title);
    pdfDoc.setCreator('TM Document Print-Fidelity Engine');

    await appendTallCanvasToPdf(pdfDoc, canvas, pagePt.w, pagePt.h, marginsPt);
    canvas.width = 0;
    canvas.height = 0;

    const pdfBytes = await pdfDoc.save();
    return new Blob([pdfBytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' });
  } finally {
    stage.remove();
  }
}

function parseCsvMatrix(csvText: string): string[][] {
  const clean = csvText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const firstLine = clean.split('\n')[0] || '';
  const commaCount = (firstLine.match(/,/g) || []).length;
  const semiCount = (firstLine.match(/;/g) || []).length;
  const delimiter = semiCount > commaCount ? ';' : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n') {
      row.push(cell.trim());
      if (row.some((v) => v !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((v) => v !== '')) rows.push(row);
  return rows;
}

/**
 * Builds clean, print-ready standalone HTML for non-DOCX/XLSX text formats (HTML, MD, CSV, JSON, XML, TXT)
 * preserving original structure, formatting, indentation, and styling without injecting unwanted headers.
 */
export function buildPrintHtmlFromTextFormat(
  rawText: string,
  format: FormatId,
  title = 'document'
): { html: string; orientation: 'portrait' | 'landscape' } {
  if (format === 'html') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(rawHtmlWithFallback(rawText), 'text/html');
    const styles = Array.from(doc.querySelectorAll('style'))
      .map((s) => `<style>${s.textContent || ''}</style>`)
      .join('\n');
    const safeBody = DOMPurify.sanitize(doc.body.innerHTML, {
      FORBID_TAGS: ['script', 'iframe', 'object', 'embed'],
    });
    const html = `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  ${styles}
  <style>
    @media print { * { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
  </style>
</head>
<body>${safeBody}</body>
</html>`;
    return { html, orientation: 'portrait' };
  }

  if (format === 'md') {
    const stripped = rawText.replace(/^---\s*\n[\s\S]*?\n---\s*\n/, '');
    const renderedBody = DOMPurify.sanitize(marked.parse(stripped, { async: false, gfm: true }) as string, {
      FORBID_TAGS: ['script', 'iframe', 'object', 'embed'],
    });
    const html = `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page { size: A4 portrait; margin: 16mm; }
    body { font-family: "Be Vietnam Pro", "Segoe UI", Arial, sans-serif; font-size: 11pt; line-height: 1.55; color: #111827; background: #ffffff; margin: 0; }
    h1, h2, h3, h4 { color: #0f172a; margin: 14pt 0 6pt; line-height: 1.3; }
    h1 { font-size: 18pt; border-bottom: 1px solid #cbd5e1; padding-bottom: 4pt; }
    h2 { font-size: 14pt; }
    h3 { font-size: 12pt; }
    p { margin: 0 0 8pt; }
    ul, ol { margin: 0 0 8pt; padding-left: 18pt; }
    li { margin-bottom: 3pt; }
    blockquote { margin: 8pt 0; padding: 6pt 10pt; border-left: 3px solid #64748b; background: #f8fafc; color: #334155; }
    code { font-family: "JetBrains Mono", Consolas, monospace; font-size: 9.5pt; background: #f1f5f9; padding: 1px 4px; border-radius: 3px; }
    pre { font-family: "JetBrains Mono", Consolas, monospace; font-size: 9pt; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 4px; padding: 8pt; overflow-wrap: break-word; white-space: pre-wrap; }
    pre code { background: none; padding: 0; }
    table { width: 100%; border-collapse: collapse; margin: 10pt 0; font-size: 10pt; }
    th, td { border: 1px solid #cbd5e1; padding: 5pt 7pt; text-align: left; vertical-align: top; }
    th { background: #f1f5f9; font-weight: 700; }
    hr { border: none; border-top: 1px solid #cbd5e1; margin: 12pt 0; }
  </style>
</head>
<body>${renderedBody}</body>
</html>`;
    return { html, orientation: 'portrait' };
  }

  if (format === 'csv') {
    const matrix = parseCsvMatrix(rawText);
    const maxCols = matrix.reduce((m, r) => Math.max(m, r.length), 1);
    const orientation: 'portrait' | 'landscape' = maxCols >= 7 ? 'landscape' : 'portrait';
    const [header, ...bodyRows] = matrix;
    const thead = header
      ? `<thead><tr>${Array.from({ length: maxCols }, (_, c) => `<th>${escapeHtml(header[c] || '')}</th>`).join('')}</tr></thead>`
      : '';
    const tbody = `<tbody>${bodyRows
      .map(
        (r) =>
          `<tr>${Array.from({ length: maxCols }, (_, c) => `<td>${escapeHtml(r[c] || '')}</td>`).join('')}</tr>`
      )
      .join('')}</tbody>`;

    const html = `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page { size: A4 ${orientation}; margin: 12mm; }
    body { font-family: "Be Vietnam Pro", Arial, sans-serif; font-size: 9.5pt; color: #0f172a; background: #ffffff; margin: 0; }
    table { width: 100%; border-collapse: collapse; table-layout: auto; }
    th, td { border: 0.75px solid #94a3b8; padding: 4pt 6pt; text-align: left; vertical-align: top; word-break: break-word; white-space: pre-wrap; }
    th { background: #f1f5f9; font-weight: 700; }
  </style>
</head>
<body><table>${thead}${tbody}</table></body>
</html>`;
    return { html, orientation };
  }

  if (format === 'json' || format === 'xml') {
    let display = rawText;
    if (format === 'json') {
      try {
        display = JSON.stringify(JSON.parse(rawText), null, 2);
      } catch {
        display = rawText;
      }
    }
    const html = `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    body { font-family: "JetBrains Mono", Consolas, "Courier New", monospace; font-size: 9.5pt; line-height: 1.45; color: #0f172a; background: #ffffff; margin: 0; }
    pre { margin: 0; white-space: pre-wrap; word-break: break-word; }
  </style>
</head>
<body><pre>${escapeHtml(display)}</pre></body>
</html>`;
    return { html, orientation: 'portrait' };
  }

  // Plain text (.txt): preserve exact spacing, indentation, and line breaks verbatim!
  const html = `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page { size: A4 portrait; margin: 18mm; }
    body { font-family: "Times New Roman", "Be Vietnam Pro", serif; font-size: 12pt; line-height: 1.5; color: #000000; background: #ffffff; margin: 0; }
    pre { font-family: inherit; font-size: inherit; line-height: inherit; margin: 0; white-space: pre-wrap; word-break: break-word; }
  </style>
</head>
<body><pre>${escapeHtml(rawText)}</pre></body>
</html>`;
  return { html, orientation: 'portrait' };
}

function rawHtmlWithFallback(raw: string): string {
  return /<html[\s>]/i.test(raw) ? raw : `<!doctype html><html><body>${raw}</body></html>`;
}

/**
 * Converts a File directly to PDF with 100% print fidelity (no reformatting, no VN profile injection, no cell truncation).
 */
export async function convertFileToPdfPrintFidelity(
  file: File,
  opts?: {
    forcedFormat?: FormatId;
    orientation?: 'auto' | 'portrait' | 'landscape';
  }
): Promise<RenderResult> {
  const fmt = opts?.forcedFormat || detectFormatFromFilename(file.name);
  const baseName = slugifyBaseName(file.name);
  const title = file.name.replace(/\.[^.]+$/, '');

  if (fmt === 'pdf') {
    return {
      blob: new Blob([await file.arrayBuffer()], { type: 'application/pdf' }),
      filename: `${baseName}.pdf`,
      mime: 'application/pdf',
    };
  }

  if (fmt === 'docx') {
    const blob = await renderDocxBufferToPdf(await file.arrayBuffer(), title);
    return { blob, filename: `${baseName}.pdf`, mime: 'application/pdf' };
  }

  if (fmt === 'xlsx') {
    const blob = await renderXlsxBufferToPdf(
      await file.arrayBuffer(),
      title,
      opts?.orientation || 'auto'
    );
    return { blob, filename: `${baseName}.pdf`, mime: 'application/pdf' };
  }

  const text = await file.text();
  return convertTextToPdfPrintFidelity(text, fmt, title, opts);
}

/**
 * Converts text content (HTML, Markdown, CSV, JSON, XML, TXT) directly to Print-Fidelity PDF.
 */
export async function convertTextToPdfPrintFidelity(
  text: string,
  format: FormatId,
  title = 'tai-lieu',
  opts?: { orientation?: 'auto' | 'portrait' | 'landscape' }
): Promise<RenderResult> {
  const baseName = slugifyBaseName(title);
  const built = buildPrintHtmlFromTextFormat(text, format, title);
  const finalOrientation =
    opts?.orientation && opts.orientation !== 'auto' ? opts.orientation : built.orientation;

  const blob = await renderHtmlToPrintFidelityPdf(built.html, title, {
    orientation: finalOrientation,
    marginsMm:
      format === 'csv'
        ? { top: 12, right: 12, bottom: 12, left: 12 }
        : { top: 15, right: 15, bottom: 15, left: 15 },
    preserveRawStyles: format === 'html',
  });
  return { blob, filename: `${baseName}.pdf`, mime: 'application/pdf' };
}

/**
 * Builds standalone print-ready HTML for live print preview or native browser Print-to-PDF.
 */
export async function buildPrintFidelityHtmlForSource(source: {
  file?: File | null;
  text?: string;
  format: FormatId;
  title?: string;
}): Promise<{ html: string; orientation: 'portrait' | 'landscape' }> {
  if (source.file) {
    const fmt = detectFormatFromFilename(source.file.name);
    const title = source.file.name.replace(/\.[^.]+$/, '');
    if (fmt === 'docx') {
      return renderDocxBufferToStandaloneHtml(await source.file.arrayBuffer(), title);
    }
    if (fmt === 'xlsx') {
      const bundle = await renderXlsxToPrintHtml(await source.file.arrayBuffer(), title);
      return {
        html: bundle.fullHtml,
        orientation: bundle.sheets[0]?.orientation || 'portrait',
      };
    }
    const txt = await source.file.text();
    return buildPrintHtmlFromTextFormat(txt, fmt, title);
  }

  return buildPrintHtmlFromTextFormat(source.text || '', source.format, source.title || 'Preview');
}

/**
 * Opens the browser's native Print dialog (allowing 100% vector "Save as PDF") via a hidden iframe
 * without ever calling `window.open`.
 */
export function openNativePrintDialogForHtml(html: string): void {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '1px';
  iframe.style.height = '1px';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  document.body.appendChild(iframe);

  const cleanup = () => {
    window.setTimeout(() => {
      iframe.remove();
    }, 1000);
  };

  iframe.onload = () => {
    window.setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        cleanup();
      }
    }, 350);
  };

  iframe.srcdoc = html;
}

/**
 * Handles high-fidelity direct conversions across ALL formats when preserving original formatting
 * (without lossy DocModel stripping or unwanted VN administrative profile overrides).
 * Returns `null` for combinations that should fall through to `parseFileToDocModel -> renderDocModel`.
 */
export async function convertSourcePreservingFormat(source: {
  file?: File | null;
  text?: string;
  sourceFormat: FormatId;
  targetFormat: FormatId;
  title?: string;
  orientation?: 'auto' | 'portrait' | 'landscape';
}): Promise<RenderResult | null> {
  const { file, text, sourceFormat, targetFormat, orientation = 'auto' } = source;
  const title = source.title || (file ? file.name.replace(/\.[^.]+$/, '') : 'tai-lieu');
  const baseName = slugifyBaseName(title);

  // 1. ANY format -> PDF (Print-Fidelity!)
  if (targetFormat === 'pdf') {
    if (file) {
      return convertFileToPdfPrintFidelity(file, { forcedFormat: sourceFormat, orientation });
    }
    return convertTextToPdfPrintFidelity(text || '', sourceFormat, title, { orientation });
  }

  // 2. Same binary Office format untouched (preserve 100% verbatim)
  if (file && sourceFormat === targetFormat && (sourceFormat === 'docx' || sourceFormat === 'xlsx')) {
    const buf = await file.arrayBuffer();
    const mime =
      sourceFormat === 'docx'
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    return {
      blob: new Blob([buf], { type: mime }),
      filename: `${baseName}.${sourceFormat}`,
      mime,
    };
  }

  // 3. DOCX -> HTML (direct docx-preview layout-preserving HTML)
  if (file && sourceFormat === 'docx' && targetFormat === 'html') {
    const { html } = await renderDocxBufferToStandaloneHtml(await file.arrayBuffer(), title);
    return {
      blob: new Blob([html], { type: 'text/html;charset=utf-8' }),
      filename: `${baseName}.html`,
      mime: 'text/html',
      previewText: html,
    };
  }

  // 4. XLSX -> HTML / CSV / JSON (direct faithful OOXML without smart-prose reformatting)
  if (file && sourceFormat === 'xlsx') {
    const buf = await file.arrayBuffer();
    const bundle = await renderXlsxToPrintHtml(buf, title);

    if (targetFormat === 'html') {
      return {
        blob: new Blob([bundle.fullHtml], { type: 'text/html;charset=utf-8' }),
        filename: `${baseName}.html`,
        mime: 'text/html',
        previewText: bundle.fullHtml,
      };
    }

    if (targetFormat === 'csv') {
      const esc = (s: string) => `"${String(s ?? '').replace(/"/g, '""')}"`;
      const primaryRows = bundle.sheets[0]?.rawRows || [];
      const csv = primaryRows.map((r) => r.map(esc).join(',')).join('\n');
      return {
        blob: new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }),
        filename: `${baseName}.csv`,
        mime: 'text/csv',
        previewText: csv,
      };
    }

    if (targetFormat === 'json') {
      const jsonObj =
        bundle.sheets.length === 1
          ? rowsToSmartJson(bundle.sheets[0].rawRows)
          : Object.fromEntries(bundle.sheets.map((s) => [s.name, rowsToSmartJson(s.rawRows)]));
      const jsonStr = JSON.stringify(jsonObj, null, 2);
      return {
        blob: new Blob([jsonStr], { type: 'application/json;charset=utf-8' }),
        filename: `${baseName}.json`,
        mime: 'application/json',
        previewText: jsonStr,
      };
    }
  }

  // 5. CSV -> XLSX / HTML / JSON (no fake H2 heading row injected!)
  if (sourceFormat === 'csv') {
    const rawCsv = file ? await file.text() : text || '';
    const matrix = parseCsvMatrix(rawCsv);

    if (targetFormat === 'xlsx') {
      const { exportSheetsToXlsx } = await import('@/shared/excel/excel-tools');
      const blob = await exportSheetsToXlsx([{ name: 'Sheet1', rows: matrix }]);
      return {
        blob,
        filename: `${baseName}.xlsx`,
        mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      };
    }

    if (targetFormat === 'html') {
      const { html } = buildPrintHtmlFromTextFormat(rawCsv, 'csv', title);
      return {
        blob: new Blob([html], { type: 'text/html;charset=utf-8' }),
        filename: `${baseName}.html`,
        mime: 'text/html',
        previewText: html,
      };
    }

    if (targetFormat === 'json') {
      const jsonStr = JSON.stringify(rowsToSmartJson(matrix), null, 2);
      return {
        blob: new Blob([jsonStr], { type: 'application/json;charset=utf-8' }),
        filename: `${baseName}.json`,
        mime: 'application/json',
        previewText: jsonStr,
      };
    }
  }

  // 6. Markdown -> HTML (full GFM bold/italic/code/tables via marked)
  if (sourceFormat === 'md' && targetFormat === 'html') {
    const rawMd = file ? await file.text() : text || '';
    const { html } = buildPrintHtmlFromTextFormat(rawMd, 'md', title);
    return {
      blob: new Blob([html], { type: 'text/html;charset=utf-8' }),
      filename: `${baseName}.html`,
      mime: 'text/html',
      previewText: html,
    };
  }

  // 7. JSON / XML / TXT -> HTML or TXT verbatim
  if (sourceFormat === 'json' || sourceFormat === 'xml' || sourceFormat === 'txt') {
    const raw = file ? await file.text() : text || '';
    if (targetFormat === 'html') {
      const { html } = buildPrintHtmlFromTextFormat(raw, sourceFormat, title);
      return {
        blob: new Blob([html], { type: 'text/html;charset=utf-8' }),
        filename: `${baseName}.html`,
        mime: 'text/html',
        previewText: html,
      };
    }
    if (targetFormat === 'txt') {
      return {
        blob: new Blob([raw], { type: 'text/plain;charset=utf-8' }),
        filename: `${baseName}.txt`,
        mime: 'text/plain',
        previewText: raw,
      };
    }
  }

  return null;
}

function rowsToSmartJson(rows: string[][]): Record<string, string>[] | string[][] {
  if (rows.length < 2) return rows;
  const header = rows[0];
  const nonEmptyHeaders = header.filter((h) => h.trim().length > 0);
  const uniqueHeaders = new Set(nonEmptyHeaders.map((h) => h.trim()));
  // Only map to keyed objects if row 0 looks like a clean header row
  if (nonEmptyHeaders.length >= Math.max(1, header.length - 1) && uniqueHeaders.size === nonEmptyHeaders.length) {
    return rows.slice(1).map((r) => {
      const obj: Record<string, string> = {};
      header.forEach((h, idx) => {
        const key = h.trim() || `col_${idx + 1}`;
        obj[key] = r[idx] ?? '';
      });
      return obj;
    });
  }
  return rows;
}
