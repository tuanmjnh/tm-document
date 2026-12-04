import JSZip from 'jszip';
import { XMLParser } from 'fast-xml-parser';

/**
 * Standard Office Excel indexed color table (0..63) for legacy indexed fill/font/border colors.
 */
const EXCEL_INDEXED_COLORS: Record<number, string> = {
  0: '#000000', 1: '#FFFFFF', 2: '#FF0000', 3: '#00FF00', 4: '#0000FF', 5: '#FFFF00',
  6: '#FF00FF', 7: '#00FFFF', 8: '#000000', 9: '#FFFFFF', 10: '#FF0000', 11: '#00FF00',
  12: '#0000FF', 13: '#FFFF00', 14: '#FF00FF', 15: '#00FFFF', 16: '#800000', 17: '#008000',
  18: '#000080', 19: '#808000', 20: '#800080', 21: '#008080', 22: '#C0C0C0', 23: '#808080',
  24: '#9999FF', 25: '#993366', 26: '#FFFFCC', 27: '#CCFFFF', 28: '#660066', 29: '#FF8080',
  30: '#0066CC', 31: '#CCCCFF', 32: '#000080', 33: '#FF00FF', 34: '#FFFF00', 35: '#00FFFF',
  36: '#800080', 37: '#800000', 38: '#008080', 39: '#0000FF', 40: '#00CCFF', 41: '#CCFFFF',
  42: '#CCFFCC', 43: '#FFFF99', 44: '#99CCFF', 45: '#FF99CC', 46: '#CC99FF', 47: '#FFCC99',
  48: '#3366FF', 49: '#33CCCC', 50: '#99CC00', 51: '#FFCC00', 52: '#FF9900', 53: '#FF6600',
  54: '#666699', 55: '#969696', 56: '#003366', 57: '#339966', 58: '#003300', 59: '#333300',
  60: '#993300', 61: '#993366', 62: '#333399', 63: '#333333',
};

// Default Office 2013+ theme palette (lt1, dk1, lt2, dk2, accent1..6)
const DEFAULT_THEME_COLORS = [
  '#FFFFFF', '#000000', '#E7E6E6', '#44546A',
  '#4472C4', '#ED7D31', '#A5A5A5', '#FFC000',
  '#5B9BD5', '#70AD47', '#0563C1', '#954F72',
];

interface XlsxFontDef {
  name?: string;
  sizePt?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  color?: string;
}

interface XlsxBorderEdge {
  style: string;
  color: string;
}

interface XlsxBorderDef {
  left?: XlsxBorderEdge;
  right?: XlsxBorderEdge;
  top?: XlsxBorderEdge;
  bottom?: XlsxBorderEdge;
}

interface XlsxXfDef {
  fontId: number;
  fillId: number;
  borderId: number;
  numFmtId: number;
  horizontal?: string;
  vertical?: string;
  wrapText?: boolean;
  indent?: number;
}

export interface RenderedXlsxSheetPrint {
  name: string;
  orientation: 'portrait' | 'landscape';
  marginsMm: { top: number; right: number; bottom: number; left: number };
  fitScale: number;
  html: string;
  rawRows: string[][];
}

export interface RenderedXlsxPrintBundle {
  title: string;
  sheets: RenderedXlsxSheetPrint[];
  fullHtml: string;
}

function asArray<T>(val: T | T[] | undefined | null): T[] {
  if (val === undefined || val === null) return [];
  return Array.isArray(val) ? val : [val];
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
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

function colLettersToIndex(ref: string): number {
  const letters = ref.replace(/[^A-Z]/gi, '').toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, col - 1);
}

function parseCellRef(ref: string): { row: number; col: number } {
  const match = ref.match(/^\$?([A-Z]+)\$?(\d+)$/i);
  if (!match) return { row: 0, col: 0 };
  return {
    col: colLettersToIndex(match[1]),
    row: Math.max(0, Number(match[2]) - 1),
  };
}

function applyTintToHex(hex: string, tint: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);

  const adjust = (ch: number) => {
    if (tint < 0) return Math.round(ch * (1 + tint));
    return Math.round(ch + (255 - ch) * tint);
  };
  const toHex = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
  return `#${toHex(adjust(r))}${toHex(adjust(g))}${toHex(adjust(b))}`;
}

