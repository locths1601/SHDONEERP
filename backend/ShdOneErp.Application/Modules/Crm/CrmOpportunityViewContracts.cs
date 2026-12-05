using ShdOneErp.Application.Common.Models;

namespace ShdOneErp.Application.Modules.Crm;

/// <summary>
/// Bộ lọc dùng chung cho board và list cơ hội (FEAT-26). Mọi điều kiện kết hợp AND (AS-A-28).
/// Giá trị tương đối ("của tôi", "chi nhánh của tôi", "N ngày qua", "kỳ sắp khai giảng") tính ở server theo người xem,
/// nên view chia sẻ không mở rộng quyền dữ liệu (BR-CRM-029): phạm vi luôn qua fn_Crm_VisibleOpportunities.
/// </summary>
public class CrmOpportunityFilter
{
    public Guid? PipelineId { get; set; }

    /// <summary>Open (gồm OnHold) | Won | Lost | All. Board bỏ qua (luôn trả mọi nhóm, cột Won/Lost thu gọn ở UI).</summary>
    public string? Status { get; set; }

    /// <summary>Danh sách mã stage, phân cách dấu phẩy.</summary>
    public string? StageCodes { get; set; }

    public bool Mine { get; set; }

    /// <summary>Cơ hội thuộc chi nhánh mà người xem là thành viên nhóm quyền ("nhóm của tôi").</summary>
    public bool MyBranches { get; set; }

    public Guid? AssignedToUserId { get; set; }
    public Guid? BusinessUnitId { get; set; }
    public Guid? BranchId { get; set; }
    public Guid? ProgramId { get; set; }
    public Guid? IntakeId { get; set; }

    /// <summary>Hot | Warm | Cold (theo lead gốc).</summary>
    public string? PriorityTier { get; set; }

    /// <summary>Chỉ cơ hội vào stage hiện tại bằng cách vượt điều kiện.</summary>
    public bool OverriddenOnly { get; set; }

    /// <summary>Số ngày tối thiểu ở stage hiện tại (thẻ "đứng lâu").</summary>
    public int? MinDaysInStage { get; set; }

    /// <summary>Tạo trong N ngày qua.</summary>
    public int? CreatedWithinDays { get; set; }

    /// <summary>Kỳ nhập học khai giảng trong N ngày tới (view "Sắp đến hạn kỳ nhập học").</summary>
    public int? IntakeStartWithinDays { get; set; }

    public string? SearchTerm { get; set; }
}

public class CrmOpportunityListQuery : CrmOpportunityFilter
{
    /// <summary>CreatedAt | StageEnteredAt | EstimatedValue | ExpectedClosingDate | StudentName | OpportunityCode | IntakeStart.</summary>
    public string? SortBy { get; set; }
    public string? SortOrder { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 50;

    /// <summary>Mã trường tùy biến (biểu mẫu pipeline) cần trả về giá trị — chỉ khi có PipelineId. Phân cách dấu phẩy.</summary>
    public string? CustomFieldCodes { get; set; }
}

public class CrmOpportunityBoardQuery : CrmOpportunityFilter
{
    /// <summary>Số thẻ tối đa mỗi cột (mặc định 50, tối đa 200).</summary>
    public int PerStageLimit { get; set; } = 50;

    /// <summary>Tải thêm một cột: chỉ trả thẻ của stage này, bỏ qua Offset thẻ đầu.</summary>
    public string? StageCode { get; set; }
    public int Offset { get; set; }
}

/// <summary>Một dòng list / một thẻ board.</summary>
public class CrmOpportunityRowDto
{
    public Guid Id { get; set; }
    public string OpportunityCode { get; set; } = string.Empty;
    public Guid LeadId { get; set; }
    public string? LeadCode { get; set; }
    public string StudentName { get; set; } = string.Empty;
    public string? PriorityTier { get; set; }
    public Guid AssignedToUserId { get; set; }
    public string? AssignedToName { get; set; }
    public Guid PipelineId { get; set; }
    public string? PipelineCode { get; set; }
    public string? PipelineName { get; set; }
    public Guid PipelineVersionId { get; set; }
    public int PipelineVersionNo { get; set; }
    public string StageCode { get; set; } = string.Empty;
    public string? StageName { get; set; }
    public string StageCategory { get; set; } = "Open";
    public DateTime? StageEnteredAtUtc { get; set; }
    public int DaysInStage { get; set; }
    public decimal EstimatedValue { get; set; }
    public int ProbabilityPercent { get; set; }
    public DateTime? ExpectedClosingDate { get; set; }
    public Guid? ProgramId { get; set; }
    public string? ProgramName { get; set; }
    public Guid? IntakeId { get; set; }
    public string? IntakeCode { get; set; }
    public string? IntakeName { get; set; }
    public DateTime? IntakeStartDate { get; set; }
    public string? IntakeStatus { get; set; }
    public Guid OwningBusinessUnitId { get; set; }
    public string? OwningBusinessUnitName { get; set; }
    public Guid? OwningBranchId { get; set; }
    public string? OwningBranchName { get; set; }
    public bool GateOverridden { get; set; }
    public DateTime CreatedAtUtc { get; set; }

