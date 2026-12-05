using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Communication;

namespace ShdOneErp.Api.Controllers;

/// <summary>CRM Phase B — B4 (FEAT-18): thương hiệu, danh tính gửi, mẫu tin có phiên bản + duyệt (SCR-CRM-14).</summary>
[ApiController]
[Authorize]
[Route("api/v1/comm")]
public class CommTemplatesController : ApiControllerBase
{
    private readonly ICommReadService _read;
    private readonly ICommBrandService _brands;
    private readonly ICommTemplateService _templates;

    public CommTemplatesController(ICommReadService read, ICommBrandService brands, ICommTemplateService templates)
    {
        _read = read;
        _brands = brands;
        _templates = templates;
    }

    // ------------------------------------------------------------ thương hiệu (đọc: mọi người đăng nhập — dùng cho ô chọn)

    [HttpGet("brands")]
    public async Task<IActionResult> Brands(CancellationToken ct) => ApiOk(await _read.GetBrandsAsync(ct));

    [HttpGet("brands/unmatched-codes")]
    [Authorize(Policy = "Permission:" + CommPermissions.BrandManage)]
    public async Task<IActionResult> UnmatchedCodes(CancellationToken ct) => ApiOk(await _read.GetUnmatchedBrandCodesAsync(ct));

    [HttpPost("brands")]
    [Authorize(Policy = "Permission:" + CommPermissions.BrandManage)]
    public async Task<IActionResult> CreateBrand([FromBody] CommBrandDto request, CancellationToken ct) => FromResult(await _brands.SaveBrandAsync(null, request, ct));

    [HttpPut("brands/{id:guid}")]
    [Authorize(Policy = "Permission:" + CommPermissions.BrandManage)]
    public async Task<IActionResult> UpdateBrand(Guid id, [FromBody] CommBrandDto request, CancellationToken ct) =>
        FromResult(await _brands.SaveBrandAsync(id, request, ct));

    [HttpGet("sender-identities")]
    [Authorize(Policy = "Permission:" + CommPermissions.BrandManage)]
    public async Task<IActionResult> SenderIdentities([FromQuery] string? brandCode, CancellationToken ct) =>
        ApiOk(await _read.GetSenderIdentitiesAsync(brandCode, ct));

    [HttpPost("sender-identities")]
    [Authorize(Policy = "Permission:" + CommPermissions.BrandManage)]
    public async Task<IActionResult> CreateSenderIdentity([FromBody] CommSenderIdentityDto request, CancellationToken ct) =>
        FromResult(await _brands.SaveSenderIdentityAsync(null, request, ct));

    [HttpPut("sender-identities/{id:guid}")]
    [Authorize(Policy = "Permission:" + CommPermissions.BrandManage)]
    public async Task<IActionResult> UpdateSenderIdentity(Guid id, [FromBody] CommSenderIdentityDto request, CancellationToken ct) =>
        FromResult(await _brands.SaveSenderIdentityAsync(id, request, ct));

    // ------------------------------------------------------------ mẫu tin

    [HttpGet("merge-fields")]
    public IActionResult MergeFields() =>
        ApiOk(CommMergeFields.Allowlist.Select(a => new CommMergeFieldDto { Key = a.Key, Label = a.Label, Sample = a.Sample }).ToList());

    [HttpGet("templates")]
    [Authorize(Policy = "Permission:" + CommPermissions.TemplateManage)]
    public async Task<IActionResult> Templates([FromQuery] CommTemplateQuery query, CancellationToken ct) => ApiOk(await _read.GetTemplatesAsync(query, ct));

    [HttpGet("templates/{id:guid}")]
    [Authorize(Policy = "Permission:" + CommPermissions.TemplateManage)]
    public async Task<IActionResult> Template(Guid id, CancellationToken ct) => FromResult(await _templates.GetAsync(id, ct));

    [HttpPost("templates")]
    [Authorize(Policy = "Permission:" + CommPermissions.TemplateManage)]
    public async Task<IActionResult> CreateTemplate([FromBody] SaveCommTemplateRequest request, CancellationToken ct)
    {
        var r = await _templates.CreateAsync(request, ct);
        return r.Success ? FromResult(await _templates.GetAsync(r.Data, ct)) : FromResult(r);
    }

    [HttpPut("templates/{id:guid}")]
    [Authorize(Policy = "Permission:" + CommPermissions.TemplateManage)]
    public async Task<IActionResult> UpdateTemplate(Guid id, [FromBody] SaveCommTemplateRequest request, CancellationToken ct) =>
        FromResult(await _templates.UpdateAsync(id, request, ct));

    [HttpPut("templates/{id:guid}/draft")]
    [Authorize(Policy = "Permission:" + CommPermissions.TemplateManage)]
    public async Task<IActionResult> SaveDraft(Guid id, [FromBody] SaveCommTemplateDraftRequest request, CancellationToken ct) =>
        FromResult(await _templates.SaveDraftAsync(id, request, ct));

    [HttpPost("templates/{id:guid}/submit")]
    [Authorize(Policy = "Permission:" + CommPermissions.TemplateManage)]
    public async Task<IActionResult> Submit(Guid id, CancellationToken ct) => FromResult(await _templates.SubmitAsync(id, ct));

    [HttpPost("templates/{id:guid}/versions/{versionId:guid}/approve")]
    [Authorize(Policy = "Permission:" + CommPermissions.TemplateApprove)]
    public async Task<IActionResult> Approve(Guid id, Guid versionId, CancellationToken ct) => FromResult(await _templates.ApproveAsync(id, versionId, ct));

    [HttpPost("templates/{id:guid}/versions/{versionId:guid}/reject")]
    [Authorize(Policy = "Permission:" + CommPermissions.TemplateApprove)]
    public async Task<IActionResult> Reject(Guid id, Guid versionId, [FromBody] RejectCommTemplateRequest request, CancellationToken ct) =>
        FromResult(await _templates.RejectAsync(id, versionId, request.Reason, ct));

    [HttpPost("templates/{id:guid}/archive")]
    [Authorize(Policy = "Permission:" + CommPermissions.TemplateManage)]
    public async Task<IActionResult> Archive(Guid id, CancellationToken ct) => FromResult(await _templates.SetArchivedAsync(id, true, ct));

    [HttpPost("templates/{id:guid}/restore")]
    [Authorize(Policy = "Permission:" + CommPermissions.TemplateManage)]
    public async Task<IActionResult> Restore(Guid id, CancellationToken ct) => FromResult(await _templates.SetArchivedAsync(id, false, ct));

    /// <summary>Xem trước với dữ liệu mẫu, hoặc lead / cơ hội thật trong phạm vi xem của người dùng.</summary>
    [HttpPost("templates/preview")]
    [Authorize(Policy = "Permission:" + CommPermissions.TemplateManage)]
    public async Task<IActionResult> Preview([FromBody] CommTemplatePreviewRequest request, CancellationToken ct) =>
        FromResult(await _templates.PreviewAsync(request, ct));
}
