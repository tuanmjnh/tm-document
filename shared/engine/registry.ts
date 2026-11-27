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
  group: 'document' | 'pdf' | 'image' | 'ai';
  label: string;
  description: string;
  inputs: FormatId[];
  outputs: FormatId[];
  runtime: RuntimeMode;
  runtimeLabel: string;
  needs?: Array<'ai' | 'ai-vision'>;
  viewTarget: 'convert' | 'editor' | 'pdf' | 'image' | 'ai';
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
    description: 'Chuyển qua lại DOCX, PDF, Markdown, HTML, Excel, CSV, JSON, XML, TXT qua DocModel và áp Style Profile VN.',
    inputs: ['docx', 'md', 'html', 'xlsx', 'csv', 'json', 'xml', 'txt'],
    outputs: ['docx', 'pdf', 'md', 'html', 'xlsx', 'csv', 'json', 'xml', 'txt'],
    runtime: 'browser',
    runtimeLabel: 'Xử lý trên máy bạn',
    viewTarget: 'convert',
  },
  {
    id: 'doc.vn-format',
    group: 'document',
    label: 'Kiểm tra & Chuẩn hóa thể thức VN',
    description: 'Soạn thảo, kiểm tra lỗi thể thức NĐ 30/2020, tự sửa lề/font/số trang và xuất DOCX/PDF chuẩn dấu.',
    inputs: ['docx', 'md', 'html', 'txt'],
    outputs: ['docx', 'pdf', 'html', 'md'],
    runtime: 'browser',
    runtimeLabel: 'Xử lý trên máy bạn',
    viewTarget: 'editor',
  },
  {
    id: 'doc.remove-watermark',
    group: 'document',
    label: 'Gỡ watermark DOCX',
    description: 'Loại bỏ watermark VML/DrawingML trong header tệp Word và tạo bản sao sạch không ghi đè tệp gốc.',
    inputs: ['docx'],
    outputs: ['docx'],
    runtime: 'browser',
    runtimeLabel: 'Xử lý trên máy bạn',
    viewTarget: 'pdf',
  },
  {
    id: 'pdf.merge',
    group: 'pdf',
    label: 'Ghép nhiều tệp PDF',
    description: 'Hợp nhất nhiều tệp PDF theo thứ tự tùy chỉnh ngay trong trình duyệt, không tải lên máy chủ.',
    inputs: ['pdf'],
    outputs: ['pdf'],
    runtime: 'browser',
    runtimeLabel: 'Xử lý trên máy bạn',
    viewTarget: 'pdf',
  },
  {
    id: 'pdf.split',
    group: 'pdf',
    label: 'Tách trang PDF',
    description: 'Trích xuất khoảng trang cụ thể (ví dụ 1-3, 5) thành tệp PDF mới.',
    inputs: ['pdf'],
    outputs: ['pdf'],
    runtime: 'browser',
    runtimeLabel: 'Xử lý trên máy bạn',
    viewTarget: 'pdf',
  },
  {
    id: 'pdf.rotate',
    group: 'pdf',
    label: 'Xoay & Đóng dấu PDF',
    description: 'Xoay trang 90°/180°/270° và thêm dấu chữ bản sao/số trang bằng pdf-lib.',
    inputs: ['pdf'],
    outputs: ['pdf'],
    runtime: 'browser',
    runtimeLabel: 'Xử lý trên máy bạn',
    viewTarget: 'pdf',
  },
  {
    id: 'pdf.images-to-pdf',
    group: 'pdf',
    label: 'Chuyển ảnh thành PDF',
    description: 'Gom hàng loạt ảnh PNG/JPEG/WebP thành tài liệu PDF khổ A4.',
    inputs: ['png', 'jpeg', 'webp'],
    outputs: ['pdf'],
    runtime: 'browser',
    runtimeLabel: 'Xử lý trên máy bạn',
    viewTarget: 'pdf',
  },
  {
    id: 'pdf.clean-watermark',
    group: 'pdf',
    label: 'Dọn chú thích & Watermark PDF',
    description: 'Phát hiện và gỡ chú thích Watermark/Stamp trong PDF, xuất bản sao mới.',
    inputs: ['pdf'],
    outputs: ['pdf'],
    runtime: 'browser',
    runtimeLabel: 'Xử lý trên máy bạn',
    viewTarget: 'pdf',
  },
  {
    id: 'image.convert',
    group: 'image',
    label: 'Đổi định dạng ảnh & Tạo Icon',
    description: 'Chuyển đổi PNG, JPEG, WebP, AVIF, tạo bộ ICO đa kích thước, ICNS cho macOS và xử lý SVG hàng loạt.',
    inputs: ['png', 'jpeg', 'webp', 'svg'],
    outputs: ['png', 'jpeg', 'webp', 'ico', 'icns'],
    runtime: 'browser',
    runtimeLabel: 'Xử lý trên máy bạn',
    viewTarget: 'image',
  },
  {
    id: 'image.remove-bg',
    group: 'image',
    label: 'Tách nền ảnh cục bộ',
    description: 'Tách nền theo màu sắc (chroma-key), làm mịn biên và cọ tinh chỉnh ngay trên thiết bị.',
    inputs: ['png', 'jpeg', 'webp'],
    outputs: ['png'],
    runtime: 'browser',
    runtimeLabel: 'Xử lý trên máy bạn',
    viewTarget: 'image',
  },
  {
    id: 'image.inpaint',
    group: 'image',
    label: 'Xóa watermark ảnh (Inpaint)',
    description: 'Tô vùng cần xóa và phục hồi điểm ảnh bằng thuật toán nội suy trực tiếp trên Canvas.',
    inputs: ['png', 'jpeg', 'webp'],
    outputs: ['png'],
    runtime: 'browser',
    runtimeLabel: 'Xử lý trên máy bạn',
    viewTarget: 'image',
  },
  {
    id: 'ai.vn-assistant',
    group: 'ai',
    label: 'Trợ lý văn thư AI & OCR ảnh',
    description: 'Phân loại văn bản, bóc tách trường thể thức VN, soát viết hoa, gợi ý trích yếu và OCR ảnh chụp văn bản.',
    inputs: ['txt', 'docx', 'png', 'jpeg', 'webp'],
    outputs: ['json', 'docx'],
    runtime: 'server',
    runtimeLabel: 'Gửi lên AI: Gemini (hoặc Ollama cục bộ)',
    needs: ['ai'],
    viewTarget: 'editor',
  },
];

export const DOC_INPUT_FORMATS: FormatId[] = ['docx', 'md', 'html', 'xlsx', 'csv', 'json', 'xml', 'txt'];
export const DOC_OUTPUT_FORMATS: FormatId[] = ['docx', 'pdf', 'md', 'html', 'xlsx', 'csv', 'json', 'xml', 'txt'];
