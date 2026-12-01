import JSZip from 'jszip';
import { XMLParser } from 'fast-xml-parser';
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
  UnderlineType,
  WidthType,
} from 'docx';

export type TemplateKind = 'docx' | 'xlsx';

export type TemplateCategory =
  | 'hanh-chinh'
  | 'hop-dong'
  | 'tai-chinh'
  | 'nhan-su'
  | 'kinh-doanh'
  | 'khac';

export interface TemplateVariable {
  key: string;
  label: string;
  defaultValue?: string;
  sampleValue?: string;
}

export interface SpreadsheetTemplateSheet {
  name: string;
  rows: string[][];
}

export interface DocumentTemplateRecord {
  id: string;
  name: string;
  description: string;
  kind: TemplateKind;
  category: TemplateCategory;
  fileName: string;
  sizeBytes: number;
  /** Base64-encoded binary .docx or .xlsx file */
  contentBase64: string;
  /** Optional editable source text for in-app Word templates */
  sourceText?: string;
  /** Optional rich Tiptap HTML source for in-app Word templates */
  sourceHtml?: string;
  /** Optional editable sheets for in-app Excel templates */
  sourceSheets?: SpreadsheetTemplateSheet[];
  variables: TemplateVariable[];
  isSystem?: boolean;
  usageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface TemplateCategoryMeta {
  id: TemplateCategory;
  labelVi: string;
  labelEn: string;
}

export const TEMPLATE_CATEGORIES: TemplateCategoryMeta[] = [
  { id: 'hanh-chinh', labelVi: 'Hành chính & Văn thư', labelEn: 'Administrative' },
  { id: 'hop-dong', labelVi: 'Hợp đồng & Biên bản', labelEn: 'Contracts & Minutes' },
  { id: 'tai-chinh', labelVi: 'Tài chính & Kế toán', labelEn: 'Finance & Accounting' },
  { id: 'kinh-doanh', labelVi: 'Báo giá & Kinh doanh', labelEn: 'Sales & Quotations' },
  { id: 'nhan-su', labelVi: 'Nhân sự & Chấm công', labelEn: 'HR & Timesheet' },
  { id: 'khac', labelVi: 'Mẫu tùy chỉnh khác', labelEn: 'Other Custom' },
];

export const MAX_TEMPLATE_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

const PLACEHOLDER_REGEX = /\{\{\s*([a-zA-Z0-9_.\-\u00C0-\u024F\u1E00-\u1EFF]+)\s*\}\}/g;

const KNOWN_VARIABLE_LABELS: Record<string, { label: string; sample: string }> = {
  so_hop_dong: { label: 'Số hợp đồng', sample: '01/2026/HĐDV-TM' },
  so_bien_ban: { label: 'Số biên bản', sample: '12/2026/BBBG' },
  ma_bao_gia: { label: 'Mã báo giá', sample: 'BG-2026-088' },
  ngay_ky: { label: 'Ngày ký', sample: '30/11/2026' },
  ngay_lap: { label: 'Ngày lập', sample: '30/11/2026' },
  ngay_de_nghi: { label: 'Ngày đề nghị', sample: '30/11/2026' },
  ngay_ban_giao: { label: 'Ngày bàn giao', sample: '30/11/2026' },
  ngay_bao_gia: { label: 'Ngày báo giá', sample: '30/11/2026' },
  thang_nam: { label: 'Tháng / Năm', sample: '11/2026' },
  ben_a_ten: { label: 'Tên Bên A (Khách hàng)', sample: 'Công ty TNHH Công nghệ Phương Nam' },
  ben_a_mst: { label: 'Mã số thuế Bên A', sample: '0108991234' },
  ben_a_dai_dien: { label: 'Đại diện Bên A', sample: 'Ông Nguyễn Văn Minh — Giám đốc' },
  ben_b_ten: { label: 'Tên Bên B (Cung cấp)', sample: 'Công ty Cổ phần Giải pháp TM Document' },
  ben_b_dai_dien: { label: 'Đại diện Bên B', sample: 'Bà Trần Thị Thu Hà — Phó Giám đốc' },
  ten_khach_hang: { label: 'Tên khách hàng / Đối tác', sample: 'Công ty TNHH Thương mại An Phát' },
  dia_chi: { label: 'Địa chỉ', sample: '128 Nguyễn Trãi, Thanh Xuân, Hà Nội' },
  so_dien_thoai: { label: 'Số điện thoại', sample: '0912 345 678' },
  ho_ten: { label: 'Họ và tên', sample: 'Nguyễn Hoàng Nam' },
  phong_ban: { label: 'Phòng ban / Bộ phận', sample: 'Phòng Hành chính — Tổng hợp' },
  nguoi_lap: { label: 'Người lập biểu', sample: 'Lê Thị Thanh Mai' },
  noi_dung: { label: 'Nội dung / Diễn giải', sample: 'Thanh toán chi phí in ấn và văn phòng phẩm tháng 11/2026' },
  so_tien: { label: 'Số tiền (VNĐ)', sample: '18.500.000' },
  so_tien_bang_chu: { label: 'Số tiền bằng chữ', sample: 'Mười tám triệu năm trăm nghìn đồng chẵn' },
  gia_tri_hop_dong: { label: 'Giá trị hợp đồng (VNĐ)', sample: '125.000.000' },
  thoi_han: { label: 'Thời hạn thực hiện', sample: '45 ngày kể từ ngày ký hợp đồng' },
  ben_giao: { label: 'Bên giao', sample: 'Phòng Công nghệ thông tin — Ông Phạm Quốc Huy' },
  ben_nhan: { label: 'Bên nhận', sample: 'Phòng Kế hoạch — Bà Vũ Ngọc Anh' },
  danh_sach_tai_san: { label: 'Danh mục bàn giao', sample: '02 Laptop Dell Latitude 5440, 01 Bộ hồ sơ thiết kế bản gốc' },
  ghi_chu: { label: 'Ghi chú', sample: 'Báo giá có hiệu lực trong vòng 15 ngày kể từ ngày phát hành.' },
  hieu_luc: { label: 'Hiệu lực báo giá', sample: '15 ngày kể từ ngày báo giá' },
};

export function humanizeVariableKey(key: string): string {
  const known = KNOWN_VARIABLE_LABELS[key.toLowerCase()];
  if (known) return known.label;
  return key
    .replace(/[_\-.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^./, (c) => c.toUpperCase());
}

export function defaultSampleForKey(key: string): string {
  const known = KNOWN_VARIABLE_LABELS[key.toLowerCase()];
  if (known) return known.sample;
  return '';
}

export function extractPlaceholderKeysFromText(text: string): string[] {
  const seen = new Set<string>();
  const matches = text.matchAll(PLACEHOLDER_REGEX);
  for (const m of matches) {
    const key = m[1]?.trim();
    if (key) seen.add(key);
  }
  return Array.from(seen);
}

export function mergeVariablesWithDetected(
  detectedKeys: string[],
  existing: TemplateVariable[] = []
): TemplateVariable[] {
  const existingMap = new Map(existing.map((v) => [v.key, v]));
  return detectedKeys.map((key) => {
    const prev = existingMap.get(key);
    if (prev) return prev;
    return {
      key,
      label: humanizeVariableKey(key),
      defaultValue: '',
      sampleValue: defaultSampleForKey(key),
    };
  });
}

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function base64ToUint8Array(base64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(base64, 'base64'));
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function replacePlaceholdersInPlainText(text: string, values: Record<string, string>): string {
  return text.replace(PLACEHOLDER_REGEX, (full, rawKey: string) => {
    const key = rawKey.trim();
    if (Object.prototype.hasOwnProperty.call(values, key) && values[key] !== undefined) {
      return values[key];
    }
    return full;
  });
}

/**
 * Replaces {{variable}} placeholders inside an XML block (e.g., <w:p> or <si>)
 * even when Word/Excel splits "{{var_name}}" across multiple adjacent text tags (<w:t> or <t>).
 * Preserves original run formatting (<w:rPr> / <rPr>) of the first run in each placeholder.
 */
function replacePlaceholdersAcrossXmlNodes(
  xmlBlock: string,
  tagName: 'w:t' | 't',
  values: Record<string, string>
): string {
  const regex =
    tagName === 'w:t'
      ? /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g
      : /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;

  const nodes: Array<{
    fullStart: number;
    fullEnd: number;
    openTag: string;
    decoded: string;
  }> = [];

  let m: RegExpExecArray | null;
  while ((m = regex.exec(xmlBlock)) !== null) {
    const full = m[0];
    const openEnd = full.indexOf('>') + 1;
    nodes.push({
      fullStart: m.index,
      fullEnd: m.index + full.length,
      openTag: full.slice(0, openEnd),
      decoded: decodeXmlEntities(m[1]),
    });
  }

  if (nodes.length === 0) return xmlBlock;

  const combined = nodes.map((n) => n.decoded).join('');
  if (!combined.includes('{{')) return xmlBlock;

  const replaced = replacePlaceholdersInPlainText(combined, values);
  if (replaced === combined) return xmlBlock;

  // Map each character index in `combined` to its node index and offset
  const nodeStarts: number[] = [];
  let cursor = 0;
  for (const n of nodes) {
    nodeStarts.push(cursor);
    cursor += n.decoded.length;
  }

  // Locate each placeholder span in `combined` and apply surgical edits across affected nodes
  const updatedTexts = nodes.map((n) => n.decoded);
  const matches = Array.from(combined.matchAll(PLACEHOLDER_REGEX));
  // Apply from end to start so earlier offsets remain valid
  for (let idx = matches.length - 1; idx >= 0; idx--) {
    const match = matches[idx];
    const rawKey = match[1]?.trim();
    if (!rawKey || !Object.prototype.hasOwnProperty.call(values, rawKey)) continue;
    const replacement = values[rawKey] ?? '';
    const matchStart = match.index ?? 0;
    const matchEnd = matchStart + match[0].length;

    let firstNodeIdx = -1;
    for (let i = 0; i < nodes.length; i++) {
      const nStart = nodeStarts[i];
      const nEnd = nStart + nodes[i].decoded.length;
      if (nEnd <= matchStart || nStart >= matchEnd) continue;

      const localStart = Math.max(0, matchStart - nStart);
      const localEnd = Math.min(nodes[i].decoded.length, matchEnd - nStart);

      if (firstNodeIdx === -1) {
        firstNodeIdx = i;
        updatedTexts[i] =
          updatedTexts[i].slice(0, localStart) + replacement + updatedTexts[i].slice(localEnd);
      } else {
        updatedTexts[i] = updatedTexts[i].slice(0, localStart) + updatedTexts[i].slice(localEnd);
      }
    }
  }

  // Rebuild xmlBlock replacing each text node
  const closeTag = tagName === 'w:t' ? '</w:t>' : '</t>';
  let out = '';
  let lastPos = 0;
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    out += xmlBlock.slice(lastPos, node.fullStart);
    const nextVal = updatedTexts[i];
    const needsPreserve = /^\s|\s$/.test(nextVal);
    let openTag = node.openTag;
    if (needsPreserve && !openTag.includes('xml:space="preserve"')) {
      openTag = openTag.replace(/>$/, ' xml:space="preserve">');
    }
    out += `${openTag}${escapeXml(nextVal)}${closeTag}`;
    lastPos = node.fullEnd;
  }
  out += xmlBlock.slice(lastPos);
  return out;
}

// ============================================================================
// WORD (.docx) ENGINE
// ============================================================================

export interface DocxInspectResult {
  variables: string[];
  previewHtml: string;
  plainText: string;
}

export async function inspectDocxTemplate(bytes: Uint8Array): Promise<DocxInspectResult> {
  const zip = await JSZip.loadAsync(bytes);
  const xmlPaths = Object.keys(zip.files).filter(
    (name) =>
      name === 'word/document.xml' ||
      /^word\/header\d*\.xml$/i.test(name) ||
      /^word\/footer\d*\.xml$/i.test(name)
  );

  const collectedTexts: string[] = [];
  for (const path of xmlPaths) {
    const file = zip.file(path);
    if (!file) continue;
    const xml = await file.async('string');
    const paragraphs = xml.match(/<w:p\b[\s\S]*?<\/w:p>/g) || [xml];
    for (const p of paragraphs) {
      const runs = Array.from(p.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)).map((m) =>
        decodeXmlEntities(m[1])
      );
      if (runs.length > 0) {
        collectedTexts.push(runs.join(''));
      }
    }
  }

