using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Ta;

/// <summary>
/// Điều kiện thêm cấp duyệt (TA-DEC-04) — khớp CHECK <c>CK_Ta_ApprovalLevelRules_Condition</c>. Mỗi điều kiện chỉ dùng cho
/// một loại đơn, trừ <see cref="Always"/> (mọi loại đơn).
/// </summary>
public static class TaApprovalConditions
{
    /// <summary>Mọi đơn của loại đó.</summary>
    public const string Always = "Always";
    /// <summary>Đơn nghỉ dài hơn N ngày (tổng ngày công của đơn).</summary>
    public const string LeaveDaysAbove = "LeaveDaysAbove";
    /// <summary>Đơn công tác nước ngoài.</summary>
    public const string MissionOverseas = "MissionOverseas";
    /// <summary>Tổng OT trong tháng (đã duyệt + đang chờ, tính cả đơn này) vượt N giờ.</summary>
    public const string OtMonthHoursAbove = "OtMonthHoursAbove";

    public static readonly IReadOnlyList<string> All = new[] { Always, LeaveDaysAbove, MissionOverseas, OtMonthHoursAbove };

    /// <summary>Loại đơn mà điều kiện áp dụng; NULL = mọi loại đơn.</summary>
    public static string? RequestTypeOf(string condition) => condition switch
    {
        LeaveDaysAbove => TaLeaveRequest.TypeCode,
        MissionOverseas => TaMissionRequest.TypeCode,
        OtMonthHoursAbove => TaOtRequest.TypeCode,
        _ => null
    };

    public static bool NeedsThreshold(string condition) => condition is LeaveDaysAbove or OtMonthHoursAbove;
}

/// <summary>Các loại đơn có duyệt mà quy tắc cấp duyệt nhắm tới — cùng mã với <c>TaRequestBase.RequestType</c>.</summary>
public static class TaApprovalRequestTypes
{
    public static readonly IReadOnlyList<string> All = new[]
    {
        TaLeaveRequest.TypeCode, TaMissionRequest.TypeCode, TaOtRequest.TypeCode, TaLateEarlyRequest.TypeCode, TaAttendanceExplanation.TypeCode
    };
}

/// <summary>
/// Số liệu của MỘT đơn mà các điều kiện cần (tính lúc gửi duyệt). Ô không thuộc loại đơn để NULL.
/// <see cref="OtMonthMinutes"/> = phút OT trong tháng của ngày làm thêm, đã gồm đơn đang gửi.
/// </summary>
public sealed record TaApprovalFacts(string RequestType, decimal? LeaveDays = null, string? MissionKind = null, int? OtMonthMinutes = null)
{
    public static TaApprovalFacts Of(string requestType) => new(requestType);
    public static TaApprovalFacts ForLeave(decimal days) => new(TaLeaveRequest.TypeCode, LeaveDays: days);
    public static TaApprovalFacts ForMission(string kind) => new(TaMissionRequest.TypeCode, MissionKind: kind);
    public static TaApprovalFacts ForOt(int monthMinutes) => new(TaOtRequest.TypeCode, OtMonthMinutes: monthMinutes);
}

/// <summary>Nội dung một quy tắc do HR nhập. <see cref="ApproverEmployeeId"/> NULL = người có quyền duyệt thay của pháp nhân.</summary>
public sealed record TaApprovalLevelRuleValues(
    string RequestType,
    string ConditionType,
    decimal? Threshold,
    Guid? ApproverEmployeeId,
    int SortOrder,
    bool IsActive,
    string? Note);

/// <summary>Một quy tắc bị vi phạm: mã lỗi, ô nhập liên quan (camelCase) và thông báo.</summary>
public sealed record TaApprovalLevelRuleError(string Code, string Field, string Message);

/// <summary>
/// Quy tắc thêm MỘT cấp duyệt cho một loại đơn tại một pháp nhân (TA-DEC-04, T29): khi đơn khớp điều kiện thì sau cấp quản
/// lý trực tiếp có thêm cấp này, do <see cref="ApproverEmployeeId"/> (hoặc người có quyền duyệt thay) quyết định.
/// Quy tắc chỉ được đọc LÚC GỬI DUYỆT: chuỗi cấp của đơn đã gửi được chốt ở <see cref="TaRequestApprovalStep"/>, nên sửa / xóa
/// quy tắc không làm thay đổi đơn đã gửi.
/// </summary>
public class TaApprovalLevelRule : BaseEntity
{
    public const int NoteMaxLength = 500;
    public const decimal MaxThreshold = 9999m;
    public const int MaxSortOrder = 99;

