# HRM E5 — Nghỉ việc (Offboarding): thiết kế

> Trạng thái: **đã chốt** · 26/11/2026 (quyết định PO ở mục 9)
> Phạm vi do PO chốt: (1) nhân viên tự tạo đơn trên web → duyệt; HR tạo trực tiếp không qua duyệt, tạo nhanh trên lưới, nhập từ file;
> (2) chuỗi duyệt cấu hình được; (3) lưu kết quả về hồ sơ nhân sự; (4) exit interview dùng form động, chuẩn hóa và mở rộng được.
> **Ngoài phạm vi (đợt sau):** bàn giao học viên, lead CRM, công việc; cấp phát / thu hồi tài sản.

---

## 1. Hiện trạng (đã rà code)

| Thành phần | Có gì | Thiếu gì cho E5 |
|---|---|---|
| Nghỉ việc (`EmployeeWriteService.TerminateEmploymentAsync`) | Chấm dứt quan hệ lao động, phân công, HĐ, gói lương; ngày tương lai chỉ đổi trạng thái khi đến ngày (job nền); tự hủy quyết định sau ngày nghỉ | Lý do là chữ tự do; không lưu lý do theo danh mục, không lưu "được tái tuyển dụng"; không có đơn, không có duyệt; khóa tài khoản chỉ có "ngay lập tức"; không có "Hủy nghỉ việc" |
| Danh mục lý do nghỉ việc | Nhóm (Tự nguyện / Không tự nguyện / Khách quan), lý do có cờ: Đáng tiếc, Mặc định tái tuyển, Tính turnover, **Bắt buộc phỏng vấn nghỉ việc**, Căn cứ pháp lý | Chưa được dùng ở đâu |
| Workflow Engine (`Wf_Definitions`, `Wf_Instances`) | Máy trạng thái; quyền duyệt kiểm theo **permission + pháp nhân**; chặn tự duyệt (ở HR action) | **Không** có người duyệt theo quản lý trực tiếp / trưởng đơn vị / chức vụ; không có màn cấu hình; không có hộp "chờ tôi duyệt" chung |
| Form động (System Forms) | Thiết kế form (TEXT, TEXTAREA, NUMBER, DATE, BOOLEAN, SELECT, MULTISELECT, RADIO theo danh mục), có phiên bản / xuất bản / quay lại; giá trị lưu theo (loại đối tượng, Id bản ghi, mã trường) | Giá trị **không ghi phiên bản form** đã dùng → sửa form làm câu trả lời cũ khó hiểu; chưa có cách tổng hợp chỉ tiêu qua nhiều phiên bản / nhiều mẫu |
| Liên kết nhân viên ↔ tài khoản | `Hrm_Employees.UserId` | Chưa có API "hồ sơ của tôi" |
| Thông báo | Chuông thông báo đang là giao diện mẫu, chưa có dịch vụ | → E5 dùng hộp "Chờ tôi duyệt" + "Việc cần làm hôm nay"; email / thông báo đẩy để sau |
| Lưu file | `IDocumentStorageService` (đang dùng cho file HĐ) | Dùng lại cho đơn xin nghỉ / quyết định |

---

## 2. Khái niệm chính: **Hồ sơ nghỉ việc** (Offboarding case)

Một nhân sự nghỉ việc = **một hồ sơ nghỉ việc** đi xuyên suốt: đơn → duyệt → ghi nhận nghỉ việc → exit interview → đóng hồ sơ.
Mọi kênh (nhân viên tự tạo, HR tạo, tạo nhanh trên lưới, nhập file) đều tạo ra cùng một loại hồ sơ, chỉ khác điểm bắt đầu.

```
 Nhân viên tự tạo ─► Nháp ─► Đã gửi ─► Đang duyệt (bước 1..n) ─┬─► Đã duyệt ─┐
                                 ▲            │                 └─► Từ chối   │
                                 └─ Rút đơn ◄─┘ (trước khi duyệt xong)         │
 HR tạo trực tiếp / lưới / file ───────────────────────────────────► Đã duyệt ┤
                                                                               ▼
                          Đã ghi nhận nghỉ việc (chờ đến ngày) ── Hủy nghỉ việc (HR, trước ngày nghỉ)
                                                                               │ qua ngày làm việc cuối (job nền)
                                                                               ▼
                                     Đã nghỉ ── Exit interview (nếu cần) ── Đóng hồ sơ
```

### 2.1 Dữ liệu `Hrm_OffboardingCases`

