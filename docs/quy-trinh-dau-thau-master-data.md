# BỘ DỮ LIỆU QUY TRÌNH ĐẤU THẦU TOÀN DIỆN (CHỦ ĐẦU TƯ & NHÀ THẦU)

> **Cơ sở pháp lý:** Luật Đấu thầu số 22/2023/QH15 và Nghị định 24/2024/NĐ-CP.  
> **Mục đích sử dụng:** Làm dữ liệu nguồn (Master Data) xây dựng ứng dụng Next.js hỗ trợ trực quan hóa quy trình, kiểm tra chéo hồ sơ (Checklist) và theo dõi tiến độ công việc (Tracking) cho cả hai vai trò.

---

## PHẦN 1: DANH MỤC DỮ LIỆU CỐT LÕI (ENUMS / FILTERS)

Dùng để thiết lập bộ lọc, thẻ phân loại (tags) và cấu hình gói thầu khi khởi tạo dự án trên app.

### 1.1. Loại gói thầu (`package_type`)
| Mã (Code) | Tên hiển thị | Đặc trưng hồ sơ nghiệm thu chính |
| :--- | :--- | :--- |
| `GOODS` | Mua sắm hàng hóa | CO/CQ, Packing List, Biên bản bàn giao lắp đặt, Bảo hành |
| `CONSTRUCTION` | Xây lắp | Hồ sơ hoàn công, Nhật ký thi công, Nghiệm thu vật liệu đầu vào, Bản vẽ hoàn công |
| `CONSULTING` | Dịch vụ tư vấn | Báo cáo chuyên môn, Hồ sơ thiết kế, Thuyết minh, Chứng chỉ hành nghề |
| `NON_CONSULTING` | Dịch vụ phi tư vấn | Biên bản xác nhận khối lượng định kỳ, SLA (Cam kết chất lượng dịch vụ) |
| `MIXED` | Gói thầu hỗn hợp (EP, EC, PC, EPC) | Tổng hợp hồ sơ thiết kế + hàng hóa + thi công hoàn công |

### 1.2. Hình thức lựa chọn nhà thầu (`selection_method`)
* `OPEN_BIDDING`: Đấu thầu rộng rãi (Phổ biến nhất, áp dụng quy trình đầy đủ 7 giai đoạn).
* `COMPETITIVE_OFFERING`: Chào hàng cạnh tranh (Gói thầu quy mô nhỏ, thông dụng).
* `DIRECT_APPOINTMENT`: Chỉ định thầu (Áp dụng quy trình thông thường hoặc rút gọn).
* `LIMITED_BIDDING`: Đấu thầu hạn chế (Yêu cầu kỹ thuật cao/đặc thù).
* `DIRECT_PROCUREMENT`: Mua sắm trực tiếp.

### 1.3. Loại hợp đồng (`contract_type`)
* `LUMP_SUM`: Hợp đồng trọn gói.
* `FIXED_UNIT_PRICE`: Hợp đồng theo đơn giá cố định.
* `ADJUSTABLE_UNIT_PRICE`: Hợp đồng theo đơn giá điều chỉnh.
* `TIME_BASED`: Hợp đồng theo thời gian.
* `OUTPUT_BASED`: Hợp đồng theo kết quả đầu ra.

### 1.4. Trạng thái công việc trên App (`task_status`)
* `TODO`: Chưa thực hiện
* `IN_PROGRESS`: Đang thực hiện
* `REVIEWING`: Chờ thẩm định / Chờ phê duyệt
* `COMPLETED`: Hoàn thành
* `BLOCKED`: Bị tắc nghẽn / Đang làm rõ / Có kiến nghị

---

## PHẦN 2: QUY TRÌNH CHI TIẾT 7 GIAI ĐOẠN (SONG SONG 2 BÊN)

Áp dụng chuẩn cho **Đấu thầu qua mạng** trên Hệ thống mạng đấu thầu quốc gia (e-GP).

### GIAI ĐOẠN 1: CHUẨN BỊ ĐẦU TƯ & KẾ HOẠCH LỰA CHỌN NHÀ THẦU (KHLCNT)
* **Mục tiêu:** Chốt chủ trương, nguồn vốn, giá gói thầu và công khai kế hoạch đấu thầu.
* **Điểm chạm 2 bên:** Chủ đầu tư đăng tải KHLCNT lên hệ thống e-GP → Nhà thầu nhìn thấy thông tin dự án sắp mở để chuẩn bị trước.

