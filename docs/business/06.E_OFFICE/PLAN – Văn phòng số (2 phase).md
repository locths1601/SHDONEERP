# PLAN – Văn phòng số SHD ERP (2 phase)

Dec 6, 2026 · Dự thảo để duyệt · Nguồn: `BRD – AI Agent Văn phòng số SHD ERP.md` (v0.1)

## 0. Quyết định đã chốt

- **Phase 1 – Văn phòng số (không AI):** xây các tính năng Văn phòng số dùng tay đầy đủ.
- **Phase 2 – Tích hợp AI Agent:** gắn Agent vào các form và API đã có ở Phase 1, theo BRD AI.

Lý do: khi đối chiếu repo, các form và API mà BRD AI giả định là đã có (Văn thư, Lịch họp, Hành chính) đều chưa tồn tại.
Agent chỉ điền sẵn vào form nên phải có form trước. Phase 1 xong cũng đáp ứng sẵn NFR-02 ("Agent lỗi thì form vẫn dùng tay được").

## 1. Hiện trạng repo, phần dùng lại

| Có sẵn | Dùng cho Phase 1 |
| --- | --- |
| Identity / GBAC + scope pháp nhân | Quyền `eoffice.*`, lọc theo pháp nhân và độ mật |
| Workflow (engine, state machine) | Duyệt dự thảo văn bản đi, phiếu đặt xe, đề nghị VPP |
| Communication (CommHub) + notifications | Thông báo phân công, nhắc hạn, nhắc họp |
| Business calendars | Tính "ngày làm việc" cho hạn xử lý và nhắc hạn |
| Audit | Nhật ký thao tác |
| MyWork, approval-inbox | Tổng quan "việc của tôi", phiếu chờ duyệt |
| Organization, HRM profile | Cây phòng ban, người dùng (Danh bạ) |
| Asset | Cần đánh giá: có dùng lại cho xe công không (TBD) |

Chưa có: sổ văn bản, văn bản đến/đi, phòng họp, lịch họp, xe công, kho VPP, tài liệu, bảng tin.

## 2. Phase 1 – Văn phòng số

### 2.1 Phạm vi

Đề xuất chia Phase 1 làm hai đợt, theo đúng thứ tự ưu tiên trong BRD:

- **1A (ưu tiên):** Thiết lập, Văn thư, Lịch công tác, Hành chính, **Bảng tin**, Tổng quan.
- **1B:** Tài liệu, Danh bạ.

Bảng tin được nâng lên 1A theo yêu cầu bổ sung ngày 06/12/2026: mạng xã hội nội bộ có duyệt bài, tương tác, và xem trực
tiếp ảnh/video/PDF/Office. Chi tiết ở `SPEC – Bảng tin.md`.

### 2.2 Đầu ra cần có trước khi code (P1-0)

| Tài liệu | Trạng thái |
| --- | --- |
| `SPEC – Bảng tin.md` | v1.0 đã duyệt (06/12/2026) |
| `SPEC – Văn thư.md` | Đã duyệt (PO 13/12/2026) |
| `SPEC – Lịch công tác.md` | v0.3, đã làm theo SPEC (10/12/2026: gộp Lịch họp + lịch làm việc; loại sự kiện là danh mục cấu hình) |
| `SPEC – Hành chính.md` | Phần VPP đã làm; phần Đặt xe tạm dừng |
| `SPEC – Nền tảng, Thiết lập, Tổng quan.md` | Đã làm, trừ ô Đặt xe |
| `BÀN GIAO – Văn phòng số (Phase 1).md` | Phạm vi, điều kiện triển khai, kịch bản nghiệm thu (18/12/2026) |

BRD hiện tại là BRD cho AI và chỉ mô tả các trường form. Phase 1 cần một **đặc tả chức năng Văn phòng số** riêng gồm:

