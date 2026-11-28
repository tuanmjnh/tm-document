# AGENTS.md — Quy chuẩn bắt buộc cho dự án TM Document

Mọi AI coding agent khi làm việc trên dự án này **BẮT BUỘC** tuân thủ đầy đủ kiến trúc UI, Layout, Form, Overlays và Multi-Cloud Deploy được quy định trong:

- [docs/architecture/UI_ARCHITECTURE_GUIDE.md](docs/architecture/UI_ARCHITECTURE_GUIDE.md)

## Tóm tắt luật cốt lõi (Mandatory Rules)

1. **Nút bấm (Buttons) — Cấu hình tập trung**:
   - **BẮT BUỘC** dùng component `Button` (`components/ui/button.tsx`), `CompactButton` (`components/ui/BasePage.tsx`) hoặc trực tiếp các class `.btn-glass`, `.btn-glass-primary`, `.btn-glass-danger`, `.btn-glass-ghost` trong `app/globals.css`.
   - **KHÔNG** tự viết nút với `bg-blue-600`, `bg-slate-900`, `rounded-xl`, `font-bold`, `font-semibold`, `font-medium`. Toàn bộ nút dùng `font-weight: 400` (`font-normal`), bo góc gần vuông (`0.375rem` / `rounded-md`), chiều cao `h-7` hoặc `h-8`.
2. **Typography & Padding chuẩn**:
   - Font UI: `Be Vietnam Pro` (`vi` + `en`), số liệu/mã: `JetBrains Mono` (`font-mono-tabular`).
   - App Brand Header: `text-xs sm:text-sm font-medium` + `v{pkg.version}` bên dưới.
   - Hero `h1`: `text-base sm:text-lg font-medium`; Page `h1`: `text-sm sm:text-base font-medium`; Section `h2`: `text-xs sm:text-sm font-medium`; Card `h3`: `text-xs font-medium`.
   - Padding BentoCard: `p-4 sm:p-5` (Hero `p-5 sm:p-6`), luôn truyền flex layout (`justify-between gap-*`) vào `bodyClassName` của `BentoCard`, không truyền vào `className`.
3. **Layout, Scroll & Custom Scrollbar**:
   - Shell dùng `h-dvh overflow-hidden flex`, sidebar & content scroll độc lập với `min-h-0`, body rộng `max-w-[1600px]`.
   - `<html>` luôn có `data-scroll-behavior="smooth"`, sử dụng custom scrollbar mảnh (`6px`) trong `app/globals.css`.
4. **Form Controls, Select & Overlays**:
   - Mọi `<input>`/`<textarea>` nhập liệu dùng `TextInput` / `TextArea` (`components/ui/FormControls.tsx`) có `maxLength` và bộ đếm ký tự.
   - Mọi `<select>` dùng `AppSelect` (`components/ui/select.tsx`, Radix Select + Portal), **không** dùng thẻ `<select>` native.
   - Mọi `Modal`, `Slideover`, `Popover`, `DropdownActions`, `ConfirmModal` dùng Radix UI Portal (`components/ui/Overlays.tsx`), không dùng `position: absolute` gây kẹt `z-index`.
   - Mọi hành động cần xác nhận dùng `ConfirmModal` (có sẵn icon theo `variant`).
5. **Routing, Docs & Multi-Deploy**:
   - Mỗi phân hệ có route URL riêng (`/editor`, `/convert`, `/settings`, `/guide`, `/privacy`, `/terms`) để F5 giữ nguyên trang.
   - Không đặt `output: 'standalone'` hoặc `transpilePackages: ['motion']` trong `next.config.ts`.
