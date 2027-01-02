import { z } from 'zod';
import type { DocModel } from '@/shared/docmodel/schema';
import type { SpreadsheetTemplateSheet } from '@/shared/templates/template-engine';

export const DispatchDirectionSchema = z.enum(['incoming', 'outgoing']);
export type DispatchDirection = z.infer<typeof DispatchDirectionSchema>;

export const DispatchStatusSchema = z.enum([
  'pending',
  'processing',
  'done',
  'archived',
]);
export type DispatchStatus = z.infer<typeof DispatchStatusSchema>;

export const DispatchUrgencySchema = z.enum([
  'normal',
  'khan',
  'thuong-khan',
  'hoa-toc',
]);
export type DispatchUrgency = z.infer<typeof DispatchUrgencySchema>;

export const DispatchRecordSchema = z.object({
  id: z.string(),
  direction: DispatchDirectionSchema,
  registerSeq: z.number().int().min(1),
  registerCode: z.string().max(60), // Số đến / Số đi (VD: ĐẾN-01/2026)
  documentSymbol: z.string().max(80), // Số ký hiệu NĐ 30 (VD: 18/CV-MK)
  docTypeLabel: z.string().max(80).default('Công văn'),
  documentDate: z.string().max(20), // YYYY-MM-DD
  receivedOrSentDate: z.string().max(20), // YYYY-MM-DD
  title: z.string().max(400), // Trích yếu nội dung
  senderOrReceiver: z.string().max(240),
  signer: z.string().max(140).optional(),
  assignee: z.string().max(140).optional(),
  dueDate: z.string().max(20).optional(), // YYYY-MM-DD
  status: DispatchStatusSchema.default('pending'),
  urgency: DispatchUrgencySchema.default('normal'),
  biddingProjectId: z.string().optional(),
  biddingPackageCode: z.string().max(80).optional(),
  linkedDocId: z.string().optional(),
  linkedDocTitle: z.string().max(200).optional(),
  linkedFileId: z.string().optional(),
  linkedFileName: z.string().max(200).optional(),
  notes: z.string().max(600).optional(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});
export type DispatchRecord = z.infer<typeof DispatchRecordSchema>;

export const DISPATCH_STATUS_LABELS: Record<DispatchStatus, string> = {
  pending: 'Chờ tiếp nhận / Phân công',
  processing: 'Đang xử lý',
  done: 'Đã hoàn thành / Trả lời',
  archived: 'Đã lưu hồ sơ',
};

export const DISPATCH_URGENCY_LABELS: Record<DispatchUrgency, string> = {
  normal: 'Thường',
  khan: 'Khẩn',
  'thuong-khan': 'Thượng khẩn',
  'hoa-toc': 'Hỏa tốc',
};

export function formatNextDispatchNumber(
  records: DispatchRecord[],
  direction: DispatchDirection,
  year: number = new Date().getFullYear(),
  orgAbbrev = 'TM'
): {
  nextSeq: number;
  registerCode: string;
  suggestedSymbol: string;
} {
  const sameYearDir = records.filter((r) => {
    if (r.direction !== direction) return false;
    const recYear = Number((r.receivedOrSentDate || r.documentDate || '').slice(0, 4));
    return recYear === year;
  });
  const maxSeq = sameYearDir.reduce((max, r) => Math.max(max, r.registerSeq || 0), 0);
  const nextSeq = maxSeq + 1;
  const padded = String(nextSeq).padStart(2, '0');
  const cleanOrg = (orgAbbrev || 'TM')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8) || 'TM';

  if (direction === 'incoming') {
    return {
      nextSeq,
      registerCode: `ĐẾN-${padded}/${year}`,
      suggestedSymbol: `${padded}/CV-${cleanOrg}`,
    };
  }
  return {
    nextSeq,
    registerCode: `ĐI-${padded}/${year}`,
    suggestedSymbol: `${padded}/${year}/CV-${cleanOrg}`,
  };
}

export function getDispatchDaysRemaining(
  dueDate?: string,
  nowDate: Date = new Date()
): number | null {
  const raw = (dueDate || '').trim();
  if (!raw) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (!m) return null;
  const targetUtc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const todayUtc = Date.UTC(
    nowDate.getUTCFullYear(),
    nowDate.getUTCMonth(),
    nowDate.getUTCDate()
  );
  return Math.round((targetUtc - todayUtc) / 86_400_000);
}

