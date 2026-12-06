# TA CORE — Đặc tả phân hệ Chấm công & Nghỉ phép (SHD OneERP) v1

> Ngày: 2026-12-03 · Trạng thái: **APPROVED — PO đã chốt 10 quyết định TA-DEC-01..10 (§11)** · Module code: `ta` (Time & Attendance)
>
> Nguồn:
> - [ATTENDANCE_CORE_INHERITANCE_SURVEY.md](ATTENDANCE_CORE_INHERITANCE_SURVEY.md): khảo sát PO 13 khối và kết quả xác minh SQL.
> - `TA_CalculateTimeCardDate_CORE.sql` (ezHR, build 2026-10-02).
> - `TA_CalculateTimeCardDate_CORE_Flow.md`.
> - `ONEHR_CẤU TRÚC DỮ LIỆU & LUỒNG TÍNH CÔNG.html`.
>
> Ràng buộc dự án: rule `.claude/rules/00, 10, 15, 40, 50`; DEC-HRM-15 (Time & Leave nằm ngoài HRM Core, tích hợp qua event).
>
> Mọi mục ghi `TBD` là chưa có quyết định PO (rule 50 DO 7).

---

## 1. Mục tiêu & phạm vi

**Mục tiêu.** Kế thừa engine tính công CORE của ezHR (khoảng 83% logic) sang SHD OneERP. Đầu ra là **bảng công ngày theo nhân sự** đủ tin cậy để chốt kỳ và chuyển sang lương. Engine phải cấu hình linh hoạt theo pháp nhân/chi nhánh.

| Trong phạm vi v1 | Ngoài phạm vi v1 (backlog) |
|---|---|
| Cấu hình ca, period, lịch ngày/tuần, gán lịch nhiều tầng, đổi ca theo ngày | Ca gãy, ngày nhiều ca, log ra/vào giữa giờ, ca dịch vụ |
| Log chấm công nhiều nguồn: máy (import/API), mobile, web, Excel, giải trình | SDK kết nối trực tiếp máy chấm công; geofence nâng cao |
| Đơn: nghỉ phép, công tác, OT, vào trễ/ra sớm, giải trình công, có duyệt | Tự cộng dồn phép theo thâm niên, chuyển phép sang năm sau, hết hạn nghỉ bù tự động |
| Quỹ phép MVP (HR khai báo) và sổ nghỉ bù | Tính lương (Payroll); chỉ xuất dữ liệu sang lương |
| Engine tính công ngày (port CORE) + làm tròn + quy công | Ngày lễ bù tự động theo năm âm lịch |
| Kỳ công theo pháp nhân: tính tự động, HR tính lại, sửa tay, NV xác nhận, QL duyệt, khóa kỳ | Báo cáo phân tích nâng cao |

---

## 2. Nguyên tắc kế thừa engine

1. **Giữ kiến trúc CORE**: pipeline theo phase, interval-first, timeline là nguồn nhận diện trung tâm. Late/Early tách Real và Calculated; OT tách Real và Approved; làm tròn chạy cuối; có chế độ debug.
2. **Engine = Stored Procedure chỉ tính, không ghi.**
   - `sp_Ta_Timecard_Calculate` trả `DailyResult` cùng các result set debug. Nó tương đương CORE chạy với `@IsSave = 0`.
   - Việc lưu do Application layer làm qua EF Core: upsert theo lô, kiểm tra khóa kỳ, rowversion, giữ dữ liệu sửa tay.
   - Lý do: tuân thủ rule 00/15/50 (ghi bằng EF, SP cho đọc). CORE cũng đã tách "Save không thay đổi kết quả nghiệp vụ" (§23.6).
   - **ADR-TA-01 — PO chấp nhận (TA-DEC-10)**: SP tính toán là read-side dài khoảng 5.000 dòng, dùng temp table, không có transaction. Kiểm thử bằng golden test SQL integration (§10).
3. **Tắt bằng cấu hình thay vì xóa** các nhánh không dùng nhưng có giá trị cho khách khác.
   - Tắt: OT5..OT10 khi không khai báo; giờ đêm khi không phát sinh.
   - Riêng ca gãy, ngày nhiều ca, InOutMode 3/4, ca dịch vụ: **không port** ở v1.
4. **Ánh xạ định danh**:

   | CORE | SHD |
   |---|---|
   | `int Index` | `Guid Id` (BaseEntity) |
   | `EmployeeATID` | `EmployeeId` (bảng mã chấm công máy ở §3.3) |
   | `CompanyIndex` | `LegalEntityId` |
   | `DepartmentIndex` | `OrgUnitId` |

5. **Phạm vi dữ liệu**: mọi SP nhận `@CurrentUserId` và lọc qua `fn_Hrm_AllowedLegalEntities(@CurrentUserId, @PermissionCode)`. Cơ chế này fail-closed, giống HRM.
6. **Bảng nguồn và hai thủ tục điều phối** (migration 0177, 0178; 2026-12-06):
   - Mỗi phase lấy dữ liệu nhân viên tách làm hai thủ tục: `sp_Ta_Timecard_Src_<Phase>` chỉ đọc dữ liệu thật vào một bảng tạm **nguồn**; `sp_Ta_Timecard_Calc_<Phase>` chỉ đọc bảng nguồn, bảng tạm làm việc và bảng cấu hình (`Ta_Shifts`, `Ta_LeaveTypes`, `Ta_LogRules`, `Ta_LateEarlyRules`, `Ta_OtScaleLines`, `Ta_LegalEntitySettings`).
   - Sáu cặp: Context (`#Emp`, `#DaySrc`), Allowance (`#LateEarlySrc`), Leave (`#LeaveSrc`), Mission (`#MissionSrc`), Logs (`#LogSrc`), OtIntervals (`#OtSrc`). Các phase tính còn lại (Periods, Timeline, Night, PeriodCalc, LateEarly, OtBuckets, HolidayCard, CardCount, Rounding, Finalize) không đổi.
   - `sp_Ta_Timecard_Calculate` (điều phối tính công thật) tạo bảng nguồn và gọi `Src_X` ngay trước `Calc_X`; tham số và result set giữ nguyên như §4.
   - `sp_Ta_Timecard_Simulate` (điều phối giả lập) dùng cùng bảng tạm và cùng thứ tự phase nhưng **không gọi `Src_*`**: tự điền bảng nguồn từ đầu vào JSON cho một nhân viên ảo, một ngày công danh nghĩa 2026-01-05 (Thứ Hai, không lễ), không kỳ công, không chi nhánh / đơn vị. `@DayKind` = `Required` / `Optional` / `Holiday`. Chỉ đọc, không ghi bảng thật, không đọc bảng nhân viên. Đầu vào sai, ca không thấy được hoặc thiếu `ta.setup.view` tại pháp nhân → trả result set rỗng (fail-closed). Giới hạn mỗi lần: 10 lần chấm, 3 dòng nghỉ, 2 công tác, 3 OT.
   - Ràng buộc: định nghĩa bảng tạm ở hai thủ tục điều phối phải giống hệt nhau, và kết quả giả lập phải bằng kết quả tính thật trên cùng đầu vào — `TaEngineSimulateParityTests` giữ cả hai. Sửa một phase `Calc_*` là sửa cho cả tính công và giả lập.

### 2.1 Delta so với CORE (bắt buộc làm)

| # | Delta | Lý do / nguồn |
|---|---|---|
| D1 | Thêm tầng lịch **LegalEntity** và **Branch** vào resolver | Khảo sát mục 1 |
| D2 | **Ngày lễ**: CORE gán cứng `IsHoliday = 0` (SQL dòng 152–156). SHD lấy từ `BusinessCalendarHoliday` theo pháp nhân | Xác minh SQL |
| D3 | Log thống nhất nhiều nguồn; thay cờ `Suggest` bằng `Status` | Khảo sát mục 4; SQL dòng 2445 |
| D4 | Đơn **vào trễ/ra sớm** dời mốc tính trễ/sớm. CORE không đọc `TA_LateInEarlyOut` | Xác minh SQL |
| D5 | Lưu **đủ OT1..OT10**. CORE chỉ lưu OT1..OT8 nhưng `TotalOT` cộng cả OT9 và OT10 | SQL dòng 5955–5968 |
| D6 | **Upsert** bảng công. CORE chỉ update dòng đã có | SQL dòng 5976 |
| D7 | Khung giờ đêm, kỳ công, khóa kỳ **theo pháp nhân**. CORE dùng `TA_Rules_Global` chung | Khảo sát mục 10, 13 |
| D8 | Quy công thêm chế độ **theo ngưỡng** | Khảo sát mục 11 |
| D9 | OT tách **trả tiền / nghỉ bù** theo đơn; ghi sổ nghỉ bù | Khảo sát mục 9 |
| D10 | Loại nghỉ có `PayType = SocialInsurance` (BHXH chi trả): không tính vắng, không tính lương công ty | Khảo sát mục 6 |
| D11 | Dữ liệu sửa tay lưu riêng, **không bị ghi đè** khi tính lại | Khảo sát mục 13 |
| D12 | Công tác cuối tuần: **không đổi engine**. HR gán ca "Công tác cuối tuần" (period `Required = 1`) qua đổi ca theo ngày; v1.1 gợi ý tự gán khi duyệt đơn | Quyết định PO 2026-12-03 |

---

## 3. Mô hình dữ liệu

Tiền tố bảng `Ta_`, SP `sp_Ta_{Resource}_{Action}`. Mọi entity mutable kế thừa `BaseEntity` (Id Guid, CreatedAtUtc, UpdatedAtUtc, RowVersion). Mọi bảng cấu hình có `LegalEntityId` (null = dùng chung toàn hệ thống), `IsActive`, `CreatedBy/UpdatedBy`.

### 3.1 Cấu hình quy tắc (thay `TA_Rules_*`)

