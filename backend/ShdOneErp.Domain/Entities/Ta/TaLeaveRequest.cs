using System.Text.Json;
using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Ta;

/// <summary>Đơn vị của một khoảng nghỉ theo ngày — khớp CHECK <c>CK_Ta_LeaveRequestIntervals_Unit</c>.</summary>
public static class TaLeaveUnits
{
    public const string Day = "Day";
    public const string HalfDay = "HalfDay";
    public const string Hour = "Hour";

    public static readonly IReadOnlyList<string> All = new[] { Day, HalfDay, Hour };
}

public static class TaHalfDaySessions
{
    public const string Morning = "AM";
    public const string Afternoon = "PM";

    public static readonly IReadOnlyList<string> All = new[] { Morning, Afternoon };
}

/// <summary>
/// Một khoảng nghỉ đã tính theo ca dự kiến của ngày. <paramref name="Days"/> = phần ngày quy đổi
/// (cả ngày 1, nửa ngày 0,5, theo giờ = phút nghỉ ÷ phút chuẩn của ca) — chỉ cộng vào tổng của đơn, không lưu theo dòng.
/// </summary>
public sealed record TaRequestIntervalValues(DateOnly WorkDate, string Unit, string? HalfDaySession, DateTime StartAt, DateTime EndAt, int Minutes, decimal Days);

/// <summary>Đơn nghỉ (thay TA_EmployeeLeaveDay). Engine chỉ đọc đơn <c>Approved</c> và các khoảng của nó.</summary>
public class TaLeaveRequest : TaRequestBase
{
    public const string TypeCode = "Leave";
    public const int MaxAttachments = 10;

    private readonly List<TaLeaveRequestInterval> _intervals = new();

    public Guid LeaveTypeId { get; private set; }
    public DateOnly FromDate { get; private set; }
    public DateOnly ToDate { get; private set; }
    public int TotalMinutes { get; private set; }
    public decimal TotalDays { get; private set; }
    public string? Reason { get; private set; }
    public string? AttachmentDocumentIdsJson { get; private set; }

    public IReadOnlyCollection<TaLeaveRequestInterval> Intervals => _intervals;

    public override string RequestType => TypeCode;
    public override DateOnly EffectFromDate => FromDate;
    public override DateOnly EffectToDate => ToDate;

    private TaLeaveRequest() { }

