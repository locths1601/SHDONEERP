# SPEC – Nền tảng, Thiết lập, Tổng quan (E-Office) · v0.1 dự thảo

Dec 6, 2026 · Thuộc Phase 1 của `PLAN – Văn phòng số (2 phase).md`

## 1. Nền tảng (EO-01)

| Mã | Yêu cầu | Tiêu chí chấp nhận | Ưu tiên |
| --- | --- | --- | --- |
| NT-01 | Menu "Văn phòng số" có 8 tab: Tổng quan, Bảng tin, Văn thư, Lịch công tác, Tài liệu, Hành chính, Danh bạ, Thiết lập. Tab hiện theo quyền | Không có quyền nào của tab thì tab ẩn; gọi thẳng URL thì 403. **Tab chỉ xuất hiện khi ticket của lane đó có màn hình thật** (rule 50: không làm UI giả); EO-01 chỉ có tab Thiết lập. Menu đặt trong phân hệ "Không gian làm việc" | Must |
| NT-02 | Seed toàn bộ mã quyền `eoffice.*` của các SPEC bằng migration SQL, mỗi mã một dòng (rule 40) | Có trong màn phân quyền nhóm | Must |
| NT-03 | Dữ liệu tách theo pháp nhân; mọi API kiểm tra scope pháp nhân ở service, không tin client | Kiểm thử đọc chéo pháp nhân: 0 rò rỉ | Must |
| NT-04 | Thông báo trong hệ thống qua Communication/notifications có sẵn; không gửi email, SMS ra ngoài (rule 50) | – | Must |
| NT-05 | Nhật ký thao tác ghi qua Audit có sẵn: ai, lúc nào, giá trị trước/sau | Phase 2 dùng lại cho nhật ký AI | Must |

## 2. Thiết lập (EO-01, EO-02, EO-09, EO-12, EO-13, EO-19)

Mỗi nhóm cấu hình nằm trong ticket của lane dùng nó. Bảng dưới là danh sách đầy đủ, mặc định theo BRD §16.2.

| Nhóm | Cấu hình | Mặc định | Ticket |
| --- | --- | --- | --- |
| Chung | Mã viết tắt đơn vị theo pháp nhân | TBD (Q2) | EO-01 |
| Văn thư | Sổ văn bản, loại văn bản và mã loại, độ khẩn, độ mật | VBDEN, VBDI, VBNB; "Thường" | EO-02 |
| Lịch công tác | Danh mục loại sự kiện (dùng chung); phòng họp, khu tiếp khách; khung giờ đặt phòng; nhắc lịch; mở điểm danh; người nhận thông báo tiếp khách | 7h–20h; 15 phút; 30 phút trước giờ | EO-09 |
| Hành chính | Xe, tài xế; danh mục VPP, kho, mức tồn tối thiểu | – | EO-12, EO-13 |
| Bảng tin | Danh mục; duyệt trước khi hiển thị; cho phép bình luận; nhân viên được đăng bài | Đều bật | EO-19 |
| Danh bạ | Hiện số điện thoại | Bật | EO-17 (1B) |
| Tài liệu | Thư mục toàn công ty; dung lượng tối đa | 4 thư mục; 20 MB/tệp | EO-16 (1B) |

Quyền: `eoffice.setting.manage`, riêng các danh mục có quyền `.manage` của lane đó.

## 3. Tổng quan (EO-15)

