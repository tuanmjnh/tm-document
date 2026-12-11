import type {
  Align,
  Block,
  DocModel,
  Inline,
  Mark,
  TableCell,
  TableRow,
} from '@/shared/docmodel/schema';

export interface PdfRawTextSpan {
  text: string;
  x: number; // left X in PDF points (origin top-left after viewport transform)
  y: number; // top Y in PDF points (origin top-left)
  width: number;
  height: number;
  fontSizePt: number;
  fontName?: string;
  bold?: boolean;
  italic?: boolean;
}

export interface PdfVectorSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface PdfFilledRect {
  x: number;
  y: number;
  width: number;
  height: number;
  colorHex: string; // e.g. "#1B365D"
}

export interface ExtractedPdfPageData {
  pageNumber: number;
  widthPt: number;
  heightPt: number;
  spans: PdfRawTextSpan[];
  hLines: PdfVectorSegment[];
  vLines: PdfVectorSegment[];
  filledRects: PdfFilledRect[];
  /** Number of raster image paint ops on the page */
  imageOpCount?: number;
  /** True when the page uses PDF text render mode 3 (invisible OCR text over a scanned image) */
  hasInvisibleTextLayer?: boolean;
}

export interface PdfParseOptions {
  /** Optional 1-based page range string such as "1-5, 8". Empty = all pages. */
  pageRange?: string;
  /** Maximum pages to parse in a single pass (default: 60). */
  maxPages?: number;
}

export interface PdfParseMeta {
  totalPages: number;
  parsedPages: number;
  avgCharsPerPage: number;
  isScannedLikely: boolean;
  /** True when the PDF has an embedded OCR text layer with garbled/corrupted characters */
  isGarbledOcrLikely: boolean;
  /** True when the PDF uses invisible text (renderMode=3) over scanned page images */
  hasInvisibleOcrLayer: boolean;
  /** Estimated fraction (0..1) of tokens exhibiting scanner-OCR corruption */
  ocrNoiseRatio: number;
  detectedTables: number;
}

export interface PdfParseOutput {
  model: DocModel;
  pdfMeta: PdfParseMeta;
}

const PT_TO_MM = 25.4 / 72;

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function rgbToHex(r: number, g: number, b: number): string {
  const scale = r <= 1 && g <= 1 && b <= 1 ? 255 : 1;
  const toByte = (v: number) =>
    clamp(Math.round(v * scale), 0, 255)
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
}