export interface DispatchDeadlineItem {
  record: DispatchRecord;
  daysRemaining: number;
  isOverdue: boolean;
}

export function collectDispatchDeadlines(
  records: DispatchRecord[],
  nowDate: Date = new Date(),
  withinDays = 7
): DispatchDeadlineItem[] {
  const items: DispatchDeadlineItem[] = [];
  for (const r of records) {
    if (r.status === 'done' || r.status === 'archived') continue;
    const days = getDispatchDaysRemaining(r.dueDate, nowDate);
    if (days === null) continue;
    if (days <= withinDays) {
      items.push({ record: r, daysRemaining: days, isOverdue: days < 0 });
    }
  }
  items.sort((a, b) => a.daysRemaining - b.daysRemaining);
  return items;
}

export interface DispatchSummary {
  totalCount: number;
  incomingCount: number;
  outgoingCount: number;
  pendingOrProcessingCount: number;
  overdueCount: number;
  dueSoonCount: number;
  linkedBiddingCount: number;
}

export function computeDispatchSummary(
  records: DispatchRecord[],
  nowDate: Date = new Date()
): DispatchSummary {
  let incomingCount = 0;
  let outgoingCount = 0;
  let pendingOrProcessingCount = 0;
  let overdueCount = 0;
  let dueSoonCount = 0;
  let linkedBiddingCount = 0;

  for (const r of records) {
    if (r.direction === 'incoming') incomingCount++;
    else outgoingCount++;

    if (r.status === 'pending' || r.status === 'processing') {
      pendingOrProcessingCount++;
      const days = getDispatchDaysRemaining(r.dueDate, nowDate);
      if (days !== null) {
        if (days < 0) overdueCount++;
        else if (days <= 7) dueSoonCount++;
      }
    }
    if (r.biddingProjectId || r.biddingPackageCode) {
      linkedBiddingCount++;
    }
  }

  return {
    totalCount: records.length,
    incomingCount,
    outgoingCount,
    pendingOrProcessingCount,
    overdueCount,
    dueSoonCount,
    linkedBiddingCount,
  };
}

export function buildDispatchBookSheets(
  records: DispatchRecord[]
): SpreadsheetTemplateSheet[] {
  const header = [
    'Số thứ tự',
    'Số sổ đến / đi',
    'Số, ký hiệu văn bản',
    'Loại văn bản',
    'Ngày văn bản',
    'Ngày đến / phát hành',
    'Trích yếu nội dung',
    'Cơ quan gửi / Nơi nhận',
    'Độ khẩn',
    'Người xử lý',
    'Hạn xử lý',
    'Trạng thái',
    'Mã gói thầu liên kết',
    'Tài liệu / Tệp đính kèm',
    'Ghi chú',
  ];

  const toRow = (r: DispatchRecord, idx: number): string[] => [
    String(idx + 1),
    r.registerCode,
    r.documentSymbol,
    r.docTypeLabel,
    r.documentDate,
    r.receivedOrSentDate,
    r.title,
    r.senderOrReceiver,
    DISPATCH_URGENCY_LABELS[r.urgency] || r.urgency,
    r.assignee || '',
    r.dueDate || '',
    DISPATCH_STATUS_LABELS[r.status] || r.status,
    r.biddingPackageCode || '',
    [r.linkedDocTitle, r.linkedFileName].filter(Boolean).join(' | '),
    r.notes || '',
  ];

  const incoming = records
    .filter((r) => r.direction === 'incoming')
    .sort((a, b) => a.registerSeq - b.registerSeq);
  const outgoing = records
    .filter((r) => r.direction === 'outgoing')
    .sort((a, b) => a.registerSeq - b.registerSeq);

  return [
    {
      name: 'So_Cong_Van_Den',
      rows: [header, ...incoming.map(toRow)],
    },
    {
      name: 'So_Cong_Van_Di',
      rows: [header, ...outgoing.map(toRow)],
    },
  ];
}

