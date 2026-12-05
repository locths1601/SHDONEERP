using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Ta;

/// <summary>
/// Ca làm việc (thay TA_Shift). Gồm các period liên tiếp tính bằng phút từ 00:00 của ngày công;
/// offset được phép vượt 1440 cho ca qua đêm (tối đa 2880).
/// </summary>
public class TaShift : TaConfigItem
{
    public const int MaxOffsetMinutes = 2 * 24 * 60;

    private readonly List<TaShiftPeriod> _periods = new();
    public IReadOnlyCollection<TaShiftPeriod> Periods => _periods.AsReadOnly();

    public string? Description { get; private set; }
    public decimal ShiftCardCount { get; private set; } = 1;
    /// <summary>Phút làm việc chuẩn (period làm việc không phải OT) — tính tự động từ period.</summary>
    public int TheoryNonOtMinutes { get; private set; }
    public Guid? LogRuleId { get; private set; }
    public Guid? LateEarlyRuleId { get; private set; }
    public Guid? GeneralRuleId { get; private set; }
    public Guid? OtScaleSetId { get; private set; }
    public bool IsAttendanceExempt { get; private set; }

    private TaShift() { }

    public TaShift(Guid? legalEntityId, string code, string name, TaShiftValues values, Guid? userId)
        : base(legalEntityId, code, name, userId)
    {
        Apply(values);
    }

    public void Update(string name, TaShiftValues values, Guid? userId)
    {
        SetName(name);
        Apply(values);
        Touch(userId);
    }

    /// <summary>Các mức OT mà period của ca sử dụng (để kiểm tra bộ hệ số OT có khai báo đủ).</summary>
    public IReadOnlyList<byte> UsedOtIndexes => _periods.Where(p => p.OtIndex > 0).Select(p => p.OtIndex).Distinct().OrderBy(x => x).ToList();

    private void Apply(TaShiftValues v)
    {
        if (v.Description != null && v.Description.Trim().Length > 500)
            throw new BusinessRuleViolationException("TA_DESCRIPTION_TOO_LONG", "Mô tả tối đa 500 ký tự.");
        if (v.ShiftCardCount is < 0 or > 3)
            throw new BusinessRuleViolationException("TA_INVALID_SHIFT_CARD_COUNT", "Công của ca phải trong khoảng 0 – 3.");

        var periods = (v.Periods ?? Array.Empty<TaShiftPeriodValues>()).OrderBy(p => p.StartOffsetMinutes).ToList();
        if (periods.Count == 0)
            throw new BusinessRuleViolationException("TA_SHIFT_PERIODS_REQUIRED", "Ca cần ít nhất một khoảng thời gian.");
        if (periods.Count > 20)
            throw new BusinessRuleViolationException("TA_SHIFT_PERIODS_TOO_MANY", "Ca tối đa 20 khoảng thời gian.");

        for (var i = 0; i < periods.Count; i++)
        {
            var p = periods[i];
            if (p.StartOffsetMinutes < 0 || p.EndOffsetMinutes <= p.StartOffsetMinutes || p.EndOffsetMinutes > MaxOffsetMinutes)
                throw new BusinessRuleViolationException("TA_INVALID_PERIOD_RANGE",
                    $"Khoảng {Format(p.StartOffsetMinutes)} – {Format(p.EndOffsetMinutes)} không hợp lệ (giờ kết thúc phải sau giờ bắt đầu, tối đa hết ngày hôm sau).");
            if (i > 0 && p.StartOffsetMinutes < periods[i - 1].EndOffsetMinutes)
                throw new BusinessRuleViolationException("TA_PERIOD_OVERLAP",
                    $"Khoảng {Format(p.StartOffsetMinutes)} – {Format(p.EndOffsetMinutes)} chồng lấn khoảng trước đó.");
            if (!p.IsWorking && (p.OtIndex > 0 || p.UseForCardCount || p.IsRequired || p.AutoApproveOt))
                throw new BusinessRuleViolationException("TA_BREAK_PERIOD_FLAGS",
                    "Khoảng nghỉ không được tính công, bắt buộc hay OT. Muốn tính OT trong giờ nghỉ, khai báo khoảng đó là khoảng làm việc có mức OT.");
            if (p.OtIndex > 10)
                throw new BusinessRuleViolationException("TA_INVALID_OT_INDEX", "Mức OT phải từ 0 (không OT) đến 10.");
            if (p.OtIndex > 0 && (p.UseForCardCount || p.IsRequired))
                throw new BusinessRuleViolationException("TA_OT_PERIOD_FLAGS", "Khoảng OT không được đồng thời tính công chuẩn hoặc bắt buộc.");
            if (p.OtIndex == 0 && p.AutoApproveOt)
                throw new BusinessRuleViolationException("TA_AUTO_OT_WITHOUT_INDEX", "Chỉ khoảng có mức OT mới được tự duyệt OT.");
        }

        var working = periods.Where(p => p.IsWorking && p.OtIndex == 0).ToList();
        if (v.ShiftCardCount > 0 && working.Count == 0)
            throw new BusinessRuleViolationException("TA_SHIFT_NO_WORKING_PERIOD", "Ca có công cần ít nhất một khoảng làm việc thường.");
        if (periods.Any(p => p.OtIndex > 0) && v.OtScaleSetId == null)
            throw new BusinessRuleViolationException("TA_OT_SCALE_REQUIRED", "Ca có khoảng OT phải chọn bộ hệ số OT.");

        Description = string.IsNullOrWhiteSpace(v.Description) ? null : v.Description.Trim();
        ShiftCardCount = decimal.Round(v.ShiftCardCount, 3);
        TheoryNonOtMinutes = working.Sum(p => p.EndOffsetMinutes - p.StartOffsetMinutes);
        LogRuleId = v.LogRuleId;
        LateEarlyRuleId = v.LateEarlyRuleId;
        GeneralRuleId = v.GeneralRuleId;
        OtScaleSetId = v.OtScaleSetId;
        IsAttendanceExempt = v.IsAttendanceExempt;

        _periods.Clear();
        byte seq = 1;
        foreach (var p in periods)
            _periods.Add(new TaShiftPeriod(Id, seq++, p));
    }

