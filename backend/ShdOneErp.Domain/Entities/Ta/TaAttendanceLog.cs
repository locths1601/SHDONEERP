using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Events;

namespace ShdOneErp.Domain.Entities.Ta;

/// <summary>Nguồn của log chấm công (CHECK CK_Ta_AttendanceLogs_Source; <see cref="Manual"/> thêm ở migration 20261205_0117).</summary>
public static class TaLogSources
{
    public const string Device = "Device";
    public const string Mobile = "Mobile";
    public const string Web = "Web";
    public const string Import = "Import";
    public const string Explanation = "Explanation";
    /// <summary>HR nhập tay (Q-LOGSRC, TBD – default applied).</summary>
    public const string Manual = "Manual";

    public static readonly IReadOnlyList<string> All = new[] { Device, Mobile, Web, Import, Explanation, Manual };
}

public static class TaLogStatuses
{
    public const string Active = "Active";
    public const string Voided = "Voided";

    public static readonly IReadOnlyList<string> All = new[] { Active, Voided };
}

/// <summary>
/// Một lần chấm công (spec §3.3, bảng Ta_AttendanceLogs). Log KHÔNG sửa, KHÔNG xóa: muốn bỏ thì hủy (void) kèm lý do,
/// dòng vẫn còn để tra cứu; engine chỉ đọc log <see cref="TaLogStatuses.Active"/>. Giờ log là giờ địa phương của
/// pháp nhân, cắt về phút. Mỗi lần thêm / hủy phát <see cref="TaAttendanceLogChangedEvent"/>.
/// </summary>
public class TaAttendanceLog : BaseEntity
{
    public const int VoidReasonMaxLength = 500;
    /// <summary>
    /// Index duy nhất có lọc (migration 20261205_0129): mỗi nhân viên, mỗi phút chỉ một log <see cref="TaLogStatuses.Active"/>.
    /// Mọi nguồn ghi log (nhập tay, tệp, web, máy, giải trình) phải coi lỗi trùng khóa trên index này là "log đã có".
    /// </summary>
    public const string ActiveMinuteIndexName = "UX_Ta_AttendanceLogs_ActiveEmployeeMinute";

    public Guid EmployeeId { get; private set; }
    public Guid LegalEntityId { get; private set; }
    /// <summary>Giờ địa phương của pháp nhân, cắt về phút.</summary>
    public DateTime LogTime { get; private set; }
    public string Source { get; private set; } = string.Empty;
    public Guid? DeviceId { get; private set; }
    public decimal? Latitude { get; private set; }
    public decimal? Longitude { get; private set; }
    public string? WifiBssid { get; private set; }
    public Guid? CheckInLocationId { get; private set; }
    public bool IsOutOfZone { get; private set; }
    public Guid? PhotoDocumentId { get; private set; }
    public Guid? ImportBatchId { get; private set; }
    public Guid? ExplanationId { get; private set; }
    public string Status { get; private set; } = TaLogStatuses.Active;
    public string? VoidReason { get; private set; }
    public DateTime? VoidedAtUtc { get; private set; }
    public Guid? VoidedByUserId { get; private set; }
    public Guid? CreatedByUserId { get; private set; }

    private TaAttendanceLog() { }

