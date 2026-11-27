import JSZip from 'jszip';
import { XMLParser } from 'fast-xml-parser';
import { marked } from 'marked';
import type { Block, DocModel, Inline, TableRow } from '@/shared/docmodel/schema';
import type { FormatId } from '@/shared/engine/registry';

const TWIPS_PER_MM = 56.6929;

function baseModel(title?: string): DocModel {
  return {
    schemaVersion: 1,
    meta: {
      title: title || 'Tài liệu chưa đặt tên',
      language: 'vi',
      createdAt: new Date().toISOString(),
    },
    page: {
      size: 'A4',
      orientation: 'portrait',
      marginsMm: { top: 20, bottom: 20, left: 30, right: 15 },
      fontFamily: 'Times New Roman',
      defaultFontSizePt: 14,
      pageNumber: { position: 'top-center', startFrom: 2 },
    },
    body: [],
    resources: {},
    provenance: [],
  };
}

export function sanitizeHtmlString(raw: string): string {
  return raw
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object[\s\S]*?<\/object>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '');
}

export function detectFormatFromFilename(filename: string): FormatId {
  const ext = filename.split('.').pop()?.toLowerCase() || '';
  switch (ext) {
    case 'docx':
      return 'docx';
    case 'pdf':
      return 'pdf';
    case 'md':
    case 'markdown':
      return 'md';
    case 'html':
    case 'htm':
      return 'html';
    case 'xlsx':
      return 'xlsx';
    case 'csv':
      return 'csv';
    case 'json':
      return 'json';
    case 'xml':
      return 'xml';
    case 'png':
      return 'png';
    case 'jpg':
    case 'jpeg':
      return 'jpeg';
    case 'webp':
      return 'webp';
    case 'svg':
      return 'svg';
    default:
      return 'txt';
  }
}

export async function parseFileToDocModel(file: File, forcedFormat?: FormatId): Promise<DocModel> {
  const fmt = forcedFormat || detectFormatFromFilename(file.name);
  const title = file.name.replace(/\.[^.]+$/, '');

  if (fmt === 'docx') {
    const buffer = await file.arrayBuffer();
    return parseDocxBuffer(buffer, title);
  }
  if (fmt === 'xlsx') {
    const buffer = await file.arrayBuffer();
    return parseXlsxBuffer(buffer, title);
  }

  const text = await file.text();
  return parseTextToDocModel(text, fmt, title);
}

export function parseTextToDocModel(text: string, fmt: FormatId, title?: string): DocModel {
  switch (fmt) {
    case 'md':
      return parseMarkdown(text, title);
    case 'html':
      return parseHtml(text, title);
    case 'csv':
      return parseCsv(text, title);
    case 'json':
      return parseJson(text, title);
    case 'xml':
      return parseXml(text, title);
    default:
      return parsePlainText(text, title);
  }
}

async function parseDocxBuffer(buffer: ArrayBuffer, title: string): Promise<DocModel> {
  const model = baseModel(title);

  // 1. Inspect OOXML sectPr margins & default font via JSZip + fast-xml-parser
  try {
    const zip = await JSZip.loadAsync(buffer);
    const xmlParser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' });
    const docXmlStr = await zip.file('word/document.xml')?.async('string');
    if (docXmlStr) {
      const parsed = xmlParser.parse(docXmlStr);
      const body = parsed?.['w:document']?.['w:body'];
      const sectPr = body?.['w:sectPr'];
      const pgMar = sectPr?.['w:pgMar'];
      if (pgMar) {
        const toMm = (val: unknown, fallback: number) => {
          const n = Number(val);
          return Number.isFinite(n) && n > 0 ? Math.round((n / TWIPS_PER_MM) * 10) / 10 : fallback;
        };
        model.page.marginsMm = {
          top: toMm(pgMar['@_w:top'], 20),
          bottom: toMm(pgMar['@_w:bottom'], 20),
          left: toMm(pgMar['@_w:left'], 30),
          right: toMm(pgMar['@_w:right'], 15),
        };
      }
    }
    const stylesXmlStr = await zip.file('word/styles.xml')?.async('string');
    if (stylesXmlStr) {
      const sParsed = xmlParser.parse(stylesXmlStr);
      const rPr = sParsed?.['w:styles']?.['w:docDefaults']?.['w:rPrDefault']?.['w:rPr'];
      const font = rPr?.['w:rFonts']?.['@_w:ascii'] || rPr?.['w:rFonts']?.['@_w:hAnsi'];
      if (typeof font === 'string' && font.trim()) {
        model.page.fontFamily = font.trim();
      }
      const sz = Number(rPr?.['w:sz']?.['@_w:val']);
      if (Number.isFinite(sz) && sz > 0) {
        model.page.defaultFontSizePt = sz / 2;
      }
    }
  } catch {
    // Graceful fallback if styles.xml missing
  }

  // 2. Use mammoth to extract semantic HTML structure
  const mammoth = await import('mammoth');
  const result = await mammoth.convertToHtml({ arrayBuffer: buffer });
  const htmlModel = parseHtml(result.value, title);
  model.body = htmlModel.body;
  model.meta = { ...model.meta, ...htmlModel.meta, title };
  return model;
}

