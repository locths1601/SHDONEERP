using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.EOffice.Calendar;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Văn phòng số — Lịch công tác tuần và ủy quyền lịch (EO-11b). Policy trên từng action là cổng ngoài; service kiểm lại quyền
/// tại pháp nhân (xem / công bố) và quyền sở hữu ủy quyền.
/// </summary>
[Route("api/v1/eoffice/calendar")]
[Authorize]
public class EOfficeCalendarWeeklyController : ApiControllerBase
{
    private const string ViewPolicy = "Permission:eoffice.meeting.view";
    private const string PublishPolicy = "Permission:eoffice.meeting.publish";
    private const string DelegatePolicy = "Permission:eoffice.meeting.delegate";

    private readonly ICalendarWeeklyService _weekly;
    private readonly ICalendarDelegationService _delegations;

    public EOfficeCalendarWeeklyController(ICalendarWeeklyService weekly, ICalendarDelegationService delegations)
    {
        _weekly = weekly;
        _delegations = delegations;
    }

    // ---------------------------------------------------------------- Lịch tuần (LCT-13)
    [HttpGet("weekly/legal-entities")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetWeeklyLegalEntities(CancellationToken ct) => ApiOk(await _weekly.GetLegalEntitiesAsync(ct));

    /// <summary>Lịch tuần của pháp nhân; <paramref name="weekStart"/> là một ngày bất kỳ trong tuần (yyyy-MM-dd), bỏ trống = tuần này.</summary>
    [HttpGet("weekly")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetWeek([FromQuery] Guid legalEntityId, [FromQuery] string? weekStart, CancellationToken ct)
        => FromResult(await _weekly.GetWeekAsync(legalEntityId, weekStart, ct));

    [HttpPut("weekly/members")]
    [Authorize(Policy = PublishPolicy)]
    public async Task<IActionResult> SaveWeeklyMembers([FromBody] SaveCalendarWeeklyMembersRequest request, CancellationToken ct)
        => FromResult(await _weekly.SaveMembersAsync(request, ct));

    [HttpPost("weekly/publish")]
    [Authorize(Policy = PublishPolicy)]
    public async Task<IActionResult> PublishWeek([FromBody] PublishCalendarWeeklyRequest request, CancellationToken ct)
        => FromResult(await _weekly.PublishAsync(request, ct));

    [HttpPost("weekly/unpublish")]
    [Authorize(Policy = PublishPolicy)]
    public async Task<IActionResult> UnpublishWeek([FromBody] UnpublishCalendarWeeklyRequest request, CancellationToken ct)
        => FromResult(await _weekly.UnpublishAsync(request, ct));

    // ---------------------------------------------------------------- Ủy quyền lịch (LCT-14)
    /// <summary>Người tôi đã ủy quyền và người đã ủy quyền cho tôi (người được ủy quyền không cần quyền riêng).</summary>
    [HttpGet("delegations")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetDelegations(CancellationToken ct) => ApiOk(await _delegations.GetMineAsync(ct));

    [HttpPost("delegations")]
    [Authorize(Policy = DelegatePolicy)]
    public async Task<IActionResult> CreateDelegation([FromBody] CreateCalendarDelegationRequest request, CancellationToken ct)
        => FromResult(await _delegations.CreateAsync(request, ct));

    /// <summary>Người ủy quyền thu hồi — không cần quyền delegate (người đã mất quyền vẫn thu hồi được); service chỉ cho chủ ủy quyền.</summary>
    [HttpPost("delegations/{id:guid}/revoke")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> RevokeDelegation(Guid id, [FromBody] RevokeCalendarDelegationRequest request, CancellationToken ct)
        => FromResult(await _delegations.RevokeAsync(id, request, ct));
}