#### Phía Chủ đầu tư (`INVESTOR`)
- [ ] **INV-1.1:** Lập, thẩm định và phê duyệt Dự án đầu tư hoặc Dự toán mua sắm.
  * *Hồ sơ đầu ra:* Quyết định phê duyệt dự án / Quyết định phê duyệt dự toán.
- [ ] **INV-1.2:** Thu thập báo giá, thẩm định giá để xác định giá gói thầu.
  * *Hồ sơ đầu ra:* Chứng thư thẩm định giá hoặc Biên bản tổng hợp báo giá.
- [ ] **INV-1.3:** Lập, thẩm định và phê duyệt Kế hoạch lựa chọn nhà thầu (KHLCNT).
  * *Hồ sơ đầu ra:* Tờ trình, Báo cáo thẩm định, Quyết định phê duyệt KHLCNT.
- [ ] **INV-1.4:** Đăng tải KHLCNT lên Hệ thống mạng đấu thầu quốc gia (trong vòng 05 ngày làm việc kể từ ngày phê duyệt).
  * *Hồ sơ đầu ra:* Mã KHLCNT công khai trên e-GP.

#### Phía Nhà thầu (`CONTRACTOR`)
- [ ] **CON-1.1:** Theo dõi, săn tin các KHLCNT phù hợp với năng lực trên e-GP.
  * *Hồ sơ đầu ra:* Danh sách gói thầu tiềm năng (Pipeline).
- [ ] **CON-1.2:** Đánh giá sơ bộ tính khả thi (Go / No-Go) dựa trên giá gói thầu, nguồn vốn và thời gian tổ chức.
  * *Hồ sơ đầu ra:* Phiếu đánh giá cơ hội dự thầu.
- [ ] **CON-1.3:** Kiểm tra và cập nhật hồ sơ năng lực trên hệ thống e-GP (Báo cáo tài chính, hợp đồng tương tự, nhân sự chủ chốt, thiết bị).
  * *Hồ sơ đầu ra:* Tài khoản e-GP đạt trạng thái hợp lệ, không bị khóa/nợ phí.

---

### GIAI ĐOẠN 2: CHUẨN BỊ LỰA CHỌN NHÀ THẦU (LẬP E-HSMT)
* **Mục tiêu:** Xây dựng bộ tiêu chí "đề bài" minh bạch, không cài cắm tiêu chí hạn chế cạnh tranh.
* **Điểm chạm 2 bên:** Chưa tương tác trực tiếp (Chủ đầu tư làm nội bộ; Nhà thầu chuẩn bị nguồn lực/liên danh).

#### Phía Chủ đầu tư (`INVESTOR`)
- [ ] **INV-2.1:** Thành lập Tổ chuyên gia (đảm bảo thành viên có chứng chỉ nghiệp vụ đấu thầu) hoặc thuê đơn vị tư vấn đấu thầu.
  * *Hồ sơ đầu ra:* Quyết định thành lập Tổ chuyên gia / Hợp đồng tư vấn.
- [ ] **INV-2.2:** Lập Hồ sơ mời thầu qua mạng (E-HSMT) bao gồm: Tiêu chuẩn năng lực kinh nghiệm, Yêu cầu kỹ thuật, Biểu mẫu dự thầu, Điều kiện hợp đồng.
  * *Hồ sơ đầu ra:* Dự thảo E-HSMT.
- [ ] **INV-2.3:** Thẩm định và phê duyệt E-HSMT.
  * *Hồ sơ đầu ra:* Báo cáo thẩm định E-HSMT, Quyết định phê duyệt E-HSMT.

#### Phía Nhà thầu (`CONTRACTOR`)
- [ ] **CON-2.1:** Tìm kiếm đối tác liên danh hoặc nhà cung cấp/nhà sản xuất (xin thư ủy quyền bán hàng nếu là gói hàng hóa).
  * *Hồ sơ đầu ra:* Thỏa thuận nguyên tắc liên danh / Báo giá đầu vào từ hãng.
- [ ] **CON-2.2:** Rà soát hạn mức tín dụng tại ngân hàng để sẵn sàng phát hành Bảo lãnh dự thầu.
  * *Hồ sơ đầu ra:* Xác nhận hạn mức tín dụng/bảo lãnh.

---

