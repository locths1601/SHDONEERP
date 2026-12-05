using FluentValidation;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Validators;

/// <summary>Tính lại nền: một pháp nhân, khoảng ngày tối đa 62 ngày, phạm vi là danh sách nhân viên HOẶC một đơn vị (hoặc cả pháp nhân).</summary>
public class StartTaCalcRunRequestValidator : AbstractValidator<StartTaCalcRunRequest>
{
    public const int MaxDays = 62;
    public const int MaxListedEmployees = 2000;

    public StartTaCalcRunRequestValidator()
    {
        RuleFor(x => x.LegalEntityId).NotEmpty().WithMessage("Phải chọn pháp nhân cần tính lại.");
        RuleFor(x => x.FromDate).NotEmpty().WithMessage("Phải chọn ngày bắt đầu.");
        RuleFor(x => x.ToDate).NotEmpty().WithMessage("Phải chọn ngày kết thúc.")
            .GreaterThanOrEqualTo(x => x.FromDate).WithMessage("Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.");
        RuleFor(x => x).Must(x => (x.ToDate.Date - x.FromDate.Date).TotalDays < MaxDays)
            .WithName("ToDate").WithMessage($"Khoảng ngày tính lại tối đa {MaxDays} ngày.");
        RuleFor(x => x).Must(x => x.EmployeeIds is not { Count: > 0 } || x.OrgUnitId is null)
            .WithName("OrgUnitId").WithMessage("Chọn danh sách nhân viên HOẶC một đơn vị, không chọn cả hai.");
        RuleFor(x => x.EmployeeIds).Must(ids => ids is null || ids.Count <= MaxListedEmployees)
            .WithMessage($"Danh sách tối đa {MaxListedEmployees} nhân viên — nhiều hơn thì chọn đơn vị hoặc cả pháp nhân.");
    }
}

/// <summary>Danh sách lần chạy: trạng thái / nguồn thuộc danh mục của schema; trang 1–100 dòng.</summary>
public class TaCalcRunQueryValidator : AbstractValidator<TaCalcRunQuery>
{
    public const int MaxPageSize = 100;

    private static readonly string[] Statuses =
    {
        TaCalcRunStatuses.Queued, TaCalcRunStatuses.Running, TaCalcRunStatuses.Succeeded, TaCalcRunStatuses.Failed, TaCalcRunStatuses.Skipped
    };

    public TaCalcRunQueryValidator()
    {
        RuleFor(x => x.PageNumber).GreaterThanOrEqualTo(1).WithMessage("Số trang phải từ 1.");
        RuleFor(x => x.PageSize).InclusiveBetween(1, MaxPageSize).WithMessage($"Mỗi trang từ 1 đến {MaxPageSize} lần chạy.");
        RuleFor(x => x.Status).Must(s => string.IsNullOrWhiteSpace(s) || Statuses.Contains(s.Trim()))
            .WithMessage("Trạng thái lần chạy không hợp lệ.");
        RuleFor(x => x.Trigger).Must(t => string.IsNullOrWhiteSpace(t) || TaCalcTriggers.All.Contains(t.Trim()))
            .WithMessage("Nguồn kích hoạt không hợp lệ.");
    }
}
