# 08. Hồ sơ Năng lực, Sổ Công văn & Tiện ích Đấu thầu mở rộng

Ngoài quy trình 7 giai đoạn tại [Quản lý Đấu thầu (`/bidding`)](/guide/07-bidding-tracker), **TM Document** tích hợp 2 phân hệ độc lập và 3 công cụ nâng cấp để khép kín vòng đời chuẩn bị E-HSDT, văn thư hành chính và thanh quyết toán hợp đồng.

---

## 1. Hồ sơ Năng lực Nhà thầu (`/capacity`)

Kho lưu trữ tập trung minh chứng năng lực dùng lại cho nhiều gói thầu E-HSDT:

- **Hợp đồng tương tự**: Lưu số hợp đồng, chủ đầu tư, lĩnh vực, vai trò (độc lập / đứng đầu liên danh / thành viên liên danh / thầu phụ), tỷ lệ đảm nhận `%`, giá trị và tệp scan nghiệm thu từ `/library`. Hệ thống tự quy đổi giá trị theo tỷ lệ đảm nhận.
- **Nhân sự chủ chốt & Cảnh báo Chứng chỉ**: Tự động đánh dấu cảnh báo khi chứng chỉ hành nghề **sắp hết hạn trong 30 ngày** hoặc **đã hết hạn** để kịp gia hạn trước ngày đóng thầu.
- **Năng lực tài chính & Tín dụng**: Tổng hợp doanh thu 3–5 năm gần nhất, tài sản ròng, lợi nhuận sau thuế, hạn mức cam kết tín dụng ngân hàng và tình trạng hoàn thành nghĩa vụ thuế.
- **Xuất hồ sơ tức thì**:
  - **Xuất bảng E-HSDT (`.xlsx`)**: 4 sheet (*Tổng quan*, *Hợp đồng tương tự*, *Nhân sự chủ chốt*, *Năng lực tài chính*).
  - **Xuất Word (`.docx`)** hoặc **Mở trong Editor** để chèn thẳng vào hồ sơ dự thầu.

---

## 2. Sổ Công văn Đến / Đi (`/dispatch`)

Quản lý văn thư hành chính và công văn làm rõ E-HSMT/E-HSDT theo **Nghị định 30/2020/NĐ-CP**:

- **Cấp số sổ tự động theo năm**: Phân tách riêng Sổ Đến (`ĐẾN-01/2026`) và Sổ Đi (`ĐI-01/2026`) kèm gợi ý số/ký hiệu văn bản đi.
- **Theo dõi Hạn xử lý (SLA)**: Hiển thị dải cảnh báo ngay trên đầu trang cho văn bản quá hạn hoặc còn ≤ 7 ngày phải phản hồi.
- **Liên kết 3 chiều**: Gắn trực tiếp công văn vào **Mã E-TBMT (`/bidding`)**, **Văn bản soạn thảo (`/editor`)** và **Tệp scan PDF (`/viewer`)**.
- **Soạn công văn trả lời 1 chạm**: Nhấn **Trả lời** trên một công văn đến để tự động sinh mẫu công văn phúc đáp NĐ 30 tham chiếu đúng số hiệu đến và mở sang `/editor`.
- **Xuất Sổ Công văn (`.xlsx`)**: Xuất toàn bộ Sổ Đến và Sổ Đi ra Excel lưu vào `/library`.

---

## 3. Đối chiếu Bảng giá E-HSMT vs E-HSDT (`/excel`)

Tại mục **Excel & Chuẩn hóa VN (`/excel`)**, chọn tab **Đối chiếu E-HSMT / E-HSDT**:

1. Tải lên bảng tiên lượng/mời thầu chuẩn (E-HSMT) và bảng giá dự thầu (E-HSDT), hoặc bấm **Nạp 2 bảng mẫu Demo** để thử ngay.
2. Hệ thống tự nhận diện cột *Mã hiệu, Tên hạng mục, ĐVT, Khối lượng, Đơn giá, Thành tiền* và kiểm tra tự động 4 nhóm lỗi:
   - `Lệch khối lượng` (`SL E-HSDT != SL E-HSMT`)
   - `Lỗi phép tính` (`Thành tiền khai báo != SL × Đơn giá`)
   - `Thiếu dòng` (có trong E-HSMT nhưng nhà thầu bỏ sót)
   - `Phát sinh thêm` (dòng ngoài E-HSMT)
3. Xuất báo cáo **Đối chiếu Giá thầu (`.xlsx`)** có tổng hợp chênh lệch và chi tiết từng dòng bất thường.

---

## 4. Giải ngân, Bảo hành & Phụ lục Hợp đồng (`/contracts`)

Trong **Bộ Hợp đồng (`/contracts`)**, mỗi hồ sơ hợp đồng có thêm nút **Giải ngân (%)**:

- **Khởi tạo nhanh lịch thanh toán (30% / 50% / 20%)** hoặc tự thêm/sửa từng đợt tạm ứng, thanh toán giai đoạn, quyết toán.
- Đánh dấu trạng thái từng đợt (`Dự kiến` / `Đã xuất HĐ` / `Đã thanh toán`) để tự động cộng dồn số tiền đã giải ngân.
- Quản lý **Thời hạn bảo hành** (số tháng & ngày hết hạn bảo hành).
- Khi **Tạo Phụ lục điều chỉnh**, hệ thống ghi nhận giá trị trước điều chỉnh để đối chiếu mức chênh lệch giá trị hợp đồng.

---

## 5. Chèn nhanh biến Gói thầu & Đối tác trong Editor (`/editor`)

Trên thanh công cụ **Soạn thảo (`/editor`)**, nhấn **Chèn Gói thầu** để chọn nhanh một gói thầu từ `/bidding` và/hoặc đối tác từ `/contracts`, điền tự động *Cơ quan ban hành, Kính gửi, Trích yếu* và chèn khối thông tin gói thầu vào thân văn bản Nghị định 30.
