using FluentValidation;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Validators;

/// <summary>Duyệt / từ chối bảng công đơn vị (T35). "Từ chối phải có lý do" kiểm ở service (validator không biết hành động).</summary>
public class TaPeriodApprovalDecisionRequestValidator : AbstractValidator<TaPeriodApprovalDecisionRequest>
{
    public TaPeriodApprovalDecisionRequestValidator()
    {
        RuleFor(x => x.RowVersionBase64).NotEmpty().WithMessage("Thiếu phiên bản dữ liệu. Vui lòng tải lại trang.");
        RuleFor(x => x.Comment).MaximumLength(TaTimecardApproval.CommentMaxLength)
            .WithMessage($"Ý kiến tối đa {TaTimecardApproval.CommentMaxLength} ký tự.");
    }
}

/// <summary>HR gửi duyệt lại một đơn vị bị từ chối (T35).</summary>
public class TaPeriodApprovalResubmitRequestValidator : AbstractValidator<TaPeriodApprovalResubmitRequest>
{
    public TaPeriodApprovalResubmitRequestValidator()
    {
        RuleFor(x => x.RowVersionBase64).NotEmpty().WithMessage("Thiếu phiên bản dữ liệu. Vui lòng tải lại trang.");
    }
}
