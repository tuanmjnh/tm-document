# Chính sách Bảo mật — TM Document

**Cập nhật lần cuối:** 28/11/2026  
**Ứng dụng:** TM Document  
**Trang chủ:** `/`

---

## 1. Giới thiệu
TM Document cam kết bảo vệ quyền riêng tư và dữ liệu cá nhân của người dùng. Chính sách này giải thích cách ứng dụng thu thập, xử lý, lưu trữ và bảo vệ thông tin khi bạn sử dụng TM Document trên trình duyệt web, PWA hoặc thông qua tích hợp Google Cloud / Google APIs.

## 2. Nguyên tắc xử lý dữ liệu cục bộ (Local-First)
Phần lớn các tác vụ cốt lõi của TM Document hoạt động **trực tiếp trên trình duyệt** của bạn:
- **Soạn thảo, kiểm tra thể thức NĐ 30/2020, chuyển đổi DOCX/PDF/Excel, xử lý ảnh/icon**: Thực thi 100% ở phía client, không gửi tệp tin lên máy chủ bên thứ ba.
- **Lưu trữ cục bộ**: Bản thảo tài liệu, bộ quy chuẩn (Style Profiles), tệp thư viện và cấu hình nhà cung cấp được lưu trong **IndexedDB** và **localStorage** trên thiết bị của bạn.
- **Khóa phiên (Session Secrets)**: API key do bạn nhập cho nhà cung cấp bên thứ ba chỉ được lưu tạm thời trong **sessionStorage** của tab hiện tại và không lưu xuống cơ sở dữ liệu máy chủ.

## 3. Dữ liệu khi sử dụng tính năng AI & API máy chủ
- Khi bạn chủ động kích hoạt tác vụ AI (phân tích, rà soát văn phong, OCR trang tài liệu), nội dung bạn chọn sẽ được gửi qua endpoint `/api/v1/ai/tasks` tới nhà cung cấp AI mà bạn đã cấu hình (Google Gemini, OpenAI-compatible, Anthropic hoặc Ollama cục bộ).
- TM Document **không** bán, chia sẻ hoặc sử dụng nội dung tài liệu của bạn để huấn luyện mô hình.

## 4. Quyền truy cập Google APIs (Google Cloud Console)
Nếu bạn kết nối các dịch vụ Google (như Google Drive hoặc Google Workspace) thông qua OAuth 2.0:
- Ứng dụng chỉ yêu cầu phạm vi quyền (scopes) tối thiểu cần thiết để thực hiện tác vụ bạn yêu cầu.
- Việc sử dụng và truyền dữ liệu nhận được từ Google APIs của TM Document tuân thủ **Google API Services User Data Policy**, bao gồm các yêu cầu về **Limited Use**.

## 5. Bảo mật & Quyền kiểm soát của người dùng
- Bạn có thể xem, xuất sao lưu (JSON) hoặc xóa toàn bộ dữ liệu cục bộ bất kỳ lúc nào trong mục **AI, Storage & PWA** hoặc **Cài đặt nhanh hệ thống**.
- Mọi kết nối ra ngoài máy chủ đều áp dụng kiểm tra HTTPS và chặn địa chỉ nội bộ (SSRF protection).

## 6. Liên hệ
Nếu có câu hỏi về Chính sách Bảo mật hoặc yêu cầu liên quan đến dữ liệu, vui lòng liên hệ quản trị viên qua trang dự án hoặc email hỗ trợ được khai báo trên Google Cloud Console.