export function buildReplyDocModelFromDispatch(
  incoming: DispatchRecord,
  nextOutgoingSymbol: string,
  senderCompany = 'CÔNG TY TNHH GIẢI PHÁP THIẾT BỊ MINH KHANG'
): { title: string; model: DocModel } {
  const today = new Date().toISOString().slice(0, 10);
  const docTitle = `Phúc đáp công văn ${incoming.documentSymbol} - ${incoming.title}`.slice(
    0,
    180
  );

  const model: DocModel = {
    schemaVersion: 1,
    meta: {
      title: docTitle,
      language: 'vi',
      docType: 'cong-van',
      vn: {
        tenCoQuan: senderCompany.toUpperCase(),
        soKyHieu: nextOutgoingSymbol,
        diaDanh: 'Hà Nội',
        ngayThangNam: today,
        tenLoai: '',
        trichYeu: `V/v phúc đáp văn bản số ${incoming.documentSymbol}${
          incoming.biddingPackageCode
            ? ` (Gói thầu ${incoming.biddingPackageCode})`
            : ''
        }`,
        kinhGui: [incoming.senderOrReceiver],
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
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: `Phúc đáp văn bản số ${incoming.documentSymbol} ngày ${incoming.documentDate} của ${incoming.senderOrReceiver} về việc "${incoming.title}", đơn vị chúng tôi xin trân trọng báo cáo và giải trình các nội dung cụ thể như sau:`,
          },
        ],
        style: { align: 'justify', firstLineIndentMm: 10, lineSpacing: 1.15 },
      },
      {
        type: 'heading',
        level: 2,
        content: [{ type: 'text', text: '1. Nội dung giải trình / làm rõ', marks: ['bold'] }],
      },
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: '[Nhập nội dung phản hồi chi tiết hoặc đính kèm tài liệu chứng minh theo yêu cầu tại E-HSMT/văn bản đến].',
          },
        ],
        style: { align: 'justify', firstLineIndentMm: 10, lineSpacing: 1.15 },
      },
      {
        type: 'recipients',
        items: ['Như trên', `Lưu: VT${incoming.biddingPackageCode ? `, HS ${incoming.biddingPackageCode}` : ''}.`],
      },
      {
        type: 'signature',
        block: {
          chucVu: 'ĐẠI DIỆN ĐƠN VỊ',
          hoTen: '',
        },
      },
    ],
    resources: {},
  };

  return { title: docTitle, model };
}

