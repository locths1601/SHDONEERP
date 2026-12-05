using System.Text.Json;
using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Ta;

/// <summary>Quy tắc nhận log (thay TA_Rules_Log): cửa sổ trước/sau giờ vào – ra của ca và chống log trùng.</summary>
public class TaLogRule : TaConfigItem
{
    public int BeforeTimeInMinutes { get; private set; } = 120;
    public int AfterTimeInMinutes { get; private set; } = 240;
    public int BeforeTimeOutMinutes { get; private set; } = 240;
    public int AfterTimeOutMinutes { get; private set; } = 360;
    public int RejectDuplicateWithinMinutes { get; private set; } = 1;

    private TaLogRule() { }

    public TaLogRule(Guid? legalEntityId, string code, string name, int beforeIn, int afterIn, int beforeOut, int afterOut,
        int rejectDuplicateWithin, Guid? userId) : base(legalEntityId, code, name, userId)
    {
        Apply(beforeIn, afterIn, beforeOut, afterOut, rejectDuplicateWithin);
    }

    public void Update(string name, int beforeIn, int afterIn, int beforeOut, int afterOut, int rejectDuplicateWithin, Guid? userId)
    {
        SetName(name);
        Apply(beforeIn, afterIn, beforeOut, afterOut, rejectDuplicateWithin);
        Touch(userId);
    }

    private void Apply(int beforeIn, int afterIn, int beforeOut, int afterOut, int rejectDuplicateWithin)
    {
        const int max = 24 * 60;
        foreach (var (v, label) in new[] { (beforeIn, "Trước giờ vào"), (afterIn, "Sau giờ vào"), (beforeOut, "Trước giờ ra"), (afterOut, "Sau giờ ra") })
        {
            if (NonNegative(v, label) > max)
                throw new BusinessRuleViolationException("TA_LOG_WINDOW_TOO_LARGE", $"{label} tối đa {max} phút.");
        }
        if (NonNegative(rejectDuplicateWithin, "Khoảng chống log trùng") > 60)
            throw new BusinessRuleViolationException("TA_LOG_DUPLICATE_TOO_LARGE", "Khoảng chống log trùng tối đa 60 phút.");

        BeforeTimeInMinutes = beforeIn;
        AfterTimeInMinutes = afterIn;
        BeforeTimeOutMinutes = beforeOut;
        AfterTimeOutMinutes = afterOut;
        RejectDuplicateWithinMinutes = rejectDuplicateWithin;
    }
}

/// <summary>Quy tắc miễn trừ đi trễ / về sớm (thay TA_Rules_AllowTimeInOut).</summary>
public class TaLateEarlyRule : TaConfigItem
{
    public int AllowLateInMinutes { get; private set; }
    public int AllowEarlyOutMinutes { get; private set; }
    /// <summary>1 = chỉ xét trễ ở period đầu ca / sớm ở period cuối ca; 0 = xét từng period bắt buộc.</summary>
    public bool BasedOnShiftEndPoints { get; private set; } = true;
    public bool ApplyOnHoliday { get; private set; }

    private TaLateEarlyRule() { }

    public TaLateEarlyRule(Guid? legalEntityId, string code, string name, int allowLateIn, int allowEarlyOut, bool basedOnShiftEndPoints,
        bool applyOnHoliday, Guid? userId) : base(legalEntityId, code, name, userId)
    {
        Apply(allowLateIn, allowEarlyOut, basedOnShiftEndPoints, applyOnHoliday);
    }

    public void Update(string name, int allowLateIn, int allowEarlyOut, bool basedOnShiftEndPoints, bool applyOnHoliday, Guid? userId)
    {
        SetName(name);
        Apply(allowLateIn, allowEarlyOut, basedOnShiftEndPoints, applyOnHoliday);
        Touch(userId);
    }