function isWhiteOrNearWhiteHex(hex: string): boolean {
  const clean = hex.replace(/^#/, '');
  if (clean.length !== 6) return true;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return r >= 250 && g >= 250 && b >= 250;
}

function normalizePdfFontFamily(rawFontName?: string): string {
  if (!rawFontName) return 'Times New Roman';
  const cleaned = rawFontName.replace(/^[A-Z]{6}\+/, '').toLowerCase();
  if (cleaned.includes('times') || cleaned.includes('serif') || cleaned.includes('cambria') || cleaned.includes('georgia')) {
    return 'Times New Roman';
  }
  if (cleaned.includes('calibri')) return 'Calibri';
  if (cleaned.includes('arial') || cleaned.includes('helvetica') || cleaned.includes('sans') || cleaned.includes('inter') || cleaned.includes('roboto')) {
    return 'Arial';
  }
  if (cleaned.includes('courier') || cleaned.includes('mono') || cleaned.includes('consolas')) {
    return 'Courier New';
  }
  return 'Times New Roman';
}

function inferStyleMarks(span: PdfRawTextSpan): Mark[] | undefined {
  const marks: Mark[] = [];
  const fn = (span.fontName || '').toLowerCase();
  const isBold =
    span.bold ??
    /(bold|black|heavy|semibold|demibold|medium|bd\b|-b\b|,bold)/i.test(fn);
  const isItalic =
    span.italic ?? /(italic|oblique|slant|-it\b|,italic|bi\b)/i.test(fn);
  if (isBold) marks.push('bold');
  if (isItalic) marks.push('italic');
  return marks.length > 0 ? marks : undefined;
}

interface VisualLine {
  y: number;
  bottom: number;
  left: number;
  right: number;
  fontSizePt: number;
  spans: PdfRawTextSpan[];
}

function groupSpansIntoVisualLines(spans: PdfRawTextSpan[]): VisualLine[] {
  const clean = spans.filter((s) => s.text.replace(/\s+/g, '').length > 0);
  if (clean.length === 0) return [];

  const sorted = [...clean].sort((a, b) => a.y - b.y || a.x - b.x);
  const lines: VisualLine[] = [];

  for (const sp of sorted) {
    const tol = Math.max(3, sp.fontSizePt * 0.45);
    const match = lines.find((ln) => Math.abs(ln.y - sp.y) <= tol);
    if (match) {
      match.spans.push(sp);
      match.y = Math.min(match.y, sp.y);
      match.bottom = Math.max(match.bottom, sp.y + Math.max(sp.height, sp.fontSizePt));
      match.left = Math.min(match.left, sp.x);
      match.right = Math.max(match.right, sp.x + sp.width);
      match.fontSizePt = Math.max(match.fontSizePt, sp.fontSizePt);
    } else {
      lines.push({
        y: sp.y,
        bottom: sp.y + Math.max(sp.height, sp.fontSizePt),
        left: sp.x,
        right: sp.x + sp.width,
        fontSizePt: sp.fontSizePt || 11,
        spans: [sp],
      });
    }
  }

  for (const ln of lines) {
    ln.spans.sort((a, b) => a.x - b.x);
  }
  lines.sort((a, b) => a.y - b.y);
  return lines;
}

function mergeSpansToInlines(spans: PdfRawTextSpan[]): Inline[] {
  if (spans.length === 0) return [];
  const sorted = [...spans].sort((a, b) => a.x - b.x);
  const rawNodes: Array<{ text: string; marks?: Mark[] }> = [];

  for (let i = 0; i < sorted.length; i++) {
    const sp = sorted[i];
    const marks = inferStyleMarks(sp);
    let prefix = '';
    if (i > 0) {
      const prev = sorted[i - 1];
      const gap = sp.x - (prev.x + prev.width);
      const avgCharW = Math.max(2.5, (sp.fontSizePt || 11) * 0.24);
      const prevEndsSpace = /\s$/.test(prev.text);
      const curStartsSpace = /^\s/.test(sp.text);
      if (gap > avgCharW && !prevEndsSpace && !curStartsSpace) {
        prefix = ' ';
      }
    }

    const piece = `${prefix}${sp.text}`;
    const last = rawNodes[rawNodes.length - 1];
    const lastMarksKey = (last?.marks || []).join(',');
    const curMarksKey = (marks || []).join(',');
    if (last && lastMarksKey === curMarksKey) {
      last.text += piece;
    } else {
      rawNodes.push({ text: piece, marks });
    }
  }

  return rawNodes
    .map((n) => ({
      type: 'text' as const,
      text: n.text.replace(/[ \t]{2,}/g, ' '),
      ...(n.marks ? { marks: n.marks } : {}),
    }))
    .filter((n) => n.text.length > 0);
}

function linesToMultiLineInlines(lines: VisualLine[]): Inline[] {
  const out: Inline[] = [];
  lines.forEach((ln, idx) => {
    const inlines = mergeSpansToInlines(ln.spans);
    if (inlines.length === 0) return;
    if (out.length > 0 && idx > 0) {
      out.push({ type: 'break' });
    }
    out.push(...inlines);
  });
  return out;
}

function linePlainText(ln: VisualLine): string {
  return mergeSpansToInlines(ln.spans)
    .map((n) => (n.type === 'text' ? n.text : ''))
    .join('')
    .trim();
}

function inferAlignmentFromBox(
  lineLeft: number,
  lineRight: number,
  boxLeft: number,
  boxRight: number
): Align {
  const boxWidth = Math.max(20, boxRight - boxLeft);
  const lineWidth = Math.max(1, lineRight - lineLeft);
  const leftGap = Math.max(0, lineLeft - boxLeft);
  const rightGap = Math.max(0, boxRight - lineRight);

  if (lineWidth < boxWidth * 0.82) {
    if (Math.abs(leftGap - rightGap) <= Math.max(12, boxWidth * 0.08) && leftGap > 10) {
      return 'center';
    }
    if (rightGap <= Math.max(10, boxWidth * 0.06) && leftGap > boxWidth * 0.22) {
      return 'right';
    }
  }
  return 'left';
}

function clusterSortedCoords(values: number[], tol = 3.5): number[] {
  if (values.length === 0) return [];
  const sorted = [...values].sort((a, b) => a - b);
  const clusters: number[][] = [[sorted[0]]];
  for (let i = 1; i < sorted.length; i++) {
    const cur = clusters[clusters.length - 1];
    if (sorted[i] - cur[cur.length - 1] <= tol) {
      cur.push(sorted[i]);
    } else {
      clusters.push([sorted[i]]);
    }
  }
  return clusters.map((c) => c.reduce((s, v) => s + v, 0) / c.length);
}

interface DetectedBorderedTable {
  top: number;
  bottom: number;
  left: number;
  right: number;
  xCols: number[];
  yRows: number[];
  isCallout: boolean;
}

/**
 * Finds real bordered tables & shaded callout boxes from PDF vector grid lines / rectangles.
 */
function detectBorderedTablesOnPage(page: ExtractedPdfPageData): DetectedBorderedTable[] {
  const results: DetectedBorderedTable[] = [];

  // Filter long horizontal & vertical strokes
  const hLines = page.hLines.filter((l) => Math.abs(l.x2 - l.x1) >= 40);
  const vLines = page.vLines.filter((l) => Math.abs(l.y2 - l.y1) >= 14);

  if (hLines.length >= 2 && vLines.length >= 2) {
    // Group overlapping horizontal/vertical segments into connected table regions by Y interval
    const vBounds = vLines.map((v) => ({
      x: (v.x1 + v.x2) / 2,
      yMin: Math.min(v.y1, v.y2),
      yMax: Math.max(v.y1, v.y2),
    }));

    // Merge Y-intervals of vertical lines that overlap
    const sortedV = [...vBounds].sort((a, b) => a.yMin - b.yMin);
    const regions: Array<{ yMin: number; yMax: number; vLines: typeof vBounds }> = [];
    for (const v of sortedV) {
      const target = regions.find((r) => v.yMin <= r.yMax + 8 && v.yMax >= r.yMin - 8);
      if (target) {
        target.yMin = Math.min(target.yMin, v.yMin);
        target.yMax = Math.max(target.yMax, v.yMax);
        target.vLines.push(v);
      } else {
        regions.push({ yMin: v.yMin, yMax: v.yMax, vLines: [v] });
      }
    }

    for (const reg of regions) {
      const xCols = clusterSortedCoords(
        reg.vLines.map((v) => v.x),
        4
      );
      if (xCols.length < 2) continue;

      const regLeft = xCols[0];
      const regRight = xCols[xCols.length - 1];
      if (regRight - regLeft < 60) continue;

      const matchingH = hLines.filter((h) => {
        const y = (h.y1 + h.y2) / 2;
        const hxMin = Math.min(h.x1, h.x2);
        const hxMax = Math.max(h.x1, h.x2);
        return (
          y >= reg.yMin - 6 &&
          y <= reg.yMax + 6 &&
          hxMax > regLeft + 10 &&
          hxMin < regRight - 10
        );
      });

      const yRows = clusterSortedCoords(
        [reg.yMin, reg.yMax, ...matchingH.map((h) => (h.y1 + h.y2) / 2)],
        4
      );

      if (yRows.length >= 2 && (xCols.length >= 3 || yRows.length >= 3)) {
        results.push({
          top: yRows[0],
          bottom: yRows[yRows.length - 1],
          left: regLeft,
          right: regRight,
          xCols,
          yRows,
          isCallout: xCols.length === 2 && yRows.length === 2,
        });
      }
    }
  }

  // Also detect single-cell shaded callout boxes (like letterhead banners with background fill)
  for (const rect of page.filledRects) {
    if (isWhiteOrNearWhiteHex(rect.colorHex)) continue;
    if (rect.width < page.widthPt * 0.45 || rect.height < 28 || rect.height > page.heightPt * 0.45) {
      continue;
    }
    const overlapsExisting = results.some(
      (t) =>
        rect.y < t.bottom - 4 &&
        rect.y + rect.height > t.top + 4 &&
        rect.x < t.right - 4 &&
        rect.x + rect.width > t.left + 4
    );
    if (overlapsExisting) continue;

    // Ensure there is actual text inside this shaded rectangle
    const insideCount = page.spans.filter(
      (s) =>
        s.x >= rect.x - 4 &&
        s.x <= rect.x + rect.width + 4 &&
        s.y >= rect.y - 4 &&
        s.y <= rect.y + rect.height + 4
    ).length;
    if (insideCount >= 2) {
      results.push({
        top: rect.y,
        bottom: rect.y + rect.height,
        left: rect.x,
        right: rect.x + rect.width,
        xCols: [rect.x, rect.x + rect.width],
        yRows: [rect.y, rect.y + rect.height],
        isCallout: true,
      });
    }
  }

  results.sort((a, b) => a.top - b.top);
  return results;
}

function findCellBgColor(
  rect: { x1: number; y1: number; x2: number; y2: number },
  filledRects: PdfFilledRect[]
): string | undefined {
  const cx = (rect.x1 + rect.x2) / 2;
  const cy = (rect.y1 + rect.y2) / 2;
  for (let i = filledRects.length - 1; i >= 0; i--) {
    const f = filledRects[i];
    if (isWhiteOrNearWhiteHex(f.colorHex)) continue;
    if (cx >= f.x - 2 && cx <= f.x + f.width + 2 && cy >= f.y - 2 && cy <= f.y + f.height + 2) {
      return f.colorHex;
    }
  }
  return undefined;
}

function hasVerticalDividerBetween(
  x: number,
  yTop: number,
  yBot: number,
  vLines: PdfVectorSegment[]
): boolean {
  const rowH = Math.max(4, yBot - yTop);
  return vLines.some((v) => {
    const vx = (v.x1 + v.x2) / 2;
    if (Math.abs(vx - x) > 4.5) return false;
    const vyMin = Math.min(v.y1, v.y2);
    const vyMax = Math.max(v.y1, v.y2);
    const overlap = Math.min(vyMax, yBot) - Math.max(vyMin, yTop);
    return overlap >= rowH * 0.45;
  });
}

function buildTableBlockFromDetectedGrid(
  grid: DetectedBorderedTable,
  page: ExtractedPdfPageData
): Block | null {
  const numCols = grid.xCols.length - 1;
  const numRows = grid.yRows.length - 1;
  if (numCols < 1 || numRows < 1) return null;

  const columnWidthsMm = [];
  for (let c = 0; c < numCols; c++) {
    columnWidthsMm.push(Math.round((grid.xCols[c + 1] - grid.xCols[c]) * PT_TO_MM * 10) / 10);
  }

  const rows: TableRow[] = [];

  for (let r = 0; r < numRows; r++) {
    const yTop = grid.yRows[r];
    const yBot = grid.yRows[r + 1];
    if (yBot - yTop < 4) continue;

    // Detect merged horizontal cells (colSpan) by checking whether an internal vertical divider exists
    const cells: TableCell[] = [];
    let c = 0;
    while (c < numCols) {
      let span = 1;
      while (
        c + span < numCols &&
        !grid.isCallout &&
        !hasVerticalDividerBetween(grid.xCols[c + span], yTop, yBot, page.vLines)
      ) {
        span++;
      }

      const x1 = grid.xCols[c];
      const x2 = grid.xCols[c + span];
      const cellSpans = page.spans.filter((sp) => {
        const cx = sp.x + Math.min(sp.width * 0.35, 6);
        const cy = sp.y + Math.max(sp.height, sp.fontSizePt) * 0.45;
        return cx >= x1 - 3 && cx <= x2 + 3 && cy >= yTop - 3 && cy <= yBot + 3;
      });

      const cellLines = groupSpansIntoVisualLines(cellSpans);
      const inlines = linesToMultiLineInlines(cellLines);
      const bgColor = findCellBgColor({ x1, y1: yTop, x2, y2: yBot }, page.filledRects);

      let align: Align = 'left';
      if (cellLines.length > 0 && cellLines.length <= 3) {
        const minL = Math.min(...cellLines.map((l) => l.left));
        const maxR = Math.max(...cellLines.map((l) => l.right));
        align = inferAlignmentFromBox(minL, maxR, x1, x2);
      }

      const allBold =
        inlines.length > 0 &&
        inlines.every((n) => n.type !== 'text' || !n.text.trim() || Boolean(n.marks?.includes('bold')));

      const isHeaderCell =
        !grid.isCallout &&
        r === 0 &&
        (Boolean(bgColor) || allBold);

      cells.push({
        content: inlines.length > 0 ? inlines : [{ type: 'text', text: '' }],
        ...(isHeaderCell ? { header: true } : {}),
        ...(align !== 'left' ? { align } : {}),
        ...(span > 1 ? { colSpan: span } : {}),
        ...(bgColor ? { bgColor } : {}),
      });
      c += span;
    }

    const rowHasAnyText = cells.some((cell) =>
      cell.content.some((n) => n.type === 'text' && n.text.trim().length > 0)
    );
    if (rowHasAnyText || grid.isCallout) {
      rows.push({ cells });
    }
  }

  if (rows.length === 0) return null;

  return {
    type: 'table',
    rows,
    columnWidthsMm,
    borders: grid.isCallout ? 'outer' : 'all',
  };
}

/**
 * Detects borderless 2-column blocks (e.g., Quốc hiệu/Tiêu ngữ or Commercial Terms + Signature)
 * or borderless columnar tables from free visual lines outside bordered tables.
 */
function buildFreeBlocksFromVisualLines(
  lines: VisualLine[],
  pageLeft: number,
  pageRight: number,
  bodyFontSizePt: number
): Block[] {
  const blocks: Block[] = [];
  const pageWidth = Math.max(100, pageRight - pageLeft);
  const midX = pageLeft + pageWidth * 0.48;

  let i = 0;
  while (i < lines.length) {
    // Check if consecutive lines form a clean 2-column split (e.g., Terms on left + Signature on right)
    const twoColRun: VisualLine[] = [];
    let j = i;
    while (j < lines.length) {
      const ln = lines[j];
      const leftSpans = ln.spans.filter((s) => s.x + s.width <= midX + 24);
      const rightSpans = ln.spans.filter((s) => s.x >= midX - 18);
      const hasClearGap =
        leftSpans.length > 0 &&
        rightSpans.length > 0 &&
        rightSpans[0].x - (leftSpans[leftSpans.length - 1].x + leftSpans[leftSpans.length - 1].width) >= 24;
      if (hasClearGap) {
        twoColRun.push(ln);
        j++;
      } else {
        break;
      }
    }

    if (twoColRun.length >= 2) {
      const leftLines: VisualLine[] = [];
      const rightLines: VisualLine[] = [];
      for (const ln of twoColRun) {
        const lSpans = ln.spans.filter((s) => s.x + s.width <= midX + 24);
        const rSpans = ln.spans.filter((s) => s.x >= midX - 18);
        if (lSpans.length > 0) {
          leftLines.push({
            ...ln,
            spans: lSpans,
            left: lSpans[0].x,
            right: lSpans[lSpans.length - 1].x + lSpans[lSpans.length - 1].width,
          });
        }
        if (rSpans.length > 0) {
          rightLines.push({
            ...ln,
            spans: rSpans,
            left: rSpans[0].x,
            right: rSpans[rSpans.length - 1].x + rSpans[rSpans.length - 1].width,
          });
        }
      }
      const rightMinL = rightLines.length ? Math.min(...rightLines.map((l) => l.left)) : midX;
      const rightMaxR = rightLines.length ? Math.max(...rightLines.map((l) => l.right)) : pageRight;
      const rightAlign = inferAlignmentFromBox(rightMinL, rightMaxR, midX, pageRight);
      const halfMm = Math.round((pageWidth / 2) * PT_TO_MM * 10) / 10;

      blocks.push({
        type: 'table',
        borders: 'none',
        columnWidthsMm: [halfMm, halfMm],
        rows: [
          {
            cells: [
              { content: linesToMultiLineInlines(leftLines), align: 'left' },
              { content: linesToMultiLineInlines(rightLines), align: rightAlign === 'left' ? 'center' : rightAlign },
            ],
          },
        ],
      });
      i = j;
      continue;
    }

    // Group wrapped paragraph lines together when vertical gap is normal and alignment/font matches
    const startLn = lines[i];
    const startText = linePlainText(startLn);
    if (!startText) {
      i++;
      continue;
    }

    const startAlign = inferAlignmentFromBox(startLn.left, startLn.right, pageLeft, pageRight);
    const startInlines = mergeSpansToInlines(startLn.spans);
    const isAllBold = startInlines.every(
      (n) => n.type !== 'text' || !n.text.trim() || Boolean(n.marks?.includes('bold'))
    );
    const isBullet = /^([•●▪▸‣\-–—]|\d+[.)])\s+/.test(startText);
    const isHeadingCandidate =
      (startLn.fontSizePt >= bodyFontSizePt * 1.22 && startText.length <= 120) ||
      (isAllBold && startAlign === 'center' && startText.length <= 90 && startText === startText.toUpperCase());

    if (isHeadingCandidate) {
      const level = startLn.fontSizePt >= bodyFontSizePt * 1.45 ? 1 : 2;
      blocks.push({
        type: 'heading',
        level,
        content: startInlines,
      });
      i++;
      continue;
    }

    // Merge consecutive wrapped body lines into a single paragraph
    const paraLines: VisualLine[] = [startLn];
    let k = i + 1;
    while (k < lines.length && !isBullet) {
      const prev = paraLines[paraLines.length - 1];
      const next = lines[k];
      const nextText = linePlainText(next);
      if (!nextText) break;
      const vGap = next.y - prev.bottom;
      const normalGapMax = Math.max(6, prev.fontSizePt * 0.72);
      const nextAlign = inferAlignmentFromBox(next.left, next.right, pageLeft, pageRight);
      const nextIsBullet = /^([•●▪▸‣\-–—]|\d+[.)])\s+/.test(nextText);
      const prevEndedShort = prev.right < pageRight - pageWidth * 0.22;
      const sameFontScale = Math.abs(next.fontSizePt - prev.fontSizePt) <= 1.2;

      if (
        vGap <= normalGapMax &&
        !nextIsBullet &&
        !prevEndedShort &&
        sameFontScale &&
        nextAlign === startAlign &&
        startAlign === 'left'
      ) {
        paraLines.push(next);
        k++;
      } else {
        break;
      }
    }

    const mergedInlines: Inline[] = [];
    paraLines.forEach((pl, pIdx) => {
      const nodes = mergeSpansToInlines(pl.spans);
      if (nodes.length === 0) return;
      if (pIdx > 0 && mergedInlines.length > 0) {
        const lastNode = mergedInlines[mergedInlines.length - 1];
        if (lastNode.type === 'text' && !/\s$/.test(lastNode.text)) {
          lastNode.text += ' ';
        }
      }
      mergedInlines.push(...nodes);
    });

    const firstIndentMm =
      startAlign === 'left' && startLn.left > pageLeft + 14 && startLn.left < pageLeft + 60
        ? Math.round((startLn.left - pageLeft) * PT_TO_MM * 10) / 10
        : 0;

    blocks.push({
      type: 'paragraph',
      content: mergedInlines,
      style: {
        align: startAlign,
        ...(firstIndentMm > 0 ? { firstLineIndentMm: firstIndentMm } : {}),
        fontSizePt: Math.round(startLn.fontSizePt * 2) / 2,
      },
    });
    i = k;
  }

  return blocks;
}

