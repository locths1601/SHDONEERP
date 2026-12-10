# SPEC – Lịch công tác (E-Office) · v0.2 dự thảo

Dec 10, 2026 · Thuộc Phase 1 của `PLAN – Văn phòng số (2 phase).md` · Trường form lấy từ BRD AI §8.3 · Thay thế "SPEC – Lịch họp" v0.1

## 0. Thay đổi so với v0.1

- PO đồng ý (10/12/2026) gộp **Lịch họp** và **lịch làm việc** (tiếp khách, gặp khách hàng, đi công tác, việc riêng) thành một chức năng **"Lịch công tác"**. Mỗi mục trên lịch là một **sự kiện** có **loại**.
- Lý do: kiểm tra trùng lịch chỉ đúng khi mọi việc nằm trên một lịch; người dùng có một chỗ xem "hôm nay tôi làm gì"; Tổng quan (EO-15) đọc một nguồn.
- Mã quyền `eoffice.meeting.*` đã seed ở migration 0184 **giữ nguyên mã**, chỉ đổi tên hiển thị (migration mới; không sửa 0184). Quyền mới ở §4 thêm bằng migration mới.
- Các câu hỏi PO chưa trả lời riêng được chốt theo đề xuất của BA và đánh dấu **TBD** ở §5 để SHD xác nhận lại khi có dữ liệu thật.

## 1. Mục tiêu

Một lịch chung cho mọi việc của nhân viên: họp nội bộ, tiếp khách tại công ty, gặp khách hàng/đối tác bên ngoài, đi công tác, việc riêng. Đặt phòng họp không trùng, cảnh báo trùng lịch người tham gia trên **mọi loại sự kiện**, xem lịch cá nhân, lịch phòng, lịch người khác (bận/rảnh) và **lịch công tác tuần** của lãnh đạo/đơn vị; nhắc lịch, điểm danh.

## 2. Loại sự kiện

| Mã | Loại | Phòng họp | Khách bên ngoài | Phần riêng | Riêng tư mặc định |
| --- | --- | --- | --- | --- | --- |
| `Meeting` | Họp nội bộ | Có, hoặc Online / nơi khác | Tùy chọn | Chương trình, link họp, điểm danh | Không |
| `Reception` | Tiếp khách tại công ty | Có (bắt buộc chọn phòng hoặc "Sảnh/khu tiếp khách") | **Bắt buộc**: tên khách, đơn vị, số người | Yêu cầu chuẩn bị (nước, đón tiếp, gửi xe, ghi chú); thông báo Hành chính/Lễ tân | Không |
| `ClientVisit` | Gặp khách hàng / đối tác bên ngoài | Không | Có | Địa điểm ngoài công ty (bắt buộc); nút **"Đặt xe"** mở phiếu đặt xe (HC-X02) điền sẵn giờ đi/về, điểm đến, người đi cùng | Không |
| `BusinessTrip` | Đi công tác | Không | Không | Kéo dài nhiều ngày, nơi đến; người khác thấy "Vắng mặt – công tác" | Không |
| `Personal` | Việc riêng / khác | Không | Không | – | **Có** (người khác chỉ thấy "Bận") |

Danh sách loại là cố định trong mã ở đợt này (không cho người dùng thêm loại). Màu hiển thị theo loại.

## 3. Luồng

```
Người tạo chọn Loại ─► điền form (trường hiện theo loại)
   ─► kiểm tra: trùng phòng → CHẶN (409); trùng lịch người tham gia (mọi loại) → CẢNH BÁO, vẫn cho lưu
   ─► Đã lên lịch ─► người tham gia nhận thông báo, trả lời Tham gia / Từ chối / Chưa chắc
        ├─ Reception: Hành chính/Lễ tân nhận thông báo kèm yêu cầu chuẩn bị (chỉ thông báo, không duyệt — TBD)
        ├─ ClientVisit: tùy chọn "Đặt xe" → phiếu đặt xe đi luồng Hành chính, liên kết hai chiều với sự kiện
        ├─ Đổi lịch ─► thông báo lại (kể cả Hành chính nếu Reception; nhắc cập nhật phiếu xe nếu có)
        └─ Hủy (đổi trạng thái, không xóa, kèm lý do) ─► thông báo hủy; phiếu xe liên kết KHÔNG tự hủy, chỉ nhắc người tạo
```

Đặt phòng không cần duyệt ở đợt này.

## 4. Yêu cầu

### 4.1 Thiết lập

