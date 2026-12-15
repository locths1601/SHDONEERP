using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Crm;

namespace ShdOneErp.Application.Modules.MyWork;

// ------------------------------------------------------------------ DTO

/// <summary>Nhân sự đang làm (khác Resigned) trong các pháp nhân người xem được (sp_Home_HrHeadcount_GetStats, result 1).</summary>
public class HrHeadcountSummaryDto
{
    public int Total { get; set; }
    public int MaleCount { get; set; }
    public int FemaleCount { get; set; }
    public int OtherGenderCount { get; set; }
    public int UnknownGenderCount { get; set; }
    public int ActiveCount { get; set; }
    public int ProbationCount { get; set; }
    public int OnLeaveCount { get; set; }
    public int JoinedThisMonthCount { get; set; }
    public decimal? AverageAge { get; set; }
}

public class HomeCountItemDto
{
    public string Label { get; set; } = string.Empty;
    public int Count { get; set; }
    public int SortOrder { get; set; }
}

public class HrMonthTrendDto
{
    public DateTime MonthStart { get; set; }
    public int HiredCount { get; set; }
    public int LeftCount { get; set; }
}

public class HrHeadcountOverviewDto
{
    public HrHeadcountSummaryDto Summary { get; set; } = new();
    public List<HomeCountItemDto> ByDepartment { get; set; } = new();
    public List<HomeCountItemDto> ByAgeBand { get; set; } = new();
    public List<HrMonthTrendDto> Trend { get; set; } = new();
}

public class CrmOverviewSummaryDto
{
    public int OpenLeadCount { get; set; }
    public int NewLeadsThisMonth { get; set; }
    public int NewLeadsPrevMonth { get; set; }
    public int MyOpenLeadCount { get; set; }
    public int OpenOpportunityCount { get; set; }
    public decimal OpenPipelineValue { get; set; }
    public int WonThisMonth { get; set; }
    public int LostThisMonth { get; set; }
    /// <summary>Tỉ lệ thắng (%) trên các cơ hội đã chốt trong 90 ngày; NULL khi chưa chốt cơ hội nào.</summary>
    public decimal? WinRate90Days { get; set; }
}

public class CrmLeadStatusCountDto
{
    public string Status { get; set; } = string.Empty;
    public int Count { get; set; }
    public int SortOrder { get; set; }
}

public class CrmMonthTrendDto
{
    public DateTime MonthStart { get; set; }
    public int NewLeadCount { get; set; }
    public int WonCount { get; set; }
}

public class CrmOverviewDto
{
    public CrmOverviewSummaryDto Summary { get; set; } = new();
    public List<CrmLeadStatusCountDto> LeadsByStatus { get; set; } = new();
    public List<CrmMonthTrendDto> Trend { get; set; } = new();
}

/// <summary>Số liệu tình hình hoạt động trên trang chủ. Khối nào người dùng không có quyền xem thì NULL (giao diện ẩn khối).</summary>
public class HomeOverviewDto
{
    public HrHeadcountOverviewDto? Hr { get; set; }
    public CrmOverviewDto? Crm { get; set; }
}

// ------------------------------------------------------------------ Contracts

/// <summary>Đọc số liệu trang chủ qua stored procedure (migration 0186). Phạm vi dữ liệu do SP áp theo @CurrentUserId.</summary>
public interface IHomeOverviewReadService
{
    Task<HrHeadcountOverviewDto> GetHrHeadcountAsync(Guid currentUserId, CancellationToken ct = default);
    Task<CrmOverviewDto> GetCrmOverviewAsync(Guid currentUserId, CancellationToken ct = default);
}

public interface IHomeOverviewService
{
    Task<Result<HomeOverviewDto>> GetAsync(CancellationToken ct = default);
}

// ------------------------------------------------------------------ Service

/// <summary>
/// Trang chủ — "Tình hình hoạt động": chỉ gọi khối số liệu khi người dùng có quyền xem phân hệ ở ít nhất một phạm vi;
/// SP lọc tiếp theo pháp nhân / khối / chi nhánh của từng membership (fail closed).
/// </summary>
public class HomeOverviewService : IHomeOverviewService
{
    public const string HrPermission = "hrm.employee.view";

    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly IHomeOverviewReadService _read;

    public HomeOverviewService(ICurrentUser currentUser, IPermissionResolver permissions, IHomeOverviewReadService read)
    {
        _currentUser = currentUser;
        _permissions = permissions;
        _read = read;
    }

    public async Task<Result<HomeOverviewDto>> GetAsync(CancellationToken ct = default)
    {
        if (!_currentUser.UserId.HasValue) return Result<HomeOverviewDto>.Fail("UNAUTHORIZED", "Không xác định được người dùng.");
        var userId = _currentUser.UserId.Value;
        var dto = new HomeOverviewDto();

        if (await CanAsync(userId, ct, HrPermission))
            dto.Hr = await _read.GetHrHeadcountAsync(userId, ct);

        if (await CanAsync(userId, ct, CrmPermissions.LeadView, CrmPermissions.LeadOwn, CrmOpportunityPermissions.View))
            dto.Crm = await _read.GetCrmOverviewAsync(userId, ct);

        return Result<HomeOverviewDto>.Ok(dto);
    }

    private async Task<bool> CanAsync(Guid userId, CancellationToken ct, params string[] codes)
    {
        if (_currentUser.IsAdmin) return true;
        foreach (var code in codes)
            if (await _permissions.HasAnyScopePermissionAsync(userId, code, ct)) return true;
        return false;
    }
}
