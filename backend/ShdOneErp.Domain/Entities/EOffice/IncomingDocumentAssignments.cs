using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.EOffice;

/// <summary>Trạng thái một lượt phân công văn bản đến (EO-04). Mỗi văn bản tối đa một lượt <see cref="Active"/>.</summary>
public static class IncomingAssignmentStatuses
{
    /// <summary>Người chủ trì của lượt này đang giữ việc.</summary>
    public const string Active = "Active";
    /// <summary>Người chủ trì đã giao tiếp cho cấp dưới (lượt con đang xử lý).</summary>
    public const string Delegated = "Delegated";
    /// <summary>Người chủ trì chuyển lại cho người giao.</summary>
    public const string Returned = "Returned";
    /// <summary>Người giao đổi phân công: lượt này thay bằng lượt mới cùng cấp.</summary>
    public const string Replaced = "Replaced";
    public const string Completed = "Completed";
}

/// <summary>
/// Một lượt giao việc văn bản đến (VT-I03, Q5 "một lãnh đạo, giao nhiều cấp").
/// Cấp 1: lãnh đạo pháp nhân giao người chủ trì (thường là Trưởng phòng). Cấp 2+: người chủ trì giao tiếp cho chuyên viên;
/// lượt cha chuyển <see cref="IncomingAssignmentStatuses.Delegated"/> và trở lại Active khi lượt con chuyển lại.
/// </summary>
public class EOfficeIncomingDocumentAssignment : BaseEntity
{
    public const int DirectionMaxLength = 1000;
    public const int MaxLevel = 10;
    public const int MaxCoordinators = 30;

    public Guid DocumentId { get; private set; }
    public Guid? ParentAssignmentId { get; private set; }
    public int Level { get; private set; }
    public Guid AssignerUserId { get; private set; }
    public Guid LeadUserId { get; private set; }
    public DateOnly? DueDate { get; private set; }
    /// <summary>Ý kiến chỉ đạo của người giao.</summary>
    public string? Direction { get; private set; }
    public string Status { get; private set; } = IncomingAssignmentStatuses.Active;
    public DateTime? ClosedAtUtc { get; private set; }

    private EOfficeIncomingDocumentAssignment() { }

    public EOfficeIncomingDocumentAssignment(Guid documentId, EOfficeIncomingDocumentAssignment? parent, Guid assignerUserId, Guid leadUserId,
        DateOnly? dueDate, string? direction)
    {
        if (documentId == Guid.Empty) throw new BusinessRuleViolationException("DOCUMENT_NOT_FOUND", "Văn bản không hợp lệ.");
        if (leadUserId == Guid.Empty) throw new BusinessRuleViolationException("ASSIGNMENT_LEAD_REQUIRED", "Chọn người chủ trì.");
        if (leadUserId == assignerUserId)
            throw new BusinessRuleViolationException("ASSIGNMENT_SELF", "Không giao việc cho chính mình.");
        var level = parent is null ? 1 : parent.Level + 1;
        if (level > MaxLevel) throw new BusinessRuleViolationException("ASSIGNMENT_TOO_DEEP", $"Chỉ giao tiếp tối đa {MaxLevel} cấp.");
        var text = string.IsNullOrWhiteSpace(direction) ? null : direction.Trim();
        if (text is { Length: > DirectionMaxLength })
            throw new BusinessRuleViolationException("ASSIGNMENT_DIRECTION_TOO_LONG", $"Ý kiến chỉ đạo tối đa {DirectionMaxLength} ký tự.");
        DocumentId = documentId;
        ParentAssignmentId = parent?.Id;
        Level = level;
        AssignerUserId = assignerUserId;
        LeadUserId = leadUserId;
        DueDate = dueDate;
        Direction = text;
    }

    /// <summary>Lượt thay thế khi đổi phân công: cùng cấp, cùng lượt cha, cùng người giao ban đầu.</summary>
    public EOfficeIncomingDocumentAssignment ReplaceWith(Guid leadUserId, DateOnly? dueDate, string? direction, EOfficeIncomingDocumentAssignment? parent)
    {
        EnsureActive();
        var next = new EOfficeIncomingDocumentAssignment(DocumentId, parent, AssignerUserId, leadUserId, dueDate, direction);
        Close(IncomingAssignmentStatuses.Replaced);
        return next;
    }

