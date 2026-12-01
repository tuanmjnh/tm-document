import JSZip from 'jszip';
import { XMLParser } from 'fast-xml-parser';
import {
  buildXlsxFromSheets,
  type SpreadsheetTemplateSheet,
} from '@/shared/templates/template-engine';

export interface LoadedSpreadsheet {
  id: string;
  fileName: string;
  format: 'xlsx' | 'csv';
  sizeBytes: number;
  sheets: SpreadsheetTemplateSheet[];
}

export type ExcelMergeMode = 'append' | 'multi-sheet';

export interface ExcelCleanOptions {
  mode: ExcelMergeMode;
  includeSourceColumn: boolean;
  trimWhitespace: boolean;
  removeEmptyRows: boolean;
  deduplicate: boolean;
  /** Empty string means deduplicate by entire row; otherwise match header name */
  dedupeColumnName: string;
  normalizeVnPhone: boolean;
  normalizeVnDate: boolean;
  normalizeCurrency: boolean;
}

export interface ExcelCleanStats {
  sourceFiles: number;
  sourceSheets: number;
  outputSheets: number;
  originalDataRows: number;
  finalDataRows: number;
  removedEmptyRows: number;
  removedDuplicateRows: number;
  trimmedCells: number;
  normalizedPhones: number;
  normalizedDates: number;
  normalizedCurrencies: number;
}

export interface ExcelProcessResult {
  sheets: SpreadsheetTemplateSheet[];
  stats: ExcelCleanStats;
  availableHeaders: string[];
}

export const DEFAULT_EXCEL_CLEAN_OPTIONS: ExcelCleanOptions = {
  mode: 'append',
  includeSourceColumn: true,
  trimWhitespace: true,
  removeEmptyRows: true,
  deduplicate: true,
  dedupeColumnName: '',
  normalizeVnPhone: true,
  normalizeVnDate: true,
  normalizeCurrency: true,
};

function asArray<T>(val: T | T[] | undefined | null): T[] {
  if (val === undefined || val === null) return [];
  return Array.isArray(val) ? val : [val];
}

function cellRefToColIndex(ref: string): number {
  const letters = ref.replace(/\d+/g, '').toUpperCase();
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, idx - 1);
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

/**
 * Parses a CSV/TSV string supporting quoted fields, escaped quotes, and auto delimiter detection.
 */
