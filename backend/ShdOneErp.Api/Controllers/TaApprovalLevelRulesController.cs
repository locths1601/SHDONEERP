using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Cấp duyệt bổ sung theo điều kiện (TA_CORE_SPEC_V1 §3.4 TA-DEC-04, ticket T29): HR khai báo theo pháp nhân + loại đơn khi
/// nào đơn cần thêm một cấp duyệt và ai duyệt cấp đó. Xem: <c>ta.setup.view</c>; thêm / sửa / xóa: <c>ta.setup.manage</c>
/// — service xét lại quyền tại pháp nhân của quy tắc.
/// </summary>
[Route("api/v1/ta/approval-levels")]
[Authorize]
public class TaApprovalLevelRulesController : ApiControllerBase
{
    private const string ViewPolicy = "Permission:ta.setup.view";
    private const string ManagePolicy = "Permission:ta.setup.manage";

    private readonly ITaApprovalLevelRuleReadService _read;
    private readonly ITaApprovalLevelRuleService _rules;

    public TaApprovalLevelRulesController(ITaApprovalLevelRuleReadService read, ITaApprovalLevelRuleService rules)
    {
        _read = read;
        _rules = rules;
    }

    /// <summary>Quy tắc trong các pháp nhân người dùng có quyền xem cấu hình chấm công.</summary>
    [HttpGet]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetRules([FromQuery] TaApprovalLevelRuleQuery q, CancellationToken ct)
        => ApiOk(await _read.GetPagedAsync(q, ct));

    [HttpPost]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> CreateRule([FromBody] SaveTaApprovalLevelRuleRequest r, CancellationToken ct)
        => FromResult(await _rules.CreateAsync(r, ct));

    [HttpPut("{id:guid}")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> UpdateRule(Guid id, [FromBody] SaveTaApprovalLevelRuleRequest r, CancellationToken ct)
        => FromResult(await _rules.UpdateAsync(id, r, ct));

    /// <summary>Xóa quy tắc (phiên bản dòng ở query `rowVersion`). Đơn đã gửi giữ chuỗi cấp đã chốt.</summary>
    [HttpDelete("{id:guid}")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> DeleteRule(Guid id, [FromQuery] string? rowVersion, CancellationToken ct)
        => FromResult(await _rules.DeleteAsync(id, rowVersion, ct));
}
