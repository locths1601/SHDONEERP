using FluentValidation;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Validators;

// Hình dạng của request đơn công tác; quy tắc trường (chi phí ↔ loại tiền, nước ngoài ↔ quốc gia…) nằm ở
// TaMissionRequest.Check và được service trả về bằng mã lỗi riêng.

public class CreateMyTaMissionRequestValidator : AbstractValidator<CreateMyTaMissionRequestRequest>
{
    public CreateMyTaMissionRequestValidator() => TaMissionRequestRules.Apply(this);
}

public class CreateTaMissionRequestValidator : AbstractValidator<CreateTaMissionRequestRequest>
{
    public CreateTaMissionRequestValidator()
    {
        RuleFor(x => x.EmployeeId).NotEmpty().WithMessage("Phải chọn nhân viên.");
        TaMissionRequestRules.Apply(this);
    }
}

internal static class TaMissionRequestRules
{
    public static void Apply<T>(AbstractValidator<T> v) where T : CreateMyTaMissionRequestRequest
    {
        v.RuleFor(x => x.MissionKind).Must(k => TaMissionKinds.All.Contains(k)).WithMessage("Loại công tác phải là trong nước, nước ngoài hoặc làm việc từ xa.");
        v.RuleFor(x => x.Unit).Must(u => TaMissionUnits.All.Contains(u)).WithMessage("Đơn vị phải là theo giờ, nửa ngày, cả ngày hoặc nhiều ngày.");
        v.RuleFor(x => x.FromDate).NotEmpty().WithMessage("Phải chọn ngày bắt đầu công tác.");
        v.RuleFor(x => x.ToDate).GreaterThanOrEqualTo(x => x.FromDate).WithMessage("Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.");
        v.RuleFor(x => x.HalfDaySession).NotEmpty().When(x => x.Unit == TaMissionUnits.HalfDay).WithMessage("Công tác nửa ngày phải chọn buổi sáng hoặc buổi chiều.");
        v.RuleFor(x => x.StartTime).NotEmpty().When(x => x.Unit == TaMissionUnits.Hour).WithMessage("Công tác theo giờ phải có giờ bắt đầu.");
        v.RuleFor(x => x.EndTime).NotEmpty().When(x => x.Unit == TaMissionUnits.Hour).WithMessage("Công tác theo giờ phải có giờ kết thúc.");
        v.RuleFor(x => x.Location).MaximumLength(300).WithMessage("Địa điểm tối đa 300 ký tự.");
        v.RuleFor(x => x.Purpose).MaximumLength(1000).WithMessage("Mục đích tối đa 1000 ký tự.");
        v.RuleFor(x => x.ContactName).MaximumLength(200).WithMessage("Tên người liên hệ tối đa 200 ký tự.");
        v.RuleFor(x => x.ContactPhone).MaximumLength(50).WithMessage("Số điện thoại liên hệ tối đa 50 ký tự.");
        v.RuleFor(x => x.AttachmentDocumentIds).Must(ids => ids == null || ids.Count <= TaMissionRequest.MaxAttachments)
            .WithMessage($"Mỗi đơn tối đa {TaMissionRequest.MaxAttachments} tệp đính kèm.");
    }
}
