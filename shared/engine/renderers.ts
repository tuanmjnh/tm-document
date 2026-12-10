import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  Packer,
  PageNumber,
  PageOrientation,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import type { Block, DocModel, Inline, TableCell as DocTableCell } from '@/shared/docmodel/schema';
import { formatVnDate, inlineToPlainText } from '@/shared/docmodel/schema';
import type { StyleProfile } from '@/shared/profiles/vn-profiles';
import type { FormatId } from '@/shared/engine/registry';

const TWIPS_PER_MM = 56.6929;
const mmToTwips = (mm: number) => Math.round(mm * TWIPS_PER_MM);

export interface RenderResult {
  blob: Blob;
  filename: string;
  mime: string;
  previewText?: string;
}

export interface RenderDocOptions {
  orientation?: 'auto' | 'portrait' | 'landscape';
  tableStyle?: 'original' | 'styled';
}

export async function renderDocModel(
  model: DocModel,
  format: FormatId,
  profile?: StyleProfile,
  options?: RenderDocOptions
): Promise<RenderResult> {
  const baseName = (model.meta.title || 'tai-lieu')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'tai-lieu';

  switch (format) {
    case 'docx': {
      const blob = await renderToDocx(model, profile, options);
      return {
        blob,
        filename: `${baseName}.docx`,
        mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      };
    }
    case 'pdf': {
      const blob = await renderToPdf(model, profile);
      return { blob, filename: `${baseName}.pdf`, mime: 'application/pdf' };
    }
    case 'md': {
      const md = renderToMarkdown(model);
      return {
        blob: new Blob([md], { type: 'text/markdown;charset=utf-8' }),
        filename: `${baseName}.md`,
        mime: 'text/markdown',
        previewText: md,
      };
    }
    case 'html': {
      const html = renderToHtml(model, profile, options);
      return {
        blob: new Blob([html], { type: 'text/html;charset=utf-8' }),
        filename: `${baseName}.html`,
        mime: 'text/html',
        previewText: html,
      };
    }
    case 'xlsx': {
      const blob = await renderToXlsx(model);
      return {
        blob,
        filename: `${baseName}.xlsx`,
        mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      };
    }
    case 'csv': {
      const csv = renderToCsv(model);
      return {
        blob: new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }),
        filename: `${baseName}.csv`,
        mime: 'text/csv',
        previewText: csv,
      };
    }
    case 'json': {
      const json = JSON.stringify(model, null, 2);
      return {
        blob: new Blob([json], { type: 'application/json;charset=utf-8' }),
        filename: `${baseName}.json`,
        mime: 'application/json',
        previewText: json,
      };
    }
    case 'xml': {
      const xml = renderToXml(model);
      return {
        blob: new Blob([xml], { type: 'application/xml;charset=utf-8' }),
        filename: `${baseName}.xml`,
        mime: 'application/xml',
        previewText: xml,
      };
    }
    default: {
      const txt = renderToPlainText(model);
      return {
        blob: new Blob([txt], { type: 'text/plain;charset=utf-8' }),
        filename: `${baseName}.txt`,
        mime: 'text/plain',
        previewText: txt,
      };
    }
  }
}

