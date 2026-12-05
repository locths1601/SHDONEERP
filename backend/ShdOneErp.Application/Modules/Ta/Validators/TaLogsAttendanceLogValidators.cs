using FluentValidation;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Validators;

public class AddTaManualLogValidator : AbstractValidator<AddTaManualLogRequest>
{
    public AddTaManualLogValidator()
    {
        RuleFor(x => x.EmployeeId).NotEmpty().WithMessage("Phải chọn nhân viên.");
        RuleFor(x => x.LogTime)
            .Must(t => t.Year >= 2000).WithMessage("Phải nhập ngày và giờ chấm công.")
            // Giờ kèm múi giờ bị máy chủ đổi sang giờ của máy chủ khi đọc JSON → không còn là giờ địa phương người dùng nhập.
            .Must(t => t.Kind == DateTimeKind.Unspecified)
            .WithMessage("Giờ chấm công phải là giờ địa phương, không kèm múi giờ (ví dụ 2026-12-01T08:03:00).");
    }
}

public class VoidTaAttendanceLogValidator : AbstractValidator<VoidTaAttendanceLogRequest>
{
    public VoidTaAttendanceLogValidator()
    {
        // Độ dài tính sau khi bỏ khoảng trắng hai đầu — đúng với giá trị sẽ được lưu.
        RuleFor(x => x.Reason)
            .Must(reason => TaAttendanceLog.NormalizeVoidReason(reason) != null).WithMessage("Phải nhập lý do hủy log.")
            .Must(reason => (TaAttendanceLog.NormalizeVoidReason(reason)?.Length ?? 0) <= TaAttendanceLog.VoidReasonMaxLength)
            .WithMessage($"Lý do hủy tối đa {TaAttendanceLog.VoidReasonMaxLength} ký tự.");
    }
}

public class TaAttendanceLogQueryValidator : AbstractValidator<TaAttendanceLogQuery>
{
    public TaAttendanceLogQueryValidator()
    {
        RuleFor(x => x.Source)
            .Must(source => string.IsNullOrWhiteSpace(source) || TaLogSources.All.Contains(source.Trim()))
            .WithMessage($"Nguồn log không hợp lệ. Giá trị nhận: {string.Join(", ", TaLogSources.All)}.");
        RuleFor(x => x.Status)
            .Must(status => string.IsNullOrWhiteSpace(status) || TaLogStatuses.All.Contains(status.Trim()))
            .WithMessage($"Trạng thái log không hợp lệ. Giá trị nhận: {string.Join(", ", TaLogStatuses.All)}.");
        RuleFor(x => x)
            .Must(q => !q.FromDate.HasValue || !q.ToDate.HasValue || q.FromDate.Value <= q.ToDate.Value)
            .WithName(nameof(TaAttendanceLogQuery.ToDate))
            .WithMessage("Đến ngày không được trước từ ngày.");
    }
}