| Bảng | Thay cho CORE | Cột chính |
|---|---|---|
| `Ta_LegalEntitySettings` | `TA_Rules_Global` | `LegalEntityId` (unique); `NightStart` (mặc định 22:00), `NightEnd` (06:00); `PeriodStartDay` (1 = tháng dương lịch, 26 = kỳ lệch); `CompOffEnabled`; `CompOffExpiryMonths` (0 = không hết hạn; v1 chỉ cảnh báo, chưa tự trừ — TA-DEC-02); `ConfirmationDays` (số ngày NV xác nhận công; quá hạn tự xác nhận — TA-DEC-07); `OtLateRegistrationDays` (số ngày được đăng ký OT sau khi làm; 0 = phải đăng ký trước — TA-DEC-09); `DefaultCalendarId` |
| `Ta_LogRules` | `TA_Rules_TimeLog` | `Code`, `Name`, `BeforeTimeInMin`, `AfterTimeInMin`, `BeforeTimeOutMin`, `AfterTimeOutMin`, `RejectDuplicateWithinMin` |
| `Ta_LateEarlyRules` | `TA_Rules_AllowTimeInOut` | `AllowLateInMin`, `AllowEarlyOutMin`, `BasedOnShiftEndPoints`, `ApplyOnHoliday` |
| `Ta_GeneralRules` | `TA_Rules_General` | Làm tròn: `WorkingRoundingMin`, `WorkingRoundingFormula` (0 ceil / 1 round / 2 floor), `CardCountDecimals`, `CardCountFormula`, `HalfCardCountRounding`. OT: `OtMinimumMin`, `OtBlockMin`, `OtRoundingFormula`. Quy công: `CardCountMode` (§3.1.1), `CardCountThresholdsJson`. `CardCountIfMissingLog` |
| `Ta_OtScaleSets` + `Ta_OtScaleLines` | `TA_Rules_OTScales` | Bộ hệ số. Mỗi line gồm `OtIndex` (1..10), `Name`, `DayType` (Workday/Weekend/Holiday), `IsNight`, `RatePercent` |

#### 3.1.1 `CardCountMode`

| Giá trị | Ý nghĩa |
|---|---|
| `Ratio` | Công = phút công nhận / phút chuẩn × `ShiftCardCount` (mặc định CORE) |
| `HalfStep` | Như `Ratio` rồi làm tròn về bậc 0,5 |
| `Threshold` | Bậc theo ngưỡng, ví dụ `[{"minMinutes":420,"card":1},{"minMinutes":210,"card":0.5}]` (D8) |
| `PresenceFixed` | Có log hợp lệ hoặc nghỉ/công tác thì đủ `ShiftCardCount` |

Mọi chế độ đều bị giới hạn bởi `ShiftCardCount`.

### 3.2 Ca & lịch

| Bảng | Thay cho CORE | Cột chính / ghi chú |
|---|---|---|
| `Ta_Shifts` | `TA_Shift` | `Code`, `Name`, `ShiftCardCount`, `TheoryNonOTMin` (tính từ period), `LogRuleId`, `LateEarlyRuleId`, `GeneralRuleId`, `OtScaleSetId`, `IsAttendanceExempt` (ca không cần chấm công) |
| `Ta_ShiftPeriods` | `TA_ShiftPeriod` | `ShiftId`, `Seq`, `StartOffsetMin`, `EndOffsetMin` (phút tính từ 00:00 ngày công, cho phép > 1440 với ca qua đêm; thay quy ước ngày giả 2000-01-01/02), `IsWorking` (WorkingHour), `UseForCardCount`, `IsRequired`, `OtIndex` (0 = NonOT), `AutoApproveOt` |
| `Ta_DailyPatterns` | `TA_DailyShift` + `TA_DailyShiftDetail` | `Code`, `Name`, `ShiftId` (null = ngày off), `RequiredOneShift`. v1 chỉ **1 ca/ngày** (khảo sát mục 2) nên gộp bảng Detail |
| `Ta_WeeklyPatterns` | `TA_WeeklyShift` | `MonPatternId` … `SunPatternId` (sửa lỗi tên cột `Web` của CORE) |
| `Ta_ScheduleAssignments` | `TA_EmployeeShift` + `TA_DepartmentShift` + default | `ScopeType` (`Employee` / `OrgUnit` / `Branch` / `LegalEntity` / `Global`), `ScopeId`, `WeeklyPatternId`, `EffectiveFrom`, `EffectiveTo`. Gộp 1 bảng; độ ưu tiên ở §4.1 |
| `Ta_DailyOverrides` | `TA_EmployeeSpecialShift` | `EmployeeId`, `WorkDate` (unique), `DailyPatternId`, `Source` (`Manual` / `Import` / `MissionWeekend`), `Reason`. Rule tùy chọn để ghi đè ca. **Không** có ca gãy |

Validation:
- Period trong một ca không chồng lấn và `End > Start`.
- Mỗi ca có ít nhất 1 period `IsWorking = 1 AND OtIndex = 0`.
- Muốn có OT giờ trưa thì khai báo khoảng trưa là period `IsWorking = 1, UseForCardCount = 0, OtIndex > 0` (xác minh SQL điểm 1). Hiện **cảnh báo** trên UI khi khai báo kiểu này.
- `Ta_ScheduleAssignments` cùng `(ScopeType, ScopeId)` không chồng khoảng hiệu lực.

### 3.3 Log chấm công

| Bảng | Cột chính |
|---|---|
| `Ta_EmployeeTimeProfiles` | `EmployeeId` (unique); `AttendanceCode` (mã trên máy chấm công, unique theo `LegalEntityId`); `MobileCheckInAllowed`; `WebCheckInAllowed`; `IsAttendanceExempt` |
| `Ta_Devices` | `LegalEntityId`, `BranchId`, `Serial`, `Name`, `ApiKeyHash` (cho API push), `IsActive` |
| `Ta_CheckInLocations` | `LegalEntityId`, `BranchId`, `Name`, `Latitude`, `Longitude`, `RadiusMeters`, `WifiBssidsJson` (TA-DEC-06) |
| `Ta_AttendanceLogs` | `EmployeeId`, `LegalEntityId`, `LogTime` (giờ địa phương của pháp nhân, cắt về phút), `Source` (`Device` / `Mobile` / `Web` / `Import` / `Explanation`), `DeviceId`, `Latitude`, `Longitude`, `WifiBssid`, `CheckInLocationId`, `IsOutOfZone`, `PhotoDocumentId`, `ImportBatchId`, `ExplanationId`, `Status` (`Active` / `Voided`), `VoidReason`. Index `(EmployeeId, LogTime)` |

Log **không sửa, không xóa**. Muốn bỏ thì chuyển sang `Voided` (có audit). Engine chỉ đọc `Status = Active` (D3).

**Máy chấm công (TA-DEC-05):** v1 nhận log bằng **import file** xuất từ phần mềm máy, và mở sẵn **API push** (`POST logs/device-push`, xác thực bằng API key theo thiết bị) để middleware hoặc máy đẩy log về sau. Chưa viết connector theo hãng máy.

**Mobile check-in (TA-DEC-06)** kiểm tra cả GPS trong bán kính và Wi-Fi BSSID của `Ta_CheckInLocations`, và chụp ảnh khi check-in (lưu Document, `PhotoDocumentId`).
- Ngoài vùng **vẫn nhận log** nhưng gắn `IsOutOfZone = 1`, và bảng công ngày đó có `CalculationStatus = NeedsExplanation`.
- Log ngoài vùng vẫn được engine dùng. Cờ này chỉ để HR/quản lý rà soát; NV giải trình bằng `Ta_AttendanceExplanations` hoặc đơn công tác.
- Chi tiết UX (bắt buộc ảnh hay tùy chọn theo pháp nhân) quyết định ở gói mobile.

### 3.4 Đơn từ (có duyệt)

Mọi đơn có `EmployeeId`, `LegalEntityId`, `Status` (`Draft` / `Submitted` / `Approved` / `Rejected` / `Cancelled`), `WorkflowInstanceId`, `RowVersion`. Engine **chỉ đọc đơn `Approved`**, tương đương `Suggest IS NULL` của CORE.

| Bảng | Thay cho CORE | Cột chính |
|---|---|---|
| `Ta_LeaveTypes` | `TA_LeaveDay` | `Code`, `Name`, `PayType` (`Paid` / `Unpaid` / `SocialInsurance`, D10), `DeductBalance`, `AllowedUnits` (Day/HalfDay/Hour, flags), `RequiresAttachment`, `MaxDaysPerRequest` |
| `Ta_LeaveRequests` + `Ta_LeaveRequestIntervals` | `TA_EmployeeLeaveDay` | Đơn: `LeaveTypeId`, `Reason`, `AttachmentDocumentIds`. Interval: `WorkDate`, `Unit`, `HalfDaySession` (AM/PM), `StartAt`, `EndAt`, `Minutes` (tính lúc submit theo ca dự kiến) |
| `Ta_LeaveEntitlements` | — (mới, MVP) | `EmployeeId`, `LeaveTypeId`, `Year`, `Month` (null = cả năm), `Days`, `Note`. HR khai báo/import đầu năm và khi NV mới vào. Số dư = Σ Days − Σ đơn đã duyệt có `DeductBalance` |
| `Ta_MissionRequests` + `Ta_MissionRequestIntervals` | `HR_Mission` | `MissionKind` (`Domestic` / `Overseas` / `Wfh`), `Unit` (Hour/HalfDay/Day/MultiDay), `Location`, `CountryCode`, `Purpose`, `EstimatedCost`, `CurrencyCode`, `ContactName`, `ContactPhone`, `AttachmentDocumentIds`; interval như đơn nghỉ |
| `Ta_OtRequests` | `TA_EmployeeOTTheory` | `WorkDate`, `Mode` (`TimeRange` / `ByHour`), `StartAt`, `EndAt` (TimeRange), `BeforeNonOtHours`, `CenterNonOtHours`, `AfterNonOtHours` (ByHour), `Compensation` (`Pay` / `CompOff`; chỉ được chọn `CompOff` khi `CompOffEnabled`) |
| `Ta_LateEarlyRequests` | `TA_LateInEarlyOut` (CORE không dùng, D4) | `FromDate`, `ToDate`, `LateInMin`, `EarlyOutMin`, `ReasonType` (`ChildCare` / `Personal` / `Other`) |
| `Ta_AttendanceExplanations` | — (mới) | `WorkDate`, `MissingType` (In/Out/Both), `ProposedIn`, `ProposedOut`, `Reason`. **Khi duyệt** sinh `Ta_AttendanceLogs` với `Source = Explanation`; khi hủy thì void các log đó |
| `Ta_CompOffLedger` | — (mới, D9) | `EmployeeId`, `EntryDate`, `Minutes` (+ phát sinh / − sử dụng), `SourceType` (`Ot` / `LeaveUse` / `Adjust` / `Expire`), `SourceId`, `ExpireDate` (TBD chính sách) |

Duyệt đơn dùng **Workflow Engine FND-03** (`docs/20_WORKFLOW_AND_EVENT_FOUNDATION.md`). Duyệt xong phát event qua Outbox (`ta.leave_request.approved`, …) để kích hoạt tính lại (§5.2).

