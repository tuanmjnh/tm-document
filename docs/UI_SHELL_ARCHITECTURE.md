# TM Studio Adaptive UI Shell Architecture (Desktop & Mobile)

Tài liệu đặc tả cấu trúc giao diện tổng thể (**AppShell**, **Header**, **3-Mode Sidebar + Hover Flyout**, **Layered Content Width**, **Quick Settings SlideOver**, **One-Hand Mobile Bottom Bar & Bottom Sheets**) được áp dụng trong `tm-studio-gemini`, làm chuẩn thiết kế cho các ứng dụng web/PWA khác trong hệ sinh thái (`tm-document`, `tm-admin`, v.v.).

---

## 1. Tổng quan Bố cục (Viewport Layout)

Ứng dụng sử dụng shell toàn màn hình `h-[100dvh] w-full overflow-hidden flex` với breakpoint phân tách chính tại **`lg` (`1024px`)**:

- **Desktop (`>= 1024px`):** Sidebar trái (3 chế độ) + cột chính gồm Header toàn cục phía trên và vùng Viewport cuộn độc lập bên dưới (`main`).
- **Mobile / Tablet (`< 1024px`):** Ẩn hoàn toàn Sidebar trái, loại bỏ nút Hamburger khỏi Header trên cùng; điều hướng và thao tác trang được đưa xuống **Bottom Bar tối ưu dùng một tay** kèm **Bottom Sheet** trượt từ dưới lên.

```mermaid
flowchart LR
  Shell["Studio Shell (h-100dvh, overflow-hidden)"]
  Shell --> Sidebar["Desktop Sidebar (lg+ only, 3 modes)"]
  Shell --> Col["Main Column (flex-1 min-w-0 flex-col)"]
  Col --> Header["Global Header (h-14, 2-line Title + Desc)"]
  Col --> Viewport["Main Viewport (min-h-0 flex-1 overflow-x-hidden)"]
  Col --> MobileBar["Mobile Bottom Bar (lt lg, pb-safe, 1-hand L/R)"]
  Shell --> Overlays["QuickSettings SlideOver / Auth Modal / MobileBottomSheets"]
```

---

## 2. Cấu trúc Header Toàn cục (`<header>`)

Header có chiều cao cố định **`h-14` (`56px`)**, chia thành **2 vùng** (`justify-between gap-2 px-3 sm:px-4`):

### 2.1. Bên trái — Định danh trang (2 dòng)
- **Không** đặt nút Hamburger Menu ở góc trái mobile (`lg:hidden`).
- Khi Desktop đang ở chế độ Sidebar **Ẩn hoàn toàn (`hidden`)**, hiển thị duy nhất nút `PanelLeft` (`hidden lg:flex`, shortcut `Ctrl+B`) để mở lại Sidebar.
- **Vùng Tiêu đề + Mô tả (`min-w-0 flex-1`):**
  1. **Dòng 1 (`<h1>`):** Tên trang (`titles.<view>`), `truncate` tối đa 1 dòng. Trên màn hình `md+` có thể kèm chip dự án đang mở / tập phim (`hidden md:flex`).
  2. **Dòng 2 (`<p>`):** Mô tả ngắn gọn của trang (`viewDescriptions.<view>`), font `11px`, `truncate` 1 dòng trên cả mobile lẫn desktop.

### 2.2. Bên phải — Cụm công cụ & Tài khoản (ngoài cùng bên phải)
- **Loại bỏ khỏi Header:**
  - Nút `Export` (thuộc ngữ cảnh từng trang, chuyển vào Page Actions / Bottom Sheet).
  - Nút pill `Connected` / trạng thái MCP dài (chuyển chi tiết vào Quick Settings SlideOver).
  - Nút chọn ngôn ngữ Globe & PWA Install riêng lẻ (đưa vào Quick Settings SlideOver để giải phóng không gian cho tiêu đề trên mobile).
