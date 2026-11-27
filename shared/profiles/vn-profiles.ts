import type { DocModel, PageSetup } from '@/shared/docmodel/schema';
import { inlineToPlainText } from '@/shared/docmodel/schema';

export type ComponentId =
  | 'quocHieu'
  | 'tieuNgu'
  | 'tenCoQuanChuQuan'
  | 'tenCoQuan'
  | 'soKyHieu'
  | 'diaDanhNgayThang'
  | 'tenLoai'
  | 'trichYeu'
  | 'noiDung'
  | 'heading1'
  | 'heading2'
  | 'noiNhanLabel'
  | 'noiNhanList'
  | 'chucVuKy'
  | 'hoTenKy'
  | 'soTrang';

export interface ComponentStyle {
  label: string;
  sizePt: number | { min: number; max: number };
  bold?: boolean;
  italic?: boolean;
  caps?: boolean;
  align?: 'left' | 'center' | 'right' | 'justify';
  firstLineIndentMm?: number | { min: number; max: number };
  lineSpacing?: number | { min: number; max: number };
  spaceAfterPt?: number;
}

export interface LegalChecklistItem {
  id: string;
  clause: string;
  label: string;
  checked: boolean;
}

export interface StyleProfile {
  id: string;
  name: string;
  shortName: string;
  legalBasis: string[];
  verified: boolean;
  isSystem: boolean;
  version: number;
  description: string;
  page: PageSetup;
  marginBoundsMm: {
    top: { min: number; max: number };
    bottom: { min: number; max: number };
    left: { min: number; max: number };
    right: { min: number; max: number };
  };
  font: { family: string; color: string };
  components: Record<ComponentId, ComponentStyle>;
  checklist: LegalChecklistItem[];
}

export interface Violation {
  ruleId: string;
  severity: 'error' | 'warning' | 'info';
  blockPath: string;
  message: string;
  source?: string;
  autoFixable: boolean;
  currentValue?: string;
  expectedValue?: string;
}

export interface AppliedFix {
  ruleId: string;
  description: string;
  before: string;
  after: string;
}

