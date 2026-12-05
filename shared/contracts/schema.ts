import { z } from 'zod';
import {
  parseVietnameseAmount,
  vietnameseCurrencyToWords,
} from '@/shared/templates/vn-number-words';

// ============================================================================
// CORE ENUMS & TYPES
// ============================================================================

export const ContractIndustrySchema = z.enum([
  'mua-sam',
  'dich-vu',
  'xay-lap',
  'tu-van',
  'nhan-su',
  'thue-tai-san',
  'tuy-chinh',
]);
export type ContractIndustry = z.infer<typeof ContractIndustrySchema>;

export const PartyRoleSchema = z.enum(['self', 'client', 'contractor']);
export type PartyRole = z.infer<typeof PartyRoleSchema>;

export const TableLayoutModeSchema = z.enum(['6-col', '7-col']);
export type TableLayoutMode = z.infer<typeof TableLayoutModeSchema>;

export const ContractDocEngineModeSchema = z.enum(['docx-xml', 'tiptap-blocks']);
export type ContractDocEngineMode = z.infer<typeof ContractDocEngineModeSchema>;

export const ContractCaseStatusSchema = z.enum(['draft', 'ready', 'exported']);
export type ContractCaseStatus = z.infer<typeof ContractCaseStatusSchema>;

// ============================================================================
// LAYER 1: MASTER DATA SCHEMAS
// ============================================================================

export const PartyProfileSchema = z.object({
  id: z.string().min(1).max(120),
  role: PartyRoleSchema.default('client'),
  name: z.string().max(260),
  shortName: z.string().max(120).optional().default(''),
  address: z.string().max(320).optional().default(''),
  taxCode: z.string().max(64).optional().default(''),
  phone: z.string().max(64).optional().default(''),
  email: z.string().max(160).optional().default(''),
  representativeName: z.string().max(160).optional().default(''),
  representativeTitle: z.string().max(160).optional().default(''),
  bankAccount: z.string().max(100).optional().default(''),
  bankName: z.string().max(240).optional().default(''),
  treasuryUnitCode: z.string().max(64).optional().default(''),
  budgetSourceCode: z.string().max(64).optional().default(''),
  programCode: z.string().max(64).optional().default(''),
  businessLicense: z.string().max(320).optional().default(''),
  additionalAttendees: z.string().max(320).optional().default(''),
  isDefaultSelf: z.boolean().optional().default(false),
  updatedAt: z.string().optional(),
});
export type PartyProfile = z.infer<typeof PartyProfileSchema>;

export const CatalogItemSchema = z.object({
  id: z.string().min(1).max(120),
  category: z.string().max(100).optional().default('Chung'),
  sku: z.string().max(80).optional().default(''),
  name: z.string().min(1).max(300),
  spec: z.string().max(1000).optional().default(''),
  unit: z.string().max(60).optional().default('Bộ'),
  defaultPrice: z.number().min(0).default(0),
  vatRate: z.number().min(0).max(100).optional().default(0),
  notes: z.string().max(500).optional().default(''),
  updatedAt: z.string().optional(),
});
export type CatalogItem = z.infer<typeof CatalogItemSchema>;

export const LegalCitationSchema = z.object({
  id: z.string().min(1).max(120),
  group: z.enum(['chung', 'du-an']).default('chung'),
  industry: ContractIndustrySchema.or(z.literal('all')).default('all'),
  text: z.string().min(1).max(600),
  enabledByDefault: z.boolean().default(true),
  applyToDocCodes: z.array(z.string()).optional(),
});
export type LegalCitation = z.infer<typeof LegalCitationSchema>;

export const ClauseBlockSchema = z.object({
  id: z.string().min(1).max(120),
  industry: ContractIndustrySchema.or(z.literal('all')).default('all'),
  variantGroup: z.string().max(60).default('compact-7'),
  order: z.number().int().min(1).default(1),
  title: z.string().min(1).max(200),
  bodyHtml: z.string().max(15000),
  enabled: z.boolean().default(true),
});
export type ClauseBlock = z.infer<typeof ClauseBlockSchema>;

// ============================================================================
// LAYER 2: CONTRACT PACK (MULTI-INDUSTRY TEMPLATE BUNDLE)
// ============================================================================