**Chuỗi duyệt cấu hình theo loại đơn (TA-DEC-04).**
- Mặc định: 1 cấp, người duyệt là quản lý trực tiếp (`ReportingManagerEmployeeId` của WorkAssignment chính).
- Mỗi loại đơn thêm được cấp theo điều kiện, ví dụ nghỉ > 3 ngày, công tác `Overseas`, OT > N giờ/tháng. Điều kiện khai báo trong definition của workflow.

**OT đăng ký sau khi làm (TA-DEC-09):** được phép nếu `WorkDate ≥ hôm nay − OtLateRegistrationDays` **và** kỳ chưa `Locked`. Vẫn phải duyệt.

### 3.5 Kỳ công & kết quả

| Bảng | Thay cho CORE | Cột chính |
|---|---|---|
| `Ta_TimecardPeriods` | — | `LegalEntityId`, `Code` (vd `2026-12`), `FromDate`, `ToDate`, `Status` (§5.1), `LockedAtUtc`, `LockedByUserId`. Unique `(LegalEntityId, Code)` |
| `Ta_TimecardDays` | `TA_TimeCardDate` | Khóa `(EmployeeId, WorkDate)` unique; `PeriodId`; `LegalEntityId`; `OrgUnitId`; `DailyPatternId`; `ShiftName`; `DayType` (Workday/Weekend/Holiday); `FirstIn`; `LastOut`; `LogPairsJson`; toàn bộ nhóm `DailyResult` của CORE (§15: Required/RawLog/Working/Leave/PaidLeave/UnpaidLeave/SocialInsuranceLeave/Mission/Absent/NonOT, Night/NightNonOT, RealLate/CalcLate/RealEarly/CalcEarly, OtReal/OtApproved, **Ot1..Ot10**, OtCompOffMin, các CardCount); `CalculationStatus`; `DebugNote`; `CalcRunId`; `CalculatedAtUtc` |
| `Ta_TimecardDayOverrides` | — (mới, D11) | `TimecardDayId`, `FieldName` (whitelist), `OverrideValue`, `Reason`, `CreatedBy/At`, `IsActive`. Giá trị hiệu lực = override ?? kết quả engine; tính lại **không** chạm bảng này |
| `Ta_TimecardConfirmations` | — | `PeriodId`, `EmployeeId`, `Status` (`Pending` / `Confirmed` / `Disputed`), `Comment`, `RespondedAtUtc` |
| `Ta_TimecardApprovals` | — | `PeriodId`, `OrgUnitId`, `WorkflowInstanceId`, `Status`, `CurrentStep`, `Comment`. **Duyệt nhiều cấp, cấu hình được (TA-DEC-03)**: mỗi OrgUnit có một đối tượng duyệt chạy qua workflow cấu hình (ví dụ trưởng phòng → giám đốc khối). Kỳ chỉ khóa được khi mọi OrgUnit đã `Approved` |
| `Ta_CalcRuns` | — | `Trigger` (`Nightly` / `RequestApproved` / `Manual`), `LegalEntityId`, `FromDate`, `ToDate`, `EmployeeCount`, `Status`, `DurationMs`, `ErrorJson`, `RequestedByUserId` |

Ngày lễ: dùng lại `BusinessCalendar` / `BusinessCalendarHoliday` / `BusinessCalendarAssignment` sẵn có (`Domain/Entities/System/SchedulingEntities.cs`). Lịch của pháp nhân lấy từ `Ta_LegalEntitySettings.DefaultCalendarId`.

---

## 4. Engine `sp_Ta_Timecard_Calculate`

```sql
@CurrentUserId uniqueidentifier,
@LegalEntityId uniqueidentifier,
@EmployeeIds   dbo.GuidList READONLY,   -- rỗng = toàn bộ NV của pháp nhân trong phạm vi
@FromDate date, @ToDate date,           -- tối đa 62 ngày / lần
@IsDebug bit = 0
```

Kết quả: result set 1 = `DailyResult`. Khi `@IsDebug = 1` trả thêm `LogPair`, `PeriodCalculation`, `LeaveInterval`, `MissionInterval`, `OtCalculation`, `RoundingResult`.

### 4.1 Port từng phase

| Phase CORE | Port | Thay đổi |
|---|---|---|
| P1 EmployeeList/DateRange/EmployeeDate | Có | Nguồn `Hrm_Employees` + `Hrm_Employments`, trạng thái hiệu lực `Probation` / `Active` / `OnLeave`. `IsBeforeJoinedDate` / `IsAfterStoppedDate` lấy từ ngày vào làm / ngày nghỉ việc của employment. **Holiday** lấy từ BusinessCalendar (D2) |
| WorkingInfo | Có | `Hrm_WorkAssignments` (IsPrimary, Effective*) → `OrgUnitId`, `BranchId` |
| Schedule resolver | Có + D1 | Thứ tự: **DailyOverride > Employee > OrgUnit > Branch > LegalEntity > Global** (OrgUnit > Branch — TA-DEC-01). Cùng tầng thì lấy `EffectiveFrom` mới nhất, rồi `UpdatedAtUtc` mới nhất. OrgUnit tra theo cây: lịch của OrgUnit cha áp cho con nếu con không khai báo (TBD xác nhận khi code TA-1) |
| P2 ShiftResult/PeriodResult | Có | Bỏ ca gãy, bỏ nhiều ca/ngày. Offset phút thay quy ước ngày giả |
| ShiftAllowTimeRule | Có + D4 | Cộng `LateInMin` / `EarlyOutMin` của `Ta_LateEarlyRequests` đã duyệt vào ngưỡng miễn trừ ngày đó |
| P3 Leave (+ HalfDay tables) | Có | Nguồn `Ta_LeaveRequestIntervals` (Approved). Thêm nhánh `SocialInsurance` (D10) |
| P3 Mission | Có | Nguồn `Ta_MissionRequestIntervals` (Approved). Giữ quy tắc chỉ cover period `Required + Working + NonOT` (D12) |
| P4 LogRule/LogWindow/RawLog/EffectiveLog/LogPair | Có | Nguồn `Ta_AttendanceLogs` (Active). Ghép **vào đầu / ra cuối**; bỏ InOutMode 3/4 và ca dịch vụ |
| P5 TimePoint/PeriodTimeline | **Giữ nguyên** | Ưu tiên Break > Leave > Mission > Working > Absent |
| Night | Có + D7 | Khung giờ đêm lấy từ `Ta_LegalEntitySettings` |
| P6 PeriodCalculation + invariant | Giữ nguyên | |
| Late/Early (Real/Calculated, tính lại sau Mission) | Giữ nguyên | |
| P7 OT | Có + D9 | Nguồn `Ta_OtRequests` (Approved). OT thực tế = đăng ký ∩ log ∩ OT period. Bỏ `SpecialShiftOT` (ca gãy). Phân bổ `OtIndex` theo `OtScaleSet` của ca và `DayType`. Tách `OtCompOffMin` theo `Compensation` |
| CardCount | Có + D8 | `CardCountMode` |
| General Rounding | Giữ nguyên | |
| Save | **Bỏ khỏi SP** | Application ghi (D5, D6, D11) |

### 4.2 Hiệu năng & mục tiêu

- Giữ cấu trúc của CORE: temp table theo phase, nonclustered index sau khi nạp, không dùng CTE, `lead()` một lần.
- Mục tiêu: **500 NV × 31 ngày < 60 giây** trên DB dev (NOT_VERIFIED, cần đo).
- Job đêm chạy theo lô 200 NV.

---

## 5. Vòng đời kỳ công

### 5.1 Trạng thái `Ta_TimecardPeriods`

```
Open ──(HR mở xác nhận)──▶ EmployeeConfirming ──(hết hạn / HR chuyển)──▶ ManagerApproving
  ▲                                                                            │
  └────────────(HR mở lại, có lý do)◀── Locked ◀──(HR khóa: mọi phòng ban Approved)┘
```

- `Open` / `EmployeeConfirming`: tính lại tự do; NV xác nhận hoặc khiếu nại ngày cụ thể. Sau `ConfirmationDays` ngày, các NV chưa phản hồi được **tự xác nhận** (job `SysTimer`, audit `AutoConfirmed`). Khiếu nại phải được HR xử lý xong mới chuyển kỳ.
- `ManagerApproving`: vẫn tính lại được, nhưng phòng ban nào đã duyệt thì bị **reset** về chờ duyệt khi dữ liệu thay đổi.
- `Locked`: **không** tính lại, **không** sửa tay, không duyệt đơn có ngày thuộc kỳ. Lỗi trả về `TA_PERIOD_LOCKED`. Mở lại cần quyền `ta.period.manage` và lý do (audit).

### 5.2 Kích hoạt tính công

| Trigger | Cách chạy |
|---|---|
| Hằng đêm | `SysTimer` chạy 02:00 theo giờ pháp nhân. Tính các ngày từ D-3 đến hôm qua, cho các kỳ chưa khóa |
| Đơn được duyệt hoặc hủy | Event Outbox → tính lại NV đó trong khoảng ngày của đơn |
| Log mới (import / giải trình) | Như trên, theo NV và ngày của log |
| HR bấm "Tính lại" | Theo NV / phòng ban / khoảng ngày; chạy nền; theo dõi qua `Ta_CalcRuns` |

Ghi kết quả:
- Upsert `Ta_TimecardDays` theo `(EmployeeId, WorkDate)`.
- Ngày có kết quả nhưng NV không còn hiệu lực thì xóa mềm.
- Bỏ qua kỳ `Locked`.

---

## 6. Phân quyền (rule 40)

| Mã quyền | Dùng cho |
|---|---|
| `ta.setup.view` / `ta.setup.manage` | Ca, period, mẫu ngày/tuần, rule, bộ hệ số OT, loại nghỉ, cài đặt pháp nhân |
| `ta.schedule.view` / `ta.schedule.edit` / `ta.schedule.import` | Gán lịch, đổi ca theo ngày |
| `ta.log.view` / `ta.log.create` / `ta.log.import` / `ta.log.export` / `ta.log.delete` (void) | Log chấm công, thiết bị |
| `ta.leave_request.view` / `.create` / `.approve` | Đơn nghỉ (HR tạo hộ) |
| `ta.mission_request.*`, `ta.ot_request.*`, `ta.late_early_request.*`, `ta.explanation.*` | Cùng bộ action `view` / `create` / `approve` |
| `ta.leave_balance.view` / `.edit` / `.import` | Quỹ phép, sổ nghỉ bù |
| `ta.timecard.view` / `.edit` (sửa tay) / `.approve` / `.export` / `.manage` (tính lại) | Bảng công |
| `ta.period.manage` | Mở/chuyển trạng thái/khóa/mở lại kỳ |

