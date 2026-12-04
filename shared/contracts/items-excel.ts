import type { ContractLineItem } from '@/shared/contracts/schema';
import type { SpreadsheetTemplateSheet } from '@/shared/templates/template-engine';

function normalizeHeaderKey(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function parseVnNumber(raw: string | undefined, fallback = 0): number {
  if (!raw) return fallback;
  const trimmed = String(raw).trim();
  if (!trimmed) return fallback;
  // Strip currency symbols and spaces
  let cleaned = trimmed.replace(/[₫đvnd\s]/gi, '');
  // Handle Vietnamese thousands separators like 12.500.000 or 12,500,000
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(cleaned)) {
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(cleaned)) {
    cleaned = cleaned.replace(/,/g, '');
  } else if (/^\d+,\d+$/.test(cleaned)) {
    cleaned = cleaned.replace(',', '.');
  }
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : fallback;
}

function detectColumnIndices(headerRow: string[]) {
  const keys = headerRow.map(normalizeHeaderKey);
  const findIdx = (patterns: RegExp[]) =>
    keys.findIndex((k) => patterns.some((rx) => rx.test(k)));

  const nameIdx = findIdx([
    /\bten\b/,
    /hang hoa/,
    /dich vu/,
    /san pham/,
    /noi dung/,
    /hang muc/,
    /\bname\b/,
    /\bitem\b/,
    /description/,
  ]);
  const specIdx = findIdx([
    /thong so/,
    /ky thuat/,
    /mo ta/,
    /quy cach/,
    /model/,
    /cau hinh/,
    /\bspec/,
  ]);
  const unitIdx = findIdx([/dvt/, /don vi/, /\bunit\b/]);
  const qtyIdx = findIdx([/so luong/, /\bsl\b/, /\bqty\b/, /quantity/]);
  const priceIdx = findIdx([/don gia/, /\bgia\b/, /\bprice\b/, /unit price/]);

  const matchedAny =
    nameIdx >= 0 || specIdx >= 0 || unitIdx >= 0 || qtyIdx >= 0 || priceIdx >= 0;

  return {
    hasHeader: matchedAny,
    nameIdx: nameIdx >= 0 ? nameIdx : headerRow.length >= 6 ? 1 : 0,
    specIdx: specIdx >= 0 ? specIdx : headerRow.length >= 6 ? 2 : -1,
    unitIdx: unitIdx >= 0 ? unitIdx : headerRow.length >= 6 ? 3 : 1,
    qtyIdx: qtyIdx >= 0 ? qtyIdx : headerRow.length >= 6 ? 4 : 2,
    priceIdx: priceIdx >= 0 ? priceIdx : headerRow.length >= 6 ? 5 : 3,
  };
}

/**
 * Parses an `.xlsx` or `.csv` file into Contract Studio line items.
 * Dynamically imports the spreadsheet parser to keep initial bundle light.
 */
export async function parseContractItemsFromFile(file: File): Promise<ContractLineItem[]> {
  const { parseSpreadsheetFile } = await import('@/shared/excel/excel-tools');
  const loaded = await parseSpreadsheetFile(file);
  const sheet = loaded.sheets[0];
  if (!sheet || sheet.rows.length === 0) {
    throw new Error('Tệp bảng tính không có dữ liệu hàng hóa.');
  }

  const nonEmptyRows = sheet.rows.filter((r) => r.some((cell) => String(cell || '').trim() !== ''));
  if (nonEmptyRows.length === 0) {
    throw new Error('Không tìm thấy dòng dữ liệu hợp lệ trong tệp.');
  }

  const cols = detectColumnIndices(nonEmptyRows[0]);
  const dataRows = cols.hasHeader ? nonEmptyRows.slice(1) : nonEmptyRows;

  const items: ContractLineItem[] = [];
  for (const row of dataRows) {
    const rawName = String(row[cols.nameIdx] || '').trim();
    if (!rawName) continue;
    // Skip summary rows like "Tổng cộng", "Cộng trước thuế", "Thuế VAT"
    const normName = normalizeHeaderKey(rawName);
    if (
      normName.startsWith('tong cong') ||
      normName.startsWith('cong truoc thue') ||
      normName.startsWith('thue vat') ||
      normName.startsWith('thue gtgt') ||
      normName === 'tong'
    ) {
      continue;
    }

    const spec = cols.specIdx >= 0 ? String(row[cols.specIdx] || '').trim() : '';
    const unit =
      cols.unitIdx >= 0 && String(row[cols.unitIdx] || '').trim()
        ? String(row[cols.unitIdx] || '').trim()
        : 'Bộ';
    const quantity = Math.max(0, parseVnNumber(row[cols.qtyIdx], 1));
    const unitPrice = Math.max(0, parseVnNumber(row[cols.priceIdx], 0));

    items.push({
      id: `item-xls-${crypto.randomUUID().slice(0, 8)}`,
      stt: items.length + 1,
      name: rawName,
      spec,
      unit,
      quantity: quantity > 0 ? quantity : 1,
      unitPrice,
    });
  }

  if (items.length === 0) {
    throw new Error(
      'Không đọc được hạng mục nào. Hãy đảm bảo cột có tiêu đề: Tên hàng hóa, Thông số, ĐVT, Số lượng, Đơn giá.'
    );
  }
  return items;
}

/**
 * Exports Contract Studio line items to a clean `.xlsx` file (also usable as an import template).
 */
export async function exportContractItemsToXlsx(
  items: ContractLineItem[],
  contractNumber = 'hop-dong'
): Promise<{ blob: Blob; filename: string }> {
  const { exportSheetsToXlsx } = await import('@/shared/excel/excel-tools');
  const rows: string[][] = [
    [
      'STT',
      'Tên hàng hóa / dịch vụ',
      'Thông số kỹ thuật / Mô tả',
      'ĐVT',
      'Số lượng',
      'Đơn giá (VNĐ)',
      'Thành tiền (VNĐ)',
    ],
    ...items.map((it, idx) => [
      String(idx + 1),
      it.name,
      it.spec || '',
      it.unit || 'Bộ',
      String(it.quantity),
      String(it.unitPrice),
      String(Math.round(it.quantity * it.unitPrice)),
    ]),
  ];

  const sheet: SpreadsheetTemplateSheet = {
    name: 'BangGiaHangHoa',
    rows,
  };
  const blob = await exportSheetsToXlsx([sheet]);
  const safeSlug = contractNumber
    .replace(/[^a-zA-Z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  return {
    blob,
    filename: `bang-hang-hoa-${safeSlug || 'hop-dong'}.xlsx`,
  };
}
