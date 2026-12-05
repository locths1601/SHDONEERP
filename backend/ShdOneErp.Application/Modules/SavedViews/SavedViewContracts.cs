using ShdOneErp.Application.Common.Models;

namespace ShdOneErp.Application.Modules.SavedViews;

/// <summary>
/// Đăng ký workspace được phép dùng System_SavedViews và quyền tương ứng.
/// Thêm workspace mới = thêm một dòng ở đây (có review), không mở tự do theo chuỗi client gửi lên.
/// </summary>
public static class SavedViewWorkspaces
{
    public sealed record Workspace(string Key, string ViewPermission, string SharePermission, string ShareGlobalPermission);

    public const string CrmLeads = "CRM_LEADS";
    public const string CrmOpportunities = "CRM_OPPORTUNITIES";

    private static readonly Dictionary<string, Workspace> Registry = new(StringComparer.OrdinalIgnoreCase)
    {
        [CrmLeads] = new(CrmLeads, "crm.lead.view", "crm.view.share", "crm.view.share.global"),
        [CrmOpportunities] = new(CrmOpportunities, "crm.opportunity.view", "crm.view.share", "crm.view.share.global"),
    };

    public static Workspace? Find(string? key) =>
        key is not null && Registry.TryGetValue(key.Trim(), out var ws) ? ws : null;

    public static IReadOnlyCollection<string> Keys => Registry.Keys;
}

public class SavedViewDto
{
    public Guid Id { get; set; }
    public string WorkspaceKey { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string ViewType { get; set; } = string.Empty;
    public Guid OwnerUserId { get; set; }
    public string Visibility { get; set; } = string.Empty;
    public Guid? VisibilityLegalEntityId { get; set; }
    public Guid? VisibilityBusinessUnitId { get; set; }
    public Guid? VisibilityBranchId { get; set; }
    public Guid? ContextId { get; set; }
    public string ConfigJson { get; set; } = "{}";
    public bool IsDefault { get; set; }
    public bool IsPinned { get; set; }
    public int DisplayOrder { get; set; }
    public bool IsSystem { get; set; }
    public bool IsOwner { get; set; }
    public bool CanEdit { get; set; }
    public string? RowVersion { get; set; }
}

public class SaveSavedViewRequest
{
    public string WorkspaceKey { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string ViewType { get; set; } = "List";
    public string ConfigJson { get; set; } = "{}";
    public Guid? ContextId { get; set; }

    /// <summary>Private | Branch | BusinessUnit | Global.</summary>
    public string Visibility { get; set; } = "Private";

    /// <summary>Bắt buộc khi Visibility = BusinessUnit.</summary>
    public Guid? VisibilityBusinessUnitId { get; set; }

    /// <summary>Bắt buộc khi Visibility = Branch.</summary>
    public Guid? VisibilityBranchId { get; set; }

    public bool IsDefault { get; set; }
    public bool IsPinned { get; set; } = true;
    public int DisplayOrder { get; set; }

    /// <summary>Base64, bắt buộc khi cập nhật.</summary>
    public string? RowVersion { get; set; }
}

public interface ISavedViewService
{
    Task<Result<IReadOnlyList<SavedViewDto>>> ListAsync(string workspaceKey, Guid? contextId, CancellationToken cancellationToken = default);
    Task<Result<SavedViewDto>> CreateAsync(SaveSavedViewRequest request, CancellationToken cancellationToken = default);
    Task<Result<SavedViewDto>> UpdateAsync(Guid id, SaveSavedViewRequest request, CancellationToken cancellationToken = default);
    Task<Result> DeleteAsync(Guid id, CancellationToken cancellationToken = default);
}
