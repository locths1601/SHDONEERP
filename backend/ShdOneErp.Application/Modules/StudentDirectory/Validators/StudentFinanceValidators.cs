using FluentValidation;
using ShdOneErp.Application.Modules.StudentDirectory.DTOs;
using ShdOneErp.Domain.Entities.StudentDirectory;

namespace ShdOneErp.Application.Modules.StudentDirectory.Validators;

/// <summary>
/// Validator hồ sơ tài chính bảo lãnh (G20/G06 — migration 0041).
/// Độ dài khớp cấu hình EF (StudentFinanceConfigurations). Bắt buộc có người bảo lãnh
/// (thành viên gia đình hoặc tên) và kiểm tra thành viên thuộc học viên vẫn ở service
/// (cần dữ liệu DB, giữ mã lỗi SPONSOR_REQUIRED / INVALID_SPONSOR).
/// </summary>
public class SaveStudentSponsorshipRequestValidator : AbstractValidator<SaveStudentSponsorshipRequest>
{
    public SaveStudentSponsorshipRequestValidator()
    {
        RuleFor(x => x.SponsorName)
            .MaximumLength(200).WithMessage("Tên người bảo lãnh không được vượt quá 200 ký tự.");

        RuleFor(x => x.IncomeSource)
            .MaximumLength(500).WithMessage("Nguồn thu nhập/nghề nghiệp không được vượt quá 500 ký tự.");

        RuleFor(x => x.Note)
            .MaximumLength(1000).WithMessage("Ghi chú không được vượt quá 1000 ký tự.");
    }
}

/// <summary>
/// Validator ghi nhận / cập nhật invoice học phí trường (G25 — migration 0041).
/// Quy tắc theo ngày hiện tại (ngày nhận không ở tương lai), khoá khi đã thanh toán,
/// trùng số invoice và trạng thái ban đầu hợp lệ khi tạo mới vẫn do domain / service kiểm.
/// </summary>
public class SaveStudentInvoiceRequestValidator : AbstractValidator<SaveStudentInvoiceRequest>
{
    public SaveStudentInvoiceRequestValidator()
    {
        RuleFor(x => x.InvoiceNumber)
            .MaximumLength(100).WithMessage("Số invoice không được vượt quá 100 ký tự.");

        RuleFor(x => x.Currency)
            .Must(c => IsCurrencyCode(c!)).WithMessage("Mã tiền tệ phải gồm 3 chữ cái (ví dụ KRW, USD).")
            .When(x => !string.IsNullOrWhiteSpace(x.Currency));

        RuleFor(x => x.Amount)
            .GreaterThan(0m).WithMessage("Số tiền invoice phải lớn hơn 0.")
            .PrecisionScale(18, 2, true).WithMessage("Số tiền invoice tối đa 16 chữ số phần nguyên và 2 chữ số thập phân.")
            .When(x => x.Amount.HasValue);

        RuleFor(x => x.ExchangeRate)
            .GreaterThan(0m).WithMessage("Tỷ giá phải lớn hơn 0.")
            .PrecisionScale(18, 4, true).WithMessage("Tỷ giá tối đa 14 chữ số phần nguyên và 4 chữ số thập phân.")
            .When(x => x.ExchangeRate.HasValue);

        RuleFor(x => x.ExchangeRateSource)
            .MaximumLength(200).WithMessage("Nguồn tỷ giá không được vượt quá 200 ký tự.");

        RuleFor(x => x.Note)
            .MaximumLength(1000).WithMessage("Ghi chú không được vượt quá 1000 ký tự.");

        RuleFor(x => x.DueDate)
            .Must((x, due) => due!.Value.Date >= x.ReceivedDate!.Value.Date)
            .WithMessage("Hạn thanh toán không được trước ngày nhận invoice.")
            .When(x => x.DueDate.HasValue && x.ReceivedDate.HasValue);

        RuleFor(x => x.Status)
            .Must(s => StudentSchoolInvoice.Statuses.Contains(s!.Trim()))
            .WithMessage("Trạng thái invoice không hợp lệ.")
            .When(x => !string.IsNullOrWhiteSpace(x.Status));

        RuleFor(x => x.RowVersion)
            .Must(StudentFinanceValidationRules.IsBase64)
            .WithMessage("Phiên bản dữ liệu (RowVersion) không hợp lệ. Vui lòng tải lại invoice.")
            .When(x => !string.IsNullOrWhiteSpace(x.RowVersion));
    }

    private static bool IsCurrencyCode(string value)
    {
        var v = value.Trim();
        return v.Length == 3 && v.All(char.IsAsciiLetter);
    }
}

/// <summary>
/// Validator đổi trạng thái invoice. Quyền (manage / confirm_payment), ngày chuyển tiền bắt buộc
/// khi thanh toán và thứ tự chuyển trạng thái do service / domain kiểm (phụ thuộc trạng thái hiện tại).
/// </summary>
public class ChangeStudentInvoiceStatusRequestValidator : AbstractValidator<ChangeStudentInvoiceStatusRequest>
{
    public ChangeStudentInvoiceStatusRequestValidator()
    {
        RuleFor(x => x.Status)
            .NotEmpty().WithMessage("Trạng thái invoice không được để trống.")
            .Must(s => StudentSchoolInvoice.Statuses.Contains(s.Trim()))
            .WithMessage("Trạng thái invoice không hợp lệ.")
            .When(x => !string.IsNullOrWhiteSpace(x.Status), ApplyConditionTo.CurrentValidator);

        RuleFor(x => x.RowVersion)
            .Must(StudentFinanceValidationRules.IsBase64)
            .WithMessage("Phiên bản dữ liệu (RowVersion) không hợp lệ. Vui lòng tải lại invoice.")
            .When(x => !string.IsNullOrWhiteSpace(x.RowVersion));
    }
}

internal static class StudentFinanceValidationRules
{
    public static bool IsBase64(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return true;
        var buffer = new byte[value.Length];
        return Convert.TryFromBase64String(value.Trim(), buffer, out _);
    }
}