function normalizeHexColor(raw?: string): string | undefined {
  if (!raw) return undefined;
  const clean = raw.trim().replace(/^#/, '');
  if (/^[0-9a-f]{6}$/i.test(clean)) return clean.toUpperCase();
  if (/^[0-9a-f]{3}$/i.test(clean)) {
    return clean
      .split('')
      .map((ch) => ch + ch)
      .join('')
      .toUpperCase();
  }
  return undefined;
}

function isDarkHexBg(hex?: string): boolean {
  const clean = normalizeHexColor(hex);
  if (!clean) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
  return luminance < 135;
}

function inlinesToTextRuns(
  inlines: Inline[],
  font: string,
  sizeHalfPt: number,
  colorHex?: string
): TextRun[] {
  const runs: TextRun[] = [];
  for (const node of inlines) {
    if (node.type === 'text') {
      runs.push(
        new TextRun({
          text: node.text,
          font,
          size: sizeHalfPt,
          color: colorHex,
          bold: node.marks?.includes('bold'),
          italics: node.marks?.includes('italic'),
          underline: node.marks?.includes('underline') ? {} : undefined,
          strike: node.marks?.includes('strike'),
        })
      );
    } else if (node.type === 'break') {
      runs.push(new TextRun({ break: 1 }));
    } else if (node.type === 'link') {
      runs.push(...inlinesToTextRuns(node.content, font, sizeHalfPt, colorHex));
    }
  }
  return runs;
}

function mapAlignment(align?: string) {
  switch (align) {
    case 'center':
      return AlignmentType.CENTER;
    case 'right':
      return AlignmentType.RIGHT;
    case 'justify':
      return AlignmentType.BOTH;
    default:
      return AlignmentType.LEFT;
  }
}

async function renderToDocx(
  model: DocModel,
  profile?: StyleProfile,
  options?: RenderDocOptions
): Promise<Blob> {
  const font = profile?.font.family || model.page.fontFamily || 'Times New Roman';
  const bodyPt = profile?.page.defaultFontSizePt || model.page.defaultFontSizePt || 14;
  const bodyHalfPt = bodyPt * 2;
  const margins = profile?.page.marginsMm || model.page.marginsMm;
  const children: (Paragraph | Table)[] = [];

  const noBorder = {
    top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  };

  // Vietnamese standard two-column header table
  if (model.meta.vn) {
    const vn = model.meta.vn;
    const isParty = profile?.id === 'vn-dang-05hd-2026';
    const quocHieuText = isParty ? 'ĐẢNG CỘNG SẢN VIỆT NAM' : 'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM';
    const tieuNguText = isParty ? '★' : 'Độc lập - Tự do - Hạnh phúc';

    const leftParagraphs: Paragraph[] = [];
    if (vn.coQuanChuQuan) {
      leftParagraphs.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [new TextRun({ text: vn.coQuanChuQuan.toUpperCase(), font, size: 24 })],
        })
      );
    }
    leftParagraphs.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: '000000', space: 4 } },
        spacing: { after: 120 },
        children: [new TextRun({ text: vn.tenCoQuan.toUpperCase(), font, size: 26, bold: true })],
      })
    );
    if (vn.soKyHieu) {
      leftParagraphs.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 80 },
          children: [new TextRun({ text: `Số: ${vn.soKyHieu}`, font, size: 26 })],
        })
      );
    }

    const rightParagraphs: Paragraph[] = [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new TextRun({ text: quocHieuText, font, size: 25, bold: true })],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: '000000', space: 4 } },
        spacing: { after: 120 },
        children: [new TextRun({ text: tieuNguText, font, size: 27, bold: true })],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 80 },
        children: [
          new TextRun({
            text: `${vn.diaDanh || 'Hà Nội'}, ${formatVnDate(vn.ngayThangNam)}`,
            font,
            size: 26,
            italics: true,
          }),
        ],
      }),
    ];

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              new TableCell({ width: { size: 42, type: WidthType.PERCENTAGE }, borders: noBorder, children: leftParagraphs }),
              new TableCell({ width: { size: 58, type: WidthType.PERCENTAGE }, borders: noBorder, children: rightParagraphs }),
            ],
          }),
        ],
      })
    );

    if (vn.tenLoai) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 240, after: 60 },
          children: [new TextRun({ text: vn.tenLoai.toUpperCase(), font, size: 28, bold: true })],
        })
      );
    }
    if (vn.trichYeu) {
      children.push(
        new Paragraph({
          alignment: vn.tenLoai ? AlignmentType.CENTER : AlignmentType.LEFT,
          spacing: { before: vn.tenLoai ? 40 : 200, after: 160 },
          children: [new TextRun({ text: vn.trichYeu, font, size: bodyHalfPt, bold: Boolean(vn.tenLoai) })],
        })
      );
    }
    if (vn.kinhGui && vn.kinhGui.length > 0) {
      vn.kinhGui.forEach((kg, idx) => {
        children.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: idx === vn.kinhGui!.length - 1 ? 180 : 40 },
            children: [
              new TextRun({
                text: idx === 0 ? `Kính gửi: ${kg}` : kg,
                font,
                size: bodyHalfPt,
              }),
            ],
          })
        );
      });
    }
    if (vn.canCu && vn.canCu.length > 0) {
      vn.canCu.forEach((cc) => {
        children.push(
          new Paragraph({
            alignment: AlignmentType.BOTH,
            indent: { firstLine: mmToTwips(10) },
            spacing: { after: 80 },
            children: [new TextRun({ text: cc, font, size: bodyHalfPt, italics: true })],
          })
        );
      });
    }
  }

  const maxTableCols = model.body.reduce((max, blk) => {
    if (blk.type !== 'table') return max;
    const tblMax = blk.rows.reduce(
      (rMax, r) => Math.max(rMax, r.cells.reduce((sum, c) => sum + (c.colSpan || 1), 0)),
      0
    );
    return Math.max(max, tblMax);
  }, 0);
  const isLandscape =
    options?.orientation === 'landscape' ||
    (options?.orientation !== 'portrait' &&
      (model.page.orientation === 'landscape' || maxTableCols >= 8));
  const printableWidthTwips = mmToTwips((isLandscape ? 297 : 210) - margins.left - margins.right);
  let recipientsBlock: string[] | null = null;
  let signatureBlock: { quyenHan?: string; chucVu: string; hoTen: string } | null = null;

  for (const blk of model.body) {
    if (blk.type === 'recipients') {
      recipientsBlock = blk.items;
      continue;
    }
    if (blk.type === 'signature') {
      signatureBlock = blk.block;
      continue;
    }
    if (blk.type === 'heading') {
      const headingLvl = blk.level === 1 ? HeadingLevel.HEADING_1 : HeadingLevel.HEADING_2;
      const headingHalfPt = blk.level === 1 ? Math.max(bodyHalfPt + 6, 30) : Math.max(bodyHalfPt + 2, 24);
      const headingColor = blk.level === 1 && !profile ? '1B365D' : undefined;
      children.push(
        new Paragraph({
          heading: headingLvl,
          alignment: blk.level === 1 ? AlignmentType.CENTER : AlignmentType.LEFT,
          spacing: { before: 160, after: 100 },
          children: inlinesToTextRuns(blk.content, font, headingHalfPt, headingColor),
        })
      );
    } else if (blk.type === 'paragraph') {
      const align = blk.style?.align || (profile ? 'justify' : 'left');
      const firstLineMm =
        blk.style?.firstLineIndentMm !== undefined
          ? blk.style.firstLineIndentMm
          : align === 'justify' && profile
          ? 10
          : 0;
      const paraHalfPt =
        !profile && blk.style?.fontSizePt && blk.style.fontSizePt >= 7 && blk.style.fontSizePt <= 36
          ? Math.round(blk.style.fontSizePt * 2)
          : bodyHalfPt;
      children.push(
        new Paragraph({
          alignment: mapAlignment(align),
          indent: firstLineMm > 0 ? { firstLine: mmToTwips(firstLineMm) } : undefined,
          spacing: {
            before: blk.style?.spaceBeforePt ? Math.round(blk.style.spaceBeforePt * 20) : undefined,
            after: blk.style?.spaceAfterPt !== undefined ? Math.round(blk.style.spaceAfterPt * 20) : 80,
            line: Math.round((blk.style?.lineSpacing ?? 1.15) * 240),
          },
          children: inlinesToTextRuns(blk.content, font, paraHalfPt),
        })
      );
    } else if (blk.type === 'list') {
      blk.items.forEach((item, idx) => {
        const prefix = blk.ordered ? `${idx + 1}. ` : '- ';
        children.push(
          new Paragraph({
            alignment: AlignmentType.BOTH,
            indent: { left: mmToTwips(10) },
            spacing: { after: 80 },
            children: [
              new TextRun({ text: prefix, font, size: bodyHalfPt }),
              ...inlinesToTextRuns(item.content, font, bodyHalfPt),
            ],
          })
        );
      });
    } else if (blk.type === 'table') {
      const useStyledColors = options?.tableStyle === 'styled';
      const isBorderless = blk.borders === 'none';
      const isCalloutOuter = blk.borders === 'outer' && blk.rows.length === 1 && blk.rows[0].cells.length === 1;
      const cellBorder = isBorderless
        ? noBorder
        : isCalloutOuter
        ? {
            top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
            right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
            left: { style: BorderStyle.SINGLE, size: 18, color: '1B365D' },
            bottom: { style: BorderStyle.SINGLE, size: 12, color: '1B365D' },
          }
        : {
            top: { style: BorderStyle.SINGLE, size: 4, color: useStyledColors ? 'CBD5E1' : '8C9BA5' },
            bottom: { style: BorderStyle.SINGLE, size: 4, color: useStyledColors ? 'CBD5E1' : '8C9BA5' },
            left: { style: BorderStyle.SINGLE, size: 4, color: useStyledColors ? 'CBD5E1' : '8C9BA5' },
            right: { style: BorderStyle.SINGLE, size: 4, color: useStyledColors ? 'CBD5E1' : '8C9BA5' },
          };

      const totalCols = Math.max(
        1,
        ...blk.rows.map((r) => r.cells.reduce((sum, c) => sum + (c.colSpan || 1), 0))
      );

      let columnWidths: number[];
      if (blk.columnWidthsMm && blk.columnWidthsMm.length === totalCols) {
        const declaredSum = blk.columnWidthsMm.reduce((a, b) => a + Math.max(4, b), 0) || 1;
        columnWidths = blk.columnWidthsMm.map((mm) =>
          Math.max(420, Math.round((Math.max(4, mm) / declaredSum) * printableWidthTwips))
        );
      } else {
        // Estimate proportional column weights based on non-merged cells
        const colWeights = new Array<number>(totalCols).fill(8);
        for (const r of blk.rows) {
          let colPtr = 0;
          for (const c of r.cells) {
            const span = c.colSpan || 1;
            if (span === 1 && colPtr < totalCols) {
              const firstLine = inlineToPlainText(c.content).split('\n')[0] || '';
              const w = Math.min(48, Math.max(6, firstLine.length));
              colWeights[colPtr] = Math.max(colWeights[colPtr], w);
            }
            colPtr += span;
          }
        }
        const weightSum = colWeights.reduce((a, b) => a + b, 0) || totalCols;
        columnWidths = colWeights.map((w) =>
          Math.max(480, Math.round((w / weightSum) * printableWidthTwips))
        );
      }

      const cellHalfPt = Math.min(bodyHalfPt, 22);

      const inlinesToCellParagraphs = (
        inlines: Inline[],
        align: 'left' | 'center' | 'right' | 'justify' | undefined,
        textColorHex?: string
      ) => {
        const groups: Inline[][] = [[]];
        for (const node of inlines) {
          if (node.type === 'break') {
            groups.push([]);
          } else {
            groups[groups.length - 1].push(node);
          }
        }
        return groups.map(
          (g) =>
            new Paragraph({
              alignment: mapAlignment(align || 'left'),
              spacing: { before: 20, after: 30, line: 270 },
              children: inlinesToTextRuns(g, font, cellHalfPt, textColorHex),
            })
        );
      };

      const rows = blk.rows.map((r) => {
        const isHeaderRow = r.cells.length > 0 && r.cells.every((c) => Boolean(c.header));
        const rowCharLen = r.cells.reduce((acc, c) => acc + inlineToPlainText(c.content).length, 0);
        // Allow very long multi-paragraph specification rows (>900 chars) to flow naturally across Word pages
        const keepRowTogether = rowCharLen <= 900;
        let colPtr = 0;
        return new TableRow({
          tableHeader: isHeaderRow,
          cantSplit: keepRowTogether,
          children: r.cells.map((c) => {
            const span = c.colSpan && c.colSpan > 1 ? c.colSpan : 1;
            const cellWidthTwips = columnWidths
              .slice(colPtr, colPtr + span)
              .reduce((a, b) => a + b, 0);
            colPtr += span;
            const explicitFill = normalizeHexColor(c.bgColor);
            const resolvedFill =
              explicitFill || (useStyledColors && c.header ? 'EFF6FF' : undefined);
            const textColorHex = isDarkHexBg(resolvedFill) ? 'FFFFFF' : undefined;
            return new TableCell({
              columnSpan: span > 1 ? span : undefined,
              width: { size: cellWidthTwips, type: WidthType.DXA },
              borders: cellBorder,
              shading: resolvedFill
                ? { fill: resolvedFill, type: ShadingType.CLEAR, color: 'auto' }
                : undefined,
              margins: isCalloutOuter
                ? { top: 100, bottom: 100, left: 140, right: 140 }
                : { top: 65, bottom: 65, left: 80, right: 80 },
              children: inlinesToCellParagraphs(c.content, c.align, textColorHex),
            });
          }),
        });
      });
      children.push(
        new Table({
          width: { size: printableWidthTwips, type: WidthType.DXA },
          columnWidths,
          rows,
        })
      );
      children.push(new Paragraph({ spacing: { after: 100 }, children: [] }));
    } else if (blk.type === 'pageBreak') {
      children.push(new Paragraph({ pageBreakBefore: true, children: [] }));
    }
  }

  // Footer two-column Nơi nhận & Chữ ký
  if (recipientsBlock || signatureBlock) {
    const leftCells: Paragraph[] = [
      new Paragraph({
        spacing: { before: 160, after: 40 },
        children: [new TextRun({ text: 'Nơi nhận:', font, size: 24, bold: true, italics: true })],
      }),
      ...(recipientsBlock || []).map(
        (r) =>
          new Paragraph({
            spacing: { after: 20 },
            children: [new TextRun({ text: `- ${r}`, font, size: 22 })],
          })
      ),
    ];

    const rightCells: Paragraph[] = [];
    if (signatureBlock) {
      const lines = [
        ...(signatureBlock.quyenHan ? [signatureBlock.quyenHan] : []),
        ...signatureBlock.chucVu.split('\n'),
      ];
      lines.forEach((l) => {
        rightCells.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [new TextRun({ text: l.toUpperCase(), font, size: bodyHalfPt, bold: true })],
          })
        );
      });
      rightCells.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 700 },
          children: [new TextRun({ text: signatureBlock.hoTen, font, size: bodyHalfPt, bold: true })],
        })
      );
    }

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              new TableCell({ width: { size: 50, type: WidthType.PERCENTAGE }, borders: noBorder, children: leftCells }),
              new TableCell({ width: { size: 50, type: WidthType.PERCENTAGE }, borders: noBorder, children: rightCells }),
            ],
          }),
        ],
      })
    );
  }

  // Page numbering from page 2 (top-center) per NĐ 30/2020
  const startFrom2 = (profile?.page.pageNumber?.startFrom ?? model.page.pageNumber?.startFrom ?? 2) >= 2;
  const doc = new Document({
    sections: [
      {
        properties: {
          titlePage: startFrom2,
          page: {
            size: {
              width: mmToTwips(isLandscape ? 297 : 210),
              height: mmToTwips(isLandscape ? 210 : 297),
              orientation: isLandscape ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT,
            },
            margin: {
              top: mmToTwips(margins.top),
              bottom: mmToTwips(margins.bottom),
              left: mmToTwips(margins.left),
              right: mmToTwips(margins.right),
            },
          },
        },
        headers: {
          first: new Header({ children: [] }),
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [new TextRun({ children: [PageNumber.CURRENT], font, size: 26 })],
              }),
            ],
          }),
        },
        footers: {
          first: new Footer({ children: [] }),
          default: new Footer({ children: [] }),
        },
        children,
      },
    ],
  });

  return Packer.toBlob(doc);
}

/**
 * Table analysis & formatting helpers shared across PDF, Markdown, HTML, CSV, XLSX, XML, and TXT renderers.
 */
type TableBlock = Extract<Block, { type: 'table' }>;

function getTableTotalCols(blk: TableBlock): number {
  const fromGrid = blk.columnWidthsMm?.length || 0;
  const fromRows = blk.rows.reduce(
    (max, r) => Math.max(max, r.cells.reduce((sum, c) => sum + Math.max(1, c.colSpan || 1), 0)),
    0
  );
  return Math.max(1, fromGrid, fromRows);
}

function classifyTableBlock(blk: TableBlock): 'callout' | 'layout' | 'data' {
  const totalCols = getTableTotalCols(blk);
  if (blk.rows.length === 1 && totalCols === 1) return 'callout';
  if (blk.borders === 'none' && blk.rows.length <= 2) return 'layout';
  if (blk.rows.length >= 2 && totalCols >= 2) return 'data';
  return blk.borders === 'none' ? 'layout' : 'data';
}

function expandTableRowCells(
  rowCells: DocTableCell[],
  totalCols: number
): Array<{ cell: DocTableCell; colStart: number; colSpan: number }> {
  const expanded: Array<{ cell: DocTableCell; colStart: number; colSpan: number }> = [];
  let cursor = 0;
  for (const cell of rowCells) {
    const span = Math.max(1, Math.min(cell.colSpan || 1, totalCols - cursor));
    expanded.push({ cell, colStart: cursor, colSpan: span });
    cursor += span;
    if (cursor >= totalCols) break;
  }
  return expanded;
}