Tự phục vụ (`/api/v1/me/ta/...`, theo mẫu `MyWorkController`):
- NV xem lịch, log, đơn, bảng công **của chính mình**; tạo/hủy đơn; xác nhận công. Không cần quyền `ta.*`.
- Backend ép `EmployeeId` = NV gắn với user đăng nhập.
- Người duyệt được duyệt đơn theo phân công của workflow, không cần quyền `.approve` toàn cục. Quyền `.approve` là của HR duyệt thay.

**Che loại phép trên roster (2026-12-06, chỉ áp cho `/ta/schedule`)**: người xem roster (`ta.schedule.view`) thấy **sự có
mặt** của đơn nghỉ / công tác / OT / trễ sớm của nhân viên mình thấy được (loại đơn, giờ / buổi, trạng thái). Người
**không** có `ta.leave_request.view` ở pháp nhân của nhân viên chỉ thấy "Nghỉ phép": `LeaveTypeName` và `PayType` trả
NULL từ SQL (`sp_Ta_Schedule_RosterRequests_GetList`), không che ở giao diện. Lý do của đơn không trả cho ai trên
roster; xem trong ngăn chi tiết đơn theo quyền của nó.

---

## 7. API (rút gọn)

Route gốc `api/v1/ta`. Lỗi trả về `{code, message, errors, traceId}`. Update đều kèm `rowVersion` (409 khi lệch).

| Nhóm | Endpoint |
|---|---|
| Setup | `GET/POST/PUT/DELETE setup/{shifts\|daily-patterns\|weekly-patterns\|log-rules\|late-early-rules\|general-rules\|ot-scale-sets\|leave-types\|legal-entity-settings}`; `POST setup/shifts/{id}/simulate` (giả lập một ngày của ca, quyền `ta.setup.view`, chỉ đọc) |
| Lịch | `GET/POST/PUT/DELETE schedule/assignments`; `GET schedule/resolved?employeeId&from&to` (xem lịch đã resolve, dùng chung engine P1–P2); `POST schedule/daily-overrides/bulk`; `POST schedule/daily-overrides/import`; `GET schedule/roster` (mỗi ngày có thêm `requiredMinutes`), `GET schedule/roster/requests`, `GET schedule/roster/summary` (xem dưới) |
| Log | `GET logs`; `POST logs/import` (preview + commit); `POST logs/device-push` (API key thiết bị, TBD); `POST me/ta/check-in` (web/mobile); `POST logs/{id}/void` |
| Đơn | `GET/POST {leave\|mission\|ot\|late-early}-requests`, `explanations`; `POST .../{id}/submit\|cancel`; duyệt qua endpoint workflow chung |
| Quỹ | `GET leave-balances`; `POST leave-entitlements/import`; `GET comp-off-ledger` |
| Bảng công | `GET timecards?periodId&orgUnitId…` (lưới tháng); `GET timecards/{employeeId}/{date}?debug=true`; `POST timecards/recalculate`; `PUT timecards/{dayId}/overrides`; `GET timecards/export` (Excel tổng hợp tháng theo NV) |
| Lương (TA-DEC-08) | `GET payroll-feed?periodId` (chỉ kỳ `Locked`): tổng hợp tháng theo NV gồm công làm, phép có lương/không lương/BHXH, công tác, vắng, OT theo từng `OtIndex` kèm hệ số, nghỉ bù, trễ/sớm, giờ đêm. Cùng nội dung với file Excel; quyền `ta.timecard.export` |
| Kỳ | `GET/POST periods`; `POST periods/{id}/transition`; `POST periods/{id}/approvals/{approvalId}/approve\|reject`; `POST me/ta/periods/{id}/confirm\|dispute` |

**Roster tổng hợp (lịch, 2026-12-06)** — thiết kế `docs/superpowers/specs/2026-12-06-ta-roster-overlay-design.md`.
Cả hai endpoint chỉ đọc, policy `Permission:ta.schedule.view` (403 khi thiếu), không có API ghi mới: duyệt / từ chối / đổi
ca dùng đúng các API đơn và đổi ca hiện có.

- `GET schedule/roster/requests?employeeIds=…&fromDate&toDate` (≤ 100 nhân viên, ≤ 31 ngày) →
  `sp_Ta_Schedule_RosterRequests_GetList` (migration 0182). Một dòng / (đơn, ngày), chỉ đơn `Submitted` / `Approved` của
  nghỉ, công tác (mọi `MissionKind`), OT, trễ / sớm; không trả lý do, không có giải trình. Kèm cờ theo dòng: `CanDecide`,
  `DecideRoute` (`Hr` | `Me`), `DetailScope` (`hr` | `me` | NULL) — xét ở pháp nhân của **đơn**; hiện / che theo pháp nhân
  của **nhân viên** (che loại phép: §6). Phút nghỉ của ngày tính lại theo ca hiện tại (hàm 0181), không lấy phút đã chốt
  lúc gửi đơn. Trễ / sớm trải ra mọi ngày có giờ chuẩn trong khoảng (kể cả ngày lễ).
- `GET schedule/roster/summary?<cùng bộ lọc roster>` → `sp_Ta_Schedule_RosterSummary_Get` (0183): tổng theo ngày cho
  **cả tập đã lọc**, không theo trang (đổi trang không gọi lại). Ba tập: `EmployeeCount`, `TooLarge`, `MaxEmployees`; mỗi
  ngày `ScheduledCount`, `WorkingCount`, `OnLeaveSureCount`, `MissionCount`, `MaybeAbsentCount`, `OtApprovedMinutes`,
  `OtPendingMinutes`, `PlannedMinutes`, `PlannedMinutesAtRisk`; và số người theo mã ca. Tập lọc > 500 nhân viên →
  `TooLarge`, không đếm (đo 2026-12-06 trên lane DB, 500 × 31 ngày, mọi người có đơn nghỉ: lần đầu 1,6–1,8 s, nóng
  ~1,0–1,1 s; trần 500 giữ nguyên).
- `requiredMinutes` = đúng `RequiredMinutes` của bộ tính công (kể cả ngày lễ; 0 khi bộ tính công coi ngày đó không có hợp
  đồng). Phút nghỉ đã duyệt của ngày = `MIN(requiredMinutes, Σ phút các đơn)`.

**Sao chép và giả lập ca (thiết lập, 2026-12-06)**

- **Sao chép** ("Sao chép" trên dòng ca, quyền `ta.setup.manage`): mở ngăn kéo tạo ca điền sẵn từ ca nguồn (period, quy tắc, bộ hệ số OT, công của ca, phạm vi), mã để trống, tên thêm hậu tố "(bản sao)". Lưu bằng `POST setup/shifts` như tạo mới, không có endpoint riêng.
- **Giả lập** ("Giả lập" trên dòng ca, quyền `ta.setup.view`): `POST setup/shifts/{id}/simulate` gọi `sp_Ta_Timecard_Simulate` (§2 mục 6). Thân request: pháp nhân, loại ngày (`Required` / `Optional` / `Holiday`), lần chấm, nghỉ, công tác, OT đã duyệt, đơn trễ / sớm đã duyệt; mọi giờ là phút tính từ 00:00 của ngày công (0…2880, > 1440 = hôm sau). Trả dòng ngày công, các dòng OT, phút nghỉ bù quy đổi và hai bộ diễn giải (khung giờ của ca, đoạn thời gian).
  - Ca riêng chỉ giả lập trong pháp nhân của ca; ca dùng chung chọn pháp nhân trong danh sách người dùng thấy. Ca ngừng dùng vẫn giả lập được.
  - Lỗi: `TA_SIMULATION_INVALID_INPUT` (400, `errors` theo đường dẫn trường); `TA_SIMULATION_NOT_FOUND` (404: ca không thấy được, thiếu quyền tại pháp nhân, loại nghỉ không dùng được cho pháp nhân hoặc đơn vị đó).
  - Giả lập không ghi dữ liệu nào. Nó tính theo cấu hình ca và quy tắc đang lưu, nên chịu cùng giới hạn của engine (ví dụ A11: cửa sổ `LOG_STD` làm lần chấm vào 13:30 của ngày nghỉ buổi sáng thành `MissingIn`).

---

## 8. Màn hình (menu "Chấm công & Nghỉ phép")

| Nhóm | Màn hình |
|---|---|
| Hằng ngày | Bảng công tháng (lưới NV × ngày, chip trạng thái, click ô mở drawer chi tiết ngày có tab Debug cho HR); Log chấm công; Đơn chờ duyệt (gộp các loại đơn, thêm tab trong `/approvals`) |
| Tự phục vụ | Công của tôi (lịch + công + log); Tạo đơn; Số dư phép / nghỉ bù; Xác nhận công kỳ |
| Kỳ công | Danh sách kỳ theo pháp nhân; tiến độ xác nhận/duyệt; khóa/mở lại; xuất lương |
| Lịch | Gán lịch theo tầng; Đổi ca theo ngày (lưới, bulk, import) |
| Thiết lập | Ca & period (có timeline trực quan); Mẫu ngày/tuần; Quy tắc; Bộ hệ số OT; Loại nghỉ; Quỹ phép; Thiết bị; Cài đặt pháp nhân |

UI theo rule 20/25 và skills `erp-*`:
- HrmDataTable / BaseDataGrid, SideDrawer, quy tắc 2 hàng trên lưới.
- Ma trận viewport 1440×800 / 1280×540 / 900×600 / 375×812.

**Lịch làm việc → Bảng phân ca: roster tổng hợp (2026-12-06)**

- Năm chế độ xem trên URL `mode=` (nhớ lựa chọn gần nhất ở `localStorage` `shd.ta.roster.mode`, URL thắng; mặc định Lịch
  tổng hợp). Từ `2xl` là nút chọn, dưới `2xl` là ô chọn 160 px trong toolbar một hàng.

| Chế độ (`mode`) | Ô nhân viên × ngày | Dòng tổng mỗi ngày | Cột tổng mỗi người |
|---|---|---|---|
| Lịch tổng hợp (`overview`) | Ca + tối đa 3 dấu hiệu Phép · CT · OT · Trễ/sớm, quá 3 → "+N" | Số người đi làm | ngày làm · ngày phép |
| Bảng phân ca (`shifts`) | Ca; chỉ chế độ này nhập ca trên lưới | Số người theo ca | ngày làm · công (· lễ) |
| Ca & Phép & Công tác (`leave`) | Ca + phép (tên loại nếu được xem, buổi / giờ) + công tác | Đi làm | ngày phép · ngày công tác |
| Lịch tăng ca (`ot`) | Mỗi đơn OT: giờ, Trả lương / Nghỉ bù | Giờ OT đã duyệt (· chờ) | giờ OT đã duyệt (· chờ) |
| Giờ làm việc (`hours`) | Giờ chuẩn trừ phép đã duyệt ("8h"), phép chờ → "có thể −Xh", ngày lễ "Lễ" (0 giờ) | Tổng giờ kế hoạch (· có thể mất) | tổng giờ cả kỳ |

