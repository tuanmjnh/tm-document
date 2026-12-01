import {
  createSampleCongVan,
  createSampleQuyetDinh,
  DocModelSchema,
  VnDocTypeSchema,
  type DocModel,
  type VnDocType,
} from '@/shared/docmodel/schema';
import { getKvValue, setKvValue } from '@/lib/cache/offline-db';

export const VN_JSON_TEMPLATES_KV_KEY = 'vn_docmodel_json_templates_v1';

export interface VnJsonTemplateRecord {
  id: string;
  name: string;
  description: string;
  docType: VnDocType;
  profileId: string;
  model: DocModel;
  isSystem?: boolean;
  createdAt: string;
  updatedAt: string;
}

export const VN_DOC_TYPE_LABELS: Record<VnDocType, string> = {
  'cong-van': 'Công văn',
  'quyet-dinh': 'Quyết định',
  'to-trinh': 'Tờ trình',
  'thong-bao': 'Thông báo',
  'bao-cao': 'Báo cáo',
  'ke-hoach': 'Kế hoạch',
  'bien-ban': 'Biên bản',
  'nghi-quyet': 'Nghị quyết',
  'van-ban-khac': 'Văn bản khác',
};

function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function createStandardCongVanTemplate(): DocModel {
  const base = createSampleCongVan();
  return {
    ...base,
    page: {
      size: 'A4',
      orientation: 'portrait',
      marginsMm: { top: 20, bottom: 20, left: 30, right: 15 },
      fontFamily: 'Times New Roman',
      defaultFontSizePt: 14,
      pageNumber: { position: 'top-center', startFrom: 2 },
    },
  };
}

function createStandardToTrinhTemplate(): DocModel {
  return {
    schemaVersion: 1,
    meta: {
      title: 'Tờ trình đề xuất chủ trương triển khai dự án',
      language: 'vi',
      docType: 'to-trinh',
      createdAt: '2026-11-28T08:00:00.000Z',
      vn: {
        coQuanChuQuan: 'ỦY BAN NHÂN DÂN TỈNH / THÀNH PHỐ',
        tenCoQuan: 'SỞ KẾ HOẠCH VÀ ĐẦU TƯ',
        soKyHieu: '01/TTr-SKHĐT',
        diaDanh: 'Hà Nội',
        ngayThangNam: '2026-11-28',
        tenLoai: 'TỜ TRÌNH',
        trichYeu: 'Về việc phê duyệt chủ trương đầu tư nâng cấp hệ thống số hóa tài liệu hành chính',
        kinhGui: ['Ủy ban nhân dân Thành phố'],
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
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: 'Thực hiện chương trình cải cách hành chính và chuyển đổi số năm 2026, Sở Kế hoạch và Đầu tư kính trình Ủy ban nhân dân Thành phố xem xét, phê duyệt chủ trương triển khai nâng cấp hệ thống quản lý và lưu trữ văn bản điện tử với các nội dung chủ yếu sau:',
          },
        ],
        style: { align: 'justify', firstLineIndentMm: 10, lineSpacing: 1.3 },
      },
      {
        type: 'heading',
        level: 2,
        content: [{ type: 'text', text: 'I. SỰ CẦN THIẾT VÀ CĂN CỨ PHÁP LÝ', marks: ['bold'] }],
      },
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: '1. Căn cứ Nghị định số 30/2020/NĐ-CP ngày 05 tháng 3 năm 2020 của Chính phủ về công tác văn thư.',
          },
        ],
        style: { align: 'justify', firstLineIndentMm: 10, lineSpacing: 1.3 },
      },
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: '2. Nhu cầu chuẩn hóa thể thức, kỹ thuật trình bày và lưu trữ tài liệu điện tử đồng bộ tại các phòng, ban chuyên môn.',
          },
        ],
        style: { align: 'justify', firstLineIndentMm: 10, lineSpacing: 1.3 },
      },
      {
        type: 'heading',
        level: 2,
        content: [{ type: 'text', text: 'II. NỘI DUNG ĐỀ XUẤT VÀ KINH PHÍ THỰC HIỆN', marks: ['bold'] }],
      },
      {
        type: 'list',
        ordered: false,
        numbering: 'dash',
        items: [
          {
            content: [{ type: 'text', text: 'Phạm vi áp dụng: Toàn bộ các phòng chuyên môn và đơn vị trực thuộc.' }],
          },
          {
            content: [{ type: 'text', text: 'Thời gian triển khai dự kiến: Quý I đến Quý II năm 2026.' }],
          },
          {
            content: [{ type: 'text', text: 'Nguồn kinh phí: Từ nguồn ngân sách chi thường xuyên đã được phê duyệt.' }],
          },
        ],
      },
      {
        type: 'heading',
        level: 2,
        content: [{ type: 'text', text: 'III. KIẾN NGHỊ, ĐỀ XUẤT', marks: ['bold'] }],
      },
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: 'Kính trình Ủy ban nhân dân Thành phố xem xét, quyết định phê duyệt để đơn vị sớm tổ chức triển khai theo đúng tiến độ./.',
          },
        ],
        style: { align: 'justify', firstLineIndentMm: 10, lineSpacing: 1.3 },
      },
      {
        type: 'recipients',
        items: ['Như trên;', 'Sở Tài chính (để phối hợp);', 'Lưu: VT, KHTH.'],
      },
      {
        type: 'signature',
        block: {
          quyenHan: '',
          chucVu: 'GIÁM ĐỐC',
          hoTen: 'Nguyễn Văn An',
          noteSoSign: true,
        },
      },
    ],
    resources: {},
    provenance: [],
  };
}

