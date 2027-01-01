using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.EOffice.Documents;
using ShdOneErp.Application.Modules.EOffice.Files;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Văn phòng số — Văn thư: văn bản đi và nội bộ (EO-05 dự thảo, duyệt tuần tự; EO-06 văn thư cấp số, phát hành). Policy trên từng action là cổng ngoài; service kiểm lại
/// quyền tại pháp nhân của sổ và vai trò trên từng văn bản (người soạn, người duyệt đến lượt). SP đọc chỉ trả văn bản người dùng được thấy.
/// </summary>
[Route("api/v1/eoffice/outgoing-documents")]
[Authorize]
public class EOfficeOutgoingDocumentsController : EOfficeAttachmentControllerBase
{
    private const string CreatePolicy = "Permission:eoffice.outgoing_doc.create";
    private const string ManagePolicy = "Permission:eoffice.outgoing_doc.manage";
    private const string AnyView = "eoffice.outgoing_doc.view";
    private const string Files_ = OutgoingDocumentService.AttachmentOwnerType;
    private const string Signed_ = OutgoingDocumentIssueService.SignedOwnerType;

    private readonly IOutgoingDocumentService _documents;
    private readonly IOutgoingDocumentIssueService _issue;
    private readonly IDocumentRegisterService _registers;

    public EOfficeOutgoingDocumentsController(IOutgoingDocumentService documents, IOutgoingDocumentIssueService issue, IDocumentRegisterService registers,
        IEOfficeFileService files) : base(files)
    {
        _documents = documents;
        _issue = issue;
        _registers = registers;
    }

    [HttpGet]
    [RequireAnyPermission("eoffice.outgoing_doc.view", "eoffice.outgoing_doc.create", "eoffice.outgoing_doc.edit", "eoffice.outgoing_doc.approve", "eoffice.outgoing_doc.manage")]
    public async Task<IActionResult> GetPaged([FromQuery] OutgoingDocumentQuery query, CancellationToken ct)
        => FromResult(await _documents.GetPagedAsync(query, ct));

    /// <summary>Ô đếm theo trạng thái với cùng bộ lọc danh sách (trừ trạng thái), chỉ văn bản tôi được thấy (EO-07).</summary>
    [HttpGet("status-counts")]
    [RequireAnyPermission("eoffice.outgoing_doc.view", "eoffice.outgoing_doc.create", "eoffice.outgoing_doc.edit", "eoffice.outgoing_doc.approve", "eoffice.outgoing_doc.manage")]
    public async Task<IActionResult> GetStatusCounts([FromQuery] OutgoingDocumentQuery query, CancellationToken ct)
        => FromResult(await _registers.GetOutgoingStatusCountsAsync(query, ct));

    /// <summary>Xuất sổ văn bản đi / nội bộ (đã phát hành) ra Excel theo khoảng ngày ban hành (VT-L04; cần eoffice.outgoing_doc.export).</summary>
    [HttpGet("register/export")]
    [Authorize(Policy = "Permission:eoffice.outgoing_doc.export")]
    public async Task<IActionResult> ExportRegister([FromQuery] DocumentRegisterQuery query, CancellationToken ct)
    {
        var result = await _registers.ExportOutgoingAsync(query, ct);
        return result.Success ? File(result.Data!.Content, result.Data.ContentType, result.Data.FileName) : FromResult(result);
    }

    [HttpGet("{id:guid}")]
    [RequireAnyPermission("eoffice.outgoing_doc.view", "eoffice.outgoing_doc.create", "eoffice.outgoing_doc.edit", "eoffice.outgoing_doc.approve", "eoffice.outgoing_doc.manage")]
    public async Task<IActionResult> GetById(Guid id, CancellationToken ct) => FromResult(await _documents.GetByIdAsync(id, ct));

    /// <summary>Tìm người ký / người duyệt / nơi nhận nội bộ cho form dự thảo tại một pháp nhân.</summary>
    [HttpGet("org-units")]
    [RequireAnyPermission("eoffice.outgoing_doc.create", "eoffice.outgoing_doc.edit")]
    public async Task<IActionResult> GetOrgUnitOptions([FromQuery] Guid legalEntityId, CancellationToken ct)
        => FromResult(await _documents.GetOrgUnitOptionsAsync(legalEntityId, ct));

