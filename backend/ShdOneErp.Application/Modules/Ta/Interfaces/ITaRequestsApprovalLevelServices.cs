using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Interfaces;

/// <summary>Một cấp bổ sung mà đơn cần: quy tắc sinh ra nó, mô tả điều kiện, tài khoản người duyệt (NULL = người có quyền duyệt thay).</summary>
public sealed record TaPlannedApprovalLevel(Guid RuleId, string Description, Guid? ApproverUserId);

/// <summary>
/// Lập các cấp duyệt BỔ SUNG của một đơn lúc gửi duyệt (TA-DEC-04, T29): quy tắc đang dùng của pháp nhân + loại đơn mà đơn
/// khớp, theo thứ tự cấp. Người duyệt nhân viên → tài khoản đang hoạt động; không có → NULL. Không có quy tắc nào → rỗng.
/// </summary>
public interface ITaApprovalLevelPlanner
{
    Task<IReadOnlyList<TaPlannedApprovalLevel>> PlanAsync(TaRequestBase request, CancellationToken ct = default);
}

/// <summary>
/// Cấu hình quy tắc cấp duyệt bổ sung. Mọi thao tác cần <c>ta.setup.manage</c> TẠI pháp nhân của quy tắc (kiểm lại ở đây sau
/// policy của endpoint). Đổi cấu hình không đổi đơn đã gửi.
/// </summary>
public interface ITaApprovalLevelRuleService
{
    Task<Result<Guid>> CreateAsync(SaveTaApprovalLevelRuleRequest r, CancellationToken ct = default);
    Task<Result> UpdateAsync(Guid id, SaveTaApprovalLevelRuleRequest r, CancellationToken ct = default);
    Task<Result> DeleteAsync(Guid id, string? rowVersionBase64, CancellationToken ct = default);
}

/// <summary>Đọc quy tắc cấp duyệt qua SP — chỉ pháp nhân mà người dùng có <c>ta.setup.view</c>.</summary>
public interface ITaApprovalLevelRuleReadService
{
    Task<PagedResult<TaApprovalLevelRuleListItemDto>> GetPagedAsync(TaApprovalLevelRuleQuery q, CancellationToken ct = default);
}