| Mã | Yêu cầu | Tiêu chí chấp nhận | Ưu tiên |
| --- | --- | --- | --- |
| LCT-01 | Thiết lập phòng họp / khu tiếp khách: tên, pháp nhân/chi nhánh, sức chứa, thiết bị (máy chiếu, TV, hội nghị trực tuyến), loại (Phòng họp / Khu tiếp khách), trạng thái | Phòng ngừng hoạt động không hiện khi đặt | Must |
| LCT-02 | Thiết lập theo pháp nhân: khung giờ đặt phòng (mặc định 7h–20h), nhắc trước (mặc định 15 phút), mở điểm danh trước (mặc định 30 phút), người/nhóm nhận thông báo tiếp khách | Lưu ở Thiết lập E-Office | Must |

### 4.2 Tạo và sửa sự kiện

| Mã | Yêu cầu | Tiêu chí chấp nhận | Ưu tiên |
| --- | --- | --- | --- |
| LCT-03 | Form "Thêm lịch": **Loại**, Tiêu đề, Ngày/giờ bắt đầu, kết thúc (cả ngày / nhiều ngày cho `BusinessTrip`), Địa điểm (phòng công ty, Online kèm link, hoặc địa chỉ ngoài), Thành phần tham gia (người, phòng ban), Chủ trì, Khách bên ngoài, Nội dung, Tệp, Riêng tư, Lặp lại. Trường hiện/ẩn và bắt buộc theo bảng §2 | Bắt buộc chung: Loại, Tiêu đề, thời gian, Chủ trì. `Reception`: phòng/khu tiếp khách + ít nhất 1 khách. `ClientVisit`: địa chỉ ngoài | Must |
| LCT-04 | Khách bên ngoài: tên, đơn vị, chức vụ, số người đi cùng. Chỉ là thông tin, không gửi thư mời ra ngoài (rule 50). Liên kết hồ sơ khách hàng Party360/CRM để Phase sau | Không gửi email/SMS ra ngoài | Must |
| LCT-05 | Chặn trùng phòng; chỉ đặt trong khung giờ cho phép; cảnh báo vượt sức chứa (tính cả khách) | Hai người đặt cùng phòng cùng giờ đồng thời: một người thành công, người kia nhận 409 | Must |
| LCT-06 | Cảnh báo trùng lịch người tham gia **trên mọi loại sự kiện** (gồm `BusinessTrip`, `Personal`) và gợi ý tối đa 3 khung giờ chung gần nhất còn phòng trống | Không lộ tiêu đề sự kiện riêng tư của người khác trong cảnh báo, chỉ "Bận" | Must |
| LCT-07 | Lặp lại: hằng ngày, hằng tuần (chọn thứ), hằng tháng; đến ngày hoặc số lần | Lần nào trùng phòng thì báo danh sách trước khi lưu; đổi/hủy một lần hoặc cả chuỗi | Should |
| LCT-08 | Riêng tư: người không tham gia chỉ thấy "Bận" (hoặc "Vắng mặt – công tác" với `BusinessTrip`) | Tiêu đề, nội dung, người tham gia, khách không lộ qua API, lịch phòng, lịch tuần hay tìm kiếm | Must |
| LCT-09 | Đổi, hủy: người tạo, chủ trì, người được ủy quyền (LCT-14) hoặc `eoffice.meeting.manage`; hủy kèm lý do | Người tham gia nhận thông báo; sự kiện hủy vẫn xem được trong lịch sử; rowversion → 409 | Must |
| LCT-10 | Tiếp khách: yêu cầu chuẩn bị (checklist: nước uống, đón tại sảnh, chỗ gửi xe, tài liệu; ghi chú tự do) gửi thông báo trong SHD ERP cho người/nhóm ở LCT-02 | Đổi giờ/hủy thì gửi lại thông báo | Should |
| LCT-11 | Gặp khách hàng: nút "Đặt xe" tạo phiếu đặt xe (HC-X02) điền sẵn; sự kiện hiện trạng thái phiếu xe | Phiếu xe theo quyền và luồng của Hành chính; không tự tạo khi chưa có module Hành chính (nút ẩn) | Should |

### 4.3 Xem lịch

| Mã | Yêu cầu | Tiêu chí chấp nhận | Ưu tiên |
| --- | --- | --- | --- |
| LCT-12 | Xem theo ngày, tuần, tháng: Lịch của tôi, Lịch phòng, Lịch người khác (bận/rảnh trừ khi cùng tham gia); lọc theo loại | Đọc qua SP; quy tắc riêng tư áp dụng trong SP | Must |
| LCT-13 | **Lịch công tác tuần** của lãnh đạo / đơn vị: bảng tuần (Thứ × Sáng/Chiều) gồm sự kiện của danh sách người được đưa vào lịch tuần; trạng thái Nháp → Đã công bố; in/xuất PDF | Chỉ người có `eoffice.meeting.publish` soạn và công bố; người xem là người có `eoffice.meeting.view` trong pháp nhân (TBD phạm vi); sự kiện riêng tư hiện "Bận" | Should |
| LCT-14 | Ủy quyền lịch: lãnh đạo cho trợ lý/thư ký tạo, đổi, hủy sự kiện thay mình; ghi nhật ký "do X tạo thay Y" | Thu hồi ủy quyền có hiệu lực ngay; người được ủy quyền thấy cả sự kiện riêng tư của người ủy quyền | Should |

