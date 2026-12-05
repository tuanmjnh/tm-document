# 06. Bộ Hợp đồng & Chứng từ Tự động (Contract Studio)

Phân hệ **Bộ Hợp đồng** (`/contracts`) cho phép bạn nhập dữ liệu một lần duy nhất và tự động sinh trọn bộ 3–5 văn bản liên hoàn (Biên bản thương thảo, Hợp đồng kinh tế, Biên bản nghiệm thu bàn giao, Biên bản thanh lý, Bảng xác định giá trị Mẫu 08a / Phụ lục) ra các tệp `.docx` chuẩn khổ A4 (Nghị định 30/2020/NĐ-CP) hoặc nén trọn gói `.zip`.

## 1. Thư viện 9 Bộ Hợp đồng Đa ngành (37 tệp mẫu `.docx` chuẩn A4)
Nhấn nút **Thư viện Bộ mẫu** ở góc trên (hoặc mở nhanh từ nút **Bộ Hợp đồng** ngay trên trang Tổng quan) để chọn nhanh theo lĩnh vực — toàn bộ 9 bộ đều đi kèm tệp mẫu Word XML chuẩn A4 (Nghị định 30/2020) và dữ liệu demo sạch:
- **Mua sắm Hàng hóa & Thiết bị Trọn gói (5 văn bản):** *01. BB Thương thảo, 02. Hợp đồng KT, 03. BB Nghiệm thu, 04. BB Thanh lý, 05. Mẫu 08a*, hỗ trợ chuyển đổi bảng **7 cột ↔ 6 cột** (tự gộp Thông số kỹ thuật vào Tên hàng hóa), biến thể **7 Điều** và **14 Điều**.
- **Hợp đồng Nguyên tắc & Mua bán Hàng hóa B2B (4 văn bản):** Hợp đồng nguyên tắc, Phụ lục bảng giá & PO, Biên bản giao nhận và Đối chiếu công nợ.
- **Dịch vụ, Phần mềm & Thiết kế (4 văn bản):** Thỏa thuận phạm vi, Hợp đồng dịch vụ, Nghiệm thu bàn giao và Thanh lý.
- **Thi công, Sửa chữa & Xây lắp nhỏ (5 văn bản):** Khảo sát thương thảo, Hợp đồng thi công, Nghiệm thu khối lượng, Thanh lý và Quyết toán A–B.
- **Tư vấn Chuyên môn & Đào tạo (4 văn bản):** Thống nhất chương trình, Hợp đồng tư vấn/đào tạo, Nghiệm thu và Thanh lý.
- **Lao động & Thuê khoán Chuyên môn (3 văn bản):** Hợp đồng khoán việc/CTV, Phụ lục KPI và Biên bản thanh lý.
- **Thuê Văn phòng, Mặt bằng & Thiết bị (4 văn bản):** Hợp đồng thuê, Bàn giao hiện trạng, Phụ lục gia hạn và Thanh lý hoàn cọc.
- **Hợp tác Kinh doanh (BCC) & Bảo mật NDA (4 văn bản):** Thỏa thuận NDA, Hợp đồng BCC, Phụ lục phân chia tỷ lệ và Quyết toán.
- **Bảo trì Hệ thống Định kỳ & SLA (4 văn bản):** Hợp đồng bảo trì, Phụ lục cam kết SLA, Nghiệm thu kỳ bảo trì và Thanh lý.

Ngoài ra bạn có thể **nhân bản bộ mẫu** hoặc **tải lên tệp `.docx` riêng của cơ quan/doanh nghiệp** có chứa biến `{{...}}` để dùng trực tiếp trong Engine.