| Trường | Ý nghĩa |
|---|---|
| Số hồ sơ | Tự sinh theo mẫu của pháp nhân (`{LE}/{YYYY}/NV-{SEQ:0000}`), như số HĐ |
| Nhân sự, Quan hệ lao động, Pháp nhân | Người nghỉ |
| Kênh tạo | `SelfService` · `HrDirect` · `QuickGrid` · `Import` |
| Ngày nộp đơn | Mặc định hôm nay |
| Ngày làm việc cuối đề xuất / được duyệt | Bước HR được sửa ngày được duyệt (thỏa thuận) |
| Lý do (danh mục) + ghi chú | Nhân viên chỉ thấy lý do thuộc nhóm **Tự nguyện**; HR thấy mọi nhóm |
| Được tái tuyển dụng | Mặc định theo lý do; chỉ HR sửa được |
| Bắt buộc exit interview | Mặc định theo lý do; HR bật / tắt được (tắt phải ghi lý do) |
| Thời hạn báo trước | Số ngày tính từ ngày nộp → ngày cuối; **chỉ cảnh báo** khi thiếu (số ngày chuẩn theo loại HĐ — ⚖️ Pháp chế xác nhận, cấu hình ở loại HĐ) |
| File đơn / quyết định | Qua `IDocumentStorageService` |
| Trạng thái, bước duyệt hiện tại | Như sơ đồ trên |
| Liên kết | Sự kiện nghỉ việc đã ghi, exit interview |
| Ảnh chụp để hoàn tác | Những gì việc ghi nhận nghỉ việc đã đóng (phân công, HĐ, gói lương) — dùng cho "Hủy nghỉ việc" |

Quan hệ lao động lưu thêm: `TerminationReasonId`, `RehireEligible`, `OffboardingCaseId` (đến nay mới có lý do dạng chữ).

---

## 3. Ba kênh tạo

### 3.1 Nhân viên tự tạo (trang "Của tôi → Đơn nghỉ việc")
- Ai cũng dùng được nếu tài khoản **đã gắn với hồ sơ nhân sự** (`Hrm_Employees.UserId`) và có quyền `hrm.self.offboarding.create` (cấp cho nhóm "Toàn bộ nhân viên").
- Màn hình: thông tin của tôi (chỉ đọc: đơn vị, HĐ đang hiệu lực, hạn HĐ), ngày nghỉ mong muốn, lý do (nhóm Tự nguyện), ghi chú, file đơn có chữ ký (tùy cấu hình bắt buộc).
- Thấy trước: **thời hạn báo trước** và **ai sẽ duyệt** (tên từng bước) trước khi gửi.
- Theo dõi trạng thái từng bước; **rút đơn** được khi chưa duyệt xong. Đã duyệt muốn rút → nhắn HR (HR "Hủy nghỉ việc").
- Mỗi quan hệ lao động chỉ có **một** hồ sơ đang mở.
- Nhân viên **không** thấy: ý kiến nội bộ của người duyệt bước HR, câu trả lời exit interview sau khi HR khóa.

### 3.2 HR tạo trực tiếp (không qua duyệt)
- Từ hồ sơ nhân sự (nút "Nghỉ việc" thay hộp hiện tại) hoặc menu ⋯ trên danh sách.
- Quyền `hrm.offboarding.manage` tại pháp nhân. Hồ sơ tạo ra ở trạng thái **Đã duyệt** và ghi nhận nghỉ việc ngay (ghi ai tạo, kênh `HrDirect`).
- HR chọn được mọi nhóm lý do (Không tự nguyện: hết hạn HĐ, không đạt thử việc, thỏa thuận chấm dứt…). Sa thải vẫn chỉ đi từ kỷ luật (E6).

### 3.3 Tạo nhanh trên lưới (màn "Nghỉ việc")
- Màn danh sách hồ sơ nghỉ việc `/hrm/offboarding` có dòng nhập nhanh: Mã NV (gõ tìm) · Ngày nộp · Ngày làm việc cuối · Lý do · Tái tuyển · Ghi chú → Enter để lưu từng dòng; dòng lỗi tô đỏ, không mất dữ liệu đã gõ.
- Cùng quyền và cùng quy tắc như 3.2.

