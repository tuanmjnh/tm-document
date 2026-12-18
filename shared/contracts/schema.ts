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

export const ContractDateFormatSchema = z.enum(['dd/mm/yyyy', 'mm/dd/yyyy', 'yyyy-mm-dd']);
export type ContractDateFormat = z.infer<typeof ContractDateFormatSchema>;

export const ContractCurrencyCodeSchema = z.enum(['VND', 'USD', 'EUR', 'JPY', 'CUSTOM']);
export type ContractCurrencyCode = z.infer<typeof ContractCurrencyCodeSchema>;

export const ContractNumberFormatSchema = z.enum([
  'auto',
  'comma-dot',
  'dot-comma',
  'space-comma',
]);
export type ContractNumberFormat = z.infer<typeof ContractNumberFormatSchema>;

export interface ContractNumberFormatMeta {
  id: ContractNumberFormat;
  labelVi: string;
  labelEn: string;
  thousandsSep: '.' | ',' | ' ';
  decimalSep: ',' | '.';
}

export const CONTRACT_NUMBER_FORMAT_OPTIONS: ContractNumberFormatMeta[] = [
  {
    id: 'comma-dot',
    labelVi: '50,000,000.50 — Phẩy (,) ngăn 3 số, Chấm (.) thập phân',
    labelEn: '50,000,000.50 — Comma (,) thousands, Dot (.) decimal',
    thousandsSep: ',',
    decimalSep: '.',
  },
  {
    id: 'dot-comma',
    labelVi: '50.000.000,50 — Chấm (.) ngăn 3 số, Phẩy (,) thập phân',
    labelEn: '50.000.000,50 — Dot (.) thousands, Comma (,) decimal',
    thousandsSep: '.',
    decimalSep: ',',
  },
  {
    id: 'space-comma',
    labelVi: '50 000 000,50 — Khoảng trắng ngăn 3 số, Phẩy (,) thập phân',
    labelEn: '50 000 000,50 — Space thousands, Comma (,) decimal',
    thousandsSep: ' ',
    decimalSep: ',',
  },
  {
    id: 'auto',
    labelVi: 'Tự động theo loại tiền tệ (VNĐ: 50.000.000 · USD: 2,500.50)',
    labelEn: 'Auto by currency (VND: dot/comma · USD: comma/dot)',
    thousandsSep: '.',
    decimalSep: ',',
  },
];

export interface ContractCurrencyPreset {
  code: ContractCurrencyCode;
  labelVi: string;
  labelEn: string;
  unitLabel: string;
  shortSymbol: string;
  wordUnit: string;
  decimals: number;
  thousandsSep: '.' | ',' | ' ';
  decimalSep: ',' | '.';
}

export const CONTRACT_CURRENCY_PRESETS: Record<ContractCurrencyCode, ContractCurrencyPreset> = {
  VND: {
    code: 'VND',
    labelVi: 'VNĐ (Việt Nam Đồng)',
    labelEn: 'VND (Vietnamese Dong)',
    unitLabel: 'đồng',
    shortSymbol: 'đ',
    wordUnit: 'đồng',
    decimals: 0,
    thousandsSep: '.',
    decimalSep: ',',
  },
  USD: {
    code: 'USD',
    labelVi: 'USD (Đô la Mỹ)',
    labelEn: 'USD (US Dollar)',
    unitLabel: 'USD',
    shortSymbol: '$',
    wordUnit: 'đô la Mỹ',
    decimals: 2,
    thousandsSep: ',',
    decimalSep: '.',
  },
  EUR: {
    code: 'EUR',
    labelVi: 'EUR (Euro)',
    labelEn: 'EUR (Euro)',
    unitLabel: 'EUR',
    shortSymbol: '€',
    wordUnit: 'euro',
    decimals: 2,
    thousandsSep: '.',
    decimalSep: ',',
  },
  JPY: {
    code: 'JPY',
    labelVi: 'JPY (Yên Nhật)',
    labelEn: 'JPY (Japanese Yen)',
    unitLabel: 'JPY',
    shortSymbol: '¥',
    wordUnit: 'yên Nhật',
    decimals: 0,
    thousandsSep: ',',
    decimalSep: '.',
  },
  CUSTOM: {
    code: 'CUSTOM',
    labelVi: 'Tiền tệ tùy chỉnh...',
    labelEn: 'Custom Currency...',
    unitLabel: 'đồng',
    shortSymbol: 'đ',
    wordUnit: 'đồng',
    decimals: 2,
    thousandsSep: '.',
    decimalSep: ',',
  },
};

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
  // Date format, Number format & Currency settings
  dateFormat: ContractDateFormatSchema.default('dd/mm/yyyy'),
  numberFormat: ContractNumberFormatSchema.default('auto'),
  currencyCode: ContractCurrencyCodeSchema.default('VND'),
  currencyUnitLabel: z.string().max(40).default('đồng'),
  currencyShortSymbol: z.string().max(20).default('đ'),
  currencyWordUnit: z.string().max(60).default('đồng'),
});
export type ContractCaseMeta = z.infer<typeof ContractCaseMetaSchema>;

