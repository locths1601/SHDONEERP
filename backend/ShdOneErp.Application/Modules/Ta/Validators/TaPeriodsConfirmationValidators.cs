using FluentValidation;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Validators;

/// <summary>Nhân viên khiếu nại bảng công (T34). "Ngày phải nằm trong kỳ" kiểm ở entity (validator không biết kỳ).</summary>
public class DisputeTaTimecardRequestValidator : AbstractValidator<DisputeTaTimecardRequest>
{
    public DisputeTaTimecardRequestValidator()
    {
        RuleFor(x => x.Dates).NotEmpty().WithMessage("Hãy chọn ít nhất một ngày công bạn không đồng ý.");
        RuleFor(x => x.Dates).Must(d => d == null || d.Count <= TaTimecardPeriod.MaxDays)
            .WithMessage($"Một kỳ công tối đa {TaTimecardPeriod.MaxDays} ngày.");
        RuleFor(x => x.Comment).NotEmpty().WithMessage("Hãy ghi rõ lý do khiếu nại.")
            .MaximumLength(TaTimecardConfirmation.CommentMaxLength).WithMessage($"Lý do khiếu nại tối đa {TaTimecardConfirmation.CommentMaxLength} ký tự.");
    }
}

/// <summary>HR xử lý khiếu nại bảng công (T34).</summary>
public class ResolveTaConfirmationRequestValidator : AbstractValidator<ResolveTaConfirmationRequest>
{
    public ResolveTaConfirmationRequestValidator()
    {
        RuleFor(x => x.RowVersionBase64).NotEmpty().WithMessage("Thiếu phiên bản dữ liệu. Vui lòng tải lại trang.");
        RuleFor(x => x.ResolutionNote).NotEmpty().WithMessage("Hãy ghi cách đã xử lý khiếu nại.")
            .MaximumLength(TaTimecardConfirmation.ResolutionNoteMaxLength)
            .WithMessage($"Ghi chú xử lý tối đa {TaTimecardConfirmation.ResolutionNoteMaxLength} ký tự.");
    }
}
