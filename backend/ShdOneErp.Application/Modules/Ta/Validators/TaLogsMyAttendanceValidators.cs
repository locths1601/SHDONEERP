using FluentValidation;
using ShdOneErp.Application.Modules.Ta.DTOs;

namespace ShdOneErp.Application.Modules.Ta.Validators;

/// <summary>"Công của tôi": nhập cả hai ngày hoặc bỏ trống cả hai (= tháng này); tối đa 62 ngày (đủ hai tháng liền nhau).</summary>
public class MyTaAttendanceQueryValidator : AbstractValidator<MyTaAttendanceQuery>
{
    public MyTaAttendanceQueryValidator()
    {
        RuleFor(x => x)
            .Must(q => q.FromDate.HasValue == q.ToDate.HasValue)
            .WithName("FromDate")
            .WithMessage("Nhập cả từ ngày lẫn đến ngày, hoặc bỏ trống cả hai để xem tháng này.");
        RuleFor(x => x.ToDate)
            .Must((q, to) => to!.Value >= q.FromDate!.Value).WithMessage("Đến ngày phải sau hoặc bằng từ ngày.")
            .Must((q, to) => to!.Value.DayNumber - q.FromDate!.Value.DayNumber < MyTaAttendanceQuery.MaxDays)
            .WithMessage($"Chỉ xem được tối đa {MyTaAttendanceQuery.MaxDays} ngày một lần.")
            .When(q => q.FromDate.HasValue && q.ToDate.HasValue);
    }
}