export const ContractPaymentMilestoneSchema = z.object({
  id: z.string().min(1).max(120),
  title: z.string().min(1).max(200),
  stageType: z.enum(['advance', 'installment', 'acceptance', 'warranty']).default('installment'),
  percent: z.number().min(0).max(100).default(0),
  amount: z.number().min(0).default(0),
  dueDate: z.string().max(32).default(''),
  paidDate: z.string().max(32).default(''),
  status: z.enum(['planned', 'invoiced', 'paid']).default('planned'),
  note: z.string().max(300).default(''),
});
export type ContractPaymentMilestone = z.infer<typeof ContractPaymentMilestoneSchema>;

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
  paymentMilestones: z.array(ContractPaymentMilestoneSchema).optional(),
  warrantyMonths: z.number().int().min(0).max(120).optional(),
  warrantyEndDate: z.string().max(32).optional(),
  parentCaseId: z.string().max(120).optional(),
  adjustmentOriginalTotal: z.number().min(0).optional(),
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

export function resolveCurrencyConfig(
  meta?: Partial<
    Pick<
      ContractCaseMeta,
      | 'numberFormat'
      | 'currencyCode'
      | 'currencyUnitLabel'
      | 'currencyShortSymbol'
      | 'currencyWordUnit'
    >
  >
): ContractCurrencyPreset {
  const code: ContractCurrencyCode =
    meta?.currencyCode && meta.currencyCode in CONTRACT_CURRENCY_PRESETS
      ? meta.currencyCode
      : 'VND';
  const preset = CONTRACT_CURRENCY_PRESETS[code];

  const numFmt: ContractNumberFormat = meta?.numberFormat || 'auto';
  let thousandsSep: '.' | ',' | ' ' = preset.thousandsSep;
  let decimalSep: ',' | '.' = preset.decimalSep;
  if (numFmt === 'comma-dot') {
    thousandsSep = ',';
    decimalSep = '.';
  } else if (numFmt === 'dot-comma') {
    thousandsSep = '.';
    decimalSep = ',';
  } else if (numFmt === 'space-comma') {
    thousandsSep = ' ';
    decimalSep = ',';
  }

  return {
    ...preset,
    thousandsSep,
    decimalSep,
    unitLabel: meta?.currencyUnitLabel?.trim() || preset.unitLabel,
    shortSymbol: meta?.currencyShortSymbol?.trim() || preset.shortSymbol,
    wordUnit:
      meta?.currencyWordUnit?.trim() ||
      (code === 'CUSTOM' ? meta?.currencyUnitLabel?.trim() : undefined) ||
      preset.wordUnit,
  };
}

