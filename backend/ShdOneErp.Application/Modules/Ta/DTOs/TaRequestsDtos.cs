using System.Text.Json.Serialization;

namespace ShdOneErp.Application.Modules.Ta.DTOs;

// =====================================================================================
// Nhân duyệt (dùng chung cho mọi loại đơn TA)
// =====================================================================================

/// <summary>
/// Khai báo của một LOẠI ĐƠN với nhân duyệt: mã loại, quy trình duyệt (Wf_Definitions.Code) và ba mã quyền HR.
/// Loại đơn mới chỉ cần thêm một dòng ở <see cref="TaRequestTypes"/> + entity kế thừa <c>TaRequestBase</c>.
/// </summary>
public sealed record TaRequestTypeDescriptor(
    string Code,
    string DisplayName,
    string WorkflowCode,
    string WorkflowEntityType,
    string ViewPermission,
    string CreatePermission,
    string ApprovePermission);

/// <summary>Các loại đơn TA. Quy trình duyệt của cả năm loại được seed ở migration 20261205_0112.</summary>
public static class TaRequestTypes
{
    public static readonly TaRequestTypeDescriptor Leave = Describe("Leave", "Đơn nghỉ", "TA_LEAVE_REQUEST_APPROVAL", "TaLeaveRequest", "ta.leave_request");
    public static readonly TaRequestTypeDescriptor Mission = Describe("Mission", "Đơn công tác", "TA_MISSION_REQUEST_APPROVAL", "TaMissionRequest", "ta.mission_request");
    public static readonly TaRequestTypeDescriptor Ot = Describe("Ot", "Đơn làm thêm giờ", "TA_OT_REQUEST_APPROVAL", "TaOtRequest", "ta.ot_request");
    public static readonly TaRequestTypeDescriptor LateEarly = Describe("LateEarly", "Đơn vào trễ / ra sớm", "TA_LATE_EARLY_REQUEST_APPROVAL", "TaLateEarlyRequest", "ta.late_early_request");
    public static readonly TaRequestTypeDescriptor Explanation = Describe("Explanation", "Giải trình công", "TA_EXPLANATION_APPROVAL", "TaAttendanceExplanation", "ta.explanation");

    public static readonly IReadOnlyList<TaRequestTypeDescriptor> All = new[] { Leave, Mission, Ot, LateEarly, Explanation };

    /// <summary>Loại đơn theo mã (không phân biệt hoa thường); mã lạ → NULL.</summary>
    public static TaRequestTypeDescriptor? Find(string? code)
        => All.FirstOrDefault(t => string.Equals(t.Code, code?.Trim(), StringComparison.OrdinalIgnoreCase));

    private static TaRequestTypeDescriptor Describe(string code, string name, string workflowCode, string entityType, string permissionPrefix)
        => new(code, name, workflowCode, entityType, $"{permissionPrefix}.view", $"{permissionPrefix}.create", $"{permissionPrefix}.approve");
}

/// <summary>Ai đang thao tác: chính nhân viên (tự phục vụ, <c>api/v1/me/ta</c>) hay HR (endpoint có policy quyền).</summary>
public enum TaRequestActor
{
    Self = 1,
    Hr = 2
}

public class TaRequestDecisionRequest
{
    /// <summary>Ý kiến; bắt buộc khi từ chối.</summary>
    public string? Comment { get; set; }
    public string? RowVersionBase64 { get; set; }
}

public class TaRequestCancelRequest
{
    /// <summary>Lý do hủy; bắt buộc khi HR hủy thay hoặc khi hủy đơn đã duyệt.</summary>
    public string? Reason { get; set; }
    public string? RowVersionBase64 { get; set; }
}

public class TaRequestSubmitRequest
{
    public string? RowVersionBase64 { get; set; }
}

