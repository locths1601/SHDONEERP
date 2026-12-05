using FluentValidation;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Validators;

/// <summary>
/// Kiểm tra hình thức đầu vào (bắt buộc, độ dài, miền giá trị). Quy tắc nghiệp vụ (chồng lấn period, bậc quy công, …)
/// nằm ở domain entity để áp dụng cho mọi đường ghi.
/// </summary>
internal static class TaValidationRules
{
    public static void CodeAndName<T>(AbstractValidator<T> v) where T : TaCreateRequestBase
    {
        v.RuleFor(x => x.Code).NotEmpty().WithMessage("Mã không được để trống.")
            .MaximumLength(50).WithMessage("Mã tối đa 50 ký tự.")
            .Matches("^[A-Za-z0-9_-]+$").WithMessage("Mã chỉ được chứa chữ cái không dấu, số, dấu gạch dưới hoặc gạch ngang.");
        v.RuleFor(x => x.Name).NotEmpty().WithMessage("Tên không được để trống.")
            .MaximumLength(200).WithMessage("Tên tối đa 200 ký tự.");
    }

    public static void NameAndVersion<T>(AbstractValidator<T> v) where T : TaUpdateRequestBase
    {
        v.RuleFor(x => x.Name).NotEmpty().WithMessage("Tên không được để trống.")
            .MaximumLength(200).WithMessage("Tên tối đa 200 ký tự.");
        v.RuleFor(x => x.RowVersionBase64).NotEmpty().WithMessage("Thiếu phiên bản dữ liệu. Vui lòng tải lại trang.");
    }

    public static void Periods<T>(AbstractValidator<T> v) where T : ITaShiftFields
    {
        v.RuleFor(x => x.Periods).NotEmpty().WithMessage("Ca cần ít nhất một khoảng thời gian.");
        v.RuleForEach(x => x.Periods).ChildRules(p =>
        {
            p.RuleFor(x => x.StartOffsetMinutes).InclusiveBetween(0, TaShift.MaxOffsetMinutes).WithMessage("Giờ bắt đầu không hợp lệ.");
            p.RuleFor(x => x.EndOffsetMinutes).InclusiveBetween(1, TaShift.MaxOffsetMinutes).WithMessage("Giờ kết thúc không hợp lệ.");
            p.RuleFor(x => x.OtIndex).InclusiveBetween((byte)0, (byte)10).WithMessage("Mức OT phải từ 0 đến 10.");
        });
        v.RuleFor(x => x.ShiftCardCount).InclusiveBetween(0m, 3m).WithMessage("Công của ca phải trong khoảng 0 – 3.");
    }
}

public class CreateTaLogRuleValidator : AbstractValidator<CreateTaLogRuleRequest>
{
    public CreateTaLogRuleValidator() => TaValidationRules.CodeAndName(this);
}

public class UpdateTaLogRuleValidator : AbstractValidator<UpdateTaLogRuleRequest>
{
    public UpdateTaLogRuleValidator() => TaValidationRules.NameAndVersion(this);
}

public class CreateTaLateEarlyRuleValidator : AbstractValidator<CreateTaLateEarlyRuleRequest>
{
    public CreateTaLateEarlyRuleValidator() => TaValidationRules.CodeAndName(this);
}

public class UpdateTaLateEarlyRuleValidator : AbstractValidator<UpdateTaLateEarlyRuleRequest>
{
    public UpdateTaLateEarlyRuleValidator() => TaValidationRules.NameAndVersion(this);
}

public class CreateTaGeneralRuleValidator : AbstractValidator<CreateTaGeneralRuleRequest>
{
    public CreateTaGeneralRuleValidator()
    {
        TaValidationRules.CodeAndName(this);
        RuleFor(x => x.CardCountMode).Must(m => TaCardCountModes.All.Contains(m)).WithMessage("Chế độ quy công không hợp lệ.");
    }
}

public class UpdateTaGeneralRuleValidator : AbstractValidator<UpdateTaGeneralRuleRequest>
{
    public UpdateTaGeneralRuleValidator()
    {
        TaValidationRules.NameAndVersion(this);
        RuleFor(x => x.CardCountMode).Must(m => TaCardCountModes.All.Contains(m)).WithMessage("Chế độ quy công không hợp lệ.");
    }
}

public class CreateTaOtScaleSetValidator : AbstractValidator<CreateTaOtScaleSetRequest>
{
    public CreateTaOtScaleSetValidator()
    {
        TaValidationRules.CodeAndName(this);
        RuleFor(x => x.Lines).NotEmpty().WithMessage("Bộ hệ số OT cần ít nhất một mức.");
    }
}

public class UpdateTaOtScaleSetValidator : AbstractValidator<UpdateTaOtScaleSetRequest>
{
    public UpdateTaOtScaleSetValidator()
    {
        TaValidationRules.NameAndVersion(this);
        RuleFor(x => x.Lines).NotEmpty().WithMessage("Bộ hệ số OT cần ít nhất một mức.");
    }
}

