using FluentValidation;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Validators;

// Chỉ kiểm hình thức của yêu cầu quản lý thiết bị; quy tắc nghiệp vụ (trùng sê-ri, chi nhánh, quyền) nằm ở TaLogsDeviceService.
// Lô log máy đẩy KHÔNG có validator: từng log sai chỉ bị bỏ qua, không làm hỏng cả lô (TaLogsDevicePushService).

public class TaDeviceQueryValidator : AbstractValidator<TaDeviceQuery>
{
    public TaDeviceQueryValidator()
    {
        RuleFor(x => x.SearchTerm).MaximumLength(100).WithMessage("Từ khóa tối đa 100 ký tự.");
    }
}

public class CreateTaDeviceRequestValidator : AbstractValidator<CreateTaDeviceRequest>
{
    public CreateTaDeviceRequestValidator()
    {
        RuleFor(x => x.LegalEntityId).NotEmpty().WithMessage("Phải chọn pháp nhân của thiết bị.");
        RuleFor(x => x.Serial).NotEmpty().WithMessage("Phải nhập số sê-ri của thiết bị.")
            .Must(s => (TaDevice.Normalize(s)?.Length ?? 0) <= TaDevice.SerialMaxLength).WithMessage($"Số sê-ri tối đa {TaDevice.SerialMaxLength} ký tự.");
        RuleFor(x => x.Name).NotEmpty().WithMessage("Phải nhập tên thiết bị.")
            .Must(n => (TaDevice.Normalize(n)?.Length ?? 0) <= TaDevice.NameMaxLength).WithMessage($"Tên thiết bị tối đa {TaDevice.NameMaxLength} ký tự.");
    }
}

public class UpdateTaDeviceRequestValidator : AbstractValidator<UpdateTaDeviceRequest>
{
    public UpdateTaDeviceRequestValidator()
    {
        RuleFor(x => x.Serial).NotEmpty().WithMessage("Phải nhập số sê-ri của thiết bị.")
            .Must(s => (TaDevice.Normalize(s)?.Length ?? 0) <= TaDevice.SerialMaxLength).WithMessage($"Số sê-ri tối đa {TaDevice.SerialMaxLength} ký tự.");
        RuleFor(x => x.Name).NotEmpty().WithMessage("Phải nhập tên thiết bị.")
            .Must(n => (TaDevice.Normalize(n)?.Length ?? 0) <= TaDevice.NameMaxLength).WithMessage($"Tên thiết bị tối đa {TaDevice.NameMaxLength} ký tự.");
    }
}