### GIAI ĐOẠN 3: TỔ CHỨC LỰA CHỌN NHÀ THẦU (PHÁT HÀNH, NỘP & MỞ THẦU)
* **Mục tiêu:** Công khai mời thầu, tiếp nhận hồ sơ và mở thầu công khai.
* **Thời gian chuẩn bị E-HSDT:** Tối thiểu 18 ngày (đấu thầu rộng rãi trong nước), 09 ngày (chào hàng cạnh tranh / gói quy mô nhỏ).
* **Điểm chạm 2 bên:** Hỏi - đáp làm rõ E-HSMT trên e-GP → Nộp E-HSDT → Mở thầu tự động.

#### Phía Chủ đầu tư (`INVESTOR`)
- [ ] **INV-3.1:** Đăng tải Thông báo mời thầu (E-TBMT) và phát hành miễn phí E-HSMT trên hệ thống e-GP.
  * *Hồ sơ đầu ra:* Mã E-TBMT công khai.
- [ ] **INV-3.2:** Tiếp nhận yêu cầu làm rõ E-HSMT và trả lời công khai trên hệ thống (trước thời điểm đóng thầu tối thiểu 02 ngày làm việc).
  * *Hồ sơ đầu ra:* Văn bản làm rõ E-HSMT / Quyết định sửa đổi E-HSMT (nếu có).
- [ ] **INV-3.3:** Thực hiện mở thầu tự động ngay sau thời điểm đóng thầu (trong vòng 02 giờ).
  * *Hồ sơ đầu ra:* Biên bản mở thầu điện tử (E-BMT).

#### Phía Nhà thầu (`CONTRACTOR`)
- [ ] **CON-3.1:** Tải E-HSMT và phân tích chi tiết các yêu cầu về pháp lý, năng lực, kỹ thuật, tài chính.
  * *Hồ sơ đầu ra:* Bảng phân công lập hồ sơ dự thầu (Checklist E-HSDT).
- [ ] **CON-3.2:** Gửi yêu cầu làm rõ E-HSMT lên hệ thống (trước thời điểm đóng thầu tối thiểu 03 ngày làm việc) nếu phát hiện điểm mâu thuẫn hoặc chưa rõ.
  * *Hồ sơ đầu ra:* Văn bản đề nghị làm rõ trên e-GP.
- [ ] **CON-3.3:** Lập Bảo đảm dự thầu (bảo lãnh ngân hàng điện tử hoặc cam kết dự thầu tùy giá trị gói thầu).
  * *Hồ sơ đầu ra:* Thư bảo lãnh dự thầu hợp lệ (đúng giá trị, đúng thời hạn hiệu lực).
- [ ] **CON-3.4:** Hoàn thiện Hồ sơ dự thầu (E-HSDT), kiểm tra chéo (đặc biệt là giá dự thầu, giảm giá, tính hợp lệ) và nộp lên hệ thống e-GP trước giờ đóng thầu.
  * *Hồ sơ đầu ra:* Biên nhận nộp E-HSDT thành công trên e-GP.
- [ ] **CON-3.5:** Theo dõi kết quả mở thầu, lưu Biên bản mở thầu để đánh giá vị thế cạnh tranh về giá.
  * *Hồ sơ đầu ra:* Bản lưu Biên bản mở thầu.

---

### GIAI ĐOẠN 4: ĐÁNH GIÁ E-HSDT, ĐỐI CHIẾU TÀI LIỆU & THƯƠNG THẢO
* **Mục tiêu:** Chấm thầu khách quan, xác minh tính trung thực của hồ sơ gốc và thống nhất chi tiết hợp đồng.
* **Điểm chạm 2 bên:** Chủ đầu tư gửi yêu cầu làm rõ E-HSDT → Nhà thầu phản hồi đúng hạn → Mời đối chiếu tài liệu gốc & thương thảo.

#### Phía Chủ đầu tư (`INVESTOR`)
- [ ] **INV-4.1:** Tổ chuyên gia đánh giá E-HSDT theo trình tự: Tính hợp lệ → Năng lực & Kinh nghiệm → Kỹ thuật → Tài chính (hoặc theo phương thức 1 giai đoạn 2 túi hồ sơ).
  * *Hồ sơ đầu ra:* Bảng chấm điểm chi tiết của Tổ chuyên gia.
- [ ] **INV-4.2:** Gửi yêu cầu làm rõ E-HSDT trên hệ thống (nếu nhà thầu thiếu tài liệu chứng minh hoặc có điểm chưa rõ).
  * *Hồ sơ đầu ra:* Công văn yêu cầu làm rõ E-HSDT.
- [ ] **INV-4.3:** Mời nhà thầu xếp hạng thứ nhất vào đối chiếu tài liệu gốc (Bản gốc hợp đồng tương tự, bằng cấp nhân sự, báo cáo tài chính...).
  * *Hồ sơ đầu ra:* Biên bản đối chiếu tài liệu.
