import { z } from 'zod';
import { formatBiddingMoney } from '@/shared/bidding/schema';
import type { DocModel, TableRow } from '@/shared/docmodel/schema';
import type { SpreadsheetTemplateSheet } from '@/shared/templates/template-engine';

export const CapacityPackageCategorySchema = z.enum([
  'GOODS',
  'CONSTRUCTION',
  'CONSULTING',
  'NON_CONSULTING',
  'MIXED',
]);
export type CapacityPackageCategory = z.infer<typeof CapacityPackageCategorySchema>;

export const ContractRoleSchema = z.enum([
  'independent',
  'lead_member',
  'joint_member',
  'subcontractor',
]);
export type ContractRole = z.infer<typeof ContractRoleSchema>;

export const SimilarContractSchema = z.object({
  id: z.string(),
  contractNumber: z.string().max(120),
  projectName: z.string().max(300),
  investorName: z.string().max(240),
  packageType: CapacityPackageCategorySchema.default('GOODS'),
  contractValue: z.number().min(0),
  currencyCode: z.enum(['VND', 'USD']).default('VND'),
  participationPct: z.number().min(1).max(100).default(100),
  role: ContractRoleSchema.default('independent'),
  signedDate: z.string().max(20).optional(),
  completionDate: z.string().max(20).optional(),
  status: z.enum(['completed', 'ongoing']).default('completed'),
  linkedFileId: z.string().optional(),
  linkedFileName: z.string().optional(),
  notes: z.string().max(500).optional(),
});
export type SimilarContractRecord = z.infer<typeof SimilarContractSchema>;

export const KeyPersonnelSchema = z.object({
  id: z.string(),
  fullName: z.string().max(160),
  positionRole: z.string().max(180),
  degree: z.string().max(180).optional(),
  yearsExperience: z.number().min(0).max(60).default(5),
  certificateName: z.string().max(240).optional(),
  certificateCode: z.string().max(120).optional(),
  issuedBy: z.string().max(200).optional(),
  expiryDate: z.string().max(20).optional(), // YYYY-MM-DD
  linkedFileId: z.string().optional(),
  linkedFileName: z.string().optional(),
  notes: z.string().max(400).optional(),
});
export type KeyPersonnelRecord = z.infer<typeof KeyPersonnelSchema>;

export const FinancialYearSchema = z.object({
  id: z.string(),
  year: z.number().int().min(2000).max(2100),
  revenueTotal: z.number().min(0),
  revenueCoreBusiness: z.number().min(0).optional(),
  netWorth: z.number(),
  profitAfterTax: z.number(),
  liquidAssets: z.number().min(0).optional(),
  shortTermDebt: z.number().min(0).optional(),
  creditFacilityLimit: z.number().min(0).default(0),
  bankName: z.string().max(180).optional(),
  taxCleared: z.boolean().default(true),
  notes: z.string().max(400).optional(),
});
export type FinancialYearRecord = z.infer<typeof FinancialYearSchema>;

export const CapacityProfileSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  companyName: z.string().max(240),
  taxCode: z.string().max(40).optional(),
  egpCode: z.string().max(40).optional(),
  address: z.string().max(300).optional(),
  representativeName: z.string().max(160).optional(),
  representativeTitle: z.string().max(160).optional(),
  similarContracts: z.array(SimilarContractSchema).default([]),
  personnel: z.array(KeyPersonnelSchema).default([]),
  financialYears: z.array(FinancialYearSchema).default([]),
  updatedAt: z.string().optional(),
});
export type CapacityProfile = z.infer<typeof CapacityProfileSchema>;

export type CertExpiryStatus = 'valid' | 'expiring_soon' | 'expired' | 'no_expiry';

export interface CertExpiryInfo {
  status: CertExpiryStatus;
  daysRemaining: number | null;
}

