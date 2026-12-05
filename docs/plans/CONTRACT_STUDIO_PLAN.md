# Kế hoạch Triển khai Module Contract Studio (Theo dõi từng bước)

> **Tài liệu đặc tả:** [docs/architecture/CONTRACT_STUDIO_SPEC.md](../architecture/CONTRACT_STUDIO_SPEC.md)
> **Bộ mẫu chuẩn Demo:** [public/templates/contracts/mua-sam-thiet-bi-tron-goi/](../../public/templates/contracts/mua-sam-thiet-bi-tron-goi/)
> **Cách dùng file này:** Sau khi hoàn thành từng đầu việc và chạy kiểm chứng đạt yêu cầu, đánh dấu `[x]` vào ô tương ứng.

---

## Giai đoạn 0: Chuẩn bị Đặc tả & Bộ Mẫu Chuẩn (Demo Public)
- [x] Khảo sát, đối chiếu 2 bộ hồ sơ thực tế và xác định phạm vi biến động (6 cột vs 7 cột, 7 điều vs 14 điều, căn cứ pháp lý động, lỗi khổ giấy/chính tả).
- [x] Viết tài liệu đặc tả kiến trúc chi tiết: `docs/architecture/CONTRACT_STUDIO_SPEC.md`.
- [x] Chuẩn hóa 5 file mẫu `.docx` khổ A4 (lề NĐ 30/2020), bỏ 100% thông tin thật của cả 2 bên, đặt tên file đầy đủ chuẩn kebab-case không dấu, dùng biến `{{...}}` và khối lặp `{{#items}}` / `{{#can_cu}}`:
  - `public/templates/contracts/mua-sam-thiet-bi-tron-goi/01-bien-ban-thuong-thao-hop-dong.docx`
  - `public/templates/contracts/mua-sam-thiet-bi-tron-goi/02-hop-dong-kinh-te.docx`
  - `public/templates/contracts/mua-sam-thiet-bi-tron-goi/03-bien-ban-nghiem-thu-ban-giao.docx`
  - `public/templates/contracts/mua-sam-thiet-bi-tron-goi/04-bien-ban-thanh-ly-hop-dong.docx`
  - `public/templates/contracts/mua-sam-thiet-bi-tron-goi/05-bang-xac-dinh-gia-tri-hoan-thanh-mau-08a.docx`
- [x] Tạo bộ dữ liệu demo giả lập `demo-data.json` (100% dữ liệu ảo, an toàn cho app public).
- [x] Lập kế hoạch triển khai từng bước (`docs/plans/CONTRACT_STUDIO_PLAN.md`).

---

## Giai đoạn 1: Nâng cấp Engine Xử lý Template & Schema Dữ liệu Hợp đồng
- [x] **1.1. Định nghĩa Schema & Types đa ngành** (`shared/contracts/schema.ts`)
  - Định nghĩa Zod schema + TypeScript types cho `PartyProfile`, `CatalogItem`, `LegalCitation`, `ClauseBlock`, `ContractPack`, `ContractCase`, `ContractLineItem`.
  - Hỗ trợ phân biệt vai trò đơn vị của người dùng (`selfRole: 'partyA' | 'partyB'`), tự tính toán `thanhTien`, `tongGiaTri`, `conPhaiThanhToan`, tích hợp `vietnameseCurrencyToWords`.
- [x] **1.2. Tạo Thư viện Bộ Mẫu Hệ thống đa ngành (Demo)** (`shared/contracts/presets.ts`)
  - Khai báo Pack #1: *Mua sắm hàng hóa / trang thiết bị trọn gói (5 văn bản)* liên kết tới 5 file `.docx` chuẩn tại `public/templates/contracts/mua-sam-thiet-bi-tron-goi/` (cùng bộ biến thể *7 Điều* và *14 Điều*, bảng *6 cột* và *7 cột*).
  - Khai báo sẵn 8 Pack mở rộng đa ngành (tổng 9 bộ hợp đồng — 100% dữ liệu demo): *Dịch vụ / Phần mềm*, *Thi công / Sửa chữa xây lắp*, *Tư vấn / Đào tạo*, *Lao động / Thuê khoán*, *Thuê Văn phòng / Mặt bằng*, *Mua bán Nguyên tắc B2B*, *Hợp tác Kinh doanh BCC & NDA*, *Bảo trì Định kỳ & SLA*.
  - Khai báo bộ `ClauseBlock` & `LegalCitation` mặc định dùng cho demo/khởi tạo.
