namespace ShdOneErp.Application.Modules.Workflow.Interfaces;

/// <summary>
/// Một module khai báo rằng quy trình của mình CHỈ được điều khiển qua nghiệp vụ của module đó: bước duyệt đi kèm thay đổi
/// dữ liệu nghiệp vụ trong cùng một transaction (vd. đơn TA đổi trạng thái cùng lúc với instance).
///
/// Các cửa tự lưu của engine chung — <c>StartAsync</c>, <c>ExecuteActionAsync</c>, <c>CancelAsync</c> (endpoint
/// <c>api/v1/workflows/instances…</c> và <c>IWorkflowEngine</c>) — từ chối instance có chủ với mã <c>WORKFLOW_OWNED_BY_MODULE</c>,
/// với mọi người dùng kể cả quản trị viên. Các hàm <c>Prepare*</c> không kiểm: đó là đường module chủ tự gọi.
/// </summary>
public interface IWorkflowInstanceOwner
{
    /// <summary>Tên hiển thị của nơi phải thao tác thay cho endpoint chung (đưa vào thông báo lỗi).</summary>
    string OwnerName { get; }

    /// <summary>true khi quy trình (mã định nghĩa) hoặc loại thực thể này thuộc module.</summary>
    bool Owns(string? workflowCode, string? entityType);
}