export const ContractDocTemplateSchema = z.object({
  id: z.string().min(1).max(120),
  order: z.number().int().min(1),
  code: z.string().min(1).max(60),
  shortLabel: z.string().min(1).max(60),
  title: z.string().min(1).max(200),
  fileNamePattern: z.string().min(1).max(200),
  enabledByDefault: z.boolean().default(true),
  engineMode: ContractDocEngineModeSchema.default('tiptap-blocks'),
  /** Public URL to system .docx template (e.g. /templates/contracts/.../01-....docx) */
  templateUrl: z.string().max(400).optional(),
  /** Optional custom user-uploaded .docx stored as base64 in IndexedDB */
  customDocxBase64: z.string().optional(),
  /** Document archetype used when rendering structured/tiptap mode */
  archetype: z
    .enum(['negotiation', 'contract', 'handover', 'liquidation', 'payment-08a', 'appendix'])
    .default('contract'),
});
export type ContractDocTemplate = z.infer<typeof ContractDocTemplateSchema>;

export const ContractClausePresetSchema = z.object({
  id: z.string().min(1).max(60),
  name: z.string().min(1).max(120),
  description: z.string().max(300).optional().default(''),
  clauseIds: z.array(z.string()),
});
export type ContractClausePreset = z.infer<typeof ContractClausePresetSchema>;

export const ContractPackSchema = z.object({
  id: z.string().min(1).max(120),
  slug: z.string().min(1).max(120),
  name: z.string().min(1).max(200),
  industry: ContractIndustrySchema,
  description: z.string().max(500).optional().default(''),
  isSystem: z.boolean().default(true),
  defaultRoleOfSelf: z.enum(['partyA', 'partyB']).default('partyB'),
  defaultTableLayout: TableLayoutModeSchema.default('7-col'),
  supportsTreasuryFields: z.boolean().default(false),
  demoDataUrl: z.string().max(400).optional(),
  clausePresets: z.array(ContractClausePresetSchema).default([]),
  documents: z.array(ContractDocTemplateSchema).min(1),
  updatedAt: z.string().optional(),
});
export type ContractPack = z.infer<typeof ContractPackSchema>;

// ============================================================================
// LAYER 3: CONTRACT CASE (ACTIVE WORKING DOSSIER)
// ============================================================================

export const ContractLineItemSchema = z.object({
  id: z.string().min(1).max(120),
  stt: z.number().int().min(1),
  name: z.string().max(300).default(''),
  spec: z.string().max(1000).optional().default(''),
  unit: z.string().max(60).optional().default('Bộ'),
  quantity: z.number().min(0).default(1),
  unitPrice: z.number().min(0).default(0),
});
export type ContractLineItem = z.infer<typeof ContractLineItemSchema>;

export const ContractCaseDatesSchema = z.object({
  negotiationDate: z.string().default(''), // YYYY-MM-DD
  negotiationEndTime: z.string().default('10 giờ 30 phút'),
  signDate: z.string().default(''), // YYYY-MM-DD
  signTime: z.string().default('08 giờ 30 phút'),
  durationDays: z.number().int().min(0).default(15),
  startDate: z.string().default(''), // YYYY-MM-DD
  endDate: z.string().default(''), // YYYY-MM-DD
  handoverDate: z.string().default(''), // YYYY-MM-DD
  liquidationDate: z.string().default(''), // YYYY-MM-DD
  payment08aDate: z.string().default(''), // YYYY-MM-DD
});
export type ContractCaseDates = z.infer<typeof ContractCaseDatesSchema>;