## 2. Quy trình tạo nhanh bộ hồ sơ trong 5 bước & Trợ lý AI Pháp lý
1. **Bước 1 — Thông tin chung, Mốc ngày & Định dạng (Tiền tệ / Ngày tháng):** Nhập số hợp đồng, tên gói thầu/dự án, địa điểm, các mốc ngày theo từng phần `Ngày / Tháng / Năm` — nếu để trống phần nào (ví dụ để trống ngày, chỉ nhập tháng/năm, hoặc để trống cả bộ) văn bản sẽ tự hiển thị `...` (ví dụ `ngày ... tháng 12 năm 2026` hoặc `.../.../...`). Nhấn nút **Đổi định dạng / Tiền tệ** để cấu hình chuẩn ngày (`dd/mm/yyyy`, `mm/dd/yyyy`, `yyyy-mm-dd`) và loại tiền tệ (`VNĐ`, `USD`, `EUR`, `JPY` hoặc tự nhập đơn vị).
2. **Bước 2 — Bên A & Bên B:** Chọn nhanh 1 chạm từ **Danh bạ Đối tác** (có nút đánh dấu *Đơn vị của tôi* để tự điền sẵn cho mọi hợp đồng sau này, kèm nút hoán đổi vai trò Bên A ↔ Bên B).
3. **Bước 3 — Căn cứ pháp lý:** Tick bật/tắt các Luật, Nghị định có sẵn hoặc thêm quyết định phê duyệt riêng của từng gói thầu.
4. **Bước 4 — Bảng Hạng mục / Hàng hóa:** Chọn nhanh từ **Kho Hàng hóa** (hỗ trợ dán trực tiếp từ Excel/CSV để nhập hàng loạt), chuyển đổi tức thì bảng **7 cột ↔ 6 cột**. Hệ thống tự tính thành tiền, tổng giá trị và chuyển đổi chính xác số tiền sang chữ tiếng Việt.
5. **Bước 5 — Điều khoản, Trợ lý AI Pháp lý & Văn bản thành phần:** Chọn bộ điều khoản rút gọn/chi tiết, nhấn **Trợ lý AI Pháp lý** để rà soát rủi ro, soạn mới hoặc chuẩn hóa văn phong điều khoản bằng AI Provider bạn đã cấu hình, và mở **Tiptap** để tinh chỉnh riêng từng văn bản nếu cần.

## 3. Xem trước trực tiếp, Kiểm tra thiếu trường & Xuất `.docx` / `.zip` / PDF Ký đóng dấu
- Cột phải hiển thị **Xem trước khổ A4** cho từng văn bản thành phần theo thời gian thực.
- **Bộ kiểm tra hoàn thiện (Completeness Guard)** cảnh báo ngay nếu còn thiếu số hợp đồng, tên đối tác, mã số thuế hoặc bảng hàng chưa có dữ liệu.
- Nhấn **Tải lẻ `.docx`** hoặc **Xuất trọn bộ `.zip`**: toàn bộ tệp được xuất ngay tại trình duyệt và tự động lưu vào **Thư viện tệp** (`/library`).
- Nhấn **PDF & Ký đóng dấu**: hệ thống xuất bản PDF khổ A4 đầy đủ dấu tiếng Việt, lưu vào Thư viện và mở ngay phân hệ **PDF Studio → Ký tên & Đóng dấu** (`/pdf?tab=sign-stamp`) với tệp hợp đồng đã được nạp sẵn để bạn chèn chữ ký tay, dấu đỏ cơ quan hoặc mã QR xác thực.

## 4. Lưu trữ Cục bộ & Đồng bộ Đám mây
- **Chế độ không đăng nhập (Offline-First):** Toàn bộ Danh bạ, Kho hàng, Bộ mẫu tùy chỉnh và Hồ sơ hợp đồng được tự động lưu trên trình duyệt (`IndexedDB` & `localStorage`), tải lại trang vẫn giữ nguyên dữ liệu.
- **Chế độ đã đăng nhập Google:** Nhấn **Đồng bộ Cloud** (hoặc bật sao lưu tự động trong `/settings?tab=backup`) để đồng bộ an toàn toàn bộ không gian làm việc hợp đồng theo tài khoản cá nhân lên đám mây và tiếp tục làm việc trên nhiều thiết bị.
