# Document Studio v6 — Đặc tả kiến trúc & hướng dẫn triển khai cho AI Coding Agent

> **Mục đích:** Tài liệu duy nhất (Single Source of Truth) để một AI Coding Agent (hoặc nhiều agent) xây dựng lại hoàn toàn phân hệ Document Studio, tốt hơn bản v5 trong `tuanmjnh/tm-tools`.
> **Ngôn ngữ giao diện:** Tiếng Việt (mặc định), có i18n để mở rộng.
> **Ngày soạn:** 2026-11-27.
> **Trạng thái:** Đặc tả thiết kế, chưa có code.

---

## 0. Chỉ thị bắt buộc cho AI Coding Agent

### 0.1. Quy trình làm việc

1. Đọc toàn bộ tài liệu này trước khi viết code. Khi gặp mâu thuẫn, mục có số nhỏ hơn thắng; riêng §0.3 luôn thắng.
2. Làm theo thứ tự phase ở §19. Mỗi phase kết thúc bằng các **Acceptance Criteria** đạt đủ rồi mới sang phase sau.
3. Mỗi thay đổi đi kèm test. Không đánh dấu hoàn thành khi `typecheck`, `lint`, `test` chưa xanh.
4. Khi cần quyết định chưa có trong tài liệu: chọn phương án đơn giản nhất, ghi vào `docs/DECISIONS.md` (ngày, bối cảnh, lựa chọn, lý do).
5. Mọi con số thể thức văn bản (lề, cỡ chữ…) trong §8 là **dữ liệu seed cần đối chiếu** với văn bản pháp lý gốc. Đặt cờ `verified: false` cho tới khi con người xác nhận.

### 0.2. Definition of Done toàn dự án

- `npm install && npm run build` chạy được trên Google AI Studio (npm).
- `pnpm install && pnpm build` chạy được ở máy local (pnpm).
- Build thành công với 3 preset Nitro: `vercel`, `netlify`, `cloudflare-pages` (Cloudflare có thể ở chế độ best-effort, xem §16.3).
- Mọi thao tác hiển thị trên UI đều có executor chạy được (xem §7.4).
- Không có secret nào xuất hiện trong bundle client, log, hoặc response API.

### 0.3. Không được làm (luôn thắng mọi mục khác)

1. Không dùng module native (`@napi-rs/canvas`, `sharp`, `better-sqlite3`, `pdf-to-img`…) trong đường chạy chính. Chúng không chạy trên Cloudflare Workers và rất rủi ro trên Vercel/Netlify.
2. Không dùng cú pháp chỉ pnpm hiểu: `workspace:`, `catalog:`, dependency dạng `git+https://...&path:/...`. Phải chạy được bằng npm.
3. Không để file lớn đi qua body của API route (giới hạn serverless, xem §2.2). File lớn đi trực tiếp trình duyệt ↔ R2/Supabase qua presigned URL.
4. Không để AI quyết định số đo layout. AI chỉ phân loại, bóc tách, cấu trúc hóa; code xác định áp dụng thể thức (xem §9.1).
5. Không hard-code danh sách provider/model; lấy từ registry của `@tuanmjnh/tm-ai-client` và model discovery.
6. Không hiển thị thao tác hoặc cặp chuyển đổi nếu chưa có executor chạy được (Capability Registry, §7.4).
7. Không lưu API key dạng bản rõ ở bất cứ đâu; không trả key về client.
8. Không xóa/ghi đè dữ liệu người dùng mà không có xác nhận và không có cơ chế khôi phục.
9. Không `localStorage` chứa dữ liệu nhạy cảm (key, nội dung văn bản). Chỉ lưu tùy chọn giao diện.

---

## 1. Mục tiêu & phạm vi

### 1.1. Tính năng cốt lõi

| # | Nhóm | Mô tả |
|---|---|---|
| F1 | Xử lý văn bản | Đọc, chỉnh, chuyển đổi **Word (.docx), Excel (.xlsx/.csv), PDF, Markdown, HTML, JSON, XML, TXT** |
| F2 | Thể thức Việt Nam | Kiểm tra, tự sửa và xuất văn bản theo quy chuẩn thể thức VN (Style Profile) |
| F3 | Chuyển đổi giữ format | Chuyển giữa các định dạng mà vẫn bảo toàn cấu trúc và áp thể thức đích |
| F4 | AI hỗ trợ | Phân loại, bóc tách trường, dựng lại cấu trúc từ PDF/ảnh scan, soát lỗi, gợi ý sửa |
| F5 | Quản lý AI provider | Cloud, Local AI (Ollama…), freellmapi, custom OpenAI-compatible; test kết nối, lấy danh sách model |
| F6 | Công cụ ảnh | Chuyển định dạng ảnh/icon, xóa nền, xóa watermark |
| F7 | PDF utilities | Tách, ghép, xoay, nén, ảnh↔PDF, đóng dấu, bảo vệ |
| F8 | Thư viện & lịch sử | Thư viện file, nhật ký job, artifact preview/download |

### 1.2. Ngoài phạm vi (v6)

- Chỉnh sửa Word đầy đủ như Microsoft Word (chỉ soạn thảo vừa đủ qua editor Tiptap).
- Ký số, cấp chứng thư số (chỉ để chỗ và ghi chú vị trí chữ ký).
- Xử lý song song nhiều người dùng đồng thời trên cùng một văn bản (real-time collaboration).
- Phần mềm quản lý văn thư đầy đủ (đăng ký văn bản đi/đến).

### 1.3. Nguyên tắc thiết kế

1. **Một mô hình trung gian, nhiều renderer** (DocModel, §6). Không viết bộ chuyển đổi N×N.
2. **Client-first**: việc nặng nhưng thuần JS/WASM chạy trong trình duyệt (Web Worker); server chỉ làm việc cần bí mật hoặc cần điều phối.
3. **Server stateless**: mọi trạng thái nằm ở MongoDB và object storage.
4. **Deterministic trước, AI sau**: quy tắc thể thức chạy bằng code; AI bổ sung nơi quy tắc không với tới.
5. **Capability-driven UI**: UI sinh từ registry, không ghi cứng.
6. **Quyền riêng tư mặc định**: file ảnh/văn bản xử lý trong trình duyệt không rời máy nếu không cần AI.

---

## 2. Ràng buộc môi trường

### 2.1. Môi trường phát triển

| Môi trường | Package manager | Ghi chú |
|---|---|---|
| Google AI Studio (aistudio.google.com) | **npm** | Không có pnpm; không phụ thuộc workspace |
| Máy local | **pnpm** | Dùng `packageManager` trong `package.json` |

Hệ quả: `package.json` chỉ dùng dependency lấy từ npm registry; không `workspace:`/`catalog:`; không script chỉ chạy được bằng `pnpm` (dùng `npm run` được ở mọi nơi; các script gọi nhau bằng tên script, không hardcode `pnpm ...`).

### 2.2. Giới hạn nền tảng (kiểm tra lại với tài liệu nhà cung cấp khi triển khai)

| Nền tảng | Điều cần lưu ý |
|---|---|
| Vercel (Node serverless) | Giới hạn body request/response cỡ vài MB, thời gian chạy hàm có trần, `/tmp` chỉ là scratch |
| Netlify Functions | Giới hạn body và thời gian chạy tương tự, thấp hơn trên gói miễn phí |
| Cloudflare Workers/Pages | Không có filesystem thật, không native module, CPU time có trần; TCP (Mongo) cần `nodejs_compat` và chưa chắc ổn định |

Quy tắc suy ra: (a) file đi qua presigned URL; (b) không giữ file trong bộ nhớ server quá một request; (c) tác vụ AI dài chia nhỏ theo trang/đoạn và có checkpoint (§9.6).

### 2.3. Stack chốt

Bám phiên bản đang dùng trong `tm-tools` (nâng khi cần):