- [ ] **INV-4.4:** Tiến hành thương thảo hợp đồng (bắt buộc với gói tư vấn/hỗn hợp; tùy chọn với hàng hóa/xây lắp).
  * *Hồ sơ đầu ra:* Biên bản thương thảo hợp đồng.
- [ ] **INV-4.5:** Hoàn thiện Báo cáo đánh giá E-HSDT trình phê duyệt.
  * *Hồ sơ đầu ra:* Báo cáo đánh giá E-HSDT.

#### Phía Nhà thầu (`CONTRACTOR`)
- [ ] **CON-4.1:** Theo dõi thông báo trên e-GP hằng ngày để trả lời yêu cầu làm rõ E-HSDT đúng thời hạn quy định (thường tối thiểu 03 ngày làm việc).
  * *Hồ sơ đầu ra:* Văn bản giải trình, tài liệu bổ sung nộp trên e-GP.
- [ ] **CON-4.2:** Chuẩn bị đầy đủ bản gốc / bản sao công chứng hồ sơ để tham gia đối chiếu tài liệu theo giấy mời.
  * *Hồ sơ đầu ra:* Bộ hồ sơ gốc đối chiếu + Biên bản đối chiếu đã ký.
- [ ] **CON-4.3:** Tham gia thương thảo hợp đồng (chốt tiến độ, điều khoản thanh toán, nhân sự, bảo hành, không làm thay đổi giá trúng thầu).
  * *Hồ sơ đầu ra:* Biên bản thương thảo hợp đồng đã ký.

---

### GIAI ĐOẠN 5: THẨM ĐỊNH, PHÊ DUYỆT & CÔNG KHAI KẾT QUẢ (KQLCNT)
* **Mục tiêu:** Chính thức công bố đơn vị trúng thầu và xử lý kiến nghị (nếu có).
* **Điểm chạm 2 bên:** Chủ đầu tư đăng KQLCNT → Nhà thầu nhận Thông báo chấp thuận và trao hợp đồng (hoặc gửi kiến nghị nếu không trúng).

#### Phía Chủ đầu tư (`INVESTOR`)
- [ ] **INV-5.1:** Thẩm định kết quả lựa chọn nhà thầu.
  * *Hồ sơ đầu ra:* Báo cáo thẩm định KQLCNT.
- [ ] **INV-5.2:** Phê duyệt Kết quả lựa chọn nhà thầu (KQLCNT).
  * *Hồ sơ đầu ra:* Quyết định phê duyệt KQLCNT.
- [ ] **INV-5.3:** Đăng tải KQLCNT lên hệ thống e-GP (trong vòng 05 ngày làm việc) và gửi Thông báo chấp thuận E-HSDT và trao hợp đồng.
  * *Hồ sơ đầu ra:* Văn bản thông báo trúng thầu trên e-GP.
- [ ] **INV-5.4:** Giải quyết kiến nghị của các nhà thầu không trúng (nếu phát sinh trong vòng 10 ngày kể từ ngày đăng KQLCNT).
  * *Hồ sơ đầu ra:* Văn bản trả lời kiến nghị.

#### Phía Nhà thầu (`CONTRACTOR`)
- [ ] **CON-5.1:** *(Nếu trúng thầu)* Gửi văn bản chấp thuận trao hợp đồng đúng thời hạn quy định.
  * *Hồ sơ đầu ra:* Thư chấp thuận trao hợp đồng.
- [ ] **CON-5.2:** *(Nếu không trúng thầu)* Xem lý do trượt thầu trong KQLCNT; thực hiện quyền kiến nghị (nếu thấy đánh giá chưa khách quan) và yêu cầu giải tỏa Bảo lãnh dự thầu.
  * *Hồ sơ đầu ra:* Văn bản kiến nghị (nếu có) / Biên bản giải tỏa bảo lãnh dự thầu.

---

### GIAI ĐOẠN 6: HOÀN THIỆN, KÝ KẾT & THỰC HIỆN HỢP ĐỒNG
* **Mục tiêu:** Ký kết hợp đồng pháp lý và triển khai công việc thực tế đúng tiến độ, chất lượng.
* **Điểm chạm 2 bên:** Nộp bảo lãnh thực hiện hợp đồng → Ký hợp đồng → Phối hợp triển khai, báo cáo tiến độ, xử lý phát sinh/phụ lục.

