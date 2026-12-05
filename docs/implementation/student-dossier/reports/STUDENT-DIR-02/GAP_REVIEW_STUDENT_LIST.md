# Rà soát khoảng trống — Danh sách học viên so với nghiệp vụ SHD Korea

**Ngày:** 12/11/2026
**Phạm vi:** màn hình Danh sách học viên (`/students`), Xem nhanh 360°, hồ sơ học viên, import/export, sau khi có tính năng Cấu hình checklist hồ sơ (migration 0038).
**Nguồn đối chiếu:** `QUẢN LÝ HỒ SƠ DU HOC HÀN.xlsx` (sheet Dashboard, DS học viên, Hồ sơ chi tiết, Checklist, Invoice & Thanh toán, Danh mục); `SHD-KR-HS-01`; `SHD-KR-HS-02`; `SHD_KOREA_BUSINESS_GAP_MATRIX.md`.
**Cách kiểm chứng:** đọc schema DB dev, DTO/API backend, component frontend; không dựa vào báo cáo cũ.

Ký hiệu: **Có** = đã đáp ứng · **Một phần** · **Thiếu** · **Lỗi** = có nhưng sai.

---

## 1. Đã đáp ứng (không cần làm lại)

| Yêu cầu SHD | Hiện trạng |
|---|---|
| Mã HV, họ tên, ngày sinh, SĐT, email, địa chỉ | Có — hồ sơ học viên + cột danh sách |
| Trường THPT, năm tốt nghiệp, GPA lớp 10/11/12 | Có — `Std_StudentProfiles` (GPA, GraduationYear, SchoolItemId) |
| Nghề nghiệp bố/mẹ, tổng thu nhập | Có — `Std_StudentFamilyMembers.Occupation`, `Std_StudentFamilyIncomePeriods` |
| NTV (người tư vấn) và Nhân viên xử lý | Có ở dữ liệu — `SalesOwnerEmployeeId`, `ProcessingStaffEmployeeId` |
| Checklist hồ sơ đầu vào/trường/lãnh sự, % HT, deadline | Có — cấu hình checklist + cột "Tiến độ hồ sơ" (0038) |
| Kỳ bay | Có — `ExpectedDepartureMonth` |

---

## 2. Ma trận khoảng trống

### A. Trạng thái & tiến độ (ảnh hưởng vận hành hằng ngày)

| ID | Yêu cầu SHD (nguồn) | Hiện trạng | Mức | Ưu tiên |
|---|---|---|---|---|
| G01 | **Trạng thái học viên**: Mới nhập học, Đang học tiếng, Đã có TOPIK I, Đã có TOPIK II, Bảo lưu, Rút hồ sơ (Excel › Danh mục cột A) | Chỉ có `Active/Inactive` (Party.Status). Không phân biệt học tiếng/TOPIK/bảo lưu/rút | Thiếu | **P0** |
| G02 | **Tiến độ xử lý hồ sơ — 13 mốc**: Thu hồ sơ → Kiểm tra → Dịch thuật → Công chứng → Nộp trường → Chờ Invoice → Đóng học phí → Nhận COA → Xin Visa → Có Visa → Book vé → Đào tạo trước bay → Đã xuất cảnh (Excel › Danh mục cột B; HS-02 7 giai đoạn) | Không có trường mốc tiến độ. "Giai đoạn hiện tại" của checklist chỉ suy ra từ **ngày** nhập học, không phản ánh mốc thực tế đã đạt | Thiếu | **P0** |
| G03 | **Dashboard Excel**: đếm học viên Đang học tiếng / Xin Visa / Có Visa / Đã xuất cảnh | KPI hiện có: tổng, nam/nữ, tuổi TB, top Sales — không có phễu theo trạng thái/mốc, không có số "Hồ sơ quá hạn" | Thiếu | P1 |
| G04 | Cột **Visa** (kết quả) và **Bay** (ngày bay thực tế) (Excel › DS học viên AF, AG) | Không có | Thiếu | P1 |
| G05 | **Deadline** theo học viên, lọc "sắp đến hạn" (Excel AE; HS-01 "mỗi hồ sơ phải có kế hoạch tiến độ") | Có hạn gần nhất trong tooltip/Xem nhanh; **không có** cột riêng, lọc "đến hạn trong 7 ngày", sắp xếp theo hạn | Một phần | P1 |
| G06 | Nguyên tắc **không chuyển sang hồ sơ trường khi chưa xác định nguồn tài chính bảo lãnh** (HS-01 Lưu ý) | Không có cổng chặn chuyển giai đoạn | Thiếu | P1 (sau G02) |

