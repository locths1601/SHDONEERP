using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.System;

// CRM Phase B — B0: nền tảng dùng chung (DEC-15 / AS-B-01).
// FND-CAL lịch làm việc, FND-TMR hẹn giờ bền vững, CR-SYS-02 nhật ký xử lý outbox theo consumer. Migration 0090.

/// <summary>Lịch làm việc (giờ theo thứ, ngày nghỉ, múi giờ). Gán cho pháp nhân / khối / chi nhánh.</summary>
public class BusinessCalendar : BaseEntity
{
    public string Code { get; private set; } = string.Empty;
    public string Name { get; private set; } = string.Empty;

    /// <summary>Windows / IANA id, ví dụ "SE Asia Standard Time", "Korea Standard Time".</summary>
    public string TimeZoneId { get; private set; } = "SE Asia Standard Time";
    public Guid? LegalEntityId { get; private set; }
    public bool IsDefault { get; private set; }
    public bool IsActive { get; private set; } = true;
    public Guid? CreatedByUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }

    public ICollection<BusinessCalendarHour> Hours { get; private set; } = new List<BusinessCalendarHour>();
    public ICollection<BusinessCalendarHoliday> Holidays { get; private set; } = new List<BusinessCalendarHoliday>();

    private BusinessCalendar() { }

    public BusinessCalendar(string code, string name, string timeZoneId, Guid? legalEntityId, Guid? actorUserId)
    {
        if (string.IsNullOrWhiteSpace(code) || !global::System.Text.RegularExpressions.Regex.IsMatch(code.Trim().ToUpperInvariant(), "^[A-Z][A-Z0-9_]{1,39}$"))
            throw new BusinessRuleViolationException("CAL_INVALID_CODE", "Mã lịch chỉ gồm chữ in hoa, số, gạch dưới (2–40 ký tự).");
        Code = code.Trim().ToUpperInvariant();
        CreatedByUserId = actorUserId;
        Update(name, timeZoneId, legalEntityId, true, actorUserId);
    }

    public void Update(string name, string timeZoneId, Guid? legalEntityId, bool isActive, Guid? actorUserId)
    {
        if (string.IsNullOrWhiteSpace(name))
            throw new BusinessRuleViolationException("CAL_INVALID_NAME", "Nhập tên lịch.");
        if (string.IsNullOrWhiteSpace(timeZoneId))
            throw new BusinessRuleViolationException("CAL_INVALID_TIMEZONE", "Chọn múi giờ.");
        Name = name.Trim();
        TimeZoneId = timeZoneId.Trim();
        LegalEntityId = legalEntityId;
        IsActive = isActive;
        UpdatedByUserId = actorUserId;
        MarkUpdated();
    }

    public void SetDefault(bool value)
    {
        IsDefault = value;
        MarkUpdated();
    }

    /// <summary>Thay toàn bộ khung giờ làm việc theo thứ (0 = Chủ nhật … 6 = Thứ Bảy).</summary>
    public void ReplaceHours(IEnumerable<(int DayOfWeek, TimeSpan Start, TimeSpan End)> hours)
    {
        var list = hours.OrderBy(h => h.DayOfWeek).ThenBy(h => h.Start).ToList();
        foreach (var h in list)
        {
            if (h.DayOfWeek is < 0 or > 6)
                throw new BusinessRuleViolationException("CAL_INVALID_DAY", "Thứ trong tuần không hợp lệ.");
            if (h.End <= h.Start || h.Start < TimeSpan.Zero || h.End > TimeSpan.FromHours(24))
                throw new BusinessRuleViolationException("CAL_INVALID_HOURS", "Giờ kết thúc phải sau giờ bắt đầu, trong ngày.");
        }
        foreach (var day in list.GroupBy(h => h.DayOfWeek))
        {
            var ordered = day.OrderBy(h => h.Start).ToList();
            for (var i = 1; i < ordered.Count; i++)
                if (ordered[i].Start < ordered[i - 1].End)
                    throw new BusinessRuleViolationException("CAL_OVERLAP_HOURS", "Các khung giờ trong cùng một ngày không được chồng nhau.");
        }
        Hours.Clear();
        foreach (var h in list)
            Hours.Add(new BusinessCalendarHour(Id, h.DayOfWeek, h.Start, h.End));
        MarkUpdated();
    }
}

public class BusinessCalendarHour
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid CalendarId { get; private set; }
    public int DayOfWeek { get; private set; }
    public TimeSpan StartTime { get; private set; }
    public TimeSpan EndTime { get; private set; }

    private BusinessCalendarHour() { }

    public BusinessCalendarHour(Guid calendarId, int dayOfWeek, TimeSpan start, TimeSpan end)
    {
        CalendarId = calendarId;
        DayOfWeek = dayOfWeek;
        StartTime = start;
        EndTime = end;
    }
}