- Đơn đã duyệt vẽ nét liền, chờ duyệt nét đứt. Chú giải đổi theo chế độ. Nút "Đổi ca hàng loạt" / "Nhập đổi ca" ở đầu
  trang hiện ở mọi chế độ.
- Dòng tổng là hàng thứ hai, dính, trong `<thead>` của lưới; thu gọn được, nhớ ở `shd.ta.roster.summaryCollapsed`. Tính
  trên cả tập lọc; khi `TooLarge` hiện "Lọc hẹp hơn để xem tổng".
- Cột tổng mỗi người dính bên phải (148 px ở tuần, 72 px ở 2 tuần / tháng): một nhãn chính + tối đa một dòng phụ, chữ đầy
  đủ trong `title`. Ngày phép = Σ `MIN(1, phút phép đã duyệt / giờ chuẩn)` trên các ngày có giờ chuẩn, không phải lễ (hai
  số lẻ; nửa ngày = 0,5).
- Bấm ô mở ngăn ngày "dd/MM · Tên NV · Mã NV": khối Ca (nút "Đổi ca ngày này" — `ta.schedule.edit`, mở ngăn đổi ca điền
  sẵn), mỗi đơn một thẻ với "Xem đơn" (theo `DetailScope`, ẩn khi NULL) và "Duyệt" / "Từ chối" khi `CanDecide` (đường HR
  hoặc `me/ta/approvals` theo `DecideRoute`). Ngăn chi tiết đơn và hộp duyệt mở chồng lên ngăn ngày; xong thì làm mới
  roster, đơn và dòng tổng.

---

## 9. Kế hoạch triển khai (gói code)

| Gói | Nội dung | Phụ thuộc | Done khi |
|---|---|---|---|
| **TA-0** | ADR-TA-01; migration schema `Ta_*` (cấu hình, ca, lịch, log, đơn, kỳ, kết quả); seed quyền + menu registry | — | Migration idempotent; build và test 0 lỗi; SchemaDriftGuard pass sau khi chạy migration |
| **TA-1** | CRUD thiết lập + lịch + `schedule/resolved` + UI thiết lập | TA-0 | Resolver đúng 6 tầng (unit test); UI 4 viewport |
| **TA-2** | Log: import Excel, web check-in, void, danh sách; hồ sơ chấm công NV | TA-0 | Import preview/commit; log Voided không vào engine |
| **TA-3** | Port engine SP (chưa có đơn) + Application ghi kết quả + `Ta_CalcRuns` + màn bảng công đọc | TA-1, TA-2 | **Bộ golden test §10 pass**; đối chiếu số với CORE trên cùng input |
| **TA-4** | Đơn nghỉ / công tác / OT / trễ-sớm / giải trình + workflow + event tính lại; quỹ phép MVP; sổ nghỉ bù | TA-3 | Duyệt đơn → bảng công tự cập nhật |
| **TA-5** | Kỳ công: job đêm, sửa tay (override), NV xác nhận, QL duyệt, khóa kỳ, xuất lương | TA-4 | Kỳ `Locked` chặn mọi thay đổi (test bảo mật) |

### 9.1 Trạng thái TA-0 (2026-12-04): CODE XONG, CHƯA ÁP DB DEV

| Hạng mục | Kết quả |
|---|---|
| ADR | `docs/10_ADR.md` → ADR-013 (ADR-TA-01) |
| Schema | `database/migrations/20261204_0098_TaCoreSchema.sql`: 33 bảng `Ta_*`, 88 FK, CHECK cho status/enum/khoảng thời gian/JSON |
| Quyền & menu | `database/migrations/20261204_0099_TaCoreModulePermissionsAndRegistry.sql`: module `TA` (Id `E1000000-…-000000000060`), 34 quyền `ta.*` cấp cho ADMINISTRATORS, 7 feature `/ta/*` (Id `E1000000-…-00000000600x`) |
| Idempotent | Chạy **2 lần liên tiếp** trên DB tạm `ShdOneErp_TaScratch` (bảng phụ thuộc dạng stub), không lỗi; DB tạm đã xóa. **Chưa chạy trên `ShdOneErpDb`** |
| Constraint smoke | Threshold thiếu JSON, Global kèm ScopeId, period nghỉ có OT, OT ByHour = 0 → bị chặn; period qua đêm 22:00–06:00 (1320–1800) → hợp lệ |
| Build/test | Compile 0 lỗi. Test 1272/1274 pass; 2 lỗi **không thuộc TA**: `SchemaDriftGuard` (thiếu `Hrm_HrActionBatchDrafts` vì migration 0085 chưa áp) và `GeographyApiWiringTests` (do build ra thư mục artifacts riêng vì API đang chạy khóa file exe) |

Ghi chú thiết kế phát sinh khi code (bổ sung so với §3):
- Offset period cho phép tới 2.880 phút (ca qua đêm); period nghỉ (`IsWorking = 0`) không được mang `OtIndex` (khớp kết luận OT trưa ở survey §3).
- `Ta_ScheduleAssignments.LegalEntityId` bắt buộc khi khác `Global` để lọc phạm vi pháp nhân; chồng lấn hiệu lực và chồng lấn kỳ công do Application chặn.
- `Ta_CompOffLedger` có unique theo (SourceType, SourceId, EntryDate) cho nguồn `Ot`/`LeaveUse`, chống ghi trùng khi tính lại.
- `Ta_TimecardDayOverrides` chỉ có tối đa 1 override đang hiệu lực cho mỗi trường (filtered unique).
- Kiểu bảng `dbo.GuidList` cho tham số engine để sang TA-3.

Tuân thủ:
- Không commit tự động.
- Không chạy migration trên DB dev dùng chung khi chưa được phép.
- Bug theo rule 30.

### 9.2 Trạng thái TA-1 (2026-12-04): CODE XONG, CHƯA ÁP DB DEV

| Hạng mục | Kết quả |
|---|---|
| Domain + EF | `Domain/Entities/Ta/*` (cấu hình, ca + period, mẫu ngày/tuần, loại nghỉ, cài đặt pháp nhân, gán lịch, đổi ca ngày); quy tắc nghiệp vụ nằm ở entity (chồng lấn period, cờ period nghỉ, OT cần bộ hệ số, ngưỡng quy công tăng dần, trùng mức OT, trừ quỹ chỉ khi Paid). Mapping `Infrastructure/Persistence/Configurations/TaConfigurations.cs` |
| SP đọc | `database/migrations/20261204_0100_TaSetupScheduleReadProcedures.sql`: 9 SP danh mục, 2 SP phân trang lịch, `fn_Ta_CanSee`, `fn_Ta_ResolveSchedule` (inline TVF, ≤ 1000 ngày), `sp_Ta_Schedule_GetResolved` (≤ 62 ngày, lọc quyền `ta.schedule.view`) |
| Ghi | `TaSetupWriteService` (quyền `ta.setup.manage` theo phạm vi; mục chung cần quyền toàn cục), `TaScheduleWriteService` (`ta.schedule.edit`; bulk ≤ 200 NV × ≤ 62 ngày); validator FluentValidation |
| API | `api/v1/ta/setup/*` (`TaSetupController`), `api/v1/ta/schedule/*` (`TaScheduleController`: assignments, daily-overrides, daily-overrides/bulk, resolved) |
| Test | 25 unit test (`TaSetupScheduleTests`) + 2 SQL integration (`TaScheduleResolveSqlIntegrationTests`: đủ 6 tầng, đơn vị kế thừa tổ tiên, lễ/làm bù, chặn quyền) — pass trên DB tạm có đủ 101 migration. `SchemaDriftGuard` pass trên DB tạm |
| UI | `frontend/src/features/ta`: `/ta/setup` (8 danh mục + cài đặt pháp nhân; editor period ca, dòng hệ số OT, bậc quy công) và `/ta/schedule` (gán lịch, đổi ca ngày + bulk, lịch nhân viên dạng tháng / danh sách trên mobile). Menu "Chấm công (TA)" trong rail HRM. `tsc` 0 lỗi, vitest 64/64 (33 test TA mới). Đã kiểm tra trực quan 1440×800 / 1280×540 / 900×600 / 375×812 trên DB dev: không cuộn ngang trang ở mọi tab và drawer chính (2026-12-05) |
| DB dev | 2026-12-05: đã áp migration 0080–0086 + 0098–0100 lên `ShdOneErpDb` (theo yêu cầu PO; có bản sao lưu `ShdOneErpDb_before_TA1_20261205.bak` trong thư mục Backup mặc định của SQL Server). Đã nạp cấu hình TA mẫu (LOG_STD, LE_10, LE_CORP_15, GR_RATIO, GR_TH, OT_VN, ca HC/DEM, D_HC/D_OFF/D_DEM, W_T2T6/W_T2T7, AL/UL/SI, gán lịch Global + SHD_CORP). Test backend trên DB dev 1300/1301 (lỗi còn lại là `GeographyApiWiringTests` do build ra thư mục riêng) |

Quyết định chốt khi code TA-1:
- **Gán lịch theo đơn vị kế thừa xuống cây**: NV ở phòng con nhận lịch của đơn vị tổ tiên gần nhất có gán; đơn vị gần hơn thắng. Thứ tự tầng: Đổi ca ngày > Nhân viên > Đơn vị > Chi nhánh > Pháp nhân > Toàn hệ thống; cùng tầng thì `EffectiveFrom` mới nhất thắng.
- **Lịch ngày lễ**: `Ta_LegalEntitySettings.DefaultCalendarId` > lịch gán Chi nhánh > Khối/BU > Pháp nhân > lịch mặc định hệ thống. Ngày làm bù (`IsWorkingDay = 1`) không phải Holiday.
- **Tự đóng gán lịch cũ**: tạo gán lịch không có ngày kết thúc khi đang có gán mở cùng đối tượng → gán cũ tự kết thúc tại (ngày bắt đầu mới − 1). Trường hợp chồng lấn khác bị chặn (`SCHEDULE_OVERLAP`).
- **Xóa cứng** gán lịch và đổi ca ngày (chưa có dữ liệu công phụ thuộc). Chặn sửa/xóa trong kỳ đã khóa để sang **TA-5**.
- **"Giờ ca" chỉ tính giờ chuẩn** (PO chốt 2026-12-05): Start/End của ca, mẫu ngày và lịch resolve lấy theo các period không phải OT (`OtIndex = 0`); ca chỉ có period OT thì lấy toàn bộ. Migration `20261205_0101_TaShiftRangeExcludesOt.sql` (đã áp DB dev).
- **Công lễ** (PO chốt 2026-12-05): ngày lễ mà ca xếp cho ngày đó **có định nghĩa giờ công / ngày công** thì vẫn tính công (công lễ) và cộng vào tổng công chuẩn; ngày lễ rơi vào ngày nghỉ theo lịch (không có ca) thì không có công lễ. Đã áp dụng cho tổng của "Bảng phân ca" (`rosterRowTotals`) và "Lịch nhân viên" (`summarizeResolvedDays`), dùng chung hàm `holidayShiftCards` (`frontend/src/features/ta/utils/schedule.ts`). **Engine tính công (TA-3) phải áp cùng quy tắc** khi quy công ngày lễ.
- **Import Excel đổi ca** để sau (TA-2 dùng chung khung import); TA-1 có bulk theo danh sách NV × khoảng ngày × thứ trong tuần.

