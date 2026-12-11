import JSZip from 'jszip';
import { XMLParser } from 'fast-xml-parser';
import { marked } from 'marked';
import type { Align, Block, DocModel, Inline, Mark, TableCell, TableRow } from '@/shared/docmodel/schema';
import type { FormatId } from '@/shared/engine/registry';
import { parsePdfBuffer, type PdfParseOptions } from '@/shared/engine/pdf-parser';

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

export interface XlsxParseOptions extends PdfParseOptions {
  layout?: 'smart' | 'table';
  sheetNames?: string[];
}

export async function listXlsxSheetNames(fileOrBuffer: File | ArrayBuffer): Promise<string[]> {
  const buffer = fileOrBuffer instanceof ArrayBuffer ? fileOrBuffer : await fileOrBuffer.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);
  const xmlParser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' });

  const relTargetById = new Map<string, string>();
  const wbRelsXml = await zip.file('xl/_rels/workbook.xml.rels')?.async('string');
  if (wbRelsXml) {
    const relParsed = xmlParser.parse(wbRelsXml);
    const rels = relParsed?.Relationships?.Relationship;
    const relList = Array.isArray(rels) ? rels : rels ? [rels] : [];
    for (const r of relList) {
      const id = String(r?.['@_Id'] || '');
      const target = String(r?.['@_Target'] || '').replace(/^\/+/, '');
      if (id && target) {
        relTargetById.set(id, target.startsWith('xl/') ? target : `xl/${target}`);
      }
    }
  }

  const names: string[] = [];
  const wbXml = await zip.file('xl/workbook.xml')?.async('string');
  if (wbXml) {
    const wbParsed = xmlParser.parse(wbXml);
    const rawSheets = wbParsed?.workbook?.sheets?.sheet;
    const sheetList = Array.isArray(rawSheets) ? rawSheets : rawSheets ? [rawSheets] : [];
    for (const s of sheetList) {
      const name = String(s?.['@_name'] || '');
      const state = String(s?.['@_state'] || '');
      const rid = String(s?.['@_r:id'] || '');
      const path = relTargetById.get(rid);
      if (!name || !path || state === 'hidden' || state === 'veryHidden') continue;
      if (zip.file(path)) {
        names.push(name);
      }
    }
  }
  return names;
}