### B. Phân công & lọc

| ID | Yêu cầu SHD | Hiện trạng | Mức | Ưu tiên |
|---|---|---|---|---|
| G07 | Danh sách hiển thị **Nhân viên xử lý** cạnh NTV (Excel X, Y; HS-01 "mỗi hồ sơ phải có người phụ trách chính") | Danh sách chỉ có cột "Sales phụ trách"; không có cột/lọc **Nhân viên xử lý**, không có view "Chưa có người xử lý" | Thiếu | **P0** |
| G08 | Phân công **Nhân viên xử lý** hàng loạt | API `bulk-assign-sales` đã hỗ trợ `processingStaffEmployeeId`, nhưng modal chỉ cho chọn Sales | Một phần | **P0** |
| G09 | Lọc theo **Kỳ nhập học** (03/06/09/12 — Excel › Danh mục cột F), **Trường**, **giai đoạn hiện tại** | Không có các bộ lọc này | Thiếu | P1 |
| G10 | Bulk "Đổi trạng thái" | Modal cho chọn `DRAFT` nhưng backend chỉ nhận `Active/Inactive` → luôn lỗi khi chọn Bản nháp | **Lỗi** | **P0** |

### C. Dữ liệu học viên còn thiếu (Excel › DS học viên)

| ID | Trường | Hiện trạng | Mức | Ưu tiên |
|---|---|---|---|---|
| G11 | **Ngày nhập học** | Đã có cột DB (0038) nhưng chỉ sửa được trong tab Checklist; chưa có trên form hồ sơ, danh sách, import, export | Một phần | **P0** |
| G12 | **Số buổi nghỉ cấp 3** (P) — cảnh báo > 5 buổi cần giải trình (US-KR-01) | Không có | Thiếu | P1 |
| G13 | **SĐT bố, SĐT mẹ** (U, V) | `Std_StudentFamilyMembers` **không có cột điện thoại**; không lưu được | Thiếu | P1 |
| G14 | **Số hộ chiếu** + ngày hết hạn (G; checklist "còn hạn") | Lưu chung trong `Party_PartyIdentifications`; không hiển thị riêng, không cảnh báo hết hạn, export chỉ có một "số giấy tờ" | Một phần | P1 |
| G15 | **Kỳ nhập học** (F) tách khỏi **Kỳ bay** | Chỉ có `ExpectedDepartureMonth` | Thiếu | P1 |
| G16 | **Nguyện vọng** (trường/khu vực/ngành) và **Trường đã chốt** (C, Z; Excel › Danh mục "Trường đại học") | `StudyAbroadAspiration` là text tự do; danh mục `STUDENT_SCHOOL` **đang rỗng** và đang dùng cho trường THPT; chưa có danh mục trường Hàn Quốc | Thiếu | P1 |
| G17 | **Trường CĐ/ĐH (nếu có)** — tên trường, ngành | `Std_StudentAcademicResults` chỉ có bậc, năm, GPA — không có tên trường/ngành | Một phần | P2 |

### D. Hồ sơ chi tiết & chứng từ (Excel › Hồ sơ chi tiết; HS-01 Phụ lục 4A)

