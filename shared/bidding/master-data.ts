import type { DocModel, VnDocType } from '@/shared/docmodel/schema';
import {
  computeSuggestedTaskDueDate,
  formatBiddingMoney,
  type BiddingActionHint,
  type BiddingContractType,
  type BiddingPackageType,
  type BiddingProject,
  type BiddingRoleType,
  type BiddingSelectionMethod,
  type BiddingStage,
  type BiddingTask,
  type BiddingTaskStatus,
} from '@/shared/bidding/schema';

// ============================================================================
// DISPLAY METADATA (VI / EN)
// ============================================================================

export const BIDDING_PACKAGE_TYPE_META: Record<
  BiddingPackageType,
  {
    code: BiddingPackageType;
    labelVi: string;
    labelEn: string;
    acceptanceHintVi: string;
    acceptanceHintEn: string;
  }
> = {
  GOODS: {
    code: 'GOODS',
    labelVi: 'Mua sắm hàng hóa',
    labelEn: 'Goods Procurement',
    acceptanceHintVi: 'CO/CQ, Packing List, Biên bản bàn giao lắp đặt, Bảo hành',
    acceptanceHintEn: 'CO/CQ, Packing List, Installation Handover, Warranty',
  },
  CONSTRUCTION: {
    code: 'CONSTRUCTION',
    labelVi: 'Xây lắp',
    labelEn: 'Construction Works',
    acceptanceHintVi:
      'Hồ sơ hoàn công, Nhật ký thi công, Nghiệm thu vật liệu đầu vào, Bản vẽ hoàn công',
    acceptanceHintEn: 'As-built dossier, Site log, Input material acceptance, As-built drawings',
  },
  CONSULTING: {
    code: 'CONSULTING',
    labelVi: 'Dịch vụ tư vấn',
    labelEn: 'Consulting Services',
    acceptanceHintVi: 'Báo cáo chuyên môn, Hồ sơ thiết kế, Thuyết minh, Chứng chỉ hành nghề',
    acceptanceHintEn: 'Expert report, Design dossier, Narrative, Practicing certificates',
  },
  NON_CONSULTING: {
    code: 'NON_CONSULTING',
    labelVi: 'Dịch vụ phi tư vấn',
    labelEn: 'Non-Consulting Services',
    acceptanceHintVi: 'Biên bản xác nhận khối lượng định kỳ, SLA (Cam kết chất lượng dịch vụ)',
    acceptanceHintEn: 'Periodic volume confirmation minutes, Service Level Agreement (SLA)',
  },
  MIXED: {
    code: 'MIXED',
    labelVi: 'Gói thầu hỗn hợp (EP, EC, PC, EPC)',
    labelEn: 'Mixed Package (EP, EC, PC, EPC)',
    acceptanceHintVi: 'Tổng hợp hồ sơ thiết kế + hàng hóa (CO/CQ) + thi công hoàn công',
    acceptanceHintEn: 'Combined design + goods CO/CQ + construction as-built dossier',
  },
};

export const BIDDING_SELECTION_METHOD_META: Record<
  BiddingSelectionMethod,
  {
    code: BiddingSelectionMethod;
    labelVi: string;
    labelEn: string;
    descVi: string;
    defaultShortened: boolean;
    defaultPrepareDays: number;
  }
> = {
  OPEN_BIDDING: {
    code: 'OPEN_BIDDING',
    labelVi: 'Đấu thầu rộng rãi',
    labelEn: 'Open Bidding',
    descVi: 'Quy trình chuẩn đầy đủ 7 giai đoạn trên e-GP (E-HSDT tối thiểu 18 ngày).',
    defaultShortened: false,
    defaultPrepareDays: 18,
  },
  COMPETITIVE_OFFERING: {
    code: 'COMPETITIVE_OFFERING',
    labelVi: 'Chào hàng cạnh tranh',
    labelEn: 'Competitive Offering',
    descVi: 'Gói thầu quy mô nhỏ/thông dụng (E-HSDT tối thiểu 09 ngày).',
    defaultShortened: false,
    defaultPrepareDays: 9,
  },
  DIRECT_APPOINTMENT: {
    code: 'DIRECT_APPOINTMENT',
    labelVi: 'Chỉ định thầu',
    labelEn: 'Direct Appointment',
    descVi: 'Hỗ trợ cả quy trình rút gọn (4 bước) hoặc quy trình thông thường (7 giai đoạn).',
    defaultShortened: true,
    defaultPrepareDays: 5,
  },
  LIMITED_BIDDING: {
    code: 'LIMITED_BIDDING',
    labelVi: 'Đấu thầu hạn chế',
    labelEn: 'Limited Bidding',
    descVi: 'Yêu cầu kỹ thuật cao/đặc thù, mời danh sách ngắn tham gia.',
    defaultShortened: false,
    defaultPrepareDays: 18,
  },
  DIRECT_PROCUREMENT: {
    code: 'DIRECT_PROCUREMENT',
    labelVi: 'Mua sắm trực tiếp',
    labelEn: 'Direct Procurement',
    descVi: 'Áp dụng mua bổ sung theo kết quả đấu thầu trước đó trong thời hạn cho phép.',
    defaultShortened: false,
    defaultPrepareDays: 9,
  },
};

export const BIDDING_CONTRACT_TYPE_META: Record<
  BiddingContractType,
  { code: BiddingContractType; labelVi: string; labelEn: string }
> = {
  LUMP_SUM: { code: 'LUMP_SUM', labelVi: 'Hợp đồng trọn gói', labelEn: 'Lump Sum' },
  FIXED_UNIT_PRICE: {
    code: 'FIXED_UNIT_PRICE',
    labelVi: 'Hợp đồng theo đơn giá cố định',
    labelEn: 'Fixed Unit Price',
  },
  ADJUSTABLE_UNIT_PRICE: {
    code: 'ADJUSTABLE_UNIT_PRICE',
    labelVi: 'Hợp đồng theo đơn giá điều chỉnh',
    labelEn: 'Adjustable Unit Price',
  },
  TIME_BASED: { code: 'TIME_BASED', labelVi: 'Hợp đồng theo thời gian', labelEn: 'Time-Based' },
  OUTPUT_BASED: {
    code: 'OUTPUT_BASED',
    labelVi: 'Hợp đồng theo kết quả đầu ra',
    labelEn: 'Output-Based',
  },
};

export const BIDDING_TASK_STATUS_META: Record<
  BiddingTaskStatus,
  {
    code: BiddingTaskStatus;
    labelVi: string;
    labelEn: string;
    badgeClass: string;
  }
