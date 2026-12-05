using FluentValidation;
using ShdOneErp.Application.Modules.AdmissionVisa.DTOs;

namespace ShdOneErp.Application.Modules.AdmissionVisa.Validators;

public class CreateVisaAttemptValidator : AbstractValidator<CreateVisaAttemptRequest>
{
    public CreateVisaAttemptValidator()
    {
        RuleFor(x => x.SubmissionChannel)
            .NotEmpty().WithMessage("Vui lòng nhập nơi nộp hồ sơ visa.")
            .MaximumLength(100).WithMessage("Nơi nộp không được vượt quá 100 ký tự.");
        RuleFor(x => x.SubmittedOn)
            .NotEqual(default(DateOnly)).WithMessage("Vui lòng nhập ngày nộp.");
        RuleFor(x => x.ReceiptNumber)
            .MaximumLength(50).WithMessage("Số biên nhận không được vượt quá 50 ký tự.");
        RuleFor(x => x.Notes)
            .MaximumLength(1000).WithMessage("Ghi chú không được vượt quá 1000 ký tự.");
    }
}

public class UpdateVisaAttemptProgressValidator : AbstractValidator<UpdateVisaAttemptProgressRequest>
{
    public UpdateVisaAttemptProgressValidator()
    {
        RuleFor(x => x.Status).NotEmpty().WithMessage("Vui lòng chọn trạng thái.");
        RuleFor(x => x.ReceiptNumber)
            .MaximumLength(50).WithMessage("Số biên nhận không được vượt quá 50 ký tự.");
        RuleFor(x => x.SupplementNote)
            .MaximumLength(1000).WithMessage("Nội dung bổ sung không được vượt quá 1000 ký tự.");
        RuleFor(x => x.Notes)
            .MaximumLength(1000).WithMessage("Ghi chú không được vượt quá 1000 ký tự.");
        RuleFor(x => x.RowVersion).NotEmpty().WithMessage("Thiếu phiên bản dữ liệu (rowVersion).");
    }
}

public class RecordVisaResultValidator : AbstractValidator<RecordVisaResultRequest>
{
    public RecordVisaResultValidator()
    {
        RuleFor(x => x.Status).NotEmpty().WithMessage("Vui lòng chọn kết quả.");
        RuleFor(x => x.ResultOn)
            .NotEqual(default(DateOnly)).WithMessage("Vui lòng nhập ngày có kết quả.");
        RuleFor(x => x.ResultSource)
            .NotEmpty().WithMessage("Vui lòng ghi nguồn kết quả.")
            .MaximumLength(200).WithMessage("Nguồn kết quả không được vượt quá 200 ký tự.");
        RuleFor(x => x.Notes)
            .MaximumLength(1000).WithMessage("Ghi chú không được vượt quá 1000 ký tự.");
        RuleFor(x => x.RowVersion).NotEmpty().WithMessage("Thiếu phiên bản dữ liệu (rowVersion).");
    }
}