### 9.3 Rà soát backend TA-1 theo `.claude/rules` (2026-12-05)

| Rule | Kết quả rà soát | Xử lý |
|---|---|---|
| 00 / 50 — tách ghi (EF) và đọc (SP) | Đạt: mọi GET đi qua `ISpExecutor`; ghi qua EF | — |
| 50 DON'T 1 — không logic trong controller | `TaScheduleController.GetResolved` tự kiểm tra nhân viên / khoảng ngày | Chuyển sang `TaResolvedScheduleQueryValidator`; controller chỉ còn gọi service |
| 15 — SP phân trang có `@SortBy` / `@SortOrder` whitelist | 2 SP phân trang lịch thiếu tham số sắp xếp | Migration `20261205_0102_TaSchedulePagedSorting.sql` (CASE whitelist, không dynamic SQL); DTO + read service truyền `SortBy` / `SortOrder` |
| 10 — migration bất biến | Đạt: thay đổi sau khi áp dev đều là file mới (0101, 0102) | — |
| 40 — quyền | Đạt: policy trên từng action + kiểm tra fail-closed ở service theo pháp nhân; mục dùng chung cần quyền Global. `ta.schedule.edit` gồm cả tạo/xóa theo §6 đã duyệt; `ta.schedule.import` để riêng cho import Excel | Thêm test: sửa/xóa gán lịch không quyền, gán Global không có quyền Global, bulk có NV thuộc pháp nhân không có quyền |
| 50 DO 4 — rowversion | Đạt ở mọi sửa/xóa/đổi trạng thái. `rowVersion` trên query string có thể bị đổi `+` thành khoảng trắng | `TaRowVersion.Check` chấp nhận cả hai |
| 50 DO 5 — lỗi chuẩn | Tranh chấp tạo trùng mã / lưu cài đặt lần đầu / đổi ca cùng ngày rơi vào unique index → trả 500 | Bắt `DbUpdateException` trùng khóa → `DUPLICATE_CODE` / `CONCURRENCY_CONFLICT` (409) |
| Toàn vẹn dữ liệu | Kích hoạt lại ca / mẫu ngày / mẫu tuần không kiểm tra mục tham chiếu → có thể tạo ca đang dùng trỏ tới rule đã ngừng | `FindBrokenReferencesAsync` chặn khi kích hoạt (kể cả mức OT đã bị bỏ khỏi bộ hệ số) |
| Toàn vẹn dữ liệu | Bulk đổi ca đè lên dòng có sẵn nhưng giữ nguồn cũ (vd. `Import`) | Cập nhật luôn nguồn theo thao tác mới |
| Thời gian | "Hôm nay" khi kiểm tra phụ thuộc lấy theo UTC (lệch 7 giờ) | `TaClock.Today()` theo giờ Việt Nam |
| Thiếu validator | `UpdateTaDailyOverrideRequest`, `SaveTaLegalEntitySettingRequest`, `ChangeTaStatusRequest`, 3 query | Bổ sung FluentValidation |
| Audit | Đạt: `AuditSaveChangesInterceptor` tự ghi Insert / Update / HardDelete kèm giá trị cũ cho mọi entity TA | — |

Rà soát và nâng cấp UI/UX theo rule 20 / 25 (2026-12-05) — `frontend/src/features/ta`:
- Tên nhân viên dùng `EmployeeNameTag`; mọi ô trạng thái dùng `StatusBadge` có tông màu (nguồn đổi ca, tầng gán lịch, loại ngày, hình thức hưởng lương…). Gán lịch có cột **Trạng thái** (Đang hiệu lực / Sắp hiệu lực / Đã kết thúc).
- Toolbar một hàng, bộ lọc đang áp hiện thành chip cùng hàng (`InlineFilterChips`) kèm "Xoá tất cả"; ô nhập / nút theo `controlSize.ts`; form dùng `FORM_GRID` / `FORM_SECTION`.
- Đủ 6 trạng thái: skeleton đúng hình lịch, trống có CTA, lỗi có thử lại, 403 nêu rõ không có quyền, 409 có "Tải lại mới nhất" ở mọi form sửa và ở hộp xác nhận xóa / ngừng dùng. Chỉ `CONCURRENCY_CONFLICT` mới coi là xung đột phiên bản (lỗi nghiệp vụ 409 như `HAS_DEPENDENT_RECORDS`, `DUPLICATE_CODE` hiển thị đúng nội dung).
- Ca: thanh timeline 0–24h / 0–48h (làm việc / nghỉ / OT), tổng giờ ca – giờ công chuẩn – nghỉ – OT tính trực tiếp, "Thêm khoảng" điền sẵn giờ bắt đầu.
- Lịch nhân viên: chọn tháng tiếng Việt, đánh dấu hôm nay, bấm ngày xem chi tiết (ca, giờ, công, tầng gán lịch, lý do đổi ca, tên lễ); mobile chuyển dạng danh sách.
- Kiểm tra trực quan 4 viewport + dark mode trên DB dev: không cuộn ngang trang; 1280×540 thấy 9 dòng lưới. `tsc` 0 lỗi, vitest 266/266 cho TA + hrm-setup + layout + components/common (TA 68 test).
- Sắp xếp phía server cho 2 lưới Gán lịch và Đổi ca: bấm tiêu đề cột → tăng dần → giảm dần → bỏ sắp xếp, trạng thái giữ trên URL (`sort`, `dir`). `DataGrid` dùng chung có thêm prop tùy chọn `onSortChange` (nhận cả lúc bỏ sắp xếp; màn cũ dùng `onSort` không đổi hành vi). Cột không có cột tương ứng ở SP (Trạng thái hiệu lực, Ghi chú, Lý do) tắt sắp xếp để tránh sắp xếp chỉ trong một trang.

Bảng phân ca dạng roster (bổ sung theo yêu cầu PO 2026-12-05):
- API `GET api/v1/ta/schedule/roster` (quyền `ta.schedule.view`): mỗi dòng 1 nhân viên, mỗi ngày trong khoảng là 1 ô lịch đã resolve; phân trang **theo nhân viên**; lọc pháp nhân / chi nhánh / đơn vị (gồm đơn vị con) / từ khóa; sắp xếp `EmployeeCode` | `EmployeeName` | `OrgUnitName`; tối đa 31 ngày.
- Migration `20261205_0103_TaScheduleRoster.sql` → `sp_Ta_Schedule_Roster_GetPaged` (dùng lại `fn_Ta_ResolveSchedule`; các ngày trả trong cột `DaysJson`). Nhân viên được liệt kê: chưa xóa và có hợp đồng lao động giao với khoảng ngày. Đo trên DB dev: 50 nhân viên × 31 ngày ≈ 170 ms.
- Test: SQL integration (phân trang theo nhân viên, đổi ca ngày thắng lịch pháp nhân, lọc khối cha lấy cả phòng con, loại nhân viên đã nghỉ, chặn theo quyền, quá 31 ngày trả rỗng) + validator.
- UI: tab **"Bảng phân ca"** (mặc định của `/ta/schedule`) — dòng = nhân viên, cột = ngày. Xem Tuần / 2 tuần / Tháng; cột nhân viên dính trái, cột tổng (số ngày có ca · tổng công, gồm công lễ — hiện riêng "lễ N") dính phải từ `lg`; mỗi mã ca một màu cố định; đánh dấu hôm nay, cuối tuần, ngày lễ, làm bù, ô đã đổi ca, chưa gán lịch, chưa có hợp đồng. Chế độ Tháng dùng nhãn ca rút gọn (GV_CA_NGAY → GVCN), chú giải hiện kèm mã đầy đủ. Bấm ô → chi tiết; có quyền `ta.schedule.edit` thì có "Đổi ca ngày này" (mở form đổi ca điền sẵn 1 nhân viên × 1 ngày).
- Trải nghiệm kiểu Excel đồng bộ với `DataGrid` dùng chung: cột số dòng `#` (từ `md`), huy hiệu chữ cột A, B, C… ở tiêu đề (A = nhân viên, B… = ngày, cột cuối = tổng; dùng chung `getColumnLetter`), tooltip cùng định dạng — tiêu đề: `D: Thứ 4, 09/12/2026 / Chỉ xem`; ô: `D3: Thứ 4, 09/12/2026 / Giá trị: VP_EDU — … · 08:30 – 17:30 · 1 công / Nguồn lịch: … / Bấm để xem chi tiết`. Chưa có: chọn ô bằng bàn phím, Ctrl+C sao chép vùng, thanh công thức.
- Đã kiểm tra 4 viewport + dark mode trên DB dev (không cuộn ngang trang; 1280×540 thấy 10 dòng). `tsc` 0 lỗi; vitest 313/313 (TA + hrm-setup + layout + components/common).

Tồn tại đã biết (chưa xử lý, đề xuất gộp vào TA-5 cùng khóa kỳ):
- Hai người cùng tạo gán lịch cho một đối tượng trong cùng tích tắc có thể sinh 2 khoảng chồng lấn (kiểm tra ở tầng ứng dụng, DB chưa có ràng buộc). Bộ resolve vẫn cho kết quả xác định (ngày hiệu lực mới nhất thắng).
- Bulk đổi ca tối đa 200 NV × 62 ngày ghi trong một giao dịch và sinh số dòng audit tương ứng.
- Cập nhật 2026-12-05 (T37): cả hai mục trên đã xử lý — tạo / sửa gán lịch khóa theo đối tượng (`sp_getapplock`; người sau nhận `SCHEDULE_OVERLAP`, hết thời gian chờ khóa nhận `CONCURRENCY_CONFLICT`); bulk và import đổi ca ghi theo khối ≤ 1.000 ngày. Mặc định "lưu một phần" khi xung đột: xem 9.7.

