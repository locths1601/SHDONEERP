using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Events;

namespace ShdOneErp.Domain.Entities.Ta;

/// <summary>Trạng thái chung của mọi đơn TA (spec §3.4) — khớp CHECK của các bảng <c>Ta_*Requests</c> / <c>Ta_AttendanceExplanations</c>.</summary>
public static class TaRequestStatuses
{
    public const string Draft = "Draft";
    public const string Submitted = "Submitted";
    public const string Approved = "Approved";
    public const string Rejected = "Rejected";
    public const string Cancelled = "Cancelled";

    public static readonly IReadOnlyList<string> All = new[] { Draft, Submitted, Approved, Rejected, Cancelled };
}

/// <summary>
/// Phần chung của mọi đơn TA có duyệt (nghỉ, công tác, OT, trễ/sớm, giải trình): chủ đơn, pháp nhân, trạng thái,
/// quy trình duyệt và người quyết định. Chỉ nhân duyệt (<c>ITaApprovalKernel</c>) gọi các hàm chuyển trạng thái;
/// loại đơn cụ thể chỉ thêm cột riêng và khai báo <see cref="RequestType"/> / khoảng ngày ảnh hưởng.
/// Duyệt, và hủy sau khi đã duyệt, phát domain event (outbox) để tính lại công.
/// </summary>
public abstract class TaRequestBase : BaseEntity
{
    public Guid EmployeeId { get; private set; }
    public Guid LegalEntityId { get; private set; }
    public string Status { get; private set; } = TaRequestStatuses.Draft;
    public Guid? WorkflowInstanceId { get; private set; }
    public DateTime? SubmittedAtUtc { get; private set; }
    public DateTime? DecidedAtUtc { get; private set; }
    public Guid? DecidedByUserId { get; private set; }
    public string? DecisionNote { get; private set; }
    public Guid? CreatedByUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }

    /// <summary>Mã loại đơn (<c>Leave</c>, <c>Mission</c>…) — đi kèm trong domain event.</summary>
    public abstract string RequestType { get; }

    /// <summary>Ngày đầu mà đơn ảnh hưởng tới bảng công.</summary>
    public abstract DateOnly EffectFromDate { get; }

    /// <summary>Ngày cuối mà đơn ảnh hưởng tới bảng công.</summary>
    public abstract DateOnly EffectToDate { get; }

    protected TaRequestBase() { }

    protected TaRequestBase(Guid employeeId, Guid legalEntityId, Guid? createdByUserId)
    {
        if (employeeId == Guid.Empty || legalEntityId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_EMPLOYEE_REQUIRED", "Phải chọn nhân viên.");
        EmployeeId = employeeId;
        LegalEntityId = legalEntityId;
        CreatedByUserId = createdByUserId;
    }

    public void MarkSubmitted(Guid workflowInstanceId, Guid userId)
    {
        Require(Status == TaRequestStatuses.Draft, "Chỉ gửi duyệt được đơn nháp.");
        Status = TaRequestStatuses.Submitted;
        WorkflowInstanceId = workflowInstanceId;
        SubmittedAtUtc = DateTime.UtcNow;
        Touch(userId);
    }

    public void MarkApproved(Guid userId, string? note)
    {
        Require(Status == TaRequestStatuses.Submitted, "Chỉ duyệt được đơn đang chờ duyệt.");
        Decide(TaRequestStatuses.Approved, userId, note);
        AddDomainEvent(new TaRequestApprovedEvent(RequestType, Id, EmployeeId, LegalEntityId, EffectFromDate, EffectToDate, userId));
    }

    /// <summary>
    /// Một cấp duyệt (chưa phải cấp cuối) đã đồng ý: đơn vẫn chờ duyệt, chỉ đổi phiên bản dòng để người đang cầm bản cũ bị
    /// từ chối (T29). Không phát event: bảng công chỉ đổi khi đơn được duyệt ở cấp cuối.
    /// </summary>
    public void MarkLevelApproved(Guid userId)
    {
        Require(Status == TaRequestStatuses.Submitted, "Chỉ duyệt được đơn đang chờ duyệt.");
        Touch(userId);
    }

    public void MarkRejected(Guid userId, string note)
    {
        Require(Status == TaRequestStatuses.Submitted, "Chỉ từ chối được đơn đang chờ duyệt.");
        if (string.IsNullOrWhiteSpace(note))
            throw new BusinessRuleViolationException("TA_REJECT_NOTE_REQUIRED", "Phải ghi lý do từ chối.");
        Decide(TaRequestStatuses.Rejected, userId, note);
    }

    /// <summary>Hủy đơn nháp / đang chờ / đã duyệt. Hủy đơn ĐÃ DUYỆT phát event để gỡ hiệu lực trên bảng công.</summary>
    public void MarkCancelled(Guid userId, string? note)
    {
        Require(Status is TaRequestStatuses.Draft or TaRequestStatuses.Submitted or TaRequestStatuses.Approved, "Đơn đã kết thúc, không hủy được.");
        var wasApproved = Status == TaRequestStatuses.Approved;
        Decide(TaRequestStatuses.Cancelled, userId, note);
        if (wasApproved)
            AddDomainEvent(new TaRequestCancelledAfterApprovalEvent(RequestType, Id, EmployeeId, LegalEntityId, EffectFromDate, EffectToDate, userId));
    }

    protected void Touch(Guid? userId)
    {
        UpdatedByUserId = userId;
        MarkUpdated();
    }

    private void Decide(string status, Guid userId, string? note)
    {
        if (note != null && note.Trim().Length > 1000)
            throw new BusinessRuleViolationException("TA_DECISION_NOTE_TOO_LONG", "Ý kiến tối đa 1000 ký tự.");
        Status = status;
        DecidedAtUtc = DateTime.UtcNow;
        DecidedByUserId = userId;
        DecisionNote = string.IsNullOrWhiteSpace(note) ? null : note.Trim();
        Touch(userId);
    }

    private static void Require(bool condition, string message)
    {
        if (!condition) throw new BusinessRuleViolationException("TA_REQUEST_INVALID_STATUS", message);
    }
}
