using System.Globalization;
using Xunit.Sdk;

namespace ShdOneErp.Tests.Integration.TaEngine;

/// <summary>Một dòng của result set 1 (<c>DailyResult</c>) của <c>sp_Ta_Timecard_Calculate</c> — đủ mọi cột engine trả.</summary>
public sealed class GoldenDayRow
{
    public Guid EmployeeId { get; set; }
    public DateTime WorkDate { get; set; }
    public Guid LegalEntityId { get; set; }
    public Guid? OrgUnitId { get; set; }
    public Guid? BranchId { get; set; }
    public Guid? PeriodId { get; set; }
    public string? PeriodStatus { get; set; }
    public Guid? DailyPatternId { get; set; }
    public Guid? ShiftId { get; set; }
    public string? ShiftName { get; set; }
    public string DayType { get; set; } = string.Empty;
    public string? HolidayName { get; set; }
    public DateTime? FirstIn { get; set; }
    public DateTime? LastOut { get; set; }
    public string? LogPairsJson { get; set; }
    public int RequiredMinutes { get; set; }
    public int RawLogMinutes { get; set; }
    public int WorkingMinutes { get; set; }
    public int NonOtMinutes { get; set; }
    public int LeaveMinutes { get; set; }
    public int PaidLeaveMinutes { get; set; }
    public int UnpaidLeaveMinutes { get; set; }
    public int SocialInsuranceLeaveMinutes { get; set; }
    public int MissionMinutes { get; set; }
    public int AbsentMinutes { get; set; }
    public int TotalMinutesForCardCount { get; set; }
    public int NightMinutes { get; set; }
    public int NightNonOtMinutes { get; set; }
    public int RealLateMinutes { get; set; }
    public int CalculatedLateMinutes { get; set; }
    public int RealEarlyMinutes { get; set; }
    public int CalculatedEarlyMinutes { get; set; }
    public int OtRealMinutes { get; set; }
    public int OtApprovedMinutes { get; set; }
    public int Ot1Minutes { get; set; }
    public int Ot2Minutes { get; set; }
    public int Ot3Minutes { get; set; }
    public int Ot4Minutes { get; set; }
    public int Ot5Minutes { get; set; }
    public int Ot6Minutes { get; set; }
    public int Ot7Minutes { get; set; }
    public int Ot8Minutes { get; set; }
    public int Ot9Minutes { get; set; }
    public int Ot10Minutes { get; set; }
    public int OtCompOffMinutes { get; set; }
    public decimal ShiftCardCount { get; set; }
    public decimal WorkingCardCount { get; set; }
    public decimal LeavePaidCardCount { get; set; }
    public decimal LeaveUnpaidCardCount { get; set; }
    public decimal LeaveSocialInsuranceCardCount { get; set; }
    public decimal MissionCardCount { get; set; }
    public decimal AbsentCardCount { get; set; }
    public decimal HolidayCardCount { get; set; }
    public decimal RecognizedCardCount { get; set; }
    public string? CalculationStatus { get; set; }
    public string? DebugNote { get; set; }
    public bool HasOverlapConflict { get; set; }
    public bool HasOutOfZoneLog { get; set; }

    public int[] OtLevels => new[] { Ot1Minutes, Ot2Minutes, Ot3Minutes, Ot4Minutes, Ot5Minutes, Ot6Minutes, Ot7Minutes, Ot8Minutes, Ot9Minutes, Ot10Minutes };
}

/// <summary>Một dòng của result set 2 (<c>OtRequestResult</c>): phút OT theo từng đơn (đơn NULL = period tự duyệt).</summary>
public sealed class GoldenOtRow
{
    public Guid EmployeeId { get; set; }
    public DateTime WorkDate { get; set; }
    public Guid? OtRequestId { get; set; }
    public string Compensation { get; set; } = string.Empty;
    public int PeriodSeq { get; set; }
    public int? OtIndex { get; set; }
    public decimal? RatePercent { get; set; }
    public int RawMinutes { get; set; }
    public int RealMinutes { get; set; }
    public int ApprovedMinutes { get; set; }
}

/// <summary>
/// Khối kết quả mong đợi của MỘT ngày, theo đúng thứ tự cố định của notes 12 §2:
/// ctx · log · min · night · late · ot · card · state. Mặc định = ngày làm việc ca HC, mọi số bằng 0 (baseline "Z").
/// Viết một ca mới = <c>GoldenExpected.G1 with { … }</c> hoặc <c>new GoldenExpected { … }</c>; không viết assert tay.
/// Giá trị ở đây chép từ notes 12 (tính tay, độc lập với engine) — thấy sai thì báo điều phối, không sửa cho khớp.
/// </summary>
public sealed record GoldenExpected
{
    // ctx : DayType | HolidayName | Pattern | Shift | ShiftCardCount
    /// <summary>false = golden không nêu DayType / mẫu ngày / ca của ca này (E1, E2) → không so ba cột đó.</summary>
    public bool ContextSpecified { get; init; } = true;
    public string DayType { get; init; } = "Workday";
    public string? HolidayName { get; init; }
    /// <summary>Mã mẫu ngày trong fixture (D_HC, D_OFF…); null = không có mẫu ngày.</summary>
    public string? Pattern { get; init; } = "D_HC";
    /// <summary>Tên ca (= mã trong fixture: HC, NIGHT…); null = không có ca.</summary>
    public string? Shift { get; init; } = "HC";
    public decimal ShiftCardCount { get; init; } = 1m;

