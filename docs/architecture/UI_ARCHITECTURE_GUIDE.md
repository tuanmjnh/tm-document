# UI Architecture & Multi-Deploy Standards (AI-Ready Reference)

Tài liệu chuẩn hóa kiến trúc UI, Layout, Form, Overlays và Multi-Cloud Deploy được đúc kết từ **TM Document** để AI (hoặc lập trình viên) áp dụng nhanh cho các ứng dụng Next.js mới.

---

## 1. Multi-Environment Package Manager & Multi-Cloud Deploy

### 1.1 Hỗ trợ song song `pnpm` (Local) & `npm` (Google AI Studio)
- **`.npmrc`**:
  ```ini
  shamefully-hoist=true
  strict-peer-dependencies=false
  legacy-peer-deps=true
  ```
- **`pnpm-workspace.yaml`**: Khai báo rõ `allowBuilds` (không để placeholder `set this to true or false`):
  ```yaml
  allowBuilds:
    '@tailwindcss/oxide': true
    esbuild: true
    protobufjs: true
    re2: true
    workerd: true
  ```
- **`.gitignore`**: Bỏ qua toàn bộ lockfile (`bun.lock`, `bun.lockb`, `pnpm-lock.yaml`, `package-lock.json`) và thư mục build (`.next/`, `.open-next/`, `.wrangler/`, `.vercel/`, `.netlify/`, `*.tsbuildinfo`) để không xung đột khi đồng bộ giữa máy local (`pnpm`) và AI Studio (`npm`).

### 1.2 Cấu hình `next.config.ts` cho Google AI Studio & Multi-Deploy
- Khai báo `allowedDevOrigins` gồm `*.run.app`, `*.googleusercontent.com`, `*.usercontent.goog`, `*.aistudio.google.com`, `aistudio.google.com`, `localhost`, `127.0.0.1`.
- Khai báo `headers()` với `Content-Security-Policy: frame-ancestors 'self' https://aistudio.google.com https://*.google.com https://*.googleusercontent.com https://*.usercontent.goog https://*.run.app http://localhost:* http://127.0.0.1:*;`.
- **Không** đặt `output: 'standalone'` trong `next.config.ts` để tương thích đồng thời với `next start`, Vercel, Netlify, Cloudflare OpenNext và tránh lỗi symlink `.pnpm` trên Windows.

### 1.3 Cấu hình Deploy đa nền tảng
- **Netlify** (`netlify.toml`): `command = "npm run build"`, `publish = ".next"`, `NODE_VERSION = "20"`, plugin `@netlify/plugin-nextjs`.
- **Vercel** (`vercel.json`): `"framework": "nextjs"`.
- **Cloudflare Workers** (`open-next.config.ts` + `wrangler.jsonc`): Dùng `@opennextjs/cloudflare` (`defineCloudflareConfig()`), `compatibility_flags: ["nodejs_compat"]`, scripts `pages:build`, `cf-build`, `preview`, `deploy`.
- **ESLint** (`eslint.config.mjs`): Dùng `globalIgnores(['.next/**', '.open-next/**', 'dist/**', 'build/**', 'node_modules/**', 'next-env.d.ts'])`.

---

## 2. Design System: Linear Flat Glassmorphism & Bento UI

### 2.1 Nguyên tắc thị giác (Dark & Light Mode)
- **Viền siêu mảnh 1px**:
  - Light mode: `border: 1px solid rgba(15, 23, 42, 0.07)` (`border-slate-200/80`)
  - Dark mode: `border: 1px solid rgba(255, 255, 255, 0.065)` (`dark:border-white/[0.065]`)
- **Bo góc gần vuông**: Dùng `rounded-md` (6px) cho button/input/item và `rounded-lg` (8px) cho Bento card/Modal/Popover. Tránh dùng `rounded-2xl` / `rounded-full` cho card & button hành động chính.
- **Nút bấm (Buttons) — KHÔNG dùng bold**:
  - Toàn bộ nút (`Button`, `CompactButton`, action `<button>`) dùng `font-normal` (`400`), **không** dùng `font-bold`, `font-semibold` hay `font-medium` để giữ nét thanh thoát kiểu Linear.
  - Kích thước chuẩn: `xs` (`h-6 px-2 text-[11px]`), `sm` (`h-7 px-2.5 text-xs`), `md` (`h-8 px-3 text-xs`), `icon` (`h-7 w-7`).
- **Padding & Khoảng cách chuẩn**:
  - Main viewport container: `px-4 pt-4 pb-24 sm:px-6 sm:py-5 lg:px-8 lg:pb-6` (`max-w-[1600px]`).
  - `BentoCard`: `p-4 sm:p-5` (card chính/hero có thể dùng `p-5 sm:p-6`), header khi `noPadding` dùng `px-4 pt-3.5 pb-2.5`.
  - Khoảng cách Bento grid: `gap-3.5` hoặc `gap-4`.