async function parseXlsxBuffer(buffer: ArrayBuffer, title: string): Promise<DocModel> {
  const model = baseModel(title);
  const zip = await JSZip.loadAsync(buffer);
  const xmlParser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' });

  // Read shared strings
  const sharedStrings: string[] = [];
  const ssXml = await zip.file('xl/sharedStrings.xml')?.async('string');
  if (ssXml) {
    const ssParsed = xmlParser.parse(ssXml);
    const sis = ssParsed?.sst?.si;
    const list = Array.isArray(sis) ? sis : sis ? [sis] : [];
    for (const si of list) {
      if (typeof si?.t === 'string') {
        sharedStrings.push(si.t);
      } else if (typeof si?.t === 'object' && si.t?.['#text'] !== undefined) {
        sharedStrings.push(String(si.t['#text']));
      } else if (Array.isArray(si?.r)) {
        sharedStrings.push(
          si.r
            .map((run: Record<string, unknown>) =>
              typeof run?.t === 'string'
                ? run.t
                : typeof run?.t === 'object' && run.t !== null
                ? String((run.t as Record<string, unknown>)['#text'] ?? '')
                : ''
            )
            .join('')
        );
      } else {
        sharedStrings.push('');
      }
    }
  }

  // Find worksheet files
  const sheetFiles = Object.keys(zip.files)
    .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k))
    .sort();

  for (let sIdx = 0; sIdx < sheetFiles.length; sIdx++) {
    const sheetXml = await zip.file(sheetFiles[sIdx])?.async('string');
    if (!sheetXml) continue;
    const parsed = xmlParser.parse(sheetXml);
    const rawRows = parsed?.worksheet?.sheetData?.row;
    const rowList = Array.isArray(rawRows) ? rawRows : rawRows ? [rawRows] : [];
    const tableRows: TableRow[] = [];

    for (let rIdx = 0; rIdx < rowList.length; rIdx++) {
      const r = rowList[rIdx];
      const rawCells = r?.c;
      const cellList = Array.isArray(rawCells) ? rawCells : rawCells ? [rawCells] : [];
      const cells = cellList.map((c: Record<string, unknown>) => {
        const t = c['@_t'];
        let val = '';
        if (t === 's') {
          const idx = Number(c.v);
          val = sharedStrings[idx] ?? '';
        } else if (t === 'inlineStr') {
          const isObj = c.is as Record<string, unknown> | undefined;
          val = String(isObj?.t ?? '');
        } else if (c.v !== undefined) {
          val = String(c.v);
        }
        return {
          content: [{ type: 'text' as const, text: val, marks: rIdx === 0 ? (['bold'] as const) : undefined }] as Inline[],
          header: rIdx === 0,
        };
      });
      if (cells.length > 0) {
        tableRows.push({ cells });
      }
    }

    if (tableRows.length > 0) {
      model.body.push({
        type: 'heading',
        level: 2,
        content: [{ type: 'text', text: `Bảng dữ liệu ${sIdx + 1}`, marks: ['bold'] }],
      });
      model.body.push({
        type: 'table',
        borders: 'all',
        rows: tableRows,
      });
    }
  }

  if (model.body.length === 0) {
    model.body.push({
      type: 'paragraph',
      content: [{ type: 'text', text: 'Tệp Excel không có dữ liệu bảng.' }],
    });
  }
  return model;
}