  const plainText = collectedTexts.join('\n');
  const variables = extractPlaceholderKeysFromText(plainText);

  let previewHtml = '';
  try {
    const mammoth = await import('mammoth');
    const arrayBuffer = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength
    ) as ArrayBuffer;
    const res = await mammoth.convertToHtml({ arrayBuffer });
    previewHtml = res.value || '';
  } catch {
    previewHtml = collectedTexts
      .map((line) => `<p>${escapeXml(line)}</p>`)
      .join('');
  }

  return { variables, previewHtml, plainText };
}

export async function fillDocxTemplate(
  bytes: Uint8Array,
  values: Record<string, string>
): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(bytes);
  const xmlPaths = Object.keys(zip.files).filter(
    (name) =>
      name === 'word/document.xml' ||
      /^word\/header\d*\.xml$/i.test(name) ||
      /^word\/footer\d*\.xml$/i.test(name)
  );

  for (const path of xmlPaths) {
    const file = zip.file(path);
    if (!file) continue;
    const xml = await file.async('string');
    const nextXml = xml.replace(/<w:p\b[\s\S]*?<\/w:p>/g, (paraBlock) =>
      replacePlaceholdersAcrossXmlNodes(paraBlock, 'w:t', values)
    );
    zip.file(path, nextXml);
  }

  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