    // log : FirstIn | LastOut | LogPairsJson  ("HH:mm" = thuộc ngày công; hoặc "yyyy-MM-dd HH:mm"). JSON suy ra từ hai giờ này.
    public string? FirstIn { get; init; }
    public string? LastOut { get; init; }

    // min
    public int Required { get; init; }
    public int RawLog { get; init; }
    public int Working { get; init; }
    public int NonOt { get; init; }
    public int PaidLeave { get; init; }
    public int UnpaidLeave { get; init; }
    public int SiLeave { get; init; }
    public int Mission { get; init; }
    public int Absent { get; init; }
    public int TotalForCard { get; init; }

    // night
    public int Night { get; init; }
    public int NightNonOt { get; init; }

    // late
    public int RealLate { get; init; }
    public int CalcLate { get; init; }
    public int RealEarly { get; init; }
    public int CalcEarly { get; init; }

    // ot : OtReal | OtApproved | Ot1 … Ot10 | OtCompOff
    public int OtReal { get; init; }
    public int OtApproved { get; init; }
    /// <summary>Phút theo mức OT, khóa 1..10; mức không nêu = 0.</summary>
    public IReadOnlyDictionary<int, int> Ot { get; init; } = new Dictionary<int, int>();
    public int OtCompOff { get; init; }

    // card
    public decimal WorkingCard { get; init; }
    public decimal LeavePaidCard { get; init; }
    public decimal LeaveUnpaidCard { get; init; }
    public decimal LeaveSiCard { get; init; }
    public decimal MissionCard { get; init; }
    public decimal AbsentCard { get; init; }
    public decimal HolidayCard { get; init; }
    public decimal RecognizedCard { get; init; }

    // state
    public string? Status { get; init; }
    public bool HasOverlapConflict { get; init; }
    public bool HasOutOfZoneLog { get; init; }

    /// <summary>Baseline Z của một ngày không có ca (Weekend, D_OFF): mọi số 0, trạng thái NULL.</summary>
    public static GoldenExpected OffDay => new() { DayType = "Weekend", Pattern = "D_OFF", Shift = null, ShiftCardCount = 0m };

    /// <summary>G1 — ngày thường, log 07:55 / 17:35. Quyết định A1: 5 phút trong period OT không có đơn OT KHÔNG là giờ làm (480, không phải 485).</summary>
    public static GoldenExpected G1 => new()
    {
        FirstIn = "07:55", LastOut = "17:35",
        Required = 480, RawLog = 575, Working = 480, NonOt = 480, TotalForCard = 480,
        WorkingCard = 1.00m, RecognizedCard = 1.000m,
    };

    /// <summary>G4 (= M1) — chỉ có một log 08:00, thiếu log ra, <c>CardCountIfMissingLog</c> NULL: cả ngày vắng.</summary>
    public static GoldenExpected G4 => new()
    {
        FirstIn = "08:00", LastOut = null,
        Required = 480, Absent = 480,
        AbsentCard = 1.000m,
        Status = "MissingOut",
    };
}

public static class GoldenAssert
{
    private const string JsonTime = "yyyy-MM-dd'T'HH:mm:ss";