- **Thành phần giữ lại (theo thứ tự từ trái sang phải):**
  1. Cảnh báo ngữ cảnh nếu có (`Stale Gates`, `Rendering %`).
  2. Công cụ nhanh Desktop/Tablet (`Search Ctrl+K`, `Shortcuts ?`, `Activity`, `AI Director`, `Undo/Redo/Save` khi đang mở dự án — ẩn gọn ở `< sm` hoặc `< md` để mobile không bị chật).
  3. **Nút Quick Settings (`<Settings />`):** luôn hiển thị ở mọi kích thước màn hình, có **chấm trạng thái MCP** ở góc trên phải icon:
     - Xanh lá (`bg-emerald-400`): Kết nối tốt.
     - Xanh dương nhấp nháy (`bg-sky-400 animate-pulse`): Đang thực thi tác vụ MCP.
     - Đỏ (`bg-red-500`): Mất kết nối / cần kiểm tra lại.
  4. **Nút Tài khoản Google / Avatar (ngoài cùng bên phải):** luôn hiển thị trên cả Desktop & Mobile (`rounded-full`):
     - Chưa đăng nhập: icon `UserRound`.
     - Đã đăng nhập: ảnh đại diện Google (`photoURL` hoặc chữ cái đầu) + chấm xanh ở góc dưới phải.

---

## 3. Sidebar Điều hướng 3 Chế độ (Desktop `lg+`) & Hover Flyout Popover

Cài đặt được lưu persistent tại `localStorage` (`tm_studio_ui_prefs_v1` -> `sidebarMode`), chu kỳ chuyển đổi qua nút trên sidebar hoặc phím tắt `Ctrl+B`:

| Chế độ (`SidebarMode`) | Chiều rộng | Hiển thị trên Desktop | Hành vi tương tác |
| --- | --- | --- | --- |
| `expanded` | `244px` | Logo + tên app + tiêu đề nhóm + đầy đủ icon & nhãn từng route + badge đếm | Cuộn dọc tự do khi nhiều route |
| `rail` (Icon-only) | `60px` | Logo đầu rail + nút Search nhanh (`Ctrl+K`) + **1 icon đại diện cho mỗi nhóm** điều hướng + chấm thông báo | **Hover / Focus icon nhóm** mở **Floating Flyout Popover** (`position: fixed`) sang bên phải (`left: rect.right + 8px`), hiển thị tên nhóm và danh sách toàn bộ route con |
| `hidden` | `0px` (không render `<aside>`) | Giải phóng 100% bề ngang cho nội dung chính (Timeline, Canvas) | Nút `PanelLeft` ở góc trái Header (`lg+`), `Ctrl+B`, hoặc Quick Settings để khôi phục |

### Quy chuẩn kỹ thuật cho Hover Flyout Popover (trong chế độ `rail`)
- **Không** dùng `position: absolute` bên trong thẻ `<nav className="overflow-y-auto">` vì sẽ bị `overflow` cắt mất theo chiều ngang. Phải đo `getBoundingClientRect()` và render theo **`position: fixed; z-index: 50`**.
- **Chống tràn cạnh dưới màn hình:** Tính `clampedTop = Math.max(8, Math.min(rect.top, window.innerHeight - estimatedHeight - 12))`.
- **Chống nhấp nháy khi rê chuột:** Dùng debounce timer đóng (`~130ms`) khi `onMouseLeave` khỏi icon rail, và `clearTimeout` ngay khi `onMouseEnter` vào khối popover.

---

## 4. Hệ thống Max-Width theo Tầng cho Màn hình Lớn (`ContentWidthMode`)

Không bỏ hoàn toàn giới hạn độ rộng gây khó đọc văn bản trên màn hình 2K/4K, thay vào đó áp dụng 2 biến CSS gắn trên root shell (`--studio-page-max-w` và `--studio-prose-max-w`):

| Chế độ (`ContentWidthMode`) | Trang Dashboard / Grid / Bảng (`--studio-page-max-w`) | Trang Form / Duyệt / Đọc (`--studio-prose-max-w`) |
| --- | --- | --- |
| `standard` (Chuẩn) | `1280px` | `1024px` |
| `wide` (Rộng — **Mặc định**) | `1800px` | `1280px` |
| `full` (Toàn màn hình) | `100%` | `100%` |

- Các trang workspace toàn màn hình (Timeline Editor, AI Cut, Compositions, Voice Studio) luôn bung hết vùng viewport sẵn có.
- Tất cả view con sử dụng `w-full min-w-0 max-w-[var(--studio-page-max-w,1800px)]` (hoặc `--studio-prose-max-w`).

---

## 5. Chống tràn ngang trên Mobile (`Zero Horizontal Overflow`)

