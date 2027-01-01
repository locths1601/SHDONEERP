# SPEC – Hành chính (E-Office) · v0.2

Dec 6, 2026 · v0.2 Dec 13, 2026: chốt phần Văn phòng phẩm theo quyết định PO (§3.0), đã làm EO-13, EO-14 · Thuộc Phase 1 của `PLAN – Văn phòng số (2 phase).md` · Trường form lấy từ BRD AI §8.4

## 1. Mục tiêu

Hai nghiệp vụ: **đặt xe công tác** và **đề nghị cấp văn phòng phẩm (VPP)** có quản lý tồn kho.

## 2. Đặt xe công tác

### 2.1 Luồng

```
Nhân viên lập phiếu ──► Chờ điều xe ──► Hành chính chọn xe + tài xế ──► Đã điều xe ──► Hoàn thành (ghi km, ghi chú)
                             └─ Từ chối (kèm lý do)          Người đặt hủy được khi chưa đi
```

Không có bước Trưởng phòng duyệt: Hành chính duyệt và cấp thẳng (đã chốt, PO 15/12/2026, câu hỏi 2).

### 2.2 Yêu cầu

| Mã | Yêu cầu | Tiêu chí chấp nhận | Ưu tiên |
| --- | --- | --- | --- |
| HC-X01 | Thiết lập xe: biển số, loại, số chỗ, tài xế phụ trách, chi nhánh, trạng thái (sẵn sàng, bảo dưỡng, ngừng) | Xe không sẵn sàng thì không điều được | Must |
| HC-X02 | Form "Đặt xe công tác": Mục đích, Điểm đón (mặc định Văn phòng công ty), Điểm đến, Thời gian đi, Thời gian về, Số người đi, Người đi cùng/ghi chú | Thời gian về phải sau thời gian đi | Must |
| HC-X03 | Điều xe: Hành chính chọn xe và tài xế; hệ thống chỉ cho chọn xe đủ chỗ và không trùng chuyến đã điều | Hai người điều cùng một xe trùng giờ thì người sau nhận 409 | Must |
| HC-X04 | Lịch xe 30 ngày: xem theo xe, theo tài xế | Đọc qua SP | Should |
| HC-X05 | Hủy phiếu (người đặt, khi chưa đi), từ chối (Hành chính), hoàn thành (ghi km đi, km về) | Người đặt nhận thông báo mỗi lần đổi trạng thái | Must |

## 3. Văn phòng phẩm

### 3.0 Quyết định PO (13/12/2026)

| Câu hỏi | Quyết định |
| --- | --- |
| Kho (Q6) | **Một kho mỗi pháp nhân.** Danh mục, tồn và đề nghị đều thuộc một pháp nhân; HC-V02 "kho theo chi nhánh" đổi thành theo pháp nhân. |
| Duyệt (Q2, phần VPP) | **Không có bước Trưởng phòng.** Hành chính (`eoffice.stationery_request.approve` tại pháp nhân) duyệt và cấp phát trong một thao tác. |
| Định mức (Q5) | **Chưa có định mức** theo người hoặc phòng ban. |

### 3.1 Luồng

```
Nhân viên lập đề nghị ──► Chờ cấp ──► Hành chính cấp phát (sửa số thực cấp) ──► Đã cấp (trừ tồn theo số thực cấp)
                             ├─ Hành chính từ chối (bắt buộc lý do) ──► Từ chối
                             └─ Người lập hủy ──► Đã hủy
```

- Trạng thái: `Submitted` (Chờ cấp), `Issued` (Đã cấp), `Rejected` (Từ chối), `Cancelled` (Đã hủy). Ba trạng thái sau là đóng, không mở lại; cần thêm thì lập đề nghị mới.
- Cấp thiếu: số thực cấp mỗi dòng từ 0 đến số xin và không quá tồn; phải cấp ít nhất một mặt hàng (không cấp được gì thì dùng Từ chối). Phần thiếu không tự sinh đề nghị mới.
- Thông báo: đề nghị mới → người có quyền duyệt cấp tại pháp nhân (`NTF-EO-VPP-01`); đã cấp / từ chối → người lập (`NTF-EO-VPP-02`, `-03`). Người tự thao tác không nhận thông báo của chính mình.
- Tồn kho chỉ đổi qua phiếu: Nhập kho, Kiểm kê (số đếm thực tế, bắt buộc lý do), Cấp phát. Mỗi phiếu ghi số tồn sau phiếu. Ngày phiếu không ở tương lai, không lùi quá một năm.
- Hai người cấp cùng lúc: kiểm phiên bản bản ghi (409) và ràng buộc tồn không âm ở cơ sở dữ liệu; người sau nhận thông báo tải lại.

