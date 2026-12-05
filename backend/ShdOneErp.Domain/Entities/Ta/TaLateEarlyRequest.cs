using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Ta;

/// <summary>Lý do của đơn vào trễ / ra sớm — khớp CHECK <c>CK_Ta_LateEarlyRequests_ReasonType</c>.</summary>
public static class TaLateEarlyReasonTypes
{
    /// <summary>Nuôi con nhỏ.</summary>
    public const string ChildCare = "ChildCare";
    /// <summary>Việc cá nhân.</summary>
    public const string Personal = "Personal";
    /// <summary>Lý do khác — phải ghi rõ lý do.</summary>
    public const string Other = "Other";

    public static readonly IReadOnlyList<string> All = new[] { ChildCare, Personal, Other };
}

/// <summary>Nội dung một đơn vào trễ / ra sớm do người lập nhập.</summary>
public sealed record TaLateEarlyValues(
    DateOnly FromDate,
    DateOnly ToDate,
    int LateInMinutes,
    int EarlyOutMinutes,
    string ReasonType,
    string? Reason);

/// <summary>Một quy tắc của đơn vào trễ / ra sớm bị vi phạm: mã lỗi, ô nhập liên quan (tên trường của request, camelCase) và thông báo.</summary>
public sealed record TaLateEarlyRuleError(string Code, string Field, string Message);

/// <summary>
/// Đơn vào trễ / ra sớm (spec §3.4, bảng <c>Ta_LateEarlyRequests</c>; D4): nhân viên đăng ký số phút được vào trễ và / hoặc
/// ra sớm mỗi ngày trong một khoảng ngày. Khi đơn ĐÃ DUYỆT, engine cộng các phút này vào ngưỡng miễn trễ / sớm của quy tắc
/// trễ-sớm cho từng ngày trong khoảng (phase <c>sp_Ta_Timecard_Calc_Allowance</c>, migration 0168): trễ / sớm thực tế giữ
/// nguyên, trễ / sớm sau miễn giảm. <see cref="Check"/> giữ đúng các điều kiện CHECK của bảng để DB không bao giờ phải từ chối.
/// </summary>
public class TaLateEarlyRequest : TaRequestBase
{
    public const string TypeCode = "LateEarly";
    /// <summary>Tối đa mỗi loại phút một ngày (CHECK <c>CK_Ta_LateEarlyRequests_Minutes</c>: ≤ 480).</summary>
    public const int MaxMinutesPerDay = 480;
    /// <summary>Một đơn phủ tối đa 366 ngày (TBD – default applied: bảng không giới hạn; đơn nuôi con nhỏ thường theo năm).</summary>
    public const int MaxDays = 366;
    public const int ReasonMaxLength = 1000;

    public DateOnly FromDate { get; private set; }
    public DateOnly ToDate { get; private set; }
    public int LateInMinutes { get; private set; }
    public int EarlyOutMinutes { get; private set; }
    public string ReasonType { get; private set; } = TaLateEarlyReasonTypes.Personal;
    public string? Reason { get; private set; }

    public override string RequestType => TypeCode;
    public override DateOnly EffectFromDate => FromDate;
    public override DateOnly EffectToDate => ToDate;

    /// <summary>Số ngày (lịch) đơn phủ, tính cả hai đầu.</summary>
    public int DayCount => ToDate.DayNumber - FromDate.DayNumber + 1;

    private TaLateEarlyRequest() { }

    public TaLateEarlyRequest(Guid employeeId, Guid legalEntityId, TaLateEarlyValues values, Guid? userId)
        : base(employeeId, legalEntityId, userId)
    {
        var v = Normalize(values);
        if (Check(v) is { } error)
            throw new BusinessRuleViolationException($"TA_{error.Code}", error.Message);

        FromDate = v.FromDate;
        ToDate = v.ToDate;
        LateInMinutes = v.LateInMinutes;
        EarlyOutMinutes = v.EarlyOutMinutes;
        ReasonType = v.ReasonType;
        Reason = v.Reason;
    }

    /// <summary>Chuẩn hóa: cắt khoảng trắng của loại lý do và lý do; lý do rỗng = NULL.</summary>
    public static TaLateEarlyValues Normalize(TaLateEarlyValues v)
        => v with
        {
            ReasonType = v.ReasonType?.Trim() ?? string.Empty,
            Reason = string.IsNullOrWhiteSpace(v.Reason) ? null : v.Reason.Trim()
        };

    /// <summary>Quy tắc của đơn trên nội dung ĐÃ chuẩn hóa — cùng điều kiện với các CHECK của bảng. NULL = hợp lệ.</summary>
    public static TaLateEarlyRuleError? Check(TaLateEarlyValues v)
    {
        if (v.ToDate < v.FromDate)
            return new("INVALID_DATE_RANGE", "toDate", "Đến ngày phải bằng hoặc sau từ ngày.");
        if (v.ToDate.DayNumber - v.FromDate.DayNumber + 1 > MaxDays)
            return new("DATE_RANGE_TOO_LONG", "toDate", $"Một đơn phủ tối đa {MaxDays} ngày.");
        if (v.LateInMinutes < 0 || v.LateInMinutes > MaxMinutesPerDay)
            return new("INVALID_MINUTES", "lateInMinutes", $"Số phút vào trễ từ 0 đến {MaxMinutesPerDay}.");
        if (v.EarlyOutMinutes < 0 || v.EarlyOutMinutes > MaxMinutesPerDay)
            return new("INVALID_MINUTES", "earlyOutMinutes", $"Số phút ra sớm từ 0 đến {MaxMinutesPerDay}.");
        if (v.LateInMinutes + v.EarlyOutMinutes == 0)
            return new("MINUTES_REQUIRED", "lateInMinutes", "Phải nhập số phút vào trễ hoặc ra sớm (lớn hơn 0).");
        if (!TaLateEarlyReasonTypes.All.Contains(v.ReasonType))
            return new("INVALID_REASON_TYPE", "reasonType", "Phải chọn lý do: nuôi con nhỏ, việc cá nhân hoặc khác.");
        if (v.ReasonType == TaLateEarlyReasonTypes.Other && v.Reason == null)
            return new("REASON_REQUIRED", "reason", "Lý do khác: phải ghi rõ lý do.");
        if (v.Reason is { Length: > ReasonMaxLength })
            return new("REASON_TOO_LONG", "reason", $"Lý do tối đa {ReasonMaxLength} ký tự.");
        return null;
    }

    /// <summary>Hai đơn vào trễ / ra sớm của cùng nhân viên trùng nhau khi khoảng ngày giao nhau (tính cả hai đầu).</summary>
    public bool Clashes(TaLateEarlyRequest other)
        => FromDate <= other.ToDate && other.FromDate <= ToDate;
}