Để đảm bảo mọi màn hình `320px–430px` không bao giờ bị lệch trái/phải hoặc xuất hiện thanh cuộn ngang toàn trang:

1. **Container Viewport (`AppShell`):**
   - `<main className="relative flex min-h-0 w-full flex-1 overflow-hidden">`
   - Lớp bọc `{children}` luôn có `h-full w-full min-w-0 flex-1 overflow-x-hidden overflow-y-hidden`.
2. **Container cuộn của từng Page View:**
   - Mọi vùng cuộn dọc (`overflow-y-auto`) **bắt buộc** đi kèm **`min-w-0 overflow-x-hidden`** (tránh đặc tính CSS mặc định biến `overflow-x: visible` thành `overflow-x: auto` khi đặt `overflow-y: auto`).
   - Padding responsive: `p-3.5 sm:p-6` thay cho `p-6` cố định.
3. **Flex & CSS Grid Children:**
   - Mọi cột CSS Grid (`lg:col-span-*`, `md:col-span-*`) **phải** có `min-w-0` (vì grid item mặc định có `min-width: auto`).
   - Cụm tab nhiều nút hoặc nhóm nút `whitespace-nowrap` phải bọc `flex-wrap max-w-full min-w-0` hoặc `overflow-x-auto no-scrollbar max-w-full`.
   - Ô tìm kiếm không dùng `min-w-[240px]` cứng trên mobile mà dùng `w-full min-w-0 sm:w-auto sm:min-w-[240px]`.
   - **Không dùng `<table>` HTML thô:** Mọi danh sách/bảng dữ liệu đều bắt buộc sử dụng **`StudioGridList` (`StudioDataTable.tsx`)** theo chuẩn `tm-admin/GridList` — hiển thị CSS Grid rows trên desktop (`viewMode === 'list'`), lưới **Card responsive** trên mobile (`< breakpoint`) và ở chế độ `viewMode === 'grid'`, kèm `StudioViewModeToggle` (`List` / `LayoutGrid`) và `StudioModal` xem chi tiết dòng.
   - **Header card có cụm nút thao tác:** Bắt buộc dùng `flex-col gap-3 lg:flex-row lg:items-start lg:justify-between` (tránh đặt `min-w-0 flex-1` cạnh `shrink-0` trong `flex-wrap` gây bóp chữ thành cột dọc hẹp trên mobile).

---

## 6. Mobile Bottom Bar Tối ưu Một Tay & Bottom Sheets (`< 1024px`)

Thanh điều hướng dưới cùng gắn `pb-safe` (`padding-bottom: env(safe-area-inset-bottom, 0px)`). Hỗ trợ đảo bố cục **Tay trái (`left` — mặc định)** và **Tay phải (`right`)** bằng `flex-row` / `flex-row-reverse`:

```text
Tay trái (mặc định):
[ ☰ Menu ] [ Trang chủ ] [ AI Studio ] [ Timeline ]  |  [ Action chính / ⋯ Thao tác ]

Tay phải (đảo chiều):
[ Action chính / ⋯ Thao tác ]  |  [ Timeline ] [ AI Studio ] [ Trang chủ ] [ ☰ Menu ]
```

1. **Cụm điều hướng tối giản (tối đa 4 nút):**
   - Nút đầu tiên luôn là **`☰ Menu`**: mở **Navigation Bottom Sheet** (`MobileBottomSheet`) hiển thị đầy đủ tất cả phân hệ theo lưới 2 cột dễ bấm bằng ngón cái, kèm thao tác nhanh (Undo/Redo, Save).
   - **Tối ưu đóng/quay lại bằng ngón cái ngay dưới đáy Bottom Sheet:**
     - **Không** đặt nút `X` đóng ở góc trên phải của `MobileBottomSheet` (`showHeaderClose = false`), vì vị trí trên cao khó với khi cầm một tay trên màn hình lớn.
     - Đưa nút **Back (`ArrowLeft`)** xuống thanh footer dưới cùng của Bottom Sheet, đặt ngay **trước nút Đăng nhập Google** (và tự động đảo chiều/căn lề theo `mobileHandMode` `left` / `right`): `[ ← ] [ Đăng nhập Google ] [ Cài đặt ]` ở tay trái, hoặc `[ Cài đặt ] [ Đăng nhập Google ] [ → ]` ở tay phải.
   - 3 tab tần suất cao nhất kế bên: `Trang chủ`, `AI Studio`, `Timeline`.