| Lớp | Công nghệ |
|---|---|
| Framework | Nuxt 4 (`nuxt`), Nitro, TypeScript strict |
| UI | `@nuxt/ui` 4, Tailwind CSS 4, `@iconify-json/lucide`, `@iconify-json/simple-icons` |
| State | Pinia (`@pinia/nuxt`), VueUse |
| i18n | `@nuxtjs/i18n` (vi mặc định, en) |
| Validation | `zod` |
| DB | MongoDB qua `mongoose` + `@tuanmjnh/tm-mongo` |
| Storage | `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner` (R2, tương thích S3), `@supabase/supabase-js` |
| AI | `@tuanmjnh/tm-ai-client` |
| Văn bản | `docx` (ghi docx), `mammoth` (đọc docx), `exceljs`, `pdf-lib` + `@pdf-lib/fontkit`, `pdfjs-dist`, `markdown-it` hoặc `@tiptap/markdown`, `jszip`, `fast-xml-parser` |
| Editor | Tiptap 3 (đã dùng trong tm-tools) |
| Ảnh/AI cục bộ | `onnxruntime-web` (WASM), Canvas/OffscreenCanvas |
| Test | `vitest`, `@vue/test-utils`, `playwright` (smoke) |
| Lint | `@nuxt/eslint` |

Các package `@tuanmjnh/*` phải được cài từ **npm registry** (không dùng git subpath). Nếu phiên bản trên npm cũ hơn nhu cầu, publish lại từ `tm-platform` (`release:publish`) trước khi bắt đầu P0.

---

## 3. Kiến trúc tổng thể

```text
┌──────────────────────────── Browser ────────────────────────────┐
│  Nuxt UI (pages/components)                                     │
│   ├─ Capability Registry (đọc /api/v1/capabilities)             │
│   ├─ Job Runner (client)  ── Web Workers ──────────────┐        │
│   │                                                    ▼        │
│   │   Engine (shared/engine): parsers → DocModel → profile     │
│   │   → renderers (docx/pdf/md/html/xlsx) + image/icon tools   │
│   │   ONNX/WASM: xóa nền, inpaint                              │
│   └─ Local AI (Ollama) gọi trực tiếp từ trình duyệt (mode local)│
└───────────────┬───────────────────────────────┬─────────────────┘
                │ JSON (nhỏ)                    │ PUT/GET presigned
                ▼                               ▼
┌──────────── Nitro (stateless) ────────────┐  ┌──── Object Storage ────┐
│ /api/v1/*                                 │  │ R2 (S3 API)            │
│  ├─ auth/owner scope                      │  │ Supabase Storage       │
│  ├─ ai: connections, models, chat, tasks  │  │ FS (chỉ dev)           │
│  ├─ storage: presign, complete, delete    │  └────────────────────────┘
│  ├─ jobs, artifacts, library, profiles    │
│  └─ worker proxy (tùy chọn)               │
└───────┬───────────────┬───────────────────┘
        ▼               ▼
   MongoDB (mongoose)   Cloud AI providers / freellmapi / Ollama (server-reachable)
                        └─ Optional Heavy Worker (Docker + LibreOffice) cho docx→pdf giữ layout
```

### 3.1. Vòng đời một thao tác

1. UI chọn thao tác từ Capability Registry → tạo **Job** (`POST /jobs`) với `idempotencyKey`.
2. Input: file nhỏ đọc trực tiếp trong trình duyệt; file cần lưu/chia sẻ → presigned upload (§11).
3. Executor chạy ở **runtime** phù hợp (`browser` | `server` | `worker`), ghi tiến độ về job (`PATCH /jobs/:id/progress`).
4. Kết quả → **Artifact** (file + manifest); lưu R2/Supabase hoặc giữ tạm trong trình duyệt tùy cấu hình.
5. Activity hiển thị job, artifact, xem trước, tải xuống.

### 3.2. Phân chia runtime

| Việc | Runtime | Lý do |
|---|---|---|
| Parse/render docx, xlsx, md, html, pdf (từ DocModel) | browser | Thuần JS, tránh giới hạn serverless |
| Đổi định dạng ảnh, icon, SVG | browser | Canvas, không upload |
| Xóa nền, inpaint watermark ảnh | browser (WASM) | Riêng tư, không tốn server |
| Split/merge/rotate/stamp PDF | browser (`pdf-lib`) | Thuần JS |
| Gọi AI (app mode) | server | Giữ API key |
| Gọi AI (local mode) | browser | Server không với tới `localhost` của người dùng |
| Presign, metadata, thư viện, nhật ký | server | Cần bí mật và DB |
| docx bất kỳ → PDF giữ layout | worker (tùy chọn) | Cần LibreOffice |

---

## 4. Cấu trúc thư mục

```text
document-studio/
├─ nuxt.config.ts
├─ package.json                  # chỉ npm-compatible deps; có "packageManager": "pnpm@<ver>"
├─ .env.example
├─ app/
│  ├─ pages/
│  │  ├─ index.vue               # dashboard, lối vào công cụ
│  │  ├─ studio/[op].vue         # trang thao tác động (từ registry)
│  │  ├─ editor/[id].vue         # soạn thảo + kiểm tra thể thức
│  │  ├─ library.vue
│  │  ├─ activity.vue
│  │  ├─ profiles/index.vue      # quản lý Style Profile
│  │  └─ settings/{ai,storage,general}.vue
│  ├─ components/{studio,editor,ai,library,image,common}/
│  ├─ composables/              # useCapabilities, useJobRunner, useUpload, useAiConnections...
│  ├─ workers/                  # engine.worker.ts, image.worker.ts, onnx.worker.ts
│  └─ stores/
├─ shared/                       # isomorphic: dùng được cả client, server, worker
│  ├─ docmodel/                 # types + zod schema + helpers (§6)
│  ├─ engine/
│  │  ├─ parsers/{docx,xlsx,csv,md,html,pdf,json,xml,txt}.ts
│  │  ├─ renderers/{docx,pdf,md,html,xlsx,json,xml,txt}.ts
│  │  ├─ profiles/              # Style Profile loader, validator, autofix (§8)
│  │  ├─ operations/            # định nghĩa operation (§7)
│  │  └─ registry.ts            # Format + Operation + Capability registry
│  ├─ image/                    # convert, ico, icns, svg, matte, inpaint (isomorphic)
│  ├─ ai/{tasks,prompts,schemas}.ts
│  └─ types/
├─ server/
│  ├─ api/v1/...                # xem §13
│  ├─ models/                   # mongoose schemas (§12)
│  ├─ services/{ai,storage,jobs,library,profiles}/
│  ├─ storage/{r2,supabase,fs}.ts   # StorageAdapter (§11)
│  ├─ plugins/mongo.ts          # dùng tm-mongo
│  └─ utils/
├─ profiles/                     # seed Style Profile dạng JSON (§8)
│  ├─ vn-nd30-2020.json
│  ├─ vn-dang-05hd-2026.json
│  └─ README.md
├─ public/fonts/                 # Tinos (hoặc Liberation Serif), xem §8.6
├─ tests/{unit,integration,golden,e2e}/
└─ docs/{DECISIONS.md,ARCHITECTURE.md}
```

---

## 5. Biến môi trường (`.env.example`)

```bash
# Chung
NUXT_PUBLIC_APP_NAME=Document Studio
NITRO_PRESET=                      # vercel | netlify | cloudflare-pages (để trống ở local)

# MongoDB
MONGODB_URI=
MONGODB_DB=document_studio

# Mã hóa API key của AI provider (>=32 ký tự ngẫu nhiên)
AI_CONFIG_SECRET=

# Phiên người dùng / auth (xem §15)
AUTH_JWT_SECRET=

# Storage: r2 | supabase | fs
STORAGE_DRIVER=r2
R2_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET=
R2_ENDPOINT=                       # tùy chọn, mặc định https://<account>.r2.cloudflarestorage.com
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=         # chỉ server
SUPABASE_BUCKET=
FS_STORAGE_DIR=./.data             # chỉ dev

# Heavy worker (tùy chọn)
WORKER_URL=
WORKER_TOKEN=

# Giới hạn
MAX_UPLOAD_MB=100
FILE_TTL_HOURS=72
```

Quy tắc: biến không có tiền tố `NUXT_PUBLIC_` là secret server. Tất cả đọc qua `useRuntimeConfig()` và validate bằng zod lúc khởi động; thiếu biến bắt buộc → lỗi rõ ràng, không crash mờ.

---

## 6. DocModel — mô hình văn bản trung gian

DocModel là JSON có phiên bản, định nghĩa trong `shared/docmodel/` kèm zod schema. Mọi parser sinh ra DocModel; mọi renderer đọc DocModel.

### 6.1. Kiểu dữ liệu (rút gọn)

