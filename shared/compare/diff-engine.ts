import JSZip from 'jszip';
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import type { Block, DocModel, Inline } from '@/shared/docmodel/schema';
import { listXlsxSheetNames, parseFileToDocModel } from '@/shared/engine/parsers';

export { listXlsxSheetNames };

export interface DiffOptions {
  ignoreCase: boolean;
  ignoreWhitespace: boolean;
  ignoreBlankLines: boolean;
}

export interface DiffToken {
  type: 'equal' | 'added' | 'removed';
  text: string;
}

export interface DiffRow {
  id: number;
  type: 'unchanged' | 'added' | 'removed' | 'modified';
  leftLineNum: number | null;
  rightLineNum: number | null;
  leftText: string;
  rightText: string;
  leftTokens?: DiffToken[];
  rightTokens?: DiffToken[];
}

export interface DiffStats {
  totalRows: number;
  unchangedLines: number;
  addedLines: number;
  removedLines: number;
  modifiedLines: number;
  totalChanges: number;
  similarityPercent: number;
}

export interface DiffResult {
  rows: DiffRow[];
  stats: DiffStats;
}

interface RawLineOp {
  type: 'equal' | 'removed' | 'added';
  leftIndex: number | null;
  rightIndex: number | null;
  text: string;
}

function normalizeForCompare(line: string, opts: DiffOptions): string {
  let out = line;
  if (opts.ignoreWhitespace) {
    out = out.replace(/\s+/g, ' ').trim();
  }
  if (opts.ignoreCase) {
    out = out.toLowerCase();
  }
  return out;
}

function splitLines(raw: string, ignoreBlankLines: boolean): string[] {
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (!normalized.trim()) return [];
  const lines = normalized.split('\n');
  return ignoreBlankLines ? lines.filter((l) => l.trim().length > 0) : lines;
}

/**
 * Computes LCS diff between two string sequences (trimmed common prefix/suffix for O(1) fast paths).
 * Falls back to windowed alignment when sequence product exceeds safe browser memory budget.
 */
function computeSequenceDiff(aNorm: string[], bNorm: string[]): Array<'equal' | 'removed' | 'added'> {
  const n = aNorm.length;
  const m = bNorm.length;

  let start = 0;
  while (start < n && start < m && aNorm[start] === bNorm[start]) {
    start++;
  }

  let endA = n - 1;
  let endB = m - 1;
  while (endA >= start && endB >= start && aNorm[endA] === bNorm[endB]) {
    endA--;
    endB--;
  }

  const prefix: Array<'equal' | 'removed' | 'added'> = Array(start).fill('equal');
  const suffix: Array<'equal' | 'removed' | 'added'> = Array(n - 1 - endA).fill('equal');

  const midA = aNorm.slice(start, endA + 1);
  const midB = bNorm.slice(start, endB + 1);
  const la = midA.length;
  const lb = midB.length;

  if (la === 0 && lb === 0) return [...prefix, ...suffix];
  if (la === 0) return [...prefix, ...Array<'added'>(lb).fill('added'), ...suffix];
  if (lb === 0) return [...prefix, ...Array<'removed'>(la).fill('removed'), ...suffix];

  const MAX_DP_CELLS = 1_500_000;
  if (la * lb > MAX_DP_CELLS) {
    // Greedy lookahead fallback for very large files (>1200 changed lines)
    const ops: Array<'equal' | 'removed' | 'added'> = [];
    let i = 0;
    let j = 0;
    const WINDOW = 40;
    while (i < la && j < lb) {
      if (midA[i] === midB[j]) {
        ops.push('equal');
        i++;
        j++;
        continue;
      }
      let foundA = -1;
      let foundB = -1;
      for (let step = 1; step <= WINDOW; step++) {
        if (i + step < la && midA[i + step] === midB[j] && foundA === -1) {
          foundA = i + step;
        }
        if (j + step < lb && midA[i] === midB[j + step] && foundB === -1) {
          foundB = j + step;
        }
        if (foundA !== -1 || foundB !== -1) break;
      }
      if (foundA !== -1 && (foundB === -1 || foundA - i <= foundB - j)) {
        while (i < foundA) {
          ops.push('removed');
          i++;
        }
      } else if (foundB !== -1) {
        while (j < foundB) {
          ops.push('added');
          j++;
        }
      } else {
        ops.push('removed');
        ops.push('added');
        i++;
        j++;
      }
    }
    while (i < la) {
      ops.push('removed');
      i++;
    }
    while (j < lb) {
      ops.push('added');
      j++;
    }
    return [...prefix, ...ops, ...suffix];
  }

  // Standard DP LCS table using flat Int32Array for high performance & low memory
  const stride = lb + 1;
  const dp = new Int32Array((la + 1) * stride);

  for (let i = la - 1; i >= 0; i--) {
    const rowOff = i * stride;
    const nextRowOff = (i + 1) * stride;
    for (let j = lb - 1; j >= 0; j--) {
      if (midA[i] === midB[j]) {
        dp[rowOff + j] = dp[nextRowOff + j + 1] + 1;
      } else {
        const down = dp[nextRowOff + j];
        const right = dp[rowOff + j + 1];
        dp[rowOff + j] = down >= right ? down : right;
      }
    }
  }

  const midOps: Array<'equal' | 'removed' | 'added'> = [];
  let i = 0;
  let j = 0;
  while (i < la && j < lb) {
    if (midA[i] === midB[j]) {
      midOps.push('equal');
      i++;
      j++;
    } else if (dp[(i + 1) * stride + j] >= dp[i * stride + j + 1]) {
      midOps.push('removed');
      i++;
    } else {
      midOps.push('added');
      j++;
    }
  }
  while (i < la) {
    midOps.push('removed');
    i++;
  }
  while (j < lb) {
    midOps.push('added');
    j++;
  }

  return [...prefix, ...midOps, ...suffix];
}