2. **Cụm Page Actions (mép ngoài đối diện):**
   - Trang có **1 thao tác chính** (vd: `Providers`, `Settings`): hiển thị 1 nút CTA trực tiếp.
   - Trang có **2+ thao tác theo ngữ cảnh** (vd: `Editor`, `Export`, `Home`, `Projects`): hiển thị thông tin gọn (`Rev #...`) + nút **`⋯ Thao tác`** mở **Actions Bottom Sheet** (dùng Bottom Sheet cao rộng kèm nút Back dưới đáy thay cho popover nhỏ để tránh bấm nhầm).

---

## 7. Quy chuẩn Responsive Overlays Toàn App (`StudioModal` & `StudioSlideOver`)

Toàn bộ Modal và SlideOver trong app bắt buộc đi qua component dùng chung để đảm bảo thao tác một tay tự nhiên trên mobile và giữ trải nghiệm quen thuộc trên desktop:

### 7.1. Shared Modal (`StudioModal.tsx`, gồm `StudioConfirmDialog` & `GoogleAuthModal`)
```text
Mobile (< 1024px):   [ ← Back ]  Title + Subtitle           (ẩn icon, ẩn nút X)
Desktop (>= 1024px): [ Icon ]    Title + Subtitle       [ X ] (ẩn nút Back)
```
- **Mobile (`< lg`):** Đặt nút **Back (`ArrowLeft`) ngay trước tiêu đề**, **ẩn `icon`** trang trí (`hidden lg:block`) và **ẩn nút `X`** góc trên phải (`hidden lg:flex`). Khi đang xử lý (`disableBackdropClose`), nút Back tự động khóa đồng bộ.
- **Desktop (`>= lg`):** Giữ nguyên `icon`, `title`, `subtitle`, nút `X` góc trên phải (`hidden lg:flex`) và ẩn nút Back.

### 7.2. Shared SlideOver (`StudioSlideOver.tsx`, gồm `QuickSettingsSlideover` & mọi drawer)
```text
Desktop (>= 1024px):
  Header: [ Icon ] Title + Subtitle                   [ X ]
  Footer: [ CTA / Hành động (nếu có) ]                        (ẩn nút Back dưới đáy)

Mobile (< 1024px — ẩn nút X trên Header):
  Tay trái (left):   Footer: [ ← ] [ CTA (flex-1) ]  (hoặc [ ← Quay lại ])
  Tay phải (right):  Footer: [ CTA (flex-1) ] [ → ]  (hoặc [ Quay lại → ])
```
- **Mobile (`< lg`):** **Ẩn nút `X`** ở header trên cùng (`hidden lg:flex`); mặc định (`mobileBackButton = true`) luôn render thanh footer dưới cùng gắn `pb-safe` chứa **nút Back (`ArrowLeft`)** tự động đảo chiều/vị trí theo `mobileHandMode` (`left` / `right`) để đóng bằng một tay.
- **Desktop (`>= lg`):** Hiển thị nút `X` góc trên phải header và **ẩn hoàn toàn nút Back ở dưới** (`lg:hidden`).

### 7.3. Quy chuẩn Ngôn ngữ Giao diện Thân thiện (Không lộ tên công nghệ nội bộ)
- Mọi tiêu đề, mô tả, badge và thông báo hướng tới người dùng cuối (nhất là màn hình Tài khoản, Đồng bộ, Cài đặt, Hộp thoại xác nhận) **không** hiển thị tên công nghệ backend/auth nội bộ như `MongoDB`, `(Firebase Auth)`, `NEXT_PUBLIC_FIREBASE_*`, `Node.js` hay tên database kỹ thuật; thay bằng ngôn ngữ tự nhiên (*"Tài khoản Google"*, *"Đồng bộ đám mây"*, *"Lưu cục bộ trên thiết bị"*).

---

## 8. Cấu trúc Quick Settings SlideOver (`QuickSettingsSlideover.tsx`)

Ngăn trượt phải thống nhất toàn bộ cài đặt hệ thống và quản lý dữ liệu trình duyệt làm một chỗ (áp dụng đầy đủ quy chuẩn ẩn `X` trên + nút Back 1 tay dưới đáy ở mobile của `StudioSlideOver`):