export const SYSTEM_PROFILES: StyleProfile[] = [
  {
    id: 'vn-nd30-2020',
    name: 'Nghị định 30/2020/NĐ-CP (Hành chính)',
    shortName: 'NĐ 30/2020',
    legalBasis: [
      'Nghị định số 30/2020/NĐ-CP ngày 05/3/2020 của Chính phủ về công tác văn thư',
      'Phụ lục I — Thể thức và kỹ thuật trình bày văn bản hành chính',
    ],
    verified: false,
    isSystem: true,
    version: 1,
    description:
      'Bộ quy chuẩn thể thức văn bản hành chính phổ biến: khổ A4, Times New Roman, lề trái 30–35mm, đánh số trang từ trang 2 tại giữa lề trên.',
    page: {
      size: 'A4',
      orientation: 'portrait',
      marginsMm: { top: 20, bottom: 20, left: 30, right: 15 },
      fontFamily: 'Times New Roman',
      defaultFontSizePt: 14,
      pageNumber: { position: 'top-center', startFrom: 2 },
    },
    marginBoundsMm: {
      top: { min: 20, max: 25 },
      bottom: { min: 20, max: 25 },
      left: { min: 30, max: 35 },
      right: { min: 15, max: 20 },
    },
    font: { family: 'Times New Roman', color: '#000000' },
    components: {
      quocHieu: { label: 'Quốc hiệu', sizePt: { min: 12, max: 13 }, bold: true, caps: true, align: 'center' },
      tieuNgu: { label: 'Tiêu ngữ', sizePt: { min: 13, max: 14 }, bold: true, align: 'center' },
      tenCoQuanChuQuan: { label: 'Cơ quan chủ quản', sizePt: { min: 12, max: 13 }, caps: true, align: 'center' },
      tenCoQuan: { label: 'Cơ quan ban hành', sizePt: { min: 12, max: 13 }, bold: true, caps: true, align: 'center' },
      soKyHieu: { label: 'Số, ký hiệu', sizePt: 13, align: 'center' },
      diaDanhNgayThang: { label: 'Địa danh, ngày tháng', sizePt: { min: 13, max: 14 }, italic: true, align: 'center' },
      tenLoai: { label: 'Tên loại văn bản', sizePt: { min: 13, max: 14 }, bold: true, caps: true, align: 'center' },
      trichYeu: { label: 'Trích yếu nội dung', sizePt: { min: 13, max: 14 }, bold: true, align: 'center' },
      noiDung: {
        label: 'Nội dung văn bản',
        sizePt: { min: 13, max: 14 },
        align: 'justify',
        firstLineIndentMm: { min: 10, max: 12.7 },
        lineSpacing: { min: 1.0, max: 1.5 },
        spaceAfterPt: 6,
      },
      heading1: { label: 'Đề mục cấp 1', sizePt: 14, bold: true, align: 'left' },
      heading2: { label: 'Đề mục cấp 2', sizePt: 14, bold: true, align: 'left' },
      noiNhanLabel: { label: 'Nhãn Nơi nhận', sizePt: 12, bold: true, italic: true, align: 'left' },
      noiNhanList: { label: 'Danh sách Nơi nhận', sizePt: 11, align: 'left' },
      chucVuKy: { label: 'Chức vụ người ký', sizePt: { min: 13, max: 14 }, bold: true, caps: true, align: 'center' },
      hoTenKy: { label: 'Họ tên người ký', sizePt: { min: 13, max: 14 }, bold: true, align: 'center' },
      soTrang: { label: 'Số trang (từ trang 2)', sizePt: { min: 13, max: 14 }, align: 'center' },
    },
    checklist: [
      { id: 'c1', clause: 'Phụ lục I, Phần I, mục 1', label: 'Khổ giấy A4 (210 × 297 mm) và lề trên/dưới 20–25mm, trái 30–35mm, phải 15–20mm', checked: false },
      { id: 'c2', clause: 'Phụ lục I, Phần I, mục 3', label: 'Phông chữ tiếng Việt Times New Roman, bộ mã Unicode TCVN 6909:2001, màu đen', checked: false },
      { id: 'c3', clause: 'Phụ lục I, Phần I, mục 4', label: 'Đánh số trang bằng chữ số Ả Rập, cỡ 13–14, đặt canh giữa theo chiều ngang trong phần lề trên, không hiển thị ở trang thứ nhất', checked: false },
      { id: 'c4', clause: 'Phụ lục I, Phần II', label: 'Bố cục Quốc hiệu, Tiêu ngữ, Tên cơ quan, Số ký hiệu đúng bảng 2 cột không viền', checked: false },
    ],
  },
  {
    id: 'vn-dang-05hd-2026',
    name: 'Hướng dẫn 05-HD/VPTW (Văn bản của Đảng)',
    shortName: '05-HD/VPTW',
    legalBasis: [
      'Hướng dẫn số 05-HD/VPTW ngày 27/5/2026 của Văn phòng Trung ương Đảng',
      'Thể thức và kỹ thuật trình bày văn bản của Đảng Cộng sản Việt Nam',
    ],
    verified: false,
    isSystem: true,
    version: 1,
    description:
      'Bộ thông số seed cho văn bản của Đảng (đặt cờ verified: false, cần đối chiếu nguyên văn Hướng dẫn 05-HD/VPTW trước khi phát hành chính thức).',
    page: {
      size: 'A4',
      orientation: 'portrait',
      marginsMm: { top: 20, bottom: 20, left: 30, right: 15 },
      fontFamily: 'Times New Roman',
      defaultFontSizePt: 14,
      pageNumber: { position: 'top-center', startFrom: 2 },
    },
    marginBoundsMm: {
      top: { min: 20, max: 25 },
      bottom: { min: 20, max: 25 },
      left: { min: 30, max: 35 },
      right: { min: 15, max: 20 },
    },
    font: { family: 'Times New Roman', color: '#000000' },
    components: {
      quocHieu: { label: 'Tiêu đề Đảng Cộng sản Việt Nam', sizePt: 15, bold: true, caps: true, align: 'center' },
      tieuNgu: { label: 'Dòng kẻ dưới tiêu đề', sizePt: 14, bold: true, align: 'center' },
      tenCoQuanChuQuan: { label: 'Cấp ủy cấp trên', sizePt: 13, caps: true, align: 'center' },
      tenCoQuan: { label: 'Cơ quan ban hành', sizePt: 13, bold: true, caps: true, align: 'center' },
      soKyHieu: { label: 'Số, ký hiệu', sizePt: 13, align: 'center' },
      diaDanhNgayThang: { label: 'Địa danh, ngày tháng', sizePt: 14, italic: true, align: 'center' },
      tenLoai: { label: 'Tên loại văn bản', sizePt: 15, bold: true, caps: true, align: 'center' },
      trichYeu: { label: 'Trích yếu nội dung', sizePt: 14, bold: true, align: 'center' },
      noiDung: {
        label: 'Nội dung văn bản',
        sizePt: 14,
        align: 'justify',
        firstLineIndentMm: { min: 10, max: 12.7 },
        lineSpacing: { min: 1.0, max: 1.5 },
        spaceAfterPt: 6,
      },
      heading1: { label: 'Đề mục cấp 1', sizePt: 14, bold: true, align: 'left' },
      heading2: { label: 'Đề mục cấp 2', sizePt: 14, bold: true, align: 'left' },
      noiNhanLabel: { label: 'Nhãn Nơi nhận', sizePt: 12, bold: true, italic: true, align: 'left' },
      noiNhanList: { label: 'Danh sách Nơi nhận', sizePt: 12, align: 'left' },
      chucVuKy: { label: 'Chức vụ người ký', sizePt: 14, bold: true, caps: true, align: 'center' },
      hoTenKy: { label: 'Họ tên người ký', sizePt: 14, bold: true, align: 'center' },
      soTrang: { label: 'Số trang (từ trang 2)', sizePt: 14, align: 'center' },
    },
    checklist: [
      { id: 'd1', clause: '05-HD/VPTW (2026)', label: 'Đối chiếu nguyên văn tiêu đề ĐẢNG CỘNG SẢN VIỆT NAM và quy chuẩn ngôi sao/đường kẻ', checked: false },
      { id: 'd2', clause: '05-HD/VPTW (2026)', label: 'Xác minh cỡ chữ nội dung (14pt) và cỡ chữ Nơi nhận theo hướng dẫn mới', checked: false },
    ],
  },
  {
    id: 'vn-van-ban-hop-nhat',
    name: 'Nghị định 250/2026/NĐ-CP (Văn bản hợp nhất)',
    shortName: 'NĐ 250/2026',
    legalBasis: [
      'Nghị định số 250/2026/NĐ-CP (hiệu lực 01/7/2026) về kỹ thuật trình bày văn bản hợp nhất',
    ],
    verified: false,
    isSystem: true,
    version: 1,
    description:
      'Bộ quy chuẩn kỹ thuật trình bày văn bản hợp nhất, bao gồm ghi chú nguồn sửa đổi, bổ sung và đánh số điều khoản hợp nhất.',
    page: {
      size: 'A4',
      orientation: 'portrait',
      marginsMm: { top: 20, bottom: 20, left: 30, right: 15 },
      fontFamily: 'Times New Roman',
      defaultFontSizePt: 14,
      pageNumber: { position: 'top-center', startFrom: 2 },
    },
    marginBoundsMm: {
      top: { min: 20, max: 25 },
      bottom: { min: 20, max: 25 },
      left: { min: 30, max: 35 },
      right: { min: 15, max: 20 },
    },
    font: { family: 'Times New Roman', color: '#000000' },
    components: {
      quocHieu: { label: 'Quốc hiệu', sizePt: 13, bold: true, caps: true, align: 'center' },
      tieuNgu: { label: 'Tiêu ngữ', sizePt: 14, bold: true, align: 'center' },
      tenCoQuanChuQuan: { label: 'Cơ quan chủ quản', sizePt: 13, caps: true, align: 'center' },
      tenCoQuan: { label: 'Cơ quan hợp nhất', sizePt: 13, bold: true, caps: true, align: 'center' },
      soKyHieu: { label: 'Số VBHN', sizePt: 13, align: 'center' },
      diaDanhNgayThang: { label: 'Địa danh, ngày tháng', sizePt: 14, italic: true, align: 'center' },
      tenLoai: { label: 'Tên văn bản hợp nhất', sizePt: 14, bold: true, caps: true, align: 'center' },
      trichYeu: { label: 'Trích yếu nội dung', sizePt: 14, bold: true, align: 'center' },
      noiDung: {
        label: 'Nội dung điều khoản',
        sizePt: 14,
        align: 'justify',
        firstLineIndentMm: { min: 10, max: 12.7 },
        lineSpacing: { min: 1.0, max: 1.5 },
        spaceAfterPt: 6,
      },
      heading1: { label: 'Chương / Mục', sizePt: 14, bold: true, align: 'center' },
      heading2: { label: 'Điều khoản', sizePt: 14, bold: true, align: 'left' },
      noiNhanLabel: { label: 'Nhãn Nơi nhận', sizePt: 12, bold: true, italic: true, align: 'left' },
      noiNhanList: { label: 'Danh sách Nơi nhận', sizePt: 11, align: 'left' },
      chucVuKy: { label: 'Xác thực văn bản hợp nhất', sizePt: 14, bold: true, caps: true, align: 'center' },
      hoTenKy: { label: 'Họ tên người ký xác thực', sizePt: 14, bold: true, align: 'center' },
      soTrang: { label: 'Số trang (từ trang 2)', sizePt: 14, align: 'center' },
    },
    checklist: [
      { id: 'h1', clause: 'NĐ 250/2026/NĐ-CP', label: 'Đối chiếu quy cách chú thích (footnote) trích dẫn văn bản sửa đổi, bổ sung', checked: false },
      { id: 'h2', clause: 'NĐ 250/2026/NĐ-CP', label: 'Xác nhận ký hiệu số văn bản hợp nhất (VD: 01/VBHN-BNV)', checked: false },
    ],
  },
];