| ID | Yêu cầu | Hiện trạng | Mức | Ưu tiên |
|---|---|---|---|---|
| G18 | Mỗi hạng mục có **ngày scan, người scan, file scan đính kèm** | Checklist có ngày nhận/người nhận; cột `DocumentId` có trong DB nhưng **chưa có upload/gắn file** cho từng hạng mục; tài liệu học viên đang dồn một loại `StudentProfile` | Một phần | **P0** |
| G19 | **Kiểm tra chéo — không tự kiểm tra và tự duyệt cùng hồ sơ** (HS-01 "Kiểm tra") | Cùng một người có thể vừa nhận vừa đánh dấu "Đạt" | Thiếu | **P0** (cần PO-008/009) |
| G20 | **File dựng thu nhập – cam kết bảo lãnh** cho hồ sơ trường và visa, ngày dựng, người thực hiện | Không có | Thiếu | P2 |
| G21 | **Tên file chuẩn** Phụ lục 4A tự đổi tên khi tải/xuất ZIP theo học viên | Chỉ lưu mẫu tên trong cấu hình; chưa áp dụng | Thiếu | P2 |
| G22 | Cảnh báo **giấy tờ sắp hết hiệu lực** (≤ 3 tháng lãnh sự, tem tím 1 năm) trên danh sách | Có hết hạn trong tab Checklist; không có lọc/cảnh báo "sắp hết hạn" trên danh sách | Một phần | P1 |

### E. Import / Export

| ID | Yêu cầu | Hiện trạng | Mức | Ưu tiên |
|---|---|---|---|---|
| G23 | Export đủ các cột đang quản lý trên Excel (trạng thái, % HT, deadline, kỳ nhập học, nhân viên xử lý…) | Export chưa có cột tiến độ checklist, ngày nhập học, số hộ chiếu, kỳ nhập học | Một phần | P1 |
| G24 | Import dữ liệu lịch sử từ Excel SHD | Import có nhưng thiếu ngày nhập học, mã nhân viên xử lý, trạng thái | Một phần | P1 (PO-014) |

### F. Ngoài phạm vi danh sách nhưng SHD đang dùng

| ID | Yêu cầu | Hiện trạng | Ưu tiên |
|---|---|---|---|
| G25 | **Invoice & Thanh toán** trường (số invoice, hạn, KRW, tỷ giá, VNĐ, ngày chuyển tiền, trạng thái) | Chưa có (US-KR-09) | P2 (PO-012) |

---

## 3. Đề xuất thứ tự triển khai

**Đợt 1 — P0, vận hành được thay Excel cho Phòng Hồ sơ**
1. G10 Sửa lỗi bulk "Đổi trạng thái".
2. G07/G08 Cột, lọc, view và phân công hàng loạt **Nhân viên xử lý**.
3. G11 Ngày nhập học trên form, danh sách, import, export.
4. G01/G02 Tách **Trạng thái học viên** (6 giá trị) và **Mốc tiến độ hồ sơ** (13 mốc, cấu hình qua Master Data), có lịch sử chuyển mốc — đúng US-KR-14.
5. G18 Gắn file scan vào từng hạng mục checklist (dùng `Doc_Documents`).
6. G19 Kiểm tra chéo bốn mắt — **cần PO chốt PO-008/PO-009** trước khi làm.

**Đợt 2 — P1:** G03 phễu KPI, G04 Visa/Bay, G05 deadline, G09 lọc kỳ/trường/giai đoạn, G12–G16 dữ liệu học viên, G22 cảnh báo hết hiệu lực, G23/G24 import/export.

**Đợt 3 — P2:** G17, G20, G21, G25.

## 4. Quyết định PO cần có