export function getPersonnelCertExpiryStatus(
  person: Pick<KeyPersonnelRecord, 'expiryDate'>,
  nowDate: Date = new Date()
): CertExpiryInfo {
  const raw = (person.expiryDate || '').trim();
  if (!raw) return { status: 'no_expiry', daysRemaining: null };
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (!match) return { status: 'no_expiry', daysRemaining: null };

  const targetUtc = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const todayUtc = Date.UTC(
    nowDate.getUTCFullYear(),
    nowDate.getUTCMonth(),
    nowDate.getUTCDate()
  );
  const days = Math.round((targetUtc - todayUtc) / 86_400_000);
  if (days < 0) return { status: 'expired', daysRemaining: days };
  if (days <= 30) return { status: 'expiring_soon', daysRemaining: days };
  return { status: 'valid', daysRemaining: days };
}

export interface CapacitySummary {
  totalContracts: number;
  completedContracts: number;
  totalSimilarValueVnd: number;
  maxSingleContractVnd: number;
  totalPersonnel: number;
  expiringCertCount: number;
  expiredCertCount: number;
  fiscalYearsCount: number;
  avgAnnualRevenueVnd: number;
  latestNetWorthVnd: number;
  maxCreditFacilityVnd: number;
  taxClearedAllYears: boolean;
}

export function computeCapacitySummary(
  profile: CapacityProfile,
  nowDate: Date = new Date()
): CapacitySummary {
  const contracts = profile.similarContracts || [];
  const completedContracts = contracts.filter((c) => c.status === 'completed').length;
  const effectiveValuesVnd = contracts.map((c) => {
    const rate = c.currencyCode === 'USD' ? 25_400 : 1;
    return Math.round(c.contractValue * rate * ((c.participationPct || 100) / 100));
  });
  const totalSimilarValueVnd = effectiveValuesVnd.reduce((acc, v) => acc + v, 0);
  const maxSingleContractVnd =
    effectiveValuesVnd.length > 0 ? Math.max(...effectiveValuesVnd) : 0;

  let expiringCertCount = 0;
  let expiredCertCount = 0;
  for (const person of profile.personnel || []) {
    const info = getPersonnelCertExpiryStatus(person, nowDate);
    if (info.status === 'expiring_soon') expiringCertCount++;
    else if (info.status === 'expired') expiredCertCount++;
  }

  const sortedYears = [...(profile.financialYears || [])].sort(
    (a, b) => b.year - a.year
  );
  const fiscalYearsCount = sortedYears.length;
  const avgAnnualRevenueVnd =
    fiscalYearsCount > 0
      ? Math.round(
          sortedYears.reduce((sum, fy) => sum + (fy.revenueTotal || 0), 0) /
            fiscalYearsCount
        )
      : 0;
  const latestNetWorthVnd = sortedYears[0]?.netWorth ?? 0;
  const maxCreditFacilityVnd =
    sortedYears.length > 0
      ? Math.max(...sortedYears.map((fy) => fy.creditFacilityLimit || 0))
      : 0;
  const taxClearedAllYears =
    sortedYears.length > 0 ? sortedYears.every((fy) => fy.taxCleared !== false) : true;

  return {
    totalContracts: contracts.length,
    completedContracts,
    totalSimilarValueVnd,
    maxSingleContractVnd,
    totalPersonnel: (profile.personnel || []).length,
    expiringCertCount,
    expiredCertCount,
    fiscalYearsCount,
    avgAnnualRevenueVnd,
    latestNetWorthVnd,
    maxCreditFacilityVnd,
    taxClearedAllYears,
  };
}

export const CAPACITY_CONTRACT_ROLE_LABELS: Record<ContractRole, string> = {
  independent: 'Nhà thầu độc lập',
  lead_member: 'Thành viên đứng đầu liên danh',
  joint_member: 'Thành viên liên danh',
  subcontractor: 'Nhà thầu phụ',
};

export const CAPACITY_PACKAGE_LABELS: Record<CapacityPackageCategory, string> = {
  GOODS: 'Mua sắm hàng hóa',
  CONSTRUCTION: 'Xây lắp',
  CONSULTING: 'Tư vấn',
  NON_CONSULTING: 'Phi tư vấn',
  MIXED: 'Hỗn hợp (EPC/EC/PC)',
};

