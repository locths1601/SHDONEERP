using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Hrm.Setup;

namespace ShdOneErp.Application.Modules.Hrm.Services;

/// <summary>
/// Áp dụng các thay đổi trạng thái đã được ghi nhận trước nhưng có hiệu lực từ một ngày sau:
/// <list type="bullet">
/// <item>Quyết định "Công nhận hết thử việc" đã áp dụng, đến ngày hiệu lực → quan hệ lao động và hồ sơ chuyển "Đang làm việc".</item>
/// <item>Nghỉ việc đã ghi nhận, qua ngày làm việc cuối → quan hệ lao động "Terminated"; hết quan hệ lao động → hồ sơ "Đã nghỉ việc".</item>
/// </list>
/// Idempotent — chạy lại nhiều lần không đổi kết quả (job nền gọi khi khởi động và theo chu kỳ).
/// </summary>
public interface IHrmScheduledStatusService
{
    Task<int> ApplyDueAsync(DateTime today, CancellationToken ct = default);
}

public class HrmScheduledStatusService : IHrmScheduledStatusService
{
    public const string AllStaffGroupCode = "ALL_STAFF";

    private readonly IShdOneErpDbContext _context;

    private readonly ShdOneErp.Application.Modules.Identity.Accounts.IUserAccountLockService _accountLocks;

    public HrmScheduledStatusService(IShdOneErpDbContext context,
        ShdOneErp.Application.Modules.Identity.Accounts.IUserAccountLockService? accountLocks = null)
    {
        _context = context;
        _accountLocks = accountLocks ?? ShdOneErp.Application.Modules.Identity.Accounts.UserAccountLockService.WithoutCache(context);
    }

    public async Task<int> ApplyDueAsync(DateTime today, CancellationToken ct = default)
    {
        var day = today.Date;
        var changed = 0;

        // 1. Chuyển chính thức đã đến ngày
        var dueConfirms = await _context.HrActions.AsNoTracking()
            .Where(a => a.Status == HrActionStatuses.Applied && a.SystemAction == HrSystemActions.ConfirmProbation && a.EffectiveDate <= day)
            .Select(a => a.EmploymentId)
            .Distinct()
            .ToListAsync(ct);
        if (dueConfirms.Count > 0)
        {
            var employments = await _context.Employments
                .Where(m => dueConfirms.Contains(m.Id) && m.Status == EmploymentStatuses.Probation)
                .ToListAsync(ct);
            foreach (var employment in employments)
            {
                employment.UpdateStatus(EmploymentStatuses.Active);
                var employee = await _context.Employees.FirstOrDefaultAsync(e => e.Id == employment.EmployeeId, ct);
                if (employee != null && employee.Status == EmploymentStatuses.Probation)
                    employee.SetStatus(EmploymentStatuses.Active);
                changed++;
            }
        }

        // 2. Nghỉ việc đã qua ngày làm việc cuối
        var ending = await _context.Employments
            .Where(m => m.EndDate != null && m.EndDate < day && m.TerminationReason != null
                && EmploymentStatuses.Effective.Contains(m.Status))
            .ToListAsync(ct);
        foreach (var employment in ending)
        {
            employment.CompleteTermination();
            changed++;
        }
        var endingIds = ending.Select(m => m.Id).ToList();
        foreach (var employeeId in ending.Select(m => m.EmployeeId).Distinct())
        {
            var stillEmployed = await _context.Employments.AnyAsync(m => m.EmployeeId == employeeId
                && EmploymentStatuses.Effective.Contains(m.Status) && !endingIds.Contains(m.Id), ct);
            if (stillEmployed) continue;
            var employee = await _context.Employees.FirstOrDefaultAsync(e => e.Id == employeeId, ct);
            if (employee != null && employee.Status != "Resigned") EmployeeWriteService.MarkEmployeeResigned(employee);
        }

        // 3. Hồ sơ nghỉ việc (E5): qua ngày làm việc cuối → "Đã nghỉ"; khóa tài khoản nếu HR chọn "cuối ngày làm việc cuối"
        var dueCases = await _context.OffboardingCases
            .Where(c => (c.Status == OffboardingStatuses.Recorded
                         || (c.AccountLockMode == AccountLockModes.AtLastDay && c.AccountLockedAtUtc == null
                             && (c.Status == OffboardingStatuses.Left || c.Status == OffboardingStatuses.Closed)))
                && (c.ApprovedLastDay ?? c.RequestedLastDay) < day)
            .ToListAsync(ct);
        foreach (var c in dueCases)
        {
            if (c.Status == OffboardingStatuses.Recorded)
            {
                c.MarkLeft();
                if (!c.ExitInterviewRequired || await InterviewDoneAsync(c.Id, ct)) c.Close();
                changed++;
            }
            if (c.AccountLockMode == AccountLockModes.AtLastDay && c.AccountLockedAtUtc == null)
            {
                var userId = await _context.Employees.Where(e => e.Id == c.EmployeeId).Select(e => e.UserId).FirstOrDefaultAsync(ct);
                // Còn quan hệ lao động khác đang hiệu lực thì không khóa
                var stillEmployed = await _context.Employments.AnyAsync(m => m.EmployeeId == c.EmployeeId && m.Id != c.EmploymentId
                    && EmploymentStatuses.Effective.Contains(m.Status), ct);
                if (userId.HasValue && !stillEmployed)
                    await _accountLocks.LockForHrmAsync(userId.Value, c.EmployeeId, "Nghỉ việc — khóa cuối ngày làm việc cuối", ct);
                c.MarkAccountLocked();
                changed++;
            }
        }

        // 3b. E5.3: hồ sơ "Đã nghỉ" có phiếu phỏng vấn đã xong (hoàn tất / từ chối / miễn / hủy) → đóng hồ sơ
        var leftWaiting = await (from c in _context.OffboardingCases
                                 join ei in _context.ExitInterviews on c.Id equals ei.OffboardingCaseId
                                 where c.Status == OffboardingStatuses.Left && ExitInterviewStatuses.Final.Contains(ei.Status)
                                 select c).ToListAsync(ct);
        foreach (var c in leftWaiting)
        {
            c.Close();
            changed++;
        }

        // 4. Nhóm "Toàn bộ nhân viên" (E5, PO 26/11/2026): mọi tài khoản đã gắn hồ sơ nhân sự đều là thành viên
        var allStaffId = await _context.UserGroups.Where(g => g.Code == AllStaffGroupCode).Select(g => (Guid?)g.Id).FirstOrDefaultAsync(ct);
        if (allStaffId.HasValue)
        {
            var missing = await _context.Employees.Where(e => e.UserId != null && !e.IsDeleted
                    && !_context.UserGroupMembers.Any(m => m.UserGroupId == allStaffId && m.UserId == e.UserId))
                .Select(e => e.UserId!.Value).Distinct().ToListAsync(ct);
            foreach (var userId in missing)
            {
                _context.UserGroupMembers.Add(new Domain.Entities.Identity.UserGroupMember(userId, allStaffId.Value));
                changed++;
            }
        }

        if (changed > 0) await _context.SaveChangesAsync(ct);
        return changed;
    }

    /// <summary>Phiếu phỏng vấn đã xong — hoặc không có phiếu (hồ sơ ghi nhận trước E5.3: không còn gì để chờ).</summary>
    private async Task<bool> InterviewDoneAsync(Guid caseId, CancellationToken ct)
    {
        var status = await _context.ExitInterviews.Where(x => x.OffboardingCaseId == caseId).Select(x => x.Status).FirstOrDefaultAsync(ct);
        return status == null || ExitInterviewStatuses.IsFinal(status);
    }
}