```ts
export interface DocModel {
  schemaVersion: 1
  meta: DocMeta
  page: PageSetup
  body: Block[]
  header?: Block[]
  footer?: Block[]
  resources: Record<string, Resource>   // ảnh, font nhúng... tham chiếu theo id
  provenance?: Provenance               // nguồn gốc, độ tin cậy của từng phần (AI/parse)
}

export interface DocMeta {
  title?: string
  language: 'vi' | 'en' | string
  docType?: VnDocType                   // 'cong-van' | 'quyet-dinh' | 'to-trinh' | 'thong-bao' | ...
  vn?: VnHeaderFields                   // trường thể thức VN (§6.3)
  createdAt?: string
}

export interface PageSetup {
  size: 'A4' | 'A5' | 'Letter' | { widthMm: number, heightMm: number }
  orientation: 'portrait' | 'landscape'
  marginsMm: { top: number, bottom: number, left: number, right: number }
  pageNumber?: { position: 'top-center' | 'bottom-center' | 'bottom-right', startFrom: number }
}

export type Block =
  | { type: 'heading', level: 1|2|3|4|5|6, content: Inline[], id?: string }
  | { type: 'paragraph', content: Inline[], style?: ParagraphStyle }
  | { type: 'list', ordered: boolean, items: ListItem[], numbering?: 'decimal'|'roman'|'alpha'|'dash' }
  | { type: 'table', rows: TableRow[], columnWidthsMm?: number[], borders?: 'all'|'none'|'outer' }
  | { type: 'image', resourceId: string, widthMm?: number, caption?: string, align?: Align }
  | { type: 'pageBreak' }
  | { type: 'signature', block: SignatureBlock }        // khối chữ ký (§6.3)
  | { type: 'recipients', items: string[] }             // "Nơi nhận"
  | { type: 'raw', format: 'html'|'markdown', value: string }  // fallback, đánh dấu cần xem lại

export type Inline =
  | { type: 'text', text: string, marks?: Mark[] }
  | { type: 'link', href: string, content: Inline[] }
  | { type: 'break' }
export type Mark = 'bold' | 'italic' | 'underline' | 'strike' | 'sup' | 'sub'
```

### 6.2. Quy tắc

- DocModel không chứa số đo kiểu pixel của nguồn. Đơn vị chuẩn là **mm** và **pt**; renderer tự đổi (docx dùng twips: 1 mm ≈ 56.693 twips).
- Phần không parse được → `raw` + cảnh báo trong `provenance`, không bỏ im lặng.
- `provenance` ghi từng block đến từ `parser` hay `ai` và độ tin cậy 0–1; UI tô nổi phần độ tin cậy thấp để người dùng duyệt.
- Round-trip: `parse(render(model))` phải giữ nguyên cấu trúc block (test golden, §18).

### 6.3. Trường thể thức VN

```ts
export interface VnHeaderFields {
  coQuanChuQuan?: string      // tên cơ quan, tổ chức chủ quản
  tenCoQuan: string           // tên cơ quan, tổ chức ban hành
  soKyHieu?: string           // ví dụ "123/UBND-VP"
  diaDanh?: string
  ngayThangNam?: string       // ISO; renderer định dạng "ngày ... tháng ... năm ..."
  tenLoai?: string            // "CÔNG VĂN" thường để trống, "QUYẾT ĐỊNH", "THÔNG BÁO"...
  triches?: string            // trích yếu nội dung
  kinhGui?: string[]
  canCu?: string[]            // các căn cứ (quyết định, nghị quyết...)
  mucDoKhan?: 'khan' | 'thuong-khan' | 'hoa-toc'
  mucDoMat?: 'mat' | 'toi-mat' | 'tuyet-mat'
}
export interface SignatureBlock {
  quyenHan?: 'TM.' | 'KT.' | 'TL.' | 'TUQ.' | 'Q.' | ''
  chucVu: string
  hoTen: string
  noteSoSign?: boolean        // vị trí để chữ ký số, chỉ đánh dấu
}
```

---

## 7. Engine: parser, renderer, ma trận chuyển đổi

### 7.1. Parser (nguồn → DocModel)

| Nguồn | Cách làm | Ghi chú |
|---|---|---|
| docx | `mammoth` cho cấu trúc + đọc `styles.xml`/`document.xml` bằng `jszip` + `fast-xml-parser` cho lề, font, căn lề, bảng | mammoth một mình làm mất thông tin trang |
| xlsx/csv | `exceljs` / parser csv | Mỗi sheet → block `table` kèm tên sheet là heading |
| md | `markdown-it` hoặc `@tiptap/markdown` | Front-matter YAML → `meta` |
| html | DOM parser (client) / `linkedom` (server) | Làm sạch bằng sanitizer |
| pdf (có text) | `pdfjs-dist` lấy text item + tọa độ → gom dòng/đoạn/bảng theo heuristic | Chạy trong Worker |
| pdf scan / ảnh | AI vision OCR (§9.4) → DocModel | Cần provider có vision |
| json/xml | Ánh xạ cấu trúc → bảng hoặc code block | |

### 7.2. Renderer (DocModel → đích)

| Đích | Cách làm |
|---|---|
| docx | Thư viện `docx`: định nghĩa style, lề (mm→twips), bảng quốc hiệu/tiêu ngữ không viền, số trang (xem §8.5) |
| pdf | Render **trực tiếp từ DocModel** bằng `pdf-lib` + `fontkit` với font nhúng hỗ trợ tiếng Việt (§8.6). Tự layout: ngắt dòng, ngắt trang, bảng |
| md / html / txt | Template nhanh; html có CSS in ấn theo profile |
| xlsx | `exceljs`: `table` → sheet; block khác → sheet "Nội dung" |
| json / xml | Serialize DocModel hoặc bảng |

### 7.3. Ma trận chuyển đổi

Cạnh = (nguồn, đích) → strategy → runtime. Chỉ cạnh có executor chạy được mới `available: true`.

| Nguồn \ Đích | docx | pdf | md | html | xlsx | csv | json | xml | txt |
|---|---|---|---|---|---|---|---|---|---|
| **docx** | profile-fix | model | model | model | table-only | table-only | model | model | model |
| **pdf** | model+AI | split/merge (binary) | model+AI | model+AI | table-only+AI | table-only+AI | model+AI | model+AI | text |
| **md** | model | model | profile-fix | model | table-only | table-only | model | model | model |
| **xlsx/csv** | table→doc | model | model | model | clean | clean | rows | rows | rows |
| **html** | model | model | model | clean | table-only | table-only | model | model | model |
| **json/xml** | doc | model | model | model | rows | rows | convert | convert | text |

Chú giải: `model` = parse→DocModel→render; `profile-fix` = giữ nội dung, áp lại Style Profile; `table-only` = chỉ lấy bảng; `+AI` = cần AI hỗ trợ dựng cấu trúc; `docx → pdf giữ layout nguyên bản` cần **worker** (mục 3.2), nếu không có worker thì dùng đường `model`.

### 7.4. Capability Registry

```ts
export interface OperationDef {
  id: string                          // 'convert', 'pdf.merge', 'image.remove-bg'...
  label: string
  inputs: FormatId[]
  outputs: FormatId[]
  runtimes: Array<'browser' | 'server' | 'worker'>
  needs?: Array<'ai' | 'ai-vision' | 'worker' | 'storage'>
  options: ZodSchema
  executor: ExecutorRef
}
```

- `GET /api/v1/capabilities` trả danh sách thao tác đã lọc theo cấu hình hiện tại (có AI provider chưa, có worker chưa, storage đã cấu hình chưa).
- UI chỉ sinh nút/menu từ danh sách này.
- Test bắt buộc: với mỗi cạnh `available: true` phải có test chạy thật với fixture.

---

## 8. Style Profile & quy chuẩn văn bản Việt Nam

### 8.1. Khái niệm

**Style Profile** = bộ luật thể thức dạng JSON, gồm: thông số trang, bảng style theo thành phần, quy tắc kiểm tra, quy tắc tự sửa. Người dùng chọn hoặc nhân bản profile; hệ thống kèm profile seed.

Các nguồn quy chuẩn cần hỗ trợ (đã xác nhận qua tra cứu ngày 2026-11-27):

