using System.Text.Json.Serialization;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.DTOs;

// ------------------------------------------------------------------ Engine (sp_Ta_Timecard_Calculate)

/// <summary>Một lần gọi engine: người gọi (để engine tự kiểm tra phạm vi), pháp nhân, nhân viên (rỗng = cả pháp nhân), khoảng ngày.</summary>
public sealed record TaTimecardEngineRequest(Guid? CurrentUserId, Guid LegalEntityId, IReadOnlyCollection<Guid> EmployeeIds, DateOnly FromDate, DateOnly ToDate);

/// <summary>
/// Một dòng result set 1 (<c>DailyResult</c>): giá trị lưu ở <c>Ta_TimecardDays</c> (<see cref="TaTimecardDayValues"/>)
/// + khóa và các cột engine trả nhưng không lưu.
/// </summary>
public record TaTimecardEngineDayRow : TaTimecardDayValues
{
    public Guid EmployeeId { get; init; }
    public DateTime WorkDate { get; init; }
    /// <summary>Trạng thái kỳ công chứa ngày này (chỉ là gợi ý; việc khóa kỳ do Application kiểm tra khi ghi).</summary>
    public string? PeriodStatus { get; init; }
    /// <summary>Công lễ — engine đã trả cột này, bảng chưa có cột lưu (ticket T15).</summary>
    public decimal HolidayCardCount { get; init; }
}

/// <summary>Một dòng result set 2 (<c>OtRequestResult</c>): phút OT theo từng đơn; đơn NULL = period tự duyệt OT.</summary>
public sealed class TaTimecardEngineOtRow
{
    public Guid EmployeeId { get; set; }
    public DateTime WorkDate { get; set; }
    public Guid? OtRequestId { get; set; }
    public string Compensation { get; set; } = string.Empty;
    public int PeriodSeq { get; set; }
    public int? OtIndex { get; set; }
    public decimal? RatePercent { get; set; }
    public int RawMinutes { get; set; }
    public int RealMinutes { get; set; }
    public int ApprovedMinutes { get; set; }
}

public sealed record TaTimecardEngineResult(IReadOnlyList<TaTimecardEngineDayRow> Days, IReadOnlyList<TaTimecardEngineOtRow> OtRequests);

// ------------------------------------------------------------------ Đọc ngày công

public class TaTimecardDayQuery
{
    public Guid EmployeeId { get; set; }
    public DateTime FromDate { get; set; }
    public DateTime ToDate { get; set; }
}

/// <summary>Một ngày công đã lưu (sp_Ta_Timecard_Day_GetList) — giá trị engine, chưa áp sửa tay.</summary>
public record TaTimecardDayDto : TaTimecardDayValues
{
    public Guid Id { get; init; }
    public Guid EmployeeId { get; init; }
    public DateTime WorkDate { get; init; }
    public bool HasOverride { get; init; }
    public DateTime? CalculatedAtUtc { get; init; }
    public DateTime? UpdatedAtUtc { get; init; }
    [JsonIgnore]
    public byte[]? RowVersion { get; init; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;
}

// ------------------------------------------------------------------ Tính lại

/// <summary>
/// HR yêu cầu tính lại. <see cref="LegalEntityId"/> bỏ trống = pháp nhân hiện tại của (các) nhân viên — khi đó mọi nhân viên
/// phải cùng một pháp nhân.
/// </summary>
public class RecalculateTaTimecardRequest
{
    public Guid? LegalEntityId { get; set; }
    public List<Guid> EmployeeIds { get; set; } = new();
    public DateTime FromDate { get; set; }
    public DateTime ToDate { get; set; }
}

/// <summary>Một lần chạy tính công (Ta_CalcRuns).</summary>
public class TaCalcRunDto
{
    public Guid Id { get; set; }
    public string Trigger { get; set; } = string.Empty;
    public Guid LegalEntityId { get; set; }
    public DateTime FromDate { get; set; }
    public DateTime ToDate { get; set; }
    public int EmployeeCount { get; set; }
    public int DayRowCount { get; set; }
    public string Status { get; set; } = string.Empty;
    public DateTime? StartedAtUtc { get; set; }
    public DateTime? FinishedAtUtc { get; set; }
    public int? DurationMs { get; set; }
}

// ------------------------------------------------------------------ Lưới bảng công (nhân viên × ngày) — T16

public class TaTimecardGridQuery
{
    public Guid? LegalEntityId { get; set; }
    /// <summary>Lọc theo đơn vị, gồm cả đơn vị con.</summary>
    public Guid? OrgUnitId { get; set; }
    /// <summary>Mã / tên nhân viên.</summary>
    public string? SearchTerm { get; set; }
    public DateTime FromDate { get; set; }
    public DateTime ToDate { get; set; }
    /// <summary>EmployeeCode | EmployeeName | OrgUnitName; bỏ trống / giá trị khác = theo đơn vị rồi mã nhân viên.</summary>
    public string? SortBy { get; set; }
    public string? SortOrder { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 25;
}

/// <summary>
/// Một dòng lưới bảng công (sp_Ta_Timecard_Grid_GetPaged): một nhân viên, các ngày công trong khoảng và tổng theo nhân viên.
/// Mọi số là GIÁ TRỊ HIỆU LỰC (sửa tay đang hiệu lực nếu có, ngược lại giá trị engine).
/// </summary>
public class TaTimecardGridRowDto
{
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string? EmployeeName { get; set; }
    public Guid LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public Guid? OrgUnitId { get; set; }
    public string? OrgUnitName { get; set; }
    public string? JobTitle { get; set; }