### 9.4 TA-2 — Mặc định đã áp dụng (2026-12-05, TBD – chờ PO)

Các mục 9.4–9.7 ghi những gì bản build TA core áp dụng mặc định khi chưa có quyết định PO (nguồn: mục `## Result` của từng ticket trong `.scratch/ta-core/issues/`). Quyết định PO đã chốt (A1, Q-HOL-1 / A5 công lễ + OT lễ, Q-COMP-1 / A4 nghỉ bù × hệ số, A7 thiếu log) nằm ở `docs/wiki/ta-business-decisions.md`, không thuộc danh sách này. Mục ghi **Cần PO trả lời** là mục wiki đang hỏi PO.

- **Q-PERM-1** — Hồ sơ chấm công nhân viên sửa bằng quyền `ta.log.create` — T04.
- **Q-PERM-1** — Máy chấm công quản lý bằng `ta.log.create`, xem bằng `ta.log.view`; mỗi lần push ≤ 1.000 log và 1 MB; pháp nhân của máy cố định khi tạo — T08.
- **Q-LOGSRC** — Nguồn log mới `Manual`, hiển thị "HR nhập tay" (migration 0117); log nhập tay có ngày sau hôm nay (giờ Việt Nam) bị từ chối `LOG_TIME_IN_FUTURE` — T05.
- **Q-PERM-2** — Nhóm đang giữ `ta.log.view` / `ta.log.create` khi chạy 0117 được cấp thêm `hrm.employee.view` (một lần); nhóm tạo sau phải được quản trị cấp — T05.
- **Q-IMPORT** — Import log chỉ theo mẫu hệ thống (`Mã chấm công *`, `Thời gian *`, xlsx/csv), ≤ 10.000 dòng và 5 MB; bỏ qua dòng sau hôm nay hoặc ngoài thời gian có hợp đồng; mẫu theo hãng máy để sau — T06.
- **Q-WEB** — Web check-in không giới hạn mạng / IP, chỉ theo cờ `WebCheckInAllowed` của hồ sơ (không có hồ sơ = từ chối) — T07.
- **Xuất log** — Tối đa 20.000 dòng, vượt thì từ chối `EXPORT_TOO_LARGE` (không cắt bớt); bắt buộc từ ngày – đến ngày; thứ tự cố định; nhóm cần được cấp `ta.log.export` (không có migration cấp quyền) — T09.
- **Import đổi ca** — Giới hạn như bulk (≤ 200 NV, ≤ 62 ngày liên tiếp, 5 MB); không kiểm tra ngày hợp đồng hay ngày quá khứ; lý do trống xóa lý do cũ của ngày bị ghi đè — T10.
- **Import đổi ca** — NV ngoài phạm vi import của người gọi báo "không tìm thấy" (không trả tên / pháp nhân) thay vì "không có quyền" — T10.

### 9.5 TA-3 — Mặc định đã áp dụng (2026-12-05, TBD – chờ PO)

- **Q-CORE** — Đối chiếu CORE: **NOT_VERIFIED**; chưa có lần chạy tham chiếu của engine cũ, bộ golden §10 là bằng chứng cho tới khi PO cung cấp dữ liệu — T11.
- **A13 / A14 / A18 / A31** — Ngày không bắt buộc có `RequiredMinutes` / `ShiftCardCount` = 0; `DayType` lưu theo hàm (NULL ⇒ Workday), OT coi `RequiredOneShift = 0` là Weekend; NV không có dòng hợp đồng coi như đang làm; thiếu rule tham chiếu thì dùng mặc định (log 120/240/240/360, không châm chước, không làm tròn, Ratio 3 số lẻ) — T11.
- **A19** — Engine kiểm `ta.timecard.view` nên tính lại cần cả manage và view; lần chạy do hệ thống kích hoạt (đêm / sự kiện) chạy bằng user dịch vụ `svc-ta-calc` (migration 0136); engine fail-closed khi user NULL — T11, T17.
- **A3** — Trễ / sớm: `BasedOnShiftEndPoints = 1` trừ ngưỡng miễn một lần mỗi ngày, `= 0` trừ theo từng period — T12.
- **Trùng log** — Engine áp `RejectDuplicateWithinMinutes`: log cách giờ vào ≤ N phút là cùng lần chấm, không làm giờ ra (`0` = hành vi cũ; không có rule = 1) — T12.
- **A8 / A22 / A25 / A28** — Quy công: HalfStep = Ratio làm tròn nửa công; Threshold đọc phút quy công (phút làm trên period quy công + phút châm chước), bậc là công tuyệt đối; PresenceFixed cần cặp vào/ra hợp lệ có giờ làm trên period thường; mọi chế độ không vượt công của ca — T13.
- **A15** — Miễn chấm công (ca hoặc hồ sơ): đủ giờ, đủ công, không đọc log, trạng thái `Exempt`; hiện diện giả lập cũng được giờ đêm (ca đêm miễn chấm công → Night 480) — T13, T14.
- **Q-HOL-3** — Công lễ: cột riêng `HolidayCardCount`, cộng vào công được hưởng (bảng công hiện cột riêng và trong "Công được hưởng") — T15, T16.
- **A17** — Cờ ApplyOnHoliday bỏ qua ở v1: ngày lễ không có trễ / sớm — T15.
- **Q-HOL-2 (phần ngày làm việc)** — Được công lễ khi có hợp đồng hiệu lực ngày đó, kể cả thử việc; mẫu ngày không bắt buộc trên ngày lễ vẫn có công lễ — T15. **Cần PO trả lời (ảnh hưởng lương).**

### 9.6 TA-4 — Mặc định đã áp dụng (2026-12-05, TBD – chờ PO)

- **Q-APPR-1** — Người gửi không có quản lý trực tiếp (hoặc quản lý không có tài khoản) → chuyển cho người giữ quyền duyệt của loại đơn trong pháp nhân — T19.
- **Q-APPR-3** — Không có ủy quyền / người duyệt thay ở v1; HR quyết thay — T19.
- **Q-LEAVE-1** — NV hủy khi đơn đang chờ, sau khi duyệt chỉ trước ngày đầu tiên; còn lại HR hủy (cần quyền duyệt và lý do); cho phép ngày quá khứ khi kỳ chưa khóa. Áp chung cho công tác, OT (ngày đầu = ngày làm việc), trễ-sớm; NV không hủy được giải trình đã duyệt, HR hủy được — T19, T22, T24, T27, T28.
- **Q-LEAVE-2** — Nửa ngày tách tại khoảng nghỉ đầu tiên của ca, không có nghỉ thì tại giữa giờ chuẩn; nửa ngày = 0,5 ngày; đơn nửa ngày / theo giờ chỉ trong một ngày — T19.
- **Q-PERM-2** — Migration của từng loại đơn (nghỉ, công tác, OT, trễ-sớm, giải trình) cấp một lần `hrm.employee.view` cho nhóm giữ quyền của loại đơn đó — T19, T22, T24, T27, T28.
- **A23 / A10 / A9** — Nghỉ phép: chỉ đơn đã duyệt; ưu tiên Có lương > BHXH > Không lương; nghỉ trên ngày lễ / ngày không bắt buộc bị bỏ qua; Day / HalfDay tính lại từ ca đã resolve, Hour giữ giờ đã lưu; nửa ngày trên ca lệch quy công theo tỷ lệ phút — T20.
- **Q-HOL-2 (phần nghỉ phép, TBD – owner decision pending)** — Đơn nghỉ Không lương / BHXH đã duyệt phủ mọi period bắt buộc của ngày lễ thì mất công lễ; nghỉ Có lương trên ngày lễ giữ công lễ (H4). Quy tắc là một dòng `NOT EXISTS (… 'HolidayCoveredByUnpaidLeave')` trong `sp_Ta_Timecard_Calc_HolidayCard`; xóa dòng đó để giữ công lễ — T20. **Cần PO trả lời (ảnh hưởng lương).**
- **A11 (báo, chưa đổi)** — G5 chỉ đạt với cửa sổ log rộng `LOG_G` (AfterTimeIn 360); `LOG_STD` mẫu (240) làm ngày nghỉ buổi sáng thành `MissingIn`. Nới cấu hình là quyết định của PO — T20.
- **Q-BAL-1** — Đơn vượt số dư quỹ phép bị chặn; đơn chờ duyệt giữ chỗ; HR tạo hộ cùng quy tắc — T21.
- **Q-BAL-2** — Nghỉ theo giờ đổi ra ngày = phút ÷ phút chuẩn không OT của ca ngày đó, 3 số lẻ — T21.
- **Q-BAL-3** — Quỹ theo tháng dùng được từ tháng đó; không chuyển sang năm sau — T21.
- **Công tác** — Chỉ đơn đã duyệt; chỉ phủ period bắt buộc không OT (D12 — ngày không ca = 0, HR đổi ca "công tác cuối tuần"); Day / MultiDay tính lại từ ca đã resolve, HalfDay / Hour giữ giờ đã lưu (A10) — T23.
- **A2 / G7** — Khoảng hở giữa log cuối và giờ bắt đầu công tác là vắng / về sớm theo thuật toán; "Late/Early 0" của G7 chỉ đúng khi công tác bắt đầu đúng giờ hết nghỉ (G7b) — T23.
- **Công tác ngày lễ** — Công tác trên ngày lễ / ngày không bắt buộc bị bỏ qua (ngày lễ giữ công lễ, như nghỉ phép A23) — T23. **Cần PO trả lời (ảnh hưởng lương).**
- **Q-OT-3** — Không áp trần OT luật định; hiện tổng OT lũy kế tháng (từ đầu tháng tới ngày làm việc) ở chi tiết đơn và hộp duyệt — T24.
- **Q-OT-2** — Đơn OT không kiểm tra ca; ngày không có ca không có OT trừ khi HR đổi ca theo ngày — T24, T25.
- **Q-OT-1 / A6** — Mức OT theo period trên ngày thường, kể cả phút đêm; theo dòng hệ số (loại ngày, đêm) trên ngày lễ / ngày không bắt buộc — T25.
- **A16** — Period tự duyệt OT không cần đơn — T25.
- **A15 (OT)** — Người miễn chấm công không có OT kể cả khi có đơn đã duyệt — T25. **Cần PO trả lời (ảnh hưởng lương).**
- **OT chồng lấn** — Đơn tạo trước giữ phần chồng, period tự duyệt ưu tiên thấp nhất; đơn phủ period tự duyệt thắng tự duyệt; mức tối thiểu tính trên tổng OT thực trong ngày (Pay + CompOff) — T25.
- **Sổ nghỉ bù** — Dòng ngày công giữ phút làm thực, sổ ghi phút đã quy đổi theo hệ số (Q-COMP-1 đã chốt), làm tròn nửa lên; thiếu hệ số thì tính 1 : 1 — T26.
- **Q-COMP-2** — Dùng nghỉ bù qua loại nghỉ có cờ trừ sổ nghỉ bù; không đủ số dư thì chặn; đơn đã gửi và đơn đã duyệt chưa ghi sổ giữ chỗ — T26.
- **Hạn nghỉ bù** — Hạn = ngày phát sinh + `CompOffExpiryMonths` (0 = không hạn), cảnh báo trước 30 ngày, dùng FIFO theo hạn; điều chỉnh của HR có thể làm số dư âm, |điều chỉnh| ≤ 60.000 phút, bắt buộc ghi chú — T26.
- **Trễ-sớm** — Lý do chỉ bắt buộc với "Khác"; ≤ 366 ngày mỗi đơn; các đơn đã duyệt chồng nhau cộng dồn; ngày không có rule trễ / sớm nhận riêng phút của đơn, trừ một lần mỗi ngày; rule theo period cộng phút từng period; ngày lễ không ảnh hưởng — T27.
- **Giải trình** — Không cho ngày tương lai; không đính kèm; không kiểm tra lịch; log sinh ra lấy pháp nhân của đơn, người tạo log = người duyệt, người void = người hủy; giờ ra qua đêm chọn rõ "ngày hôm sau"; ngày `NeedsExplanation` điền sẵn "cả hai" — T28.
- **Link giải trình** — "Công của tôi" không có link giải trình cho hôm nay (ngày chưa kết thúc); drawer của HR không áp quy tắc này — T28b.
- **Q-APPR-2** — Cấp duyệt bổ sung theo điều kiện phát hành không có rule; cấp không có người duyệt, người duyệt là người gửi hoặc tài khoản ngừng → HR; mỗi cấp một người quyết khác nhau; ngưỡng so sánh ">" chặt; tháng OT dùng cửa sổ lũy kế của T24 — T29.