| Profile | Cơ sở | Ghi chú |
|---|---|---|
| `vn-nd30-2020` | Nghị định 30/2020/NĐ-CP về công tác văn thư (Phụ lục I: thể thức và kỹ thuật trình bày) | Văn bản hành chính; các tài liệu 2025–2026 vẫn dẫn chiếu nghị định này |
| `vn-dang-05hd-2026` | Hướng dẫn 05-HD/VPTW ngày 27/5/2026 về thể thức và kỹ thuật trình bày văn bản của Đảng | Cần đọc nguyên văn để nạp thông số |
| `vn-van-ban-hop-nhat` | Nghị định 250/2026/NĐ-CP (hiệu lực 01/7/2026) về kỹ thuật trình bày văn bản hợp nhất | Cần đọc nguyên văn |
| `custom` | Người dùng tự định nghĩa | Nhân bản từ profile khác |

**Việc đầu tiên của agent ở P1:** lấy văn bản gốc của từng profile, nạp thông số vào JSON, để `verified: false`, tạo checklist đối chiếu cho con người. Nếu có văn bản thay thế/sửa đổi mới hơn, ghi vào `DECISIONS.md`.

### 8.2. Schema profile

```ts
export interface StyleProfile {
  id: string
  name: string
  legalBasis: string[]                  // văn bản căn cứ
  verified: boolean
  version: number
  page: PageSetup                       // lề, khổ giấy, số trang
  font: { family: 'Times New Roman', color: '#000000' }
  components: Record<ComponentId, ComponentStyle>
  rules: Rule[]
}
export type ComponentId =
  | 'quocHieu' | 'tieuNgu' | 'tenCoQuanChuQuan' | 'tenCoQuan' | 'soKyHieu'
  | 'diaDanhNgayThang' | 'tenLoai' | 'trichYeu' | 'noiDung' | 'heading1'
  | 'heading2' | 'heading3' | 'noiNhanLabel' | 'noiNhanList' | 'chucVuKy'
  | 'hoTenKy' | 'soTrang' | 'table'
export interface ComponentStyle {
  sizePt: number | { min: number, max: number }
  bold?: boolean; italic?: boolean; caps?: boolean
  align?: 'left'|'center'|'right'|'justify'
  firstLineIndentMm?: number | { min: number, max: number }
  lineSpacing?: number | { min: number, max: number }
  spaceBeforePt?: number | { min: number, max: number }
  spaceAfterPt?: number | { min: number, max: number }
}
export interface Rule {
  id: string                            // ví dụ 'VN30.PAGE.SIZE'
  severity: 'error' | 'warning' | 'info'
  description: string
  check: RuleCheckRef                   // hàm thuần trên DocModel
  fix?: RuleFixRef                      // hàm thuần DocModel → DocModel, có thể thiếu
  source?: string                       // điều/khoản/mục căn cứ
}
```

### 8.3. Giá trị seed cho `vn-nd30-2020` (ĐỐI CHIẾU với Phụ lục I trước khi `verified: true`)

Seed theo hiểu biết hiện có, **chưa kiểm chứng từng số liệu với nguyên văn**:

| Thành phần | Seed (cần đối chiếu) |
|---|---|
| Khổ giấy | A4 (210 × 297 mm), hướng dọc (bảng/biểu có thể ngang) |
| Lề trên / dưới | 20–25 mm |
| Lề trái | 30–35 mm |
| Lề phải | 15–20 mm |
| Font | Times New Roman, màu đen, bộ mã Unicode |
| Nội dung | cỡ 13–14, kiểu đứng, căn đều hai bên |
| Dòng/đoạn | giãn dòng từ đơn (single) đến 1.5; khoảng cách giữa đoạn từ 6pt; thụt đầu dòng 1.0–1.27 cm |
| Quốc hiệu | in hoa, đậm, cỡ 12–13 |
| Tiêu ngữ | cỡ 13–14, đậm, có đường kẻ ngang bên dưới |
| Tên cơ quan | in hoa, cỡ 12–13, đậm; có đường kẻ ngắn bên dưới |
| Số, ký hiệu | cỡ 13 |
| Địa danh, ngày tháng | cỡ 13–14, nghiêng |
| Tên loại văn bản | in hoa, đậm, cỡ 13–14 |
| Trích yếu | in thường, đậm, cỡ 13–14 |
| Chức vụ người ký | in hoa, đậm |
| Số trang | giữa lề trên, từ trang 2, số Ả Rập, cỡ 13–14 |
| Nơi nhận | nhãn "Nơi nhận:" cỡ 12 đậm nghiêng; danh sách cỡ 11 |

Bố cục đầu văn bản: hai cột không viền (trái: cơ quan, số ký hiệu; phải: quốc hiệu, tiêu ngữ, địa danh ngày tháng). Vị trí cụ thể từng thành phần theo mẫu trong Phụ lục; agent phải dựng đúng mẫu và có test chụp XML.

### 8.4. Validator và auto-fix

- `validate(model, profile) → Violation[]` với `{ ruleId, severity, blockPath, message, autoFixable }`.
- `autoFix(model, profile, ruleIds?) → { model, applied: AppliedFix[] }` thuần túy, không đột biến đầu vào.
- Quy tắc nhóm mã: `PAGE.*`, `FONT.*`, `HEADER.*` (quốc hiệu, tiêu ngữ…), `BODY.*`, `SIGN.*`, `RECIPIENTS.*`, `NUMBERING.*`, `CAPITALIZATION.*` (viết hoa theo quy định), `DATE.*` (định dạng ngày/tháng/năm, viết hoa thứ/tháng).
- Quy tắc cần ngữ nghĩa (ví dụ: đây là loại văn bản gì, đoạn này là căn cứ hay nội dung) gọi AI (§9.3) để phân loại trước, rồi quy tắc code mới chạy.
- Mọi sửa tự động hiển thị diff trước khi áp; người dùng chấp nhận từng mục hoặc tất cả.

### 8.5. Yêu cầu cho renderer docx

- Style named rõ ràng (`VN-NoiDung`, `VN-TenLoai`…) để người dùng chỉnh tiếp trong Word.
- Số trang bằng field thật, bật "khác trang đầu" để bắt đầu từ trang 2.
- Bảng quốc hiệu/tiêu ngữ bằng bảng không viền, các đường kẻ bằng border đoạn hoặc shape đơn giản; không dùng ảnh.
- Mọi kích thước đổi từ mm; có test đọc lại `document.xml`/`styles.xml`/`sectPr` để so với profile.

### 8.6. Font

- Docx tham chiếu tên "Times New Roman" (máy người dùng tự có).
- PDF nhúng font tương thích metric và có đủ ký tự tiếng Việt (ví dụ **Tinos** hoặc **Liberation Serif**, giấy phép mở). Đặt trong `public/fonts/`, nạp qua `fontkit`; nếu thiếu glyph thì báo lỗi, không thay ký tự bằng dấu `?`.
- Test: chuỗi pangram tiếng Việt có đủ dấu phải render đúng trong PDF.

---

## 9. Hệ thống AI

### 9.1. Nguyên tắc

1. AI **đề xuất**, code **áp dụng**. Đầu ra AI luôn là JSON validate bằng zod; sai schema → thử sửa một lần → vẫn sai thì báo lỗi, không đoán.
2. Mọi nội dung AI sinh ra có `provenance.source = 'ai'` kèm model/provider để truy vết.
3. Người dùng duyệt trước khi ghi đè nội dung gốc.
4. Không gửi nội dung văn bản lên provider khi người dùng chưa chọn rõ connection; hiển thị cảnh báo khi provider là cloud bên thứ ba.

### 9.2. Quản lý provider (dùng `@tuanmjnh/tm-ai-client`)

- Danh mục provider lấy từ `AI_PROVIDERS` của package (openai, anthropic, google_ai, groq, deepseek, mistral, openrouter, together, cerebras, cohere, github_models, nvidia, huggingface, zhipu, **ollama**, **freellmapi**, opencode, custom_openai, custom…). Không sao chép hay hard-code lại danh sách.
- Lưu connection bằng `createMongoAIConfigStore(db, ownerId)` vào collection `ai_connections`; API key mã hóa bằng `sealSecret(AI_CONFIG_SECRET, key)`; client chỉ nhận `apiKeyCipher` đã che, không bao giờ thấy key.
- Ba mode kết nối:

| Mode | Ai gọi AI | Dùng cho |
|---|---|---|
| `app` | Server Nitro, dùng key đã mã hóa | Cloud provider, freellmapi có URL công khai |
| `local` | **Trình duyệt** gọi thẳng | Ollama/LM Studio ở `localhost` của người dùng (cần bật CORS phía Ollama, ví dụ `OLLAMA_ORIGINS`) |
| `hub` | Qua TM-Hub (tùy chọn) | Chỉ nếu sau này dùng Hub |

- Server phải gọi `assertModeAllowed('local')` để **từ chối** chạy connection `local` trên server từ xa (Vercel/Netlify/CF).
- UI `settings/ai`: thêm/sửa/xóa connection, nút **Test kết nối**, **Lấy danh sách model** (model discovery qua `listModels`), đặt model mặc định cho từng loại tác vụ, đặt thứ tự **fallback** (ví dụ freellmapi → Gemini Flash → Ollama).
- Có import/export cấu hình (không kèm key) bằng `aiProviderTransfer` trong `tm-core` nếu phù hợp.

### 9.3. Danh mục tác vụ AI (`shared/ai/tasks.ts`)

| Task | Vào | Ra (zod) | Cần vision |
|---|---|---|---|
| `classify-doc` | Text đầu văn bản | `{ docType, confidence }` | Không |
| `extract-vn-fields` | Text/đoạn đầu | `VnHeaderFields` + độ tin cậy từng trường | Không |
| `structure-text` | Text thô (từ pdf/scan) | Danh sách `Block` | Không |
| `ocr-page` | Ảnh trang | Text + bố cục (khối, bảng) | **Có** |
| `ocr-table` | Ảnh/PDF trang có bảng | `table` block | Có |
| `review-style` | DocModel + profile | `Violation[]` bổ sung, kèm gợi ý sửa | Không |
| `rewrite-selection` | Đoạn + hướng dẫn (trang trọng hơn, ngắn gọn…) | Đoạn mới | Không |
| `fix-capitalization` | Đoạn | Đoạn đã sửa viết hoa theo quy định | Không |
| `summarize-trich-yeu` | Nội dung | Trích yếu đề xuất | Không |

### 9.4. Vision (lưu ý quan trọng)

Giao diện `AIMessage.content` trong `tm-ai-client` ở bản đã đọc là `string`, chưa có content part cho ảnh. Agent phải **kiểm tra bản mới nhất**; nếu chưa hỗ trợ thì:

1. Ưu tiên bổ sung hỗ trợ content parts (ảnh base64/URL) vào `tm-ai-client` rồi publish lại; hoặc
2. Viết adapter vision riêng trong `server/services/ai/vision.ts` gọi endpoint OpenAI-compatible/Anthropic với content parts, vẫn dùng connection và key từ store.

Trang cần OCR được render thành ảnh ở trình duyệt (`pdfjs-dist` → canvas → JPEG nén), gửi từng trang để chia nhỏ tải.

### 9.5. Prompt

- Lưu trong `shared/ai/prompts.ts`, có `id`, `version`, tiếng Việt, kèm ví dụ few-shot ngắn.
- Cho phép **Prompt Preset** của người dùng (collection `prompt_presets`) cho tác vụ `structure-text` và `rewrite-selection`.
- Luôn dặn: "chỉ trả JSON đúng schema, không giải thích, không bịa nội dung không có trong nguồn". Dùng `jsonMode` khi provider hỗ trợ.

### 9.6. Tài liệu dài, checkpoint, hủy

- Chia theo trang (OCR) hoặc theo cụm ≤ N token (structure). Tốc độ qua `batchPool` của `tm-core` (giới hạn đồng thời theo provider, mặc định 2–3).
- Mỗi phần xong ghi checkpoint vào `jobs.checkpoint` (Mongo). Job lỗi giữa chừng có nút **Tiếp tục**.
- Hỗ trợ `AbortSignal`, hiển thị tiến độ theo trang, ước lượng token/chi phí nếu provider trả `usage`.
- Retry có backoff cho lỗi 429/5xx; chuyển sang provider fallback khi hết lượt.

### 9.7. Giới hạn và an toàn

- Tối đa kích thước đầu vào mỗi lần gọi theo model; cắt/chia thay vì thất bại.
- Chống prompt injection từ nội dung văn bản: nội dung người dùng luôn nằm trong khối dữ liệu có phân cách; đầu ra chỉ được dùng qua schema, không bao giờ thực thi như lệnh/URL.
- Log chỉ ghi metadata (task, model, độ dài, thời gian, usage), không ghi nội dung văn bản.

---

## 10. Công cụ ảnh & icon

Chạy trong trình duyệt (Worker). Mã dùng chung đặt ở `shared/image/` để test được ở Node (vitest).

### 10.1. Chuyển đổi định dạng

| Nhóm | Hỗ trợ | Cách làm |
|---|---|---|
| Raster | PNG, JPEG, WebP, AVIF (nếu trình duyệt encode được), BMP, GIF (khung đầu), TIFF (đọc) | `createImageBitmap` + `OffscreenCanvas.convertToBlob`; kiểm tra khả năng encode thực tế của trình duyệt, ẩn định dạng không encode được |
| Icon | ICO (nhiều kích thước 16–256), ICNS | Ghép nhị phân thủ công (tham khảo `ico.ts`, `icns.ts` của tm-tools, chuyển sang thuần JS/Uint8Array) |
| Vector | SVG → PNG/ICO; PNG → SVG (trace đơn giản, tùy chọn) | Sanitize SVG trước khi render (có `sanitizeSvg` trong `tm-core`) |
| Tùy chọn | Kích thước, chất lượng, nền (trong suốt/màu), giữ EXIF hay xóa, hàng loạt | Xử lý theo hàng đợi, xuất ZIP (`jszip`) |

### 10.2. Xóa nền

- Chế độ 1 — **Màu/chroma**: chọn màu, dung sai, làm mịn viền, giữ bóng (tùy chọn).
- Chế độ 2 — **AI cục bộ**: `onnxruntime-web` chạy model tách nền trong Worker (WebGPU nếu có, WASM dự phòng).
  - Bản trước dùng model ISNet khoảng 328 MB, quá nặng cho web. Ưu tiên model nhỏ (cỡ vài MB đến vài chục MB, ví dụ họ U²-Net rút gọn), đánh giá chất lượng trên bộ ảnh mẫu rồi chọn; ghi lựa chọn vào `DECISIONS.md`.
  - Model tải khi dùng lần đầu, lưu bằng Cache Storage; hiển thị dung lượng và tiến độ; có nút xóa cache.
  - Model đặt trên R2/CDN của dự án, không phụ thuộc host lạ; kiểm tra giấy phép model trước khi phân phối.
- Công cụ tinh chỉnh: cọ giữ/xóa, làm mịn mặt nạ, xem trước nền caro, xuất PNG trong suốt.

### 10.3. Xóa watermark

Chỉ dùng cho tài liệu/ảnh người dùng có quyền xử lý; hiển thị cảnh báo này trên UI.

| Đối tượng | Phương pháp |
|---|---|
| Ảnh | Người dùng tô vùng cần xóa → **inpainting** (thuật toán cổ điển dạng Telea/PatchMatch viết thuần JS cho vùng nhỏ; tùy chọn model inpaint ONNX cho vùng lớn). Chế độ "watermark lặp" cho phép chọn mẫu rồi áp cho nhiều vị trí |
| PDF | Phát hiện đối tượng lặp lại trên mọi trang (text/ảnh có độ trong suốt, annotation Watermark, XObject dùng lại) bằng `pdf-lib`/duyệt content stream; liệt kê để người dùng chọn xóa. PDF scan → coi như ảnh, dùng inpainting theo trang |
| DOCX | Gỡ shape watermark trong header (VML/DrawingML) và ảnh nền trang |

Luôn tạo **bản mới**, không ghi đè file gốc.

---

## 11. Storage & luồng upload

### 11.1. Giao diện `StorageAdapter`

```ts
export interface StorageAdapter {
  createUpload(input: { key: string, contentType: string, size: number }): Promise<UploadTarget>   // presigned PUT hoặc multipart
  completeUpload(input: { key: string, uploadId?: string, parts?: Part[] }): Promise<ObjectMeta>
  createDownloadUrl(key: string, opts?: { ttlSec?: number, filename?: string }): Promise<string>
  head(key: string): Promise<ObjectMeta | null>
  delete(key: string): Promise<void>
  copy(from: string, to: string): Promise<void>
  list(prefix: string, cursor?: string): Promise<{ items: ObjectMeta[], next?: string }>
}
```

