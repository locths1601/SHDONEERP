# SPEC – Lịch công tác (E-Office) · v0.3 dự thảo

Dec 10, 2026 · Thuộc Phase 1 của `PLAN – Văn phòng số (2 phase).md` · Trường form lấy từ BRD AI §8.3 · Thay thế "SPEC – Lịch họp" v0.1

## 0. Thay đổi so với v0.1

- **v0.3 (10/12/2026):** loại sự kiện chuyển thành danh mục cấu hình (§2, LCT-01b); hành vi form và lịch đọc từ cờ của loại.
- **EO-11b đã làm (10/12/2026, migration 0200):**
  - Lịch tuần là **ảnh chụp lúc công bố**. Lịch đổi sau đó thì người công bố thấy cảnh báo "đã thay đổi sau khi công bố" và công bố lại; người xem chỉ thấy bản đã công bố.
  - Buổi: Sáng nếu bắt đầu trước 12:00, Chiều nếu từ 12:00. Lịch kéo qua 12:00–13:00 hoặc trọn ngày ghi "Cả ngày". Thứ Bảy, Chủ nhật chỉ hiện khi có lịch.
  - Danh sách người trong lịch tuần do người có `eoffice.meeting.publish` quản lý theo pháp nhân, tối đa 50 người, có chức danh hiển thị và thứ tự.
  - Ủy quyền: mỗi lãnh đạo tối đa 10 người được ủy quyền. Người được ủy quyền **không cần quyền lịch riêng**: quyền thêm / sửa xét theo người ủy quyền. Chỉ người ủy quyền thu hồi được.
- **EO-11d đã làm (13/12/2026, migration 0204):**
  - Thiết lập pháp nhân (LCT-02): nhắc trước giờ (mặc định 15 phút, 0 = tắt, tối đa 1440) và mở điểm danh trước giờ (mặc định 30, tối đa 240).
  - Nhắc lịch (LCT-16): job nền mỗi phút; không nhắc sự kiện cả ngày, sự kiện đã qua giờ bắt đầu, người đã từ chối. Đổi giờ thì nhắc lại theo giờ mới.
  - Điểm danh (LCT-17): người tham gia tự điểm danh từ giờ mở tới khi kết thúc; chủ trì hoặc người đổi được sự kiện điểm danh hộ / bỏ điểm danh tới 24 giờ sau khi kết thúc.
  - Lặp lại (LCT-07, migration 0205):
    - Hằng ngày, hằng tuần theo thứ, hằng tháng (cùng ngày; tháng thiếu ngày đó thì bỏ). Mỗi 1–12 ngày/tuần/tháng.
    - Kết thúc sau 2–100 lần hoặc vào một ngày, trong vòng 366 ngày. Chỉ cho sự kiện trong một ngày.
    - Mỗi lần là một sự kiện riêng (phòng, trả lời, điểm danh riêng); tệp đính kèm gắn với lần đầu.
    - Trước khi lưu báo các lần trùng phòng / ngoài khung giờ. Người dùng đổi giờ, đổi phòng, hoặc chọn bỏ qua các lần đó. Trùng người tham gia chỉ cảnh báo ở lần đầu.
    - Sửa / hủy: "chỉ lần này" hoặc "lần này và các lần sau". Sửa các lần sau dời theo độ lệch giờ của lần đang sửa; lần nào trùng phòng thì từ chối cả thao tác (chỗ cũ của các lần cùng chuỗi đang dời đi không tính là trùng; lần không dời vẫn tính).
    - Cả chuỗi chỉ gửi một thông báo (mời, đổi, hủy), mô tả chuỗi thay cho giờ.

- PO đồng ý (10/12/2026) gộp **Lịch họp** và **lịch làm việc** (tiếp khách, gặp khách hàng, đi công tác, việc riêng) thành một chức năng **"Lịch công tác"**. Mỗi mục trên lịch là một **sự kiện** có **loại**; loại là **danh mục cấu hình** (PO chốt 10/12/2026, §2).
- Lý do: kiểm tra trùng lịch chỉ đúng khi mọi việc nằm trên một lịch; người dùng có một chỗ xem "hôm nay tôi làm gì"; Tổng quan (EO-15) đọc một nguồn.
- Mã quyền `eoffice.meeting.*` đã seed ở migration 0196 **giữ nguyên mã**, chỉ đổi tên hiển thị (migration mới; không sửa 0196). Quyền mới ở §5 thêm bằng migration mới.
- Các câu hỏi PO chưa trả lời riêng được chốt theo đề xuất của BA và đánh dấu **TBD** ở §6 để SHD xác nhận lại khi có dữ liệu thật.

