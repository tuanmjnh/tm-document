import { z } from 'zod';

export const MarkSchema = z.enum(['bold', 'italic', 'underline', 'strike', 'sup', 'sub']);
export type Mark = z.infer<typeof MarkSchema>;

export const AlignSchema = z.enum(['left', 'center', 'right', 'justify']);
export type Align = z.infer<typeof AlignSchema>;

export type Inline =
  | { type: 'text'; text: string; marks?: Mark[] }
  | { type: 'link'; href: string; content: Inline[] }
  | { type: 'break' };

export const InlineSchema: z.ZodType<Inline> = z.lazy(() =>
  z.union([
    z.object({
      type: z.literal('text'),
      text: z.string(),
      marks: z.array(MarkSchema).optional(),
    }),
    z.object({
      type: z.literal('link'),
      href: z.string(),
      content: z.array(InlineSchema),
    }),
    z.object({
      type: z.literal('break'),
    }),
  ])
);

export const ParagraphStyleSchema = z.object({
  align: AlignSchema.optional(),
  firstLineIndentMm: z.number().optional(),
  lineSpacing: z.number().optional(),
  spaceBeforePt: z.number().optional(),
  spaceAfterPt: z.number().optional(),
  fontSizePt: z.number().optional(),
  fontFamily: z.string().optional(),
});
export type ParagraphStyle = z.infer<typeof ParagraphStyleSchema>;

export const ListItemSchema = z.object({
  content: z.array(InlineSchema),
});
export type ListItem = z.infer<typeof ListItemSchema>;

export const TableCellSchema = z.object({
  content: z.array(InlineSchema),
  header: z.boolean().optional(),
  align: AlignSchema.optional(),
  colSpan: z.number().optional(),
  rowSpan: z.number().optional(),
  bgColor: z.string().optional(),
});
export type TableCell = z.infer<typeof TableCellSchema>;

export const TableRowSchema = z.object({
  cells: z.array(TableCellSchema),
});
export type TableRow = z.infer<typeof TableRowSchema>;

export const SignatureBlockSchema = z.object({
  quyenHan: z.enum(['TM.', 'KT.', 'TL.', 'TUQ.', 'Q.', '']).optional(),
  chucVu: z.string(),
  hoTen: z.string(),
  noteSoSign: z.boolean().optional(),
});
export type SignatureBlock = z.infer<typeof SignatureBlockSchema>;

export const BlockSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('heading'),
    level: z.union([
      z.literal(1),
      z.literal(2),
      z.literal(3),
      z.literal(4),
      z.literal(5),
      z.literal(6),
    ]),
    content: z.array(InlineSchema),
    id: z.string().optional(),
  }),
  z.object({
    type: z.literal('paragraph'),
    content: z.array(InlineSchema),
    style: ParagraphStyleSchema.optional(),
  }),
  z.object({
    type: z.literal('list'),
    ordered: z.boolean(),
    items: z.array(ListItemSchema),
    numbering: z.enum(['decimal', 'roman', 'alpha', 'dash']).optional(),
  }),
  z.object({
    type: z.literal('table'),
    rows: z.array(TableRowSchema),
    columnWidthsMm: z.array(z.number()).optional(),
    borders: z.enum(['all', 'none', 'outer']).optional(),
  }),
  z.object({
    type: z.literal('image'),
    resourceId: z.string(),
    widthMm: z.number().optional(),
    caption: z.string().optional(),
    align: AlignSchema.optional(),
  }),
  z.object({
    type: z.literal('pageBreak'),
  }),
  z.object({
    type: z.literal('signature'),
    block: SignatureBlockSchema,
  }),
  z.object({
    type: z.literal('recipients'),
    items: z.array(z.string()),
  }),
  z.object({
    type: z.literal('raw'),
    format: z.enum(['html', 'markdown']),
    value: z.string(),
  }),
]);
export type Block = z.infer<typeof BlockSchema>;

export const VnDocTypeSchema = z.enum([
  'cong-van',
  'quyet-dinh',
  'to-trinh',
  'thong-bao',
  'bao-cao',
  'ke-hoach',
  'bien-ban',
  'nghi-quyet',
  'van-ban-khac',
]);
export type VnDocType = z.infer<typeof VnDocTypeSchema>;

