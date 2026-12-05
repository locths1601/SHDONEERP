using FluentValidation;
using ShdOneErp.Application.Modules.Ta.DTOs;

namespace ShdOneErp.Application.Modules.Ta.Validators;

public class TaTimecardDayQueryValidator : AbstractValidator<TaTimecardDayQuery>
{
    public const int MaxDays = 62;

    public TaTimecardDayQueryValidator()
    {
        RuleFor(x => x.EmployeeId).NotEmpty().WithMessage("Phải chọn nhân viên.");
        RuleFor(x => x.ToDate).GreaterThanOrEqualTo(x => x.FromDate).WithMessage("Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.");
        RuleFor(x => x).Must(x => (x.ToDate.Date - x.FromDate.Date).TotalDays < MaxDays)
            .WithName("ToDate").WithMessage($"Khoảng ngày tối đa {MaxDays} ngày.");
    }
}