function expandTableRowToStrings(rowCells: DocTableCell[], totalCols: number): string[] {
  const out = Array.from({ length: totalCols }, () => '');
  let cursor = 0;
  for (const cell of rowCells) {
    if (cursor >= totalCols) break;
    const span = Math.max(1, Math.min(cell.colSpan || 1, totalCols - cursor));
    out[cursor] = inlineToPlainText(cell.content).trim();
    cursor += span;
  }
  return out;
}

function isDarkHexColor(hex?: string): boolean {
  if (!hex) return false;
  const clean = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance < 0.52;
}

function computeProportionalColWidths(blk: TableBlock, totalWidth: number): number[] {
  const colCount = getTableTotalCols(blk);
  if (blk.columnWidthsMm && blk.columnWidthsMm.length === colCount) {
    const sumMm = blk.columnWidthsMm.reduce((a, b) => a + Math.max(4, b), 0);
    if (sumMm > 0) {
      return blk.columnWidthsMm.map((w) => (Math.max(4, w) / sumMm) * totalWidth);
    }
  }

  // Content-aware column weights for tables without explicit grid widths
  const maxLens = Array.from({ length: colCount }, () => 4);
  for (const row of blk.rows) {
    let cursor = 0;
    for (const cell of row.cells) {
      const span = Math.max(1, cell.colSpan || 1);
      if (span === 1 && cursor < colCount) {
        const txt = inlineToPlainText(cell.content).trim();
        const firstLine = txt.split('\n')[0] || '';
        const score = Math.min(80, Math.max(firstLine.length, Math.sqrt(txt.length) * 3.2));
        maxLens[cursor] = Math.max(maxLens[cursor], score);
      }
      cursor += span;
    }
  }
  const weights = maxLens.map((len, idx) => {
    const hdrText = (blk.rows[0]?.cells[idx] ? inlineToPlainText(blk.rows[0].cells[idx].content) : '')
      .trim()
      .toLowerCase();
    if (/^(stt|tt|no\.?|#)$/.test(hdrText)) return 7;
    if (/^(sl|số lượng|qty|đvt|dvt|đơn vị)$/.test(hdrText)) return 10;
    return Math.max(10, Math.min(60, len));
  });
  const totalW = weights.reduce((a, b) => a + b, 0) || colCount;
  return weights.map((w) => (w / totalW) * totalWidth);
}

/**
 * Works 100% offline with zero broken glyphs or missing external fonts.
 */
async function renderToPdf(model: DocModel, profile?: StyleProfile): Promise<Blob> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(model.meta.title || 'tm-document');
  pdfDoc.setCreator('tm-document');

  const scale = 2; // 144 DPI crisp text
  const isLandscape = model.page.orientation === 'landscape';
  const a4W = isLandscape ? 841.89 : 595.28;
  const a4H = isLandscape ? 595.28 : 841.89;
  const pxPerMm = a4W / (isLandscape ? 297 : 210);

  const margins = profile?.page.marginsMm || model.page.marginsMm;
  const mTop = margins.top * pxPerMm;
  const mBottom = margins.bottom * pxPerMm;
  const mLeft = margins.left * pxPerMm;
  const mRight = margins.right * pxPerMm;
  const contentW = a4W - mLeft - mRight;
  const fontFamily = '"Times New Roman", "Lora", Georgia, serif';
  const basePt = profile?.page.defaultFontSizePt || model.page.defaultFontSizePt || 13;

  const pages: HTMLCanvasElement[] = [];

  const createPageCanvas = () => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(a4W * scale);
    canvas.height = Math.round(a4H * scale);
    const ctx = canvas.getContext('2d')!;
    ctx.scale(scale, scale);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, a4W, a4H);
    ctx.fillStyle = '#000000';
    pages.push(canvas);
    return ctx;
  };

  let ctx = createPageCanvas();
  let y = mTop;

  const startNewPage = () => {
    ctx = createPageCanvas();
    if (model.meta.vn || profile) {
      ctx.font = `11px ${fontFamily}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#334155';
      ctx.fillText(String(pages.length), a4W / 2, mTop * 0.6);
      ctx.textAlign = 'left';
    }
    y = mTop;
  };

  const ensureSpace = (needed: number): boolean => {
    if (y + needed > a4H - mBottom) {
      startNewPage();
      return true;
    }
    return false;
  };

  const drawWrapped = (
    text: string,
    x: number,
    maxW: number,
    fontSpec: string,
    lineH: number,
    align: 'left' | 'center' | 'right' = 'left',
    firstIndent = 0
  ) => {
    ctx.font = fontSpec;
    ctx.fillStyle = '#0F172A';
    ctx.textAlign = align;
    for (const para of text.replace(/\r\n/g, '\n').split('\n')) {
      const words = para.split(/\s+/).filter(Boolean);
      if (words.length === 0) {
        y += lineH * 0.5;
        continue;
      }
      let line = '';
      let isFirst = true;

      for (let i = 0; i < words.length; i++) {
        const test = line ? `${line} ${words[i]}` : words[i];
        const availW = maxW - (isFirst ? firstIndent : 0);
        if (ctx.measureText(test).width > availW && line) {
          ensureSpace(lineH);
          const drawX =
            align === 'center'
              ? x + maxW / 2
              : align === 'right'
              ? x + maxW
              : x + (isFirst ? firstIndent : 0);
          ctx.font = fontSpec;
          ctx.fillStyle = '#0F172A';
          ctx.textAlign = align;
          ctx.fillText(line, drawX, y);
          y += lineH;
          line = words[i];
          isFirst = false;
        } else {
          line = test;
        }
      }
      if (line) {
        ensureSpace(lineH);
        const drawX =
          align === 'center'
            ? x + maxW / 2
            : align === 'right'
            ? x + maxW
            : x + (isFirst ? firstIndent : 0);
        ctx.font = fontSpec;
        ctx.fillStyle = '#0F172A';
        ctx.textAlign = align;
        ctx.fillText(line, drawX, y);
        y += lineH;
      }
    }
    ctx.textAlign = 'left';
  };

  // Header
  if (model.meta.vn) {
    const vn = model.meta.vn;
    const leftW = contentW * 0.42;
    const rightX = mLeft + contentW * 0.44;
    const rightW = contentW * 0.56;
    const startY = y;

    if (vn.coQuanChuQuan) {
      drawWrapped(vn.coQuanChuQuan.toUpperCase(), mLeft, leftW, `11px ${fontFamily}`, 15, 'center');
    }
    drawWrapped(vn.tenCoQuan.toUpperCase(), mLeft, leftW, `bold 11.5px ${fontFamily}`, 15, 'center');
    ctx.fillRect(mLeft + leftW * 0.25, y - 6, leftW * 0.5, 0.8);
    y += 4;
    if (vn.soKyHieu) {
      drawWrapped(`Số: ${vn.soKyHieu}`, mLeft, leftW, `11.5px ${fontFamily}`, 15, 'center');
    }
    const leftEndY = y;

    y = startY;
    const isParty = profile?.id === 'vn-dang-05hd-2026';
    drawWrapped(
      isParty ? 'ĐẢNG CỘNG SẢN VIỆT NAM' : 'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM',
      rightX,
      rightW,
      `bold 11.5px ${fontFamily}`,
      15,
      'center'
    );
    drawWrapped(
      isParty ? '★' : 'Độc lập - Tự do - Hạnh phúc',
      rightX,
      rightW,
      `bold 12px ${fontFamily}`,
      15,
      'center'
    );
    ctx.fillRect(rightX + rightW * 0.2, y - 6, rightW * 0.6, 0.8);
    y += 4;
    drawWrapped(
      `${vn.diaDanh || 'Hà Nội'}, ${formatVnDate(vn.ngayThangNam)}`,
      rightX,
      rightW,
      `italic 11.5px ${fontFamily}`,
      15,
      'center'
    );

    y = Math.max(leftEndY, y) + 18;

    if (vn.tenLoai) {
      drawWrapped(vn.tenLoai.toUpperCase(), mLeft, contentW, `bold 14px ${fontFamily}`, 19, 'center');
    }
    if (vn.trichYeu) {
      drawWrapped(
        vn.trichYeu,
        mLeft,
        contentW,
        `${vn.tenLoai ? 'bold ' : ''}${basePt}px ${fontFamily}`,
        18,
        vn.tenLoai ? 'center' : 'left'
      );
      y += 6;
    }
    if (vn.kinhGui?.length) {
      vn.kinhGui.forEach((kg, idx) => {
        drawWrapped(idx === 0 ? `Kính gửi: ${kg}` : kg, mLeft, contentW, `${basePt}px ${fontFamily}`, 17, 'center');
      });
      y += 8;
    }
    if (vn.canCu?.length) {
      vn.canCu.forEach((cc) => {
        drawWrapped(cc, mLeft, contentW, `italic ${basePt}px ${fontFamily}`, 18, 'left', 10 * pxPerMm);
      });
      y += 6;
    }
  }

  // Body
  for (const blk of model.body) {
    if (blk.type === 'heading') {
      y += 6;
      drawWrapped(inlineToPlainText(blk.content), mLeft, contentW, `bold ${basePt}px ${fontFamily}`, 19, 'left');
      y += 3;
    } else if (blk.type === 'paragraph') {
      const isAllBold =
        blk.content.length > 0 &&
        blk.content.every((n) => n.type !== 'text' || !n.text.trim() || n.marks?.includes('bold'));
      const isAllItalic =
        blk.content.length > 0 &&
        blk.content.every((n) => n.type !== 'text' || !n.text.trim() || n.marks?.includes('italic'));
      const pAlign =
        blk.style?.align === 'center'
          ? 'center'
          : blk.style?.align === 'right'
          ? 'right'
          : 'left';
      const indent = (blk.style?.firstLineIndentMm ?? 0) * pxPerMm;
      const spec = `${isAllBold ? 'bold ' : ''}${isAllItalic ? 'italic ' : ''}${basePt}px ${fontFamily}`;
      drawWrapped(inlineToPlainText(blk.content), mLeft, contentW, spec, 18, pAlign, indent);
      y += 4;
    } else if (blk.type === 'list') {
      blk.items.forEach((it, idx) => {
        const prefix = blk.ordered ? `${idx + 1}. ` : '- ';
        drawWrapped(prefix + inlineToPlainText(it.content), mLeft + 14, contentW - 14, `${basePt}px ${fontFamily}`, 18);
      });
      y += 5;
    } else if (blk.type === 'table' && blk.rows.length > 0) {
      const colCount = getTableTotalCols(blk);
      const colWidths = computeProportionalColWidths(blk, contentW);
      const colOffsets: number[] = [];
      let accX = mLeft;
      for (const cw of colWidths) {
        colOffsets.push(accX);
        accX += cw;
      }

      const cellPadX = 4.5;
      const cellPadY = 4;
      const cellFontPt = colCount >= 6 ? 9.5 : 10.5;
      const cellLineH = colCount >= 6 ? 12.8 : 14;
      const isBorderless = blk.borders === 'none';

      const wrapCellText = (rawTxt: string, maxCellW: number, fontSpec: string): string[] => {
        ctx.font = fontSpec;
        const outLines: string[] = [];
        for (const para of rawTxt.replace(/\r\n/g, '\n').split('\n')) {
          const words = para.split(/\s+/).filter(Boolean);
          if (words.length === 0) {
            outLines.push('');
            continue;
          }
          let cur = '';
          for (const w of words) {
            const candidate = cur ? `${cur} ${w}` : w;
            if (ctx.measureText(candidate).width > maxCellW && cur) {
              outLines.push(cur);
              cur = w;
            } else {
              cur = candidate;
            }
          }
          if (cur) outLines.push(cur);
        }
        return outLines.length > 0 ? outLines : [''];
      };

      interface PreparedCell {
        cell: DocTableCell;
        cx: number;
        w: number;
        fontSpec: string;
        lines: string[];
        bgColor?: string;
        textColor: string;
      }

      const prepareRow = (rowCells: DocTableCell[]): PreparedCell[] => {
        const expanded = expandTableRowCells(rowCells, colCount);
        return expanded.map(({ cell, colStart, colSpan }) => {
          const cx = colOffsets[colStart] ?? mLeft;
          let w = 0;
          for (let k = colStart; k < Math.min(colCount, colStart + colSpan); k++) {
            w += colWidths[k];
          }
          const isBold =
            Boolean(cell.header) ||
            (cell.content.length > 0 &&
              cell.content.every((n) => n.type !== 'text' || !n.text.trim() || n.marks?.includes('bold')));
          const isItalic =
            cell.content.length > 0 &&
            cell.content.every((n) => n.type !== 'text' || !n.text.trim() || n.marks?.includes('italic'));
          const fontSpec = `${isBold ? 'bold ' : ''}${isItalic ? 'italic ' : ''}${cellFontPt}px ${fontFamily}`;
          const lines = wrapCellText(
            inlineToPlainText(cell.content),
            Math.max(18, w - cellPadX * 2),
            fontSpec
          );
          const bgColor = cell.bgColor || (cell.header ? '#1B365D' : undefined);
          const textColor = isDarkHexColor(bgColor) ? '#FFFFFF' : '#0F172A';
          return { cell, cx, w, fontSpec, lines, bgColor, textColor };
        });
      };

      const headerRowPrepared =
        blk.rows.length >= 2 && blk.rows[0].cells.some((c) => c.header)
          ? prepareRow(blk.rows[0].cells)
          : null;

      const drawPreparedRowSlice = (
        prepared: PreparedCell[],
        lineStart: number,
        lineEnd: number,
        isContinuationTop = false,
        isContinuationBottom = false
      ) => {
        const sliceCount = Math.max(1, lineEnd - lineStart);
        const rowH = Math.max(19, sliceCount * cellLineH + cellPadY * 2);
        const rowTopY = y;

        for (const p of prepared) {
          if (p.bgColor) {
            ctx.fillStyle = p.bgColor;
            ctx.fillRect(p.cx, rowTopY, p.w, rowH);
          }
          if (!isBorderless) {
            ctx.strokeStyle = '#64748B';
            ctx.lineWidth = 0.65;
            ctx.strokeRect(p.cx, rowTopY, p.w, rowH);
          } else if (blk.borders === 'outer') {
            ctx.strokeStyle = '#1B365D';
            ctx.lineWidth = 1.2;
            ctx.strokeRect(p.cx, rowTopY, p.w, rowH);
          }

          const visibleLines = p.lines.slice(lineStart, lineEnd);
          ctx.font = p.fontSpec;
          ctx.fillStyle = p.textColor;
          const cellAlign =
            p.cell.align === 'center' ? 'center' : p.cell.align === 'right' ? 'right' : 'left';
          ctx.textAlign = cellAlign;
          const drawX =
            cellAlign === 'center'
              ? p.cx + p.w / 2
              : cellAlign === 'right'
              ? p.cx + p.w - cellPadX
              : p.cx + cellPadX;

          // Center vertically if single-line cell on non-split row, else top-align
          const vOffset =
            !isContinuationTop && !isContinuationBottom && visibleLines.length === 1 && sliceCount <= 2
              ? (rowH - cellLineH) / 2 + cellLineH * 0.78
              : cellPadY + cellLineH * 0.78;

          visibleLines.forEach((ln, lIdx) => {
            ctx.fillText(ln, drawX, rowTopY + vOffset + lIdx * cellLineH);
          });
          ctx.textAlign = 'left';
        }
        y += rowH;
      };

      y += 4;
      for (let rIdx = 0; rIdx < blk.rows.length; rIdx++) {
        const prepared = prepareRow(blk.rows[rIdx].cells);
        const maxLines = Math.max(1, ...prepared.map((p) => p.lines.length));
        const fullRowH = Math.max(19, maxLines * cellLineH + cellPadY * 2);
        const maxPrintableH = a4H - mTop - mBottom;

        if (fullRowH <= maxPrintableH) {
          if (y + fullRowH > a4H - mBottom) {
            startNewPage();
            if (headerRowPrepared && rIdx > 0) {
              const hdrLines = Math.max(1, ...headerRowPrepared.map((p) => p.lines.length));
              drawPreparedRowSlice(headerRowPrepared, 0, hdrLines);
            }
          }
          drawPreparedRowSlice(prepared, 0, maxLines);
        } else {
          // Mega-tall row (e.g. 60+ spec bullets): split cleanly across pages line-by-line!
          let lineCursor = 0;
          while (lineCursor < maxLines) {
            const availH = a4H - mBottom - y;
            const maxLinesHere = Math.floor((availH - cellPadY * 2) / cellLineH);
            if (maxLinesHere < 2) {
              startNewPage();
              if (headerRowPrepared && rIdx > 0) {
                const hdrLines = Math.max(1, ...headerRowPrepared.map((p) => p.lines.length));
                drawPreparedRowSlice(headerRowPrepared, 0, hdrLines);
              }
              continue;
            }
            const nextCursor = Math.min(maxLines, lineCursor + maxLinesHere);
            drawPreparedRowSlice(
              prepared,
              lineCursor,
              nextCursor,
              lineCursor > 0,
              nextCursor < maxLines
            );
            lineCursor = nextCursor;
            if (lineCursor < maxLines) {
              startNewPage();
              if (headerRowPrepared && rIdx > 0) {
                const hdrLines = Math.max(1, ...headerRowPrepared.map((p) => p.lines.length));
                drawPreparedRowSlice(headerRowPrepared, 0, hdrLines);
              }
            }
          }
        }
      }
      y += 10;
    } else if (blk.type === 'pageBreak') {
      startNewPage();
    } else if (blk.type === 'recipients') {
      ensureSpace(70);
      y += 10;
      drawWrapped('Nơi nhận:', mLeft, contentW * 0.45, `bold italic 11px ${fontFamily}`, 14);
      blk.items.forEach((it) => {
        drawWrapped(`- ${it}`, mLeft, contentW * 0.45, `10px ${fontFamily}`, 13);
      });
    } else if (blk.type === 'signature') {
      ensureSpace(90);
      const sigX = mLeft + contentW * 0.48;
      const sigW = contentW * 0.52;
      if (blk.block.quyenHan) {
        drawWrapped(blk.block.quyenHan, sigX, sigW, `bold ${basePt}px ${fontFamily}`, 16, 'center');
      }
      blk.block.chucVu.split('\n').forEach((line) => {
        drawWrapped(line.toUpperCase(), sigX, sigW, `bold ${basePt}px ${fontFamily}`, 16, 'center');
      });
      y += 42;
      drawWrapped(blk.block.hoTen, sigX, sigW, `bold ${basePt}px ${fontFamily}`, 16, 'center');
    }
  }

  // Embed pages into PDFDocument
  for (const canvas of pages) {
    const dataUrl = canvas.toDataURL('image/png');
    const pngBytes = await fetch(dataUrl).then((r) => r.arrayBuffer());
    const pngImg = await pdfDoc.embedPng(pngBytes);
    const page = pdfDoc.addPage([a4W, a4H]);
    page.drawImage(pngImg, { x: 0, y: 0, width: a4W, height: a4H });
  }

  const pdfBytes = await pdfDoc.save();
  return new Blob([pdfBytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' });
}

function inlinesToMarkdown(inlines: Inline[]): string {
  return inlines
    .map((node) => {
      if (node.type === 'break') return '\n';
      if (node.type === 'link') {
        const label = inlinesToMarkdown(node.content).trim() || node.href;
        return `[${label}](${node.href})`;
      }
      const raw = node.text;
      if (!raw) return '';
      const trimmed = raw.trim();
      if (!trimmed) return raw;
      const leading = raw.slice(0, raw.indexOf(trimmed));
      const trailing = raw.slice(raw.indexOf(trimmed) + trimmed.length);
      let formatted = trimmed;
      const hasBold = node.marks?.includes('bold');
      const hasItalic = node.marks?.includes('italic');
      const hasStrike = node.marks?.includes('strike');
      if (hasBold && hasItalic) formatted = `***${formatted}***`;
      else if (hasBold) formatted = `**${formatted}**`;
      else if (hasItalic) formatted = `*${formatted}*`;
      if (hasStrike) formatted = `~~${formatted}~~`;
      return `${leading}${formatted}${trailing}`;
    })
    .join('');
}

function escapeMdTableCell(inlines: Inline[]): string {
  const md = inlinesToMarkdown(inlines).replace(/\r\n/g, '\n');
  const lines = md
    .split('\n')
    .map((l) => l.trim().replace(/\|/g, '\\|'))
    .filter((l, idx, arr) => l.length > 0 || (arr.length === 1 && idx === 0));
  return lines.join('<br>');
}

function renderToMarkdown(model: DocModel): string {
  const out: string[] = [];
  if (model.meta.title) {
    out.push(`---\ntitle: "${model.meta.title.replace(/"/g, '\\"')}"\n---\n`);
  }
  if (model.meta.vn) {
    const vn = model.meta.vn;
    if (vn.coQuanChuQuan) out.push(`**${vn.coQuanChuQuan}**`);
    if (vn.tenCoQuan) out.push(`**${vn.tenCoQuan}**`);
    if (vn.soKyHieu) out.push(`Số: ${vn.soKyHieu}`);
    if (vn.diaDanh || vn.ngayThangNam) out.push(`*${vn.diaDanh || ''}, ${formatVnDate(vn.ngayThangNam)}*`);
    if (vn.tenLoai) out.push(`\n# ${vn.tenLoai}`);
    if (vn.trichYeu) out.push(`**${vn.trichYeu}**\n`);
  }

  for (const b of model.body) {
    if (b.type === 'heading') {
      out.push(`${'#'.repeat(b.level)} ${inlineToPlainText(b.content).trim()}\n`);
    } else if (b.type === 'paragraph') {
      const md = inlinesToMarkdown(b.content).trim();
      if (md) {
        out.push(`${md.replace(/\n/g, '  \n')}\n`);
      }
    } else if (b.type === 'list') {
      b.items.forEach((it, idx) => {
        const md = inlinesToMarkdown(it.content).trim().replace(/\n/g, '  \n  ');
        out.push(`${b.ordered ? `${idx + 1}.` : '-'} ${md}`);
      });
      out.push('');
    } else if (b.type === 'table' && b.rows.length > 0) {
      const kind = classifyTableBlock(b);
      if (kind === 'callout') {
        const cellMd = inlinesToMarkdown(b.rows[0].cells[0].content).trim();
        const quoted = cellMd
          .split('\n')
          .map((l) => (l.trim() ? `> ${l.trim()}` : '>'))
          .join('\n');
        out.push(`${quoted}\n\n---\n`);
      } else if (kind === 'layout') {
        out.push('---\n');
        for (const row of b.rows) {
          for (const cell of row.cells) {
            const cellMd = inlinesToMarkdown(cell.content).trim();
            if (cellMd) {
              out.push(`${cellMd.replace(/\n/g, '  \n')}\n`);
            }
          }
        }
      } else {
        const totalCols = getTableTotalCols(b);
        const colAligns: string[] = Array.from({ length: totalCols }, () => '---');

        // Detect column alignment from first few non-merged rows
        for (const r of b.rows.slice(1, 6)) {
          const expanded = expandTableRowCells(r.cells, totalCols);
          for (const { cell, colStart, colSpan } of expanded) {
            if (colSpan === 1 && cell.align) {
              if (cell.align === 'center') colAligns[colStart] = ':---:';
              else if (cell.align === 'right') colAligns[colStart] = '---:';
            }
          }
        }

        const formatMdRow = (cells: DocTableCell[], forceBold = false): string => {
          const cols = Array.from({ length: totalCols }, () => '');
          const expanded = expandTableRowCells(cells, totalCols);
          for (const { cell, colStart } of expanded) {
            let text = escapeMdTableCell(cell.content);
            if (forceBold && text && !text.startsWith('**')) {
              text = `**${text}**`;
            }
            cols[colStart] = text;
          }
          return `| ${cols.join(' | ')} |`;
        };

        const [head, ...rest] = b.rows;
        out.push(formatMdRow(head.cells, true));
        out.push(`| ${colAligns.join(' | ')} |`);
        for (const r of rest) {
          out.push(formatMdRow(r.cells, false));
        }
        out.push('');
      }
    } else if (b.type === 'pageBreak') {
      out.push('---\n');
    } else if (b.type === 'recipients') {
      out.push(`**Nơi nhận:**`);
      b.items.forEach((i) => out.push(`- ${i}`));
      out.push('');
    } else if (b.type === 'signature') {
      out.push(`**${b.block.quyenHan ? b.block.quyenHan + ' ' : ''}${b.block.chucVu.replace(/\n/g, ' / ')}**`);
      out.push(`\n**${b.block.hoTen}**`);
    }
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function inlinesToHtml(inlines: Inline[]): string {
  return inlines
    .map((node) => {
      if (node.type === 'break') return '<br/>';
      if (node.type === 'link') {
        return `<a href="${escapeHtml(node.href)}" style="color:#1d4ed8;text-decoration:underline;">${inlinesToHtml(node.content)}</a>`;
      }
      let html = escapeHtml(node.text);
      if (node.marks?.includes('bold')) html = `<strong>${html}</strong>`;
      if (node.marks?.includes('italic')) html = `<em>${html}</em>`;
      if (node.marks?.includes('underline')) html = `<u>${html}</u>`;
      if (node.marks?.includes('strike')) html = `<s>${html}</s>`;
      return html;
    })
    .join('');
}

function renderToHtml(
  model: DocModel,
  profile?: StyleProfile,
  options?: RenderDocOptions
): string {
  const m = profile?.page.marginsMm || model.page.marginsMm;
  const font = profile?.font.family || model.page.fontFamily || 'Times New Roman';
  const pt = profile?.page.defaultFontSizePt || model.page.defaultFontSizePt || 13;
  const useStyledColors = options?.tableStyle === 'styled';

  const maxTableCols = model.body.reduce((max, blk) => {
    if (blk.type !== 'table') return max;
    return Math.max(max, getTableTotalCols(blk));
  }, 0);
  const isLandscape =
    options?.orientation === 'landscape' ||
    (options?.orientation !== 'portrait' &&
      (model.page.orientation === 'landscape' || maxTableCols >= 8));
  const pageWidthMm = isLandscape ? 297 : 210;

  const chunks: string[] = [];

  if (model.meta.vn) {
    const vn = model.meta.vn;
    chunks.push(`
      <table style="width:100%;border-collapse:collapse;margin-bottom:18pt;">
        <tr>
          <td style="width:42%;text-align:center;vertical-align:top;">
            ${vn.coQuanChuQuan ? `<div>${escapeHtml(vn.coQuanChuQuan.toUpperCase())}</div>` : ''}
            <div style="font-weight:bold;border-bottom:1px solid #000;display:inline-block;padding-bottom:3pt;">${escapeHtml(vn.tenCoQuan.toUpperCase())}</div>
            ${vn.soKyHieu ? `<div style="margin-top:6pt;">Số: ${escapeHtml(vn.soKyHieu)}</div>` : ''}
          </td>
          <td style="width:58%;text-align:center;vertical-align:top;">
            <div style="font-weight:bold;">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
            <div style="font-weight:bold;border-bottom:1px solid #000;display:inline-block;padding-bottom:3pt;">Độc lập - Tự do - Hạnh phúc</div>
            <div style="font-style:italic;margin-top:6pt;">${escapeHtml(vn.diaDanh || 'Hà Nội')}, ${escapeHtml(formatVnDate(vn.ngayThangNam))}</div>
          </td>
        </tr>
      </table>
    `);
    if (vn.tenLoai) {
      chunks.push(`<h1 style="text-align:center;font-size:15pt;margin:12pt 0 4pt;">${escapeHtml(vn.tenLoai.toUpperCase())}</h1>`);
    }
    if (vn.trichYeu) {
      chunks.push(`<p style="text-align:${vn.tenLoai ? 'center' : 'left'};font-weight:${vn.tenLoai ? 'bold' : 'normal'};margin-bottom:12pt;">${escapeHtml(vn.trichYeu)}</p>`);
    }
  }

  for (const b of model.body) {
    if (b.type === 'heading') {
      const align = b.level === 1 ? 'center' : 'left';
      chunks.push(`<h${b.level} style="text-align:${align};font-size:${b.level === 1 ? pt + 1 : pt}pt;font-weight:bold;margin:10pt 0 6pt;">${inlinesToHtml(b.content)}</h${b.level}>`);
    } else if (b.type === 'paragraph') {
      const align = b.style?.align || 'left';
      const indentMm = b.style?.firstLineIndentMm !== undefined ? b.style.firstLineIndentMm : 0;
      chunks.push(`<p style="text-align:${align};text-indent:${indentMm}mm;line-height:${b.style?.lineSpacing ?? 1.3};margin:0 0 5pt;">${inlinesToHtml(b.content)}</p>`);
    } else if (b.type === 'list') {
      const tag = b.ordered ? 'ol' : 'ul';
      chunks.push(`<${tag}>${b.items.map((it) => `<li>${inlinesToHtml(it.content)}</li>`).join('')}</${tag}>`);
    } else if (b.type === 'table' && b.rows.length > 0) {
      const isBorderless = b.borders === 'none';
      const isOuterOnly = b.borders === 'outer';
      const borderCss = isBorderless
        ? 'border:none;'
        : isOuterOnly
        ? 'border-left:3px solid #1B365D;border-bottom:1.5px solid #1B365D;'
        : `border:1px solid ${useStyledColors ? '#94A3B8' : '#64748B'};`;

      const colWidthsPct = computeProportionalColWidths(b, 100);
      const colgroup = `<colgroup>${colWidthsPct
        .map((pct) => `<col style="width:${pct.toFixed(2)}%;" />`)
        .join('')}</colgroup>`;

      const renderRowHtml = (r: (typeof b.rows)[number]) =>
        `<tr>${r.cells
          .map((c) => {
            const tag = c.header ? 'th' : 'td';
            const spanAttr =
              (c.colSpan && c.colSpan > 1 ? ` colspan="${c.colSpan}"` : '') +
              (c.rowSpan && c.rowSpan > 1 ? ` rowspan="${c.rowSpan}"` : '');
            const resolvedBg = c.bgColor || (useStyledColors && c.header ? '#1B365D' : c.header ? '#F1F5F9' : '');
            const bgCss = resolvedBg ? `background:${resolvedBg};` : '';
            const colorCss = isDarkHexColor(resolvedBg) ? 'color:#FFFFFF;' : '';
            const vAlign = c.header ? 'vertical-align:middle;' : 'vertical-align:top;';
            return `<${tag}${spanAttr} style="${borderCss}${bgCss}${colorCss}${vAlign}padding:5pt 6pt;text-align:${c.align || (c.header ? 'center' : 'left')};">${inlinesToHtml(c.content)}</${tag}>`;
          })
          .join('')}</tr>`;

      const hasHeaderRow = b.rows.length >= 2 && b.rows[0].cells.some((c) => c.header);
      const theadHtml = hasHeaderRow ? `<thead>${renderRowHtml(b.rows[0])}</thead>` : '';
      const tbodyRows = hasHeaderRow ? b.rows.slice(1) : b.rows;
      const tbodyHtml = `<tbody>${tbodyRows.map(renderRowHtml).join('')}</tbody>`;

      chunks.push(
        `<table style="width:100%;border-collapse:collapse;table-layout:fixed;margin:8pt 0;font-size:10.5pt;">${colgroup}${theadHtml}${tbodyHtml}</table>`
      );
    } else if (b.type === 'pageBreak') {
      chunks.push('<hr style="border:none;border-top:1px dashed #cbd5e1;margin:18pt 0;" />');
    } else if (b.type === 'recipients') {
      chunks.push(`<div style="margin-top:14pt;font-size:11pt;"><strong><em>Nơi nhận:</em></strong><br/>${b.items.map((i) => `- ${escapeHtml(i)}`).join('<br/>')}</div>`);
    } else if (b.type === 'signature') {
      chunks.push(`<div style="margin-top:16pt;text-align:right;"><div style="display:inline-block;text-align:center;min-width:220px;"><strong>${escapeHtml((b.block.quyenHan ? b.block.quyenHan + ' ' : '') + b.block.chucVu).replace(/\n/g, '<br/>')}</strong><div style="height:48pt;"></div><strong>${escapeHtml(b.block.hoTen)}</strong></div></div>`);
    }
  }

  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(model.meta.title || 'tm-document')}</title>
  <style>
    @page { size: A4 ${isLandscape ? 'landscape' : 'portrait'}; margin: ${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm; }
    body { font-family: "${font}", serif; font-size: ${pt}pt; color: #0f172a; max-width: ${pageWidthMm}mm; margin: 0 auto; padding: ${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm; background: #fff; box-sizing: border-box; }
    thead { display: table-header-group; }
    table { border-collapse: collapse; }
    td, th { word-wrap: break-word; overflow-wrap: break-word; }
  </style>
</head>
<body>${chunks.join('\n')}</body>
</html>`;
}

function escapeCsvCellRfc4180(value: string): string {
  const clean = value.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (/[",\n]/.test(clean)) {
    return `"${clean.replace(/"/g, '""')}"`;
  }
  return clean;
}