function rowTextSignature(row: TableRow): string {
  return row.cells
    .map((c) =>
      c.content
        .map((n) => (n.type === 'text' ? n.text : ''))
        .join('')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase()
    )
    .join('|');
}

/**
 * Merges consecutive multi-page tables that continue across PDF page boundaries
 * (dropping duplicated repeating table headers automatically so Word/Excel/CSV get ONE clean table!).
 */
function mergeContinuationTablesAcrossPages(blocks: Block[]): Block[] {
  const merged: Block[] = [];
  for (const blk of blocks) {
    if (blk.type === 'table' && blk.borders === 'all' && blk.rows.length > 0) {
      const prev = merged[merged.length - 1];
      if (prev && prev.type === 'table' && prev.borders === 'all' && prev.rows.length > 0) {
        const prevCols = prev.rows[0].cells.reduce((s, c) => s + (c.colSpan || 1), 0);
        const curCols = blk.rows[0].cells.reduce((s, c) => s + (c.colSpan || 1), 0);
        if (prevCols === curCols && prevCols >= 2) {
          const prevHdrSig = rowTextSignature(prev.rows[0]);
          const curHdrSig = rowTextSignature(blk.rows[0]);
          const rowsToAdd =
            prevHdrSig && prevHdrSig === curHdrSig ? blk.rows.slice(1) : blk.rows;
          prev.rows.push(...rowsToAdd);
          continue;
        }
      }
    }
    merged.push(blk);
  }
  return merged;
}