    private void Apply(int allowLateIn, int allowEarlyOut, bool basedOnShiftEndPoints, bool applyOnHoliday)
    {
        if (NonNegative(allowLateIn, "Số phút miễn trễ") > 240 || NonNegative(allowEarlyOut, "Số phút miễn sớm") > 240)
            throw new BusinessRuleViolationException("TA_LATE_EARLY_TOO_LARGE", "Số phút miễn trễ / sớm tối đa 240 phút.");
        AllowLateInMinutes = allowLateIn;
        AllowEarlyOutMinutes = allowEarlyOut;
        BasedOnShiftEndPoints = basedOnShiftEndPoints;
        ApplyOnHoliday = applyOnHoliday;
    }
}

/// <summary>Chế độ quy giờ ra công (spec §3.1.1).</summary>
public static class TaCardCountModes
{
    /// <summary>Công = phút tính công / phút chuẩn × công của ca.</summary>
    public const string Ratio = "Ratio";
    /// <summary>Như Ratio nhưng làm tròn theo bước nửa công.</summary>
    public const string HalfStep = "HalfStep";
    /// <summary>Theo ngưỡng: đủ x phút = y công.</summary>
    public const string Threshold = "Threshold";
    /// <summary>Có mặt (có log) = công của ca, không phụ thuộc số phút.</summary>
    public const string PresenceFixed = "PresenceFixed";

    public static readonly IReadOnlyList<string> All = new[] { Ratio, HalfStep, Threshold, PresenceFixed };
}

/// <summary>Một bậc quy công theo ngưỡng: làm đủ <see cref="MinMinutes"/> phút thì được <see cref="CardCount"/> công.</summary>
public sealed record TaCardCountThreshold(int MinMinutes, decimal CardCount);

/// <summary>Quy tắc chung (thay TA_Rules_General): làm tròn giờ công, công, OT và chế độ quy công.</summary>
public class TaGeneralRule : TaConfigItem
{
    private static readonly JsonSerializerOptions JsonOptions = new() { PropertyNamingPolicy = JsonNamingPolicy.CamelCase };

    public int WorkingRoundingMinutes { get; private set; }
    public byte WorkingRoundingFormula { get; private set; } = TaRoundingFormulas.Round;
    public byte CardCountDecimals { get; private set; } = 2;
    public byte CardCountRoundingFormula { get; private set; } = TaRoundingFormulas.Round;
    public bool HalfCardCountRounding { get; private set; }
    public int OtMinimumMinutes { get; private set; }
    public int OtBlockMinutes { get; private set; }
    public byte OtRoundingFormula { get; private set; } = TaRoundingFormulas.Floor;
    public string CardCountMode { get; private set; } = TaCardCountModes.Ratio;
    public string? CardCountThresholdsJson { get; private set; }
    public decimal? CardCountIfMissingLog { get; private set; }

    private TaGeneralRule() { }

    public TaGeneralRule(Guid? legalEntityId, string code, string name, TaGeneralRuleValues values, Guid? userId)
        : base(legalEntityId, code, name, userId)
    {
        Apply(values);
    }

    public void Update(string name, TaGeneralRuleValues values, Guid? userId)
    {
        SetName(name);
        Apply(values);
        Touch(userId);
    }

    public IReadOnlyList<TaCardCountThreshold> GetThresholds()
        => string.IsNullOrEmpty(CardCountThresholdsJson)
            ? Array.Empty<TaCardCountThreshold>()
            : JsonSerializer.Deserialize<List<TaCardCountThreshold>>(CardCountThresholdsJson, JsonOptions) ?? new List<TaCardCountThreshold>();

