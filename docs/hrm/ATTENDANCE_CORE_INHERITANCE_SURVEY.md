# Khảo sát kế thừa engine tính công CORE (ezHR) cho SHD — 2026-12-03

Nguồn tham chiếu:
- `ONEHR_CẤU TRÚC DỮ LIỆU & LUỒNG TÍNH CÔNG.html`
- `TA_CalculateTimeCardDate_CORE_Flow.md`
- `TA_CalculateTimeCardDate_CORE.sql` (6.094 dòng): **chưa đọc từng dòng**.

Câu trả lời ở mục 1 do PO trả lời trực tiếp qua chat. Trọng số là ước lượng độ phức tạp/công sức của từng khối trong engine, không phải đếm số dòng SQL.

## 1. Kết quả theo khối

| # | Khối CORE | Trọng số | SHD dùng | Quyết định PO | Mở rộng / bỏ |
|---|---|---|---|---|---|
| 1 | Xác định lịch theo tầng | 8 | 100% | Dùng đủ: công ty / pháp nhân-chi nhánh / phòng ban / cá nhân. Lịch tuần khác nhau theo đơn vị. Thỉnh thoảng đổi ca theo ngày | **Thêm tầng pháp nhân/chi nhánh.** Bỏ `DepartmentDailyShift` |
| 2 | Ca + period | 10 | 80% | Ca hành chính có nghỉ trưa, ca nửa ngày, đoạn OT gắn trong ca, ca tối. Ngày không bắt buộc thì không báo vắng | Bỏ ngày nhiều ca (`OfficeSchedule`) |
| 3 | Ca gãy | 6 | 0% | Không có | Tắt toàn bộ nhánh ca gãy (DailyShiftIndex = -1, SpecialShiftDetail) |
| 4 | Nhận log & ghép cặp | 12 | 50% | Nguồn: máy, app mobile GPS/Wi-Fi, web, import Excel, đơn giải trình. Ghép vào đầu/ra cuối. Quên chấm thì gửi giải trình có duyệt | **Thêm bảng log thống nhất nhiều nguồn**; giải trình sau duyệt sinh log. Bỏ InOutMode 3/4 và ca dịch vụ |
| 5 | Timeline nhận diện | 14 | 100% | Giữ ưu tiên Nghỉ giữa ca > Nghỉ phép > Công tác > Đi làm. OT giờ nghỉ trưa chỉ tính khi có đăng ký | Cần kiểm tra SQL: vùng CenterNonOT có nhận OT trong giờ nghỉ không |
| 6 | Nghỉ phép | 12 | 100% | Nghỉ cả ngày / nửa ngày / theo giờ. Danh mục loại nghỉ có cờ Paid/Unpaid (phép năm, chế độ, không lương, BHXH) | Cân nhắc **cờ BHXH** (không lương công ty nhưng không phải vắng). **Quỹ phép MVP: HR khai báo tay** đầu năm và theo tháng khi NV vào làm. Tự cộng dồn theo thâm niên và chuyển phép để backlog |
| 7 | Công tác | 6 | 100% | Theo giờ / nửa ngày / cả ngày / nhiều ngày / nước ngoài / WFH. Công tác cuối tuần xử lý theo ca gán cho ngày đó ("Ca off") | Đơn công tác thêm: hình thức, địa điểm, chi phí, người liên hệ, file đính kèm (tầng đơn từ) |
| 8 | Đi trễ / về sớm | 5 | 100% | Miễn trừ cấu hình theo ca. Cách dùng (trừ công/phạt/báo cáo) cấu hình linh hoạt. Có đơn đăng ký vào trễ/ra sớm có duyệt | Cần kiểm tra SQL: CORE có đọc `TA_LateInEarlyOut` không. Thiếu thì phải bổ sung |
| 9 | OT | 14 | 80% | Trả tiền **hoặc** nghỉ bù, cấu hình được. OT = đăng ký ∩ log thực tế. Bộ hệ số cấu hình được và gán theo ca | **Thêm quỹ nghỉ bù.** Sửa lỗi lưu OT9/OT10. Có thể bỏ đổi sang ca TCT/TCS (chưa hỏi PO) |
| 10 | Giờ đêm | 3 | 100% | Hiếm phát sinh nhưng giữ như CORE. Khung mặc định 22:00–06:00, cấu hình được | **Khung đêm theo pháp nhân** (CORE đang dùng một khung chung `Rules_Global`) |
| 11 | Quy ra công | 5 | 100% | Càng nhiều chế độ cấu hình càng tốt. Số công của ca nửa ngày cấu hình theo ca | **Thêm chế độ quy công theo ngưỡng** (≥ x giờ = 1 công) bên cạnh tỷ lệ / nửa công / cố định |
| 12 | Làm tròn | 3 | 100% | Làm tròn giờ chuẩn, giờ OT và số công, cấu hình theo ca | — |
| 13 | Lưu / chốt / debug | 2 | 100% | Tự động tính + HR chạy lại. Nhân viên xác nhận, quản lý duyệt, khóa kỳ, HR sửa tay. Kỳ công cấu hình theo pháp nhân | **Upsert** thay cho chỉ update. Giữ dữ liệu sửa tay khi tính lại. Khóa kỳ theo pháp nhân |

**Tỷ lệ dùng engine CORE (có trọng số): khoảng 83%** (trước khảo sát em ước 60–65%).

## 2. Phần SHD phải xây thêm ngoài CORE (khoảng 40–50% công sức so với CORE)

