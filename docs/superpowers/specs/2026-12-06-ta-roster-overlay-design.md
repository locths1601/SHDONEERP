# Lịch làm việc: Roster tổng hợp (ca + phép + OT + công tác) — Thiết kế

> Ngày: 06/12/2026 · Trạng thái: **PO đã duyệt 06/12/2026 — "Thực hiện đi"** (đã qua builder check) · Phạm vi: TA — màn "Lịch làm việc" (`/ta/schedule`), tab bảng phân ca
> Phần 3 của chuỗi nâng cấp "Tạo ca → Bảng phân ca → Lịch làm việc (ca, phép, OT, công tác) → Bảng công".
> Phần 1 (sao chép + giả lập ca) xong 06/12/2026 (`feature/ta-core@235669f`). Phần 2 (bảng phân ca) PO tạm bỏ qua.

## 1. Mục đích

Người điều phối (quản lý team, trưởng bộ phận, HR, ban điều hành) cần **một roster** để nắm lịch làm việc của các
thành viên trong team / bộ phận / công ty theo ngày: ai đi làm ca nào, ai nghỉ phép, ai tăng ca, ai đi công tác —
để sắp xếp người vận hành công ty, phòng ban. Hôm nay bảng phân ca chỉ có **ca**; đơn phép / OT / công tác / trễ sớm
nằm ở màn Đơn từ, người dùng phải mở nhiều màn rồi tự ghép trong đầu (PO, 06/12/2026).

## 2. Mục tiêu / Không làm / Phản mục tiêu

**Mục tiêu** (PO chốt 06/12/2026)
- Nâng cấp **bảng phân ca dạng lưới hiện có** (cách A), không làm màn mới.
- Nút chọn **5 chế độ xem** trên thanh công cụ: Lịch tổng hợp (Roster) · Bảng phân ca · Ca & Phép & Công tác ·
  Lịch tăng ca · Giờ làm việc (bảng ở 6.4).
- Hiện cả **đơn chờ duyệt** lẫn đơn **đã duyệt**, vẽ khác nhau; dòng tổng mỗi ngày tách "chắc chắn" và "có thể vắng".
- Bấm ô → ngăn chi tiết ngày, **xử lý ngay**: đổi ca (quyền sửa lịch), duyệt / từ chối đơn chờ (quyền duyệt loại đơn
  đó, đúng luồng duyệt hiện có). Mọi nút theo quyền.
- Chế độ **Giờ làm việc**: giờ chuẩn của ca, trừ giờ phép đã duyệt; công tác vẫn là giờ làm; không xét vào/ra; OT không cộng.

**Không làm (đợt này)**
- **Định biên** (số người tối thiểu theo phòng ban / ca) và tô đỏ ngày thiếu người — PO chọn không làm; dòng tổng
  thiết kế sao cho gắn định biên sau được.
- **Nút nhắc người duyệt** (vd HR nhắc Giám đốc duyệt đơn của A) — kế hoạch sau, khi chuẩn hoá quản lý thông báo.
- Tạo / sửa / huỷ đơn từ roster; nhập đơn hộ nhân viên.
- Giờ vào/ra thực tế, công thực tế (đó là bảng công — phần 4).
- Đơn nháp (`Draft`), đơn bị từ chối / đã huỷ: không hiện.

**Phản mục tiêu (làm ra mà dính cái này là hỏng)**
- Roster nói khác bảng công: đơn **đã duyệt** trên roster phải đúng tập đơn bộ tính công đọc (`Status = 'Approved'`).
- Lộ **loại phép / lý do** cho người không có quyền xem đơn nghỉ.
- Dòng tổng âm thầm chỉ đếm trang đang xem trong khi người dùng nghĩ là cả bộ phận.
- Nút duyệt hiện cho người không duyệt được, hoặc duyệt từ roster đi tắt qua bước / cấp duyệt.
- Nhập ca trên lưới (đã có) bị hỏng hay khó tìm hơn.

## 3. Ràng buộc

- Đọc nghiệp vụ qua stored procedure + `ISpExecutor`; mọi endpoint có policy; fail-closed (rule 00, 15, 40, 50).
- Migration viết tay, số lấy từ `docs/wiki/migration-ledger.md` (số trống kế tiếp ngày 06/12/2026: **0181**); 0177–0180
  đã khoá, không sửa.