export function formatNumberWithSeparators(
  value: number,
  thousandsSep: '.' | ',' | ' ',
  decimalSep: ',' | '.',
  maxDecimals = 2
): string {
  const safe = Number.isFinite(value) ? value : 0;
  const scale = Math.pow(10, maxDecimals);
  const rounded = maxDecimals > 0 ? Math.round(safe * scale) / scale : Math.round(safe);
  const isNeg = rounded < 0;
  const abs = Math.abs(rounded);
  const fixed = maxDecimals > 0 ? abs.toFixed(maxDecimals) : String(abs);
  const [intPart, decPart] = fixed.split('.');
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, thousandsSep);

  if (maxDecimals > 0 && decPart && Number(decPart) > 0) {
    const trimmedDec = decPart.replace(/0+$/, '');
    return `${isNeg ? '-' : ''}${formattedInt}${decimalSep}${trimmedDec}`;
  }
  return `${isNeg ? '-' : ''}${formattedInt}`;
}

export function formatContractMoney(
  value: number,
  meta?: Partial<
    Pick<
      ContractCaseMeta,
      | 'numberFormat'
      | 'currencyCode'
      | 'currencyUnitLabel'
      | 'currencyShortSymbol'
      | 'currencyWordUnit'
    >
  >
): string {
  const cfg = resolveCurrencyConfig(meta);
  return formatNumberWithSeparators(value, cfg.thousandsSep, cfg.decimalSep, cfg.decimals);
}

export function formatContractQuantity(
  value: number,
  meta?: Partial<
    Pick<
      ContractCaseMeta,
      | 'numberFormat'
      | 'currencyCode'
      | 'currencyUnitLabel'
      | 'currencyShortSymbol'
      | 'currencyWordUnit'
    >
  >
): string {
  const cfg = resolveCurrencyConfig(meta);
  return formatNumberWithSeparators(value, cfg.thousandsSep, cfg.decimalSep, 2);
}

export function formatContractCurrencyWords(
  value: number,
  meta?: Partial<
    Pick<
      ContractCaseMeta,
      | 'numberFormat'
      | 'currencyCode'
      | 'currencyUnitLabel'
      | 'currencyShortSymbol'
      | 'currencyWordUnit'
    >
  >
): string {
  const cfg = resolveCurrencyConfig(meta);
  const safe = Number.isFinite(value) ? value : 0;
  if (cfg.decimals > 0) {
    const rounded = Math.round(safe * 100) / 100;
    const intPart = Math.trunc(rounded);
    const cents = Math.round((Math.abs(rounded) - Math.abs(intPart)) * 100);
    const mainWords = vietnameseCurrencyToWords(intPart, cfg.wordUnit);
    if (cents > 0) {
      const centUnit = cfg.code === 'EUR' ? 'xu euro' : 'xu';
      const centPhrase = vietnameseCurrencyToWords(cents, centUnit);
      return `${mainWords} lẻ ${centPhrase.charAt(0).toLowerCase()}${centPhrase.slice(1)}`;
    }
    return mainWords;
  }
  return vietnameseCurrencyToWords(Math.round(safe), cfg.wordUnit);
}

export const EMPTY_CONTRACT_DATE_PARTS = {
  day: '...',
  month: '...',
  year: '...',
  full: '.../.../...',
} as const;

export function getEmptyDateFullByFormat(format: ContractDateFormat = 'dd/mm/yyyy'): string {
  return format === 'yyyy-mm-dd' ? '...-...-...' : '.../.../...';
}

function cleanDatePartToken(raw: string | undefined, maxLen: number): string {
  const digits = String(raw || '').replace(/[^\d]/g, '').slice(0, maxLen);
  if (!digits) return '';
  if (maxLen === 2) return digits.padStart(2, '0');
  return digits;
}

/**
 * Parses full or partial date strings (ISO `YYYY-MM-DD`, canonical partial `YYYY-MM-...`,
 * slash formats `DD/MM/YYYY`, `.../MM/YYYY`, `MM/YYYY`, or standalone 4-digit year `YYYY`).
 * Empty/unentered segments return `""`.
 */