1. Tầng lịch theo pháp nhân/chi nhánh; khung giờ đêm và kỳ công theo pháp nhân (phạm vi qua `fn_Hrm_AllowedLegalEntities`).
2. Bảng log thống nhất nhiều nguồn (máy / mobile GPS-Wi-Fi / web / import / giải trình).
3. Đơn từ có duyệt: giải trình công, nghỉ phép, công tác (nhiều trường), OT, đăng ký vào trễ/ra sớm.
4. Quỹ phép MVP (HR khai báo) và quỹ nghỉ bù từ OT.
5. Chế độ quy công theo ngưỡng.
6. Vòng đời bảng công: tự tính hằng đêm và khi đơn được duyệt; HR chạy lại; nhân viên xác nhận; quản lý duyệt; khóa kỳ; sửa tay được bảo toàn.
7. Sửa các rủi ro của CORE: chỉ update không insert; OT9/OT10 không được lưu.

## 3. Kết quả xác minh trong `TA_CalculateTimeCardDate_CORE.sql` (2026-12-03)

File gốc mã hoá UTF-16LE, 6.094 dòng; đã đọc các phần liên quan.

| # | Điểm cần kiểm tra | Kết quả | Dòng SQL | Tác động với SHD |
|---|---|---|---|---|
| 1 | OT trong giờ nghỉ trưa (CenterNonOT) | **Không tự hỗ trợ.** CenterNonOT chỉ nhận period có `WorkingHour = 1 AND TheoryOTIndex > 0` nằm giữa vùng NonOT. Period nghỉ trưa (`WorkingHour = 0`) luôn bị phân loại `Break` trước mọi nguồn khác | 4019–4037, 3251–3254 | Muốn có OT trưa thì phải khai báo giờ trưa thành **period OT** (`WorkingHour = 1`, `UseForCardCount = 0`, `OTIndex > 0`) thay vì period nghỉ. Cần quy ước cấu hình ca và test |
| 2 | Đọc `TA_LateInEarlyOut` (đơn đăng ký vào trễ/ra sớm) | **Không đọc.** Trễ/sớm chỉ dựa vào `TA_Rules_AllowTimeInOut` | toàn file | **Phải bổ sung**: đơn vào trễ/ra sớm đã duyệt dời mốc bắt đầu/kết thúc hoặc miễn trừ số phút |
| 3 | Nguồn nghỉ phép / công tác / log | Nghỉ: `TA_EmployeeLeaveDay` + `TA_LeaveDay` (`Suggest IS NULL`). Công tác: `HR_Mission` (`Suggest IS NULL`). Log: chỉ `TA_TimeLog`; **không đọc `TA_TimeLogSuggest`** | 1400–1408, 1883–1889, 2445 | Cờ `Suggest` đang là cơ chế "đơn chưa duyệt thì bỏ qua". Log từ giải trình phải ghi vào bảng log chính sau khi duyệt (khớp quyết định ở mục 4) |
| 4 | Lưu OT9/OT10 | **Có lỗi.** `#DailyResult` tính đủ OT1..OT10, nhưng khi save chỉ ghi cột `OT1..OT8`, còn `TotalOT` lại cộng cả OT9 + OT10 → tổng lệch với các cột chi tiết. Save dùng `UPDATE … INNER JOIN` → ngày chưa có dòng thì không được lưu | 5955–5968, 5976–5980 | SHD dùng bộ hệ số OT cấu hình được nên **bắt buộc lưu đủ 10 mức** (hoặc chuẩn hoá thành bảng con) và chuyển sang **upsert** |
| 5 | Nhánh TCT/TCS | Trong CORE **không có** TCT/TCS. Chỉ có `#SpecialShiftOTResult`: OT của ca đặc biệt (join `TA_EmployeeSpecialShift`) = phần log vượt `TheoryNonOT`, giới hạn bởi đăng ký | 4455–4480, 4636–4642 | Không phải tắt gì. Nhánh này gắn với ca gãy/ca đặc biệt, có thể tắt cùng ca gãy |

### Phát hiện thêm (ảnh hưởng quyết định ở mục 7)

- **Công tác không sinh công vào ngày nghỉ.** Overlay Mission chỉ áp lên segment có `WorkingHour = 1 AND Required = 1 AND TheoryOTIndex = 0` (dòng 4662–4666), và theo comment thì "không tự sinh OT". Nếu "Ca off" thứ Bảy/Chủ nhật không có period bắt buộc thì **công tác ngày đó = 0 phút, không có OT/nghỉ bù**.
  - **PO quyết định (2026-12-03): cấu hình ca riêng.** Ngày công tác cuối tuần gán ca riêng (ví dụ "Ca công tác cuối tuần") qua ca đặc biệt theo ngày (`EmployeeSpecialShift`). Ca này có period `Required = 1, WorkingHour = 1, OTIndex = 0`. Engine giữ nguyên, không thêm quy tắc.
  - Hệ quả cần nhớ:
    - Phút công tác ngày đó được tính là **công thường** (MissionCardCount), **không** ra OT hay nghỉ bù. Nếu muốn trả theo hệ số ngày nghỉ thì phải xử lý ở tầng lương, hoặc đăng ký OT riêng.
    - HR phải gán ca cho từng ngày. Đề xuất cải tiến sau: khi duyệt đơn công tác rơi vào ngày "Ca off" thì hệ thống gợi ý hoặc tự gán ca này.
- Thứ tự phân loại segment trong code: Break → Leave → Working (log) → Absent. Mission được phủ lên **sau cùng**, ở Phase 7. Kết quả cuối vẫn là Leave > Mission > Working, khớp quyết định mục 5.
