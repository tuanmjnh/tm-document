# 01. Tổng quan & Bắt đầu nhanh

Chào mừng bạn đến với **TM Document** — Studio xử lý văn bản, chuẩn hóa thể thức hành chính Việt Nam, chuyển đổi tài liệu và công cụ PDF/Ảnh hoạt động mượt mà cả khi ngoại tuyến (PWA).

## Các phân hệ chính

| Phân hệ | Đường dẫn | Chức năng chính |
| :--- | :--- | :--- |
| **Tổng quan** | `/` | Bảng điều khiển nhanh, lịch đóng thầu/SLA, model AI đang dùng và công cụ tìm kiếm |
| **Soạn thảo & Thể thức** | `/editor` | Soạn thảo văn bản theo khối, tự động kiểm tra & sửa lỗi thể thức NĐ 30/2020 |
| **Xem, Sửa & Ký số PDF** | `/viewer` | Mở & chỉnh sửa trực tiếp PDF, DOCX, XLSX, Markdown, HTML và ký số USB Token / `.p12` |
| **Bộ Hợp đồng (Contract)** | `/contracts` | Tạo trọn bộ 3–5 chứng từ `.docx`/`.zip`, theo dõi giải ngân đợt, bảo hành & phụ lục điều chỉnh |
| **Quản lý Đấu thầu** | `/bidding` | Theo dõi quy trình 7 giai đoạn / 4 bước (Luật 22/2023), tính bảo lãnh, xuất Excel & ZIP |
| **Hồ sơ Năng lực** | `/capacity` | Lưu hợp đồng tương tự, cảnh báo chứng chỉ nhân sự, tài chính 3 năm & xuất bảng E-HSDT |
| **Sổ Công văn Đến / Đi** | `/dispatch` | Cấp số NĐ 30, nhắc hạn trả lời SLA, liên kết gói thầu & tạo công văn phúc đáp 1 chạm |
| **So sánh & Đối chiếu** | `/compare` | Đối chiếu khác biệt câu chữ, điều khoản giữa các phiên bản văn bản/hợp đồng |
| **Excel & Đối chiếu E-HSMT** | `/excel` | Gộp `.xlsx`/`.csv`, chuẩn hóa VN và đối chiếu bảng giá E-HSMT vs E-HSDT (lệch KL, lỗi nhân) |
| **Chuyển đổi tài liệu** | `/convert` | Chuyển đổi qua lại giữa DOCX, Markdown, HTML, CSV, JSON, XML, PDF & OCR AI |
| **Công cụ PDF & DOCX** | `/pdf` | Ghép PDF, tách trang, xoay trang, ký tên, đóng dấu đỏ, QR và chuyển ảnh sang PDF |
| **Studio Ảnh & Icon** | `/image` | Cắt, đổi kích thước, xóa nền, tạo bộ icon PWA/Favicon/ICO |
| **Tiện ích mở rộng** | `/utilities` | Soát lỗi chính tả VI/EN, xử lý văn bản, mã hóa, Hash/JWT và thư viện Icon |
| **Thư viện & Nhật ký** | `/library` | Quản lý tệp đầu vào/đầu ra, thùng rác và lịch sử tác vụ |
| **Bộ quy chuẩn VN** | `/profiles` | Quản lý các bộ quy tắc thể thức (NĐ 30/2020, 05-HD/VPTW) và tạo bản tùy biến |
| **AI, Storage & PWA** | `/settings` | Cấu hình đa nhà cung cấp AI/Storage, sao lưu đám mây, kiểm tra quota & cache PWA |

## Điều hướng & Lưu trạng thái trang
- Mỗi phân hệ đều có đường dẫn URL riêng (ví dụ `/editor`, `/convert`, `/settings`).
- Khi bạn nhấn **F5** (tải lại trang), ứng dụng giữ nguyên đúng trang và tab bạn đang làm việc.
- Cài đặt giao diện **Sáng / Tối / Hệ thống** và ngôn ngữ **Tiếng Việt / English** được lưu tự động tại góc phải trên cùng (**Cài đặt nhanh hệ thống**).