    public Guid LegalEntityId { get; private set; }
    public string RequestType { get; private set; } = string.Empty;
    public string ConditionType { get; private set; } = TaApprovalConditions.Always;
    public decimal? Threshold { get; private set; }
    public Guid? ApproverEmployeeId { get; private set; }
    public int SortOrder { get; private set; } = 1;
    public bool IsActive { get; private set; } = true;
    public string? Note { get; private set; }
    public Guid? CreatedByUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }

    private TaApprovalLevelRule() { }

    public TaApprovalLevelRule(Guid legalEntityId, TaApprovalLevelRuleValues values, Guid? userId)
    {
        if (legalEntityId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_LEGAL_ENTITY_REQUIRED", "Phải chọn pháp nhân.");
        LegalEntityId = legalEntityId;
        CreatedByUserId = userId;
        Apply(values);
    }

    public void Update(TaApprovalLevelRuleValues values, Guid? userId)
    {
        Apply(values);
        UpdatedByUserId = userId;
        MarkUpdated();
    }

    /// <summary>Đơn có số liệu <paramref name="facts"/> có cần thêm cấp này không (quy tắc ngừng dùng → không bao giờ).</summary>
    public bool Matches(TaApprovalFacts facts)
    {
        if (!IsActive || !string.Equals(facts.RequestType, RequestType, StringComparison.Ordinal)) return false;
        return ConditionType switch
        {
            TaApprovalConditions.Always => true,
            TaApprovalConditions.LeaveDaysAbove => facts.LeaveDays > Threshold,
            TaApprovalConditions.MissionOverseas => facts.MissionKind == TaMissionKinds.Overseas,
            TaApprovalConditions.OtMonthHoursAbove => facts.OtMonthMinutes > Threshold * 60m,
            _ => false
        };
    }

    /// <summary>Mô tả ngắn của điều kiện (chốt vào bước duyệt để lịch sử còn đọc được khi quy tắc đổi).</summary>
    public string Describe() => ConditionType switch
    {
        TaApprovalConditions.LeaveDaysAbove => $"Nghỉ trên {Threshold:0.##} ngày",
        TaApprovalConditions.MissionOverseas => "Công tác nước ngoài",
        TaApprovalConditions.OtMonthHoursAbove => $"OT trong tháng trên {Threshold:0.##} giờ",
        _ => "Mọi đơn"
    };

    public static TaApprovalLevelRuleValues Normalize(TaApprovalLevelRuleValues v)
    {
        var type = TaApprovalRequestTypes.All.FirstOrDefault(t => string.Equals(t, v.RequestType?.Trim(), StringComparison.OrdinalIgnoreCase))
                   ?? v.RequestType?.Trim() ?? string.Empty;
        var condition = TaApprovalConditions.All.FirstOrDefault(c => string.Equals(c, v.ConditionType?.Trim(), StringComparison.OrdinalIgnoreCase))
                        ?? v.ConditionType?.Trim() ?? string.Empty;
        return v with
        {
            RequestType = type,
            ConditionType = condition,
            Threshold = TaApprovalConditions.NeedsThreshold(condition) ? v.Threshold : null,
            ApproverEmployeeId = v.ApproverEmployeeId == Guid.Empty ? null : v.ApproverEmployeeId,
            Note = string.IsNullOrWhiteSpace(v.Note) ? null : v.Note.Trim()
        };
    }

    /// <summary>Lỗi đầu tiên của nội dung đã <see cref="Normalize"/>; NULL = hợp lệ.</summary>
    public static TaApprovalLevelRuleError? Check(TaApprovalLevelRuleValues raw)
    {
        var v = Normalize(raw);
        if (!TaApprovalRequestTypes.All.Contains(v.RequestType))
            return new("REQUEST_TYPE_INVALID", "requestType", "Loại đơn không hợp lệ.");
        if (!TaApprovalConditions.All.Contains(v.ConditionType))
            return new("CONDITION_INVALID", "conditionType", "Điều kiện không hợp lệ.");
        if (TaApprovalConditions.RequestTypeOf(v.ConditionType) is { } only && only != v.RequestType)
            return new("CONDITION_NOT_FOR_TYPE", "conditionType", "Điều kiện này không dùng cho loại đơn đã chọn.");
        if (TaApprovalConditions.NeedsThreshold(v.ConditionType))
        {
            if (v.Threshold == null) return new("THRESHOLD_REQUIRED", "threshold", "Phải nhập ngưỡng của điều kiện.");
            if (v.Threshold <= 0 || v.Threshold > MaxThreshold || decimal.Round(v.Threshold.Value, 2) != v.Threshold)
                return new("THRESHOLD_OUT_OF_RANGE", "threshold", $"Ngưỡng phải lớn hơn 0, tối đa {MaxThreshold:0} và tối đa 2 chữ số thập phân.");
        }
        if (v.SortOrder < 1 || v.SortOrder > MaxSortOrder)
            return new("SORT_ORDER_OUT_OF_RANGE", "sortOrder", $"Thứ tự cấp từ 1 đến {MaxSortOrder}.");
        if (v.Note is { Length: > NoteMaxLength })
            return new("NOTE_TOO_LONG", "note", $"Ghi chú tối đa {NoteMaxLength} ký tự.");
        return null;
    }

    private void Apply(TaApprovalLevelRuleValues values)
    {
        var v = Normalize(values);
        if (Check(v) is { } error)
            throw new BusinessRuleViolationException($"TA_{error.Code}", error.Message);
        RequestType = v.RequestType;
        ConditionType = v.ConditionType;
        Threshold = v.Threshold;
        ApproverEmployeeId = v.ApproverEmployeeId;
        SortOrder = v.SortOrder;
        IsActive = v.IsActive;
        Note = v.Note;
    }
}