| Mã | Nội dung | Chặn |
|---|---|---|
| PO-008/009 | Ai được kiểm tra chéo; có cho phép ngoại lệ tự duyệt không | G19 |
| PO-016 | **APPROVED 13/11/2026** — dùng nguyên danh sách Excel; người có `student.directory.manage` theo phạm vi được chuyển mốc; được lùi mốc nếu ghi lý do; không backfill học viên cũ | G01, G02 |
| PO-017 | **APPROVED 13/11/2026** — kỳ nhập học & trường Hàn Quốc là danh mục Dữ liệu nguồn do người có quyền quản trị danh mục cập nhật; seed kỳ 12/2026–12/2027; danh mục trường để trống chờ SHD nhập; kết quả visa: Chờ / Có visa / Trượt / Bổ sung | G04, G15, G16 |
| PO-018 | **APPROVED 13/11/2026** — Phòng Hồ sơ ghi nhận invoice; Kế toán xác nhận/hoàn tác thanh toán; 5 trạng thái theo Excel; VNĐ = gốc × tỷ giá làm tròn đồng; đã thanh toán thì khoá (xem mục 7) | G25 |
| PO-014 | Cách nhập dữ liệu lịch sử từ Excel | G24 |

---

## 5. Kết quả Đợt 1 (13/11/2026)

Migration: `20261113_0039_StudentTrainingStatusAndDossierMilestone.sql` (đã áp DB dev).

| ID | Trạng thái | Ghi chú |
|---|---|---|
| G10 | **Đã sửa** | Modal đổi trạng thái chỉ còn Hoạt động / Ngừng hoạt động; nhãn "Đang học/Đã nghỉ" đổi thành "Hoạt động/Ngừng hoạt động" để không nhầm với Trạng thái học viên |
| G07 | **Đã làm** | Cột "Cán bộ xử lý", lọc theo cán bộ / "Chưa có cán bộ xử lý", view dựng sẵn, sắp xếp |
| G08 | **Đã làm** | Modal phân công hàng loạt chọn vai trò Sales hoặc Cán bộ xử lý; thêm cờ `UpdateSalesOwner` để phân công cán bộ xử lý không xoá Sales (lỗi tiềm ẩn đã sửa) |
| G11 | **Đã làm** | Ngày nhập học trên form hồ sơ, cột danh sách, tab Checklist (lưu được cả khi chưa áp checklist), import, export, sắp xếp; đổi ngày => tính lại hạn checklist |
| G01 | **Đã làm** | Danh mục `STUDENT_TRAINING_STATUS` (6 giá trị Excel), trên form, Xem nhanh, cột, lọc, import, export; hồ sơ mới mặc định "Mới nhập học" |
| G02 | **Đã làm** | Danh mục `STUDENT_DOSSIER_MILESTONE` (13 mốc), chuyển mốc từng người & hàng loạt, lịch sử bất biến `Std_StudentDossierMilestoneHistory`, lùi mốc bắt buộc ghi lý do, cột/lọc/sắp xếp |
| G18 | **Đã làm** | Tải/thay/tải xuống bản scan cho từng hạng mục checklist; tự chuyển "Đã nộp – chờ kiểm tra" và ghi ngày/người nhận |
| G19 | **Chưa làm** | Chờ PO-008/PO-009 |
| G23/G24 | **Một phần** | Export thêm ngày nhập học, trạng thái, mốc, mã cán bộ xử lý, % hoàn tất, deadline, hồ sơ quá hạn, số hộ chiếu; import thêm ngày nhập học, mã cán bộ xử lý, trạng thái học viên |

**PO-016 — ĐÃ DUYỆT (13/11/2026):** dùng nguyên danh sách Excel; người có `student.directory.manage` theo phạm vi được chuyển mốc; cho phép lùi mốc có lý do; không backfill trạng thái/mốc cho học viên cũ.

**Kiểm chứng:** backend 506/506 test; frontend 86/86 test, build sạch; chạy thử API + giao diện trên Chrome với dữ liệu dev; dữ liệu thử đã dọn.

---

## 6. Kết quả Đợt 2 (13/11/2026)