### 3.4 Nhập từ file Excel
- Tải file mẫu (có sheet danh mục lý do) → tải lên → **xem trước** từng dòng hợp lệ / lỗi (không tìm thấy mã NV, đã có hồ sơ mở, ngày nghỉ trước ngày vào làm, lý do không tồn tại…) → xác nhận lưu các dòng hợp lệ.
- Quyền `hrm.offboarding.import`. Ghi lịch sử lần nhập (ai, lúc nào, bao nhiêu dòng).

Mọi kênh dùng **chung một hàm kiểm tra** → kết quả giống nhau dù tạo bằng đâu.

---

## 4. Cấu hình duyệt — chuỗi bước

### 4.1 Mô hình (dùng chung cho các quy trình HRM sau này: nghỉ phép, tăng ca…)

`Hrm_ApprovalChains` (Mã quy trình `OFFBOARDING`, phạm vi: chung tập đoàn hoặc riêng pháp nhân, đang dùng) → `Hrm_ApprovalChainSteps`:

| Cột | Giá trị |
|---|---|
| Thứ tự, tên bước | VD "Quản lý trực tiếp", "Trưởng đơn vị", "HR" |
| Loại người duyệt | `DirectManager` — quản lý trực tiếp của người nộp · `UnitHead` — người giữ chức vụ trưởng của đơn vị (hoặc đơn vị cha gần nhất có trưởng) · `PositionType` — người giữ chức vụ chuẩn X trong đơn vị / đơn vị cha · `SpecificUser` — người cụ thể · `Permission` — bất kỳ ai có quyền `hrm.offboarding.approve` tại pháp nhân (nhóm HR) |
| Khi không tìm được người duyệt | `Skip` (bỏ qua bước) hoặc `Escalate` (chuyển lên nhóm có quyền `hrm.offboarding.approve`) |
| Bỏ qua nếu trùng | Người duyệt là chính người nộp, hoặc đã duyệt ở bước trước → tự bỏ qua |
| Được sửa ngày nghỉ | Chỉ bước được bật (thường bước HR) |
| Hạn xử lý (ngày) | Dùng để hiện "quá hạn" trong hộp chờ duyệt |

Màn thiết lập: **Thiết lập → Quy trình duyệt** — kéo thả thứ tự bước, xem trước "với nhân viên X thì ai duyệt".

### 4.2 Khi gửi đơn
- Hệ thống **giải người duyệt từng bước ngay lúc gửi** và lưu lại (`Hrm_ApprovalTasks`: hồ sơ, bước, người duyệt, trạng thái, ý kiến, thời điểm). Đổi quản lý sau đó không làm lạc đơn; HR có nút "Đổi người duyệt" cho bước đang chờ.
- Lịch sử duyệt lưu ngay trên `Hrm_ApprovalTasks` (ai, bước, ý kiến, thời điểm) + nhật ký kiểm toán. **Chưa** ghi `WorkflowInstance` (cột `WorkflowInstanceId` để trống) — Workflow Engine hiện chỉ biết permission, ghi song song không thêm giá trị; nối vào khi Engine hỗ trợ người duyệt theo quan hệ.
- Duyệt: từng bước tuần tự; **từ chối ở bất kỳ bước nào** → kết thúc, bắt buộc ghi lý do; người nộp thấy lý do.

### 4.3 Hộp "Chờ tôi duyệt"
- Gộp màn "Quyết định chờ duyệt" hiện có thành **"Chờ tôi duyệt"** có 2 nhóm: Quyết định nhân sự · Đơn nghỉ việc (sau này thêm loại khác).
- "Việc cần làm hôm nay" thêm dòng "N đơn nghỉ việc chờ bạn duyệt" và "N người sắp nghỉ".

---

## 5. Lưu hồ sơ về HR (khi đơn được duyệt hoặc HR tạo trực tiếp)

1. Gọi luồng nghỉ việc hiện có, **bổ sung**: lý do theo danh mục, được tái tuyển, liên kết hồ sơ nghỉ việc.
2. Ghi lại **ảnh chụp những gì đã đóng** để "Hủy nghỉ việc" trả lại đúng.
3. Hồ sơ nhân sự hiện nhãn **"Sắp nghỉ dd/MM"**; danh sách có chip "Sắp nghỉ"; dòng thời gian có mục "Nghỉ việc" kèm số hồ sơ, lý do, người duyệt.
4. **Khóa tài khoản: HR chọn mỗi lần** (không có mặc định) — "Khóa ngay" hoặc "Khóa cuối ngày làm việc cuối" (job nền). Đơn do nhân viên tự tạo: bước duyệt HR chọn. Nếu chọn "Khóa ngay" mà hồ sơ cần exit interview → cảnh báo "nhân viên sẽ không tự điền được phiếu".
5. Ngừng nhận lead (`IsSalesman = false`) khi qua ngày nghỉ (như hiện nay).
6. **Hủy nghỉ việc** (HR, chỉ trước ngày làm việc cuối): trả lại phân công / HĐ / gói lương theo ảnh chụp, hồ sơ chuyển "Đã hủy", dòng thời gian ghi lý do.