| Mã | Yêu cầu | Tiêu chí chấp nhận | Ưu tiên |
| --- | --- | --- | --- |
| TQ-01 | Ô đếm của người đang dùng: cuộc họp hôm nay, văn bản cần tôi xử lý (trong đó quá hạn, sắp đến hạn), dự thảo chờ tôi duyệt, thông báo chưa xác nhận đã đọc, phiếu chờ tôi duyệt (xe, VPP) | Mỗi ô bấm vào mở đúng danh sách đã lọc; số trên ô khớp số dòng của danh sách đó. Đọc qua một SP | Must |
| TQ-02 | Danh sách "Hôm nay": lịch công tác trong ngày (họp, tiếp khách, gặp khách hàng), văn bản đến hạn, xếp theo giờ và độ khẩn | – | Must |
| TQ-03 | Bài ghim mới nhất của Bảng tin | – | Should |
| TQ-04 | Với Hành chính: phiếu chờ điều xe, đề nghị chờ cấp, mặt hàng dưới tồn tối thiểu | Chỉ hiện khi có quyền tương ứng | Should |

Cân nhắc tích hợp với MyWork và approval-inbox có sẵn để không tạo hai nơi "việc của tôi" (quyết định khi làm EO-15).

Đã áp dụng (13/12/2026): phiếu chờ duyệt của Văn phòng số đi vào hộp "Chờ tôi duyệt" có sẵn (`/approvals`) qua tab mở rộng `approvalInboxTab.tsx`, không dựng hộp duyệt riêng. Đã có tab **Văn phòng phẩm** (`?tab=eoffice-stationery`, đề nghị chờ cấp, ẩn khi không có việc). Tổng quan EO-15 sẽ đếm và dẫn sang đúng tab này; Văn thư và Đặt xe thêm tab theo cùng cách khi làm.

Đã làm (13/12/2026), phần dùng được với các phân hệ đã có:
- Màn `/eoffice/overview`, mục menu đầu nhóm Văn phòng số; mở cho người có ít nhất một quyền xem lịch, Bảng tin, VPP hoặc bất kỳ quyền văn bản đến/đi nào (18/12/2026: trước đó văn thư, lãnh đạo chỉ có quyền văn bản bị chặn).
- TQ-01 và TQ-04: một SP `sp_EOffice_Overview_GetCounts` (migration 0208). Ô hiện theo quyền; mỗi ô mở đúng danh sách nó đếm:

| Ô | Đếm | Mở |
|---|---|---|
| Lịch hôm nay | Lịch của tôi trong ngày (giờ Việt Nam), bỏ lịch tôi đã từ chối | Lịch công tác, chế độ Ngày |
| Lời mời chưa trả lời | Lời mời họp sắp tới tôi chưa trả lời | Lịch công tác |
| Bài cần xác nhận đọc | Bài yêu cầu xác nhận đọc tôi chưa xác nhận | Bảng tin, lọc "chưa xác nhận" |
| Bài chờ duyệt | Bài chờ duyệt ở đơn vị tôi duyệt/quản trị | Duyệt Bảng tin |
| VPP tôi xin, chờ cấp | Đề nghị của tôi trạng thái Đã gửi | Văn phòng phẩm, lọc Đã gửi |
| VPP chờ tôi cấp | Đề nghị Đã gửi ở đơn vị tôi được duyệt cấp | Chờ tôi duyệt, tab Văn phòng phẩm |
| VPP dưới tồn tối thiểu | Mặt hàng đang dùng dưới tồn tối thiểu ở đơn vị tôi quản lý kho | Danh mục & tồn kho, bật "Cần nhập" |

- TQ-02: danh sách lịch hôm nay (bấm mở chi tiết). Thẻ "Văn bản đến hạn" (18/12/2026): tối đa 5 văn bản đến tôi đang xử lý, hạn gần nhất trước, nêu quá hạn / hôm nay / ngày hạn.
- TQ-03: 5 bài mới nhất của Bảng tin, bài ghim lên đầu, đánh dấu bài cần xác nhận.
- Ô Văn thư: đã làm (migration 0217). Chưa làm: phiếu chờ điều xe (EO-12 đang tạm dừng).
- Ô "VPP dưới tồn tối thiểu" đếm mọi đơn vị tôi quản lý kho; màn kho mở ở đơn vị mặc định, nên khi quản lý nhiều đơn vị cần đổi đơn vị trên màn kho.