/// <summary>Một việc trong hộp "Chờ tôi duyệt" — chung cho mọi loại đơn TA (sp_Ta_Request_Inbox_GetList).</summary>
public class TaRequestInboxItemDto
{
    /// <summary>Mã loại đơn: Leave | Mission | Ot | LateEarly | Explanation.</summary>
    public string RequestType { get; set; } = string.Empty;
    public Guid RequestId { get; set; }
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string? EmployeeName { get; set; }
    public string? Department { get; set; }
    public Guid LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    /// <summary>Tóm tắt một dòng (vd. tên loại nghỉ).</summary>
    public string? Title { get; set; }
    public DateTime FromDate { get; set; }
    public DateTime ToDate { get; set; }
    public decimal? TotalDays { get; set; }
    public int? TotalMinutes { get; set; }
    /// <summary>Đơn vào trễ / ra sớm: số phút được vào trễ / ra sớm mỗi ngày; loại đơn khác: NULL.</summary>
    public int? LateInMinutes { get; set; }
    public int? EarlyOutMinutes { get; set; }
    public string? Reason { get; set; }
    public DateTime? SubmittedAtUtc { get; set; }
    /// <summary>true = đơn được giao đích danh cho bạn; false = đơn chưa có người duyệt, bạn thấy vì có quyền duyệt thay.</summary>
    public bool AssignedToMe { get; set; }
    /// <summary>T29: cấp đang chờ quyết định (1 = quản lý trực tiếp) trên tổng số cấp đã chốt lúc gửi; đơn một cấp = 1 / 1.</summary>
    public int ApprovalLevel { get; set; } = 1;
    public int ApprovalLevelCount { get; set; } = 1;
    /// <summary>Mô tả cấp đang chờ (vd. "Nghỉ trên 3 ngày"); NULL với đơn một cấp.</summary>
    public string? ApprovalLevelName { get; set; }
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;
}

/// <summary>Kết quả tải một tệp đính kèm của đơn TA (lưu qua IDocumentStorageService).</summary>
public class TaRequestAttachmentDto
{
    public Guid DocumentId { get; set; }
    public string FileName { get; set; } = string.Empty;
    public long FileSizeBytes { get; set; }
}

// =====================================================================================
// Lịch của ngày — đầu vào để sinh khoảng (sp_Ta_Request_ScheduleDay_GetList)
// =====================================================================================

public class TaRequestScheduleDay
{
    private List<TaRequestSchedulePeriod>? _periods;

    public DateOnly WorkDate { get; set; }
    /// <summary>Workday / Weekend / Holiday; NULL khi chưa gán lịch.</summary>
    public string? DayType { get; set; }
    public bool HasEmployment { get; set; }
    /// <summary>Các khoảng KHÔNG phải OT của ca, JSON do SP trả về.</summary>
    public string? PeriodsJson { get; set; }

    public List<TaRequestSchedulePeriod> Periods
    {
        get => _periods ??= TaJson.ParseList<TaRequestSchedulePeriod>(PeriodsJson);
        set => _periods = value;
    }
}

public class TaRequestSchedulePeriod
{
    public int StartOffsetMinutes { get; set; }
    public int EndOffsetMinutes { get; set; }
    public bool IsWorking { get; set; }
}

// =====================================================================================
// Đơn nghỉ
// =====================================================================================

/// <summary>Nội dung đơn nghỉ do NHÂN VIÊN tự lập — không có EmployeeId: backend lấy từ tài khoản đăng nhập.</summary>
public class CreateMyTaLeaveRequestRequest
{
    public Guid LeaveTypeId { get; set; }
    public DateTime FromDate { get; set; }
    public DateTime ToDate { get; set; }
    /// <summary>Day | HalfDay | Hour.</summary>
    public string Unit { get; set; } = "Day";
    /// <summary>AM | PM — chỉ khi Unit = HalfDay.</summary>
    public string? HalfDaySession { get; set; }
    /// <summary>"HH:mm" — chỉ khi Unit = Hour.</summary>
    public string? StartTime { get; set; }
    /// <summary>"HH:mm" — chỉ khi Unit = Hour.</summary>
    public string? EndTime { get; set; }
    public string? Reason { get; set; }
    public List<Guid>? AttachmentDocumentIds { get; set; }
    /// <summary>true = gửi duyệt ngay; false = lưu nháp.</summary>
    public bool Submit { get; set; } = true;
}

/// <summary>HR lập đơn thay nhân viên (quyền <c>ta.leave_request.create</c> tại pháp nhân của nhân viên).</summary>
public class CreateTaLeaveRequestRequest : CreateMyTaLeaveRequestRequest
{
    public Guid EmployeeId { get; set; }
    /// <summary>Lập + gửi + duyệt luôn trong một lần gọi (cần Submit = true). Duyệt không được thì đơn vẫn ở trạng thái đã gửi.</summary>
    public bool ApproveNow { get; set; }
}

public class TaLeaveRequestResultDto
{
    /// <summary>Chỉ khi ApproveNow bị từ chối: lý do bước duyệt không thực hiện được (đơn vẫn được lập và gửi duyệt).</summary>
    public string? ApproveNowFailedReason { get; set; }
    public Guid Id { get; set; }
    public string Status { get; set; } = string.Empty;
    public int TotalMinutes { get; set; }
    public decimal TotalDays { get; set; }
    /// <summary>Tài khoản của người duyệt được giao; NULL khi đơn chuyển cho người có quyền duyệt (Phòng Nhân sự) hoặc còn là nháp.</summary>
    public Guid? ApproverUserId { get; set; }
}

