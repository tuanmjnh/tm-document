import type {
  CatalogItem,
  ClauseBlock,
  ContractCase,
  ContractCurrencyCode,
  ContractDateFormat,
  ContractIndustry,
  ContractNumberFormat,
  ContractPack,
  LegalCitation,
  PartyProfile,
} from '@/shared/contracts/schema';

export const CONTRACT_INDUSTRY_META: Record<
  ContractIndustry,
  { labelVi: string; labelEn: string; shortVi: string }
> = {
  'mua-sam': {
    labelVi: 'Mua sắm Hàng hóa & Thiết bị',
    labelEn: 'Procurement & Equipment',
    shortVi: 'Mua sắm',
  },
  'dich-vu': {
    labelVi: 'Dịch vụ, Phần mềm & Thiết kế',
    labelEn: 'Services, Software & Design',
    shortVi: 'Dịch vụ / IT',
  },
  'xay-lap': {
    labelVi: 'Thi công, Sửa chữa & Xây lắp nhỏ',
    labelEn: 'Construction & Renovation',
    shortVi: 'Thi công',
  },
  'tu-van': {
    labelVi: 'Tư vấn Chuyên môn & Đào tạo',
    labelEn: 'Consulting & Training',
    shortVi: 'Tư vấn / Đào tạo',
  },
  'nhan-su': {
    labelVi: 'Lao động & Thuê khoán Chuyên môn',
    labelEn: 'Employment & Freelance',
    shortVi: 'Nhân sự / Khoán',
  },
  'thue-tai-san': {
    labelVi: 'Thuê Văn phòng, Mặt bằng & Thiết bị',
    labelEn: 'Office & Asset Leasing',
    shortVi: 'Thuê tài sản',
  },
  'tuy-chinh': {
    labelVi: 'Bộ Hợp đồng Tùy chỉnh',
    labelEn: 'Custom Contract Pack',
    shortVi: 'Tùy chỉnh',
  },
};

// ============================================================================
// 100% DEMO MASTER DATA (SAFE FOR PUBLIC DEPLOYMENT — ZERO REAL PII)
// ============================================================================

export const DEMO_PARTY_PROFILES: PartyProfile[] = [
  {
    id: 'party-demo-self-b',
    role: 'self',
    name: 'Công ty TNHH Giải pháp Thiết bị Minh Khang',
    shortName: 'Minh Khang Solutions (Demo)',
    address: 'Số 25 Phố Công Nghệ, Phường Demo, Tỉnh Demo',
    taxCode: '0200000002',
    phone: '0900 000 002',
    email: 'lienhe@minhkhang-demo.vn',
    representativeName: 'Bà Trần Thị B',
    representativeTitle: 'Giám đốc',
    bankAccount: '998877665544',
    bankName: 'Ngân hàng TMCP Demo - Chi nhánh Trung tâm',
    treasuryUnitCode: '',
    budgetSourceCode: '',
    programCode: '',
    businessLicense: '0200000002 do Sở Kế hoạch và Đầu tư Tỉnh Demo cấp ngày 01/01/2020',
    additionalAttendees: 'Ông Lê Văn C — Chức vụ: Kỹ thuật viên bàn giao',
    isDefaultSelf: true,
    updatedAt: '2026-11-01T00:00:00.000Z',
  },
  {
    id: 'party-demo-client-a',
    role: 'client',
    name: 'Phòng Văn hóa - Thông tin Huyện Demo',
    shortName: 'Phòng VH-TT Huyện Demo',
    address: 'Số 10 Đường Hòa Bình, Thị trấn Mẫu, Tỉnh Demo',
    taxCode: '0100000001',
    phone: '0900 000 001',
    email: 'vanthu@huyendemo.gov.demo',
    representativeName: 'Ông Nguyễn Văn A',
    representativeTitle: 'Trưởng phòng',
    bankAccount: '1234.5.6789012',
    bankName: 'Kho bạc Nhà nước Khu vực Demo - PGD số 01',
    treasuryUnitCode: '1000001',
    budgetSourceCode: '12',
    programCode: '00001',
    businessLicense: '',
    additionalAttendees: 'Bà Phạm Thị D — Chức vụ: Kế toán trưởng',
    isDefaultSelf: false,
    updatedAt: '2026-11-01T00:00:00.000Z',
  },
  {
    id: 'party-demo-corp-a',
    role: 'client',
    name: 'Công ty Cổ phần Thương mại Sao Việt (Demo)',
    shortName: 'Sao Việt Corp (Demo)',
    address: 'Tầng 8, Tòa nhà Sáng Tạo, Quận Demo, TP. Demo',
    taxCode: '0300000003',
    phone: '0900 000 003',
    email: 'hopdong@saoviet-demo.vn',
    representativeName: 'Ông Hoàng Minh E',
    representativeTitle: 'Tổng Giám đốc',
    bankAccount: '112233445566',
    bankName: 'Ngân hàng TMCP Ngoại Thương Demo - CN Sở giao dịch',
    treasuryUnitCode: '',
    budgetSourceCode: '',
    programCode: '',
    businessLicense: '0300000003 do Sở KH&ĐT TP. Demo cấp lần đầu ngày 15/05/2018',
    additionalAttendees: 'Ông Đỗ Quốc F — Chức vụ: Trưởng phòng Hành chính',
    isDefaultSelf: false,
    updatedAt: '2026-11-01T00:00:00.000Z',
  },
];

export const DEMO_CATALOG_ITEMS: CatalogItem[] = [
  {
    id: 'cat-demo-1',
    category: 'Nội thất văn phòng',
    sku: 'NT-BAN-1200',
    name: 'Bàn làm việc gỗ công nghiệp phủ Melamine (Demo)',
    spec: 'Kích thước W1200 x D600 x H750 mm, khung thép sơn tĩnh điện chống gỉ',
    unit: 'Chiếc',
    defaultPrice: 2500000,
    vatRate: 8,
    notes: 'Bảo hành 12 tháng tiêu chuẩn',
  },
  {
    id: 'cat-demo-2',
    category: 'Nội thất văn phòng',
    sku: 'NT-GHE-LUOI',
    name: 'Ghế xoay văn phòng lưng lưới (Demo)',
    spec: 'Chân thép mạ, tựa lưng lưới thoáng khí, điều chỉnh độ cao bằng piston',
    unit: 'Chiếc',
    defaultPrice: 1250000,
    vatRate: 8,
    notes: 'Lắp ráp hoàn chỉnh tại nơi sử dụng',
  },
  {
    id: 'cat-demo-3',
    category: 'Thiết bị tin học',
    sku: 'IT-PC-OFFICE',
    name: 'Bộ máy tính để bàn văn phòng Core i5 + Màn hình 24 inch (Demo)',
    spec: 'CPU Core i5 thế hệ mới, RAM 16GB, SSD 512GB NVMe, Màn hình IPS 24 inch Full HD',
    unit: 'Bộ',
    defaultPrice: 14500000,
    vatRate: 10,
    notes: 'Kèm bàn phím, chuột quang và bản quyền hệ điều hành',
  },
  {
    id: 'cat-demo-4',
    category: 'Dịch vụ phần mềm',
    sku: 'SW-PORTAL-01',
    name: 'Thiết kế & phát triển Cổng thông tin điện tử đa nền tảng (Demo)',
    spec: 'Responsive Desktop/Mobile, chuẩn SEO, quản trị CMS phân quyền, chứng chỉ SSL, bảo mật OWASP',
    unit: 'Gói',
    defaultPrice: 45000000,
    vatRate: 0,
    notes: 'Bao gồm 12 tháng bảo hành kỹ thuật',
  },
  {
    id: 'cat-demo-5',
    category: 'Thi công sửa chữa',
    sku: 'XD-SON-NOI',
    name: 'Sơn bả hoàn thiện tường nội thất 01 lớp lót + 02 lớp phủ (Demo)',
    spec: 'Vệ sinh bề mặt, bả matit 2 lớp, sơn lót kháng kiềm, sơn phủ lau chùi hiệu quả',
    unit: 'm²',
    defaultPrice: 125000,
    vatRate: 8,
    notes: 'Đã bao gồm vật tư và nhân công hoàn thiện',
  },
  {
    id: 'cat-demo-6',
    category: 'Tư vấn & Đào tạo',
    sku: 'DT-CHUYEN-DE',
    name: 'Chương trình đào tạo Chuyển đổi số & Ứng dụng AI hành chính (Demo)',
    spec: 'Thời lượng 04 buổi (16 giờ), giáo trình thực hành, giảng viên chuyên gia, cấp chứng nhận hoàn thành',
    unit: 'Khóa',
    defaultPrice: 28000000,
    vatRate: 0,
    notes: 'Quy mô tối đa 40 học viên/khóa',
  },
  {
    id: 'cat-demo-7',
    category: 'Thuê mặt bằng & Thiết bị',
    sku: 'THUE-VP-100',
    name: 'Thuê sàn văn phòng làm việc tiêu chuẩn diện tích 100 m² (Demo)',
    spec: 'Đã hoàn thiện trần, sàn, điều hòa trung tâm, hệ thống PCCC, an ninh 24/7',
    unit: 'Tháng',
    defaultPrice: 25000000,
    vatRate: 10,
    notes: 'Thanh toán định kỳ 03 tháng/lần',
  },
];

export const SYSTEM_LEGAL_CITATIONS: LegalCitation[] = [
  {
    id: 'cit-blds-2015',
    group: 'chung',
    industry: 'all',
    text: 'Bộ luật Dân sự số 91/2015/QH13 ngày 24/11/2015 của Quốc hội nước Cộng hòa xã hội chủ nghĩa Việt Nam',
    enabledByDefault: true,
  },
  {
    id: 'cit-luat-tm-2005',
    group: 'chung',
    industry: 'dich-vu',
    text: 'Luật Thương mại số 36/2005/QH11 ngày 14/6/2005 và các văn bản hướng dẫn thi hành',
    enabledByDefault: true,
  },
  {
    id: 'cit-luat-dt-2023',
    group: 'chung',
    industry: 'mua-sam',
    text: 'Luật Đấu thầu số 22/2023/QH15 ngày 23/6/2023 và các văn bản sửa đổi, bổ sung hiện hành',
    enabledByDefault: true,
  },
  {
    id: 'cit-nd-dt',
    group: 'chung',
    industry: 'mua-sam',
    text: 'Nghị định hướng dẫn thi hành Luật Đấu thầu về lựa chọn nhà thầu hiện hành',
    enabledByDefault: true,
  },
  {
    id: 'cit-luat-xd',
    group: 'chung',
    industry: 'xay-lap',
    text: 'Luật Xây dựng số 50/2014/QH13 và Luật sửa đổi, bổ sung một số điều của Luật Xây dựng số 62/2020/QH14',
    enabledByDefault: true,
  },
  {
    id: 'cit-nd-hdxd',
    group: 'chung',
    industry: 'xay-lap',
    text: 'Nghị định số 37/2015/NĐ-CP và Nghị định số 50/2021/NĐ-CP quy định chi tiết về hợp đồng xây dựng',
    enabledByDefault: true,
  },
  {
    id: 'cit-bll-2019',
    group: 'chung',
    industry: 'nhan-su',
    text: 'Bộ luật Lao động số 45/2019/QH14 ngày 20/11/2019 và các văn bản hướng dẫn thi hành',
    enabledByDefault: true,
  },
  {
    id: 'cit-luat-kdbds',
    group: 'chung',
    industry: 'thue-tai-san',
    text: 'Luật Kinh doanh bất động sản số 29/2023/QH15 và các văn bản hướng dẫn thi hành hiện hành',
    enabledByDefault: true,
  },
  {
    id: 'cit-qd-dutoan-demo',
    group: 'du-an',
    industry: 'mua-sam',
    text: 'Quyết định số 100/QĐ-DEMO ngày 01/11/2026 của Đơn vị Demo về việc phê duyệt dự toán mua sắm (Dữ liệu Demo)',
    enabledByDefault: true,
  },
  {
    id: 'cit-qd-khlcnt-demo',
    group: 'du-an',
    industry: 'mua-sam',
    text: 'Quyết định số 105/QĐ-DEMO ngày 12/11/2026 của Đơn vị Demo về việc phê duyệt kế hoạch lựa chọn nhà thầu (Dữ liệu Demo)',
    enabledByDefault: true,
  },
  {
    id: 'cit-nhu-cau',
    group: 'du-an',
    industry: 'all',
    text: 'Nhu cầu và năng lực thực tế của hai bên trong việc thực hiện gói công việc',
    enabledByDefault: true,
  },
];

