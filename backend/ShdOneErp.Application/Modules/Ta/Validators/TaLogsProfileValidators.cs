using FluentValidation;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Validators;

public class SaveTaEmployeeTimeProfileValidator : AbstractValidator<SaveTaEmployeeTimeProfileRequest>
{
    public SaveTaEmployeeTimeProfileValidator()
    {
        // Độ dài tính sau khi bỏ khoảng trắng hai đầu — đúng với giá trị sẽ được lưu.
        RuleFor(x => x.AttendanceCode)
            .Must(code => (TaEmployeeTimeProfile.NormalizeAttendanceCode(code)?.Length ?? 0) <= TaEmployeeTimeProfile.AttendanceCodeMaxLength)
            .WithMessage($"Mã chấm công tối đa {TaEmployeeTimeProfile.AttendanceCodeMaxLength} ký tự.");
    }
}

public class TaEmployeeTimeProfileQueryValidator : AbstractValidator<TaEmployeeTimeProfileQuery>
{
    public TaEmployeeTimeProfileQueryValidator()
    {
        RuleFor(x => x.SearchTerm).MaximumLength(100).WithMessage("Từ khóa tối đa 100 ký tự.");
    }
}
