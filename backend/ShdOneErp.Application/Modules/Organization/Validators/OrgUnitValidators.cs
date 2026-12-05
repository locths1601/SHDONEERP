using FluentValidation;
using ShdOneErp.Application.Modules.Organization.DTOs;

namespace ShdOneErp.Application.Modules.Organization.Validators;

public class CreateOrgUnitValidator : AbstractValidator<CreateOrgUnitRequest>
{
    private static readonly HashSet<string> ValidTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        "Division", "Department", "Section", "Team", "Unit"
    };

    public CreateOrgUnitValidator()
    {
        RuleFor(x => x.LegalEntityId)
            .NotEmpty().WithMessage("Pháp nhân là bắt buộc.");

        RuleFor(x => x.Code)
            .NotEmpty().WithMessage("Mã đơn vị tổ chức không được để trống.")
            .MaximumLength(50).WithMessage("Mã đơn vị tổ chức tối đa 50 ký tự.")
            .Matches("^[A-Za-z0-9_-]+$").WithMessage("Mã chỉ được chứa chữ cái, chữ số, gạch ngang (-) và gạch dưới (_).");

        RuleFor(x => x.Name)
            .NotEmpty().WithMessage("Tên đơn vị tổ chức không được để trống.")
            .MaximumLength(200).WithMessage("Tên đơn vị tổ chức tối đa 200 ký tự.");

        RuleFor(x => x.ShortName)
            .MaximumLength(100).WithMessage("Tên viết tắt tối đa 100 ký tự.");

        RuleFor(x => x.OrgUnitType)
            .NotEmpty().WithMessage("Loại đơn vị không được để trống.")
            .Must(t => ValidTypes.Contains(t)).WithMessage("Loại đơn vị phải là Division, Department, Section, Team hoặc Unit.");

        RuleFor(x => x.Description)
            .MaximumLength(500).WithMessage("Mô tả tối đa 500 ký tự.");

        RuleFor(x => x.SortOrder)
            .GreaterThanOrEqualTo(0).WithMessage("Thứ tự hiển thị không được âm.");
    }
}

public class UpdateOrgUnitValidator : AbstractValidator<UpdateOrgUnitRequest>
{
    private static readonly HashSet<string> ValidTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        "Division", "Department", "Section", "Team", "Unit"
    };

    public UpdateOrgUnitValidator()
    {
        RuleFor(x => x.Name)
            .NotEmpty().WithMessage("Tên đơn vị tổ chức không được để trống.")
            .MaximumLength(200).WithMessage("Tên đơn vị tổ chức tối đa 200 ký tự.");

        RuleFor(x => x.ShortName)
            .MaximumLength(100).WithMessage("Tên viết tắt tối đa 100 ký tự.");

        RuleFor(x => x.OrgUnitType)
            .NotEmpty().WithMessage("Loại đơn vị không được để trống.")
            .Must(t => ValidTypes.Contains(t)).WithMessage("Loại đơn vị phải là Division, Department, Section, Team hoặc Unit.");

        RuleFor(x => x.Description)
            .MaximumLength(500).WithMessage("Mô tả tối đa 500 ký tự.");

        RuleFor(x => x.RowVersionBase64)
            .NotEmpty().WithMessage("RowVersion là bắt buộc.")
            .Must(IsValidBase64).WithMessage("RowVersion không hợp lệ.");
    }

    private static bool IsValidBase64(string value)
    {
        Span<byte> buffer = stackalloc byte[16];
        return Convert.TryFromBase64String(value, buffer, out var bytesWritten) && bytesWritten == 8;
    }
}

public class MoveOrgUnitValidator : AbstractValidator<MoveOrgUnitRequest>
{
    public MoveOrgUnitValidator()
    {
        RuleFor(x => x.ChangeReason)
            .MaximumLength(500).WithMessage("Lý do điều chuyển tối đa 500 ký tự.");

        RuleFor(x => x.RowVersionBase64)
            .NotEmpty().WithMessage("RowVersion là bắt buộc.")
            .Must(IsValidBase64).WithMessage("RowVersion không hợp lệ.");
    }

    private static bool IsValidBase64(string value)
    {
        Span<byte> buffer = stackalloc byte[16];
        return Convert.TryFromBase64String(value, buffer, out var bytesWritten) && bytesWritten == 8;
    }
}
