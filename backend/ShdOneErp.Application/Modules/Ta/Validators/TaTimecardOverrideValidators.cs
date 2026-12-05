using FluentValidation;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Validators;

/// <summary>
/// Sửa tay ngày công (T32): kiểm tra hình thức trước khi vào service. Quy tắc nghiệp vụ (danh sách trường, khoảng giá trị, lý do) nằm ở
/// <see cref="TaTimecardDayOverride"/> và được kiểm lại ở đó — validator này chỉ trả lỗi sớm, rõ ràng theo từng ô.
/// </summary>
public class SetTaTimecardOverrideRequestValidator : AbstractValidator<SetTaTimecardOverrideRequest>
{
    public SetTaTimecardOverrideRequestValidator()
    {
        RuleFor(x => x.FieldName).Must(f => TaTimecardOverrideFields.Find(f) != null).WithMessage("Trường này không được sửa tay.");
        RuleFor(x => x.Reason).Must(r => !string.IsNullOrWhiteSpace(r)).WithMessage("Phải nhập lý do sửa tay.")
            .MaximumLength(TaTimecardDayOverride.ReasonMaxLength).WithMessage($"Lý do tối đa {TaTimecardDayOverride.ReasonMaxLength} ký tự.");
        RuleFor(x => x.Value)
            .Must((r, v) => TaTimecardOverrideFields.Find(r.FieldName) is not { } field || TaTimecardOverrideFields.IsValidValue(field, v))
            .WithMessage(r => TaTimecardOverrideFields.Find(r.FieldName)?.Kind == TaTimecardOverrideKind.Minutes
                ? $"Số phút phải là số nguyên từ 0 đến {TaTimecardOverrideFields.MaxMinutes}."
                : $"Số công phải từ 0 đến {TaTimecardOverrideFields.MaxCardCount:0}, tối đa {TaTimecardOverrideFields.CardCountDecimals} chữ số thập phân.");
        RuleFor(x => x.RowVersionBase64).NotEmpty().WithMessage("Thiếu phiên bản dữ liệu. Vui lòng tải lại.");
    }
}