- Trạng thái và chuyển trạng thái văn bản đến/đi (theo §16.2: Cần tôi xử lý, Chờ phân công, Chờ phát hành, Đang xử lý, Quá hạn, Dự thảo/trả lại, Hoàn thành).
- Quy tắc cấp số theo sổ, đánh lại từ 01 mỗi năm (NĐ 30/2020/NĐ-CP); sổ riêng cho từng pháp nhân hay dùng chung (TBD).
- Ma trận quyền `eoffice.*` (mục 2.4).
- Luồng duyệt: dự thảo đi, đặt xe, VPP.
- Câu hỏi SHD cần trả lời trước: Q2, Q4, Q5, Q9, Q11 của BRD. **PO đã quyết 13/12/2026** (xem SPEC – Văn thư §0).

### 2.3 Ticket Phase 1A

Sau EO-01 có 4 lane chạy song song: **Văn thư**, **Lịch công tác**, **Hành chính**, **Bảng tin**. Nền tảng tệp dùng chung
(EO-M1..M3) làm ngay sau EO-01, vì Văn thư, Bảng tin và Tài liệu đều cần xem tệp trực tiếp.

| Mã | Lane | Nội dung | Phụ thuộc |
| --- | --- | --- | --- |
| EO-01 | Nền | **XONG** (migration 0196). Khung module `EOffice` (BE + FE), menu "Văn phòng số" 8 tab, seed mã quyền, Thiết lập chung (mã viết tắt đơn vị, khung giờ đặt phòng) | – |
| EO-02 | Văn thư | **XONG** (13/12/2026, migration 0210). Thiết lập: sổ văn bản (VBDEN/VBDI/VBNB), loại văn bản, độ khẩn, độ mật | EO-01 |
| EO-03 | Văn thư | **XONG** (13/12/2026, migration 0211). Vào sổ văn bản đến: form đủ trường BR-VT-01, đính kèm tệp (≤ 20 MB), cảnh báo trùng số ký hiệu + cơ quan ban hành trong năm (BR-VT-02, làm bằng quy tắc, không cần AI) | EO-02 |
| EO-04 | Văn thư | **XONG** (13/12/2026, migration 0212). Phân công và xử lý văn bản đến: chủ trì, phối hợp, hạn xử lý, cập nhật tiến độ, hoàn thành | EO-03 |
| EO-05 | Văn thư | **XONG** (13/12/2026, migration 0213). Dự thảo văn bản đi/nội bộ: form BR-VT-05, người duyệt theo thứ tự (chuỗi duyệt do module tự quản, không qua engine Workflow), trả lại, thu hồi; cảnh báo khi không chọn người duyệt (BR-VT-07) | EO-02 |
| EO-06 | Văn thư | **XONG** (13/12/2026, migration 0214). Cấp số và phát hành văn bản đi (văn thư): số theo sổ và năm, số ký hiệu NĐ 30, tải bản đã ký (Q11), văn thư trả lại | EO-05 |
| EO-07 | Văn thư | **XONG** (13/12/2026, migration 0215). Danh sách và tra cứu văn bản (SP, lọc, phân trang); văn bản mật chỉ người có quyền thấy | EO-03, EO-05 |
| EO-08 | Văn thư | **XONG** (13/12/2026, migration 0216). Nhắc hạn: trước hạn 1 ngày làm việc và khi quá hạn; tự chuyển trạng thái Quá hạn | EO-04 |
| EO-09 | Lịch công tác | **XONG** (migration 0199). Danh mục loại sự kiện (cấu hình, seed 5 loại), phòng họp/khu tiếp khách, khung giờ, nhắc lịch; đổi tên hiển thị quyền, seed `publish`/`delegate` | EO-01 |
| EO-10 | Lịch công tác | **XONG** (migration 0199, 0205). Thêm lịch theo loại (họp, tiếp khách, gặp khách hàng, công tác, việc riêng): form BR-LH-01 mở rộng, khách bên ngoài, chặn trùng phòng, cảnh báo trùng người trên mọi loại, riêng tư, lặp lại | EO-09 |
| EO-11 | Lịch công tác | **XONG** (migration 0199, 0204). Xem lịch ngày/tuần/tháng, lịch phòng, bận/rảnh; đổi/hủy (hủy là đổi trạng thái, không xóa); trả lời, nhắc, điểm danh | EO-10 |
| EO-11b | Lịch công tác | **XONG** (migration 0200). Lịch công tác tuần (soạn, công bố, in) và ủy quyền lịch cho trợ lý | EO-11 |
| EO-11c | Lịch công tác | **TẠM DỪNG** (PO 10/12/2026). Gặp khách hàng → nút "Đặt xe" tạo phiếu xe liên kết | EO-10, EO-12 |
| EO-12 | Hành chính | **TẠM DỪNG** (PO 10/12/2026: hold chức năng Đặt xe). Thiết lập xe công + phiếu đặt xe + duyệt/điều xe, chặn trùng chuyến | EO-01 |
| EO-13 | Hành chính | **XONG** (13/12/2026; nhập Excel hoãn). Danh mục VPP (nhóm, ĐVT, đơn giá), tồn kho, mức tồn tối thiểu, nhập kho | EO-01 |
| EO-14 | Hành chính | **XONG** (13/12/2026; nhập Excel HC-V01 và báo cáo HC-V06 xong cùng ngày). Đề nghị VPP → duyệt và cấp phát (trừ tồn), cảnh báo vượt tồn | EO-13 |
| EO-M1 | Nền tảng tệp | **XONG** (migration 0197). Tải tệp nhiều phần, danh sách định dạng/dung lượng, endpoint phát theo Range có kiểm quyền (dùng `IDocumentStorageService`) | EO-01 |
| EO-M2 | Nền tảng tệp | **XONG** (máy chủ cần cài LibreOffice, FFmpeg). Tiến trình nền chuyển Office → PDF, video → MP4 + ảnh bìa; ADR LibreOffice/FFmpeg | EO-M1 |
| EO-M3 | Nền tảng tệp | **XONG**. Bộ xem tệp FE dùng chung: ảnh, PDF, video, Office | EO-M1 |
| EO-19..25 | Bảng tin | **XONG** (migration 0198; chưa làm BT-F06, BT-S08 mức Could). Thiết lập, soạn bài, duyệt, feed, cảm xúc/bình luận, xác nhận đã đọc, kiểm duyệt nội dung (xem `SPEC – Bảng tin.md` §7) | EO-01, EO-M1, EO-M3 |
| EO-15 | Tổng quan | **XONG một phần** (13/12/2026): `/eoffice/overview` với ô đếm qua một SP (migration 0208) cho lịch, Bảng tin, VPP; lịch hôm nay; bài mới. Ô Văn thư xong cùng ngày (migration 0217): văn bản đến cần xử lý, quá hạn, chờ phân công; văn bản đi cần xử lý. Còn ô Đặt xe (EO-12 đang tạm dừng). Trang Tổng quan: lịch hôm nay, văn bản cần xử lý, thông báo chưa xác nhận, phiếu chờ duyệt (ô đếm qua SP) | EO-04, EO-10, EO-12, EO-14, EO-24 |