function tokenizeWords(line: string): string[] {
  // Keeps words, punctuation, and whitespace tokens so inline rendering preserves exact spacing
  return line.match(/[\p{L}\p{N}_]+|\s+|[^\p{L}\p{N}_\s]+/gu) || [];
}

function computeWordDiff(
  leftLine: string,
  rightLine: string,
  opts: DiffOptions
): { leftTokens: DiffToken[]; rightTokens: DiffToken[] } {
  const aRaw = tokenizeWords(leftLine);
  const bRaw = tokenizeWords(rightLine);
  const aNorm = aRaw.map((tok) => (opts.ignoreCase ? tok.toLowerCase() : tok));
  const bNorm = bRaw.map((tok) => (opts.ignoreCase ? tok.toLowerCase() : tok));

  const ops = computeSequenceDiff(aNorm, bNorm);
  const leftTokens: DiffToken[] = [];
  const rightTokens: DiffToken[] = [];

  const pushMerged = (arr: DiffToken[], type: DiffToken['type'], text: string) => {
    if (!text) return;
    const prev = arr[arr.length - 1];
    if (prev && prev.type === type) {
      prev.text += text;
    } else {
      arr.push({ type, text });
    }
  };

  let ai = 0;
  let bi = 0;
  for (const op of ops) {
    if (op === 'equal') {
      pushMerged(leftTokens, 'equal', aRaw[ai] ?? '');
      pushMerged(rightTokens, 'equal', bRaw[bi] ?? '');
      ai++;
      bi++;
    } else if (op === 'removed') {
      pushMerged(leftTokens, 'removed', aRaw[ai] ?? '');
      ai++;
    } else {
      pushMerged(rightTokens, 'added', bRaw[bi] ?? '');
      bi++;
    }
  }

  return { leftTokens, rightTokens };
}