## 1. Mục tiêu

Một lịch chung cho mọi việc của nhân viên: họp nội bộ, tiếp khách tại công ty, gặp khách hàng/đối tác bên ngoài, đi công tác, việc riêng. Đặt phòng họp không trùng, cảnh báo trùng lịch người tham gia trên **mọi loại sự kiện**, xem lịch cá nhân, lịch phòng, lịch người khác (bận/rảnh) và **lịch công tác tuần** của lãnh đạo/đơn vị; nhắc lịch, điểm danh.

## 2. Loại sự kiện — danh mục cấu hình

PO chốt (10/12/2026): **loại sự kiện là danh mục cấu hình** ở Thiết lập E-Office, không cố định trong mã. Hành vi của form và của lịch **đọc từ cấu hình của loại**; code không rẽ nhánh theo mã loại.

### 2.1 Thuộc tính của một loại

| Thuộc tính | Giá trị | Ảnh hưởng |
| --- | --- | --- |
| Mã | Chữ không dấu, số, `-`, `_`; ≤ 50 ký tự; duy nhất; **không sửa sau khi tạo** | Định danh khi xuất báo cáo, AI Phase 2 |
| Tên | ≤ 100 ký tự | Hiển thị trên form, lịch, bộ lọc |
| Màu | Bảng màu chung (như danh mục Bảng tin) | Màu ô trên lịch |
| Thứ tự | Số nguyên ≥ 0 | Thứ tự trong ô chọn và bộ lọc |
| Địa điểm | `Room` (bắt buộc phòng/khu tiếp khách) · `RoomOrOnline` (phòng, Online hoặc nơi khác) · `External` (bắt buộc địa chỉ ngoài) · `None` | Trường hiện/ẩn và bắt buộc; chỉ kiểm tra trùng phòng khi có phòng |
| Khách bên ngoài | `None` · `Optional` · `Required` (ít nhất 1 khách) | Khối "Khách bên ngoài" |
| Yêu cầu chuẩn bị | Bật/tắt | Khối checklist chuẩn bị + thông báo người/nhóm nhận tiếp khách (LCT-10) |
| Cho đặt xe | Bật/tắt | Nút "Đặt xe" (LCT-11) |
| Cho nhiều ngày | Bật/tắt | Cho chọn cả ngày / nhiều ngày |
| Hiển thị với người khác | `Busy` ("Bận") · `Away` ("Vắng mặt") | Chữ người không tham gia thấy khi sự kiện riêng tư và ở lịch bận/rảnh |
| Riêng tư mặc định | Bật/tắt | Giá trị mặc định của ô Riêng tư (người tạo vẫn đổi được) |
| Điểm danh | Bật/tắt | LCT-17 |
| Đưa vào lịch tuần | Bật/tắt | Sự kiện loại này có lên Lịch công tác tuần (LCT-13) không |
| Đang dùng | Bật/tắt | Ngừng dùng: không chọn được khi tạo mới; sự kiện cũ giữ loại |

Mọi loại đều tham gia **kiểm tra trùng lịch người tham gia** (không có cờ tắt): đây là lý do gộp chức năng.

### 2.2 Dữ liệu mặc định (seed bằng migration)

| Mã | Tên | Địa điểm | Khách | Chuẩn bị | Đặt xe | Nhiều ngày | Hiển thị | Riêng tư | Điểm danh | Lịch tuần |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `MEETING` | Họp nội bộ | RoomOrOnline | Optional | – | – | – | Busy | – | ✔ | ✔ |
| `RECEPTION` | Tiếp khách | Room | Required | ✔ | – | – | Busy | – | ✔ | ✔ |
| `CLIENT_VISIT` | Gặp khách hàng / đối tác | External | Optional | – | ✔ | – | Away | – | – | ✔ |
| `BUSINESS_TRIP` | Đi công tác | External | None | – | ✔ | ✔ | Away | – | – | ✔ |
| `PERSONAL` | Việc riêng | None | None | – | – | – | Busy | ✔ | – | – |

### 2.3 Quy tắc