/// <summary>Ngày nghỉ (hoặc ngày làm bù khi IsWorkingDay = true — dùng giờ của thứ tương ứng, nếu thứ đó không làm thì dùng giờ Thứ Hai).</summary>
public class BusinessCalendarHoliday
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid CalendarId { get; private set; }
    public DateTime Date { get; private set; }
    public string Name { get; private set; } = string.Empty;
    public bool IsWorkingDay { get; private set; }
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;

    private BusinessCalendarHoliday() { }

    public BusinessCalendarHoliday(Guid calendarId, DateTime date, string name, bool isWorkingDay)
    {
        if (string.IsNullOrWhiteSpace(name))
            throw new BusinessRuleViolationException("CAL_INVALID_HOLIDAY", "Nhập tên ngày nghỉ.");
        CalendarId = calendarId;
        Date = date.Date;
        Name = name.Trim();
        IsWorkingDay = isWorkingDay;
    }
}

/// <summary>Gán lịch cho phạm vi tổ chức (thay cho cột trên Org_* — CR-ORG-01). Phân giải: chi nhánh → khối → pháp nhân → mặc định.</summary>
public class BusinessCalendarAssignment
{
    public static class ScopeTypes
    {
        public const string LegalEntity = "LegalEntity";
        public const string BusinessUnit = "BusinessUnit";
        public const string Branch = "Branch";
        public static readonly IReadOnlySet<string> All = new HashSet<string> { LegalEntity, BusinessUnit, Branch };
    }

    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid CalendarId { get; private set; }
    public string ScopeType { get; private set; } = ScopeTypes.BusinessUnit;
    public Guid ScopeId { get; private set; }
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;

    private BusinessCalendarAssignment() { }

    public BusinessCalendarAssignment(Guid calendarId, string scopeType, Guid scopeId)
    {
        if (!ScopeTypes.All.Contains(scopeType))
            throw new BusinessRuleViolationException("CAL_INVALID_SCOPE", "Phạm vi gán lịch phải là pháp nhân, khối hoặc chi nhánh.");
        CalendarId = calendarId;
        ScopeType = scopeType;
        ScopeId = scopeId;
    }

    public void Reassign(Guid calendarId) => CalendarId = calendarId;
}

/// <summary>Hẹn giờ bền vững (FND-TMR). Đặt lại cùng (loại, thực thể, khóa) thì bản đang chờ bị hủy.</summary>
public class SysTimer
{
    public static class Statuses
    {
        public const string Pending = "Pending";
        public const string Fired = "Fired";
        public const string Cancelled = "Cancelled";
        public const string Failed = "Failed";
    }

    public const int MaxAttempts = 5;

    public Guid Id { get; private set; } = Guid.NewGuid();
    public string TimerType { get; private set; } = string.Empty;
    public string EntityType { get; private set; } = string.Empty;
    public Guid EntityId { get; private set; }
    public DateTime DueAtUtc { get; private set; }
    public string? PayloadJson { get; private set; }
    public string Status { get; private set; } = Statuses.Pending;
    public int Attempts { get; private set; }
    public string? LastError { get; private set; }
    public string CorrelationKey { get; private set; } = string.Empty;
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;
    public DateTime? FiredAtUtc { get; private set; }
    public byte[] RowVersion { get; set; } = Array.Empty<byte>();

    private SysTimer() { }

    public SysTimer(string timerType, string entityType, Guid entityId, DateTime dueAtUtc, string? payloadJson, string correlationKey)
    {
        if (string.IsNullOrWhiteSpace(timerType))
            throw new BusinessRuleViolationException("TIMER_INVALID_TYPE", "Thiếu loại hẹn giờ.");
        TimerType = timerType.Trim();
        EntityType = entityType.Trim();
        EntityId = entityId;
        DueAtUtc = DateTime.SpecifyKind(dueAtUtc, DateTimeKind.Utc);
        PayloadJson = payloadJson;
        CorrelationKey = correlationKey ?? string.Empty;
    }

    public void MarkFired()
    {
        Status = Statuses.Fired;
        FiredAtUtc = DateTime.UtcNow;
    }

    public void Cancel() => Status = Statuses.Cancelled;

    public void RecordFailure(string error, TimeSpan retryDelay)
    {
        Attempts++;
        LastError = error.Length > 1000 ? error[..1000] : error;
        if (Attempts >= MaxAttempts)
            Status = Statuses.Failed;
        else
            DueAtUtc = DateTime.UtcNow.Add(retryDelay);
    }
}

/// <summary>CR-SYS-02: mỗi (outbox message, consumer) xử lý đúng một lần — bền vững qua khởi động lại.</summary>
public class OutboxConsumerLog
{
    public Guid MessageId { get; private set; }
    public string ConsumerName { get; private set; } = string.Empty;
    public DateTime ProcessedAtUtc { get; private set; } = DateTime.UtcNow;

    private OutboxConsumerLog() { }

    public OutboxConsumerLog(Guid messageId, string consumerName)
    {
        MessageId = messageId;
        ConsumerName = consumerName.Length > 200 ? consumerName[..200] : consumerName;
    }
}