    /// <summary>
    /// So MỌI cột kết quả của một ngày với khối mong đợi; gom tất cả chỗ lệch vào một thông báo (không dừng ở cột đầu tiên).
    /// </summary>
    public static void ShouldMatch(this GoldenDayRow actual, GoldenExpected expected, TaGoldenFixture fixture, string caseId)
    {
        var date = DateOnly.FromDateTime(actual.WorkDate);
        var diffs = new List<string>();
        void Check<T>(string column, T expectedValue, T actualValue)
        {
            if (!EqualityComparer<T>.Default.Equals(expectedValue, actualValue))
                diffs.Add($"{column}: mong đợi {Show(expectedValue)}, engine trả {Show(actualValue)}");
        }

        // ctx
        if (expected.ContextSpecified)
        {
            Check("DayType", expected.DayType, actual.DayType);
            Check("DailyPatternId", expected.Pattern == null ? (Guid?)null : fixture.Patterns[expected.Pattern], actual.DailyPatternId);
            Check("ShiftId", expected.Shift == null ? (Guid?)null : fixture.Shifts[expected.Shift], actual.ShiftId);
            Check("ShiftName", expected.Shift, actual.ShiftName);
        }
        Check("HolidayName", expected.HolidayName, actual.HolidayName);
        Check("ShiftCardCount", expected.ShiftCardCount, actual.ShiftCardCount);

        // log
        DateTime? firstIn = expected.FirstIn == null ? null : TaGoldenFixture.At(date, expected.FirstIn);
        DateTime? lastOut = expected.LastOut == null ? null : TaGoldenFixture.At(date, expected.LastOut);
        Check("FirstIn", firstIn, actual.FirstIn);
        Check("LastOut", lastOut, actual.LastOut);
        Check("LogPairsJson", LogPairsJson(firstIn, lastOut), actual.LogPairsJson);

        // min
        Check("RequiredMinutes", expected.Required, actual.RequiredMinutes);
        Check("RawLogMinutes", expected.RawLog, actual.RawLogMinutes);
        Check("WorkingMinutes", expected.Working, actual.WorkingMinutes);
        Check("NonOtMinutes", expected.NonOt, actual.NonOtMinutes);
        Check("LeaveMinutes", expected.PaidLeave + expected.UnpaidLeave + expected.SiLeave, actual.LeaveMinutes);
        Check("PaidLeaveMinutes", expected.PaidLeave, actual.PaidLeaveMinutes);
        Check("UnpaidLeaveMinutes", expected.UnpaidLeave, actual.UnpaidLeaveMinutes);
        Check("SocialInsuranceLeaveMinutes", expected.SiLeave, actual.SocialInsuranceLeaveMinutes);
        Check("MissionMinutes", expected.Mission, actual.MissionMinutes);
        Check("AbsentMinutes", expected.Absent, actual.AbsentMinutes);
        Check("TotalMinutesForCardCount", expected.TotalForCard, actual.TotalMinutesForCardCount);

        // night
        Check("NightMinutes", expected.Night, actual.NightMinutes);
        Check("NightNonOtMinutes", expected.NightNonOt, actual.NightNonOtMinutes);

        // late
        Check("RealLateMinutes", expected.RealLate, actual.RealLateMinutes);
        Check("CalculatedLateMinutes", expected.CalcLate, actual.CalculatedLateMinutes);
        Check("RealEarlyMinutes", expected.RealEarly, actual.RealEarlyMinutes);
        Check("CalculatedEarlyMinutes", expected.CalcEarly, actual.CalculatedEarlyMinutes);

        // ot
        Check("OtRealMinutes", expected.OtReal, actual.OtRealMinutes);
        Check("OtApprovedMinutes", expected.OtApproved, actual.OtApprovedMinutes);
        var levels = actual.OtLevels;
        for (var level = 1; level <= 10; level++)
            Check($"Ot{level}Minutes", expected.Ot.TryGetValue(level, out var minutes) ? minutes : 0, levels[level - 1]);
        Check("OtCompOffMinutes", expected.OtCompOff, actual.OtCompOffMinutes);
        // Bất biến D5: phút OT được duyệt = tổng 10 mức trả tiền + phút nghỉ bù
        Check("OtApprovedMinutes = ΣOt1..10 + OtCompOff", actual.OtApprovedMinutes, levels.Sum() + actual.OtCompOffMinutes);

        // card
        Check("WorkingCardCount", expected.WorkingCard, actual.WorkingCardCount);
        Check("LeavePaidCardCount", expected.LeavePaidCard, actual.LeavePaidCardCount);
        Check("LeaveUnpaidCardCount", expected.LeaveUnpaidCard, actual.LeaveUnpaidCardCount);
        Check("LeaveSocialInsuranceCardCount", expected.LeaveSiCard, actual.LeaveSocialInsuranceCardCount);
        Check("MissionCardCount", expected.MissionCard, actual.MissionCardCount);
        Check("AbsentCardCount", expected.AbsentCard, actual.AbsentCardCount);
        Check("HolidayCardCount", expected.HolidayCard, actual.HolidayCardCount);
        Check("RecognizedCardCount", expected.RecognizedCard, actual.RecognizedCardCount);

        // state
        Check("CalculationStatus", expected.Status, actual.CalculationStatus);
        Check("HasOverlapConflict", expected.HasOverlapConflict, actual.HasOverlapConflict);
        Check("HasOutOfZoneLog", expected.HasOutOfZoneLog, actual.HasOutOfZoneLog);

        if (diffs.Count > 0)
            throw new XunitException($"Golden {caseId} ({date:yyyy-MM-dd}) lệch {diffs.Count} cột:{Environment.NewLine}  "
                                     + string.Join(Environment.NewLine + "  ", diffs)
                                     + (actual.DebugNote == null ? string.Empty : $"{Environment.NewLine}  DebugNote: {actual.DebugNote}"));
    }

    /// <summary>Định dạng <c>LogPairsJson</c> của notes 12 §2: <c>[{"in":"yyyy-MM-ddTHH:mm:ss","out":"…"}]</c>; NULL khi ngày không có log nào.</summary>
    public static string? LogPairsJson(DateTime? firstIn, DateTime? lastOut)
    {
        if (firstIn == null && lastOut == null) return null;
        static string Member(DateTime? t) => t == null ? "null" : $"\"{t.Value.ToString(JsonTime, CultureInfo.InvariantCulture)}\"";
        return $"[{{\"in\":{Member(firstIn)},\"out\":{Member(lastOut)}}}]";
    }

    private static string Show<T>(T value) => value switch
    {
        null => "NULL",
        DateTime t => t.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture),
        decimal d => d.ToString("0.000", CultureInfo.InvariantCulture),
        _ => value.ToString() ?? string.Empty
    };
}