#### Phía Chủ đầu tư (`INVESTOR`)
- [ ] **INV-6.1:** Kiểm tra tính hợp lệ của Bảo đảm thực hiện hợp đồng do nhà thầu nộp (giá trị 2%–10% giá hợp đồng).
  * *Hồ sơ đầu ra:* Bản gốc Thư bảo lãnh thực hiện hợp đồng.
- [ ] **INV-6.2:** Hoàn thiện và ký kết Hợp đồng chính thức; đăng tải thông tin hợp đồng lên e-GP.
  * *Hồ sơ đầu ra:* Hợp đồng kinh tế đã ký đóng dấu.
- [ ] **INV-6.3:** Thực hiện tạm ứng hợp đồng (nếu có quy định và nhà thầu đã nộp bảo lãnh tạm ứng).
  * *Hồ sơ đầu ra:* Ủy nhiệm chi tạm ứng.
- [ ] **INV-6.4:** Tổ chức giám sát tiến độ, chất lượng (tự giám sát hoặc thuê Tư vấn giám sát), xử lý phụ lục phát sinh (nếu có).
  * *Hồ sơ đầu ra:* Nhật ký giám sát, Biên bản kiểm tra định kỳ, Phụ lục hợp đồng (nếu có).

#### Phía Nhà thầu (`CONTRACTOR`)
- [ ] **CON-6.1:** Làm thủ tục ngân hàng phát hành Bảo đảm thực hiện hợp đồng (và Bảo lãnh tạm ứng nếu có) nộp cho Chủ đầu tư trước khi hợp đồng có hiệu lực.
  * *Hồ sơ đầu ra:* Thư bảo lãnh thực hiện hợp đồng.
- [ ] **CON-6.2:** Rà soát kỹ điều khoản phạt vi phạm, nghiệm thu, thanh toán và ký kết Hợp đồng chính thức.
  * *Hồ sơ đầu ra:* Hợp đồng chính thức đã ký.
- [ ] **CON-6.3:** Triển khai thực hiện công việc (nhập hàng, lắp đặt, thi công, lập báo cáo tư vấn) theo đúng tiến độ cam kết.
  * *Hồ sơ đầu ra:* Báo cáo tiến độ định kỳ, Chứng từ xuất xứ/chất lượng (CO/CQ), Biên bản hiện trường.

---

### GIAI ĐOẠN 7: NGHIỆM THU, THANH QUYẾT TOÁN & THANH LÝ HỢP ĐỒNG
* **Mục tiêu:** Xác nhận hoàn thành nghĩa vụ, giải ngân 100% giá trị và chuyển sang giai đoạn bảo hành.
* **Điểm chạm 2 bên:** Nghiệm thu chung → Xuất hóa đơn & thanh toán → Ký thanh lý → Theo dõi bảo hành.

#### Phía Chủ đầu tư (`INVESTOR`)
- [ ] **INV-7.1:** Tổ chức nghiệm thu khối lượng, chất lượng (từng đợt hoặc hoàn thành toàn bộ) và tiếp nhận bàn giao tài sản/công trình.
  * *Hồ sơ đầu ra:* Biên bản nghiệm thu bàn giao đưa vào sử dụng.
- [ ] **INV-7.2:** Kiểm tra bộ hồ sơ thanh quyết toán, thực hiện thanh toán cho nhà thầu theo đúng thời hạn hợp đồng.
  * *Hồ sơ đầu ra:* Hồ sơ quyết toán, Chứng từ chuyển khoản.
- [ ] **INV-7.3:** Ký Biên bản thanh lý hợp đồng và làm thủ tục giải tỏa Bảo đảm thực hiện hợp đồng (sau khi nhà thầu chuyển sang nghĩa vụ bảo hành).
  * *Hồ sơ đầu ra:* Biên bản thanh lý hợp đồng, Văn bản giải tỏa bảo lãnh.
- [ ] **INV-7.4:** Đánh giá chất lượng thực hiện của nhà thầu và đăng tải thông tin hoàn thành hợp đồng lên e-GP (nếu áp dụng).
  * *Hồ sơ đầu ra:* Hồ sơ lưu trữ dự án (Archive).

#### Phía Nhà thầu (`CONTRACTOR`)
- [ ] **CON-7.1:** Tập hợp đầy đủ hồ sơ chất lượng (CO/CQ, bản vẽ hoàn công, hướng dẫn sử dụng, biên bản đào tạo) và mời Chủ đầu tư nghiệm thu.
  * *Hồ sơ đầu ra:* Bộ hồ sơ hoàn công / Hồ sơ bàn giao đầy đủ.
