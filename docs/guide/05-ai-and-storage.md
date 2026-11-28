# 05. Cấu hình AI, Storage & PWA Ngoại tuyến

## Quản lý đa nhà cung cấp AI (`/settings?tab=ai`)
- Hỗ trợ sẵn **Google AI (Gemini - Máy chủ)** sử dụng `GEMINI_API_KEY` từ biến môi trường, cùng nhiều nhà cung cấp chuẩn OpenAI-compatible, Anthropic và **Ollama cục bộ** (`http://127.0.0.1:11434/v1`).
- Nhấn **Kiểm tra** hoặc **Kiểm tra tất cả** để đo độ trễ (`ms`), danh sách model khả dụng và phát hiện sớm lỗi hết hạn mức (`HTTP 429 Quota Exceeded`).
- Sử dụng **Bộ chọn Model** trên thanh tiêu đề để chuyển nhanh giữa các model đang bật.

## Quản lý Storage & Bộ nhớ đệm PWA (`/settings?tab=storage` & `pwa`)
- Theo dõi dung lượng IndexedDB đang sử dụng, hiệu suất L1 Cache và trạng thái Service Worker.
- Bạn có thể **Sao lưu toàn bộ dữ liệu** ra tệp `.json` hoặc **Xóa dữ liệu cục bộ** khi cần làm mới hoàn toàn.

## Cài đặt PWA về thiết bị
- Trên Chrome/Edge/Cốc Cốc: nhấn nút **Cài đặt ứng dụng** ở góc dưới thanh bên trái để chạy TM Document như một ứng dụng độc lập và sử dụng mượt mà khi mất mạng.
