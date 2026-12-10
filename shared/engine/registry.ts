export type FormatId =
  | 'docx'
  | 'pdf'
  | 'md'
  | 'html'
  | 'xlsx'
  | 'csv'
  | 'json'
  | 'xml'
  | 'txt'
  | 'png'
  | 'jpeg'
  | 'webp'
  | 'avif'
  | 'ico'
  | 'icns'
  | 'svg';

export type RuntimeMode = 'browser' | 'server';

export interface OperationDef {
  id: string;
  group: 'document' | 'pdf' | 'image' | 'utilities' | 'ai';
  label: string;
  labelEn: string;
  description: string;
  descriptionEn: string;
  inputs: FormatId[];
  outputs: FormatId[];
  runtime: RuntimeMode;
  runtimeLabel: string;
  runtimeLabelEn: string;
  needs?: Array<'ai' | 'ai-vision'>;
  viewTarget: 'convert' | 'editor' | 'templates' | 'compare' | 'excel' | 'pdf' | 'image' | 'utilities' | 'ai';
}

export const FORMAT_META: Record<
  FormatId,
  { label: string; ext: string; mime: string; group: 'doc' | 'sheet' | 'data' | 'image' }
> = {
  docx: {
    label: 'Word (.docx)',
    ext: 'docx',
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    group: 'doc',
  },
  pdf: { label: 'PDF (.pdf)', ext: 'pdf', mime: 'application/pdf', group: 'doc' },
  md: { label: 'Markdown (.md)', ext: 'md', mime: 'text/markdown', group: 'doc' },
  html: { label: 'HTML (.html)', ext: 'html', mime: 'text/html', group: 'doc' },
  xlsx: {
    label: 'Excel (.xlsx)',
    ext: 'xlsx',
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    group: 'sheet',
  },
  csv: { label: 'CSV (.csv)', ext: 'csv', mime: 'text/csv', group: 'sheet' },
  json: { label: 'JSON (.json)', ext: 'json', mime: 'application/json', group: 'data' },
  xml: { label: 'XML (.xml)', ext: 'xml', mime: 'application/xml', group: 'data' },
  txt: { label: 'Văn bản (.txt)', ext: 'txt', mime: 'text/plain', group: 'doc' },
  png: { label: 'PNG', ext: 'png', mime: 'image/png', group: 'image' },
  jpeg: { label: 'JPEG', ext: 'jpg', mime: 'image/jpeg', group: 'image' },
  webp: { label: 'WebP', ext: 'webp', mime: 'image/webp', group: 'image' },
  avif: { label: 'AVIF', ext: 'avif', mime: 'image/avif', group: 'image' },
  ico: { label: 'ICO (Windows)', ext: 'ico', mime: 'image/x-icon', group: 'image' },
  icns: { label: 'ICNS (macOS)', ext: 'icns', mime: 'image/icns', group: 'image' },
  svg: { label: 'SVG Vector', ext: 'svg', mime: 'image/svg+xml', group: 'image' },
};