- Phạm vi: **dùng chung toàn SHD** (giống danh mục Bảng tin) — **đã chốt** (PO, 10/12/2026): không tách danh mục theo pháp nhân.
- Không xóa loại, chỉ ngừng dùng. Loại đã có sự kiện vẫn sửa được tên, màu, thứ tự và cờ; **đổi cờ chỉ áp dụng cho sự kiện tạo hoặc sửa sau đó**, sự kiện cũ giữ dữ liệu đã lưu.
- Phải còn ít nhất một loại đang dùng.
- Sửa có rowversion: 409 khi hai người sửa cùng lúc.
- Backend kiểm lại mọi ràng buộc theo cấu hình loại khi lưu sự kiện, không chỉ dựa vào form.

## 3. Luồng

```
Người tạo chọn Loại ─► điền form (trường hiện theo cấu hình loại)
   ─► kiểm tra: trùng phòng → CHẶN (409); trùng lịch người tham gia (mọi loại) → CẢNH BÁO, vẫn cho lưu
   ─► Đã lên lịch ─► người tham gia nhận thông báo, trả lời Tham gia / Từ chối / Chưa chắc
        ├─ Loại có "Yêu cầu chuẩn bị": Hành chính/Lễ tân nhận thông báo kèm yêu cầu chuẩn bị (chỉ thông báo, không duyệt — TBD)
        ├─ Loại "Cho đặt xe": tùy chọn "Đặt xe" → phiếu đặt xe đi luồng Hành chính, liên kết hai chiều với sự kiện
        ├─ Đổi lịch ─► thông báo lại (kể cả Hành chính nếu có yêu cầu chuẩn bị; nhắc cập nhật phiếu xe nếu có)
        └─ Hủy (đổi trạng thái, không xóa, kèm lý do) ─► thông báo hủy; phiếu xe liên kết KHÔNG tự hủy, chỉ nhắc người tạo
```

Đặt phòng không cần duyệt ở đợt này.

## 4. Yêu cầu

### 4.1 Thiết lập

| Mã | Yêu cầu | Tiêu chí chấp nhận | Ưu tiên |
| --- | --- | --- | --- |
| LCT-01 | Thiết lập phòng họp / khu tiếp khách: tên, pháp nhân/chi nhánh, sức chứa, thiết bị (máy chiếu, TV, hội nghị trực tuyến), loại (Phòng họp / Khu tiếp khách), trạng thái | Phòng ngừng hoạt động không hiện khi đặt | Must |
| LCT-01b | Danh mục loại sự kiện (§2): danh sách, thêm, sửa, ngừng dùng; quyền `eoffice.setting.manage` | Thuộc tính đúng §2.1; seed 5 loại §2.2; không xóa; còn ≥ 1 loại đang dùng; 409 khi sửa đồng thời | Must |
| LCT-02 | Thiết lập theo pháp nhân: khung giờ đặt phòng (mặc định 7h–20h), nhắc trước (mặc định 15 phút), mở điểm danh trước (mặc định 30 phút), người/nhóm nhận thông báo tiếp khách (đã làm: người có `eoffice.meeting_room.manage` tại pháp nhân, không có ô chọn riêng) | Lưu ở Thiết lập E-Office | Must |

### 4.2 Tạo và sửa sự kiện