- [ ] **CON-7.2:** Lập đề nghị thanh toán và xuất Hóa đơn GTGT điện tử hợp lệ.
  * *Hồ sơ đầu ra:* Đề nghị thanh toán, Hóa đơn GTGT.
- [ ] **CON-7.3:** Nộp Bảo lãnh bảo hành (hoặc để lại tiền giữ lại bảo hành theo hợp đồng) và ký Biên bản thanh lý hợp đồng.
  * *Hồ sơ đầu ra:* Thư bảo lãnh bảo hành, Biên bản thanh lý hợp đồng.
- [ ] **CON-7.4:** Theo dõi lịch bảo hành định kỳ và xử lý sự cố (nếu có) cho đến khi hết hạn bảo hành để thu hồi bảo lãnh/tiền giữ lại.
  * *Hồ sơ đầu ra:* Biên bản xác nhận hết hạn bảo hành.

---

## PHẦN 3: QUY TRÌNH RÚT GỌN (CHỈ ĐỊNH THẦU RÚT GỌN)

Dùng cho app khi người dùng chọn `selection_method = DIRECT_APPOINTMENT` (gói thầu hạn mức nhỏ theo quy định hiện hành). Quy trình rút gọn chỉ còn **4 bước**:

1. **Bước 1 (Chủ đầu tư):** Lập, phê duyệt Dự toán và KHLCNT → Xác định 01 nhà thầu có đủ năng lực, kinh nghiệm.
2. **Bước 2 (2 bên):** Chủ đầu tư gửi Dự thảo hợp đồng cho nhà thầu → Hai bên thương thảo, hoàn thiện dự thảo hợp đồng (giá, phạm vi, tiến độ).
3. **Bước 3 (Chủ đầu tư):** Phê duyệt Kết quả chỉ định thầu → Đăng tải kết quả lên e-GP.
4. **Bước 4 (2 bên):** Ký kết hợp đồng → Thực hiện → Nghiệm thu, thanh toán và thanh lý hợp đồng.

---

## PHẦN 4: GỢI Ý CẤU TRÚC DỮ LIỆU CHO APP NEXT.JS (TYPESCRIPT SCHEMA)

Bạn có thể ánh xạ trực tiếp nội dung file Markdown này sang cấu trúc TypeScript/JSON sau để hiển thị dạng **Timeline song song (Swimlane)** hoặc **Kanban Board** trong Next.js:

```typescript
export type RoleType = 'INVESTOR' | 'CONTRACTOR';
export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'REVIEWING' | 'COMPLETED' | 'BLOCKED';

export interface BiddingTask {
  id: string;                 // VD: "INV-3.1", "CON-3.4"
  stageId: number;            // 1 đến 7
  role: RoleType;             // Chủ đầu tư hoặc Nhà thầu
  title: string;              // Tên công việc
  description?: string;       // Mô tả chi tiết / Lưu ý pháp lý
  deliverable: string;        // Hồ sơ đầu ra bắt buộc
  status: TaskStatus;         // Trạng thái theo dõi trên app
  dueDate?: string;           // Hạn chót (ISO Date)
  assignee?: string;          // Người phụ trách
  attachments?: string[];     // Link file đính kèm (PDF, DOCX)
}

export interface BiddingStage {
  id: number;                 // 1 đến 7
  name: string;               // Tên giai đoạn
  goal: string;               // Mục tiêu giai đoạn
  syncPoint: string;          // Điểm chạm tương tác giữa 2 bên
  slaDays?: number;           // Thời gian quy định (nếu có)
  tasks: BiddingTask[];       // Danh sách công việc của cả 2 bên
}

export interface BiddingProject {
  id: string;
  packageCode: string;        // Mã E-TBMT hoặc Mã gói thầu
  packageName: string;
  packageType: 'GOODS' | 'CONSTRUCTION' | 'CONSULTING' | 'NON_CONSULTING' | 'MIXED';
  selectionMethod: 'OPEN_BIDDING' | 'COMPETITIVE_OFFERING' | 'DIRECT_APPOINTMENT' | 'LIMITED_BIDDING';
  contractType: 'LUMP_SUM' | 'FIXED_UNIT_PRICE' | 'ADJUSTABLE_UNIT_PRICE' | 'TIME_BASED';
  estimatedPrice: number;     // Giá gói thầu (VNĐ)
  currentViewRole: RoleType | 'BOTH'; // Chế độ xem trên UI
  stages: BiddingStage[];
}
```