function resolveExcelColor(
  colorNode: Record<string, unknown> | undefined,
  themeColors: string[]
): string | undefined {
  if (!colorNode) return undefined;
  const rgb = typeof colorNode['@_rgb'] === 'string' ? colorNode['@_rgb'].trim() : '';
  if (rgb) {
    const hex6 = rgb.length === 8 ? rgb.slice(2) : rgb.length === 6 ? rgb : '';
    if (/^[0-9a-fA-F]{6}$/.test(hex6)) {
      return `#${hex6.toUpperCase()}`;
    }
  }
  if (colorNode['@_theme'] !== undefined) {
    const themeIdx = Number(colorNode['@_theme']);
    // Excel swaps 0/1 (lt1/dk1) and 2/3 (lt2/dk2) relative to theme XML order
    const base = themeColors[themeIdx] || DEFAULT_THEME_COLORS[themeIdx];
    if (base) {
      const tint = Number(colorNode['@_tint']);
      return Number.isFinite(tint) && tint !== 0 ? applyTintToHex(base, tint) : base;
    }
  }
  if (colorNode['@_indexed'] !== undefined) {
    const idx = Number(colorNode['@_indexed']);
    if (idx === 64) return undefined; // system foreground (default black / auto)
    if (idx === 65) return '#FFFFFF';
    return EXCEL_INDEXED_COLORS[idx];
  }
  return undefined;
}

function mapBorderCss(edge?: XlsxBorderEdge): string | undefined {
  if (!edge || !edge.style || edge.style === 'none') return undefined;
  const color = edge.color || '#000000';
  switch (edge.style) {
    case 'thin':
      return `0.75px solid ${color}`;
    case 'hair':
      return `0.5px solid ${color}`;
    case 'medium':
      return `1.5px solid ${color}`;
    case 'thick':
      return `2.25px solid ${color}`;
    case 'double':
      return `3px double ${color}`;
    case 'dashed':
    case 'mediumDashed':
      return `1px dashed ${color}`;
    case 'dotted':
      return `1px dotted ${color}`;
    default:
      return `0.75px solid ${color}`;
  }
}

function excelSerialToDateString(serial: number, formatCode: string): string {
  // Excel epoch: Dec 30, 1899 (accounts for 1900 leap-year bug)
  const utcMs = Date.UTC(1899, 11, 30) + Math.round(serial * 86_400_000);
  const d = new Date(utcMs);
  if (Number.isNaN(d.getTime())) return String(serial);
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = String(d.getUTCFullYear());
  const lc = formatCode.toLowerCase();
  if (lc.includes('yyyy-mm-dd')) return `${yyyy}-${mm}-${dd}`;
  if (lc.includes('mm/dd/yyyy') || lc.includes('m/d/yyyy')) return `${mm}/${dd}/${yyyy}`;
  return `${dd}/${mm}/${yyyy}`;
}

function isDateFormat(numFmtId: number, formatCode?: string): boolean {
  if ((numFmtId >= 14 && numFmtId <= 22) || (numFmtId >= 45 && numFmtId <= 47)) return true;
  if (!formatCode) return false;
  // Strip quoted literals and color brackets
  const cleaned = formatCode.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '').toLowerCase();
  return /(^|[^a-z])(yy|dd|mm)([^a-z]|$)/.test(cleaned) && !cleaned.includes('#') && !cleaned.includes('0.0');
}