- [x] **1.3. Nâng cấp DOCX XML Engine** (`shared/contracts/docx-bundle-engine.ts`)
  - Hỗ trợ vòng lặp dòng bảng `<w:tr>` (`{{#items}} ... {{/items}}`) giữ nguyên border, font, alignment, và tùy chọn chuyển đổi bảng 7 cột ↔ 6 cột (gộp *Thông số kỹ thuật* vào *Tên hàng hóa*).
  - Hỗ trợ vòng lặp đoạn `<w:p>` (`{{#can_cu}} ... {{/can_cu}}`) và khối điều kiện (`{{#if ...}} ... {{/if}}`).
  - Hỗ trợ kiểm tra biến còn trống / ký tự `…` trước khi xuất + xuất trọn bộ các file ra `.zip` (`JSZip`).
- [x] **1.4. Kiểm chứng Engine bằng Unit Test** (`scripts/contract-engine.test.mjs`)
  - Nạp `demo-data.json` + 5 file `.docx` chuẩn, chạy fill & kiểm tra XML đầu ra mở được bằng `mammoth`, đủ số dòng hàng, đủ căn cứ pháp lý, không sót `{{...}}`.

---

## Giai đoạn 2: Tầng Lưu trữ Cục bộ (`localStorage` + `IndexedDB`) & Đồng bộ DB (`MongoDB`)
- [x] **2.1. Quản lý cấu hình nhanh trên `localStorage`** (`lib/storage/contract-prefs.ts`)
  - Lưu tùy chọn giao diện Contract Studio, vai trò mặc định (`partyB`), pack hay dùng, chế độ bảng mặc định (`6-col` / `7-col`), cấu hình tự đồng bộ.
- [x] **2.2. Quản lý Kho Hồ sơ, Danh mục & Hợp đồng trên `IndexedDB`** (`lib/contracts/contract-store.ts`)
  - CRUD cho `PartyProfile` (Bên A / Bên B / Hồ sơ đơn vị mình), `CatalogItem` (Kho hàng hóa + import TSV/CSV/Excel), `LegalCitation`, `ClauseBlock`, `ContractPack` tùy chỉnh, và `ContractCase` (kèm auto-save bản nháp).
  - Đảm bảo khởi tạo lần đầu chỉ nạp dữ liệu demo sạch, có nút reset dữ liệu demo.
- [x] **2.3. Tích hợp Đồng bộ Cloud lên MongoDB khi đã Đăng nhập**
  - Mở rộng `BACKUP_SECTIONS` (`lib/backup/backup-engine.ts`), `VALID_SECTIONS` (`app/api/v1/backups/route.ts`), `TmBackupCounts` (`lib/mongo/connection.ts`), và `computeWorkspaceBackupFingerprint` (`lib/backup/auto-cloud-backup.ts`) để bao gồm `contractLibrary` và `contractCases`.
  - Bổ sung API đồng bộ theo user (`app/api/v1/contracts/sync/route.ts`) + collection `tm_contract_workspaces` (xác thực `verifyFirebaseBearerToken`, gộp thông minh theo `updatedAt` khi người dùng đăng nhập trên thiết bị mới).
- [x] **2.4. Kiểm chứng ranh giới Client/Server & Backup**
  - Kiểm tra bảo mật API (trả 401 khi chưa đăng nhập, chỉ truy vấn dữ liệu theo `uid`, giới hạn kích thước payload và xác thực Zod).

---

## Giai đoạn 3: Giao diện Contract Studio (Tuân thủ `UI_ARCHITECTURE_GUIDE.md`)
- [x] **3.1. Tạo Route & Tích hợp Shell**
  - Thêm view `'contracts'` vào `components/TmDocumentShell.tsx` và hỗ trợ route `/contracts` (`app/[view]/page.tsx`, F5 giữ nguyên trang), cập nhật sidebar navigation, mobile sheet & Command Palette (`CommandPalette.tsx`).