---

## 6. Exit interview — form động, chuẩn hóa, mở rộng được

### 6.1 Mẫu phỏng vấn
- `Hrm_ExitInterviewTemplates`: mã, tên, **form động** dùng (`FormCode` của System Forms, loại đối tượng `HRM_EXIT_INTERVIEW_{mã mẫu}`), điều kiện áp dụng (pháp nhân, nhóm lý do, chức vụ chuẩn từ cấp…), độ ưu tiên, đang dùng.
- HR thiết kế câu hỏi bằng trình thiết kế form sẵn có (văn bản, đoạn văn, số, ngày, có/không, chọn một, chọn nhiều — lựa chọn lấy từ danh mục) và **xuất bản phiên bản**.
- Có sẵn **mẫu chuẩn** (seed): lý do chính rời đi, mức hài lòng (công việc, quản lý trực tiếp, thu nhập, môi trường, cơ hội phát triển — thang 1–5), có quay lại làm không, có giới thiệu người quen không, góp ý.

### 6.2 Chuẩn hóa để tổng hợp được
- **Chỉ tiêu chuẩn** (`Hrm_ExitInterviewMetrics`): `REASON_PRIMARY`, `SAT_JOB`, `SAT_MANAGER`, `SAT_PAY`, `SAT_ENV`, `SAT_GROWTH`, `WOULD_RETURN`, `WOULD_RECOMMEND`… (thêm được).
- Mỗi câu hỏi của mẫu **gắn với một chỉ tiêu** (bảng ánh xạ mẫu ↔ mã trường ↔ chỉ tiêu). Báo cáo đọc theo chỉ tiêu → gộp được nhiều mẫu, nhiều phiên bản, đổi chữ câu hỏi không vỡ báo cáo.
- Khi hoàn tất, lưu **ảnh chụp câu hỏi + phiên bản form** đã dùng vào exit interview → câu trả lời cũ luôn đọc đúng dù sau này sửa form.
- Mở rộng nghiệp vụ: thêm mẫu cho nhóm đối tượng mới (giáo viên bản ngữ, nhân sự cấp quản lý…) bằng điều kiện áp dụng; thêm chỉ tiêu mới không cần sửa code; sau này dùng lại cơ chế này cho khảo sát onboarding / khảo sát định kỳ.

### 6.3 Quy trình
| Trạng thái | Việc |
|---|---|
| Cần phỏng vấn | Tạo tự động khi hồ sơ nghỉ việc được duyệt và lý do / HR bật "bắt buộc"; chọn mẫu theo điều kiện |
| Đã gửi phiếu | **Chỉ nhân viên tự điền trên web** (PO chốt). Phiếu hiện ở "Của tôi → Phiếu phỏng vấn nghỉ việc"; gửi email mời điền; hạn điền mặc định = ngày làm việc cuối |
| Đã trả lời | Nhân viên gửi phiếu (sửa được tới khi HR khóa hoặc qua hạn) |
| Hoàn tất | HR xác nhận, thêm **nhận xét nội bộ** (nhân viên không thấy), khóa câu trả lời |
| Từ chối / Miễn | Nhân viên từ chối, hoặc HR miễn (bắt buộc lý do) |

- Bảo mật: câu trả lời chỉ người có quyền `hrm.exit_interview.view` xem; **quản lý trực tiếp không xem được** câu trả lời của nhân viên.
- HR **không** ghi câu trả lời thay; HR chỉ xem, thêm nhận xét nội bộ, nhắc lại (gửi lại email), gia hạn hạn điền, hoặc miễn.
- Hồ sơ nghỉ việc **đóng** khi: đã qua ngày làm việc cuối + exit interview Hoàn tất / Từ chối / Miễn (hoặc không cần).

### 6.4 Báo cáo (màn "Phân tích nghỉ việc")
- Lọc theo kỳ, pháp nhân, đơn vị, nhóm lý do: số người nghỉ, tỷ lệ nghỉ đáng tiếc, top lý do chính, điểm trung bình từng chỉ tiêu hài lòng, tỷ lệ sẵn sàng quay lại.