/**
 * Generates a clean, formatted Vietnamese-ready A4 .docx binary from structured text.
 * Supports:
 *  - `# Title` (centered bold heading)
 *  - `## Section` (bold section heading)
 *  - `| Col 1 | Col 2 |` (Word bordered table)
 *  - `> Centered quote / subtitle`
 *  - Regular paragraphs with `{{variables}}`
 */
export async function buildDocxFromTextTemplate(
  title: string,
  bodyText: string
): Promise<Uint8Array> {
  const lines = bodyText.replace(/\r\n/g, '\n').split('\n');
  const children: Array<Paragraph | Table> = [];

  let i = 0;
  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      children.push(new Paragraph({ text: '', spacing: { after: 80 } }));
      i++;
      continue;
    }

    // Markdown-style table block
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) {
        tableLines.push(lines[i].trim());
        i++;
      }
      const parsedRows = tableLines
        .filter((l) => !/^\|[\s\-:|]+\|$/.test(l))
        .map((l) =>
          l
            .slice(1, -1)
            .split('|')
            .map((cell) => cell.trim())
        );

      if (parsedRows.length > 0) {
        const colCount = Math.max(...parsedRows.map((r) => r.length));
        const tableRows = parsedRows.map((cells, rowIdx) => {
          const normalized = Array.from({ length: colCount }, (_, cIdx) => cells[cIdx] || '');
          return new TableRow({
            tableHeader: rowIdx === 0,
            children: normalized.map(
              (cellText) =>
                new TableCell({
                  width: { size: Math.floor(100 / colCount), type: WidthType.PERCENTAGE },
                  shading: rowIdx === 0 ? { fill: 'F1F5F9' } : undefined,
                  borders: {
                    top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                    bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                    left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                    right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                  },
                  children: [
                    new Paragraph({
                      spacing: { before: 60, after: 60 },
                      children: [
                        new TextRun({
                          text: cellText,
                          bold: rowIdx === 0,
                          font: 'Times New Roman',
                          size: 24,
                        }),
                      ],
                    }),
                  ],
                })
            ),
          });
        });

        children.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: tableRows,
          })
        );
        children.push(new Paragraph({ text: '', spacing: { after: 100 } }));
      }
      continue;
    }

    if (trimmed.startsWith('# ')) {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          alignment: AlignmentType.CENTER,
          spacing: { before: 120, after: 120 },
          children: [
            new TextRun({
              text: trimmed.slice(2).trim(),
              bold: true,
              font: 'Times New Roman',
              size: 30,
              color: '0F172A',
            }),
          ],
        })
      );
      i++;
      continue;
    }

    if (trimmed.startsWith('## ')) {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 180, after: 80 },
          children: [
            new TextRun({
              text: trimmed.slice(3).trim(),
              bold: true,
              font: 'Times New Roman',
              size: 26,
              color: '0F172A',
            }),
          ],
        })
      );
      i++;
      continue;
    }

    if (trimmed.startsWith('> ')) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 100 },
          children: [
            new TextRun({
              text: trimmed.slice(2).trim(),
              italics: true,
              font: 'Times New Roman',
              size: 24,
              color: '334155',
            }),
          ],
        })
      );
      i++;
      continue;
    }

    // Bold inline prefix like "Label: value"
    const colonIdx = raw.indexOf(':');
    const isFieldLine =
      colonIdx > 0 && colonIdx < 38 && !trimmed.startsWith('-') && !trimmed.startsWith('•');

    if (isFieldLine) {
      const prefix = raw.slice(0, colonIdx + 1);
      const rest = raw.slice(colonIdx + 1);
      children.push(
        new Paragraph({
          spacing: { after: 100, line: 276 },
          children: [
            new TextRun({
              text: prefix,
              bold: true,
              font: 'Times New Roman',
              size: 26,
            }),
            new TextRun({
              text: rest,
              font: 'Times New Roman',
              size: 26,
            }),
          ],
        })
      );
    } else {
      children.push(
        new Paragraph({
          spacing: { after: 100, line: 276 },
          children: [
            new TextRun({
              text: raw,
              font: 'Times New Roman',
              size: 26,
            }),
          ],
        })
      );
    }
    i++;
  }

  const doc = new Document({
    title,
    creator: 'TM Document',
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 1134, // 20mm
              bottom: 1134, // 20mm
              left: 1701, // 30mm (NĐ 30/2020)
              right: 850, // 15mm (NĐ 30/2020)
            },
          },
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const ab = await blob.arrayBuffer();
  return new Uint8Array(ab);
}

function escapeHtmlBasic(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Converts plain/markdown in-app Word template text (# Title, ## Heading, > Quote, | Table |)
 * into clean Tiptap-compatible HTML so legacy text templates open seamlessly in Tiptap.
 */
export function wordSourceTextToHtml(bodyText: string): string {
  const lines = (bodyText || '').replace(/\r\n/g, '\n').split('\n');
  const htmlParts: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) {
        tableLines.push(lines[i].trim());
        i += 1;
      }
      const parsedRows = tableLines
        .filter((l) => !/^\|[\s\-:|]+\|$/.test(l))
        .map((l) =>
          l
            .slice(1, -1)
            .split('|')
            .map((cell) => cell.trim())
        );
      if (parsedRows.length > 0) {
        const rowsHtml = parsedRows
          .map((cells, rIdx) => {
            const tag = rIdx === 0 ? 'th' : 'td';
            const cellsHtml = cells
              .map((c) => `<${tag}><p>${escapeHtmlBasic(c)}</p></${tag}>`)
              .join('');
            return `<tr>${cellsHtml}</tr>`;
          })
          .join('');
        htmlParts.push(`<table><tbody>${rowsHtml}</tbody></table>`);
      }
      continue;
    }

    if (trimmed.startsWith('# ')) {
      htmlParts.push(`<h1 style="text-align: center">${escapeHtmlBasic(trimmed.slice(2).trim())}</h1>`);
      i += 1;
      continue;
    }
    if (trimmed.startsWith('## ')) {
      htmlParts.push(`<h2>${escapeHtmlBasic(trimmed.slice(3).trim())}</h2>`);
      i += 1;
      continue;
    }
    if (trimmed.startsWith('### ')) {
      htmlParts.push(`<h3>${escapeHtmlBasic(trimmed.slice(4).trim())}</h3>`);
      i += 1;
      continue;
    }
    if (trimmed.startsWith('> ')) {
      htmlParts.push(
        `<p style="text-align: center"><em>${escapeHtmlBasic(trimmed.slice(2).trim())}</em></p>`
      );
      i += 1;
      continue;
    }

    const colonIdx = raw.indexOf(':');
    const isFieldLine =
      colonIdx > 0 && colonIdx < 38 && !trimmed.startsWith('-') && !trimmed.startsWith('•');
    if (isFieldLine) {
      const prefix = escapeHtmlBasic(raw.slice(0, colonIdx + 1));
      const rest = escapeHtmlBasic(raw.slice(colonIdx + 1));
      htmlParts.push(`<p><strong>${prefix}</strong>${rest}</p>`);
    } else {
      htmlParts.push(`<p>${escapeHtmlBasic(raw)}</p>`);
    }
    i += 1;
  }

  return htmlParts.join('') || '<p></p>';
}

