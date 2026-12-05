using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Ta;

/// <summary>Loại giá trị của một trường được sửa tay: phút (số nguyên) hay công (tối đa 3 chữ số thập phân).</summary>
public enum TaTimecardOverrideKind
{
    Minutes,
    CardCount,
}

/// <summary>Một trường kết quả của ngày công mà HR được sửa tay (D11). <see cref="Name"/> = tên cột của <c>Ta_TimecardDays</c>.</summary>
public sealed record TaTimecardOverrideField(string Name, TaTimecardOverrideKind Kind);

/// <summary>
/// Danh sách trường được sửa tay (TA_CORE_SPEC_V1 §3.5 "FieldName (whitelist)"; notes 02 S10 — chỉ trường số, vì
/// <c>OverrideValue</c> là DECIMAL(10,3)). Đúng các trường mà <c>fn_Ta_Timecard_DayEffective</c> áp dụng — thêm một trường ở đây thì
/// phải thêm ở hàm đó (TaTimecardOverrideSqlIntegrationTests canh). Không có: ngữ cảnh / log / trạng thái, thông số của ca
/// (Required, ShiftCardCount), giá trị thô (RawLog, RealLate…) và các tổng suy ra (LeaveMinutes, TotalOt).
/// </summary>
public static class TaTimecardOverrideFields
{
    /// <summary>Giới hạn giá trị (TBD – default applied): phút 0…1440 (một ngày), công 0…10.</summary>
    public const int MaxMinutes = 1440;
    public const decimal MaxCardCount = 10m;
    public const int CardCountDecimals = 3;

    private static readonly string[] MinuteFields =
    {
        nameof(TaTimecardDayValues.WorkingMinutes), nameof(TaTimecardDayValues.NonOtMinutes),
        nameof(TaTimecardDayValues.PaidLeaveMinutes), nameof(TaTimecardDayValues.UnpaidLeaveMinutes),
        nameof(TaTimecardDayValues.SocialInsuranceLeaveMinutes), nameof(TaTimecardDayValues.MissionMinutes),
        nameof(TaTimecardDayValues.AbsentMinutes), nameof(TaTimecardDayValues.NightMinutes), nameof(TaTimecardDayValues.NightNonOtMinutes),
        nameof(TaTimecardDayValues.CalculatedLateMinutes), nameof(TaTimecardDayValues.CalculatedEarlyMinutes),
        nameof(TaTimecardDayValues.Ot1Minutes), nameof(TaTimecardDayValues.Ot2Minutes), nameof(TaTimecardDayValues.Ot3Minutes),
        nameof(TaTimecardDayValues.Ot4Minutes), nameof(TaTimecardDayValues.Ot5Minutes), nameof(TaTimecardDayValues.Ot6Minutes),
        nameof(TaTimecardDayValues.Ot7Minutes), nameof(TaTimecardDayValues.Ot8Minutes), nameof(TaTimecardDayValues.Ot9Minutes),
        nameof(TaTimecardDayValues.Ot10Minutes), nameof(TaTimecardDayValues.OtCompOffMinutes),
    };

    private static readonly string[] CardCountFields =
    {
        nameof(TaTimecardDayValues.WorkingCardCount), nameof(TaTimecardDayValues.LeavePaidCardCount),
        nameof(TaTimecardDayValues.LeaveUnpaidCardCount), nameof(TaTimecardDayValues.LeaveSocialInsuranceCardCount),
        nameof(TaTimecardDayValues.MissionCardCount), nameof(TaTimecardDayValues.AbsentCardCount),
        nameof(TaTimecardDayValues.HolidayCardCount), nameof(TaTimecardDayValues.RecognizedCardCount),
    };

    public static readonly IReadOnlyList<TaTimecardOverrideField> All =
        MinuteFields.Select(f => new TaTimecardOverrideField(f, TaTimecardOverrideKind.Minutes))
            .Concat(CardCountFields.Select(f => new TaTimecardOverrideField(f, TaTimecardOverrideKind.CardCount)))
            .ToArray();

    private static readonly Dictionary<string, TaTimecardOverrideField> ByName = All.ToDictionary(f => f.Name, StringComparer.Ordinal);

    /// <summary>Trường có trong danh sách (so khớp đúng tên cột, phân biệt hoa thường); null = không được sửa tay.</summary>
    public static TaTimecardOverrideField? Find(string? name) => name != null && ByName.TryGetValue(name, out var field) ? field : null;