| Mã | Yêu cầu | Tiêu chí chấp nhận | Ưu tiên |
| --- | --- | --- | --- |
| LCT-03 | Form "Thêm lịch": **Loại**, Tiêu đề, Ngày/giờ bắt đầu, kết thúc (cả ngày / nhiều ngày khi loại cho phép), Địa điểm (phòng công ty, Online kèm link, hoặc địa chỉ ngoài), Thành phần tham gia (người, phòng ban), Chủ trì, Khách bên ngoài, Nội dung, Tệp, Riêng tư, Lặp lại. Trường hiện/ẩn và bắt buộc theo cấu hình loại (§2.1); chỉ chọn được loại đang dùng | Bắt buộc chung: Loại, Tiêu đề, thời gian, Chủ trì. Phần còn lại do cấu hình loại quyết định và **backend kiểm lại** | Must |
| LCT-04 | Khách bên ngoài: tên, đơn vị, chức vụ, số người đi cùng. Chỉ là thông tin, không gửi thư mời ra ngoài (rule 50). Liên kết hồ sơ khách hàng Party360/CRM để Phase sau | Không gửi email/SMS ra ngoài | Must |
| LCT-05 | Chặn trùng phòng; chỉ đặt trong khung giờ cho phép; cảnh báo vượt sức chứa (tính cả khách) | Hai người đặt cùng phòng cùng giờ đồng thời: một người thành công, người kia nhận 409 | Must |
| LCT-06 | Cảnh báo trùng lịch người tham gia **trên mọi loại sự kiện** (kể cả loại riêng tư hoặc vắng mặt) và gợi ý tối đa 3 khung giờ chung gần nhất còn phòng trống | Không lộ tiêu đề sự kiện riêng tư của người khác trong cảnh báo, chỉ "Bận" | Must |
| LCT-07 | Lặp lại: hằng ngày, hằng tuần (chọn thứ), hằng tháng; đến ngày hoặc số lần | Lần nào trùng phòng thì báo danh sách trước khi lưu; đổi/hủy một lần hoặc cả chuỗi | Should |
| LCT-08 | Riêng tư: người không tham gia chỉ thấy chữ theo cấu hình loại ("Bận" hoặc "Vắng mặt") | Tiêu đề, nội dung, người tham gia, khách không lộ qua API, lịch phòng, lịch tuần hay tìm kiếm | Must |
| LCT-09 | Đổi, hủy: người tạo, chủ trì, người được ủy quyền (LCT-14) hoặc `eoffice.meeting.manage`; hủy kèm lý do | Người tham gia nhận thông báo; sự kiện hủy vẫn xem được trong lịch sử; rowversion → 409 | Must |
| LCT-10 | Loại có "Yêu cầu chuẩn bị": yêu cầu chuẩn bị (checklist: nước uống, đón tại sảnh, chỗ gửi xe, tài liệu; ghi chú tự do) gửi thông báo trong SHD ERP cho người/nhóm ở LCT-02 | Đổi giờ/hủy thì gửi lại thông báo | Should |
| LCT-11 | Loại có "Cho đặt xe": nút "Đặt xe" tạo phiếu đặt xe (HC-X02) điền sẵn; sự kiện hiện trạng thái phiếu xe | Phiếu xe theo quyền và luồng của Hành chính; không tự tạo khi chưa có module Hành chính (nút ẩn) | Should |

### 4.3 Xem lịch

| Mã | Yêu cầu | Tiêu chí chấp nhận | Ưu tiên |
| --- | --- | --- | --- |
| LCT-12 | Xem theo ngày, tuần, tháng: Lịch của tôi, Lịch phòng, Lịch người khác (bận/rảnh trừ khi cùng tham gia); lọc theo loại (danh mục) | Đọc qua SP; quy tắc riêng tư áp dụng trong SP | Must |
| LCT-13 | **Lịch công tác tuần** của lãnh đạo / đơn vị: bảng tuần (Thứ × Sáng/Chiều) gồm sự kiện của danh sách người được đưa vào lịch tuần; trạng thái Nháp → Đã công bố; in/xuất PDF | Chỉ người có `eoffice.meeting.publish` soạn và công bố; người xem là người có `eoffice.meeting.view` trong pháp nhân (TBD phạm vi); sự kiện riêng tư hiện "Bận" | Should |
| LCT-14 | Ủy quyền lịch: lãnh đạo cho trợ lý/thư ký tạo, đổi, hủy sự kiện thay mình; ghi nhật ký "do X tạo thay Y" | Thu hồi ủy quyền có hiệu lực ngay; người được ủy quyền thấy cả sự kiện riêng tư của người ủy quyền | Should |

### 4.4 Tham gia, nhắc, điểm danh

| Mã | Yêu cầu | Tiêu chí chấp nhận | Ưu tiên |
| --- | --- | --- | --- |
| LCT-15 | Người tham gia trả lời Tham gia / Từ chối / Chưa chắc | Người tạo thấy tổng hợp trả lời | Should |
| LCT-16 | Nhắc lịch trước giờ (theo LCT-02) | Thông báo trong SHD ERP, không gửi ra ngoài | Should |
| LCT-17 | Điểm danh (loại có bật Điểm danh): mở từ trước giờ (LCT-02) tới khi kết thúc; người tham gia tự điểm danh, chủ trì điểm danh hộ | Có danh sách có mặt/vắng | Could |

## 5. Mã quyền

| Mã quyền | Tên hiển thị | Ai | Ghi chú |
| --- | --- | --- | --- |
| `eoffice.meeting.view` | Xem lịch công tác | Mọi nhân viên | Đã seed (0196); đổi tên hiển thị |
| `eoffice.meeting.create` | Thêm lịch công tác | Mọi nhân viên | Đã seed; đổi tên hiển thị |
| `eoffice.meeting.edit` | Đổi, hủy lịch công tác của mình | Mọi nhân viên | Đã seed; đổi tên hiển thị |
| `eoffice.meeting.manage` | Quản lý mọi lịch công tác | Hành chính | Đã seed; đổi tên hiển thị |
| `eoffice.meeting_room.manage` | Thiết lập phòng họp, khu tiếp khách | Hành chính | Đã seed; đổi tên hiển thị |
| `eoffice.meeting.publish` | Soạn, công bố lịch công tác tuần | Thư ký / Văn phòng | **Mới** |
| `eoffice.meeting.delegate` | Ủy quyền lịch cho trợ lý | Lãnh đạo | **Mới**; người được ủy quyền không cần quyền riêng |