/**
 * Extracts readable plain text from Tiptap HTML (useful for placeholder detection & fallback).
 */
export function htmlToPlainTemplateText(html: string): string {
  if (!html) return '';
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const lines: string[] = [];
    const walk = (el: Element) => {
      const tag = el.tagName.toLowerCase();
      if (tag === 'table') {
        const rows = Array.from(el.querySelectorAll('tr'));
        for (const tr of rows) {
          const cells = Array.from(tr.children).map((c) => (c.textContent || '').trim());
          lines.push(`| ${cells.join(' | ')} |`);
        }
        return;
      }
      if (tag === 'h1') {
        lines.push(`# ${(el.textContent || '').trim()}`);
        return;
      }
      if (tag === 'h2') {
        lines.push(`## ${(el.textContent || '').trim()}`);
        return;
      }
      if (tag === 'h3') {
        lines.push(`### ${(el.textContent || '').trim()}`);
        return;
      }
      if (tag === 'ul' || tag === 'ol') {
        const items = Array.from(el.children);
        items.forEach((li, idx) => {
          const prefix = tag === 'ol' ? `${idx + 1}. ` : '- ';
          lines.push(`${prefix}${(li.textContent || '').trim()}`);
        });
        return;
      }
      if (tag === 'p' || tag === 'blockquote' || tag === 'div') {
        lines.push((el.textContent || '').trim());
        return;
      }
      Array.from(el.children).forEach(walk);
    };
    Array.from(doc.body.children).forEach(walk);
    return lines.join('\n').trim();
  }
  return html
    .replace(/<\/(p|div|h1|h2|h3|li|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .trim();
}

function resolveDocxAlignment(el: Element): (typeof AlignmentType)[keyof typeof AlignmentType] | undefined {
  const style = (el.getAttribute('style') || '').toLowerCase();
  if (style.includes('text-align: center') || style.includes('text-align:center')) {
    return AlignmentType.CENTER;
  }
  if (style.includes('text-align: right') || style.includes('text-align:right')) {
    return AlignmentType.RIGHT;
  }
  if (style.includes('text-align: justify') || style.includes('text-align:justify')) {
    return AlignmentType.JUSTIFIED;
  }
  return undefined;
}

function collectTextRunsFromNode(
  node: Node,
  style: { bold?: boolean; italics?: boolean; underline?: boolean; size?: number; color?: string }
): TextRun[] {
  const runs: TextRun[] = [];
  if (node.nodeType === Node.TEXT_NODE) {
    const val = node.textContent || '';
    if (val) {
      runs.push(
        new TextRun({
          text: val,
          bold: style.bold,
          italics: style.italics,
          underline: style.underline ? { type: UnderlineType.SINGLE } : undefined,
          font: 'Times New Roman',
          size: style.size ?? 26,
          color: style.color,
        })
      );
    }
    return runs;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return runs;

  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  if (tag === 'br') {
    runs.push(new TextRun({ break: 1 }));
    return runs;
  }

  const nextStyle = {
    ...style,
    bold: style.bold || tag === 'strong' || tag === 'b',
    italics: style.italics || tag === 'em' || tag === 'i',
    underline: style.underline || tag === 'u',
  };

  for (const child of Array.from(el.childNodes)) {
    runs.push(...collectTextRunsFromNode(child, nextStyle));
  }
  return runs;
}

/**
 * Builds a real, cleanly formatted Word (.docx) binary from Tiptap HTML while preserving
 * bold/italic/underline, headings, alignment, lists, tables, and `{{variable}}` placeholders.
 */
export async function buildDocxFromHtmlTemplate(
  title: string,
  html: string
): Promise<Uint8Array> {
  if (typeof DOMParser === 'undefined') {
    return buildDocxFromTextTemplate(title, htmlToPlainTemplateText(html));
  }

  const parsed = new DOMParser().parseFromString(html || '<p></p>', 'text/html');
  const children: Array<Paragraph | Table> = [];

  const processElement = (el: Element) => {
    const tag = el.tagName.toLowerCase();

    if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
      const size = tag === 'h1' ? 30 : tag === 'h2' ? 26 : 24;
      const heading =
        tag === 'h1'
          ? HeadingLevel.HEADING_1
          : tag === 'h2'
          ? HeadingLevel.HEADING_2
          : HeadingLevel.HEADING_3;
      const runs = collectTextRunsFromNode(el, { bold: true, size, color: '0F172A' });
      children.push(
        new Paragraph({
          heading,
          alignment: resolveDocxAlignment(el) ?? (tag === 'h1' ? AlignmentType.CENTER : undefined),
          spacing: { before: tag === 'h1' ? 120 : 160, after: 100 },
          children: runs.length > 0 ? runs : [new TextRun({ text: '' })],
        })
      );
      return;
    }

    if (tag === 'p' || tag === 'blockquote') {
      const runs = collectTextRunsFromNode(el, {
        italics: tag === 'blockquote',
        size: 26,
      });
      children.push(
        new Paragraph({
          alignment: resolveDocxAlignment(el),
          spacing: { after: 100, line: 276 },
          children: runs.length > 0 ? runs : [new TextRun({ text: '' })],
        })
      );
      return;
    }

    if (tag === 'ul' || tag === 'ol') {
      const items = Array.from(el.children).filter((c) => c.tagName.toLowerCase() === 'li');
      items.forEach((li, idx) => {
        const prefix = tag === 'ol' ? `${idx + 1}. ` : '• ';
        const runs = collectTextRunsFromNode(li, { size: 26 });
        children.push(
          new Paragraph({
            alignment: resolveDocxAlignment(li),
            indent: { left: 360 },
            spacing: { after: 80, line: 276 },
            children: [
              new TextRun({ text: prefix, font: 'Times New Roman', size: 26 }),
              ...runs,
            ],
          })
        );
      });
      return;
    }

    if (tag === 'table') {
      const trNodes = Array.from(el.querySelectorAll('tr'));
      if (trNodes.length === 0) return;
      const colCount = Math.max(
        1,
        ...trNodes.map((tr) => Array.from(tr.children).filter((c) => c.tagName === 'TD' || c.tagName === 'TH').length)
      );
      const tableRows = trNodes.map((tr, rIdx) => {
        const cellNodes = Array.from(tr.children).filter(
          (c) => c.tagName === 'TD' || c.tagName === 'TH'
        );
        const isHeaderRow = rIdx === 0 && cellNodes.some((c) => c.tagName === 'TH');
        const normalizedCells = Array.from({ length: colCount }, (_, cIdx) => cellNodes[cIdx]);

        return new TableRow({
          tableHeader: isHeaderRow,
          children: normalizedCells.map((cellEl) => {
            const isTh = cellEl?.tagName === 'TH';
            const runs = cellEl
              ? collectTextRunsFromNode(cellEl, { bold: isTh, size: 24 })
              : [new TextRun({ text: '', font: 'Times New Roman', size: 24 })];
            return new TableCell({
              width: { size: Math.floor(100 / colCount), type: WidthType.PERCENTAGE },
              shading: isTh ? { fill: 'F1F5F9' } : undefined,
              borders: {
                top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
              },
              children: [
                new Paragraph({
                  spacing: { before: 60, after: 60 },
                  children: runs.length > 0 ? runs : [new TextRun({ text: '' })],
                }),
              ],
            });
          }),
        });
      });

      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: tableRows,
        })
      );
      children.push(new Paragraph({ text: '', spacing: { after: 100 } }));
      return;
    }

    Array.from(el.children).forEach(processElement);
  };

  Array.from(parsed.body.children).forEach(processElement);
  if (children.length === 0) {
    children.push(new Paragraph({ text: '' }));
  }

  const doc = new Document({
    title,
    creator: 'TM Document',
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 1134,
              bottom: 1134,
              left: 1701,
              right: 850,
            },
          },
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const ab = await blob.arrayBuffer();
  return new Uint8Array(ab);
}

