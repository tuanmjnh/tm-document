# Đặc tả Kiến trúc Module: Contract Studio (Thư viện & Tạo nhanh Bộ Hợp đồng Đa ngành)

> **Phạm vi:** Dự án `tm-document` (Next.js App Router + Cloudflare/Vercel/Netlify Multi-Deploy + Offline-First).
> **Nguyên tắc dữ liệu công khai:** Toàn bộ mẫu template mặc định và dữ liệu ví dụ trong hệ thống sử dụng **100% dữ liệu demo giả lập**, tuyệt đối không chứa thông tin doanh nghiệp, cá nhân, mã số thuế, số tài khoản hay quyết định thật.

---

## 1. Mục tiêu & Bài toán thực tế

### 1.1. Bối cảnh từ bộ hồ sơ mẫu
Qua phân tích bộ 5 chứng từ mua sắm hàng hóa sử dụng ngân sách nhà nước, một "hợp đồng" trong thực tế thường **không phải 1 file đơn lẻ**, mà là **một bộ hồ sơ liên hoàn gồm nhiều văn bản dùng chung dữ liệu gốc**:
1. `01-bien-ban-thuong-thao-hop-dong.docx` — Biên bản thương thảo hợp đồng
2. `02-hop-dong-kinh-te.docx` — Hợp đồng kinh tế
3. `03-bien-ban-nghiem-thu-ban-giao.docx` — Biên bản nghiệm thu, bàn giao đưa vào sử dụng (+ Phụ lục chi tiết)
4. `04-bien-ban-thanh-ly-hop-dong.docx` — Biên bản thanh lý hợp đồng
5. `05-bang-xac-dinh-gia-tri-hoan-thanh-mau-08a.docx` — Bảng xác định giá trị khối lượng công việc hoàn thành (thanh toán Kho bạc/ngân sách)

Khi thực hiện thủ công bằng copy-paste trên Word:
- Dễ bỏ sót file hoặc sót placeholder (`…/2026/HĐKT`, ngày ký, tên đơn vị cũ ở Mẫu 08a).
- Khó đồng bộ bảng danh mục hàng hóa (khi tăng/giảm số dòng, hoặc chuyển giữa **bảng 6 cột** gộp mô tả và **bảng 7 cột** tách riêng cột *Thông số kỹ thuật*).
- Khó tùy biến các phần không tĩnh như **danh sách Căn cứ pháp lý** hoặc **bộ Điều khoản hợp đồng** (ví dụ chuyển đổi giữa cấu trúc *7 Điều rút gọn* và *14 Điều chi tiết*).
- Các file `.doc` nhị phân cũ (97–2003) không chỉnh sửa/trích xuất trực tiếp được trên trình duyệt và dính lệch khổ giấy (Letter vs A4) hoặc lỗi chính tả vặt.

### 1.2. Mục tiêu mở rộng đa ngành nghề (Public Template Library)
Module **Contract Studio** được thiết kế như một **Thư viện Bộ Hợp đồng đa ngành** cho phép người dùng công khai:
- Chọn sẵn hoặc tự tạo **nhiều Loại Bộ Hợp đồng (Contract Pack)** theo ngành nghề:
  - Mua sắm hàng hóa / thiết bị (ngân sách công & doanh nghiệp tư nhân)
  - Cung cấp dịch vụ / Phần mềm / Thiết kế / Marketing
  - Thi công sửa chữa / Xây lắp nhỏ
  - Tư vấn / Đào tạo / Thuê khoán / Lao động
- **Đơn vị của người dùng (Bên B mặc định hoặc Bên A mặc định)** được chính người dùng tự khai báo trên trình duyệt (lưu cục bộ & đồng bộ tài khoản khi đăng nhập), không gắn cứng thông tin của tác giả app.

---

## 2. Kiến trúc 4 Tầng & Mô hình Dữ liệu

### Tầng 1: Master Data (Kho Hồ sơ & Danh mục tái sử dụng)
Người dùng nhập 1 lần, tái sử dụng cho mọi bộ hợp đồng về sau:

1. **`PartyProfile` (Hồ sơ Đối tác / Đơn vị)**
   - `id`, `role`: `'self' | 'client' | 'contractor'` (`self` = đơn vị mặc định của người dùng, thường là Bên B hoặc Bên A).
   - `name`, `shortName`, `address`, `taxCode`, `phone`, `email`.
   - `representativeName`, `representativeTitle` (vd: `Giám đốc`, `Hiệu trưởng`, `Trưởng phòng`, `Chủ tịch UBND`).
   - `bankAccount`, `bankName`, `treasuryUnitCode` (mã đơn vị KBNN), `budgetSourceCode` (mã nguồn), `programCode` (mã CTMTQG).
   - `businessLicense` (số GPKD/ĐKDN + nơi cấp + ngày cấp/thay đổi), `additionalAttendees` (người giao nhận mặc định cho BBNT).
   - `isDefaultSelf`: tự động điền vào vai trò tương ứng khi tạo hợp đồng mới.

2. **`CatalogItem` (Kho Hàng hóa / Dịch vụ mẫu)**
   - `id`, `category`, `sku`, `name` (tên hàng hóa/hạng mục).
   - `spec` (thông số kỹ thuật / quy chuẩn / ISO / kích thước chi tiết).
   - `unit` (ĐVT: `Chiếc`, `Bộ`, `Mét`, `Gói`, `Tháng`...).
   - `defaultPrice` (đơn giá mặc định), `vatRate`, `notes`.
   - Hỗ trợ nhập/dán hàng loạt từ Excel/CSV (tận dụng bộ parser trong `shared/templates/template-engine.ts`).

3. **`LegalCitation` (Thư viện Căn cứ pháp lý)**
   - Phân nhóm: `chung` (Luật, Nghị định, Thông tư — bật/tắt nhanh theo checkbox) và `du-an` (Quyết định chủ trương, dự toán, KHLCNT, KQLCNT, Kế hoạch riêng của từng gói thầu).
   - Cho phép cập nhật văn bản pháp luật mới (ví dụ Luật Đấu thầu, Nghị định, Thông tư sửa đổi) mà không cần sửa từng file Word.

4. **`ClauseBlock` (Thư viện Khối Điều khoản tùy biến)**
   - Mỗi khối gồm `id`, `industryTag`, `title` (vd: *Điều 2: Quy cách và phẩm chất*), `bodyHtml` / `bodyText` (hỗ trợ `{{variables}}`), `variantGroup` (vd: `compact-7` vs `detailed-14`).
   - Người dùng có thể **bật/tắt**, **kéo-thả sắp xếp lại thứ tự Điều**, **chuyển đổi biến thể điều khoản**, hoặc **chỉnh câu chữ riêng cho từng hợp đồng** ngay trong trình soạn thảo.

### Tầng 2: `ContractPack` (Định nghĩa Bộ Mẫu Hợp đồng theo Ngành)
Mỗi ngành nghề là một `ContractPack`:
- `id`, `slug`, `name`, `industry` (`mua-sam`, `dich-vu`, `xay-lap`, `tu-van`, `nhan-su`, `tuy-chinh`), `description`, `isSystem`.
- `defaultRoleOfSelf`: `'partyA' | 'partyB'` (nhà cung cấp chọn `partyB`, chủ đầu tư chọn `partyA`).
- `fieldSchema`: danh sách các trường nhập liệu riêng (ngoài nhóm trường chuẩn Bên A, Bên B, Hàng hóa, Căn cứ, Mốc ngày).
- `tablePreset`: cấu hình bảng hạng mục mặc định:
  - `mode: '6-col' | '7-col' | 'custom'` (6 cột gộp mô tả, hoặc 7 cột tách riêng cột *Thông số kỹ thuật*).
  - Cột ẩn/hiện, nhãn cột tùy chỉnh, bật/tắt dòng thuế VAT, chiết khấu, tạm ứng.
