using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Events;

// TA — sự kiện của khu vực log chấm công. Phát bằng BaseEntity.AddDomainEvent → interceptor ghi System_OutboxMessages
// trong cùng transaction với nghiệp vụ. Bên tiêu thụ: tính lại bảng công khi log thay đổi (T18, spec §5.2).

/// <summary>
/// Một log chấm công vừa được thêm hoặc bị hủy (void) — bảng công của <see cref="EmployeeId"/> quanh ngày
/// <see cref="LogDate"/> cần tính lại. Log không bao giờ bị sửa giờ hay xóa nên chỉ có hai loại thay đổi.
/// </summary>
public sealed record TaAttendanceLogChangedEvent : IDomainEvent
{
    public const string Added = "Added";
    public const string Voided = "Voided";

    public Guid EventId { get; init; } = Guid.NewGuid();
    public DateTime OccurredOnUtc { get; init; } = DateTime.UtcNow;
    public Guid LogId { get; init; }
    public Guid EmployeeId { get; init; }
    public Guid LegalEntityId { get; init; }
    /// <summary>Ngày của log theo giờ địa phương của pháp nhân. Ca qua đêm: bên tiêu thụ tự xét thêm ngày liền trước.</summary>
    public DateOnly LogDate { get; init; }
    /// <summary>Giờ log (địa phương, đã cắt về phút).</summary>
    public DateTime LogTime { get; init; }
    /// <summary><see cref="Added"/> | <see cref="Voided"/>.</summary>
    public string Change { get; init; } = Added;
    public Guid? ActorUserId { get; init; }
}
