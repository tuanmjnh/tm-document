# 01. Tổng quan & Bắt đầu nhanh

Chào mừng bạn đến với **TM Document** — Studio xử lý văn bản, chuẩn hóa thể thức hành chính Việt Nam, chuyển đổi tài liệu và công cụ PDF/Ảnh hoạt động mượt mà cả khi ngoại tuyến (PWA).

## Các phân hệ chính

| Phân hệ | Đường dẫn | Chức năng chính |
| :--- | :--- | :--- |
| **Tổng quan** | `/` | Bảng điều khiển nhanh, trạng thái kết nối, model AI đang dùng và công cụ tìm kiếm |
| **Soạn thảo & Thể thức** | `/editor` | Soạn thảo văn bản theo khối, tự động kiểm tra & sửa lỗi thể thức NĐ 30/2020 |
| **Chuyển đổi tài liệu** | `/convert` | Chuyển đổi qua lại giữa DOCX, Markdown, HTML, CSV, JSON, XML, PDF |
| **Công cụ PDF & DOCX** | `/pdf` | Ghép PDF, tách trang, xoay trang, đóng dấu (watermark) và chuyển ảnh sang PDF |
| **Studio Ảnh & Icon** | `/image` | Cắt, đổi kích thước, xóa nền, tạo bộ icon PWA/Favicon/ICO |
| **Thư viện & Nhật ký** | `/library` | Quản lý tệp đầu vào/đầu ra, thùng rác và lịch sử tác vụ |
| **Bộ quy chuẩn VN** | `/profiles` | Quản lý các bộ quy tắc thể thức (NĐ 30/2020, 05-HD/VPTW) và tạo bản tùy biến |
| **AI, Storage & PWA** | `/settings` | Cấu hình đa nhà cung cấp AI/Storage, kiểm tra quota và quản lý cache PWA |

## Điều hướng & Lưu trạng thái trang
- Mỗi phân hệ đều có đường dẫn URL riêng (ví dụ `/editor`, `/convert`, `/settings`).
- Khi bạn nhấn **F5** (tải lại trang), ứng dụng giữ nguyên đúng trang và tab bạn đang làm việc.
- Cài đặt giao diện **Sáng / Tối / Hệ thống** và ngôn ngữ **Tiếng Việt / English** được lưu tự động tại góc phải trên cùng (**Cài đặt nhanh hệ thống**).