---

## 7. Quyền

| Quyền | Dành cho |
|---|---|
| `hrm.self.offboarding.create` | Mọi nhân viên có tài khoản (nhóm "Toàn bộ nhân viên") |
| `hrm.offboarding.view` | HR xem danh sách / hồ sơ nghỉ việc tại pháp nhân |
| `hrm.offboarding.manage` | HR tạo trực tiếp, tạo nhanh, sửa ngày, hủy nghỉ việc, đổi người duyệt |
| `hrm.offboarding.import` | HR nhập từ file |
| `hrm.offboarding.approve` | Người duyệt loại "theo quyền" / nhận chuyển lên |
| `hrm.offboarding.config` | Thiết lập chuỗi duyệt, mẫu exit interview, chỉ tiêu |
| `hrm.exit_interview.conduct` / `.view` | Người phỏng vấn / người xem kết quả |

Người duyệt loại Quản lý trực tiếp / Trưởng đơn vị / Chức vụ **không cần** quyền riêng — được phép vì là người duyệt được giao trên đơn đó.

---

## 8. Chia đợt làm

| Đợt | Nội dung | Kết quả dùng được |
|---|---|---|
| **E5.1** | Dữ liệu hồ sơ nghỉ việc + chuỗi duyệt + màn thiết lập quy trình duyệt; nhân viên tự tạo đơn / rút đơn / theo dõi; hộp "Chờ tôi duyệt"; HR tạo trực tiếp từ hồ sơ; lưu về HR (lý do danh mục, tái tuyển, khóa tài khoản cuối ngày, nhãn "Sắp nghỉ") | Luồng đơn → duyệt → nghỉ việc chạy trọn |
| **E5.2** | Màn danh sách hồ sơ nghỉ việc + tạo nhanh trên lưới + nhập Excel; Hủy nghỉ việc (hoàn tác theo ảnh chụp) | HR xử lý hàng loạt |
| **E5.3** | Exit interview: chỉ tiêu, mẫu (form động + ánh xạ), mẫu chuẩn seed, lên lịch / tự điền / hoàn tất, ảnh chụp câu hỏi; báo cáo phân tích nghỉ việc; đóng hồ sơ | Quy trình exit interview + báo cáo |

Mỗi đợt: migration riêng, test tự động, kiểm thử trên trình duyệt, cập nhật file test case.

---

## 9. Email thông báo (PO chốt: cần ngay đợt này)

Hệ thống chưa có dịch vụ gửi mail → làm phần nền dùng chung:
- Hàng đợi `Sys_EmailMessages` (người nhận, tiêu đề, nội dung HTML, loại, đối tượng liên quan, trạng thái Chờ gửi / Đã gửi / Lỗi, số lần thử, lỗi gần nhất). Ghi vào hàng đợi **cùng giao dịch** với nghiệp vụ → không mất mail khi lỗi giữa chừng.
- Job nền gửi theo lô, thử lại khi lỗi. Cấu hình `Email:Smtp` (máy chủ, cổng, SSL, tài khoản, người gửi). **Chưa cấu hình SMTP** → mail ghi ra thư mục `Email:PickupDirectory` (dùng khi phát triển / kiểm thử), không mất.
- Màn quản trị nhỏ: danh sách mail đã gửi / lỗi, gửi lại.
- Mẫu nội dung tiếng Việt cho E5:

| Sự kiện | Gửi cho |
|---|---|
| Đơn chờ bạn duyệt (mỗi bước) | Người duyệt bước đó (nhóm theo quyền: mọi người có quyền) |
| Đơn được duyệt / bị từ chối (kèm lý do) / bị rút | Người nộp; HR phụ trách khi duyệt xong |
| HR ghi nhận nghỉ việc / hủy nghỉ việc | Nhân viên, quản lý trực tiếp |
| Mời điền phiếu exit interview; nhắc khi còn 2 ngày | Nhân viên |
| Nhân viên đã gửi phiếu | Người có quyền xem kết quả exit interview |

Email lấy từ tài khoản đăng nhập (ưu tiên) hoặc email liên hệ trên hồ sơ. Không có email → bỏ qua, ghi lý do trong hàng đợi.

## 10. Quyết định PO (26/11/2026)