    public TaLeaveRequest(Guid employeeId, Guid legalEntityId, Guid leaveTypeId, DateOnly fromDate, DateOnly toDate, string? reason,
        IReadOnlyCollection<Guid>? attachmentDocumentIds, Guid? userId)
        : base(employeeId, legalEntityId, userId)
    {
        if (leaveTypeId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_LEAVE_TYPE_REQUIRED", "Phải chọn loại nghỉ.");
        if (toDate < fromDate)
            throw new BusinessRuleViolationException("TA_INVALID_DATE_RANGE", "Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.");
        if (reason != null && reason.Trim().Length > 1000)
            throw new BusinessRuleViolationException("TA_REASON_TOO_LONG", "Lý do tối đa 1000 ký tự.");
        var attachments = (attachmentDocumentIds ?? Array.Empty<Guid>()).Where(id => id != Guid.Empty).Distinct().ToList();
        if (attachments.Count > MaxAttachments)
            throw new BusinessRuleViolationException("TA_TOO_MANY_ATTACHMENTS", $"Mỗi đơn tối đa {MaxAttachments} tệp đính kèm.");

        LeaveTypeId = leaveTypeId;
        FromDate = fromDate;
        ToDate = toDate;
        Reason = string.IsNullOrWhiteSpace(reason) ? null : reason.Trim();
        AttachmentDocumentIdsJson = attachments.Count == 0 ? null : JsonSerializer.Serialize(attachments);
    }

    public IReadOnlyList<Guid> GetAttachmentDocumentIds()
        => string.IsNullOrWhiteSpace(AttachmentDocumentIdsJson)
            ? Array.Empty<Guid>()
            : JsonSerializer.Deserialize<List<Guid>>(AttachmentDocumentIdsJson) ?? new List<Guid>();

    /// <summary>
    /// Thay toàn bộ khoảng nghỉ bằng kết quả tính theo lịch đã resolve (lúc tạo nháp và lần nữa lúc gửi duyệt) và
    /// cập nhật tổng phút / tổng ngày. Chỉ đơn nháp mới được đổi khoảng.
    /// </summary>
    public void SetIntervals(IReadOnlyCollection<TaRequestIntervalValues> intervals, Guid? userId)
    {
        if (Status != TaRequestStatuses.Draft)
            throw new BusinessRuleViolationException("TA_REQUEST_INVALID_STATUS", "Chỉ đơn nháp mới tính lại được khoảng nghỉ.");
        if (intervals.Count == 0)
            throw new BusinessRuleViolationException("TA_NO_WORKING_TIME", "Khoảng nghỉ không có giờ làm việc nào theo lịch.");
        if (intervals.Any(i => i.WorkDate < FromDate || i.WorkDate > ToDate))
            throw new BusinessRuleViolationException("TA_INTERVAL_OUT_OF_RANGE", "Khoảng nghỉ nằm ngoài ngày của đơn.");

        var unchanged = _intervals.Count == intervals.Count && _intervals.Zip(intervals.OrderBy(i => i.StartAt)).All(p => p.First.Matches(p.Second));
        if (!unchanged)
        {
            _intervals.Clear();
            _intervals.AddRange(intervals.OrderBy(i => i.StartAt).Select(i => new TaLeaveRequestInterval(Id, i)));
        }
        TotalMinutes = intervals.Sum(i => i.Minutes);
        TotalDays = Math.Round(intervals.Sum(i => i.Days), 3, MidpointRounding.AwayFromZero);
        Touch(userId);
    }
}

/// <summary>Khoảng nghỉ theo ngày của một đơn (không có RowVersion / UpdatedAtUtc → lớp thường, không phải BaseEntity).</summary>
public class TaLeaveRequestInterval
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid LeaveRequestId { get; private set; }
    public DateOnly WorkDate { get; private set; }
    public string Unit { get; private set; } = TaLeaveUnits.Day;
    public string? HalfDaySession { get; private set; }
    public DateTime StartAt { get; private set; }
    public DateTime EndAt { get; private set; }
    public int Minutes { get; private set; }

    private TaLeaveRequestInterval() { }

    internal TaLeaveRequestInterval(Guid leaveRequestId, TaRequestIntervalValues v)
    {
        if (!TaLeaveUnits.All.Contains(v.Unit))
            throw new BusinessRuleViolationException("TA_INVALID_LEAVE_UNIT", "Đơn vị nghỉ không hợp lệ.");
        if ((v.Unit == TaLeaveUnits.HalfDay) != (v.HalfDaySession != null) || (v.HalfDaySession != null && !TaHalfDaySessions.All.Contains(v.HalfDaySession)))
            throw new BusinessRuleViolationException("TA_INVALID_HALF_DAY_SESSION", "Nghỉ nửa ngày phải chọn buổi sáng hoặc buổi chiều.");
        if (v.EndAt <= v.StartAt || v.Minutes <= 0)
            throw new BusinessRuleViolationException("TA_INVALID_INTERVAL", "Khoảng nghỉ không hợp lệ.");

        LeaveRequestId = leaveRequestId;
        WorkDate = v.WorkDate;
        Unit = v.Unit;
        HalfDaySession = v.HalfDaySession;
        StartAt = v.StartAt;
        EndAt = v.EndAt;
        Minutes = v.Minutes;
    }

    internal bool Matches(TaRequestIntervalValues v)
        => WorkDate == v.WorkDate && Unit == v.Unit && HalfDaySession == v.HalfDaySession && StartAt == v.StartAt && EndAt == v.EndAt && Minutes == v.Minutes;

    public bool Overlaps(DateTime startAt, DateTime endAt) => StartAt < endAt && startAt < EndAt;
}