Phase 1B (chi tiết hóa sau khi 1A chạy): EO-16 Tài liệu (thư mục, phân quyền, phiên bản, dùng lại EO-M1..M3), EO-17 Danh bạ (cây phòng ban, ẩn/hiện số điện thoại).

### 2.4 Mã quyền đề xuất (TBD, chốt trong đặc tả P1-0)

Theo rule 40 (`module.resource.action`):

- `eoffice.incoming_doc.view / create / edit` – văn thư vào sổ; `eoffice.incoming_doc.approve` – lãnh đạo phân công.
- `eoffice.outgoing_doc.view / create / edit / approve`; `eoffice.outgoing_doc.manage` – văn thư cấp số, phát hành.
- `eoffice.meeting.view / create / edit / manage / publish / delegate`; `eoffice.meeting_room.manage` (mã giữ `meeting`, tên hiển thị "Lịch công tác").
- `eoffice.vehicle_booking.view / create / approve`; `eoffice.vehicle.manage`.
- `eoffice.stationery_request.view / create / approve`; `eoffice.stationery.manage`.
- `eoffice.newsfeed_post.view / create / approve / manage`.
- `eoffice.setting.manage`.

### 2.5 Ràng buộc kỹ thuật để Phase 2 gắn AI không phải sửa lại