### 9.7 TA-5 — Mặc định đã áp dụng (2026-12-05, TBD – chờ PO)

- **Q-PERIOD-1** — HR tạo kỳ, ngày đề xuất tiếp nối kỳ gần nhất theo `PeriodStartDay`, mã = năm-tháng của ngày kết thúc, kỳ ≤ 62 ngày (tính cả hai đầu); tính công không cần kỳ, ngày ngoài kỳ coi là chưa khóa và được job đêm tính — T30, T33.
- **Q-PERM-1** — Xem danh sách / chi tiết kỳ bằng `ta.timecard.view` — T30.
- **Q-UNIT-2** — Mở lại kỳ giữ xác nhận NV và duyệt đơn vị; chỉ đơn vị có dữ liệu ngày thay đổi quay về Pending (`ResetCount`, `Wf_History` "Reset") — T30, T35.
- **Sửa tay** — Công hưởng (Recognized) đi theo các thành phần đã sửa (Working, LeavePaid, Mission, Holiday) trừ khi chính nó bị sửa; phút 0…1440, công 0…10 (3 số lẻ); lý do ≤ 1000 ký tự, gỡ override không cần lý do; `TA_PERIOD_LOCKED` → 400 — T32.
- **Job đêm** — Pháp nhân `Inactive` hoặc không có NV không chạy; lỡ 02:00 (server tắt) thì chạy bù khi server khởi động trong cùng ngày; job tự bỏ qua ngày đã khóa — T33.
- **Q-CONF-1** — NV không có tài khoản vẫn có dòng xác nhận và tự xác nhận khi đến hạn như NV im lặng — T34.
- **Xác nhận công** — Hạn = hôm nay + `ConfirmationDays` (3 nếu chưa cấu hình), nhận trả lời tới hết ngày hạn; mỗi NV trả lời một lần; HR chuyển bước thì các dòng còn chờ tự xác nhận (khiếu nại đang mở vẫn chặn); kỳ không tự chuyển bước khi đến hạn — T34.
- **Q-UNIT-1 (TBD – owner decision pending)** — Duyệt theo đơn vị chính của NV vào ngày cuối kỳ; người duyệt = trưởng đơn vị → trưởng đơn vị cha → HR có `ta.timecard.approve`; chỉ nằm trong `TaUnitApprovalPolicy` (thay qua DI). Notes 02 §E (S13) gợi ý mặc định khác; T35 chưa done tới khi PO trả lời — T35. **Cần PO trả lời (quy trình duyệt kỳ).**
- **Q-EXPORT** — Excel bảng công: bảng phẳng một dòng một NV + dòng Tổng cộng, OT một cột cho mỗi cặp (mức, hệ số) phát sinh trong kỳ; xuất được cả kỳ chưa khóa, phải chọn kỳ; hệ số đọc từ bộ hệ số hiện hành của ca (không lưu lúc tính); cột số là ô số thật từ T36b (T36 ghi dạng chữ) — T36, T36b.
- **Q-HOL-3** — Excel / payroll feed: công lễ cột riêng và nằm trong công được hưởng — T36.
- **A24** — Giờ thường / giờ đêm chỉ tính ngày bắt buộc không phải ngày lễ (ngày không bắt buộc cũng không tính) — T36.
- **Ghi đổi ca theo khối** — Khối xung đột với thay đổi của người khác bị bỏ qua và báo lại, các khối khác vẫn lưu; chỉ trả `CONCURRENCY_CONFLICT` khi không khối nào lưu được; import vẫn giữ "file có lỗi → không lưu gì" — T37.
- T31 (khóa kỳ toàn phân hệ, G16) chưa làm (`ready-for-agent`): chưa có mặc định nào.

---

## 10. Golden test (tối thiểu, chạy cho TA-3/TA-4)

Ca chuẩn HC: 08:00–12:00 (NonOT) | 12:00–13:30 (nghỉ) | 13:30–17:30 (NonOT) | 17:30–20:00 (OT1). Miễn trừ trễ/sớm 10 phút. `CardCount` = 1.

| # | Kịch bản | Kỳ vọng |
|---|---|---|
| G1 | Log 07:55 / 17:35 | Working 480, Late 0, công 1, OT 0 (chưa đăng ký) |
| G2 | Log 08:15 / 17:30 | RealLate 15, CalcLate 5; công theo `CardCountMode` |
| G3 | Log 08:12, có đơn vào trễ 30 phút đã duyệt | CalcLate 0 (D4) |
| G4 | Chỉ có log 08:00 | Thiếu log ra → theo `CardCountIfMissingLog` / Absent |
| G5 | Nghỉ phép sáng (Paid) + log 13:25 / 17:30 | PaidLeave 240, Working 240, công 1 |
| G6 | Nghỉ phép cả ngày nhưng vẫn có log | Tính Leave, không Working (ưu tiên Leave) |
| G7 | Công tác 14:00–17:30 + log 08:00 / 12:00 | Mission 210, Working 240, Late/Early 0 |
| G8 | Đăng ký OT 17:30–19:30, log ra 19:00 | OtReal = OtApproved = 90 phút → Ot1 |
| G9 | OT như G8 với `Compensation = CompOff` | `OtCompOffMin` 90; ghi sổ nghỉ bù +135 (90 phút × 150 % — PO chốt Q-COMP-1 ngày 2026-12-05) |
| G10 | Ngày lễ (BusinessCalendar) có đi làm + OT | DayType Holiday; OT vào mức hệ số lễ (D2) |
| G11 | Thứ Bảy "Ca off" (RequiredOneShift = 0), không log | Không Absent |
| G12 | Thứ Bảy có đơn công tác, **không** đổi ca | Mission 0 (hành vi đã chấp nhận, D12) |
| G13 | Như G12 nhưng đã gán ca "Công tác cuối tuần" | Mission đủ giờ ca |
| G14 | Ca 22:00–06:00 hôm sau | Ghi vào `WorkDate` ngày bắt đầu; Night 480 |
| G15 | Khoảng trưa khai báo là OT period, có đơn OT CenterNonOT | OT trưa được tính |
| G16 | Kỳ `Locked`, duyệt đơn trong kỳ | Từ chối `TA_PERIOD_LOCKED` |
| G17 | HR override `CardCount` rồi tính lại | Override vẫn giữ (D11) |
| G18 | Log `Voided` | Không vào engine |
| G19 | NV khác pháp nhân ngoài phạm vi | SP không trả dòng (fail-closed) |
| G20 | Đăng ký OT9 | Lưu `Ot9`; `TotalOT` = Σ Ot1..Ot10 (D5) |

---

## 11. Quyết định PO (đã chốt 2026-12-03)

| Mã | Quyết định | Áp vào |
|---|---|---|
| TA-DEC-01 | Ưu tiên lịch **OrgUnit > Branch** | §4.1 |
| TA-DEC-02 | Hạn nghỉ bù **cấu hình theo pháp nhân** (`CompOffExpiryMonths`); v1 chỉ cảnh báo | §3.1 |
| TA-DEC-03 | Duyệt bảng công **nhiều cấp, cấu hình** qua workflow theo OrgUnit | §3.5 |
| TA-DEC-04 | Chuỗi duyệt đơn **cấu hình theo loại đơn**; mặc định 1 cấp quản lý trực tiếp | §3.4 |
| TA-DEC-05 | Máy chấm công: **import file + API push**; chưa viết connector theo hãng | §3.3 |
| TA-DEC-06 | Mobile: **GPS bán kính + Wi-Fi + ảnh**; ngoài vùng vẫn nhận nhưng gắn cờ cần giải trình | §3.3 |
| TA-DEC-07 | Xác nhận công: **số ngày cấu hình, quá hạn tự xác nhận** | §3.1, §5.1 |
| TA-DEC-08 | Sang lương: **Excel tổng hợp + API** `payroll-feed` | §7 |
| TA-DEC-09 | OT hậu kiểm: **cho phép trong hạn cấu hình**, kỳ chưa khóa, vẫn phải duyệt | §3.1, §3.4 |
| TA-DEC-10 | **Chấp nhận ADR-TA-01** (engine SP chỉ tính, ứng dụng ghi qua EF) | §2 |

Còn nhỏ, xử lý khi code: lịch OrgUnit cha có kế thừa xuống con không (TA-1); bắt buộc ảnh khi check-in theo pháp nhân (gói mobile).
