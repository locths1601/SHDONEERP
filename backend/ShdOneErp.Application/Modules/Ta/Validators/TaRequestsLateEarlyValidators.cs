using FluentValidation;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Validators;

// Hình dạng của request đơn vào trễ / ra sớm — cùng giới hạn với các CHECK của Ta_LateEarlyRequests (phút 0–480, tổng > 0,
// ToDate >= FromDate, loại lý do), lỗi gắn với ô nhập. Service kiểm lại đúng các điều kiện đó qua TaLateEarlyRequest.Check.

public class CreateMyTaLateEarlyRequestValidator : AbstractValidator<CreateMyTaLateEarlyRequestRequest>
{
    public CreateMyTaLateEarlyRequestValidator() => TaLateEarlyRequestRules.Apply(this);
}

public class CreateTaLateEarlyRequestValidator : AbstractValidator<CreateTaLateEarlyRequestRequest>
{
    public CreateTaLateEarlyRequestValidator()
    {
        RuleFor(x => x.EmployeeId).NotEmpty().WithMessage("Phải chọn nhân viên.");
        TaLateEarlyRequestRules.Apply(this);
    }
}

internal static class TaLateEarlyRequestRules
{
    public static void Apply<T>(AbstractValidator<T> v) where T : CreateMyTaLateEarlyRequestRequest
    {
        v.RuleFor(x => x.FromDate).NotEmpty().WithMessage("Phải chọn từ ngày.");
        v.RuleFor(x => x.ToDate).NotEmpty().WithMessage("Phải chọn đến ngày.")
            .GreaterThanOrEqualTo(x => x.FromDate).WithMessage("Đến ngày phải bằng hoặc sau từ ngày.");
        v.RuleFor(x => x.ToDate)
            .Must((x, to) => (to.Date - x.FromDate.Date).TotalDays + 1 <= TaLateEarlyRequest.MaxDays)
            .When(x => x.ToDate >= x.FromDate)
            .WithMessage($"Một đơn phủ tối đa {TaLateEarlyRequest.MaxDays} ngày.");
        v.RuleFor(x => x.LateInMinutes).InclusiveBetween(0, TaLateEarlyRequest.MaxMinutesPerDay)
            .WithMessage($"Số phút vào trễ từ 0 đến {TaLateEarlyRequest.MaxMinutesPerDay}.");
        v.RuleFor(x => x.EarlyOutMinutes).InclusiveBetween(0, TaLateEarlyRequest.MaxMinutesPerDay)
            .WithMessage($"Số phút ra sớm từ 0 đến {TaLateEarlyRequest.MaxMinutesPerDay}.");
        v.RuleFor(x => x.LateInMinutes)
            .Must((x, late) => late + x.EarlyOutMinutes > 0)
            .When(x => x.LateInMinutes >= 0 && x.EarlyOutMinutes >= 0)
            .WithMessage("Phải nhập số phút vào trễ hoặc ra sớm (lớn hơn 0).");
        v.RuleFor(x => x.ReasonType).Must(t => TaLateEarlyReasonTypes.All.Contains(t))
            .WithMessage("Phải chọn lý do: nuôi con nhỏ, việc cá nhân hoặc khác.");
        v.RuleFor(x => x.Reason).NotEmpty().When(x => x.ReasonType == TaLateEarlyReasonTypes.Other)
            .WithMessage("Lý do khác: phải ghi rõ lý do.");
        v.RuleFor(x => x.Reason).MaximumLength(TaLateEarlyRequest.ReasonMaxLength)
            .WithMessage($"Lý do tối đa {TaLateEarlyRequest.ReasonMaxLength} ký tự.");
    }
}