    /// <summary>Base64 — dùng cho kéo thả (chuyển stage) không cần tải chi tiết.</summary>
    public string? RowVersion { get; set; }

    /// <summary>Giá trị trường tùy biến (thẻ: placement KANBAN_CARD; list: CustomFieldCodes).</summary>
    public List<CrmCardFieldDto> CustomFields { get; set; } = new();
}

public class CrmCardFieldDto
{
    public string FieldCode { get; set; } = string.Empty;
    public string Label { get; set; } = string.Empty;
    public string? Value { get; set; }
}

public class CrmBoardColumnDto
{
    public string StageCode { get; set; } = string.Empty;
    public string StageName { get; set; } = string.Empty;
    public string Category { get; set; } = "Open";
    public string? ColorToken { get; set; }
    public int DisplayOrder { get; set; }
    public int DefaultProbability { get; set; }

    /// <summary>Stage không còn trong phiên bản đang chạy — cột "Phiên bản cũ – …" (AC FEAT-26).</summary>
    public bool IsLegacy { get; set; }
    public int Count { get; set; }
    public decimal TotalValue { get; set; }

    /// <summary>Tổng có trọng số: Σ giá trị × xác suất.</summary>
    public decimal WeightedValue { get; set; }
    public List<CrmOpportunityRowDto> Cards { get; set; } = new();
    public bool HasMore { get; set; }
}

public class CrmBoardDto
{
    public Guid PipelineId { get; set; }
    public string PipelineCode { get; set; } = string.Empty;
    public string PipelineName { get; set; } = string.Empty;
    public Guid? CurrentVersionId { get; set; }
    public int? CurrentVersionNo { get; set; }
    public List<CrmBoardColumnDto> Columns { get; set; } = new();

    /// <summary>Trường KANBAN_CARD của biểu mẫu phiên bản đang chạy (tối đa 4).</summary>
    public List<CrmCardFieldDto> CardFields { get; set; } = new();
    public int TotalCount { get; set; }
    public decimal TotalValue { get; set; }
    public decimal WeightedValue { get; set; }
}

/// <summary>Pipeline người xem chọn được trên board (đang hoạt động, có phiên bản xuất bản).</summary>
public class CrmBoardPipelineOptionDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public Guid ScopeBusinessUnitId { get; set; }
    public string? ScopeBusinessUnitName { get; set; }
    public bool IsDefaultForScope { get; set; }
    public Guid? CurrentVersionId { get; set; }
}

/// <summary>Trường tùy biến chọn được làm cột list (biểu mẫu phiên bản đang chạy của pipeline).</summary>
public class CrmListFieldOptionDto
{
    public string FieldCode { get; set; } = string.Empty;
    public string Label { get; set; } = string.Empty;
    public string ControlType { get; set; } = "TEXT";
}

public interface ICrmOpportunityReadService
{
    Task<PagedResult<CrmOpportunityRowDto>> GetPagedAsync(CrmOpportunityListQuery query, CancellationToken ct = default);

    /// <summary>Tổng hợp theo stage + thẻ đầu mỗi cột.</summary>
    Task<(IReadOnlyList<CrmBoardColumnDto> Aggregates, IReadOnlyList<CrmOpportunityRowDto> Cards)> GetBoardAsync(CrmOpportunityBoardQuery query, CancellationToken ct = default);
}

public interface ICrmOpportunityViewService
{
    Task<Result<IReadOnlyList<CrmBoardPipelineOptionDto>>> GetBoardPipelinesAsync(CancellationToken ct = default);
    Task<Result<CrmBoardDto>> GetBoardAsync(CrmOpportunityBoardQuery query, CancellationToken ct = default);
    Task<Result<PagedResult<CrmOpportunityRowDto>>> GetListAsync(CrmOpportunityListQuery query, CancellationToken ct = default);
    Task<Result<IReadOnlyList<CrmListFieldOptionDto>>> GetListFieldsAsync(Guid pipelineId, CancellationToken ct = default);
}
