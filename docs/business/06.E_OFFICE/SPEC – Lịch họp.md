# SPEC – Lịch họp (E-Office) · v0.1 dự thảo

Dec 6, 2026 · Thuộc Phase 1 của `PLAN – Văn phòng số (2 phase).md` · Trường form lấy từ BRD AI §8.3

## 1. Mục tiêu

Đặt lịch họp và phòng họp không trùng, mời người dự, xem lịch cá nhân và lịch phòng, nhắc họp, điểm danh.

## 2. Luồng

```
Người tổ chức đặt lịch ──► (kiểm tra trùng phòng: chặn; trùng người dự: cảnh báo) ──► Đã đặt ──► người dự nhận thông báo, Tham gia / Từ chối
                                                                                     ├─ Đổi lịch ──► thông báo lại
                                                                                     └─ Hủy (đổi trạng thái, không xóa) ──► thông báo hủy
```

Đặt phòng không cần duyệt ở đợt này (TBD: SHD có cần Hành chính duyệt phòng lớn không).

## 3. Yêu cầu

| Mã | Yêu cầu | Tiêu chí chấp nhận | Ưu tiên |
| --- | --- | --- | --- |
| LH-01 | Thiết lập phòng họp: tên, pháp nhân/chi nhánh, sức chứa, thiết bị (máy chiếu, TV, hội nghị trực tuyến), trạng thái hoạt động | Phòng ngừng hoạt động không hiện khi đặt | Must |
| LH-02 | Form "Đặt lịch họp": Tiêu đề, Ngày, Bắt đầu, Kết thúc, Địa điểm (phòng họp công ty hoặc Online/nơi khác), Link họp, Thành phần tham dự (người, phòng ban), Chủ trì, Khách mời bên ngoài (chỉ là tên, không gửi thư mời ra ngoài), Nội dung/chương trình, Tệp, Riêng tư, Lặp lại | Bắt buộc: Tiêu đề, Ngày, giờ, Địa điểm, Chủ trì | Must |
| LH-03 | Chặn trùng phòng; chỉ đặt trong khung giờ cho phép ở Thiết lập (mặc định 7h–20h); cảnh báo khi số người dự vượt sức chứa | Hai người đặt cùng phòng cùng giờ đồng thời thì chỉ một người thành công, người kia nhận 409 | Must |
| LH-04 | Cảnh báo trùng lịch người dự (vẫn cho đặt) và gợi ý tối đa 3 khung giờ chung gần nhất mà phòng còn trống | Gợi ý không trùng người dự bắt buộc | Must |
| LH-05 | Lặp lại: hằng ngày, hằng tuần (chọn thứ), hằng tháng; đến ngày hoặc số lần | Lần nào trùng phòng thì báo danh sách lần trùng trước khi lưu; đổi/hủy một lần hoặc cả chuỗi | Should |
| LH-06 | Lịch "Riêng tư": người không dự chỉ thấy "Bận" | Tiêu đề, nội dung, người dự không lộ qua API, lịch phòng hay tìm kiếm | Must |
| LH-07 | Xem lịch theo ngày, tuần, tháng: lịch của tôi, lịch phòng, lịch người khác (chỉ thấy bận/rảnh trừ khi cùng dự) | Đọc qua SP | Must |
| LH-08 | Đổi, hủy lịch: chỉ người tổ chức (hoặc `eoffice.meeting.manage`); hủy kèm lý do | Người dự nhận thông báo; lịch hủy vẫn xem được trong lịch sử | Must |
| LH-09 | Người dự trả lời Tham gia / Từ chối / Chưa chắc | Người tổ chức thấy tổng hợp trả lời | Should |
| LH-10 | Nhắc họp trước giờ (mặc định 15 phút, TBD) | Thông báo trong SHD ERP, không gửi ra ngoài | Should |
| LH-11 | Điểm danh: mở từ 30 phút trước giờ họp tới khi kết thúc; người dự tự điểm danh, chủ trì điểm danh hộ | Có danh sách có mặt/vắng | Could |

## 4. Mã quyền (đề xuất)

| Mã quyền | Ai |
| --- | --- |
| `eoffice.meeting.view` | Mọi nhân viên: xem lịch theo quy tắc riêng tư |
| `eoffice.meeting.create` / `.edit` | Đặt, đổi, hủy lịch của mình |
| `eoffice.meeting.manage` | Hành chính: đổi, hủy lịch bất kỳ, giải phóng phòng |
| `eoffice.meeting_room.manage` | Thiết lập phòng họp |

## 5. Câu hỏi cần SHD xác nhận

1. (Q9) Danh sách phòng họp, sức chứa, thiết bị theo từng chi nhánh.
2. Phòng lớn hoặc phòng hội trường có cần Hành chính duyệt không?
3. Nhắc họp trước bao nhiêu phút? Có cần điểm danh ở đợt đầu không?
4. Lịch có nối với Outlook/Google Calendar không? (Đề xuất: không ở Phase 1, vì rule 50 cấm kết nối ngoài.)
5. Có tự tạo link họp (Teams, Zoom, Meet) không? (Đề xuất: không, người dùng tự dán link.)

## 6. Ticket

Ánh xạ sang PLAN §2.3: EO-09 (LH-01), EO-10 (LH-02..LH-06), EO-11 (LH-07..LH-11).
