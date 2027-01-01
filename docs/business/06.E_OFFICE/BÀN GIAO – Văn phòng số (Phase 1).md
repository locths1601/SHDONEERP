# BÀN GIAO – Văn phòng số (Phase 1)

Ngày rà soát: 18/12/2026 · Ngày bàn giao dự kiến: Chủ nhật 20/12/2026 (đã qua; tới 01/01/2027 chưa triển khai, chưa nghiệm thu) · Nhánh: `eoffice/calendar`

## 1. Phạm vi bàn giao

| Phân hệ | Màn hình | Tình trạng |
| --- | --- | --- |
| Tổng quan | `/eoffice/overview` | Xong, trừ ô Đặt xe |
| Bảng tin | `/eoffice/newsfeed`, `/eoffice/newsfeed/review` | Xong phần Must và Should |
| Lịch công tác | `/eoffice/calendar` | Xong, trừ nút Đặt xe (LCT-11) |
| Văn bản đến | `/eoffice/incoming` | Xong |
| Văn bản đi, nội bộ | `/eoffice/outgoing` | Xong |
| Văn phòng phẩm | `/eoffice/stationery` | Xong; chưa có thông báo chủ động khi dưới tồn tối thiểu |
| Thiết lập | `/eoffice/settings` | Xong |

### Không nằm trong lần bàn giao này

| Nội dung | Lý do |
| --- | --- |
| Đặt xe, điều xe, lịch xe (EO-12, HC-X01..X05) và nút "Đặt xe" trong lịch (EO-11c) | PO tạm dừng 10/12/2026, giữ nguyên 15/12/2026. SPEC xếp phần lớn là Must, nên cần nói rõ với SHD |
| Tài liệu (EO-16), Danh bạ (EO-17) | Phase 1B, chưa làm. Menu chỉ hiện phân hệ đã có màn hình |
| Trợ lý AI | Phase 2 |
| Bảng tin: bài sự kiện có nút "Tham gia" (BT-F06), tự cập nhật không cần tải lại (BT-S08) | Mức Could, chưa làm |
| Ký số, gửi văn bản ra email ngoài | Ngoài phạm vi (Q11, rule 50) |

## 2. Điều kiện phải xong trước khi SHD dùng

1. **Gộp nhánh `eoffice/calendar` vào `main`.** Chỉ xung đột ở `docs/wiki/migration-ledger.md` (giữ dòng của cả hai bên).
2. **Sao lưu DB, rồi chạy `database/scripts/run-migrations.ps1`.** Có 22 migration eOffice (0196–0200, 0204–0206, 0208–0221). Ngày 18/12/2026 DB chính `ShdOneErpDb` chưa có bảng hay mã quyền eOffice nào.
3. **Cấp quyền theo mục 3.** Migration chỉ cấp `eoffice.*` cho nhóm `ADMINISTRATORS`; người dùng khác chưa thấy menu cho tới khi được cấp.
4. **Khai báo chữ viết tắt đơn vị cho từng pháp nhân** (Thiết lập → Theo pháp nhân). Thiếu thì văn thư không cấp số được.
5. **Cài LibreOffice và FFmpeg trên máy chủ API, khai báo đường dẫn** (`docs/09_SETUP_AND_RUN.md` §7). Thiếu thì Word/Excel/PowerPoint và video MOV/AVI/MKV chỉ tải về được, không xem trực tiếp (BT-V02, BT-V04 là Must).
6. **Khai báo `EOffice:UploadTempPath`** tới ổ đĩa đủ dung lượng, tài khoản chạy API ghi được.
7. **Kiểm phân công công tác:** mỗi nhân viên cần một phân công chính đang hiệu lực, vì đối tượng xem Bảng tin theo phòng ban và "Phòng ban nhận" của văn bản dựa vào đó. Ngày 18/12/2026: 49/52 tài khoản đang hoạt động có phòng ban.

Đã diễn tập ngày 18/12/2026 trên DB tạm cùng collation với DB chính (`Latin1_General_CI_AS`): dựng theo migration của `main` trên máy phát triển (tới 0241), rồi chạy bộ migration đã gộp. Migration không lỗi; 301 test eOffice đạt trên mã đã gộp.

Đã diễn tập ngày 01/01/2027 trên bản sao của `ShdOneErpDb`: DB chính chỉ thiếu đúng 22 migration eOffice, tất cả chạy không lỗi trong khoảng 5 giây, chạy lại lần hai không áp dụng thêm gì, 294 test eOffice đạt. So với bản nguyên trạng, ngoài bảng eOffice chỉ có bảng quyền, sự kiện thông báo, màn hình, phân hệ và lịch sử migration được thêm dòng; không mất quyền nào. 34 mã quyền mới chỉ cấp cho `ADMINISTRATORS`.

Lưu ý khi nâng cấp thật: DB chính đang có ứng dụng ghi dữ liệu, nên dừng API trước khi sao lưu. DB chính cũng có 6 pháp nhân không có nhân viên, tạo ngày 14/12/2026, tên mã giống dữ liệu test (`T309502C04`, `T37414E96F`, `T37BC3C66C`, `T3705363A7`, `Q025EB662`, `LEC79F1E7`); cần PO xác nhận và xử lý trước khi SHD dùng.