Ba driver: `r2` (S3 API), `supabase` (Storage, signed URL), `fs` (chỉ dev). Chọn bằng `STORAGE_DRIVER`. Cùng bộ test hợp đồng chạy cho cả ba (fs thật; r2/supabase dùng mock hoặc bucket thử nghiệm).

### 11.2. Quy ước key

```
u/{ownerId}/in/{yyyy}/{mm}/{uuid}/{safeName}
u/{ownerId}/out/{jobId}/{artifactId}/{safeName}
tmp/{jobId}/...                        # TTL ngắn
models/{name}@{version}/...            # model ONNX (đọc công khai qua CDN)
```

Tên file qua `safeName` (bỏ ký tự đường dẫn, giữ tiếng Việt có dấu ở metadata hiển thị, không ở key).

### 11.3. Luồng upload

1. Client `POST /storage/uploads` {tên, MIME, kích thước, sha256 (tùy chọn)} → server kiểm tra quyền, hạn mức, MIME allowlist → trả `UploadTarget` (presigned PUT, hoặc multipart cho file > 50 MB, phần ≥ 5 MB).
2. Client PUT thẳng lên R2/Supabase (có tiến độ, hủy được).
3. Client `POST /storage/uploads/:id/complete` → server `head` xác nhận kích thước/MIME, tạo bản ghi `files`.
4. File nhỏ chỉ xử lý trong trình duyệt có thể **bỏ qua upload** (chế độ riêng tư).

### 11.4. Dọn dẹp

- Lifecycle rule trên R2 cho prefix `tmp/` (TTL theo `FILE_TTL_HOURS`).
- Endpoint cron-safe `POST /maintenance/cleanup` (token bảo vệ) xóa file mồ côi và job hết hạn; Vercel Cron / Netlify Scheduled / Cloudflare Cron gọi nó.

---

## 12. Cơ sở dữ liệu (MongoDB + mongoose)

### 12.1. Kết nối

- Dùng `@tuanmjnh/tm-mongo` (`createMongoConnectionManager`) tiêm `mongoose.createConnection`, `maxPoolSize` 1–5 cho serverless. Kết nối trong Nitro plugin, cache toàn cục, fail-soft có cooldown.
- Model đăng ký theo connection (`conn.model(...)`) và cache để tránh `OverwriteModelError` khi hot reload.
- API khi Mongo không sẵn sàng trả `503` có mã lỗi rõ ràng; thao tác chạy hoàn toàn trong trình duyệt vẫn dùng được (chế độ ngoại tuyến một phần).

### 12.2. Collections

| Collection | Trường chính | Index |
|---|---|---|
| `ai_connections` | do `tm-ai-client` quản lý (owner, provider, baseUrl, mode, apiKeyCipher, models) | theo package |
| `jobs` | ownerId, op, status, input[], options, progress, checkpoint, error, idempotencyKey, runtime, createdAt, finishedAt, expiresAt | `{ownerId, createdAt:-1}`, unique `{ownerId, idempotencyKey}`, TTL `expiresAt` |
| `artifacts` | jobId, ownerId, fileId, kind, format, size, sha256, previewable, createdAt | `{jobId}`, `{ownerId, createdAt:-1}` |
| `files` | ownerId, key, name, mime, size, sha256, folderId, source ('upload'/'artifact'), createdAt, deletedAt | `{ownerId, folderId}`, `{key}` unique |
| `folders` | ownerId, parentId, name, root ('input'/'output') | `{ownerId, parentId}` |
| `docs` | ownerId, title, model (DocModel), profileId, version, updatedAt | `{ownerId, updatedAt:-1}` |
| `doc_versions` | docId, version, model, createdAt | `{docId, version}` |
| `style_profiles` | ownerId (null = hệ thống), baseId, content, verified, version | `{ownerId}`, `{id}` unique |
| `prompt_presets` | ownerId, task, name, content, version | `{ownerId, task}` |
| `settings` | ownerId, key, value | unique `{ownerId, key}` |
| `audit_logs` | ownerId, action, target, meta (không chứa nội dung), at | TTL theo chính sách |

Mọi truy vấn **bắt buộc** lọc theo `ownerId` qua một lớp repository, không cho handler truy vấn trần.

### 12.3. Cloudflare

Mongoose/driver trên Workers cần kiểm chứng (§16.3). Mọi truy cập DB đi qua lớp `repositories/` với interface; nếu phải đổi sang Supabase/Postgres cho Cloudflare thì chỉ thay implementation.

---

## 13. API (Nitro, tiền tố `/api/v1`)

Mọi response dạng `{ ok: true, data }` hoặc `{ ok: false, error: { code, message, details? } }`; mã lỗi ổn định (hằng số trong `shared/types/errors.ts`). Body validate bằng zod; mọi route đều xác thực owner (§15).

| Nhóm | Route | Mô tả |
|---|---|---|
| Hệ thống | `GET /health`, `GET /capabilities` | Tình trạng, thao tác khả dụng |
| AI | `GET/POST /ai/connections`, `PATCH/DELETE /ai/connections/:id`, `POST /ai/connections/:id/test`, `POST /ai/connections/:id/models/refresh` | Quản lý provider |
| AI | `POST /ai/tasks/:task` (có thể stream SSE), `POST /ai/chat` | Chạy tác vụ AI ở mode `app` |
| Storage | `POST /storage/uploads`, `POST /storage/uploads/:id/complete`, `POST /storage/download-url`, `DELETE /storage/files/:id` | Luồng §11 |
| Jobs | `POST /jobs`, `GET /jobs`, `GET /jobs/:id`, `PATCH /jobs/:id/progress`, `POST /jobs/:id/cancel`, `POST /jobs/:id/resume`, `DELETE /jobs/:id` | Vòng đời job |
| Artifacts | `GET /jobs/:id/artifacts`, `GET /artifacts/:id/url`, `GET /jobs/:id/artifacts/archive` | Kết quả, ZIP |
| Library | `GET/POST /library/folders`, `GET /library/files`, `PATCH/DELETE /library/files/:id` | Thư viện (hai root `input`/`output`) |
| Docs | `GET/POST /docs`, `GET/PUT/DELETE /docs/:id`, `GET /docs/:id/versions` | Văn bản đang soạn |
| Profiles | `GET/POST /profiles`, `GET/PUT/DELETE /profiles/:id`, `POST /profiles/:id/duplicate`, `POST /profiles/validate` | Style Profile; `validate` nhận DocModel nhỏ để kiểm tra trên server khi cần |
| Presets | `GET/POST /presets`, `PUT/DELETE /presets/:id` | Prompt preset |
| Worker | `POST /worker/convert` | Proxy sang Heavy Worker nếu cấu hình |
| Bảo trì | `POST /maintenance/cleanup` | Token bảo vệ, cho cron |

Rate limit theo owner và IP (đặc biệt `/ai/*`); idempotency cho `POST /jobs` bằng header `Idempotency-Key`.

---

## 14. Giao diện (Nuxt UI)

### 14.1. Trang

| Trang | Nội dung |
|---|---|
| Dashboard | Lưới công cụ theo nhóm (Văn bản, PDF, Ảnh, AI), tìm nhanh, job gần đây |
| `studio/[op]` | Trang thao tác dựng từ `OperationDef`: dropzone, tùy chọn (form sinh từ zod), chọn profile, chọn AI connection, nút chạy, tiến độ, kết quả |
| `editor/[id]` | Soạn thảo Tiptap + **bảng điều khiển thể thức**: danh sách `Violation`, nút Sửa/Bỏ qua, xem diff, chọn profile, xem trước trang (PDF) và xuất |
| `library` | Hai root `input`/`output`, thư mục, đổi tên, xóa mềm, xem trước |
| `activity` | Danh sách job, lọc theo trạng thái/op, artifact: **Xem trước** (trong ứng dụng) – **Tải xuống**, nút Tiếp tục/Hủy/Chạy lại |
| `profiles` | Danh sách profile, trình sửa JSON có form (lề, font, thành phần), nút "Đối chiếu pháp lý" ghi `verified` |
| `settings/ai` | Quản lý provider §9.2 |
| `settings/storage` | Trạng thái driver, kiểm tra kết nối, hạn mức |