export function parseContractDateParts(
  raw: string,
  inputFormat: ContractDateFormat = 'dd/mm/yyyy'
): { day: string; month: string; year: string } {
  const clean = (raw || '').trim();
  if (!clean) return { day: '', month: '', year: '' };

  // Canonical ISO or partial ISO with hyphen: YYYY-MM-DD, 2026-12-..., ...-12-05, 2026--
  if (clean.includes('-')) {
    const parts = clean.split('-').map((s) => s.trim());
    if (parts.length === 3) {
      const p0Digits = parts[0].replace(/[^\d]/g, '');
      const p2Digits = parts[2].replace(/[^\d]/g, '');
      const isYmd =
        p0Digits.length === 4 ||
        (parts[0] === '...' && p2Digits.length <= 2) ||
        parts[0] === '......' ||
        parts[0] === '....';
      if (isYmd) {
        return {
          year: cleanDatePartToken(parts[0], 4),
          month: cleanDatePartToken(parts[1], 2),
          day: cleanDatePartToken(parts[2], 2),
        };
      }
      // Fallback: DD-MM-YYYY or MM-DD-YYYY
      const d = cleanDatePartToken(inputFormat === 'mm/dd/yyyy' ? parts[1] : parts[0], 2);
      const m = cleanDatePartToken(inputFormat === 'mm/dd/yyyy' ? parts[0] : parts[1], 2);
      const y = cleanDatePartToken(parts[2], 4);
      return { day: d, month: m, year: y };
    }
  }

  // Slash formats: DD/MM/YYYY, MM/DD/YYYY, .../MM/YYYY, MM/YYYY
  if (clean.includes('/')) {
    const parts = clean.split('/').map((s) => s.trim());
    if (parts.length === 3) {
      if (inputFormat === 'mm/dd/yyyy') {
        return {
          month: cleanDatePartToken(parts[0], 2),
          day: cleanDatePartToken(parts[1], 2),
          year: cleanDatePartToken(parts[2], 4),
        };
      }
      return {
        day: cleanDatePartToken(parts[0], 2),
        month: cleanDatePartToken(parts[1], 2),
        year: cleanDatePartToken(parts[2], 4),
      };
    }
    if (parts.length === 2) {
      // MM/YYYY
      return {
        day: '',
        month: cleanDatePartToken(parts[0], 2),
        year: cleanDatePartToken(parts[1], 4),
      };
    }
  }

  // Year only (e.g. "2026")
  if (/^\d{4}$/.test(clean)) {
    return { day: '', month: '', year: clean };
  }

  return { day: '', month: '', year: '' };
}

/**
 * Serializes `{ day, month, year }` into canonical storage (`""`, `YYYY-MM-DD`, or `YYYY-MM-...`).
 */