export const VnHeaderFieldsSchema = z.object({
  coQuanChuQuan: z.string().optional(),
  tenCoQuan: z.string(),
  soKyHieu: z.string().optional(),
  diaDanh: z.string().optional(),
  ngayThangNam: z.string().optional(), // YYYY-MM-DD
  tenLoai: z.string().optional(),
  trichYeu: z.string().optional(),
  kinhGui: z.array(z.string()).optional(),
  canCu: z.array(z.string()).optional(),
  mucDoKhan: z.enum(['khan', 'thuong-khan', 'hoa-toc']).optional(),
  mucDoMat: z.enum(['mat', 'toi-mat', 'tuyet-mat']).optional(),
});
export type VnHeaderFields = z.infer<typeof VnHeaderFieldsSchema>;

export const PageSetupSchema = z.object({
  size: z.union([
    z.enum(['A4', 'A5', 'Letter']),
    z.object({ widthMm: z.number(), heightMm: z.number() }),
  ]),
  orientation: z.enum(['portrait', 'landscape']),
  marginsMm: z.object({
    top: z.number(),
    bottom: z.number(),
    left: z.number(),
    right: z.number(),
  }),
  fontFamily: z.string().optional(),
  defaultFontSizePt: z.number().optional(),
  pageNumber: z
    .object({
      position: z.enum(['top-center', 'bottom-center', 'bottom-right']),
      startFrom: z.number(),
    })
    .optional(),
});
export type PageSetup = z.infer<typeof PageSetupSchema>;

export const ProvenanceEntrySchema = z.object({
  blockIndex: z.number(),
  source: z.enum(['parser', 'ai', 'user']),
  confidence: z.number().min(0).max(1),
  model: z.string().optional(),
  note: z.string().optional(),
});
export type ProvenanceEntry = z.infer<typeof ProvenanceEntrySchema>;

export const DocModelSchema = z.object({
  schemaVersion: z.literal(1),
  meta: z.object({
    title: z.string().optional(),
    language: z.string().default('vi'),
    docType: VnDocTypeSchema.optional(),
    vn: VnHeaderFieldsSchema.optional(),
    createdAt: z.string().optional(),
  }),
  page: PageSetupSchema,
  body: z.array(BlockSchema),
  header: z.array(BlockSchema).optional(),
  footer: z.array(BlockSchema).optional(),
  resources: z.record(
    z.string(),
    z.object({
      mime: z.string(),
      dataUrl: z.string(),
      name: z.string().optional(),
    })
  ),
  provenance: z.array(ProvenanceEntrySchema).optional(),
});
export type DocModel = z.infer<typeof DocModelSchema>;

export function inlineToPlainText(inlines: Inline[]): string {
  return inlines
    .map((n) => {
      if (n.type === 'text') return n.text;
      if (n.type === 'break') return '\n';
      return inlineToPlainText(n.content);
    })
    .join('');
}

export function docModelToPlainText(model: DocModel): string {
  const lines: string[] = [];
  if (model.meta.vn) {
    const vn = model.meta.vn;
    if (vn.coQuanChuQuan) lines.push(vn.coQuanChuQuan);
    if (vn.tenCoQuan) lines.push(vn.tenCoQuan);
    if (vn.soKyHieu) lines.push(`Số: ${vn.soKyHieu}`);
    if (vn.diaDanh || vn.ngayThangNam) {
      lines.push(`${vn.diaDanh || ''}, ${formatVnDate(vn.ngayThangNam)}`);
    }
    if (vn.tenLoai) lines.push(vn.tenLoai);
    if (vn.trichYeu) lines.push(vn.trichYeu);
    if (vn.kinhGui?.length) lines.push(`Kính gửi: ${vn.kinhGui.join('; ')}`);
  }
  for (const b of model.body) {
    if (b.type === 'heading' || b.type === 'paragraph') {
      lines.push(inlineToPlainText(b.content));
    } else if (b.type === 'list') {
      b.items.forEach((it, idx) => {
        lines.push(`${b.ordered ? `${idx + 1}.` : '-'} ${inlineToPlainText(it.content)}`);
      });
    } else if (b.type === 'table') {
      b.rows.forEach((r) => {
        lines.push(r.cells.map((c) => inlineToPlainText(c.content)).join(' | '));
      });
    } else if (b.type === 'signature') {
      lines.push(`${b.block.quyenHan ? b.block.quyenHan + ' ' : ''}${b.block.chucVu}`);
      lines.push(b.block.hoTen);
    } else if (b.type === 'recipients') {
      lines.push('Nơi nhận:');
      b.items.forEach((item) => lines.push(`- ${item}`));
    }
  }
  return lines.filter(Boolean).join('\n');
}