export function validateDocModel(model: DocModel, profile: StyleProfile): Violation[] {
  const violations: Violation[] = [];

  // 1. Page size
  if (model.page.size !== 'A4') {
    violations.push({
      ruleId: 'PAGE.SIZE',
      severity: 'error',
      blockPath: 'page.size',
      message: 'Khổ giấy chưa đúng chuẩn A4 (210 × 297 mm).',
      source: profile.legalBasis[0],
      autoFixable: true,
      currentValue: typeof model.page.size === 'string' ? model.page.size : `${model.page.size.widthMm}×${model.page.size.heightMm}mm`,
      expectedValue: 'A4',
    });
  }

  // 2. Margins
  const { top, bottom, left, right } = model.page.marginsMm;
  const b = profile.marginBoundsMm;
  if (
    top < b.top.min ||
    top > b.top.max ||
    bottom < b.bottom.min ||
    bottom > b.bottom.max ||
    left < b.left.min ||
    left > b.left.max ||
    right < b.right.min ||
    right > b.right.max
  ) {
    violations.push({
      ruleId: 'PAGE.MARGINS',
      severity: 'error',
      blockPath: 'page.marginsMm',
      message: `Lề trang (${top}/${bottom}/${left}/${right} mm) nằm ngoài ngưỡng chuẩn (Trên/Dưới ${b.top.min}–${b.top.max}mm, Trái ${b.left.min}–${b.left.max}mm, Phải ${b.right.min}–${b.right.max}mm).`,
      source: 'Phụ lục I — Định lề trang',
      autoFixable: true,
      currentValue: `T:${top} D:${bottom} L:${left} R:${right} mm`,
      expectedValue: `T:${profile.page.marginsMm.top} D:${profile.page.marginsMm.bottom} L:${profile.page.marginsMm.left} R:${profile.page.marginsMm.right} mm`,
    });
  }

  // 3. Page numbering
  if (
    !model.page.pageNumber ||
    model.page.pageNumber.position !== 'top-center' ||
    model.page.pageNumber.startFrom !== 2
  ) {
    violations.push({
      ruleId: 'PAGE.NUMBERING',
      severity: 'warning',
      blockPath: 'page.pageNumber',
      message: 'Số trang cần đặt canh giữa ở lề trên và không hiển thị ở trang thứ nhất (bắt đầu từ trang 2).',
      source: 'Phụ lục I — Đánh số trang',
      autoFixable: true,
      currentValue: model.page.pageNumber
        ? `${model.page.pageNumber.position}, từ trang ${model.page.pageNumber.startFrom}`
        : 'Chưa thiết lập',
      expectedValue: 'top-center, từ trang 2',
    });
  }

  // 4. Font family
  const currentFont = model.page.fontFamily || 'Times New Roman';
  if (currentFont.toLowerCase() !== profile.font.family.toLowerCase()) {
    violations.push({
      ruleId: 'FONT.FAMILY',
      severity: 'error',
      blockPath: 'page.fontFamily',
      message: `Phông chữ hiện tại là "${currentFont}", cần chuyển sang "${profile.font.family}" (Unicode).`,
      source: 'Phụ lục I — Phông chữ',
      autoFixable: true,
      currentValue: currentFont,
      expectedValue: profile.font.family,
    });
  }

  // 5. Font size
  const noiDungSize = profile.components.noiDung.sizePt;
  const minPt = typeof noiDungSize === 'number' ? noiDungSize : noiDungSize.min;
  const maxPt = typeof noiDungSize === 'number' ? noiDungSize : noiDungSize.max;
  const curPt = model.page.defaultFontSizePt ?? 14;
  if (curPt < minPt || curPt > maxPt) {
    violations.push({
      ruleId: 'FONT.SIZE',
      severity: 'error',
      blockPath: 'page.defaultFontSizePt',
      message: `Cỡ chữ nội dung (${curPt}pt) không nằm trong khoảng quy định (${minPt}–${maxPt}pt).`,
      source: 'Phụ lục I — Cỡ chữ nội dung',
      autoFixable: true,
      currentValue: `${curPt}pt`,
      expectedValue: `${profile.page.defaultFontSizePt ?? 14}pt`,
    });
  }

  // 6. VN Header checks
  const vn = model.meta.vn;
  if (!vn || !vn.tenCoQuan?.trim()) {
    violations.push({
      ruleId: 'HEADER.AGENCY',
      severity: 'error',
      blockPath: 'meta.vn.tenCoQuan',
      message: 'Thiếu tên cơ quan, tổ chức ban hành văn bản.',
      source: 'Phụ lục I — Tên cơ quan ban hành',
      autoFixable: false,
    });
  } else if (vn.tenCoQuan !== vn.tenCoQuan.toUpperCase()) {
    violations.push({
      ruleId: 'CAPITALIZATION.AGENCY',
      severity: 'warning',
      blockPath: 'meta.vn.tenCoQuan',
      message: 'Tên cơ quan ban hành phải trình bày bằng chữ in hoa.',
      source: 'Phụ lục I — Tên cơ quan ban hành',
      autoFixable: true,
      currentValue: vn.tenCoQuan,
      expectedValue: vn.tenCoQuan.toUpperCase(),
    });
  }

  if (vn?.coQuanChuQuan && vn.coQuanChuQuan !== vn.coQuanChuQuan.toUpperCase()) {
    violations.push({
      ruleId: 'CAPITALIZATION.PARENT_AGENCY',
      severity: 'warning',
      blockPath: 'meta.vn.coQuanChuQuan',
      message: 'Tên cơ quan chủ quản trực tiếp phải viết in hoa.',
      source: 'Phụ lục I — Cơ quan chủ quản',
      autoFixable: true,
      currentValue: vn.coQuanChuQuan,
      expectedValue: vn.coQuanChuQuan.toUpperCase(),
    });
  }

  if (!vn?.soKyHieu?.trim()) {
    violations.push({
      ruleId: 'HEADER.SO_KY_HIEU',
      severity: 'warning',
      blockPath: 'meta.vn.soKyHieu',
      message: 'Chưa điền số và ký hiệu văn bản (ví dụ: 123/UBND-VP).',
      source: 'Phụ lục I — Số, ký hiệu văn bản',
      autoFixable: false,
    });
  }

  if (!vn?.ngayThangNam?.trim()) {
    violations.push({
      ruleId: 'DATE.MISSING',
      severity: 'warning',
      blockPath: 'meta.vn.ngayThangNam',
      message: 'Chưa có ngày, tháng, năm ban hành văn bản.',
      source: 'Phụ lục I — Địa danh và thời gian ban hành',
      autoFixable: true,
      currentValue: 'Trống',
      expectedValue: new Date().toISOString().slice(0, 10),
    });
  }

  // 7. Body paragraph alignment & indent
  let unalignedCount = 0;
  let unindentedCount = 0;
  model.body.forEach((blk) => {
    if (blk.type === 'paragraph') {
      const text = inlineToPlainText(blk.content).trim();
      if (text.length > 40) {
        if (blk.style?.align && blk.style.align !== 'justify') unalignedCount++;
        if (blk.style?.firstLineIndentMm !== undefined && blk.style.firstLineIndentMm < 10) {
          unindentedCount++;
        }
      }
    }
  });

  if (unalignedCount > 0) {
    violations.push({
      ruleId: 'BODY.ALIGNMENT',
      severity: 'warning',
      blockPath: 'body',
      message: `Có ${unalignedCount} đoạn văn bản nội dung chưa căn đều hai bên (justify).`,
      source: 'Phụ lục I — Kỹ thuật trình bày nội dung',
      autoFixable: true,
      currentValue: `${unalignedCount} đoạn chưa căn đều`,
      expectedValue: 'Căn đều hai bên (justify)',
    });
  }

  if (unindentedCount > 0) {
    violations.push({
      ruleId: 'BODY.INDENT',
      severity: 'warning',
      blockPath: 'body',
      message: `Có ${unindentedCount} đoạn văn bản có thụt đầu dòng dưới 1,0 cm (chuẩn 1,0–1,27 cm).`,
      source: 'Phụ lục I — Thụt lề đầu dòng',
      autoFixable: true,
      currentValue: `< 10 mm`,
      expectedValue: '10 mm (1,0 cm)',
    });
  }

  // 8. Signature & Recipients check
  const hasSignature = model.body.some((blk) => blk.type === 'signature');
  if (!hasSignature) {
    violations.push({
      ruleId: 'SIGN.MISSING',
      severity: 'warning',
      blockPath: 'body',
      message: 'Văn bản chưa có khối chức vụ, họ tên và vị trí chữ ký của người có thẩm quyền.',
      source: 'Phụ lục I — Chức vụ, họ tên và chữ ký',
      autoFixable: false,
    });
  }

  const hasRecipients = model.body.some((blk) => blk.type === 'recipients');
  if (!hasRecipients) {
    violations.push({
      ruleId: 'RECIPIENTS.MISSING',
      severity: 'info',
      blockPath: 'body',
      message: 'Văn bản chưa có mục "Nơi nhận:" ở cuối trang.',
      source: 'Phụ lục I — Nơi nhận',
      autoFixable: true,
      currentValue: 'Không có',
      expectedValue: 'Thêm khối Nơi nhận mặc định',
    });
  }

  return violations;
}