/**
 * Pure deterministic layout reconstruction from extracted PDF page geometry (`spans`, `hLines`, `vLines`, `filledRects`)
 * into a structured, format-preserving `DocModel` (usable in both browser & Node unit tests).
 */
export function reconstructDocModelFromPdfPages(
  pages: ExtractedPdfPageData[],
  title = 'tai-lieu-pdf'
): PdfParseOutput {
  const firstPage = pages[0];
  const widthPt = firstPage?.widthPt || 595.28;
  const heightPt = firstPage?.heightPt || 841.89;
  const isLandscape = widthPt > heightPt * 1.05;

  // Estimate dominant font family, body font size, and page margins across all spans
  const allSpans = pages.flatMap((p) => p.spans.filter((s) => s.text.trim().length > 0));
  const fontSizeFreq = new Map<number, number>();
  const fontFamilyFreq = new Map<string, number>();

  let minX = widthPt * 0.12;
  let maxX = widthPt * 0.88;
  let minY = heightPt * 0.08;
  let maxY = heightPt * 0.92;

  if (allSpans.length > 0) {
    minX = Math.min(...allSpans.map((s) => s.x));
    maxX = Math.max(...allSpans.map((s) => s.x + s.width));
    minY = Math.min(...allSpans.map((s) => s.y));
    maxY = Math.max(...allSpans.map((s) => s.y + Math.max(s.height, s.fontSizePt)));

    for (const sp of allSpans) {
      const sz = Math.round(sp.fontSizePt * 2) / 2;
      fontSizeFreq.set(sz, (fontSizeFreq.get(sz) || 0) + sp.text.length);
      const fam = normalizePdfFontFamily(sp.fontName);
      fontFamilyFreq.set(fam, (fontFamilyFreq.get(fam) || 0) + sp.text.length);
    }
  }

  let bodyFontSizePt = 11;
  let bestSzWeight = -1;
  for (const [sz, w] of fontSizeFreq.entries()) {
    if (w > bestSzWeight && sz >= 8 && sz <= 18) {
      bestSzWeight = w;
      bodyFontSizePt = sz;
    }
  }

  let dominantFont = 'Times New Roman';
  let bestFamWeight = -1;
  for (const [fam, w] of fontFamilyFreq.entries()) {
    if (w > bestFamWeight) {
      bestFamWeight = w;
      dominantFont = fam;
    }
  }

  const marginsMm = {
    left: clamp(Math.round(minX * PT_TO_MM), 10, 35),
    right: clamp(Math.round((widthPt - maxX) * PT_TO_MM), 10, 35),
    top: clamp(Math.round(minY * PT_TO_MM), 10, 35),
    bottom: clamp(Math.round((heightPt - maxY) * PT_TO_MM), 10, 35),
  };

  const rawBlocks: Block[] = [];
  let detectedTables = 0;

  for (const page of pages) {
    const grids = detectBorderedTablesOnPage(page);
    const pageLeft = Math.max(18, Math.min(minX, page.widthPt * 0.14));
    const pageRight = Math.min(page.widthPt - 18, Math.max(maxX, page.widthPt * 0.86));

    // Separate spans inside detected bordered tables vs free flow spans
    const freeSpans = page.spans.filter((sp) => {
      const cx = sp.x + Math.min(sp.width * 0.35, 6);
      const cy = sp.y + Math.max(sp.height, sp.fontSizePt) * 0.45;
      return !grids.some(
        (g) => cx >= g.left - 3 && cx <= g.right + 3 && cy >= g.top - 3 && cy <= g.bottom + 3
      );
    });

    // Interleave free visual lines and bordered table grids in vertical reading order
    const freeLines = groupSpansIntoVisualLines(freeSpans);
    const itemsInOrder: Array<
      | { kind: 'line'; y: number; line: VisualLine }
      | { kind: 'grid'; y: number; grid: DetectedBorderedTable }
    > = [
      ...freeLines.map((line) => ({ kind: 'line' as const, y: line.y, line })),
      ...grids.map((grid) => ({ kind: 'grid' as const, y: grid.top, grid })),
    ].sort((a, b) => a.y - b.y);

    let lineBuffer: VisualLine[] = [];
    const flushLines = () => {
      if (lineBuffer.length === 0) return;
      rawBlocks.push(...buildFreeBlocksFromVisualLines(lineBuffer, pageLeft, pageRight, bodyFontSizePt));
      lineBuffer = [];
    };

    for (const item of itemsInOrder) {
      if (item.kind === 'line') {
        lineBuffer.push(item.line);
      } else {
        flushLines();
        const tblBlock = buildTableBlockFromDetectedGrid(item.grid, page);
        if (tblBlock) {
          rawBlocks.push(tblBlock);
          detectedTables++;
        }
      }
    }
    flushLines();
  }

  const mergedBlocks = mergeContinuationTablesAcrossPages(rawBlocks);
  const totalChars = allSpans.reduce((s, sp) => s + sp.text.replace(/\s+/g, '').length, 0);
  const avgCharsPerPage = pages.length > 0 ? Math.round(totalChars / pages.length) : 0;

  // Detect both pure image-only scans AND searchable scanned PDFs with invisible/garbled OCR layers
  const hasInvisibleOcrLayer = pages.some(
    (p) => Boolean(p.hasInvisibleTextLayer) && (p.imageOpCount ?? 0) > 0
  );
  const ocrNoiseRatio = estimateOcrCorruptionRatio(allSpans);
  const isGarbledOcrLikely =
    pages.length > 0 &&
    (ocrNoiseRatio >= 0.08 || (hasInvisibleOcrLayer && ocrNoiseRatio >= 0.03));
  const isScannedLikely =
    pages.length > 0 &&
    (avgCharsPerPage < 25 || hasInvisibleOcrLayer || isGarbledOcrLikely);

  const model: DocModel = {
    schemaVersion: 1,
    meta: {
      title,
      language: 'vi',
      createdAt: new Date().toISOString(),
    },
    page: {
      size: 'A4',
      orientation: isLandscape ? 'landscape' : 'portrait',
      marginsMm,
      fontFamily: dominantFont,
      defaultFontSizePt: bodyFontSizePt,
    },
    body: mergedBlocks,
    resources: {},
    provenance: [
      {
        blockIndex: 0,
        source: 'parser',
        confidence: isScannedLikely ? 0.25 : 0.9,
        note: isGarbledOcrLikely
          ? `PDF ảnh scan có lớp chữ OCR lỗi mã hóa (~${Math.round(ocrNoiseRatio * 100)}% từ nhiễu); cần dùng Vision AI đọc trực tiếp ảnh trang gốc.`
          : hasInvisibleOcrLayer
          ? 'PDF ảnh scan có lớp văn bản ẩn từ máy quét; khuyên dùng Kết hợp AI Vision để đảm bảo chính xác tuyệt đối.'
          : isScannedLikely
          ? 'PDF dạng ảnh scan (ít hoặc không có lớp chữ); nên dùng chế độ Kết hợp AI Vision để nhận diện chính xác.'
          : `Trích xuất cục bộ từ ${pages.length} trang PDF (${detectedTables} bảng/khung).`,
      },
    ],
  };

  return {
    model,
    pdfMeta: {
      totalPages: pages.length,
      parsedPages: pages.length,
      avgCharsPerPage,
      isScannedLikely,
      isGarbledOcrLikely,
      hasInvisibleOcrLayer,
      ocrNoiseRatio,
      detectedTables,
    },
  };
}