    /// <summary>Log do HR nhập tay cho một nhân viên.</summary>
    /// <param name="localTime">Giờ địa phương của pháp nhân; giây bị bỏ.</param>
    public static TaAttendanceLog CreateManual(Guid employeeId, Guid legalEntityId, DateTime localTime, Guid? userId)
    {
        if (employeeId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_EMPLOYEE_REQUIRED", "Phải chọn nhân viên.");
        if (legalEntityId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_LEGAL_ENTITY_REQUIRED", "Nhân viên chưa thuộc pháp nhân nào.");

        var log = new TaAttendanceLog
        {
            EmployeeId = employeeId,
            LegalEntityId = legalEntityId,
            LogTime = TruncateToMinute(localTime),
            Source = TaLogSources.Manual,
            CreatedByUserId = userId
        };
        log.RaiseChanged(TaAttendanceLogChangedEvent.Added, userId);
        return log;
    }

    /// <summary>Log nhập từ tệp (Excel / CSV) — luôn gắn với đợt nhập đã tạo ra nó.</summary>
    /// <param name="localTime">Giờ địa phương của pháp nhân; giây bị bỏ.</param>
    public static TaAttendanceLog CreateImported(Guid employeeId, Guid legalEntityId, DateTime localTime, Guid importBatchId, Guid? userId)
    {
        if (employeeId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_EMPLOYEE_REQUIRED", "Phải chọn nhân viên.");
        if (legalEntityId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_LEGAL_ENTITY_REQUIRED", "Nhân viên chưa thuộc pháp nhân nào.");
        if (importBatchId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_IMPORT_BATCH_REQUIRED", "Log nhập từ tệp phải thuộc một đợt nhập.");

        var log = new TaAttendanceLog
        {
            EmployeeId = employeeId,
            LegalEntityId = legalEntityId,
            LogTime = TruncateToMinute(localTime),
            Source = TaLogSources.Import,
            ImportBatchId = importBatchId,
            CreatedByUserId = userId
        };
        log.RaiseChanged(TaAttendanceLogChangedEvent.Added, userId);
        return log;
    }

    /// <summary>
    /// Log sinh ra khi đơn giải trình công được duyệt (T28) — luôn gắn với đơn đã tạo ra nó; hủy đơn đã duyệt thì hủy đúng các
    /// log có <see cref="ExplanationId"/> này. <paramref name="userId"/> = người duyệt.
    /// </summary>
    /// <param name="localTime">Giờ địa phương của pháp nhân; giây bị bỏ.</param>
    public static TaAttendanceLog CreateFromExplanation(Guid employeeId, Guid legalEntityId, DateTime localTime, Guid explanationId, Guid? userId)
    {
        if (employeeId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_EMPLOYEE_REQUIRED", "Phải chọn nhân viên.");
        if (legalEntityId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_LEGAL_ENTITY_REQUIRED", "Nhân viên chưa thuộc pháp nhân nào.");
        if (explanationId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_EXPLANATION_REQUIRED", "Log giải trình phải thuộc một đơn giải trình.");

        var log = new TaAttendanceLog
        {
            EmployeeId = employeeId,
            LegalEntityId = legalEntityId,
            LogTime = TruncateToMinute(localTime),
            Source = TaLogSources.Explanation,
            ExplanationId = explanationId,
            CreatedByUserId = userId
        };
        log.RaiseChanged(TaAttendanceLogChangedEvent.Added, userId);
        return log;
    }

    /// <summary>
    /// Log nhân viên tự chấm trên web ("Công của tôi", T07). Nhân viên là người đang đăng nhập; giờ là giờ máy chủ đã đổi
    /// sang giờ địa phương của pháp nhân — trình duyệt không gửi giờ.
    /// </summary>
    /// <param name="localTime">Giờ địa phương của pháp nhân; giây bị bỏ.</param>
    public static TaAttendanceLog CreateWeb(Guid employeeId, Guid legalEntityId, DateTime localTime, Guid userId)
    {
        if (employeeId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_EMPLOYEE_REQUIRED", "Phải chọn nhân viên.");
        if (legalEntityId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_LEGAL_ENTITY_REQUIRED", "Nhân viên chưa thuộc pháp nhân nào.");

        var log = new TaAttendanceLog
        {
            EmployeeId = employeeId,
            LegalEntityId = legalEntityId,
            LogTime = TruncateToMinute(localTime),
            Source = TaLogSources.Web,
            CreatedByUserId = userId
        };
        log.RaiseChanged(TaAttendanceLogChangedEvent.Added, userId);
        return log;
    }

    /// <summary>
    /// Log do máy chấm công / middleware đẩy về (T08) — luôn gắn với thiết bị đã xác thực bằng khóa API. Không có người dùng:
    /// sự kiện "log thay đổi" mang <c>ActorUserId = null</c>.
    /// </summary>
    /// <param name="localTime">Giờ địa phương của pháp nhân; giây bị bỏ.</param>
    public static TaAttendanceLog CreateFromDevice(Guid employeeId, Guid legalEntityId, DateTime localTime, Guid deviceId)
    {
        if (employeeId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_EMPLOYEE_REQUIRED", "Phải chọn nhân viên.");
        if (legalEntityId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_LEGAL_ENTITY_REQUIRED", "Nhân viên chưa thuộc pháp nhân nào.");
        if (deviceId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_DEVICE_REQUIRED", "Log từ máy chấm công phải thuộc một thiết bị.");

        var log = new TaAttendanceLog
        {
            EmployeeId = employeeId,
            LegalEntityId = legalEntityId,
            LogTime = TruncateToMinute(localTime),
            Source = TaLogSources.Device,
            DeviceId = deviceId
        };
        log.RaiseChanged(TaAttendanceLogChangedEvent.Added, null);
        return log;
    }

    /// <summary>Hủy log: dòng giữ nguyên giờ và nguồn, chỉ đổi trạng thái và ghi lý do, người hủy, thời điểm hủy.</summary>
    public void Void(string? reason, Guid? userId)
    {
        if (Status == TaLogStatuses.Voided)
            throw new BusinessRuleViolationException("TA_LOG_ALREADY_VOIDED", "Log này đã được hủy trước đó.");
        var text = NormalizeVoidReason(reason)
            ?? throw new BusinessRuleViolationException("TA_VOID_REASON_REQUIRED", "Phải nhập lý do hủy log.");
        if (text.Length > VoidReasonMaxLength)
            throw new BusinessRuleViolationException("TA_VOID_REASON_TOO_LONG", $"Lý do hủy tối đa {VoidReasonMaxLength} ký tự.");

        Status = TaLogStatuses.Voided;
        VoidReason = text;
        VoidedAtUtc = DateTime.UtcNow;
        VoidedByUserId = userId;
        MarkUpdated();
        RaiseChanged(TaAttendanceLogChangedEvent.Voided, userId);
    }

    /// <summary>Bỏ giây và phần lẻ; không đổi múi giờ (giá trị là giờ địa phương, không gắn múi giờ).</summary>
    public static DateTime TruncateToMinute(DateTime time)
        => new(time.Year, time.Month, time.Day, time.Hour, time.Minute, 0, DateTimeKind.Unspecified);

    /// <summary>Lý do hủy đã bỏ khoảng trắng hai đầu; chỉ có khoảng trắng = chưa nhập (null).</summary>
    public static string? NormalizeVoidReason(string? reason)
        => string.IsNullOrWhiteSpace(reason) ? null : reason.Trim();

    private void RaiseChanged(string change, Guid? userId)
        => AddDomainEvent(new TaAttendanceLogChangedEvent
        {
            LogId = Id,
            EmployeeId = EmployeeId,
            LegalEntityId = LegalEntityId,
            LogDate = DateOnly.FromDateTime(LogTime),
            LogTime = LogTime,
            Change = change,
            ActorUserId = userId
        });
}
