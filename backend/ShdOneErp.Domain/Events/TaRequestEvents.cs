using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Events;

// TA — sự kiện của đơn từ (spec §3.4, §5.2). Ghi bằng BaseEntity.AddDomainEvent → interceptor → System_OutboxMessages
// trong CÙNG transaction với việc đổi trạng thái đơn. Bên tiêu thụ: tính lại công (T20, T23, T25, T27, T28).
// Một kiểu sự kiện cho mọi loại đơn; phân biệt bằng RequestType (Leave, Mission, Ot, LateEarly, Explanation).

public abstract record TaRequestDomainEvent(
    string RequestType,
    Guid RequestId,
    Guid EmployeeId,
    Guid LegalEntityId,
    DateOnly FromDate,
    DateOnly ToDate,
    Guid ActorUserId) : IDomainEvent
{
    public Guid EventId { get; init; } = Guid.NewGuid();
    public DateTime OccurredOnUtc { get; init; } = DateTime.UtcNow;
}

/// <summary>Đơn vừa được duyệt: các ngày <c>FromDate..ToDate</c> của nhân viên cần tính lại.</summary>
public sealed record TaRequestApprovedEvent(
    string RequestType, Guid RequestId, Guid EmployeeId, Guid LegalEntityId, DateOnly FromDate, DateOnly ToDate, Guid ActorUserId)
    : TaRequestDomainEvent(RequestType, RequestId, EmployeeId, LegalEntityId, FromDate, ToDate, ActorUserId);

/// <summary>Đơn ĐÃ DUYỆT vừa bị hủy: hiệu lực trên bảng công phải được gỡ bằng một lần tính lại.</summary>
public sealed record TaRequestCancelledAfterApprovalEvent(
    string RequestType, Guid RequestId, Guid EmployeeId, Guid LegalEntityId, DateOnly FromDate, DateOnly ToDate, Guid ActorUserId)
    : TaRequestDomainEvent(RequestType, RequestId, EmployeeId, LegalEntityId, FromDate, ToDate, ActorUserId);