    /// <summary>Số ngày đã có kết quả tính trong khoảng.</summary>
    public int DayCount { get; set; }
    public decimal TotalWorkingCardCount { get; set; }
    public decimal TotalLeavePaidCardCount { get; set; }
    public decimal TotalLeaveUnpaidCardCount { get; set; }
    public decimal TotalLeaveSocialInsuranceCardCount { get; set; }
    public decimal TotalMissionCardCount { get; set; }
    public decimal TotalAbsentCardCount { get; set; }
    /// <summary>Công lễ — cột riêng, đồng thời đã nằm trong <see cref="TotalRecognizedCardCount"/> (Q-HOL-3).</summary>
    public decimal TotalHolidayCardCount { get; set; }
    /// <summary>Công được hưởng = công làm + phép có lương + công tác + công lễ.</summary>
    public decimal TotalRecognizedCardCount { get; set; }
    public int TotalLateMinutes { get; set; }
    public int TotalEarlyMinutes { get; set; }
    /// <summary>Tổng OT = tổng 10 mức OT (không gồm OT nghỉ bù).</summary>
    public int TotalOtMinutes { get; set; }
    public int TotalOtCompOffMinutes { get; set; }
    public int TotalNightMinutes { get; set; }
    /// <summary>Số ngày có trạng thái tính công cần xem lại (khác bình thường và khác miễn chấm công).</summary>
    public int IssueDayCount { get; set; }