export const ContractCaseMetaSchema = z.object({
  contractNumber: z.string().max(100).default('01/2026/HĐKT-DEMO'),
  packageName: z.string().max(400).default(''),
  location: z.string().max(300).default(''),
  contractTypeLabel: z.string().max(100).default('Trọn gói'),
  paymentMethod: z.string().max(100).default('Chuyển khoản'),
  paymentTermDays: z.number().int().min(0).default(30),
  priceNote: z
    .string()
    .max(500)
    .default(
      'Giá hợp đồng là giá trọn gói, đã bao gồm thuế GTGT, chi phí vận chuyển, bốc xếp và lắp đặt hoàn thiện tận nơi.'
    ),
  advanceNote: z.string().max(300).default('Không.'),
  paidAmount: z.number().min(0).default(0),
  // Copy distribution
  copiesBbtt: z.string().max(10).default('04'),
  copiesBbttA: z.string().max(10).default('02'),
  copiesBbttB: z.string().max(10).default('02'),
  copiesContract: z.string().max(10).default('04'),
  copiesContractA: z.string().max(10).default('03'),
  copiesContractB: z.string().max(10).default('01'),
  copiesHandover: z.string().max(10).default('04'),
  copiesHandoverA: z.string().max(10).default('02'),
  copiesHandoverB: z.string().max(10).default('02'),
  copiesLiquidation: z.string().max(10).default('04'),
  copiesLiquidationEach: z.string().max(10).default('02'),
  // Treasury Form 08a fields
  form08aCode: z.string().max(60).default('DEMO-08A'),
  form08aNumber: z.string().max(60).default('01/2026'),
  prevAccumulated: z.number().min(0).default(0),
  prevAdvancePaid: z.number().min(0).default(0),
  prevDirectPaid: z.number().min(0).default(0),
  advanceBalance: z.number().min(0).default(0),
  requestAdvance: z.number().min(0).default(0),
});
export type ContractCaseMeta = z.infer<typeof ContractCaseMetaSchema>;

export const ContractCaseSchema = z.object({
  id: z.string().min(1).max(120),
  packId: z.string().min(1).max(120),
  title: z.string().min(1).max(260),
  status: ContractCaseStatusSchema.default('draft'),
  partyA: PartyProfileSchema,
  partyB: PartyProfileSchema,
  dates: ContractCaseDatesSchema,
  meta: ContractCaseMetaSchema,
  citations: z.array(LegalCitationSchema).default([]),
  items: z.array(ContractLineItemSchema).default([]),
  tableLayoutMode: TableLayoutModeSchema.default('7-col'),
  selectedClausePresetId: z.string().max(60).default('compact-7'),
  customClauses: z.array(ClauseBlockSchema).default([]),
  useCustomClausesInWord: z.boolean().default(false),
  enabledDocCodes: z.array(z.string()).default([]),
  docOverrides: z.record(z.string().max(60), z.string().max(100000)).default({}),
  createdAt: z.string(),
  updatedAt: z.string(),
  deletedAt: z.string().nullable().optional(),
});
export type ContractCase = z.infer<typeof ContractCaseSchema>;

// ============================================================================
// FORMATTING & AUTO-CALCULATION HELPERS
// ============================================================================

export function formatVnNumber(value: number): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  return safe.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export const EMPTY_CONTRACT_DATE_PARTS = {
  day: '...',
  month: '...',
  year: '......',
  full: '.../.../......',
} as const;

export function splitIsoDate(iso: string): { day: string; month: string; year: string; full: string } {
  const clean = (iso || '').trim();
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(clean);
  if (isoMatch) {
    const year = isoMatch[1];
    const month = isoMatch[2].padStart(2, '0');
    const day = isoMatch[3].padStart(2, '0');
    return { day, month, year, full: `${day}/${month}/${year}` };
  }
  const vnMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(clean);
  if (vnMatch) {
    const day = vnMatch[1].padStart(2, '0');
    const month = vnMatch[2].padStart(2, '0');
    const year = vnMatch[3];
    return { day, month, year, full: `${day}/${month}/${year}` };
  }
  return { ...EMPTY_CONTRACT_DATE_PARTS };
}

/**
 * Strips leading list markers ("-", "•", "1."), duplicate "Căn cứ" prefixes,
 * and trailing semicolons/periods so every citation renders cleanly as "- Căn cứ <text>;".
 */
export function normalizeLegalCitationLine(raw: string): string {
  let clean = String(raw || '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!clean) return '';

  let prev = '';
  while (clean !== prev) {
    prev = clean;
    clean = clean
      .replace(/^(?:[-–—•*+]\s*|\d+[.)]\s*)+/, '')
      .replace(/^căn\s+cứ(?:[\s:,-]+|$)/i, '')
      .trim();
  }

  clean = clean
    .replace(/[;,\s]+$/, '')
    .replace(/(?<!\.)\.\s*$/, '')
    .replace(/[;,\s]+$/, '')
    .trim();
  return clean;
}

