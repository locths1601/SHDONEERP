using FluentValidation;
using ShdOneErp.Application.Modules.EOffice.DTOs;
using ShdOneErp.Domain.Entities.EOffice;

namespace ShdOneErp.Application.Modules.EOffice.Validators;

public class SaveEOfficeLegalEntitySettingValidator : AbstractValidator<SaveEOfficeLegalEntitySettingRequest>
{
    public SaveEOfficeLegalEntitySettingValidator()
    {
        RuleFor(x => x.UnitAbbreviation)
            .Must(v => (v?.Trim().Length ?? 0) <= EOfficeLegalEntitySetting.UnitAbbreviationMaxLength)
            .WithMessage($"Mã viết tắt đơn vị tối đa {EOfficeLegalEntitySetting.UnitAbbreviationMaxLength} ký tự.");
        RuleFor(x => x.RoomBookingStartMinutes).InclusiveBetween(0, 1439).WithMessage("Giờ bắt đầu đặt phòng không hợp lệ.");
        RuleFor(x => x.RoomBookingEndMinutes).InclusiveBetween(1, 1440).WithMessage("Giờ kết thúc đặt phòng không hợp lệ.")
            .GreaterThan(x => x.RoomBookingStartMinutes).WithMessage("Giờ kết thúc đặt phòng phải sau giờ bắt đầu.");
    }
}
