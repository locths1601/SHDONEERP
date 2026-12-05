using System.Text.Json;
using System.Text.Json.Serialization;

namespace ShdOneErp.Application.Modules.Ta.DTOs;

// ------------------------------------------------------------------ Đọc (T34)

/// <summary>Tiến độ xác nhận công của một kỳ (sp_Ta_PeriodConfirmation_GetSummary).</summary>
public class TaPeriodConfirmationSummaryDto
{
    public Guid PeriodId { get; set; }
    public Guid LegalEntityId { get; set; }
    public string PeriodCode { get; set; } = string.Empty;
    public string PeriodStatus { get; set; } = string.Empty;
    public DateTime? ConfirmationDueDate { get; set; }
    public int TotalCount { get; set; }
    public int PendingCount { get; set; }
    public int ConfirmedCount { get; set; }
    public int AutoConfirmedCount { get; set; }
    public int DisputedCount { get; set; }
    public int ResolvedCount { get; set; }
    /// <summary>Nhân viên có ngày công trong kỳ nhưng chưa có dòng xác nhận (ngày công có sau khi mở xác nhận).</summary>
    public int EmployeesWithoutConfirmationCount { get; set; }
}

/// <summary>Bộ lọc các dòng xác nhận của một kỳ (GET api/v1/ta/periods/{id}/confirmations).</summary>
public class TaPeriodConfirmationQuery
{
    /// <summary>Pending | Confirmed | AutoConfirmed | Disputed | Resolved; bỏ trống = mọi trạng thái.</summary>
    public string? Status { get; set; }
    /// <summary>Mã hoặc tên nhân viên.</summary>
    public string? SearchTerm { get; set; }
    /// <summary>EmployeeCode | EmployeeName | Status | RespondedAtUtc (whitelist trong SP); bỏ trống = khiếu nại chưa xử lý trước.</summary>
    public string? SortBy { get; set; }
    public string? SortOrder { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 25;
}

/// <summary>Ngày khiếu nại lưu dạng JSON <c>["yyyy-MM-dd", …]</c>; DTO trả về danh sách chuỗi ngày.</summary>
public abstract class TaConfirmationDisputeDatesBase
{
    [JsonIgnore]
    public string? DisputedDatesJson { get; set; }

    public IReadOnlyList<string> DisputedDates => string.IsNullOrEmpty(DisputedDatesJson)
        ? Array.Empty<string>()
        : JsonSerializer.Deserialize<List<string>>(DisputedDatesJson) ?? new List<string>();
}

/// <summary>Một dòng xác nhận phía HR (sp_Ta_PeriodConfirmation_GetPaged).</summary>
public class TaPeriodConfirmationDto : TaConfirmationDisputeDatesBase
{
    public Guid Id { get; set; }
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string EmployeeName { get; set; } = string.Empty;
    /// <summary>NULL = nhân viên không có tài khoản đăng nhập (tự xác nhận khi đến hạn — Q-CONF-1).</summary>
    public Guid? EmployeeUserId { get; set; }
    public string Status { get; set; } = string.Empty;
    public string? Comment { get; set; }
    public DateTime? RespondedAtUtc { get; set; }
    public Guid? ResolvedByUserId { get; set; }
    public string? ResolvedByName { get; set; }
    public DateTime? ResolvedAtUtc { get; set; }
    public string? ResolutionNote { get; set; }
    [JsonIgnore]
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;
}

/// <summary>Xác nhận công của chính người đăng nhập (sp_Ta_PeriodConfirmation_Mine_GetList).</summary>
public class TaMyConfirmationDto : TaConfirmationDisputeDatesBase
{
    public Guid Id { get; set; }
    public Guid PeriodId { get; set; }
    public string PeriodCode { get; set; } = string.Empty;
    public Guid LegalEntityId { get; set; }
    public string LegalEntityName { get; set; } = string.Empty;
    public DateTime FromDate { get; set; }
    public DateTime ToDate { get; set; }
    public string PeriodStatus { get; set; } = string.Empty;
    public DateTime? ConfirmationDueDate { get; set; }
    public Guid EmployeeId { get; set; }
    public string Status { get; set; } = string.Empty;
    public string? Comment { get; set; }
    public DateTime? RespondedAtUtc { get; set; }
    public DateTime? ResolvedAtUtc { get; set; }
    public string? ResolutionNote { get; set; }
    /// <summary>Còn trả lời được: kỳ đang ở bước nhân viên xác nhận, dòng còn chờ và chưa quá hạn (service tính theo giờ pháp nhân).</summary>
    public bool CanRespond { get; set; }
}

// ------------------------------------------------------------------ Ghi (T34)

/// <summary>Nhân viên khiếu nại các ngày cụ thể của kỳ (POST api/v1/me/ta/periods/{id}/dispute).</summary>
public class DisputeTaTimecardRequest
{
    public List<DateTime> Dates { get; set; } = new();
    public string? Comment { get; set; }
}

/// <summary>HR xử lý một khiếu nại (POST api/v1/ta/periods/confirmations/{id}/resolve).</summary>
public class ResolveTaConfirmationRequest
{
    public string? ResolutionNote { get; set; }
    public string? RowVersionBase64 { get; set; }
}

/// <summary>Kết quả mở xác nhận cho một kỳ (trong lúc chuyển sang EmployeeConfirming).</summary>
public class TaConfirmationOpenedDto
{
    public int CreatedCount { get; set; }
    public int KeptCount { get; set; }
    public DateTime DueDate { get; set; }
}