// ============================================================================
// EXCEL (.xlsx) ENGINE
// ============================================================================

function colIndexToLetter(colIndex: number): string {
  let num = colIndex + 1;
  let letters = '';
  while (num > 0) {
    const rem = (num - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    num = Math.floor((num - 1) / 26);
  }
  return letters;
}

function cellRefToColIndex(ref: string): number {
  const letters = ref.replace(/\d+/g, '').toUpperCase();
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, idx - 1);
}

function asArray<T>(val: T | T[] | undefined | null): T[] {
  if (val === undefined || val === null) return [];
  return Array.isArray(val) ? val : [val];
}

function extractTextFromXmlNode(node: unknown): string {
  if (node === null || node === undefined) return '';
  if (typeof node === 'string' || typeof node === 'number' || typeof node === 'boolean') {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(extractTextFromXmlNode).join('');
  }
  if (typeof node === 'object') {
    const obj = node as Record<string, unknown>;
    if ('#text' in obj) return String(obj['#text'] ?? '');
    if ('t' in obj) return extractTextFromXmlNode(obj.t);
    if ('r' in obj) return extractTextFromXmlNode(obj.r);
  }
  return '';
}

export interface XlsxInspectResult {
  variables: string[];
  sheets: SpreadsheetTemplateSheet[];
}

export async function inspectXlsxTemplate(bytes: Uint8Array): Promise<XlsxInspectResult> {
  const zip = await JSZip.loadAsync(bytes);
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    trimValues: false,
    parseTagValue: false,
  });

  // 1. Parse shared strings
  const sharedStrings: string[] = [];
  const sharedStringsFile = zip.file('xl/sharedStrings.xml');
  if (sharedStringsFile) {
    const ssXml = await sharedStringsFile.async('string');
    const ssDoc = parser.parse(ssXml);
    const items = asArray(ssDoc?.sst?.si);
    for (const si of items) {
      sharedStrings.push(extractTextFromXmlNode(si));
    }
  }

  // 2. Parse workbook sheet names
  const sheetNames: string[] = [];
  const wbFile = zip.file('xl/workbook.xml');
  if (wbFile) {
    const wbXml = await wbFile.async('string');
    const wbDoc = parser.parse(wbXml);
    const sheetNodes = asArray(wbDoc?.workbook?.sheets?.sheet);
    for (const s of sheetNodes) {
      const name = typeof s?.['@_name'] === 'string' ? s['@_name'] : `Sheet ${sheetNames.length + 1}`;
      sheetNames.push(name);
    }
  }

  // 3. Parse each worksheet
  const sheetFiles = Object.keys(zip.files)
    .filter((f) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(f))
    .sort((a, b) => {
      const na = parseInt(a.match(/\d+/)?.[0] || '0', 10);
      const nb = parseInt(b.match(/\d+/)?.[0] || '0', 10);
      return na - nb;
    });

  const sheets: SpreadsheetTemplateSheet[] = [];
  const allTexts: string[] = [...sharedStrings];

  for (let sIdx = 0; sIdx < sheetFiles.length; sIdx++) {
    const file = zip.file(sheetFiles[sIdx]);
    if (!file) continue;
    const xml = await file.async('string');
    const doc = parser.parse(xml);
    const rowNodes = asArray(doc?.worksheet?.sheetData?.row);

    const grid: string[][] = [];
    let maxCol = 0;

    for (const rNode of rowNodes.slice(0, 80)) {
      const cells = asArray(rNode?.c);
      const rowArr: string[] = [];
      for (const c of cells) {
        const ref = typeof c?.['@_r'] === 'string' ? c['@_r'] : '';
        const colIdx = ref ? cellRefToColIndex(ref) : rowArr.length;
        if (colIdx > 25) continue;
        maxCol = Math.max(maxCol, colIdx + 1);

        const cellType = c?.['@_t'];
        let val = '';
        if (cellType === 's') {
          const ssIdx = parseInt(String(c?.v ?? ''), 10);
          val = Number.isFinite(ssIdx) ? sharedStrings[ssIdx] ?? '' : '';
        } else if (cellType === 'inlineStr') {
          val = extractTextFromXmlNode(c?.is);
        } else if (c?.v !== undefined && c?.v !== null) {
          val = String(c.v);
        } else if (c?.f !== undefined) {
          val = `=${extractTextFromXmlNode(c.f)}`;
        }
        rowArr[colIdx] = val;
        if (val) allTexts.push(val);
      }
      grid.push(rowArr);
    }

    const normalizedRows = grid.map((r) =>
      Array.from({ length: Math.max(maxCol, 1) }, (_, idx) => r[idx] ?? '')
    );

    sheets.push({
      name: sheetNames[sIdx] || `Sheet${sIdx + 1}`,
      rows: normalizedRows,
    });
  }

  const variables = extractPlaceholderKeysFromText(allTexts.join('\n'));
  return { variables, sheets };
}