export function formatVnDate(isoDate?: string): string {
  if (!isoDate) return 'ngày ... tháng ... năm 20...';
  const match = isoDate.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!match) return isoDate;
  const [, year, monthStr, dayStr] = match;
  const day = parseInt(dayStr, 10);
  const month = parseInt(monthStr, 10);
  const paddedDay = day <= 9 ? `0${day}` : `${day}`;
  const paddedMonth = month <= 2 ? `0${month}` : `${month}`;
  return `ngày ${paddedDay} tháng ${paddedMonth} năm ${year}`;
}

export function createSampleCongVan(): DocModel {
  return {
    schemaVersion: 1,
    meta: {
      title: 'Công văn triển khai chuyển đổi số hồ sơ lưu trữ 2026',
      language: 'vi',
      docType: 'cong-van',
      createdAt: '2026-11-27T08:00:00.000Z',
      vn: {
        coQuanChuQuan: 'ỦY BAN NHÂN DÂN THÀNH PHỐ HÀ NỘI',
        tenCoQuan: 'SỞ KHOA HỌC VÀ CÔNG NGHỆ',
        soKyHieu: '1248/SKHCN-VP',
        diaDanh: 'Hà Nội',
        ngayThangNam: '2026-11-27',
        tenLoai: '',
        trichYeu: 'V/v triển khai chuẩn hóa thể thức và số hóa tài liệu hành chính năm 2026',
        kinhGui: [
          'Các phòng chuyên môn trực thuộc Sở',
          'Trung tâm Ứng dụng tiến bộ Khoa học và Công nghệ',
        ],
      },
    },
    page: {
      size: 'A4',
      orientation: 'portrait',
      // Deliberately slightly off-standard left/right margins & Arial font to demonstrate validator + auto-fix!
      marginsMm: { top: 20, bottom: 20, left: 25, right: 25 },
      fontFamily: 'Arial',
      defaultFontSizePt: 12,
      pageNumber: { position: 'bottom-right', startFrom: 1 },
    },
    body: [
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: 'Thực hiện Kế hoạch chuyển đổi số và cải cách hành chính năm 2026 của Ủy ban nhân dân Thành phố, Sở Khoa học và Công nghệ đề nghị các phòng chuyên môn và đơn vị trực thuộc triển khai rà soát, chuẩn hóa toàn bộ quy trình soạn thảo văn bản điện tử theo Nghị định số 30/2020/NĐ-CP ngày 05/3/2020 của Chính phủ về công tác văn thư.',
          },
        ],
        style: { align: 'left', firstLineIndentMm: 0, lineSpacing: 1.15 },
      },
      {
        type: 'heading',
        level: 2,
        content: [{ type: 'text', text: '1. Nội dung triển khai trọng tâm', marks: ['bold'] }],
      },
      {
        type: 'list',
        ordered: false,
        numbering: 'dash',
        items: [
          {
            content: [
              {
                type: 'text',
                text: 'Thống nhất sử dụng bộ chữ tiếng Việt Unicode (Times New Roman), định lề chuẩn A4 và đánh số trang từ trang thứ hai trở đi.',
              },
            ],
          },
          {
            content: [
              {
                type: 'text',
                text: 'Áp dụng quy trình kiểm tra thể thức tự động trước khi trình lãnh đạo ký ban hành và phát hành trên hệ thống quản lý văn bản.',
              },
            ],
          },
          {
            content: [
              {
                type: 'text',
                text: 'Lưu trữ bản gốc định dạng DOCX kèm bản PDF/A đã rà soát dấu tiếng Việt đầy đủ trong thư viện số của đơn vị.',
              },
            ],
          },
        ],
      },
      {
        type: 'heading',
        level: 2,
        content: [{ type: 'text', text: '2. Tiến độ thực hiện', marks: ['bold'] }],
      },
      {
        type: 'table',
        borders: 'all',
        rows: [
          {
            cells: [
              { content: [{ type: 'text', text: 'STT', marks: ['bold'] }], header: true, align: 'center' },
              { content: [{ type: 'text', text: 'Hạng mục công việc', marks: ['bold'] }], header: true },
              { content: [{ type: 'text', text: 'Đơn vị chủ trì', marks: ['bold'] }], header: true },
              { content: [{ type: 'text', text: 'Thời hạn', marks: ['bold'] }], header: true, align: 'center' },
            ],
          },
          {
            cells: [
              { content: [{ type: 'text', text: '01' }], align: 'center' },
              { content: [{ type: 'text', text: 'Rà soát biểu mẫu văn bản hành chính' }] },
              { content: [{ type: 'text', text: 'Văn phòng Sở' }] },
              { content: [{ type: 'text', text: '10/12/2026' }], align: 'center' },
            ],
          },
          {
            cells: [
              { content: [{ type: 'text', text: '02' }], align: 'center' },
              { content: [{ type: 'text', text: 'Tập huấn công cụ kiểm tra thể thức' }] },
              { content: [{ type: 'text', text: 'Phòng Công nghệ thông tin' }] },
              { content: [{ type: 'text', text: '18/12/2026' }], align: 'center' },
            ],
          },
        ],
      },
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: 'Đề nghị Thủ trưởng các phòng, đơn vị nghiêm túc tổ chức thực hiện và gửi báo cáo kết quả về Văn phòng Sở trước ngày 25/12/2026./.',
          },
        ],
        style: { align: 'justify', firstLineIndentMm: 10, lineSpacing: 1.3 },
      },
      {
        type: 'recipients',
        items: ['Như trên;', 'Giám đốc Sở (để b/c);', 'Lưu: VT, VP (03b).'],
      },
      {
        type: 'signature',
        block: {
          quyenHan: 'KT.',
          chucVu: 'GIÁM ĐỐC\nPHÓ GIÁM ĐỐC',
          hoTen: 'Nguyễn Minh Quân',
          noteSoSign: true,
        },
      },
    ],
    resources: {},
    provenance: [],
  };
}