### 3.2 Yêu cầu

| Mã | Yêu cầu | Tiêu chí chấp nhận | Ưu tiên |
| --- | --- | --- | --- |
| HC-V01 | Danh mục VPP: nhóm hàng, mã, tên, đơn vị tính, đơn giá, mức tồn tối thiểu, trạng thái | Mã không trùng trong pháp nhân; nhập danh mục từ Excel cần `eoffice.stationery.import` | Must |
| HC-V02 | Kho theo pháp nhân (PO 13/12/2026): nhập kho (số lượng, đơn giá, ngày), điều chỉnh kiểm kê (kèm lý do) | Mọi thay đổi tồn có phiếu và lịch sử; không sửa tồn trực tiếp | Must |
| HC-V03 | Form "Đề nghị VPP": chọn mặt hàng trong danh mục, số lượng, ghi chú; hiện tồn hiện có | Cảnh báo khi vượt tồn (vẫn gửi được); không có ô tự nhập tên hàng ngoài danh mục | Must |
| HC-V04 | Duyệt và cấp phát: Hành chính sửa số lượng thực cấp, xác nhận cấp; tồn kho trừ đúng số thực cấp | Không cấp được quá tồn; hai người cấp cùng lúc thì không âm kho (409) | Must |
| HC-V05 | Cảnh báo mặt hàng dưới mức tồn tối thiểu cho Hành chính | Đã làm: cờ trên lưới tồn kho và bộ lọc "Cần nhập". Ô đếm ở Tổng quan thuộc EO-15; thông báo chủ động: TBD | Should |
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

### 6.1 Tình trạng Văn phòng phẩm (13/12/2026)

| Mã | Tình trạng |
| --- | --- |
| HC-V01 | Đã làm (thêm, sửa, ngừng dùng; mã không đổi sau khi tạo). Nhập từ Excel (13/12/2026): nút "Nhập Excel" trên màn Danh mục & tồn kho, cần `eoffice.stationery.import` tại pháp nhân đang chọn (`.manage` không thay được). Tải file mẫu → xem trước từng dòng → lưu; còn dòng lỗi thì không lưu dòng nào. Mã đã có thì cập nhật tên, nhóm, đơn vị tính, đơn giá, tồn tối thiểu (ô trống = giữ nguyên, trạng thái dùng giữ nguyên); mã mới thêm mặt hàng đang dùng. Không nhập số tồn: tồn chỉ đổi qua phiếu kho (HC-V02). |
| HC-V02 | Đã làm (nhập kho, kiểm kê, lịch sử phiếu) |
| HC-V03 | Đã làm |
| HC-V04 | Đã làm |
| HC-V05 | Một phần (xem bảng §3.2) |
| HC-V06 | Đã làm (13/12/2026, migration 0209): tab "Báo cáo" trên màn Văn phòng phẩm, cho người quản lý kho, duyệt cấp hoặc có quyền xuất tại pháp nhân. Số lượng thực cấp theo tháng × phòng ban × mặt hàng, một pháp nhân, tối đa 12 tháng; pháp nhân và khoảng tháng giữ trên URL. Phòng ban = đơn vị chính của người lập tại ngày cấp (không có hồ sơ nhân sự → "Chưa xác định"). Giá trị = số lượng × đơn giá lúc cấp (PO 14/12/2026, migration 0219: phiếu cấp ghi đơn giá mặt hàng tại lúc cấp; phiếu cấp trước đó chưa có giá thì lấy đơn giá hiện tại). Xuất Excel cần `eoffice.stationery.export`. |
| Số hiệu đề nghị | Không đánh số (đã chốt, PO 15/12/2026): nhận diện theo người lập và thời điểm |

Màn hình: `/eoffice/stationery`, ba tab theo quyền: Đề nghị của tôi, Duyệt cấp, Danh mục & tồn kho. Đề nghị chờ cấp cũng hiện ở hộp "Chờ tôi duyệt" (`/approvals?tab=eoffice-stationery`). Migration `20261213_0206_EOfficeStationery.sql`.