> = {
  TODO: {
    code: 'TODO',
    labelVi: 'Chưa thực hiện',
    labelEn: 'To Do',
    badgeClass:
      'border-slate-300/80 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300',
  },
  IN_PROGRESS: {
    code: 'IN_PROGRESS',
    labelVi: 'Đang thực hiện',
    labelEn: 'In Progress',
    badgeClass:
      'border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300',
  },
  REVIEWING: {
    code: 'REVIEWING',
    labelVi: 'Chờ thẩm định / Duyệt',
    labelEn: 'Reviewing',
    badgeClass:
      'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  },
  COMPLETED: {
    code: 'COMPLETED',
    labelVi: 'Hoàn thành',
    labelEn: 'Completed',
    badgeClass:
      'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  },
  BLOCKED: {
    code: 'BLOCKED',
    labelVi: 'Tắc nghẽn / Làm rõ / Kiến nghị',
    labelEn: 'Blocked / Clarification',
    badgeClass:
      'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300',
  },
};

export const BIDDING_ROLE_META: Record<
  BiddingRoleType | 'BOTH',
  { labelVi: string; labelEn: string }
> = {
  INVESTOR: { labelVi: 'Chủ đầu tư', labelEn: 'Investor' },
  CONTRACTOR: { labelVi: 'Nhà thầu', labelEn: 'Contractor' },
  BOTH: { labelVi: 'Cả 2 bên (Song song)', labelEn: 'Both Sides (Dual)' },
};

// ============================================================================
// MASTER DATA TEMPLATES — 7 STANDARD STAGES (LUẬT ĐẤU THẦU 22/2023 & NĐ 24/2024)
// ============================================================================

interface SeedTaskDef {
  id: string;
  role: 'INVESTOR' | 'CONTRACTOR' | 'BOTH';
  title: string;
  description?: string;
  deliverable: string;
  packageDeliverables?: Partial<Record<BiddingPackageType, string>>;
  slaRule?: string;
  slaOffsetDaysFromClosing?: number;
  actionHint?: BiddingActionHint;
  templatePresetKey?: string;
}

interface SeedStageDef {
  id: number;
  name: string;
  goal: string;
  syncPoint: string;
  slaDays?: number;
  tasks: SeedTaskDef[];
}

export const STANDARD_BIDDING_SEED_STAGES: SeedStageDef[] = [
  {
    id: 1,
    name: 'Giai đoạn 1: Chuẩn bị đầu tư & Kế hoạch lựa chọn nhà thầu (KHLCNT)',
    goal: 'Chốt chủ trương, nguồn vốn, giá gói thầu và công khai kế hoạch đấu thầu.',
    syncPoint:
      'Chủ đầu tư đăng tải KHLCNT lên e-GP → Nhà thầu theo dõi pipeline dự án sắp mở để chuẩn bị trước.',
    slaDays: 5,
    tasks: [
      {
        id: 'INV-1.1',
        role: 'INVESTOR',
        title: 'Lập, thẩm định và phê duyệt Dự án đầu tư hoặc Dự toán mua sắm',
        description: 'Xác định mục tiêu, quy mô, nguồn vốn hợp pháp làm căn cứ lập KHLCNT.',
        deliverable: 'Quyết định phê duyệt dự án / Quyết định phê duyệt dự toán',
        actionHint: 'editor-template',
        templatePresetKey: 'to-trinh-khlcnt',
      },
      {
        id: 'INV-1.2',
        role: 'INVESTOR',
        title: 'Thu thập báo giá, thẩm định giá để xác định giá gói thầu',
        description: 'Tổng hợp tối thiểu 03 báo giá (hoặc chứng thư thẩm định giá) theo quy định.',
        deliverable: 'Chứng thư thẩm định giá hoặc Biên bản tổng hợp báo giá',
        packageDeliverables: {
          GOODS: 'Tối thiểu 03 báo giá thiết bị/hàng hóa cùng thông số cấu hình',
          CONSTRUCTION: 'Dự toán chi phí xây dựng được thẩm tra/phê duyệt',
          CONSULTING: 'Dự toán chi phí tư vấn theo định mức hoặc mức lương chuyên gia',
        },
      },
      {
        id: 'INV-1.3',
        role: 'INVESTOR',
        title: 'Lập, thẩm định và phê duyệt Kế hoạch lựa chọn nhà thầu (KHLCNT)',
        description: 'Xác định giá gói thầu, nguồn vốn, hình thức LCNT, phương thức, loại hợp đồng, thời gian tổ chức.',
        deliverable: 'Tờ trình, Báo cáo thẩm định, Quyết định phê duyệt KHLCNT',
        actionHint: 'editor-template',
        templatePresetKey: 'to-trinh-khlcnt',
      },
      {
        id: 'INV-1.4',
        role: 'INVESTOR',
        title: 'Đăng tải KHLCNT lên Hệ thống mạng đấu thầu quốc gia (e-GP)',
        description: 'Bắt buộc đăng tải công khai trong vòng 05 ngày làm việc kể từ ngày phê duyệt.',
        deliverable: 'Mã KHLCNT công khai trên e-GP',
        slaRule: 'Trong vòng 05 ngày làm việc kể từ ngày phê duyệt KHLCNT',
        slaOffsetDaysFromClosing: -25,
      },
      {
        id: 'CON-1.1',
        role: 'CONTRACTOR',
        title: 'Theo dõi, săn tin các KHLCNT phù hợp với năng lực trên e-GP',
        deliverable: 'Danh sách gói thầu tiềm năng (Pipeline)',
      },
      {
        id: 'CON-1.2',
        role: 'CONTRACTOR',
        title: 'Đánh giá sơ bộ tính khả thi (Go / No-Go)',
        description: 'Xem xét giá gói thầu, nguồn vốn, tiến độ thực hiện và năng lực đáp ứng.',
        deliverable: 'Phiếu đánh giá cơ hội dự thầu (Go / No-Go)',
      },
      {
        id: 'CON-1.3',
        role: 'CONTRACTOR',
        title: 'Kiểm tra và cập nhật hồ sơ năng lực trên hệ thống e-GP',
        description: 'Cập nhật BCTC, hợp đồng tương tự, nhân sự chủ chốt, thiết bị; đảm bảo không khóa/nợ phí.',
        deliverable: 'Tài khoản e-GP đạt trạng thái hợp lệ, không bị khóa/nợ phí',
        slaOffsetDaysFromClosing: -20,
      },
    ],
  },
  {
    id: 2,
    name: 'Giai đoạn 2: Chuẩn bị lựa chọn nhà thầu (Lập E-HSMT)',
    goal: 'Xây dựng bộ tiêu chí "đề bài" minh bạch, không cài cắm tiêu chí hạn chế cạnh tranh.',
    syncPoint:
      'Chưa tương tác trực tiếp trên e-GP (Chủ đầu tư lập/duyệt nội bộ; Nhà thầu chuẩn bị liên danh & nguồn lực).',
    tasks: [
      {
        id: 'INV-2.1',
        role: 'INVESTOR',
        title: 'Thành lập Tổ chuyên gia hoặc thuê đơn vị tư vấn đấu thầu',
        description: 'Đảm bảo thành viên Tổ chuyên gia có chứng chỉ nghiệp vụ chuyên môn về đấu thầu.',
        deliverable: 'Quyết định thành lập Tổ chuyên gia / Hợp đồng tư vấn',
      },
      {
        id: 'INV-2.2',
        role: 'INVESTOR',
        title: 'Lập Hồ sơ mời thầu qua mạng (E-HSMT)',
        description: 'Bao gồm: Tiêu chuẩn năng lực kinh nghiệm, Yêu cầu kỹ thuật, Biểu mẫu dự thầu, Điều kiện hợp đồng.',
        deliverable: 'Dự thảo E-HSMT đầy đủ các chương mục',
        packageDeliverables: {
          GOODS: 'Bảng phạm vi cung cấp, thông số kỹ thuật, yêu cầu CO/CQ & bảo hành',
          CONSTRUCTION: 'Hồ sơ thiết kế bản vẽ thi công, BOQ tiên lượng mời thầu, biện pháp an toàn',
          CONSULTING: 'Điều khoản tham chiếu (TOR), yêu cầu nhân sự chuyên gia chủ chốt',
          NON_CONSULTING: 'Yêu cầu SLA, tần suất thực hiện, KPI nghiệm thu dịch vụ',
        },
        actionHint: 'ai-review',
      },
      {
        id: 'INV-2.3',
        role: 'INVESTOR',
        title: 'Thẩm định và phê duyệt E-HSMT',
        deliverable: 'Báo cáo thẩm định E-HSMT, Quyết định phê duyệt E-HSMT',
        slaOffsetDaysFromClosing: -19,
      },
      {
        id: 'CON-2.1',
        role: 'CONTRACTOR',
        title: 'Tìm kiếm đối tác liên danh hoặc nhà sản xuất/nhà cung cấp',
        description: 'Chuẩn bị thỏa thuận nguyên tắc liên danh hoặc xin thư ủy quyền bán hàng của hãng.',
        deliverable: 'Thỏa thuận nguyên tắc liên danh / Báo giá đầu vào từ hãng',
        packageDeliverables: {
          GOODS: 'Giấy phép bán hàng / Thư ủy quyền của nhà sản xuất (nếu E-HSMT yêu cầu)',
          CONSTRUCTION: 'Thỏa thuận liên danh phân chia khối lượng thi công & máy móc',
          CONSULTING: 'Cam kết tham gia của chuyên gia chủ chốt ngoài biên chế',
        },
      },
      {
        id: 'CON-2.2',
        role: 'CONTRACTOR',
        title: 'Rà soát hạn mức tín dụng ngân hàng để sẵn sàng Bảo lãnh dự thầu',
        deliverable: 'Xác nhận hạn mức tín dụng / Bảo lãnh dự thầu',
      },
    ],
  },
  {
    id: 3,
    name: 'Giai đoạn 3: Tổ chức lựa chọn nhà thầu (Phát hành, Nộp & Mở thầu)',
    goal: 'Công khai mời thầu, tiếp nhận hồ sơ và mở thầu công khai trên e-GP.',
    syncPoint:
      'Hỏi - đáp làm rõ E-HSMT trên e-GP → Nộp E-HSDT → Mở thầu tự động trong vòng 02 giờ.',
    slaDays: 18,
    tasks: [
      {
        id: 'INV-3.1',
        role: 'INVESTOR',
        title: 'Đăng tải Thông báo mời thầu (E-TBMT) và phát hành miễn phí E-HSMT trên e-GP',
        description: 'Thời gian chuẩn bị E-HSDT tối thiểu 18 ngày (đấu thầu rộng rãi trong nước) hoặc 09 ngày (chào hàng cạnh tranh).',
        deliverable: 'Mã E-TBMT công khai',
        slaRule: 'Tối thiểu 18 ngày (Đấu thầu rộng rãi) / 09 ngày (Chào hàng cạnh tranh)',
        slaOffsetDaysFromClosing: -18,
      },
      {
        id: 'INV-3.2',
        role: 'INVESTOR',
        title: 'Tiếp nhận yêu cầu làm rõ E-HSMT và trả lời công khai trên e-GP',
        description: 'Phải trả lời công khai trước thời điểm đóng thầu tối thiểu 02 ngày làm việc.',
        deliverable: 'Văn bản làm rõ E-HSMT / Quyết định sửa đổi E-HSMT (nếu có)',
        slaRule: 'Trước thời điểm đóng thầu tối thiểu 02 ngày làm việc',
        slaOffsetDaysFromClosing: -2,
        actionHint: 'editor-template',
        templatePresetKey: 'lam-ro-ehsmt',
      },
      {
        id: 'INV-3.3',
        role: 'INVESTOR',
        title: 'Thực hiện mở thầu tự động ngay sau thời điểm đóng thầu',
        description: 'Công khai Biên bản mở thầu điện tử (E-BMT) trong vòng 02 giờ sau đóng thầu.',
        deliverable: 'Biên bản mở thầu điện tử (E-BMT)',
        slaRule: 'Trong vòng 02 giờ sau thời điểm đóng thầu',
        slaOffsetDaysFromClosing: 0,
      },
      {
        id: 'CON-3.1',
        role: 'CONTRACTOR',
        title: 'Tải E-HSMT và phân tích chi tiết yêu cầu pháp lý, năng lực, kỹ thuật, tài chính',
        deliverable: 'Bảng phân công lập hồ sơ dự thầu (Checklist E-HSDT)',
        slaOffsetDaysFromClosing: -15,
        actionHint: 'ai-review',
      },
      {
        id: 'CON-3.2',
        role: 'CONTRACTOR',
        title: 'Gửi yêu cầu làm rõ E-HSMT lên e-GP (nếu có điểm chưa rõ/mâu thuẫn)',
        description: 'Gửi tối thiểu 03 ngày làm việc trước thời điểm đóng thầu.',
        deliverable: 'Văn bản đề nghị làm rõ trên e-GP',
        slaRule: 'Trước thời điểm đóng thầu tối thiểu 03 ngày làm việc',
        slaOffsetDaysFromClosing: -3,
        actionHint: 'editor-template',
        templatePresetKey: 'lam-ro-ehsmt',
      },
      {
        id: 'CON-3.3',
        role: 'CONTRACTOR',
        title: 'Lập Bảo đảm dự thầu (bảo lãnh điện tử hoặc cam kết dự thầu)',
        description: 'Kiểm tra đúng số tiền, đơn vị thụ hưởng, hiệu lực bằng hiệu lực E-HSDT + 30 ngày.',
        deliverable: 'Thư bảo lãnh dự thầu hợp lệ (đúng giá trị, đúng hiệu lực)',
        slaOffsetDaysFromClosing: -2,
        actionHint: 'pdf-sign',
      },
      {
        id: 'CON-3.4',
        role: 'CONTRACTOR',
        title: 'Hoàn thiện E-HSDT, kiểm tra chéo (giá dự thầu, giảm giá, tính hợp lệ) & nộp trên e-GP',
        deliverable: 'Biên nhận nộp E-HSDT thành công trên e-GP',
        slaRule: 'Trước giờ đóng thầu',
        slaOffsetDaysFromClosing: 0,
        actionHint: 'ai-review',
      },
      {
        id: 'CON-3.5',
        role: 'CONTRACTOR',
        title: 'Theo dõi kết quả mở thầu, lưu Biên bản mở thầu (E-BMT) đánh giá vị thế giá',
        deliverable: 'Bản lưu Biên bản mở thầu',
        slaOffsetDaysFromClosing: 0,
      },
    ],
  },
  {
    id: 4,
    name: 'Giai đoạn 4: Đánh giá E-HSDT, Đối chiếu tài liệu & Thương thảo',
    goal: 'Chấm thầu khách quan, xác minh tính trung thực hồ sơ gốc và thống nhất chi tiết hợp đồng.',
    syncPoint:
      'Chủ đầu tư gửi yêu cầu làm rõ E-HSDT → Nhà thầu giải trình đúng hạn → Mời đối chiếu tài liệu gốc & thương thảo.',
    tasks: [
      {
        id: 'INV-4.1',
        role: 'INVESTOR',
        title: 'Tổ chuyên gia đánh giá E-HSDT (Hợp lệ → Năng lực/KN → Kỹ thuật → Tài chính)',
        deliverable: 'Bảng chấm điểm chi tiết của Tổ chuyên gia',
        slaOffsetDaysFromClosing: 7,
      },
      {
        id: 'INV-4.2',
        role: 'INVESTOR',
        title: 'Gửi yêu cầu làm rõ E-HSDT trên e-GP (nếu thiếu chứng minh hoặc có điểm chưa rõ)',
        deliverable: 'Công văn yêu cầu làm rõ E-HSDT',
        actionHint: 'editor-template',
        templatePresetKey: 'giai-trinh-ehsdt',
      },
      {
        id: 'INV-4.3',
        role: 'INVESTOR',
        title: 'Mời nhà thầu xếp hạng thứ nhất vào đối chiếu tài liệu gốc',
        description: 'Kiểm tra bản gốc hợp đồng tương tự, bằng cấp nhân sự, BCTC, thư bảo lãnh...',
        deliverable: 'Biên bản đối chiếu tài liệu',
        slaOffsetDaysFromClosing: 12,
        actionHint: 'editor-template',
        templatePresetKey: 'bien-ban-doi-chieu',
      },
      {
        id: 'INV-4.4',
        role: 'INVESTOR',
        title: 'Tiến hành thương thảo hợp đồng',
        description: 'Bắt buộc với gói tư vấn/hỗn hợp; tùy chọn với hàng hóa/xây lắp.',
        deliverable: 'Biên bản thương thảo hợp đồng',
        slaOffsetDaysFromClosing: 15,
        actionHint: 'editor-template',
        templatePresetKey: 'bien-ban-thuong-thao',
      },
      {
        id: 'INV-4.5',
        role: 'INVESTOR',
        title: 'Hoàn thiện Báo cáo đánh giá E-HSDT trình phê duyệt',
        deliverable: 'Báo cáo đánh giá E-HSDT',
        slaOffsetDaysFromClosing: 18,
      },
      {
        id: 'CON-4.1',
        role: 'CONTRACTOR',
        title: 'Theo dõi thông báo e-GP hằng ngày để trả lời làm rõ E-HSDT đúng hạn',
        description: 'Thường tối thiểu 03 ngày làm việc kể từ ngày nhận yêu cầu làm rõ.',
        deliverable: 'Văn bản giải trình, tài liệu bổ sung nộp trên e-GP',
        slaRule: 'Tối thiểu 03 ngày làm việc kể từ khi nhận yêu cầu',
        actionHint: 'editor-template',
        templatePresetKey: 'giai-trinh-ehsdt',
      },
      {
        id: 'CON-4.2',
        role: 'CONTRACTOR',
        title: 'Chuẩn bị đầy đủ bản gốc / bản sao công chứng để đối chiếu tài liệu',
        deliverable: 'Bộ hồ sơ gốc đối chiếu + Biên bản đối chiếu đã ký',
        slaOffsetDaysFromClosing: 12,
        actionHint: 'editor-template',
        templatePresetKey: 'bien-ban-doi-chieu',
      },
      {
        id: 'CON-4.3',
        role: 'CONTRACTOR',
        title: 'Tham gia thương thảo hợp đồng (tiến độ, thanh toán, bảo hành, không đổi giá trúng thầu)',
        deliverable: 'Biên bản thương thảo hợp đồng đã ký',
        slaOffsetDaysFromClosing: 15,
        actionHint: 'compare-diff',
      },
    ],
  },
  {
    id: 5,
    name: 'Giai đoạn 5: Thẩm định, Phê duyệt & Công khai kết quả (KQLCNT)',
    goal: 'Chính thức công bố đơn vị trúng thầu và xử lý kiến nghị (nếu có).',
    syncPoint:
      'Chủ đầu tư đăng KQLCNT → Nhà thầu nhận Thông báo chấp thuận trao hợp đồng (hoặc kiến nghị nếu không trúng).',
    slaDays: 5,
    tasks: [
      {
        id: 'INV-5.1',
        role: 'INVESTOR',
        title: 'Thẩm định kết quả lựa chọn nhà thầu (KQLCNT)',
        deliverable: 'Báo cáo thẩm định KQLCNT',
        slaOffsetDaysFromClosing: 21,
      },
      {
        id: 'INV-5.2',
        role: 'INVESTOR',
        title: 'Phê duyệt Kết quả lựa chọn nhà thầu (KQLCNT)',
        deliverable: 'Quyết định phê duyệt KQLCNT',
        slaOffsetDaysFromClosing: 23,
      },
      {
        id: 'INV-5.3',
        role: 'INVESTOR',
        title: 'Đăng tải KQLCNT lên e-GP và gửi Thông báo chấp thuận E-HSDT & trao hợp đồng',
        description: 'Đăng tải trong vòng 05 ngày làm việc kể từ ngày phê duyệt KQLCNT.',
        deliverable: 'Văn bản thông báo trúng thầu trên e-GP',
        slaRule: 'Trong vòng 05 ngày làm việc kể từ ngày phê duyệt KQLCNT',
        slaOffsetDaysFromClosing: 25,
      },
      {
        id: 'INV-5.4',
        role: 'INVESTOR',
        title: 'Giải quyết kiến nghị của các nhà thầu không trúng (nếu phát sinh)',
        description: 'Tiếp nhận & xử lý trong thời hạn 10 ngày kể từ ngày đăng KQLCNT.',
        deliverable: 'Văn bản trả lời kiến nghị (nếu có)',
        slaRule: 'Trong vòng 10 ngày kể từ ngày đăng KQLCNT',
      },
      {
        id: 'CON-5.1',
        role: 'CONTRACTOR',
        title: '(Nếu trúng thầu) Gửi văn bản chấp thuận trao hợp đồng đúng thời hạn',
        deliverable: 'Thư chấp thuận trao hợp đồng',
        slaOffsetDaysFromClosing: 27,
        actionHint: 'editor-template',
        templatePresetKey: 'thu-chap-thuan-trao-hd',
      },
      {
        id: 'CON-5.2',
        role: 'CONTRACTOR',
        title: '(Nếu không trúng) Xem lý do trượt thầu, thực hiện kiến nghị hoặc giải tỏa Bảo lãnh dự thầu',
        deliverable: 'Văn bản kiến nghị (nếu có) / Biên bản giải tỏa bảo lãnh dự thầu',
      },
    ],
  },
  {
    id: 6,
    name: 'Giai đoạn 6: Hoàn thiện, Ký kết & Thực hiện hợp đồng',
    goal: 'Ký kết hợp đồng pháp lý và triển khai công việc thực tế đúng tiến độ, chất lượng.',
    syncPoint:
      'Nộp bảo lãnh thực hiện hợp đồng → Ký hợp đồng → Phối hợp triển khai, báo cáo tiến độ, xử lý phụ lục.',
    tasks: [
      {
        id: 'INV-6.1',
        role: 'INVESTOR',
        title: 'Kiểm tra tính hợp lệ của Bảo đảm thực hiện hợp đồng (2%–10% giá hợp đồng)',
        deliverable: 'Bản gốc Thư bảo lãnh thực hiện hợp đồng',
        slaOffsetDaysFromClosing: 30,
      },
      {
        id: 'INV-6.2',
        role: 'INVESTOR',
        title: 'Hoàn thiện, ký kết Hợp đồng chính thức & đăng tải thông tin hợp đồng lên e-GP',
        deliverable: 'Hợp đồng kinh tế đã ký đóng dấu',
        slaOffsetDaysFromClosing: 33,
        actionHint: 'contract-studio',
      },
      {
        id: 'INV-6.3',
        role: 'INVESTOR',
        title: 'Thực hiện tạm ứng hợp đồng (nếu có quy định & đã nộp bảo lãnh tạm ứng)',
        deliverable: 'Ủy nhiệm chi tạm ứng',
      },
      {
        id: 'INV-6.4',
        role: 'INVESTOR',
        title: 'Tổ chức giám sát tiến độ, chất lượng và xử lý phụ lục phát sinh (nếu có)',
        deliverable: 'Nhật ký giám sát, Biên bản kiểm tra định kỳ, Phụ lục hợp đồng',
      },
      {
        id: 'CON-6.1',
        role: 'CONTRACTOR',
        title: 'Làm thủ tục ngân hàng phát hành Bảo đảm thực hiện hợp đồng (và Bảo lãnh tạm ứng)',
        deliverable: 'Thư bảo lãnh thực hiện hợp đồng',
        slaOffsetDaysFromClosing: 30,
        actionHint: 'pdf-sign',
      },
      {
        id: 'CON-6.2',
        role: 'CONTRACTOR',
        title: 'Rà soát kỹ điều khoản phạt, nghiệm thu, thanh toán và ký kết Hợp đồng chính thức',
        deliverable: 'Hợp đồng chính thức đã ký',
        slaOffsetDaysFromClosing: 33,
        actionHint: 'contract-studio',
      },
      {
        id: 'CON-6.3',
        role: 'CONTRACTOR',
        title: 'Triển khai thực hiện công việc đúng tiến độ và tiêu chuẩn chất lượng cam kết',
        deliverable: 'Báo cáo tiến độ định kỳ, Chứng từ CO/CQ, Biên bản hiện trường',
        packageDeliverables: {
          GOODS: 'Chứng từ nhập khẩu, CO/CQ, Packing List, lịch giao hàng lắp đặt',
          CONSTRUCTION: 'Nhật ký thi công hằng ngày, nghiệm thu vật liệu đầu vào & từng giai đoạn',
          CONSULTING: 'Báo cáo giai đoạn, sản phẩm trung gian theo tiến độ hợp đồng',
          NON_CONSULTING: 'Bảng chấm công / Log vận hành dịch vụ theo SLA hàng tháng',
        },
      },
    ],
  },
  {
    id: 7,
    name: 'Giai đoạn 7: Nghiệm thu, Thanh quyết toán & Thanh lý hợp đồng',
    goal: 'Xác nhận hoàn thành nghĩa vụ, giải ngân 100% giá trị và chuyển sang giai đoạn bảo hành.',
    syncPoint:
      'Nghiệm thu chung → Xuất hóa đơn GTGT & thanh toán → Ký thanh lý → Theo dõi bảo hành & giải tỏa bảo lãnh.',
    tasks: [
      {
        id: 'INV-7.1',
        role: 'INVESTOR',
        title: 'Tổ chức nghiệm thu khối lượng, chất lượng và tiếp nhận bàn giao đưa vào sử dụng',
        deliverable: 'Biên bản nghiệm thu bàn giao đưa vào sử dụng',
        packageDeliverables: {
          GOODS: 'Biên bản bàn giao, nghiệm thu lắp đặt chạy thử, phiếu bảo hành',
          CONSTRUCTION: 'Biên bản nghiệm thu hoàn thành công trình, hồ sơ hoàn công',
          CONSULTING: 'Biên bản nghiệm thu sản phẩm tư vấn & xác nhận bản quyền/chứng chỉ',
          NON_CONSULTING: 'Biên bản xác nhận khối lượng định kỳ & đánh giá đạt SLA',
        },
        actionHint: 'contract-studio',
      },
      {
        id: 'INV-7.2',
        role: 'INVESTOR',
        title: 'Kiểm tra bộ hồ sơ thanh quyết toán và thực hiện thanh toán đúng hạn',
        deliverable: 'Hồ sơ quyết toán, Chứng từ chuyển khoản',
      },
      {
        id: 'INV-7.3',
        role: 'INVESTOR',
        title: 'Ký Biên bản thanh lý hợp đồng & giải tỏa Bảo đảm thực hiện hợp đồng',
        deliverable: 'Biên bản thanh lý hợp đồng, Văn bản giải tỏa bảo lãnh',
        actionHint: 'contract-studio',
      },
      {
        id: 'INV-7.4',
        role: 'INVESTOR',
        title: 'Đánh giá chất lượng nhà thầu và đăng tải hoàn thành hợp đồng lên e-GP',
        deliverable: 'Hồ sơ lưu trữ dự án (Archive) trên e-GP',
      },
      {
        id: 'CON-7.1',
        role: 'CONTRACTOR',
        title: 'Tập hợp đầy đủ hồ sơ chất lượng & mời Chủ đầu tư nghiệm thu bàn giao',
        deliverable: 'Bộ hồ sơ hoàn công / Hồ sơ bàn giao đầy đủ',
        packageDeliverables: {
          GOODS: 'CO/CQ bản gốc, tài liệu hướng dẫn sử dụng, biên bản đào tạo chuyển giao',
          CONSTRUCTION: 'Bản vẽ hoàn công, nhật ký thi công, kết quả thí nghiệm vật liệu',
          CONSULTING: 'Báo cáo cuối kỳ, file thiết kế/thuyết minh hoàn chỉnh',
        },
        actionHint: 'contract-studio',
      },
      {
        id: 'CON-7.2',
        role: 'CONTRACTOR',
        title: 'Lập đề nghị thanh toán và xuất Hóa đơn GTGT điện tử hợp lệ',
        deliverable: 'Đề nghị thanh toán, Hóa đơn GTGT',
        actionHint: 'editor-template',
        templatePresetKey: 'de-nghi-thanh-toan',
      },
      {
        id: 'CON-7.3',
        role: 'CONTRACTOR',
        title: 'Nộp Bảo lãnh bảo hành (hoặc tiền giữ lại bảo hành) & ký Biên bản thanh lý',
        deliverable: 'Thư bảo lãnh bảo hành, Biên bản thanh lý hợp đồng',
        actionHint: 'contract-studio',
      },
      {
        id: 'CON-7.4',
        role: 'CONTRACTOR',
        title: 'Theo dõi lịch bảo hành định kỳ đến khi hết hạn để thu hồi bảo lãnh/tiền giữ lại',
        deliverable: 'Biên bản xác nhận hết hạn bảo hành',
      },
    ],
  },
];

// ============================================================================
// SHORTENED PROCESS — 4 STEPS FOR DIRECT APPOINTMENT (CHỈ ĐỊNH THẦU RÚT GỌN)
// ============================================================================

export const SHORTENED_DIRECT_APPOINTMENT_SEED_STAGES: SeedStageDef[] = [
  {
    id: 1,
    name: 'Bước 1: Lập, phê duyệt Dự toán/KHLCNT & Xác định 01 nhà thầu đủ năng lực',
    goal: 'Phê duyệt dự toán, kế hoạch và lựa chọn 01 đơn vị đáp ứng điều kiện chỉ định thầu rút gọn.',
    syncPoint: 'Chủ đầu tư xác định nhà thầu đủ năng lực và chuẩn bị gửi Dự thảo hợp đồng.',
    tasks: [
      {
        id: 'SHORT-1.1',
        role: 'INVESTOR',
        title: 'Lập, phê duyệt Dự toán và Kế hoạch lựa chọn nhà thầu (KHLCNT)',
        deliverable: 'Quyết định phê duyệt Dự toán & KHLCNT',
        actionHint: 'editor-template',
        templatePresetKey: 'to-trinh-khlcnt',
      },
      {
        id: 'SHORT-1.2',
        role: 'INVESTOR',
        title: 'Xác định 01 nhà thầu có đủ năng lực, kinh nghiệm thực hiện gói thầu',
        deliverable: 'Hồ sơ năng lực nhà thầu được đề xuất & Biên bản thống nhất chủ trương',
      },
      {
        id: 'SHORT-1.3',
        role: 'CONTRACTOR',
        title: 'Cung cấp hồ sơ pháp lý, báo giá chi tiết và chứng minh năng lực kinh nghiệm',
        deliverable: 'Hồ sơ năng lực & Bảng chào giá cạnh tranh',
      },
    ],
  },
  {
    id: 2,
    name: 'Bước 2: Gửi Dự thảo hợp đồng & Thương thảo hoàn thiện hợp đồng',
    goal: 'Thống nhất phạm vi công việc, đơn giá, tiến độ và điều kiện bảo hành.',
    syncPoint: 'Chủ đầu tư gửi Dự thảo hợp đồng → Hai bên thương thảo, hoàn thiện dự thảo.',
    tasks: [
      {
        id: 'SHORT-2.1',
        role: 'INVESTOR',
        title: 'Gửi Dự thảo hợp đồng cho nhà thầu rà soát',
        deliverable: 'Dự thảo hợp đồng trọn gói/đơn giá',
        actionHint: 'contract-studio',
      },
      {
        id: 'SHORT-2.2',
        role: 'BOTH',
        title: 'Hai bên thương thảo, hoàn thiện dự thảo hợp đồng (giá, phạm vi, tiến độ)',
        deliverable: 'Biên bản thương thảo hoàn thiện hợp đồng',
        actionHint: 'editor-template',
        templatePresetKey: 'bien-ban-thuong-thao',
      },
    ],
  },
  {
    id: 3,
    name: 'Bước 3: Phê duyệt & Đăng tải Kết quả chỉ định thầu lên e-GP',
    goal: 'Hợp thức hóa quyết định chỉ định thầu và công khai kết quả theo quy định.',
    syncPoint: 'Chủ đầu tư ban hành Quyết định phê duyệt KQ chỉ định thầu → Đăng e-GP.',
    slaDays: 5,
    tasks: [
      {
        id: 'SHORT-3.1',
        role: 'INVESTOR',
        title: 'Phê duyệt Kết quả chỉ định thầu rút gọn',
        deliverable: 'Quyết định phê duyệt Kết quả chỉ định thầu',
      },
      {
        id: 'SHORT-3.2',
        role: 'INVESTOR',
        title: 'Đăng tải Kết quả chỉ định thầu lên Hệ thống mạng đấu thầu quốc gia (e-GP)',
        deliverable: 'Mã công khai KQLCNT trên e-GP',
        slaRule: 'Trong vòng 05 ngày làm việc kể từ ngày phê duyệt',
      },
    ],
  },
  {
    id: 4,
    name: 'Bước 4: Ký kết hợp đồng, Triển khai, Nghiệm thu & Thanh lý',
    goal: 'Hoàn thành ký hợp đồng, bàn giao sản phẩm/công trình và thanh quyết toán.',
    syncPoint: 'Hai bên ký hợp đồng → Triển khai thực hiện → Nghiệm thu, xuất hóa đơn & thanh lý.',
    tasks: [
      {
        id: 'SHORT-4.1',
        role: 'BOTH',
        title: 'Ký kết Hợp đồng chính thức và triển khai công việc theo tiến độ',
        deliverable: 'Hợp đồng kinh tế đã ký & Hồ sơ thực hiện',
        actionHint: 'contract-studio',
      },
      {
        id: 'SHORT-4.2',
        role: 'BOTH',
        title: 'Nghiệm thu, xuất hóa đơn thanh toán và ký Biên bản thanh lý hợp đồng',
        deliverable: 'Biên bản nghiệm thu, Hóa đơn GTGT, Biên bản thanh lý hợp đồng',
        packageDeliverables: {
          GOODS: 'CO/CQ, Packing List, Biên bản bàn giao lắp đặt, Bảo hành',
          CONSTRUCTION: 'Hồ sơ hoàn công, Nhật ký thi công, Bản vẽ hoàn công',
          CONSULTING: 'Báo cáo chuyên môn, Hồ sơ thiết kế, Chứng chỉ hành nghề',
          NON_CONSULTING: 'Biên bản xác nhận khối lượng định kỳ, Đánh giá SLA',
        },
        actionHint: 'contract-studio',
      },
    ],
  },
];

// ============================================================================
// BUILDERS
// ============================================================================

export function buildStagesForProject(
  selectionMethod: BiddingSelectionMethod,
  shortenedProcess: boolean,
  bidClosingDate?: string
): BiddingStage[] {
  const useShortened =
    selectionMethod === 'DIRECT_APPOINTMENT' && Boolean(shortenedProcess);
  const seed = useShortened
    ? SHORTENED_DIRECT_APPOINTMENT_SEED_STAGES
    : STANDARD_BIDDING_SEED_STAGES;

  return seed.map((stage) => ({
    id: stage.id,
    name: stage.name,
    goal: stage.goal,
    syncPoint: stage.syncPoint,
    slaDays: stage.slaDays,
    tasks: stage.tasks.map((t): BiddingTask => ({
      id: t.id,
      stageId: stage.id,
      role: t.role,
      title: t.title,
      description: t.description,
      deliverable: t.deliverable,
      packageDeliverables: t.packageDeliverables,
      status: 'TODO',
      slaRule: t.slaRule,
      slaOffsetDaysFromClosing: t.slaOffsetDaysFromClosing,
      dueDate: computeSuggestedTaskDueDate(bidClosingDate, t.slaOffsetDaysFromClosing),
      actionHint: t.actionHint,
      templatePresetKey: t.templatePresetKey,
      attachments: [],
    })),
  }));
}

export function createNewBiddingProject(input: {
  id?: string;
  packageCode?: string;
  khlcntCode?: string;
  packageName: string;
  packageType: BiddingPackageType;
  selectionMethod: BiddingSelectionMethod;
  shortenedProcess?: boolean;
  contractType: BiddingContractType;
  estimatedPrice: number;
  currencyCode?: 'VND' | 'USD';
  bidClosingDate?: string;
  investorName: string;
  contractorName: string;
  investorPartyId?: string;
  contractorPartyId?: string;
  currentViewRole?: 'INVESTOR' | 'CONTRACTOR' | 'BOTH';
}): BiddingProject {
  const now = new Date().toISOString();
  const shortened =
    input.selectionMethod === 'DIRECT_APPOINTMENT'
      ? input.shortenedProcess ?? true
      : false;

  return {
    id: input.id || `bid-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    packageCode: (input.packageCode || '').trim(),
    khlcntCode: (input.khlcntCode || '').trim() || undefined,
    packageName: input.packageName.trim(),
    packageType: input.packageType,
    selectionMethod: input.selectionMethod,
    shortenedProcess: shortened,
    contractType: input.contractType,
    estimatedPrice: Math.max(0, Number(input.estimatedPrice) || 0),
    currencyCode: input.currencyCode === 'USD' ? 'USD' : 'VND',
    bidClosingDate: input.bidClosingDate?.trim() || undefined,
    investorName: (input.investorName || '').trim(),
    contractorName: (input.contractorName || '').trim(),
    investorPartyId: input.investorPartyId,
    contractorPartyId: input.contractorPartyId,
    currentViewRole: input.currentViewRole || 'BOTH',
    stages: buildStagesForProject(
      input.selectionMethod,
      shortened,
      input.bidClosingDate?.trim() || undefined
    ),
    auditLog: [
      {
        id: `aud-init-${Date.now()}`,
        at: now,
        actor: 'System',
        action: 'created',
        detail: `Khởi tạo gói thầu "${input.packageName.trim()}"`,
      },
    ],
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
}

export function applyBidClosingDateToStages(
  stages: BiddingStage[],
  bidClosingDate: string | undefined
): BiddingStage[] {
  return stages.map((stage) => ({
    ...stage,
    tasks: stage.tasks.map((task) => {
      if (typeof task.slaOffsetDaysFromClosing !== 'number') return task;
      return {
        ...task,
        dueDate: computeSuggestedTaskDueDate(
          bidClosingDate,
          task.slaOffsetDaysFromClosing
        ),
      };
    }),
  }));
}

// ============================================================================
// 1-CLICK DECREE 30/2020 DOCUMENT DRAFT BUILDER FOR /editor
// ============================================================================

export interface BiddingDocDraftMeta {
  key: string;
  docType: VnDocType;
  tenLoai: string;
  titlePrefix: string;
}

export const BIDDING_DOC_DRAFT_PRESETS: Record<string, BiddingDocDraftMeta> = {
  'to-trinh-khlcnt': {
    key: 'to-trinh-khlcnt',
    docType: 'to-trinh',
    tenLoai: 'TỜ TRÌNH',
    titlePrefix: 'V/v phê duyệt Kế hoạch lựa chọn nhà thầu gói thầu',
  },
  'lam-ro-ehsmt': {
    key: 'lam-ro-ehsmt',
    docType: 'cong-van',
    tenLoai: '',
    titlePrefix: 'V/v làm rõ Hồ sơ mời thầu qua mạng (E-HSMT) gói thầu',
  },
  'giai-trinh-ehsdt': {
    key: 'giai-trinh-ehsdt',
    docType: 'cong-van',
    tenLoai: '',
    titlePrefix: 'V/v giải trình, bổ sung tài liệu làm rõ E-HSDT gói thầu',
  },
  'bien-ban-doi-chieu': {
    key: 'bien-ban-doi-chieu',
    docType: 'bien-ban',
    tenLoai: 'BIÊN BẢN ĐỐI CHIẾU TÀI LIỆU',
    titlePrefix: 'Đối chiếu tài liệu gốc hồ sơ dự thầu gói thầu',
  },
  'bien-ban-thuong-thao': {
    key: 'bien-ban-thuong-thao',
    docType: 'bien-ban',
    tenLoai: 'BIÊN BẢN THƯƠNG THẢO HỢP ĐỒNG',
    titlePrefix: 'Thương thảo hoàn thiện hợp đồng gói thầu',
  },
  'thu-chap-thuan-trao-hd': {
    key: 'thu-chap-thuan-trao-hd',
    docType: 'cong-van',
    tenLoai: '',
    titlePrefix: 'V/v chấp thuận trao hợp đồng thực hiện gói thầu',
  },
  'de-nghi-thanh-toan': {
    key: 'de-nghi-thanh-toan',
    docType: 'cong-van',
    tenLoai: '',
    titlePrefix: 'V/v đề nghị thanh toán giá trị hoàn thành gói thầu',
  },
};

export function buildBiddingDraftDocModel(
  presetKey: string,
  project: BiddingProject,
  task?: BiddingTask
): { title: string; model: DocModel } {
  const preset =
    BIDDING_DOC_DRAFT_PRESETS[presetKey] || BIDDING_DOC_DRAFT_PRESETS['lam-ro-ehsmt'];
  const todayIso = new Date().toISOString().slice(0, 10);
  const priceText = formatBiddingMoney(project.estimatedPrice, project.currencyCode);
  const methodLabel = BIDDING_SELECTION_METHOD_META[project.selectionMethod].labelVi;
  const contractLabel = BIDDING_CONTRACT_TYPE_META[project.contractType].labelVi;
  const pkgLabel = BIDDING_PACKAGE_TYPE_META[project.packageType].labelVi;
  const isContractorDoc = task?.role === 'CONTRACTOR';
  const senderOrg = isContractorDoc
    ? project.contractorName || 'ĐƠN VỊ NHÀ THẦU'
    : project.investorName || 'CHỦ ĐẦU TƯ / BÊN MỜI THẦU';
  const receiverOrg = isContractorDoc
    ? project.investorName || 'Chủ đầu tư / Bên mời thầu'
    : project.contractorName || 'Nhà thầu tham dự';

  const docTitle = `${preset.tenLoai ? `${preset.tenLoai}: ` : ''}${project.packageName}`;

  const model: DocModel = {
    schemaVersion: 1,
    meta: {
      title: docTitle,
      language: 'vi',
      docType: preset.docType,
      createdAt: new Date().toISOString(),
      vn: {
        coQuanChuQuan: '',
        tenCoQuan: senderOrg.toUpperCase(),
        soKyHieu: project.packageCode ? `.../CV-${project.packageCode}` : '.../CV-ĐT',
        diaDanh: 'Hà Nội',
        ngayThangNam: todayIso,
        tenLoai: preset.tenLoai,
        trichYeu: `${preset.titlePrefix} "${project.packageName}"`,
        kinhGui: [receiverOrg],
        canCu: [
          'Căn cứ Luật Đấu thầu số 22/2023/QH15 ngày 23/6/2023;',
          'Căn cứ Nghị định số 24/2024/NĐ-CP ngày 27/02/2024 của Chính phủ quy định chi tiết một số điều và biện pháp thi hành Luật Đấu thầu;',
          `Căn cứ thông tin gói thầu ${project.packageCode || '(chưa có mã E-TBMT)'}: "${project.packageName}".`,
        ],
      },
    },
    page: {
      size: 'A4',
      orientation: 'portrait',
      marginsMm: { top: 20, bottom: 20, left: 30, right: 15 },
      fontFamily: 'Times New Roman',
      defaultFontSizePt: 14,
      pageNumber: { position: 'top-center', startFrom: 1 },
    },
    body: [
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: `Kính gửi ${receiverOrg}, liên quan đến gói thầu "${project.packageName}" (Mã E-TBMT/KHLCNT: ${
              project.packageCode || project.khlcntCode || 'Đang cập nhật'
            }), chúng tôi xin tổng hợp các nội dung chi tiết như sau:`,
          },
        ],
        style: { align: 'justify', firstLineIndentMm: 10, lineSpacing: 1.15 },
      },
      {
        type: 'heading',
        level: 2,
        content: [{ type: 'text', text: '1. Thông tin chung về gói thầu', marks: ['bold'] }],
      },
      {
        type: 'list',
        ordered: false,
        items: [
          { content: [{ type: 'text', text: `Chủ đầu tư / Bên mời thầu: ${project.investorName || '...'}` }] },
          { content: [{ type: 'text', text: `Nhà thầu: ${project.contractorName || '...'}` }] },
          { content: [{ type: 'text', text: `Lĩnh vực gói thầu: ${pkgLabel} · Hình thức LCNT: ${methodLabel}` }] },
          { content: [{ type: 'text', text: `Loại hợp đồng: ${contractLabel} · Giá gói thầu: ${priceText}` }] },
        ],
      },
      {
        type: 'heading',
        level: 2,
        content: [
          {
            type: 'text',
            text: `2. Nội dung ${task?.title || 'nghiệp vụ thực hiện'}`,
            marks: ['bold'],
          },
        ],
      },
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: task
              ? `Hồ sơ đầu ra yêu cầu: ${task.deliverable}.${
                  task.slaRule ? ` Thời hạn tuân thủ theo quy định: ${task.slaRule}.` : ''
                } Đề nghị các bên phối hợp rà soát, hoàn thiện và xác nhận đúng thời hạn.`
              : 'Đề nghị các bên rà soát thông tin chi tiết, hoàn thiện hồ sơ theo đúng quy định của Luật Đấu thầu 22/2023/QH15 và Nghị định 24/2024/NĐ-CP.',
          },
        ],
        style: { align: 'justify', firstLineIndentMm: 10, lineSpacing: 1.15 },
      },
      {
        type: 'recipients',
        items: ['Như trên', 'Lưu: VT, Hồ sơ gói thầu.'],
      },
      {
        type: 'signature',
        block: {
          chucVu: isContractorDoc ? 'ĐẠI DIỆN NHÀ THẦU' : 'ĐẠI DIỆN CHỦ ĐẦU TƯ',
          hoTen: '',
        },
      },
    ],
    resources: {},
  };

  return { title: docTitle, model };
}

// ============================================================================
// DEMO DATA (100% SYNTHETIC — ZERO REAL PII)
// ============================================================================

export function createDemoBiddingProjects(): BiddingProject[] {
  const now = new Date();
  const closing = new Date(now.getTime() + 12 * 86_400_000).toISOString().slice(0, 10);

  const openProject = createNewBiddingProject({
    id: 'bid-demo-open-goods',
    packageCode: 'IB2600084521',
    khlcntCode: 'PL2600019204',
    packageName: 'Mua sắm trang thiết bị CNTT & phần mềm số hóa hồ sơ năm 2026 (Demo)',
    packageType: 'GOODS',
    selectionMethod: 'OPEN_BIDDING',
    shortenedProcess: false,
    contractType: 'LUMP_SUM',
    estimatedPrice: 1_850_000_000,
    currencyCode: 'VND',
    bidClosingDate: closing,
    investorName: 'Phòng Văn hóa - Thông tin Huyện Demo',
    contractorName: 'Công ty TNHH Giải pháp Thiết bị Minh Khang',
    investorPartyId: 'party-demo-client-a',
    contractorPartyId: 'party-demo-self-b',
    currentViewRole: 'BOTH',
  });

  // Pre-seed realistic progress through stages 1–3 on the demo project
  const doneIds = new Set([
    'INV-1.1',
    'INV-1.2',
    'INV-1.3',
    'INV-1.4',
    'CON-1.1',
    'CON-1.2',
    'CON-1.3',
    'INV-2.1',
    'INV-2.2',
    'INV-2.3',
    'CON-2.1',
    'CON-2.2',
    'INV-3.1',
  ]);
  openProject.stages = openProject.stages.map((st) => ({
    ...st,
    tasks: st.tasks.map((task) => {
      if (doneIds.has(task.id)) return { ...task, status: 'COMPLETED' };
      if (task.id === 'CON-3.1' || task.id === 'CON-3.3') {
        return { ...task, status: 'IN_PROGRESS' };
      }
      if (task.id === 'CON-3.2') return { ...task, status: 'REVIEWING' };
      return task;
    }),
  }));

  const directShortProject = createNewBiddingProject({
    id: 'bid-demo-direct-short',
    packageCode: 'CD2600003110',
    packageName: 'Cải tạo, sửa chữa phòng họp trực tuyến trung tâm (Chỉ định thầu rút gọn - Demo)',
    packageType: 'CONSTRUCTION',
    selectionMethod: 'DIRECT_APPOINTMENT',
    shortenedProcess: true,
    contractType: 'LUMP_SUM',
    estimatedPrice: 420_000_000,
    currencyCode: 'VND',
    investorName: 'Phòng Văn hóa - Thông tin Huyện Demo',
    contractorName: 'Công ty Cổ phần Thương mại Sao Việt (Demo)',
    investorPartyId: 'party-demo-client-a',
    contractorPartyId: 'party-demo-corp-a',
    currentViewRole: 'BOTH',
  });

  directShortProject.stages = directShortProject.stages.map((st) => ({
    ...st,
    tasks: st.tasks.map((task) => {
      if (task.id.startsWith('SHORT-1')) return { ...task, status: 'COMPLETED' };
      if (task.id === 'SHORT-2.1') return { ...task, status: 'COMPLETED' };
      if (task.id === 'SHORT-2.2') return { ...task, status: 'REVIEWING' };
      return task;
    }),
  }));

  return [openProject, directShortProject];
}