/**
 * Splits a multi-line textarea value by newline and normalizes each legal citation line.
 */
export function parseLegalCitationsText(rawText: string): string[] {
  return String(rawText || '')
    .split(/\r?\n/)
    .map((line) => normalizeLegalCitationLine(line))
    .filter(Boolean);
}

/**
 * Formats a single legal citation line for display in the textarea ("- Căn cứ ...;").
 */
export function formatLegalCitationDisplayLine(raw: string): string {
  const core = normalizeLegalCitationLine(raw);
  return core ? `- Căn cứ ${core};` : '';
}

/**
 * Formats an entire multi-line legal citations textarea into crisp newline-delimited lines.
 */
export function formatLegalCitationsTextarea(rawText: string): string {
  return parseLegalCitationsText(rawText)
    .map((line) => `- Căn cứ ${line};`)
    .join('\n');
}

export function addDaysToIsoDate(iso: string, days: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((iso || '').trim());
  if (!m) return iso;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  d.setUTCDate(d.getUTCDate() + Math.max(0, Math.round(days)));
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function slugifyContractFilePart(raw: string): string {
  return (raw || 'demo')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .slice(0, 60) || 'demo';
}

export interface ComputedContractTotals {
  totalValue: number;
  totalValueFormatted: string;
  totalValueWords: string;
  paidAmount: number;
  remainingAmount: number;
  remainingFormatted: string;
  remainingWords: string;
  requestThisPeriod: number;
  requestDirect: number;
  itemRows: Array<{
    stt: string;
    ten_hang_hoa: string;
    thong_so_ky_thuat: string;
    dvt: string;
    so_luong: string;
    don_gia: string;
    thanh_tien: string;
    lineTotal: number;
  }>;
}

export function computeContractTotals(c: Pick<ContractCase, 'items' | 'meta'>): ComputedContractTotals {
  const itemRows = c.items.map((item, idx) => {
    const qty = Number.isFinite(item.quantity) ? Math.max(0, item.quantity) : 0;
    const price = Number.isFinite(item.unitPrice) ? Math.max(0, item.unitPrice) : 0;
    const lineTotal = Math.round(qty * price);
    return {
      stt: String(idx + 1),
      ten_hang_hoa: item.name || '',
      thong_so_ky_thuat: item.spec || '',
      dvt: item.unit || '',
      so_luong: formatVnNumber(qty),
      don_gia: formatVnNumber(price),
      thanh_tien: formatVnNumber(lineTotal),
      lineTotal,
    };
  });

  const totalValue = itemRows.reduce((sum, row) => sum + row.lineTotal, 0);
  const paidAmount = Math.max(0, Math.round(c.meta.paidAmount || 0));
  const remainingAmount = Math.max(0, totalValue - paidAmount);
  const requestAdvance = Math.max(0, Math.round(c.meta.requestAdvance || 0));
  const requestThisPeriod = remainingAmount;
  const requestDirect = Math.max(0, requestThisPeriod - requestAdvance);

  return {
    totalValue,
    totalValueFormatted: formatVnNumber(totalValue),
    totalValueWords: vietnameseCurrencyToWords(totalValue),
    paidAmount,
    remainingAmount,
    remainingFormatted: formatVnNumber(remainingAmount),
    remainingWords: vietnameseCurrencyToWords(remainingAmount),
    requestThisPeriod,
    requestDirect,
    itemRows,
  };
}

export interface ContractRenderPayload {
  scalars: Record<string, string>;
  can_cu: Array<{ noi_dung_can_cu: string }>;
  items: Array<{
    stt: string;
    ten_hang_hoa: string;
    thong_so_ky_thuat: string;
    dvt: string;
    so_luong: string;
    don_gia: string;
    thanh_tien: string;
  }>;
  tableLayoutMode: TableLayoutMode;
  clauses: ClauseBlock[];
}

/**
 * Converts a ContractCase into the exact flat scalar + loop payload matching
 * both `public/templates/contracts/.../demo-data.json` and structured renderers.
 */
export function buildContractRenderPayload(contractCase: ContractCase): ContractRenderPayload {
  const totals = computeContractTotals(contractCase);
  const bbtt = splitIsoDate(contractCase.dates.negotiationDate);
  const sign = splitIsoDate(contractCase.dates.signDate);
  const start = splitIsoDate(contractCase.dates.startDate);
  const end = splitIsoDate(contractCase.dates.endDate);
  const bbnt = splitIsoDate(contractCase.dates.handoverDate);
  const tl = splitIsoDate(contractCase.dates.liquidationDate);
  const m08 = splitIsoDate(contractCase.dates.payment08aDate);

  const scalars: Record<string, string> = {
    ten_goi_thau: contractCase.meta.packageName || contractCase.title,
    so_hop_dong: contractCase.meta.contractNumber,
    so_hop_dong_slug: slugifyContractFilePart(contractCase.meta.contractNumber),
    dia_diem_thuc_hien: contractCase.meta.location || contractCase.partyA.address || '',
    thoi_gian_thuc_hien_ngay: String(contractCase.dates.durationDays ?? 15),
    ngay_bat_dau_full: start.full,
    ngay_hoan_thanh_full: end.full,
    ngay_bbtt_ngay: bbtt.day,
    ngay_bbtt_thang: bbtt.month,
    ngay_bbtt_nam: bbtt.year,
    ngay_bbtt_full: bbtt.full,
    gio_ket_thuc_bbtt: contractCase.dates.negotiationEndTime || '10 giờ 30 phút',
    gio_ky_hop_dong: contractCase.dates.signTime || '08 giờ 30 phút',
    ngay_ky_ngay: sign.day,
    ngay_ky_thang: sign.month,
    ngay_ky_nam: sign.year,
    ngay_ky_full: sign.full,
    ngay_bbnt_ngay: bbnt.day,
    ngay_bbnt_thang: bbnt.month,
    ngay_bbnt_nam: bbnt.year,
    ngay_bbnt_full: bbnt.full,
    ngay_thanh_ly_ngay: tl.day,
    ngay_thanh_ly_thang: tl.month,
    ngay_thanh_ly_nam: tl.year,
    ngay_thanh_ly_full: tl.full,
    ngay_08a_ngay: m08.day,
    ngay_08a_thang: m08.month,
    ngay_08a_nam: m08.year,
    ngay_08a_full: m08.full,

    ben_a_ten: contractCase.partyA.name,
    ben_a_ten_upper: (contractCase.partyA.name || '').toLocaleUpperCase('vi-VN'),
    ben_a_dia_chi: contractCase.partyA.address || '',
    ben_a_mst: contractCase.partyA.taxCode || '',
    ben_a_dai_dien: contractCase.partyA.representativeName || '',
    ben_a_chuc_vu: contractCase.partyA.representativeTitle || '',
    ben_a_chuc_vu_upper: (contractCase.partyA.representativeTitle || '').toLocaleUpperCase('vi-VN'),
    ben_a_dien_thoai: contractCase.partyA.phone || '',
    ben_a_stk: contractCase.partyA.bankAccount || '',
    ben_a_ngan_hang: contractCase.partyA.bankName || '',

    ben_b_ten: contractCase.partyB.name,
    ben_b_ten_upper: (contractCase.partyB.name || '').toLocaleUpperCase('vi-VN'),
    ben_b_dia_chi: contractCase.partyB.address || '',
    ben_b_mst: contractCase.partyB.taxCode || '',
    ben_b_dai_dien: contractCase.partyB.representativeName || '',
    ben_b_chuc_vu: contractCase.partyB.representativeTitle || '',
    ben_b_chuc_vu_upper: (contractCase.partyB.representativeTitle || '').toLocaleUpperCase('vi-VN'),
    ben_b_dien_thoai: contractCase.partyB.phone || '',
    ben_b_stk: contractCase.partyB.bankAccount || '',
    ben_b_ngan_hang: contractCase.partyB.bankName || '',
    ben_b_gpkd: contractCase.partyB.businessLicense || '',
    ben_b_thanh_phan_tham_gia:
      contractCase.partyB.additionalAttendees ||
      `${contractCase.partyB.representativeName || 'Đại diện Bên B'} — ${contractCase.partyB.representativeTitle || 'Phụ trách thực hiện'}`,

    tong_gia_tri: totals.totalValueFormatted,
    tong_gia_tri_bang_chu: totals.totalValueWords,
    ghi_chu_gia_hop_dong: contractCase.meta.priceNote,
    tam_ung_mo_ta: contractCase.meta.advanceNote,
    phuong_thuc_thanh_toan: contractCase.meta.paymentMethod,
    hinh_thuc_hop_dong: contractCase.meta.contractTypeLabel,
    thoi_han_thanh_toan_ngay: String(contractCase.meta.paymentTermDays ?? 30),
    da_thanh_toan: formatVnNumber(totals.paidAmount),
    con_phai_thanh_toan: totals.remainingFormatted,
    con_phai_thanh_toan_bang_chu: totals.remainingWords,

    so_ban_bbtt: contractCase.meta.copiesBbtt,
    so_ban_bbtt_ben_a: contractCase.meta.copiesBbttA,
    so_ban_bbtt_ben_b: contractCase.meta.copiesBbttB,
    so_ban_hop_dong: contractCase.meta.copiesContract,
    so_ban_hop_dong_ben_a: contractCase.meta.copiesContractA,
    so_ban_hop_dong_ben_b: contractCase.meta.copiesContractB,
    so_ban_bbnt: contractCase.meta.copiesHandover,
    so_ban_bbnt_ben_a: contractCase.meta.copiesHandoverA,
    so_ban_bbnt_ben_b: contractCase.meta.copiesHandoverB,
    so_ban_thanh_ly: contractCase.meta.copiesLiquidation,
    so_ban_thanh_ly_moi_ben: contractCase.meta.copiesLiquidationEach,

    mau_08a_ma_hieu: contractCase.meta.form08aCode,
    mau_08a_so: contractCase.meta.form08aNumber,
    ma_don_vi_kbnn: contractCase.partyA.treasuryUnitCode || '1000001',
    ma_nguon_ns: contractCase.partyA.budgetSourceCode || '12',
    ma_ctmtqg: contractCase.partyA.programCode || '00001',
    luy_ke_ky_truoc: formatVnNumber(contractCase.meta.prevAccumulated || 0),
    thanh_toan_tam_ung_ky_truoc: formatVnNumber(contractCase.meta.prevAdvancePaid || 0),
    thanh_toan_truc_tiep_ky_truoc: formatVnNumber(contractCase.meta.prevDirectPaid || 0),
    so_du_tam_ung: formatVnNumber(contractCase.meta.advanceBalance || 0),
    de_nghi_thanh_toan_ky_nay: formatVnNumber(totals.requestThisPeriod),
    de_nghi_tam_ung: formatVnNumber(contractCase.meta.requestAdvance || 0),
    de_nghi_truc_tiep: formatVnNumber(totals.requestDirect),
  };

  const can_cu = contractCase.citations
    .filter((cit) => cit.enabledByDefault)
    .map((cit) => normalizeLegalCitationLine(cit.text))
    .filter(Boolean)
    .map((noi_dung_can_cu) => ({ noi_dung_can_cu }));

  const items = totals.itemRows.map((r) => ({
    stt: r.stt,
    ten_hang_hoa: r.ten_hang_hoa,
    thong_so_ky_thuat: r.thong_so_ky_thuat,
    dvt: r.dvt,
    so_luong: r.so_luong,
    don_gia: r.don_gia,
    thanh_tien: r.thanh_tien,
  }));

  return {
    scalars,
    can_cu,
    items,
    tableLayoutMode: contractCase.tableLayoutMode,
    clauses: contractCase.customClauses.filter((cl) => cl.enabled).sort((a, b) => a.order - b.order),
  };
}

/**
 * Helper to import numeric strings safely from TSV/CSV/Excel rows.
 */
export function parseContractNumberInput(raw: string | number): number {
  const parsed = parseVietnameseAmount(raw);
  return parsed !== null && parsed >= 0 ? parsed : 0;
}
