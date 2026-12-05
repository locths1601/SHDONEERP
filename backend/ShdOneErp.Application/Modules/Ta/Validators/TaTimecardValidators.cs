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

/// <summary>Lưới bảng công: khoảng ngày hợp lệ, tối đa 62 ngày (khớp giới hạn của SP và của kỳ công); trang 1–100 dòng.</summary>
public class TaTimecardGridQueryValidator : AbstractValidator<TaTimecardGridQuery>
{
    public const int MaxDays = 62;
    public const int MaxPageSize = 100;

    public TaTimecardGridQueryValidator()
    {
        RuleFor(x => x.FromDate).NotEmpty().WithMessage("Phải chọn ngày bắt đầu.");
        RuleFor(x => x.ToDate).NotEmpty().WithMessage("Phải chọn ngày kết thúc.")
            .GreaterThanOrEqualTo(x => x.FromDate).WithMessage("Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.");
        RuleFor(x => x).Must(x => (x.ToDate.Date - x.FromDate.Date).TotalDays < MaxDays)
            .WithName("ToDate").WithMessage($"Bảng công xem tối đa {MaxDays} ngày một lần.");
        RuleFor(x => x.PageNumber).GreaterThanOrEqualTo(1).WithMessage("Số trang phải từ 1.");
        RuleFor(x => x.PageSize).InclusiveBetween(1, MaxPageSize).WithMessage($"Mỗi trang từ 1 đến {MaxPageSize} nhân viên.");
        RuleFor(x => x.SearchTerm).MaximumLength(100).WithMessage("Từ khoá tối đa 100 ký tự.");
    }
}