// Every operation listed here has a real working executor!
export const OPERATIONS: OperationDef[] = [
  {
    id: 'doc.convert',
    group: 'document',
    label: 'Chuyển đổi văn bản giữ cấu trúc',
    labelEn: 'Structure-Preserving Document Conversion',
    description:
      'Chuyển qua lại PDF, DOCX, Markdown, HTML, Excel, CSV, JSON, XML, TXT qua DocModel, giữ nguyên format gốc hoặc kết hợp AI.',
    descriptionEn:
      'Batch convert between PDF, DOCX, Markdown, HTML, Excel, CSV, JSON, XML, and TXT via DocModel with format preservation or Hybrid AI.',
    inputs: ['pdf', 'docx', 'md', 'html', 'xlsx', 'csv', 'json', 'xml', 'txt'],
    outputs: ['docx', 'pdf', 'md', 'html', 'xlsx', 'csv', 'json', 'xml', 'txt'],
    runtime: 'browser',
    runtimeLabel: 'Xử lý trên máy bạn',
    runtimeLabelEn: 'Runs locally on your device',
    viewTarget: 'convert',
  },
  {
    id: 'doc.templates',
    group: 'document',
    label: 'Quản lý mẫu Template Word & Excel',
    labelEn: 'Word & Excel Template Manager',
    description:
      'Tải lên hoặc tạo mẫu .docx/.xlsx có biến {{ten_bien}}, xem trước trực tiếp, điền form đơn lẻ hoặc trộn hàng loạt ra ZIP.',
    descriptionEn:
      'Manage reusable .docx/.xlsx templates with {{variable}} placeholders, live preview, single fill, and batch ZIP mail-merge.',
    inputs: ['docx', 'xlsx', 'csv'],
    outputs: ['docx', 'xlsx'],
    runtime: 'browser',
    runtimeLabel: 'Xử lý trên máy bạn',
    runtimeLabelEn: 'Runs locally on your device',
    viewTarget: 'templates',
  },
  {
    id: 'doc.compare',
    group: 'document',
    label: 'So sánh & Đối chiếu văn bản (Diff)',
    labelEn: 'Document Diff & Version Comparison',
    description:
      'Đối chiếu 2 tệp Word (.docx), Excel (.xlsx), PowerPoint (.pptx), PDF, ODT/ODS, RTF, CSV, JSON hoặc 2 phiên bản đã lưu với tô màu từng từ thêm/xóa/sửa và xuất biên bản.',
    descriptionEn:
      'Compare Word, Excel, PowerPoint, PDF, OpenDocument, RTF, CSV, JSON, text files, or saved versions side by side with inline word-level diffing and HTML/DOCX report export.',
    inputs: ['docx', 'xlsx', 'pdf', 'md', 'html', 'csv', 'json', 'xml', 'txt'],
    outputs: ['docx', 'html'],
    runtime: 'browser',
    runtimeLabel: 'Xử lý trên máy bạn',
    runtimeLabelEn: 'Runs locally on your device',
    viewTarget: 'compare',
  },
  {
    id: 'sheet.merge-clean',
    group: 'document',
    label: 'Gộp file Excel & Chuẩn hóa dữ liệu VN',
    labelEn: 'Excel Merger & Vietnamese Data Cleaner',
    description:
      'Gộp nhiều file Excel (.xlsx) / CSV thành 1 bảng tổng hợp hoặc nhiều sheet, lọc trùng lặp, chuẩn hóa SĐT VN (+84 → 0), ngày DD/MM/YYYY và tiền tệ.',
    descriptionEn:
      'Merge multiple Excel/CSV files into one master table or multi-sheet workbook, deduplicate rows, and normalize VN phone numbers, dates, and currency.',
    inputs: ['xlsx', 'csv'],
    outputs: ['xlsx', 'csv', 'json'],
    runtime: 'browser',
    runtimeLabel: 'Xử lý trên máy bạn',
    runtimeLabelEn: 'Runs locally on your device',
    viewTarget: 'excel',
  },
  {
    id: 'doc.vn-format',
    group: 'document',
    label: 'Kiểm tra & Chuẩn hóa thể thức VN',
    labelEn: 'VN Official Formatting & Compliance',
    description:
      'Soạn thảo, kiểm tra lỗi thể thức NĐ 30/2020, tự sửa lề/font/số trang và xuất DOCX/PDF chuẩn dấu.',
    descriptionEn:
      'Draft documents, validate Decree 30/2020 rules, auto-fix margins/fonts/numbering, and export compliant DOCX/PDF.',
    inputs: ['docx', 'md', 'html', 'txt'],
    outputs: ['docx', 'pdf', 'html', 'md'],
    runtime: 'browser',
    runtimeLabel: 'Xử lý trên máy bạn',
    runtimeLabelEn: 'Runs locally on your device',
    viewTarget: 'editor',
  },
  {
    id: 'doc.remove-watermark',
    group: 'document',
    label: 'Gỡ watermark DOCX',
    labelEn: 'Remove DOCX Watermarks',
    description:
      'Loại bỏ watermark VML/DrawingML trong header tệp Word và tạo bản sao sạch không ghi đè tệp gốc.',
    descriptionEn:
      'Strip VML/DrawingML watermarks inside Word headers and output clean copies without altering originals.',
    inputs: ['docx'],
    outputs: ['docx'],
    runtime: 'browser',
    runtimeLabel: 'Xử lý trên máy bạn',
    runtimeLabelEn: 'Runs locally on your device',
    viewTarget: 'pdf',
  },
  {
    id: 'pdf.merge',
    group: 'pdf',
    label: 'Ghép nhiều tệp PDF',
    labelEn: 'Merge Multiple PDFs',
    description:
      'Hợp nhất nhiều tệp PDF theo thứ tự tùy chỉnh ngay trong trình duyệt, không tải lên máy chủ.',
    descriptionEn:
      'Combine multiple PDF files in custom order directly in your browser without uploading to any server.',
    inputs: ['pdf'],
    outputs: ['pdf'],
    runtime: 'browser',
    runtimeLabel: 'Xử lý trên máy bạn',
    runtimeLabelEn: 'Runs locally on your device',
    viewTarget: 'pdf',
  },
  {
    id: 'pdf.split',
    group: 'pdf',
    label: 'Tách trang PDF',
    labelEn: 'Split PDF Pages',
    description: 'Trích xuất khoảng trang cụ thể (ví dụ 1-3, 5) thành tệp PDF mới.',
    descriptionEn: 'Extract custom page ranges (e.g. 1-3, 5) into new PDF files in batch.',
    inputs: ['pdf'],
    outputs: ['pdf'],
    runtime: 'browser',
    runtimeLabel: 'Xử lý trên máy bạn',
    runtimeLabelEn: 'Runs locally on your device',
    viewTarget: 'pdf',
  },
  {
    id: 'pdf.rotate',
    group: 'pdf',
    label: 'Xoay & Đóng dấu PDF',
    labelEn: 'Rotate & Stamp PDF',
    description: 'Xoay trang 90°/180°/270° và thêm dấu chữ bản sao/số trang bằng pdf-lib.',
    descriptionEn: 'Rotate pages 90°/180°/270° and add diagonal stamps or page numbers using pdf-lib.',
    inputs: ['pdf'],
    outputs: ['pdf'],
    runtime: 'browser',
    runtimeLabel: 'Xử lý trên máy bạn',
    runtimeLabelEn: 'Runs locally on your device',
    viewTarget: 'pdf',
  },
  {
    id: 'pdf.sign-stamp-qr',
    group: 'pdf',
    label: 'Ký tên viết tay, Đóng dấu đỏ & Mã QR lên PDF',
    labelEn: 'Handwritten Signature, Office Stamp & QR on PDF',
    description:
      'Vẽ chữ ký tay hoặc tải ảnh tự tách nền trắng, tạo dấu mộc đỏ hành chính chuẩn dấu tiếng Việt, chèn mã QR định vị trực quan trên trang PDF.',
    descriptionEn:
      'Draw or upload transparent handwritten signatures, build Vietnamese office stamps, generate QR codes, and place them interactively on PDF pages.',
    inputs: ['pdf', 'png', 'jpeg'],
    outputs: ['pdf'],
    runtime: 'browser',
    runtimeLabel: 'Xử lý trên máy bạn',
    runtimeLabelEn: 'Runs locally on your device',
    viewTarget: 'pdf',
  },
  {
    id: 'pdf.images-to-pdf',
    group: 'pdf',
    label: 'Chuyển ảnh thành PDF',
    labelEn: 'Images to PDF',
    description: 'Gom hàng loạt ảnh PNG/JPEG/WebP thành tài liệu PDF khổ A4.',
    descriptionEn: 'Pack multiple PNG/JPEG/WebP images into an A4 portrait or landscape PDF document.',
    inputs: ['png', 'jpeg', 'webp'],
    outputs: ['pdf'],
    runtime: 'browser',
    runtimeLabel: 'Xử lý trên máy bạn',
    runtimeLabelEn: 'Runs locally on your device',
    viewTarget: 'pdf',
  },
  {
    id: 'pdf.pdf-to-images',
    group: 'pdf',
    label: 'Tách PDF thành ảnh',
    labelEn: 'PDF to Images',
    description:
      'Chuyển từng trang PDF thành ảnh PNG/JPEG/WebP sắc nét, hỗ trợ xử lý hàng loạt và tải gói ZIP cục bộ.',
    descriptionEn:
      'Render each PDF page into crisp PNG/JPEG/WebP images locally with page range filtering, live preview, and ZIP export.',
    inputs: ['pdf'],
    outputs: ['png', 'jpeg', 'webp'],
    runtime: 'browser',
    runtimeLabel: 'Xử lý trên máy bạn',
    runtimeLabelEn: 'Runs locally on your device',
    viewTarget: 'pdf',
  },
  {
    id: 'pdf.clean-watermark',
    group: 'pdf',
    label: 'Dọn chú thích & Watermark PDF',
    labelEn: 'Clean PDF Watermarks & Stamps',
    description: 'Phát hiện và gỡ chú thích Watermark/Stamp trong PDF, xuất bản sao mới.',
    descriptionEn: 'Detect and strip Watermark/Stamp annotations in PDF files and export clean copies.',
    inputs: ['pdf'],
    outputs: ['pdf'],
    runtime: 'browser',
    runtimeLabel: 'Xử lý trên máy bạn',
    runtimeLabelEn: 'Runs locally on your device',
    viewTarget: 'pdf',
  },
  {
    id: 'image.convert',
    group: 'image',
    label: 'Đổi định dạng ảnh & Tạo Icon',
    labelEn: 'Batch Image Convert & Icon Generator',
    description:
      'Chuyển đổi PNG, JPEG, WebP, AVIF, tạo bộ ICO đa kích thước, ICNS cho macOS và xử lý SVG hàng loạt.',
    descriptionEn:
      'Batch convert PNG, JPEG, WebP, AVIF, generate multi-size ICO/ICNS icons, and sanitize SVGs locally.',
    inputs: ['png', 'jpeg', 'webp', 'svg'],
    outputs: ['png', 'jpeg', 'webp', 'ico', 'icns'],
    runtime: 'browser',
    runtimeLabel: 'Xử lý trên máy bạn',
    runtimeLabelEn: 'Runs locally on your device',
    viewTarget: 'image',
  },
  {
    id: 'image.remove-bg',
    group: 'image',
    label: 'Tách nền ảnh cục bộ',
    labelEn: 'Local Background Removal',
    description: 'Tách nền theo màu sắc (chroma-key), làm mịn biên và cọ tinh chỉnh ngay trên thiết bị.',
    descriptionEn: 'Chroma-key background removal with edge feathering and interactive color picking on device.',
    inputs: ['png', 'jpeg', 'webp'],
    outputs: ['png'],
    runtime: 'browser',
    runtimeLabel: 'Xử lý trên máy bạn',
    runtimeLabelEn: 'Runs locally on your device',
    viewTarget: 'image',
  },
  {
    id: 'image.inpaint',
    group: 'image',
    label: 'Xóa watermark ảnh (Inpaint)',
    labelEn: 'Clean Image Watermark (Inpaint)',
    description:
      'Tô vùng cần xóa và phục hồi điểm ảnh bằng thuật toán nội suy trực tiếp trên Canvas.',
    descriptionEn: 'Paint over watermark regions and restore pixels using local Canvas inpainting.',
    inputs: ['png', 'jpeg', 'webp'],
    outputs: ['png'],
    runtime: 'browser',
    runtimeLabel: 'Xử lý trên máy bạn',
    runtimeLabelEn: 'Runs locally on your device',
    viewTarget: 'image',
  },
  {
    id: 'util.text',
    group: 'utilities',
    label: 'Biến đổi văn bản & Tiếng Việt',
    labelEn: 'Text Transform & Vietnamese SEO',
    description:
      'Đổi kiểu chữ (camelCase, snake_case, Title...), xóa dấu tiếng Việt, tạo slug, sắp xếp/lọc dòng trùng với Undo/Redo.',
    descriptionEn:
      'Convert casing (camelCase, snake_case, Title...), strip Vietnamese accents, slugify, clean/sort/dedupe lines with Undo/Redo.',
    inputs: ['txt'],
    outputs: ['txt'],
    runtime: 'browser',
    runtimeLabel: 'Xử lý trên máy bạn (@tuanmjnh/tm-core)',
    runtimeLabelEn: 'Runs locally (@tuanmjnh/tm-core)',
    viewTarget: 'utilities',
  },
  {
    id: 'util.encode',
    group: 'utilities',
    label: 'Mã hóa, Hash, JWT & Sinh khóa Hex',
    labelEn: 'Encode, Hash, JWT & Hex Key Studio',
    description:
      'Base64, URL, HTML, Hex, Binary, ROT13, băm MD5/SHA-256/512, tạo & giải mã JWT và sinh khóa bảo mật Hex.',
    descriptionEn:
      'Base64, URL, HTML, Hex, Binary, ROT13, MD5/SHA hashing, JWT encode/decode, and cryptographic Hex key generation.',
    inputs: ['txt', 'json'],
    outputs: ['txt', 'json'],
    runtime: 'browser',
    runtimeLabel: 'Xử lý trên máy bạn (@tuanmjnh/tm-core)',
    runtimeLabelEn: 'Runs locally (@tuanmjnh/tm-core)',
    viewTarget: 'utilities',
  },
  {
    id: 'util.random',
    group: 'utilities',
    label: 'Trình tạo ngẫu nhiên bảo mật',
    labelEn: 'Secure Random Generator',
    description:
      'Sinh hàng loạt mật khẩu mạnh, username, mã PIN, UUID v4, token, API key và khóa Hex bằng Web Crypto.',
    descriptionEn:
      'Batch generate strong passwords, usernames, PINs, UUID v4, URL-safe tokens, API keys, and hex keys via Web Crypto.',
    inputs: ['txt'],
    outputs: ['txt'],
    runtime: 'browser',
    runtimeLabel: 'Xử lý trên máy bạn (@tuanmjnh/tm-core)',
    runtimeLabelEn: 'Runs locally (@tuanmjnh/tm-core)',
    viewTarget: 'utilities',
  },
  {
    id: 'util.icons',
    group: 'utilities',
    label: 'Thư viện tra cứu Icon (Lucide & Simple Icons)',
    labelEn: 'Icon Explorer (Lucide & Simple Icons)',
    description:
      'Tìm kiếm hơn 1.600 icon Lucide và Simple Icons, chỉnh kích thước/màu sắc, lưu yêu thích và sao chép snippet React/SVG.',
    descriptionEn:
      'Search 1,600+ Lucide & Simple Icons with live size/color preview, favorites, and instant React/SVG/Iconify snippets.',
    inputs: ['svg'],
    outputs: ['svg'],
    runtime: 'browser',
    runtimeLabel: 'Xử lý cục bộ + Iconify',
    runtimeLabelEn: 'Local catalog + Iconify',
    viewTarget: 'utilities',
  },
  {
    id: 'util.editor',
    group: 'utilities',
    label: 'Trình soạn thảo TinyMCE & Tiptap',
    labelEn: 'TinyMCE & Tiptap Rich Text Editors',
    description:
      'Soạn thảo văn bản giàu định dạng bằng Tiptap hoặc TinyMCE tự lưu trữ (GPL), hỗ trợ bảng, checklist, đồng bộ mã nguồn HTML & xuất tệp.',
    descriptionEn:
      'Compose rich HTML content with Tiptap or self-hosted TinyMCE (GPL), tables, task lists, live sanitized HTML source sync, and file import/export.',
    inputs: ['html', 'md', 'txt'],
    outputs: ['html', 'txt'],
    runtime: 'browser',
    runtimeLabel: 'Xử lý cục bộ (Tiptap & TinyMCE)',
    runtimeLabelEn: 'Runs locally (Tiptap & TinyMCE)',
    viewTarget: 'utilities',
  },
  {
    id: 'ai.vn-assistant',
    group: 'ai',
    label: 'Trợ lý văn thư AI & OCR ảnh',
    labelEn: 'AI Document Assistant & Vision OCR',
    description:
      'Phân loại văn bản, bóc tách trường thể thức VN, soát viết hoa, gợi ý trích yếu và OCR ảnh chụp văn bản.',
    descriptionEn:
      'Classify documents, extract official fields, audit capitalization, suggest abstracts, and run Vision OCR.',
    inputs: ['txt', 'docx', 'png', 'jpeg', 'webp'],
    outputs: ['json', 'docx'],
    runtime: 'server',
    runtimeLabel: 'Gửi lên AI: Gemini (hoặc Ollama cục bộ)',
    runtimeLabelEn: 'AI Provider: Gemini (or local Ollama)',
    needs: ['ai'],
    viewTarget: 'editor',
  },
];

export const DOC_INPUT_FORMATS: FormatId[] = ['pdf', 'docx', 'md', 'html', 'xlsx', 'csv', 'json', 'xml', 'txt'];
export const DOC_OUTPUT_FORMATS: FormatId[] = ['docx', 'pdf', 'md', 'html', 'xlsx', 'csv', 'json', 'xml', 'txt'];