export async function parseFileToDocModel(
  file: File,
  forcedFormat?: FormatId,
  options?: XlsxParseOptions
): Promise<DocModel> {
  const fmt = forcedFormat || detectFormatFromFilename(file.name);
  const title = file.name.replace(/\.[^.]+$/, '');

  if (fmt === 'docx') {
    const buffer = await file.arrayBuffer();
    return parseDocxBuffer(buffer, title);
  }
  if (fmt === 'xlsx') {
    const buffer = await file.arrayBuffer();
    return parseXlsxBuffer(buffer, title, options);
  }
  if (fmt === 'pdf') {
    const buffer = await file.arrayBuffer();
    const { model } = await parsePdfBuffer(buffer, title, options);
    return model;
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

interface OrderedXmlNode {
  [key: string]: unknown;
  ':@'?: Record<string, unknown>;
}

function getOrderedTag(node: OrderedXmlNode): string | null {
  for (const k of Object.keys(node)) {
    if (k !== ':@' && k !== '#text') return k;
  }
  return null;
}

function getOrderedChildren(node: OrderedXmlNode, tag?: string): OrderedXmlNode[] {
  const key = tag ?? getOrderedTag(node);
  if (!key) return [];
  const val = node[key];
  return Array.isArray(val) ? (val as OrderedXmlNode[]) : [];
}

function findOrderedChild(children: OrderedXmlNode[], tag: string): OrderedXmlNode | undefined {
  return children.find((c) => Object.prototype.hasOwnProperty.call(c, tag));
}

function getAttr(node: OrderedXmlNode | undefined, name: string): string | undefined {
  if (!node || !node[':@']) return undefined;
  const v = node[':@'][name];
  return v !== undefined && v !== null ? String(v) : undefined;
}

function isOoxmlToggleOn(propNode: OrderedXmlNode | undefined): boolean {
  if (!propNode) return false;
  const val = getAttr(propNode, '@_w:val');
  if (val === undefined) return true;
  const lower = val.toLowerCase();
  return lower !== '0' && lower !== 'false' && lower !== 'none' && lower !== 'off';
}

function normalizeOoxmlAlign(val?: string): Align | undefined {
  if (!val) return undefined;
  const lower = val.toLowerCase();
  if (lower === 'center') return 'center';
  if (lower === 'right' || lower === 'end') return 'right';
  if (lower === 'both' || lower === 'distribute' || lower === 'justify') return 'justify';
  if (lower === 'left' || lower === 'start') return 'left';
  return undefined;
}

function normalizeHexFill(raw?: string): string | undefined {
  if (!raw) return undefined;
  const clean = raw.trim().replace(/^#/, '').toUpperCase();
  if (!/^[0-9A-F]{6}$/.test(clean)) return undefined;
  if (clean === 'FFFFFF' || clean === 'AUTO') return undefined;
  return `#${clean}`;
}

function compactInlines(inlines: Inline[]): Inline[] {
  const merged: Inline[] = [];
  for (const item of inlines) {
    if (item.type === 'text') {
      if (!item.text) continue;
      const prev = merged[merged.length - 1];
      const marksKey = item.marks ? [...item.marks].sort().join(',') : '';
      const prevMarksKey = prev && prev.type === 'text' && prev.marks ? [...prev.marks].sort().join(',') : '';
      if (prev && prev.type === 'text' && marksKey === prevMarksKey) {
        prev.text += item.text;
      } else {
        merged.push(item.marks && item.marks.length > 0 ? { type: 'text', text: item.text, marks: item.marks } : { type: 'text', text: item.text });
      }
    } else {
      merged.push(item);
    }
  }
  return merged;
}

function extractOrderedText(nodes: OrderedXmlNode[]): string {
  let out = '';
  for (const n of nodes) {
    if (typeof n['#text'] === 'string' || typeof n['#text'] === 'number') {
      out += String(n['#text']);
    }
    const tag = getOrderedTag(n);
    if (tag) {
      out += extractOrderedText(getOrderedChildren(n, tag));
    }
  }
  return out;
}

function parseOoxmlParagraphNode(
  pNode: OrderedXmlNode,
  hyperlinkMap: Map<string, string>,
  headingStyleMap: Map<string, 1 | 2 | 3 | 4 | 5 | 6>
): {
  inlines: Inline[];
  align?: Align;
  headingLevel?: 1 | 2 | 3 | 4 | 5 | 6;
  isListItem: boolean;
  hasPageBreak: boolean;
} {
  const children = getOrderedChildren(pNode, 'w:p');
  const pPrNode = findOrderedChild(children, 'w:pPr');
  const pPrChildren = pPrNode ? getOrderedChildren(pPrNode, 'w:pPr') : [];

  const jcNode = findOrderedChild(pPrChildren, 'w:jc');
  const align = normalizeOoxmlAlign(getAttr(jcNode, '@_w:val'));

  const pStyleNode = findOrderedChild(pPrChildren, 'w:pStyle');
  const styleId = getAttr(pStyleNode, '@_w:val') || '';
  let headingLevel: 1 | 2 | 3 | 4 | 5 | 6 | undefined = headingStyleMap.get(styleId.toLowerCase());
  if (!headingLevel && /^heading\s*([1-6])$/i.test(styleId)) {
    headingLevel = Number(styleId.match(/([1-6])/)?.[1]) as 1 | 2 | 3 | 4 | 5 | 6;
  } else if (!headingLevel && /^title$/i.test(styleId)) {
    headingLevel = 1;
  }

  const isListItem = Boolean(findOrderedChild(pPrChildren, 'w:numPr'));
  let hasPageBreak = Boolean(findOrderedChild(pPrChildren, 'w:pageBreakBefore'));

  const inlines: Inline[] = [];

  const parseRunNode = (rNode: OrderedXmlNode, target: Inline[]) => {
    const rChildren = getOrderedChildren(rNode, 'w:r');
    const rPrNode = findOrderedChild(rChildren, 'w:rPr');
    const rPrChildren = rPrNode ? getOrderedChildren(rPrNode, 'w:rPr') : [];

    const marks: Mark[] = [];
    if (isOoxmlToggleOn(findOrderedChild(rPrChildren, 'w:b'))) marks.push('bold');
    if (isOoxmlToggleOn(findOrderedChild(rPrChildren, 'w:i'))) marks.push('italic');
    if (isOoxmlToggleOn(findOrderedChild(rPrChildren, 'w:u'))) marks.push('underline');
    if (isOoxmlToggleOn(findOrderedChild(rPrChildren, 'w:strike'))) marks.push('strike');

    for (const rc of rChildren) {
      const tag = getOrderedTag(rc);
      if (tag === 'w:t' || tag === 'w:delText') {
        const text = extractOrderedText(getOrderedChildren(rc, tag));
        if (text) {
          target.push(marks.length > 0 ? { type: 'text', text, marks: [...marks] } : { type: 'text', text });
        }
      } else if (tag === 'w:tab') {
        target.push({ type: 'text', text: '    ' });
      } else if (tag === 'w:br' || tag === 'w:cr') {
        const brType = getAttr(rc, '@_w:type');
        if (brType === 'page') {
          hasPageBreak = true;
        } else {
          target.push({ type: 'break' });
        }
      }
    }
  };

  for (const child of children) {
    const tag = getOrderedTag(child);
    if (tag === 'w:r') {
      parseRunNode(child, inlines);
    } else if (tag === 'w:hyperlink') {
      const rid = getAttr(child, '@_r:id') || '';
      const href = hyperlinkMap.get(rid) || '';
      const linkInlines: Inline[] = [];
      for (const hc of getOrderedChildren(child, 'w:hyperlink')) {
        if (getOrderedTag(hc) === 'w:r') {
          parseRunNode(hc, linkInlines);
        }
      }
      const compacted = compactInlines(linkInlines);
      if (compacted.length > 0) {
        if (href) {
          inlines.push({ type: 'link', href, content: compacted });
        } else {
          inlines.push(...compacted);
        }
      }
    } else if (tag === 'w:smartTag' || tag === 'w:sdt' || tag === 'w:ins') {
      const inner = getOrderedChildren(child, tag);
      for (const ic of inner) {
        if (getOrderedTag(ic) === 'w:r') parseRunNode(ic, inlines);
      }
    }
  }

  return {
    inlines: compactInlines(inlines),
    align,
    headingLevel,
    isListItem,
    hasPageBreak,
  };
}

function detectOoxmlTableBorders(tblPrChildren: OrderedXmlNode[]): 'all' | 'none' | 'outer' {
  const bordersNode = findOrderedChild(tblPrChildren, 'w:tblBorders');
  if (!bordersNode) return 'all';
  const bChildren = getOrderedChildren(bordersNode, 'w:tblBorders');
  if (bChildren.length === 0) return 'all';

  const sideVisible = (name: string): boolean | undefined => {
    const n = findOrderedChild(bChildren, `w:${name}`);
    if (!n) return undefined;
    const val = (getAttr(n, '@_w:val') || '').toLowerCase();
    return val !== '' && val !== 'none' && val !== 'nil';
  };

  const outerSides = ['top', 'left', 'bottom', 'right'].map(sideVisible);
  const innerSides = ['insideH', 'insideV'].map(sideVisible);
  const allSpecified = [...outerSides, ...innerSides].filter((v) => v !== undefined);
  if (allSpecified.length > 0 && allSpecified.every((v) => v === false)) {
    return 'none';
  }
  const hasOuter = outerSides.some((v) => v === true);
  const hasInner = innerSides.some((v) => v === true);
  if (hasOuter && innerSides.every((v) => v === false) && !hasInner) {
    return 'outer';
  }
  return 'all';
}

function parseOoxmlTableNode(
  tblNode: OrderedXmlNode,
  hyperlinkMap: Map<string, string>,
  headingStyleMap: Map<string, 1 | 2 | 3 | 4 | 5 | 6>
): Block | null {
  const tblChildren = getOrderedChildren(tblNode, 'w:tbl');
  const tblPrNode = findOrderedChild(tblChildren, 'w:tblPr');
  const tblPrChildren = tblPrNode ? getOrderedChildren(tblPrNode, 'w:tblPr') : [];
  let borders = detectOoxmlTableBorders(tblPrChildren);

  const tblGridNode = findOrderedChild(tblChildren, 'w:tblGrid');
  const gridCols = tblGridNode
    ? getOrderedChildren(tblGridNode, 'w:tblGrid')
        .filter((n) => getOrderedTag(n) === 'w:gridCol')
        .map((n) => Number(getAttr(n, '@_w:w') || 0))
        .filter((w) => Number.isFinite(w) && w > 0)
    : [];
  const columnWidthsMm =
    gridCols.length > 0
      ? gridCols.map((w) => Math.round((w / TWIPS_PER_MM) * 10) / 10)
      : undefined;

  const trNodes = tblChildren.filter((n) => getOrderedTag(n) === 'w:tr');
  if (trNodes.length === 0) return null;

  const rows: TableRow[] = [];
  // Track active vMerge anchor cells per visual grid column
  const activeVMergeByCol = new Map<number, TableCell>();

  for (let rIdx = 0; rIdx < trNodes.length; rIdx++) {
    const trChildren = getOrderedChildren(trNodes[rIdx], 'w:tr');
    const trPrNode = findOrderedChild(trChildren, 'w:trPr');
    const trPrChildren = trPrNode ? getOrderedChildren(trPrNode, 'w:trPr') : [];
    const isTblHeader = Boolean(findOrderedChild(trPrChildren, 'w:tblHeader'));
    const trAlign = normalizeOoxmlAlign(getAttr(findOrderedChild(trPrChildren, 'w:jc'), '@_w:val'));

    const tcNodes = trChildren.filter((n) => getOrderedTag(n) === 'w:tc');
    const cells: TableCell[] = [];
    let colCursor = 0;

    for (const tcNode of tcNodes) {
      const tcChildren = getOrderedChildren(tcNode, 'w:tc');
      const tcPrNode = findOrderedChild(tcChildren, 'w:tcPr');
      const tcPrChildren = tcPrNode ? getOrderedChildren(tcPrNode, 'w:tcPr') : [];

      const gridSpanNode = findOrderedChild(tcPrChildren, 'w:gridSpan');
      const rawSpan = Number(getAttr(gridSpanNode, '@_w:val') || 1);
      const colSpan = Number.isFinite(rawSpan) && rawSpan > 1 ? rawSpan : 1;

      const vMergeNode = findOrderedChild(tcPrChildren, 'w:vMerge');
      const vMergeVal = vMergeNode ? (getAttr(vMergeNode, '@_w:val') || 'continue').toLowerCase() : undefined;

      if (vMergeNode && vMergeVal !== 'restart') {
        const anchor = activeVMergeByCol.get(colCursor);
        if (anchor) {
          anchor.rowSpan = (anchor.rowSpan || 1) + 1;
        }
        colCursor += colSpan;
        continue;
      }

      const shdNode = findOrderedChild(tcPrChildren, 'w:shd');
      const bgColor = normalizeHexFill(getAttr(shdNode, '@_w:fill'));

      // Extract all paragraphs inside the cell, joining non-empty paragraphs with { type: 'break' }
      const cellInlines: Inline[] = [];
      let cellAlign: Align | undefined;
      let hasAnyText = false;
      const pNodes = tcChildren.filter((n) => getOrderedTag(n) === 'w:p');

      for (const pNode of pNodes) {
        const parsedP = parseOoxmlParagraphNode(pNode, hyperlinkMap, headingStyleMap);
        const pText = parsedP.inlines
          .map((item) => (item.type === 'text' ? item.text : item.type === 'break' ? '\n' : 'x'))
          .join('')
          .trim();

        if (!cellAlign && parsedP.align && pText) {
          cellAlign = parsedP.align;
        }
        if (parsedP.inlines.length > 0 && pText) {
          if (hasAnyText) {
            cellInlines.push({ type: 'break' });
          }
          cellInlines.push(...parsedP.inlines);
          hasAnyText = true;
        }
      }

      const finalInlines = compactInlines(cellInlines);
      const cell: TableCell = {
        content: finalInlines.length > 0 ? finalInlines : [{ type: 'text', text: '' }],
        ...(isTblHeader ? { header: true } : {}),
        ...(cellAlign || trAlign ? { align: cellAlign || trAlign } : {}),
        ...(colSpan > 1 ? { colSpan } : {}),
        ...(bgColor ? { bgColor } : {}),
      };

      if (vMergeNode && vMergeVal === 'restart') {
        for (let c = colCursor; c < colCursor + colSpan; c++) {
          activeVMergeByCol.set(c, cell);
        }
      } else {
        for (let c = colCursor; c < colCursor + colSpan; c++) {
          activeVMergeByCol.delete(c);
        }
      }

      cells.push(cell);
      colCursor += colSpan;
    }

    if (cells.length > 0) {
      rows.push({ cells });
    }
  }

  if (rows.length === 0) return null;

  // If row 0 wasn't explicitly marked w:tblHeader, detect strong header rows (multi-row table with uniform fill or all-bold row 0)
  if (rows.length >= 2 && !rows[0].cells.some((c) => c.header)) {
    const firstRow = rows[0].cells;
    const allBold =
      firstRow.length >= 2 &&
      firstRow.every((c) => {
        const nonEmpty = c.content.filter((i) => i.type === 'text' && i.text.trim().length > 0);
        return nonEmpty.length > 0 && nonEmpty.every((i) => i.type === 'text' && i.marks?.includes('bold'));
      });
    const allShaded =
      firstRow.length >= 2 && firstRow.every((c) => Boolean(c.bgColor));
    if (allBold || allShaded) {
      firstRow.forEach((c) => {
        c.header = true;
      });
    }
  }

  // If 1x1 cell has explicit non-nil tcBorders, treat as outer box; if borders==='none', keep 'none'
  if (rows.length === 1 && rows[0].cells.length === 1 && borders === 'all') {
    const firstTc = getOrderedChildren(trNodes[0], 'w:tr').find((n) => getOrderedTag(n) === 'w:tc');
    const tcPr = firstTc ? findOrderedChild(getOrderedChildren(firstTc, 'w:tc'), 'w:tcPr') : undefined;
    const tcBorders = tcPr ? findOrderedChild(getOrderedChildren(tcPr, 'w:tcPr'), 'w:tcBorders') : undefined;
    if (tcBorders) {
      borders = 'outer';
    }
  }

  return {
    type: 'table',
    rows,
    ...(columnWidthsMm && columnWidthsMm.length > 0 ? { columnWidthsMm } : {}),
    borders,
  };
}

export async function parseDocxBuffer(buffer: ArrayBuffer, title: string): Promise<DocModel> {
  const model = baseModel(title);

  // 1. Direct high-fidelity OOXML parsing (works identically in Browser & Node.js!)
  try {
    const zip = await JSZip.loadAsync(buffer);
    const attrParser = new XMLParser({
      ignoreAttributes: false,
      attributeNamePrefix: '@_',
      trimValues: false,
      parseTagValue: false,
    });
    const orderedParser = new XMLParser({
      ignoreAttributes: false,
      attributeNamePrefix: '@_',
      preserveOrder: true,
      trimValues: false,
      parseTagValue: false,
    });

    const headingStyleMap = new Map<string, 1 | 2 | 3 | 4 | 5 | 6>();
    const stylesXmlStr = await zip.file('word/styles.xml')?.async('string');
    if (stylesXmlStr) {
      const sParsed = attrParser.parse(stylesXmlStr);
      const rPr = sParsed?.['w:styles']?.['w:docDefaults']?.['w:rPrDefault']?.['w:rPr'];
      const font = rPr?.['w:rFonts']?.['@_w:ascii'] || rPr?.['w:rFonts']?.['@_w:hAnsi'];
      if (typeof font === 'string' && font.trim()) {
        model.page.fontFamily = font.trim();
      }
      const sz = Number(rPr?.['w:sz']?.['@_w:val']);
      if (Number.isFinite(sz) && sz > 0) {
        model.page.defaultFontSizePt = sz / 2;
      }
      const rawStyles = sParsed?.['w:styles']?.['w:style'];
      const styleList = Array.isArray(rawStyles) ? rawStyles : rawStyles ? [rawStyles] : [];
      for (const st of styleList) {
        const sid = String(st?.['@_w:styleId'] || '').toLowerCase();
        const sname = String(st?.['w:name']?.['@_w:val'] || '').toLowerCase();
        const match = sname.match(/^heading\s*([1-6])$/) || sid.match(/^heading\s*([1-6])$/);
        if (sid && match) {
          headingStyleMap.set(sid, Number(match[1]) as 1 | 2 | 3 | 4 | 5 | 6);
        } else if (sid && (sname === 'title' || sid === 'title')) {
          headingStyleMap.set(sid, 1);
        }
      }
    }

    const hyperlinkMap = new Map<string, string>();
    const relsXmlStr = await zip.file('word/_rels/document.xml.rels')?.async('string');
    if (relsXmlStr) {
      const rParsed = attrParser.parse(relsXmlStr);
      const rawRels = rParsed?.Relationships?.Relationship;
      const relList = Array.isArray(rawRels) ? rawRels : rawRels ? [rawRels] : [];
      for (const r of relList) {
        const id = String(r?.['@_Id'] || '');
        const target = String(r?.['@_Target'] || '');
        const type = String(r?.['@_Type'] || '');
        if (id && target && type.includes('hyperlink')) {
          hyperlinkMap.set(id, target);
        }
      }
    }

    const docXmlStr = await zip.file('word/document.xml')?.async('string');
    if (docXmlStr) {
      // Extract page setup from sectPr
      const parsed = attrParser.parse(docXmlStr);
      const bodyObj = parsed?.['w:document']?.['w:body'];
      const sectPr = bodyObj?.['w:sectPr'];
      const pgSz = sectPr?.['w:pgSz'];
      if (pgSz) {
        const orient = String(pgSz['@_w:orient'] || '').toLowerCase();
        const wTw = Number(pgSz['@_w:w']);
        const hTw = Number(pgSz['@_w:h']);
        if (orient === 'landscape' || (Number.isFinite(wTw) && Number.isFinite(hTw) && wTw > hTw)) {
          model.page.orientation = 'landscape';
        }
      }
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

      // Walk ordered body elements
      const ordered = orderedParser.parse(docXmlStr) as OrderedXmlNode[];
      const docNode = ordered.find((n) => Object.prototype.hasOwnProperty.call(n, 'w:document'));
      const docChildren = docNode ? getOrderedChildren(docNode, 'w:document') : [];
      const bodyNode = findOrderedChild(docChildren, 'w:body');
      const bodyChildren = bodyNode ? getOrderedChildren(bodyNode, 'w:body') : [];

      let pendingListItems: { content: Inline[] }[] = [];
      const flushList = () => {
        if (pendingListItems.length > 0) {
          model.body.push({
            type: 'list',
            ordered: false,
            numbering: 'dash',
            items: pendingListItems,
          });
          pendingListItems = [];
        }
      };

      for (const child of bodyChildren) {
        const tag = getOrderedTag(child);
        if (tag === 'w:p') {
          const parsedP = parseOoxmlParagraphNode(child, hyperlinkMap, headingStyleMap);
          if (parsedP.hasPageBreak) {
            flushList();
            model.body.push({ type: 'pageBreak' });
          }
          const plainText = parsedP.inlines
            .map((i) => (i.type === 'text' ? i.text : i.type === 'break' ? '\n' : 'x'))
            .join('')
            .trim();
          if (!plainText) continue;

          if (parsedP.isListItem) {
            pendingListItems.push({ content: parsedP.inlines });
          } else {
            flushList();
            if (parsedP.headingLevel) {
              model.body.push({
                type: 'heading',
                level: parsedP.headingLevel,
                content: parsedP.inlines,
              });
            } else {
              model.body.push({
                type: 'paragraph',
                content: parsedP.inlines,
                style: {
                  align: parsedP.align || 'left',
                  firstLineIndentMm: 0,
                  lineSpacing: 1.25,
                },
              });
            }
          }
        } else if (tag === 'w:tbl') {
          flushList();
          const tblBlock = parseOoxmlTableNode(child, hyperlinkMap, headingStyleMap);
          if (tblBlock) {
            model.body.push(tblBlock);
          }
        }
      }
      flushList();

      if (model.body.length > 0) {
        return enrichVnFieldsFromBody(model);
      }
    }
  } catch {
    // Fall through to mammoth fallback below
  }

  // 2. Fallback: mammoth -> HTML -> DocModel
  const mammoth = await import('mammoth');
  const result = await mammoth.convertToHtml({ arrayBuffer: buffer });
  const htmlModel = parseHtml(result.value, title);
  model.body = htmlModel.body;
  model.meta = { ...model.meta, ...htmlModel.meta, title };
  return model;
}

function colLettersToIndex(ref: string): number {
  const letters = ref.replace(/[^A-Z]/gi, '').toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, col - 1);
}

function parseCellRef(ref: string): { row: number; col: number } {
  const match = ref.match(/^([A-Z]+)(\d+)$/i);
  if (!match) return { row: 0, col: 0 };
  return {
    col: colLettersToIndex(match[1]),
    row: Math.max(0, Number(match[2]) - 1),
  };
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function textToInlines(text: string, bold = false): Inline[] {
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const out: Inline[] = [];
  lines.forEach((line, idx) => {
    if (idx > 0) out.push({ type: 'break' });
    const trimmed = line.trim();
    if (trimmed.length > 0 || lines.length === 1) {
      out.push({ type: 'text', text: trimmed, marks: bold ? ['bold'] : undefined });
    }
  });
  return out.length > 0 ? out : [{ type: 'text', text: '' }];
}

function formatXlsxNumericValue(raw: string, formatCode?: string): string {
  const num = Number(raw);
  if (!Number.isFinite(num)) return raw;
  if (formatCode && formatCode.includes('%')) {
    return `${Math.round(num * 1000) / 10}%`;
  }
  if (formatCode && (formatCode.includes('#,##0') || formatCode.includes('#.##0'))) {
    return new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(num);
  }
  if (Number.isInteger(num)) {
    return Math.abs(num) >= 10000 ? new Intl.NumberFormat('vi-VN').format(num) : String(num);
  }
  return new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(num);
}

async function parseXlsxBuffer(
  buffer: ArrayBuffer,
  title: string,
  options?: XlsxParseOptions
): Promise<DocModel> {
  const model = baseModel(title);
  const layout = options?.layout ?? 'smart';
  const zip = await JSZip.loadAsync(buffer);
  const xmlParser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' });

  // 1. Read shared strings
  const sharedStrings: string[] = [];
  const ssXml = await zip.file('xl/sharedStrings.xml')?.async('string');
  if (ssXml) {
    const ssParsed = xmlParser.parse(ssXml);
    const sis = ssParsed?.sst?.si;
    const list = Array.isArray(sis) ? sis : sis ? [sis] : [];
    for (const si of list) {
      if (typeof si?.t === 'string') {
        sharedStrings.push(decodeXmlEntities(si.t));
      } else if (typeof si?.t === 'object' && si.t?.['#text'] !== undefined) {
        sharedStrings.push(decodeXmlEntities(String(si.t['#text'])));
      } else if (Array.isArray(si?.r)) {
        sharedStrings.push(
          decodeXmlEntities(
            si.r
              .map((run: Record<string, unknown>) =>
                typeof run?.t === 'string'
                  ? run.t
                  : typeof run?.t === 'object' && run.t !== null
                  ? String((run.t as Record<string, unknown>)['#text'] ?? '')
                  : ''
              )
              .join('')
          )
        );
      } else {
        sharedStrings.push('');
      }
    }
  }

  // 2. Read number formats from xl/styles.xml
  const numFmtById = new Map<number, string>([
    [3, '#,##0'],
    [4, '#,##0.00'],
    [9, '0%'],
    [10, '0.00%'],
    [37, '#,##0'],
    [38, '#,##0'],
    [39, '#,##0.00'],
    [40, '#,##0.00'],
  ]);
  const xfNumFmtIds: number[] = [];
  const stylesXml = await zip.file('xl/styles.xml')?.async('string');
  if (stylesXml) {
    const stParsed = xmlParser.parse(stylesXml);
    const customFmts = stParsed?.styleSheet?.numFmts?.numFmt;
    const fmtList = Array.isArray(customFmts) ? customFmts : customFmts ? [customFmts] : [];
    for (const f of fmtList) {
      const id = Number(f?.['@_numFmtId']);
      const code = String(f?.['@_formatCode'] || '');
      if (Number.isFinite(id) && code) numFmtById.set(id, code);
    }
    const xfs = stParsed?.styleSheet?.cellXfs?.xf;
    const xfList = Array.isArray(xfs) ? xfs : xfs ? [xfs] : [];
    for (const xf of xfList) {
      xfNumFmtIds.push(Number(xf?.['@_numFmtId'] ?? 0));
    }
  }

  // 3. Resolve sheets in workbook order
  const relTargetById = new Map<string, string>();
  const wbRelsXml = await zip.file('xl/_rels/workbook.xml.rels')?.async('string');
  if (wbRelsXml) {
    const relParsed = xmlParser.parse(wbRelsXml);
    const rels = relParsed?.Relationships?.Relationship;
    const relList = Array.isArray(rels) ? rels : rels ? [rels] : [];
    for (const r of relList) {
      const id = String(r?.['@_Id'] || '');
      const target = String(r?.['@_Target'] || '').replace(/^\/+/, '');
      if (id && target) {
        relTargetById.set(id, target.startsWith('xl/') ? target : `xl/${target}`);
      }
    }
  }

  const sheets: Array<{ name: string; path: string }> = [];
  const wbXml = await zip.file('xl/workbook.xml')?.async('string');
  if (wbXml) {
    const wbParsed = xmlParser.parse(wbXml);
    const rawSheets = wbParsed?.workbook?.sheets?.sheet;
    const sheetList = Array.isArray(rawSheets) ? rawSheets : rawSheets ? [rawSheets] : [];
    for (const s of sheetList) {
      const name = String(s?.['@_name'] || '');
      const state = String(s?.['@_state'] || '');
      const rid = String(s?.['@_r:id'] || '');
      const path = relTargetById.get(rid);
      const isHidden = state === 'hidden' || state === 'veryHidden';
      const explicitlyRequested = Boolean(options?.sheetNames?.includes(name));
      if (name && path && zip.file(path) && (!isHidden || explicitlyRequested)) {
        sheets.push({ name, path });
      }
    }
  }

  if (sheets.length === 0) {
    const fallbackFiles = Object.keys(zip.files)
      .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k))
      .sort();
    fallbackFiles.forEach((p, idx) => sheets.push({ name: `Sheet ${idx + 1}`, path: p }));
  }

  const activeSheets =
    options?.sheetNames && options.sheetNames.length > 0
      ? sheets.filter((s) => options.sheetNames!.includes(s.name))
      : sheets;

  let renderedSheetCount = 0;

  for (const sheet of activeSheets) {
    const sheetXml = await zip.file(sheet.path)?.async('string');
    if (!sheetXml) continue;
    const parsed = xmlParser.parse(sheetXml);

    // Parse merged cells
    const mergeSkip = new Set<string>();
    const mergeSpan = new Map<string, number>();
    const rawMerges = parsed?.worksheet?.mergeCells?.mergeCell;
    const mergeList = Array.isArray(rawMerges) ? rawMerges : rawMerges ? [rawMerges] : [];
    for (const m of mergeList) {
      const ref = String(m?.['@_ref'] || '');
      const [startRef, endRef] = ref.split(':');
      if (!startRef || !endRef) continue;
      const start = parseCellRef(startRef);
      const end = parseCellRef(endRef);
      const colSpan = end.col - start.col + 1;
      if (colSpan > 1) mergeSpan.set(`${start.row}:${start.col}`, colSpan);
      for (let rr = start.row; rr <= end.row; rr++) {
        for (let cc = start.col; cc <= end.col; cc++) {
          if (rr !== start.row || cc !== start.col) mergeSkip.add(`${rr}:${cc}`);
        }
      }
    }

    const rawRows = parsed?.worksheet?.sheetData?.row;
    const rowList = Array.isArray(rawRows) ? rawRows : rawRows ? [rawRows] : [];

    // Build sparse grid indexed by actual Excel row/col
    const gridRows: Array<{
      excelRow: number;
      cells: Array<{ text: string; isNumeric: boolean; colSpan?: number }>;
    }> = [];
    let maxCol = 0;

    for (let rIdx = 0; rIdx < rowList.length; rIdx++) {
      const r = rowList[rIdx];
      const excelRow = Number(r?.['@_r'] || rIdx + 1) - 1;
      const rawCells = r?.c;
      const cellList = Array.isArray(rawCells) ? rawCells : rawCells ? [rawCells] : [];
      const rowCells: Array<{ text: string; isNumeric: boolean; colSpan?: number }> = [];

      for (let cIdx = 0; cIdx < cellList.length; cIdx++) {
        const c = cellList[cIdx] as Record<string, unknown>;
        const ref = typeof c['@_r'] === 'string' ? c['@_r'] : '';
        const col = ref ? parseCellRef(ref).col : cIdx;
        if (mergeSkip.has(`${excelRow}:${col}`)) continue;

        const t = c['@_t'];
        const styleIdx = Number(c['@_s'] ?? -1);
        const fmtCode = styleIdx >= 0 ? numFmtById.get(xfNumFmtIds[styleIdx] ?? 0) : undefined;
        let val = '';
        let isNumeric = false;

        if (t === 's') {
          val = sharedStrings[Number(c.v)] ?? '';
        } else if (t === 'inlineStr') {
          const isObj = c.is as Record<string, unknown> | undefined;
          val = decodeXmlEntities(String(isObj?.t ?? ''));
        } else if (t === 'str') {
          val = decodeXmlEntities(String(c.v ?? ''));
        } else if (c.v !== undefined) {
          const rawVal = String(c.v);
          isNumeric = /^-?\d+(\.\d+)?$/.test(rawVal.trim());
          val = isNumeric ? formatXlsxNumericValue(rawVal, fmtCode) : decodeXmlEntities(rawVal);
        }

        val = val.trim();
        while (rowCells.length < col) {
          rowCells.push({ text: '', isNumeric: false });
        }
        const span = mergeSpan.get(`${excelRow}:${col}`);
        rowCells[col] = { text: val, isNumeric, colSpan: span };
        if (val) maxCol = Math.max(maxCol, col + (span || 1) - 1);
      }

      if (rowCells.some((cell) => cell.text.length > 0)) {
        gridRows.push({ excelRow, cells: rowCells });
      }
    }

    if (gridRows.length === 0) continue;

    if (renderedSheetCount > 0) {
      model.body.push({ type: 'pageBreak' });
    }
    renderedSheetCount++;

    const colCount = Math.max(1, maxCol + 1);
    const normalizeRow = (
      cells: Array<{ text: string; isNumeric: boolean; colSpan?: number }>,
      targetCols = colCount
    ) => {
      const padded = [...cells];
      while (padded.length < targetCols) padded.push({ text: '', isNumeric: false });
      return padded.slice(0, targetCols);
    };

    if (layout === 'table') {
      model.body.push({
        type: 'heading',
        level: 2,
        content: [{ type: 'text', text: sheet.name, marks: ['bold'] }],
      });
      const tableRows: TableRow[] = gridRows.map((gr, idx) => ({
        cells: normalizeRow(gr.cells).map((cell) => ({
          content: textToInlines(cell.text, idx === 0),
          header: idx === 0,
          align: cell.isNumeric ? ('right' as const) : ('left' as const),
          ...(cell.colSpan && cell.colSpan > 1 ? { colSpan: cell.colSpan } : {}),
        })),
      }));
      model.body.push({ type: 'table', borders: 'all', rows: tableRows });
      continue;
    }

    // Smart Document Layout: split intro header paragraphs, main quotation/data table, and trailing notes
    const headerRowGridIdx = gridRows.findIndex((gr) => {
      const nonEmpty = gr.cells.filter((c) => c.text.length > 0);
      const hasStt = nonEmpty.some((c) => /^stt$/i.test(c.text));
      const hasHeaderKw = nonEmpty.some((c) =>
        /hàng hóa|sản phẩm|diễn giải|nội dung|đvt|đơn giá|thành tiền|model|ký mã hiệu/i.test(c.text)
      );
      return (hasStt && nonEmpty.length >= 3) || (hasHeaderKw && nonEmpty.length >= 4);
    });

    const tableStartIdx = headerRowGridIdx >= 0 ? headerRowGridIdx : 0;

    // Determine contiguous table column count from the header row (ignoring scratchpad columns after a blank col)
    let smartColCount = colCount;
    if (headerRowGridIdx >= 0) {
      const hCells = gridRows[headerRowGridIdx].cells;
      let lastContiguous = -1;
      for (let c = 0; c < hCells.length; c++) {
        if (hCells[c]?.text.length > 0) {
          lastContiguous = c;
        } else if (lastContiguous >= 0 && c > lastContiguous) {
          break;
        }
      }
      if (lastContiguous >= 2) {
        smartColCount = lastContiguous + 1;
      }
    }

    // Intro paragraphs before main table
    for (let i = 0; i < tableStartIdx; i++) {
      const lineText = gridRows[i].cells
        .slice(0, smartColCount)
        .map((c) => c.text)
        .filter(Boolean)
        .join('  ');
      if (!lineText) continue;

      const isDocTitle =
        /^(phiếu báo giá|bảng báo giá|báo giá|bảng chào giá|biên bản|hợp đồng|kế hoạch)/i.test(
          lineText
        );
      const isCompanyHeader = i === 0 && lineText.length <= 100;
      if (isDocTitle) {
        model.body.push({
          type: 'heading',
          level: 1,
          content: [{ type: 'text', text: lineText.toUpperCase(), marks: ['bold'] }],
        });
      } else {
        model.body.push({
          type: 'paragraph',
          style: {
            align: 'left',
            firstLineIndentMm: 0,
            spaceAfterPt: 4,
          },
          content: textToInlines(lineText, isCompanyHeader),
        });
      }
    }

    // Detect footer / commercial-terms / signature boundary after main table
    let tableEndIdx = gridRows.length - 1;
    const footerTriggerIdx = gridRows.findIndex((gr, idx) => {
      if (idx <= tableStartIdx) return false;
      const rowSlice = gr.cells.slice(0, smartColCount);
      const joined = rowSlice.map((c) => c.text).filter(Boolean).join(' ');
      return /^(các điều kiện|điều kiện thương mại|điều khoản|ghi chú:|lưu ý:|đại diện bên|người lập|trân trọng cảm ơn)/i.test(
        joined
      );
    });
    if (footerTriggerIdx > tableStartIdx) {
      tableEndIdx = footerTriggerIdx - 1;
    } else {
      while (tableEndIdx > tableStartIdx) {
        const nonEmpty = gridRows[tableEndIdx].cells
          .slice(0, smartColCount)
          .filter((c) => c.text.length > 0);
        const joined = nonEmpty.map((c) => c.text).join(' ');
        const looksLikeNoteOrSig =
          nonEmpty.length === 0 ||
          (nonEmpty.length <= 2 &&
            !/^(tổng|cộng|thuế|vat)/i.test(joined) &&
            (/ghi chú|lưu ý|trân trọng|đại diện|giám đốc|người lập|bằng chữ|hiệu lực|điều kiện|thái nguyên|ngày \d+/i.test(
              joined
            ) ||
              (nonEmpty.length === 1 && !joined.startsWith('-'))));
        if (!looksLikeNoteOrSig) break;
        tableEndIdx--;
      }
    }

    // Build styled table rows, grouping continuation spec lines (only col 1 populated) into previous item row
    const tableSlice = gridRows.slice(tableStartIdx, tableEndIdx + 1);
    if (tableSlice.length > 0) {
      const headerLabels = normalizeRow(tableSlice[0].cells, smartColCount).map((c) =>
        c.text.toLowerCase()
      );
      const groupedRows: Array<Array<{ text: string; isNumeric: boolean; colSpan?: number }>> = [];

      for (let rOffset = 0; rOffset < tableSlice.length; rOffset++) {
        const norm = normalizeRow(tableSlice[rOffset].cells, smartColCount);
        const nonEmptyCols = norm
          .map((c, idx) => (c.text.length > 0 ? idx : -1))
          .filter((idx) => idx >= 0);

        if (nonEmptyCols.length === 0) continue;

        const firstNonEmptyText = norm[nonEmptyCols[0]]?.text || '';
        const hasMergeSpan = norm.some((c) => (c.colSpan || 1) > 1);
        const isSummaryOrTotal = /^(tổng|tổng cộng|cộng|thuế|vat)/i.test(firstNonEmptyText);

        // Continuation line: only description column (col 1) has text, no mergeSpan, not a total row
        const isContinuation =
          rOffset > 0 &&
          groupedRows.length > 1 &&
          nonEmptyCols.length === 1 &&
          nonEmptyCols[0] === 1 &&
          norm[0].text === '' &&
          !hasMergeSpan &&
          !isSummaryOrTotal;

        if (isContinuation) {
          const prevRow = groupedRows[groupedRows.length - 1];
          prevRow[1] = {
            ...prevRow[1],
            text: prevRow[1].text ? `${prevRow[1].text}\n${norm[1].text}` : norm[1].text,
          };
          continue;
        }

        groupedRows.push(norm);
      }

      const tableRows: TableRow[] = groupedRows.map((norm, rOffset) => {
        const isHeader = rOffset === 0;
        const isRomanSection =
          !isHeader &&
          /^[IVX]+$/i.test(norm[0]?.text || '') &&
          Boolean(norm[1]?.text) &&
          norm.slice(2).every((c) => !c.text);
        const isTotalRow = norm.some((x) => /^(tổng|tổng cộng|cộng|vat|thuế)/i.test(x.text));
        const cells: TableRow['cells'] = [];

        if (isRomanSection && smartColCount > 2) {
          cells.push({
            content: textToInlines(norm[0].text, true),
            header: false,
            align: 'center',
          });
          cells.push({
            content: textToInlines(norm[1].text, true),
            header: false,
            align: 'left',
            colSpan: smartColCount - 1,
          });
          return { cells };
        }

        // Full-row total/summary (e.g. A empty, B..F merged "TỔNG CỘNG (1)+(II)")
        if (isTotalRow && !norm[0]?.text && norm[1]?.text && (norm[1]?.colSpan || 1) >= smartColCount - 1) {
          cells.push({
            content: textToInlines(norm[1].text, true),
            header: false,
            align: 'center',
            colSpan: smartColCount,
          });
          return { cells };
        }

        for (let c = 0; c < norm.length; c++) {
          const cell = norm[c];
          const colLabel = headerLabels[c] || '';
          const isCenterCol = /^(stt|đvt|sl|số lượng)$/i.test(colLabel);
          const align: 'left' | 'center' | 'right' = isHeader
            ? 'center'
            : isCenterCol && cell.text.length <= 12
            ? 'center'
            : cell.isNumeric
            ? 'right'
            : 'left';

          const clampedSpan =
            cell.colSpan && cell.colSpan > 1
              ? Math.min(cell.colSpan, smartColCount - c)
              : undefined;

          cells.push({
            content: textToInlines(cell.text, isHeader || isTotalRow),
            header: isHeader,
            align,
            ...(clampedSpan && clampedSpan > 1 ? { colSpan: clampedSpan } : {}),
          });
          if (clampedSpan && clampedSpan > 1) {
            c += clampedSpan - 1;
          }
        }
        return { cells };
      });

      model.body.push({
        type: 'table',
        borders: 'all',
        rows: tableRows,
      });
    }

    // Trailing notes/signatures: split into borderless 2-column table if both left & right sides exist
    const footerRows = gridRows.slice(tableEndIdx + 1);
    if (footerRows.length > 0) {
      const splitCol = Math.max(2, Math.floor(smartColCount / 2));
      const leftLines: string[] = [];
      const rightLines: string[] = [];

      for (const fr of footerRows) {
        const rowCells = fr.cells.slice(0, smartColCount);
        const leftPart = rowCells
          .slice(0, splitCol)
          .map((c) => c.text)
          .filter(Boolean)
          .join(' ')
          .trim();
        const rightPart = rowCells
          .slice(splitCol)
          .map((c) => c.text)
          .filter(Boolean)
          .join(' ')
          .trim();
        if (leftPart) leftLines.push(leftPart);
        if (rightPart) rightLines.push(rightPart);
      }

      if (leftLines.length > 0 && rightLines.length > 0) {
        model.body.push({
          type: 'table',
          borders: 'none',
          rows: [
            {
              cells: [
                {
                  content: textToInlines(leftLines.join('\n')),
                  align: 'left',
                },
                {
                  content: textToInlines(rightLines.join('\n')),
                  align: 'center',
                },
              ],
            },
          ],
        });
      } else {
        for (const lineText of [...leftLines, ...rightLines]) {
          model.body.push({
            type: 'paragraph',
            style: { align: 'left', firstLineIndentMm: 0, spaceAfterPt: 4 },
            content: textToInlines(lineText),
          });
        }
      }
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

function markdownInlineToInlines(raw: string): Inline[] {
  const out: Inline[] = [];
  const regex = /(\*\*([^*]+)\*\*|__([^_]+)__|\*([^*]+)\*|_([^_]+)_|`([^`]+)`|\[([^\]]+)\]\(([^)]+)\))/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(raw)) !== null) {
    if (match.index > lastIdx) {
      out.push({ type: 'text', text: raw.slice(lastIdx, match.index) });
    }
    if (match[2] || match[3]) {
      out.push({ type: 'text', text: match[2] || match[3], marks: ['bold'] });
    } else if (match[4] || match[5]) {
      out.push({ type: 'text', text: match[4] || match[5], marks: ['italic'] });
    } else if (match[6]) {
      out.push({ type: 'text', text: match[6] });
    } else if (match[7] && match[8]) {
      out.push({ type: 'link', href: match[8], content: [{ type: 'text', text: match[7] }] });
    }
    lastIdx = regex.lastIndex;
  }
  if (lastIdx < raw.length) {
    out.push({ type: 'text', text: raw.slice(lastIdx) });
  }
  return out.length > 0 ? out : [{ type: 'text', text: raw }];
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
        content: markdownInlineToInlines(token.text),
        style: { align: 'justify', firstLineIndentMm: 0, lineSpacing: 1.3 },
      });
    } else if (token.type === 'list') {
      model.body.push({
        type: 'list',
        ordered: Boolean(token.ordered),
        numbering: token.ordered ? 'decimal' : 'dash',
        items: token.items.map((it: { text: string }) => ({
          content: markdownInlineToInlines(it.text),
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
          content: markdownInlineToInlines(cell.text),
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
        style: { align: 'left', firstLineIndentMm: 0, lineSpacing: 1.2 },
        content: textToInlines(token.text, false),
      });
    }
  }
  return enrichVnFieldsFromBody(model);
}

function domNodeToInlines(node: Node, inheritedMarks: Mark[] = []): Inline[] {
  const out: Inline[] = [];
  if (node.nodeType === 3) {
    // Normalize HTML source newlines & indentation to single spaces (standard HTML whitespace collapsing)
    const text = (node.textContent || '').replace(/[\r\n\t]+/g, ' ').replace(/ {2,}/g, ' ');
    if (text && (text.trim().length > 0 || text === ' ')) {
      out.push(
        inheritedMarks.length > 0
          ? { type: 'text', text, marks: [...inheritedMarks] }
          : { type: 'text', text }
      );
    }
    return out;
  }
  if (node.nodeType !== 1) return out;

  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  if (tag === 'br') {
    return [{ type: 'break' }];
  }

  const nextMarks = [...inheritedMarks];
  if ((tag === 'strong' || tag === 'b') && !nextMarks.includes('bold')) nextMarks.push('bold');
  if ((tag === 'em' || tag === 'i') && !nextMarks.includes('italic')) nextMarks.push('italic');
  if (tag === 'u' && !nextMarks.includes('underline')) nextMarks.push('underline');
  if ((tag === 's' || tag === 'del' || tag === 'strike') && !nextMarks.includes('strike')) {
    nextMarks.push('strike');
  }

  if (tag === 'a') {
    const href = el.getAttribute('href') || '';
    const inner: Inline[] = [];
    Array.from(el.childNodes).forEach((ch) => inner.push(...domNodeToInlines(ch, nextMarks)));
    const compacted = compactInlines(inner);
    if (href && compacted.length > 0) {
      return [{ type: 'link', href, content: compacted }];
    }
    return compacted;
  }

  const isBlockInsideCell = tag === 'p' || tag === 'div' || tag === 'li';
  const childInlines: Inline[] = [];
  Array.from(el.childNodes).forEach((ch) => childInlines.push(...domNodeToInlines(ch, nextMarks)));

  if (isBlockInsideCell && childInlines.length > 0) {
    return [...childInlines, { type: 'break' }];
  }
  return childInlines;
}

function cleanCellInlines(inlines: Inline[]): Inline[] {
  const compacted = compactInlines(inlines);
  // Trim leading/trailing break nodes and whitespace around breaks
  const cleaned: Inline[] = [];
  for (let i = 0; i < compacted.length; i++) {
    const cur = compacted[i];
    if (cur.type === 'text') {
      const prevIsEdge = cleaned.length === 0 || cleaned[cleaned.length - 1].type === 'break';
      const nextIsEdge = i === compacted.length - 1 || compacted[i + 1].type === 'break';
      let txt = cur.text;
      if (prevIsEdge) txt = txt.replace(/^ +/, '');
      if (nextIsEdge) txt = txt.replace(/ +$/, '');
      if (txt.length > 0) {
        cleaned.push(cur.marks ? { type: 'text', text: txt, marks: cur.marks } : { type: 'text', text: txt });
      }
    } else if (cur.type === 'break') {
      if (cleaned.length > 0 && cleaned[cleaned.length - 1].type !== 'break') {
        cleaned.push(cur);
      }
    } else {
      cleaned.push(cur);
    }
  }
  while (cleaned.length > 0 && cleaned[cleaned.length - 1].type === 'break') {
    cleaned.pop();
  }
  return cleaned.length > 0 ? cleaned : [{ type: 'text', text: '' }];
}

function parseCssAlignFromElement(el: Element): Align | undefined {
  const style = (el.getAttribute('style') || '').toLowerCase();
  const attrAlign = (el.getAttribute('align') || '').toLowerCase();
  const m = style.match(/text-align\s*:\s*(left|center|right|justify)/);
  const raw = m?.[1] || attrAlign;
  if (raw === 'left' || raw === 'center' || raw === 'right' || raw === 'justify') return raw;
  return undefined;
}

function parseCssBgHexFromElement(el: Element): string | undefined {
  const style = el.getAttribute('style') || '';
  const bgAttr = el.getAttribute('bgcolor') || '';
  const hexMatch =
    style.match(/background(?:-color)?\s*:\s*(#[0-9a-f]{3,6})\b/i)?.[1] ||
    (bgAttr.match(/^#?[0-9a-f]{6}$/i)?.[0] ? `#${bgAttr.replace(/^#/, '')}` : undefined);
  if (!hexMatch) return undefined;
  const clean = hexMatch.replace('#', '').toUpperCase();
  if (clean.length === 3) {
    return `#${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`;
  }
  if (clean.length === 6 && clean !== 'FFFFFF') {
    return `#${clean}`;
  }
  return undefined;
}

function parseCssTextIndentMm(el: Element): number | undefined {
  const style = (el.getAttribute('style') || '').toLowerCase();
  const m = style.match(/text-indent\s*:\s*([\d.]+)\s*(mm|cm|pt|px|em)/);
  if (!m) return undefined;
  const val = Number(m[1]);
  if (!Number.isFinite(val) || val <= 0) return undefined;
  switch (m[2]) {
    case 'mm':
      return Math.min(25, Math.round(val));
    case 'cm':
      return Math.min(25, Math.round(val * 10));
    case 'pt':
      return Math.min(25, Math.round((val * 25.4) / 72));
    case 'px':
      return Math.min(25, Math.round((val * 25.4) / 96));
    case 'em':
      return Math.min(25, Math.round(val * 4.2));
    default:
      return undefined;
  }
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
      const inlines = cleanCellInlines(domNodeToInlines(el, ['bold']));
      const text = inlines.map((i) => (i.type === 'text' ? i.text : '')).join('').trim();
      if (!text) return null;
      const align = parseCssAlignFromElement(el);
      return {
        type: 'heading',
        level: lvl,
        content: inlines,
        ...(align ? { style: { align } } : {}),
      };
    }
    if (tag === 'p' || tag === 'blockquote' || tag === 'pre') {
      const inlines = cleanCellInlines(domNodeToInlines(el));
      const text = inlines.map((i) => (i.type === 'text' ? i.text : '')).join('').trim();
      if (!text) return null;
      const align = parseCssAlignFromElement(el);
      const firstLineIndentMm = parseCssTextIndentMm(el) ?? 0;
      return {
        type: 'paragraph',
        content: inlines,
        style: { align: align || 'left', firstLineIndentMm, lineSpacing: 1.3 },
      };
    }
    if (tag === 'ul' || tag === 'ol') {
      const lis = Array.from(el.querySelectorAll(':scope > li'))
        .map((li) => cleanCellInlines(domNodeToInlines(li)))
        .filter((inlines) => inlines.some((i) => i.type === 'text' && i.text.trim().length > 0));
      if (lis.length === 0) return null;
      return {
        type: 'list',
        ordered: tag === 'ol',
        numbering: tag === 'ol' ? 'decimal' : 'dash',
        items: lis.map((content) => ({ content })),
      };
    }
    if (tag === 'table') {
      const rows: TableRow[] = [];
      const tableStyle = (el.getAttribute('style') || '').toLowerCase();
      const borderAttr = (el.getAttribute('border') || '').trim();
      const isBorderless =
        borderAttr === '0' ||
        /border\s*:\s*(none|0\b)/.test(tableStyle) ||
        /border-style\s*:\s*none/.test(tableStyle);

      el.querySelectorAll('tr').forEach((tr) => {
        const cells: TableCell[] = Array.from(tr.querySelectorAll(':scope > th, :scope > td')).map((cell) => {
          const isTh = cell.tagName.toLowerCase() === 'th';
          const colSpanAttr = Number(cell.getAttribute('colspan') || 1);
          const rowSpanAttr = Number(cell.getAttribute('rowspan') || 1);
          const firstChildEl = cell.firstElementChild;
          const align =
            parseCssAlignFromElement(cell) ||
            (firstChildEl ? parseCssAlignFromElement(firstChildEl) : undefined);
          const bgColor = parseCssBgHexFromElement(cell);
          const inlines = cleanCellInlines(domNodeToInlines(cell, isTh ? ['bold'] : []));
          return {
            content: inlines,
            ...(isTh ? { header: true } : {}),
            ...(align ? { align } : {}),
            ...(bgColor ? { bgColor } : {}),
            ...(Number.isFinite(colSpanAttr) && colSpanAttr > 1 ? { colSpan: colSpanAttr } : {}),
            ...(Number.isFinite(rowSpanAttr) && rowSpanAttr > 1 ? { rowSpan: rowSpanAttr } : {}),
          };
        });
        if (cells.length > 0) rows.push({ cells });
      });
      if (rows.length === 0) return null;
      return { type: 'table', borders: isBorderless ? 'none' : 'all', rows };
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

function parseCsvRowsRfc4180(rawCsv: string): string[][] {
  const clean = rawCsv.replace(/^\uFEFF/, '');
  const firstLine = clean.split(/\r?\n/, 1)[0] || '';
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const semiCount = (firstLine.match(/;/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const delimiter =
    tabCount >= semiCount && tabCount >= commaCount && tabCount > 0
      ? '\t'
      : semiCount > commaCount
      ? ';'
      : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      if (clean[i + 1] !== '\n') {
        row.push(field.trim());
        if (row.some((v) => v !== '')) rows.push(row);
        row = [];
        field = '';
      }
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((v) => v !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((v) => v !== '')) rows.push(row);
  }
  return rows;
}

function parseCsv(csv: string, title?: string): DocModel {
  const model = baseModel(title);
  const parsedRows = parseCsvRowsRfc4180(csv);
  if (parsedRows.length === 0) return model;

  const maxCols = parsedRows.reduce((m, r) => Math.max(m, r.length), 1);
  const rows: TableRow[] = parsedRows.map((rawRow, idx) => ({
    cells: Array.from({ length: maxCols }, (_, cIdx) => ({
      content: textToInlines(rawRow[cIdx] ?? '', idx === 0),
      header: idx === 0,
    })),
  }));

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
  // Preserve raw XML lines faithfully instead of silently rewriting XML as JSON
  model.body.push({
    type: 'paragraph',
    style: { align: 'left', firstLineIndentMm: 0, lineSpacing: 1.2 },
    content: textToInlines(raw.trim(), false),
  });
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
  // Never fabricate synthetic `meta.vn` headers (e.g. hardcoded "Hà Nội", today's date,
  // or filename as agency name) when parsing an existing document whose header is already
  // part of `model.body`. `meta.vn` should only come from explicit VN JSON templates or
  // manual Document Editor fields.
  return model;
}