- UI: rule 20 / 25 — `SideDrawer` 70/100, `controlSize`, `StatusBadge`, 6 trạng thái, toolbar **một hàng**, 4 viewport,
  sáng / tối, một nhãn chính + tối đa một dòng phụ dữ liệu.
- Lưới hiện tại giữ giới hạn: tối đa **31 ngày**, tối đa **100 nhân viên / trang**.

## 4. Hiện trạng (06/12/2026, `feature/ta-core@235669f`)

- Roster: `sp_Ta_Schedule_Roster_GetPaged` (bản sống ở migration 0180) — lọc pháp nhân / chi nhánh / phòng ban (kèm
  phòng con) / tìm kiếm / danh sách nhân viên; quyền `ta.schedule.view` theo pháp nhân (`fn_Ta_CanSee`); trả `DaysJson`
  từ `fn_Ta_ResolveSchedule` (ca, mã mẫu, ngày lễ, làm bù, `shiftCardCount`, giờ bắt đầu / kết thúc). **Không** có giờ
  chuẩn theo phút, không có đơn.
- Frontend: `features/ta/schedule/components/RosterTab.tsx` (toolbar `ChoiceButtons` tuần | 2 tuần | tháng, trạng thái
  trên URL), `RosterGrid.tsx` (ô = nút, chú giải, cột tổng), bấm ô mở **popover** `RosterCellPopover` có nút "Đổi ca ngày
  này" → `BulkOverrideDrawer`. Nhập ca trên lưới: `OverrideGridEntry`.
- Đơn: 5 bảng `Ta_LeaveRequests` (+ `Ta_LeaveRequestIntervals` theo ngày, tính lúc gửi), `Ta_MissionRequests`
  (+ `…Intervals`), `Ta_OtRequests` (theo `WorkDate`), `Ta_LateEarlyRequests` (khoảng ngày + số phút, không theo ngày),
  `Ta_AttendanceExplanations`. Trạng thái `Draft | Submitted | Approved | Rejected | Cancelled`; **`Submitted` = chờ duyệt**.
  Các SP danh sách hiện có chỉ lọc một nhân viên — **không có SP đọc đơn của nhiều người theo khoảng ngày**.
- Duyệt: `TaApprovalKernel.DecideAsync` — được duyệt khi là người được giao bước hiện tại, hoặc có `ta.<loại>.approve`
  ở pháp nhân; chặn chủ đơn; chặn người đã duyệt cấp trước; chặn kỳ đã khoá. Hai đường API: HR
  (`api/v1/ta/<loại>-requests/{id}/approve|reject`, policy `.approve`) và người được giao (`api/v1/me/ta/approvals/...`).
  Frontend dùng lại được: `*RequestDetailDrawer` (prop `scope: 'me'|'hr'`), `RequestActionDialog`, hook `useDecide*`,
  `RequestStatusBadge`.
- Giờ chuẩn: `Ta_ShiftPeriods` (`IsWorking`, `IsRequired`, `OtIndex`); bộ tính công định nghĩa `RequiredMinutes` = tổng
  các khung làm việc, bắt buộc, không phải OT (migration 0108).
- Che loại phép: **chưa có ở đâu** — mọi SP đơn nghỉ trả loại phép + lý do cho người có `ta.leave_request.view`.

## 5. Các cách đã cân nhắc

- **A. Nâng cấp bảng phân ca hiện có** — *PO chọn 06/12/2026.* Dùng lại lưới, phạm vi, bộ lọc, nhập ca trên lưới; một
  roster duy nhất. Đổi lại ô lưới phải gọn.
- B. Màn "Roster điều phối" riêng — tự do thiết kế nhưng hai lưới gần giống nhau phải giữ đồng bộ; người dùng không biết mở màn nào.
- C. Ghép trên giao diện từ các API đơn sẵn có — nhiều lần gọi, mỗi API kiểm quyền một kiểu, trái quy tắc đọc qua SP. Loại.

## 6. Thiết kế

### 6.1 Dữ liệu (SQL)

Ba thay đổi, số migration lấy từ ledger lúc lập kế hoạch (dự kiến 0181–0183):