export function serializeContractDateParts(parts: {
  day?: string;
  month?: string;
  year?: string;
}): string {
  const d = String(parts.day || '').replace(/[^\d]/g, '').slice(0, 2);
  const m = String(parts.month || '').replace(/[^\d]/g, '').slice(0, 2);
  const y = String(parts.year || '').replace(/[^\d]/g, '').slice(0, 4);

  if (!d && !m && !y) return '';
  if (d && m && y.length === 4) {
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  return `${y || '...'}-${m ? m.padStart(2, '0') : '...'}-${d ? d.padStart(2, '0') : '...'}`;
}

export function splitIsoDate(
  iso: string,
  format: ContractDateFormat = 'dd/mm/yyyy'
): { day: string; month: string; year: string; full: string } {
  const parsed = parseContractDateParts(iso, format);
  const day = parsed.day || '...';
  const month = parsed.month || '...';
  const year = parsed.year || '...';

  let full = `${day}/${month}/${year}`;
  if (format === 'mm/dd/yyyy') {
    full = `${month}/${day}/${year}`;
  } else if (format === 'yyyy-mm-dd') {
    full = `${year}-${month}-${day}`;
  }
  return { day, month, year, full };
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
  const parsed = parseContractDateParts(iso);
  if (!parsed.day || !parsed.month || parsed.year.length !== 4) return iso;
  const d = new Date(
    Date.UTC(Number(parsed.year), Number(parsed.month) - 1, Number(parsed.day))
  );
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
  currencyCode: ContractCurrencyCode;
  numberFormat: ContractNumberFormat;
  currencyUnitLabel: string;
  currencyShortSymbol: string;
  currencyWordUnit: string;
  currencyDecimals: number;
  thousandsSep: '.' | ',' | ' ';
  decimalSep: ',' | '.';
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
  const currencyCfg = resolveCurrencyConfig(c.meta);
  const scale = Math.pow(10, currencyCfg.decimals);
  const roundAmt = (n: number) =>
    currencyCfg.decimals > 0 ? Math.round(n * scale) / scale : Math.round(n);

  const itemRows = c.items.map((item, idx) => {
    const qty = Number.isFinite(item.quantity) ? Math.max(0, item.quantity) : 0;
    const price = Number.isFinite(item.unitPrice) ? Math.max(0, item.unitPrice) : 0;
    const lineTotal = roundAmt(qty * price);
    return {
      stt: String(idx + 1),
      ten_hang_hoa: item.name || '',
      thong_so_ky_thuat: item.spec || '',
      dvt: item.unit || '',
      so_luong: formatContractQuantity(qty, c.meta),
      don_gia: formatContractMoney(price, c.meta),
      thanh_tien: formatContractMoney(lineTotal, c.meta),
      lineTotal,
    };
  });

  const totalValue = roundAmt(itemRows.reduce((sum, row) => sum + row.lineTotal, 0));
  const paidAmount = roundAmt(Math.max(0, c.meta.paidAmount || 0));
  const remainingAmount = roundAmt(Math.max(0, totalValue - paidAmount));
  const requestAdvance = roundAmt(Math.max(0, c.meta.requestAdvance || 0));
  const requestThisPeriod = remainingAmount;
  const requestDirect = roundAmt(Math.max(0, requestThisPeriod - requestAdvance));

  return {
    totalValue,
    totalValueFormatted: formatContractMoney(totalValue, c.meta),
    totalValueWords: formatContractCurrencyWords(totalValue, c.meta),
    paidAmount,
    remainingAmount,
    remainingFormatted: formatContractMoney(remainingAmount, c.meta),
    remainingWords: formatContractCurrencyWords(remainingAmount, c.meta),
    requestThisPeriod,
    requestDirect,
    currencyCode: currencyCfg.code,
    numberFormat: c.meta.numberFormat || 'auto',
    currencyUnitLabel: currencyCfg.unitLabel,
    currencyShortSymbol: currencyCfg.shortSymbol,
    currencyWordUnit: currencyCfg.wordUnit,
    currencyDecimals: currencyCfg.decimals,
    thousandsSep: currencyCfg.thousandsSep,
    decimalSep: currencyCfg.decimalSep,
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
  const dateFormat: ContractDateFormat = contractCase.meta.dateFormat || 'dd/mm/yyyy';
  const bbtt = splitIsoDate(contractCase.dates.negotiationDate, dateFormat);
  const sign = splitIsoDate(contractCase.dates.signDate, dateFormat);
  const start = splitIsoDate(contractCase.dates.startDate, dateFormat);
  const end = splitIsoDate(contractCase.dates.endDate, dateFormat);
  const bbnt = splitIsoDate(contractCase.dates.handoverDate, dateFormat);
  const tl = splitIsoDate(contractCase.dates.liquidationDate, dateFormat);
  const m08 = splitIsoDate(contractCase.dates.payment08aDate, dateFormat);

  const scalars: Record<string, string> = {
    ten_goi_thau: contractCase.meta.packageName || contractCase.title,
    so_hop_dong: contractCase.meta.contractNumber,
    so_hop_dong_slug: slugifyContractFilePart(contractCase.meta.contractNumber),
    dia_diem_thuc_hien: contractCase.meta.location || contractCase.partyA.address || '',
    thoi_gian_thuc_hien_ngay: String(contractCase.dates.durationDays ?? 15),
    dinh_dang_ngay: dateFormat,
    dinh_dang_so: contractCase.meta.numberFormat || 'auto',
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

    ma_tien_te: totals.currencyCode,
    don_vi_tien_te: totals.currencyUnitLabel,
    ky_hieu_tien_te: totals.currencyShortSymbol,
    tong_gia_tri: totals.totalValueFormatted,
    tong_gia_tri_bang_chu: totals.totalValueWords,
    ghi_chu_gia_hop_dong: contractCase.meta.priceNote,
    tam_ung_mo_ta: contractCase.meta.advanceNote,
    phuong_thuc_thanh_toan: contractCase.meta.paymentMethod,
    hinh_thuc_hop_dong: contractCase.meta.contractTypeLabel,
    thoi_han_thanh_toan_ngay: String(contractCase.meta.paymentTermDays ?? 30),
    da_thanh_toan: formatContractMoney(totals.paidAmount, contractCase.meta),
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
    luy_ke_ky_truoc: formatContractMoney(contractCase.meta.prevAccumulated || 0, contractCase.meta),
    thanh_toan_tam_ung_ky_truoc: formatContractMoney(
      contractCase.meta.prevAdvancePaid || 0,
      contractCase.meta
    ),
    thanh_toan_truc_tiep_ky_truoc: formatContractMoney(
      contractCase.meta.prevDirectPaid || 0,
      contractCase.meta
    ),
    so_du_tam_ung: formatContractMoney(contractCase.meta.advanceBalance || 0, contractCase.meta),
    de_nghi_thanh_toan_ky_nay: formatContractMoney(totals.requestThisPeriod, contractCase.meta),
    de_nghi_tam_ung: formatContractMoney(contractCase.meta.requestAdvance || 0, contractCase.meta),
    de_nghi_truc_tiep: formatContractMoney(totals.requestDirect, contractCase.meta),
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
export function parseContractNumberInput(
  raw: string | number,
  allowDecimals = false,
  preferredFormat: ContractNumberFormat = 'auto'
): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? raw : 0;
  }
  const str = String(raw || '').trim();
  if (!str) return 0;
  if (allowDecimals) {
    let cleaned = str.replace(/[^\d.,]/g, '');
    if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(cleaned)) {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(cleaned)) {
      cleaned = cleaned.replace(/,/g, '');
    } else if (preferredFormat === 'comma-dot') {
      if (cleaned.includes('.') && cleaned.includes(',')) {
        cleaned = cleaned.replace(/,/g, '');
      } else if (/^\d{1,3}(,\d{3})+$/.test(cleaned)) {
        cleaned = cleaned.replace(/,/g, '');
      } else if (/^\d+,\d{1,2}$/.test(cleaned)) {
        cleaned = cleaned.replace(',', '.');
      } else {
        cleaned = cleaned.replace(/,/g, '');
      }
    } else if (preferredFormat === 'dot-comma' || preferredFormat === 'space-comma') {
      if (cleaned.includes(',') && cleaned.includes('.')) {
        cleaned = cleaned.replace(/\./g, '').replace(',', '.');
      } else if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
        cleaned = cleaned.replace(/\./g, '');
      } else if (cleaned.includes(',')) {
        cleaned = cleaned.replace(',', '.');
      }
    } else if (/^\d+,\d{1,2}$/.test(cleaned)) {
      cleaned = cleaned.replace(',', '.');
    } else if (cleaned.includes(',') && !cleaned.includes('.')) {
      cleaned = cleaned.replace(/,/g, '');
    }
    const num = Number(cleaned);
    return Number.isFinite(num) && num >= 0 ? Math.round(num * 100) / 100 : 0;
  }
  const parsed = parseVietnameseAmount(raw);
  return parsed !== null && parsed >= 0 ? parsed : 0;
}