export async function fillXlsxTemplate(
  bytes: Uint8Array,
  values: Record<string, string>
): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(bytes);

  // 1. Replace placeholders in sharedStrings.xml (including rich-text split runs inside <si>)
  const ssFile = zip.file('xl/sharedStrings.xml');
  if (ssFile) {
    const ssXml = await ssFile.async('string');
    const nextSsXml = ssXml.replace(/<si\b[\s\S]*?<\/si>/g, (siBlock) =>
      replacePlaceholdersAcrossXmlNodes(siBlock, 't', values)
    );
    zip.file('xl/sharedStrings.xml', nextSsXml);
  }

  // 2. Replace placeholders in inline strings <is> inside every worksheet
  const sheetPaths = Object.keys(zip.files).filter((f) =>
    /^xl\/worksheets\/sheet\d+\.xml$/i.test(f)
  );
  for (const path of sheetPaths) {
    const file = zip.file(path);
    if (!file) continue;
    const xml = await file.async('string');
    const nextXml = xml.replace(/<is\b[\s\S]*?<\/is>/g, (isBlock) =>
      replacePlaceholdersAcrossXmlNodes(isBlock, 't', values)
    );
    zip.file(path, nextXml);
  }

  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

/**
 * Generates a valid, styled OOXML .xlsx workbook from one or more sheets.
 * Opens cleanly in Microsoft Excel, Google Sheets, and LibreOffice Calc.
 */