- `clausePresets`: các bộ điều khoản gợi ý (vd: *Bộ chuẩn rút gọn 7 Điều* và *Bộ chi tiết 14 Điều*).
- `documents`: danh sách `1..N` văn bản thành phần (`ContractDocTemplate`):
  - `id`, `order`, `code` (`bbtt`, `hop-dong`, `bbnt`, `thanh-ly`, `mau-08a`, ...), `fileNamePattern` (vd: `02-hop-dong-kinh-te-{{so_hop_dong_slug}}.docx`).
  - `enabledByDefault`: boolean (người dùng có thể tick chỉ xuất 1 số văn bản cần thiết).
  - `engineMode`: `'docx-xml' | 'tiptap-blocks'`:
    - `docx-xml`: Dùng file `.docx` gốc do hệ thống/người dùng upload (giữ nguyên 100% layout Word, bảng biểu phức tạp, header/footer riêng), engine tự thay biến + nhân bản dòng bảng + lặp đoạn căn cứ.
    - `tiptap-blocks`: Sinh văn bản từ cấu trúc khối + Tiptap HTML chuẩn A4 Nghị định 30/2020 (tùy biến câu chữ điều khoản tối đa).

### Tầng 3: `ContractCase` (Hồ sơ Gói thầu / Hợp đồng đang soạn)
Mỗi lần người dùng tạo nhanh một bộ hợp đồng, hệ thống tạo một `ContractCase`:
- `id`, `packId`, `title`, `status` (`draft` | `ready` | `exported`), `createdAt`, `updatedAt`.
- `partyA`, `partyB` (snapshot từ `PartyProfile` để nếu sau này sửa danh bạ thì hợp đồng cũ không bị đổi ngoài ý muốn, kèm nút "Đồng bộ lại từ Danh bạ").
- `dates` & `meta`: Số hợp đồng, ngày BBTT, giờ kết thúc, ngày ký HĐ, thời hạn thực hiện (tự tính ngày hoàn thành dự kiến), ngày nghiệm thu, ngày thanh lý, số bản in & phân bổ mỗi bên giữ.
- `citations`: danh sách căn cứ pháp lý đã chọn + các QĐ riêng của gói thầu (có gắn cờ hiển thị ở file nào: BBTT, HĐ...).
- `items[]`: danh sách hàng hóa/hạng mục -> tự động tính `thanhTien = soLuong * donGia`, `tongCong`, `conPhaiThanhToan = tongCong - daThanhToan`, và tự sinh `tongGiaTriBangChu` qua `vietnameseCurrencyToWords` (`shared/templates/vn-number-words.ts`).
- `tableLayoutMode`: `'6-col' | '7-col'` (đổi qua lại chỉ với 1 click).
- `selectedClausePreset` & `docOverrides`: nếu người dùng sửa riêng câu chữ ở 1 trong 5 văn bản của gói thầu này, bản sửa được lưu cục bộ trong `docOverrides[docId]` mà không làm hỏng mẫu gốc.

### Tầng 4: Template Engine Nâng cấp (`shared/templates/template-engine.ts`)
Nâng cấp engine hiện tại (hiện mới chỉ thay `{{key}}` phẳng) để hỗ trợ bộ hồ sơ đa chứng từ:
1. **Giữ nguyên & mở rộng `replacePlaceholdersAcrossXmlNodes`**: Thay biến kể cả khi Word tách `<w:t>`.
2. **Hỗ trợ lặp dòng bảng Word (`{{#items}} ... {{/items}}`)**:
   - Tìm `<w:tr>` chứa tag `{{#items}}` và `{{/items}}` trong `word/document.xml`.
   - Clone `<w:tr>` theo số phần tử của `items[]`, giữ nguyên định dạng border/font/alignment/width của dòng mẫu, thay biến từng dòng (`{{stt}}`, `{{ten_hang_hoa}}`, `{{thong_so_ky_thuat}}`, `{{dvt}}`, `{{so_luong}}`, `{{don_gia}}`, `{{thanh_tien}}`), xóa marker tag.
   - Hỗ trợ tự động gộp hoặc ẩn cột *Thông số kỹ thuật* khi ở chế độ `6-col`.
3. **Hỗ trợ lặp đoạn / khối (`{{#can_cu}} ... {{/can_cu}}`) & điều kiện (`{{#if key}} ... {{/if}}`)**:
   - Clone `<w:p>` chứa khối lặp cho danh sách căn cứ pháp lý hoặc danh sách điều khoản.
   - Xóa đoạn/khối nếu điều kiện `false` hoặc chuỗi rỗng.