export function computeDocumentDiff(
  leftRaw: string,
  rightRaw: string,
  opts: DiffOptions = { ignoreCase: false, ignoreWhitespace: false, ignoreBlankLines: false }
): DiffResult {
  const leftLines = splitLines(leftRaw, opts.ignoreBlankLines);
  const rightLines = splitLines(rightRaw, opts.ignoreBlankLines);

  const leftNorm = leftLines.map((l) => normalizeForCompare(l, opts));
  const rightNorm = rightLines.map((l) => normalizeForCompare(l, opts));

  const rawOps = computeSequenceDiff(leftNorm, rightNorm);
  const lineOps: RawLineOp[] = [];
  let li = 0;
  let ri = 0;

  for (const op of rawOps) {
    if (op === 'equal') {
      lineOps.push({ type: 'equal', leftIndex: li, rightIndex: ri, text: leftLines[li] ?? '' });
      li++;
      ri++;
    } else if (op === 'removed') {
      lineOps.push({ type: 'removed', leftIndex: li, rightIndex: null, text: leftLines[li] ?? '' });
      li++;
    } else {
      lineOps.push({ type: 'added', leftIndex: null, rightIndex: ri, text: rightLines[ri] ?? '' });
      ri++;
    }
  }

  // Pair adjacent removed + added blocks into `modified` rows with inline word-level diff
  const rows: DiffRow[] = [];
  let rowId = 1;
  let idx = 0;

  while (idx < lineOps.length) {
    const cur = lineOps[idx];
    if (cur.type === 'equal') {
      const lIdx = cur.leftIndex!;
      const rIdx = cur.rightIndex!;
      rows.push({
        id: rowId++,
        type: 'unchanged',
        leftLineNum: lIdx + 1,
        rightLineNum: rIdx + 1,
        leftText: leftLines[lIdx] ?? '',
        rightText: rightLines[rIdx] ?? '',
      });
      idx++;
      continue;
    }

    const removedBatch: RawLineOp[] = [];
    const addedBatch: RawLineOp[] = [];
    while (idx < lineOps.length && lineOps[idx].type !== 'equal') {
      if (lineOps[idx].type === 'removed') removedBatch.push(lineOps[idx]);
      else addedBatch.push(lineOps[idx]);
      idx++;
    }

    const pairCount = Math.min(removedBatch.length, addedBatch.length);
    for (let k = 0; k < pairCount; k++) {
      const lIdx = removedBatch[k].leftIndex!;
      const rIdx = addedBatch[k].rightIndex!;
      const lText = leftLines[lIdx] ?? '';
      const rText = rightLines[rIdx] ?? '';
      const { leftTokens, rightTokens } = computeWordDiff(lText, rText, opts);
      rows.push({
        id: rowId++,
        type: 'modified',
        leftLineNum: lIdx + 1,
        rightLineNum: rIdx + 1,
        leftText: lText,
        rightText: rText,
        leftTokens,
        rightTokens,
      });
    }

    for (let k = pairCount; k < removedBatch.length; k++) {
      const lIdx = removedBatch[k].leftIndex!;
      rows.push({
        id: rowId++,
        type: 'removed',
        leftLineNum: lIdx + 1,
        rightLineNum: null,
        leftText: leftLines[lIdx] ?? '',
        rightText: '',
      });
    }

    for (let k = pairCount; k < addedBatch.length; k++) {
      const rIdx = addedBatch[k].rightIndex!;
      rows.push({
        id: rowId++,
        type: 'added',
        leftLineNum: null,
        rightLineNum: rIdx + 1,
        leftText: '',
        rightText: rightLines[rIdx] ?? '',
      });
    }
  }

  let unchangedLines = 0;
  let addedLines = 0;
  let removedLines = 0;
  let modifiedLines = 0;

  for (const r of rows) {
    if (r.type === 'unchanged') unchangedLines++;
    else if (r.type === 'added') addedLines++;
    else if (r.type === 'removed') removedLines++;
    else modifiedLines++;
  }

  const totalChanges = addedLines + removedLines + modifiedLines;
  const maxLines = Math.max(leftLines.length, rightLines.length);
  const similarityPercent =
    maxLines === 0
      ? 100
      : Math.max(0, Math.min(100, Math.round((unchangedLines / maxLines) * 100)));

  return {
    rows,
    stats: {
      totalRows: rows.length,
      unchangedLines,
      addedLines,
      removedLines,
      modifiedLines,
      totalChanges,
      similarityPercent,
    },
  };
}

