using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.HrmSetup.DTOs;
using ShdOneErp.Domain.Entities.Organization;

namespace ShdOneErp.Application.Modules.HrmSetup.Interfaces;

/// <summary>Đọc chức vụ theo bộ phận, bộ mẫu, thang cấp bậc (S3) qua Stored Procedures.</summary>
public interface IHrmOrgStructureReadService
{
    Task<IReadOnlyList<OrgUnitPositionDto>> GetPositionsAsync(OrgUnitPositionListQuery query, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<PositionTemplateDto>> GetPositionTemplatesAsync(bool includeInactive, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<GradeScaleDto>> GetGradeScalesAsync(bool includeInactive, CancellationToken cancellationToken = default);
    /// <param name="canViewSalary">false = ẩn khung lương (DEC-ORG-06).</param>
    Task<IReadOnlyList<GradeDto>> GetGradesAsync(Guid gradeScaleId, bool includeInactive, bool canViewSalary, CancellationToken cancellationToken = default);
    /// <summary>Thang áp dụng cho đơn vị: đơn vị gần nhất trên cây → pháp nhân → tập đoàn (mục 5). Null nếu chưa có thang nào.</summary>
    Task<ResolvedGradeScaleDto?> ResolveGradeScaleAsync(Guid orgUnitId, bool canViewSalary, CancellationToken cancellationToken = default);
}

public interface IHrmOrgStructureWriteService
{
    Task<Result<Guid>> CreatePositionAsync(CreateOrgUnitPositionRequest request, CancellationToken cancellationToken = default);
    Task<Result> UpdatePositionAsync(Guid id, UpdateOrgUnitPositionRequest request, CancellationToken cancellationToken = default);
    Task<Result> ChangePositionStatusAsync(Guid id, bool activate, ChangeOrgStructureStatusRequest request, CancellationToken cancellationToken = default);
    /// <summary>Sinh các chức vụ còn thiếu của đơn vị theo bộ mẫu của loại đơn vị (DEC-ORG-03).</summary>
    Task<Result<GeneratePositionsResultDto>> GeneratePositionsFromTemplateAsync(Guid orgUnitId, CancellationToken cancellationToken = default);
    /// <summary>
    /// Thêm (chưa lưu) bộ chức vụ mẫu cho đơn vị vừa tạo — gọi từ màn sơ đồ tổ chức để lưu chung một transaction.
    /// Không kiểm tra quyền (người tạo đơn vị đã có org.unit.manage).
    /// </summary>
    Task<IReadOnlyList<string>> StageTemplatePositionsAsync(OrgUnit orgUnit, CancellationToken cancellationToken = default);

    Task<Result<Guid>> CreatePositionTemplateAsync(CreatePositionTemplateRequest request, CancellationToken cancellationToken = default);
    Task<Result> UpdatePositionTemplateAsync(Guid id, UpdatePositionTemplateRequest request, CancellationToken cancellationToken = default);
    Task<Result> ChangePositionTemplateStatusAsync(Guid id, bool activate, ChangeOrgStructureStatusRequest request, CancellationToken cancellationToken = default);

    Task<Result<Guid>> CreateGradeScaleAsync(CreateGradeScaleRequest request, CancellationToken cancellationToken = default);
    Task<Result> UpdateGradeScaleAsync(Guid id, UpdateGradeScaleRequest request, CancellationToken cancellationToken = default);
    Task<Result> ChangeGradeScaleStatusAsync(Guid id, bool activate, ChangeOrgStructureStatusRequest request, CancellationToken cancellationToken = default);

    Task<Result<Guid>> CreateGradeAsync(Guid gradeScaleId, CreateGradeRequest request, CancellationToken cancellationToken = default);
    Task<Result> UpdateGradeAsync(Guid id, UpdateGradeRequest request, CancellationToken cancellationToken = default);
    Task<Result> ChangeGradeStatusAsync(Guid id, bool activate, ChangeOrgStructureStatusRequest request, CancellationToken cancellationToken = default);
}

// ---------------------------------------------------------------- Kiểm tra phân công theo danh mục S3

/// <summary>Lựa chọn đơn vị / chức vụ / chức danh / bậc cho một phân công công tác (HRM-SETUP-001 mục 11).</summary>
public class AssignmentCatalogInput
{
    public Guid LegalEntityId { get; set; }
    public Guid OrgUnitId { get; set; }
    public Guid OrgUnitPositionId { get; set; }
    public Guid? JobId { get; set; }
    public Guid? GradeId { get; set; }
    public bool IsPrimary { get; set; } = true;
    public DateTime EffectiveDate { get; set; }
    /// <summary>Nhân sự đang được phân công — không tính họ vào định biên và không gợi ý họ làm quản lý của chính mình.</summary>
    public Guid? EmployeeId { get; set; }
    /// <summary>Lý do khi vượt định biên (DEC-ORG-04: chỉ cảnh báo nhưng phải ghi lý do).</summary>
    public string? OverQuotaReason { get; set; }
}

public class AssignmentCatalogSelection
{
    public Guid OrgUnitId { get; set; }
    public string OrgUnitName { get; set; } = string.Empty;
    public Guid? BusinessUnitId { get; set; }
    public Guid OrgUnitPositionId { get; set; }
    public string PositionName { get; set; } = string.Empty;
    public string PositionTypeCode { get; set; } = string.Empty;
    public bool IsManagerial { get; set; }
    public bool IsHead { get; set; }
    public Guid? JobId { get; set; }
    public string? JobName { get; set; }
    public string? JobRoleType { get; set; }
    public Guid? GradeId { get; set; }
    public string? GradeName { get; set; }
    public int? GradeRank { get; set; }
    public Guid? GradeScaleId { get; set; }
    public bool QuotaExceeded { get; set; }
    public int? HeadcountQuota { get; set; }
    public int CurrentHolders { get; set; }
    /// <summary>Người giữ chức vụ cấp trên tại ngày hiệu lực — gợi ý quản lý trực tiếp (mục 11).</summary>
    public Guid? SuggestedManagerEmployeeId { get; set; }
}

public class SuggestedManagerDto
{
    public Guid? ReportsToPositionId { get; set; }
    public string? ReportsToPositionName { get; set; }
    public Guid? EmployeeId { get; set; }
    public string? EmployeeCode { get; set; }
    public string? FullName { get; set; }
}

public interface IAssignmentCatalogResolver
{
    /// <summary>
    /// Kiểm tra và giải nghĩa lựa chọn: chức vụ thuộc đơn vị, đơn vị thuộc pháp nhân, chức danh đúng phạm vi,
    /// bậc thuộc thang áp dụng cho đơn vị và trong khoảng Min/Max của chức vụ, kiêm nhiệm được phép,
    /// vượt định biên phải có lý do. Trả về tên để ghi snapshot và quản lý gợi ý.
    /// </summary>
    Task<Result<AssignmentCatalogSelection>> ResolveAsync(AssignmentCatalogInput input, CancellationToken cancellationToken = default);

    /// <summary>Người giữ chức vụ cấp trên của <paramref name="orgUnitPositionId"/> tại ngày <paramref name="asOfDate"/>.</summary>
    Task<SuggestedManagerDto> SuggestManagerAsync(Guid orgUnitPositionId, DateTime asOfDate, Guid? excludeEmployeeId, CancellationToken cancellationToken = default);
}