4. **Kiểm tra thiếu biến (Completeness Guard) & Chuẩn hóa NĐ 30/2020**:
   - Quét các văn bản đầu ra để cảnh báo nếu còn placeholder chưa điền hoặc ký tự `…` / `...` còn sót.
   - Tận dụng `shared/profiles/vn-profiles.ts` (khổ A4, lề 20/20/30/15mm, `Times New Roman`) và `shared/spellcheck/` để rà soát lỗi chính tả trước khi xuất.
5. **Xuất bản 1-click**:
   - Tải lẻ từng `.docx` hoặc tải 1 file `.zip` chứa đủ bộ 5 file chuẩn (`01-bien-ban-thuong-thao-hop-dong.docx` ... `05-bang-xac-dinh-gia-tri-hoan-thanh-mau-08a.docx`), lưu lịch sử vào `LibraryActivityView` (`saveJob` / `saveLibraryFile`).

---

## 3. Chiến lược Lưu trữ Cục bộ (`localStorage` / `IndexedDB`) & Đồng bộ DB khi Đăng nhập

Để đảm bảo dùng được ngay (không bắt buộc đăng nhập, hoạt động cả offline PWA) và tự động đồng bộ khi người dùng đăng nhập Google:

### 3.1. Lưu trữ phía Client (Offline-First)
* **`localStorage`** (nhanh, dung lượng nhỏ < 5MB):
  - Lưu **Cấu hình nhanh của Đơn vị mình (`selfProfile`)** và **Tùy chọn giao diện Contract Studio** (pack hay dùng nhất, chế độ bảng 6/7 cột mặc định, bộ lọc ngành, trạng thái auto-sync).
  - Key đề xuất: `tm_doc_contract_prefs_v1` (theo cùng quy ước của `lib/storage/page-options.ts`).
* **`IndexedDB` (`tm-document-db`, qua `lib/cache/offline-db.ts`)**:
  - Lưu dữ liệu nghiệp vụ dung lượng lớn:
    - `contract_packs_v1`: Thư viện bộ mẫu hợp đồng tùy chỉnh + file `.docx` base64 (nếu là file user upload).
    - `contract_parties_v1`: Danh bạ Bên A / Bên B.
    - `contract_catalog_v1`: Kho hàng hóa / thông số kỹ thuật / đơn giá.
    - `contract_citations_v1`: Thư viện căn cứ pháp lý & điều khoản mẫu.
    - `contract_cases_v1`: Danh sách các bộ hợp đồng đã tạo + lịch sử bản nháp tự lưu 30s (`lib/storage/autosave-drafts.ts`).

### 3.2. Đồng bộ lên Database (`MongoDB`) khi đã Đăng nhập
Tận dụng hạ tầng xác thực **Firebase Google Auth (`components/auth/FirebaseAuthProvider.tsx`)** + **MongoDB (`lib/mongo/connection.ts`)** hiện có của `tm-document`:
1. **Cách 1 (Mở rộng cơ chế Cloud Backup hiện có — đồng bộ nhanh, ít đụng hạ tầng):**
   - Bổ sung section mới vào `VALID_SECTIONS` trong `app/api/v1/backups/route.ts`, `lib/mongo/connection.ts` (`TmBackupCounts`) và `lib/backup/backup-engine.ts` (`BACKUP_SECTIONS`):
     - `contractLibrary` (`parties`, `catalog`, `citations`, `packs` tùy chỉnh)
     - `contractCases` (danh sách gói thầu/hợp đồng đã lập)
   - `runAutoCloudBackupIfNeeded` trong `lib/backup/auto-cloud-backup.ts` tự động đưa dữ liệu Contract Studio vào fingerprint để tự đồng bộ định kỳ khi người dùng đã đăng nhập.