Kiểm các điều kiện trên bằng script chỉ đọc (chạy trên máy chủ API, thêm `-LibreOfficePath`, `-FfmpegPath`, `-UploadTempPath` để kiểm cả máy chủ):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File database\scripts\eoffice-uat-readiness.ps1 -Database ShdOneErpDb
```

## 3. Phân quyền đề xuất

Tạo nhóm phạm vi **pháp nhân**, không dùng nhóm toàn hệ thống: quyền cấp ở phạm vi Global mở lịch tuần của mọi pháp nhân, trái quyết định PO 15/12/2026 (lịch tuần cho nhân viên của pháp nhân đó).

| Nhóm | Mã quyền `eoffice.*` |
| --- | --- |
| Nhân viên | `newsfeed_post.view`, `newsfeed_post.create`, `meeting.view`, `meeting.create`, `meeting.edit`, `incoming_doc.view`, `outgoing_doc.view`, `outgoing_doc.create`, `outgoing_doc.edit`, `stationery_request.view`, `stationery_request.create` |
| Văn thư | Quyền nhân viên, thêm `incoming_doc.create`, `incoming_doc.edit`, `incoming_doc.export`, `outgoing_doc.manage`, `outgoing_doc.export`, `confidential_doc.view` |
| Lãnh đạo | Quyền nhân viên, thêm `incoming_doc.approve`, `outgoing_doc.approve`, `meeting.delegate`, `confidential_doc.view` |
| Hành chính | Quyền nhân viên, thêm `stationery.manage`, `stationery.import`, `stationery.export`, `stationery_request.approve`, `meeting_room.manage`, `meeting.manage`, `meeting.publish` |
| Truyền thông nội bộ | Quyền nhân viên, thêm `newsfeed_post.approve`, `newsfeed_post.manage` |
| Quản trị Văn phòng số | `setting.manage` |

`incoming_doc.view` và `outgoing_doc.view` không mở toàn bộ sổ: mỗi người chỉ thấy văn bản mình tham gia hoặc được nhận. `meeting.manage` cho xem và sửa mọi lịch của pháp nhân, kể cả lịch riêng tư; chỉ cấp khi SHD đồng ý. Bốn mã `vehicle*` chưa dùng, không cấp.

## 4. Dữ liệu SHD cần cung cấp

| Dữ liệu | Nhập ở đâu |
| --- | --- |
| Chữ viết tắt đơn vị từng pháp nhân | Thiết lập → Theo pháp nhân |
| Số đến, số đi hiện tại của sổ giấy năm 2026 | Xem lưu ý bên dưới |
| Phòng họp, khu tiếp khách: tên, sức chứa, thiết bị | Lịch công tác → Phòng họp |
| Người nhận thông báo tiếp khách (Hành chính, Lễ tân) | Cấp quyền `meeting_room.manage` tại pháp nhân: ai có quyền này thì nhận. Người đó cũng sửa được danh sách phòng |
| Ai nằm trong lịch công tác tuần của từng pháp nhân | Lịch công tác → Lịch tuần |
| Danh mục VPP, đơn giá, tồn đầu, mức tối thiểu | Văn phòng phẩm → Nhập Excel, rồi phiếu nhập kho |
| Danh sách văn thư, lãnh đạo, hành chính, người duyệt Bảng tin | Nhóm người dùng (mục 3) |

**Lưu ý số văn bản:** sổ điện tử bắt đầu từ số 01 của năm và chưa có chức năng đặt số bắt đầu. Nên dùng chính thức từ 01/01/2027; từ 20/12 đến 31/12/2026 chỉ dùng thử, và ghi rõ các số cấp trong thời gian này là số thử.

## 5. Kịch bản nghiệm thu

Ghi kết quả vào `BIÊN BẢN NGHIỆM THU – Văn phòng số (Phase 1).md`.

| # | Vai trò | Việc làm | Kết quả mong đợi |
| --- | --- | --- | --- |
| 1 | Văn thư | Vào sổ một văn bản đến kèm PDF, vào lại cùng số ký hiệu và cơ quan | Lần hai cảnh báo trùng, phải xác nhận mới lưu |
| 2 | Lãnh đạo | Phân công chủ trì, phối hợp, hạn xử lý | Hai người nhận thông báo; văn bản "Đang xử lý" |
| 3 | Người chủ trì | Mở Tổng quan, cập nhật tiến độ, hoàn thành | Văn bản có ở "Văn bản đến hạn"; hoàn thành thì biến mất |
| 4 | Nhân viên khác | Tìm văn bản ở bước 1, dán thẳng đường dẫn | Không thấy |
| 5 | Văn thư | Vào sổ văn bản độ mật "Mật"; một người phối hợp không có quyền xem mật mở ra | Chỉ thấy thông tin sổ, không mở được tệp |
| 6 | Nhân viên → Lãnh đạo → Văn thư | Soạn dự thảo, duyệt, cấp số, tải bản ký, phát hành tới một phòng ban | Số ký hiệu đúng mẫu `01/QĐ-<viết tắt>`; người trong phòng nhận thông báo |
| 7 | Hai nhân viên | Đặt cùng phòng họp, cùng giờ | Người sau bị chặn |
| 8 | Nhân viên | Tạo lịch riêng tư; người khác xem lịch của mình | Người khác chỉ thấy "Bận" |
| 9 | Nhân viên → Truyền thông | Đăng bài kèm ảnh và tệp Word, gửi duyệt, duyệt | Bài hiện đúng đối tượng; Word xem trực tiếp được |
| 10 | Nhân viên → Hành chính | Đề nghị VPP vượt tồn; cấp phát | Có cảnh báo; không cấp được quá tồn |

## 6. Câu hỏi SHD còn phải trả lời

1. Lịch công tác tuần gồm những ai ở từng pháp nhân?
2. Lễ tân có cần bấm xác nhận "đã chuẩn bị" khi tiếp khách không? Hiện chỉ gửi thông báo.
3. SHD chấp nhận bàn giao không có Đặt xe, Tài liệu, Danh bạ không, và muốn nhận khi nào?
4. Có cần hệ thống tự báo khi VPP dưới mức tồn tối thiểu không? Hiện có cờ trên lưới và ô đếm ở Tổng quan.
