using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Ta;

/// <summary>
/// Một thay đổi log chờ tính lại bảng công (<c>Ta_CalcLogChanges</c>, T18): ghi từ sự kiện outbox
/// <c>TaAttendanceLogChangedEvent</c>, khóa chính = EventId của sự kiện nên outbox gửi lại cùng message không sinh dòng thứ hai.
/// Worker gộp các thay đổi đang chờ (<see cref="RunId"/> null) thành lần chạy <see cref="TaCalcTriggers.LogChanged"/> rồi gắn
/// <see cref="RunId"/>. Không phải BaseEntity: dòng kỹ thuật, không phát sự kiện.
/// </summary>
public class TaCalcLogChange
{
    /// <summary>EventId của <c>TaAttendanceLogChangedEvent</c>.</summary>
    public Guid Id { get; private set; }
    public Guid LogId { get; private set; }
    public Guid LegalEntityId { get; private set; }
    public Guid EmployeeId { get; private set; }
    /// <summary>Ngày công đầu cần tính lại = ngày log − 1 (ca qua đêm: log có thể thuộc ngày công liền trước — A26).</summary>
    public DateOnly FromDate { get; private set; }
    /// <summary>Ngày của log.</summary>
    public DateOnly ToDate { get; private set; }
    public DateTime CreatedAtUtc { get; private set; }
    /// <summary>Lần chạy đã nhận thay đổi này; null = đang chờ worker gộp.</summary>
    public Guid? RunId { get; private set; }
    /// <summary>Hai worker gộp cùng lúc: chỉ một bên gắn được lần chạy, bên kia bị từ chối khi lưu.</summary>
    public byte[] RowVersion { get; private set; } = Array.Empty<byte>();

    private TaCalcLogChange() { }

    public static TaCalcLogChange Record(Guid eventId, Guid logId, Guid legalEntityId, Guid employeeId, DateOnly logDate, DateTime createdAtUtc)
    {
        if (eventId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_EVENT_ID_REQUIRED", "Sự kiện thay đổi log thiếu mã sự kiện.");
        if (legalEntityId == Guid.Empty || employeeId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_LOG_CHANGE_INVALID", "Sự kiện thay đổi log thiếu pháp nhân hoặc nhân viên.");
        return new TaCalcLogChange
        {
            Id = eventId,
            LogId = logId,
            LegalEntityId = legalEntityId,
            EmployeeId = employeeId,
            FromDate = logDate.AddDays(-1),
            ToDate = logDate,
            CreatedAtUtc = createdAtUtc,
        };
    }

    public void AssignTo(Guid runId)
    {
        if (RunId is not null)
            throw new BusinessRuleViolationException("TA_LOG_CHANGE_ALREADY_QUEUED", "Thay đổi log này đã được xếp vào một lần tính.");
        RunId = runId;
    }
}