1. **Giờ chuẩn trong roster** — re-issue `sp_Ta_Schedule_Roster_GetPaged` (`CREATE OR ALTER`, thân giữ nguyên) thêm khoá
   `requiredMinutes` vào mỗi ngày của `DaysJson`: **đúng định nghĩa `RequiredMinutes` của bộ tính công** (0108: tổng
   phút các khung `IsWorking=1 AND IsRequired=1 AND OtIndex=0` của ca đã resolve, cho mọi ngày `IsRequiredDay=1` —
   **kể cả ngày lễ**); ngày nghỉ / ngày làm tuỳ chọn / không ca = 0. Test đối chiếu với golden của TaEngine.
   Ngày lễ: chế độ Giờ làm việc hiện "Lễ" và **0 giờ kế hoạch** (không ai đi làm), dù `requiredMinutes` > 0 *(cách gọi
   của tôi: roster là để xếp người)*.
   **Phút nghỉ phép trong ngày** (chế độ Giờ làm việc và dòng tổng) **tính lại theo ca hiện tại** đúng như pha nghỉ của
   bộ tính công (0143): `Day` = toàn bộ `requiredMinutes`; `HalfDay` / `Hour` = phần giao với các khung làm việc của ca
   đã resolve. Không dùng `Ta_LeaveRequestIntervals.Minutes` (chốt lúc gửi, lệch nếu sau đó đổi ca). Có test đối chiếu
   với pha nghỉ của bộ tính công.
2. **Đơn của các nhân viên trên trang** — SP mới `sp_Ta_Schedule_RosterRequests_GetList(@CurrentUserId, @EmployeeIds
   NVARCHAR(MAX) /*JSON, ≤100*/, @FromDate, @ToDate /*≤31 ngày*/)`. Một dòng / (đơn, ngày):
   - Chung: `RequestType (Leave|Mission|Ot|LateEarly)`, `RequestId`, `EmployeeId`, `WorkDate`,
     `Status (Submitted|Approved)`, `StartAt`, `EndAt`, `Minutes`, `RowVersion`. **Một dòng / (đơn, ngày)**: nhiều
     khoảng nghỉ cùng ngày của một đơn thì cộng phút, `StartAt` = sớm nhất, `EndAt` = muộn nhất.
   - Cờ thao tác theo từng dòng (giao diện không tự đoán quyền theo pháp nhân):
     `CanDecide BIT`, `DecideRoute (Hr|Me|NULL)` — `Hr` khi người gọi có `ta.<loại>.approve` ở pháp nhân của nhân viên,
     ngược lại `Me` khi là người được giao bước hiện tại; `DetailScope (hr|me|NULL)` — `hr` khi có `ta.<loại>.view`,
     `me` khi là người được giao, NULL thì ẩn nút "Xem đơn".
   - Nghỉ: `Unit`, `HalfDaySession`, `PayType`, `LeaveTypeName` — **`LeaveTypeName`, `PayType` = NULL** khi người gọi
     không có `ta.leave_request.view` ở pháp nhân của nhân viên (roster chỉ hiện "Nghỉ phép").
   - OT: `Mode`, `Compensation`, `Minutes` = số phút đăng ký (như `fn_Ta_OtRequest_List`). `ByHour` không có giờ
     bắt đầu / kết thúc: ô chỉ hiện số giờ.
   - Trễ / sớm: trải ra mỗi ngày có `requiredMinutes > 0` trong khoảng `FromDate..ToDate`, `LateInMinutes`, `EarlyOutMinutes`.
   - Công tác: mọi `MissionKind` (`Domestic`, `Overseas`, `Wfh`) hiện chung là công tác và đếm chung vào `MissionCount`
     (PO 06/12/2026: "tạm thời cứ gộp chung"); trả kèm `MissionKind` để sau tách WFH không phải đổi SP.
   - Giải trình chấm công: **không hiện** — đó là sửa chấm công đã qua, không phải việc điều phối *(cách gọi của tôi)*.
   - Không bao giờ trả `Reason`. Chỉ `Submitted` và `Approved`.
   - Quyền: nhân viên phải thấy được bằng `fn_Ta_CanSee(@CurrentUserId, N'ta.schedule.view', LegalEntityId)` — người xem
     roster thấy **sự có mặt** của đơn (loại, giờ, trạng thái) vì đó chính là việc điều phối. Chi tiết đơn xem trong ngăn
     chi tiết đơn hiện có, theo quyền của nó.
   - `CanDecide` theo **`TaApprovalKernel.DecideAsync`** (file `TaRequestsApprovalKernel.cs`) — nguồn sự thật khi bấm:
     `Submitted` + workflow `Pending` + không phải chủ đơn + (người được giao bước hiện tại **hoặc** có `ta.<loại>.approve`
     ở pháp nhân) + **chưa duyệt một cấp trước** (`Ta_RequestApprovalSteps`). Kỳ khoá do API kiểm khi bấm.
     Các SP chi tiết đơn hiện thiếu điều kiện "đã duyệt cấp trước" — sửa riêng sau (mục 8), không làm trong phần này.