export function autoFixDocModel(
  model: DocModel,
  profile: StyleProfile,
  ruleIds?: string[]
): { model: DocModel; applied: AppliedFix[] } {
  const next: DocModel = structuredClone(model);
  const applied: AppliedFix[] = [];
  const shouldFix = (id: string) => !ruleIds || ruleIds.includes(id);

  if (shouldFix('PAGE.SIZE') && next.page.size !== 'A4') {
    applied.push({
      ruleId: 'PAGE.SIZE',
      description: 'Chuẩn hóa khổ giấy về A4 (210 × 297 mm)',
      before: String(next.page.size),
      after: 'A4',
    });
    next.page.size = 'A4';
  }

  if (shouldFix('PAGE.MARGINS')) {
    const cur = next.page.marginsMm;
    const b = profile.marginBoundsMm;
    const outOfBounds =
      cur.top < b.top.min ||
      cur.top > b.top.max ||
      cur.bottom < b.bottom.min ||
      cur.bottom > b.bottom.max ||
      cur.left < b.left.min ||
      cur.left > b.left.max ||
      cur.right < b.right.min ||
      cur.right > b.right.max;
    if (outOfBounds) {
      const before = `T:${cur.top} D:${cur.bottom} L:${cur.left} R:${cur.right} mm`;
      next.page.marginsMm = { ...profile.page.marginsMm };
      const a = next.page.marginsMm;
      applied.push({
        ruleId: 'PAGE.MARGINS',
        description: 'Điều chỉnh lề trang theo chuẩn thể thức',
        before,
        after: `T:${a.top} D:${a.bottom} L:${a.left} R:${a.right} mm`,
      });
    }
  }

  if (
    shouldFix('PAGE.NUMBERING') &&
    (!next.page.pageNumber ||
      next.page.pageNumber.position !== 'top-center' ||
      next.page.pageNumber.startFrom !== 2)
  ) {
    applied.push({
      ruleId: 'PAGE.NUMBERING',
      description: 'Thiết lập số trang canh giữa lề trên, bắt đầu từ trang 2',
      before: next.page.pageNumber
        ? `${next.page.pageNumber.position} (từ trang ${next.page.pageNumber.startFrom})`
        : 'Chưa có',
      after: 'top-center (từ trang 2)',
    });
    next.page.pageNumber = { position: 'top-center', startFrom: 2 };
  }

  if (
    shouldFix('FONT.FAMILY') &&
    (next.page.fontFamily || '').toLowerCase() !== profile.font.family.toLowerCase()
  ) {
    applied.push({
      ruleId: 'FONT.FAMILY',
      description: `Chuyển phông chữ toàn văn bản sang ${profile.font.family}`,
      before: next.page.fontFamily || 'Mặc định',
      after: profile.font.family,
    });
    next.page.fontFamily = profile.font.family;
  }

  if (shouldFix('FONT.SIZE')) {
    const noiDungSize = profile.components.noiDung.sizePt;
    const minPt = typeof noiDungSize === 'number' ? noiDungSize : noiDungSize.min;
    const maxPt = typeof noiDungSize === 'number' ? noiDungSize : noiDungSize.max;
    const curPt = next.page.defaultFontSizePt ?? 14;
    if (curPt < minPt || curPt > maxPt) {
      const targetPt = profile.page.defaultFontSizePt ?? 14;
      applied.push({
        ruleId: 'FONT.SIZE',
        description: `Điều chỉnh cỡ chữ nội dung về ${targetPt}pt`,
        before: `${curPt}pt`,
        after: `${targetPt}pt`,
      });
      next.page.defaultFontSizePt = targetPt;
    }
  }

  if (
    shouldFix('CAPITALIZATION.AGENCY') &&
    next.meta.vn?.tenCoQuan &&
    next.meta.vn.tenCoQuan !== next.meta.vn.tenCoQuan.toUpperCase()
  ) {
    const before = next.meta.vn.tenCoQuan;
    next.meta.vn.tenCoQuan = before.toUpperCase();
    applied.push({
      ruleId: 'CAPITALIZATION.AGENCY',
      description: 'Viết in hoa tên cơ quan ban hành',
      before,
      after: next.meta.vn.tenCoQuan,
    });
  }

  if (
    shouldFix('CAPITALIZATION.PARENT_AGENCY') &&
    next.meta.vn?.coQuanChuQuan &&
    next.meta.vn.coQuanChuQuan !== next.meta.vn.coQuanChuQuan.toUpperCase()
  ) {
    const before = next.meta.vn.coQuanChuQuan;
    next.meta.vn.coQuanChuQuan = before.toUpperCase();
    applied.push({
      ruleId: 'CAPITALIZATION.PARENT_AGENCY',
      description: 'Viết in hoa tên cơ quan chủ quản',
      before,
      after: next.meta.vn.coQuanChuQuan,
    });
  }

  if (shouldFix('DATE.MISSING') && next.meta.vn && !next.meta.vn.ngayThangNam) {
    const today = new Date().toISOString().slice(0, 10);
    next.meta.vn.ngayThangNam = today;
    applied.push({
      ruleId: 'DATE.MISSING',
      description: 'Điền ngày ban hành hiện tại',
      before: 'Trống',
      after: today,
    });
  }

  if (shouldFix('BODY.ALIGNMENT') || shouldFix('BODY.INDENT')) {
    let fixedAlign = 0;
    let fixedIndent = 0;
    next.body = next.body.map((blk) => {
      if (blk.type !== 'paragraph') return blk;
      const text = inlineToPlainText(blk.content).trim();
      if (text.length <= 40) return blk;
      const style = { ...(blk.style || {}) };
      if (shouldFix('BODY.ALIGNMENT') && style.align !== 'justify') {
        style.align = 'justify';
        fixedAlign++;
      }
      if (shouldFix('BODY.INDENT') && (style.firstLineIndentMm === undefined || style.firstLineIndentMm < 10)) {
        style.firstLineIndentMm = 10;
        fixedIndent++;
      }
      style.lineSpacing = style.lineSpacing && style.lineSpacing >= 1.0 && style.lineSpacing <= 1.5 ? style.lineSpacing : 1.3;
      return { ...blk, style };
    });
    if (fixedAlign > 0) {
      applied.push({
        ruleId: 'BODY.ALIGNMENT',
        description: `Căn đều hai bên cho ${fixedAlign} đoạn nội dung`,
        before: 'Chưa căn đều',
        after: 'justify',
      });
    }
    if (fixedIndent > 0) {
      applied.push({
        ruleId: 'BODY.INDENT',
        description: `Thụt lề đầu dòng 10 mm cho ${fixedIndent} đoạn nội dung`,
        before: '< 10 mm',
        after: '10 mm (1,0 cm)',
      });
    }
  }

  if (shouldFix('RECIPIENTS.MISSING') && !next.body.some((b) => b.type === 'recipients')) {
    next.body.push({
      type: 'recipients',
      items: ['Như trên;', 'Lưu: VT.'],
    });
    applied.push({
      ruleId: 'RECIPIENTS.MISSING',
      description: 'Bổ sung khối Nơi nhận mặc định',
      before: 'Không có',
      after: 'Nơi nhận: Như trên; Lưu: VT.',
    });
  }

  return { model: next, applied };
}
