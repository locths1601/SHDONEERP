using FluentValidation;
using ShdOneErp.Application.Modules.Hrm.DTOs;
using ShdOneErp.Domain.Entities.Hrm;

namespace ShdOneErp.Application.Modules.Hrm.Validators;

public class CreateEmployeeAddressRequestValidator : AbstractValidator<CreateEmployeeAddressRequest>
{
    public CreateEmployeeAddressRequestValidator()
    {
        RuleFor(x => x.AddressType)
            .NotEmpty().WithMessage("Loại địa chỉ không được để trống.")
            .Must(type => type is "PermanentResidence" or "TemporaryResidence" or "CurrentContact" or "EmergencyContact")
            .WithMessage("Loại địa chỉ phải là PermanentResidence, TemporaryResidence, CurrentContact hoặc EmergencyContact.");

        RuleFor(x => x.AddressLine)
            .NotEmpty().When(x => !string.Equals(x.AddressType, "EmergencyContact", StringComparison.OrdinalIgnoreCase))
            .WithMessage("Chi tiết địa chỉ không được để trống.")
            .MaximumLength(300).WithMessage("Chi tiết địa chỉ không được vượt quá 300 ký tự.");
    }
}

public class CreateWorkAssignmentRequestValidator : AbstractValidator<CreateWorkAssignmentRequest>
{
    public CreateWorkAssignmentRequestValidator()
    {
        RuleFor(x => x.DepartmentName)
            .NotEmpty().WithMessage("Tên phòng ban không được để trống.")
            .MaximumLength(100).WithMessage("Tên phòng ban không được vượt quá 100 ký tự.");

        RuleFor(x => x.PositionTitle)
            .NotEmpty().When(x => !x.PositionId.HasValue).WithMessage("Chức danh/vị trí không được để trống khi chưa chọn chức vụ danh mục.")
            .MaximumLength(100).WithMessage("Chức danh/vị trí không được vượt quá 100 ký tự.");

        RuleFor(x => x.EffectiveFrom)
            .NotEmpty().WithMessage("Ngày bắt đầu hiệu lực không được để trống.");
    }
}

public class CreateEmploymentContractRequestValidator : AbstractValidator<CreateEmploymentContractRequest>
{
    public CreateEmploymentContractRequestValidator()
    {
        // E4: bỏ trống = hệ thống tự cấp số theo mẫu đánh số của loại HĐ (DEC-E3-CONTRACT-NUMBER)
        RuleFor(x => x.ContractNumber)
            .MaximumLength(100).WithMessage("Số hợp đồng không được vượt quá 100 ký tự.");

        RuleFor(x => x.ContractType)
            .NotEmpty().WithMessage("Loại hợp đồng không được để trống.");

        RuleFor(x => x.Status)
            .Must(s => string.IsNullOrWhiteSpace(s) || ContractStatuses.Creatable.Contains(s.Trim()))
            .WithMessage("Hợp đồng mới chỉ được ở trạng thái Nháp (Draft) hoặc Đã ký (Signed).");

        RuleFor(x => x.SignDate)
            .NotEmpty().WithMessage("Ngày ký hợp đồng không được để trống.");

        RuleFor(x => x.EffectiveFrom)
            .NotEmpty().WithMessage("Ngày bắt đầu hiệu lực không được để trống.");

        RuleFor(x => x)
            .Must(x => !x.EffectiveTo.HasValue || x.EffectiveTo.Value >= x.EffectiveFrom)
            .WithMessage("Ngày hết hiệu lực không thể trước ngày bắt đầu hiệu lực.");
    }
}

public class CreateContractAmendmentRequestValidator : AbstractValidator<CreateContractAmendmentRequest>
{
    public CreateContractAmendmentRequestValidator()
    {
        RuleFor(x => x.AmendmentNumber)
            .NotEmpty().WithMessage("Số phụ lục hợp đồng không được để trống.")
            .MaximumLength(100).WithMessage("Số phụ lục không được vượt quá 100 ký tự.");

        RuleFor(x => x.ContentSummary)
            .NotEmpty().WithMessage("Nội dung tóm tắt phụ lục không được để trống.")
            .MaximumLength(1000).WithMessage("Nội dung tóm tắt không được vượt quá 1000 ký tự.");

        RuleFor(x => x.SignDate)
            .NotEmpty().WithMessage("Ngày ký phụ lục không được để trống.");

        RuleFor(x => x.EffectiveFrom)
            .NotEmpty().WithMessage("Ngày bắt đầu hiệu lực không được để trống.");
    }
}

public class CreateCompensationPackageRequestValidator : AbstractValidator<CreateCompensationPackageRequest>
{
    public CreateCompensationPackageRequestValidator()
    {
        RuleFor(x => x.PackageName)
            .NotEmpty().WithMessage("Tên gói thu nhập không được để trống.")
            .MaximumLength(150).WithMessage("Tên gói thu nhập không được vượt quá 150 ký tự.");

        RuleFor(x => x.EffectiveFrom)
            .NotEmpty().WithMessage("Ngày bắt đầu hiệu lực không được để trống.");

        RuleFor(x => x.Components)
            .NotEmpty().WithMessage("Gói thu nhập phải có ít nhất một thành phần lương/phụ cấp.");

        RuleForEach(x => x.Components).ChildRules(comp =>
        {
            comp.RuleFor(c => c.ComponentName)
                .NotEmpty().When(c => !c.PayComponentTypeId.HasValue).WithMessage("Tên thành phần lương không được để trống.");
            comp.RuleFor(c => c.Amount)
                .GreaterThanOrEqualTo(0).WithMessage("Mức tiền lương/phụ cấp không được âm.");
        });
    }
}

public class TerminateEmploymentRequestValidator : AbstractValidator<TerminateEmploymentRequest>
{
    public TerminateEmploymentRequestValidator()
    {
        RuleFor(x => x.EndDate)
            .NotEmpty().WithMessage("Ngày thôi việc/chấm dứt hợp đồng không được để trống.");

        RuleFor(x => x.Reason)
            .NotEmpty().WithMessage("Lý do thôi việc không được để trống.")
            .MaximumLength(500).WithMessage("Lý do thôi việc không được vượt quá 500 ký tự.");
    }
}