1. **Kết nối & Đồng bộ:** Trạng thái `Online/Offline`, chi tiết MCP (`Connected / Executing / Disconnected`, `/api/mcp`, `Live Relay`), nút Kiểm tra / Kết nối lại, liên kết **Tài khoản Google & Đồng bộ đám mây**.
2. **Giao diện & Màn hình:** Chuyển nhanh **Sidebar 3 chế độ**, **Độ rộng nội dung (Chuẩn / Rộng / Toàn màn hình)**, **Mobile một tay (Tay trái / Tay phải)**.
3. **Quản lý Dữ liệu Trình duyệt (`LocalStorage` + `IndexedDB` + `PWA Cache`):**
   - Đo quota thực tế bằng `navigator.storage.estimate()` và vẽ thanh dung lượng.
   - Thống kê số lượng + byte cho từng kho (`IndexedDB` từng store, `LocalStorage`, `CacheStorage`).
   - Nút xóa từng phần hoặc xóa toàn bộ kèm **xác nhận 2 bước** qua `StudioConfirmDialog` (cảnh báo riêng khi chạm tới kho chứa dự án/media/API key).
   - **Export / Import Backup `.json`**.
4. **PWA & Offline:** Trạng thái cài đặt App, nút Cài app / hướng dẫn iOS, Chuẩn bị cache Offline (`warmOfflineCache`), Kiểm tra cập nhật Service Worker (`reg.update()`).
5. **Ngôn ngữ:** Chuyển đổi tức thì `Tiếng Việt (VI)` / `English (EN)`.

---

## 9. Shared Confirmation Dialog (`StudioConfirmDialog.tsx`)

Mọi thao tác phá hủy hoặc thay đổi quan trọng (xóa dự án, xóa media/export, xóa bản lưu đám mây, gỡ AI/Storage provider, xóa API key trên thiết bị, xóa cache trình duyệt, đặt lại phím tắt, xóa tập/nhân vật/bối cảnh) đều dùng chung **1 component duy nhất** `StudioConfirmDialog` (export kèm alias `ConfirmModal` trong `src/components/ui/StudioConfirmDialog.tsx`), bọc trên `StudioModal` (`size="sm"`):

- **5 biến thể ngữ nghĩa (`StudioConfirmVariant`):** `danger` (`Trash2` / đỏ), `warning` (`AlertTriangle` / vàng hổ phách), `info` (`Info` / xanh dương), `success` (`CheckCircle2` / xanh ngọc), `question` (`HelpCircle` / chàm).
- **Tùy biến theo ngữ cảnh:** Cho phép truyền `icon` Lucide riêng (vd: `KeyRound`, `Database`, `HardDrive`, `RotateCcw`, `Cloud`), mô tả chi tiết đặt trong callout box, và tự động khóa Cancel + backdrop + nút Back mobile khi `onConfirm` trả về Promise đang chạy (`Loader2`).

---

## 10. File tham chiếu trong `tm-studio-gemini`

- Shell, Header, Sidebar 3 chế độ + Hover Popover, Mobile Bottom Bar: `src/components/AppShell.tsx`
- Mobile Bottom Sheet tái sử dụng: `src/components/ui/MobileBottomSheet.tsx`
- Shared Modal (nút Back trước title ở mobile / X ở desktop): `src/components/ui/StudioModal.tsx`
- Shared SlideOver (nút Back 1 tay dưới đáy ở mobile / X ở desktop): `src/components/ui/StudioSlideOver.tsx`
- Shared Table-Free GridList (Responsive Cards + CSS Grid List + Detail Modal): `src/components/ui/StudioDataTable.tsx`
- ViewMode Toggle (`List` / `Grid` + Tooltip): `src/components/ui/StudioViewModeToggle.tsx`
- Shared Confirmation Dialog: `src/components/ui/StudioConfirmDialog.tsx`
- Tài khoản Google & Đồng bộ đám mây: `src/components/GoogleAuthModal.tsx`
- Quick Settings SlideOver: `src/components/QuickSettingsSlideover.tsx`
- Quản lý Preferences & CSS Width Variables: `src/lib/ui-preferences.ts`
- Thống kê dung lượng, Backup & Dọn dẹp dữ liệu trình duyệt: `src/lib/offline-db.ts`
- Global Layout Store: `src/store/studioStore.ts`
