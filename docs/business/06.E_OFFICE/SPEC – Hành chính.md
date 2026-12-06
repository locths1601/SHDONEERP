# SPEC – Hành chính (E-Office) · v0.1 dự thảo

Dec 6, 2026 · Thuộc Phase 1 của `PLAN – Văn phòng số (2 phase).md` · Trường form lấy từ BRD AI §8.4

## 1. Mục tiêu

Hai nghiệp vụ: **đặt xe công tác** và **đề nghị cấp văn phòng phẩm (VPP)** có quản lý tồn kho.

## 2. Đặt xe công tác

### 2.1 Luồng

```
Nhân viên lập phiếu ──► Chờ điều xe ──► Hành chính chọn xe + tài xế ──► Đã điều xe ──► Hoàn thành (ghi km, ghi chú)
                             └─ Từ chối (kèm lý do)          Người đặt hủy được khi chưa đi
```

Có bước Trưởng phòng duyệt trước Hành chính không: TBD (câu hỏi 2). Nếu có thì dùng Workflow engine.

### 2.2 Yêu cầu

| Mã | Yêu cầu | Tiêu chí chấp nhận | Ưu tiên |
| --- | --- | --- | --- |
| HC-X01 | Thiết lập xe: biển số, loại, số chỗ, tài xế phụ trách, chi nhánh, trạng thái (sẵn sàng, bảo dưỡng, ngừng) | Xe không sẵn sàng thì không điều được | Must |
| HC-X02 | Form "Đặt xe công tác": Mục đích, Điểm đón (mặc định Văn phòng công ty), Điểm đến, Thời gian đi, Thời gian về, Số người đi, Người đi cùng/ghi chú | Thời gian về phải sau thời gian đi | Must |
| HC-X03 | Điều xe: Hành chính chọn xe và tài xế; hệ thống chỉ cho chọn xe đủ chỗ và không trùng chuyến đã điều | Hai người điều cùng một xe trùng giờ thì người sau nhận 409 | Must |
| HC-X04 | Lịch xe 30 ngày: xem theo xe, theo tài xế | Đọc qua SP | Should |
| HC-X05 | Hủy phiếu (người đặt, khi chưa đi), từ chối (Hành chính), hoàn thành (ghi km đi, km về) | Người đặt nhận thông báo mỗi lần đổi trạng thái | Must |

## 3. Văn phòng phẩm

### 3.1 Luồng

```
Nhân viên lập đề nghị ──► Chờ duyệt ──► (Trưởng phòng duyệt: TBD) ──► Hành chính duyệt và cấp phát ──► Đã cấp (trừ tồn)
                               └─ Từ chối / Trả lại (kèm lý do)
```

### 3.2 Yêu cầu

| Mã | Yêu cầu | Tiêu chí chấp nhận | Ưu tiên |
| --- | --- | --- | --- |
| HC-V01 | Danh mục VPP: nhóm hàng, mã, tên, đơn vị tính, đơn giá, mức tồn tối thiểu, trạng thái | Mã không trùng trong pháp nhân; nhập danh mục từ Excel cần `eoffice.stationery.import` | Must |
| HC-V02 | Kho theo chi nhánh: nhập kho (số lượng, đơn giá, ngày), điều chỉnh kiểm kê (kèm lý do) | Mọi thay đổi tồn có phiếu và lịch sử; không sửa tồn trực tiếp | Must |
| HC-V03 | Form "Đề nghị VPP": chọn mặt hàng trong danh mục, số lượng, ghi chú; hiện tồn hiện có | Cảnh báo khi vượt tồn (vẫn gửi được); không có ô tự nhập tên hàng ngoài danh mục | Must |
| HC-V04 | Duyệt và cấp phát: Hành chính sửa số lượng thực cấp, xác nhận cấp; tồn kho trừ đúng số thực cấp | Không cấp được quá tồn; hai người cấp cùng lúc thì không âm kho (409) | Must |
| HC-V05 | Cảnh báo mặt hàng dưới mức tồn tối thiểu cho Hành chính | Thông báo trong SHD ERP và ô đếm ở Tổng quan | Should |
| HC-V06 | Báo cáo cấp phát theo phòng ban, theo tháng; xuất Excel | Cần `eoffice.stationery.export` | Should |

## 4. Mã quyền (đề xuất)

| Mã quyền | Ai |
| --- | --- |
| `eoffice.vehicle_booking.view` / `.create` | Nhân viên: xem và lập phiếu của mình |
| `eoffice.vehicle_booking.approve` | Hành chính: điều xe, từ chối, hoàn thành |
| `eoffice.vehicle.manage` | Thiết lập xe, tài xế |
| `eoffice.stationery_request.view` / `.create` | Nhân viên: lập đề nghị |
| `eoffice.stationery_request.approve` | Duyệt, cấp phát |
| `eoffice.stationery.manage` | Danh mục, nhập kho, kiểm kê |
| `eoffice.stationery.import` / `.export` | Nhập danh mục, xuất báo cáo |

## 5. Câu hỏi cần SHD xác nhận

1. (Q9) Danh sách xe, tài xế; danh mục VPP và mức tồn tối thiểu.
2. Phiếu xe và đề nghị VPP có cần Trưởng phòng duyệt trước Hành chính không?
3. Tài xế có tài khoản SHD ERP để nhận lệnh và ghi km không?
4. Xe công: dùng lại module Asset hiện có (tài sản có biển số) hay quản lý riêng trong Văn phòng số? (Đề xuất: riêng, chỉ lưu mã tài sản để liên kết.)
5. Có định mức VPP theo người hoặc phòng ban mỗi tháng không?
6. Kho VPP một kho chung hay mỗi chi nhánh một kho?

## 6. Ticket

Ánh xạ sang PLAN §2.3: EO-12 (HC-X01..X05), EO-13 (HC-V01, V02), EO-14 (HC-V03..V06).