public class TaLeaveRequestQuery
{
    public Guid? LegalEntityId { get; set; }
    public Guid? EmployeeId { get; set; }
    public Guid? LeaveTypeId { get; set; }
    public string? Status { get; set; }
    /// <summary>Đơn có ngày nghỉ giao với khoảng [FromDate, ToDate].</summary>
    public DateTime? FromDate { get; set; }
    public DateTime? ToDate { get; set; }
    public string? SearchTerm { get; set; }
    /// <summary>FromDate | EmployeeName | EmployeeCode | LeaveTypeName | Status | TotalDays | SubmittedAtUtc; bỏ trống = đơn mới nhất trước.</summary>
    public string? SortBy { get; set; }
    public string? SortOrder { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 20;
}

public class MyTaLeaveRequestQuery
{
    public string? Status { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 20;
}

public class TaLeaveRequestListItemDto
{
    public Guid Id { get; set; }
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string? EmployeeName { get; set; }
    public string? Department { get; set; }
    public Guid LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public Guid LeaveTypeId { get; set; }
    public string LeaveTypeCode { get; set; } = string.Empty;
    public string LeaveTypeName { get; set; } = string.Empty;
    public string? PayType { get; set; }
    public DateTime FromDate { get; set; }
    public DateTime ToDate { get; set; }
    /// <summary>Day | HalfDay | Hour (đơn vị của các khoảng nghỉ).</summary>
    public string? Unit { get; set; }
    public string? HalfDaySession { get; set; }
    public int TotalMinutes { get; set; }
    public decimal TotalDays { get; set; }
    public string? Reason { get; set; }
    public string Status { get; set; } = string.Empty;
    public DateTime? SubmittedAtUtc { get; set; }
    public DateTime? DecidedAtUtc { get; set; }
    public Guid? DecidedByUserId { get; set; }
    public string? DecidedByName { get; set; }
    public string? DecisionNote { get; set; }
    /// <summary>Người duyệt đang được giao (đơn chờ duyệt); NULL = người có quyền duyệt của pháp nhân.</summary>
    public Guid? ApproverUserId { get; set; }
    public string? ApproverName { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;
}

public class TaLeaveRequestDetailDto : TaLeaveRequestListItemDto
{
    public Guid? CreatedByUserId { get; set; }
    public string? CreatedByName { get; set; }
    public int AttachmentCount { get; set; }
    /// <summary>Đơn của chính người đang xem.</summary>
    public bool IsMine { get; set; }
    /// <summary>Người đang xem được duyệt / từ chối đơn này (được giao hoặc có quyền duyệt thay, và không phải chủ đơn).</summary>
    public bool CanDecide { get; set; }
    /// <summary>Người đang xem có quyền duyệt thay tại pháp nhân của đơn (HR được hủy thay).</summary>
    public bool CanHrCancel { get; set; }
    /// <summary>Người đang xem có quyền lập đơn thay tại pháp nhân của đơn (HR được gửi duyệt đơn nháp).</summary>
    public bool CanHrSubmit { get; set; }
    public List<TaLeaveRequestIntervalDto> Intervals { get; set; } = new();
    public List<TaRequestHistoryDto> History { get; set; } = new();
}

public class TaLeaveRequestIntervalDto
{
    public DateTime WorkDate { get; set; }
    public string Unit { get; set; } = string.Empty;
    public string? HalfDaySession { get; set; }
    public DateTime StartAt { get; set; }
    public DateTime EndAt { get; set; }
    public int Minutes { get; set; }
}

/// <summary>Một dòng lịch sử duyệt (Wf_History của quy trình gắn với đơn).</summary>
public class TaRequestHistoryDto
{
    public string Action { get; set; } = string.Empty;
    public string? FromState { get; set; }
    public string? ToState { get; set; }
    public Guid ActorUserId { get; set; }
    public string? ActorName { get; set; }
    public string? Comments { get; set; }
    public DateTime OccurredAtUtc { get; set; }
}

/// <summary>Loại nghỉ chọn được khi lập đơn (dùng chung + riêng của pháp nhân, đang dùng).</summary>
public class TaLeaveTypeOptionDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string PayType { get; set; } = string.Empty;
    public bool AllowDay { get; set; }
    public bool AllowHalfDay { get; set; }
    public bool AllowHour { get; set; }
    public bool RequiresAttachment { get; set; }
    public decimal? MaxDaysPerRequest { get; set; }
    [JsonIgnore]
    public int OrderIndex { get; set; }
}