export function parseCsvRows(rawText: string): string[][] {
  const clean = rawText.replace(/^\uFEFF/, '');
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
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      // handled on \n or lone \r
      if (clean[i + 1] !== '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      }
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  const maxCol = rows.reduce((m, r) => Math.max(m, r.length), 0);
  if (maxCol === 0) return [];
  return rows.map((r) => Array.from({ length: maxCol }, (_, idx) => r[idx] ?? ''));
}

/**
 * Full-capacity OOXML .xlsx worksheet reader (up to 10,000 rows & 100 columns per sheet).
 */
export async function readXlsxSheets(bytes: Uint8Array): Promise<SpreadsheetTemplateSheet[]> {
  const zip = await JSZip.loadAsync(bytes);
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    trimValues: false,
    parseTagValue: false,
  });

  const sharedStrings: string[] = [];
  const sharedStringsFile = zip.file('xl/sharedStrings.xml');
  if (sharedStringsFile) {
    const ssXml = await sharedStringsFile.async('string');
    const ssDoc = parser.parse(ssXml);
    for (const si of asArray(ssDoc?.sst?.si)) {
      sharedStrings.push(extractTextFromXmlNode(si));
    }
  }

  const sheetNames: string[] = [];
  const wbFile = zip.file('xl/workbook.xml');
  if (wbFile) {
    const wbXml = await wbFile.async('string');
    const wbDoc = parser.parse(wbXml);
    for (const s of asArray(wbDoc?.workbook?.sheets?.sheet)) {
      const name = typeof s?.['@_name'] === 'string' ? s['@_name'] : `Sheet ${sheetNames.length + 1}`;
      sheetNames.push(name);
    }
  }

  const sheetFiles = Object.keys(zip.files)
    .filter((f) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(f))
    .sort((a, b) => {
      const na = parseInt(a.match(/\d+/)?.[0] || '0', 10);
      const nb = parseInt(b.match(/\d+/)?.[0] || '0', 10);
      return na - nb;
    });

  const sheets: SpreadsheetTemplateSheet[] = [];

  for (let sIdx = 0; sIdx < sheetFiles.length; sIdx++) {
    const file = zip.file(sheetFiles[sIdx]);
    if (!file) continue;
    const xml = await file.async('string');
    const doc = parser.parse(xml);
    const rowNodes = asArray(doc?.worksheet?.sheetData?.row);

    const grid: string[][] = [];
    let maxCol = 0;

    for (const rNode of rowNodes.slice(0, 10000)) {
      const cells = asArray(rNode?.c);
      const rowArr: string[] = [];
      for (const c of cells) {
        const ref = typeof c?.['@_r'] === 'string' ? c['@_r'] : '';
        const colIdx = ref ? cellRefToColIndex(ref) : rowArr.length;
        if (colIdx >= 100) continue;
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

  return sheets;
}

export async function parseSpreadsheetBytes(
  fileName: string,
  bytes: Uint8Array,
  id?: string
): Promise<LoadedSpreadsheet> {
  const lower = fileName.toLowerCase();
  const safeId = id || `sheet-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  if (lower.endsWith('.xlsx')) {
    const sheets = await readXlsxSheets(bytes);
    if (sheets.length === 0) {
      throw new Error(`Tệp "${fileName}" không có trang tính nào.`);
    }
    return {
      id: safeId,
      fileName,
      format: 'xlsx',
      sizeBytes: bytes.byteLength,
      sheets,
    };
  }

  const text = new TextDecoder('utf-8').decode(bytes);
  const rows = parseCsvRows(text);
  const baseName = fileName.replace(/\.[^.]+$/, '') || 'CSV';
  return {
    id: safeId,
    fileName,
    format: 'csv',
    sizeBytes: bytes.byteLength,
    sheets: [{ name: baseName.slice(0, 31), rows }],
  };
}

export async function parseSpreadsheetFile(file: File): Promise<LoadedSpreadsheet> {
  const ab = await file.arrayBuffer();
  return parseSpreadsheetBytes(file.name, new Uint8Array(ab));
}

// ============================================================================
// VIETNAMESE DATA NORMALIZERS
// ============================================================================

export function normalizeVietnamesePhoneValue(raw: string): { value: string; changed: boolean } {
  const trimmed = raw.trim();
  if (!trimmed) return { value: raw, changed: false };
  // Must only contain phone characters (digits, +, spaces, dots, dashes, parens)
  if (!/^[\d\s.+\-()]+$/.test(trimmed)) return { value: raw, changed: false };

  const hasPlus84 = /^\+?84/.test(trimmed.replace(/[\s.()\-]/g, ''));
  const hasSeparators = /[\s.\-()]/.test(trimmed);
  const digits = trimmed.replace(/\D/g, '');

  let candidate = digits;
  if (digits.startsWith('84') && (digits.length === 11 || digits.length === 12)) {
    candidate = '0' + digits.slice(2);
  }

  // Valid Vietnamese mobile (10 digits: 03, 05, 07, 08, 09) or landline (11 digits: 02)
  const isVnMobile = /^0(3|5|7|8|9)\d{8}$/.test(candidate);
  const isVnLandline = /^02\d{9}$/.test(candidate);

  if (!isVnMobile && !isVnLandline) {
    return { value: raw, changed: false };
  }

  if (candidate !== trimmed && (hasPlus84 || hasSeparators || digits !== trimmed)) {
    return { value: candidate, changed: true };
  }

  return { value: raw, changed: false };
}

export function normalizeVietnameseDateValue(raw: string): { value: string; changed: boolean } {
  const trimmed = raw.trim();
  if (!trimmed) return { value: raw, changed: false };

  // Pattern 1: YYYY-MM-DD or YYYY/MM/DD (with optional ISO time part)
  const isoMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/);
  if (isoMatch) {
    const year = parseInt(isoMatch[1], 10);
    const month = parseInt(isoMatch[2], 10);
    const day = parseInt(isoMatch[3], 10);
    if (year >= 1900 && year <= 2100 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const formatted = `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;
      return { value: formatted, changed: formatted !== trimmed };
    }
  }

  // Pattern 2: D-M-YYYY or D/M/YYYY or DD.MM.YYYY
  const dmyMatch = trimmed.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10);
    const month = parseInt(dmyMatch[2], 10);
    const year = parseInt(dmyMatch[3], 10);
    if (year >= 1900 && year <= 2100 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const formatted = `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;
      return { value: formatted, changed: formatted !== trimmed };
    }
  }

  return { value: raw, changed: false };
}

export function normalizeVietnameseCurrencyValue(raw: string): { value: string; changed: boolean } {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith('=')) return { value: raw, changed: false };

  // Match explicit currency suffix/prefix OR clear grouped thousands (>= 1.000)
  const hasCurrencyMarker = /(?:vnđ|vnd|đ|₫)\s*$/i.test(trimmed) || /^(?:vnđ|vnd|₫)\s*/i.test(trimmed);
  const stripped = trimmed
    .replace(/^(?:vnđ|vnd|₫)\s*/i, '')
    .replace(/\s*(?:vnđ|vnd|đ|₫)$/i, '')
    .trim();

  if (!stripped) return { value: raw, changed: false };

  // Check VN dot-grouped integer: 18.500.000 or 1.250
  const dotGrouped = /^-?\d{1,3}(?:\.\d{3})+$/.test(stripped);
  // Check comma-grouped integer: 18,500,000
  const commaGrouped = /^-?\d{1,3}(?:,\d{3})+$/.test(stripped);
  // Check space-grouped with currency marker: 18 500 000 đ
  const spaceGroupedWithUnit = hasCurrencyMarker && /^-?\d{1,3}(?:\s\d{3})+$/.test(stripped);
  // Plain integer with explicit currency unit: 500000 đ
  const plainWithUnit = hasCurrencyMarker && /^-?\d+$/.test(stripped);

  if (dotGrouped || commaGrouped || spaceGroupedWithUnit || plainWithUnit) {
    const numeric = stripped.replace(/[.,\s]/g, '');
    if (numeric !== trimmed) {
      return { value: numeric, changed: true };
    }
  }

  return { value: raw, changed: false };
}

function sanitizeSheetName(name: string, usedNames: Set<string>): string {
  const base =
    name
      .replace(/[\\/*?:[\]]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 28) || 'Sheet';

  let candidate = base;
  let counter = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    const suffix = `_${counter}`;
    candidate = `${base.slice(0, 31 - suffix.length)}${suffix}`;
    counter++;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

function normalizeHeaderKey(header: string): string {
  return header.trim().replace(/\s+/g, ' ').toLowerCase();
}

function cleanSheetRows(
  rows: string[][],
  options: ExcelCleanOptions,
  stats: ExcelCleanStats,
  ignoreTrailingColumn = false
): string[][] {
  if (rows.length === 0) return [];

  const rawHeader = rows[0].map((cell) =>
    options.trimWhitespace ? cell.trim().replace(/\s+/g, ' ') : cell
  );
  const colCount = Math.max(rawHeader.length, 1);
  const dataColLimit = ignoreTrailingColumn && colCount > 1 ? colCount - 1 : colCount;

  const dedupeColIdx =
    options.deduplicate && options.dedupeColumnName.trim()
      ? rawHeader.findIndex(
          (h) => normalizeHeaderKey(h) === normalizeHeaderKey(options.dedupeColumnName)
        )
      : -1;

  const seenKeys = new Set<string>();
  const cleanedDataRows: string[][] = [];

  for (let rIdx = 1; rIdx < rows.length; rIdx++) {
    stats.originalDataRows++;
    const sourceRow = rows[rIdx];
    const nextRow: string[] = [];

    for (let cIdx = 0; cIdx < colCount; cIdx++) {
      let cell = sourceRow[cIdx] ?? '';
      const isSyntheticCol = ignoreTrailingColumn && cIdx === colCount - 1;

      if (!isSyntheticCol && options.trimWhitespace) {
        const trimmed = cell.trim().replace(/\s+/g, ' ');
        if (trimmed !== cell) {
          cell = trimmed;
          stats.trimmedCells++;
        }
      }

      if (!isSyntheticCol && options.normalizeVnPhone) {
        const phoneRes = normalizeVietnamesePhoneValue(cell);
        if (phoneRes.changed) {
          cell = phoneRes.value;
          stats.normalizedPhones++;
        }
      }

      if (!isSyntheticCol && options.normalizeVnDate) {
        const dateRes = normalizeVietnameseDateValue(cell);
        if (dateRes.changed) {
          cell = dateRes.value;
          stats.normalizedDates++;
        }
      }

      if (!isSyntheticCol && options.normalizeCurrency) {
        const currRes = normalizeVietnameseCurrencyValue(cell);
        if (currRes.changed) {
          cell = currRes.value;
          stats.normalizedCurrencies++;
        }
      }

      nextRow.push(cell);
    }

    const dataCells = nextRow.slice(0, dataColLimit);
    const isEmpty = dataCells.every((val) => val.trim() === '');
    if (isEmpty && options.removeEmptyRows) {
      stats.removedEmptyRows++;
      continue;
    }

    if (options.deduplicate) {
      const key =
        dedupeColIdx >= 0
          ? (nextRow[dedupeColIdx] ?? '').trim().toLowerCase()
          : dataCells.map((c) => c.trim().toLowerCase()).join('\u0001');

      if (key !== '') {
        if (seenKeys.has(key)) {
          stats.removedDuplicateRows++;
          continue;
        }
        seenKeys.add(key);
      }
    }

    cleanedDataRows.push(nextRow);
  }

  stats.finalDataRows += cleanedDataRows.length;
  return [rawHeader, ...cleanedDataRows];
}

export function mergeAndCleanSpreadsheets(
  sources: LoadedSpreadsheet[],
  options: ExcelCleanOptions
): ExcelProcessResult {
  const stats: ExcelCleanStats = {
    sourceFiles: sources.length,
    sourceSheets: sources.reduce((sum, s) => sum + s.sheets.length, 0),
    outputSheets: 0,
    originalDataRows: 0,
    finalDataRows: 0,
    removedEmptyRows: 0,
    removedDuplicateRows: 0,
    trimmedCells: 0,
    normalizedPhones: 0,
    normalizedDates: 0,
    normalizedCurrencies: 0,
  };

  if (sources.length === 0) {
    return { sheets: [], stats, availableHeaders: [] };
  }

  // Collect all unique header names across all sheets
  const headerDisplayList: string[] = [];
  const headerKeyToIndex = new Map<string, number>();

  for (const src of sources) {
    for (const sheet of src.sheets) {
      const headerRow = sheet.rows[0] || [];
      headerRow.forEach((rawH, idx) => {
        const display = rawH.trim().replace(/\s+/g, ' ') || `Cột ${idx + 1}`;
        const key = normalizeHeaderKey(display);
        if (!headerKeyToIndex.has(key)) {
          headerKeyToIndex.set(key, headerDisplayList.length);
          headerDisplayList.push(display);
        }
      });
    }
  }

  if (options.mode === 'append') {
    const unifiedHeader = options.includeSourceColumn
      ? [...headerDisplayList, 'Nguồn tệp']
      : [...headerDisplayList];

    const combinedRows: string[][] = [unifiedHeader];

    for (const src of sources) {
      for (const sheet of src.sheets) {
        if (sheet.rows.length === 0) continue;
        const localHeaders = (sheet.rows[0] || []).map((rawH, idx) =>
          normalizeHeaderKey(rawH.trim() || `Cột ${idx + 1}`)
        );

        for (let rIdx = 1; rIdx < sheet.rows.length; rIdx++) {
          const srcRow = sheet.rows[rIdx];
          const aligned = Array.from({ length: headerDisplayList.length }, () => '');
          localHeaders.forEach((hKey, localColIdx) => {
            const targetIdx = headerKeyToIndex.get(hKey);
            if (targetIdx !== undefined) {
              aligned[targetIdx] = srcRow[localColIdx] ?? '';
            }
          });
          if (options.includeSourceColumn) {
            aligned.push(
              src.sheets.length > 1 ? `${src.fileName} (${sheet.name})` : src.fileName
            );
          }
          combinedRows.push(aligned);
        }
      }
    }

    const cleanedRows = cleanSheetRows(
      combinedRows,
      options,
      stats,
      options.includeSourceColumn
    );
    const outSheets: SpreadsheetTemplateSheet[] = [
      { name: 'Tong_Hop', rows: cleanedRows },
    ];
    stats.outputSheets = outSheets.length;
    return {
      sheets: outSheets,
      stats,
      availableHeaders: headerDisplayList,
    };
  }

  // Mode: multi-sheet
  const usedNames = new Set<string>();
  const outSheets: SpreadsheetTemplateSheet[] = [];

  for (const src of sources) {
    const fileStem = src.fileName.replace(/\.[^.]+$/, '');
    for (const sheet of src.sheets) {
      const desiredName =
        src.sheets.length === 1 ? fileStem : `${fileStem.slice(0, 14)}_${sheet.name}`;
      const safeName = sanitizeSheetName(desiredName, usedNames);
      const cleanedRows = cleanSheetRows(sheet.rows, options, stats);
      outSheets.push({ name: safeName, rows: cleanedRows });
    }
  }

  stats.outputSheets = outSheets.length;
  return {
    sheets: outSheets,
    stats,
    availableHeaders: headerDisplayList,
  };
}

export async function exportSheetsToXlsx(sheets: SpreadsheetTemplateSheet[]): Promise<Blob> {
  const bytes = await buildXlsxFromSheets(sheets);
  return new Blob([bytes.buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function exportSheetToCsv(sheet: SpreadsheetTemplateSheet): Blob {
  const csvBody = sheet.rows
    .map((row) => row.map((cell) => escapeCsvCell(cell)).join(','))
    .join('\r\n');
  // Prefix UTF-8 BOM so Microsoft Excel renders Vietnamese accents properly
  return new Blob(['\uFEFF' + csvBody], { type: 'text/csv;charset=utf-8' });
}

export function exportSheetToJson(sheet: SpreadsheetTemplateSheet): Blob {
  const headers = sheet.rows[0] || [];
  const records = sheet.rows.slice(1).map((row) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h || `col_${idx + 1}`] = row[idx] ?? '';
    });
    return obj;
  });
  return new Blob([JSON.stringify(records, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
}

/**
 * Creates 2 realistic messy Vietnamese spreadsheets for 1-click live demo.
 */
export async function createDemoSpreadsheets(): Promise<LoadedSpreadsheet[]> {
  const sheetHn: SpreadsheetTemplateSheet = {
    name: 'KhachHang_HN',
    rows: [
      ['Mã KH', 'Họ và tên', 'Số điện thoại', 'Ngày đăng ký', 'Doanh thu', 'Khu vực'],
      ['KH001', '  Nguyễn   Văn Minh  ', '+84 912.345.678', '2026-11-05', '18.500.000 đ', 'Hà Nội'],
      ['KH002', 'Trần Thị Thu Hà', '84-988-221-334', '12-11-2026', '25,000,000 VNĐ', 'Hà Nội'],
      ['', '', '', '', '', ''],
      ['KH001', 'Nguyễn Văn Minh', '0912 345 678', '05/11/2026', '18.500.000 VNĐ', 'Hà Nội'],
      ['KH003', 'Lê Hoàng Nam', '+84 365 112 890', '2026/11/18', '9.200.000đ', 'Hải Phòng'],
    ],
  };

  const sheetHcm: SpreadsheetTemplateSheet = {
    name: 'KhachHang_HCM',
    rows: [
      ['Mã KH', 'Họ và tên', 'Số điện thoại', 'Ngày đăng ký', 'Doanh thu', 'Khu vực'],
      ['KH004', 'Phạm Ngọc Ánh', '+84 903.445.119', '2026-11-20', '42.000.000 VNĐ', 'TP.HCM'],
      ['KH005', '  Vũ Quốc Huy ', '84 778 901 234', '22-11-2026', '15.800.000 đ', 'Bình Dương'],
      ['KH002', 'Trần Thị Thu Hà', '+84 988.221.334', '2026-11-12', '25.000.000 đ', 'Hà Nội'],
    ],
  };

  const bytesHn = await buildXlsxFromSheets([sheetHn]);
  const bytesHcm = await buildXlsxFromSheets([sheetHcm]);

  return [
    {
      id: 'demo-hn',
      fileName: 'Danh_sach_KH_MienBac_T11.xlsx',
      format: 'xlsx',
      sizeBytes: bytesHn.byteLength,
      sheets: [sheetHn],
    },
    {
      id: 'demo-hcm',
      fileName: 'Danh_sach_KH_MienNam_T11.xlsx',
      format: 'xlsx',
      sizeBytes: bytesHcm.byteLength,
      sheets: [sheetHcm],
    },
  ];
}
