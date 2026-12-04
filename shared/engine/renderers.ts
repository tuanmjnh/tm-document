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
import type { DocModel, Inline } from '@/shared/docmodel/schema';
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

function inlinesToTextRuns(inlines: Inline[], font: string, sizeHalfPt: number): TextRun[] {
  const runs: TextRun[] = [];
  for (const node of inlines) {
    if (node.type === 'text') {
      runs.push(
        new TextRun({
          text: node.text,
          font,
          size: sizeHalfPt,
          bold: node.marks?.includes('bold'),
          italics: node.marks?.includes('italic'),
          underline: node.marks?.includes('underline') ? {} : undefined,
          strike: node.marks?.includes('strike'),
        })
      );
    } else if (node.type === 'break') {
      runs.push(new TextRun({ break: 1 }));
    } else if (node.type === 'link') {
      runs.push(...inlinesToTextRuns(node.content, font, sizeHalfPt));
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
      children.push(
        new Paragraph({
          heading: headingLvl,
          spacing: { before: 160, after: 100 },
          children: inlinesToTextRuns(blk.content, font, bodyHalfPt),
        })
      );
    } else if (blk.type === 'paragraph') {
      const align = blk.style?.align || 'justify';
      const firstLineMm =
        blk.style?.firstLineIndentMm !== undefined
          ? blk.style.firstLineIndentMm
          : align === 'justify'
          ? 10
          : 0;
      children.push(
        new Paragraph({
          alignment: mapAlignment(align),
          indent: firstLineMm > 0 ? { firstLine: mmToTwips(firstLineMm) } : undefined,
          spacing: { after: 100, line: Math.round((blk.style?.lineSpacing ?? 1.2) * 240) },
          children: inlinesToTextRuns(blk.content, font, bodyHalfPt),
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
      const cellBorder = isBorderless
        ? noBorder
        : {
            top: { style: BorderStyle.SINGLE, size: 4, color: useStyledColors ? 'CBD5E1' : '000000' },
            bottom: { style: BorderStyle.SINGLE, size: 4, color: useStyledColors ? 'CBD5E1' : '000000' },
            left: { style: BorderStyle.SINGLE, size: 4, color: useStyledColors ? 'CBD5E1' : '000000' },
            right: { style: BorderStyle.SINGLE, size: 4, color: useStyledColors ? 'CBD5E1' : '000000' },
          };

      const totalCols = Math.max(
        1,
        ...blk.rows.map((r) => r.cells.reduce((sum, c) => sum + (c.colSpan || 1), 0))
      );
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
      const columnWidths = colWeights.map((w) =>
        Math.max(480, Math.round((w / weightSum) * printableWidthTwips))
      );

      const inlinesToCellParagraphs = (
        inlines: Inline[],
        align: 'left' | 'center' | 'right' | 'justify' | undefined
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
              spacing: { before: 20, after: 20 },
              children: inlinesToTextRuns(g, font, 22),
            })
        );
      };

      const rows = blk.rows.map((r) => {
        const isHeaderRow = r.cells.length > 0 && r.cells.every((c) => Boolean(c.header));
        let colPtr = 0;
        return new TableRow({
          tableHeader: isHeaderRow,
          cantSplit: true,
          children: r.cells.map((c) => {
            const span = c.colSpan && c.colSpan > 1 ? c.colSpan : 1;
            const cellWidthTwips = columnWidths
              .slice(colPtr, colPtr + span)
              .reduce((a, b) => a + b, 0);
            colPtr += span;
            return new TableCell({
              columnSpan: span > 1 ? span : undefined,
              width: { size: cellWidthTwips, type: WidthType.DXA },
              borders: cellBorder,
              shading:
                useStyledColors && c.header
                  ? { fill: 'EFF6FF', type: ShadingType.CLEAR, color: 'auto' }
                  : undefined,
              margins: { top: 70, bottom: 70, left: 90, right: 90 },
              children: inlinesToCellParagraphs(c.content, c.align),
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
 * Renders DocModel to crisp A4 PDF with full Vietnamese diacritics support using Canvas -> PNG -> pdf-lib.
 * Works 100% offline with zero broken glyphs or missing external fonts.
 */
async function renderToPdf(model: DocModel, profile?: StyleProfile): Promise<Blob> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(model.meta.title || 'tm-document');
  pdfDoc.setCreator('tm-document');

  const scale = 2; // 144 DPI crisp text
  const a4W = 595.28;
  const a4H = 841.89;
  const pxPerMm = a4W / 210;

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

  const ensureSpace = (needed: number) => {
    if (y + needed > a4H - mBottom) {
      ctx = createPageCanvas();
      // Page number at top-center starting page 2
      ctx.font = `12px ${fontFamily}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#111111';
      ctx.fillText(String(pages.length), a4W / 2, mTop * 0.6);
      ctx.textAlign = 'left';
      y = mTop;
    }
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
    ctx.textAlign = align;
    const words = text.split(/\s+/);
    let line = '';
    let isFirst = true;

    for (let i = 0; i < words.length; i++) {
      const test = line ? `${line} ${words[i]}` : words[i];
      const availW = maxW - (isFirst ? firstIndent : 0);
      if (ctx.measureText(test).width > availW && line) {
        ensureSpace(lineH);
        const drawX = align === 'center' ? x + maxW / 2 : align === 'right' ? x + maxW : x + (isFirst ? firstIndent : 0);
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
      const drawX = align === 'center' ? x + maxW / 2 : align === 'right' ? x + maxW : x + (isFirst ? firstIndent : 0);
      ctx.fillText(line, drawX, y);
      y += lineH;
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

    // Left column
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

    // Right column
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
      const indent = (blk.style?.firstLineIndentMm ?? 10) * pxPerMm;
      drawWrapped(inlineToPlainText(blk.content), mLeft, contentW, `${basePt}px ${fontFamily}`, 18.5, 'left', indent);
      y += 5;
    } else if (blk.type === 'list') {
      blk.items.forEach((it, idx) => {
        const prefix = blk.ordered ? `${idx + 1}. ` : '- ';
        drawWrapped(prefix + inlineToPlainText(it.content), mLeft + 14, contentW - 14, `${basePt}px ${fontFamily}`, 18);
      });
      y += 5;
    } else if (blk.type === 'table') {
      const colCount = Math.max(
        1,
        ...blk.rows.map((r) => r.cells.reduce((sum, c) => sum + (c.colSpan || 1), 0))
      );
      const colW = contentW / colCount;
      const cellPadX = 4;
      const cellPadY = 4;
      const cellLineH = 13.5;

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

      for (const row of blk.rows) {
        const prepared = row.cells.map((cell) => {
          const span = cell.colSpan && cell.colSpan > 1 ? cell.colSpan : 1;
          const w = colW * span;
          const fontSpec = `${cell.header ? 'bold ' : ''}10px ${fontFamily}`;
          const lines = wrapCellText(inlineToPlainText(cell.content), Math.max(16, w - cellPadX * 2), fontSpec);
          return { cell, span, w, fontSpec, lines };
        });

        const maxLines = Math.max(1, ...prepared.map((p) => p.lines.length));
        const rowH = Math.max(20, maxLines * cellLineH + cellPadY * 2);
        ensureSpace(rowH + 4);

        const rowTopY = y - 12;
        let colPtr = 0;
        for (const p of prepared) {
          const cx = mLeft + colPtr * colW;
          if (blk.borders !== 'none') {
            ctx.strokeStyle = '#334155';
            ctx.lineWidth = 0.6;
            ctx.strokeRect(cx, rowTopY, p.w, rowH);
          }
          ctx.font = p.fontSpec;
          ctx.fillStyle = '#000000';
          const cellAlign = p.cell.align === 'center' ? 'center' : p.cell.align === 'right' ? 'right' : 'left';
          ctx.textAlign = cellAlign;
          const drawX =
            cellAlign === 'center'
              ? cx + p.w / 2
              : cellAlign === 'right'
              ? cx + p.w - cellPadX
              : cx + cellPadX;
          p.lines.forEach((ln, lIdx) => {
            ctx.fillText(ln, drawX, rowTopY + cellPadY + 10 + lIdx * cellLineH);
          });
          ctx.textAlign = 'left';
          colPtr += p.span;
        }
        y += rowH;
      }
      y += 10;
    } else if (blk.type === 'pageBreak') {
      ctx = createPageCanvas();
      y = mTop;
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
      out.push(`${'#'.repeat(b.level)} ${inlineToPlainText(b.content)}\n`);
    } else if (b.type === 'paragraph') {
      out.push(`${inlineToPlainText(b.content)}\n`);
    } else if (b.type === 'list') {
      b.items.forEach((it, idx) => {
        out.push(`${b.ordered ? `${idx + 1}.` : '-'} ${inlineToPlainText(it.content)}`);
      });
      out.push('');
    } else if (b.type === 'table' && b.rows.length > 0) {
      const [head, ...rest] = b.rows;
      out.push(`| ${head.cells.map((c) => inlineToPlainText(c.content)).join(' | ')} |`);
      out.push(`| ${head.cells.map(() => '---').join(' | ')} |`);
      rest.forEach((r) => {
        out.push(`| ${r.cells.map((c) => inlineToPlainText(c.content)).join(' | ')} |`);
      });
      out.push('');
    } else if (b.type === 'recipients') {
      out.push(`**Nơi nhận:**`);
      b.items.forEach((i) => out.push(`- ${i}`));
      out.push('');
    } else if (b.type === 'signature') {
      out.push(`**${b.block.quyenHan ? b.block.quyenHan + ' ' : ''}${b.block.chucVu.replace(/\n/g, ' / ')}**`);
      out.push(`\n**${b.block.hoTen}**`);
    }
  }
  return out.join('\n');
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
  const pt = profile?.page.defaultFontSizePt || model.page.defaultFontSizePt || 14;
  const useStyledColors = options?.tableStyle === 'styled';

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
      const align = b.style?.align || 'justify';
      const indentMm =
        b.style?.firstLineIndentMm !== undefined
          ? b.style.firstLineIndentMm
          : align === 'justify'
          ? 10
          : 0;
      chunks.push(`<p style="text-align:${align};text-indent:${indentMm}mm;line-height:${b.style?.lineSpacing ?? 1.25};margin:0 0 5pt;">${inlinesToHtml(b.content)}</p>`);
    } else if (b.type === 'list') {
      const tag = b.ordered ? 'ol' : 'ul';
      chunks.push(`<${tag}>${b.items.map((it) => `<li>${inlinesToHtml(it.content)}</li>`).join('')}</${tag}>`);
    } else if (b.type === 'table') {
      const isBorderless = b.borders === 'none';
      const borderCss = isBorderless
        ? 'border:none;'
        : `border:1px solid ${useStyledColors ? '#CBD5E1' : '#000'};`;
      chunks.push(
        `<table style="width:100%;border-collapse:collapse;margin:8pt 0;font-size:11pt;">${b.rows
          .map(
            (r) =>
              `<tr>${r.cells
                .map((c) => {
                  const tag = c.header ? 'th' : 'td';
                  const spanAttr = c.colSpan && c.colSpan > 1 ? ` colspan="${c.colSpan}"` : '';
                  const bgCss = useStyledColors && c.header ? 'background:#EFF6FF;' : '';
                  const vAlign = isBorderless ? 'vertical-align:top;' : '';
                  return `<${tag}${spanAttr} style="${borderCss}${bgCss}${vAlign}padding:4pt 6pt;text-align:${c.align || 'left'};">${inlinesToHtml(c.content)}</${tag}>`;
                })
                .join('')}</tr>`
          )
          .join('')}</table>`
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
    body { font-family: "${font}", serif; font-size: ${pt}pt; color: #000; max-width: ${pageWidthMm}mm; margin: 0 auto; padding: ${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm; background: #fff; box-sizing: border-box; }
  </style>
</head>
<body>${chunks.join('\n')}</body>
</html>`;
}

function renderToCsv(model: DocModel): string {
  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const table = model.body.find((b) => b.type === 'table');
  if (table && table.type === 'table') {
    return table.rows.map((r) => r.cells.map((c) => esc(inlineToPlainText(c.content))).join(',')).join('\n');
  }
  const lines = ['STT,Loại khối,Nội dung'];
  model.body.forEach((b, idx) => {
    const txt =
      b.type === 'heading' || b.type === 'paragraph'
        ? inlineToPlainText(b.content)
        : b.type === 'list'
        ? b.items.map((i) => inlineToPlainText(i.content)).join('; ')
        : b.type;
    lines.push(`${idx + 1},${esc(b.type)},${esc(txt)}`);
  });
  return lines.join('\n');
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

async function renderToXlsx(model: DocModel): Promise<Blob> {
  const zip = new JSZip();
  const table = model.body.find((b) => b.type === 'table');
  const matrix: string[][] =
    table && table.type === 'table'
      ? table.rows.map((r) => r.cells.map((c) => inlineToPlainText(c.content)))
      : [
          ['STT', 'Loại khối', 'Nội dung'],
          ...model.body.map((b, i) => [
            String(i + 1),
            b.type,
            b.type === 'heading' || b.type === 'paragraph'
              ? inlineToPlainText(b.content)
              : b.type === 'list'
              ? b.items.map((it) => inlineToPlainText(it.content)).join('; ')
              : '',
          ]),
        ];

  const rowsXml = matrix
    .map(
      (row, rIdx) =>
        `<row r="${rIdx + 1}">${row
          .map(
            (cell, cIdx) =>
              `<c r="${colLetter(cIdx)}${rIdx + 1}" t="inlineStr"><is><t>${escapeXml(cell)}</t></is></c>`
          )
          .join('')}</row>`
    )
    .join('');

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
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
  <sheets><sheet name="NoiDung" sheetId="1" r:id="rId1"/></sheets>
</workbook>`
  );
  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`
  );
  zip.file(
    'xl/worksheets/sheet1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${rowsXml}</sheetData>
</worksheet>`
  );

  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

function renderToXml(model: DocModel): string {
  const blocksXml = model.body
    .map((b) => {
      if (b.type === 'heading') {
        return `    <heading level="${b.level}">${escapeXml(inlineToPlainText(b.content))}</heading>`;
      }
      if (b.type === 'paragraph') {
        return `    <paragraph>${escapeXml(inlineToPlainText(b.content))}</paragraph>`;
      }
      if (b.type === 'list') {
        return `    <list ordered="${b.ordered}">${b.items
          .map((i) => `<item>${escapeXml(inlineToPlainText(i.content))}</item>`)
          .join('')}</list>`;
      }
      if (b.type === 'table') {
        return `    <table>${b.rows
          .map(
            (r) =>
              `<row>${r.cells.map((c) => `<cell>${escapeXml(inlineToPlainText(c.content))}</cell>`).join('')}</row>`
          )
          .join('')}</table>`;
      }
      return `    <block type="${escapeXml(b.type)}"/>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<document schemaVersion="1" language="${escapeXml(model.meta.language)}">
  <meta>
    <title>${escapeXml(model.meta.title || '')}</title>
    ${model.meta.vn?.soKyHieu ? `<soKyHieu>${escapeXml(model.meta.vn.soKyHieu)}</soKyHieu>` : ''}
  </meta>
  <body>
${blocksXml}
  </body>
</document>`;
}

function renderToPlainText(model: DocModel): string {
  const lines: string[] = [];
  if (model.meta.title) lines.push(model.meta.title.toUpperCase(), '');
  for (const b of model.body) {
    if (b.type === 'heading' || b.type === 'paragraph') {
      lines.push(inlineToPlainText(b.content), '');
    } else if (b.type === 'list') {
      b.items.forEach((it, idx) => lines.push(`${b.ordered ? `${idx + 1}.` : '-'} ${inlineToPlainText(it.content)}`));
      lines.push('');
    } else if (b.type === 'table') {
      b.rows.forEach((r) => lines.push(r.cells.map((c) => inlineToPlainText(c.content)).join('\t')));
      lines.push('');
    }
  }
  return lines.join('\n');
}
