using FluentValidation;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Validators;

// Hình dạng của request đơn giải trình theo phía bị thiếu — cùng điều kiện với CHECK CK_Ta_AttendanceExplanations_Missing,
// lỗi gắn với ô nhập. Service kiểm lại đúng các điều kiện đó qua TaAttendanceExplanation.Check (trả mã lỗi + tên ô).

public class CreateMyTaExplanationValidator : AbstractValidator<CreateMyTaExplanationRequest>
{
    public CreateMyTaExplanationValidator() => TaExplanationRequestRules.Apply(this);
}

public class CreateTaExplanationValidator : AbstractValidator<CreateTaExplanationRequest>
{
    public CreateTaExplanationValidator()
    {
        RuleFor(x => x.EmployeeId).NotEmpty().WithMessage("Phải chọn nhân viên.");
        TaExplanationRequestRules.Apply(this);
    }
}

internal static class TaExplanationRequestRules
{
    public static void Apply<T>(AbstractValidator<T> v) where T : CreateMyTaExplanationRequest
    {
        v.RuleFor(x => x.WorkDate).NotEmpty().WithMessage("Phải chọn ngày giải trình.");
        v.RuleFor(x => x.MissingType).Must(m => TaExplanationMissingTypes.All.Contains(m))
            .WithMessage("Phải chọn thiếu giờ vào, thiếu giờ ra hoặc thiếu cả hai.");
        v.RuleFor(x => x.Reason).NotEmpty().WithMessage("Phải nhập lý do giải trình.")
            .MaximumLength(TaAttendanceExplanation.ReasonMaxLength).WithMessage($"Lý do tối đa {TaAttendanceExplanation.ReasonMaxLength} ký tự.");

        v.When(x => TaExplanationMissingTypes.HasIn(x.MissingType), () =>
            v.RuleFor(x => x.ProposedInTime).Must(IsTime).WithMessage("Phải nhập giờ vào đề xuất (HH:mm)."));
        v.When(x => TaExplanationMissingTypes.HasOut(x.MissingType), () =>
            v.RuleFor(x => x.ProposedOutTime).Must(IsTime).WithMessage("Phải nhập giờ ra đề xuất (HH:mm)."));
        v.When(x => x.MissingType == TaExplanationMissingTypes.Both && !x.OutNextDay, () =>
            v.RuleFor(x => x.ProposedOutTime)
                .Must((x, outTime) => !IsTime(x.ProposedInTime) || !IsTime(outTime) || TaOtRequestRules.ParseTime(outTime) > TaOtRequestRules.ParseTime(x.ProposedInTime))
                .WithMessage("Giờ ra phải sau giờ vào. Ca qua đêm: chọn \"ra ngày hôm sau\"."));
    }

    private static bool IsTime(string? value) => TaOtRequestRules.ParseTime(value).HasValue;
}
