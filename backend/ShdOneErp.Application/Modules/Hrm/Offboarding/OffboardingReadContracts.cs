using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;

namespace ShdOneErp.Application.Modules.Hrm.Offboarding;

/// <summary>
/// Phạm vi pháp nhân người dùng được thao tác với một quyền (Rule 15: SP đọc nhận @CurrentUserId + phạm vi, fail-closed).
/// Quyền cấp toàn cục (hoặc nhóm ADMINISTRATORS) → mọi pháp nhân.
/// </summary>
public sealed record LegalEntityScope(bool All, IReadOnlyList<Guid> LegalEntityIds)
{
    public static readonly LegalEntityScope None = new(false, Array.Empty<Guid>());

    public bool IsEmpty => !All && LegalEntityIds.Count == 0;
    public bool Allows(Guid legalEntityId) => All || LegalEntityIds.Contains(legalEntityId);
    /// <summary>Danh sách id cách nhau dấu phẩy cho tham số SP (null khi toàn cục).</summary>
    public string? IdsCsv => All ? null : string.Join(',', LegalEntityIds);

    public static async Task<LegalEntityScope> ForAsync(IPermissionResolver resolver, Guid? userId, string permission, CancellationToken ct)
    {
        if (!userId.HasValue) return None;
        var grants = (await resolver.GetUserPermissionsAsync(userId.Value, ct)).Where(g => g.PermissionCode == permission).ToList();
        if (grants.Any(g => g.ScopeType == "Global")) return new LegalEntityScope(true, Array.Empty<Guid>());
        var ids = grants.Where(g => g.ScopeType == "LegalEntity" && g.ScopeLegalEntityId.HasValue)
            .Select(g => g.ScopeLegalEntityId!.Value).Distinct().ToList();
        return new LegalEntityScope(false, ids);
    }
}

/// <summary>Thông tin nhân sự tại một quan hệ lao động (fn_Hrm_EmploymentSnapshot).</summary>
public class EmploymentSnapshotDto
{
    public Guid EmploymentId { get; set; }
    public Guid EmployeeId { get; set; }
    public Guid LegalEntityId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string EmployeeName { get; set; } = string.Empty;
    public Guid? EmployeeUserId { get; set; }
    public string? PositionName { get; set; }
    public string? Department { get; set; }
    public string LegalEntityName { get; set; } = string.Empty;
    public string? ManagerName { get; set; }
    /// <summary>Hồ sơ nhân sự của quản lý trực tiếp — nút liên hệ nhanh (migration 0073).</summary>
    public Guid? ManagerEmployeeId { get; set; }
    public string? ManagerEmployeeCode { get; set; }
    public DateTime? JoinedDate { get; set; }
    public string? CurrentContractTypeName { get; set; }
    public DateTime? CurrentContractTo { get; set; }
}

public class MyOffboardingContextRow
{
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string EmployeeName { get; set; } = string.Empty;
    public EmploymentSnapshotDto? Employment { get; set; }
    public List<OffboardingListItemDto> Cases { get; set; } = new();
}

/// <summary>Bước duyệt đọc từ SP (kèm người / quyền được giao để tính "tôi duyệt được không").</summary>
public class ApprovalTaskRow : ApprovalTaskDto
{
    public string? ApproverPermission { get; set; }
}

/// <summary>Hồ sơ nghỉ việc đọc từ sp_Hrm_Offboarding_GetById (chưa gắn quyền của người xem).</summary>
public class OffboardingCaseRow : OffboardingCaseDto
{
    public Guid EmploymentId { get; set; }
    public Guid? EmployeeUserId { get; set; }
    public string? UndoJson { get; set; }
    public byte[]? RowVersion { get; set; }
    public new List<ApprovalTaskRow> Steps { get; set; } = new();
}

/// <summary>Read-side hồ sơ nghỉ việc / chuỗi duyệt qua Stored Procedures (migration 20261127_0066).</summary>
public interface IOffboardingReadService
{
    Task<PagedResult<OffboardingListItemDto>> GetPagedAsync(OffboardingListQuery query, Guid currentUserId, LegalEntityScope scope, CancellationToken ct = default);
    Task<OffboardingCaseRow?> GetByIdAsync(Guid caseId, CancellationToken ct = default);
    Task<IReadOnlyList<OffboardingListItemDto>> GetInboxAsync(Guid currentUserId, string approvePermission, LegalEntityScope scope, CancellationToken ct = default);
    /// <summary>Màn "Đơn nghỉ việc của tôi": hồ sơ nhân sự gắn tài khoản, quan hệ lao động đang hiệu lực, các hồ sơ nghỉ việc.</summary>
    Task<MyOffboardingContextRow?> GetMyContextAsync(Guid userId, CancellationToken ct = default);
    Task<IReadOnlyList<OffboardingReasonOptionDto>> GetReasonOptionsAsync(Guid legalEntityId, bool voluntaryOnly, CancellationToken ct = default);
    /// <summary>Chuỗi riêng của pháp nhân, không có thì chuỗi chung tập đoàn (null = chưa thiết lập).</summary>
    Task<ApprovalChainDto?> GetChainAsync(string processCode, Guid? legalEntityId, CancellationToken ct = default);
}

/// <summary>Read-side phỏng vấn nghỉ việc qua Stored Procedures (migration 20261127_0066).</summary>
public interface IExitInterviewReadService
{
    Task<PagedResult<ExitInterviewListItemDto>> GetPagedAsync(ExitInterviewListQuery query, Guid currentUserId, LegalEntityScope scope, CancellationToken ct = default);
    Task<ExitInterviewRow?> GetByIdAsync(Guid id, CancellationToken ct = default);
    Task<IReadOnlyList<ExitInterviewRow>> GetByEmployeeUserAsync(Guid userId, CancellationToken ct = default);
    Task<ExitInterviewReportDto> GetReportAsync(DateTime from, DateTime to, Guid? legalEntityId, Guid? reasonGroupId, Guid currentUserId,
        LegalEntityScope scope, CancellationToken ct = default);
    Task<IReadOnlyList<ExitInterviewTemplateDto>> GetTemplatesAsync(CancellationToken ct = default);
    Task<IReadOnlyList<ExitInterviewMetricDto>> GetMetricsAsync(CancellationToken ct = default);
    Task<IReadOnlyList<ExitInterviewChoiceCatalogDto>> GetChoiceCatalogsAsync(CancellationToken ct = default);
}