3. **Dòng tổng** — SP mới `sp_Ta_Schedule_RosterSummary_Get` nhận **cùng bộ lọc** như roster (pháp nhân, chi nhánh,
   phòng ban, tìm kiếm, danh sách nhân viên, từ–đến) và trả một dòng / ngày cho **toàn bộ tập đã lọc** (không chỉ trang
   đang xem):
   - `ScheduledCount` — số người có ngày làm bắt buộc (`requiredMinutes > 0`, không phải ngày lễ). Chỉ những người này
     được chia nhóm; ngày nghỉ / lễ / không ca không vào các số dưới.
   - `OnLeaveSureCount` — phép **đã duyệt** phủ toàn bộ giờ chuẩn ngày đó (theo cách tính lại ở mục 1).
   - `WorkingCount` = `ScheduledCount − OnLeaveSureCount`. Nghỉ một phần (giờ / nửa ngày) vẫn là **đi làm**.
   - Trong `WorkingCount` (không cộng thêm, không trừ ra): `MissionCount` (có công tác đã duyệt trong ngày — công tác là
     đi làm) và `MaybeAbsentCount` (nếu các đơn nghỉ **chờ duyệt** được duyệt thì phủ toàn bộ giờ chuẩn).
   - `OtApprovedMinutes`, `OtPendingMinutes`, `PlannedMinutes` (giờ kế hoạch của chế độ Giờ làm việc), `PlannedMinutesAtRisk`
     (phút có thể mất nếu đơn nghỉ chờ được duyệt), `EmployeeCount` (cả tập lọc); và tập phụ `(WorkDate, ShiftCode, Count)`
     cho chế độ Bảng phân ca.
   - Dòng tổng hiển thị: "Có ca N · Đi làm W (công tác M · có thể vắng P) · Nghỉ L" *(cách chia nhóm của tôi)*.
   - Trần: tập lọc > **500 nhân viên** → trả rỗng + cờ `TooLarge`; giao diện hiện "Lọc hẹp hơn để xem tổng" (không đếm
     sai âm thầm). *(Cách gọi của tôi; con số 500 builder đo lại, mục 7.)*
   - Mọi cột đặt tên để sau này thêm `RequiredHeadcount` (định biên) cạnh `WorkingCount` mà không đổi hình.

### 6.2 Backend

- `GET api/v1/ta/schedule/roster/requests?employeeIds=…&from=…&to=…` và
  `GET api/v1/ta/schedule/roster/summary?<cùng tham số roster>` — policy `Permission:ta.schedule.view`, controller mỏng,
  service kiểm đầu vào (≤100 id, ≤31 ngày) như `TaRosterQueryValidator`.
- Không thêm API ghi. Duyệt / từ chối gọi **đúng các API hiện có** (HR hoặc `me/ta/approvals`, chọn theo quyền — 6.4).
- Roster DTO thêm `RequiredMinutes` cho mỗi ngày.

### 6.3 Che loại phép

Quy tắc mới, chỉ áp cho roster: người xem **không** có `ta.leave_request.view` ở pháp nhân của nhân viên chỉ thấy
"Nghỉ phép" + số giờ / buổi + trạng thái. Người có quyền thấy thêm tên loại phép. **Lý do** không hiện trên roster với
bất kỳ ai (xem trong ngăn chi tiết đơn). Che ở SQL, không che ở giao diện.

### 6.4 Màn hình

