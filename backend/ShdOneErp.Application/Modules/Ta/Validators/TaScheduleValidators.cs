using FluentValidation;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Validators;

public class CreateTaScheduleAssignmentValidator : AbstractValidator<CreateTaScheduleAssignmentRequest>
{
    public CreateTaScheduleAssignmentValidator()
    {
        RuleFor(x => x.ScopeType).Must(s => TaScheduleScopeTypes.All.Contains(s)).WithMessage("Phạm vi gán lịch không hợp lệ.");
        RuleFor(x => x.ScopeId).NotEmpty().When(x => x.ScopeType != TaScheduleScopeTypes.Global).WithMessage("Phải chọn đối tượng được gán lịch.");
        RuleFor(x => x.WeeklyPatternId).NotEmpty().WithMessage("Phải chọn mẫu tuần.");
        RuleFor(x => x.EffectiveTo).GreaterThanOrEqualTo(x => x.EffectiveFrom).When(x => x.EffectiveTo.HasValue)
            .WithMessage("Ngày kết thúc hiệu lực phải sau hoặc bằng ngày bắt đầu.");
        RuleFor(x => x.Note).MaximumLength(500).WithMessage("Ghi chú tối đa 500 ký tự.");
    }
}

public class UpdateTaScheduleAssignmentValidator : AbstractValidator<UpdateTaScheduleAssignmentRequest>
{
    public UpdateTaScheduleAssignmentValidator()
    {
        RuleFor(x => x.WeeklyPatternId).NotEmpty().WithMessage("Phải chọn mẫu tuần.");
        RuleFor(x => x.EffectiveTo).GreaterThanOrEqualTo(x => x.EffectiveFrom).When(x => x.EffectiveTo.HasValue)
            .WithMessage("Ngày kết thúc hiệu lực phải sau hoặc bằng ngày bắt đầu.");
        RuleFor(x => x.Note).MaximumLength(500).WithMessage("Ghi chú tối đa 500 ký tự.");
        RuleFor(x => x.RowVersionBase64).NotEmpty().WithMessage("Thiếu phiên bản dữ liệu. Vui lòng tải lại trang.");
    }
}

public class BulkUpsertTaDailyOverridesValidator : AbstractValidator<BulkUpsertTaDailyOverridesRequest>
{
    public BulkUpsertTaDailyOverridesValidator()
    {
        RuleFor(x => x.EmployeeIds).NotEmpty().WithMessage("Phải chọn ít nhất một nhân viên.");
        RuleFor(x => x.DailyPatternId).NotEmpty().WithMessage("Phải chọn mẫu ngày.");
        RuleFor(x => x.ToDate).GreaterThanOrEqualTo(x => x.FromDate).WithMessage("Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.");
        RuleFor(x => x.Reason).MaximumLength(500).WithMessage("Lý do tối đa 500 ký tự.");
    }
}

public class UpdateTaDailyOverrideValidator : AbstractValidator<UpdateTaDailyOverrideRequest>
{
    public UpdateTaDailyOverrideValidator()
    {
        RuleFor(x => x.DailyPatternId).NotEmpty().WithMessage("Phải chọn mẫu ngày.");
        RuleFor(x => x.Reason).MaximumLength(500).WithMessage("Lý do tối đa 500 ký tự.");
        RuleFor(x => x.RowVersionBase64).NotEmpty().WithMessage("Thiếu phiên bản dữ liệu. Vui lòng tải lại trang.");
    }
}

/// <summary>Lịch đã resolve: bắt buộc nhân viên, khoảng ngày hợp lệ và tối đa 62 ngày (khớp giới hạn của SP).</summary>
public class TaResolvedScheduleQueryValidator : AbstractValidator<TaResolvedScheduleQuery>
{
    public const int MaxDays = 62;

    public TaResolvedScheduleQueryValidator()
    {
        RuleFor(x => x.EmployeeId).NotEmpty().WithMessage("Phải chọn nhân viên.");
        RuleFor(x => x.ToDate).GreaterThanOrEqualTo(x => x.FromDate).WithMessage("Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.");
        RuleFor(x => x).Must(x => (x.ToDate.Date - x.FromDate.Date).TotalDays < MaxDays)
            .WithName("ToDate").WithMessage($"Khoảng ngày tối đa {MaxDays} ngày.");
    }
}

public class TaScheduleAssignmentQueryValidator : AbstractValidator<TaScheduleAssignmentQuery>
{
    public TaScheduleAssignmentQueryValidator()
    {
        RuleFor(x => x.ScopeType).Must(s => string.IsNullOrWhiteSpace(s) || TaScheduleScopeTypes.All.Contains(s.Trim()))
            .WithMessage("Phạm vi gán lịch không hợp lệ.");
        RuleFor(x => x.SearchTerm).MaximumLength(100).WithMessage("Từ khóa tối đa 100 ký tự.");
    }
}