function parseMarkdown(md: string, title?: string): DocModel {
  const model = baseModel(title);
  let bodyMd = md;

  // Strip YAML frontmatter if present
  const fm = md.match(/^---\s*\n([\s\S]*?)\n---\s*\n/);
  if (fm) {
    bodyMd = md.slice(fm[0].length);
    const titleMatch = fm[1].match(/^title:\s*(.+)$/m);
    if (titleMatch) model.meta.title = titleMatch[1].trim().replace(/^["']|["']$/g, '');
  }

  const tokens = marked.lexer(bodyMd);
  for (const token of tokens) {
    if (token.type === 'heading') {
      const lvl = Math.min(6, Math.max(1, token.depth)) as 1 | 2 | 3 | 4 | 5 | 6;
      model.body.push({
        type: 'heading',
        level: lvl,
        content: [{ type: 'text', text: token.text, marks: ['bold'] }],
      });
    } else if (token.type === 'paragraph') {
      model.body.push({
        type: 'paragraph',
        content: [{ type: 'text', text: token.text }],
        style: { align: 'justify', firstLineIndentMm: 10, lineSpacing: 1.3 },
      });
    } else if (token.type === 'list') {
      model.body.push({
        type: 'list',
        ordered: Boolean(token.ordered),
        numbering: token.ordered ? 'decimal' : 'dash',
        items: token.items.map((it: { text: string }) => ({
          content: [{ type: 'text', text: it.text }],
        })),
      });
    } else if (token.type === 'table') {
      const headerRow: TableRow = {
        cells: token.header.map((h: { text: string }) => ({
          content: [{ type: 'text', text: h.text, marks: ['bold'] }],
          header: true,
        })),
      };
      const dataRows: TableRow[] = token.rows.map((r: Array<{ text: string }>) => ({
        cells: r.map((cell) => ({
          content: [{ type: 'text', text: cell.text }],
        })),
      }));
      model.body.push({
        type: 'table',
        borders: 'all',
        rows: [headerRow, ...dataRows],
      });
    } else if (token.type === 'code') {
      model.body.push({
        type: 'paragraph',
        content: [{ type: 'text', text: token.text }],
      });
    }
  }
  return enrichVnFieldsFromBody(model);
}

function parseHtml(rawHtml: string, title?: string): DocModel {
  const model = baseModel(title);
  const safe = sanitizeHtmlString(rawHtml);

  if (typeof DOMParser === 'undefined') {
    // Server/Node fallback strip tags
    const plain = safe.replace(/<[^>]+>/g, '\n').replace(/\n{2,}/g, '\n');
    return parsePlainText(plain, title);
  }

  const doc = new DOMParser().parseFromString(safe, 'text/html');
  const titleEl = doc.querySelector('title');
  if (titleEl?.textContent?.trim()) {
    model.meta.title = titleEl.textContent.trim();
  }

  const parseNode = (el: Element): Block | null => {
    const tag = el.tagName.toLowerCase();
    if (/^h[1-6]$/.test(tag)) {
      const lvl = Number(tag[1]) as 1 | 2 | 3 | 4 | 5 | 6;
      const text = el.textContent?.trim() || '';
      if (!text) return null;
      return {
        type: 'heading',
        level: lvl,
        content: [{ type: 'text', text, marks: ['bold'] }],
      };
    }
    if (tag === 'p' || tag === 'blockquote' || tag === 'pre') {
      const text = el.textContent?.trim() || '';
      if (!text) return null;
      return {
        type: 'paragraph',
        content: [{ type: 'text', text }],
        style: { align: 'justify', firstLineIndentMm: 10, lineSpacing: 1.3 },
      };
    }
    if (tag === 'ul' || tag === 'ol') {
      const lis = Array.from(el.querySelectorAll(':scope > li'))
        .map((li) => li.textContent?.trim() || '')
        .filter(Boolean);
      if (lis.length === 0) return null;
      return {
        type: 'list',
        ordered: tag === 'ol',
        numbering: tag === 'ol' ? 'decimal' : 'dash',
        items: lis.map((t) => ({ content: [{ type: 'text', text: t }] })),
      };
    }
    if (tag === 'table') {
      const rows: TableRow[] = [];
      el.querySelectorAll('tr').forEach((tr) => {
        const cells = Array.from(tr.querySelectorAll('th, td')).map((cell) => {
          const isTh = cell.tagName.toLowerCase() === 'th';
          return {
            content: [
              {
                type: 'text' as const,
                text: cell.textContent?.trim() || '',
                marks: isTh ? (['bold'] as const) : undefined,
              },
            ] as Inline[],
            header: isTh,
          };
        });
        if (cells.length > 0) rows.push({ cells });
      });
      if (rows.length === 0) return null;
      return { type: 'table', borders: 'all', rows };
    }
    return null;
  };

  const walk = (parent: Element) => {
    for (const child of Array.from(parent.children)) {
      const blk = parseNode(child);
      if (blk) {
        model.body.push(blk);
      } else if (child.children.length > 0) {
        walk(child);
      } else {
        const txt = child.textContent?.trim();
        if (txt) {
          model.body.push({ type: 'paragraph', content: [{ type: 'text', text: txt }] });
        }
      }
    }
  };

  walk(doc.body);
  return enrichVnFieldsFromBody(model);
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseCsv(csv: string, title?: string): DocModel {
  const model = baseModel(title);
  const lines = csv
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return model;

  const rows: TableRow[] = lines.map((line, idx) => ({
    cells: parseCsvLine(line).map((val) => ({
      content: [{ type: 'text', text: val, marks: idx === 0 ? ['bold'] : undefined }],
      header: idx === 0,
    })),
  }));

  model.body.push({
    type: 'heading',
    level: 2,
    content: [{ type: 'text', text: title || 'Bảng dữ liệu CSV', marks: ['bold'] }],
  });
  model.body.push({ type: 'table', borders: 'all', rows });
  return model;
}

function parseJson(raw: string, title?: string): DocModel {
  const model = baseModel(title);
  try {
    const parsed = JSON.parse(raw);
    if (parsed && parsed.schemaVersion === 1 && Array.isArray(parsed.body)) {
      return parsed as DocModel;
    }
    if (Array.isArray(parsed) && parsed.length > 0 && typeof parsed[0] === 'object' && parsed[0] !== null) {
      const keys = Array.from(
        new Set(parsed.flatMap((row) => (typeof row === 'object' && row ? Object.keys(row) : [])))
      );
      const header: TableRow = {
        cells: keys.map((k) => ({ content: [{ type: 'text', text: k, marks: ['bold'] }], header: true })),
      };
      const rows: TableRow[] = parsed.map((item) => ({
        cells: keys.map((k) => ({
          content: [{ type: 'text', text: item?.[k] !== undefined ? String(item[k]) : '' }],
        })),
      }));
      model.body.push({ type: 'table', borders: 'all', rows: [header, ...rows] });
      return model;
    }
    model.body.push({
      type: 'paragraph',
      content: [{ type: 'text', text: JSON.stringify(parsed, null, 2) }],
    });
  } catch {
    model.body.push({ type: 'paragraph', content: [{ type: 'text', text: raw }] });
  }
  return model;
}

function parseXml(raw: string, title?: string): DocModel {
  const model = baseModel(title);
  try {
    const xmlParser = new XMLParser({ ignoreAttributes: false });
    const obj = xmlParser.parse(raw);
    model.body.push({
      type: 'heading',
      level: 2,
      content: [{ type: 'text', text: title || 'Nội dung XML', marks: ['bold'] }],
    });
    model.body.push({
      type: 'paragraph',
      content: [{ type: 'text', text: JSON.stringify(obj, null, 2) }],
    });
  } catch {
    model.body.push({ type: 'paragraph', content: [{ type: 'text', text: raw }] });
  }
  return model;
}

function parsePlainText(text: string, title?: string): DocModel {
  const model = baseModel(title);
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let buffer: string[] = [];

  const flush = () => {
    const joined = buffer.join(' ').trim();
    if (joined) {
      model.body.push({
        type: 'paragraph',
        content: [{ type: 'text', text: joined }],
        style: { align: 'justify', firstLineIndentMm: 10, lineSpacing: 1.3 },
      });
    }
    buffer = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      flush();
    } else if (/^(Điều\s+\d+|CHƯƠNG\s+[IVXLC]+|\d+\.\s+[A-ZÀ-Ỹ])/.test(trimmed)) {
      flush();
      model.body.push({
        type: 'heading',
        level: 2,
        content: [{ type: 'text', text: trimmed, marks: ['bold'] }],
      });
    } else {
      buffer.push(trimmed);
    }
  }
  flush();
  return enrichVnFieldsFromBody(model);
}

function enrichVnFieldsFromBody(model: DocModel): DocModel {
  if (model.meta.vn) return model;
  const fullText = model.body
    .filter((b) => b.type === 'paragraph' || b.type === 'heading')
    .slice(0, 8)
    .map((b) => ('content' in b ? b.content.map((i) => (i.type === 'text' ? i.text : '')).join('') : ''))
    .join('\n');

  const soMatch = fullText.match(/Số:\s*([^\n,;]+)/i);
  const vvMatch = fullText.match(/(V\/v|Về việc)\s+([^\n]+)/i);
  if (soMatch || vvMatch || /CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM/i.test(fullText)) {
    model.meta.vn = {
      tenCoQuan: model.meta.title?.toUpperCase() || 'CƠ QUAN BAN HÀNH',
      soKyHieu: soMatch?.[1]?.trim(),
      trichYeu: vvMatch ? `${vvMatch[1]} ${vvMatch[2].trim()}` : model.meta.title,
      diaDanh: 'Hà Nội',
      ngayThangNam: new Date().toISOString().slice(0, 10),
    };
  }
  return model;
}
