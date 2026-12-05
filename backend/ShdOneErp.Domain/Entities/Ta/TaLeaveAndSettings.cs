using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Ta;

public static class TaLeavePayTypes
{
    public const string Paid = "Paid";
    public const string Unpaid = "Unpaid";
    /// <summary>Nghỉ hưởng BHXH: công ty không trả lương nhưng không tính vắng.</summary>
    public const string SocialInsurance = "SocialInsurance";

    public static readonly IReadOnlyList<string> All = new[] { Paid, Unpaid, SocialInsurance };
}

/// <summary>Loại nghỉ (thay TA_LeaveDay): cờ trả lương, trừ quỹ phép, đơn vị cho phép, bắt buộc đính kèm.</summary>
public class TaLeaveType : TaConfigItem
{
    public string PayType { get; private set; } = TaLeavePayTypes.Paid;
    public bool DeductBalance { get; private set; }
    public bool AllowDay { get; private set; } = true;
    public bool AllowHalfDay { get; private set; } = true;
    public bool AllowHour { get; private set; }
    public bool RequiresAttachment { get; private set; }
    public decimal? MaxDaysPerRequest { get; private set; }
    public int OrderIndex { get; private set; }
    /// <summary>
    /// Đơn nghỉ loại này trừ SỔ NGHỈ BÙ (phút) thay vì quỹ phép (T26, Q-COMP-2, bẫy schema S7; cột của migration 20261205_0161).
    /// Chỉ loại có lương, không trừ quỹ phép.
    /// </summary>
    public bool DebitsCompOff { get; private set; }

    private TaLeaveType() { }

    public TaLeaveType(Guid? legalEntityId, string code, string name, TaLeaveTypeValues values, Guid? userId)
        : base(legalEntityId, code, name, userId)
    {
        Apply(values);
    }

    public void Update(string name, TaLeaveTypeValues values, Guid? userId)
    {
        SetName(name);
        Apply(values);
        Touch(userId);
    }

    private void Apply(TaLeaveTypeValues v)
    {
        if (!TaLeavePayTypes.All.Contains(v.PayType))
            throw new BusinessRuleViolationException("TA_INVALID_PAY_TYPE", "Hình thức trả lương của loại nghỉ không hợp lệ.");
        if (v.DeductBalance && v.PayType != TaLeavePayTypes.Paid)
            throw new BusinessRuleViolationException("TA_DEDUCT_ONLY_PAID", "Chỉ loại nghỉ có lương mới được trừ quỹ phép.");
        if (v.DebitsCompOff && (v.PayType != TaLeavePayTypes.Paid || v.DeductBalance))
            throw new BusinessRuleViolationException("TA_COMP_OFF_LEAVE_TYPE", "Loại nghỉ trừ sổ nghỉ bù phải là loại có lương và không trừ quỹ phép.");
        if (!v.AllowDay && !v.AllowHalfDay && !v.AllowHour)
            throw new BusinessRuleViolationException("TA_LEAVE_UNIT_REQUIRED", "Loại nghỉ phải cho phép ít nhất một đơn vị (ngày / nửa ngày / giờ).");
        if (v.MaxDaysPerRequest is <= 0 or > 365)
            throw new BusinessRuleViolationException("TA_INVALID_MAX_DAYS", "Số ngày tối đa mỗi đơn phải trong khoảng (0, 365].");
        if (v.OrderIndex < 0)
            throw new BusinessRuleViolationException("TA_INVALID_ORDER", "Thứ tự hiển thị không được âm.");

        PayType = v.PayType;
        DeductBalance = v.DeductBalance;
        AllowDay = v.AllowDay;
        AllowHalfDay = v.AllowHalfDay;
        AllowHour = v.AllowHour;
        RequiresAttachment = v.RequiresAttachment;
        MaxDaysPerRequest = v.MaxDaysPerRequest;
        OrderIndex = v.OrderIndex;
        DebitsCompOff = v.DebitsCompOff;
    }
}

