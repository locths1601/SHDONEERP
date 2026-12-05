using System.Text.RegularExpressions;
using FluentValidation;
using ShdOneErp.Application.Modules.SystemGeography.DTOs;

namespace ShdOneErp.Application.Modules.SystemGeography.Validators;

public static class GeographyCodeRules
{
    public static readonly Regex CodeRegex = new("^[A-Za-z0-9_.-]+$", RegexOptions.Compiled);

    public static bool IsValidCode(string? code)
    {
        if (string.IsNullOrWhiteSpace(code)) return false;
        return CodeRegex.IsMatch(code.Trim());
    }
}

public class CreateGeographySourceRequestValidator : AbstractValidator<CreateGeographySourceRequest>
{
    public CreateGeographySourceRequestValidator()
    {
        RuleFor(x => x.Code)
            .NotEmpty().WithMessage("Mã nguồn dữ liệu địa lý không được để trống.")
            .Length(1, 50).WithMessage("Mã nguồn dữ liệu địa lý phải từ 1 đến 50 ký tự.")
            .Must(GeographyCodeRules.IsValidCode)
            .WithMessage("Mã nguồn dữ liệu địa lý chỉ được chứa chữ cái, số, dấu gạch dưới, gạch ngang và dấu chấm.");

        RuleFor(x => x.Name)
            .NotEmpty().WithMessage("Tên nguồn dữ liệu địa lý không được để trống.")
            .Length(1, 200).WithMessage("Tên nguồn dữ liệu địa lý phải từ 1 đến 200 ký tự.");

        RuleFor(x => x.Description)
            .MaximumLength(500).WithMessage("Mô tả nguồn dữ liệu tối đa 500 ký tự.");

        RuleFor(x => x.SourceUrl)
            .MaximumLength(300).WithMessage("Đường dẫn nguồn tối đa 300 ký tự.");
    }
}

public class UpdateGeographySourceRequestValidator : AbstractValidator<UpdateGeographySourceRequest>
{
    public UpdateGeographySourceRequestValidator()
    {
        RuleFor(x => x.Name)
            .NotEmpty().WithMessage("Tên nguồn dữ liệu địa lý không được để trống.")
            .Length(1, 200).WithMessage("Tên nguồn dữ liệu địa lý phải từ 1 đến 200 ký tự.");

        RuleFor(x => x.Description)
            .MaximumLength(500).WithMessage("Mô tả nguồn dữ liệu tối đa 500 ký tự.");

        RuleFor(x => x.SourceUrl)
            .MaximumLength(300).WithMessage("Đường dẫn nguồn tối đa 300 ký tự.");

        RuleFor(x => x.RowVersion)
            .NotEmpty().WithMessage("Mã phiên bản (RowVersion) là bắt buộc để kiểm soát xung đột dữ liệu.");
    }
}

public class ChangeGeographySourceStatusRequestValidator : AbstractValidator<ChangeGeographySourceStatusRequest>
{
    public ChangeGeographySourceStatusRequestValidator()
    {
        RuleFor(x => x.RowVersion)
            .NotEmpty().WithMessage("Mã phiên bản (RowVersion) là bắt buộc để kiểm soát xung đột dữ liệu.");
    }
}

public class CreateGeographyUnitTypeRequestValidator : AbstractValidator<CreateGeographyUnitTypeRequest>
{
    public CreateGeographyUnitTypeRequestValidator()
    {
        RuleFor(x => x.Code)
            .NotEmpty().WithMessage("Mã loại đơn vị địa lý không được để trống.")
            .Length(1, 50).WithMessage("Mã loại đơn vị địa lý phải từ 1 đến 50 ký tự.")
            .Must(GeographyCodeRules.IsValidCode)
            .WithMessage("Mã loại đơn vị địa lý chỉ được chứa chữ cái, số, dấu gạch dưới, gạch ngang và dấu chấm.");

        RuleFor(x => x.Name)
            .NotEmpty().WithMessage("Tên loại đơn vị địa lý không được để trống.")
            .Length(1, 200).WithMessage("Tên loại đơn vị địa lý phải từ 1 đến 200 ký tự.");

        RuleFor(x => x.Description)
            .MaximumLength(500).WithMessage("Mô tả loại đơn vị tối đa 500 ký tự.");

        RuleFor(x => x.SortOrder)
            .GreaterThanOrEqualTo(0).WithMessage("Thứ tự sắp xếp không được nhỏ hơn 0.");
    }
}