    [HttpGet("people")]
    [RequireAnyPermission("eoffice.outgoing_doc.create", "eoffice.outgoing_doc.edit")]
    public async Task<IActionResult> SearchPeople([FromQuery] Guid legalEntityId, [FromQuery] string role, [FromQuery] string? search, CancellationToken ct)
        => FromResult(await _documents.SearchPeopleAsync(legalEntityId, role, search, ct));

    [HttpPost]
    [Authorize(Policy = CreatePolicy)]
    public async Task<IActionResult> Create([FromBody] SaveOutgoingDocumentRequest request, CancellationToken ct)
        => FromResult(await _documents.CreateAsync(request, ct));

    [HttpPut("{id:guid}")]
    [RequireAnyPermission("eoffice.outgoing_doc.create", "eoffice.outgoing_doc.edit")]
    public async Task<IActionResult> Update(Guid id, [FromBody] SaveOutgoingDocumentRequest request, CancellationToken ct)
        => FromResult(await _documents.UpdateAsync(id, request, ct));

    [HttpPost("{id:guid}/submit")]
    [RequireAnyPermission("eoffice.outgoing_doc.create", "eoffice.outgoing_doc.edit")]
    public async Task<IActionResult> Submit(Guid id, [FromBody] OutgoingSubmitRequest request, CancellationToken ct)
        => FromResult(await _documents.SubmitAsync(id, request, ct));

    [HttpPost("{id:guid}/recall")]
    [RequireAnyPermission("eoffice.outgoing_doc.create", "eoffice.outgoing_doc.edit")]
    public async Task<IActionResult> Recall(Guid id, [FromBody] OutgoingDecisionRequest request, CancellationToken ct)
        => FromResult(await _documents.RecallAsync(id, request, ct));

    [HttpPost("{id:guid}/approve")]
    [Authorize(Policy = "Permission:eoffice.outgoing_doc.approve")]
    public async Task<IActionResult> Approve(Guid id, [FromBody] OutgoingDecisionRequest request, CancellationToken ct)
        => FromResult(await _documents.ApproveAsync(id, request, ct));

    [HttpPost("{id:guid}/return")]
    [Authorize(Policy = "Permission:eoffice.outgoing_doc.approve")]
    public async Task<IActionResult> Return(Guid id, [FromBody] OutgoingDecisionRequest request, CancellationToken ct)
        => FromResult(await _documents.ReturnAsync(id, request, ct));