| # | Nội dung | Chốt |
|---|---|---|
| 1 | Chuỗi duyệt | Trong HRM, dùng chung theo mã quy trình (lịch sử duyệt nằm ở `Hrm_ApprovalTasks`; chưa ghi Workflow Engine — xem 4.2) |
| 2 | Bước HR sửa ngày làm việc cuối được duyệt | Đồng ý |
| 3 | Khóa tài khoản | HR chọn mỗi lần (khóa ngay / cuối ngày làm việc cuối), không có mặc định |
| 4 | Exit interview | Chỉ nhân viên tự điền trên web; HR xem, nhận xét, nhắc, miễn |
| 5 | Thông báo | Cần email ngay đợt này (mục 9) |
| 6 | Nhóm "Toàn bộ nhân viên" | Tạo `ALL_STAFF`, tự thêm mọi tài khoản đã gắn hồ sơ nhân sự, cấp quyền tự tạo đơn / tự điền phiếu |

Thứ tự làm: E5.1 (kèm phần nền email) → E5.2 → E5.3.

## 11. Trạng thái triển khai E5.1 (26/11/2026)

**Đã làm**
- Bảng: `Hrm_OffboardingCases`, `Hrm_ApprovalChains`, `Hrm_ApprovalChainSteps`, `Hrm_ApprovalTasks`, `Sys_EmailMessages`; cột mới trên `Hrm_Employments` (`TerminationReasonId`, `RehireEligible`, `OffboardingCaseId`). Migration `20261126_0063_HrmOffboardingE5.sql` (quyền, nhóm `ALL_STAFF`, chuỗi duyệt mặc định Quản lý trực tiếp → Phòng Nhân sự).
- API: `me/offboarding` (xem / lưu nháp / gửi / rút / đính kèm đơn), `offboarding/inbox`, `offboarding/{id}` + `approve` / `reject` / `letter`, `POST offboarding` (HR tạo trực tiếp), `offboarding/reasons?employeeId=` (lý do theo pháp nhân của nhân viên), `approval-chains/{processCode}` (xem / lưu / dùng lại chuỗi chung / xem trước người duyệt).
- Lưu về HR: lý do danh mục, được tái tuyển, liên kết hồ sơ, ảnh chụp `UndoJson` cho "Hủy nghỉ việc"; khóa tài khoản Khóa ngay / Cuối ngày làm việc cuối (job nền hằng giờ), job chuyển hồ sơ sang "Đã nghỉ" / "Đã đóng", đồng bộ thành viên `ALL_STAFF`.
- Email: hàng đợi + job gửi (SMTP; chưa cấu hình → ghi file vào `Email:PickupDirectory`), thử lại tối đa 5 lần; mail chờ duyệt / được duyệt / bị từ chối / bị rút / đã ghi nhận nghỉ việc.
- Màn hình: Của tôi → Đơn nghỉ việc của tôi, Chờ tôi duyệt (kèm liên kết sang Quyết định chờ duyệt); Thiết lập → Quy trình duyệt nghỉ việc; hộp thoại "Nghỉ việc" trên danh sách / hồ sơ nhân sự thành HR tạo trực tiếp.

**Dời sang E5.2**: nhãn / chip "Sắp nghỉ"; nút "Đổi người duyệt" (đã có ở tầng domain); dòng "Việc cần làm hôm nay"; màn quản trị hàng đợi email; gộp hẳn hai hộp chờ duyệt thành một.

## 12. Trạng thái triển khai E5.2 (26/11/2026)