// ============================================================================
// SETTLEMENT, DISBURSEMENT & WARRANTY HELPERS
// ============================================================================

export interface ContractSettlementSummary {
  totalValue: number;
  paidAmount: number;
  invoicedAmount: number;
  remainingAmount: number;
  paidPercent: number;
  milestoneCount: number;
  overdueCount: number;
  warrantyEndDate?: string;
  adjustmentDelta: number | null;
  adjustmentDeltaPct: number | null;
}

export function buildDefaultContractMilestones(
  totalValue: number,
  dates?: { startDate?: string; handoverDate?: string; liquidationDate?: string }
): ContractPaymentMilestone[] {
  const safeTotal = Math.max(0, totalValue);
  const advanceAmt = Math.round(safeTotal * 0.3);
  const acceptAmt = Math.round(safeTotal * 0.5);
  const finalAmt = Math.max(0, safeTotal - advanceAmt - acceptAmt);

  return [
    {
      id: `ms-adv-${Date.now()}`,
      title: 'Đợt 1: Tạm ứng hợp đồng (30%)',
      stageType: 'advance',
      percent: 30,
      amount: advanceAmt,
      dueDate: dates?.startDate || '',
      paidDate: '',
      status: 'planned',
      note: 'Kèm bảo lãnh tạm ứng nếu giá trị vượt mức quy định',
    },
    {
      id: `ms-acc-${Date.now() + 1}`,
      title: 'Đợt 2: Nghiệm thu bàn giao (50%)',
      stageType: 'acceptance',
      percent: 50,
      amount: acceptAmt,
      dueDate: dates?.handoverDate || '',
      paidDate: '',
      status: 'planned',
      note: 'Xuất hóa đơn GTGT + Biên bản nghiệm thu bàn giao',
    },
    {
      id: `ms-fin-${Date.now() + 2}`,
      title: 'Đợt 3: Quyết toán & Thanh lý (20%)',
      stageType: 'warranty',
      percent: 20,
      amount: finalAmt,
      dueDate: dates?.liquidationDate || '',
      paidDate: '',
      status: 'planned',
      note: 'Giữ lại hoặc phát hành bảo lãnh bảo hành (thường 12 tháng)',
    },
  ];
}