Migration: `20261113_0040_StudentDossierBatch2.sql` (đã áp DB dev).

| ID | Trạng thái | Ghi chú |
|---|---|---|
| G03 | **Đã làm** | Bảng "Tiến độ hồ sơ toàn phạm vi" trên Danh sách học viên: số học viên theo 13 mốc, chỉ số Quá hạn / Đến hạn 7 ngày / Giấy tờ sắp hết hạn / Chưa áp checklist / Chưa có cán bộ xử lý / Có visa / Đã xuất cảnh; bấm vào để lọc. Tự làm mới sau khi lưu hồ sơ, chuyển mốc, áp checklist |
| G04 | **Đã làm** | Kết quả visa (Chờ / Có visa / Trượt / Bổ sung), ngày có kết quả, ngày bay; trên form, cột "Trường · Kỳ · Visa", lọc, sắp xếp theo ngày bay, export |
| G05 | **Đã làm** | Hạn gần nhất trên cột Tiến độ hồ sơ, lọc "Đến hạn trong 7 ngày", sắp xếp theo hạn, view dựng sẵn |
| G09 | **Đã làm** | Lọc theo Kỳ nhập học, Trường đã chốt, Kết quả visa (gồm "Chưa có") |
| G12 | **Đã làm** | Số buổi nghỉ cấp 3 (0–500); cảnh báo > 5 buổi cần giải trình trên form và Xem nhanh |
| G13 | **Đã làm** | SĐT bố/mẹ/người thân lưu trong `Std_StudentFamilyMembers.PhoneNumber` |
| G14 | **Đã làm** | Số hộ chiếu + ngày hết hạn tách riêng (loại `Passport` trong `Party_PartyIdentifications`), hiển thị trên danh sách, cảnh báo hết hạn, import/export |
| G15 | **Đã làm** | Danh mục `STUDENT_INTAKE_TERM` (seed 12/2026 → 12/2027), tách khỏi kỳ bay dự kiến |
| G16 | **Đã làm (một phần dữ liệu)** | Danh mục `STUDENT_TARGET_SCHOOL` cho trường Hàn Quốc đã chốt — **đang để trống**, chờ SHD nhập; nguyện vọng vẫn là text tự do |
| G22 | **Đã làm** | Lọc/view "Giấy tờ sắp hết hạn" (theo hạn hiệu lực hạng mục checklist), số lượng trên bảng tiến độ |
| G23/G24 | **Đã làm** | Export & import thêm kỳ nhập học, trường đã chốt, số buổi nghỉ, số/hạn hộ chiếu, visa, ngày bay |

**Còn lại:** G06 (cổng tài chính bảo lãnh), G17, G19 (chờ PO-008/009), G20, G21, G25 (Đợt 3).

**PO-017 — ĐÃ DUYỆT (13/11/2026):** kỳ nhập học và trường Hàn Quốc là danh mục Master Data do người có quyền quản trị danh mục cập nhật; seed sẵn kỳ 12/2026–12/2027; danh mục trường để trống; kết quả visa gồm 4 giá trị Chờ / Có visa / Trượt / Bổ sung.

**Kiểm chứng:** backend 508/508 test; frontend 86/86 test, build sạch; chạy thử API + giao diện trên Chrome (lưu kỳ, visa, ngày bay, hộ chiếu → danh sách và bảng tiến độ cập nhật đúng); dữ liệu thử đã dọn.

---

## 7. Kết quả Đợt 3 (13/11/2026)

Migration: `20261113_0041_StudentDossierBatch3.sql` (đã áp DB dev).