function selectPrimaryDataTables(model: DocModel): TableBlock[] {
  const allTables = model.body.filter((b): b is TableBlock => b.type === 'table' && b.rows.length > 0);
  const dataTables = allTables.filter((t) => classifyTableBlock(t) === 'data');
  if (dataTables.length > 0) return dataTables;
  if (allTables.length > 0) {
    // Pick the table with the most total cells
    const sorted = [...allTables].sort((a, b) => {
      const cellsA = a.rows.reduce((s, r) => s + r.cells.length, 0);
      const cellsB = b.rows.reduce((s, r) => s + r.cells.length, 0);
      return cellsB - cellsA;
    });
    return [sorted[0]];
  }
  return [];
}

function renderToCsv(model: DocModel): string {
  const allTables = model.body.filter((b): b is TableBlock => b.type === 'table' && b.rows.length > 0);
  const dataTables = selectPrimaryDataTables(model);

  const hasNonDataContent = model.body.some((b) => {
    if (b.type === 'table') {
      return b.rows.length > 0 && classifyTableBlock(b) !== 'data';
    }
    if (b.type === 'heading' || b.type === 'paragraph') {
      return inlineToPlainText(b.content).trim().length > 0;
    }
    if (b.type === 'list') {
      return b.items.length > 0;
    }
    return b.type === 'recipients' || b.type === 'signature';
  });

  // Pure table-only document (e.g., CSV/XLSX round-trip): export exact table rows with zero extra lines
  if (dataTables.length > 0 && !hasNonDataContent) {
    const csvLines: string[] = [];
    dataTables.forEach((tbl, tIdx) => {
      if (tIdx > 0) csvLines.push('');
      const totalCols = getTableTotalCols(tbl);
      for (const row of tbl.rows) {
        const expanded = expandTableRowToStrings(row.cells, totalCols);
        csvLines.push(expanded.map(escapeCsvCellRfc4180).join(','));
      }
    });
    return csvLines.join('\r\n');
  }

  // Document containing table(s) alongside letterhead/title/intro/terms/signature:
  // Export 100% of document content in reading order on a uniform gridCols RFC 4180 CSV grid
  if (allTables.length > 0) {
    const gridCols = Math.max(
      1,
      ...(dataTables.length > 0 ? dataTables : allTables).map((t) => getTableTotalCols(t))
    );
    const csvLines: string[] = [];
    let lastWasBlank = true;

    const pushRow = (values: string[]) => {
      const padded = Array.from({ length: gridCols }, (_, idx) => values[idx] ?? '');
      csvLines.push(padded.map(escapeCsvCellRfc4180).join(','));
      lastWasBlank = padded.every((v) => !v.trim());
    };

    const pushBlankRow = () => {
      if (csvLines.length === 0 || lastWasBlank) return;
      pushRow([]);
    };

    for (const blk of model.body) {
      if (blk.type === 'heading' || blk.type === 'paragraph') {
        const text = inlineToPlainText(blk.content).trim();
        if (!text) continue;
        for (const line of text.split('\n')) {
          const clean = line.trim();
          if (clean) pushRow([clean]);
        }
      } else if (blk.type === 'list') {
        blk.items.forEach((it, idx) => {
          const text = inlineToPlainText(it.content).trim();
          if (text) {
            pushRow([`${blk.ordered ? `${idx + 1}.` : '•'} ${text}`]);
          }
        });
      } else if (blk.type === 'table' && blk.rows.length > 0) {
        const kind = classifyTableBlock(blk);
        if (kind === 'callout') {
          pushBlankRow();
          const raw = inlineToPlainText(blk.rows[0].cells[0]?.content || '').trim();
          for (const line of raw.split('\n')) {
            const clean = line.trim();
            if (clean) pushRow([clean]);
          }
          pushBlankRow();
        } else if (kind === 'layout') {
          pushBlankRow();
          const splitCol =
            gridCols >= 2 ? Math.max(1, Math.min(gridCols - 1, Math.floor(gridCols / 2))) : 0;
          for (const row of blk.rows) {
            const cellLineLists = row.cells.map((c) =>
              inlineToPlainText(c.content)
                .split('\n')
                .map((l) => l.trim())
                .filter(Boolean)
            );
            const maxLines = Math.max(1, ...cellLineLists.map((ls) => ls.length));
            for (let li = 0; li < maxLines; li++) {
              const out = Array.from({ length: gridCols }, () => '');
              if (row.cells.length === 2 && gridCols >= 2) {
                out[0] = cellLineLists[0]?.[li] || '';
                out[splitCol] = cellLineLists[1]?.[li] || '';
              } else {
                for (let ci = 0; ci < Math.min(gridCols, cellLineLists.length); ci++) {
                  out[ci] = cellLineLists[ci]?.[li] || '';
                }
              }
              if (out.some(Boolean)) {
                pushRow(out);
              }
            }
          }
          pushBlankRow();
        } else {
          pushBlankRow();
          for (const row of blk.rows) {
            const expanded = expandTableRowToStrings(row.cells, gridCols);
            pushRow(expanded);
          }
          pushBlankRow();
        }
      } else if (blk.type === 'recipients') {
        pushBlankRow();
        pushRow(['Nơi nhận:']);
        for (const item of blk.items) {
          if (item.trim()) pushRow([`- ${item.trim()}`]);
        }
      } else if (blk.type === 'signature') {
        pushBlankRow();
        const role = `${blk.block.quyenHan ? `${blk.block.quyenHan} ` : ''}${blk.block.chucVu}`.trim();
        if (role) pushRow([role]);
        if (blk.block.hoTen?.trim()) pushRow([blk.block.hoTen.trim()]);
      }
    }

    // Trim trailing blank separator row if present
    while (csvLines.length > 0 && lastWasBlank) {
      const emptyRow = Array.from({ length: gridCols }, () => '').join(',');
      if (csvLines[csvLines.length - 1] === emptyRow) {
        csvLines.pop();
      } else {
        break;
      }
    }

    return csvLines.join('\r\n');
  }

  const lines = ['STT,Loại khối,Nội dung'];
  model.body.forEach((b, idx) => {
    const txt =
      b.type === 'heading' || b.type === 'paragraph'
        ? inlineToPlainText(b.content)
        : b.type === 'list'
        ? b.items.map((i) => inlineToPlainText(i.content)).join('\n')
        : b.type;
    lines.push(`${idx + 1},${escapeCsvCellRfc4180(b.type)},${escapeCsvCellRfc4180(txt)}`);
  });
  return lines.join('\r\n');
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colLetter(n: number): string {
  let s = '';
  let idx = n + 1;
  while (idx > 0) {
    const rem = (idx - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    idx = Math.floor((idx - 1) / 26);
  }
  return s;
}

interface StyledXlsxCell {
  value: string;
  styleIdx: number;
  numeric?: boolean;
}

interface StyledXlsxRow {
  cells: StyledXlsxCell[];
  heightPt?: number;
}

interface StyledXlsxSheet {
  name: string;
  colWidths: number[];
  rows: StyledXlsxRow[];
  merges: string[];
}

function estimateRowHeightPt(
  rowCells: StyledXlsxCell[],
  colWidths: number[],
  rowMerges: Array<{ start: number; end: number }>
): number {
  let maxVisualLines = 1;
  for (let cIdx = 0; cIdx < rowCells.length; cIdx++) {
    const val = rowCells[cIdx]?.value || '';
    if (!val) continue;
    const merge = rowMerges.find((m) => m.start === cIdx);
    let spanWidth = colWidths[cIdx] || 16;
    if (merge) {
      spanWidth = 0;
      for (let k = merge.start; k <= merge.end; k++) {
        spanWidth += colWidths[k] || 14;
      }
    }
    const effectiveCharsPerLine = Math.max(8, Math.floor(spanWidth * 0.92));
    let lines = 0;
    for (const rawLine of val.replace(/\r\n/g, '\n').split('\n')) {
      lines += Math.max(1, Math.ceil(Math.max(1, rawLine.length) / effectiveCharsPerLine));
    }
    if (lines > maxVisualLines) maxVisualLines = lines;
  }
  return Math.min(409, Math.max(20, Math.round(maxVisualLines * 15.2 + 8)));
}

function isPureExcelNumber(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  // Avoid converting leading-zero codes like "01", "0977586688" or huge IDs into numbers
  if (/^0\d+/.test(trimmed)) return false;
  return /^-?\d+(?:\.\d+)?$/.test(trimmed) && trimmed.length <= 12;
}

function buildXlsxStylesXml(): string {
  // Style indices:
  // 0: Default wrapped text (11pt, top-left)
  // 1: Table header (11pt bold white, #1B365D fill, center/center, thin border, wrap)
  // 2: Section/group row (11pt bold #1B365D, #DCE6F1 fill, left/center, thin border, wrap)
  // 3: Total/summary row (11pt bold #0F172A, #EEF3F8 fill, left/center, thin border, wrap)
  // 4: Data cell left (11pt, left/top, thin border, wrap)
  // 5: Data cell center (11pt, center/center, thin border, wrap)
  // 6: Data cell right (11pt, right/center, thin border, wrap)
  // 7: Document title/heading (13pt bold #1B365D, center/center, wrap)
  // 8: Letterhead / callout box (10.5pt #1E293B, #F4F7FA fill, accent left/bottom border, wrap)
  // 9: Bold paragraph/subtitle (11pt bold #0F172A, left/top, wrap)
  // 10: Center bold (11pt bold #0F172A, center/top, wrap)
  // 11: Section/group center (11pt bold #1B365D, #DCE6F1 fill, center/center, thin border, wrap)
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="5">
    <font><sz val="11"/><color rgb="FF0F172A"/><name val="Times New Roman"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Times New Roman"/></font>
    <font><b/><sz val="11"/><color rgb="FF1B365D"/><name val="Times New Roman"/></font>
    <font><b/><sz val="11"/><color rgb="FF0F172A"/><name val="Times New Roman"/></font>
    <font><b/><sz val="14"/><color rgb="FF1B365D"/><name val="Times New Roman"/></font>
  </fonts>
  <fills count="6">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1B365D"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFDCE6F1"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFEEF3F8"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF4F7FA"/></patternFill></fill>
  </fills>
  <borders count="3">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FF8C9BA5"/></left>
      <right style="thin"><color rgb="FF8C9BA5"/></right>
      <top style="thin"><color rgb="FF8C9BA5"/></top>
      <bottom style="thin"><color rgb="FF8C9BA5"/></bottom>
    </border>
    <border>
      <left style="medium"><color rgb="FF1B365D"/></left>
      <right/>
      <top/>
      <bottom style="thin"><color rgb="FF1B365D"/></bottom>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="12">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="left" vertical="top" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="3" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="top" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="5" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="top" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="left" vertical="top" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="top" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
  </cellXfs>
</styleSheet>`;
}

function buildWorksheetXml(sheet: StyledXlsxSheet): string {
  const colsXml =
    sheet.colWidths.length > 0
      ? `<cols>${sheet.colWidths
          .map(
            (w, idx) =>
              `<col min="${idx + 1}" max="${idx + 1}" width="${Math.max(8, Math.min(68, w)).toFixed(1)}" customWidth="1"/>`
          )
          .join('')}</cols>`
      : '';

  const rowsXml = sheet.rows
    .map((row, rIdx) => {
      const rNum = rIdx + 1;
      const htAttr = row.heightPt ? ` ht="${row.heightPt}" customHeight="1"` : '';
      const cellsXml = row.cells
        .map((cell, cIdx) => {
          const ref = `${colLetter(cIdx)}${rNum}`;
          const styleAttr = ` s="${cell.styleIdx}"`;
          if (!cell.value) {
            return `<c r="${ref}"${styleAttr}/>`;
          }
          if (cell.numeric && isPureExcelNumber(cell.value)) {
            return `<c r="${ref}"${styleAttr}><v>${cell.value.trim()}</v></c>`;
          }
          return `<c r="${ref}" t="inlineStr"${styleAttr}><is><t xml:space="preserve">${escapeXml(cell.value)}</t></is></c>`;
        })
        .join('');
      return `<row r="${rNum}"${htAttr}>${cellsXml}</row>`;
    })
    .join('');

  const mergesXml =
    sheet.merges.length > 0
      ? `<mergeCells count="${sheet.merges.length}">${sheet.merges
          .map((ref) => `<mergeCell ref="${ref}"/>`)
          .join('')}</mergeCells>`
      : '';

  const isWide = sheet.colWidths.reduce((a, b) => a + b, 0) > 125;

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
  ${colsXml}
  <sheetData>${rowsXml}</sheetData>
  ${mergesXml}
  <pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>
  <pageSetup orientation="${isWide ? 'landscape' : 'portrait'}" paperSize="9" fitToWidth="1" fitToHeight="0"/>
</worksheet>`;
}

function computeExcelColWidthsForTable(tbl: TableBlock): number[] {
  const totalCols = getTableTotalCols(tbl);
  if (tbl.columnWidthsMm && tbl.columnWidthsMm.length === totalCols) {
    // 1 Excel char width ≈ 2.25 mm in Times New Roman 11pt
    return tbl.columnWidthsMm.map((mm) => Math.max(8, Math.min(62, Math.round((mm / 2.15) * 10) / 10)));
  }
  const widths = Array.from({ length: totalCols }, () => 12);
  for (const row of tbl.rows) {
    const expanded = expandTableRowCells(row.cells, totalCols);
    for (const { cell, colStart, colSpan } of expanded) {
      if (colSpan === 1) {
        const lines = inlineToPlainText(cell.content).split('\n');
        const longest = lines.reduce((m, l) => Math.max(m, l.trim().length), 0);
        widths[colStart] = Math.max(widths[colStart], Math.min(58, longest + 4));
      }
    }
  }
  return widths;
}

function appendDataTableToXlsxSheet(
  tbl: TableBlock,
  targetCols: number,
  colWidths: number[],
  rows: StyledXlsxRow[],
  merges: string[]
) {
  const tblCols = getTableTotalCols(tbl);
  for (let rIdx = 0; rIdx < tbl.rows.length; rIdx++) {
    const row = tbl.rows[rIdx];
    const rowNum = rows.length + 1;
    const expanded = expandTableRowCells(row.cells, tblCols);
    const isHeaderRow = Boolean(row.cells.some((c) => c.header));
    const rowTextAll = row.cells.map((c) => inlineToPlainText(c.content)).join(' ').trim();
    const isTotalRow =
      !isHeaderRow &&
      row.cells.length <= 2 &&
      row.cells.some((c) => (c.colSpan || 1) >= Math.max(2, tblCols - 1)) &&
      /tổng\s*cộng|tổng\s*giá|thành\s*tiền|total/i.test(rowTextAll);
    const isGroupRow =
      !isHeaderRow &&
      !isTotalRow &&
      row.cells.some((c) => (c.colSpan || 1) >= Math.max(2, tblCols - 2));

    const cells: StyledXlsxCell[] = Array.from({ length: targetCols }, () => ({
      value: '',
      styleIdx: isHeaderRow ? 1 : isTotalRow ? 3 : isGroupRow ? 2 : 4,
    }));
    const rowMerges: Array<{ start: number; end: number }> = [];

    for (const { cell, colStart, colSpan } of expanded) {
      if (colStart >= targetCols) break;
      const text = inlineToPlainText(cell.content).trim();
      const spanEnd = Math.min(targetCols - 1, colStart + colSpan - 1);

      let styleIdx = 4;
      if (isHeaderRow) {
        styleIdx = 1;
      } else if (isTotalRow) {
        styleIdx = 3;
      } else if (isGroupRow) {
        styleIdx = cell.align === 'center' || colStart === 0 ? 11 : 2;
      } else if (cell.align === 'center') {
        styleIdx = 5;
      } else if (cell.align === 'right') {
        styleIdx = 6;
      }

      const numeric = !isHeaderRow && !isGroupRow && !isTotalRow && isPureExcelNumber(text);
      cells[colStart] = { value: text, styleIdx, numeric };

      for (let k = colStart + 1; k <= spanEnd; k++) {
        cells[k] = { value: '', styleIdx };
      }
      if (spanEnd > colStart) {
        merges.push(`${colLetter(colStart)}${rowNum}:${colLetter(spanEnd)}${rowNum}`);
        rowMerges.push({ start: colStart, end: spanEnd });
      }
    }

    rows.push({
      cells,
      heightPt: estimateRowHeightPt(cells, colWidths, rowMerges),
    });
  }
}

async function renderToXlsx(model: DocModel): Promise<Blob> {
  const zip = new JSZip();
  const dataTables = selectPrimaryDataTables(model);
  const primaryTable = dataTables[0];
  const hasNonDataBlocks = model.body.some(
    (b) => b.type !== 'table' || classifyTableBlock(b) !== 'data'
  );

  const sheets: StyledXlsxSheet[] = [];

  if (primaryTable) {
    const gridCols = getTableTotalCols(primaryTable);
    const gridColWidths = computeExcelColWidthsForTable(primaryTable);

    // Sheet 1: Full structured document in reading order (NoiDung)
    if (hasNonDataBlocks) {
      const rows: StyledXlsxRow[] = [];
      const merges: string[] = [];

      const pushMergedRow = (text: string, styleIdx: number, minHeight?: number) => {
        const clean = text.trim();
        if (!clean) return;
        const rowNum = rows.length + 1;
        const cells: StyledXlsxCell[] = Array.from({ length: gridCols }, (_, idx) => ({
          value: idx === 0 ? clean : '',
          styleIdx,
        }));
        const rowMerges = gridCols > 1 ? [{ start: 0, end: gridCols - 1 }] : [];
        if (gridCols > 1) {
          merges.push(`A${rowNum}:${colLetter(gridCols - 1)}${rowNum}`);
        }
        const est = estimateRowHeightPt(cells, gridColWidths, rowMerges);
        rows.push({ cells, heightPt: minHeight ? Math.max(minHeight, est) : est });
      };

      const pushBlankRow = () => {
        if (rows.length === 0) return;
        rows.push({
          cells: Array.from({ length: gridCols }, () => ({ value: '', styleIdx: 0 })),
          heightPt: 10,
        });
      };

      for (const blk of model.body) {
        if (blk.type === 'heading') {
          pushMergedRow(inlineToPlainText(blk.content), 7, 26);
        } else if (blk.type === 'paragraph') {
          const text = inlineToPlainText(blk.content).trim();
          if (!text) continue;
          const isBold = blk.content.every(
            (n) => n.type !== 'text' || !n.text.trim() || n.marks?.includes('bold')
          );
          const isCenter = blk.style?.align === 'center';
          const styleIdx =
            isCenter && isBold && text.length <= 60
              ? 7
              : isCenter && isBold
              ? 10
              : isBold
              ? 9
              : 0;
          pushMergedRow(text, styleIdx, styleIdx === 7 ? 26 : undefined);
        } else if (blk.type === 'list') {
          const listText = blk.items
            .map((it, idx) => `${blk.ordered ? `${idx + 1}.` : '•'} ${inlineToPlainText(it.content).trim()}`)
            .join('\n');
          pushMergedRow(listText, 0);
        } else if (blk.type === 'table' && blk.rows.length > 0) {
          const kind = classifyTableBlock(blk);
          if (kind === 'callout') {
            pushMergedRow(inlineToPlainText(blk.rows[0].cells[0].content), 8);
            pushBlankRow();
          } else if (kind === 'layout' && blk.rows[0].cells.length === 2 && gridCols >= 2) {
            pushBlankRow();
            const splitCol = Math.max(1, Math.min(gridCols - 1, Math.floor(gridCols / 2)));
            for (const r of blk.rows) {
              const rowNum = rows.length + 1;
              const leftText = inlineToPlainText(r.cells[0]?.content || []).trim();
              const rightText = inlineToPlainText(r.cells[1]?.content || []).trim();
              const cells: StyledXlsxCell[] = Array.from({ length: gridCols }, () => ({
                value: '',
                styleIdx: 0,
              }));
              cells[0] = { value: leftText, styleIdx: 0 };
              cells[splitCol] = { value: rightText, styleIdx: 10 };
              const rowMerges: Array<{ start: number; end: number }> = [];
              if (splitCol - 1 > 0) {
                merges.push(`A${rowNum}:${colLetter(splitCol - 1)}${rowNum}`);
                rowMerges.push({ start: 0, end: splitCol - 1 });
              }
              if (gridCols - 1 > splitCol) {
                merges.push(`${colLetter(splitCol)}${rowNum}:${colLetter(gridCols - 1)}${rowNum}`);
                rowMerges.push({ start: splitCol, end: gridCols - 1 });
              }
              rows.push({
                cells,
                heightPt: estimateRowHeightPt(cells, gridColWidths, rowMerges),
              });
            }
          } else {
            pushBlankRow();
            appendDataTableToXlsxSheet(blk, gridCols, gridColWidths, rows, merges);
          }
        }
      }

      sheets.push({
        name: 'NoiDung',
        colWidths: gridColWidths,
        rows,
        merges,
      });
    }

    // Pure data table sheet(s) for clean Excel filtering/formulas
    dataTables.forEach((tbl, tIdx) => {
      const tCols = getTableTotalCols(tbl);
      const tColWidths = computeExcelColWidthsForTable(tbl);
      const tRows: StyledXlsxRow[] = [];
      const tMerges: string[] = [];
      appendDataTableToXlsxSheet(tbl, tCols, tColWidths, tRows, tMerges);
      sheets.push({
        name:
          !hasNonDataBlocks && tIdx === 0
            ? 'NoiDung'
            : dataTables.length === 1
            ? 'BangDuLieu'
            : `Bang_${tIdx + 1}`,
        colWidths: tColWidths,
        rows: tRows,
        merges: tMerges,
      });
    });
  } else {
    // Document with no tables: structured 3-column sheet
    const colWidths = [8, 18, 65];
    const rows: StyledXlsxRow[] = [
      {
        cells: [
          { value: 'STT', styleIdx: 1 },
          { value: 'Loại khối', styleIdx: 1 },
          { value: 'Nội dung', styleIdx: 1 },
        ],
        heightPt: 24,
      },
    ];
    model.body.forEach((b, idx) => {
      const text =
        b.type === 'heading' || b.type === 'paragraph'
          ? inlineToPlainText(b.content)
          : b.type === 'list'
          ? b.items.map((it) => `• ${inlineToPlainText(it.content)}`).join('\n')
          : '';
      if (!text.trim()) return;
      const cells: StyledXlsxCell[] = [
        { value: String(idx + 1), styleIdx: 5, numeric: true },
        { value: b.type, styleIdx: 5 },
        { value: text.trim(), styleIdx: 4 },
      ];
      rows.push({
        cells,
        heightPt: estimateRowHeightPt(cells, colWidths, []),
      });
    });
    sheets.push({ name: 'NoiDung', colWidths, rows, merges: [] });
  }

  const sheetOverrides = sheets
    .map(
      (_, i) =>
        `  <Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join('\n');

  const wbSheetsXml = sheets
    .map(
      (s, i) =>
        `    <sheet name="${escapeXml(s.name.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`
    )
    .join('\n');

  const wbRelsXml = [
    ...sheets.map(
      (_, i) =>
        `  <Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
    ),
    `  <Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`,
  ].join('\n');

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
  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
${wbSheetsXml}
  </sheets>
</workbook>`
  );
  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${wbRelsXml}
</Relationships>`
  );
  zip.file('xl/styles.xml', buildXlsxStylesXml());

  sheets.forEach((sheet, idx) => {
    zip.file(`xl/worksheets/sheet${idx + 1}.xml`, buildWorksheetXml(sheet));
  });

  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

function renderXmlTextContent(text: string, indent: string): string {
  const lines = text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length <= 1) {
    return escapeXml(lines[0] || '');
  }
  return `\n${lines.map((ln) => `${indent}  <line>${escapeXml(ln)}</line>`).join('\n')}\n${indent}`;
}

function renderToXml(model: DocModel): string {
  const blocksXml = model.body
    .map((b) => {
      if (b.type === 'heading') {
        return `    <heading level="${b.level}">${escapeXml(inlineToPlainText(b.content).trim())}</heading>`;
      }
      if (b.type === 'paragraph') {
        const alignAttr = b.style?.align ? ` align="${escapeXml(b.style.align)}"` : '';
        return `    <paragraph${alignAttr}>${renderXmlTextContent(inlineToPlainText(b.content), '    ')}</paragraph>`;
      }
      if (b.type === 'list') {
        const itemsXml = b.items
          .map((i) => `      <item>${escapeXml(inlineToPlainText(i.content).trim())}</item>`)
          .join('\n');
        return `    <list ordered="${b.ordered}">\n${itemsXml}\n    </list>`;
      }
      if (b.type === 'table') {
        const cols = getTableTotalCols(b);
        const bordersAttr = b.borders ? ` borders="${escapeXml(b.borders)}"` : '';
        const rowsXml = b.rows
          .map((r) => {
            const isHdr = r.cells.some((c) => c.header);
            const rowAttr = isHdr ? ' header="true"' : '';
            const cellsXml = r.cells
              .map((c) => {
                const attrs = [
                  c.colSpan && c.colSpan > 1 ? `colSpan="${c.colSpan}"` : '',
                  c.rowSpan && c.rowSpan > 1 ? `rowSpan="${c.rowSpan}"` : '',
                  c.align ? `align="${escapeXml(c.align)}"` : '',
                  c.bgColor ? `bgColor="${escapeXml(c.bgColor)}"` : '',
                ]
                  .filter(Boolean)
                  .join(' ');
                const attrPrefix = attrs ? ` ${attrs}` : '';
                return `        <cell${attrPrefix}>${renderXmlTextContent(inlineToPlainText(c.content), '        ')}</cell>`;
              })
              .join('\n');
            return `      <row${rowAttr}>\n${cellsXml}\n      </row>`;
          })
          .join('\n');
        return `    <table columns="${cols}"${bordersAttr}>\n${rowsXml}\n    </table>`;
      }
      if (b.type === 'pageBreak') {
        return `    <pageBreak/>`;
      }
      return `    <block type="${escapeXml(b.type)}"/>`;
    })
    .join('\n');

  const metaLines = [
    `    <title>${escapeXml(model.meta.title || '')}</title>`,
    model.meta.vn?.soKyHieu ? `    <soKyHieu>${escapeXml(model.meta.vn.soKyHieu)}</soKyHieu>` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<document schemaVersion="1" language="${escapeXml(model.meta.language)}">
  <meta>
${metaLines}
  </meta>
  <body>
${blocksXml}
  </body>
</document>
`;
}

function renderToPlainText(model: DocModel): string {
  const lines: string[] = [];
  const hr = '------------------------------------------------------------------------';

  for (const b of model.body) {
    if (b.type === 'heading') {
      const txt = inlineToPlainText(b.content).trim();
      if (txt) {
        lines.push(txt.toUpperCase(), '');
      }
    } else if (b.type === 'paragraph') {
      const txt = inlineToPlainText(b.content).trim();
      if (txt) {
        lines.push(txt, '');
      }
    } else if (b.type === 'list') {
      b.items.forEach((it, idx) =>
        lines.push(`${b.ordered ? `${idx + 1}.` : '-'} ${inlineToPlainText(it.content).trim()}`)
      );
      lines.push('');
    } else if (b.type === 'table' && b.rows.length > 0) {
      const kind = classifyTableBlock(b);
      if (kind === 'callout') {
        const txt = inlineToPlainText(b.rows[0].cells[0].content).trim();
        lines.push('========================================================================');
        lines.push(txt);
        lines.push('========================================================================', '');
      } else if (kind === 'layout') {
        lines.push(hr);
        for (const r of b.rows) {
          for (const c of r.cells) {
            const txt = inlineToPlainText(c.content).trim();
            if (txt) lines.push(txt, '');
          }
        }
      } else {
        const totalCols = getTableTotalCols(b);
        const hasMultilineCells = b.rows.some((r) =>
          r.cells.some((c) => inlineToPlainText(c.content).includes('\n'))
        );

        if (!hasMultilineCells) {
          // Clean tab-aligned flat table for compact single-line tables
          lines.push(hr);
          b.rows.forEach((r, rIdx) => {
            const cols = expandTableRowToStrings(r.cells, totalCols);
            lines.push(cols.join(' | '));
            if (rIdx === 0) lines.push(hr);
          });
          lines.push(hr, '');
        } else {
          // Structured human-readable table for multi-line product/specification tables
          const headers = expandTableRowToStrings(b.rows[0].cells, totalCols).map((h) =>
            h.replace(/\s*\n\s*/g, ' ').trim()
          );
          lines.push(hr);
          lines.push(headers.join(' | '));
          lines.push(hr);

          for (let rIdx = 1; rIdx < b.rows.length; rIdx++) {
            const r = b.rows[rIdx];
            const isMergedBanner = r.cells.length <= 2 && r.cells.some((c) => (c.colSpan || 1) >= 2);
            if (isMergedBanner) {
              const mergedTxt = r.cells
                .map((c) => inlineToPlainText(c.content).replace(/\s*\n\s*/g, ' ').trim())
                .filter(Boolean)
                .join('. ');
              lines.push('', `[ ${mergedTxt} ]`, hr);
              continue;
            }

            const cols = expandTableRowToStrings(r.cells, totalCols);
            const firstLines = cols.map((c) => c.split('\n')[0]?.trim() || '');
            const extraBlocks: Array<{ header: string; extraLines: string[] }> = [];
            cols.forEach((c, cIdx) => {
              const split = c
                .split('\n')
                .map((l) => l.trim())
                .filter(Boolean);
              if (split.length > 1) {
                extraBlocks.push({
                  header: headers[cIdx] || `Cột ${cIdx + 1}`,
                  extraLines: split.slice(1),
                });
              }
            });

            lines.push(firstLines.join(' | '));
            for (const eb of extraBlocks) {
              for (const ln of eb.extraLines) {
                lines.push(`    ${ln}`);
              }
            }
            lines.push('');
          }
          lines.push(hr, '');
        }
      }
    } else if (b.type === 'pageBreak') {
      lines.push(hr, '');
    } else if (b.type === 'recipients') {
      lines.push('Nơi nhận:');
      b.items.forEach((it) => lines.push(`- ${it}`));
      lines.push('');
    } else if (b.type === 'signature') {
      lines.push(`${b.block.quyenHan ? b.block.quyenHan + ' ' : ''}${b.block.chucVu}`);
      lines.push(b.block.hoTen, '');
    }
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}