    /// <summary>Giá trị hợp lệ cho trường: phút là số nguyên 0…1440, công 0…10 với tối đa 3 chữ số thập phân.</summary>
    public static bool IsValidValue(TaTimecardOverrideField field, decimal value) => field.Kind switch
    {
        TaTimecardOverrideKind.Minutes => value >= 0 && value <= MaxMinutes && value == decimal.Truncate(value),
        _ => value >= 0 && value <= MaxCardCount && value == decimal.Round(value, CardCountDecimals),
    };
}

/// <summary>
/// Một giá trị sửa tay của một trường của ngày công (<c>Ta_TimecardDayOverrides</c>, D11). Giá trị hiệu lực = sửa tay đang hiệu lực
/// ?? giá trị engine, áp ở <c>fn_Ta_Timecard_DayEffective</c>; tính lại không đọc, không ghi bảng này.
/// Mỗi trường tối đa MỘT dòng đang hiệu lực (chỉ mục duy nhất có lọc): đổi giá trị = vô hiệu dòng cũ + thêm dòng mới, nên dòng cũ là
/// lịch sử (ai sửa, lúc nào, lý do; ai gỡ, lúc nào). Bảng không có UpdatedAtUtc nên lớp này không kế thừa BaseEntity.
/// Là <see cref="ITaTimecardDayDependent"/> (T35): thêm / sửa dòng này qua change tracker của EF đưa đơn vị đã duyệt của ngày công về chờ
/// duyệt (<c>TaPeriodsApprovalResetOnSave</c>) — nên chỉ ghi bảng này qua EF, không dùng <c>ExecuteUpdate</c> / SQL thô.
/// </summary>
public class TaTimecardDayOverride : ITaTimecardDayDependent
{
    public const int ReasonMaxLength = 1000;

    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid TimecardDayId { get; private set; }
    public string FieldName { get; private set; } = string.Empty;
    public decimal OverrideValue { get; private set; }
    public string Reason { get; private set; } = string.Empty;
    public bool IsActive { get; private set; } = true;
    public Guid CreatedByUserId { get; private set; }
    public DateTime CreatedAtUtc { get; private set; }
    public Guid? DeactivatedByUserId { get; private set; }
    public DateTime? DeactivatedAtUtc { get; private set; }
    public byte[] RowVersion { get; set; } = Array.Empty<byte>();

    private TaTimecardDayOverride() { }

    /// <summary>Sửa tay mới, đang hiệu lực. Ném <see cref="BusinessRuleViolationException"/> khi trường / giá trị / lý do không hợp lệ.</summary>
    public TaTimecardDayOverride(Guid timecardDayId, string fieldName, decimal value, string? reason, Guid createdByUserId, DateTime createdAtUtc)
    {
        var field = TaTimecardOverrideFields.Find(fieldName)
                    ?? throw new BusinessRuleViolationException("TA_OVERRIDE_FIELD_NOT_ALLOWED", $"Trường \"{fieldName}\" không được sửa tay.");
        if (!TaTimecardOverrideFields.IsValidValue(field, value))
            throw new BusinessRuleViolationException("TA_OVERRIDE_VALUE_INVALID", field.Kind == TaTimecardOverrideKind.Minutes
                ? $"Số phút phải là số nguyên từ 0 đến {TaTimecardOverrideFields.MaxMinutes}."
                : $"Số công phải từ 0 đến {TaTimecardOverrideFields.MaxCardCount:0}, tối đa {TaTimecardOverrideFields.CardCountDecimals} chữ số thập phân.");
        var trimmed = (reason ?? string.Empty).Trim();
        if (trimmed.Length == 0)
            throw new BusinessRuleViolationException("TA_OVERRIDE_REASON_REQUIRED", "Phải nhập lý do sửa tay.");
        if (trimmed.Length > ReasonMaxLength)
            throw new BusinessRuleViolationException("TA_OVERRIDE_REASON_TOO_LONG", $"Lý do sửa tay tối đa {ReasonMaxLength} ký tự.");

        TimecardDayId = timecardDayId;
        FieldName = field.Name;
        OverrideValue = value;
        Reason = trimmed;
        CreatedByUserId = createdByUserId;
        CreatedAtUtc = createdAtUtc;
    }

    /// <summary>Thôi hiệu lực (bị thay bằng giá trị mới, hoặc HR gỡ sửa tay); dòng được giữ làm lịch sử.</summary>
    public void Deactivate(Guid userId, DateTime atUtc)
    {
        if (!IsActive) return;
        IsActive = false;
        DeactivatedByUserId = userId;
        DeactivatedAtUtc = atUtc;
    }
}
