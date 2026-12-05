using ShdOneErp.Application.Common.Email;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Hrm.Actions;
using ShdOneErp.Application.Modules.Hrm.Offboarding;
using ShdOneErp.Domain.Entities.Hrm;

namespace ShdOneErp.Application.Modules.MyWork;

public static class TodayTaskCodes
{
    /// <summary>Đơn nghỉ việc đang chờ chính tôi duyệt.</summary>
    public const string OffboardingApproval = "OFFBOARDING_APPROVAL";
    /// <summary>Quyết định nhân sự tôi duyệt được.</summary>
    public const string HrActionApproval = "HR_ACTION_APPROVAL";
    /// <summary>Phiếu phỏng vấn nghỉ việc của tôi chưa điền.</summary>
    public const string MyExitInterview = "MY_EXIT_INTERVIEW";
    /// <summary>Người sắp nghỉ (đã ghi nhận, ngày làm việc cuối trong 7 ngày tới) trong pháp nhân tôi được xem.</summary>
    public const string LeavingSoon = "OFFBOARDING_LEAVING_SOON";
    /// <summary>Phiếu phỏng vấn quá hạn chưa điền trong pháp nhân tôi được xem.</summary>
    public const string ExitInterviewOverdue = "EXIT_INTERVIEW_OVERDUE";
    /// <summary>Email hệ thống gửi lỗi (quản trị).</summary>
    public const string EmailFailed = "EMAIL_FAILED";
}

public class TodayTaskDto
{
    public string Code { get; set; } = string.Empty;
    public int Count { get; set; }
    /// <summary>Phần gấp trong Count: quá hạn / đến hạn hôm nay (ý nghĩa theo từng loại).</summary>
    public int UrgentCount { get; set; }
}

public class TodayTasksDto
{
    public DateTime Today { get; set; }
    /// <summary>Chỉ các loại việc người dùng có quyền thấy (kể cả khi đang bằng 0).</summary>
    public List<TodayTaskDto> Items { get; set; } = new();
}

public interface ITodayTasksService
{
    Task<Result<TodayTasksDto>> GetAsync(CancellationToken ct = default);
}

/// <summary>
/// "Việc cần làm hôm nay" trên màn Tổng quan (docs/hrm/HRM_OFFBOARDING_E5_DESIGN.md mục 4.3): chỉ đếm, đọc lại qua các service
/// đã kiểm quyền / phạm vi pháp nhân (đọc qua SP) — không có truy vấn riêng nên số luôn khớp màn chi tiết.
/// </summary>
public class TodayTasksService : ITodayTasksService
{
    public const int LeavingSoonDays = 7;
    private const string OffboardingViewPermission = "hrm.offboarding.view";
    private const string ExitInterviewViewPermission = "hrm.exit_interview.view";

    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly IOffboardingService _offboarding;
    private readonly IExitInterviewService _exitInterviews;
    private readonly IHrActionService _hrActions;
    private readonly IEmailAdminService _email;

    public TodayTasksService(ICurrentUser currentUser, IPermissionResolver permissions, IOffboardingService offboarding,
        IExitInterviewService exitInterviews, IHrActionService hrActions, IEmailAdminService email)
    {
        _currentUser = currentUser;
        _permissions = permissions;
        _offboarding = offboarding;
        _exitInterviews = exitInterviews;
        _hrActions = hrActions;
        _email = email;
    }

    public async Task<Result<TodayTasksDto>> GetAsync(CancellationToken ct = default)
    {
        if (!_currentUser.UserId.HasValue) return Result<TodayTasksDto>.Fail("UNAUTHORIZED", "Không xác định được người dùng.");
        var userId = _currentUser.UserId.Value;
        var now = DateTime.UtcNow;
        var today = now.Date;
        var dto = new TodayTasksDto { Today = today };

        // Việc của chính tôi — ai cũng có (hộp "Chờ tôi duyệt", phiếu của tôi)
        var inbox = await _offboarding.GetInboxAsync(ct);
        if (inbox.Success && inbox.Data != null)
            dto.Items.Add(new TodayTaskDto
            {
                Code = TodayTaskCodes.OffboardingApproval,
                Count = inbox.Data.Count,
                UrgentCount = inbox.Data.Count(i => i.DueAtUtc.HasValue && i.DueAtUtc.Value < now),
            });

        var pending = (await _hrActions.GetPendingAsync(null, ct)).Where(p => p.CanApprove).ToList();
        dto.Items.Add(new TodayTaskDto
        {
            Code = TodayTaskCodes.HrActionApproval,
            Count = pending.Count,
            UrgentCount = pending.Count(p => p.EffectiveDate.Date <= today),
        });

        var mine = await _exitInterviews.GetMineAsync(ct);
        if (mine.Success && mine.Data != null)
        {
            var open = mine.Data.Where(m => m.Status == ExitInterviewStatuses.Pending && m.CanRespond).ToList();
            dto.Items.Add(new TodayTaskDto
            {
                Code = TodayTaskCodes.MyExitInterview,
                Count = open.Count,
                UrgentCount = open.Count(m => (m.DueDate.Date - today).TotalDays <= 2),
            });
        }

        // Việc theo vai trò — chỉ khi có quyền ở ít nhất một phạm vi
        if (await _permissions.HasAnyScopePermissionAsync(userId, OffboardingViewPermission, ct))
        {
            var soon = await CountAsync(_offboarding.ListAsync(Leaving(today, today.AddDays(LeavingSoonDays)), ct));
            var lastDayToday = soon == 0 ? 0 : await CountAsync(_offboarding.ListAsync(Leaving(today, today), ct));
            dto.Items.Add(new TodayTaskDto { Code = TodayTaskCodes.LeavingSoon, Count = soon, UrgentCount = lastDayToday });
        }

        if (await _permissions.HasAnyScopePermissionAsync(userId, ExitInterviewViewPermission, ct))
        {
            var overdue = await CountAsync(_exitInterviews.ListAsync(new ExitInterviewListQuery { OverdueOnly = true, PageNumber = 1, PageSize = 1 }, ct));
            dto.Items.Add(new TodayTaskDto { Code = TodayTaskCodes.ExitInterviewOverdue, Count = overdue, UrgentCount = overdue });
        }

        var failed = await _email.FailedCountAsync(ct);
        if (failed.HasValue)
            dto.Items.Add(new TodayTaskDto { Code = TodayTaskCodes.EmailFailed, Count = failed.Value, UrgentCount = failed.Value });

        return Result<TodayTasksDto>.Ok(dto);
    }

    private static OffboardingListQuery Leaving(DateTime from, DateTime to) => new()
    {
        Status = OffboardingStatuses.Recorded, LastDayFrom = from, LastDayTo = to, PageNumber = 1, PageSize = 1,
    };

    private static async Task<int> CountAsync<T>(Task<Result<PagedResult<T>>> call)
    {
        var r = await call;
        return r.Success && r.Data != null ? r.Data.TotalItems : 0;
    }
}
