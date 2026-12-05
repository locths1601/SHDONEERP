using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Workflow.Interfaces;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Quy trình duyệt của MỌI loại đơn TA (<see cref="TaRequestTypes.All"/>) thuộc về nhân duyệt (<c>ITaApprovalKernel</c>):
/// engine chung không khởi tạo, không chuyển bước và không hủy được chúng, nên đơn và instance không thể lệch nhau.
/// Loại đơn mới thêm vào <see cref="TaRequestTypes.All"/> là tự được che.
/// </summary>
public sealed class TaRequestWorkflowOwner : IWorkflowInstanceOwner
{
    private static readonly HashSet<string> WorkflowCodes = new(TaRequestTypes.All.Select(t => t.WorkflowCode), StringComparer.OrdinalIgnoreCase);
    private static readonly HashSet<string> EntityTypes = new(TaRequestTypes.All.Select(t => t.WorkflowEntityType), StringComparer.OrdinalIgnoreCase);

    public string OwnerName => "màn Đơn từ của phân hệ Chấm công";

    public bool Owns(string? workflowCode, string? entityType)
        => (workflowCode != null && WorkflowCodes.Contains(workflowCode.Trim()))
           || (entityType != null && EntityTypes.Contains(entityType.Trim()));
}