export function createSampleQuyetDinh(): DocModel {
  return {
    schemaVersion: 1,
    meta: {
      title: 'Quyết định ban hành Quy chế quản lý tài liệu điện tử',
      language: 'vi',
      docType: 'quyet-dinh',
      createdAt: '2026-11-26T09:30:00.000Z',
      vn: {
        coQuanChuQuan: 'BỘ NỘI VỤ',
        tenCoQuan: 'CỤC VĂN THƯ VÀ LƯU TRỮ NHÀ NƯỚC',
        soKyHieu: '412/QĐ-VTLTNN',
        diaDanh: 'Hà Nội',
        ngayThangNam: '2026-11-26',
        tenLoai: 'QUYẾT ĐỊNH',
        trichYeu: 'Về việc ban hành Quy chế lập hồ sơ và lưu trữ tài liệu điện tử nội bộ',
        canCu: [
          'Căn cứ Nghị định số 30/2020/NĐ-CP ngày 05 tháng 3 năm 2020 của Chính phủ về công tác văn thư;',
          'Theo đề nghị của Chánh Văn phòng Cục.',
        ],
      },
    },
    page: {
      size: 'A4',
      orientation: 'portrait',
      marginsMm: { top: 20, bottom: 20, left: 30, right: 15 },
      fontFamily: 'Times New Roman',
      defaultFontSizePt: 14,
      pageNumber: { position: 'top-center', startFrom: 2 },
    },
    body: [
      {
        type: 'heading',
        level: 2,
        content: [{ type: 'text', text: 'QUYẾT ĐỊNH:', marks: ['bold'] }],
      },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Điều 1. ', marks: ['bold'] },
          {
            type: 'text',
            text: 'Ban hành kèm theo Quyết định này Quy chế lập hồ sơ, chuẩn hóa thể thức và lưu trữ tài liệu điện tử áp dụng thống nhất trong toàn cơ quan.',
          },
        ],
        style: { align: 'justify', firstLineIndentMm: 10, lineSpacing: 1.3 },
      },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Điều 2. ', marks: ['bold'] },
          {
            type: 'text',
            text: 'Quyết định này có hiệu lực thi hành kể từ ngày ký. Chánh Văn phòng, Trưởng các phòng chuyên môn và toàn thể công chức, viên chức chịu trách nhiệm thi hành Quyết định này./.',
          },
        ],
        style: { align: 'justify', firstLineIndentMm: 10, lineSpacing: 1.3 },
      },
      {
        type: 'recipients',
        items: ['Như Điều 2;', 'Cổng thông tin điện tử;', 'Lưu: VT, HC.'],
      },
      {
        type: 'signature',
        block: {
          quyenHan: '',
          chucVu: 'CỤC TRƯỞNG',
          hoTen: 'Trần Hoàng Anh',
          noteSoSign: true,
        },
      },
    ],
    resources: {},
    provenance: [],
  };
}