/// <summary>Trạng thái một cấp duyệt của đơn — khớp CHECK <c>CK_Ta_RequestApprovalSteps_Status</c>.</summary>
public static class TaApprovalStepStatuses
{
    /// <summary>Cấp sau, chưa tới lượt.</summary>
    public const string Waiting = "Waiting";
    /// <summary>Cấp đang chờ quyết định.</summary>
    public const string Pending = "Pending";
    public const string Approved = "Approved";
    public const string Rejected = "Rejected";
    /// <summary>Đơn bị hủy khi cấp này chưa quyết định.</summary>
    public const string Cancelled = "Cancelled";
}

/// <summary>
/// Một cấp duyệt ĐÃ CHỐT của một đơn (T29): ghi lúc gửi duyệt khi đơn có từ hai cấp trở lên (đơn một cấp không có dòng nào,
/// y như T19). Người duyệt của cấp được giải ra tài khoản ngay lúc gửi; <c>NULL</c> = người có quyền duyệt thay của pháp nhân.
/// Không có RowVersion: mọi thay đổi đi cùng thay đổi của đơn (đơn có RowVersion) trong cùng một lần lưu.
/// </summary>
public class TaRequestApprovalStep
{
    public const int DescriptionMaxLength = 300;

    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid WorkflowInstanceId { get; private set; }
    public string RequestType { get; private set; } = string.Empty;
    public Guid RequestId { get; private set; }
    public int LevelNo { get; private set; }
    /// <summary>Quy tắc sinh ra cấp này; NULL = cấp quản lý trực tiếp. Không khóa ngoại: quy tắc được xóa mà bước vẫn còn.</summary>
    public Guid? RuleId { get; private set; }
    public string Description { get; private set; } = string.Empty;
    public Guid? ApproverUserId { get; private set; }
    public string Status { get; private set; } = TaApprovalStepStatuses.Waiting;
    public Guid? DecidedByUserId { get; private set; }
    public DateTime? DecidedAtUtc { get; private set; }
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;

    private TaRequestApprovalStep() { }

    public TaRequestApprovalStep(Guid workflowInstanceId, string requestType, Guid requestId, int levelNo, Guid? ruleId, string description, Guid? approverUserId)
    {
        if (levelNo < 1) throw new BusinessRuleViolationException("TA_APPROVAL_LEVEL_INVALID", "Cấp duyệt bắt đầu từ 1.");
        WorkflowInstanceId = workflowInstanceId;
        RequestType = requestType;
        RequestId = requestId;
        LevelNo = levelNo;
        RuleId = ruleId;
        Description = description.Length > DescriptionMaxLength ? description[..DescriptionMaxLength] : description;
        ApproverUserId = approverUserId;
        Status = levelNo == 1 ? TaApprovalStepStatuses.Pending : TaApprovalStepStatuses.Waiting;
    }

    public void Activate()
    {
        Require(Status == TaApprovalStepStatuses.Waiting);
        Status = TaApprovalStepStatuses.Pending;
    }

    public void Decide(bool approve, Guid userId)
    {
        Require(Status == TaApprovalStepStatuses.Pending);
        Status = approve ? TaApprovalStepStatuses.Approved : TaApprovalStepStatuses.Rejected;
        DecidedByUserId = userId;
        DecidedAtUtc = DateTime.UtcNow;
    }

    /// <summary>Đơn bị hủy: cấp chưa quyết định chuyển sang Cancelled; cấp đã quyết định giữ nguyên.</summary>
    public void CancelIfOpen()
    {
        if (Status is TaApprovalStepStatuses.Pending or TaApprovalStepStatuses.Waiting)
            Status = TaApprovalStepStatuses.Cancelled;
    }

    private static void Require(bool condition)
    {
        if (!condition) throw new BusinessRuleViolationException("TA_APPROVAL_STEP_INVALID_STATUS", "Cấp duyệt không ở trạng thái cho phép thao tác này.");
    }
}