function createStandardThongBaoTemplate(): DocModel {
  return {
    schemaVersion: 1,
    meta: {
      title: 'Thông báo kết luận cuộc họp giao ban định kỳ',
      language: 'vi',
      docType: 'thong-bao',
      createdAt: '2026-11-28T08:00:00.000Z',
      vn: {
        coQuanChuQuan: 'CƠ QUAN CHỦ QUẢN',
        tenCoQuan: 'VĂN PHÒNG CƠ QUAN',
        soKyHieu: '15/TB-VP',
        diaDanh: 'Hà Nội',
        ngayThangNam: '2026-11-28',
        tenLoai: 'THÔNG BÁO',
        trichYeu: 'Kết luận cuộc họp giao ban công tác tháng và triển khai nhiệm vụ trọng tâm',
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
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: 'Ngày ... tháng ... năm 2026, Lãnh đạo cơ quan đã chủ trì cuộc họp giao ban công tác tháng với sự tham dự của đại diện các phòng, ban chuyên môn. Sau khi nghe báo cáo và ý kiến thảo luận, Lãnh đạo cơ quan thống nhất kết luận như sau:',
          },
        ],
        style: { align: 'justify', firstLineIndentMm: 10, lineSpacing: 1.3 },
      },
      {
        type: 'heading',
        level: 2,
        content: [{ type: 'text', text: '1. Đánh giá kết quả thực hiện thời gian qua', marks: ['bold'] }],
      },
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: 'Các đơn vị đã hoàn thành cơ bản các chỉ tiêu kế hoạch đề ra, đảm bảo tiến độ giải quyết hồ sơ hành chính và công tác văn thư lưu trữ theo quy định.',
          },
        ],
        style: { align: 'justify', firstLineIndentMm: 10, lineSpacing: 1.3 },
      },
      {
        type: 'heading',
        level: 2,
        content: [{ type: 'text', text: '2. Nhiệm vụ trọng tâm thời gian tới', marks: ['bold'] }],
      },
      {
        type: 'list',
        ordered: false,
        numbering: 'dash',
        items: [
          {
            content: [{ type: 'text', text: 'Hoàn thiện rà soát thể thức toàn bộ văn bản ban hành theo Nghị định 30/2020/NĐ-CP.' }],
          },
          {
            content: [{ type: 'text', text: 'Báo cáo tiến độ thực hiện các nhiệm vụ được giao về Văn phòng trước ngày 25 hằng tháng.' }],
          },
        ],
      },
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: 'Văn phòng thông báo kết luận của Lãnh đạo cơ quan để các phòng, đơn vị biết và tổ chức thực hiện./.',
          },
        ],
        style: { align: 'justify', firstLineIndentMm: 10, lineSpacing: 1.3 },
      },
      {
        type: 'recipients',
        items: ['Lãnh đạo cơ quan (để b/c);', 'Các phòng, đơn vị trực thuộc;', 'Lưu: VT, TH.'],
      },
      {
        type: 'signature',
        block: {
          quyenHan: 'TL.',
          chucVu: 'THỦ TRƯỞNG CƠ QUAN\nCHÁNH VĂN PHÒNG',
          hoTen: 'Lê Minh Tuấn',
          noteSoSign: true,
        },
      },
    ],
    resources: {},
    provenance: [],
  };
}