export function buildEhsmtCapacityExportSheets(
  profile: CapacityProfile
): SpreadsheetTemplateSheet[] {
  const summary = computeCapacitySummary(profile);

  const overviewRows: string[][] = [
    ['HỒ SƠ NĂNG LỰC NHÀ THẦU — BẢNG TỔNG HỢP E-HSDT', 'Thông tin'],
    ['Tên nhà thầu', profile.companyName],
    ['Mã số thuế', profile.taxCode || ''],
    ['Mã định danh e-GP', profile.egpCode || ''],
    ['Địa chỉ trụ sở', profile.address || ''],
    [
      'Người đại diện hợp pháp',
      [profile.representativeName, profile.representativeTitle]
        .filter(Boolean)
        .join(' — '),
    ],
    [
      'Tổng số hợp đồng tương tự',
      `${summary.totalContracts} (${summary.completedContracts} đã hoàn thành)`,
    ],
    [
      'Giá trị HĐ tương tự lớn nhất (quy đổi VND)',
      formatBiddingMoney(summary.maxSingleContractVnd, 'VND'),
    ],
    [
      'Doanh thu bình quân năm',
      formatBiddingMoney(summary.avgAnnualRevenueVnd, 'VND'),
    ],
    [
      'Giá trị tài sản ròng năm gần nhất',
      formatBiddingMoney(summary.latestNetWorthVnd, 'VND'),
    ],
    [
      'Hạn mức tín dụng cam kết tối đa',
      formatBiddingMoney(summary.maxCreditFacilityVnd, 'VND'),
    ],
    [
      'Nhân sự chủ chốt / Cảnh báo chứng chỉ',
      `${summary.totalPersonnel} người (${summary.expiringCertCount} sắp hết hạn, ${summary.expiredCertCount} đã hết hạn)`,
    ],
  ];

  const contractRows: string[][] = [
    [
      'STT',
      'Số hợp đồng',
      'Tên dự án / Gói thầu tương tự',
      'Chủ đầu tư / Bên mời thầu',
      'Lĩnh vực',
      'Vai trò tham gia',
      'Tỷ lệ đảm nhận (%)',
      'Giá trị hợp đồng',
      'Loại tiền',
      'Ngày ký',
      'Ngày nghiệm thu/Hoàn thành',
      'Trạng thái',
      'Tệp đính kèm',
    ],
    ...profile.similarContracts.map((c, idx) => [
      String(idx + 1),
      c.contractNumber,
      c.projectName,
      c.investorName,
      CAPACITY_PACKAGE_LABELS[c.packageType] || c.packageType,
      CAPACITY_CONTRACT_ROLE_LABELS[c.role] || c.role,
      String(c.participationPct ?? 100),
      formatBiddingMoney(c.contractValue, c.currencyCode),
      c.currencyCode,
      c.signedDate || '',
      c.completionDate || '',
      c.status === 'completed' ? 'Đã hoàn thành' : 'Đang thực hiện',
      c.linkedFileName || '',
    ]),
  ];

  const personnelRows: string[][] = [
    [
      'STT',
      'Họ và tên',
      'Vị trí đề xuất trong E-HSDT',
      'Trình độ chuyên môn',
      'Số năm kinh nghiệm',
      'Chứng chỉ hành nghề / Năng lực',
      'Số chứng chỉ',
      'Đơn vị cấp',
      'Ngày hết hạn',
      'Tình trạng hiệu lực',
      'Tệp minh chứng',
    ],
    ...profile.personnel.map((p, idx) => {
      const info = getPersonnelCertExpiryStatus(p);
      const statusText =
        info.status === 'expired'
          ? `Hết hạn (${Math.abs(info.daysRemaining ?? 0)} ngày)`
          : info.status === 'expiring_soon'
            ? `Sắp hết hạn (còn ${info.daysRemaining} ngày)`
            : info.status === 'valid'
              ? 'Còn hiệu lực'
              : 'Không thời hạn';
      return [
        String(idx + 1),
        p.fullName,
        p.positionRole,
        p.degree || '',
        String(p.yearsExperience),
        p.certificateName || '',
        p.certificateCode || '',
        p.issuedBy || '',
        p.expiryDate || '',
        statusText,
        p.linkedFileName || '',
      ];
    }),
  ];

  const financeRows: string[][] = [
    [
      'Năm tài chính',
      'Tổng doanh thu (VND)',
      'Doanh thu hoạt động SXKD chính (VND)',
      'Giá trị tài sản ròng (VND)',
      'Lợi nhuận sau thuế (VND)',
      'Tài sản ngắn hạn (VND)',
      'Nợ ngắn hạn (VND)',
      'Cam kết cấp tín dụng (VND)',
      'Ngân hàng cấp cam kết',
      'Nghĩa vụ thuế',
    ],
    ...[...profile.financialYears]
      .sort((a, b) => b.year - a.year)
      .map((fy) => [
        String(fy.year),
        formatBiddingMoney(fy.revenueTotal, 'VND'),
        formatBiddingMoney(fy.revenueCoreBusiness ?? fy.revenueTotal, 'VND'),
        formatBiddingMoney(fy.netWorth, 'VND'),
        formatBiddingMoney(fy.profitAfterTax, 'VND'),
        formatBiddingMoney(fy.liquidAssets ?? 0, 'VND'),
        formatBiddingMoney(fy.shortTermDebt ?? 0, 'VND'),
        formatBiddingMoney(fy.creditFacilityLimit || 0, 'VND'),
        fy.bankName || '',
        fy.taxCleared ? 'Đã hoàn thành nghĩa vụ thuế' : 'Đang rà soát',
      ]),
  ];

  return [
    { name: 'Tong_Quan_Nang_Luc', rows: overviewRows },
    { name: 'Hop_Dong_Tuong_Tu', rows: contractRows },
    { name: 'Nhan_Su_Chu_Chot', rows: personnelRows },
    { name: 'Nang_Luc_Tai_Chinh', rows: financeRows },
  ];
}