// ============================================================================
// SYSTEM CLAUSE LIBRARY (COMPACT 7 CLAUSES vs DETAILED 14 CLAUSES + INDUSTRY CLAUSES)
// ============================================================================

export const SYSTEM_CLAUSE_BLOCKS: ClauseBlock[] = [
  // Compact 7-clause set (Purchase / General)
  {
    id: 'cl-c7-1',
    industry: 'mua-sam',
    variantGroup: 'compact-7',
    order: 1,
    title: 'Điều 1. Nội dung công việc và giá trị hợp đồng',
    bodyHtml:
      '<p>Bên B đồng ý cung cấp cho Bên A toàn bộ hàng hóa, trang thiết bị thuộc gói thầu <strong>{{ten_goi_thau}}</strong> theo đúng danh mục, quy cách, số lượng và đơn giá tại bảng chi tiết kèm theo. Tổng giá trị hợp đồng là <strong>{{tong_gia_tri}} đồng</strong> (Bằng chữ: <em>{{tong_gia_tri_bang_chu}}</em>).</p><p>{{ghi_chu_gia_hop_dong}}</p>',
    enabled: true,
  },
  {
    id: 'cl-c7-2',
    industry: 'mua-sam',
    variantGroup: 'compact-7',
    order: 2,
    title: 'Điều 2. Quy cách, chất lượng và bảo hành hàng hóa',
    bodyHtml:
      '<p>Toàn bộ hàng hóa do Bên B cung cấp phải mới 100%, đúng chủng loại, xuất xứ và thông số kỹ thuật đã cam kết; có đầy đủ tài liệu hướng dẫn sử dụng và phiếu bảo hành theo quy định của nhà sản xuất.</p>',
    enabled: true,
  },
  {
    id: 'cl-c7-3',
    industry: 'mua-sam',
    variantGroup: 'compact-7',
    order: 3,
    title: 'Điều 3. Thời gian, địa điểm giao nhận và nghiệm thu',
    bodyHtml:
      '<p>Thời gian thực hiện hợp đồng là <strong>{{thoi_gian_thuc_hien_ngay}} ngày</strong> kể từ ngày {{ngay_bat_dau_full}} đến ngày {{ngay_hoan_thanh_full}}. Địa điểm bàn giao, lắp đặt tại: {{dia_diem_thuc_hien}}. Hai bên tiến hành kiểm tra, chạy thử và lập Biên bản nghiệm thu, bàn giao đưa vào sử dụng.</p>',
    enabled: true,
  },
  {
    id: 'cl-c7-4',
    industry: 'mua-sam',
    variantGroup: 'compact-7',
    order: 4,
    title: 'Điều 4. Hình thức và phương thức thanh toán',
    bodyHtml:
      '<p>Hình thức hợp đồng: <strong>{{hinh_thuc_hop_dong}}</strong>. Tạm ứng: {{tam_ung_mo_ta}}. Bên A thanh toán cho Bên B bằng hình thức <strong>{{phuong_thuc_thanh_toan}}</strong> trong vòng {{thoi_han_thanh_toan_ngay}} ngày kể từ khi nhận đủ hồ sơ thanh toán hợp lệ (Biên bản nghiệm thu bàn giao, Biên bản thanh lý, Hóa đơn tài chính theo quy định).</p>',
    enabled: true,
  },
  {
    id: 'cl-c7-5',
    industry: 'mua-sam',
    variantGroup: 'compact-7',
    order: 5,
    title: 'Điều 5. Quyền và nghĩa vụ của các bên',
    bodyHtml:
      '<p><strong>Bên A</strong> có trách nhiệm bố trí mặt bằng tiếp nhận, cử cán bộ phối hợp nghiệm thu và thanh toán đầy đủ, đúng hạn. <strong>Bên B</strong> có trách nhiệm giao hàng đúng tiến độ, bảo đảm chất lượng, an toàn lao động và thực hiện đầy đủ nghĩa vụ bảo hành.</p>',
    enabled: true,
  },
  {
    id: 'cl-c7-6',
    industry: 'mua-sam',
    variantGroup: 'compact-7',
    order: 6,
    title: 'Điều 6. Phạt vi phạm và giải quyết tranh chấp',
    bodyHtml:
      '<p>Trường hợp một bên vi phạm tiến độ hoặc nghĩa vụ hợp đồng sẽ chịu mức phạt vi phạm theo quy định pháp luật hiện hành (tối đa 8% giá trị phần nghĩa vụ bị vi phạm). Mọi tranh chấp phát sinh trước hết được giải quyết thông qua thương lượng; nếu không đạt thỏa thuận sẽ đưa ra Tòa án có thẩm quyền giải quyết.</p>',
    enabled: true,
  },
  {
    id: 'cl-c7-7',
    industry: 'mua-sam',
    variantGroup: 'compact-7',
    order: 7,
    title: 'Điều 7. Hiệu lực hợp đồng',
    bodyHtml:
      '<p>Hợp đồng có hiệu lực kể từ ngày ký và tự động thanh lý sau khi hai bên hoàn thành đầy đủ nghĩa vụ và ký Biên bản thanh lý hợp đồng. Hợp đồng được lập thành <strong>{{so_ban_hop_dong}} bản</strong> có giá trị pháp lý như nhau, Bên A giữ {{so_ban_hop_dong_ben_a}} bản, Bên B giữ {{so_ban_hop_dong_ben_b}} bản.</p>',
    enabled: true,
  },

  // Additional clauses for Detailed 14-clause set (Purchase)
  {
    id: 'cl-d14-8',
    industry: 'mua-sam',
    variantGroup: 'detailed-14',
    order: 8,
    title: 'Điều 8. Đóng gói, vận chuyển và bảo hiểm hàng hóa',
    bodyHtml:
      '<p>Bên B chịu toàn bộ chi phí đóng gói tiêu chuẩn, bốc xếp, vận chuyển và chịu rủi ro đối với hàng hóa cho đến khi hoàn tất bàn giao có xác nhận của Bên A tại {{dia_diem_thuc_hien}}.</p>',
    enabled: true,
  },
  {
    id: 'cl-d14-9',
    industry: 'mua-sam',
    variantGroup: 'detailed-14',
    order: 9,
    title: 'Điều 9. Hồ sơ kỹ thuật và chuyển giao hướng dẫn sử dụng',
    bodyHtml:
      '<p>Bên B có trách nhiệm bàn giao đầy đủ chứng nhận xuất xứ/chất lượng (CO/CQ nếu có), tài liệu kỹ thuật bằng tiếng Việt và hướng dẫn vận hành cho cán bộ chuyên môn của Bên A.</p>',
    enabled: true,
  },
  {
    id: 'cl-d14-10',
    industry: 'mua-sam',
    variantGroup: 'detailed-14',
    order: 10,
    title: 'Điều 10. Bảo mật thông tin',
    bodyHtml:
      '<p>Hai bên cam kết giữ bí mật các thông tin kỹ thuật, tài chính và hồ sơ nội bộ tiếp cận được trong quá trình thực hiện hợp đồng; không tiết lộ cho bên thứ ba nếu chưa có sự đồng ý bằng văn bản của bên còn lại.</p>',
    enabled: true,
  },
  {
    id: 'cl-d14-11',
    industry: 'mua-sam',
    variantGroup: 'detailed-14',
    order: 11,
    title: 'Điều 11. Sự kiện bất khả kháng',
    bodyHtml:
      '<p>Bên bị ảnh hưởng bởi sự kiện bất khả kháng (thiên tai, dịch bệnh, quyết định của cơ quan nhà nước có thẩm quyền...) phải thông báo bằng văn bản trong vòng 05 ngày làm việc kèm tài liệu chứng minh để hai bên xem xét gia hạn tiến độ phù hợp.</p>',
    enabled: true,
  },
  {
    id: 'cl-d14-12',
    industry: 'mua-sam',
    variantGroup: 'detailed-14',
    order: 12,
    title: 'Điều 12. Điều chỉnh, sửa đổi và bổ sung hợp đồng',
    bodyHtml:
      '<p>Mọi sửa đổi, bổ sung nội dung hợp đồng chỉ có hiệu lực khi được lập thành Phụ lục hợp đồng có chữ ký và đóng dấu hợp lệ của người đại diện có thẩm quyền hai bên.</p>',
    enabled: true,
  },
  {
    id: 'cl-d14-13',
    industry: 'mua-sam',
    variantGroup: 'detailed-14',
    order: 13,
    title: 'Điều 13. Chấm dứt hợp đồng trước thời hạn',
    bodyHtml:
      '<p>Một bên có quyền đơn phương chấm dứt hợp đồng nếu bên kia vi phạm nghiêm trọng nghĩa vụ đã cam kết và không khắc phục trong vòng 10 ngày làm việc kể từ ngày nhận được văn bản nhắc nhở.</p>',
    enabled: true,
  },
  {
    id: 'cl-d14-14',
    industry: 'mua-sam',
    variantGroup: 'detailed-14',
    order: 14,
    title: 'Điều 14. Điều khoản thi hành và số bản hợp đồng',
    bodyHtml:
      '<p>Hợp đồng có hiệu lực từ ngày {{ngay_ky_full}}, được lập thành <strong>{{so_ban_hop_dong}} bản</strong> có giá trị pháp lý ngang nhau (Bên A giữ {{so_ban_hop_dong_ben_a}} bản, Bên B giữ {{so_ban_hop_dong_ben_b}} bản).</p>',
    enabled: true,
  },

  // Industry clauses: Services / Software
  {
    id: 'cl-sv-1',
    industry: 'dich-vu',
    variantGroup: 'service-standard',
    order: 1,
    title: 'Điều 1. Phạm vi dịch vụ và sản phẩm bàn giao',
    bodyHtml:
      '<p>Bên B cung cấp dịch vụ thuộc gói công việc <strong>{{ten_goi_thau}}</strong> với danh mục hạng mục, tiêu chuẩn kỹ thuật và KPI nghiệm thu chi tiết tại Bảng hạng mục đính kèm. Tổng giá trị hợp đồng: <strong>{{tong_gia_tri}} đồng</strong> (Bằng chữ: <em>{{tong_gia_tri_bang_chu}}</em>).</p>',
    enabled: true,
  },
  {
    id: 'cl-sv-2',
    industry: 'dich-vu',
    variantGroup: 'service-standard',
    order: 2,
    title: 'Điều 2. Tiến độ thực hiện và nghiệm thu theo mốc (Milestone)',
    bodyHtml:
      '<p>Thời gian triển khai là <strong>{{thoi_gian_thuc_hien_ngay}} ngày</strong> (từ {{ngay_bat_dau_full}} đến {{ngay_hoan_thanh_full}}). Bên A phản hồi và nghiệm thu từng sản phẩm bàn giao trong vòng 05 ngày làm việc kể từ khi Bên B gửi yêu cầu nghiệm thu.</p>',
    enabled: true,
  },
  {
    id: 'cl-sv-3',
    industry: 'dich-vu',
    variantGroup: 'service-standard',
    order: 3,
    title: 'Điều 3. Quyền sở hữu trí tuệ và bảo mật dữ liệu',
    bodyHtml:
      '<p>Sau khi Bên A hoàn tất thanh toán 100% giá trị hợp đồng, toàn bộ quyền sở hữu mã nguồn, thiết kế và tài liệu sản phẩm được bàn giao thuộc về Bên A. Hai bên cam kết bảo mật tuyệt đối dữ liệu kinh doanh, tài khoản hệ thống và thông tin khách hàng.</p>',
    enabled: true,
  },
  {
    id: 'cl-sv-4',
    industry: 'dich-vu',
    variantGroup: 'service-standard',
    order: 4,
    title: 'Điều 4. Bảo hành kỹ thuật, SLA và thanh toán',
    bodyHtml:
      '<p>Bên B bảo hành khắc phục lỗi kỹ thuật miễn phí trong 12 tháng kể từ ngày nghiệm thu. Thanh toán bằng <strong>{{phuong_thuc_thanh_toan}}</strong> trong vòng {{thoi_han_thanh_toan_ngay}} ngày sau nghiệm thu. Tạm ứng: {{tam_ung_mo_ta}}.</p>',
    enabled: true,
  },
  {
    id: 'cl-sv-5',
    industry: 'dich-vu',
    variantGroup: 'service-standard',
    order: 5,
    title: 'Điều 5. Hiệu lực và điều khoản chung',
    bodyHtml:
      '<p>Hợp đồng có hiệu lực từ ngày {{ngay_ky_full}}, được lập thành {{so_ban_hop_dong}} bản có giá trị pháp lý như nhau (Bên A giữ {{so_ban_hop_dong_ben_a}} bản, Bên B giữ {{so_ban_hop_dong_ben_b}} bản).</p>',
    enabled: true,
  },

  // Industry clauses: Construction / Renovation
  {
    id: 'cl-xl-1',
    industry: 'xay-lap',
    variantGroup: 'construction-standard',
    order: 1,
    title: 'Điều 1. Nội dung, khối lượng và giá hợp đồng thi công',
    bodyHtml:
      '<p>Bên B nhận thi công hoàn thiện công trình/hạng mục <strong>{{ten_goi_thau}}</strong> tại {{dia_diem_thuc_hien}} với giá hợp đồng <strong>{{tong_gia_tri}} đồng</strong> (Bằng chữ: <em>{{tong_gia_tri_bang_chu}}</em>), theo hình thức {{hinh_thuc_hop_dong}}.</p>',
    enabled: true,
  },
  {
    id: 'cl-xl-2',
    industry: 'xay-lap',
    variantGroup: 'construction-standard',
    order: 2,
    title: 'Điều 2. Tiêu chuẩn kỹ thuật, vật tư và an toàn lao động',
    bodyHtml:
      '<p>Bên B thi công đúng bản vẽ, tiêu chuẩn xây dựng Việt Nam hiện hành; vật tư đầu vào phải được Bên A kiểm tra trước khi lắp đặt. Bên B chịu hoàn toàn trách nhiệm về an toàn lao động, PCCC và vệ sinh môi trường trong suốt thời gian thi công.</p>',
    enabled: true,
  },
  {
    id: 'cl-xl-3',
    industry: 'xay-lap',
    variantGroup: 'construction-standard',
    order: 3,
    title: 'Điều 3. Tiến độ, nghiệm thu khối lượng và bảo hành công trình',
    bodyHtml:
      '<p>Thời gian thi công: <strong>{{thoi_gian_thuc_hien_ngay}} ngày</strong> (từ {{ngay_bat_dau_full}} đến {{ngay_hoan_thanh_full}}). Thời hạn bảo hành công trình tối thiểu 12 tháng kể từ ngày ký Biên bản nghiệm thu hoàn thành đưa vào sử dụng.</p>',
    enabled: true,
  },
  {
    id: 'cl-xl-4',
    industry: 'xay-lap',
    variantGroup: 'construction-standard',
    order: 4,
    title: 'Điều 4. Tạm ứng, thanh toán và quyết toán A-B',
    bodyHtml:
      '<p>Tạm ứng: {{tam_ung_mo_ta}}. Thanh toán bằng {{phuong_thuc_thanh_toan}} trong vòng {{thoi_han_thanh_toan_ngay}} ngày sau khi hai bên ký Biên bản nghiệm thu khối lượng hoàn thành và Bảng quyết toán giá trị A-B.</p>',
    enabled: true,
  },
  {
    id: 'cl-xl-5',
    industry: 'xay-lap',
    variantGroup: 'construction-standard',
    order: 5,
    title: 'Điều 5. Điều khoản thi hành',
    bodyHtml:
      '<p>Hợp đồng lập thành {{so_ban_hop_dong}} bản có giá trị pháp lý ngang nhau (Bên A giữ {{so_ban_hop_dong_ben_a}} bản, Bên B giữ {{so_ban_hop_dong_ben_b}} bản), có hiệu lực từ ngày {{ngay_ky_full}}.</p>',
    enabled: true,
  },

  // Industry clauses: Consulting / Training
  {
    id: 'cl-tv-1',
    industry: 'tu-van',
    variantGroup: 'consulting-standard',
    order: 1,
    title: 'Điều 1. Nội dung tư vấn / chương trình đào tạo và phí dịch vụ',
    bodyHtml:
      '<p>Bên B thực hiện gói dịch vụ tư vấn/đào tạo <strong>{{ten_goi_thau}}</strong> tại {{dia_diem_thuc_hien}} với tổng mức phí <strong>{{tong_gia_tri}} đồng</strong> (Bằng chữ: <em>{{tong_gia_tri_bang_chu}}</em>).</p>',
    enabled: true,
  },
  {
    id: 'cl-tv-2',
    industry: 'tu-van',
    variantGroup: 'consulting-standard',
    order: 2,
    title: 'Điều 2. Đội ngũ chuyên gia, học liệu và nghiệm thu',
    bodyHtml:
      '<p>Bên B bố trí giảng viên/chuyên gia có năng lực phù hợp, cung cấp đầy đủ tài liệu chuyên đề, tổ chức đánh giá chất lượng và bàn giao báo cáo kết quả hoàn thành cho Bên A.</p>',
    enabled: true,
  },
  {
    id: 'cl-tv-3',
    industry: 'tu-van',
    variantGroup: 'consulting-standard',
    order: 3,
    title: 'Điều 3. Thời hạn thực hiện, thanh toán và bảo mật',
    bodyHtml:
      '<p>Thời gian thực hiện từ {{ngay_bat_dau_full}} đến {{ngay_hoan_thanh_full}} ({{thoi_gian_thuc_hien_ngay}} ngày). Thanh toán bằng {{phuong_thuc_thanh_toan}} trong vòng {{thoi_han_thanh_toan_ngay}} ngày sau nghiệm thu. Hai bên cam kết bảo mật tài liệu chuyên môn và dữ liệu nội bộ.</p>',
    enabled: true,
  },

  // Industry clauses: Employment / Freelance
  {
    id: 'cl-ns-1',
    industry: 'nhan-su',
    variantGroup: 'hr-standard',
    order: 1,
    title: 'Điều 1. Vị trí công việc, phạm vi khoán việc và địa điểm làm việc',
    bodyHtml:
      '<p>Bên A giao và Bên B nhận thực hiện công việc <strong>{{ten_goi_thau}}</strong> tại {{dia_diem_thuc_hien}} theo bảng phân công hạng mục và chỉ tiêu KPI đính kèm.</p>',
    enabled: true,
  },
  {
    id: 'cl-ns-2',
    industry: 'nhan-su',
    variantGroup: 'hr-standard',
    order: 2,
    title: 'Điều 2. Thời hạn hợp đồng, thù lao và nghĩa vụ thuế',
    bodyHtml:
      '<p>Thời hạn thực hiện: {{thoi_gian_thuc_hien_ngay}} ngày (từ {{ngay_bat_dau_full}} đến {{ngay_hoan_thanh_full}}). Tổng mức thù lao / thu nhập: <strong>{{tong_gia_tri}} đồng</strong> (<em>{{tong_gia_tri_bang_chu}}</em>), chi trả bằng {{phuong_thuc_thanh_toan}}. Các khoản thuế TNCN, BHXH (nếu có) được khấu trừ theo quy định pháp luật hiện hành.</p>',
    enabled: true,
  },
  {
    id: 'cl-ns-3',
    industry: 'nhan-su',
    variantGroup: 'hr-standard',
    order: 3,
    title: 'Điều 3. Bảo mật thông tin, bàn giao kết quả và chấm dứt hợp đồng',
    bodyHtml:
      '<p>Bên B có trách nhiệm bảo mật thông tin nội bộ, bàn giao đầy đủ tài liệu/tài sản công việc khi kết thúc hợp đồng. Hợp đồng lập thành {{so_ban_hop_dong}} bản, mỗi bên giữ 01 bản có giá trị pháp lý như nhau.</p>',
    enabled: true,
  },

  // Industry clauses: Asset / Office Leasing
  {
    id: 'cl-th-1',
    industry: 'thue-tai-san',
    variantGroup: 'lease-standard',
    order: 1,
    title: 'Điều 1. Tài sản cho thuê, mục đích sử dụng và giá thuê',
    bodyHtml:
      '<p>Bên B cho Bên A thuê tài sản/mặt bằng theo gói <strong>{{ten_goi_thau}}</strong> tại {{dia_diem_thuc_hien}}. Tổng giá trị hợp đồng thuê là <strong>{{tong_gia_tri}} đồng</strong> (<em>{{tong_gia_tri_bang_chu}}</em>). {{ghi_chu_gia_hop_dong}}</p>',
    enabled: true,
  },
  {
    id: 'cl-th-2',
    industry: 'thue-tai-san',
    variantGroup: 'lease-standard',
    order: 2,
    title: 'Điều 2. Thời hạn thuê, tiền đặt cọc và kỳ thanh toán',
    bodyHtml:
      '<p>Thời hạn thuê từ {{ngay_bat_dau_full}} đến {{ngay_hoan_thanh_full}} ({{thoi_gian_thuc_hien_ngay}} ngày). Quy định đặt cọc / tạm ứng: {{tam_ung_mo_ta}}. Bên A thanh toán tiền thuê bằng {{phuong_thuc_thanh_toan}} trong vòng {{thoi_han_thanh_toan_ngay}} ngày kể từ đầu kỳ thanh toán.</p>',
    enabled: true,
  },
  {
    id: 'cl-th-3',
    industry: 'thue-tai-san',
    variantGroup: 'lease-standard',
    order: 3,
    title: 'Điều 3. Bàn giao hiện trạng, bảo trì và hoàn trả tài sản',
    bodyHtml:
      '<p>Hai bên lập Biên bản bàn giao hiện trạng tài sản, chỉ số điện/nước khi nhận và trả mặt bằng. Khi kết thúc hợp đồng, Bên B hoàn trả tiền đặt cọc cho Bên A sau khi khấu trừ các nghĩa vụ tài chính còn lại (nếu có).</p>',
    enabled: true,
  },

  // Industry clauses: B2B Framework / Sales Agreement
  {
    id: 'cl-b2b-1',
    industry: 'mua-sam',
    variantGroup: 'b2b-framework',
    order: 1,
    title: 'Điều 1. Đối tượng hợp đồng nguyên tắc và quy trình đặt hàng (PO)',
    bodyHtml:
      '<p>Bên B đồng ý cung cấp hàng hóa cho Bên A theo danh mục và đơn giá khung thuộc gói <strong>{{ten_goi_thau}}</strong>. Từng đợt giao hàng cụ thể được xác nhận qua Đơn đặt hàng (PO) hoặc Phụ lục đính kèm có giá trị tương đương hợp đồng.</p>',
    enabled: true,
  },
  {
    id: 'cl-b2b-2',
    industry: 'mua-sam',
    variantGroup: 'b2b-framework',
    order: 2,
    title: 'Điều 2. Giá trị khung, chiết khấu thương mại và đối chiếu công nợ',
    bodyHtml:
      '<p>Giá trị đơn hàng / hạn mức dự kiến là <strong>{{tong_gia_tri}} đồng</strong> (<em>{{tong_gia_tri_bang_chu}}</em>). {{ghi_chu_gia_hop_dong}} Hai bên thực hiện đối chiếu công nợ định kỳ cuối tháng và thanh toán bằng {{phuong_thuc_thanh_toan}} trong vòng {{thoi_han_thanh_toan_ngay}} ngày kể từ khi nhận đủ hóa đơn GTGT hợp lệ.</p>',
    enabled: true,
  },
  {
    id: 'cl-b2b-3',
    industry: 'mua-sam',
    variantGroup: 'b2b-framework',
    order: 3,
    title: 'Điều 3. Quy cách giao nhận, đổi trả hàng lỗi và bảo hành',
    bodyHtml:
      '<p>Bên B giao hàng đúng địa điểm {{dia_diem_thuc_hien}}, kèm phiếu xuất kho và chứng từ nguồn gốc (CO/CQ nếu có). Bên A có quyền kiểm tra và thông báo đổi trả hàng lỗi kỹ thuật trong vòng 07 ngày làm việc kể từ ngày ký Biên bản giao nhận.</p>',
    enabled: true,
  },
  {
    id: 'cl-b2b-4',
    industry: 'mua-sam',
    variantGroup: 'b2b-framework',
    order: 4,
    title: 'Điều 4. Thời hạn hiệu lực, bảo mật giá và chấm dứt hợp đồng',
    bodyHtml:
      '<p>Hợp đồng có hiệu lực từ {{ngay_bat_dau_full}} đến {{ngay_hoan_thanh_full}} ({{thoi_gian_thuc_hien_ngay}} ngày). Hai bên cam kết bảo mật chính sách giá và điều khoản thương mại. Hợp đồng lập thành {{so_ban_hop_dong}} bản có giá trị pháp lý như nhau.</p>',
    enabled: true,
  },

  // Industry clauses: Business Cooperation (BCC) & NDA
  {
    id: 'cl-bcc-1',
    industry: 'dich-vu',
    variantGroup: 'bcc-nda',
    order: 1,
    title: 'Điều 1. Mục tiêu hợp tác kinh doanh và phạm vi đóng góp của các bên',
    bodyHtml:
      '<p>Hai bên thống nhất hợp tác thực hiện dự án <strong>{{ten_goi_thau}}</strong> trên nguyên tắc bình đẳng, cùng có lợi và không thành lập pháp nhân mới. Giá trị quy mô hợp tác / vốn góp dự kiến là <strong>{{tong_gia_tri}} đồng</strong> (<em>{{tong_gia_tri_bang_chu}}</em>).</p>',
    enabled: true,
  },
  {
    id: 'cl-bcc-2',
    industry: 'dich-vu',
    variantGroup: 'bcc-nda',
    order: 2,
    title: 'Điều 2. Phân chia doanh thu, chi phí và cơ chế quyết toán định kỳ',
    bodyHtml:
      '<p>Doanh thu và chi phí hợp lệ của dự án được hạch toán minh bạch theo Phụ lục phân chia tỷ lệ đính kèm. Kỳ đối soát và thanh toán phân chia lợi nhuận thực hiện trong vòng {{thoi_han_thanh_toan_ngay}} ngày bằng {{phuong_thuc_thanh_toan}} sau khi hai bên ký Biên bản quyết toán.</p>',
    enabled: true,
  },
  {
    id: 'cl-bcc-3',
    industry: 'dich-vu',
    variantGroup: 'bcc-nda',
    order: 3,
    title: 'Điều 3. Cam kết bảo mật thông tin (NDA) và không cạnh tranh',
    bodyHtml:
      '<p>Mọi thông tin khách hàng, tài liệu kỹ thuật, chiến lược giá và bí mật kinh doanh trao đổi trong quá trình hợp tác đều thuộc phạm vi bảo mật tuyệt đối trong suốt thời hạn hợp đồng và ít nhất 24 tháng sau khi chấm dứt hợp đồng.</p>',
    enabled: true,
  },
  {
    id: 'cl-bcc-4',
    industry: 'dich-vu',
    variantGroup: 'bcc-nda',
    order: 4,
    title: 'Điều 4. Thời hạn hợp tác, bất khả kháng và giải quyết tranh chấp',
    bodyHtml:
      '<p>Thời hạn hợp tác từ {{ngay_bat_dau_full}} đến {{ngay_hoan_thanh_full}}. Trường hợp phát sinh tranh chấp, hai bên ưu tiên thương lượng hòa giải; nếu không đạt thỏa thuận sẽ đưa ra Tòa án nhân dân có thẩm quyền giải quyết theo pháp luật Việt Nam.</p>',
    enabled: true,
  },

  // Industry clauses: Periodic Maintenance & SLA
  {
    id: 'cl-sla-1',
    industry: 'dich-vu',
    variantGroup: 'maintenance-sla',
    order: 1,
    title: 'Điều 1. Phạm vi bảo trì định kỳ và danh mục hệ thống / thiết bị',
    bodyHtml:
      '<p>Bên B thực hiện dịch vụ kiểm tra, vệ sinh, cập nhật, bảo trì định kỳ và khắc phục sự cố cho gói <strong>{{ten_goi_thau}}</strong> tại {{dia_diem_thuc_hien}} theo danh mục chi tiết đính kèm.</p>',
    enabled: true,
  },
  {
    id: 'cl-sla-2',
    industry: 'dich-vu',
    variantGroup: 'maintenance-sla',
    order: 2,
    title: 'Điều 2. Cam kết mức chất lượng dịch vụ (SLA) và thời gian phản hồi',
    bodyHtml:
      '<p>Bên B đảm bảo tiếp nhận yêu cầu hỗ trợ trong vòng 30 phút (sự cố nghiêm trọng) và 04 giờ làm việc (sự cố thông thường), duy trì tỷ lệ sẵn sàng hệ thống tối thiểu 99,5%/tháng và cung cấp báo cáo kiểm tra định kỳ hàng quý.</p>',
    enabled: true,
  },
  {
    id: 'cl-sla-3',
    industry: 'dich-vu',
    variantGroup: 'maintenance-sla',
    order: 3,
    title: 'Điều 3. Phí dịch vụ bảo trì, vật tư thay thế và thanh toán',
    bodyHtml:
      '<p>Tổng phí bảo trì trọn gói là <strong>{{tong_gia_tri}} đồng</strong> (<em>{{tong_gia_tri_bang_chu}}</em>). {{ghi_chu_gia_hop_dong}} Thanh toán bằng {{phuong_thuc_thanh_toan}} trong vòng {{thoi_han_thanh_toan_ngay}} ngày sau mỗi kỳ nghiệm thu bảo trì.</p>',
    enabled: true,
  },
  {
    id: 'cl-sla-4',
    industry: 'dich-vu',
    variantGroup: 'maintenance-sla',
    order: 4,
    title: 'Điều 4. Thời hạn bảo trì, bảo mật dữ liệu và gia hạn',
    bodyHtml:
      '<p>Thời hạn dịch vụ từ {{ngay_bat_dau_full}} đến {{ngay_hoan_thanh_full}} ({{thoi_gian_thuc_hien_ngay}} ngày). Bên B chịu trách nhiệm bảo mật tuyệt đối dữ liệu, tài khoản quản trị và hạ tầng của Bên A trong suốt quá trình bảo trì.</p>',
    enabled: true,
  },
];