Toolbar (một hàng, như hiện nay): `[Chế độ ▾ 5 lựa chọn] [Tuần | 2 tuần | Tháng] [‹ kỳ ›] [Pháp nhân] [Phòng ban] [Tìm] … [Chú giải]`.
Chế độ là `ChoiceButtons` khi đủ chỗ, chuyển thành ô chọn ở màn hẹp (rule 25). Lưu trên URL (`mode=`) và nhớ lựa chọn
gần nhất trong `localStorage` (`shd.ta.roster.mode`); URL thắng. Mặc định: **Lịch tổng hợp**.

| Chế độ | Ô (nhân viên × ngày) | Dòng tổng mỗi ngày | Cột tổng mỗi người |
|---|---|---|---|
| **Lịch tổng hợp** | Ca + tối đa 3 dấu hiệu nhỏ: Phép · Công tác · OT · Trễ/sớm; đã duyệt nét liền, chờ duyệt nét đứt; quá 3 → "+N" | Đi làm · Nghỉ chắc chắn · Có thể vắng · Công tác | ngày làm / ngày nghỉ phép |
| **Bảng phân ca** | Đúng như hôm nay (nhập ca trên lưới chỉ ở chế độ này) | Số người theo từng ca | ngày làm / công (như hôm nay) |
| **Ca & Phép & Công tác** | Ca + phép (loại nếu được xem, buổi / giờ) + công tác; không OT | Đi làm · Nghỉ phép · Có thể vắng · Công tác | ngày phép / ngày công tác |
| **Lịch tăng ca** | Mỗi đơn OT: khung giờ hoặc số giờ, Trả tiền / Nghỉ bù, trạng thái | Giờ OT đã duyệt / chờ duyệt | tổng giờ OT đã duyệt (· chờ duyệt) |
| **Giờ làm việc** | `requiredMinutes − phép đã duyệt trùng ca` dạng "8h"; có phép chờ duyệt → thêm "có thể −4h" | Tổng giờ kế hoạch (· có thể mất) | tổng giờ cả kỳ |

- **Giờ làm việc**: phép trừ theo `Minutes` của khoảng nghỉ trong ngày, không quá giờ chuẩn; công tác không trừ, không
  cộng; OT không cộng; ngày không phải ngày làm bắt buộc hiện 0 làm mờ (rule 25 §6).
- **Dòng tổng** dính dưới đầu lưới, phía trên các dòng nhân viên, có thể thu gọn và nhớ trạng thái (rule 25 §4: khối
  phụ phía trên bảng thu gọn được). Khi `TooLarge`: một dòng "Lọc hẹp hơn để xem tổng".
- **Chú giải** đổi theo chế độ (thêm dấu hiệu phép / công tác / OT / trễ sớm, nét liền / nét đứt).
- **Bấm ô** → thay popover bằng `SideDrawer` "dd/MM · Tên NV · MÃ NV" (`EmployeeNameTag`):
  - Khối **Ca**: ca đã resolve (như `DayDetail`), nút **Đổi ca ngày này** (`<Can ta.schedule.edit>`, mở `BulkOverrideDrawer` như hôm nay).
  - Mỗi đơn một thẻ: loại, giờ / buổi, `RequestStatusBadge`; nút **Xem đơn** mở `*RequestDetailDrawer` hiện có (scope
    theo `DetailScope` của dòng; NULL thì ẩn); khi `CanDecide`: nút **Duyệt** / **Từ chối** → `RequestActionDialog` +
    `useDecide*` theo `DecideRoute` của dòng. Lỗi 409 / kỳ khoá hiện như màn Đơn từ. Xong thì làm mới roster, đơn, dòng tổng.
  - Chỗ để sẵn (ẩn) cho nút nhắc duyệt sau này — không render gì đợt này.
- 6 trạng thái cho lưới, dòng tổng và ngăn; 403 khi không có `ta.schedule.view`.

Phác hoạ ô ở chế độ Lịch tổng hợp (tuần):

```
┌──────────────┐  ┌──────────────┐  ┌ ─ ─ ─ ─ ─ ─ ─┐
│ HC 08–17     │  │ HC 08–17     │  │ HC 08–17     │
│ ▮Phép PM     │  │ ▮CT  ▮OT 2h  │  ╎ ┆Phép cả ngày ╎   ← nét đứt = chờ duyệt
└──────────────┘  └──────────────┘  └ ─ ─ ─ ─ ─ ─ ─┘
```