    public void MarkDelegated()
    {
        EnsureActive();
        Status = IncomingAssignmentStatuses.Delegated;
        MarkUpdated();
    }

    /// <summary>Lượt con chuyển lại: lượt cha nhận lại việc.</summary>
    public void Reactivate()
    {
        if (Status != IncomingAssignmentStatuses.Delegated)
            throw new BusinessRuleViolationException("ASSIGNMENT_NOT_DELEGATED", "Lượt phân công không ở trạng thái đã giao tiếp.");
        Status = IncomingAssignmentStatuses.Active;
        MarkUpdated();
    }

    public void ChangeDue(DateOnly dueDate)
    {
        EnsureActive();
        DueDate = dueDate;
        MarkUpdated();
    }

    public void Close(string status)
    {
        if (status is not (IncomingAssignmentStatuses.Returned or IncomingAssignmentStatuses.Replaced or IncomingAssignmentStatuses.Completed))
            throw new BusinessRuleViolationException("ASSIGNMENT_INVALID_STATUS", "Trạng thái không hợp lệ.");
        if (status == IncomingAssignmentStatuses.Completed)
        {
            if (Status is not (IncomingAssignmentStatuses.Active or IncomingAssignmentStatuses.Delegated))
                throw new BusinessRuleViolationException("ASSIGNMENT_CLOSED", "Lượt phân công đã đóng.");
        }
        else EnsureActive();
        Status = status;
        ClosedAtUtc = DateTime.UtcNow;
        MarkUpdated();
    }

    private void EnsureActive()
    {
        if (Status != IncomingAssignmentStatuses.Active)
            throw new BusinessRuleViolationException("ASSIGNMENT_NOT_ACTIVE", "Lượt phân công này không còn đang xử lý. Tải lại để xem phân công mới nhất.");
    }
}

/// <summary>Người phối hợp của một lượt phân công: ghi được ý kiến, không bấm Hoàn thành (VT-I04).</summary>
public class EOfficeIncomingDocumentCoordinator : BaseEntity
{
    public Guid AssignmentId { get; private set; }
    public Guid UserId { get; private set; }

    private EOfficeIncomingDocumentCoordinator() { }

    public EOfficeIncomingDocumentCoordinator(Guid assignmentId, Guid userId)
    {
        if (userId == Guid.Empty) throw new BusinessRuleViolationException("ASSIGNMENT_INVALID_COORDINATOR", "Người phối hợp không hợp lệ.");
        AssignmentId = assignmentId;
        UserId = userId;
    }
}

/// <summary>Loại nhắc hạn văn bản đến (EO-08, VT-L03).</summary>
public static class IncomingDueReminderKinds
{
    /// <summary>Từ ngày làm việc liền trước hạn.</summary>
    public const string DueSoon = "DueSoon";
    /// <summary>Sau ngày hạn, chưa hoàn thành.</summary>
    public const string Overdue = "Overdue";
}

/// <summary>
/// Đã nhắc hạn một văn bản (EO-08). Duy nhất theo (văn bản, loại, hạn): mỗi hạn nhắc một lần mỗi loại; đổi hạn thì hạn mới được nhắc lại.
/// </summary>
public class EOfficeIncomingDocumentReminder : BaseEntity
{
    public Guid DocumentId { get; private set; }
    public string Kind { get; private set; } = IncomingDueReminderKinds.DueSoon;
    public DateOnly DueDate { get; private set; }

    private EOfficeIncomingDocumentReminder() { }

    public EOfficeIncomingDocumentReminder(Guid documentId, string kind, DateOnly dueDate)
    {
        if (kind is not (IncomingDueReminderKinds.DueSoon or IncomingDueReminderKinds.Overdue))
            throw new BusinessRuleViolationException("REMINDER_INVALID_KIND", "Loại nhắc hạn không hợp lệ.");
        DocumentId = documentId;
        Kind = kind;
        DueDate = dueDate;
    }
}