// ============================================================================
// MULTI-FORMAT LOCAL EXTRACTORS (.docx, .pdf, .txt, .md, .html, DocModel)
// ============================================================================

function decodeXml(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

async function extractDocxPlainText(buffer: ArrayBuffer): Promise<string> {
  try {
    const mammoth = await import('mammoth');
    const res = await mammoth.extractRawText({ arrayBuffer: buffer });
    if (res.value && res.value.trim().length > 0) {
      return res.value.replace(/\r\n/g, '\n').trim();
    }
  } catch {
    // Fallback to raw OOXML paragraph extraction
  }

  const zip = await JSZip.loadAsync(buffer);
  const xml = await zip.file('word/document.xml')?.async('string');
  if (!xml) return '';
  const paragraphs = xml.match(/<w:p\b[\s\S]*?<\/w:p>/g) || [];
  return paragraphs
    .map((p) =>
      Array.from(p.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g))
        .map((m) => decodeXml(m[1]))
        .join('')
    )
    .join('\n')
    .trim();
}

async function extractPdfPlainText(file: File): Promise<string> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = '/api/pdf-worker';

  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;

  const pageBlocks: string[] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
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
    const pageText = lines
      .map((l) =>
        l.parts
          .sort((a, b) => a.x - b.x)
          .map((part) => part.str)
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim()
      )
      .filter(Boolean)
      .join('\n');

    pageBlocks.push(pdf.numPages > 1 ? `--- Trang ${p} ---\n${pageText}` : pageText);
    page.cleanup();
  }

  await loadingTask.destroy();
  return pageBlocks.join('\n\n').trim();
}

async function extractPptxPlainText(buffer: ArrayBuffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const slidePaths = Object.keys(zip.files)
    .filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k))
    .sort((a, b) => {
      const na = Number(a.match(/slide(\d+)\.xml$/)?.[1] || 0);
      const nb = Number(b.match(/slide(\d+)\.xml$/)?.[1] || 0);
      return na - nb;
    });
  const slides: string[] = [];
  for (let i = 0; i < slidePaths.length; i++) {
    const xml = await zip.file(slidePaths[i])?.async('string');
    if (!xml) continue;
    const paras = xml.split(/<\/a:p>/i);
    const lines: string[] = [];
    for (const p of paras) {
      const texts = [...p.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/gi)].map((m) =>
        m[1]
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&quot;/g, '"')
          .replace(/&apos;/g, "'")
      );
      const line = texts.join('').trim();
      if (line) lines.push(line);
    }
    if (lines.length > 0) {
      slides.push(`=== Slide ${i + 1} ===\n${lines.join('\n')}`);
    }
  }
  return slides.join('\n\n').trim();
}

