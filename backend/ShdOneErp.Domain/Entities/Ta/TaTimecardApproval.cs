using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Ta;

/// <summary>Trạng thái đối tượng duyệt bảng công theo đơn vị (CK_Ta_TimecardApprovals_Status).</summary>
public static class TaTimecardApprovalStatuses
{
    /// <summary>Chờ duyệt ở bước đầu của quy trình.</summary>
    public const string Pending = "Pending";
    /// <summary>Đã qua ít nhất một bước, còn bước sau (quy trình nhiều cấp, TA-DEC-03).</summary>
    public const string InProgress = "InProgress";
    public const string Approved = "Approved";
    public const string Rejected = "Rejected";
}

/// <summary>
/// Đối tượng duyệt bảng công của MỘT đơn vị trong MỘT kỳ (<c>Ta_TimecardApprovals</c>, TA-DEC-03, ticket T35). Chạy qua quy trình
/// cấu hình <c>TA_TIMECARD_APPROVAL</c> (Workflow Engine); <see cref="CurrentStep"/> là trạng thái hiện tại của instance.
/// Dữ liệu bảng công của đơn vị thay đổi sau khi đã có quyết định → <see cref="ResetToPending"/> (quay về bước đầu, đếm số lần).
/// Đơn vị nào, nhân viên nào thuộc đơn vị đó, ai duyệt: quyết định ở MỘT chỗ — <c>ITaUnitApprovalPolicy</c> (Q-UNIT-1).
/// </summary>
public class TaTimecardApproval : BaseEntity
{
    public const int CommentMaxLength = 1000;

    public Guid PeriodId { get; private set; }
    public Guid OrgUnitId { get; private set; }
    public Guid? WorkflowInstanceId { get; private set; }
    public string Status { get; private set; } = TaTimecardApprovalStatuses.Pending;
    public string? CurrentStep { get; private set; }
    /// <summary>Ý kiến của quyết định gần nhất (bắt buộc khi từ chối); lịch sử đầy đủ ở Wf_History.</summary>
    public string? Comment { get; private set; }
    public DateTime? ApprovedAtUtc { get; private set; }
    /// <summary>Số lần đơn vị bị đưa về chờ duyệt vì dữ liệu thay đổi (hoặc HR gửi duyệt lại sau khi bị từ chối).</summary>
    public int ResetCount { get; private set; }

    public bool IsOpenForDecision => Status is TaTimecardApprovalStatuses.Pending or TaTimecardApprovalStatuses.InProgress;

    private TaTimecardApproval() { }

    public TaTimecardApproval(Guid periodId, Guid orgUnitId)
    {
        if (periodId == Guid.Empty || orgUnitId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_UNIT_APPROVAL_INVALID", "Đối tượng duyệt phải thuộc một kỳ và một đơn vị.");
        PeriodId = periodId;
        OrgUnitId = orgUnitId;
    }

    /// <summary>Gắn instance quy trình vừa khởi tạo; đối tượng duyệt đứng ở bước đầu.</summary>
    public void AttachWorkflow(Guid workflowInstanceId, string initialStep)
    {
        WorkflowInstanceId = workflowInstanceId;
        CurrentStep = initialStep;
        MarkUpdated();
    }

    /// <summary>Bước hiện tại được duyệt, quy trình còn bước sau.</summary>
    public void MoveToStep(string nextStep, string? comment)
    {
        EnsureOpen();
        Status = TaTimecardApprovalStatuses.InProgress;
        CurrentStep = nextStep;
        Comment = Clean(comment);
        MarkUpdated();
    }

    public void Approve(string finalStep, string? comment, DateTime nowUtc)
    {
        EnsureOpen();
        Status = TaTimecardApprovalStatuses.Approved;
        CurrentStep = finalStep;
        Comment = Clean(comment);
        ApprovedAtUtc = nowUtc;
        MarkUpdated();
    }

    public void Reject(string finalStep, string comment)
    {
        var text = Clean(comment)
            ?? throw new BusinessRuleViolationException("COMMENT_REQUIRED", "Phải ghi lý do khi từ chối bảng công đơn vị.");
        EnsureOpen();
        Status = TaTimecardApprovalStatuses.Rejected;
        CurrentStep = finalStep;
        Comment = text;
        MarkUpdated();
    }

    /// <summary>
    /// Đưa về chờ duyệt ở bước đầu (dữ liệu của đơn vị thay đổi, hoặc HR gửi duyệt lại). Trả <c>false</c> và không đổi gì khi đối
    /// tượng duyệt vẫn đang chờ ở bước đầu — chưa có quyết định nào để hủy.
    /// </summary>
    public bool ResetToPending(string initialStep)
    {
        if (Status == TaTimecardApprovalStatuses.Pending) return false;
        Status = TaTimecardApprovalStatuses.Pending;
        CurrentStep = initialStep;
        Comment = null;
        ApprovedAtUtc = null;
        ResetCount++;
        MarkUpdated();
        return true;
    }

    private void EnsureOpen()
    {
        if (!IsOpenForDecision)
            throw new BusinessRuleViolationException("TA_UNIT_APPROVAL_NOT_PENDING", "Bảng công đơn vị này không còn chờ duyệt.");
    }

    private static string? Clean(string? text) => string.IsNullOrWhiteSpace(text) ? null : text.Trim();
}

/// <summary>
/// Nhân viên thuộc đối tượng duyệt nào trong một kỳ (<c>Ta_TimecardApprovalEmployees</c>, migration 0147): kết quả của quy tắc
/// "nhân viên thuộc đơn vị nào" (<c>ITaUnitApprovalPolicy</c>) được ghi lại khi tạo / cập nhật đối tượng duyệt, để mọi chỗ khác
/// (đưa về chờ duyệt khi dữ liệu đổi, danh sách nhân viên của đơn vị, điều kiện khóa kỳ) đọc cùng một kết quả. Mỗi nhân viên
/// thuộc đúng một đối tượng duyệt trong một kỳ.
/// </summary>
public class TaTimecardApprovalEmployee
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid ApprovalId { get; private set; }
    public Guid PeriodId { get; private set; }
    public Guid EmployeeId { get; private set; }
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;

    private TaTimecardApprovalEmployee() { }

    public TaTimecardApprovalEmployee(Guid approvalId, Guid periodId, Guid employeeId)
    {
        ApprovalId = approvalId;
        PeriodId = periodId;
        EmployeeId = employeeId;
    }
}

/// <summary>
/// Entity mà thay đổi của nó là thay đổi dữ liệu của MỘT ngày công (vd. dữ liệu sửa tay của T32). Thêm / sửa / xoá một entity như vậy
/// đưa đối tượng duyệt theo đơn vị của nhân viên đó về chờ duyệt — giống như khi chính dòng <see cref="TaTimecardDay"/> thay đổi.
/// </summary>
public interface ITaTimecardDayDependent
{
    Guid TimecardDayId { get; }
}