**Đã làm**
- HRM → **Hồ sơ nghỉ việc** (`/hrm/offboarding`, quyền `hrm.offboarding.view`): lưới mỗi cột một trường + chọn cột; lọc pháp nhân / trạng thái / kênh tạo / khoảng ngày làm việc cuối / tìm kiếm; bấm dòng mở hồ sơ.
- **Tạo nhanh trên lưới** (quyền `hrm.offboarding.manage`): Mã NV · Ngày nộp · Ngày làm việc cuối · Lý do · Tái tuyển · Khóa tài khoản · Ghi chú → Enter lưu; lỗi hiện đỏ, giữ dữ liệu đã gõ. Kênh `QuickGrid`.
- **Nhập Excel** (quyền `hrm.offboarding.import` — độc lập, không cần `.manage`, Rule 40): tải mẫu (sheet nhập, sheet "Lý do nghỉ việc", sheet hướng dẫn) → xem trước từng dòng (mã NV, quyền theo pháp nhân, đã có ngày nghỉ, hồ sơ mở, trùng trong file, mã lý do theo pháp nhân, ngày dd/MM/yyyy / ô ngày Excel, Có/Không, khóa tài khoản, lý do miễn phỏng vấn) → lưu các dòng hợp lệ, mỗi dòng qua cùng luồng HR tạo trực tiếp (kênh `Import`); kết quả từng dòng.
- **Hủy nghỉ việc** (đã ghi nhận, chưa qua ngày làm việc cuối): trả lại quan hệ lao động, phân công, HĐ, gói lương theo ảnh chụp; mở lại tài khoản nếu đã khóa ngay; ghi sự kiện `EMPLOYMENT_TERMINATION_CANCELLED`; email nhân viên + quản lý. Quyết định tự hủy khi ghi nhận **không** khôi phục (hộp xác nhận báo số lượng).
- **Đổi người duyệt** cho bước đang chờ / chưa tới (HR), gửi email người mới.
- **"Sắp nghỉ"**: chip lọc nhanh + nhãn "Sắp nghỉ dd/MM" trên danh sách nhân sự (migration `20261126_0064_HrmEmployeeListLeavingSoon.sql`); đầu hồ sơ nhân sự hiện "Sắp nghỉ dd/MM" / "Đang xin nghỉ", bấm mở hồ sơ nghỉ việc.
- Sửa an toàn dữ liệu: ghi nhận / hủy chạy trong **một transaction** (trước đây lỗi giữa chừng có thể để lại hồ sơ đã lưu); quyết định sau ngày nghỉ được hủy **trước** khi chụp trạng thái để hoàn tác đúng; chốt khóa tài khoản trước khi ghi ý kiến duyệt.

**Chưa làm**: dòng "Việc cần làm hôm nay" (màn Tổng quan đang do phiên khác sửa); màn quản trị hàng đợi email; gộp hẳn hai hộp chờ duyệt.

## 13. Trạng thái triển khai E5.3 (27/11/2026)

**Đã làm**
- Migration `20261127_0065_HrmExitInterviewE53.sql`: bảng chỉ tiêu, mẫu, ánh xạ câu hỏi ↔ chỉ tiêu, phiếu (ảnh chụp câu hỏi `QuestionsJson` + phiên bản biểu mẫu), giá trị chỉ tiêu; quyền `hrm.exit_interview.view` / `.conduct`; tính năng `hrm.exit-interview`; danh mục `HRM_EXIT_SCALE5`, `HRM_EXIT_PRIMARY_REASON`; 9 chỉ tiêu chuẩn; mẫu chuẩn `STD` (biểu mẫu động `HRM_EXIT_INTERVIEW_STD` v1, 10 câu).
- Câu trả lời lưu ở `Hrm_ExitInterviews` (không dùng `System_FormFieldValues`: bảng đó không gắn phiên bản và API form-runtime không kiểm quyền nghiệp vụ).
- Phát phiếu tự động khi ghi nhận nghỉ việc cần phỏng vấn (cùng giao dịch); chọn mẫu: riêng pháp nhân / nhóm lý do trước, rồi độ ưu tiên nhỏ. Không có mẫu → phiếu rỗng để HR miễn. Hủy nghỉ việc → phiếu "Đã hủy".
- Nhân viên (Của tôi → Phiếu phỏng vấn nghỉ việc): điền / sửa tới khi HR hoàn tất hoặc quá hạn, từ chối trả lời; sau khi HR hoàn tất không xem lại câu trả lời. Quản lý trực tiếp không mở được phiếu.
- HR (Nhân sự → Phỏng vấn nghỉ việc): danh sách phân trang server, chi tiết + câu trả lời theo ảnh chụp, nhận xét nội bộ, nhắc, gia hạn, miễn (bắt buộc lý do), hoàn tất (khóa). Job nền nhắc một lần khi còn ≤ 2 ngày.
- Đóng hồ sơ: qua ngày làm việc cuối + phiếu đã xong (hoàn tất / từ chối / miễn / hủy) hoặc không cần phỏng vấn.
- Thiết lập (Thiết lập → Mẫu phỏng vấn nghỉ việc): mẫu (điều kiện, câu hỏi, chỉ tiêu) — đổi câu hỏi xuất bản phiên bản biểu mẫu mới; chỉ tiêu chuẩn.
- Phân tích nghỉ việc: số người nghỉ, tự nguyện, tỷ lệ nghỉ đáng tiếc, tỷ lệ trả lời, lý do (HR ghi nhận / nhân viên tự chọn), điểm hài lòng trung bình, tỷ lệ sẵn sàng quay lại / giới thiệu.