async function extractOpenDocumentPlainText(buffer: ArrayBuffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const contentXml = await zip.file('content.xml')?.async('string');
  if (!contentXml) return '';
  return contentXml
    .replace(/<\/(text:p|text:h|table:table-row)>/gi, '\n')
    .replace(/<\/table:table-cell>/gi, ' | ')
    .replace(/<text:tab\s*\/>/gi, '\t')
    .replace(/<text:line-break\s*\/>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractRtfPlainText(raw: string): string {
  return raw
    .replace(/\{\\\*\\[^{}]*\}/g, '')
    .replace(/\\par[d]?\b/g, '\n')
    .replace(/\\line\b/g, '\n')
    .replace(/\\tab\b/g, '\t')
    .replace(/\\u(-?\d+)\??/g, (_, code) => {
      const n = Number(code);
      return String.fromCharCode(n < 0 ? n + 65536 : n);
    })
    .replace(/\\'([0-9a-fA-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\[a-z]+-?\d*\s?/gi, '')
    .replace(/[{}]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function extractTextFromCompareFile(
  file: File,
  options?: { sheetNames?: string[] }
): Promise<{ text: string; formatLabel: string }> {
  const ext = file.name.split('.').pop()?.toLowerCase() || 'txt';

  if (ext === 'docx') {
    const ab = await file.arrayBuffer();
    const text = await extractDocxPlainText(ab);
    return { text, formatLabel: 'Word (.docx)' };
  }

  if (ext === 'xlsx') {
    const model = await parseFileToDocModel(file, 'xlsx', {
      layout: 'smart',
      sheetNames: options?.sheetNames,
    });
    return { text: extractTextFromDocModel(model), formatLabel: 'Excel (.xlsx)' };
  }

  if (ext === 'pptx') {
    const ab = await file.arrayBuffer();
    const text = await extractPptxPlainText(ab);
    return { text, formatLabel: 'PowerPoint (.pptx)' };
  }

  if (ext === 'odt' || ext === 'ods' || ext === 'odp') {
    const ab = await file.arrayBuffer();
    const text = await extractOpenDocumentPlainText(ab);
    return { text, formatLabel: `OpenDocument (.${ext})` };
  }

  if (ext === 'pdf') {
    const text = await extractPdfPlainText(file);
    return { text, formatLabel: 'PDF (.pdf)' };
  }

  const rawText = await file.text();

  if (ext === 'rtf') {
    return { text: extractRtfPlainText(rawText), formatLabel: 'RTF (.rtf)' };
  }

  if (ext === 'json') {
    try {
      const formatted = JSON.stringify(JSON.parse(rawText), null, 2);
      return { text: formatted, formatLabel: 'JSON' };
    } catch {
      return { text: rawText.replace(/\r\n/g, '\n').trim(), formatLabel: 'JSON' };
    }
  }

  if (ext === 'csv') {
    const model = await parseFileToDocModel(file, 'csv');
    return { text: extractTextFromDocModel(model), formatLabel: 'CSV' };
  }

  if (ext === 'html' || ext === 'htm') {
    const stripped = rawText
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<\/(p|div|h1|h2|h3|h4|li|tr|br)>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return { text: stripped, formatLabel: 'HTML' };
  }

  return {
    text: rawText.replace(/\r\n/g, '\n').trim(),
    formatLabel: ext.toUpperCase(),
  };
}

function inlinesToPlainText(inlines: Inline[]): string {
  return inlines
    .map((inl) => {
      if (inl.type === 'text') return inl.text;
      if (inl.type === 'link') return inlinesToPlainText(inl.content) || inl.href;
      if (inl.type === 'break') return '\n';
      return '';
    })
    .join('');
}

function blockToPlainLines(block: Block): string[] {
  switch (block.type) {
    case 'heading':
    case 'paragraph':
      return [inlinesToPlainText(block.content)];
    case 'list':
      return block.items.map((item, idx) => {
        const prefix = block.ordered ? `${idx + 1}. ` : '- ';
        return `${prefix}${inlinesToPlainText(item.content)}`;
      });
    case 'table':
      return block.rows.map((row) =>
        row.cells.map((cell) => inlinesToPlainText(cell.content)).join(' | ')
      );
    case 'signature': {
      const role = [block.block.quyenHan, block.block.chucVu].filter(Boolean).join(' ').trim();
      return [role, block.block.hoTen].filter(Boolean);
    }
    case 'recipients':
      return ['Nơi nhận:', ...block.items.map((item) => `- ${item}`)];
    case 'raw':
      return block.value.split('\n');
    case 'image':
      return block.caption ? [`[Hình ảnh: ${block.caption}]`] : [];
    case 'pageBreak':
      return ['--- Ngắt trang ---'];
    default:
      return [];
  }
}

export function extractTextFromDocModel(model: DocModel): string {
  const lines: string[] = [];
  if (model.meta?.vn) {
    const h = model.meta.vn;
    if (h.coQuanChuQuan) lines.push(h.coQuanChuQuan);
    if (h.tenCoQuan) lines.push(h.tenCoQuan);
    if (h.soKyHieu) lines.push(`Số: ${h.soKyHieu}`);
    if (h.diaDanh || h.ngayThangNam) {
      lines.push([h.diaDanh, h.ngayThangNam].filter(Boolean).join(', '));
    }
    if (h.trichYeu) lines.push(h.trichYeu);
    lines.push('');
  } else if (model.meta?.title) {
    lines.push(model.meta.title);
    lines.push('');
  }
  for (const block of model.body || []) {
    lines.push(...blockToPlainLines(block));
  }
  return lines.join('\n').trim();
}

// ============================================================================
// EXPORT DIFF REPORTS (HTML & WORD .DOCX)
// ============================================================================

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildDiffReportHtml(params: {
  leftLabel: string;
  rightLabel: string;
  result: DiffResult;
  onlyChanges: boolean;
}): string {
  const { leftLabel, rightLabel, result, onlyChanges } = params;
  const rows = onlyChanges
    ? result.rows.filter((r) => r.type !== 'unchanged')
    : result.rows;

  const renderTokens = (tokens: DiffToken[] | undefined, fallback: string) => {
    if (!tokens || tokens.length === 0) return escapeHtml(fallback);
    return tokens
      .map((tok) => {
        if (tok.type === 'added') return `<ins class="add">${escapeHtml(tok.text)}</ins>`;
        if (tok.type === 'removed') return `<del class="del">${escapeHtml(tok.text)}</del>`;
        return escapeHtml(tok.text);
      })
      .join('');
  };

  const trHtml = rows
    .map((r) => {
      const cls =
        r.type === 'added'
          ? 'row-add'
          : r.type === 'removed'
          ? 'row-del'
          : r.type === 'modified'
          ? 'row-mod'
          : '';
      const leftHtml =
        r.type === 'modified'
          ? renderTokens(r.leftTokens, r.leftText)
          : escapeHtml(r.leftText);
      const rightHtml =
        r.type === 'modified'
          ? renderTokens(r.rightTokens, r.rightText)
          : escapeHtml(r.rightText);

      return `<tr class="${cls}">
        <td class="ln">${r.leftLineNum ?? ''}</td>
        <td class="cell">${leftHtml || '&nbsp;'}</td>
        <td class="ln">${r.rightLineNum ?? ''}</td>
        <td class="cell">${rightHtml || '&nbsp;'}</td>
      </tr>`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <title>Báo cáo đối chiếu văn bản — TM Document</title>
  <style>
    body { font-family: "Be Vietnam Pro", system-ui, -apple-system, sans-serif; color: #0f172a; margin: 28px; background: #fff; font-size: 13px; }
    h1 { font-size: 18px; margin: 0 0 6px; }
    .meta { color: #475569; font-size: 12px; margin-bottom: 16px; }
    .stats { display: flex; gap: 18px; flex-wrap: wrap; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 14px; margin-bottom: 18px; background: #f8fafc; font-size: 12px; }
    table { width: 100%; border-collapse: collapse; border: 1px solid #cbd5e1; table-layout: fixed; }
    th { background: #f1f5f9; border: 1px solid #cbd5e1; padding: 8px; text-align: left; font-weight: 600; font-size: 12px; }
    td { border: 1px solid #e2e8f0; padding: 6px 8px; vertical-align: top; white-space: pre-wrap; word-break: break-word; }
    td.ln { width: 42px; text-align: right; color: #64748b; font-family: monospace; background: #f8fafc; font-size: 11px; }
    tr.row-add td.cell:last-child { background: #ecfdf5; }
    tr.row-del td.cell:nth-child(2) { background: #fef2f2; }
    tr.row-mod td.cell { background: #fffbeb; }
    ins.add { background: #bbf7d0; color: #065f46; text-decoration: none; padding: 0 2px; border-radius: 2px; }
    del.del { background: #fecaca; color: #991b1b; text-decoration: line-through; padding: 0 2px; border-radius: 2px; }
  </style>
</head>
<body>
  <h1>Báo cáo So sánh &amp; Đối chiếu Văn bản</h1>
  <div class="meta">Ngày xuất: ${new Date().toLocaleString('vi-VN')} · Bản gốc A: ${escapeHtml(leftLabel)} · Bản mới B: ${escapeHtml(rightLabel)}</div>
  <div class="stats">
    <span><strong>Độ tương đồng:</strong> ${result.stats.similarityPercent}%</span>
    <span><strong>Tổng thay đổi:</strong> ${result.stats.totalChanges}</span>
    <span><strong>Thêm mới:</strong> +${result.stats.addedLines}</span>
    <span><strong>Xóa bỏ:</strong> -${result.stats.removedLines}</span>
    <span><strong>Chỉnh sửa:</strong> ~${result.stats.modifiedLines}</span>
  </div>
  <table>
    <thead>
      <tr>
        <th style="width:42px">#</th>
        <th>Bản gốc A (${escapeHtml(leftLabel)})</th>
        <th style="width:42px">#</th>
        <th>Bản mới B (${escapeHtml(rightLabel)})</th>
      </tr>
    </thead>
    <tbody>
      ${trHtml}
    </tbody>
  </table>
</body>
</html>`;
}

export async function buildDiffReportDocx(params: {
  leftLabel: string;
  rightLabel: string;
  result: DiffResult;
  onlyChanges: boolean;
}): Promise<Uint8Array> {
  const { leftLabel, rightLabel, result, onlyChanges } = params;
  const rows = onlyChanges
    ? result.rows.filter((r) => r.type !== 'unchanged')
    : result.rows;

  const makeCellRuns = (tokens: DiffToken[] | undefined, fallback: string, rowType: DiffRow['type']) => {
    if (tokens && tokens.length > 0) {
      return tokens.map(
        (tok) =>
          new TextRun({
            text: tok.text,
            font: 'Times New Roman',
            size: 22,
            strike: tok.type === 'removed',
            color:
              tok.type === 'removed'
                ? 'B91C1C'
                : tok.type === 'added'
                ? '047857'
                : '0F172A',
            bold: tok.type === 'added',
          })
      );
    }
    return [
      new TextRun({
        text: fallback || ' ',
        font: 'Times New Roman',
        size: 22,
        strike: rowType === 'removed',
        color:
          rowType === 'removed'
            ? 'B91C1C'
            : rowType === 'added'
            ? '047857'
            : '0F172A',
      }),
    ];
  };

  const border = { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' };
  const cellBorders = { top: border, bottom: border, left: border, right: border };

  const tableRows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      children: [
        new TableCell({
          width: { size: 12, type: WidthType.PERCENTAGE },
          shading: { fill: 'F1F5F9' },
          borders: cellBorders,
          children: [
            new Paragraph({
              children: [new TextRun({ text: 'Trạng thái', bold: true, font: 'Times New Roman', size: 22 })],
            }),
          ],
        }),
        new TableCell({
          width: { size: 44, type: WidthType.PERCENTAGE },
          shading: { fill: 'F1F5F9' },
          borders: cellBorders,
          children: [
            new Paragraph({
              children: [
                new TextRun({
                  text: `Bản gốc A (${leftLabel})`,
                  bold: true,
                  font: 'Times New Roman',
                  size: 22,
                }),
              ],
            }),
          ],
        }),
        new TableCell({
          width: { size: 44, type: WidthType.PERCENTAGE },
          shading: { fill: 'F1F5F9' },
          borders: cellBorders,
          children: [
            new Paragraph({
              children: [
                new TextRun({
                  text: `Bản mới B (${rightLabel})`,
                  bold: true,
                  font: 'Times New Roman',
                  size: 22,
                }),
              ],
            }),
          ],
        }),
      ],
    }),
  ];

  const statusText: Record<DiffRow['type'], string> = {
    unchanged: 'Giữ nguyên',
    added: 'Thêm mới',
    removed: 'Xóa bỏ',
    modified: 'Chỉnh sửa',
  };

  for (const r of rows.slice(0, 600)) {
    const shadeLeft = r.type === 'removed' ? 'FEF2F2' : r.type === 'modified' ? 'FFFBEB' : undefined;
    const shadeRight = r.type === 'added' ? 'ECFDF5' : r.type === 'modified' ? 'FFFBEB' : undefined;

    tableRows.push(
      new TableRow({
        children: [
          new TableCell({
            borders: cellBorders,
            children: [
              new Paragraph({
                children: [
                  new TextRun({
                    text: `${statusText[r.type]} (${r.leftLineNum ?? '—'}→${r.rightLineNum ?? '—'})`,
                    font: 'Times New Roman',
                    size: 20,
                    color: '475569',
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            borders: cellBorders,
            shading: shadeLeft ? { fill: shadeLeft } : undefined,
            children: [
              new Paragraph({
                children: makeCellRuns(r.leftTokens, r.leftText, r.type),
              }),
            ],
          }),
          new TableCell({
            borders: cellBorders,
            shading: shadeRight ? { fill: shadeRight } : undefined,
            children: [
              new Paragraph({
                children: makeCellRuns(r.rightTokens, r.rightText, r.type),
              }),
            ],
          }),
        ],
      })
    );
  }

  const doc = new Document({
    title: 'Báo cáo đối chiếu văn bản',
    creator: 'TM Document',
    sections: [
      {
        properties: {
          page: {
            margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 },
          },
        },
        children: [
          new Paragraph({
            heading: HeadingLevel.HEADING_1,
            alignment: AlignmentType.CENTER,
            spacing: { after: 120 },
            children: [
              new TextRun({
                text: 'BIÊN BẢN SO SÁNH & ĐỐI CHIẾU VĂN BẢN',
                bold: true,
                font: 'Times New Roman',
                size: 28,
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 200 },
            children: [
              new TextRun({
                text: `Độ tương đồng: ${result.stats.similarityPercent}% · Thêm: +${result.stats.addedLines} · Xóa: -${result.stats.removedLines} · Sửa: ~${result.stats.modifiedLines}`,
                italics: true,
                font: 'Times New Roman',
                size: 22,
                color: '334155',
              }),
            ],
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: tableRows,
          }),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  return new Uint8Array(await blob.arrayBuffer());
}

export const SAMPLE_DIFF_LEFT = `HỢP ĐỒNG CUNG CẤP DỊCH VỤ PHẦN MỀM
Số: 18/2026/HĐDV — Ngày 15/11/2026

Điều 1. Đối tượng và phạm vi công việc
Bên B cung cấp giải pháp số hóa và chuẩn hóa văn bản cho Phòng Hành chính trong thời hạn 30 ngày làm việc.
Đơn vị áp dụng quy chuẩn thể thức theo Nghị định 30/2020/NĐ-CP.

Điều 2. Giá trị hợp đồng và thanh toán
Tổng giá trị hợp đồng trọn gói là 85.000.000 VNĐ (chưa bao gồm thuế VAT 8%).
Đợt 1: Thanh toán 40% giá trị hợp đồng trong vòng 05 ngày sau khi ký kết.
Đợt 2: Thanh toán 60% giá trị còn lại sau khi nghiệm thu bàn giao.

Điều 3. Bảo hành và hỗ trợ
Thời gian bảo hành hệ thống là 06 tháng kể từ ngày ký biên bản nghiệm thu.`;

export const SAMPLE_DIFF_RIGHT = `HỢP ĐỒNG CUNG CẤP DỊCH VỤ PHẦN MỀM
Số: 18/2026/HĐDV-BS — Ngày 30/11/2026

Điều 1. Đối tượng và phạm vi công việc
Bên B cung cấp giải pháp số hóa, chuẩn hóa văn bản và quản lý kho mẫu Word/Excel cho toàn cơ quan trong thời hạn 45 ngày làm việc.
Đơn vị áp dụng quy chuẩn thể thức theo Nghị định 30/2020/NĐ-CP.

Điều 2. Giá trị hợp đồng và thanh toán
Tổng giá trị hợp đồng trọn gói là 96.500.000 VNĐ (đã bao gồm thuế VAT 8%).
Đợt 1: Thanh toán 50% giá trị hợp đồng trong vòng 07 ngày sau khi ký kết.
Đợt 2: Thanh toán 50% giá trị còn lại sau khi nghiệm thu và đào tạo sử dụng.
Phụ lục tiến độ triển khai được đính kèm theo Hợp đồng này.

Điều 3. Bảo hành và hỗ trợ
Thời gian bảo hành hệ thống là 12 tháng kể từ ngày ký biên bản nghiệm thu, hỗ trợ xử lý sự cố trong 04 giờ làm việc.`;
