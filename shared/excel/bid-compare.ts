import type { SpreadsheetTemplateSheet } from '@/shared/templates/template-engine';
import { exportSheetsToXlsx } from '@/shared/excel/excel-tools';
import { buildXlsxFromSheets } from '@/shared/templates/template-engine';
import type { LoadedSpreadsheet } from '@/shared/excel/excel-tools';

export type BidRowDiffStatus =
  | 'MATCHED'
  | 'QTY_MISMATCH'
  | 'MATH_ERROR'
  | 'MISSING_IN_BID'
  | 'EXTRA_IN_BID';

export interface BidColumnMapping {
  codeCol: number;
  nameCol: number;
  unitCol: number;
  qtyCol: number;
  priceCol: number;
  totalCol: number;
}

export interface BidCompareRow {
  rowIndexRef?: number;
  rowIndexBid?: number;
  code: string;
  name: string;
  unit: string;
  qtyRef: number;
  qtyBid: number;
  priceRef: number;
  priceBid: number;
  totalRef: number;
  totalBidDeclared: number;
  totalBidComputed: number;
  status: BidRowDiffStatus;
  notes: string[];
}

export interface BidCompareSummary {
  totalRefRows: number;
  totalBidRows: number;
  matchedCount: number;
  qtyMismatchCount: number;
  mathErrorCount: number;
  missingCount: number;
  extraCount: number;
  totalRefAmount: number;
  totalBidDeclaredAmount: number;
  totalBidComputedAmount: number;
  varianceAmount: number;
  variancePct: number;
}

export interface BidCompareResult {
  rows: BidCompareRow[];
  summary: BidCompareSummary;
  refColumns: BidColumnMapping;
  bidColumns: BidColumnMapping;
}