/**
 * Estimates the fraction of tokens showing classic scanner-OCR corruption (e.g. broken Vietnamese
 * diacritics, stray symbols inside words, digits replacing accented vowels like "h6a", "g6i",
 * "c6c", "d6ng", or internal uppercase letters inside lowercase words like "nghiQp", "DiCu").
 */
export function estimateOcrCorruptionRatio(spans: PdfRawTextSpan[]): number {
  const joined = spans.map((s) => s.text).join(' ');
  const tokens = joined
    .split(/\s+/)
    .map((t) => t.replace(/^[("'«„\-–—•]+|[.,;:!?)"'»“”]+$/g, ''))
    .filter((t) => t.length >= 2);
  if (tokens.length < 10) return 0;

  // Exclude valid legal/product/model/date codes (e.g. "22/2023/QH15", "Q3.0H", "NĐ-CP", "ISO9001", "A4")
  const isLikelyValidCode = (tok: string) =>
    /^(?:[A-ZĐ]{1,6}[-/]?[0-9]+(?:[./-][A-Z0-9Đ]+)*|[0-9]+(?:[.,:/-][0-9A-ZĐ]+)+|[A-Z0-9]{2,6}\d+[A-Z]?)$/.test(
      tok
    );

  let suspectCount = 0;
  for (const tok of tokens) {
    if (isLikelyValidCode(tok)) continue;

    // 1. Replacement char or rare OCR garbage symbols inside/attached to letters
    if (/[\uFFFD€£¥¢§¶\\{}|~^*`_]/.test(tok) && /[A-Za-zÀ-ỹ]/.test(tok)) {
      suspectCount++;
      continue;
    }

    // 2. Digit embedded inside a lowercase/mixed alphabetic word (e.g. "h6a", "g6i", "c6c", "d6ng", "th5", "d4o", "s6")
    if (
      /[a-zà-ỹ][0-9][a-zà-ỹ]/.test(tok) ||
      (/^[a-zà-ỹ]{1,3}[0-9]$/.test(tok) && !/^(m2|m3|p[1-9]|c[1-9]|k[1-9]|q[1-9]|b[1-9])$/i.test(tok))
    ) {
      suspectCount++;
      continue;
    }

    // 3. Lowercase -> Uppercase -> Lowercase inside a single word (e.g. "nghiQp", "duyQt", "DiCu", "nQi", "tQp", "vO")
    // Allow common camelCase tech terms only if pure ASCII >= 5 chars starting with known prefixes
    if (/[a-zà-ỹ][A-Z][a-zà-ỹ]/.test(tok) || /^[a-zà-ỹ]{1,2}[A-Z][a-zà-ỹ]{1,4}$/.test(tok)) {
      suspectCount++;
      continue;
    }

    // 4. Stray punctuation wedged inside a word (e.g. "ct)a", "s*a", "X,l,", "tO", "m7t")
    if (/[A-Za-zÀ-ỹ][()[\]$%#@!][A-Za-zÀ-ỹ]/.test(tok)) {
      suspectCount++;
      continue;
    }

    // 5. Classic non-Vietnamese scanner OCR substitutions
    if (/^(?:Cdn|Quyiit|Quytit|ngdy|thdng|ndm|tlinh|sii|si\|?|nhd|thdu|thiu|tQp|luyQn|diiu|viQc|hdp|ddng)$/i.test(tok)) {
      suspectCount++;
      continue;
    }
  }

  return Math.round((suspectCount / tokens.length) * 1000) / 1000;
}

function parsePageRangeLocal(rangeStr: string, totalPages: number): number[] {
  const result = new Set<number>();
  for (const part of rangeStr.split(',').map((s) => s.trim()).filter(Boolean)) {
    if (part.includes('-')) {
      const [aStr, bStr] = part.split('-');
      const a = Math.max(1, parseInt(aStr, 10) || 1);
      const b = Math.min(totalPages, parseInt(bStr, 10) || totalPages);
      for (let i = Math.min(a, b); i <= Math.max(a, b); i++) result.add(i);
    } else {
      const n = parseInt(part, 10);
      if (n >= 1 && n <= totalPages) result.add(n);
    }
  }
  return Array.from(result).sort((a, b) => a - b);
}

type Matrix6 = [number, number, number, number, number, number];

function mulMatrix(m1: Matrix6, m2: Matrix6): Matrix6 {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function applyPoint(m: Matrix6, x: number, y: number): { x: number; y: number } {
  return {
    x: m[0] * x + m[2] * y + m[4],
    y: m[1] * x + m[3] * y + m[5],
  };
}

/**
 * Extracts vector grid lines (table borders) and filled rectangles (header/callout shading)
 * directly from a PDF page's `operatorList`.
 */
function extractVectorGeometryFromOperatorList(
  opList: { fnArray: number[]; argsArray: unknown[][] },
  OPS: Record<string, number>,
  pageHeightPt: number
): {
  hLines: PdfVectorSegment[];
  vLines: PdfVectorSegment[];
  filledRects: PdfFilledRect[];
  imageOpCount: number;
  hasInvisibleTextLayer: boolean;
} {
  const hLines: PdfVectorSegment[] = [];
  const vLines: PdfVectorSegment[] = [];
  const filledRects: PdfFilledRect[] = [];
  let imageOpCount = 0;
  let hasInvisibleTextLayer = false;

  const stack: Array<{ ctm: Matrix6; fillHex: string }> = [];
  let ctm: Matrix6 = [1, 0, 0, 1, 0, 0];
  let fillHex = '#000000';

  let pendingRects: Array<{ x: number; y: number; w: number; h: number }> = [];
  let pendingSegments: PdfVectorSegment[] = [];
  let curX = 0;
  let curY = 0;

  const toTopLeftY = (pdfY: number) => pageHeightPt - pdfY;

  const addSegment = (x1: number, y1: number, x2: number, y2: number) => {
    const p1 = applyPoint(ctm, x1, y1);
    const p2 = applyPoint(ctm, x2, y2);
    const seg: PdfVectorSegment = {
      x1: p1.x,
      y1: toTopLeftY(p1.y),
      x2: p2.x,
      y2: toTopLeftY(p2.y),
    };
    pendingSegments.push(seg);
  };

  const commitStrokedSegments = () => {
    for (const seg of pendingSegments) {
      const dx = Math.abs(seg.x2 - seg.x1);
      const dy = Math.abs(seg.y2 - seg.y1);
      if (dy <= 1.8 && dx >= 12) {
        hLines.push(seg);
      } else if (dx <= 1.8 && dy >= 10) {
        vLines.push(seg);
      }
    }
    for (const r of pendingRects) {
      // A thin filled/stroked rectangle is often used by Word/PDF printers as a gridline!
      if (r.h <= 2.4 && r.w >= 14) {
        hLines.push({ x1: r.x, y1: r.y + r.h / 2, x2: r.x + r.w, y2: r.y + r.h / 2 });
      } else if (r.w <= 2.4 && r.h >= 10) {
        vLines.push({ x1: r.x + r.w / 2, y1: r.y, x2: r.x + r.w / 2, y2: r.y + r.h });
      } else if (r.w >= 14 && r.h >= 10) {
        hLines.push({ x1: r.x, y1: r.y, x2: r.x + r.w, y2: r.y });
        hLines.push({ x1: r.x, y1: r.y + r.h, x2: r.x + r.w, y2: r.y + r.h });
        vLines.push({ x1: r.x, y1: r.y, x2: r.x, y2: r.y + r.h });
        vLines.push({ x1: r.x + r.w, y1: r.y, x2: r.x + r.w, y2: r.y + r.h });
      }
    }
  };

  const commitFilledRects = () => {
    for (const r of pendingRects) {
      if (r.h <= 2.4 && r.w >= 14) {
        hLines.push({ x1: r.x, y1: r.y + r.h / 2, x2: r.x + r.w, y2: r.y + r.h / 2 });
      } else if (r.w <= 2.4 && r.h >= 10) {
        vLines.push({ x1: r.x + r.w / 2, y1: r.y, x2: r.x + r.w / 2, y2: r.y + r.h });
      } else if (r.w >= 12 && r.h >= 10 && !isWhiteOrNearWhiteHex(fillHex)) {
        filledRects.push({ x: r.x, y: r.y, width: r.w, height: r.h, colorHex: fillHex });
      }
    }
  };

  const clearPath = () => {
    pendingRects = [];
    pendingSegments = [];
  };

  const pushRect = (x: number, y: number, w: number, h: number) => {
    const p1 = applyPoint(ctm, x, y);
    const p2 = applyPoint(ctm, x + w, y + h);
    const left = Math.min(p1.x, p2.x);
    const right = Math.max(p1.x, p2.x);
    const top = Math.min(toTopLeftY(p1.y), toTopLeftY(p2.y));
    const bottom = Math.max(toTopLeftY(p1.y), toTopLeftY(p2.y));
    pendingRects.push({ x: left, y: top, w: right - left, h: bottom - top });
  };

  for (let i = 0; i < opList.fnArray.length; i++) {
    const fn = opList.fnArray[i];
    const args = opList.argsArray[i] || [];

    if (fn === OPS.save) {
      stack.push({ ctm: [...ctm] as Matrix6, fillHex });
    } else if (fn === OPS.restore) {
      const prev = stack.pop();
      if (prev) {
        ctm = prev.ctm;
        fillHex = prev.fillHex;
      }
    } else if (fn === OPS.transform && args.length >= 6) {
      ctm = mulMatrix(ctm, [
        Number(args[0]),
        Number(args[1]),
        Number(args[2]),
        Number(args[3]),
        Number(args[4]),
        Number(args[5]),
      ]);
    } else if (fn === OPS.setFillRGBColor && args.length >= 3) {
      fillHex = rgbToHex(Number(args[0]), Number(args[1]), Number(args[2]));
    } else if (fn === OPS.setFillGray && args.length >= 1) {
      const g = Number(args[0]);
      fillHex = rgbToHex(g, g, g);
    } else if (fn === OPS.setFillCMYKColor && args.length >= 4) {
      const [c, m, y, k] = args.map(Number);
      const r = (1 - c) * (1 - k);
      const g = (1 - m) * (1 - k);
      const b = (1 - y) * (1 - k);
      fillHex = rgbToHex(r, g, b);
    } else if (fn === OPS.moveTo && args.length >= 2) {
      curX = Number(args[0]);
      curY = Number(args[1]);
    } else if (fn === OPS.lineTo && args.length >= 2) {
      const nx = Number(args[0]);
      const ny = Number(args[1]);
      addSegment(curX, curY, nx, ny);
      curX = nx;
      curY = ny;
    } else if (fn === OPS.rectangle && args.length >= 4) {
      pushRect(Number(args[0]), Number(args[1]), Number(args[2]), Number(args[3]));
    } else if (fn === OPS.constructPath && args.length >= 2) {
      const opsArr = args[0] as number[];
      const coordsArr = args[1] as number[];
      if (Array.isArray(opsArr) && Array.isArray(coordsArr)) {
        let ci = 0;
        for (const subOp of opsArr) {
          if (subOp === OPS.moveTo) {
            curX = coordsArr[ci++] ?? 0;
            curY = coordsArr[ci++] ?? 0;
          } else if (subOp === OPS.lineTo) {
            const nx = coordsArr[ci++] ?? 0;
            const ny = coordsArr[ci++] ?? 0;
            addSegment(curX, curY, nx, ny);
            curX = nx;
            curY = ny;
          } else if (subOp === OPS.rectangle) {
            const rx = coordsArr[ci++] ?? 0;
            const ry = coordsArr[ci++] ?? 0;
            const rw = coordsArr[ci++] ?? 0;
            const rh = coordsArr[ci++] ?? 0;
            pushRect(rx, ry, rw, rh);
          } else if (subOp === OPS.curveTo) {
            ci += 6;
          } else if (subOp === OPS.curveTo2 || subOp === OPS.curveTo3) {
            ci += 4;
          }
        }
      }
    } else if (fn === OPS.stroke || fn === OPS.closeStroke) {
      commitStrokedSegments();
      clearPath();
    } else if (fn === OPS.fill || fn === OPS.eoFill) {
      commitFilledRects();
      clearPath();
    } else if (
      fn === OPS.fillStroke ||
      fn === OPS.eoFillStroke ||
      fn === OPS.closeFillStroke ||
      fn === OPS.closeEOFillStroke
    ) {
      commitFilledRects();
      commitStrokedSegments();
      clearPath();
    } else if (fn === OPS.endPath) {
      clearPath();
    } else if (
      fn === OPS.paintImageXObject ||
      fn === OPS.paintJpegXObject ||
      fn === OPS.paintInlineImageXObject ||
      fn === OPS.paintImageMaskXObject
    ) {
      imageOpCount++;
    } else if (fn === OPS.setTextRenderingMode && Number(args[0]) === 3) {
      hasInvisibleTextLayer = true;
    }
  }

  return { hLines, vLines, filledRects, imageOpCount, hasInvisibleTextLayer };
}

/**
 * Parses a raw `.pdf` ArrayBuffer into a format-preserving `DocModel` (preserving page orientation,
 * margins, font families/sizes, bold/italic, alignments, bordered tables, column widths, merged cells,
 * cell shading, callout boxes, and multi-page continuation tables).
 */
export async function parsePdfBuffer(
  buffer: ArrayBuffer,
  title = 'tai-lieu-pdf',
  options?: PdfParseOptions
): Promise<PdfParseOutput> {
  const isBrowser = typeof window !== 'undefined';
  const pdfjs = isBrowser
    ? await import('pdfjs-dist')
    : await import('pdfjs-dist/legacy/build/pdf.mjs');

  if (isBrowser && pdfjs.GlobalWorkerOptions) {
    pdfjs.GlobalWorkerOptions.workerSrc = '/api/pdf-worker';
  }

  const data = new Uint8Array(buffer.slice(0));
  const loadingTask = pdfjs.getDocument({ data, useSystemFonts: true });
  const pdf = await loadingTask.promise;

  try {
    const totalPages = pdf.numPages;
    const maxPages = options?.maxPages ?? 60;
    const selectedPages = options?.pageRange?.trim()
      ? parsePageRangeLocal(options.pageRange.trim(), totalPages).slice(0, maxPages)
      : Array.from({ length: Math.min(totalPages, maxPages) }, (_, idx) => idx + 1);

    const OPS = (pdfjs.OPS || {}) as Record<string, number>;
    const pages: ExtractedPdfPageData[] = [];

    for (const pageNum of selectedPages) {
      const page = await pdf.getPage(pageNum);
      try {
        const vp = page.getViewport({ scale: 1 });
        const textContent = await page.getTextContent();
        const stylesMap = (textContent.styles || {}) as Record<
          string,
          { fontFamily?: string; ascent?: number; descent?: number }
        >;

        const spans: PdfRawTextSpan[] = [];
        for (const rawItem of textContent.items) {
          if (!('str' in rawItem)) continue;
          const str = String(rawItem.str || '');
          if (!str) continue;
          const tr = Array.isArray(rawItem.transform) ? rawItem.transform : [11, 0, 0, 11, 0, 0];
          const fontSizePt = Math.max(
            6,
            Math.round(Math.hypot(Number(tr[0] || 0), Number(tr[1] || 0)) * 10) / 10 ||
              Math.abs(Number(tr[3] || 11))
          );
          const x = Number(tr[4] || 0);
          const baselineY = vp.height - Number(tr[5] || 0);
          const height = Math.max(fontSizePt, Number(rawItem.height || fontSizePt));
          const y = baselineY - height * 0.82;
          const width = Math.max(0, Number(rawItem.width || 0));
          const rawFontId = String(rawItem.fontName || '');
          const styleInfo = stylesMap[rawFontId];
          const combinedFontName = `${rawFontId} ${styleInfo?.fontFamily || ''}`.trim();

          // Inspect loaded PDF font object if available for exact PostScript name (e.g. TimesNewRomanPS-BoldMT)
          let resolvedName = combinedFontName;
          try {
            const fontObj = page.commonObjs?.has?.(rawFontId)
              ? (page.commonObjs.get(rawFontId) as { name?: string } | undefined)
              : undefined;
            if (fontObj?.name) {
              resolvedName = `${fontObj.name} ${combinedFontName}`;
            }
          } catch {
            // ignore internal font lookup error
          }

          spans.push({
            text: str,
            x,
            y,
            width,
            height,
            fontSizePt,
            fontName: resolvedName,
          });
        }

        let hLines: PdfVectorSegment[] = [];
        let vLines: PdfVectorSegment[] = [];
        let filledRects: PdfFilledRect[] = [];
        let imageOpCount = 0;
        let hasInvisibleTextLayer = false;
        try {
          const opList = await page.getOperatorList();
          const geom = extractVectorGeometryFromOperatorList(opList, OPS, vp.height);
          hLines = geom.hLines;
          vLines = geom.vLines;
          filledRects = geom.filledRects;
          imageOpCount = geom.imageOpCount;
          hasInvisibleTextLayer = geom.hasInvisibleTextLayer;
        } catch {
          // Operator list extraction is best-effort; fallback still reconstructs text & 2-col layout
        }

        pages.push({
          pageNumber: pageNum,
          widthPt: vp.width,
          heightPt: vp.height,
          spans,
          hLines,
          vLines,
          filledRects,
          imageOpCount,
          hasInvisibleTextLayer,
        });
      } finally {
        page.cleanup();
      }
    }

    const output = reconstructDocModelFromPdfPages(pages, title);
    output.pdfMeta.totalPages = totalPages;
    return output;
  } finally {
    await pdf.cleanup();
    await loadingTask.destroy();
  }
}

/**
 * Fast lightweight pre-check on page 1 of a PDF to immediately detect pure scans or
 * searchable scanned PDFs with corrupted embedded OCR layers before conversion starts.
 */
export async function inspectPdfScanStatus(buffer: ArrayBuffer): Promise<PdfParseMeta> {
  const { pdfMeta } = await parsePdfBuffer(buffer, 'inspect', { maxPages: 1 });
  return pdfMeta;
}