### 6.5 Kiểm thử

- SQL (lane DB): `RosterRequests` — chỉ Submitted / Approved; không trả Reason; che loại phép khi thiếu
  `ta.leave_request.view`; không thấy nhân viên pháp nhân khác; `CanDecide` đúng cho chủ đơn / người được giao / người có
  `.approve` / người đã duyệt cấp trước; trễ sớm trải đúng ngày; >100 id hoặc >31 ngày → rỗng.
- SQL: `RosterSummary` — đếm cả tập lọc (2 trang), `TooLarge` ở 501 nhân viên, nghỉ nửa ngày đã duyệt vẫn là "đi làm",
  nghỉ cả ngày → "nghỉ chắc chắn", đơn chờ → "có thể vắng"; `requiredMinutes` trùng `RequiredMinutes` của bộ tính công
  cho cùng ca (đối chiếu với golden của TaEngine).
- Backend: policy + validator + 403; bảo đảm không có API ghi mới.
- Frontend: đổi chế độ (URL + nhớ), mỗi chế độ hiện đúng nội dung ô / dòng tổng / chú giải; nét đứt cho chờ duyệt;
  nút Duyệt / Từ chối / Đổi ca / Xem đơn ẩn hiện đúng quyền; duyệt xong làm mới; nhập ca trên lưới vẫn chạy ở Bảng phân ca.
- Trình duyệt: 4 viewport, sáng / tối, toolbar một hàng, không cuộn ngang trang.

## 7. Để builder quyết

- Ngưỡng `TooLarge` (500) — đo trên lane DB với dữ liệu mẫu cỡ thật; đổi số nếu cần, ghi vào báo cáo.
- Cách vẽ dấu hiệu nhỏ (chữ tắt, chấm màu, icon) miễn đọc được ở ô 30px chế độ tháng và qua được rule 25 §6.
- Dòng tổng là `<tfoot>`/dòng dính hay khối riêng trên lưới — miễn dính khi cuộn và không làm lưới thành 3 hàng toolbar.
- Có gộp `RosterRequests` và `RosterSummary` vào một lần gọi hay không.

## 8. Việc sau khi xong

- Nút nhắc người duyệt (khi có quản lý thông báo chuẩn).
- SP chi tiết 5 loại đơn: thêm điều kiện "đã duyệt cấp trước" vào `CanDecide` cho khớp `DecideAsync` (builder check 06/12/2026).
- Định biên + tô ngày thiếu người.
- Phần 4: Bảng công.

## 9. Sửa sau phản hồi chủ sản phẩm (07/12/2026): tab "Nghỉ phép" + gán phép nhanh

Chủ sản phẩm (07/12/2026): chế độ "Ca & Phép & Công tác" sai yêu cầu. Bấm sang tab nghỉ phép thì **chỉ hiện thông tin
phép**, không hiện ca; và cho HR **gán phép ngay trên màn này**. Ba lựa chọn đã chốt trong hội thoại: duyệt luôn khi HR có
quyền duyệt; chỉ phép (bỏ công tác khỏi tab này, công tác vẫn ở Lịch tổng hợp); chọn ngày bằng bấm một ô hoặc kéo nhiều ô.
Mục này thay dòng "Ca & Phép & Công tác" ở bảng §6.4 và câu "bảo đảm không có API ghi mới" ở §6.5.

**Chế độ `leave`** — nhãn "Nghỉ phép", nhãn ngắn "Nghỉ phép" (giá trị URL `mode=leave` giữ nguyên để link cũ còn chạy).

| | Nội dung |
|---|---|
| Ô | Không ca, không giờ ca, không công tác / OT / trễ sớm. Chỉ đơn nghỉ: loại phép (nếu được xem, §6.3) + cả ngày / buổi / giờ; đã duyệt nét liền, chờ duyệt nét đứt. Ô không có phép để trống. Ngày nghỉ / lễ giữ nền tô như các chế độ khác (nền, không chữ). |
| Dòng tổng mỗi ngày | Nghỉ (chắc chắn) · Chờ duyệt (có thể vắng); không còn Có ca / Đi làm / Công tác |
| Cột tổng mỗi người | ngày phép (đã duyệt + chờ duyệt như hôm nay); bỏ ngày công tác |
| Chú giải | Chỉ dấu phép (nét liền / nét đứt); không danh sách ca |

