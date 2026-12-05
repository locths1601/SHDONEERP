using System.Text.Json.Serialization;
using ShdOneErp.Application.Common.Models;

namespace ShdOneErp.Application.Modules.Identity.AccessMatrix;

public static class PermissionCategories
{
    /// <summary>Quyền chức năng: xem / tạo / sửa / xóa / quản trị / gán / cấu hình màn hình.</summary>
    public const string Functional = "Functional";
    /// <summary>Quyền nghiệp vụ: duyệt, nhập, xuất, ký, chấm dứt…</summary>
    public const string Business = "Business";
}

public class AccessMatrixPermissionDto
{
    public Guid PermissionId { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string Module { get; set; } = string.Empty;
    public string ModuleName { get; set; } = string.Empty;
    public int ModuleOrder { get; set; }
    public Guid? FeatureId { get; set; }
    public string FeatureName { get; set; } = string.Empty;
    public string ActionCode { get; set; } = string.Empty;
    public string Category { get; set; } = PermissionCategories.Functional;
    public bool IsIdentity { get; set; }
}

public class AccessMatrixGroupDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string ScopeType { get; set; } = "Global";
    public bool IsSystem { get; set; }
    public bool IsActive { get; set; }
    public int MemberCount { get; set; }
    [JsonIgnore] public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion is { Length: > 0 } ? Convert.ToBase64String(RowVersion) : null;
}

public class AccessMatrixGrantDto
{
    public Guid UserGroupId { get; set; }
    public Guid PermissionId { get; set; }
}

public class AccessMatrixDto
{
    public IReadOnlyList<AccessMatrixPermissionDto> Permissions { get; set; } = Array.Empty<AccessMatrixPermissionDto>();
    public IReadOnlyList<AccessMatrixGroupDto> Groups { get; set; } = Array.Empty<AccessMatrixGroupDto>();
    public IReadOnlyList<AccessMatrixGrantDto> Grants { get; set; } = Array.Empty<AccessMatrixGrantDto>();
}

public class MembershipMatrixQuery
{
    public string? SearchTerm { get; set; }
    public Guid? UserGroupId { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 50;
}

public class MatrixMembershipDto
{
    public Guid MembershipId { get; set; }
    public Guid UserGroupId { get; set; }
    public string ScopeType { get; set; } = "Global";
    public Guid? ScopeLegalEntityId { get; set; }
    public string? ScopeLegalEntityName { get; set; }
    public Guid? ScopeBusinessUnitId { get; set; }
    public string? ScopeBusinessUnitName { get; set; }
    public Guid? ScopeBranchId { get; set; }
    public string? ScopeBranchName { get; set; }
}

public class MembershipMatrixRowDto
{
    public Guid UserId { get; set; }
    public string Username { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public bool IsActive { get; set; }
    public string? EmployeeCode { get; set; }
    [JsonIgnore] public string? MembershipsJson { get; set; }
    public IReadOnlyList<MatrixMembershipDto> Memberships { get; set; } = Array.Empty<MatrixMembershipDto>();
}

public class PermissionHolderDto
{
    public Guid UserId { get; set; }
    public string Username { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public bool IsActive { get; set; }
    public string? GroupName { get; set; }
    public string? ScopeType { get; set; }
    public string? ScopeName { get; set; }
}

public class AccessMatrixChange
{
    public Guid UserGroupId { get; set; }
    public Guid PermissionId { get; set; }
    public bool Granted { get; set; }
}

public class AccessMatrixGroupVersion
{
    public Guid UserGroupId { get; set; }
    public string RowVersionBase64 { get; set; } = string.Empty;
}

public class SaveAccessMatrixRequest
{
    public List<AccessMatrixChange> Changes { get; set; } = new();
    /// <summary>Phiên bản (RowVersion) của MỌI nhóm có thay đổi — lệch thì 409, không lưu gì.</summary>
    public List<AccessMatrixGroupVersion> GroupVersions { get; set; } = new();
}

public class SaveAccessMatrixResult
{
    public int Added { get; set; }
    public int Removed { get; set; }
}

public interface IAccessMatrixReadService
{
    Task<AccessMatrixDto> GetAsync(CancellationToken ct = default);
    Task<PagedResult<MembershipMatrixRowDto>> GetMembershipsAsync(MembershipMatrixQuery query, CancellationToken ct = default);
    Task<IReadOnlyList<PermissionHolderDto>> GetHoldersAsync(Guid permissionId, CancellationToken ct = default);
}

public interface IAccessMatrixWriteService
{
    Task<Result<SaveAccessMatrixResult>> SaveAsync(SaveAccessMatrixRequest request, CancellationToken ct = default);
}