    public static string Format(int offsetMinutes)
    {
        var dayOffset = offsetMinutes / 1440;
        var m = offsetMinutes % 1440;
        var text = $"{m / 60:00}:{m % 60:00}";
        return dayOffset > 0 ? $"{text} (+{dayOffset})" : text;
    }
}

public sealed record TaShiftValues(
    string? Description,
    decimal ShiftCardCount,
    Guid? LogRuleId,
    Guid? LateEarlyRuleId,
    Guid? GeneralRuleId,
    Guid? OtScaleSetId,
    bool IsAttendanceExempt,
    IReadOnlyList<TaShiftPeriodValues> Periods);

public sealed record TaShiftPeriodValues(
    int StartOffsetMinutes,
    int EndOffsetMinutes,
    bool IsWorking,
    bool UseForCardCount,
    bool IsRequired,
    byte OtIndex,
    bool AutoApproveOt);

public class TaShiftPeriod
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid ShiftId { get; private set; }
    public byte Seq { get; private set; }
    public int StartOffsetMinutes { get; private set; }
    public int EndOffsetMinutes { get; private set; }
    public bool IsWorking { get; private set; }
    public bool UseForCardCount { get; private set; }
    public bool IsRequired { get; private set; }
    public byte OtIndex { get; private set; }
    public bool AutoApproveOt { get; private set; }
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;

    private TaShiftPeriod() { }

    internal TaShiftPeriod(Guid shiftId, byte seq, TaShiftPeriodValues v)
    {
        ShiftId = shiftId;
        Seq = seq;
        StartOffsetMinutes = v.StartOffsetMinutes;
        EndOffsetMinutes = v.EndOffsetMinutes;
        IsWorking = v.IsWorking;
        UseForCardCount = v.UseForCardCount;
        IsRequired = v.IsRequired;
        OtIndex = v.OtIndex;
        AutoApproveOt = v.AutoApproveOt;
    }
}

/// <summary>Mẫu ngày (thay TA_DailyShift): 1 ca / ngày; <see cref="ShiftId"/> = null là ngày nghỉ ("Ca off").</summary>
public class TaDailyPattern : TaConfigItem
{
    public Guid? ShiftId { get; private set; }
    /// <summary>Ngày phải đi làm: không có log thì báo vắng. Ngày nghỉ luôn = false.</summary>
    public bool RequiredOneShift { get; private set; }

    private TaDailyPattern() { }

    public TaDailyPattern(Guid? legalEntityId, string code, string name, Guid? shiftId, bool requiredOneShift, Guid? userId)
        : base(legalEntityId, code, name, userId)
    {
        Apply(shiftId, requiredOneShift);
    }

    public bool IsOffDay => ShiftId == null;

    public void Update(string name, Guid? shiftId, bool requiredOneShift, Guid? userId)
    {
        SetName(name);
        Apply(shiftId, requiredOneShift);
        Touch(userId);
    }

    private void Apply(Guid? shiftId, bool requiredOneShift)
    {
        if (shiftId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_INVALID_SHIFT", "Ca không hợp lệ.");
        ShiftId = shiftId;
        RequiredOneShift = shiftId != null && requiredOneShift;
    }
}

/// <summary>Mẫu tuần (thay TA_WeeklyShift): mẫu ngày cho Thứ 2 → Chủ nhật.</summary>
public class TaWeeklyPattern : TaConfigItem
{
    public Guid MonPatternId { get; private set; }
    public Guid TuePatternId { get; private set; }
    public Guid WedPatternId { get; private set; }
    public Guid ThuPatternId { get; private set; }
    public Guid FriPatternId { get; private set; }
    public Guid SatPatternId { get; private set; }
    public Guid SunPatternId { get; private set; }

    private TaWeeklyPattern() { }

    public TaWeeklyPattern(Guid? legalEntityId, string code, string name, IReadOnlyList<Guid> dayPatternIds, Guid? userId)
        : base(legalEntityId, code, name, userId)
    {
        Apply(dayPatternIds);
    }

    public void Update(string name, IReadOnlyList<Guid> dayPatternIds, Guid? userId)
    {
        SetName(name);
        Apply(dayPatternIds);
        Touch(userId);
    }

    /// <summary>Mẫu ngày theo thứ tự Thứ 2 → Chủ nhật.</summary>
    public IReadOnlyList<Guid> DayPatternIds => new[] { MonPatternId, TuePatternId, WedPatternId, ThuPatternId, FriPatternId, SatPatternId, SunPatternId };

    private void Apply(IReadOnlyList<Guid> ids)
    {
        if (ids == null || ids.Count != 7 || ids.Any(x => x == Guid.Empty))
            throw new BusinessRuleViolationException("TA_WEEKLY_REQUIRES_7_DAYS", "Mẫu tuần phải chọn đủ mẫu ngày cho 7 ngày (Thứ 2 → Chủ nhật).");
        MonPatternId = ids[0];
        TuePatternId = ids[1];
        WedPatternId = ids[2];
        ThuPatternId = ids[3];
        FriPatternId = ids[4];
        SatPatternId = ids[5];
        SunPatternId = ids[6];
    }
}