### 4.4 Tham gia, nhắc, điểm danh

| Mã | Yêu cầu | Tiêu chí chấp nhận | Ưu tiên |
| --- | --- | --- | --- |
| LCT-15 | Người tham gia trả lời Tham gia / Từ chối / Chưa chắc | Người tạo thấy tổng hợp trả lời | Should |
| LCT-16 | Nhắc lịch trước giờ (theo LCT-02) | Thông báo trong SHD ERP, không gửi ra ngoài | Should |
| LCT-17 | Điểm danh (`Meeting`, `Reception`): mở từ trước giờ (LCT-02) tới khi kết thúc; người tham gia tự điểm danh, chủ trì điểm danh hộ | Có danh sách có mặt/vắng | Could |

## 5. Mã quyền

| Mã quyền | Tên hiển thị | Ai | Ghi chú |
| --- | --- | --- | --- |
| `eoffice.meeting.view` | Xem lịch công tác | Mọi nhân viên | Đã seed (0184); đổi tên hiển thị |
| `eoffice.meeting.create` | Thêm lịch công tác | Mọi nhân viên | Đã seed; đổi tên hiển thị |
| `eoffice.meeting.edit` | Đổi, hủy lịch công tác của mình | Mọi nhân viên | Đã seed; đổi tên hiển thị |
| `eoffice.meeting.manage` | Quản lý mọi lịch công tác | Hành chính | Đã seed; đổi tên hiển thị |
| `eoffice.meeting_room.manage` | Thiết lập phòng họp, khu tiếp khách | Hành chính | Đã seed; đổi tên hiển thị |
| `eoffice.meeting.publish` | Soạn, công bố lịch công tác tuần | Thư ký / Văn phòng | **Mới** |
| `eoffice.meeting.delegate` | Ủy quyền lịch cho trợ lý | Lãnh đạo | **Mới**; người được ủy quyền không cần quyền riêng |

## 6. Câu hỏi cần SHD xác nhận (đang áp dụng đề xuất, đánh dấu TBD)

1. (Q9) Danh sách phòng họp, khu tiếp khách, sức chứa, thiết bị theo từng chi nhánh.
2. **TBD** – Lịch công tác tuần: những ai nằm trong lịch tuần (Ban Giám đốc từng pháp nhân?) và ai được xem (đề xuất: mọi nhân viên của pháp nhân).
3. **TBD** – Tiếp khách: chỉ thông báo Hành chính/Lễ tân (đề xuất), hay cần họ xác nhận "đã chuẩn bị"?
4. **TBD** – Gặp khách hàng: chỉ nhập tên khách ở Phase 1 (đề xuất); liên kết Party360/CRM ở Phase sau.
5. **TBD** – Ủy quyền: một lãnh đạo ủy quyền được cho nhiều trợ lý không? (đề xuất: có).
6. Phòng lớn hoặc hội trường có cần Hành chính duyệt không? (đề xuất: không ở đợt này).
7. Lịch có nối với Outlook/Google Calendar không? (đề xuất: không ở Phase 1, rule 50.) Có tự tạo link Teams/Zoom/Meet không? (đề xuất: không, người dùng tự dán link.)

## 7. Ticket

Ánh xạ sang PLAN §2.3:

| Ticket | Nội dung | Phụ thuộc |
| --- | --- | --- |
| EO-09 | LCT-01, LCT-02: phòng họp/khu tiếp khách, thiết lập; migration đổi tên hiển thị quyền và seed `publish`, `delegate` | EO-01 |
| EO-10 | LCT-03..LCT-10: form theo loại, khách bên ngoài, chặn trùng phòng, cảnh báo trùng người trên mọi loại, lặp lại, riêng tư, đổi/hủy, tiếp khách | EO-09 |
| EO-11 | LCT-12, LCT-15..LCT-17: xem ngày/tuần/tháng, lịch phòng, bận/rảnh, trả lời, nhắc, điểm danh | EO-10 |
| EO-11b | LCT-13, LCT-14: lịch công tác tuần (công bố, in), ủy quyền lịch | EO-11 |
| EO-11c | LCT-11: nút "Đặt xe" liên kết phiếu xe | EO-10, EO-12 (Hành chính – xe) |
