using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.System;

/// <summary>
/// Góc nhìn đã lưu dùng chung cho mọi module (CR-SYS-01, CRM Phase A FEAT-26).
/// Chia sẻ chỉ chia sẻ CẤU HÌNH (filter, cột, sắp xếp, nhóm); dữ liệu luôn lọc theo scope GBAC của người xem.
/// ConfigJson cùng schema với Std_UserWorkspaceViews.ConfigJson.
/// </summary>
public class SavedView : BaseEntity
{
    public static class Visibilities
    {
        public const string Private = "Private";
        public const string Branch = "Branch";
        public const string BusinessUnit = "BusinessUnit";
        public const string Global = "Global";

        public static readonly IReadOnlyList<string> All = new[] { Private, Branch, BusinessUnit, Global };
    }

    public static class ViewTypes
    {
        public const string List = "List";
        public const string Kanban = "Kanban";

        public static readonly IReadOnlyList<string> All = new[] { List, Kanban };
    }

    public string WorkspaceKey { get; private set; } = string.Empty;
    public string Name { get; private set; } = string.Empty;
    public string? Description { get; private set; }
    public string ViewType { get; private set; } = ViewTypes.List;
    public Guid OwnerUserId { get; private set; }
    public string Visibility { get; private set; } = Visibilities.Private;

    /// <summary>Phạm vi chia sẻ. Branch: cả ba cột; BusinessUnit: LE + BU; Global/Private: null.</summary>
    public Guid? VisibilityLegalEntityId { get; private set; }
    public Guid? VisibilityBusinessUnitId { get; private set; }
    public Guid? VisibilityBranchId { get; private set; }

    /// <summary>Ngữ cảnh tùy workspace (ví dụ PipelineId cho CRM_OPPORTUNITIES kanban). Null = mọi ngữ cảnh.</summary>
    public Guid? ContextId { get; private set; }

    public string ConfigJson { get; private set; } = "{}";
    public bool IsDefault { get; private set; }
    public bool IsPinned { get; private set; } = true;
    public int DisplayOrder { get; private set; }

    /// <summary>View hệ thống do migration seed; không sửa/xóa qua API.</summary>
    public bool IsSystem { get; private set; }
    public bool IsDeleted { get; private set; }

    private SavedView() { }

    public SavedView(
        string workspaceKey,
        string name,
        string viewType,
        Guid ownerUserId,
        string configJson,
        string? description = null,
        Guid? contextId = null,
        bool isDefault = false,
        bool isPinned = true,
        int displayOrder = 0)
    {
        if (ownerUserId == Guid.Empty)
            throw new BusinessRuleViolationException("INVALID_USER_ID", "Người sở hữu góc nhìn không hợp lệ.");

        WorkspaceKey = workspaceKey.Trim().ToUpperInvariant();
        OwnerUserId = ownerUserId;
        ContextId = contextId;
        Update(name, viewType, configJson, description, isDefault, isPinned, displayOrder);
    }

    public void Update(string name, string viewType, string configJson, string? description, bool isDefault, bool isPinned, int displayOrder)
    {
        if (string.IsNullOrWhiteSpace(name))
            throw new BusinessRuleViolationException("INVALID_VIEW_NAME", "Tên góc nhìn không được để trống.");
        if (!ViewTypes.All.Contains(viewType))
            throw new BusinessRuleViolationException("INVALID_VIEW_TYPE", $"Kiểu góc nhìn không hợp lệ: {viewType}.");

        Name = name.Trim();
        ViewType = viewType;
        ConfigJson = string.IsNullOrWhiteSpace(configJson) ? "{}" : configJson.Trim();
        Description = string.IsNullOrWhiteSpace(description) ? null : description.Trim();
        IsDefault = isDefault;
        IsPinned = isPinned;
        DisplayOrder = displayOrder;
        MarkUpdated();
    }

    public void ShareWith(string visibility, Guid? legalEntityId, Guid? businessUnitId, Guid? branchId)
    {
        switch (visibility)
        {
            case Visibilities.Private:
            case Visibilities.Global:
                legalEntityId = businessUnitId = branchId = null;
                break;
            case Visibilities.BusinessUnit:
                if (legalEntityId is null || businessUnitId is null)
                    throw new BusinessRuleViolationException("INVALID_VISIBILITY_SCOPE", "Chia sẻ theo khối cần pháp nhân và khối.");
                branchId = null;
                break;
            case Visibilities.Branch:
                if (legalEntityId is null || branchId is null)
                    throw new BusinessRuleViolationException("INVALID_VISIBILITY_SCOPE", "Chia sẻ theo chi nhánh cần pháp nhân và chi nhánh.");
                break;
            default:
                throw new BusinessRuleViolationException("INVALID_VISIBILITY", $"Phạm vi chia sẻ không hợp lệ: {visibility}.");
        }

        Visibility = visibility;
        VisibilityLegalEntityId = legalEntityId;
        VisibilityBusinessUnitId = businessUnitId;
        VisibilityBranchId = branchId;
        MarkUpdated();
    }

    public void SetDefault(bool isDefault)
    {
        IsDefault = isDefault;
        MarkUpdated();
    }

    public void SoftDelete()
    {
        IsDeleted = true;
        IsDefault = false;
        MarkUpdated();
    }
}
