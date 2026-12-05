using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Crm;

namespace ShdOneErp.Api.Controllers;

/// <summary>CRM Phase B — B6 (FEAT-27): dòng thời gian hợp nhất của lead / cơ hội (phạm vi xem lọc trong SP, che PII ở service).</summary>
[ApiController]
[Authorize]
[Route("api/v1/crm")]
public class CrmTimelineController : ApiControllerBase
{
    private readonly ICrmTimelineService _timeline;

    public CrmTimelineController(ICrmTimelineService timeline) => _timeline = timeline;

    [HttpGet("timeline")]
    public async Task<IActionResult> Timeline([FromQuery] CrmTimelineQuery query, CancellationToken ct) => FromResult(await _timeline.GetAsync(query, ct));

    [HttpGet("leads/{leadId:guid}/timeline")]
    public async Task<IActionResult> LeadTimeline(Guid leadId, [FromQuery] string? types, [FromQuery] DateTime? before, [FromQuery] int pageSize = 30,
        CancellationToken ct = default) =>
        FromResult(await _timeline.GetAsync(new CrmTimelineQuery { LeadId = leadId, Types = types, Before = before, PageSize = pageSize }, ct));

    [HttpGet("opportunities/{opportunityId:guid}/timeline")]
    public async Task<IActionResult> OpportunityTimeline(Guid opportunityId, [FromQuery] string? types, [FromQuery] DateTime? before, [FromQuery] int pageSize = 30,
        CancellationToken ct = default) =>
        FromResult(await _timeline.GetAsync(new CrmTimelineQuery { OpportunityId = opportunityId, Types = types, Before = before, PageSize = pageSize }, ct));
}
