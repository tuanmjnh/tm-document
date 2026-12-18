# 07. Quản lý Quy trình Đấu thầu & Checklist (e-GP)

Phân hệ **Quản lý Đấu thầu** (`/bidding`) giúp **Chủ đầu tư / Bên mời thầu** và **Nhà thầu** theo dõi song song toàn bộ vòng đời gói thầu theo **Luật Đấu thầu số 22/2023/QH15** và **Nghị định 24/2024/NĐ-CP**, đồng thời liên thông trực tiếp với Soạn thảo NĐ 30/2020, Ký số PDF và Bộ Hợp đồng.

## 1. Hai chế độ quy trình & Phân loại gói thầu
- **Quy trình chuẩn 7 giai đoạn (Đấu thầu rộng rãi / Chào hàng cạnh tranh / Đấu thầu hạn chế / Mua sắm trực tiếp):**
  1. *Giai đoạn 1:* Chuẩn bị đầu tư & Kế hoạch lựa chọn nhà thầu (`KHLCNT`)
  2. *Giai đoạn 2:* Chuẩn bị lựa chọn nhà thầu (Lập, thẩm định, phê duyệt `E-HSMT` / Chuẩn bị liên danh & hạn mức tín dụng)
  3. *Giai đoạn 3:* Tổ chức lựa chọn nhà thầu (Phát hành `E-TBMT`, làm rõ, bảo đảm dự thầu, nộp `E-HSDT` & mở thầu)
  4. *Giai đoạn 4:* Đánh giá `E-HSDT`, đối chiếu tài liệu & thương thảo
  5. *Giai đoạn 5:* Thẩm định, phê duyệt & công khai Kết quả lựa chọn nhà thầu (`KQLCNT`)
  6. *Giai đoạn 6:* Bảo đảm thực hiện hợp đồng, hoàn thiện & ký kết hợp đồng điện tử
  7. *Giai đoạn 7:* Thực hiện hợp đồng, nghiệm thu, thanh toán & thanh lý
- **Quy trình rút gọn 4 bước (Chỉ định thầu rút gọn):** Tự động áp dụng khi chọn hình thức **Chỉ định thầu** và bật chế độ rút gọn (phù hợp gói thầu quy mô hạn mức theo NĐ 24/2024/NĐ-CP).
- **Tự động thích ứng hồ sơ đầu ra theo loại gói thầu:** Hệ thống tự điều chỉnh yêu cầu chứng từ đặc thù cho từng loại gói (`GOODS` — CO/CQ, Packing List, Bảo hành; `CONSTRUCTION` — Nhật ký thi công, Bản vẽ hoàn công; `CONSULTING` — Chứng chỉ hành nghề, Báo cáo chuyên môn; `NON_CONSULTING` — Biên bản SLA định kỳ; `MIXED` — EPC).

## 2. Khởi tạo nhanh gói thầu (3 cách)
1. **Nhập E-TBMT / E-HSMT tự động (Nút `Nhập E-TBMT`):** Dán đoạn văn bản Thông báo mời thầu từ Hệ thống mạng đấu thầu quốc gia (`e-GP`) hoặc tải lên tệp `.docx` / `.pdf` / `.txt`.
   - Có mạng & đã bật AI Provider: Nhấn **Bóc tách bằng AI** để trích xuất thông minh mã `IB...`, mã `PL...`, tên gói thầu, chủ đầu tư, giá gói thầu, ngày đóng thầu, hình thức LCNT và loại hợp đồng.
   - Không có mạng hoặc không dùng AI: Nhấn **Tách nhanh (Offline)** để bóc tách tức thì bằng bộ lọc quy tắc cục bộ.
2. **Tạo thủ công (Nút `Tạo gói thầu`):** Chọn Chủ đầu tư / Nhà thầu từ Danh bạ Đối tác, nhập giá gói thầu và **Ngày đóng thầu** để hệ thống tự tính hạn chót cho các mốc SLA quan trọng (làm rõ trước 3 ngày làm việc, trả lời trước 2 ngày làm việc, mở thầu sau 02 giờ, công khai KQLCNT...).
3. **Dữ liệu mẫu chuẩn:** Hệ thống cài sẵn 2 gói thầu mẫu (*Mua sắm thiết bị CNTT 7 giai đoạn* và *Chỉ định thầu rút gọn 4 bước*). Bạn có thể khôi phục bất kỳ lúc nào qua menu **Xuất hồ sơ → Khôi phục dữ liệu mẫu**.