## 5b. Thông báo

Mọi thông báo của Lịch công tác gửi qua cổng thông báo chung, nên **tuân thủ cấu hình bật/tắt theo từng sự kiện** (Rule 50 DO 8): quản trị tắt một sự kiện thì không ai nhận; người dùng tự tắt kênh cho sự kiện không bắt buộc.

| Mã | Sự kiện | Người nhận | Bắt buộc |
|---|---|---|---|
| NTF-EO-CAL-01 | Được mời | Người tham gia mới (trừ người thao tác) | Không |
| NTF-EO-CAL-02 | Lịch thay đổi (giờ, địa điểm, nội dung) | Người tham gia còn lại | Không |
| NTF-EO-CAL-03 | Lịch bị hủy / bị bỏ khỏi danh sách | Người tham gia | **Có** — để không ai đến họp một lịch đã hủy |
| NTF-EO-CAL-04 | Chuẩn bị tiếp khách | Người có quyền quản lý phòng của pháp nhân | Không |
| NTF-EO-CAL-05 | Người tham gia trả lời | Chủ trì | Không |
| NTF-EO-CAL-06 | Nhắc lịch trước giờ (LCT-16) | Người tham gia chưa từ chối | Không |

## 6. Câu hỏi cần SHD xác nhận (đang áp dụng đề xuất, đánh dấu TBD)

1. (Q9) Danh sách phòng họp, khu tiếp khách, sức chứa, thiết bị theo từng chi nhánh.
2. **Đã chốt** (PO, 10/12/2026) – Loại sự kiện dùng chung toàn SHD; không có danh mục riêng theo pháp nhân.
3. **TBD** – Lịch công tác tuần: những ai nằm trong lịch tuần (Ban Giám đốc từng pháp nhân?). Người xem **đã chốt** (PO, 15/12/2026): mọi nhân viên của pháp nhân (qua quyền `eoffice.meeting.view` tại pháp nhân).
4. **TBD** – Tiếp khách: chỉ thông báo Hành chính/Lễ tân (đề xuất), hay cần họ xác nhận "đã chuẩn bị"?
5. **TBD** – Gặp khách hàng: chỉ nhập tên khách ở Phase 1 (đề xuất); liên kết Party360/CRM ở Phase sau.
6. **Đã chốt** (PO, 15/12/2026) – Ủy quyền: một lãnh đạo ủy quyền được cho nhiều trợ lý cùng lúc.
7. Phòng lớn hoặc hội trường có cần Hành chính duyệt không? (đề xuất: không ở đợt này).
8. Lịch có nối với Outlook/Google Calendar không? (đề xuất: không ở Phase 1, rule 50.) Có tự tạo link Teams/Zoom/Meet không? (đề xuất: không, người dùng tự dán link.)

## 7. Ticket

Ánh xạ sang PLAN §2.3:

| Ticket | Nội dung | Phụ thuộc |
| --- | --- | --- |
| EO-09 | LCT-01, LCT-01b, LCT-02: danh mục loại sự kiện (seed 5 loại), phòng họp/khu tiếp khách, thiết lập; migration đổi tên hiển thị quyền và seed `publish`, `delegate` | EO-01 |
| EO-10 | LCT-03..LCT-10: form theo loại, khách bên ngoài, chặn trùng phòng, cảnh báo trùng người trên mọi loại, lặp lại, riêng tư, đổi/hủy, tiếp khách | EO-09 |
| EO-11 | LCT-12, LCT-15..LCT-17: xem ngày/tuần/tháng, lịch phòng, bận/rảnh, trả lời, nhắc, điểm danh | EO-10 |
| EO-11b | LCT-13, LCT-14: lịch công tác tuần (công bố, in), ủy quyền lịch | EO-11 |
| EO-11c | LCT-11: nút "Đặt xe" liên kết phiếu xe — **TẠM DỪNG** (PO 10/12/2026: hold chức năng Đặt xe) | EO-10, EO-12 (Hành chính – xe) |