function createStandardBienBanTemplate(): DocModel {
  return {
    schemaVersion: 1,
    meta: {
      title: 'Biên bản cuộc họp / bàn giao hồ sơ',
      language: 'vi',
      docType: 'bien-ban',
      createdAt: '2026-11-28T08:00:00.000Z',
      vn: {
        coQuanChuQuan: 'CƠ QUAN CHỦ QUẢN',
        tenCoQuan: 'PHÒNG HÀNH CHÍNH - TỔNG HỢP',
        soKyHieu: '05/BB-HCTH',
        diaDanh: 'Hà Nội',
        ngayThangNam: '2026-11-28',
        tenLoai: 'BIÊN BẢN',
        trichYeu: 'Họp rà soát, nghiệm thu và bàn giao hồ sơ lưu trữ điện tử',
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
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: 'Hôm nay, vào lúc 09 giờ 00 phút, ngày ... tháng ... năm 2026, tại Phòng họp cơ quan, chúng tôi gồm các thành phần sau tiến hành họp rà soát và lập biên bản bàn giao hồ sơ:',
          },
        ],
        style: { align: 'justify', firstLineIndentMm: 10, lineSpacing: 1.3 },
      },
      {
        type: 'heading',
        level: 2,
        content: [{ type: 'text', text: 'I. THÀNH PHẦN THAM DỰ', marks: ['bold'] }],
      },
      {
        type: 'list',
        ordered: false,
        numbering: 'dash',
        items: [
          { content: [{ type: 'text', text: 'Chủ trì cuộc họp: Ông/Bà ........................................ - Chức vụ: ....................' }] },
          { content: [{ type: 'text', text: 'Thư ký cuộc họp: Ông/Bà ........................................ - Chức vụ: ....................' }] },
          { content: [{ type: 'text', text: 'Thành viên tham dự: Đại diện các phòng chuyên môn có liên quan.' }] },
        ],
      },
      {
        type: 'heading',
        level: 2,
        content: [{ type: 'text', text: 'II. NỘI DUNG LÀM VIỆC VÀ THỐNG NHẤT', marks: ['bold'] }],
      },
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: 'Các bên đã kiểm tra danh mục tài liệu, xác nhận tính đầy đủ và đúng thể thức Nghị định 30/2020/NĐ-CP của toàn bộ hồ sơ bàn giao.',
          },
        ],
        style: { align: 'justify', firstLineIndentMm: 10, lineSpacing: 1.3 },
      },
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: 'Biên bản kết thúc vào lúc 10 giờ 30 phút cùng ngày, đã được đọc lại cho các thành viên cùng nghe, nhất trí thông qua và ký tên xác nhận./.',
          },
        ],
        style: { align: 'justify', firstLineIndentMm: 10, lineSpacing: 1.3 },
      },
      {
        type: 'recipients',
        items: ['Các thành viên tham dự;', 'Lưu: VT, HS.'],
      },
      {
        type: 'signature',
        block: {
          quyenHan: '',
          chucVu: 'CHỦ TRÌ CUỘC HỌP',
          hoTen: 'Phạm Quốc Hưng',
          noteSoSign: false,
        },
      },
    ],
    resources: {},
    provenance: [],
  };
}