export async function buildXlsxFromSheets(
  sheets: SpreadsheetTemplateSheet[]
): Promise<Uint8Array> {
  const safeSheets =
    sheets.length > 0
      ? sheets
      : [{ name: 'Sheet1', rows: [['Tiêu đề', 'Giá trị'], ['Mẫu', '{{gia_tri}}']] }];

  const zip = new JSZip();

  const sheetOverrides = safeSheets
    .map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join('');

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${sheetOverrides}
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
  );

  const wbSheetsXml = safeSheets
    .map((s, i) => {
      const cleanName = (s.name || `Sheet${i + 1}`).replace(/[\\/*?:[\]]/g, '').slice(0, 31) || `Sheet${i + 1}`;
      return `<sheet name="${escapeXml(cleanName)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`;
    })
    .join('');

  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>${wbSheetsXml}</sheets>
</workbook>`
  );

  const wbRelsXml = safeSheets
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
    )
    .join('');

  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${wbRelsXml}
  <Relationship Id="rId${safeSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
  );

  // Clean styles:
  // s=0: Default body (Calibri/Arial 11)
  // s=1: Title banner (Bold 13pt, navy text)
  // s=2: Table header (Bold 11pt, light slate fill, thin border)
  // s=3: Bordered table cell (11pt, thin border, wrap text)
  zip.file(
    'xl/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="3">
    <font><sz val="11"/><name val="Arial"/></font>
    <font><b/><sz val="13"/><color rgb="FF0F172A"/><name val="Arial"/></font>
    <font><b/><sz val="11"/><color rgb="FF0F172A"/><name val="Arial"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFCBD5E1"/></left>
      <right style="thin"><color rgb="FFCBD5E1"/></right>
      <top style="thin"><color rgb="FFCBD5E1"/></top>
      <bottom style="thin"><color rgb="FFCBD5E1"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="4">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="2" fillId="2" borderId="1" xfId="0"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0"><alignment vertical="center" wrapText="1"/></xf>
  </cellXfs>
</styleSheet>`
  );

  for (let sIdx = 0; sIdx < safeSheets.length; sIdx++) {
    const sheet = safeSheets[sIdx];
    const maxCols = Math.max(1, ...sheet.rows.map((r) => r.length));

    // Calculate column widths
    const colWidths: number[] = Array.from({ length: maxCols }, () => 14);
    for (const row of sheet.rows) {
      row.forEach((cell, cIdx) => {
        const len = Math.min(48, Math.max(12, String(cell || '').length + 4));
        if (len > colWidths[cIdx]) colWidths[cIdx] = len;
      });
    }

    const colsXml = colWidths
      .map(
        (w, idx) =>
          `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`
      )
      .join('');

    // Detect table header row (first row with >= 3 non-empty cells)
    const tableHeaderRowIdx = sheet.rows.findIndex(
      (r) => r.filter((c) => c.trim().length > 0).length >= 3
    );

    const rowsXml = sheet.rows
      .map((row, rIdx) => {
        const rowNum = rIdx + 1;
        const cellsXml = row
          .map((rawVal, cIdx) => {
            const val = String(rawVal ?? '');
            const ref = `${colIndexToLetter(cIdx)}${rowNum}`;
            let styleId = 0;
            if (rIdx === 0) styleId = 1;
            else if (tableHeaderRowIdx >= 0 && rIdx === tableHeaderRowIdx) styleId = 2;
            else if (tableHeaderRowIdx >= 0 && rIdx > tableHeaderRowIdx && row.some((x) => x.trim())) {
              styleId = 3;
            }

            const trimmed = val.trim();
            if (trimmed.startsWith('=') && trimmed.length > 1) {
              return `<c r="${ref}" s="${styleId}"><f>${escapeXml(trimmed.slice(1))}</f></c>`;
            }
            if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
              return `<c r="${ref}" s="${styleId}"><v>${trimmed}</v></c>`;
            }
            return `<c r="${ref}" t="inlineStr" s="${styleId}"><is><t xml:space="preserve">${escapeXml(val)}</t></is></c>`;
          })
          .join('');
        return `<row r="${rowNum}">${cellsXml}</row>`;
      })
      .join('');

    zip.file(
      `xl/worksheets/sheet${sIdx + 1}.xml`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <cols>${colsXml}</cols>
  <sheetData>${rowsXml}</sheetData>
</worksheet>`
    );
  }

  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

// ============================================================================
// BATCH CSV / TSV PARSER & MAIL-MERGE ZIP GENERATOR
// ============================================================================

export function parseDelimitedBatchText(
  rawText: string
): { headers: string[]; rows: Array<Record<string, string>> } {
  const clean = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!clean) return { headers: [], rows: [] };

  // Detect tab-separated (pasted directly from Excel/Google Sheets) vs comma/semicolon CSV
  const firstLine = clean.split('\n')[0] || '';
  const delimiter = firstLine.includes('\t')
    ? '\t'
    : firstLine.split(';').length > firstLine.split(',').length
    ? ';'
    : ',';

  const matrix: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"' && clean[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) matrix.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) matrix.push(row);

  if (matrix.length < 2) {
    return { headers: matrix[0] || [], rows: [] };
  }

  const headers = matrix[0].map((h) => h.replace(/^\{\{|\}\}$/g, '').trim());
  const rows = matrix.slice(1).map((r) => {
    const rec: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (h) rec[h] = r[idx] ?? '';
    });
    return rec;
  });

  return { headers, rows };
}

export function sanitizeFileNamePart(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, (m) => (m === 'đ' ? 'd' : 'D'))
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
}

export async function generateBatchTemplateZip(
  template: DocumentTemplateRecord,
  records: Array<Record<string, string>>,
  fileNamePattern?: string
): Promise<{ blob: Blob; count: number; zipFileName: string }> {
  const zip = new JSZip();
  const baseBytes = base64ToUint8Array(template.contentBase64);
  const ext = template.kind === 'xlsx' ? 'xlsx' : 'docx';
  const baseSlug = sanitizeFileNamePart(template.name) || 'template';
  const usedNames = new Set<string>();

  for (let i = 0; i < records.length; i++) {
    const row = records[i];
    const filled =
      template.kind === 'xlsx'
        ? await fillXlsxTemplate(baseBytes, row)
        : await fillDocxTemplate(baseBytes, row);

    let outName = fileNamePattern?.trim()
      ? replacePlaceholdersInPlainText(fileNamePattern.trim(), row)
      : `${baseSlug}-${String(i + 1).padStart(2, '0')}`;
    outName = sanitizeFileNamePart(outName) || `${baseSlug}-${i + 1}`;
    let candidate = `${outName}.${ext}`;
    let dup = 2;
    while (usedNames.has(candidate)) {
      candidate = `${outName}-${dup}.${ext}`;
      dup++;
    }
    usedNames.add(candidate);
    zip.file(candidate, filled);
  }

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  return {
    blob,
    count: records.length,
    zipFileName: `${baseSlug}-hang-loat-${records.length}-file.zip`,
  };
}

// ============================================================================
// BUILT-IN STARTER TEMPLATES (3 WORD .DOCX + 2 EXCEL .XLSX)
// ============================================================================

export async function createStarterTemplates(): Promise<DocumentTemplateRecord[]> {
  const now = new Date().toISOString();

  const hopDongText = `CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM
> Độc lập - Tự do - Hạnh phúc
# HỢP ĐỒNG CUNG CẤP DỊCH VỤ
> Số: {{so_hop_dong}} — Ngày ký: {{ngay_ky}}

## Điều 1. Thông tin các bên
Bên A (Bên sử dụng dịch vụ): {{ben_a_ten}}
Mã số thuế: {{ben_a_mst}}
Đại diện: {{ben_a_dai_dien}}
Địa chỉ: {{dia_chi}}

Bên B (Bên cung cấp dịch vụ): {{ben_b_ten}}
Đại diện: {{ben_b_dai_dien}}

## Điều 2. Nội dung và giá trị hợp đồng
Nội dung công việc: {{noi_dung}}
Tổng giá trị hợp đồng: {{gia_tri_hop_dong}} VNĐ
Bằng chữ: {{so_tien_bang_chu}}
Thời hạn thực hiện: {{thoi_han}}

## Điều 3. Cam kết chung
Hai bên cam kết thực hiện đầy đủ nghĩa vụ theo đúng tiến độ và chất lượng đã thỏa thuận. Hợp đồng được lập thành 02 bản có giá trị pháp lý như nhau.

| ĐẠI DIỆN BÊN A | ĐẠI DIỆN BÊN B |
| {{ben_a_dai_dien}} | {{ben_b_dai_dien}} |`;

  const deNghiText = `CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM
> Độc lập - Tự do - Hạnh phúc
# GIẤY ĐỀ NGHỊ THANH TOÁN
> Ngày {{ngay_de_nghi}}

Kính gửi: Ban Giám đốc và Phòng Tài chính — Kế toán
Họ và tên người đề nghị: {{ho_ten}}
Bộ phận / Phòng ban: {{phong_ban}}
Nội dung thanh toán: {{noi_dung}}
Số tiền đề nghị: {{so_tien}} VNĐ
Bằng chữ: {{so_tien_bang_chu}}
Ghi chú chứng từ kèm theo: {{ghi_chu}}

| Người đề nghị | Trưởng bộ phận | Kế toán trưởng | Phê duyệt |
| {{ho_ten}} | Ký, ghi rõ họ tên | Ký, ghi rõ họ tên | Ký, đóng dấu |`;

  const bienBanText = `CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM
> Độc lập - Tự do - Hạnh phúc
# BIÊN BẢN BÀN GIAO TÀI LIỆU / THIẾT BỊ
> Số: {{so_bien_ban}} — Ngày {{ngay_ban_giao}}

## 1. Thành phần tham gia
Bên giao: {{ben_giao}}
Bên nhận: {{ben_nhan}}

## 2. Nội dung bàn giao
Danh mục tài sản / hồ sơ: {{danh_sach_tai_san}}
Tình trạng & ghi chú: {{ghi_chu}}

Biên bản được lập thành 02 bản, mỗi bên giữ 01 bản làm cơ sở đối chiếu.

| ĐẠI DIỆN BÊN GIAO | ĐẠI DIỆN BÊN NHẬN |
| {{ben_giao}} | {{ben_nhan}} |`;

  const baoGiaSheets: SpreadsheetTemplateSheet[] = [
    {
      name: 'Bao_Gia',
      rows: [
        ['BẢNG BÁO GIÁ SẢN PHẨM & DỊCH VỤ', '', '', '', '', ''],
        ['Mã báo giá:', '{{ma_bao_gia}}', '', 'Ngày lập:', '{{ngay_bao_gia}}', ''],
        ['Khách hàng:', '{{ten_khach_hang}}', '', 'Người lập:', '{{nguoi_lap}}', ''],
        ['Địa chỉ:', '{{dia_chi}}', '', 'Hiệu lực:', '{{hieu_luc}}', ''],
        ['', '', '', '', '', ''],
        ['STT', 'Hạng mục / Tên sản phẩm', 'Đơn vị', 'Số lượng', 'Đơn giá (VNĐ)', 'Thành tiền (VNĐ)'],
        ['1', '{{noi_dung}}', 'Gói', '1', '12500000', '=D7*E7'],
        ['2', 'Chi phí triển khai & đào tạo sử dụng', 'Buổi', '2', '2500000', '=D8*E8'],
        ['3', 'Bảo trì & hỗ trợ kỹ thuật 12 tháng', 'Năm', '1', '3500000', '=D9*E9'],
        ['', 'TỔNG CỘNG TRƯỚC VAT', '', '', '', '=SUM(F7:F9)'],
        ['', 'Thuế VAT (8%)', '', '', '', '=F10*0.08'],
        ['', 'TỔNG THANH TOÁN', '', '', '', '=F10+F11'],
        ['', '', '', '', '', ''],
        ['Ghi chú:', '{{ghi_chu}}', '', '', '', ''],
      ],
    },
  ];

  const chamCongSheets: SpreadsheetTemplateSheet[] = [
    {
      name: 'Bang_Cham_Cong',
      rows: [
        ['BẢNG TỔNG HỢP CHẤM CÔNG & LƯƠNG THÁNG {{thang_nam}}', '', '', '', '', ''],
        ['Phòng ban:', '{{phong_ban}}', '', 'Ngày lập:', '{{ngay_lap}}', ''],
        ['Người lập biểu:', '{{nguoi_lap}}', '', 'Ghi chú:', '{{ghi_chu}}', ''],
        ['', '', '', '', '', ''],
        ['Mã NV', 'Họ và tên', 'Ngày công chuẩn', 'Công thực tế', 'Phụ cấp (VNĐ)', 'Ghi chú'],
        ['NV001', '{{ho_ten}}', '22', '22', '1500000', 'Đủ công'],
        ['NV002', 'Trần Minh Quân', '22', '21.5', '1200000', 'Nghỉ phép 0.5 ngày'],
        ['NV003', 'Phạm Thu Trang', '22', '22', '1200000', 'Đủ công'],
        ['', 'TỔNG CỘNG', '=SUM(C6:C8)', '=SUM(D6:D8)', '=SUM(E6:E8)', ''],
      ],
    },
  ];

  const [hopDongBytes, deNghiBytes, bienBanBytes, baoGiaBytes, chamCongBytes] = await Promise.all([
    buildDocxFromTextTemplate('Hợp đồng cung cấp dịch vụ', hopDongText),
    buildDocxFromTextTemplate('Giấy đề nghị thanh toán', deNghiText),
    buildDocxFromTextTemplate('Biên bản bàn giao tài liệu thiết bị', bienBanText),
    buildXlsxFromSheets(baoGiaSheets),
    buildXlsxFromSheets(chamCongSheets),
  ]);

  const makeRecord = (params: {
    id: string;
    name: string;
    description: string;
    kind: TemplateKind;
    category: TemplateCategory;
    fileName: string;
    bytes: Uint8Array;
    sourceText?: string;
    sourceSheets?: SpreadsheetTemplateSheet[];
  }): DocumentTemplateRecord => {
    const rawForVars =
      params.sourceText ||
      (params.sourceSheets
        ? params.sourceSheets.flatMap((s) => s.rows.flat()).join('\n')
        : '');
    const keys = extractPlaceholderKeysFromText(rawForVars);
    return {
      id: params.id,
      name: params.name,
      description: params.description,
      kind: params.kind,
      category: params.category,
      fileName: params.fileName,
      sizeBytes: params.bytes.byteLength,
      contentBase64: uint8ArrayToBase64(params.bytes),
      sourceText: params.sourceText,
      sourceSheets: params.sourceSheets,
      variables: mergeVariablesWithDetected(keys),
      isSystem: true,
      usageCount: 0,
      createdAt: now,
      updatedAt: now,
    };
  };

  return [
    makeRecord({
      id: 'tpl-word-hop-dong-dich-vu',
      name: 'Hợp đồng cung cấp dịch vụ',
      description: 'Mẫu hợp đồng Word chuẩn A4 (lề NĐ 30/2020) có sẵn bảng ký hai bên và biến điền tự động.',
      kind: 'docx',
      category: 'hop-dong',
      fileName: 'mau-hop-dong-dich-vu.docx',
      bytes: hopDongBytes,
      sourceText: hopDongText,
    }),
    makeRecord({
      id: 'tpl-word-de-nghi-thanh-toan',
      name: 'Giấy đề nghị thanh toán / tạm ứng',
      description: 'Biểu mẫu nội bộ đề nghị thanh toán có khung chữ ký 4 cấp phê duyệt.',
      kind: 'docx',
      category: 'tai-chinh',
      fileName: 'mau-giay-de-nghi-thanh-toan.docx',
      bytes: deNghiBytes,
      sourceText: deNghiText,
    }),
    makeRecord({
      id: 'tpl-word-bien-ban-ban-giao',
      name: 'Biên bản bàn giao tài liệu & thiết bị',
      description: 'Mẫu biên bản bàn giao hành chính gọn gàng, hỗ trợ điền nhanh và xuất hàng loạt.',
      kind: 'docx',
      category: 'hanh-chinh',
      fileName: 'mau-bien-ban-ban-giao.docx',
      bytes: bienBanBytes,
      sourceText: bienBanText,
    }),
    makeRecord({
      id: 'tpl-excel-bao-gia-dich-vu',
      name: 'Bảng báo giá sản phẩm & dịch vụ',
      description: 'Mẫu Excel (.xlsx) có sẵn công thức SUM, tính VAT 8%, đường viền bảng và biến khách hàng.',
      kind: 'xlsx',
      category: 'kinh-doanh',
      fileName: 'mau-bang-bao-gia.xlsx',
      bytes: baoGiaBytes,
      sourceSheets: baoGiaSheets,
    }),
    makeRecord({
      id: 'tpl-excel-cham-cong-thang',
      name: 'Bảng tổng hợp chấm công tháng',
      description: 'Mẫu bảng tính Excel quản lý công & phụ cấp phòng ban kèm công thức tổng hợp sẵn.',
      kind: 'xlsx',
      category: 'nhan-su',
      fileName: 'mau-bang-cham-cong.xlsx',
      bytes: chamCongBytes,
      sourceSheets: chamCongSheets,
    }),
  ];
}