- [x] **3.2. Xây dựng Thư viện Bộ Hợp đồng & Quản lý Danh bạ / Kho hàng** (`components/studio/contracts/`)
  - `ContractLibraryModal`: chọn ngành nghề, tạo Pack mới hoặc nhân bản Pack có sẵn, upload `.docx` riêng nếu muốn.
  - `PartyDirectoryModal`: quản lý "Đơn vị của tôi (Bên B/A)" và Danh bạ đối tác (tìm kiếm, chọn 1-click, thêm/sửa/xóa).
  - `CatalogManagerModal`: quản lý Kho hàng hóa/thông số kỹ thuật + nhập nhanh từ Excel/CSV.
- [x] **3.3. Xây dựng Workspace Tạo nhanh Bộ Hợp đồng (2 cột BentoCard)**
  - **Cột trái (Form & Tùy biến):**
    - Bước 1: Thông tin gói thầu, số hợp đồng, các mốc ngày, số bản in.
    - Bước 2: Chọn Bên A & Bên B (1 chạm từ danh bạ + sửa nhanh tại chỗ + hoán đổi vai trò).
    - Bước 3: Chọn Căn cứ pháp lý (checkbox thư viện + thêm QĐ riêng của gói thầu).
    - Bước 4: Bảng Hạng mục / Hàng hóa (chọn từ kho, thêm/xóa dòng, chuyển đổi 6 cột ↔ 7 cột, tự tính tiền & bằng chữ).
    - Bước 5: Tùy biến Điều khoản & Văn bản thành phần (tick bật/tắt 1..5 file, chọn biến thể 7 Điều / 14 Điều, sửa câu chữ riêng trên Tiptap nếu cần).
  - **Cột phải (Live Preview & Export):**
    - Tabs xem trước song song từng văn bản (`1. BBTT`, `2. Hợp đồng`, `3. BBNT`, `4. Thanh lý`, `5. Mẫu 08a`).
    - Badge cảnh báo trường còn thiếu (`Completeness Guard`) + nút "Nạp dữ liệu Demo" để thử nhanh.
    - Nút tải lẻ `.docx`, tải trọn bộ `.zip`, lưu vào Thư viện (`LibraryActivityView`), và hiển thị trạng thái đồng bộ Cloud (Offline / Đã đồng bộ DB).
- [x] **3.4. Tuân thủ chuẩn UI của dự án**
  - Chỉ dùng `Button` / `CompactButton`, `TextInput` / `TextArea`, `AppSelect`, `Modal` / `ConfirmModal`, `BentoCard` đúng quy định trong `AGENTS.md`.

---

## Giai đoạn 4: Kiểm thử Tổng thể, Tài liệu Hướng dẫn & Hoàn thiện
- [x] **4.1. Kiểm tra tự động toàn dự án**
  - Chạy `npm test` + `node scripts/contract-engine.test.mjs` kiểm chứng đầy đủ 9 bộ hợp đồng và 5 tệp XML chuẩn.
- [x] **4.2. Kiểm tra trải nghiệm trên trình duyệt & đồng bộ**
  - Kiểm tra live route `/contracts`, `/guide/06-contract-studio`, chunk `ContractStudioView`, và bảo mật API `/api/v1/contracts/sync` (từ chối 401 khi chưa đăng nhập).
- [x] **4.3. Cập nhật tài liệu người dùng** (`docs/guide/06-contract-studio.md`)
  - Thêm bài hướng dẫn sử dụng Contract Studio trong mục `/guide` của ứng dụng.
- [x] **4.4. Hoàn thiện Ngày tháng tách phần (`...`), Cài đặt Tiền tệ/Ngày & Apache License 2.0**
  - Hỗ trợ nhập tách phần `Ngày / Tháng / Năm` theo chuẩn `dd/mm/yyyy` (mặc định), `mm/dd/yyyy`, `yyyy-mm-dd`; bỏ trống phần nào tự hiển thị `...` (`ngày ... tháng ... năm ...`).
  - Thêm Modal cài đặt Loại tiền tệ (`VNĐ`, `USD`, `EUR`, `JPY`, tùy chỉnh) & Định dạng ngày tháng, lưu `localStorage` và theo từng hồ sơ hợp đồng.
  - Bổ sung giấy phép mã nguồn mở **Apache License 2.0** (`LICENSE`, `package.json`, `README.md`, `docs/legal/terms.md`).