### 14.2. Yêu cầu UX

- Tiếng Việt mặc định, chuẩn hóa thuật ngữ văn thư.
- Responsive; dùng được trên điện thoại (xử lý ảnh, xem activity).
- Tối/sáng theo hệ thống.
- Mỗi thao tác hiển thị rõ **chạy ở đâu** ("Xử lý trên máy bạn" / "Gửi lên AI: <provider>") để người dùng biết dữ liệu đi đâu.
- Lỗi hiển thị có mã và hướng xử lý; thao tác dài có nút hủy.
- Xem trước: PDF (pdf.js), ảnh, md/html (sanitize), json/csv/xlsx dạng bảng, docx qua DocModel→HTML.
- Truy cập: điều hướng bàn phím, nhãn ARIA, tương phản đủ.

---

## 15. Bảo mật & quyền sở hữu

1. **Owner scope**: mọi bản ghi có `ownerId`. Giai đoạn đầu cho phép hai chế độ cấu hình: (a) cá nhân với một phiên ẩn danh ký bằng `jose` (cookie `httpOnly`, `SameSite=Lax`), (b) đăng nhập đầy đủ khi bổ sung sau. Quyết định ghi `DECISIONS.md`; code truy cập owner chỉ qua một helper `requireOwner(event)`.
2. **Secrets**: chỉ server đọc; API key AI mã hóa bằng `AI_CONFIG_SECRET`; không log, không trả client.
3. **Upload**: allowlist MIME + kiểm tra magic bytes ở bước `complete`; giới hạn kích thước theo gói; tên file chuẩn hóa; không dùng tên người dùng làm key.
4. **Sanitize**: HTML/SVG/Markdown hiển thị phải qua sanitizer (không `v-html` nội dung thô). SVG loại script, `foreignObject`, thuộc tính `on*`.
5. **SSRF**: server không fetch URL do người dùng đưa vào, trừ `baseUrl` của AI connection; với `baseUrl` kiểm tra chặn dải IP nội bộ khi chạy trên server từ xa (trừ mode `local` chỉ chạy ở trình duyệt).
6. **CORS/CSP**: CSP chặt, cho phép WASM (`wasm-unsafe-eval`) và nguồn model; CORS API chỉ cho origin của app.
7. **Rate limit & quota** theo owner; chống lạm dụng `/ai/*`.
8. **Quyền riêng tư**: chế độ "xử lý cục bộ" mặc định cho ảnh/PDF; nội dung văn bản chỉ rời máy khi dùng AI hoặc lưu thư viện. Có nút xóa toàn bộ dữ liệu của tôi.
9. **Audit**: ghi hành động (không ghi nội dung) cho thao tác nhạy cảm: đổi AI connection, xóa file, xuất hàng loạt.
10. **Pháp lý**: cảnh báo trước khi dùng công cụ xóa watermark; ghi trong điều khoản rằng người dùng chịu trách nhiệm về quyền đối với nội dung.

---

## 16. Triển khai

### 16.1. Vercel

`NITRO_PRESET=vercel`. Hàm Node; đặt `maxDuration` cho `/ai/*`; cron cho `/maintenance/cleanup`. Không phụ thuộc `/tmp` giữa các request.

### 16.2. Netlify

`NITRO_PRESET=netlify` (hoặc `netlify-edge` nếu tương thích). Scheduled Function cho cleanup. Lưu ý timeout thấp hơn; tác vụ AI dài phải chia nhỏ hoặc stream.

### 16.3. Cloudflare (best-effort, kiểm chứng sớm)

- `NITRO_PRESET=cloudflare-pages` (hoặc `cloudflare-module`), bật `nodejs_compat`.
- **Rủi ro chính:** MongoDB/mongoose cần kết nối TCP, hỗ trợ trên Workers hạn chế và có thể không ổn định. **Spike P0 bắt buộc** (§19) trả lời: kết nối, truy vấn, và số lần kết nối lại ở tải thấp có chấp nhận được không.
- Nếu không đạt: chạy Cloudflare với implementation repository khác (Supabase/Postgres hoặc D1) cho các collection bắt buộc, hoặc đặt Vercel/Netlify làm nền tảng chính và Cloudflare chỉ phục vụ tĩnh + proxy. Ghi quyết định vào `DECISIONS.md`.
- Không dùng API Node không có trên Workers (fs, child_process…); kiểm tra bằng build thử trên preset này ở CI.

### 16.4. Heavy Worker (tùy chọn)

Một container nhỏ (Docker, chạy ở Cloud Run/Fly/VPS) với LibreOffice headless, nhận `POST /convert` có token, đọc file qua presigned URL, ghi kết quả vào R2. Chỉ bật khi có `WORKER_URL`; Capability Registry tự mở thao tác `docx→pdf (giữ layout gốc)`, `doc/xls→docx/xlsx`.

### 16.5. CI/CD

- GitHub Actions: `npm ci` + `npm run typecheck && npm run lint && npm run test && npm run build` với ma trận `NITRO_PRESET` = vercel/netlify/cloudflare-pages; thêm job `pnpm install --frozen-lockfile` + build để chắc cả hai package manager chạy được.
- Lockfile: commit `package-lock.json` và `pnpm-lock.yaml`; job CI kiểm tra không có `workspace:`/`catalog:`/git-subpath trong `package.json`.

---

## 17. Khả năng tương thích npm/pnpm

- `package.json` có `"packageManager": "pnpm@<phiên bản>"` cho local; AI Studio bỏ qua trường này và dùng npm.
- Script: `dev`, `build`, `preview`, `typecheck`, `lint`, `test`, `postinstall: nuxt prepare` — không script nào gọi trực tiếp `pnpm`.
- Không dùng `.npmrc` chứa cấu hình chỉ pnpm bắt buộc. Nếu cần `shamefully-hoist`, đảm bảo app vẫn chạy khi không có nó.
- Các dependency lõi đều phải import được dưới npm (flat `node_modules`); tránh phụ thuộc vào hành vi "strict" của pnpm hay "phantom dependency" của npm: khai báo đầy đủ mọi import trong `package.json`.

---

## 18. Kiểm thử & chất lượng

| Tầng | Công cụ | Nội dung |
|---|---|---|
| Unit | vitest | DocModel, parser, renderer, rule/auto-fix, ico/icns, StorageAdapter contract, zod schema |
| Golden | vitest + fixtures | Render docx → giải nén, so `document.xml`/`styles.xml`/`sectPr` với bản chuẩn; PDF so văn bản trích xuất + số trang; md/html snapshot |
| Round-trip | vitest | `docx→model→docx`, `md→model→md`, `xlsx→model→xlsx` giữ cấu trúc |
| Thể thức | vitest | Bộ ≥ 20 văn bản mẫu (đúng và cố ý sai) cho mỗi profile; đảm bảo validator bắt đúng lỗi, auto-fix đưa về hợp lệ |
| AI | vitest + fake adapter | Schema, retry, fallback, checkpoint, hủy; không gọi mạng thật trong CI |
| API | vitest + Nitro test | Auth/owner scope, validation, mã lỗi, idempotency |
| E2E | Playwright | Luồng: upload → chuyển đổi → kiểm tra thể thức → xuất; cấu hình AI (mock) ; xóa nền ảnh mẫu |
| Hiệu năng | script | Ảnh 20 MP, PDF 200 trang, docx 100 trang không treo giao diện (Worker), có giới hạn bộ nhớ |

Fixture tiếng Việt phải có đủ dấu, ký tự đặc biệt, bảng, danh sách nhiều cấp. Cấm commit file người dùng thật; dùng văn bản mẫu tự soạn.

Quality gates mỗi PR: typecheck, lint, test, build 3 preset, không tăng bundle client quá ngân sách (đặt ngân sách trong `docs/ARCHITECTURE.md`).

---

## 19. Lộ trình & Acceptance Criteria

### P0 — Nền tảng & spike (bắt buộc làm trước)