## 3. Làm việc theo góc nhìn 2 bên & Chi tiết đầu việc
- **Chuyển đổi góc nhìn tức thì:** Chọn **Song song 2 bên**, **Chủ đầu tư** hoặc **Nhà thầu** ở góc phải thẻ gói thầu để lọc đúng phần việc thuộc trách nhiệm của đơn vị bạn (các đầu việc `2 bên` luôn hiển thị ở cả hai chế độ).
- **4 tab quản trị chuyên sâu:**
  - **Lộ trình 7 giai đoạn:** Bảng công việc gộp theo giai đoạn kèm *Điểm chạm đồng bộ 2 bên* và nút hành động nhanh ngay trên dòng.
  - **Checklist hồ sơ đầu ra:** Bảng tổng hợp toàn bộ chứng từ bắt buộc và số tệp đã đính kèm cho từng bước.
  - **Mốc SLA & Bảo lãnh:**
    - *Bộ tính Bảo lãnh Luật 22/2023:* Tự tính giá trị **Bảo đảm dự thầu** (1%–3%), **Bảo đảm thực hiện hợp đồng** (2%–10%) và **ngày hết hạn bảo lãnh tối thiểu** (`Hiệu lực E-HSDT + 30 ngày` tính từ ngày đóng thầu).
    - *Bảng đếm ngược SLA:* Đánh dấu cảnh báo đỏ (quá hạn), vàng (còn ≤ 3 ngày), kèm nút **Gửi nhắc việc SLA** vào Trung tâm Thông báo PWA & hiển thị trên **Trang Tổng quan (`/`)**.
  - **Lịch sử:** Ghi nhận nhật ký theo thời gian thực (tạo/sửa gói thầu, đổi trạng thái, đính kèm tài liệu, liên kết hợp đồng, rà soát AI).

## 4. Liên thông Soạn thảo, Ký số PDF & Bộ Hợp đồng
Nhấn vào bất kỳ đầu việc nào để mở bảng chi tiết bên phải (`Slideover`) với các tiện ích liên thông:
- **Soạn nhanh văn bản NĐ 30/2020:** Với các bước có biểu mẫu (Đề nghị làm rõ E-HSMT, Công văn trả lời làm rõ, Tờ trình KQLCNT, Bảo lãnh, Biên bản thương thảo...), nhấn **Soạn** để sinh sẵn văn bản chuẩn thể thức và mở ngay trong **Editor (`/editor`)**, đồng thời tự động gắn vào đầu việc.
- **Đính kèm & Ký số PDF (`/viewer`):** Gắn tệp từ **Thư viện** (`/library`), từ **Editor**, hoặc dán **liên kết e-GP**. Với tệp PDF trong Thư viện hoặc văn bản Editor (tự động xuất sang PDF A4), nhấn **Ký số** để mở thẳng sang trình **Ký số USB Token / `.p12`** (`/viewer`).
- **Liên kết sang Contract Studio (`/contracts`):** Ở bước thương thảo / ký kết hợp đồng (`INV-6.1`, `CON-6.1`, `SHORT-4.1`), nhấn **Tạo bộ Hợp đồng / Mở bộ Hợp đồng** để chuyển thông tin gói thầu, giá gói thầu và 2 bên sang bộ chứng từ Hợp đồng hoàn chỉnh.
- **AI Rà soát E-HSMT / Rủi ro hợp đồng:** Sinh checklist kiểm tra chéo, soạn câu hỏi làm rõ E-HSMT hoặc phân tích rủi ro thương thảo hợp đồng và lưu thẳng ghi chú vào gói thầu.

## 5. Xuất báo cáo, Đóng gói Hồ sơ & Đồng bộ Cloud
- **Xuất bảng Tiến độ Excel (`.xlsx`):** Tạo file Excel 2 sheet (*Tổng quan gói thầu* và *Checklist chi tiết theo loại gói*), tự động lưu bản sao vào `/library`.
- **Đóng gói trọn bộ Hồ sơ (`.zip`):** Nén toàn bộ văn bản `.docx`, các tệp đính kèm được phân thư mục theo từng giai đoạn (`01-...`, `02-...`), danh sách liên kết `e-GP` và ghi chú rà soát AI thành 1 tệp `.zip` hoàn chỉnh.
- **Lưu trữ Offline & Đồng bộ Cloud:** Dữ liệu lưu cục bộ trên trình duyệt (`IndexedDB`). Khi đăng nhập Google, nhấn **Đồng bộ Cloud** ở góc trên để đồng bộ và gộp lịch sử giữa nhiều thiết bị.
