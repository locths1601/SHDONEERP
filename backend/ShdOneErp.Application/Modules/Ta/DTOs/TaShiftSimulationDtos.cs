namespace ShdOneErp.Application.Modules.Ta.DTOs;

// ------------------------------------------------------------------ Giả lập một ngày của ca đã lưu (sp_Ta_Timecard_Simulate, migration 0178)
//
// Mọi giờ là PHÚT kể từ 00:00 của ngày công (0…2880; > 1440 = hôm sau). Thời điểm trong kết quả (FirstIn, LastOut, PStart,
// SegStart…) nằm trên ngày công danh nghĩa <see cref="TaShiftSimulation.NominalWorkDate"/> mà thủ tục dùng.

/// <summary>Hằng số của giả lập ca — khớp phần kiểm tra đầu vào của <c>sp_Ta_Timecard_Simulate</c>.</summary>
public static class TaShiftSimulation
{
    /// <summary>Ngày công danh nghĩa của thủ tục (Thứ Hai, không phải lễ): mọi thời điểm trả về nằm trên ngày này.</summary>
    public static readonly DateOnly NominalWorkDate = new(2026, 1, 5);

    public const string Required = "Required";
    public const string Optional = "Optional";
    public const string Holiday = "Holiday";
    public static readonly IReadOnlyList<string> DayKinds = new[] { Required, Optional, Holiday };

    public const int MaxMinute = 2880;
    public const int MaxPunches = 10;
    public const int MaxLeaves = 3;
    public const int MaxMissions = 2;
    public const int MaxOts = 3;
    /// <summary>Trần phút trễ / sớm của đơn giả định (một ngày).</summary>
    public const int MaxLateEarlyMinutes = 1440;

    public const string InvalidInput = "TA_SIMULATION_INVALID_INPUT";
    public const string NotFound = "TA_SIMULATION_NOT_FOUND";
}

/// <summary>Đầu vào giả lập: pháp nhân của người xem, loại ngày, lần chấm và các đơn giả định.</summary>
public class TaShiftSimulationRequest
{
    public Guid LegalEntityId { get; set; }
    /// <summary><c>Required</c> | <c>Optional</c> | <c>Holiday</c>.</summary>
    public string DayKind { get; set; } = TaShiftSimulation.Required;
    public List<TaSimPunch> Punches { get; set; } = new();
    public List<TaSimLeave> Leaves { get; set; } = new();
    public List<TaSimMission> Missions { get; set; } = new();
    public List<TaSimOt> Ots { get; set; } = new();
    public TaSimLateEarly? LateEarly { get; set; }
}

public class TaSimPunch
{
    public int Minute { get; set; }
    public bool OutOfZone { get; set; }
}

public class TaSimLeave
{
    public Guid LeaveTypeId { get; set; }
    /// <summary><c>Day</c> | <c>HalfDay</c> | <c>Hour</c>.</summary>
    public string Unit { get; set; } = string.Empty;
    /// <summary><c>AM</c> | <c>PM</c>; bắt buộc khi <c>HalfDay</c>.</summary>
    public string? HalfDaySession { get; set; }
    public int? StartMinute { get; set; }
    public int? EndMinute { get; set; }
}

public class TaSimMission
{
    /// <summary><c>Hour</c> | <c>HalfDay</c> | <c>Day</c> | <c>MultiDay</c>; Hour / HalfDay cần khoảng giờ.</summary>
    public string Unit { get; set; } = string.Empty;
    public string? HalfDaySession { get; set; }
    public int? StartMinute { get; set; }
    public int? EndMinute { get; set; }
}

public class TaSimOt
{
    /// <summary><c>TimeRange</c> (cần StartMinute &lt; EndMinute) | <c>ByHour</c> (cần ít nhất một số giờ &gt; 0).</summary>
    public string Mode { get; set; } = string.Empty;
    public int? StartMinute { get; set; }
    public int? EndMinute { get; set; }
    public decimal? BeforeHours { get; set; }
    public decimal? CenterHours { get; set; }
    public decimal? AfterHours { get; set; }
    /// <summary><c>Pay</c> | <c>CompOff</c>.</summary>
    public string Compensation { get; set; } = string.Empty;
}

public class TaSimLateEarly
{
    public int LateInMinutes { get; set; }
    public int EarlyOutMinutes { get; set; }
}

/// <summary>
/// Kết quả giả lập: dòng ngày (cùng cột với bảng công), OT theo đơn, phút nghỉ bù được ghi sổ (đã nhân hệ số), và hai bộ debug
/// <c>PeriodCalculation</c> / <c>Timeline</c> của engine.
/// </summary>
public sealed record TaShiftSimulationResult(
    TaTimecardEngineDayRow Day,
    IReadOnlyList<TaTimecardEngineOtRow> OtRows,
    int CompOffCreditMinutes,
    IReadOnlyList<TaSimPeriodRow> Periods,
    IReadOnlyList<TaSimSegmentRow> Segments);

/// <summary>Một dòng bộ debug <c>PeriodCalculation</c> (cùng cột với debug của 0108, bỏ EmployeeId / WorkDate của nhân viên ảo).</summary>
public sealed class TaSimPeriodRow
{
    public int PeriodSeq { get; set; }
    public DateTime PStart { get; set; }
    public DateTime PEnd { get; set; }
    public bool IsWorking { get; set; }
    public bool IsRequired { get; set; }
    public bool UseForCardCount { get; set; }
    public int OtIndex { get; set; }
    public int PeriodMinutes { get; set; }
    public int WorkMinutes { get; set; }
    public int WorkNonOtMinutes { get; set; }
    public int WorkCardMinutes { get; set; }
    public int PaidMinutes { get; set; }
    public int SiMinutes { get; set; }
    public int UnpaidMinutes { get; set; }
    public int MissionMinutes { get; set; }
    public int AbsentMinutes { get; set; }
    public int RawLogMinutes { get; set; }
    public int NightMinutes { get; set; }
    public int NightNonOtMinutes { get; set; }
    public int LateMinutes { get; set; }
    public int EarlyMinutes { get; set; }
    public bool IsBalanced { get; set; }
    public int BalanceDiff { get; set; }
}

/// <summary>Một đoạn của bộ debug <c>Timeline</c> (cùng cột với debug của 0108, bỏ EmployeeId / WorkDate của nhân viên ảo).</summary>
public sealed class TaSimSegmentRow
{
    public int PeriodSeq { get; set; }
    public DateTime SegStart { get; set; }
    public DateTime SegEnd { get; set; }
    public int SegMinutes { get; set; }
    /// <summary>Break | Leave | Mission | Working | Absent | Outside.</summary>
    public string? SegType { get; set; }
    public string? LeavePay { get; set; }
    public bool HasPaid { get; set; }
    public bool HasSI { get; set; }
    public bool HasUnpaid { get; set; }
    public bool HasMission { get; set; }
    public bool HasInOut { get; set; }
    public bool HasOt { get; set; }
    public bool HasOverlapConflict { get; set; }
    public int NightMinutes { get; set; }
}
