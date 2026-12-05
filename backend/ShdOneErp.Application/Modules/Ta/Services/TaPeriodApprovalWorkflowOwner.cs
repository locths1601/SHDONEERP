using ShdOneErp.Application.Modules.Workflow.Interfaces;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Quy trình duyệt bảng công đơn vị (<c>TA_TIMECARD_APPROVAL</c>) thuộc về màn Kỳ công: engine chung không khởi tạo, không chuyển
/// bước, không hủy được, nên đối tượng duyệt và instance không thể lệch nhau.
/// </summary>
public sealed class TaPeriodApprovalWorkflowOwner : IWorkflowInstanceOwner
{
    public string OwnerName => "màn Kỳ công / hộp Chờ tôi duyệt (bảng công đơn vị) của phân hệ Chấm công";

    public bool Owns(string? workflowCode, string? entityType)
        => string.Equals(workflowCode?.Trim(), TaPeriodApprovalWorkflow.Code, StringComparison.OrdinalIgnoreCase)
           || string.Equals(entityType?.Trim(), TaPeriodApprovalWorkflow.EntityType, StringComparison.OrdinalIgnoreCase);
}