function normalizeMatchText(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseBidNumeric(raw: string): number {
  const cleaned = (raw || '')
    .replace(/[^\d.,\-]/g, '')
    .trim();
  if (!cleaned) return 0;

  const dotCount = (cleaned.match(/\./g) || []).length;
  const commaCount = (cleaned.match(/,/g) || []).length;

  let normalized = cleaned;
  if (dotCount > 0 && commaCount > 0) {
    // Whichever appears last is decimal separator
    const lastDot = cleaned.lastIndexOf('.');
    const lastComma = cleaned.lastIndexOf(',');
    if (lastComma > lastDot) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (dotCount > 1) {
    normalized = cleaned.replace(/\./g, '');
  } else if (commaCount > 1) {
    normalized = cleaned.replace(/,/g, '');
  } else if (dotCount === 1) {
    const decimals = cleaned.split('.')[1]?.length ?? 0;
    normalized = decimals === 3 ? cleaned.replace('.', '') : cleaned;
  } else if (commaCount === 1) {
    const decimals = cleaned.split(',')[1]?.length ?? 0;
    normalized = decimals === 3 ? cleaned.replace(',', '') : cleaned.replace(',', '.');
  }

  const num = Number(normalized);
  return Number.isFinite(num) ? num : 0;
}

export function detectBidColumns(headers: string[]): BidColumnMapping {
  const norm = headers.map((h) => normalizeMatchText(h));
  const findCol = (patterns: RegExp[], fallback: number): number => {
    const idx = norm.findIndex((h) => patterns.some((rx) => rx.test(h)));
    return idx >= 0 ? idx : fallback;
  };

  return {
    codeCol: findCol([/^ma/, /ma hieu/, /^stt$/, /code/, /item no/], 0),
    nameCol: findCol([/ten/, /hang muc/, /hang hoa/, /noi dung/, /cong viec/, /description/, /name/], Math.min(1, Math.max(0, headers.length - 1))),
    unitCol: findCol([/^dvt$/, /don vi/, /^unit$/], -1),
    qtyCol: findCol([/khoi luong/, /so luong/, /^kl$/, /^sl$/, /qty/, /quantity/], -1),
    priceCol: findCol([/don gia/, /unit price/, /^gia$/], -1),
    totalCol: findCol([/thanh tien/, /tong tien/, /amount/, /total/], -1),
  };
}

function isSummaryOrEmptyRow(code: string, name: string): boolean {
  const n = normalizeMatchText(name);
  const c = normalizeMatchText(code);
  if (!n && !c) return true;
  if (/^(tong cong|tong gia|cong|total|grand total|vat|thue gtgt)/.test(n)) {
    return true;
  }
  return false;
}

interface ParsedBidLine {
  rowIndex: number;
  code: string;
  name: string;
  unit: string;
  qty: number;
  price: number;
  total: number;
  keyByCode: string;
  keyByName: string;
}

function extractLines(
  sheet: SpreadsheetTemplateSheet,
  cols: BidColumnMapping
): ParsedBidLine[] {
  const out: ParsedBidLine[] = [];
  for (let i = 1; i < sheet.rows.length; i++) {
    const row = sheet.rows[i] || [];
    const code = cols.codeCol >= 0 ? (row[cols.codeCol] || '').trim() : '';
    const name = cols.nameCol >= 0 ? (row[cols.nameCol] || '').trim() : '';
    if (isSummaryOrEmptyRow(code, name)) continue;

    const unit = cols.unitCol >= 0 ? (row[cols.unitCol] || '').trim() : '';
    const qty = cols.qtyCol >= 0 ? parseBidNumeric(row[cols.qtyCol] || '') : 0;
    const price = cols.priceCol >= 0 ? parseBidNumeric(row[cols.priceCol] || '') : 0;
    const total = cols.totalCol >= 0 ? parseBidNumeric(row[cols.totalCol] || '') : 0;

    out.push({
      rowIndex: i + 1,
      code,
      name,
      unit,
      qty,
      price,
      total,
      keyByCode: normalizeMatchText(code),
      keyByName: normalizeMatchText(name),
    });
  }
  return out;
}

export function compareBidPriceSheets(
  ehsmtSheet: SpreadsheetTemplateSheet,
  ehsdtSheet: SpreadsheetTemplateSheet,
  customMapping?: {
    ref?: Partial<BidColumnMapping>;
    bid?: Partial<BidColumnMapping>;
  }
): BidCompareResult {
  const refColumns: BidColumnMapping = {
    ...detectBidColumns(ehsmtSheet.rows[0] || []),
    ...(customMapping?.ref || {}),
  };
  const bidColumns: BidColumnMapping = {
    ...detectBidColumns(ehsdtSheet.rows[0] || []),
    ...(customMapping?.bid || {}),
  };

  const refLines = extractLines(ehsmtSheet, refColumns);
  const bidLines = extractLines(ehsdtSheet, bidColumns);

  const usedBidIndices = new Set<number>();
  const rows: BidCompareRow[] = [];

  for (const ref of refLines) {
    // Match by non-numeric item code first (e.g. "AA.111"), or exact name match, or fallback code+name
    let matchIdx = -1;
    if (ref.keyByCode && !/^\d+$/.test(ref.keyByCode)) {
      matchIdx = bidLines.findIndex(
        (b, idx) => !usedBidIndices.has(idx) && b.keyByCode === ref.keyByCode
      );
    }
    if (matchIdx < 0 && ref.keyByName) {
      matchIdx = bidLines.findIndex(
        (b, idx) => !usedBidIndices.has(idx) && b.keyByName === ref.keyByName
      );
    }
    if (matchIdx < 0 && ref.keyByCode) {
      matchIdx = bidLines.findIndex(
        (b, idx) => !usedBidIndices.has(idx) && b.keyByCode === ref.keyByCode
      );
    }

    const refTotal = ref.total > 0 ? ref.total : Math.round(ref.qty * ref.price);

    if (matchIdx < 0) {
      rows.push({
        rowIndexRef: ref.rowIndex,
        code: ref.code,
        name: ref.name,
        unit: ref.unit,
        qtyRef: ref.qty,
        qtyBid: 0,
        priceRef: ref.price,
        priceBid: 0,
        totalRef: refTotal,
        totalBidDeclared: 0,
        totalBidComputed: 0,
        status: 'MISSING_IN_BID',
        notes: ['Thiếu hạng mục này trong bảng giá E-HSDT'],
      });
      continue;
    }

    usedBidIndices.add(matchIdx);
    const bid = bidLines[matchIdx];
    const bidComputed = Math.round(bid.qty * bid.price);
    const bidDeclared = bid.total > 0 ? bid.total : bidComputed;

    const notes: string[] = [];
    const qtyDiffers = Math.abs(bid.qty - ref.qty) > 0.001;
    const mathDiffers =
      bid.total > 0 && Math.abs(bidComputed - bid.total) > 1;

    if (qtyDiffers) {
      notes.push(`Lệch khối lượng: mời thầu ${ref.qty}, dự thầu ${bid.qty}`);
    }
    if (mathDiffers) {
      notes.push(
        `Sai số học: ${bid.qty} × ${bid.price.toLocaleString('vi-VN')} = ${bidComputed.toLocaleString('vi-VN')} ≠ ${bid.total.toLocaleString('vi-VN')}`
      );
    }
    if (
      ref.unit &&
      bid.unit &&
      normalizeMatchText(ref.unit) !== normalizeMatchText(bid.unit)
    ) {
      notes.push(`Khác ĐVT: ${ref.unit} → ${bid.unit}`);
    }

    let status: BidRowDiffStatus = 'MATCHED';
    if (qtyDiffers) status = 'QTY_MISMATCH';
    else if (mathDiffers) status = 'MATH_ERROR';

    rows.push({
      rowIndexRef: ref.rowIndex,
      rowIndexBid: bid.rowIndex,
      code: ref.code || bid.code,
      name: ref.name || bid.name,
      unit: bid.unit || ref.unit,
      qtyRef: ref.qty,
      qtyBid: bid.qty,
      priceRef: ref.price,
      priceBid: bid.price,
      totalRef: refTotal,
      totalBidDeclared: bidDeclared,
      totalBidComputed: bidComputed,
      status,
      notes,
    });
  }

  bidLines.forEach((bid, idx) => {
    if (usedBidIndices.has(idx)) return;
    const bidComputed = Math.round(bid.qty * bid.price);
    const bidDeclared = bid.total > 0 ? bid.total : bidComputed;
    rows.push({
      rowIndexBid: bid.rowIndex,
      code: bid.code,
      name: bid.name,
      unit: bid.unit,
      qtyRef: 0,
      qtyBid: bid.qty,
      priceRef: 0,
      priceBid: bid.price,
      totalRef: 0,
      totalBidDeclared: bidDeclared,
      totalBidComputed: bidComputed,
      status: 'EXTRA_IN_BID',
      notes: ['Phát sinh thêm dòng ngoài Tiên lượng E-HSMT'],
    });
  });

  const totalRefAmount = rows.reduce((s, r) => s + r.totalRef, 0);
  const totalBidDeclaredAmount = rows.reduce((s, r) => s + r.totalBidDeclared, 0);
  const totalBidComputedAmount = rows.reduce((s, r) => s + r.totalBidComputed, 0);
  const varianceAmount = totalBidComputedAmount - totalRefAmount;
  const variancePct =
    totalRefAmount > 0
      ? Number(((varianceAmount / totalRefAmount) * 100).toFixed(2))
      : 0;

  return {
    rows,
    summary: {
      totalRefRows: refLines.length,
      totalBidRows: bidLines.length,
      matchedCount: rows.filter((r) => r.status === 'MATCHED').length,
      qtyMismatchCount: rows.filter((r) => r.status === 'QTY_MISMATCH').length,
      mathErrorCount: rows.filter((r) => r.status === 'MATH_ERROR').length,
      missingCount: rows.filter((r) => r.status === 'MISSING_IN_BID').length,
      extraCount: rows.filter((r) => r.status === 'EXTRA_IN_BID').length,
      totalRefAmount,
      totalBidDeclaredAmount,
      totalBidComputedAmount,
      varianceAmount,
      variancePct,
    },
    refColumns,
    bidColumns,
  };
}

const STATUS_LABEL_VI: Record<BidRowDiffStatus, string> = {
  MATCHED: 'Khớp khối lượng & số học',
  QTY_MISMATCH: 'Lệch khối lượng',
  MATH_ERROR: 'Sai số học (KL × ĐG)',
  MISSING_IN_BID: 'Thiếu trong E-HSDT',
  EXTRA_IN_BID: 'Phát sinh ngoài E-HSMT',
};

export function buildBidComparisonSheets(
  result: BidCompareResult,
  labels?: { refLabel?: string; bidLabel?: string }
): SpreadsheetTemplateSheet[] {
  const { summary } = result;
  const summarySheet: SpreadsheetTemplateSheet = {
    name: 'Tong_Hop_Doi_Chieu',
    rows: [
      ['CHỈ TIÊU ĐỐI CHIẾU BẢNG GIÁ DỰ THẦU', 'Giá trị'],
      ['Tiên lượng mời thầu (E-HSMT)', labels?.refLabel || 'E-HSMT'],
      ['Bảng giá dự thầu (E-HSDT)', labels?.bidLabel || 'E-HSDT'],
      ['Số hạng mục E-HSMT', String(summary.totalRefRows)],
      ['Số hạng mục E-HSDT', String(summary.totalBidRows)],
      ['Số dòng khớp hoàn toàn', String(summary.matchedCount)],
      ['Số dòng lệch khối lượng', String(summary.qtyMismatchCount)],
      ['Số dòng sai số học (KL × ĐG)', String(summary.mathErrorCount)],
      ['Số dòng thiếu trong E-HSDT', String(summary.missingCount)],
      ['Số dòng phát sinh ngoài E-HSMT', String(summary.extraCount)],
      ['Tổng giá trị E-HSMT tham chiếu', String(summary.totalRefAmount)],
      ['Tổng giá E-HSDT theo bảng ghi', String(summary.totalBidDeclaredAmount)],
      ['Tổng giá E-HSDT tính lại (KL × ĐG)', String(summary.totalBidComputedAmount)],
      ['Chênh lệch (Tính lại - E-HSMT)', String(summary.varianceAmount)],
      ['Tỷ lệ chênh lệch (%)', `${summary.variancePct}%`],
    ],
  };

  const detailSheet: SpreadsheetTemplateSheet = {
    name: 'Chi_Tiet_Sai_Lech',
    rows: [
      [
        'Mã hiệu / STT',
        'Tên hạng mục / Hàng hóa',
        'ĐVT',
        'KL E-HSMT',
        'KL E-HSDT',
        'Đơn giá dự thầu',
        'Thành tiền ghi nhận',
        'Thành tiền tính lại',
        'Kết luận',
        'Ghi chú kiểm tra',
      ],
      ...result.rows.map((r) => [
        r.code,
        r.name,
        r.unit,
        String(r.qtyRef),
        String(r.qtyBid),
        String(r.priceBid),
        String(r.totalBidDeclared),
        String(r.totalBidComputed),
        STATUS_LABEL_VI[r.status],
        r.notes.join('; '),
      ]),
    ],
  };

  return [summarySheet, detailSheet];
}

export async function exportBidComparisonToXlsx(
  result: BidCompareResult,
  labels?: { refLabel?: string; bidLabel?: string }
): Promise<Blob> {
  const sheets = buildBidComparisonSheets(result, labels);
  return exportSheetsToXlsx(sheets);
}

export async function createDemoBidComparisonSpreadsheets(): Promise<{
  ehsmt: LoadedSpreadsheet;
  ehsdt: LoadedSpreadsheet;
}> {
  const ehsmtSheet: SpreadsheetTemplateSheet = {
    name: 'Tien_Luong_EHSMT',
    rows: [
      ['Mã hiệu', 'Tên hàng hóa / Hạng mục', 'ĐVT', 'Khối lượng', 'Đơn giá dự toán', 'Thành tiền'],
      ['TB-01', 'Máy chủ lưu trữ dữ liệu 2U', 'Bộ', '2', '185.000.000', '370.000.000'],
      ['TB-02', 'Thiết bị chuyển mạch Core Switch 48 cổng', 'Chiếc', '4', '42.000.000', '168.000.000'],
      ['TB-03', 'Tủ Rack 42U kèm thanh nguồn PDU', 'Tủ', '3', '18.000.000', '54.000.000'],
      ['TB-04', 'Dịch vụ lắp đặt, cấu hình & chuyển giao', 'Gói', '1', '35.000.000', '35.000.000'],
    ],
  };

  const ehsdtSheet: SpreadsheetTemplateSheet = {
    name: 'Bang_Gia_EHSDT',
    rows: [
      ['Mã hiệu', 'Tên hàng hóa / Hạng mục', 'ĐVT', 'Khối lượng', 'Đơn giá dự thầu', 'Thành tiền'],
      ['TB-01', 'Máy chủ lưu trữ dữ liệu 2U', 'Bộ', '2', '179.000.000', '358.000.000'], // Matched
      ['TB-02', 'Thiết bị chuyển mạch Core Switch 48 cổng', 'Chiếc', '3', '41.000.000', '123.000.000'], // Qty mismatch (4 -> 3)
      ['TB-03', 'Tủ Rack 42U kèm thanh nguồn PDU', 'Tủ', '3', '17.500.000', '50.500.000'], // Math error (3 * 17.5M = 52.5M)
      // TB-04 missing
      ['TB-05', 'Phụ kiện cáp quang patch cord OM4', 'Sợi', '20', '450.000', '9.000.000'], // Extra item
    ],
  };

  const [bytesRef, bytesBid] = await Promise.all([
    buildXlsxFromSheets([ehsmtSheet]),
    buildXlsxFromSheets([ehsdtSheet]),
  ]);

  return {
    ehsmt: {
      id: 'demo-ehsmt',
      fileName: 'Tien_Luong_Moi_Thau_EHSMT.xlsx',
      format: 'xlsx',
      sizeBytes: bytesRef.byteLength,
      sheets: [ehsmtSheet],
    },
    ehsdt: {
      id: 'demo-ehsdt',
      fileName: 'Bang_Gia_Du_Thau_EHSDT.xlsx',
      format: 'xlsx',
      sizeBytes: bytesBid.byteLength,
      sheets: [ehsdtSheet],
    },
  };
}