export function createStarterVnJsonTemplates(): VnJsonTemplateRecord[] {
  const ts = '2026-11-28T08:00:00.000Z';
  return [
    {
      id: 'tpl-nd30-cong-van',
      name: 'Công văn hành chính chuẩn NĐ 30/2020',
      description: 'Bố cục công văn trao đổi, chỉ đạo công vụ có Kính gửi, bảng tiến độ, Nơi nhận và khối ký chuẩn A4.',
      docType: 'cong-van',
      profileId: 'nd30-2020',
      model: createStandardCongVanTemplate(),
      isSystem: true,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'tpl-nd30-quyet-dinh',
      name: 'Quyết định hành chính (Quy định điều khoản)',
      description: 'Mẫu Quyết định ban hành quy chế hoặc quy định có Căn cứ pháp lý, Điều 1, Điều 2 chuẩn NĐ 30/2020.',
      docType: 'quyet-dinh',
      profileId: 'nd30-2020',
      model: createSampleQuyetDinh(),
      isSystem: true,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'tpl-nd30-to-trinh',
      name: 'Tờ trình đề xuất chủ trương / dự án',
      description: 'Cấu trúc Tờ trình 3 phần (Căn cứ - Nội dung & kinh phí - Kiến nghị) gửi cấp trên phê duyệt.',
      docType: 'to-trinh',
      profileId: 'nd30-2020',
      model: createStandardToTrinhTemplate(),
      isSystem: true,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'tpl-nd30-thong-bao',
      name: 'Thông báo kết luận / lịch làm việc',
      description: 'Mẫu Thông báo cơ quan ban hành kết luận họp giao ban, phân công nhiệm vụ và khối ký TL.',
      docType: 'thong-bao',
      profileId: 'nd30-2020',
      model: createStandardThongBaoTemplate(),
      isSystem: true,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: 'tpl-nd30-bien-ban',
      name: 'Biên bản cuộc họp / nghiệm thu hồ sơ',
      description: 'Mẫu Biên bản chuẩn hành chính ghi nhận thành phần tham dự, nội dung làm việc và xác nhận kết thúc.',
      docType: 'bien-ban',
      profileId: 'nd30-2020',
      model: createStandardBienBanTemplate(),
      isSystem: true,
      createdAt: ts,
      updatedAt: ts,
    },
  ];
}

export function serializeVnJsonTemplate(template: VnJsonTemplateRecord): string {
  return JSON.stringify(
    {
      schema: 'tm-document-nd30-template',
      schemaVersion: 1,
      template: {
        id: template.id,
        name: template.name,
        description: template.description,
        docType: template.docType,
        profileId: template.profileId,
        createdAt: template.createdAt,
        updatedAt: template.updatedAt,
        model: template.model,
      },
    },
    null,
    2
  );
}