| ID | Trạng thái | Ghi chú |
|---|---|---|
| G17 | **Đã làm** | Tên trường và ngành trong bảng kết quả học tập CĐ/ĐH (form hồ sơ, lưu/đọc qua SP) |
| G20 | **Đã làm** | Tab "Tài chính & Invoice" trong Xem nhanh: hồ sơ tài chính bảo lãnh cho **hồ sơ trường** và **hồ sơ visa** — người bảo lãnh (thành viên gia đình hoặc người khác), nguồn thu nhập/nghề nghiệp, ngày dựng, người thực hiện, file dựng đính kèm (`Std_StudentSponsorshipFiles`) |
| G06 | **Đã gỡ 05/12/2026** (chủ sản phẩm bỏ ràng buộc chuyển mốc) | Trước đây: chặn chuyển **tiến** sang mốc "Nộp trường" trở đi (đơn lẻ và hàng loạt) khi hồ sơ trường chưa có người bảo lãnh + nguồn thu nhập (`SPONSOR_NOT_IDENTIFIED`); lùi mốc không bị chặn |
| G21 | **Đã làm** | Tải bản scan từng hạng mục với tên file chuẩn Phụ lục 4A (`02. Passport_TRAN THI MY DINH.pdf`); nút "Tải bộ hồ sơ (ZIP)" theo học viên, thư mục theo giai đoạn, lọc theo giai đoạn / chỉ file Đạt, chống trùng tên & ZIP traversal; quyền `student.directory.export`. Hạng mục chưa có mẫu tên: `{STT}. {Tên hạng mục}_{HỌ TÊN}` |
| G25 | **Đã làm** | Trang **Invoice & thanh toán** (`/student-invoices`) thay sheet Excel: KPI chưa thanh toán / quá hạn / đến hạn 7 ngày / đã thanh toán (kèm tổng VNĐ), lọc trạng thái–hạn–kỳ–trường, tìm theo mã/tên/số invoice; ghi nhận invoice theo học viên, đính kèm file invoice & chứng từ chuyển tiền; chống trùng số invoice (cùng học viên hoặc cùng trường) |

**Còn lại:** G19 kiểm tra chéo bốn mắt (chờ PO-008/009). Chưa đưa các trường mới của Đợt 3 vào import/export Excel danh sách học viên.

**PO-018 — ĐÃ DUYỆT (13/11/2026):**
- Phòng Hồ sơ ghi nhận/sửa invoice (`student.invoice.manage`); chỉ Kế toán (`student.invoice.confirm_payment`) được đánh dấu "Đã thanh toán", "Trường đã xác nhận" hoặc hoàn tác; đính kèm chứng từ chuyển tiền cũng cần quyền này.
- Trạng thái theo Excel: Chưa nhận invoice / Đã nhận invoice / Chờ thanh toán / Đã thanh toán / Trường đã xác nhận. Từ "Đã nhận" phải có số invoice, số tiền, hạn thanh toán; "Đã thanh toán" bắt buộc ngày chuyển tiền và tỷ giá.
- Giữ nguyên số tiền gốc theo invoice; VNĐ = số tiền × tỷ giá, làm tròn đến đồng; lưu ngày và nguồn tỷ giá.
- Invoice đã thanh toán bị khoá sửa/xoá.

**Kiểm chứng:** backend 516/516 test (thêm 8 test: tên file chuẩn, quy tắc invoice, phân quyền xác nhận thanh toán, cổng tài chính bảo lãnh, trường/ngành); frontend 86/86 test, build sạch. Chạy thử trên Chrome: cổng chặn "Nộp trường" báo lỗi đúng rồi cho qua sau khi khai báo bảo lãnh; ghi nhận invoice (4.500.000 KRW × 18,5 = 83.250.000 VNĐ), chống trùng số, lọc "đến hạn 7 ngày", chuyển "Đã thanh toán" → KPI cập nhật và invoice bị khoá; tab Tài chính & Invoice hiển thị đúng. **Chưa thử ZIP với file thật** vì dữ liệu dev chưa có học viên nào được áp checklist có bản scan (API trả đúng thông báo "chưa có bản scan"). Dữ liệu thử đã dọn.