2. **Cách 2 (API Sync chuyên biệt theo từng bản ghi — khuyến nghị ở Phase nâng cao):**
   - Tạo endpoint `/api/v1/contracts/sync` (xác thực `verifyFirebaseBearerToken`), lưu vào collection MongoDB riêng `tm_contract_workspaces` theo `{ uid, entityType, entityId, updatedAt, deletedAt, payload }` để sync từng gói thầu/đối tác tức thì theo chiến lược *Last-Write-Wins (updatedAt)* + *Soft-Delete (`deletedAt`)* khi người dùng đổi máy hoặc mở trên nhiều trình duyệt.
   - **An toàn dữ liệu:** Toàn bộ dữ liệu đồng bộ được gắn `uid` từ Firebase ID Token đã verify ở server; dữ liệu mẫu mặc định khi reset/khởi tạo luôn là dữ liệu demo.

---

## 4. Quy chuẩn UI & Tích hợp trong `tm-document`

Tuân thủ tuyệt đối `AGENTS.md` và `docs/architecture/UI_ARCHITECTURE_GUIDE.md`:
- **Route riêng:** `/contracts` (khai báo `ViewId = 'contracts'` trong `components/TmDocumentShell.tsx`, `app/[view]/page.tsx` hoặc route tương ứng để F5 giữ nguyên trang).
- **Layout 2 vùng chuẩn (`BentoCard`):**
  - **Cột trái / Wizard từng bước:**
    1. Chọn Loại Hợp đồng (Thư viện đa ngành)
    2. Chọn/Nhập Bên A & Bên B (1 chạm từ Danh bạ)
    3. Nhập Gói thầu & Căn cứ pháp lý
    4. Bảng Hàng hóa / Dịch vụ (chọn kho + chọn kiểu bảng 6/7 cột + tự tính tiền & bằng chữ)
    5. Tùy biến Điều khoản & Văn bản xuất (bật/tắt 5 file, chọn 7 điều / 14 điều, sửa nhanh trên Tiptap)
  - **Cột phải / Live Preview & Export:** Tab chuyển nhanh 5 văn bản (`1. BBTT`, `2. Hợp đồng`, `3. BBNT`, `4. Thanh lý`, `5. Mẫu 08a`), cảnh báo trường còn thiếu, tải lẻ `.docx` hoặc tải trọn bộ `.zip`.
- **UI Components bắt buộc:** `Button` / `CompactButton` (`.btn-glass*`, `font-normal`), `TextInput` / `TextArea` (`components/ui/FormControls.tsx`), `AppSelect` (`components/ui/select.tsx`), `Modal` / `ConfirmModal` (`components/ui/Overlays.tsx`), font `Be Vietnam Pro` + `JetBrains Mono` cho số tiền/mã số thuế/số hợp đồng.

---

## 5. Bộ Dữ liệu Demo Chuẩn (Không chứa thông tin thật)

Toàn bộ 5 file mẫu chuẩn tại `public/templates/contracts/mua-sam-thiet-bi-tron-goi/` chỉ chứa biến `{{...}}` và cấu trúc chuẩn hóa. Khi chạy thử hoặc nhấn **"Nạp dữ liệu Demo"**, hệ thống sử dụng bộ dữ liệu giả lập sau (file `demo-data.json`):
- **Bên A (Demo):** `Phòng Văn hóa - Thông tin Huyện Demo`, địa chỉ `Số 10 Đường Hoa Bình, Thị trấn Mẫu, Tỉnh Demo`, MST `0100000001`, đại diện `Ông Nguyễn Văn A` — `Trưởng phòng`, STK `1234.5.6789012` tại `Kho bạc Nhà nước Demo`.
- **Bên B (Demo):** `Công ty TNHH Giải pháp Thiết bị Minh Khang` (đơn vị demo giả lập), địa chỉ `Số 25 Phố Công Nghệ, Phường Demo, Tỉnh Demo`, MST `0200000002`, đại diện `Bà Trần Thị B` — `Giám đốc`, STK `998877665544` tại `Ngân hàng TMCP Demo - Chi nhánh Demo`.
- **Hàng hóa (Demo):** 02–03 mặt hàng bàn ghế văn phòng / thiết bị tin học giả lập với đơn giá tròn để dễ kiểm tra phép nhân và hàm đọc tiền bằng chữ.