**Tuân thủ `.claude/rules` (sửa cả E5.1/E5.2)**
- Rule 15: mọi API GET nghỉ việc / chuỗi duyệt / phỏng vấn đọc qua SP (migration `20261127_0066_HrmOffboardingReadProcedures.sql`), phạm vi pháp nhân truyền `@ScopeAll` / `@ScopeLegalEntityIds`, fail-closed; danh sách phân trang + sắp xếp whitelist phía server. Dựng DTO sau khi commit (SP chạy kết nối riêng).
- Rule 40: nhập Excel chỉ cần `hrm.offboarding.import`.
- Rule 25: thanh công cụ một hàng (không `flex-wrap`), dòng tạo nhanh chỉ hiện khi bật (ghi nhớ), số hồ sơ ở header.

**Chưa làm** ở đợt E5.3 → đã làm ở mục 14.

## 14. Hoàn thiện E5 (27/11/2026)

**Hộp "Chờ tôi duyệt" gộp một** (`/approvals`): tab *Đơn nghỉ việc* · *Quyết định nhân sự* (kèm số đang chờ). Màn "Quyết định chờ duyệt" riêng bỏ; `/hrm/actions/pending` chuyển sang `/approvals?tab=hr-actions`; bỏ mục menu riêng trong nhóm HRM.

**Hàng đợi email** (Quản trị hệ thống → Hàng đợi email, `/admin/email-queue`)
- Migration `20261127_0067_SysEmailQueueAdmin.sql`: quyền `system.email.view` (xem danh sách, nội dung, lỗi) / `system.email.manage` (gửi lại, hủy) — cấp ADMINISTRATORS; chỉ mục theo thời điểm tạo; SP `sp_Sys_EmailMessage_GetPagedList` / `_GetById` / `_GetSummary` (fail-closed, sắp xếp whitelist).
- Hàng đợi chứa mail mọi pháp nhân → service đòi quyền **toàn hệ thống** (grant theo pháp nhân không đủ).
- Gửi lại: chỉ mail *Gửi lỗi* (hết 5 lượt) hoặc *Ghi ra thư mục thử* (chưa có SMTP), có địa chỉ; đặt lại số lần thử. Gửi lại cả trang tối đa 200 mail/lần.
- Hủy: chỉ mail *Chờ gửi*, bắt buộc lý do → trạng thái *Đã hủy* (job gửi bỏ qua).
- Nội dung mail hiển thị trong khung `iframe sandbox` (không chạy script). Màn báo rõ khi chưa cấu hình `Email:Smtp:Host`.

**"Việc cần làm hôm nay"** trên Tổng quan (`GET /api/v1/me/today-tasks`): đếm lại qua chính các service danh sách (đã kiểm quyền / phạm vi, đọc qua SP) nên số luôn khớp màn chi tiết; bấm mở danh sách đã lọc.

| Mã | Ai thấy | Số / phần gấp | Mở |
|---|---|---|---|
| `OFFBOARDING_APPROVAL` | mọi người | đơn chờ tôi duyệt / quá hạn | `/approvals` |
| `HR_ACTION_APPROVAL` | mọi người | quyết định tôi duyệt được / đã tới ngày hiệu lực | `/approvals?tab=hr-actions` |
| `MY_EXIT_INTERVIEW` | mọi người | phiếu của tôi chưa điền / còn ≤ 2 ngày | `/me/exit-interviews` |
| `OFFBOARDING_LEAVING_SOON` | `hrm.offboarding.view` | đã ghi nhận, ngày cuối trong 7 ngày / nghỉ hôm nay | `/hrm/offboarding?status=Recorded&lastDayFrom=…&lastDayTo=…` |
| `EXIT_INTERVIEW_OVERDUE` | `hrm.exit_interview.view` | phiếu quá hạn chưa điền | `/hrm/exit-interviews?overdue=1` |
| `EMAIL_FAILED` | `system.email.view` (toàn hệ thống) | mail gửi lỗi | `/admin/email-queue?status=Failed` |

Chỉ hiện loại có số > 0; lỗi tải thì ẩn khối, không ảnh hưởng trang Tổng quan.

**Còn lại (ngoài phạm vi E5)**: ghi lịch sử duyệt vào Workflow Engine (chờ Engine hỗ trợ người duyệt theo quan hệ); bàn giao học viên / lead CRM / công việc, cấp phát – thu hồi tài sản (đợt sau).
