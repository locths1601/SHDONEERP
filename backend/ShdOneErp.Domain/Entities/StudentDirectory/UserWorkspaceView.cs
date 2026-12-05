using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.StudentDirectory;

/// <summary>
/// Cấu hình góc nhìn cá nhân (Saved View & Personalized Workspace) cho từng người dùng.
/// Thuộc quyền sở hữu tuyệt đối của UserId — không chia sẻ chéo user khi chưa có cơ chế phân quyền.
/// </summary>
public class UserWorkspaceView : BaseEntity
{
    public const string DefaultWorkspaceKey = "STUDENT_DIRECTORY";

    public Guid UserId { get; private set; }
    public string WorkspaceKey { get; private set; } = DefaultWorkspaceKey;
    public string Name { get; private set; } = string.Empty;
    public string? Description { get; private set; }
    public string? Icon { get; private set; }
    public bool IsDefault { get; private set; }
    public bool IsPinned { get; private set; } = true;
    public string ConfigJson { get; private set; } = "{}";
    public int DisplayOrder { get; private set; }
    public bool IsDeleted { get; private set; }

    private UserWorkspaceView() { }

    public UserWorkspaceView(
        Guid userId,
        string name,
        string configJson,
        string workspaceKey = DefaultWorkspaceKey,
        string? description = null,
        string? icon = null,
        bool isDefault = false,
        bool isPinned = true,
        int displayOrder = 0)
    {
        if (userId == Guid.Empty)
            throw new BusinessRuleViolationException("INVALID_USER_ID", "Người dùng sở hữu cấu hình không hợp lệ.");
        if (string.IsNullOrWhiteSpace(name))
            throw new BusinessRuleViolationException("INVALID_VIEW_NAME", "Tên góc nhìn không được để trống.");

        UserId = userId;
        WorkspaceKey = string.IsNullOrWhiteSpace(workspaceKey) ? DefaultWorkspaceKey : workspaceKey.Trim().ToUpperInvariant();
        Name = name.Trim();
        Description = string.IsNullOrWhiteSpace(description) ? null : description.Trim();
        Icon = string.IsNullOrWhiteSpace(icon) ? null : icon.Trim();
        IsDefault = isDefault;
        IsPinned = isPinned;
        ConfigJson = string.IsNullOrWhiteSpace(configJson) ? "{}" : configJson.Trim();
        DisplayOrder = displayOrder;
        IsDeleted = false;
    }

    public void Update(
        string name,
        string configJson,
        string? description,
        string? icon,
        bool isDefault,
        bool isPinned,
        int displayOrder)
    {
        if (string.IsNullOrWhiteSpace(name))
            throw new BusinessRuleViolationException("INVALID_VIEW_NAME", "Tên góc nhìn không được để trống.");

        Name = name.Trim();
        Description = string.IsNullOrWhiteSpace(description) ? null : description.Trim();
        Icon = string.IsNullOrWhiteSpace(icon) ? null : icon.Trim();
        IsDefault = isDefault;
        IsPinned = isPinned;
        ConfigJson = string.IsNullOrWhiteSpace(configJson) ? "{}" : configJson.Trim();
        DisplayOrder = displayOrder;
        MarkUpdated();
    }

    public void SetDefault(bool isDefault)
    {
        if (IsDefault == isDefault)
            return;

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
