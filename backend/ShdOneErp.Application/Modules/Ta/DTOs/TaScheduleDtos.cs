namespace ShdOneErp.Application.Modules.Ta.DTOs;

public class TaScheduleAssignmentQuery
{
    public Guid? LegalEntityId { get; set; }
    public string? ScopeType { get; set; }
    public Guid? ScopeId { get; set; }
    public DateTime? ActiveOn { get; set; }
    public string? SearchTerm { get; set; }
    /// <summary>Cột sắp xếp (whitelist trong SP); bỏ trống = thứ tự mặc định của màn hình.</summary>
    public string? SortBy { get; set; }
    public string? SortOrder { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 20;
}

public class TaScheduleAssignmentDto
{
    public Guid Id { get; set; }
    public Guid? LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public string ScopeType { get; set; } = string.Empty;
    public Guid? ScopeId { get; set; }
    public string? ScopeCode { get; set; }
    public string? ScopeName { get; set; }
    public Guid WeeklyPatternId { get; set; }
    public string WeeklyPatternCode { get; set; } = string.Empty;
    public string WeeklyPatternName { get; set; } = string.Empty;
    public DateTime EffectiveFrom { get; set; }
    public DateTime? EffectiveTo { get; set; }
    public string? Note { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;
}

public class CreateTaScheduleAssignmentRequest
{
    public string ScopeType { get; set; } = string.Empty;
    /// <summary>Id nhân viên / đơn vị / chi nhánh / pháp nhân; bỏ trống khi ScopeType = Global.</summary>
    public Guid? ScopeId { get; set; }
    public Guid WeeklyPatternId { get; set; }
    public DateTime EffectiveFrom { get; set; }
    public DateTime? EffectiveTo { get; set; }
    public string? Note { get; set; }
}

public class UpdateTaScheduleAssignmentRequest
{
    public Guid WeeklyPatternId { get; set; }
    public DateTime EffectiveFrom { get; set; }
    public DateTime? EffectiveTo { get; set; }
    public string? Note { get; set; }
    public string RowVersionBase64 { get; set; } = string.Empty;
}

public class TaDailyOverrideQuery
{
    public Guid? LegalEntityId { get; set; }
    public Guid? EmployeeId { get; set; }
    public DateTime? FromDate { get; set; }
    public DateTime? ToDate { get; set; }
    public string? SearchTerm { get; set; }
    /// <summary>Cột sắp xếp (whitelist trong SP); bỏ trống = thứ tự mặc định của màn hình.</summary>
    public string? SortBy { get; set; }
    public string? SortOrder { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 20;
}

public class TaDailyOverrideDto
{
    public Guid Id { get; set; }
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string? EmployeeName { get; set; }
    public Guid LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public DateTime WorkDate { get; set; }
    public Guid DailyPatternId { get; set; }
    public string DailyPatternCode { get; set; } = string.Empty;
    public string DailyPatternName { get; set; } = string.Empty;
    public string? ShiftCode { get; set; }
    public string? ShiftName { get; set; }
    public string Source { get; set; } = string.Empty;
    public string? Reason { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;
}

/// <summary>
/// Đổi ca hàng loạt: gán <see cref="DailyPatternId"/> cho mỗi nhân viên × mỗi ngày trong khoảng.
/// Ngày đã có đổi ca sẽ được ghi đè (upsert). Tối đa 200 nhân viên × 62 ngày.
/// </summary>
public class BulkUpsertTaDailyOverridesRequest
{
    public List<Guid> EmployeeIds { get; set; } = new();
    public DateTime FromDate { get; set; }
    public DateTime ToDate { get; set; }
    public Guid DailyPatternId { get; set; }
    /// <summary>Manual (mặc định) hoặc MissionWeekend (ca công tác cuối tuần).</summary>
    public string Source { get; set; } = "Manual";
    public string? Reason { get; set; }
    /// <summary>Chỉ áp cho các thứ được chọn (1 = Thứ 2 … 7 = Chủ nhật); trống = mọi ngày.</summary>
    public List<int>? IsoDaysOfWeek { get; set; }
}

/// <summary>
/// Kết quả ghi đổi ca hàng loạt (màn hình đổi ca và nhập Excel). Việc ghi chia thành các lô, mỗi lô một giao dịch
/// riêng (T37): lô bị người khác tranh chấp không được lưu, các lô còn lại vẫn lưu. Ghi lại cùng nội dung là an toàn
/// (ngày đã có đổi ca được ghi đè).
/// </summary>
public class TaDailyOverrideWriteResult
{
    /// <summary>Số ngày đã thêm mới / đã ghi đè — chỉ tính các lô đã lưu.</summary>
    public int Created { get; set; }
    public int Updated { get; set; }
    /// <summary>Số ngày thuộc các lô KHÔNG lưu được; 0 = mọi ngày đã lưu.</summary>
    public int Failed { get; set; }
    public List<TaDailyOverrideChunkResult> Chunks { get; set; } = new();
}

/// <summary>Kết quả của một lô: các nhân viên trong lô (một nhân viên không bị tách ra hai lô) và lô có lưu được không.</summary>
public class TaDailyOverrideChunkResult
{
    /// <summary>Thứ tự lô, từ 1.</summary>
    public int Index { get; set; }
    public List<Guid> EmployeeIds { get; set; } = new();
    /// <summary>Số ngày (nhân viên × ngày) của lô.</summary>
    public int Days { get; set; }
    public int Created { get; set; }
    public int Updated { get; set; }
    public bool Saved { get; set; }
    /// <summary>Lý do lô không lưu được (vd. <c>CONCURRENCY_CONFLICT</c>); null khi <see cref="Saved"/>.</summary>
    public string? ErrorCode { get; set; }
    public string? ErrorMessage { get; set; }
}

public class BulkUpsertTaDailyOverridesResult : TaDailyOverrideWriteResult
{
}

public class UpdateTaDailyOverrideRequest
{
    public Guid DailyPatternId { get; set; }
    public string? Reason { get; set; }
    public string RowVersionBase64 { get; set; } = string.Empty;
}

public class TaResolvedScheduleQuery
{
    public Guid EmployeeId { get; set; }
    public DateTime FromDate { get; set; }
    public DateTime ToDate { get; set; }
}

/// <summary>Lịch đã resolve của một ngày (fn_Ta_ResolveSchedule).</summary>
public class TaResolvedScheduleDayDto
{
    public DateTime WorkDate { get; set; }
    public int IsoDayOfWeek { get; set; }
    public Guid EmployeeId { get; set; }
    public Guid? LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public Guid? BranchId { get; set; }
    public string? BranchName { get; set; }
    public Guid? OrgUnitId { get; set; }
    public string? OrgUnitName { get; set; }
    public bool HasEmployment { get; set; }
    /// <summary>DailyOverride / Employee / OrgUnit / Branch / LegalEntity / Global / None.</summary>
    public string Source { get; set; } = "None";
    public Guid? OverrideId { get; set; }
    public string? OverrideSource { get; set; }
    public string? OverrideReason { get; set; }
    public Guid? AssignmentId { get; set; }
    public string? AssignmentScopeType { get; set; }
    public Guid? AssignmentScopeId { get; set; }
    public Guid? WeeklyPatternId { get; set; }
    public string? WeeklyPatternCode { get; set; }
    public string? WeeklyPatternName { get; set; }
    public Guid? DailyPatternId { get; set; }
    public string? DailyPatternCode { get; set; }
    public string? DailyPatternName { get; set; }
    public bool RequiredOneShift { get; set; }
    public Guid? ShiftId { get; set; }
    public string? ShiftCode { get; set; }
    public string? ShiftName { get; set; }
    public decimal? ShiftCardCount { get; set; }
    public int? StartOffsetMinutes { get; set; }
    public int? EndOffsetMinutes { get; set; }
    public Guid? CalendarId { get; set; }
    public string? HolidayName { get; set; }
    public bool IsCompensatoryWorkingDay { get; set; }
    /// <summary>Workday / Weekend / Holiday; NULL khi chưa gán lịch.</summary>
    public string? DayType { get; set; }
}

// ------------------------------------------------------------------ Bảng phân ca (roster)

/// <summary>Bảng phân ca: phân trang theo nhân viên, mỗi nhân viên kèm lịch đã resolve của từng ngày trong khoảng (tối đa 31 ngày).</summary>
public class TaRosterQuery
{
    public Guid? LegalEntityId { get; set; }
    public Guid? BranchId { get; set; }
    /// <summary>Lọc theo đơn vị, gồm cả đơn vị con.</summary>
    public Guid? OrgUnitId { get; set; }
    public string? SearchTerm { get; set; }
    /// <summary>
    /// Chỉ các nhân viên này (T40 — lưới nhập đổi ca nạp sẵn nhân viên vừa thêm); query <c>?employeeIds=…&amp;employeeIds=…</c>.
    /// Bỏ trống = mọi nhân viên theo các bộ lọc khác. Phạm vi quyền vẫn áp dụng: id ngoài phạm vi không trả về gì.
    /// </summary>
    public List<Guid>? EmployeeIds { get; set; }
    public DateTime FromDate { get; set; }
    public DateTime ToDate { get; set; }
    /// <summary>EmployeeCode | EmployeeName | OrgUnitName; bỏ trống = theo đơn vị rồi mã nhân viên.</summary>
    public string? SortBy { get; set; }
    public string? SortOrder { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 25;
}

public class TaRosterRowDto
{
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string? EmployeeName { get; set; }
    public Guid LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public Guid? OrgUnitId { get; set; }
    public string? OrgUnitName { get; set; }
    public Guid? BranchId { get; set; }
    public string? BranchName { get; set; }
    public string? JobTitle { get; set; }
    [System.Text.Json.Serialization.JsonIgnore]
    public string? DaysJson { get; set; }
    public List<TaRosterDayDto> Days => TaJson.ParseList<TaRosterDayDto>(DaysJson);
}

/// <summary>Một ô của bảng phân ca — cùng nghĩa các trường với <see cref="TaResolvedScheduleDayDto"/>.</summary>
public class TaRosterDayDto
{
    public DateTime WorkDate { get; set; }
    public int IsoDayOfWeek { get; set; }
    public bool HasEmployment { get; set; }
    public string Source { get; set; } = "None";
    public Guid? OverrideId { get; set; }
    public string? OverrideSource { get; set; }
    public string? OverrideReason { get; set; }
    public string? AssignmentScopeType { get; set; }
    public string? WeeklyPatternCode { get; set; }
    public string? WeeklyPatternName { get; set; }
    public Guid? DailyPatternId { get; set; }
    public string? DailyPatternCode { get; set; }
    public string? DailyPatternName { get; set; }
    public bool RequiredOneShift { get; set; }
    public Guid? ShiftId { get; set; }
    public string? ShiftCode { get; set; }
    public string? ShiftName { get; set; }
    public decimal? ShiftCardCount { get; set; }
    public int? StartOffsetMinutes { get; set; }
    public int? EndOffsetMinutes { get; set; }
    public string? HolidayName { get; set; }
    public bool IsCompensatoryWorkingDay { get; set; }
    public string? DayType { get; set; }
    /// <summary>Giờ chuẩn (phút) như bộ tính công: khung làm việc, bắt buộc, không OT của ca; 0 khi ngày không bắt buộc hoặc ngoài hợp đồng (fn_Ta_RosterDayMinutes).</summary>
    public int RequiredMinutes { get; set; }
}

// ------------------------------------------------------------------ Roster tổng hợp: đơn trên trang và tổng hợp theo ngày

/// <summary>Đơn (nghỉ / công tác / OT / trễ-sớm) của các nhân viên trên trang roster; <c>?employeeIds=…&amp;employeeIds=…</c>, tối đa 100.</summary>
public class TaRosterRequestsQuery
{
    public List<Guid>? EmployeeIds { get; set; }
    public DateTime FromDate { get; set; }
    public DateTime ToDate { get; set; }
}

/// <summary>Một dòng / (đơn, ngày công) — cột của sp_Ta_Schedule_RosterRequests_GetList (migration 20261206_0182).</summary>
public class TaRosterRequestDto
{
    /// <summary>Leave | Mission | Ot | LateEarly.</summary>
    public string RequestType { get; set; } = string.Empty;
    public Guid RequestId { get; set; }
    public Guid EmployeeId { get; set; }
    public DateTime WorkDate { get; set; }
    public string Status { get; set; } = string.Empty;
    public DateTime? StartAt { get; set; }
    public DateTime? EndAt { get; set; }
    public int Minutes { get; set; }
    [System.Text.Json.Serialization.JsonIgnore]
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;
    public bool CanDecide { get; set; }
    /// <summary>Hr | Me; chỉ khi CanDecide.</summary>
    public string? DecideRoute { get; set; }
    /// <summary>hr | me | NULL.</summary>
    public string? DetailScope { get; set; }
    public string? Unit { get; set; }
    public string? HalfDaySession { get; set; }
    public string? PayType { get; set; }
    public string? LeaveTypeName { get; set; }
    public string? Mode { get; set; }
    public string? Compensation { get; set; }
    public int? LateInMinutes { get; set; }
    public int? EarlyOutMinutes { get; set; }
    public string? MissionKind { get; set; }
}

/// <summary>Tổng hợp theo ngày cho toàn bộ tập nhân viên đã lọc — cùng bộ lọc với <see cref="TaRosterQuery"/>.</summary>
public class TaRosterSummaryQuery
{
    public Guid? LegalEntityId { get; set; }
    public Guid? BranchId { get; set; }
    public Guid? OrgUnitId { get; set; }
    public string? SearchTerm { get; set; }
    public List<Guid>? EmployeeIds { get; set; }
    public DateTime FromDate { get; set; }
    public DateTime ToDate { get; set; }
}

public class TaRosterSummaryDto
{
    public int EmployeeCount { get; set; }
    public bool TooLarge { get; set; }
    public int MaxEmployees { get; set; }
    public List<TaRosterSummaryDayDto> Days { get; set; } = new();
    public List<TaRosterShiftCountDto> ShiftCounts { get; set; } = new();
}

public class TaRosterSummaryDayDto
{
    public DateTime WorkDate { get; set; }
    public int ScheduledCount { get; set; }
    public int WorkingCount { get; set; }
    public int OnLeaveSureCount { get; set; }
    public int MissionCount { get; set; }
    public int MaybeAbsentCount { get; set; }
    public int OtApprovedMinutes { get; set; }
    public int OtPendingMinutes { get; set; }
    public int PlannedMinutes { get; set; }
    public int PlannedMinutesAtRisk { get; set; }
}

public class TaRosterShiftCountDto
{
    public DateTime WorkDate { get; set; }
    public string ShiftCode { get; set; } = string.Empty;
    public int Count { get; set; }
}
