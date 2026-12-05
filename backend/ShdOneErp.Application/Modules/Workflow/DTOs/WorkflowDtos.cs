using ShdOneErp.Domain.Enums;

namespace ShdOneErp.Application.Modules.Workflow.DTOs;

public class WorkflowInstanceDto
{
    public Guid Id { get; set; }
    public Guid DefinitionId { get; set; }
    public string WorkflowCode { get; set; } = string.Empty;
    public string WorkflowName { get; set; } = string.Empty;
    public int DefinitionVersion { get; set; }
    public Guid LegalEntityId { get; set; }
    public string? LegalEntityCode { get; set; }
    public string? LegalEntityName { get; set; }
    public Guid? BusinessUnitId { get; set; }
    public string? BusinessUnitCode { get; set; }
    public string? BusinessUnitName { get; set; }
    public string EntityType { get; set; } = string.Empty;
    public string EntityId { get; set; } = string.Empty;
    public string CurrentState { get; set; } = string.Empty;
    public string? CurrentStateName { get; set; }
    public string Status { get; set; } = "Pending";
    public Guid RequesterUserId { get; set; }
    public string? RequesterName { get; set; }
    public Guid? AssignedUserGroupId { get; set; }
    public string? AssignedGroupName { get; set; }
    public Guid? AssignedUserId { get; set; }
    public string? AssignedUserName { get; set; }
    public DateTime StartedAtUtc { get; set; }
    public DateTime? CompletedAtUtc { get; set; }
    public string? PayloadJson { get; set; }
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion is null ? null : Convert.ToBase64String(RowVersion);
}

public class WorkflowHistoryDto
{
    public Guid Id { get; set; }
    public Guid InstanceId { get; set; }
    public string Action { get; set; } = string.Empty;
    public string FromState { get; set; } = string.Empty;
    public string ToState { get; set; } = string.Empty;
    public Guid ActorUserId { get; set; }
    public string? ActorName { get; set; }
    public string? Comments { get; set; }
    public string? PayloadJson { get; set; }
    public DateTime OccurredAtUtc { get; set; }
}

public class AvailableTransitionDto
{
    public string Action { get; set; } = string.Empty;
    public string ToState { get; set; } = string.Empty;
    public string ToStateName { get; set; } = string.Empty;
    public bool RequiresComment { get; set; }
    public string? RequiredPermission { get; set; }
}

public class StartWorkflowRequest
{
    public string WorkflowCode { get; set; } = string.Empty;
    public Guid LegalEntityId { get; set; }
    public Guid? BusinessUnitId { get; set; }
    public string EntityType { get; set; } = string.Empty;
    public string EntityId { get; set; } = string.Empty;
    public string? PayloadJson { get; set; }
    public Guid? AssignedUserGroupId { get; set; }
    public Guid? AssignedUserId { get; set; }

    /// <summary>
    /// Ghim instance vào một phiên bản cụ thể (Wf_DefinitionVersions.Version).
    /// Null = phiên bản hiện hành của định nghĩa.
    /// </summary>
    public int? DefinitionVersion { get; set; }

    /// <summary>Ghi chú của dòng lịch sử khởi tạo. Null = câu mặc định của quy trình phê duyệt.</summary>
    public string? InitialComment { get; set; }
}

/// <summary>
/// CR-FND03-02: chuyển instance đang chạy sang phiên bản khác của cùng định nghĩa.
/// TargetState phải tồn tại trong phiên bản đích và không phải trạng thái kết thúc.
/// </summary>
public class MigrateWorkflowVersionRequest
{
    public int TargetVersion { get; set; }
    public string TargetState { get; set; } = string.Empty;
    public string? Comments { get; set; }
    public string? HistoryPayloadJson { get; set; }
}

public class ExecuteWorkflowActionRequest
{
    public string Action { get; set; } = string.Empty;
    public string? Comments { get; set; }
    public string? UpdatedPayloadJson { get; set; }
    public Guid? NextAssignedUserGroupId { get; set; }
    public Guid? NextAssignedUserId { get; set; }
    public string? RowVersionBase64 { get; set; }

    /// <summary>
    /// Payload chỉ ghi vào lịch sử (Wf_History.PayloadJson), không ghi đè Wf_Instances.PayloadJson.
    /// Null = dùng UpdatedPayloadJson như trước.
    /// </summary>
    public string? HistoryPayloadJson { get; set; }
}

/// <summary>
/// Kết quả một bước workflow đã được áp dụng vào DbContext nhưng CHƯA lưu.
/// Caller chịu trách nhiệm gọi SaveChangesAsync (cùng transaction với dữ liệu nghiệp vụ của mình).
/// </summary>
public class WorkflowPreparedStep
{
    public Guid InstanceId { get; init; }
    public string WorkflowCode { get; init; } = string.Empty;
    public int DefinitionVersion { get; init; }
    public string Action { get; init; } = string.Empty;
    public string FromState { get; init; } = string.Empty;
    public string ToState { get; init; } = string.Empty;
    public WorkflowStatus Status { get; init; }
    public Guid HistoryId { get; init; }
}

public class PublishWorkflowDefinitionVersionRequest
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string EntityType { get; set; } = string.Empty;
    public string DefinitionJson { get; set; } = string.Empty;
}

public class PublishedWorkflowDefinitionVersion
{
    public Guid DefinitionId { get; init; }
    public Guid DefinitionVersionId { get; init; }
    public string Code { get; init; } = string.Empty;
    public int Version { get; init; }
}

public class CancelWorkflowRequest
{
    public string? Reason { get; set; }
    public string? RowVersionBase64 { get; set; }
}

public class WorkflowInstanceFilterQuery
{
    public int Page { get; set; } = 1;
    public int PageSize { get; set; } = 20;
    public string? WorkflowCode { get; set; }
    public Guid? LegalEntityId { get; set; }
    public Guid? BusinessUnitId { get; set; }
    public string? EntityType { get; set; }
    public string? EntityId { get; set; }
    public string? Status { get; set; }
    public Guid? RequesterUserId { get; set; }
}

public class WorkflowDefinitionDto
{
    public Guid Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string EntityType { get; set; } = string.Empty;
    public int Version { get; set; }
    public string InitialState { get; set; } = string.Empty;
    public string DefinitionJson { get; set; } = string.Empty;
    public bool IsActive { get; set; }
    public DateTime CreatedAtUtc { get; set; }
}

public class WorkflowDefinitionVersionDto
{
    public Guid Id { get; set; }
    public Guid DefinitionId { get; set; }
    public int Version { get; set; }
    public string InitialState { get; set; } = string.Empty;
    public string DefinitionJson { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public DateTime PublishedAtUtc { get; set; }
    public Guid? CreatedByUserId { get; set; }
}