export function computeContractSettlementSummary(
  contractCase: Pick<
    ContractCase,
    'items' | 'meta' | 'dates' | 'paymentMilestones' | 'warrantyMonths' | 'warrantyEndDate' | 'adjustmentOriginalTotal'
  >
): ContractSettlementSummary {
  const totals = computeContractTotals(contractCase);
  const milestones = contractCase.paymentMilestones || [];
  const todayIso = new Date().toISOString().slice(0, 10);

  const milestonePaid = milestones
    .filter((m) => m.status === 'paid')
    .reduce((s, m) => s + Math.max(0, m.amount || 0), 0);
  const invoicedAmount = milestones
    .filter((m) => m.status === 'invoiced')
    .reduce((s, m) => s + Math.max(0, m.amount || 0), 0);

  const paidAmount =
    milestones.length > 0 ? milestonePaid : Math.max(0, contractCase.meta.paidAmount || 0);
  const remainingAmount = Math.max(0, totals.totalValue - paidAmount);
  const paidPercent =
    totals.totalValue > 0 ? Math.min(100, Math.round((paidAmount / totals.totalValue) * 100)) : 0;

  const overdueCount = milestones.filter(
    (m) => m.status !== 'paid' && Boolean(m.dueDate) && m.dueDate < todayIso
  ).length;

  let warrantyEndDate = contractCase.warrantyEndDate;
  if (!warrantyEndDate && contractCase.warrantyMonths && contractCase.warrantyMonths > 0) {
    const baseDate = contractCase.dates.handoverDate || contractCase.dates.signDate;
    if (baseDate) {
      warrantyEndDate = addDaysToIsoDate(baseDate, contractCase.warrantyMonths * 30);
    }
  }

  let adjustmentDelta: number | null = null;
  let adjustmentDeltaPct: number | null = null;
  if (typeof contractCase.adjustmentOriginalTotal === 'number') {
    adjustmentDelta = totals.totalValue - contractCase.adjustmentOriginalTotal;
    adjustmentDeltaPct =
      contractCase.adjustmentOriginalTotal > 0
        ? Number(((adjustmentDelta / contractCase.adjustmentOriginalTotal) * 100).toFixed(2))
        : 0;
  }

  return {
    totalValue: totals.totalValue,
    paidAmount,
    invoicedAmount,
    remainingAmount,
    paidPercent,
    milestoneCount: milestones.length,
    overdueCount,
    warrantyEndDate,
    adjustmentDelta,
    adjustmentDeltaPct,
  };
}