    private void Apply(TaGeneralRuleValues v)
    {
        if (!TaRoundingFormulas.IsValid(v.WorkingRoundingFormula) || !TaRoundingFormulas.IsValid(v.CardCountRoundingFormula)
            || !TaRoundingFormulas.IsValid(v.OtRoundingFormula))
            throw new BusinessRuleViolationException("TA_INVALID_ROUNDING", "Công thức làm tròn không hợp lệ.");
        if (v.CardCountDecimals > 3)
            throw new BusinessRuleViolationException("TA_INVALID_DECIMALS", "Số chữ số thập phân của công tối đa là 3.");
        if (NonNegative(v.WorkingRoundingMinutes, "Bước làm tròn giờ công") > 60 || NonNegative(v.OtBlockMinutes, "Block OT") > 120)
            throw new BusinessRuleViolationException("TA_ROUNDING_STEP_TOO_LARGE", "Bước làm tròn giờ công tối đa 60 phút, block OT tối đa 120 phút.");
        if (NonNegative(v.OtMinimumMinutes, "OT tối thiểu") > 480)
            throw new BusinessRuleViolationException("TA_OT_MINIMUM_TOO_LARGE", "OT tối thiểu không vượt quá 480 phút.");
        if (!TaCardCountModes.All.Contains(v.CardCountMode))
            throw new BusinessRuleViolationException("TA_INVALID_CARD_COUNT_MODE", "Chế độ quy công không hợp lệ.");
        if (v.CardCountIfMissingLog is < 0 or > 3)
            throw new BusinessRuleViolationException("TA_INVALID_MISSING_LOG_CARD", "Công khi thiếu log phải trong khoảng 0 – 3.");

        string? thresholdsJson = null;
        if (v.CardCountMode == TaCardCountModes.Threshold)
        {
            var thresholds = (v.Thresholds ?? Array.Empty<TaCardCountThreshold>()).OrderBy(t => t.MinMinutes).ToList();
            if (thresholds.Count == 0)
                throw new BusinessRuleViolationException("TA_THRESHOLDS_REQUIRED", "Chế độ quy công theo ngưỡng cần ít nhất một bậc.");
            if (thresholds.Count > 10)
                throw new BusinessRuleViolationException("TA_THRESHOLDS_TOO_MANY", "Tối đa 10 bậc quy công.");
            for (var i = 0; i < thresholds.Count; i++)
            {
                var t = thresholds[i];
                if (t.MinMinutes <= 0 || t.MinMinutes > 24 * 60)
                    throw new BusinessRuleViolationException("TA_INVALID_THRESHOLD", "Số phút của bậc phải trong khoảng 1 – 1440.");
                if (t.CardCount <= 0 || t.CardCount > 3)
                    throw new BusinessRuleViolationException("TA_INVALID_THRESHOLD", "Số công của bậc phải trong khoảng (0, 3].");
                if (i > 0 && (t.MinMinutes == thresholds[i - 1].MinMinutes || t.CardCount <= thresholds[i - 1].CardCount))
                    throw new BusinessRuleViolationException("TA_THRESHOLD_NOT_INCREASING", "Các bậc phải có số phút khác nhau và số công tăng dần.");
            }
            thresholdsJson = JsonSerializer.Serialize(thresholds, JsonOptions);
        }

        WorkingRoundingMinutes = v.WorkingRoundingMinutes;
        WorkingRoundingFormula = v.WorkingRoundingFormula;
        CardCountDecimals = v.CardCountDecimals;
        CardCountRoundingFormula = v.CardCountRoundingFormula;
        HalfCardCountRounding = v.HalfCardCountRounding;
        OtMinimumMinutes = v.OtMinimumMinutes;
        OtBlockMinutes = v.OtBlockMinutes;
        OtRoundingFormula = v.OtRoundingFormula;
        CardCountMode = v.CardCountMode;
        CardCountThresholdsJson = thresholdsJson;
        CardCountIfMissingLog = v.CardCountIfMissingLog;
    }
}

public sealed record TaGeneralRuleValues(
    int WorkingRoundingMinutes,
    byte WorkingRoundingFormula,
    byte CardCountDecimals,
    byte CardCountRoundingFormula,
    bool HalfCardCountRounding,
    int OtMinimumMinutes,
    int OtBlockMinutes,
    byte OtRoundingFormula,
    string CardCountMode,
    IReadOnlyList<TaCardCountThreshold>? Thresholds,
    decimal? CardCountIfMissingLog);

/// <summary>Loại ngày dùng cho hệ số OT và kết quả công.</summary>
public static class TaDayTypes
{
    public const string Workday = "Workday";
    public const string Weekend = "Weekend";
    public const string Holiday = "Holiday";