// ============================================================================
// SYSTEM MULTI-INDUSTRY CONTRACT PACKS (9 COMPLETE PACKS)
// ============================================================================

export const SYSTEM_CONTRACT_PACKS: ContractPack[] = [
  {
    id: 'mua-sam-thiet-bi-tron-goi',
    slug: 'mua-sam-thiet-bi-tron-goi',
    name: 'Mua sắm Hàng hóa & Thiết bị Trọn gói (Bộ 5 chứng từ chuẩn)',
    industry: 'mua-sam',
    description:
      'Trọn bộ 5 văn bản liên hoàn chuẩn NĐ 30/2020 & Kho bạc: Biên bản thương thảo, Hợp đồng kinh tế, Biên bản nghiệm thu bàn giao, Biên bản thanh lý và Bảng xác định giá trị Mẫu 08a.',
    isSystem: true,
    defaultRoleOfSelf: 'partyB',
    defaultTableLayout: '7-col',
    supportsTreasuryFields: true,
    demoDataUrl: '/templates/contracts/mua-sam-thiet-bi-tron-goi/demo-data.json',
    clausePresets: [
      {
        id: 'compact-7',
        name: 'Bộ rút gọn 7 Điều (Chuẩn gói mua sắm)',
        description: 'Gọn gàng, đầy đủ quyền nghĩa vụ cơ bản cho gói mua sắm hàng hóa dưới hạn mức.',
        clauseIds: ['cl-c7-1', 'cl-c7-2', 'cl-c7-3', 'cl-c7-4', 'cl-c7-5', 'cl-c7-6', 'cl-c7-7'],
      },
      {
        id: 'detailed-14',
        name: 'Bộ chi tiết 14 Điều (Chặt chẽ pháp lý)',
        description: 'Bổ sung điều khoản đóng gói, CO/CQ, bảo mật, bất khả kháng, phụ lục & chấm dứt HĐ.',
        clauseIds: [
          'cl-c7-1',
          'cl-c7-2',
          'cl-c7-3',
          'cl-c7-4',
          'cl-c7-5',
          'cl-c7-6',
          'cl-d14-8',
          'cl-d14-9',
          'cl-d14-10',
          'cl-d14-11',
          'cl-d14-12',
          'cl-d14-13',
          'cl-d14-14',
        ],
      },
    ],
    documents: [
      {
        id: 'doc-ms-01',
        order: 1,
        code: 'bbtt',
        shortLabel: '1. BB Thương thảo',
        title: 'Biên bản thương thảo hợp đồng',
        fileNamePattern: '01-bien-ban-thuong-thao-hop-dong-{{so_hop_dong_slug}}.docx',
        enabledByDefault: true,
        engineMode: 'docx-xml',
        templateUrl:
          '/templates/contracts/mua-sam-thiet-bi-tron-goi/01-bien-ban-thuong-thao-hop-dong.docx',
        archetype: 'negotiation',
      },
      {
        id: 'doc-ms-02',
        order: 2,
        code: 'hop-dong',
        shortLabel: '2. Hợp đồng KT',
        title: 'Hợp đồng kinh tế',
        fileNamePattern: '02-hop-dong-kinh-te-{{so_hop_dong_slug}}.docx',
        enabledByDefault: true,
        engineMode: 'docx-xml',
        templateUrl: '/templates/contracts/mua-sam-thiet-bi-tron-goi/02-hop-dong-kinh-te.docx',
        archetype: 'contract',
      },
      {
        id: 'doc-ms-03',
        order: 3,
        code: 'bbnt',
        shortLabel: '3. BB Nghiệm thu',
        title: 'Biên bản nghiệm thu, bàn giao đưa vào sử dụng',
        fileNamePattern: '03-bien-ban-nghiem-thu-ban-giao-{{so_hop_dong_slug}}.docx',
        enabledByDefault: true,
        engineMode: 'docx-xml',
        templateUrl:
          '/templates/contracts/mua-sam-thiet-bi-tron-goi/03-bien-ban-nghiem-thu-ban-giao.docx',
        archetype: 'handover',
      },
      {
        id: 'doc-ms-04',
        order: 4,
        code: 'thanh-ly',
        shortLabel: '4. BB Thanh lý',
        title: 'Biên bản thanh lý hợp đồng',
        fileNamePattern: '04-bien-ban-thanh-ly-hop-dong-{{so_hop_dong_slug}}.docx',
        enabledByDefault: true,
        engineMode: 'docx-xml',
        templateUrl:
          '/templates/contracts/mua-sam-thiet-bi-tron-goi/04-bien-ban-thanh-ly-hop-dong.docx',
        archetype: 'liquidation',
      },
      {
        id: 'doc-ms-05',
        order: 5,
        code: 'mau-08a',
        shortLabel: '5. Mẫu 08a',
        title: 'Bảng xác định giá trị khối lượng hoàn thành (Mẫu 08a)',
        fileNamePattern: '05-bang-xac-dinh-gia-tri-hoan-thanh-mau-08a-{{so_hop_dong_slug}}.docx',
        enabledByDefault: true,
        engineMode: 'docx-xml',
        templateUrl:
          '/templates/contracts/mua-sam-thiet-bi-tron-goi/05-bang-xac-dinh-gia-tri-hoan-thanh-mau-08a.docx',
        archetype: 'payment-08a',
      },
    ],
  },

  {
    id: 'dich-vu-phan-mem-thiet-ke',
    slug: 'dich-vu-phan-mem-thiet-ke',
    name: 'Hợp đồng Dịch vụ, Phần mềm & Thiết kế (Bộ 4 văn bản)',
    industry: 'dich-vu',
    description:
      'Phù hợp cho phát triển phần mềm, thiết kế nhận diện, marketing, bảo trì hệ thống IT: Biên bản chốt phạm vi, Hợp đồng dịch vụ (SHTT + SLA), Biên bản bàn giao nghiệm thu và Thanh lý.',
    isSystem: true,
    defaultRoleOfSelf: 'partyB',
    defaultTableLayout: '7-col',
    supportsTreasuryFields: false,
    demoDataUrl: '/templates/contracts/dich-vu-phan-mem-thiet-ke/demo-data.json',
    clausePresets: [
      {
        id: 'service-standard',
        name: 'Bộ chuẩn Dịch vụ / IT (5 Điều trọng tâm)',
        description: 'Bao gồm phạm vi bàn giao, mốc nghiệm thu, quyền sở hữu trí tuệ, bảo mật & SLA.',
        clauseIds: ['cl-sv-1', 'cl-sv-2', 'cl-sv-3', 'cl-sv-4', 'cl-sv-5'],
      },
    ],
    documents: [
      {
        id: 'doc-dv-01',
        order: 1,
        code: 'bbtt',
        shortLabel: '1. BB Chốt phạm vi',
        title: 'Biên bản thống nhất phạm vi công việc & thương thảo',
        fileNamePattern: '01-bien-ban-thong-nhat-pham-vi-{{so_hop_dong_slug}}.docx',
        enabledByDefault: true,
        engineMode: 'docx-xml',
        templateUrl:
          '/templates/contracts/dich-vu-phan-mem-thiet-ke/01-bien-ban-thoa-thuan-pham-vi-dich-vu.docx',
        archetype: 'negotiation',
      },
      {
        id: 'doc-dv-02',
        order: 2,
        code: 'hop-dong',
        shortLabel: '2. HĐ Dịch vụ',
        title: 'Hợp đồng cung cấp dịch vụ',
        fileNamePattern: '02-hop-dong-cung-cap-dich-vu-{{so_hop_dong_slug}}.docx',
        enabledByDefault: true,
        engineMode: 'docx-xml',
        templateUrl:
          '/templates/contracts/dich-vu-phan-mem-thiet-ke/02-hop-dong-dich-vu-phan-mem.docx',
        archetype: 'contract',
      },
      {
        id: 'doc-dv-03',
        order: 3,
        code: 'bbnt',
        shortLabel: '3. BB Nghiệm thu',
        title: 'Biên bản bàn giao & nghiệm thu sản phẩm dịch vụ',
        fileNamePattern: '03-bien-ban-nghiem-thu-dich-vu-{{so_hop_dong_slug}}.docx',
        enabledByDefault: true,
        engineMode: 'docx-xml',
        templateUrl:
          '/templates/contracts/dich-vu-phan-mem-thiet-ke/03-bien-ban-nghiem-thu-ban-giao-dich-vu.docx',
        archetype: 'handover',
      },
      {
        id: 'doc-dv-04',
        order: 4,
        code: 'thanh-ly',
        shortLabel: '4. BB Thanh lý',
        title: 'Biên bản thanh lý hợp đồng dịch vụ',
        fileNamePattern: '04-bien-ban-thanh-ly-hop-dong-dich-vu-{{so_hop_dong_slug}}.docx',
        enabledByDefault: true,
        engineMode: 'docx-xml',
        templateUrl:
          '/templates/contracts/dich-vu-phan-mem-thiet-ke/04-bien-ban-thanh-ly-hop-dong-dich-vu.docx',
        archetype: 'liquidation',
      },
    ],
  },

  {
    id: 'thi-cong-sua-chua-xay-lap',
    slug: 'thi-cong-sua-chua-xay-lap',
    name: 'Thi công Sửa chữa, Cải tạo & Xây lắp nhỏ (Bộ 5 văn bản)',
    industry: 'xay-lap',
    description:
      'Bộ hồ sơ cho công trình cải tạo văn phòng, sửa chữa trường học/trụ sở: Biên bản khảo sát thương thảo, Hợp đồng thi công, Nghiệm thu khối lượng, Thanh lý và Bảng quyết toán A-B.',
    isSystem: true,
    defaultRoleOfSelf: 'partyB',
    defaultTableLayout: '7-col',
    supportsTreasuryFields: true,
    demoDataUrl: '/templates/contracts/thi-cong-sua-chua-xay-lap/demo-data.json',
    clausePresets: [
      {
        id: 'construction-standard',
        name: 'Bộ chuẩn Thi công Sửa chữa (5 Điều)',
        description: 'Quy định rõ tiêu chuẩn vật tư, an toàn lao động, bảo hành công trình và quyết toán A-B.',
        clauseIds: ['cl-xl-1', 'cl-xl-2', 'cl-xl-3', 'cl-xl-4', 'cl-xl-5'],
      },
    ],
    documents: [
      {
        id: 'doc-xl-01',
        order: 1,
        code: 'bbtt',
        shortLabel: '1. BB Thương thảo',
        title: 'Biên bản khảo sát & thương thảo hợp đồng thi công',
        fileNamePattern: '01-bien-ban-thuong-thao-thi-cong-{{so_hop_dong_slug}}.docx',
        enabledByDefault: true,
        engineMode: 'docx-xml',
        templateUrl:
          '/templates/contracts/thi-cong-sua-chua-xay-lap/01-bien-ban-thuong-thao-thi-cong.docx',
        archetype: 'negotiation',
      },
      {
        id: 'doc-xl-02',
        order: 2,
        code: 'hop-dong',
        shortLabel: '2. HĐ Thi công',
        title: 'Hợp đồng thi công sửa chữa, xây lắp',
        fileNamePattern: '02-hop-dong-thi-cong-xay-lap-{{so_hop_dong_slug}}.docx',
        enabledByDefault: true,
        engineMode: 'docx-xml',
        templateUrl:
          '/templates/contracts/thi-cong-sua-chua-xay-lap/02-hop-dong-thi-cong-xay-lap.docx',
        archetype: 'contract',
      },
      {
        id: 'doc-xl-03',
        order: 3,
        code: 'bbnt',
        shortLabel: '3. BB Nghiệm thu KL',
        title: 'Biên bản nghiệm thu khối lượng hoàn thành đưa vào sử dụng',
        fileNamePattern: '03-bien-ban-nghiem-thu-khoi-luong-{{so_hop_dong_slug}}.docx',
        enabledByDefault: true,
        engineMode: 'docx-xml',
        templateUrl:
          '/templates/contracts/thi-cong-sua-chua-xay-lap/03-bien-ban-nghiem-thu-khoi-luong.docx',
        archetype: 'handover',
      },
      {
        id: 'doc-xl-04',
        order: 4,
        code: 'thanh-ly',
        shortLabel: '4. BB Thanh lý',
        title: 'Biên bản thanh lý hợp đồng thi công',
        fileNamePattern: '04-bien-ban-thanh-ly-thi-cong-{{so_hop_dong_slug}}.docx',
        enabledByDefault: true,
        engineMode: 'docx-xml',
        templateUrl:
          '/templates/contracts/thi-cong-sua-chua-xay-lap/04-bien-ban-thanh-ly-thi-cong.docx',
        archetype: 'liquidation',
      },
      {
        id: 'doc-xl-05',
        order: 5,
        code: 'mau-08a',
        shortLabel: '5. Quyết toán A-B',
        title: 'Bảng xác định giá trị khối lượng quyết toán A-B',
        fileNamePattern: '05-bang-quyet-toan-gia-tri-a-b-{{so_hop_dong_slug}}.docx',
        enabledByDefault: true,
        engineMode: 'docx-xml',
        templateUrl:
          '/templates/contracts/thi-cong-sua-chua-xay-lap/05-bang-quyet-toan-gia-tri-a-b.docx',
        archetype: 'payment-08a',
      },
    ],
  },

  {
    id: 'tu-van-dao-tao-chuyen-mon',
    slug: 'tu-van-dao-tao-chuyen-mon',
    name: 'Hợp đồng Tư vấn Chuyên môn & Đào tạo (Bộ 4 văn bản)',
    industry: 'tu-van',
    description:
      'Dành cho dịch vụ tư vấn quản trị, chuyển đổi số, tổ chức hội thảo và đào tạo doanh nghiệp / cơ quan.',
    isSystem: true,
    defaultRoleOfSelf: 'partyB',
    defaultTableLayout: '6-col',
    supportsTreasuryFields: false,
    demoDataUrl: '/templates/contracts/tu-van-dao-tao-chuyen-mon/demo-data.json',
    clausePresets: [
      {
        id: 'consulting-standard',
        name: 'Bộ chuẩn Tư vấn / Đào tạo',
        description: 'Gồm phạm vi chuyên đề, tiêu chuẩn giảng viên/chuyên gia, học liệu và bảo mật.',
        clauseIds: ['cl-tv-1', 'cl-tv-2', 'cl-tv-3'],
      },
    ],
    documents: [
      {
        id: 'doc-tv-01',
        order: 1,
        code: 'bbtt',
        shortLabel: '1. BB Thống nhất',
        title: 'Biên bản thống nhất chương trình tư vấn / đào tạo',
        fileNamePattern: '01-bien-ban-thong-nhat-tu-van-dao-tao-{{so_hop_dong_slug}}.docx',
        enabledByDefault: true,
        engineMode: 'docx-xml',
        templateUrl:
          '/templates/contracts/tu-van-dao-tao-chuyen-mon/01-bien-ban-thong-nhat-tu-van-dao-tao.docx',
        archetype: 'negotiation',
      },
      {
        id: 'doc-tv-02',
        order: 2,
        code: 'hop-dong',
        shortLabel: '2. HĐ Tư vấn/Đào tạo',
        title: 'Hợp đồng tư vấn chuyên môn và đào tạo',
        fileNamePattern: '02-hop-dong-tu-van-dao-tao-{{so_hop_dong_slug}}.docx',
        enabledByDefault: true,
        engineMode: 'docx-xml',
        templateUrl:
          '/templates/contracts/tu-van-dao-tao-chuyen-mon/02-hop-dong-tu-van-dao-tao.docx',
        archetype: 'contract',
      },
      {
        id: 'doc-tv-03',
        order: 3,
        code: 'bbnt',
        shortLabel: '3. BB Nghiệm thu',
        title: 'Biên bản nghiệm thu kết quả tư vấn / khóa đào tạo',
        fileNamePattern: '03-bien-ban-nghiem-thu-tu-van-dao-tao-{{so_hop_dong_slug}}.docx',
        enabledByDefault: true,
        engineMode: 'docx-xml',
        templateUrl:
          '/templates/contracts/tu-van-dao-tao-chuyen-mon/03-bien-ban-nghiem-thu-tu-van-dao-tao.docx',
        archetype: 'handover',
      },
      {
        id: 'doc-tv-04',
        order: 4,
        code: 'thanh-ly',
        shortLabel: '4. BB Thanh lý',
        title: 'Biên bản thanh lý hợp đồng tư vấn / đào tạo',
        fileNamePattern: '04-bien-ban-thanh-ly-tu-van-dao-tao-{{so_hop_dong_slug}}.docx',
        enabledByDefault: true,
        engineMode: 'docx-xml',
        templateUrl:
          '/templates/contracts/tu-van-dao-tao-chuyen-mon/04-bien-ban-thanh-ly-tu-van-dao-tao.docx',
        archetype: 'liquidation',
      },
    ],
  },

  {
    id: 'lao-dong-thue-khoan-chuyen-mon',
    slug: 'lao-dong-thue-khoan-chuyen-mon',
    name: 'Hợp đồng Lao động & Thuê khoán Chuyên môn (Bộ 3 văn bản)',
    industry: 'nhan-su',
    description:
      'Bộ hồ sơ ký kết với cộng tác viên, chuyên gia thuê khoán hoặc nhân sự dự án: Hợp đồng, Phụ lục KPI công việc và Biên bản nghiệm thu thanh lý.',
    isSystem: true,
    defaultRoleOfSelf: 'partyA',
    defaultTableLayout: '6-col',
    supportsTreasuryFields: false,
    demoDataUrl: '/templates/contracts/lao-dong-thue-khoan-chuyen-mon/demo-data.json',
    clausePresets: [
      {
        id: 'hr-standard',
        name: 'Bộ chuẩn Thuê khoán / CTV',
        description: 'Quy định rõ phạm vi công việc, thù lao, nghĩa vụ thuế TNCN và bảo mật.',
        clauseIds: ['cl-ns-1', 'cl-ns-2', 'cl-ns-3'],
      },
    ],
    documents: [
      {
        id: 'doc-ns-01',
        order: 1,
        code: 'hop-dong',
        shortLabel: '1. HĐ Khoán việc',
        title: 'Hợp đồng lao động / thuê khoán chuyên môn',
        fileNamePattern: '01-hop-dong-thue-khoan-chuyen-mon-{{so_hop_dong_slug}}.docx',
        enabledByDefault: true,
        engineMode: 'docx-xml',
        templateUrl:
          '/templates/contracts/lao-dong-thue-khoan-chuyen-mon/01-hop-dong-thue-khoan-chuyen-mon.docx',
        archetype: 'contract',
      },
      {
        id: 'doc-ns-02',
        order: 2,
        code: 'phu-luc',
        shortLabel: '2. Phụ lục KPI',
        title: 'Phụ lục mô tả công việc & chỉ tiêu bàn giao (KPI)',
        fileNamePattern: '02-phu-luc-mo-ta-cong-viec-kpi-{{so_hop_dong_slug}}.docx',
        enabledByDefault: true,
        engineMode: 'docx-xml',
        templateUrl:
          '/templates/contracts/lao-dong-thue-khoan-chuyen-mon/02-phu-luc-mo-ta-cong-viec-kpi.docx',
        archetype: 'appendix',
      },
      {
        id: 'doc-ns-03',
        order: 3,
        code: 'thanh-ly',
        shortLabel: '3. BB Thanh lý',
        title: 'Biên bản nghiệm thu bàn giao & thanh lý hợp đồng khoán',
        fileNamePattern: '03-bien-ban-thanh-ly-khoan-viec-{{so_hop_dong_slug}}.docx',
        enabledByDefault: true,
        engineMode: 'docx-xml',
        templateUrl:
          '/templates/contracts/lao-dong-thue-khoan-chuyen-mon/03-bien-ban-thanh-ly-khoan-viec.docx',
        archetype: 'liquidation',
      },
    ],
  },

  {
    id: 'thue-van-phong-mat-bang-tai-san',
    slug: 'thue-van-phong-mat-bang-tai-san',
    name: 'Hợp đồng Thuê Văn phòng, Mặt bằng & Thiết bị (Bộ 4 văn bản)',
    industry: 'thue-tai-san',
    description:
      'Bộ hồ sơ thuê văn phòng, kho bãi hoặc thiết bị dài hạn: Hợp đồng thuê, Biên bản bàn giao hiện trạng, Phụ lục gia hạn/điều chỉnh và Biên bản thanh lý hoàn trả cọc.',
    isSystem: true,
    defaultRoleOfSelf: 'partyA',
    defaultTableLayout: '6-col',
    supportsTreasuryFields: false,
    demoDataUrl: '/templates/contracts/thue-van-phong-mat-bang-tai-san/demo-data.json',
    clausePresets: [
      {
        id: 'lease-standard',
        name: 'Bộ chuẩn Thuê Mặt bằng / Thiết bị',
        description: 'Gồm hiện trạng bàn giao, tiền đặt cọc, kỳ thanh toán, bảo trì và hoàn trả tài sản.',
        clauseIds: ['cl-th-1', 'cl-th-2', 'cl-th-3'],
      },
    ],
    documents: [
      {
        id: 'doc-th-01',
        order: 1,
        code: 'hop-dong',
        shortLabel: '1. HĐ Thuê tài sản',
        title: 'Hợp đồng thuê văn phòng / mặt bằng / thiết bị',
        fileNamePattern: '01-hop-dong-thue-tai-san-{{so_hop_dong_slug}}.docx',
        enabledByDefault: true,
        engineMode: 'docx-xml',
        templateUrl:
          '/templates/contracts/thue-van-phong-mat-bang-tai-san/01-hop-dong-thue-tai-san.docx',
        archetype: 'contract',
      },
      {
        id: 'doc-th-02',
        order: 2,
        code: 'bbnt',
        shortLabel: '2. BB Bàn giao',
        title: 'Biên bản bàn giao hiện trạng tài sản & trang thiết bị',
        fileNamePattern: '02-bien-ban-ban-giao-hien-trang-{{so_hop_dong_slug}}.docx',
        enabledByDefault: true,
        engineMode: 'docx-xml',
        templateUrl:
          '/templates/contracts/thue-van-phong-mat-bang-tai-san/02-bien-ban-ban-giao-hien-trang.docx',
        archetype: 'handover',
      },
      {
        id: 'doc-th-03',
        order: 3,
        code: 'phu-luc',
        shortLabel: '3. Phụ lục HĐ',
        title: 'Phụ lục điều chỉnh / gia hạn hợp đồng thuê',
        fileNamePattern: '03-phu-luc-hop-dong-thue-{{so_hop_dong_slug}}.docx',
        enabledByDefault: false,
        engineMode: 'docx-xml',
        templateUrl:
          '/templates/contracts/thue-van-phong-mat-bang-tai-san/03-phu-luc-hop-dong-thue.docx',
        archetype: 'appendix',
      },
      {
        id: 'doc-th-04',
        order: 4,
        code: 'thanh-ly',
        shortLabel: '4. BB Thanh lý',
        title: 'Biên bản thanh lý hợp đồng thuê & hoàn trả tiền cọc',
        fileNamePattern: '04-bien-ban-thanh-ly-hop-dong-thue-{{so_hop_dong_slug}}.docx',
        enabledByDefault: true,
        engineMode: 'docx-xml',
        templateUrl:
          '/templates/contracts/thue-van-phong-mat-bang-tai-san/04-bien-ban-thanh-ly-hop-dong-thue.docx',
        archetype: 'liquidation',
      },
    ],
  },

  {
    id: 'mua-ban-hang-hoa-nguyen-tac-b2b',
    slug: 'mua-ban-hang-hoa-nguyen-tac-b2b',
    name: 'Hợp đồng Nguyên tắc & Mua bán Hàng hóa B2B (Bộ 4 văn bản)',
    industry: 'mua-sam',
    description:
      'Dành cho giao dịch mua bán thương mại định kỳ giữa doanh nghiệp: Hợp đồng nguyên tắc, Phụ lục bảng giá & PO, Biên bản giao nhận hàng hóa và Biên bản đối chiếu công nợ / thanh lý.',
    isSystem: true,
    defaultRoleOfSelf: 'partyB',
    defaultTableLayout: '6-col',
    supportsTreasuryFields: false,
    demoDataUrl: '/templates/contracts/mua-ban-hang-hoa-nguyen-tac-b2b/demo-data.json',
    clausePresets: [
      {
        id: 'b2b-framework',
        name: 'Bộ chuẩn Mua bán B2B (4 Điều)',
        description: 'Gồm quy trình PO, chiết khấu thương mại, đối chiếu công nợ định kỳ và đổi trả hàng lỗi.',
        clauseIds: ['cl-b2b-1', 'cl-b2b-2', 'cl-b2b-3', 'cl-b2b-4'],
      },
      {
        id: 'compact-7',
        name: 'Bộ đầy đủ 7 Điều (Mua bán trọn gói)',
        description: 'Dùng cho đơn hàng giao 1 lần với đầy đủ điều khoản bảo hành & phạt vi phạm.',
        clauseIds: ['cl-c7-1', 'cl-c7-2', 'cl-c7-3', 'cl-c7-4', 'cl-c7-5', 'cl-c7-6', 'cl-c7-7'],
      },
    ],
    documents: [
      {
        id: 'doc-b2b-01',
        order: 1,
        code: 'hop-dong',
        shortLabel: '1. HĐ Nguyên tắc',
        title: 'Hợp đồng nguyên tắc mua bán hàng hóa thương mại',
        fileNamePattern: '01-hop-dong-nguyen-tac-mua-ban-b2b-{{so_hop_dong_slug}}.docx',
        enabledByDefault: true,
        engineMode: 'docx-xml',
        templateUrl:
          '/templates/contracts/mua-ban-hang-hoa-nguyen-tac-b2b/01-hop-dong-nguyen-tac-mua-ban-b2b.docx',
        archetype: 'contract',
      },
      {
        id: 'doc-b2b-02',
        order: 2,
        code: 'phu-luc',
        shortLabel: '2. Phụ lục Giá & PO',
        title: 'Phụ lục danh mục hàng hóa, đơn giá khung & điều kiện giao nhận',
        fileNamePattern: '02-phu-luc-bang-gia-don-hang-b2b-{{so_hop_dong_slug}}.docx',
        enabledByDefault: true,
        engineMode: 'docx-xml',
        templateUrl:
          '/templates/contracts/mua-ban-hang-hoa-nguyen-tac-b2b/02-phu-luc-bang-gia-don-hang-b2b.docx',
        archetype: 'appendix',
      },
      {
        id: 'doc-b2b-03',
        order: 3,
        code: 'bbnt',
        shortLabel: '3. BB Giao nhận',
        title: 'Biên bản giao nhận và kiểm tra chất lượng hàng hóa',
        fileNamePattern: '03-bien-ban-giao-nhan-hang-hoa-{{so_hop_dong_slug}}.docx',
        enabledByDefault: true,
        engineMode: 'docx-xml',
        templateUrl:
          '/templates/contracts/mua-ban-hang-hoa-nguyen-tac-b2b/03-bien-ban-giao-nhan-hang-hoa.docx',
        archetype: 'handover',
      },
      {
        id: 'doc-b2b-04',
        order: 4,
        code: 'thanh-ly',
        shortLabel: '4. Đối chiếu & Thanh lý',
        title: 'Biên bản đối chiếu công nợ & thanh lý hợp đồng mua bán',
        fileNamePattern: '04-bien-ban-doi-chieu-cong-no-thanh-ly-{{so_hop_dong_slug}}.docx',
        enabledByDefault: true,
        engineMode: 'docx-xml',
        templateUrl:
          '/templates/contracts/mua-ban-hang-hoa-nguyen-tac-b2b/04-bien-ban-doi-chieu-cong-no-thanh-ly.docx',
        archetype: 'liquidation',
      },
    ],
  },

  {
    id: 'hop-tac-kinh-doanh-lien-danh-bcc',
    slug: 'hop-tac-kinh-doanh-lien-danh-bcc',
    name: 'Hợp đồng Hợp tác Kinh doanh (BCC) & Bảo mật NDA (Bộ 4 văn bản)',
    industry: 'dich-vu',
    description:
      'Bộ hồ sơ liên danh dự án, phân chia doanh thu và bảo mật thông tin: Thỏa thuận bảo mật NDA, Hợp đồng hợp tác kinh doanh BCC, Phụ lục tỷ lệ phân chia và Biên bản quyết toán hợp tác.',
    isSystem: true,
    defaultRoleOfSelf: 'partyA',
    defaultTableLayout: '6-col',
    supportsTreasuryFields: false,
    demoDataUrl: '/templates/contracts/hop-tac-kinh-doanh-lien-danh-bcc/demo-data.json',
    clausePresets: [
      {
        id: 'bcc-nda',
        name: 'Bộ chuẩn Hợp tác BCC & NDA (4 Điều)',
        description: 'Quy định phạm vi đóng góp, cơ chế chia sẻ doanh thu/chi phí và cam kết bảo mật NDA.',
        clauseIds: ['cl-bcc-1', 'cl-bcc-2', 'cl-bcc-3', 'cl-bcc-4'],
      },
    ],
    documents: [
      {
        id: 'doc-bcc-01',
        order: 1,
        code: 'bbtt',
        shortLabel: '1. Thỏa thuận NDA',
        title: 'Biên bản thỏa thuận nguyên tắc & bảo mật thông tin (NDA)',
        fileNamePattern: '01-thoa-thuan-bao-mat-thong-tin-nda-{{so_hop_dong_slug}}.docx',
        enabledByDefault: true,
        engineMode: 'docx-xml',
        templateUrl:
          '/templates/contracts/hop-tac-kinh-doanh-lien-danh-bcc/01-thoa-thuan-bao-mat-thong-tin-nda.docx',
        archetype: 'negotiation',
      },
      {
        id: 'doc-bcc-02',
        order: 2,
        code: 'hop-dong',
        shortLabel: '2. HĐ Hợp tác BCC',
        title: 'Hợp đồng hợp tác kinh doanh (BCC)',
        fileNamePattern: '02-hop-dong-hop-tac-kinh-doanh-bcc-{{so_hop_dong_slug}}.docx',
        enabledByDefault: true,
        engineMode: 'docx-xml',
        templateUrl:
          '/templates/contracts/hop-tac-kinh-doanh-lien-danh-bcc/02-hop-dong-hop-tac-kinh-doanh-bcc.docx',
        archetype: 'contract',
      },
      {
        id: 'doc-bcc-03',
        order: 3,
        code: 'phu-luc',
        shortLabel: '3. Phụ lục Phân chia',
        title: 'Phụ lục phân bổ nguồn lực & tỷ lệ phân chia doanh thu',
        fileNamePattern: '03-phu-luc-phan-chia-doanh-thu-bcc-{{so_hop_dong_slug}}.docx',
        enabledByDefault: true,
        engineMode: 'docx-xml',
        templateUrl:
          '/templates/contracts/hop-tac-kinh-doanh-lien-danh-bcc/03-phu-luc-phan-chia-doanh-thu-bcc.docx',
        archetype: 'appendix',
      },
      {
        id: 'doc-bcc-04',
        order: 4,
        code: 'thanh-ly',
        shortLabel: '4. BB Quyết toán',
        title: 'Biên bản quyết toán & thanh lý hợp đồng hợp tác kinh doanh',
        fileNamePattern: '04-bien-ban-quyet-toan-thanh-ly-bcc-{{so_hop_dong_slug}}.docx',
        enabledByDefault: true,
        engineMode: 'docx-xml',
        templateUrl:
          '/templates/contracts/hop-tac-kinh-doanh-lien-danh-bcc/04-bien-ban-quyet-toan-thanh-ly-bcc.docx',
        archetype: 'liquidation',
      },
    ],
  },

  {
    id: 'bao-tri-van-hanh-sla-dinh-ky',
    slug: 'bao-tri-van-hanh-sla-dinh-ky',
    name: 'Hợp đồng Bảo trì Hệ thống / Thiết bị Định kỳ & SLA (Bộ 4 văn bản)',
    industry: 'dich-vu',
    description:
      'Dành cho hợp đồng bảo trì IT, máy chủ, điều hòa, thang máy hoặc thiết bị văn phòng định kỳ: Hợp đồng bảo trì, Phụ lục SLA, Biên bản nghiệm thu kỳ bảo trì và Thanh lý.',
    isSystem: true,
    defaultRoleOfSelf: 'partyB',
    defaultTableLayout: '7-col',
    supportsTreasuryFields: false,
    demoDataUrl: '/templates/contracts/bao-tri-van-hanh-sla-dinh-ky/demo-data.json',
    clausePresets: [
      {
        id: 'maintenance-sla',
        name: 'Bộ chuẩn Bảo trì & Cam kết SLA (4 Điều)',
        description: 'Gồm phạm vi bảo trì, thời gian phản hồi SLA, vật tư thay thế và bảo mật hệ thống.',
        clauseIds: ['cl-sla-1', 'cl-sla-2', 'cl-sla-3', 'cl-sla-4'],
      },
    ],
    documents: [
      {
        id: 'doc-sla-01',
        order: 1,
        code: 'hop-dong',
        shortLabel: '1. HĐ Bảo trì',
        title: 'Hợp đồng dịch vụ bảo trì, vận hành hệ thống định kỳ',
        fileNamePattern: '01-hop-dong-bao-tri-van-hanh-dinh-ky-{{so_hop_dong_slug}}.docx',
        enabledByDefault: true,
        engineMode: 'docx-xml',
        templateUrl:
          '/templates/contracts/bao-tri-van-hanh-sla-dinh-ky/01-hop-dong-bao-tri-van-hanh-dinh-ky.docx',
        archetype: 'contract',
      },
      {
        id: 'doc-sla-02',
        order: 2,
        code: 'phu-luc',
        shortLabel: '2. Phụ lục SLA',
        title: 'Phụ lục cam kết chất lượng dịch vụ (SLA) & lịch bảo trì',
        fileNamePattern: '02-phu-luc-cam-ket-chat-luong-sla-{{so_hop_dong_slug}}.docx',
        enabledByDefault: true,
        engineMode: 'docx-xml',
        templateUrl:
          '/templates/contracts/bao-tri-van-hanh-sla-dinh-ky/02-phu-luc-cam-ket-chat-luong-sla.docx',
        archetype: 'appendix',
      },
      {
        id: 'doc-sla-03',
        order: 3,
        code: 'bbnt',
        shortLabel: '3. BB Nghiệm thu kỳ',
        title: 'Biên bản kiểm tra & nghiệm thu bảo trì định kỳ',
        fileNamePattern: '03-bien-ban-nghiem-thu-bao-tri-dinh-ky-{{so_hop_dong_slug}}.docx',
        enabledByDefault: true,
        engineMode: 'docx-xml',
        templateUrl:
          '/templates/contracts/bao-tri-van-hanh-sla-dinh-ky/03-bien-ban-nghiem-thu-bao-tri-dinh-ky.docx',
        archetype: 'handover',
      },
      {
        id: 'doc-sla-04',
        order: 4,
        code: 'thanh-ly',
        shortLabel: '4. BB Thanh lý',
        title: 'Biên bản thanh lý hợp đồng bảo trì định kỳ',
        fileNamePattern: '04-bien-ban-thanh-ly-bao-tri-{{so_hop_dong_slug}}.docx',
        enabledByDefault: true,
        engineMode: 'docx-xml',
        templateUrl:
          '/templates/contracts/bao-tri-van-hanh-sla-dinh-ky/04-bien-ban-thanh-ly-bao-tri.docx',
        archetype: 'liquidation',
      },
    ],
  },
];