    // ---------------------------------------------------------------- Văn thư cấp số, phát hành (EO-06)
    [HttpPost("{id:guid}/issue")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> Issue(Guid id, [FromBody] OutgoingIssueRequest request, CancellationToken ct)
        => FromResult(await _issue.IssueAsync(id, request, ct));

    /// <summary>Cấp số trước, chưa cần bản ký (PO 14/12/2026).</summary>
    [HttpPost("{id:guid}/assign-number")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> AssignNumber(Guid id, [FromBody] OutgoingIssueRequest request, CancellationToken ct)
        => FromResult(await _issue.AssignNumberAsync(id, request, ct));

    /// <summary>Phát hành văn bản đã cấp số khi có bản ký.</summary>
    [HttpPost("{id:guid}/publish")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> Publish(Guid id, [FromBody] OutgoingPublishRequest request, CancellationToken ct)
        => FromResult(await _issue.PublishAsync(id, request, ct));

    [HttpPost("{id:guid}/clerk-return")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> ClerkReturn(Guid id, [FromBody] OutgoingClerkReturnRequest request, CancellationToken ct)
        => FromResult(await _issue.ReturnAsync(id, request, ct));

    [HttpPost("signed/uploads")]
    [Authorize(Policy = ManagePolicy)]
    public Task<IActionResult> CreateSignedUpload([FromBody] CreateEOfficeUploadRequest request, CancellationToken ct) => CreateUploadCore(Signed_, request, ct);

    [HttpGet("signed/uploads/{uploadId:guid}")]
    [Authorize(Policy = ManagePolicy)]
    public Task<IActionResult> GetSignedUpload(Guid uploadId, CancellationToken ct) => GetUploadCore(Signed_, uploadId, ct);

    [HttpPut("signed/uploads/{uploadId:guid}/chunks/{index:int}")]
    [Authorize(Policy = ManagePolicy)]
    [RequestSizeLimit(ChunkRequestLimit)]
    public Task<IActionResult> UploadSignedChunk(Guid uploadId, int index, CancellationToken ct) => UploadChunkCore(Signed_, uploadId, index, ct);

    [HttpPost("signed/uploads/{uploadId:guid}/complete")]
    [Authorize(Policy = ManagePolicy)]
    public Task<IActionResult> CompleteSignedUpload(Guid uploadId, CancellationToken ct) => CompleteUploadCore(Signed_, uploadId, ct);

    [HttpDelete("signed/uploads/{uploadId:guid}")]
    [Authorize(Policy = ManagePolicy)]
    public Task<IActionResult> CancelSignedUpload(Guid uploadId, CancellationToken ct) => CancelUploadCore(Signed_, uploadId, ct);

    [HttpPost("signed/attachments/media-tokens")]
    [RequireAnyPermission(AnyView, "eoffice.outgoing_doc.create", "eoffice.outgoing_doc.edit", "eoffice.outgoing_doc.approve", "eoffice.outgoing_doc.manage")]
    public Task<IActionResult> SignedMediaTokens([FromBody] IssueEOfficeMediaTokensRequest request, CancellationToken ct) => MediaTokensCore(Signed_, request, ct);

    [HttpGet("signed/attachments/{attachmentId:guid}/content")]
    [RequireAnyPermission(AnyView, "eoffice.outgoing_doc.create", "eoffice.outgoing_doc.edit", "eoffice.outgoing_doc.approve", "eoffice.outgoing_doc.manage")]
    public Task<IActionResult> SignedFileContent(Guid attachmentId, [FromQuery] EOfficeFileVariant variant = EOfficeFileVariant.Original,
        [FromQuery] bool download = false, CancellationToken ct = default)
        => ContentCore(Signed_, attachmentId, variant, download, ct);

    // ---------------------------------------------------------------- Tệp dự thảo (EO-M1)
    [HttpPost("uploads")]
    [Authorize(Policy = CreatePolicy)]
    public Task<IActionResult> CreateUpload([FromBody] CreateEOfficeUploadRequest request, CancellationToken ct) => CreateUploadCore(Files_, request, ct);

    [HttpGet("uploads/{uploadId:guid}")]
    [Authorize(Policy = CreatePolicy)]
    public Task<IActionResult> GetUpload(Guid uploadId, CancellationToken ct) => GetUploadCore(Files_, uploadId, ct);

    [HttpPut("uploads/{uploadId:guid}/chunks/{index:int}")]
    [Authorize(Policy = CreatePolicy)]
    [RequestSizeLimit(ChunkRequestLimit)]
    public Task<IActionResult> UploadChunk(Guid uploadId, int index, CancellationToken ct) => UploadChunkCore(Files_, uploadId, index, ct);

    [HttpPost("uploads/{uploadId:guid}/complete")]
    [Authorize(Policy = CreatePolicy)]
    public Task<IActionResult> CompleteUpload(Guid uploadId, CancellationToken ct) => CompleteUploadCore(Files_, uploadId, ct);

    [HttpDelete("uploads/{uploadId:guid}")]
    [Authorize(Policy = CreatePolicy)]
    public Task<IActionResult> CancelUpload(Guid uploadId, CancellationToken ct) => CancelUploadCore(Files_, uploadId, ct);

    [HttpPost("attachments/media-tokens")]
    [RequireAnyPermission("eoffice.outgoing_doc.view", "eoffice.outgoing_doc.create", "eoffice.outgoing_doc.edit", "eoffice.outgoing_doc.approve", "eoffice.outgoing_doc.manage")]
    public Task<IActionResult> MediaTokens([FromBody] IssueEOfficeMediaTokensRequest request, CancellationToken ct) => MediaTokensCore(Files_, request, ct);

    [HttpGet("attachments/{attachmentId:guid}/content")]
    [RequireAnyPermission("eoffice.outgoing_doc.view", "eoffice.outgoing_doc.create", "eoffice.outgoing_doc.edit", "eoffice.outgoing_doc.approve", "eoffice.outgoing_doc.manage")]
    public Task<IActionResult> FileContent(Guid attachmentId, [FromQuery] EOfficeFileVariant variant = EOfficeFileVariant.Original,
        [FromQuery] bool download = false, CancellationToken ct = default)
        => ContentCore(Files_, attachmentId, variant, download, ct);
}