public class CreateTaShiftValidator : AbstractValidator<CreateTaShiftRequest>
{
    public CreateTaShiftValidator()
    {
        TaValidationRules.CodeAndName(this);
        TaValidationRules.Periods(this);
    }
}

public class UpdateTaShiftValidator : AbstractValidator<UpdateTaShiftRequest>
{
    public UpdateTaShiftValidator()
    {
        TaValidationRules.NameAndVersion(this);
        TaValidationRules.Periods(this);
    }
}

public class CreateTaDailyPatternValidator : AbstractValidator<CreateTaDailyPatternRequest>
{
    public CreateTaDailyPatternValidator() => TaValidationRules.CodeAndName(this);
}

public class UpdateTaDailyPatternValidator : AbstractValidator<UpdateTaDailyPatternRequest>
{
    public UpdateTaDailyPatternValidator() => TaValidationRules.NameAndVersion(this);
}

public class CreateTaWeeklyPatternValidator : AbstractValidator<CreateTaWeeklyPatternRequest>
{
    public CreateTaWeeklyPatternValidator()
    {
        TaValidationRules.CodeAndName(this);
        RuleFor(x => new[] { x.MonPatternId, x.TuePatternId, x.WedPatternId, x.ThuPatternId, x.FriPatternId, x.SatPatternId, x.SunPatternId })
            .Must(ids => ids.All(id => id != Guid.Empty)).WithName("DayPatterns")
            .WithMessage("Phải chọn mẫu ngày cho đủ 7 ngày trong tuần.");
    }
}

public class UpdateTaWeeklyPatternValidator : AbstractValidator<UpdateTaWeeklyPatternRequest>
{
    public UpdateTaWeeklyPatternValidator()
    {
        TaValidationRules.NameAndVersion(this);
        RuleFor(x => new[] { x.MonPatternId, x.TuePatternId, x.WedPatternId, x.ThuPatternId, x.FriPatternId, x.SatPatternId, x.SunPatternId })
            .Must(ids => ids.All(id => id != Guid.Empty)).WithName("DayPatterns")
            .WithMessage("Phải chọn mẫu ngày cho đủ 7 ngày trong tuần.");
    }
}

public class CreateTaLeaveTypeValidator : AbstractValidator<CreateTaLeaveTypeRequest>
{
    public CreateTaLeaveTypeValidator()
    {
        TaValidationRules.CodeAndName(this);
        RuleFor(x => x.PayType).Must(p => TaLeavePayTypes.All.Contains(p)).WithMessage("Hình thức trả lương không hợp lệ.");
    }
}

public class UpdateTaLeaveTypeValidator : AbstractValidator<UpdateTaLeaveTypeRequest>
{
    public UpdateTaLeaveTypeValidator()
    {
        TaValidationRules.NameAndVersion(this);
        RuleFor(x => x.PayType).Must(p => TaLeavePayTypes.All.Contains(p)).WithMessage("Hình thức trả lương không hợp lệ.");
    }
}

public class ChangeTaStatusValidator : AbstractValidator<ChangeTaStatusRequest>
{
    public ChangeTaStatusValidator()
        => RuleFor(x => x.RowVersionBase64).NotEmpty().WithMessage("Thiếu phiên bản dữ liệu. Vui lòng tải lại trang.");
}

public class SaveTaLegalEntitySettingValidator : AbstractValidator<SaveTaLegalEntitySettingRequest>
{
    public SaveTaLegalEntitySettingValidator()
    {
        RuleFor(x => x.NightStartMinutes).InclusiveBetween(0, 1439).WithMessage("Giờ bắt đầu ca đêm không hợp lệ.");
        RuleFor(x => x.NightEndMinutes).InclusiveBetween(0, 1439).WithMessage("Giờ kết thúc ca đêm không hợp lệ.")
            .NotEqual(x => x.NightStartMinutes).WithMessage("Giờ kết thúc ca đêm phải khác giờ bắt đầu.");
        RuleFor(x => x.PeriodStartDay).InclusiveBetween((byte)1, (byte)28).WithMessage("Ngày bắt đầu kỳ công phải từ 1 đến 28.");
        RuleFor(x => x.CompOffExpiryMonths).InclusiveBetween(0, 60).WithMessage("Hạn dùng nghỉ bù phải từ 0 đến 60 tháng.");
        RuleFor(x => x.ConfirmationDays).InclusiveBetween(0, 31).WithMessage("Số ngày xác nhận công phải từ 0 đến 31.");
        RuleFor(x => x.OtLateRegistrationDays).InclusiveBetween(0, 31).WithMessage("Số ngày đăng ký OT trễ phải từ 0 đến 31.");
    }
}