- **Glass Tokens** (`app/globals.css`): `.glass-surface`, `.glass-bar`, `.glass-overlay`.
- **Flat Glass Button CSS Classes** (`app/globals.css`): Sử dụng trực tiếp hoặc qua `Button` / `CompactButton`:
  - `.btn-glass`: Nút mặc định nền kính mờ, viền 1px mảnh (`rgba(15,23,42,0.085)` Light / `rgba(255,255,255,0.085)` Dark), `backdrop-filter: blur(12px)`, `font-weight: 400`, `border-radius: 0.375rem`.
  - `.btn-glass-primary`: Nút chính xanh kính mờ (`rgba(37,99,235,0.24)` + viền `rgba(59,130,246,0.45)` ở Dark Mode).
  - `.btn-glass-danger`: Nút cảnh báo/xóa đỏ kính mờ.
  - `.btn-glass-ghost`: Nút trong suốt hover nhẹ.

### 2.2 Kiểu chữ chuẩn mực & cân đối cho Tiếng Việt (`vi`) & Tiếng Anh (`en`)
- **UI Sans**: `Be_Vietnam_Pro` (`subsets: ['latin', 'vietnamese']`, weights `400, 500, 600, 700`) — dấu tiếng Việt rõ, chiều cao ký tự cân đối với tiếng Anh.
- **Mono / Số liệu**: `JetBrains_Mono` (`font-mono-tabular` + `tabular-nums`).
- **Tài liệu hành chính** (nếu có): `Lora`.
- **Thang Typography chuẩn (nhỏ gọn, cân đối, hạn chế bold)**:
  - **App Brand / Header (`TM Document`)**: `text-xs sm:text-sm font-medium tracking-tight` (breadcrumb phụ `text-xs font-normal`).
  - **Hero `h1`**: `text-base sm:text-lg font-medium tracking-tight`.
  - **Page `h1` (`PageHeader`)**: `text-sm sm:text-base font-medium tracking-tight`, subtitle `text-xs text-slate-500 dark:text-slate-400`.
  - **Section `h2`**: `text-xs sm:text-sm font-medium`.
  - **Card `h3`**: `text-xs font-medium`.
  - **Stat / Metric numbers**: `text-base font-medium font-mono-tabular`.
  - **Body / Form / Button**: `text-xs font-normal`.

---

## 3. Cấu trúc Layout, Scroll Độc Lập & `min-h-0`

### 3.1 Shell cố định chiều cao màn hình & Custom Scrollbar
- Root container: `h-dvh overflow-hidden flex`.
- **`<html>` smooth scroll**: Luôn khai báo `data-scroll-behavior="smooth"` trên thẻ `<html>` trong `app/layout.tsx` để tương thích Next.js 15+.
- **Custom Scrollbar (`app/globals.css`)**:
  ```css
  ::-webkit-scrollbar {
    width: 6px;
    height: 6px;
  }
  ::-webkit-scrollbar-track {
    background: transparent;
  }
  ::-webkit-scrollbar-thumb {
    background: rgba(148, 163, 184, 0.35);
    border-radius: 9999px;
  }
  ::-webkit-scrollbar-thumb:hover {
    background: rgba(100, 116, 139, 0.55);
  }
  ```
- **Sidebar (`aside`)**: `hidden lg:flex lg:w-60 lg:shrink-0 lg:flex-col h-full min-h-0 glass-bar border-r`
  - Brand Header: `shrink-0`
  - Nav list: `flex-1 min-h-0 overflow-y-auto` (scroll riêng cho sidebar)
  - Footer: `shrink-0`
- **Main Column**: `flex flex-1 flex-col min-w-0 min-h-0 h-full`
  - Top Header: `shrink-0 h-12`
  - Main Viewport: `flex-1 min-h-0 overflow-y-auto` (scroll riêng cho content)
  - Container nội dung rộng: `mx-auto w-full max-w-[1600px] min-h-full flex flex-col`

### 3.2 BasePage & Components tái sử dụng (`components/ui/BasePage.tsx`)
- `BasePage`: Wrapper `flex flex-col min-h-0 w-full gap-3.5` (hỗ trợ `fillHeight` cho editor/split-pane).
- `PageHeader`: `shrink-0` gồm `eyebrow`, `title`, `subtitle`, `actions`, `bottomSlot`.
- `BentoCard`: Card Bento Glassmorphism chuẩn (`rounded-lg`, `min-h-0`), hỗ trợ `title`, `subtitle`, `actions`, `noPadding`.
- `CompactButton`: Nút chuẩn hóa các variant `primary | secondary | ghost | danger` và size `xs | sm | md`.

---

## 4. Form Controls có đếm ký tự & giới hạn (`components/ui/FormControls.tsx`)

Mọi `<input>` và `<textarea>` nhập liệu nên dùng `TextInput` / `TextArea`:
- Luôn truyền `maxLength` phù hợp (vd: `80` cho search/tên, `200` cho tiêu đề, `300` cho URL, `2000–10000` cho textarea).
- Tự động hiển thị `CharCounter` (`current / max`), đổi màu `amber` khi ≥ 85% và `red` khi đạt 100%.

