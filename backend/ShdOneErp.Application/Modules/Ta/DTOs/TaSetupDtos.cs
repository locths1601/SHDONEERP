using System.Text.Json;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.DTOs;

/// <summary>Khóa route của danh mục thiết lập TA (api/v1/ta/setup/{key}).</summary>
public static class TaSetupKeys
{
    public const string LogRules = "log-rules";
    public const string LateEarlyRules = "late-early-rules";
    public const string GeneralRules = "general-rules";
    public const string OtScaleSets = "ot-scale-sets";
    public const string Shifts = "shifts";
    public const string DailyPatterns = "daily-patterns";
    public const string WeeklyPatterns = "weekly-patterns";
    public const string LeaveTypes = "leave-types";
    public const string LegalEntitySettings = "legal-entity-settings";

    public static readonly IReadOnlyList<string> Catalogs = new[]
    {
        LogRules, LateEarlyRules, GeneralRules, OtScaleSets, Shifts, DailyPatterns, WeeklyPatterns, LeaveTypes
    };
}

public class TaSetupListQuery
{
    /// <summary>NULL = mọi mục được thấy; có giá trị = mục dùng chung + mục riêng của pháp nhân đó.</summary>
    public Guid? LegalEntityId { get; set; }
    public bool IncludeInactive { get; set; }
    public string? SearchTerm { get; set; }
}

internal static class TaJson
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web);

    public static List<T> ParseList<T>(string? json)
        => string.IsNullOrWhiteSpace(json) ? new List<T>() : JsonSerializer.Deserialize<List<T>>(json, Options) ?? new List<T>();
}

// ------------------------------------------------------------------ Đọc

