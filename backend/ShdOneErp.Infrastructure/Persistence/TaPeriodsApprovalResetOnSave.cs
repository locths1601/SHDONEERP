using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using ShdOneErp.Application.Common.Scheduling;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Infrastructure.Persistence;

/// <summary>
/// T35 / spec §5.1: "phòng ban nào đã duyệt thì bị reset về chờ duyệt khi dữ liệu thay đổi". Chạy trong MỌI lần lưu của
/// <see cref="ShdOneErpDbContext"/> (sự kiện <c>SavingChanges</c>, đăng ký ở <c>ShdOneErpDbContext.TaPeriods.cs</c>), TRƯỚC các
/// interceptor — nên thay đổi của đối tượng duyệt / quy trình vào cùng giao dịch, cùng nhật ký và outbox với ngày công.
/// Nhờ vậy mọi đường ghi ngày công (tính lại tức thì T11, tính lại nền T17, dữ liệu sửa tay T32, …) đều kích hoạt mà không phải
/// sửa file của khu vực khác.
///
/// Một "thay đổi dữ liệu" là: dòng <see cref="TaTimecardDay"/> được thêm / xoá / sửa một cột không phải dấu vết của lần tính
/// (<see cref="TraceColumns"/>), hoặc một entity <see cref="ITaTimecardDayDependent"/> (vd. dữ liệu sửa tay) được thêm / sửa / xoá.
/// Đối tượng duyệt của (kỳ, nhân viên) — theo <c>Ta_TimecardApprovalEmployees</c> — mà đã có quyết định (hoặc đang qua cấp sau)
/// thì về chờ duyệt ở bước đầu, <c>ResetCount + 1</c>, kèm một dòng lịch sử "Reset" do tài khoản hệ thống thực hiện.
/// Không bắt được: cập nhật hàng loạt bằng <c>ExecuteUpdate</c> / SQL thô (không đi qua change tracker).
/// </summary>
internal static class TaPeriodsApprovalResetOnSave
{
    /// <summary>Cột chỉ ghi dấu vết lần tính / liên kết kỳ, không phải dữ liệu công.</summary>
    private static readonly HashSet<string> TraceColumns = new(StringComparer.Ordinal)
    {
        nameof(TaTimecardDay.CalcRunId), nameof(TaTimecardDay.CalculatedAtUtc), nameof(TaTimecardDay.UpdatedAtUtc), nameof(TaTimecardDay.RowVersion)
    };

    public static void Apply(ShdOneErpDbContext context)
    {
        if (!context.ChangeTracker.HasChanges()) return;

        var changed = new HashSet<(Guid PeriodId, Guid EmployeeId)>();
        var dependentDayIds = new HashSet<Guid>();
        foreach (var entry in context.ChangeTracker.Entries())
        {
            if (entry.Entity is TaTimecardDay day)
            {
                if (IsDataChange(entry))
                {
                    if (day.PeriodId is { } periodId) changed.Add((periodId, day.EmployeeId));
                    if (entry.Property(nameof(TaTimecardDay.PeriodId)).OriginalValue is Guid originalPeriod && originalPeriod != day.PeriodId)
                        changed.Add((originalPeriod, day.EmployeeId));
                }
            }
            else if (entry.Entity is ITaTimecardDayDependent dependent && entry.State is EntityState.Added or EntityState.Modified or EntityState.Deleted)
            {
                dependentDayIds.Add(dependent.TimecardDayId);
            }
        }

        if (dependentDayIds.Count > 0)
        {
            var ids = dependentDayIds.ToList();
            foreach (var day in context.TaTimecardDays.AsNoTracking().Where(d => ids.Contains(d.Id) && d.PeriodId != null)
                         .Select(d => new { PeriodId = d.PeriodId!.Value, d.EmployeeId }).ToList())
                changed.Add((day.PeriodId, day.EmployeeId));
        }
        if (changed.Count == 0) return;

        var periodIds = changed.Select(c => c.PeriodId).Distinct().ToList();
        var employeeIds = changed.Select(c => c.EmployeeId).Distinct().ToList();
        var approvalIds = context.TaTimecardApprovalEmployees.AsNoTracking()
            .Where(m => periodIds.Contains(m.PeriodId) && employeeIds.Contains(m.EmployeeId))
            .Select(m => new { m.PeriodId, m.EmployeeId, m.ApprovalId })
            .ToList()
            .Where(m => changed.Contains((m.PeriodId, m.EmployeeId)))
            .Select(m => m.ApprovalId)
            .Distinct()
            .ToList();
        if (approvalIds.Count == 0) return;

        var approvals = context.TaTimecardApprovals
            .Where(a => approvalIds.Contains(a.Id) && a.Status != TaTimecardApprovalStatuses.Pending)
            .ToList();
        if (approvals.Count == 0) return;

        // Hệ quả của thay đổi dữ liệu, không phải quyết định của người dùng: ghi cho tài khoản hệ thống.
        var actor = SystemActor.UserId ?? SystemActor.ConfiguredUserId;
        foreach (var approval in approvals)
            TaPeriodApprovalWorkflow.ResetDuringSave(context, approval, actor, TaPeriodApprovalWorkflow.DataChangedComment);
    }

    private static bool IsDataChange(EntityEntry entry) => entry.State switch
    {
        EntityState.Added or EntityState.Deleted => true,
        EntityState.Modified => entry.Properties.Any(p => p.IsModified && !TraceColumns.Contains(p.Metadata.Name)),
        _ => false,
    };
}