public class TaDailyOverrideQueryValidator : AbstractValidator<TaDailyOverrideQuery>
{
    public TaDailyOverrideQueryValidator()
    {
        RuleFor(x => x.ToDate).GreaterThanOrEqualTo(x => x.FromDate!.Value)
            .When(x => x.FromDate.HasValue && x.ToDate.HasValue).WithMessage("Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.");
        RuleFor(x => x.SearchTerm).MaximumLength(100).WithMessage("Từ khóa tối đa 100 ký tự.");
    }
}

/// <summary>Bảng phân ca: khoảng ngày hợp lệ, tối đa 31 ngày (khớp giới hạn của SP).</summary>
public class TaRosterQueryValidator : AbstractValidator<TaRosterQuery>
{
    public const int MaxDays = 31;

    public TaRosterQueryValidator()
    {
        RuleFor(x => x.FromDate).NotEmpty().WithMessage("Phải chọn ngày bắt đầu.");
        RuleFor(x => x.ToDate).NotEmpty().WithMessage("Phải chọn ngày kết thúc.")
            .GreaterThanOrEqualTo(x => x.FromDate).WithMessage("Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.");
        RuleFor(x => x).Must(x => (x.ToDate.Date - x.FromDate.Date).TotalDays < MaxDays)
            .WithName("ToDate").WithMessage($"Bảng phân ca xem tối đa {MaxDays} ngày một lần.");
        RuleFor(x => x.SearchTerm).MaximumLength(100).WithMessage("Từ khóa tối đa 100 ký tự.");
        RuleFor(x => x.EmployeeIds!.Count).LessThanOrEqualTo(MaxEmployeeIds).When(x => x.EmployeeIds != null)
            .WithName("EmployeeIds").WithMessage($"Mỗi lần đọc tối đa {MaxEmployeeIds} nhân viên theo danh sách.");
    }

    /// <summary>Bằng cỡ trang tối đa của SP: danh sách nhân viên luôn vừa một trang.</summary>
    public const int MaxEmployeeIds = 100;
}

/// <summary>Đơn trên trang roster: 1..100 nhân viên, tối đa 31 ngày (khớp SP 0182, fail closed ngoài khoảng này).</summary>
public class TaRosterRequestsQueryValidator : AbstractValidator<TaRosterRequestsQuery>
{
    public TaRosterRequestsQueryValidator()
    {
        RuleFor(x => x.FromDate).NotEmpty().WithMessage("Phải chọn ngày bắt đầu.");
        RuleFor(x => x.ToDate).NotEmpty().WithMessage("Phải chọn ngày kết thúc.")
            .GreaterThanOrEqualTo(x => x.FromDate).WithMessage("Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.");
        RuleFor(x => x).Must(x => (x.ToDate.Date - x.FromDate.Date).TotalDays < TaRosterQueryValidator.MaxDays)
            .WithName("ToDate").WithMessage($"Bảng phân ca xem tối đa {TaRosterQueryValidator.MaxDays} ngày một lần.");
        RuleFor(x => x.EmployeeIds).Must(ids => ids is { Count: >= 1 }).WithMessage("Phải có ít nhất một nhân viên.");
        RuleFor(x => x.EmployeeIds!.Count).LessThanOrEqualTo(TaRosterQueryValidator.MaxEmployeeIds).When(x => x.EmployeeIds != null)
            .WithName("EmployeeIds").WithMessage($"Mỗi lần đọc tối đa {TaRosterQueryValidator.MaxEmployeeIds} nhân viên.");
    }
}

/// <summary>Tổng hợp roster: cùng luật ngày / từ khóa / danh sách nhân viên với roster.</summary>
public class TaRosterSummaryQueryValidator : AbstractValidator<TaRosterSummaryQuery>
{
    public TaRosterSummaryQueryValidator()
    {
        RuleFor(x => x.FromDate).NotEmpty().WithMessage("Phải chọn ngày bắt đầu.");
        RuleFor(x => x.ToDate).NotEmpty().WithMessage("Phải chọn ngày kết thúc.")
            .GreaterThanOrEqualTo(x => x.FromDate).WithMessage("Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.");
        RuleFor(x => x).Must(x => (x.ToDate.Date - x.FromDate.Date).TotalDays < TaRosterQueryValidator.MaxDays)
            .WithName("ToDate").WithMessage($"Bảng phân ca xem tối đa {TaRosterQueryValidator.MaxDays} ngày một lần.");
        RuleFor(x => x.SearchTerm).MaximumLength(100).WithMessage("Từ khóa tối đa 100 ký tự.");
        RuleFor(x => x.EmployeeIds!.Count).LessThanOrEqualTo(TaRosterQueryValidator.MaxEmployeeIds).When(x => x.EmployeeIds != null)
            .WithName("EmployeeIds").WithMessage($"Mỗi lần đọc tối đa {TaRosterQueryValidator.MaxEmployeeIds} nhân viên theo danh sách.");
    }
}