export function parseAndValidateVnJsonTemplate(rawJson: string): VnJsonTemplateRecord {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Nội dung JSON không hợp lệ. Vui lòng kiểm tra cú pháp dấu ngoặc hoặc dấu phẩy.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Dữ liệu JSON phải là một đối tượng (object) chứa mẫu văn bản.');
  }

  const obj = parsed as Record<string, unknown>;
  const now = new Date().toISOString();

  // Format A: Wrapped TM Document template ({ schema, template: { name, model, ... } })
  // Format B: Direct template record ({ name, model, ... })
  // Format C: Raw DocModel ({ schemaVersion: 1, meta, page, body, resources })
  const candidate =
    obj.template && typeof obj.template === 'object'
      ? (obj.template as Record<string, unknown>)
      : obj;

  const rawModel =
    candidate.model && typeof candidate.model === 'object' ? candidate.model : candidate;

  const validatedModelResult = DocModelSchema.safeParse(rawModel);
  if (!validatedModelResult.success) {
    const firstIssue = validatedModelResult.error.issues[0];
    const pathLabel = firstIssue?.path?.length ? firstIssue.path.join('.') : 'root';
    throw new Error(
      `Cấu trúc DocModel NĐ 30/2020 không hợp lệ tại "${pathLabel}": ${firstIssue?.message || 'Sai định dạng'}.`
    );
  }

  const model = validatedModelResult.data;
  const rawDocType =
    typeof candidate.docType === 'string' ? candidate.docType : model.meta.docType || 'cong-van';
  const docTypeParsed = VnDocTypeSchema.safeParse(rawDocType);
  const docType: VnDocType = docTypeParsed.success ? docTypeParsed.data : 'van-ban-khac';

  const name =
    typeof candidate.name === 'string' && candidate.name.trim()
      ? candidate.name.trim().slice(0, 140)
      : model.meta.title?.trim() || `Mẫu ${VN_DOC_TYPE_LABELS[docType]} (JSON)`;

  const description =
    typeof candidate.description === 'string' && candidate.description.trim()
      ? candidate.description.trim().slice(0, 400)
      : model.meta.vn?.trichYeu?.trim() || 'Mẫu cấu trúc văn bản hành chính NĐ 30/2020 nhập từ JSON.';

  const profileId =
    typeof candidate.profileId === 'string' && candidate.profileId.trim()
      ? candidate.profileId.trim()
      : 'nd30-2020';

  return {
    id: `tpl-json-${crypto.randomUUID()}`,
    name,
    description,
    docType,
    profileId,
    model: {
      ...model,
      meta: {
        ...model.meta,
        docType,
      },
    },
    isSystem: false,
    createdAt: typeof candidate.createdAt === 'string' ? candidate.createdAt : now,
    updatedAt: now,
  };
}

export function cloneDocModelFromTemplate(template: VnJsonTemplateRecord): DocModel {
  const cloned = structuredClone(template.model);
  const nowIso = new Date().toISOString();
  cloned.meta = {
    ...cloned.meta,
    docType: template.docType,
    createdAt: nowIso,
    vn: {
      tenCoQuan: cloned.meta.vn?.tenCoQuan || 'TÊN CƠ QUAN BAN HÀNH',
      ...cloned.meta.vn,
      ngayThangNam: todayIsoDate(),
    },
  };
  return cloned;
}

export async function listVnJsonTemplates(): Promise<VnJsonTemplateRecord[]> {
  const stored = await getKvValue<VnJsonTemplateRecord[]>(VN_JSON_TEMPLATES_KV_KEY, []);
  if (!Array.isArray(stored) || stored.length === 0) {
    const starters = createStarterVnJsonTemplates();
    await setKvValue(VN_JSON_TEMPLATES_KV_KEY, starters);
    return starters;
  }
  return stored;
}

export async function saveVnJsonTemplate(
  record: VnJsonTemplateRecord
): Promise<VnJsonTemplateRecord[]> {
  const current = await listVnJsonTemplates();
  const idx = current.findIndex((item) => item.id === record.id);
  const next =
    idx >= 0
      ? current.map((item, i) => (i === idx ? { ...record, updatedAt: new Date().toISOString() } : item))
      : [{ ...record, updatedAt: new Date().toISOString() }, ...current];
  await setKvValue(VN_JSON_TEMPLATES_KV_KEY, next);
  return next;
}

export async function deleteVnJsonTemplate(id: string): Promise<VnJsonTemplateRecord[]> {
  const current = await listVnJsonTemplates();
  const next = current.filter((item) => item.id !== id);
  await setKvValue(VN_JSON_TEMPLATES_KV_KEY, next);
  return next;
}

export async function resetStarterVnJsonTemplates(): Promise<VnJsonTemplateRecord[]> {
  const current = await listVnJsonTemplates();
  const starters = createStarterVnJsonTemplates();
  const starterIds = new Set(starters.map((s) => s.id));
  const customOnly = current.filter((item) => !starterIds.has(item.id) && !item.isSystem);
  const merged = [...customOnly, ...starters];
  await setKvValue(VN_JSON_TEMPLATES_KV_KEY, merged);
  return merged;
}