public sealed record TaLeaveTypeValues(
    string PayType,
    bool DeductBalance,
    bool AllowDay,
    bool AllowHalfDay,
    bool AllowHour,
    bool RequiresAttachment,
    decimal? MaxDaysPerRequest,
    int OrderIndex,
    bool DebitsCompOff = false);

/// <summary>Cài đặt chấm công theo pháp nhân (thay TA_Rules_Global). Mỗi pháp nhân tối đa một bản ghi.</summary>
public class TaLegalEntitySetting : BaseEntity
{
    public Guid LegalEntityId { get; private set; }
    public int NightStartMinutes { get; private set; } = 22 * 60;
    public int NightEndMinutes { get; private set; } = 6 * 60;
    public byte PeriodStartDay { get; private set; } = 1;
    public bool CompOffEnabled { get; private set; }
    public int CompOffExpiryMonths { get; private set; }
    public int ConfirmationDays { get; private set; } = 3;
    public int OtLateRegistrationDays { get; private set; }
    public bool MobilePhotoRequired { get; private set; }
    public Guid? DefaultCalendarId { get; private set; }
    public Guid? CreatedByUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }

    private TaLegalEntitySetting() { }

    public TaLegalEntitySetting(Guid legalEntityId, TaLegalEntitySettingValues values, Guid? userId)
    {
        if (legalEntityId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_INVALID_SCOPE", "Pháp nhân không hợp lệ.");
        LegalEntityId = legalEntityId;
        CreatedByUserId = userId;
        Apply(values);
    }

    public void Update(TaLegalEntitySettingValues values, Guid? userId)
    {
        Apply(values);
        UpdatedByUserId = userId;
        MarkUpdated();
    }

    private void Apply(TaLegalEntitySettingValues v)
    {
        if (v.NightStartMinutes is < 0 or > 1439 || v.NightEndMinutes is < 0 or > 1439 || v.NightStartMinutes == v.NightEndMinutes)
            throw new BusinessRuleViolationException("TA_INVALID_NIGHT_WINDOW", "Khung giờ đêm không hợp lệ (giờ bắt đầu và kết thúc phải khác nhau, trong 00:00 – 23:59).");
        if (v.PeriodStartDay is < 1 or > 28)
            throw new BusinessRuleViolationException("TA_INVALID_PERIOD_START", "Ngày bắt đầu kỳ công phải từ 1 đến 28.");
        if (v.CompOffExpiryMonths is < 0 or > 60)
            throw new BusinessRuleViolationException("TA_INVALID_COMP_OFF_EXPIRY", "Hạn dùng nghỉ bù phải từ 0 (không hết hạn) đến 60 tháng.");
        if (v.ConfirmationDays is < 0 or > 31)
            throw new BusinessRuleViolationException("TA_INVALID_CONFIRMATION_DAYS", "Số ngày xác nhận công phải từ 0 đến 31.");
        if (v.OtLateRegistrationDays is < 0 or > 62)
            throw new BusinessRuleViolationException("TA_INVALID_OT_LATE_DAYS", "Số ngày cho phép đăng ký OT bổ sung phải từ 0 đến 62.");
        if (v.DefaultCalendarId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_INVALID_CALENDAR", "Lịch nghỉ lễ không hợp lệ.");

        NightStartMinutes = v.NightStartMinutes;
        NightEndMinutes = v.NightEndMinutes;
        PeriodStartDay = v.PeriodStartDay;
        CompOffEnabled = v.CompOffEnabled;
        CompOffExpiryMonths = v.CompOffExpiryMonths;
        ConfirmationDays = v.ConfirmationDays;
        OtLateRegistrationDays = v.OtLateRegistrationDays;
        MobilePhotoRequired = v.MobilePhotoRequired;
        DefaultCalendarId = v.DefaultCalendarId;
    }
}

public sealed record TaLegalEntitySettingValues(
    int NightStartMinutes,
    int NightEndMinutes,
    byte PeriodStartDay,
    bool CompOffEnabled,
    int CompOffExpiryMonths,
    int ConfirmationDays,
    int OtLateRegistrationDays,
    bool MobilePhotoRequired,
    Guid? DefaultCalendarId);