Việc cần làm:
1. Khởi tạo Nuxt 4, Nuxt UI, i18n, Pinia, ESLint, vitest, cấu hình runtime + zod env.
2. Cài `@tuanmjnh/tm-ai-client`, `tm-mongo`, `tm-core` **từ npm**; chạy được dưới cả npm lẫn pnpm.
3. Spike A: mongoose + `tm-mongo` + `createMongoAIConfigStore` chạy trên Vercel, Netlify và Cloudflare; ghi kết quả.
4. Spike B: presigned PUT trình duyệt → R2, rồi GET; thử multipart 60 MB.
5. Spike C: `onnxruntime-web` trong Worker nạp một model nhỏ và chạy một ảnh mẫu.
6. Spike D: `pdf-lib` + `fontkit` render đoạn tiếng Việt có đủ dấu bằng Tinos.

Acceptance: 4 spike có kết quả ghi trong `DECISIONS.md`; build 3 preset; `npm ci` và `pnpm i` đều thành công; CI xanh.

### P1 — Lõi văn bản & thể thức

1. DocModel + zod; parser/renderer cho docx, md, html, txt.
2. Capability Registry + trang `studio/[op]` chuyển đổi docx↔md↔html.
3. Style Profile `vn-nd30-2020` (nạp từ nguyên văn, `verified:false`), validator, auto-fix, renderer docx theo profile.
4. Render PDF từ DocModel (font Việt).
5. Editor Tiptap + bảng điều khiển thể thức.

Acceptance: bộ mẫu thể thức đạt; docx xuất ra mở bằng Word không lỗi và đúng lề/font (test XML); PDF hiển thị đủ dấu; golden và round-trip xanh.

### P2 — AI & provider

1. `settings/ai`: connection (cloud, Ollama mode `local`, freellmapi), test, discovery, fallback.
2. Tác vụ `classify-doc`, `extract-vn-fields`, `structure-text`, `review-style`, `rewrite-selection`.
3. PDF text → DocModel (`pdfjs` + AI); OCR vision (§9.4).
4. Job + checkpoint + resume + hủy; Activity.

Acceptance: mất kết nối giữa chừng rồi **Tiếp tục** được; connection `local` bị từ chối chạy trên server; key không xuất hiện trong network tab/log; test AI với fake adapter xanh.

### P3 — Công cụ ảnh/icon

1. Chuyển đổi định dạng ảnh, ICO/ICNS/SVG, hàng loạt + ZIP.
2. Xóa nền (chroma + AI cục bộ) và công cụ tinh chỉnh.
3. Xóa watermark ảnh (inpaint) và PDF/DOCX.

Acceptance: ảnh 20 MP xử lý không treo UI; chỉ hiển thị định dạng đích trình duyệt encode được; model tải/cache/xóa được; không file nào rời máy khi chưa đồng ý.

### P4 — Excel, PDF utilities, thư viện

1. xlsx/csv ↔ DocModel (bảng), csv/json/xml chuyển đổi, PDF split/merge/rotate/stamp/nén.
2. Library hai root, thư mục, xóa mềm; Activity artifact xem trước/tải.
3. Cleanup/cron, lifecycle R2, hạn mức.

Acceptance: mọi cạnh `available:true` có test thực; thư viện không truy cập chéo owner; cleanup chạy đúng.

### P5 — Hoàn thiện

1. Profile `vn-dang-05hd-2026`, `vn-van-ban-hop-nhat` và trình sửa profile tùy biến.
2. Heavy Worker (tùy chọn), tối ưu bundle, a11y, tài liệu người dùng, e2e đầy đủ.
3. Đối chiếu pháp lý với người có thẩm quyền, chuyển `verified:true`.

Acceptance: toàn bộ §0.2 đạt; Cloudflare theo kết luận spike đã ghi.

---

## 20. Tái sử dụng từ `tm-tools` (không sao chép mù quáng)

| Có thể tham khảo/chuyển thể | Lý do |
|---|---|
| `server/modules/document/r2-storage.ts` | Logic multipart/presigned R2; viết lại theo `StorageAdapter` |
| `server/modules/image/{ico,icns,matte,watermark,regions}.ts` | Thuật toán ảnh; chuyển sang thuần JS/Uint8Array, bỏ phụ thuộc native |
| `server/modules/pdf/*` (merge, images-to-pdf, inspect) | Ý tưởng; chuyển sang chạy ở trình duyệt với `pdf-lib` |
| `docs/document-studio/*` | Hợp đồng định dạng, Activity artifact triad, retention |
| Tiptap setup trong `app/` | Cấu hình editor |

**Không mang theo:** Electron, SQLite/Drizzle/Postgres, đường dẫn tuyệt đối filesystem, `@napi-rs/canvas`, `pdf-to-img`, mô hình thư mục legacy, cơ chế migrate dữ liệu legacy (bản mới không cần).

---

## 21. Rủi ro & quyết định mở

| # | Vấn đề | Hướng xử lý |
|---|---|---|
| R1 | Mongoose trên Cloudflare Workers | Spike P0-A; phương án repository thay thế (§12.3, §16.3) |
| R2 | `tm-ai-client` chưa chắc hỗ trợ vision | §9.4: mở rộng package hoặc adapter riêng |
| R3 | Giữ layout khi chuyển PDF → docx | Không hứa giữ pixel; dùng DocModel + AI; hiển thị độ tin cậy; cho phép sửa trong editor |
| R4 | docx bất kỳ → PDF giữ layout | Cần Heavy Worker; không có thì dùng đường DocModel và nói rõ giới hạn |
| R5 | Số liệu thể thức sai/đã đổi | `verified:false` mặc định; đối chiếu nguyên văn; profile có `version`, `legalBasis` |
| R6 | Model xóa nền nặng | Chọn model nhỏ, lazy-load, cache; đo chất lượng trước khi chốt |
| R7 | Xóa watermark có thể vi phạm quyền | Cảnh báo, điều khoản, luôn tạo bản sao |
| R8 | Giới hạn serverless với AI dài | Chia nhỏ, stream, checkpoint, fallback provider |
| R9 | Auth chưa chốt | Bắt đầu bằng phiên ẩn danh, tách `requireOwner` để nâng cấp sau |
| R10 | Local AI bị CORS chặn | Hướng dẫn cấu hình Ollama; kiểm tra và báo lỗi rõ trong nút Test |

**Quyết định cần con người xác nhận trước P1:** (1) có dùng Heavy Worker không; (2) mô hình auth giai đoạn đầu; (3) nguồn văn bản pháp lý chính thức để nạp profile; (4) giới hạn dung lượng/hạn mức mặc định; (5) model xóa nền được chọn.

---

## Phụ lục A — Quy ước mã & lỗi

- TypeScript `strict`, không `any` ngầm; tên file `kebab-case`, kiểu `PascalCase`.
- Hàm engine **thuần** (không I/O, không đọc global) để chạy ở client, server, worker và test.
- Mã lỗi dạng `DOMAIN_REASON` (ví dụ `STORAGE_NOT_CONFIGURED`, `AI_NO_KEY`, `DOC_PARSE_FAILED`, `PROFILE_RULE_INVALID`).
- Commit theo Conventional Commits; mỗi phase có changelog trong `docs/`.

## Phụ lục B — Thuật ngữ

| Thuật ngữ | Ý nghĩa |
|---|---|
| DocModel | Mô hình văn bản trung gian dạng JSON |
| Style Profile | Bộ luật thể thức, có thể sửa/nhân bản |
| Capability | Khả năng thực sự chạy được trong cấu hình hiện tại |
| Executor | Hàm thực thi một operation ở một runtime |
| Artifact | File kết quả của một job |
| Runtime | `browser`, `server`, `worker` |
| Provider/Connection | Nhà cung cấp AI / một cấu hình kết nối cụ thể |

## Phụ lục C — Mẫu prompt tác vụ `extract-vn-fields` (tham khảo)

```text
Bạn là trợ lý văn thư. Từ phần đầu văn bản dưới đây, trích các trường thể thức.
Chỉ dùng thông tin có trong văn bản. Trường không có thì để null. Không suy diễn.
Trả về DUY NHẤT một JSON đúng schema, không kèm giải thích.

Schema: {
  "tenCoQuanChuQuan": string|null, "tenCoQuan": string|null, "soKyHieu": string|null,
  "diaDanh": string|null, "ngayThangNam": "YYYY-MM-DD"|null, "tenLoai": string|null,
  "trichYeu": string|null, "docType": string|null, "confidence": number (0..1)
}

<van_ban>
{{TEXT}}
</van_ban>
```
