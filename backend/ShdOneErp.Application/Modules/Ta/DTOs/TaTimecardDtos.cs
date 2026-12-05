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