public abstract class TaConfigItemDto
{
    public Guid Id { get; set; }
    public Guid? LegalEntityId { get; set; }
    public string? LegalEntityName { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public bool IsActive { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;
}

public class TaLogRuleDto : TaConfigItemDto
{
    public int BeforeTimeInMinutes { get; set; }
    public int AfterTimeInMinutes { get; set; }
    public int BeforeTimeOutMinutes { get; set; }
    public int AfterTimeOutMinutes { get; set; }
    public int RejectDuplicateWithinMinutes { get; set; }
}

public class TaLateEarlyRuleDto : TaConfigItemDto
{
    public int AllowLateInMinutes { get; set; }
    public int AllowEarlyOutMinutes { get; set; }
    public bool BasedOnShiftEndPoints { get; set; }
    public bool ApplyOnHoliday { get; set; }
}

public class TaGeneralRuleDto : TaConfigItemDto
{
    public int WorkingRoundingMinutes { get; set; }
    public byte WorkingRoundingFormula { get; set; }
    public byte CardCountDecimals { get; set; }
    public byte CardCountRoundingFormula { get; set; }
    public bool HalfCardCountRounding { get; set; }
    public int OtMinimumMinutes { get; set; }
    public int OtBlockMinutes { get; set; }
    public byte OtRoundingFormula { get; set; }
    public string CardCountMode { get; set; } = TaCardCountModes.Ratio;
    [System.Text.Json.Serialization.JsonIgnore]
    public string? CardCountThresholdsJson { get; set; }
    public List<TaCardCountThresholdDto> Thresholds => TaJson.ParseList<TaCardCountThresholdDto>(CardCountThresholdsJson);
    public decimal? CardCountIfMissingLog { get; set; }
}

public class TaCardCountThresholdDto
{
    public int MinMinutes { get; set; }
    public decimal CardCount { get; set; }
}

public class TaOtScaleSetDto : TaConfigItemDto
{
    [System.Text.Json.Serialization.JsonIgnore]
    public string? LinesJson { get; set; }
    public List<TaOtScaleLineDto> Lines => TaJson.ParseList<TaOtScaleLineDto>(LinesJson);
}

public class TaOtScaleLineDto
{
    public byte OtIndex { get; set; }
    public string Name { get; set; } = string.Empty;
    public string DayType { get; set; } = TaDayTypes.Workday;
    public bool IsNight { get; set; }
    public decimal RatePercent { get; set; }
}

public class TaShiftDto : TaConfigItemDto
{
    public string? Description { get; set; }
    public decimal ShiftCardCount { get; set; }
    public int TheoryNonOtMinutes { get; set; }
    public bool IsAttendanceExempt { get; set; }
    public Guid? LogRuleId { get; set; }
    public string? LogRuleCode { get; set; }
    public Guid? LateEarlyRuleId { get; set; }
    public string? LateEarlyRuleCode { get; set; }
    public Guid? GeneralRuleId { get; set; }
    public string? GeneralRuleCode { get; set; }
    public Guid? OtScaleSetId { get; set; }
    public string? OtScaleSetCode { get; set; }
    public int? StartOffsetMinutes { get; set; }
    public int? EndOffsetMinutes { get; set; }
    [System.Text.Json.Serialization.JsonIgnore]
    public string? PeriodsJson { get; set; }
    public List<TaShiftPeriodDto> Periods => TaJson.ParseList<TaShiftPeriodDto>(PeriodsJson);
}

public class TaShiftPeriodDto
{
    public byte Seq { get; set; }
    public int StartOffsetMinutes { get; set; }
    public int EndOffsetMinutes { get; set; }
    public bool IsWorking { get; set; }
    public bool UseForCardCount { get; set; }
    public bool IsRequired { get; set; }
    public byte OtIndex { get; set; }
    public bool AutoApproveOt { get; set; }
}

public class TaDailyPatternDto : TaConfigItemDto
{
    public Guid? ShiftId { get; set; }
    public string? ShiftCode { get; set; }
    public string? ShiftName { get; set; }
    public bool RequiredOneShift { get; set; }
    public int? StartOffsetMinutes { get; set; }
    public int? EndOffsetMinutes { get; set; }
    public decimal? ShiftCardCount { get; set; }
}

public class TaWeeklyPatternDto : TaConfigItemDto
{
    public Guid MonPatternId { get; set; }
    public string MonPatternCode { get; set; } = string.Empty;
    public Guid TuePatternId { get; set; }
    public string TuePatternCode { get; set; } = string.Empty;
    public Guid WedPatternId { get; set; }
    public string WedPatternCode { get; set; } = string.Empty;
    public Guid ThuPatternId { get; set; }
    public string ThuPatternCode { get; set; } = string.Empty;
    public Guid FriPatternId { get; set; }
    public string FriPatternCode { get; set; } = string.Empty;
    public Guid SatPatternId { get; set; }
    public string SatPatternCode { get; set; } = string.Empty;
    public Guid SunPatternId { get; set; }
    public string SunPatternCode { get; set; } = string.Empty;
    public int WorkingDayCount { get; set; }
}

public class TaLeaveTypeDto : TaConfigItemDto
{
    public string PayType { get; set; } = TaLeavePayTypes.Paid;
    public bool DeductBalance { get; set; }
    public bool AllowDay { get; set; }
    public bool AllowHalfDay { get; set; }
    public bool AllowHour { get; set; }
    public bool RequiresAttachment { get; set; }
    public decimal? MaxDaysPerRequest { get; set; }
    public int OrderIndex { get; set; }
}

public class TaLegalEntitySettingDto
{
    public Guid LegalEntityId { get; set; }
    public string LegalEntityCode { get; set; } = string.Empty;
    public string LegalEntityName { get; set; } = string.Empty;
    public Guid? Id { get; set; }
    public bool HasSetting { get; set; }
    public int NightStartMinutes { get; set; }
    public int NightEndMinutes { get; set; }
    public byte PeriodStartDay { get; set; }
    public bool CompOffEnabled { get; set; }
    public int CompOffExpiryMonths { get; set; }
    public int ConfirmationDays { get; set; }
    public int OtLateRegistrationDays { get; set; }
    public bool MobilePhotoRequired { get; set; }
    public Guid? DefaultCalendarId { get; set; }
    public string? DefaultCalendarName { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;
}

// ------------------------------------------------------------------ Ghi

/// <summary>Trường chung khi tạo mục cấu hình: phạm vi + mã bất biến sau khi tạo.</summary>
public abstract class TaCreateRequestBase
{
    public Guid? LegalEntityId { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
}

/// <summary>Trường chung khi sửa: tên + rowVersion (409 khi lệch).</summary>
public abstract class TaUpdateRequestBase
{
    public string Name { get; set; } = string.Empty;
    public string RowVersionBase64 { get; set; } = string.Empty;
}

public interface ITaLogRuleFields
{
    int BeforeTimeInMinutes { get; }
    int AfterTimeInMinutes { get; }
    int BeforeTimeOutMinutes { get; }
    int AfterTimeOutMinutes { get; }
    int RejectDuplicateWithinMinutes { get; }
}

public class CreateTaLogRuleRequest : TaCreateRequestBase, ITaLogRuleFields
{
    public int BeforeTimeInMinutes { get; set; } = 120;
    public int AfterTimeInMinutes { get; set; } = 240;
    public int BeforeTimeOutMinutes { get; set; } = 240;
    public int AfterTimeOutMinutes { get; set; } = 360;
    public int RejectDuplicateWithinMinutes { get; set; } = 1;
}

public class UpdateTaLogRuleRequest : TaUpdateRequestBase, ITaLogRuleFields
{
    public int BeforeTimeInMinutes { get; set; }
    public int AfterTimeInMinutes { get; set; }
    public int BeforeTimeOutMinutes { get; set; }
    public int AfterTimeOutMinutes { get; set; }
    public int RejectDuplicateWithinMinutes { get; set; }
}

public interface ITaLateEarlyRuleFields
{
    int AllowLateInMinutes { get; }
    int AllowEarlyOutMinutes { get; }
    bool BasedOnShiftEndPoints { get; }
    bool ApplyOnHoliday { get; }
}

public class CreateTaLateEarlyRuleRequest : TaCreateRequestBase, ITaLateEarlyRuleFields
{
    public int AllowLateInMinutes { get; set; }
    public int AllowEarlyOutMinutes { get; set; }
    public bool BasedOnShiftEndPoints { get; set; } = true;
    public bool ApplyOnHoliday { get; set; }
}

public class UpdateTaLateEarlyRuleRequest : TaUpdateRequestBase, ITaLateEarlyRuleFields
{
    public int AllowLateInMinutes { get; set; }
    public int AllowEarlyOutMinutes { get; set; }
    public bool BasedOnShiftEndPoints { get; set; } = true;
    public bool ApplyOnHoliday { get; set; }
}

public interface ITaGeneralRuleFields
{
    int WorkingRoundingMinutes { get; }
    byte WorkingRoundingFormula { get; }
    byte CardCountDecimals { get; }
    byte CardCountRoundingFormula { get; }
    bool HalfCardCountRounding { get; }
    int OtMinimumMinutes { get; }
    int OtBlockMinutes { get; }
    byte OtRoundingFormula { get; }
    string CardCountMode { get; }
    List<TaCardCountThresholdDto>? Thresholds { get; }
    decimal? CardCountIfMissingLog { get; }
}

public class CreateTaGeneralRuleRequest : TaCreateRequestBase, ITaGeneralRuleFields
{
    public int WorkingRoundingMinutes { get; set; }
    public byte WorkingRoundingFormula { get; set; } = TaRoundingFormulas.Round;
    public byte CardCountDecimals { get; set; } = 2;
    public byte CardCountRoundingFormula { get; set; } = TaRoundingFormulas.Round;
    public bool HalfCardCountRounding { get; set; }
    public int OtMinimumMinutes { get; set; }
    public int OtBlockMinutes { get; set; }
    public byte OtRoundingFormula { get; set; } = TaRoundingFormulas.Floor;
    public string CardCountMode { get; set; } = TaCardCountModes.Ratio;
    public List<TaCardCountThresholdDto>? Thresholds { get; set; }
    public decimal? CardCountIfMissingLog { get; set; }
}

public class UpdateTaGeneralRuleRequest : TaUpdateRequestBase, ITaGeneralRuleFields
{
    public int WorkingRoundingMinutes { get; set; }
    public byte WorkingRoundingFormula { get; set; } = TaRoundingFormulas.Round;
    public byte CardCountDecimals { get; set; } = 2;
    public byte CardCountRoundingFormula { get; set; } = TaRoundingFormulas.Round;
    public bool HalfCardCountRounding { get; set; }
    public int OtMinimumMinutes { get; set; }
    public int OtBlockMinutes { get; set; }
    public byte OtRoundingFormula { get; set; } = TaRoundingFormulas.Floor;
    public string CardCountMode { get; set; } = TaCardCountModes.Ratio;
    public List<TaCardCountThresholdDto>? Thresholds { get; set; }
    public decimal? CardCountIfMissingLog { get; set; }
}

public class CreateTaOtScaleSetRequest : TaCreateRequestBase
{
    public List<TaOtScaleLineDto> Lines { get; set; } = new();
}

public class UpdateTaOtScaleSetRequest : TaUpdateRequestBase
{
    public List<TaOtScaleLineDto> Lines { get; set; } = new();
}

public interface ITaShiftFields
{
    string? Description { get; }
    decimal ShiftCardCount { get; }
    Guid? LogRuleId { get; }
    Guid? LateEarlyRuleId { get; }
    Guid? GeneralRuleId { get; }
    Guid? OtScaleSetId { get; }
    bool IsAttendanceExempt { get; }
    List<TaShiftPeriodDto> Periods { get; }
}

public class CreateTaShiftRequest : TaCreateRequestBase, ITaShiftFields
{
    public string? Description { get; set; }
    public decimal ShiftCardCount { get; set; } = 1;
    public Guid? LogRuleId { get; set; }
    public Guid? LateEarlyRuleId { get; set; }
    public Guid? GeneralRuleId { get; set; }
    public Guid? OtScaleSetId { get; set; }
    public bool IsAttendanceExempt { get; set; }
    public List<TaShiftPeriodDto> Periods { get; set; } = new();
}

public class UpdateTaShiftRequest : TaUpdateRequestBase, ITaShiftFields
{
    public string? Description { get; set; }
    public decimal ShiftCardCount { get; set; } = 1;
    public Guid? LogRuleId { get; set; }
    public Guid? LateEarlyRuleId { get; set; }
    public Guid? GeneralRuleId { get; set; }
    public Guid? OtScaleSetId { get; set; }
    public bool IsAttendanceExempt { get; set; }
    public List<TaShiftPeriodDto> Periods { get; set; } = new();
}

public class CreateTaDailyPatternRequest : TaCreateRequestBase
{
    public Guid? ShiftId { get; set; }
    public bool RequiredOneShift { get; set; } = true;
}

public class UpdateTaDailyPatternRequest : TaUpdateRequestBase
{
    public Guid? ShiftId { get; set; }
    public bool RequiredOneShift { get; set; } = true;
}

public interface ITaWeeklyPatternFields
{
    Guid MonPatternId { get; }
    Guid TuePatternId { get; }
    Guid WedPatternId { get; }
    Guid ThuPatternId { get; }
    Guid FriPatternId { get; }
    Guid SatPatternId { get; }
    Guid SunPatternId { get; }
}

public class CreateTaWeeklyPatternRequest : TaCreateRequestBase, ITaWeeklyPatternFields
{
    public Guid MonPatternId { get; set; }
    public Guid TuePatternId { get; set; }
    public Guid WedPatternId { get; set; }
    public Guid ThuPatternId { get; set; }
    public Guid FriPatternId { get; set; }
    public Guid SatPatternId { get; set; }
    public Guid SunPatternId { get; set; }
}

public class UpdateTaWeeklyPatternRequest : TaUpdateRequestBase, ITaWeeklyPatternFields
{
    public Guid MonPatternId { get; set; }
    public Guid TuePatternId { get; set; }
    public Guid WedPatternId { get; set; }
    public Guid ThuPatternId { get; set; }
    public Guid FriPatternId { get; set; }
    public Guid SatPatternId { get; set; }
    public Guid SunPatternId { get; set; }
}

public interface ITaLeaveTypeFields
{
    string PayType { get; }
    bool DeductBalance { get; }
    bool AllowDay { get; }
    bool AllowHalfDay { get; }
    bool AllowHour { get; }
    bool RequiresAttachment { get; }
    decimal? MaxDaysPerRequest { get; }
    int OrderIndex { get; }
}

public class CreateTaLeaveTypeRequest : TaCreateRequestBase, ITaLeaveTypeFields
{
    public string PayType { get; set; } = TaLeavePayTypes.Paid;
    public bool DeductBalance { get; set; }
    public bool AllowDay { get; set; } = true;
    public bool AllowHalfDay { get; set; } = true;
    public bool AllowHour { get; set; }
    public bool RequiresAttachment { get; set; }
    public decimal? MaxDaysPerRequest { get; set; }
    public int OrderIndex { get; set; }
}

public class UpdateTaLeaveTypeRequest : TaUpdateRequestBase, ITaLeaveTypeFields
{
    public string PayType { get; set; } = TaLeavePayTypes.Paid;
    public bool DeductBalance { get; set; }
    public bool AllowDay { get; set; } = true;
    public bool AllowHalfDay { get; set; } = true;
    public bool AllowHour { get; set; }
    public bool RequiresAttachment { get; set; }
    public decimal? MaxDaysPerRequest { get; set; }
    public int OrderIndex { get; set; }
}

/// <summary>Lưu cài đặt pháp nhân (tạo nếu chưa có). RowVersion bắt buộc khi đã có bản ghi.</summary>
public class SaveTaLegalEntitySettingRequest
{
    public int NightStartMinutes { get; set; } = 1320;
    public int NightEndMinutes { get; set; } = 360;
    public byte PeriodStartDay { get; set; } = 1;
    public bool CompOffEnabled { get; set; }
    public int CompOffExpiryMonths { get; set; }
    public int ConfirmationDays { get; set; } = 3;
    public int OtLateRegistrationDays { get; set; }
    public bool MobilePhotoRequired { get; set; }
    public Guid? DefaultCalendarId { get; set; }
    public string? RowVersionBase64 { get; set; }
}

public class ChangeTaStatusRequest
{
    public string RowVersionBase64 { get; set; } = string.Empty;
}
