using System.Globalization;
using FluentValidation;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Validators;

// Hình dạng của request đơn OT theo từng chế độ — cùng điều kiện với CHECK CK_Ta_OtRequests_Mode, lỗi gắn với ô nhập.
// Service kiểm lại đúng các điều kiện đó qua TaOtRequest.Check (trả mã lỗi + tên ô), nên request không qua được đây cũng
// không bao giờ tới được DB.

public class CreateMyTaOtRequestValidator : AbstractValidator<CreateMyTaOtRequestRequest>
{
    public CreateMyTaOtRequestValidator() => TaOtRequestRules.Apply(this);
}

public class CreateTaOtRequestValidator : AbstractValidator<CreateTaOtRequestRequest>
{
    public CreateTaOtRequestValidator()
    {
        RuleFor(x => x.EmployeeId).NotEmpty().WithMessage("Phải chọn nhân viên.");
        TaOtRequestRules.Apply(this);
    }
}

internal static class TaOtRequestRules
{
    private const string HoursMessage = "Số giờ phải từ 0 đến 24, tối đa 2 chữ số thập phân.";

    public static void Apply<T>(AbstractValidator<T> v) where T : CreateMyTaOtRequestRequest
    {
        v.RuleFor(x => x.WorkDate).NotEmpty().WithMessage("Phải chọn ngày làm thêm.");
        v.RuleFor(x => x.Mode).Must(m => TaOtModes.All.Contains(m)).WithMessage("Cách đăng ký phải là theo khoảng giờ hoặc theo số giờ.");
        v.RuleFor(x => x.Compensation).Must(c => TaOtCompensations.All.Contains(c)).WithMessage("Hình thức phải là trả lương hoặc nghỉ bù.");
        v.RuleFor(x => x.Reason).MaximumLength(1000).WithMessage("Lý do tối đa 1000 ký tự.");

        v.When(x => x.Mode == TaOtModes.TimeRange, () =>
        {
            v.RuleFor(x => x.StartTime).Must(IsTime).WithMessage("Phải nhập giờ bắt đầu làm thêm (HH:mm).");
            v.RuleFor(x => x.EndTime).Must(IsTime).WithMessage("Phải nhập giờ kết thúc làm thêm (HH:mm).");
            v.RuleFor(x => x.EndTime).Must((x, end) => !IsTime(x.StartTime) || !IsTime(end) || ParseTime(x.StartTime) != ParseTime(end))
                .WithMessage("Giờ kết thúc phải khác giờ bắt đầu.");
        });

        v.When(x => x.Mode == TaOtModes.ByHour, () =>
        {
            v.RuleFor(x => x.BeforeNonOtHours).Must(IsHours).WithMessage(HoursMessage);
            v.RuleFor(x => x.CenterNonOtHours).Must(IsHours).WithMessage(HoursMessage);
            v.RuleFor(x => x.AfterNonOtHours).Must(IsHours).WithMessage(HoursMessage);
            v.RuleFor(x => x.AfterNonOtHours)
                .Must((x, _) => Total(x) > 0).WithMessage("Phải nhập số giờ làm thêm trước, giữa hoặc sau giờ làm.")
                .Must((x, _) => Total(x) <= TaOtRequest.MaxHours).WithMessage("Tổng số giờ làm thêm của một đơn tối đa 24 giờ.");
        });
    }

    /// <summary>Đọc "HH:mm" (cũng nhận "H:mm", "HH:mm:ss") thành phút trong ngày; sai định dạng → NULL.</summary>
    public static int? ParseTime(string? value)
        => TimeOnly.TryParseExact(value?.Trim(), new[] { "HH:mm", "H:mm", "HH:mm:ss" }, CultureInfo.InvariantCulture, DateTimeStyles.None, out var time)
            ? time.Hour * 60 + time.Minute
            : null;

    private static bool IsTime(string? value) => ParseTime(value).HasValue;

    private static bool IsHours(decimal? hours) => hours is not { } h || (h >= 0 && h <= TaOtRequest.MaxHours && decimal.Round(h, 2) == h);

    private static decimal Total(CreateMyTaOtRequestRequest x) => (x.BeforeNonOtHours ?? 0) + (x.CenterNonOtHours ?? 0) + (x.AfterNonOtHours ?? 0);
}
