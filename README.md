# TM Document

**TM Document** là ứng dụng web-first & PWA xử lý văn bản, chuẩn hóa thể thức hành chính Việt Nam (Nghị định 30/2020/NĐ-CP & Hướng dẫn 05-HD/VPTW), chuyển đổi tài liệu đa định dạng, công cụ PDF/Ảnh/Icon và trợ lý AI văn thư — hoạt động mượt mà cả khi ngoại tuyến.

---

## Tính năng chính

- **Soạn thảo & Kiểm tra thể thức VN (`/editor`)**: Biên tập văn bản theo khối, nhập thông tin thể thức (Cơ quan chủ quản, Số/Ký hiệu, Địa danh, Trích yếu, Chữ ký), tự động phát hiện & chuẩn hóa lỗi, xuất DOCX/HTML/Markdown/JSON.
- **Chuyển đổi tài liệu (`/convert`)**: Chuyển đổi trực tiếp trên trình duyệt giữa DOCX, XLSX/CSV, Markdown, HTML, JSON, XML, TXT và áp dụng Style Profile VN.
- **Công cụ PDF & DOCX (`/pdf`)**: Ghép PDF, tách trang theo khoảng, xoay góc `0°–270°`, đóng dấu trang (watermark), đánh số trang và chuyển ảnh sang PDF.
- **Studio Ảnh & Icon (`/image`)**: Cắt, đổi kích thước, chuyển định dạng (PNG/JPEG/WebP), xóa nền cục bộ và xuất bộ icon PWA/Favicon (`.zip`).
- **Thư viện & Nhật ký (`/library`)**: Quản lý tệp đầu vào/đầu ra, thùng rác khôi phục và lịch sử xử lý.
- **Bộ quy chuẩn VN (`/profiles`)**: Quản lý các bộ quy chuẩn JSON mặc định và nhân bản thành profile tùy biến.
- **AI, Storage & PWA (`/settings`)**: Quản lý đa nhà cung cấp AI (Google Gemini Server, OpenAI-compatible, Anthropic, Ollama cục bộ), kiểm tra kết nối & quota (`HTTP 429`), Storage (IndexedDB / S3 / R2), thông báo đẩy và sao lưu dữ liệu.
- **Hướng dẫn sử dụng (`/guide`) & Pháp lý (`/privacy`, `/terms`)**: Đọc trực tiếp từ nguồn `.md` trong `docs/`.
- **Bộ Hợp đồng & Chứng từ Tự động (`/contracts`)**: Tạo nhanh trọn bộ hợp đồng đa ngành (`.docx` / `.zip` / PDF Ký đóng dấu), hỗ trợ tùy chỉnh định dạng ngày (`dd/mm/yyyy`), đa loại tiền tệ (`VNĐ`, `USD`, `EUR`, `JPY`...), ngày tháng để trống hiển thị `...`.

---

## Công nghệ sử dụng

- **Framework**: Next.js 15 (App Router), React 19, TypeScript 5
- **UI & Styling**: Tailwind CSS v4, `@tailwindcss/typography`, Radix UI (`Dialog`, `Popover`, `DropdownMenu`, `Select`, `Tabs`, `Switch`), `class-variance-authority`, `sonner`, `lucide-react`, `motion`
- **Xử lý tài liệu & Media cục bộ**: `docx`, `mammoth`, `pdf-lib`, `jszip`, `marked`, `fast-xml-parser`, `idb`
- **AI**: `@google/genai` (server-side route `/api/v1/ai/tasks`), hỗ trợ OpenAI-compatible, Anthropic & Ollama

---

## Chạy ứng dụng

### 1. Chạy trên máy Local (`pnpm`)

```bash
# 1. Cài đặt dependencies
pnpm install

# 2. Cấu hình biến môi trường (tùy chọn cho AI máy chủ)
cp .env.example .env

# 3. Chạy môi trường phát triển
pnpm dev
```

Các lệnh kiểm tra & build ở local:

```bash
pnpm run typecheck   # Kiểm tra TypeScript
pnpm run lint        # Kiểm tra ESLint
pnpm run build       # Build production
pnpm start           # Chạy production server
```

### 2. Chạy trên Google AI Studio (`bun` hoặc `npm`)
Dự án cấu hình sẵn `.npmrc` (`legacy-peer-deps=true`), `bunfig.toml`, `allowedDevOrigins` và `Content-Security-Policy` (`frame-ancestors`) trong `next.config.ts` (không khóa `packageManager` và bỏ qua mọi lockfile trong `.gitignore`) để chạy trực tiếp bằng `bun` hoặc `npm` trên [Google AI Studio](https://aistudio.google.com/) và bằng `pnpm` trên máy local mà không xung đột.

---

## Triển khai đa nền tảng (Multi-Cloud Deploy)

| Nền tảng | File cấu hình | Ghi chú |
| :--- | :--- | :--- |
| **Vercel** | `vercel.json` | Framework `nextjs`, `outputFileTracingIncludes` đầy đủ cho PDF/TinyMCE/Icons/Docs |
| **Netlify** | `netlify.toml` | `npm run build`, Node 22, `NPM_FLAGS="--legacy-peer-deps"`, plugin `@netlify/plugin-nextjs` |
| **Cloudflare Workers** | `open-next.config.ts`, `wrangler.jsonc` | Chạy `pnpm run cf-build` hoặc `npm run cf-build` (tự gọi `@opennextjs/cloudflare` & `wrangler` theo nhu cầu, không làm nặng cài đặt local/AI Studio) |

---

## Đăng ký ứng dụng trên Google Cloud Console

Khi khai báo **OAuth Consent Screen** tại [Google Cloud Console APIs](https://console.cloud.google.com/apis/dashboard), sử dụng các đường dẫn công khai có sẵn:

- **Application home page**: `https://<domain>/`
- **Application privacy policy link**: `https://<domain>/privacy` (nguồn: `docs/legal/privacy.md`)
- **Application terms of service link**: `https://<domain>/terms` (nguồn: `docs/legal/terms.md`)

---

## Cấu trúc thư mục `docs/`

```text
docs/
├── architecture/
│   └── UI_ARCHITECTURE_GUIDE.md   # Chuẩn UI, Layout, Radix, Flat Glass CSS & Deploy
├── guide/
│   ├── 01-getting-started.md      # Tổng quan & Bắt đầu nhanh
│   ├── 02-document-editor.md      # Soạn thảo & Thể thức NĐ 30/2020
│   ├── 03-converter-and-pdf.md    # Chuyển đổi tài liệu & Công cụ PDF
│   ├── 04-image-studio.md         # Studio Ảnh & Tạo Icon
│   ├── 05-ai-and-storage.md       # Cấu hình AI, Storage & PWA
│   └── 06-contract-studio.md      # Bộ Hợp đồng & Chứng từ Tự động (/contracts)
└── legal/
    ├── privacy.md                 # Chính sách Bảo mật (/privacy)
    └── terms.md                   # Điều khoản Dịch vụ (/terms)
```

---

## Giấy phép (License)

Dự án **TM Document** được phát hành theo giấy phép **Apache License 2.0** — xem chi tiết tại [LICENSE](LICENSE).