---

## 5. Radix UI Primitives, Portal Overlays & `ConfirmModal` (`components/ui/`)

### 5.1 Sử dụng thư viện UI dựng sẵn (Radix UI + Sonner + CVA)
Cài đặt sẵn bộ primitives chuẩn (tham khảo `tm-admin`):
- `@radix-ui/react-dialog` (`components/ui/dialog.tsx`): nền tảng cho `Modal` và `Slideover`.
- `@radix-ui/react-popover` (`components/ui/popover.tsx`): nền tảng cho `Popover` và `ModelSelector`.
- `@radix-ui/react-dropdown-menu` (`components/ui/dropdown-menu.tsx`): nền tảng cho `DropdownActions`.
- `@radix-ui/react-select` (`components/ui/select.tsx`): Select dropdown có Portal chống kẹt `z-index`.
- `@radix-ui/react-tabs` (`components/ui/tabs.tsx`), `@radix-ui/react-switch` (`components/ui/switch.tsx`).
- `class-variance-authority` (`components/ui/button.tsx`) và `sonner` (`<Toaster />` trong `app/layout.tsx`).

### 5.2 Chống lỗi `z-index` / cắt góc trong Bento Card
- **Không** đặt dropdown/popover/select bằng `position: absolute` bên trong card có `backdrop-blur` hoặc `overflow-hidden` vì `backdrop-filter` tạo stacking context mới làm menu bị chìm dưới card khác.
- Mọi overlay trong `components/ui/Overlays.tsx` đều dùng Radix Portal (`z-[100]`–`z-[120]`) với collision padding tự động lật hướng khi chạm mép màn hình, hỗ trợ focus-trap, `Escape` và click-outside chuẩn accessibility.

### 5.2 `ConfirmModal` cho mọi hành động cần xác thực
Dùng `ConfirmModal` thay cho `window.confirm` hoặc tự viết `Modal` lặp lại:
- Hỗ trợ sẵn 5 `variant` kèm icon và màu nút tương ứng:
  - `'danger'`: Icon `Trash2` + nút đỏ (xóa dữ liệu, xóa bản ghi).
  - `'warning'`: Icon `AlertTriangle` + nút vàng hổ phách (reset cache, thao tác rủi ro).
  - `'info'`: Icon `Info` + nút xanh dương.
  - `'success'`: Icon `CheckCircle2` + nút xanh ngọc.
  - `'question'`: Icon `HelpCircle` + nút xanh dương.
- Tự động quản lý trạng thái `loading` (hiện spinner `Loader2` và khóa nút khi `onConfirm` trả về `Promise`).

---

## 6. URL-Based Routing (F5 giữ nguyên trang)

- Không chỉ đổi view bằng `useState` tại `/`.
- Định nghĩa route động `app/[view]/page.tsx` (kèm `generateStaticParams` và `app/not-found.tsx`) ánh xạ trực tiếp các phân hệ (`/`, `/editor`, `/convert`, `/pdf`, `/image`, `/library`, `/profiles`, `/settings`).
- Khi chuyển trang, dùng `router.push(...)` và đồng bộ `searchParams` (`?docId=...`, `?tab=...`) để người dùng nhấn **F5** vẫn giữ đúng trang và tab đang làm việc.

---

## 7. App Version, Google Cloud Console Legal Pages & Markdown Docs

### 7.1 Hiển thị Version dưới Title App
- Import trực tiếp pkg from '@/package.json' (esolveJsonModule: true trong 	sconfig.json) và hiển thị {pkg.version} ngay dưới tên ứng dụng trong Sidebar (	ext-[10px] font-mono-tabular text-slate-400).

### 7.2 Trang pháp lý cho Google Cloud Console (/privacy, /terms)
- Lưu nguồn Markdown tại docs/legal/privacy.md và docs/legal/terms.md.
- Trang pp/privacy/page.tsx và pp/terms/page.tsx là Static Server Components đọc .md qua lib/docs/markdown-loader.ts (marked) và render bằng MarkdownArticlePage (@tailwindcss/typography prose).
- Gắn link công khai /privacy và /terms ở footer sidebar của trang chủ / để đáp ứng kiểm duyệt OAuth Consent Screen trên Google Cloud Console.

### 7.3 Trang Hướng dẫn sử dụng từ thư mục docs/guide/ (/guide, /guide/[slug])
- Chia thư mục docs/ thành docs/architecture/, docs/guide/, docs/legal/.
- Các chương hướng dẫn đặt tại docs/guide/01-*.md,  2-*.md, ...
- pp/guide/page.tsx và pp/guide/[slug]/page.tsx (dùng generateStaticParams()) tự động đọc toàn bộ file .md, tạo mục lục sidebar và prerender tĩnh khi build.