public class UpdateGeographyUnitTypeRequestValidator : AbstractValidator<UpdateGeographyUnitTypeRequest>
{
    public UpdateGeographyUnitTypeRequestValidator()
    {
        RuleFor(x => x.Name)
            .NotEmpty().WithMessage("Tên loại đơn vị địa lý không được để trống.")
            .Length(1, 200).WithMessage("Tên loại đơn vị địa lý phải từ 1 đến 200 ký tự.");

        RuleFor(x => x.Description)
            .MaximumLength(500).WithMessage("Mô tả loại đơn vị tối đa 500 ký tự.");

        RuleFor(x => x.SortOrder)
            .GreaterThanOrEqualTo(0).WithMessage("Thứ tự sắp xếp không được nhỏ hơn 0.");

        RuleFor(x => x.RowVersion)
            .NotEmpty().WithMessage("Mã phiên bản (RowVersion) là bắt buộc để kiểm soát xung đột dữ liệu.");
    }
}

public class ChangeGeographyUnitTypeStatusRequestValidator : AbstractValidator<ChangeGeographyUnitTypeStatusRequest>
{
    public ChangeGeographyUnitTypeStatusRequestValidator()
    {
        RuleFor(x => x.RowVersion)
            .NotEmpty().WithMessage("Mã phiên bản (RowVersion) là bắt buộc để kiểm soát xung đột dữ liệu.");
    }
}

public class CreateGeographyUnitRequestValidator : AbstractValidator<CreateGeographyUnitRequest>
{
    public CreateGeographyUnitRequestValidator()
    {
        RuleFor(x => x.Code)
            .NotEmpty().WithMessage("Mã đơn vị địa lý không được để trống.")
            .Length(1, 50).WithMessage("Mã đơn vị địa lý phải từ 1 đến 50 ký tự.")
            .Must(GeographyCodeRules.IsValidCode)
            .WithMessage("Mã đơn vị địa lý chỉ được chứa chữ cái, số, dấu gạch dưới, gạch ngang và dấu chấm.");

        RuleFor(x => x.Name)
            .NotEmpty().WithMessage("Tên đơn vị địa lý không được để trống.")
            .Length(1, 200).WithMessage("Tên đơn vị địa lý phải từ 1 đến 200 ký tự.");

        RuleFor(x => x.UnitTypeId)
            .NotEqual(Guid.Empty).WithMessage("Loại đơn vị địa lý là bắt buộc.");

        RuleFor(x => x.SourceVersion)
            .MaximumLength(100).WithMessage("Phiên bản nguồn tối đa 100 ký tự.");
    }
}

public class UpdateGeographyUnitRequestValidator : AbstractValidator<UpdateGeographyUnitRequest>
{
    public UpdateGeographyUnitRequestValidator()
    {
        RuleFor(x => x.Name)
            .NotEmpty().WithMessage("Tên đơn vị địa lý không được để trống.")
            .Length(1, 200).WithMessage("Tên đơn vị địa lý phải từ 1 đến 200 ký tự.");

        RuleFor(x => x.SourceVersion)
            .MaximumLength(100).WithMessage("Phiên bản nguồn tối đa 100 ký tự.");

        RuleFor(x => x.RowVersion)
            .NotEmpty().WithMessage("Mã phiên bản (RowVersion) là bắt buộc để kiểm soát xung đột dữ liệu.");
    }
}

public class MergeGeographyUnitRequestValidator : AbstractValidator<MergeGeographyUnitRequest>
{
    public MergeGeographyUnitRequestValidator()
    {
        RuleFor(x => x.MergedIntoUnitId)
            .NotEqual(Guid.Empty).WithMessage("Đơn vị đích sáp nhập là bắt buộc.");

        RuleFor(x => x.SourceVersion)
            .MaximumLength(100).WithMessage("Phiên bản nguồn tối đa 100 ký tự.");

        RuleFor(x => x.RowVersion)
            .NotEmpty().WithMessage("Mã phiên bản (RowVersion) là bắt buộc để kiểm soát xung đột dữ liệu.");
    }
}

public class ChangeGeographyUnitStatusRequestValidator : AbstractValidator<ChangeGeographyUnitStatusRequest>
{
    public ChangeGeographyUnitStatusRequestValidator()
    {
        RuleFor(x => x.RowVersion)
            .NotEmpty().WithMessage("Mã phiên bản (RowVersion) là bắt buộc để kiểm soát xung đột dữ liệu.");
    }
}

public class GeographyImportPreviewRequestValidator : AbstractValidator<GeographyImportPreviewRequest>
{
    public GeographyImportPreviewRequestValidator()
    {
        RuleFor(x => x.FileName)
            .NotEmpty().WithMessage("Tên tệp import không được để trống.")
            .MaximumLength(255).WithMessage("Tên tệp import tối đa 255 ký tự.");

        RuleFor(x => x.Content)
            .NotEmpty().WithMessage("Nội dung tệp import không được để trống.")
            .Must(c => c.Length <= 5_000_000).WithMessage("Kích thước tệp import vượt quá giới hạn cho phép.");
    }
}
