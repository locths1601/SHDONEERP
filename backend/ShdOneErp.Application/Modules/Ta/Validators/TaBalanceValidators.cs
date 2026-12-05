using FluentValidation;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Validators;

public class TaLeaveBalanceQueryValidator : AbstractValidator<TaLeaveBalanceQuery>
{
    public TaLeaveBalanceQueryValidator()
    {
        RuleFor(x => x.SearchTerm).MaximumLength(100).WithMessage("Từ khóa tối đa 100 ký tự.");
        RuleFor(x => x.Year).InclusiveBetween(TaLeaveEntitlement.MinYear, TaLeaveEntitlement.MaxYear)
            .When(x => x.Year.HasValue).WithMessage($"Năm phải trong khoảng {TaLeaveEntitlement.MinYear}–{TaLeaveEntitlement.MaxYear}.");
    }
}

public class MyTaLeaveBalanceQueryValidator : AbstractValidator<MyTaLeaveBalanceQuery>
{
    public MyTaLeaveBalanceQueryValidator()
    {
        RuleFor(x => x.Year).InclusiveBetween(TaLeaveEntitlement.MinYear, TaLeaveEntitlement.MaxYear)
            .When(x => x.Year.HasValue).WithMessage($"Năm phải trong khoảng {TaLeaveEntitlement.MinYear}–{TaLeaveEntitlement.MaxYear}.");
    }
}

public class TaLeaveEntitlementQueryValidator : AbstractValidator<TaLeaveEntitlementQuery>
{
    public TaLeaveEntitlementQueryValidator()
    {
        RuleFor(x => x.EmployeeId).NotEmpty().WithMessage("Phải chọn nhân viên.");
        RuleFor(x => x.LeaveTypeId).NotEmpty().WithMessage("Phải chọn loại nghỉ.");
        RuleFor(x => x.Year).InclusiveBetween(TaLeaveEntitlement.MinYear, TaLeaveEntitlement.MaxYear)
            .WithMessage($"Năm phải trong khoảng {TaLeaveEntitlement.MinYear}–{TaLeaveEntitlement.MaxYear}.");
    }
}

public class CreateTaLeaveEntitlementValidator : AbstractValidator<CreateTaLeaveEntitlementRequest>
{
    public CreateTaLeaveEntitlementValidator()
    {
        RuleFor(x => x.EmployeeId).NotEmpty().WithMessage("Phải chọn nhân viên.");
        RuleFor(x => x.LeaveTypeId).NotEmpty().WithMessage("Phải chọn loại nghỉ.");
        RuleFor(x => x.Year).InclusiveBetween(TaLeaveEntitlement.MinYear, TaLeaveEntitlement.MaxYear)
            .WithMessage($"Năm phải trong khoảng {TaLeaveEntitlement.MinYear}–{TaLeaveEntitlement.MaxYear}.");
        RuleFor(x => x.Month).InclusiveBetween(1, 12).When(x => x.Month.HasValue)
            .WithMessage("Tháng phải từ 1 đến 12, hoặc để trống nếu cấp cho cả năm.");
        RuleFor(x => x.Days).Must(d => TaLeaveEntitlement.DaysError(d) == null)
            .WithMessage(x => TaLeaveEntitlement.DaysError(x.Days) ?? string.Empty);
        RuleFor(x => x.Note).MaximumLength(TaLeaveEntitlement.NoteMaxLength).WithMessage($"Ghi chú tối đa {TaLeaveEntitlement.NoteMaxLength} ký tự.");
    }
}

public class UpdateTaLeaveEntitlementValidator : AbstractValidator<UpdateTaLeaveEntitlementRequest>
{
    public UpdateTaLeaveEntitlementValidator()
    {
        RuleFor(x => x.Days).Must(d => TaLeaveEntitlement.DaysError(d) == null)
            .WithMessage(x => TaLeaveEntitlement.DaysError(x.Days) ?? string.Empty);
        RuleFor(x => x.Note).MaximumLength(TaLeaveEntitlement.NoteMaxLength).WithMessage($"Ghi chú tối đa {TaLeaveEntitlement.NoteMaxLength} ký tự.");
    }
}