    public static readonly IReadOnlyList<string> All = new[] { Workday, Weekend, Holiday };
}

/// <summary>Bộ hệ số OT gán theo ca (OT1..OT10 ↔ loại ngày × ngày/đêm × tỷ lệ %).</summary>
public class TaOtScaleSet : TaConfigItem
{
    private readonly List<TaOtScaleLine> _lines = new();
    public IReadOnlyCollection<TaOtScaleLine> Lines => _lines.AsReadOnly();

    private TaOtScaleSet() { }

    public TaOtScaleSet(Guid? legalEntityId, string code, string name, IEnumerable<TaOtScaleLineValues> lines, Guid? userId)
        : base(legalEntityId, code, name, userId)
    {
        ReplaceLines(lines);
    }

    public void Update(string name, IEnumerable<TaOtScaleLineValues> lines, Guid? userId)
    {
        SetName(name);
        ReplaceLines(lines);
        Touch(userId);
    }

    public bool HasOtIndex(byte otIndex) => _lines.Any(l => l.OtIndex == otIndex);

    private void ReplaceLines(IEnumerable<TaOtScaleLineValues> values)
    {
        var list = values.ToList();
        if (list.Count == 0)
            throw new BusinessRuleViolationException("TA_OT_LINES_REQUIRED", "Bộ hệ số OT cần ít nhất một mức.");
        if (list.Count > 10)
            throw new BusinessRuleViolationException("TA_OT_LINES_TOO_MANY", "Bộ hệ số OT tối đa 10 mức (OT1 – OT10).");
        if (list.Select(l => l.OtIndex).Distinct().Count() != list.Count)
            throw new BusinessRuleViolationException("TA_OT_INDEX_DUPLICATE", "Mỗi mức OT chỉ được khai báo một lần.");
        if (list.Select(l => (l.DayType, l.IsNight)).Distinct().Count() != list.Count)
            throw new BusinessRuleViolationException("TA_OT_DAYTYPE_DUPLICATE", "Mỗi tổ hợp loại ngày × ngày/đêm chỉ ứng với một mức OT.");

        _lines.Clear();
        _lines.AddRange(list.Select(v => new TaOtScaleLine(Id, v)));
    }
}

public sealed record TaOtScaleLineValues(byte OtIndex, string Name, string DayType, bool IsNight, decimal RatePercent);

public class TaOtScaleLine
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid OtScaleSetId { get; private set; }
    public byte OtIndex { get; private set; }
    public string Name { get; private set; } = string.Empty;
    public string DayType { get; private set; } = TaDayTypes.Workday;
    public bool IsNight { get; private set; }
    public decimal RatePercent { get; private set; }
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;

    private TaOtScaleLine() { }

    internal TaOtScaleLine(Guid setId, TaOtScaleLineValues v)
    {
        if (v.OtIndex is < 1 or > 10)
            throw new BusinessRuleViolationException("TA_INVALID_OT_INDEX", "Mức OT phải từ 1 đến 10.");
        if (string.IsNullOrWhiteSpace(v.Name) || v.Name.Trim().Length > 200)
            throw new BusinessRuleViolationException("TA_INVALID_OT_NAME", $"Tên mức OT{v.OtIndex} không được trống và tối đa 200 ký tự.");
        if (!TaDayTypes.All.Contains(v.DayType))
            throw new BusinessRuleViolationException("TA_INVALID_DAY_TYPE", "Loại ngày không hợp lệ.");
        if (v.RatePercent is <= 0 or > 1000)
            throw new BusinessRuleViolationException("TA_INVALID_OT_RATE", "Hệ số OT phải trong khoảng (0, 1000] %.");

        OtScaleSetId = setId;
        OtIndex = v.OtIndex;
        Name = v.Name.Trim();
        DayType = v.DayType;
        IsNight = v.IsNight;
        RatePercent = decimal.Round(v.RatePercent, 2);
    }
}
