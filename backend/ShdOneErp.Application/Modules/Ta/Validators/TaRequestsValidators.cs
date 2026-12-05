using FluentValidation;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Validators;

// Hình dạng của request; quy tắc nghiệp vụ (loại nghỉ, lịch, chồng lấn, quyền) nằm ở service và nhân duyệt.

public class CreateMyTaLeaveRequestValidator : AbstractValidator<CreateMyTaLeaveRequestRequest>
{
    public CreateMyTaLeaveRequestValidator() => TaLeaveRequestRules.Apply(this);
}

public class CreateTaLeaveRequestValidator : AbstractValidator<CreateTaLeaveRequestRequest>
{
    public CreateTaLeaveRequestValidator()
    {
        RuleFor(x => x.EmployeeId).NotEmpty().WithMessage("Phải chọn nhân viên.");
        TaLeaveRequestRules.Apply(this);
    }
}

internal static class TaLeaveRequestRules
{
    public static void Apply<T>(AbstractValidator<T> v) where T : CreateMyTaLeaveRequestRequest
    {
        v.RuleFor(x => x.LeaveTypeId).NotEmpty().WithMessage("Phải chọn loại nghỉ.");
        v.RuleFor(x => x.FromDate).NotEmpty().WithMessage("Phải chọn ngày bắt đầu nghỉ.");
        v.RuleFor(x => x.ToDate).GreaterThanOrEqualTo(x => x.FromDate).WithMessage("Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.");
        v.RuleFor(x => x.Unit).Must(u => TaLeaveUnits.All.Contains(u)).WithMessage("Đơn vị nghỉ phải là cả ngày, nửa ngày hoặc theo giờ.");
        v.RuleFor(x => x.HalfDaySession).NotEmpty().When(x => x.Unit == TaLeaveUnits.HalfDay).WithMessage("Nghỉ nửa ngày phải chọn buổi sáng hoặc buổi chiều.");
        v.RuleFor(x => x.StartTime).NotEmpty().When(x => x.Unit == TaLeaveUnits.Hour).WithMessage("Nghỉ theo giờ phải có giờ bắt đầu.");
        v.RuleFor(x => x.EndTime).NotEmpty().When(x => x.Unit == TaLeaveUnits.Hour).WithMessage("Nghỉ theo giờ phải có giờ kết thúc.");
        v.RuleFor(x => x.Reason).MaximumLength(1000).WithMessage("Lý do tối đa 1000 ký tự.");
        v.RuleFor(x => x.AttachmentDocumentIds).Must(ids => ids == null || ids.Count <= TaLeaveRequest.MaxAttachments)
            .WithMessage($"Mỗi đơn tối đa {TaLeaveRequest.MaxAttachments} tệp đính kèm.");
    }
}

public class TaRequestDecisionValidator : AbstractValidator<TaRequestDecisionRequest>
{
    public TaRequestDecisionValidator()
    {
        RuleFor(x => x.Comment).MaximumLength(1000).WithMessage("Ý kiến tối đa 1000 ký tự.");
        RuleFor(x => x.RowVersionBase64).NotEmpty().WithMessage("Thiếu phiên bản dữ liệu. Vui lòng tải lại trang.");
    }
}

public class TaRequestCancelValidator : AbstractValidator<TaRequestCancelRequest>
{
    public TaRequestCancelValidator()
    {
        RuleFor(x => x.Reason).MaximumLength(1000).WithMessage("Lý do tối đa 1000 ký tự.");
        RuleFor(x => x.RowVersionBase64).NotEmpty().WithMessage("Thiếu phiên bản dữ liệu. Vui lòng tải lại trang.");
    }
}

public class TaRequestSubmitValidator : AbstractValidator<TaRequestSubmitRequest>
{
    public TaRequestSubmitValidator()
        => RuleFor(x => x.RowVersionBase64).NotEmpty().WithMessage("Thiếu phiên bản dữ liệu. Vui lòng tải lại trang.");
}