export function getClausesForPreset(
  pack: ContractPack,
  presetId: string,
  allClauses: ClauseBlock[] = SYSTEM_CLAUSE_BLOCKS
): ClauseBlock[] {
  const preset = pack.clausePresets.find((p) => p.id === presetId) || pack.clausePresets[0];
  if (!preset) {
    return allClauses
      .filter((c) => c.industry === pack.industry || c.industry === 'all')
      .map((c, idx) => ({ ...c, order: idx + 1 }));
  }
  const byId = new Map(allClauses.map((c) => [c.id, c]));
  const result: ClauseBlock[] = [];
  preset.clauseIds.forEach((cid, idx) => {
    const found = byId.get(cid);
    if (found) {
      result.push({ ...found, order: idx + 1, enabled: true });
    }
  });
  return result;
}

export interface ContractCaseFormatPrefs {
  dateFormat?: ContractDateFormat;
  numberFormat?: ContractNumberFormat;
  currencyCode?: ContractCurrencyCode;
  currencyUnitLabel?: string;
  currencyShortSymbol?: string;
  currencyWordUnit?: string;
}

export function createDemoContractCaseForPack(
  pack: ContractPack,
  selfParty?: PartyProfile,
  clientParty?: PartyProfile,
  formatPrefs?: ContractCaseFormatPrefs
): ContractCase {
  const nowIso = new Date().toISOString();
  const defaultSelf = selfParty || DEMO_PARTY_PROFILES[0];
  const defaultClient =
    clientParty ||
    (pack.supportsTreasuryFields ? DEMO_PARTY_PROFILES[1] : DEMO_PARTY_PROFILES[2]);

  const partyA = pack.defaultRoleOfSelf === 'partyA' ? { ...defaultSelf } : { ...defaultClient };
  const partyB = pack.defaultRoleOfSelf === 'partyB' ? { ...defaultSelf } : { ...defaultClient };

  const packCitations = SYSTEM_LEGAL_CITATIONS.filter(
    (c) => c.industry === pack.industry || c.industry === 'all'
  ).map((c) => ({ ...c }));

  const firstPresetId = pack.clausePresets[0]?.id || 'compact-7';
  const clauses = getClausesForPreset(pack, firstPresetId);

  let packageName = 'Mua sắm trang thiết bị văn phòng và bàn ghế học tập phục vụ công tác năm 2026 (Dữ liệu Demo)';
  let contractNumber = '01/2026/HĐKT-DEMO';
  let items = [
    {
      id: 'item-1',
      stt: 1,
      name: 'Bàn làm việc gỗ công nghiệp phủ Melamine (Demo)',
      spec: 'Kích thước W1200 x D600 x H750 mm, khung thép sơn tĩnh điện chống gỉ',
      unit: 'Chiếc',
      quantity: 10,
      unitPrice: 2500000,
    },
    {
      id: 'item-2',
      stt: 2,
      name: 'Ghế xoay văn phòng lưng lưới (Demo)',
      spec: 'Chân thép mạ, tựa lưng lưới thoáng khí, điều chỉnh độ cao bằng piston',
      unit: 'Chiếc',
      quantity: 20,
      unitPrice: 1250000,
    },
  ];
  let priceNote =
    'Giá hợp đồng là giá trọn gói, đã bao gồm thuế GTGT, chi phí vận chuyển, bốc xếp và lắp đặt hoàn thiện tận nơi.';

  if (pack.id === 'mua-ban-hang-hoa-nguyen-tac-b2b') {
    packageName = 'Cung ứng thiết bị văn phòng phẩm & vật tư tiêu hao định kỳ năm 2026 (Dữ liệu Demo)';
    contractNumber = '07/2026/HĐNT-DEMO';
    items = [
      {
        id: 'item-b2b-1',
        stt: 1,
        name: 'Giấy in A4 định lượng 80gsm tiêu chuẩn văn phòng (Demo)',
        spec: '500 tờ/ram, độ trắng ISO 92%, đóng thùng 5 ram',
        unit: 'Thùng',
        quantity: 60,
        unitPrice: 420000,
      },
      {
        id: 'item-b2b-2',
        stt: 2,
        name: 'Hộp mực in laser đen trắng chính hãng (Demo)',
        spec: 'Năng suất in 2.600 trang độ phủ 5%, bảo hành 1 đổi 1',
        unit: 'Hộp',
        quantity: 24,
        unitPrice: 650000,
      },
    ];
    priceNote = 'Đơn giá khung đã bao gồm thuế GTGT 8% và chi phí giao hàng tận kho Bên A trong nội thành.';
  } else if (pack.id === 'hop-tac-kinh-doanh-lien-danh-bcc') {
    packageName = 'Hợp tác phân phối & triển khai giải pháp Số hóa Tài liệu Doanh nghiệp (Dữ liệu Demo)';
    contractNumber = '08/2026/HĐBCC-DEMO';
    items = [
      {
        id: 'item-bcc-1',
        stt: 1,
        name: 'Đóng góp hạ tầng công nghệ, phần mềm và đội ngũ triển khai kỹ thuật (Demo)',
        spec: 'Tỷ lệ phân chia doanh thu dự kiến 60% / 40% theo Phụ lục quyết toán',
        unit: 'Gói',
        quantity: 1,
        unitPrice: 120000000,
      },
    ];
    priceNote = 'Ngân sách hợp tác được quản lý minh bạch, quyết toán định kỳ hàng quý dựa trên hóa đơn thực tế.';
  } else if (pack.id === 'bao-tri-van-hanh-sla-dinh-ky') {
    packageName = 'Dịch vụ Bảo trì Hệ thống Mạng, Máy chủ & Thiết bị Văn phòng 12 tháng (Dữ liệu Demo)';
    contractNumber = '09/2026/HĐBT-DEMO';
    items = [
      {
        id: 'item-sla-1',
        stt: 1,
        name: 'Bảo trì hệ thống máy chủ, tường lửa và hạ tầng mạng LAN/Wi-Fi (Demo)',
        spec: 'Kiểm tra định kỳ hàng tháng, sao lưu cấu hình, hỗ trợ sự cố SLA 30 phút',
        unit: 'Tháng',
        quantity: 12,
        unitPrice: 4500000,
      },
      {
        id: 'item-sla-2',
        stt: 2,
        name: 'Bảo trì định kỳ 30 máy trạm làm việc & 05 máy in mạng (Demo)',
        spec: 'Vệ sinh phần cứng 2 lần/năm, cập nhật bảo mật định kỳ',
        unit: 'Tháng',
        quantity: 12,
        unitPrice: 2000000,
      },
    ];
    priceNote = 'Phí bảo trì trọn gói đã bao gồm nhân công kỹ thuật định kỳ và thuế GTGT, chưa bao gồm linh kiện thay thế (nếu có).';
  } else if (pack.industry === 'dich-vu') {
    packageName = 'Thiết kế & phát triển Cổng thông tin điện tử và Hệ thống Quản trị Nội dung (Dữ liệu Demo)';
    contractNumber = '02/2026/HĐDV-DEMO';
    items = [
      {
        id: 'item-dv-1',
        stt: 1,
        name: 'Thiết kế giao diện UI/UX và phát triển Cổng thông tin (Demo)',
        spec: 'Chuẩn Responsive, quản trị CMS phân quyền, tối ưu tốc độ tải và bảo mật SSL',
        unit: 'Gói',
        quantity: 1,
        unitPrice: 45000000,
      },
      {
        id: 'item-dv-2',
        stt: 2,
        name: 'Đào tạo vận hành và bảo trì kỹ thuật 12 tháng (Demo)',
        spec: 'Hướng dẫn sử dụng trực tiếp, tài liệu PDF, hỗ trợ xử lý sự cố 24/7 theo SLA',
        unit: 'Gói',
        quantity: 1,
        unitPrice: 10000000,
      },
    ];
    priceNote = 'Giá hợp đồng đã bao gồm chi phí thiết kế, lập trình, kiểm thử, triển khai và bảo hành kỹ thuật 12 tháng.';
  } else if (pack.industry === 'xay-lap') {
    packageName = 'Cải tạo, sơn sửa phòng làm việc và hệ thống chiếu sáng Trụ sở Demo (Dữ liệu Demo)';
    contractNumber = '03/2026/HĐTC-DEMO';
    items = [
      {
        id: 'item-xl-1',
        stt: 1,
        name: 'Sơn bả hoàn thiện tường nội thất 01 lớp lót + 02 lớp phủ (Demo)',
        spec: 'Bả matit 2 lớp, sơn lót kháng kiềm, sơn phủ cao cấp dễ lau chùi',
        unit: 'm²',
        quantity: 240,
        unitPrice: 125000,
      },
      {
        id: 'item-xl-2',
        stt: 2,
        name: 'Thay thế hệ thống đèn LED Panel 600x600 âm trần (Demo)',
        spec: 'Công suất 40W, ánh sáng trắng 6500K, tuổi thọ 30.000 giờ, kèm nhân công lắp đặt',
        unit: 'Bộ',
        quantity: 30,
        unitPrice: 450000,
      },
    ];
    priceNote = 'Giá hợp đồng là giá trọn gói theo khối lượng nghiệm thu thực tế, đã bao gồm vật tư, nhân công và thuế GTGT.';
  } else if (pack.industry === 'tu-van') {
    packageName = 'Chương trình Đào tạo Kỹ năng Chuyển đổi số & Ứng dụng AI Văn phòng (Dữ liệu Demo)';
    contractNumber = '04/2026/HĐTV-DEMO';
    items = [
      {
        id: 'item-tv-1',
        stt: 1,
        name: 'Xây dựng khung chương trình, giáo trình thực hành và tổ chức đào tạo 04 buổi (Demo)',
        spec: 'Quy mô 40 học viên, giảng viên chuyên gia, bài tập tình huống thực tế và chứng nhận',
        unit: 'Khóa',
        quantity: 1,
        unitPrice: 28000000,
      },
    ];
    priceNote = 'Phí dịch vụ đã bao gồm thù lao chuyên gia, biên soạn học liệu, in ấn tài liệu và chứng nhận hoàn thành.';
  } else if (pack.industry === 'nhan-su') {
    packageName = 'Thuê khoán Chuyên gia Thiết kế Đồ họa & Biên tập Nội dung Dự án Quý IV (Dữ liệu Demo)';
    contractNumber = '05/2026/HĐKV-DEMO';
    items = [
      {
        id: 'item-ns-1',
        stt: 1,
        name: 'Thiết kế bộ ấn phẩm truyền thông & mẫu biểu chuẩn thương hiệu (Demo)',
        spec: 'Gồm 20 ấn phẩm số + 05 ấn phẩm in ấn, bàn giao file nguồn AI/Figma',
        unit: 'Gói',
        quantity: 1,
        unitPrice: 15000000,
      },
    ];
    priceNote = 'Thù lao khoán gọn chưa bao gồm thuế TNCN (khấu trừ 10% tại nguồn theo quy định pháp luật nếu đủ ngưỡng).';
  } else if (pack.industry === 'thue-tai-san') {
    packageName = 'Thuê sàn văn phòng làm việc diện tích 100 m² thời hạn 12 tháng (Dữ liệu Demo)';
    contractNumber = '06/2026/HĐTMB-DEMO';
    items = [
      {
        id: 'item-th-1',
        stt: 1,
        name: 'Thuê sàn văn phòng tiêu chuẩn diện tích 100 m² (Demo)',
        spec: 'Tầng 5, đã lắp đặt điều hòa trung tâm, đèn chiếu sáng, PCCC tiêu chuẩn',
        unit: 'Tháng',
        quantity: 12,
        unitPrice: 25000000,
      },
    ];
    priceNote = 'Giá thuê đã bao gồm phí quản lý tòa nhà và thuế GTGT, chưa bao gồm chi phí điện nước theo đồng hồ thực tế.';
  }

  return {
    id: `case-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    packId: pack.id,
    title: packageName,
    status: 'draft',
    partyA,
    partyB,
    dates: {
      negotiationDate: '2026-11-18',
      negotiationEndTime: '10 giờ 30 phút',
      signDate: '2026-11-20',
      signTime: '08 giờ 30 phút',
      durationDays: pack.industry === 'thue-tai-san' ? 365 : 15,
      startDate: '2026-11-20',
      endDate: pack.industry === 'thue-tai-san' ? '2027-11-20' : '2026-12-05',
      handoverDate: '2026-12-02',
      liquidationDate: '2026-12-02',
      payment08aDate: '2026-12-02',
    },
    meta: {
      contractNumber,
      packageName,
      location: partyA.address || 'Địa điểm theo thỏa thuận hai bên',
      contractTypeLabel: 'Trọn gói',
      paymentMethod: 'Chuyển khoản',
      paymentTermDays: 30,
      priceNote,
      advanceNote: pack.industry === 'thue-tai-san' ? 'Đặt cọc 02 tháng tiền thuê.' : 'Không.',
      paidAmount: 0,
      copiesBbtt: '04',
      copiesBbttA: '02',
      copiesBbttB: '02',
      copiesContract: '04',
      copiesContractA: '03',
      copiesContractB: '01',
      copiesHandover: '04',
      copiesHandoverA: '02',
      copiesHandoverB: '02',
      copiesLiquidation: '04',
      copiesLiquidationEach: '02',
      form08aCode: 'DEMO-08A',
      form08aNumber: '01/2026',
      prevAccumulated: 0,
      prevAdvancePaid: 0,
      prevDirectPaid: 0,
      advanceBalance: 0,
      requestAdvance: 0,
      dateFormat: formatPrefs?.dateFormat || 'dd/mm/yyyy',
      numberFormat: formatPrefs?.numberFormat || 'auto',
      currencyCode: formatPrefs?.currencyCode || 'VND',
      currencyUnitLabel: formatPrefs?.currencyUnitLabel || 'đồng',
      currencyShortSymbol: formatPrefs?.currencyShortSymbol || 'đ',
      currencyWordUnit: formatPrefs?.currencyWordUnit || 'đồng',
    },
    citations: packCitations,
    items,
    tableLayoutMode: pack.defaultTableLayout,
    selectedClausePresetId: firstPresetId,
    customClauses: clauses,
    useCustomClausesInWord: false,
    enabledDocCodes: pack.documents.filter((d) => d.enabledByDefault).map((d) => d.code),
    docOverrides: {},
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}
