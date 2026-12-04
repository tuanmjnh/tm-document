# 05. Cấu hình AI, Chrome Built-in AI (Offline), Storage & PWA

## Quản lý đa nhà cung cấp AI (`/settings?tab=ai`)
- Hỗ trợ sẵn **Google AI (Gemini - Máy chủ)** sử dụng `GEMINI_API_KEY` từ biến môi trường, **Chrome Built-in AI (Gemini Nano — Offline)** không cần API key, cùng hơn 20 nhà cung cấp chuẩn OpenAI-compatible, Anthropic và **Ollama cục bộ** (`http://127.0.0.1:11434/v1`).
- Nhấn **Kiểm tra** hoặc **Kiểm tra tất cả** để đo độ trễ (`ms`), tải danh sách model khả dụng và phát hiện sớm lỗi hết hạn mức (`HTTP 429 Quota Exceeded`).
- Sử dụng **Bộ chọn Model** trên thanh tiêu đề để chuyển nhanh giữa các model đang bật.

## Chrome Built-in AI (Gemini Nano & Small Expert Models — 100% Ngoại tuyến)
- Hoạt động trực tiếp trên **Chrome Desktop 138+** có hỗ trợ Gemini Nano: miễn phí hoàn toàn, không cần API key và dữ liệu tài liệu/hợp đồng nhạy cảm **không rời khỏi thiết bị**.
- Vào **Cài đặt → Nhà cung cấp AI** để xem bảng trạng thái 6 API cục bộ (`Gemini Nano`, `Dịch vi ↔ en`, `Tóm tắt`, `Viết lại`, `Soát lỗi`, `Soạn thảo`) và bấm **Tải model Chrome AI** (theo thao tác click của người dùng).
- Khi đã tải xong, TM Document tự động kích hoạt:
  - **Dự phòng ngoại tuyến (Offline Fallback):** Tự chạy Gemini Nano cục bộ khi mất mạng.
  - **Soát lỗi chính tả cục bộ (`Proofreader`)**, **Tóm tắt nhanh (`Summarizer`)**, **Viết lại văn phong (`Rewriter`)**.
  - **Dịch song ngữ Việt ↔ Anh (`Translator`)** giữ nguyên tuyệt đối các biến `{{...}}` trong mẫu Word và Contract Studio.
  - **Trích xuất dữ liệu (`extractJSON`)** để điền nhanh Bên A/Bên B & hàng hóa từ Email/Tin nhắn vào Contract Studio.

## Quản lý Storage & Bộ nhớ đệm PWA (`/settings?tab=storage` & `pwa`)
- Theo dõi dung lượng IndexedDB đang sử dụng, hiệu suất L1 Cache và trạng thái Service Worker.
- Hỗ trợ **Tải sẵn toàn bộ ứng dụng ngoại tuyến** (bao gồm `/editor`, `/contracts`, `/pdf`, `/templates`...) và chỉ lưu tài sản tĩnh, tuyệt đối không cache dữ liệu API tài khoản cá nhân.
- Bạn có thể **Sao lưu toàn bộ dữ liệu** ra tệp `.json` hoặc **Xóa dữ liệu cục bộ** khi cần làm mới hoàn toàn.

## Cài đặt PWA về thiết bị
- Trên Chrome/Edge/Cốc Cốc: nhấn nút **Cài đặt ứng dụng** ở góc dưới thanh bên trái để chạy TM Document như một ứng dụng độc lập và sử dụng mượt mà khi mất mạng.
