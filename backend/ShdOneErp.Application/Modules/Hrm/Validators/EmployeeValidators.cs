using FluentValidation;
using ShdOneErp.Application.Modules.Hrm.DTOs;

namespace ShdOneErp.Application.Modules.Hrm.Validators;

public class CreateEmployeeRequestValidator : AbstractValidator<CreateEmployeeRequest>
{
    public CreateEmployeeRequestValidator()
    {
        // Mã có thể để trống khi đã cấu hình công thức sinh mã (DEC-EMP-01); service kiểm tra bắt buộc khi chưa có công thức.
        RuleFor(x => x.EmployeeCode)
            .MaximumLength(50).WithMessage("Mã nhân viên tối đa 50 ký tự.")
            .Matches(@"^[A-Za-z0-9\-_.]+$").When(x => !string.IsNullOrWhiteSpace(x.EmployeeCode))
            .WithMessage("Mã nhân viên chỉ chứa chữ không dấu, số, dấu gạch nối, gạch dưới và dấu chấm.");

        RuleFor(x => x.FirstName)
            .NotEmpty().WithMessage("Tên nhân viên không được để trống.")
            .MaximumLength(100).WithMessage("Tên tối đa 100 ký tự.");

        RuleFor(x => x.LastName)
            .NotEmpty().WithMessage("Họ đệm nhân viên không được để trống.")
            .MaximumLength(100).WithMessage("Họ đệm tối đa 100 ký tự.");

        RuleFor(x => x.LegalEntityId)
            .NotEmpty().WithMessage("Pháp nhân phụ trách không được để trống.");

        RuleFor(x => x.Department)
            .NotEmpty().When(x => !x.OrgUnitPositionId.HasValue).WithMessage("Phòng ban không được để trống.")
            .MaximumLength(100).WithMessage("Phòng ban tối đa 100 ký tự.");

        RuleFor(x => x.JobTitle)
            .NotEmpty().When(x => !x.PositionId.HasValue && !x.OrgUnitPositionId.HasValue).WithMessage("Chức danh không được để trống khi chưa chọn chức vụ danh mục.")
            .MaximumLength(100).WithMessage("Chức danh tối đa 100 ký tự.");

        RuleFor(x => x.OrgUnitId)
            .NotEmpty().When(x => x.OrgUnitPositionId.HasValue).WithMessage("Hãy chọn đơn vị trước khi chọn chức vụ.");

        RuleFor(x => x.Email)
            .EmailAddress().When(x => !string.IsNullOrWhiteSpace(x.Email))
            .WithMessage("Email không đúng định dạng.");

        // Cùng quy tắc với thẻ Lý lịch (HrmProfileService): CCCD 12 số hoặc CMND cũ 9 số
        RuleFor(x => x.CitizenId)
            .Matches(@"^(\d{9}|\d{12})$").When(x => !string.IsNullOrWhiteSpace(x.CitizenId))
            .WithMessage("Số CCCD gồm 12 chữ số (CMND cũ 9 chữ số).");

        RuleFor(x => x.MaxActiveLeads)
            .GreaterThanOrEqualTo(0).WithMessage("Hạn mức lead tối đa phải lớn hơn hoặc bằng 0.");
    }
}

public class UpdateEmployeeRequestValidator : AbstractValidator<UpdateEmployeeRequest>
{
    public UpdateEmployeeRequestValidator()
    {
        RuleFor(x => x.FirstName)
            .NotEmpty().WithMessage("Tên nhân viên không được để trống.")
            .MaximumLength(100).WithMessage("Tên tối đa 100 ký tự.");

        RuleFor(x => x.LastName)
            .NotEmpty().WithMessage("Họ đệm nhân viên không được để trống.")
            .MaximumLength(100).WithMessage("Họ đệm tối đa 100 ký tự.");

        RuleFor(x => x.LegalEntityId)
            .NotEmpty().WithMessage("Pháp nhân phụ trách không được để trống.");

        RuleFor(x => x.Department)
            .NotEmpty().WithMessage("Phòng ban không được để trống.")
            .MaximumLength(100).WithMessage("Phòng ban tối đa 100 ký tự.");

        RuleFor(x => x.JobTitle)
            .NotEmpty().When(x => !x.PositionId.HasValue).WithMessage("Chức danh không được để trống khi chưa chọn chức vụ danh mục.")
            .MaximumLength(100).WithMessage("Chức danh tối đa 100 ký tự.");

        RuleFor(x => x.Email)
            .EmailAddress().When(x => !string.IsNullOrWhiteSpace(x.Email))
            .WithMessage("Email không đúng định dạng.");

        RuleFor(x => x.MaxActiveLeads)
            .GreaterThanOrEqualTo(0).WithMessage("Hạn mức lead tối đa phải lớn hơn hoặc bằng 0.");
    }
}
