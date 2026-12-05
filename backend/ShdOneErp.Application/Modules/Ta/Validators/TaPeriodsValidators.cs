using FluentValidation;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Validators;

public class TaPeriodQueryValidator : AbstractValidator<TaPeriodQuery>
{
    public const int MaxPageSize = 100;

    public TaPeriodQueryValidator()
    {
        RuleFor(x => x.Status).Must(s => s is null || TaPeriodStatuses.All.Contains(s)).WithMessage("Trạng thái kỳ công không hợp lệ.");
        RuleFor(x => x.Year).InclusiveBetween(2000, 2100).When(x => x.Year.HasValue).WithMessage("Năm phải trong khoảng 2000–2100.");
        RuleFor(x => x.SearchTerm).MaximumLength(100).WithMessage("Từ khoá tối đa 100 ký tự.");
        RuleFor(x => x.PageNumber).GreaterThanOrEqualTo(1).WithMessage("Số trang phải từ 1.");
        RuleFor(x => x.PageSize).InclusiveBetween(1, MaxPageSize).WithMessage($"Mỗi trang từ 1 đến {MaxPageSize} kỳ.");
    }
}

/// <summary>Kiểm tra hình thức; chồng lấn, mã trùng và quyền theo pháp nhân do <c>TaPeriodWriteService</c> kiểm.</summary>
public class CreateTaPeriodRequestValidator : AbstractValidator<CreateTaPeriodRequest>
{
    public CreateTaPeriodRequestValidator()
    {
        RuleFor(x => x.LegalEntityId).NotEmpty().WithMessage("Phải chọn pháp nhân.");
        RuleFor(x => x.Code).Must(c => !string.IsNullOrWhiteSpace(c)).WithMessage("Phải nhập mã kỳ công.")
            .Must(c => (c ?? string.Empty).Trim().Length <= TaTimecardPeriod.CodeMaxLength)
            .WithMessage($"Mã kỳ công tối đa {TaTimecardPeriod.CodeMaxLength} ký tự.");
        RuleFor(x => x.FromDate).NotEmpty().WithMessage("Phải chọn ngày bắt đầu.");
        RuleFor(x => x.ToDate).NotEmpty().WithMessage("Phải chọn ngày kết thúc.")
            .GreaterThanOrEqualTo(x => x.FromDate).WithMessage("Ngày kết thúc kỳ phải sau hoặc bằng ngày bắt đầu.");
        RuleFor(x => x.ToDate).Must((x, to) => (to.Date - x.FromDate.Date).TotalDays < TaTimecardPeriod.MaxDays)
            .When(x => x.ToDate >= x.FromDate)
            .WithMessage($"Một kỳ công tối đa {TaTimecardPeriod.MaxDays} ngày.");
    }
}

public class TransitionTaPeriodRequestValidator : AbstractValidator<TransitionTaPeriodRequest>
{
    public TransitionTaPeriodRequestValidator()
    {
        RuleFor(x => x.ToStatus).Must(s => TaPeriodStatuses.All.Contains(s)).WithMessage("Trạng thái đích không hợp lệ.");
        RuleFor(x => x.RowVersionBase64).NotEmpty().WithMessage("Thiếu phiên bản dữ liệu. Vui lòng tải lại trang.");
        RuleFor(x => x.Reason).MaximumLength(TaTimecardPeriod.ReopenReasonMaxLength)
            .WithMessage($"Lý do tối đa {TaTimecardPeriod.ReopenReasonMaxLength} ký tự.");
    }
}