Không làm trước tính năng AI nào. Chỉ giữ đúng chuẩn hiện có của dự án:

1. Mọi thao tác ghi đi qua Application service, validate ở server, có `rowversion`. Phase 2 sẽ gọi lại đúng các endpoint này bằng quyền của người dùng.
2. Mọi đọc nghiệp vụ đi qua SP có lọc quyền, scope và độ mật. Phase 2 lấy context qua đúng các SP này.
3. Độ mật lưu thành cột riêng trên văn bản và tệp, để Phase 2 chặn được nội dung mật trước khi đưa vào mô hình (BR-VT-10).
4. Kiểm trùng phòng, trùng người, trùng chuyến xe và kiểm tồn VPP viết thành service độc lập. Phase 2 dùng lại để Agent đề xuất.

### 2.6 Cổng nghiệm thu Phase 1

- Đủ chức năng EO-01..15 theo đặc tả P1-0; `check.ps1` sạch.
- Kiểm thử phân quyền bằng nhiều vai trò: không lộ văn bản mật và lịch riêng tư.
- UAT với dữ liệu thật của SHD (phòng họp, xe, VPP, sổ văn bản).

## 3. Phase 2 – Tích hợp AI Agent

Làm theo BRD AI, sau khi BRD được nâng lên v0.2 (sửa các điểm review: hủy ≠ xóa, nghiệm thu BR-VT-04, cấm OCR văn bản mật, ADR kết nối mô hình ngoài theo rule 50, bổ sung mã quyền AI, khôi phục 2 sơ đồ bị mất).

| Bước | Nội dung |
| --- | --- |
| P2-0 | Chốt Q7 (mô hình trong nước/quốc tế), Q8, Q10; ADR chọn LLM + OCR; thu 50–100 văn bản mẫu, 100 câu lệnh mẫu; đo baseline 2 tuần trên Phase 1 |
| P2-1 | Nền tảng Agent: provider abstraction (có bản Fake cho dev/test), tool registry gắn mức M0–M3 (M3 không có tool), thẻ xác nhận dùng một lần lưu phía server, context builder lọc quyền, nhật ký AI 12 tháng, hạn mức, khung chat + nút "Điền bằng AI", nhãn "AI đề xuất" |
| P2-2 | Năng lực giai đoạn 1 theo thứ tự: vào sổ bằng OCR (BR-VT-01) → đặt họp (BR-LH-01..04) → phiếu xe, VPP (BR-HC-01/03) → tóm tắt, dự thảo, nhắc hạn (BR-VT-03/05/08) → bản tin đầu ngày (BR-TQ-01) → đề xuất phân công (BR-VT-04, làm sau cùng vì cần dữ liệu lịch sử từ Phase 1) |
| P2-3 | Bộ eval cố định (KPI-02 ≥ 95%, BR-CH-04 ≥ 90%), kiểm thử M3 và prompt injection, thí điểm, UAT theo mục 14 BRD |
| P2-4 | AI cho Tài liệu, Danh bạ, Bảng tin, Thiết lập (giai đoạn 2 của BRD) |

## 4. Việc tiếp theo cần duyệt

1. Đồng ý chia Phase 1 thành 1A (Văn thư, Lịch công tác, Hành chính, Bảng tin, Tổng quan, Thiết lập) và 1B (Tài liệu, Danh bạ)?
2. Đồng ý bước tiếp theo là P1-0: viết đặc tả chức năng Văn phòng số và danh sách câu hỏi gửi SHD?
3. Xe công: dùng lại module Asset hay làm riêng trong Văn phòng số?