**Gán phép nhanh** (chỉ ở chế độ `leave`, chỉ người có `ta.leave_request.create`):
- Bấm một ô trống → mở ngăn "Gán phép" với nhân viên + ngày đó điền sẵn. Kéo chuột qua nhiều ô **cùng một dòng** → khoảng
  ngày (từ ngày nhỏ đến ngày lớn); thả chuột mở ngăn. Kéo sang dòng khác không đổi dòng đang chọn. Esc huỷ kéo.
- Bấm ô đã có phép → ngăn chi tiết ngày như cũ (thẻ đơn, Xem đơn, Duyệt / Từ chối), có thêm nút "Gán phép" cho ngày đó.
- Không có quyền tạo đơn → bấm ô mở ngăn chi tiết như cũ, không kéo chọn.
- Ngăn "Gán phép" = `LeaveRequestFormDrawer` scope `hr`, nhân viên khoá (hiện `EmployeeNameTag`, không đổi được), ngày điền
  sẵn và vẫn sửa được. Không có nút "Lưu nháp" (nháp không hiện trên roster). Nút chính:
  - có `ta.leave_request.approve` → **"Gán phép"** = lập + gửi + duyệt luôn (`approveNow: true`);
  - không có → **"Gửi duyệt"** (như đơn HR lập thay hôm nay).
- Xong: toast theo kết quả, làm mới roster + đơn + dòng tổng; ô hiện phép ngay.

**API** (không thêm endpoint): `POST /api/v1/ta/leave-requests` (HR, policy `ta.leave_request.create`) nhận thêm
`approveNow: bool` (mặc định false). `approveNow = true` mà `submit = false` → 400 `APPROVE_NOW_REQUIRES_SUBMIT`.
Khi `approveNow`: lập + gửi như hôm nay, lưu; rồi duyệt bằng đúng `ApproveAsync` của đơn (kernel `DecideAsync` kiểm quyền
`ta.leave_request.approve` theo pháp nhân của đơn, chủ đơn không tự duyệt, kỳ khoá, đơn nhiều cấp chỉ qua một cấp).
Duyệt không được thì **không** huỷ đơn: trả 201 với `status = "Submitted"` và `approveNowFailedReason` = thông báo lỗi
của bước duyệt. Kết quả có thêm `approveNowFailedReason: string | null`. Đường tự phục vụ (`/me`) không có trường này.

### 9.1 Sửa sau QA theo `.claude/rules` (07/12/2026, trên `main` `fc22e8f`)

- Tooltip và nhãn đọc được của ô ở tab "Nghỉ phép" chỉ nói phép của ngày (`rosterLeaveCellTooltip`): "Không có phép" /
  tên đơn, ngày lễ / ngày nghỉ "(không tính phép)", gợi ý "Bấm để gán phép" (ô trống, có quyền) hoặc "Bấm để xem chi tiết".
  Không còn mã ca, giờ ca, nguồn lịch.
- Cột tổng: 0 ngày phép và không có đơn chờ → làm mờ số (Rule 25 §6). Chế độ Tăng ca dùng cùng quy tắc.
- Chú giải: nhãn "Đã duyệt" / "Chờ duyệt" luôn hiện (hai ký hiệu cùng chữ "Phép", chỉ khác nét viền). Dòng gợi ý ẩn
  ở màn thấp và dưới `sm` (vẫn ở tooltip của chú giải).
- Kéo chọn: không bắt đầu từ, và không kéo rộng vào, ngày chưa có quá trình công tác; kéo đi rồi quay về ô ban đầu là
  bấm ô.
- Ngăn "Gán phép": ô nhân viên bị khoá cao theo `CONTROL_HEIGHT.md` (Rule 20 §4), bỏ cỡ chữ tự đặt.
- Chưa làm (ghi lại để quyết sau): chọn khoảng ngày bằng bàn phím (Shift + mũi tên) — bàn phím hiện gán một ngày
  bằng Enter/Space rồi sửa "Đến ngày" trong ngăn; kéo chọn trên màn cảm ứng — chạm gán một ngày.
