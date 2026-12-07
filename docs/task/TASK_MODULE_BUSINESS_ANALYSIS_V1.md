# SHD OneERP — PHÂN TÍCH NGHIỆP VỤ MODULE QUẢN LÝ CÔNG VIỆC (TASK) — V1

> Mã module: `TASK` · Tiền tố bảng: `Task_` · Tiền tố SP: `sp_Task_*` · Mã quyền: `task.*`
> Ngày lập: 15/11/2026 · Trạng thái: Bản phân tích V1 + triển khai MVP (migration `20261115_0042`)
> Các điểm chưa có quyết định chính thức của PO được đánh dấu **TBD** (Rule 50 — DO #7).

---

## 1. Mục tiêu & phạm vi

### 1.1 Bài toán
Nhân viên SHD (tư vấn tuyển sinh, xử lý hồ sơ, giáo viên, kế toán, quản lý…) đang theo dõi công việc
rời rạc qua Zalo/Excel. Quản lý không trả lời nhanh được các câu hỏi:

- Hôm qua / hôm nay, tuần trước / tuần này, tháng trước / tháng này **mỗi người đã làm gì, đang làm gì**?
- Ai đang **quá tải**, ai còn dư năng lực?
- Công việc nào **trễ hạn**, đang **gặp khó khăn**, ai đang **chờ rà soát / phê duyệt**?
- Một công việc liên quan tới **đầu mối** nào: phòng ban, đối tác, học viên, hồ sơ, pháp nhân…?

### 1.2 Phạm vi V1 (đã triển khai)
| # | Năng lực | Mô tả |
|---|---|---|
| F1 | Thông tin công việc | Tiêu đề, mô tả, ưu tiên, hạn, ngày làm, buổi, giờ ước tính, người thực hiện, tiến độ % |
| F2 | Đầu mối chính / phụ | Đầu mối = người dùng, nhân viên, phòng ban/bộ phận, đối tác, học viên, đối tượng ngoài hệ thống |
| F3 | Liên kết thực thể (tuỳ chọn) | Gắn công việc với bất kỳ thực thể nào trong danh mục loại liên kết (mở rộng được) |
| F4 | Công việc trong ngày | Màn "Hôm nay của tôi": việc trong ngày theo buổi + việc quá hạn + nhật ký hôm qua |
| F5 | Công việc định kỳ | Lặp theo ngày (sáng/chiều/cả ngày), theo tuần (các thứ), theo tháng (các ngày trong tháng, kể cả "ngày cuối tháng") |
| F6 | Rà soát & phê duyệt | Cấu hình người rà soát (review) và người phê duyệt kết quả theo nhân viên / phòng ban / mặc định |
| F7 | Nhật ký tiến độ | Cập nhật hằng ngày: đã làm gì, số giờ, % tiến độ, khó khăn, kế hoạch tiếp theo |
| F8 | Workload | Tải công việc theo người: số việc mở, quá hạn, giờ kế hoạch vs năng lực, % tải |
| F9 | Báo cáo kỳ | Báo cáo ngày / tuần / tháng — so sánh **kỳ trước vs kỳ này**, chi tiết việc, khó khăn, xu hướng tiến bộ |

### 1.3 Ngoài phạm vi V1 (backlog)
- Gantt / phụ thuộc công việc (task dependency), sub-task nhiều cấp (V1 hỗ trợ 1 cấp `ParentTaskId`).
- Thông báo đẩy/email thật (Rule 50 — DON'T #7). V1 chỉ có hàng đợi "Chờ tôi rà soát/duyệt" trên UI.
- Đính kèm tệp cho công việc (tái sử dụng `AttachmentManager` ở V2).
- Thực thể **Dự án (Project)**: hệ thống chưa có bảng dự án → V1 hỗ trợ loại liên kết `PROJECT` dạng **tham chiếu tự do** (mã + tên). **TBD** khi có module Dự án sẽ chuyển sang liên kết cứng.
- Lịch nghỉ lễ / ca làm việc để tính năng lực chính xác (V1 dùng 8 giờ/ngày làm việc T2–T6, cấu hình được). **TBD**.

---

## 2. Tác nhân (Actors) & vai trò

| Tác nhân | Mô tả | Việc chính |
|---|---|---|
| Nhân viên (Assignee) | Người thực hiện chính | Tạo việc cho mình, cập nhật nhật ký, nộp kết quả |
| Người giao việc (Assigner) | Quản lý hoặc đồng nghiệp | Tạo việc cho người khác |
| Người rà soát (Reviewer) | Kiểm tra chất lượng trước khi duyệt | Đạt → chuyển duyệt / Trả lại |
| Người phê duyệt (Approver) | Xác nhận kết quả cuối cùng | Duyệt → Hoàn thành / Từ chối → làm lại |
| Quản lý trực tiếp | `Hrm_Employees.DirectManagerEmployeeId` | Xem việc của cấp dưới (đệ quy), workload, báo cáo |
| Quản trị module | Có `task.item.manage` / `task.config.manage` | Xem toàn bộ, cấu hình rà soát/duyệt, loại liên kết |

Định danh thống nhất bằng **tài khoản người dùng** (`Identity_Users.Id`) vì mọi thao tác gắn với phiên đăng nhập;
thông tin nhân sự (phòng ban, quản lý trực tiếp) lấy qua `Hrm_Employees.UserId`.

---

## 3. Khái niệm nghiệp vụ

### 3.1 Công việc (Task)
| Thuộc tính | Bắt buộc | Ghi chú |
|---|---|---|
| Mã (`TSK-yyMMdd-xxxx`) | Tự sinh | Duy nhất |
| Tiêu đề, mô tả | Tiêu đề bắt buộc | Mô tả "công việc đó làm gì", tối đa 4000 ký tự |
| Người thực hiện | Có | Mặc định là người tạo |
| Ưu tiên | Có | `Low`, `Normal`, `High`, `Urgent` |
| Ngày làm (`PlannedDate`) | Có | Ngày dự kiến làm — căn cứ cho "công việc trong ngày" |
| Buổi (`Session`) | Có | `AllDay`, `Morning`, `Afternoon` |
| Hạn hoàn thành (`DueDate`) | Không | ≥ ngày làm |
| Giờ ước tính | Không | Dùng tính workload; mặc định theo buổi (4h/8h) nếu trống |
| Tiến độ % | Có | 0–100, cập nhật qua nhật ký |
| Phòng ban thực hiện | Tự suy ra | Lấy từ phân công chính của người thực hiện, sửa được |
| Pháp nhân | Tự suy ra | Từ hồ sơ nhân sự của người thực hiện — dùng cho phạm vi dữ liệu |
| Rà soát / Phê duyệt | Tự suy ra | Snapshot từ cấu hình tại thời điểm tạo, sửa được khi chưa nộp |
| Nguồn | Tự động | `Manual` hoặc `Recurring` (kèm `RecurrenceId`, `OccurrenceDate`) |

### 3.2 Đầu mối & liên kết (Task Relation)
Một công việc có **0..n quan hệ**, mỗi quan hệ có:

- **Vai trò**: `PrimaryContact` (đầu mối chính — tối đa 1), `SecondaryContact` (đầu mối phụ — nhiều), `Related` (liên kết tham chiếu — nhiều).
- **Loại thực thể** (danh mục `Task_RelationEntityTypes`, mở rộng bằng seed, không cần sửa code):

| Mã | Tên | Nguồn tra cứu | Có thể là đầu mối |
|---|---|---|---|
| `USER` | Người dùng/nhân viên | `Identity_Users` (+ `Hrm_Employees`) | ✔ |
| `ORG_UNIT` | Phòng ban / bộ phận | `Org_Units` | ✔ |
| `PARTNER` | Đối tác (tổ chức) | `Party_Parties` (loại Organization) | ✔ |
| `STUDENT` | Học viên | `Std_StudentProfiles` | ✔ |
| `PARTY` | Cá nhân / khách hàng 360 | `Party_Parties` | ✔ |
| `LEGAL_ENTITY` | Pháp nhân | `Org_LegalEntities` | ✔ |
| `BUSINESS_UNIT` | Đơn vị kinh doanh | `Org_BusinessUnits` | ✔ |
| `BRANCH` | Chi nhánh / cơ sở | `Org_Branches` | ✔ |
| `STUDENT_APPLICATION` | Hồ sơ tuyển sinh | `Adm_StudentApplications` | ✘ (liên kết) |
| `PROJECT` | Dự án | Tham chiếu tự do — **TBD** | ✔ |
| `EXTERNAL` | Đầu mối ngoài hệ thống | Nhập tay tên + liên hệ | ✔ |

Hệ thống lưu `EntityId` (nếu có) **và** `DisplayName` snapshot để báo cáo vẫn đọc được khi thực thể nguồn đổi tên/xoá.
Tra cứu thực thể qua một SP duy nhất `sp_Task_RelationTarget_Search(@EntityType, @SearchTerm)`.

**Mục đích**: trả lời "việc này với ai / về cái gì" và lọc ngược "mọi việc liên quan tới học viên X / phòng Y / đối tác Z".

### 3.3 Công việc định kỳ (Recurrence)
Mẫu lặp sinh ra **các lần xuất hiện (occurrence)** là công việc thật, độc lập về trạng thái.

| Tần suất | Tham số | Ví dụ |
|---|---|---|
| `Daily` | Buổi: `Morning`, `Afternoon`, `AllDay` (chọn nhiều); tuỳ chọn chỉ ngày làm việc | "Kiểm tra inbox tư vấn" sáng + chiều mỗi ngày |
| `Weekly` | Các thứ trong tuần (T2…CN), buổi | "Báo cáo tuần" mỗi T6 chiều |
| `Monthly` | Các ngày trong tháng (1–31) và/hoặc **ngày cuối tháng** (`-1`), buổi | "Đối soát học phí" ngày 5 và 20 |

Quy tắc:
- **R-REC-01** Sinh trước tối đa `GenerateAheadDays` ngày (mặc định 7) — job nền chạy định kỳ + khi người dùng mở màn "Hôm nay".
- **R-REC-02** Idempotent: duy nhất (`RecurrenceId`, `OccurrenceDate`, `Session`) — không bao giờ sinh trùng.
- **R-REC-03** Ngày 29/30/31 không tồn tại trong tháng → bỏ qua (không dồn), trừ khi chọn "ngày cuối tháng".
- **R-REC-04** Sửa mẫu chỉ ảnh hưởng các lần sinh **sau** thời điểm sửa; lần đã sinh giữ nguyên.
- **R-REC-05** Tạm dừng (`IsActive = false`) hoặc hết `EndDate` → ngừng sinh. Không xoá lần đã sinh.
- **R-REC-06** Đầu mối/liên kết của mẫu được sao chép sang từng lần sinh.

### 3.4 Cấu hình rà soát & phê duyệt (Review Rule)
Quy tắc được giải theo thứ tự ưu tiên **Nhân viên → Phòng ban → Mặc định (toàn hệ thống / pháp nhân)**, chọn quy tắc hiệu lực khớp đầu tiên.

| Trường | Giá trị |
|---|---|
| Đối tượng áp dụng | `User` (một nhân viên), `OrgUnit` (một phòng ban), `Default` |
| Chế độ rà soát | `None`, `DirectManager`, `SpecificUser` |
| Chế độ phê duyệt | `None`, `DirectManager`, `SpecificUser` |
| Chỉ áp cho ưu tiên ≥ | Tuỳ chọn (vd. chỉ việc `High`/`Urgent` mới cần duyệt) |

- **R-REV-01** Không ai tự rà soát/duyệt việc của chính mình — nếu người được giải ra trùng người thực hiện thì bỏ bước đó (ghi chú trong lịch sử). **TBD** PO có muốn chuyển lên cấp quản lý kế tiếp hay không.
- **R-REV-02** Người tạo có thể ghi đè reviewer/approver khi tạo/sửa việc (khi việc chưa nộp kết quả).
- **R-REV-03** Rà soát "Đạt" → nếu cần duyệt chuyển `PendingApproval`, không thì `Done`.
- **R-REV-04** Trả lại / Từ chối bắt buộc nhập lý do; việc về `InProgress`, tăng `ReturnCount`.

---

## 4. Vòng đời trạng thái

```
            start            submit (cần rà soát)           pass (cần duyệt)          approve
  Todo ───────────▶ InProgress ───────────────▶ InReview ───────────────▶ PendingApproval ─────────▶ Done
   │                 ▲   │  ▲                      │ return                   │ reject
   │                 │   │  └──────────────────────┴──────────────────────────┘
   │                 │   ▼ block / unblock
   │                 └─ Blocked (gặp khó khăn — bắt buộc ghi nội dung)
   │
   └── submit khi không cần rà soát/duyệt ─────────────────────────────────────────────────▶ Done
  Mọi trạng thái chưa Done ──cancel (bắt buộc lý do)──▶ Cancelled
  Done ──reopen (người duyệt/quản trị)──▶ InProgress
```

| Hành động | Ai được làm | Điều kiện |
|---|---|---|
| Sửa thông tin | Người thực hiện, người tạo, quản trị | Chưa `Done`/`Cancelled` |
| Bắt đầu / Báo khó khăn / Gỡ khó khăn | Người thực hiện | — |
| Nộp kết quả | Người thực hiện | Bắt buộc tóm tắt kết quả; tiến độ tự đặt 100% |
| Rà soát đạt / trả lại | Đúng reviewer của việc (hoặc quản trị) | Trạng thái `InReview` |
| Duyệt / từ chối | Đúng approver của việc (hoặc quản trị) | Trạng thái `PendingApproval` |
| Huỷ | Người tạo, quản lý, quản trị | Chưa `Done` |
| Mở lại | Approver, quản trị | `Done` |

Mọi chuyển trạng thái ghi `Task_TaskHistories` (ai, lúc nào, từ → đến, ghi chú).

**Quá hạn** (tính khi đọc, không lưu): `DueDate < hôm nay` (giờ VN) và trạng thái ∉ {`Done`, `Cancelled`}.
**Đúng hạn** khi hoàn thành: `CompletedDate ≤ DueDate` (hoặc không có hạn).

---

## 5. Nhật ký tiến độ (Work Log)

Mỗi lần cập nhật (khuyến nghị ≥ 1 lần/ngày/việc đang làm):

| Trường | Ý nghĩa |
|---|---|
| Ngày làm việc | Mặc định hôm nay; cho phép ghi bù tối đa 7 ngày (**TBD** PO) |
| Số giờ | 0–24; tổng giờ/ngày/người ≤ 24 |
| Tiến độ % | Ghi đè tiến độ hiện tại của việc |
| Đã làm gì | Bắt buộc |
| Khó khăn / vướng mắc | Tuỳ chọn — có nội dung sẽ xuất hiện trong báo cáo "Khó khăn" |
| Kế hoạch tiếp theo | Tuỳ chọn — trả lời "hôm nay/ngày mai làm gì" |

Nhật ký là nguồn sự thật cho câu hỏi "hôm trước làm gì" — không phụ thuộc việc đã hoàn thành hay chưa.

---

## 6. Workload

Với mỗi người trong phạm vi xem, trong khoảng `[Từ ngày, Đến ngày]`:

| Chỉ số | Công thức |
|---|---|
| Số việc mở | Việc có `PlannedDate` ≤ Đến ngày, trạng thái ∉ {Done, Cancelled} |
| Quá hạn | Như định nghĩa mục 4 |
| Giờ kế hoạch | Σ `EstimatedHours` (mặc định 8h AllDay / 4h buổi) của việc có `PlannedDate` trong kỳ |
| Giờ thực tế | Σ `Hours` nhật ký trong kỳ |
| Năng lực | Số ngày làm việc T2–T6 trong kỳ × 8h (**TBD**: theo ca/lịch nghỉ) |
| % tải | Giờ kế hoạch / Năng lực × 100 → `Thấp` < 60%, `Hợp lý` 60–100%, `Quá tải` > 100% |

---

## 7. Báo cáo ngày / tuần / tháng & so sánh kỳ

Tham số: `Loại kỳ` (Ngày/Tuần/Tháng), `Ngày neo` (mặc định hôm nay), phạm vi người (tôi / phòng ban / cấp dưới / tất cả).

- **Kỳ này**: ngày neo / tuần ISO chứa ngày neo (T2–CN) / tháng chứa ngày neo.
- **Kỳ trước**: hôm trước / tuần trước / tháng trước.

Kết quả gồm 3 phần:
1. **Tổng hợp theo người × kỳ**: việc được giao, hoàn thành, đúng hạn, quá hạn, đang khó khăn, giờ thực tế, tỷ lệ đúng hạn,
   **chênh lệch** kỳ này so kỳ trước → nhãn xu hướng `Tiến bộ` / `Ổn định` / `Cần chú ý`.
   - Quy tắc xu hướng V1: `Tiến bộ` nếu số việc hoàn thành tăng và tỷ lệ đúng hạn không giảm; `Cần chú ý` nếu tỷ lệ đúng hạn giảm ≥ 10 điểm % hoặc số việc quá hạn tăng; còn lại `Ổn định`. **TBD** PO tinh chỉnh ngưỡng.
   - **Định nghĩa chỉ số (migration 0184, 06/12/2026):**
     - *Phát sinh trong kỳ*: việc kế hoạch (PlannedDate trong kỳ), hoàn thành (CompletedDate trong kỳ),
       **tỷ lệ hoàn thành kế hoạch** (việc kế hoạch của kỳ đã xong trước cuối kỳ / việc kế hoạch),
       **tỷ lệ đúng hạn** (xong ≤ hạn / việc xong **có hạn** — việc không hạn không vào mẫu số),
       việc **mới quá hạn** (chuyển sang quá hạn trong kỳ), giờ & nhật ký (theo người ghi).
     - *Tồn*: quá hạn tại cuối kỳ (không quá hôm nay); việc đang `Blocked` chỉ tính khi kỳ hiện tại chứa hôm nay.
     - Kỳ Tuần/Tháng **đang diễn ra** so trên cùng số ngày đã qua của kỳ trước. Kỳ Ngày so với **ngày làm việc
       trước đó** (T2–T6; ngày lễ chưa xét — **TBD**).
     - Xu hướng: `Cần chú ý` khi quá hạn tồn tăng, tỷ lệ đúng hạn giảm ≥ 10 điểm (chỉ khi mỗi kỳ có ≥ 3 việc xong
       có hạn), hoặc còn quá hạn mà kỳ này không xong việc nào và không ghi nhật ký; `Tiến bộ` khi hoàn thành tăng
       và tỷ lệ đúng hạn không giảm; `Chưa có dữ liệu` chỉ khi không có hoạt động, không quá hạn, không việc vướng.
     - Tài khoản không có hồ sơ nhân sự chỉ hiện khi có hoạt động. Chi tiết một người tải riêng khi mở dòng.
2. **Chi tiết hoạt động**: nhật ký (đã làm gì / kế hoạch tiếp) theo người theo kỳ — trả lời "hôm trước/tuần trước làm gì, hôm nay/tuần này làm gì".
3. **Khó khăn**: việc đang `Blocked` + nhật ký có nội dung khó khăn trong 2 kỳ.
4. **Xu hướng N kỳ** (migration 0185, 06/12/2026): `sp_Task_Report_GetTrend` trả tổng cả nhóm của N kỳ gần nhất
   (mặc định 8, giới hạn 2–12) theo đúng định nghĩa chỉ số ở trên; kỳ đang diễn ra chỉ tính tới hôm nay.

**Màn hình (`/tasks/reports`)** — mọi trạng thái lọc nằm trên URL (`tab`, `periodType`, `anchorDate`, `org`, `person`, `focus`, `q`):
- *Tổng quan*: 6 ô chỉ số cả nhóm (hoàn thành, hoàn thành kế hoạch, đúng hạn, quá hạn tồn, đang vướng, giờ), mỗi ô
  có chênh lệch so kỳ trước và đường xu hướng N kỳ; biểu đồ N kỳ (bấm một điểm → xem kỳ đó); theo đơn vị (bấm → lọc
  đơn vị); danh sách "Cần chú ý" / "Tiến bộ". Tỷ lệ cả nhóm tính trên tổng tử / tổng mẫu, không lấy trung bình tỷ lệ.
- *Theo nhân sự*: lưới so sánh từng người, lọc nhanh (có hoạt động / cần chú ý / tiến bộ / chưa hoạt động / tất cả);
  bấm tên mở chi tiết người (ngăn kéo, tải khi mở).
- Đi sâu: "Quá hạn tồn" / "Đang vướng" → danh sách việc lọc sẵn (chỉ khi kỳ chứa hôm nay); "Việc đang mở của người
  này" → danh sách việc lọc theo người thực hiện.

---

## 8. Phân quyền (Rule 40) & phạm vi dữ liệu

| Mã quyền | Ý nghĩa |
|---|---|
| `task.item.view` | Xem việc trong phạm vi (của tôi, tôi liên quan, của cấp dưới) |
| `task.item.create` | Tạo việc, mẫu định kỳ của bản thân |
| `task.item.edit` | Sửa việc, ghi nhật ký, chuyển trạng thái (vẫn kiểm tra vai trò trên từng việc) |
| `task.item.delete` | Xoá mềm việc (chỉ khi `Todo`/`Cancelled`) |
| `task.item.approve` | Rà soát / phê duyệt (vẫn phải là reviewer/approver được chỉ định của việc) |
| `task.item.manage` | Xem & thao tác mọi việc trong phạm vi pháp nhân được cấp (giao việc cho bất kỳ ai) |
| `task.report.view` | Xem workload & báo cáo kỳ (phạm vi như `task.item.view`, + toàn bộ nếu có `manage`) |
| `task.config.manage` | Cấu hình quy tắc rà soát/duyệt, loại liên kết |

**Phạm vi đọc (fn_Task_VisibleTaskIds)** — fail-closed khi `@CurrentUserId` NULL hoặc user Inactive:
1. Nhóm `ADMINISTRATORS` → toàn bộ.
2. Có `task.item.manage` scope Global → toàn bộ; scope LegalEntity → việc thuộc pháp nhân đó.
3. Việc tôi là người thực hiện / người tạo / reviewer / approver / đầu mối loại `USER`.
4. Việc của **cấp dưới** (đệ quy theo `DirectManagerEmployeeId`, tối đa 10 cấp).

Giao việc cho người khác: được phép nếu người đó là cấp dưới, hoặc tôi có `task.item.manage`. **TBD** PO: có cho giao ngang hàng không (V1: cho phép giao ngang trong cùng phòng ban).

---

## 9. Mô hình dữ liệu

```
Task_Tasks 1──n Task_TaskRelations      (đầu mối chính/phụ, liên kết)
Task_Tasks 1──n Task_TaskWorkLogs       (nhật ký tiến độ)
Task_Tasks 1──n Task_TaskHistories      (lịch sử trạng thái)
Task_Tasks n──1 Task_Recurrences 1──n Task_RecurrenceRelations
Task_ReviewRules                         (cấu hình rà soát / phê duyệt)
Task_RelationEntityTypes                 (danh mục loại liên kết — seed, mở rộng được)
```

Chi tiết cột: xem `database/migrations/20261115_0042_TaskManagementModule.sql`.

## 10. API (v1)

| Method | Endpoint | Quyền |
|---|---|---|
| GET | `/api/v1/tasks` (view=mine/team/review/approve/all, lọc trạng thái, ngày, người, đầu mối…) | task.item.view |
| GET | `/api/v1/tasks/{id}` | task.item.view |
| GET | `/api/v1/tasks/my-day?date=` | task.item.view |
| POST/PUT | `/api/v1/tasks`, `/api/v1/tasks/{id}` | task.item.create / edit |
| POST | `/api/v1/tasks/{id}/{start|block|unblock|submit|cancel|reopen}` | task.item.edit |
| POST | `/api/v1/tasks/{id}/review` (pass/return) · `/approve` (approve/reject) | task.item.approve |
| POST | `/api/v1/tasks/{id}/work-logs` | task.item.edit |
| DELETE | `/api/v1/tasks/{id}` | task.item.delete |
| GET/POST/PUT | `/api/v1/tasks/recurrences…` (+ `/pause`, `/resume`, `/generate`) | task.item.view / create |
| GET/POST/PUT/DELETE | `/api/v1/tasks/review-rules…` | task.config.manage |
| GET | `/api/v1/tasks/relation-types`, `/api/v1/tasks/relation-targets?entityType=&q=` | task.item.view |
| GET | `/api/v1/tasks/workload?from=&to=&orgUnitId=` | task.report.view |
| GET | `/api/v1/tasks/reports/period?periodType=&anchorDate=&orgUnitId=&userId=` | task.report.view |
| GET | `/api/v1/tasks/reports/period/users/{userId}?periodType=&anchorDate=` (chi tiết một người, fail-closed ngoài phạm vi) | task.report.view |
| GET | `/api/v1/tasks/reports/trend?periodType=&anchorDate=&orgUnitId=&userId=&periods=` | task.report.view |

## 11. Màn hình

1. **Hôm nay của tôi** — 3 cột: Buổi sáng / Buổi chiều / Cả ngày; khối "Quá hạn"; khối "Hôm qua tôi đã làm" (nhật ký); nút cập nhật nhanh.
2. **Danh sách công việc** — tab: Của tôi · Tôi giao · Chờ tôi rà soát · Chờ tôi duyệt · Nhóm của tôi · Tất cả (nếu có quyền); lọc trạng thái, ưu tiên, khoảng ngày, loại đầu mối.
3. **Chi tiết công việc (drawer)** — thông tin, đầu mối, nhật ký, lịch sử; nút hành động theo trạng thái & vai trò.
4. **Công việc định kỳ** — danh sách mẫu, lịch lặp dạng chữ ("Thứ 2, 4, 6 — buổi sáng"), tạm dừng/tiếp tục, sinh ngay.
5. **Workload** — bảng theo người với thanh % tải màu.
6. **Báo cáo kỳ** — chọn Ngày/Tuần/Tháng, bảng so sánh kỳ trước vs kỳ này + xu hướng, chi tiết hoạt động & khó khăn.
7. **Cấu hình rà soát & phê duyệt** — danh sách quy tắc theo nhân viên/phòng ban/mặc định.

### 11.1 Tiện ích thao tác nhanh (UX V1.1 — migration `20261115_0043`)
| Tiện ích | Mô tả |
|---|---|
| Thêm việc nhanh | Gõ tiêu đề + Enter (trong từng buổi ở "Hôm nay" và đầu danh sách "Của tôi"). Ký hiệu: `!` ưu tiên cao, `!!` khẩn cấp, `#sáng` `#chiều`, `@mai` `@kia` `@tuầnsau`. |
| Thao tác nhanh trên thẻ/dòng | Bắt đầu · Báo khó khăn / Gỡ vướng · Cập nhật tiến độ · Xong (nộp kết quả, ghi chú điền sẵn) — không cần mở chi tiết. |
| Bảng Kanban | Chuyển Danh sách ⇄ Bảng (nhớ lựa chọn). Kéo thẻ của mình sang cột khác: Đang làm = bắt đầu, Gặp khó khăn = báo vướng, Chờ duyệt/Hoàn thành = nộp kết quả. Chỉ cho phép bước chuyển hợp lệ. |
| Lọc nhanh | Chip Mọi lúc / Hôm nay / Tuần này / Tháng này, Quá hạn, Gặp khó khăn; số việc chờ rà soát/duyệt hiển thị trên tab. |
| Chi tiết công việc | Gợi ý "bước tiếp theo" theo trạng thái & vai trò; ô ghi tiến độ ngay trong chi tiết (giờ chọn nhanh, kéo %). |
| Form | Chip chọn ngày nhanh (Hôm nay, Ngày mai, Cuối tuần, Tuần sau, Cuối tháng, Không hạn); Ctrl + Enter để lưu. |
| Tóm tắt báo cáo ngày | Tự soạn "Hôm trước đã làm / Hôm nay / Khó khăn" từ nhật ký & việc trong ngày, sửa được và sao chép gửi Zalo / Teams. |
| Phím tắt | `N` tạo việc, `/` tìm kiếm (trang Danh sách); Ctrl + Enter xác nhận trong hộp thoại. |

## 12. Câu hỏi mở cho PO (TBD)
| # | Câu hỏi | Giả định V1 |
|---|---|---|
| Q1 | Reviewer/approver trùng người thực hiện thì xử lý thế nào? | Bỏ qua bước đó |
| Q2 | Có cho giao việc ngang hàng/khác phòng? | Cho giao trong cùng phòng ban; khác phòng cần `manage` |
| Q3 | Ghi nhật ký bù tối đa bao nhiêu ngày? | 7 ngày |
| Q4 | Năng lực chuẩn/ngày, ngày làm việc, nghỉ lễ? | 8h, T2–T6, chưa tính lễ |
| Q5 | Ngưỡng nhãn xu hướng "Tiến bộ/Cần chú ý"? | Mục 7 |
| Q6 | Module Dự án: khi nào có bảng chuẩn? | Tham chiếu tự do `PROJECT` |
| Q7 | Có cần nhắc việc qua email/Zalo? | Không ở V1 |