function makeTableRow(cells: string[], isHeader = false): TableRow {
  return {
    cells: cells.map((txt) => ({
      content: [{ type: 'text', text: txt, marks: isHeader ? ['bold'] : undefined }],
      header: isHeader,
      bgColor: isHeader ? '#f1f5f9' : undefined,
    })),
  };
}

export function buildEhsmtCapacityDocModel(profile: CapacityProfile): DocModel {
  const summary = computeCapacitySummary(profile);
  const today = new Date().toISOString().slice(0, 10);

  const contractTableRows: TableRow[] = [
    makeTableRow(['STT', 'Số HĐ & Tên dự án', 'Chủ đầu tư', 'Giá trị HĐ', 'Trạng thái'], true),
    ...profile.similarContracts.map((c, idx) =>
      makeTableRow([
        String(idx + 1),
        `${c.contractNumber} — ${c.projectName}`,
        c.investorName,
        formatBiddingMoney(c.contractValue, c.currencyCode),
        c.status === 'completed' ? 'Hoàn thành' : 'Đang thực hiện',
      ])
    ),
  ];

  const personnelTableRows: TableRow[] = [
    makeTableRow(['STT', 'Họ và tên', 'Vị trí đề xuất', 'Kinh nghiệm', 'Chứng chỉ / Hạn'], true),
    ...profile.personnel.map((p, idx) =>
      makeTableRow([
        String(idx + 1),
        p.fullName,
        p.positionRole,
        `${p.yearsExperience} năm`,
        [p.certificateName || p.degree || '-', p.expiryDate ? `HSD: ${p.expiryDate}` : '']
          .filter(Boolean)
          .join(' · '),
      ])
    ),
  ];

  return {
    schemaVersion: 1,
    meta: {
      title: `Hồ sơ năng lực kinh nghiệm - ${profile.companyName}`,
      language: 'vi',
      docType: 'bao-cao',
      vn: {
        tenCoQuan: profile.companyName.toUpperCase(),
        soKyHieu: 'HSNL-EHSDT',
        diaDanh: 'Hà Nội',
        ngayThangNam: today,
        tenLoai: 'BẢNG KÊ NĂNG LỰC KINH NGHIỆM NHÀ THẦU',
        trichYeu: `Tổng hợp hợp đồng tương tự, nhân sự chủ chốt và năng lực tài chính phục vụ E-HSDT`,
      },
      createdAt: new Date().toISOString(),
    },
    page: {
      size: 'A4',
      orientation: 'portrait',
      marginsMm: { top: 20, bottom: 20, left: 30, right: 15 },
      fontFamily: 'Times New Roman',
      defaultFontSizePt: 13,
    },
    body: [
      {
        type: 'heading',
        level: 2,
        content: [{ type: 'text', text: 'I. THÔNG TIN CHUNG VỀ NHÀ THẦU', marks: ['bold'] }],
      },
      {
        type: 'list',
        ordered: false,
        items: [
          { content: [{ type: 'text', text: `Tên đơn vị: ${profile.companyName}` }] },
          {
            content: [
              {
                type: 'text',
                text: `Mã số thuế: ${profile.taxCode || '...'} · Mã e-GP: ${profile.egpCode || '...'}`,
              },
            ],
          },
          {
            content: [
              {
                type: 'text',
                text: `Doanh thu bình quân (${summary.fiscalYearsCount} năm): ${formatBiddingMoney(summary.avgAnnualRevenueVnd, 'VND')} · Cam kết tín dụng: ${formatBiddingMoney(summary.maxCreditFacilityVnd, 'VND')}`,
              },
            ],
          },
        ],
      },
      {
        type: 'heading',
        level: 2,
        content: [{ type: 'text', text: 'II. DANH MỤC HỢP ĐỒNG TƯƠNG TỰ', marks: ['bold'] }],
      },
      {
        type: 'table',
        borders: 'all',
        rows: contractTableRows,
      },
      {
        type: 'heading',
        level: 2,
        content: [{ type: 'text', text: 'III. NHÂN SỰ CHỦ CHỐT ĐỀ XUẤT', marks: ['bold'] }],
      },
      {
        type: 'table',
        borders: 'all',
        rows: personnelTableRows,
      },
      {
        type: 'signature',
        block: {
          chucVu: profile.representativeTitle || 'GIÁM ĐỐC',
          hoTen: profile.representativeName || '',
        },
      },
    ],
    resources: {},
  };
}

