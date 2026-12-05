using FluentValidation;

namespace ShdOneErp.Application.Modules.Identity.Accounts;

public class CreateUserAccountRequestValidator : AbstractValidator<CreateUserAccountRequest>
{
    public CreateUserAccountRequestValidator()
    {
        RuleFor(x => x.Username)
            .NotEmpty().WithMessage("Tên đăng nhập không được để trống.")
            .Length(3, 50).WithMessage("Tên đăng nhập dài 3–50 ký tự.")
            .Matches(@"^\s*[A-Za-z0-9._-]+\s*$").WithMessage("Tên đăng nhập chỉ gồm chữ không dấu, số và . _ -");
        RuleFor(x => x.Email)
            .NotEmpty().WithMessage("Email không được để trống.")
            .EmailAddress().WithMessage("Email không hợp lệ.")
            .MaximumLength(100).WithMessage("Email không vượt quá 100 ký tự.");
        RuleFor(x => x.FullName)
            .NotEmpty().WithMessage("Họ và tên không được để trống.")
            .MaximumLength(150).WithMessage("Họ và tên không vượt quá 150 ký tự.");
        RuleFor(x => x.PhoneNumber).MaximumLength(20).WithMessage("Số điện thoại không vượt quá 20 ký tự.");
        RuleFor(x => x.PasswordMode)
            .Must(m => m == PasswordModes.Temporary || m == PasswordModes.None)
            .WithMessage("Chế độ mật khẩu không hợp lệ.");
    }
}

public class UpdateUserAccountRequestValidator : AbstractValidator<UpdateUserAccountRequest>
{
    public UpdateUserAccountRequestValidator()
    {
        RuleFor(x => x.Email)
            .NotEmpty().WithMessage("Email không được để trống.")
            .EmailAddress().WithMessage("Email không hợp lệ.")
            .MaximumLength(100).WithMessage("Email không vượt quá 100 ký tự.");
        RuleFor(x => x.FullName)
            .NotEmpty().WithMessage("Họ và tên không được để trống.")
            .MaximumLength(150).WithMessage("Họ và tên không vượt quá 150 ký tự.");
        RuleFor(x => x.PhoneNumber).MaximumLength(20).WithMessage("Số điện thoại không vượt quá 20 ký tự.");
        RuleFor(x => x.RowVersionBase64).NotEmpty().WithMessage("Thiếu phiên bản dữ liệu. Vui lòng tải lại.");
    }
}

public class LockUserRequestValidator : AbstractValidator<LockUserRequest>
{
    public LockUserRequestValidator()
    {
        RuleFor(x => x.Reason)
            .NotEmpty().WithMessage("Vui lòng nhập lý do khóa.")
            .MaximumLength(250).WithMessage("Lý do không vượt quá 250 ký tự.");
    }
}

public class SetWorkEmailRequestValidator : AbstractValidator<SetWorkEmailRequest>
{
    public SetWorkEmailRequestValidator()
    {
        RuleFor(x => x.WorkEmail)
            .EmailAddress().When(x => !string.IsNullOrWhiteSpace(x.WorkEmail)).WithMessage("Email công việc không hợp lệ.")
            .MaximumLength(100).WithMessage("Email công việc không vượt quá 100 ký tự.");
    }
}