function formatExcelValue(raw: string, numFmtId: number, formatCode?: string): string {
  const num = Number(raw);
  if (!Number.isFinite(num)) return raw;

  if (isDateFormat(numFmtId, formatCode) && num > 1 && num < 100_000) {
    return excelSerialToDateString(num, formatCode || 'dd/mm/yyyy');
  }

  const code = formatCode || '';
  if (numFmtId === 9 || numFmtId === 10 || code.includes('%')) {
    const decimals = code.includes('0.00') || numFmtId === 10 ? 2 : code.includes('0.0') ? 1 : 0;
    return `${(num * 100).toFixed(decimals)}%`;
  }

  // Detect explicit decimal places in formatCode like #,##0.00
  const decMatch = code.split(';')[0]?.match(/\.([0#]+)/);
  const hasGrouping =
    numFmtId === 3 ||
    numFmtId === 4 ||
    (numFmtId >= 37 && numFmtId <= 44) ||
    code.includes('#,##0') ||
    code.includes('#.##0');

  if (hasGrouping) {
    const frac = decMatch ? Math.min(4, decMatch[1].length) : numFmtId === 4 || numFmtId === 39 || numFmtId === 40 ? 2 : 0;
    return new Intl.NumberFormat('vi-VN', {
      minimumFractionDigits: frac,
      maximumFractionDigits: frac,
    }).format(num);
  }

  if (decMatch) {
    return num.toFixed(Math.min(4, decMatch[1].length));
  }

  if (Number.isInteger(num)) {
    return String(num);
  }
  return String(Math.round(num * 10000) / 10000);
}

async function parseThemeColors(zip: JSZip, xmlParser: XMLParser): Promise<string[]> {
  const theme = [...DEFAULT_THEME_COLORS];
  const themeXml = await zip.file('xl/theme/theme1.xml')?.async('string');
  if (!themeXml) return theme;
  try {
    const parsed = xmlParser.parse(themeXml);
    const clrScheme = parsed?.['a:theme']?.['a:themeElements']?.['a:clrScheme'];
    if (!clrScheme) return theme;
    const keys = [
      'a:lt1', 'a:dk1', 'a:lt2', 'a:dk2',
      'a:accent1', 'a:accent2', 'a:accent3', 'a:accent4',
      'a:accent5', 'a:accent6', 'a:hlink', 'a:folHlink',
    ];
    keys.forEach((k, idx) => {
      const node = clrScheme[k];
      const val =
        node?.['a:srgbClr']?.['@_val'] ||
        node?.['a:sysClr']?.['@_lastClr'];
      if (typeof val === 'string' && /^[0-9a-fA-F]{6}$/.test(val)) {
        theme[idx] = `#${val.toUpperCase()}`;
      }
    });
  } catch {
    // keep default theme
  }
  return theme;
}

/**
 * Renders an `.xlsx` workbook buffer directly into faithful print-ready HTML preserving
 * Excel fonts, colors, fills, borders, merged cells (colSpan + rowSpan), column widths,
 * row heights, page setup orientation/margins, and gridlines — matching Excel Print-to-PDF.
 */
export async function renderXlsxToPrintHtml(
  buffer: ArrayBuffer,
  title = 'Spreadsheet'
): Promise<RenderedXlsxPrintBundle> {
  const zip = await JSZip.loadAsync(buffer);
  const xmlParser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    trimValues: false,
  });

  const themeColors = await parseThemeColors(zip, xmlParser);

  // 1. Parse Shared Strings (preserving rich text runs!)
  const sharedStringsHtml: string[] = [];
  const sharedStringsPlain: string[] = [];
  const ssXml = await zip.file('xl/sharedStrings.xml')?.async('string');
  if (ssXml) {
    const ssParsed = xmlParser.parse(ssXml);
    for (const si of asArray(ssParsed?.sst?.si)) {
      if (typeof si?.t === 'string') {
        const plain = decodeXmlEntities(si.t);
        sharedStringsPlain.push(plain);
        sharedStringsHtml.push(escapeHtml(plain).replace(/\r?\n/g, '<br/>'));
      } else if (typeof si?.t === 'object' && si.t !== null) {
        const plain = decodeXmlEntities(String(si.t['#text'] ?? ''));
        sharedStringsPlain.push(plain);
        sharedStringsHtml.push(escapeHtml(plain).replace(/\r?\n/g, '<br/>'));
      } else if (si?.r) {
        const runs = asArray(si.r);
        let plainAcc = '';
        let htmlAcc = '';
        for (const run of runs) {
          const rawT =
            typeof run?.t === 'string'
              ? run.t
              : typeof run?.t === 'object' && run.t !== null
              ? String((run.t as Record<string, unknown>)['#text'] ?? '')
              : '';
          const txt = decodeXmlEntities(rawT);
          plainAcc += txt;
          const rPr = run?.rPr as Record<string, unknown> | undefined;
          const styles: string[] = [];
          if (rPr?.b !== undefined && rPr.b !== false) styles.push('font-weight:700');
          if (rPr?.i !== undefined && rPr.i !== false) styles.push('font-style:italic');
          if (rPr?.u !== undefined && rPr.u !== false) styles.push('text-decoration:underline');
          const szVal = Number((rPr?.sz as Record<string, unknown> | undefined)?.['@_val']);
          if (Number.isFinite(szVal) && szVal > 0) styles.push(`font-size:${szVal}pt`);
          const clr = resolveExcelColor(rPr?.color as Record<string, unknown> | undefined, themeColors);
          if (clr) styles.push(`color:${clr}`);
          const escaped = escapeHtml(txt).replace(/\r?\n/g, '<br/>');
          htmlAcc += styles.length > 0 ? `<span style="${styles.join(';')}">${escaped}</span>` : escaped;
        }
        sharedStringsPlain.push(plainAcc);
        sharedStringsHtml.push(htmlAcc);
      } else {
        sharedStringsPlain.push('');
        sharedStringsHtml.push('');
      }
    }
  }

  // 2. Parse Styles (fonts, fills, borders, numFmts, cellXfs)
  const numFmtById = new Map<number, string>([
    [1, '0'], [2, '0.00'], [3, '#,##0'], [4, '#,##0.00'],
    [9, '0%'], [10, '0.00%'], [14, 'dd/mm/yyyy'], [15, 'd-mmm-yy'],
    [22, 'dd/mm/yyyy h:mm'], [37, '#,##0'], [38, '#,##0'],
    [39, '#,##0.00'], [40, '#,##0.00'],
  ]);
  const fonts: XlsxFontDef[] = [];
  const fills: Array<string | undefined> = [];
  const borders: XlsxBorderDef[] = [];
  const xfs: XlsxXfDef[] = [];

  const stylesXml = await zip.file('xl/styles.xml')?.async('string');
  if (stylesXml) {
    const st = xmlParser.parse(stylesXml)?.styleSheet;
    for (const nf of asArray(st?.numFmts?.numFmt)) {
      const id = Number(nf?.['@_numFmtId']);
      const code = String(nf?.['@_formatCode'] || '');
      if (Number.isFinite(id) && code) numFmtById.set(id, code);
    }

    for (const f of asArray(st?.fonts?.font)) {
      const sz = Number(f?.sz?.['@_val']);
      const name = typeof f?.name?.['@_val'] === 'string' ? f.name['@_val'] : undefined;
      const color = resolveExcelColor(f?.color, themeColors);
      fonts.push({
        name,
        sizePt: Number.isFinite(sz) && sz > 0 ? sz : undefined,
        bold: f?.b !== undefined && f?.b?.['@_val'] !== '0' && f?.b?.['@_val'] !== false,
        italic: f?.i !== undefined && f?.i?.['@_val'] !== '0' && f?.i?.['@_val'] !== false,
        underline: f?.u !== undefined && f?.u?.['@_val'] !== 'none',
        strike: f?.strike !== undefined && f?.strike?.['@_val'] !== '0',
        color,
      });
    }

    for (const fl of asArray(st?.fills?.fill)) {
      const pf = fl?.patternFill;
      const pType = String(pf?.['@_patternType'] || '');
      if (pType === 'solid') {
        const bg =
          resolveExcelColor(pf?.fgColor, themeColors) ||
          resolveExcelColor(pf?.bgColor, themeColors);
        fills.push(bg);
      } else {
        fills.push(undefined);
      }
    }

    for (const bd of asArray(st?.borders?.border)) {
      const parseEdge = (edgeNode: Record<string, unknown> | undefined): XlsxBorderEdge | undefined => {
        const style = typeof edgeNode?.['@_style'] === 'string' ? edgeNode['@_style'] : '';
        if (!style || style === 'none') return undefined;
        const color =
          resolveExcelColor(edgeNode?.color as Record<string, unknown> | undefined, themeColors) ||
          '#000000';
        return { style, color };
      };
      borders.push({
        left: parseEdge(bd?.left),
        right: parseEdge(bd?.right),
        top: parseEdge(bd?.top),
        bottom: parseEdge(bd?.bottom),
      });
    }

    for (const xf of asArray(st?.cellXfs?.xf)) {
      const align = xf?.alignment;
      xfs.push({
        fontId: Number(xf?.['@_fontId'] ?? 0),
        fillId: Number(xf?.['@_fillId'] ?? 0),
        borderId: Number(xf?.['@_borderId'] ?? 0),
        numFmtId: Number(xf?.['@_numFmtId'] ?? 0),
        horizontal: typeof align?.['@_horizontal'] === 'string' ? align['@_horizontal'] : undefined,
        vertical: typeof align?.['@_vertical'] === 'string' ? align['@_vertical'] : undefined,
        wrapText: align?.['@_wrapText'] === '1' || align?.['@_wrapText'] === true,
        indent: Number(align?.['@_indent'] ?? 0) || 0,
      });
    }
  }

  // 3. Resolve sheets & print areas from workbook.xml
  const relTargetById = new Map<string, string>();
  const wbRelsXml = await zip.file('xl/_rels/workbook.xml.rels')?.async('string');
  if (wbRelsXml) {
    const relParsed = xmlParser.parse(wbRelsXml);
    for (const r of asArray(relParsed?.Relationships?.Relationship)) {
      const id = String(r?.['@_Id'] || '');
      const target = String(r?.['@_Target'] || '').replace(/^\/+/, '');
      if (id && target) {
        relTargetById.set(id, target.startsWith('xl/') ? target : `xl/${target}`);
      }
    }
  }

  const printAreaBySheetIdx = new Map<number, { r1: number; c1: number; r2: number; c2: number }>();
  const sheetsMeta: Array<{ name: string; path: string; index: number }> = [];
  const wbXml = await zip.file('xl/workbook.xml')?.async('string');
  if (wbXml) {
    const wbParsed = xmlParser.parse(wbXml);
    const rawSheets = asArray(wbParsed?.workbook?.sheets?.sheet);
    rawSheets.forEach((s, idx) => {
      const name = String(s?.['@_name'] || '');
      const state = String(s?.['@_state'] || '');
      const rid = String(s?.['@_r:id'] || '');
      const path = relTargetById.get(rid);
      if (name && path && zip.file(path) && state !== 'hidden' && state !== 'veryHidden') {
        sheetsMeta.push({ name, path, index: idx });
      }
    });

    for (const dn of asArray(wbParsed?.workbook?.definedNames?.definedName)) {
      if (dn?.['@_name'] === '_xlnm.Print_Area' && dn?.['@_localSheetId'] !== undefined) {
        const localIdx = Number(dn['@_localSheetId']);
        const expr = String(dn['#text'] || '').split(',')[0] || '';
        const rangePart = expr.includes('!') ? expr.split('!').pop() || '' : expr;
        const [a, b] = rangePart.split(':');
        if (a && b) {
          const p1 = parseCellRef(a);
          const p2 = parseCellRef(b);
          printAreaBySheetIdx.set(localIdx, {
            r1: Math.min(p1.row, p2.row),
            c1: Math.min(p1.col, p2.col),
            r2: Math.max(p1.row, p2.row),
            c2: Math.max(p1.col, p2.col),
          });
        }
      }
    }
  }

  if (sheetsMeta.length === 0) {
    Object.keys(zip.files)
      .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k))
      .sort()
      .forEach((p, idx) => sheetsMeta.push({ name: `Sheet ${idx + 1}`, path: p, index: idx }));
  }

  const defaultFont = fonts[0] || { name: 'Calibri', sizePt: 11 };
  const renderedSheets: RenderedXlsxSheetPrint[] = [];

  for (const sMeta of sheetsMeta) {
    const sheetXml = await zip.file(sMeta.path)?.async('string');
    if (!sheetXml) continue;
    const ws = xmlParser.parse(sheetXml)?.worksheet;
    if (!ws) continue;

    // Page setup & margins
    const pageSetup = ws.pageSetup || {};
    const rawOrient = String(pageSetup['@_orientation'] || '').toLowerCase();
    const pageMargins = ws.pageMargins || {};
    const inchToMm = (val: unknown, fallbackMm: number) => {
      const n = Number(val);
      return Number.isFinite(n) && n >= 0 ? Math.round(n * 25.4 * 10) / 10 : fallbackMm;
    };
    const marginsMm = {
      top: inchToMm(pageMargins['@_top'], 15),
      bottom: inchToMm(pageMargins['@_bottom'], 15),
      left: inchToMm(pageMargins['@_left'], 12),
      right: inchToMm(pageMargins['@_right'], 12),
    };

    const showGridLines =
      ws.printOptions?.['@_gridLines'] === '1' ||
      ws.printOptions?.['@_gridLines'] === true;

    // Column widths & hidden columns
    const colWidthPxMap = new Map<number, number>();
    const hiddenCols = new Set<number>();
    const defaultColWidthChars = Number(ws.sheetFormatPr?.['@_defaultColWidth'] ?? 9.5) || 9.5;
    const defaultRowHeightPt = Number(ws.sheetFormatPr?.['@_defaultRowHeight'] ?? 15) || 15;

    for (const colDef of asArray(ws.cols?.col)) {
      const minC = Math.max(0, Number(colDef?.['@_min'] ?? 1) - 1);
      const maxC = Math.max(minC, Number(colDef?.['@_max'] ?? minC + 1) - 1);
      const isHidden = colDef?.['@_hidden'] === '1' || colDef?.['@_hidden'] === true;
      const wChars = Number(colDef?.['@_width']);
      // Clamp extremely wide range declarations (like min=1 max=16384)
      const clampedMax = Math.min(maxC, 200);
      for (let c = minC; c <= clampedMax; c++) {
        if (isHidden) hiddenCols.add(c);
        if (Number.isFinite(wChars) && wChars > 0) {
          colWidthPxMap.set(c, Math.max(16, Math.round(wChars * 7.2 + 6)));
        }
      }
    }

    // Merged cells (both rowSpan & colSpan!)
    const mergeSkip = new Set<string>();
    const mergeSpanMap = new Map<string, { rowSpan: number; colSpan: number }>();
    for (const m of asArray(ws.mergeCells?.mergeCell)) {
      const ref = String(m?.['@_ref'] || '');
      const [sRef, eRef] = ref.split(':');
      if (!sRef || !eRef) continue;
      const s = parseCellRef(sRef);
      const e = parseCellRef(eRef);
      const rowSpan = Math.max(1, e.row - s.row + 1);
      const colSpan = Math.max(1, e.col - s.col + 1);
      if (rowSpan > 1 || colSpan > 1) {
        mergeSpanMap.set(`${s.row}:${s.col}`, { rowSpan, colSpan });
        for (let rr = s.row; rr <= e.row; rr++) {
          for (let cc = s.col; cc <= e.col; cc++) {
            if (rr !== s.row || cc !== s.col) mergeSkip.add(`${rr}:${cc}`);
          }
        }
      }
    }

    // Parse all populated cells into sparse map
    interface CellData {
      html: string;
      plain: string;
      styleIdx: number;
      isNumeric: boolean;
    }
    const cellMap = new Map<string, CellData>();
    const rowHeightMap = new Map<number, number>();
    const hiddenRows = new Set<number>();

    let minRow = Number.POSITIVE_INFINITY;
    let maxRow = -1;
    let minCol = Number.POSITIVE_INFINITY;
    let maxCol = -1;

    for (const rNode of asArray(ws.sheetData?.row)) {
      const rIdx = Math.max(0, Number(rNode?.['@_r'] ?? 1) - 1);
      if (rNode?.['@_hidden'] === '1' || rNode?.['@_hidden'] === true) {
        hiddenRows.add(rIdx);
        continue;
      }
      const ht = Number(rNode?.['@_ht']);
      if (Number.isFinite(ht) && ht > 0) {
        rowHeightMap.set(rIdx, ht);
      }

      for (const cNode of asArray(rNode?.c)) {
        const ref = typeof cNode?.['@_r'] === 'string' ? cNode['@_r'] : '';
        if (!ref) continue;
        const { row, col } = parseCellRef(ref);
        const t = cNode['@_t'];
        const styleIdx = Number(cNode['@_s'] ?? -1);
        const xf = styleIdx >= 0 ? xfs[styleIdx] : undefined;
        const fmtCode = xf ? numFmtById.get(xf.numFmtId) : undefined;

        let html = '';
        let plain = '';
        let isNumeric = false;

        if (t === 's') {
          const sIdx = Number(cNode.v);
          html = sharedStringsHtml[sIdx] ?? '';
          plain = sharedStringsPlain[sIdx] ?? '';
        } else if (t === 'inlineStr') {
          const rawStr =
            typeof cNode.is?.t === 'string'
              ? cNode.is.t
              : typeof cNode.is?.t === 'object' && cNode.is.t !== null
              ? String(cNode.is.t['#text'] ?? '')
              : '';
          plain = decodeXmlEntities(rawStr);
          html = escapeHtml(plain).replace(/\r?\n/g, '<br/>');
        } else if (t === 'str' || t === 'e') {
          plain = decodeXmlEntities(String(cNode.v ?? ''));
          html = escapeHtml(plain).replace(/\r?\n/g, '<br/>');
        } else if (t === 'b') {
          plain = cNode.v === '1' || cNode.v === 1 ? 'TRUE' : 'FALSE';
          html = plain;
        } else if (cNode.v !== undefined && cNode.v !== '') {
          const rawVal = String(cNode.v);
          isNumeric = /^-?\d+(\.\d+)?(e[+-]?\d+)?$/i.test(rawVal.trim());
          plain = isNumeric
            ? formatExcelValue(rawVal, xf?.numFmtId ?? 0, fmtCode)
            : decodeXmlEntities(rawVal);
          html = escapeHtml(plain).replace(/\r?\n/g, '<br/>');
        }

        const hasVisibleStyle =
          styleIdx >= 0 &&
          Boolean(
            (xf && fills[xf.fillId]) ||
            (xf &&
              borders[xf.borderId] &&
              (borders[xf.borderId].top ||
                borders[xf.borderId].bottom ||
                borders[xf.borderId].left ||
                borders[xf.borderId].right))
          );

        if (plain !== '' || hasVisibleStyle) {
          cellMap.set(`${row}:${col}`, { html, plain, styleIdx, isNumeric });
          if (row < minRow) minRow = row;
          if (row > maxRow) maxRow = row;
          if (col < minCol) minCol = col;
          if (col > maxCol) maxCol = col;
        }
      }
    }

    if (maxRow < 0 || maxCol < 0) continue;

    // Respect explicit Print_Area if defined on this sheet
    const printArea = printAreaBySheetIdx.get(sMeta.index);
    const startR = printArea ? Math.max(0, printArea.r1) : Math.max(0, minRow);
    const endR = printArea ? Math.min(maxRow, printArea.r2) : Math.min(maxRow, startR + 400);
    const startC = printArea ? Math.max(0, printArea.c1) : Math.max(0, minCol);
    const endC = printArea ? Math.min(maxCol, printArea.c2) : Math.min(maxCol, startC + 40);

    // Visible columns and total pixel width
    const visibleCols: number[] = [];
    let totalTableWidthPx = 0;
    const defaultColPx = Math.round(defaultColWidthChars * 7.2 + 6);
    for (let c = startC; c <= endC; c++) {
      if (hiddenCols.has(c)) continue;
      visibleCols.push(c);
      totalTableWidthPx += colWidthPxMap.get(c) ?? defaultColPx;
    }
    if (visibleCols.length === 0) continue;

    // Determine orientation (honor Excel pageSetup, otherwise auto-landscape for wide sheets)
    const portraitPrintablePx = Math.round(((210 - marginsMm.left - marginsMm.right) / 25.4) * 96);
    const landscapePrintablePx = Math.round(((297 - marginsMm.left - marginsMm.right) / 25.4) * 96);
    const orientation: 'portrait' | 'landscape' =
      rawOrient === 'landscape'
        ? 'landscape'
        : rawOrient === 'portrait'
        ? 'portrait'
        : totalTableWidthPx > portraitPrintablePx * 1.15
        ? 'landscape'
        : 'portrait';

    const targetPrintablePx = orientation === 'landscape' ? landscapePrintablePx : portraitPrintablePx;
    const fitScale =
      totalTableWidthPx > targetPrintablePx
        ? Math.max(0.45, Math.min(1, targetPrintablePx / totalTableWidthPx))
        : 1;

    // Build <colgroup>
    const colgroupHtml = visibleCols
      .map((c) => {
        const w = colWidthPxMap.get(c) ?? defaultColPx;
        return `<col style="width:${w}px;" />`;
      })
      .join('');

    // Build rows HTML + rawRows matrix
    const rowBreaks = new Set<number>(
      asArray(ws.rowBreaks?.brk).map((b) => Number(b?.['@_id'] ?? -1))
    );

    const rowsHtmlParts: string[] = [];
    const rawRows: string[][] = [];

    for (let r = startR; r <= endR; r++) {
      if (hiddenRows.has(r)) continue;
      const htPt = rowHeightMap.get(r) ?? defaultRowHeightPt;
      const pageBreakCss = rowBreaks.has(r) ? 'page-break-before:always;break-before:page;' : '';
      const tds: string[] = [];
      const rawLine: string[] = [];

      for (const c of visibleCols) {
        const key = `${r}:${c}`;
        const cell = cellMap.get(key);
        rawLine.push(cell?.plain ?? '');

        if (mergeSkip.has(key)) continue;

        const span = mergeSpanMap.get(key);
        const spanAttrs = [
          span && span.colSpan > 1 ? `colspan="${span.colSpan}"` : '',
          span && span.rowSpan > 1 ? `rowspan="${span.rowSpan}"` : '',
        ]
          .filter(Boolean)
          .join(' ');

        const xf = cell && cell.styleIdx >= 0 ? xfs[cell.styleIdx] : undefined;
        const font = xf ? fonts[xf.fontId] : defaultFont;
        const fillHex = xf ? fills[xf.fillId] : undefined;
        const border = xf ? borders[xf.borderId] : undefined;

        const css: string[] = [];
        if (font?.name) {
          const safeFont = escapeHtml(font.name).replace(/['"]/g, '');
          css.push(`font-family:'${safeFont}','Times New Roman',Arial,sans-serif`);
        }
        if (font?.sizePt) css.push(`font-size:${font.sizePt}pt`);
        if (font?.bold) css.push('font-weight:700');
        if (font?.italic) css.push('font-style:italic');
        if (font?.underline && font?.strike) css.push('text-decoration:underline line-through');
        else if (font?.underline) css.push('text-decoration:underline');
        else if (font?.strike) css.push('text-decoration:line-through');
        if (font?.color) css.push(`color:${font.color}`);
        if (fillHex) css.push(`background-color:${fillHex}`);

        // Borders: honor exact cell borders; if none and gridlines enabled, draw subtle Excel gridline
        const defaultGrid = showGridLines ? '0.5px solid #D1D5DB' : 'none';
        const bTop = mapBorderCss(border?.top) || defaultGrid;
        const bRight = mapBorderCss(border?.right) || defaultGrid;
        const bBottom = mapBorderCss(border?.bottom) || defaultGrid;
        const bLeft = mapBorderCss(border?.left) || defaultGrid;
        if (bTop !== 'none') css.push(`border-top:${bTop}`);
        if (bRight !== 'none') css.push(`border-right:${bRight}`);
        if (bBottom !== 'none') css.push(`border-bottom:${bBottom}`);
        if (bLeft !== 'none') css.push(`border-left:${bLeft}`);

        const hAlign =
          xf?.horizontal === 'center' || xf?.horizontal === 'centerContinuous'
            ? 'center'
            : xf?.horizontal === 'right'
            ? 'right'
            : xf?.horizontal === 'justify'
            ? 'justify'
            : xf?.horizontal === 'left'
            ? 'left'
            : cell?.isNumeric
            ? 'right'
            : 'left';
        css.push(`text-align:${hAlign}`);

        const vAlign =
          xf?.vertical === 'top'
            ? 'top'
            : xf?.vertical === 'center'
            ? 'middle'
            : 'bottom';
        css.push(`vertical-align:${vAlign}`);

        if (xf?.wrapText || (cell?.html.includes('<br/>') ?? false)) {
          css.push('white-space:pre-wrap;word-break:break-word');
        } else {
          css.push('white-space:pre-wrap;word-break:break-word');
        }
        if (xf?.indent && xf.indent > 0) {
          css.push(`padding-left:${4 + xf.indent * 8}px`);
        }

        const inner = cell?.html || '&nbsp;';
        tds.push(`<td ${spanAttrs} style="${css.join(';')}">${inner}</td>`);
      }

      if (rawLine.some((v) => v !== '')) {
        rawRows.push(rawLine);
      }
      rowsHtmlParts.push(`<tr style="height:${htPt}pt;${pageBreakCss}">${tds.join('')}</tr>`);
    }

    const sheetHtml = `
      <section class="xlsx-sheet-print" data-sheet-name="${escapeHtml(sMeta.name)}" data-orientation="${orientation}" data-fit-scale="${fitScale.toFixed(4)}" style="width:${totalTableWidthPx}px;">
        <table class="xlsx-grid" style="width:${totalTableWidthPx}px;table-layout:fixed;border-collapse:collapse;">
          <colgroup>${colgroupHtml}</colgroup>
          <tbody>${rowsHtmlParts.join('')}</tbody>
        </table>
      </section>
    `;

    renderedSheets.push({
      name: sMeta.name,
      orientation,
      marginsMm,
      fitScale,
      html: sheetHtml,
      rawRows,
    });
  }

  const primaryOrient = renderedSheets[0]?.orientation || 'portrait';
  const primaryMargins = renderedSheets[0]?.marginsMm || { top: 15, right: 12, bottom: 15, left: 12 };

  const fullHtml = `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page { size: A4 ${primaryOrient}; margin: ${primaryMargins.top}mm ${primaryMargins.right}mm ${primaryMargins.bottom}mm ${primaryMargins.left}mm; }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #000000;
      font-family: "${escapeHtml(defaultFont.name || 'Calibri')}", "Times New Roman", Arial, sans-serif;
      font-size: ${defaultFont.sizePt || 11}pt;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .xlsx-sheet-wrapper {
      padding: ${primaryMargins.top}mm ${primaryMargins.right}mm ${primaryMargins.bottom}mm ${primaryMargins.left}mm;
      background: #ffffff;
      page-break-after: always;
      break-after: page;
    }
    .xlsx-sheet-wrapper:last-child {
      page-break-after: auto;
      break-after: auto;
    }
    table.xlsx-grid {
      border-collapse: collapse;
      border-spacing: 0;
      background: #ffffff;
    }
    table.xlsx-grid td {
      padding: 2px 4px;
      line-height: 1.25;
      overflow-wrap: break-word;
    }
    @media print {
      .xlsx-sheet-wrapper { padding: 0; }
    }
  </style>
</head>
<body>
${renderedSheets
  .map(
    (sh) => `<div class="xlsx-sheet-wrapper">
  <div style="transform-origin:top left;${sh.fitScale < 0.999 ? `zoom:${sh.fitScale.toFixed(4)};` : ''}">
    ${sh.html}
  </div>
</div>`
  )
  .join('\n')}
</body>
</html>`;

  return {
    title,
    sheets: renderedSheets,
    fullHtml,
  };
}