    [JsonIgnore]
    public string? DaysJson { get; set; }
    public List<TaTimecardGridDayDto> Days => TaJson.ParseList<TaTimecardGridDayDto>(DaysJson);
}

/// <summary>Một ô của lưới bảng công (giá trị hiệu lực).</summary>
public class TaTimecardGridDayDto
{
    public Guid Id { get; set; }
    public DateTime WorkDate { get; set; }
    public string DayType { get; set; } = "Workday";
    public string? HolidayName { get; set; }
    public string? ShiftName { get; set; }
    public DateTime? FirstIn { get; set; }
    public DateTime? LastOut { get; set; }
    public string? CalculationStatus { get; set; }
    public bool HasOverride { get; set; }
    public bool HasOverlapConflict { get; set; }
    public bool HasOutOfZoneLog { get; set; }
    public int WorkingMinutes { get; set; }
    public int LateMinutes { get; set; }
    public int EarlyMinutes { get; set; }
    public int OtMinutes { get; set; }
    public decimal WorkingCardCount { get; set; }
    public decimal LeavePaidCardCount { get; set; }
    public decimal LeaveUnpaidCardCount { get; set; }
    public decimal LeaveSocialInsuranceCardCount { get; set; }
    public decimal MissionCardCount { get; set; }
    public decimal AbsentCardCount { get; set; }
    public decimal HolidayCardCount { get; set; }
    public decimal RecognizedCardCount { get; set; }
}

// ------------------------------------------------------------------ Chi tiết một ngày công — T16

/// <summary>Giá trị hiệu lực của một ngày công (fn_Ta_Timecard_DayEffective): sửa tay đang hiệu lực ?? giá trị engine.</summary>
public class TaTimecardEffectiveValuesDto
{
    public int WorkingMinutes { get; set; }
    public int NonOtMinutes { get; set; }
    public int LeaveMinutes { get; set; }
    public int PaidLeaveMinutes { get; set; }
    public int UnpaidLeaveMinutes { get; set; }
    public int SocialInsuranceLeaveMinutes { get; set; }
    public int MissionMinutes { get; set; }
    public int AbsentMinutes { get; set; }
    public int NightMinutes { get; set; }
    public int NightNonOtMinutes { get; set; }
    public int CalculatedLateMinutes { get; set; }
    public int CalculatedEarlyMinutes { get; set; }
    public int Ot1Minutes { get; set; }
    public int Ot2Minutes { get; set; }
    public int Ot3Minutes { get; set; }
    public int Ot4Minutes { get; set; }
    public int Ot5Minutes { get; set; }
    public int Ot6Minutes { get; set; }
    public int Ot7Minutes { get; set; }
    public int Ot8Minutes { get; set; }
    public int Ot9Minutes { get; set; }
    public int Ot10Minutes { get; set; }
    /// <summary>Tổng 10 mức OT.</summary>
    public int TotalOtMinutes { get; set; }
    public int OtCompOffMinutes { get; set; }
    public decimal WorkingCardCount { get; set; }
    public decimal LeavePaidCardCount { get; set; }
    public decimal LeaveUnpaidCardCount { get; set; }
    public decimal LeaveSocialInsuranceCardCount { get; set; }
    public decimal MissionCardCount { get; set; }
    public decimal AbsentCardCount { get; set; }
    public decimal HolidayCardCount { get; set; }
    public decimal RecognizedCardCount { get; set; }
}

/// <summary>Một sửa tay đang hiệu lực của ngày công (Ta_TimecardDayOverrides).</summary>
public class TaTimecardDayOverrideDto
{
    public Guid Id { get; set; }
    public string FieldName { get; set; } = string.Empty;
    public decimal OverrideValue { get; set; }
    public string Reason { get; set; } = string.Empty;
    public Guid CreatedByUserId { get; set; }
    public string? CreatedByName { get; set; }
    public DateTime CreatedAtUtc { get; set; }
}

/// <summary>Lần tính công đã ghi dòng ngày công (Ta_CalcRuns) — chỉ có trong phần debug.</summary>
public class TaTimecardDayRunDto
{
    public Guid Id { get; set; }
    public string Trigger { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public DateTime FromDate { get; set; }
    public DateTime ToDate { get; set; }
    public int EmployeeCount { get; set; }
    public int DayRowCount { get; set; }
    public DateTime? StartedAtUtc { get; set; }
    public DateTime? FinishedAtUtc { get; set; }
    public int? DurationMs { get; set; }
    public Guid? RequestedByUserId { get; set; }
    public string? RequestedByName { get; set; }
}

/// <summary>Dòng engine của ngày công kèm thông tin nhân viên (result set 1 của sp_Ta_Timecard_Day_GetDetail).</summary>
public record TaTimecardDayDetailRow : TaTimecardDayDto
{
    public string EmployeeCode { get; init; } = string.Empty;
    public string? EmployeeName { get; init; }
    public string? LegalEntityName { get; init; }
    public string? OrgUnitName { get; init; }
}

/// <summary>Dữ liệu thô của sp_Ta_Timecard_Day_GetDetail (4 result set) — tầng Application quyết định trả phần nào.</summary>
public sealed record TaTimecardDayDetailData(
    TaTimecardDayDetailRow Day,
    TaTimecardEffectiveValuesDto Effective,
    IReadOnlyList<TaTimecardDayOverrideDto> Overrides,
    TaTimecardDayRunDto? Run);

/// <summary>Phần debug của một ngày công — chỉ trả khi người gọi có quyền <c>ta.timecard.manage</c> tại pháp nhân của ngày.</summary>
public class TaTimecardDayDebugDto
{
    /// <summary>Ghi chú của engine (quy tắc mặc định đã dùng, đơn bị bỏ qua, lệch cân đối…).</summary>
    public string? DebugNote { get; set; }
    public TaTimecardDayRunDto? Run { get; set; }
}

/// <summary>
/// Chi tiết một ngày công cho ngăn kéo: giá trị engine (<see cref="Day"/>, KHÔNG kèm ghi chú debug), giá trị hiệu lực,
/// các sửa tay đang hiệu lực; <see cref="Debug"/> chỉ có khi gọi với <c>debug=true</c> và có quyền manage.
/// </summary>
public class TaTimecardDayDetailDto
{
    public TaTimecardDayDetailRow Day { get; set; } = null!;
    public TaTimecardEffectiveValuesDto Effective { get; set; } = null!;
    public IReadOnlyList<TaTimecardDayOverrideDto> Overrides { get; set; } = Array.Empty<TaTimecardDayOverrideDto>();
    public TaTimecardDayDebugDto? Debug { get; set; }
}