export function createDemoDispatchRecords(nowDate: Date = new Date()): DispatchRecord[] {
  const now = nowDate;
  const isoOffset = (days: number) =>
    new Date(now.getTime() + days * 86_400_000).toISOString().slice(0, 10);
  const yearOf = (iso: string) => Number(iso.slice(0, 4)) || now.getFullYear();

  const incoming1Date = isoOffset(-4);
  const incoming2Date = isoOffset(-9);
  const incoming3Date = isoOffset(-18);
  const outgoing1Date = isoOffset(-7);
  const outgoing2Date = isoOffset(-2);

  // Assign register numbers chronologically within each (direction, year) bucket so
  // registerCode / documentSymbol always match receivedOrSentDate even on Jan 1–20.
  const seqCounters = new Map<string, number>();
  const allocateSeq = (direction: DispatchDirection, dateIso: string) => {
    const recYear = yearOf(dateIso);
    const key = `${direction}:${recYear}`;
    const seq = (seqCounters.get(key) || 0) + 1;
    seqCounters.set(key, seq);
    const padded = String(seq).padStart(2, '0');
    return {
      year: recYear,
      seq,
      padded,
      registerCode:
        direction === 'incoming' ? `ĐẾN-${padded}/${recYear}` : `ĐI-${padded}/${recYear}`,
    };
  };

  const in3Meta = allocateSeq('incoming', incoming3Date);
  const in2Meta = allocateSeq('incoming', incoming2Date);
  const in1Meta = allocateSeq('incoming', incoming1Date);
  const out1Meta = allocateSeq('outgoing', outgoing1Date);
  const out2Meta = allocateSeq('outgoing', outgoing2Date);

  return [
    {
      id: 'disp-in-01',
      direction: 'incoming',
      registerSeq: in1Meta.seq,
      registerCode: in1Meta.registerCode,
      documentSymbol: `104/CV-VHTT`,
      docTypeLabel: 'Công văn',
      documentDate: isoOffset(-5),
      receivedOrSentDate: incoming1Date,
      title: 'Yêu cầu làm rõ thông số kỹ thuật thiết bị scan tốc độ cao trong E-HSDT',
      senderOrReceiver: 'Phòng Văn hóa - Thông tin Huyện Demo',
      signer: 'Trần Văn B',
      assignee: 'Lê Thị Thu Hà',
      dueDate: isoOffset(2),
      status: 'processing',
      urgency: 'khan',
      biddingProjectId: 'bid-demo-open-goods',
      biddingPackageCode: 'IB2600084521',
      notes: 'Cần trả lời trên Hệ thống mạng đấu thầu quốc gia e-GP trước hạn.',
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    },
    {
      id: 'disp-in-02',
      direction: 'incoming',
      registerSeq: in2Meta.seq,
      registerCode: in2Meta.registerCode,
      documentSymbol: `88/TB-BQLDA`,
      docTypeLabel: 'Thông báo',
      documentDate: isoOffset(-10),
      receivedOrSentDate: incoming2Date,
      title: 'Thông báo kế hoạch kiểm tra thực tế mặt bằng thi công phòng họp trực tuyến',
      senderOrReceiver: 'Ban QLDA Đầu tư Xây dựng Khu vực Demo',
      assignee: 'Nguyễn Quốc Anh',
      dueDate: isoOffset(-1),
      status: 'pending',
      urgency: 'normal',
      biddingProjectId: 'bid-demo-direct-short',
      biddingPackageCode: 'CD2600003110',
      notes: 'Quá hạn xác nhận lịch khảo sát 1 ngày, cần gọi xác nhận ngay.',
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    },
    {
      id: 'disp-in-03',
      direction: 'incoming',
      registerSeq: in3Meta.seq,
      registerCode: in3Meta.registerCode,
      documentSymbol: `45/QĐ-UBND`,
      docTypeLabel: 'Quyết định',
      documentDate: isoOffset(-20),
      receivedOrSentDate: incoming3Date,
      title: 'Quyết định phê duyệt Kế hoạch lựa chọn nhà thầu dự án số hóa 2026',
      senderOrReceiver: 'UBND Huyện Demo',
      assignee: 'Phòng Đấu thầu',
      status: 'done',
      urgency: 'normal',
      biddingProjectId: 'bid-demo-open-goods',
      biddingPackageCode: 'IB2600084521',
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    },
    {
      id: 'disp-out-01',
      direction: 'outgoing',
      registerSeq: out1Meta.seq,
      registerCode: out1Meta.registerCode,
      documentSymbol: `${out1Meta.padded}/${out1Meta.year}/CV-MK`,
      docTypeLabel: 'Công văn',
      documentDate: outgoing1Date,
      receivedOrSentDate: outgoing1Date,
      title: 'Đề nghị gia hạn thời gian khảo sát hiện trường và cung cấp bản vẽ CAD',
      senderOrReceiver: 'Phòng Văn hóa - Thông tin Huyện Demo',
      signer: 'Trần Minh Khang',
      assignee: 'Lê Thị Thu Hà',
      status: 'done',
      urgency: 'normal',
      biddingProjectId: 'bid-demo-open-goods',
      biddingPackageCode: 'IB2600084521',
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    },
    {
      id: 'disp-out-02',
      direction: 'outgoing',
      registerSeq: out2Meta.seq,
      registerCode: out2Meta.registerCode,
      documentSymbol: `${out2Meta.padded}/${out2Meta.year}/TTr-MK`,
      docTypeLabel: 'Tờ trình',
      documentDate: outgoing2Date,
      receivedOrSentDate: outgoing2Date,
      title: 'Đề xuất danh sách nhân sự chủ chốt và tiến độ thi công phòng họp rút gọn',
      senderOrReceiver: 'Ban QLDA Đầu tư Xây dựng Khu vực Demo',
      signer: 'Trần Minh Khang',
      assignee: 'Nguyễn Quốc Anh',
      dueDate: isoOffset(5),
      status: 'processing',
      urgency: 'normal',
      biddingProjectId: 'bid-demo-direct-short',
      biddingPackageCode: 'CD2600003110',
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    },
  ];
}