export function createDemoCapacityProfile(): CapacityProfile {
  const now = new Date();
  const soonDate = new Date(now.getTime() + 14 * 86_400_000).toISOString().slice(0, 10);
  const validNextYear = new Date(now.getTime() + 420 * 86_400_000).toISOString().slice(0, 10);
  const currentYear = now.getFullYear();

  return {
    schemaVersion: 1,
    companyName: 'Công ty TNHH Giải pháp Thiết bị Minh Khang',
    taxCode: '0108999999',
    egpCode: 'vn0108999999',
    address: 'Tầng 5, Tòa nhà Kỹ thuật Demo, Quận Cầu Giấy, Hà Nội',
    representativeName: 'Trần Minh Khang',
    representativeTitle: 'Giám đốc',
    similarContracts: [
      {
        id: 'cap-hd-01',
        contractNumber: '112/2025/HĐ-CNTT',
        projectName: 'Cung cấp, lắp đặt hệ thống máy chủ & thiết bị số hóa tài liệu hành chính',
        investorName: 'Sở Thông tin và Truyền thông Tỉnh Demo',
        packageType: 'GOODS',
        contractValue: 2_350_000_000,
        currencyCode: 'VND',
        participationPct: 100,
        role: 'independent',
        signedDate: `${currentYear - 1}-04-12`,
        completionDate: `${currentYear - 1}-09-28`,
        status: 'completed',
        notes: 'Đã có biên bản nghiệm thu bàn giao và thanh lý hợp đồng.',
      },
      {
        id: 'cap-hd-02',
        contractNumber: '48/2024/HĐ-TB',
        projectName: 'Mua sắm thiết bị phòng họp trực tuyến và âm thanh hội trường',
        investorName: 'Trung tâm Hành chính công Huyện Demo',
        packageType: 'GOODS',
        contractValue: 1_480_000_000,
        currencyCode: 'VND',
        participationPct: 100,
        role: 'independent',
        signedDate: `${currentYear - 2}-07-05`,
        completionDate: `${currentYear - 2}-11-15`,
        status: 'completed',
      },
      {
        id: 'cap-hd-03',
        contractNumber: '19/2026/HĐ-XL',
        projectName: 'Thi công nâng cấp hạ tầng mạng nội bộ & camera an ninh liên danh',
        investorName: 'Ban QLDA Đầu tư Xây dựng Khu vực Demo',
        packageType: 'MIXED',
        contractValue: 3_100_000_000,
        currencyCode: 'VND',
        participationPct: 60,
        role: 'lead_member',
        signedDate: `${currentYear}-02-18`,
        status: 'ongoing',
        notes: 'Thành viên đứng đầu liên danh (đảm nhận 60% giá trị).',
      },
    ],
    personnel: [
      {
        id: 'cap-ns-01',
        fullName: 'Nguyễn Quốc Anh',
        positionRole: 'Chủ nhiệm triển khai / Chỉ huy trưởng',
        degree: 'Kỹ sư Công nghệ Thông tin',
        yearsExperience: 9,
        certificateName: 'Chứng chỉ Quản lý dự án & Giám sát CNTT',
        certificateCode: 'CC-CNTT-09821',
        issuedBy: 'Học viện Công nghệ Demo',
        expiryDate: validNextYear,
      },
      {
        id: 'cap-ns-02',
        fullName: 'Lê Thị Thu Hà',
        positionRole: 'Chuyên gia đấu thầu & Hồ sơ pháp lý',
        degree: 'Cử nhân Kinh tế Đầu tư',
        yearsExperience: 7,
        certificateName: 'Chứng chỉ nghiệp vụ chuyên môn về đấu thầu',
        certificateCode: 'CCHNDT-2021-4410',
        issuedBy: 'Cục Quản lý Đấu thầu',
        expiryDate: soonDate,
        notes: 'Cần gia hạn/cập nhật chứng chỉ trên Hệ thống e-GP trước kỳ đóng thầu.',
      },
      {
        id: 'cap-ns-03',
        fullName: 'Phạm Hoàng Nam',
        positionRole: 'Kỹ sư tích hợp hệ thống & Bảo mật',
        degree: 'Thạc sĩ An toàn Thông tin',
        yearsExperience: 6,
        certificateName: 'Chứng chỉ Quản trị hạ tầng mạng & An ninh',
        certificateCode: 'NET-SEC-7721',
        issuedBy: 'Trung tâm Đào tạo Kỹ thuật',
        expiryDate: validNextYear,
      },
    ],
    financialYears: [
      {
        id: 'cap-fy-1',
        year: currentYear - 1,
        revenueTotal: 18_600_000_000,
        revenueCoreBusiness: 16_900_000_000,
        netWorth: 6_450_000_000,
        profitAfterTax: 1_280_000_000,
        liquidAssets: 5_200_000_000,
        shortTermDebt: 2_850_000_000,
        creditFacilityLimit: 4_500_000_000,
        bankName: 'Ngân hàng TMCP Ngoại thương (CN Demo)',
        taxCleared: true,
      },
      {
        id: 'cap-fy-2',
        year: currentYear - 2,
        revenueTotal: 14_200_000_000,
        revenueCoreBusiness: 13_100_000_000,
        netWorth: 5_320_000_000,
        profitAfterTax: 940_000_000,
        liquidAssets: 4_100_000_000,
        shortTermDebt: 2_400_000_000,
        creditFacilityLimit: 3_500_000_000,
        bankName: 'Ngân hàng TMCP Ngoại thương (CN Demo)',
        taxCleared: true,
      },
      {
        id: 'cap-fy-3',
        year: currentYear - 3,
        revenueTotal: 11_800_000_000,
        revenueCoreBusiness: 10_700_000_000,
        netWorth: 4_500_000_000,
        profitAfterTax: 710_000_000,
        liquidAssets: 3_550_000_000,
        shortTermDebt: 2_100_000_000,
        creditFacilityLimit: 2_500_000_000,
        bankName: 'Ngân hàng TMCP Ngoại thương (CN Demo)',
        taxCleared: true,
      },
    ],
    updatedAt: now.toISOString(),
  };
}
