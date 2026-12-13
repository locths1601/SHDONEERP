using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.EOffice.Documents;
using ShdOneErp.Application.Modules.EOffice.Files;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Văn phòng số — Văn thư: văn bản đến (EO-03). Policy trên từng action là cổng ngoài; service kiểm lại quyền tại pháp nhân của sổ,
/// SP đọc chỉ trả văn bản người dùng được thấy (văn thư của pháp nhân, người vào sổ; EO-04 thêm người phân công, chủ trì, phối hợp).
/// </summary>
[Route("api/v1/eoffice/incoming-documents")]
[Authorize]
public class EOfficeIncomingDocumentsController : EOfficeAttachmentControllerBase
{
    private const string CreatePolicy = "Permission:eoffice.incoming_doc.create";
    private const string EditPolicy = "Permission:eoffice.incoming_doc.edit";
    private const string Files_ = IncomingDocumentService.AttachmentOwnerType;

    private readonly IIncomingDocumentService _documents;

    public EOfficeIncomingDocumentsController(IIncomingDocumentService documents, IEOfficeFileService files) : base(files) => _documents = documents;

    [HttpGet]
    [RequireAnyPermission("eoffice.incoming_doc.view", "eoffice.incoming_doc.create", "eoffice.incoming_doc.edit")]
    public async Task<IActionResult> GetPaged([FromQuery] IncomingDocumentQuery query, CancellationToken ct)
        => FromResult(await _documents.GetPagedAsync(query, ct));

    [HttpGet("{id:guid}")]
    [RequireAnyPermission("eoffice.incoming_doc.view", "eoffice.incoming_doc.create", "eoffice.incoming_doc.edit")]
    public async Task<IActionResult> GetById(Guid id, CancellationToken ct) => FromResult(await _documents.GetByIdAsync(id, ct));

    /// <summary>Văn bản đã vào sổ trùng số ký hiệu + cơ quan ban hành trong năm (VT-I02).</summary>
    [HttpGet("duplicates")]
    [RequireAnyPermission("eoffice.incoming_doc.create", "eoffice.incoming_doc.edit")]
    public async Task<IActionResult> FindDuplicates([FromQuery] IncomingDocumentDuplicateQuery query, CancellationToken ct)
        => FromResult(await _documents.FindDuplicatesAsync(query, ct));

    [HttpPost]
    [Authorize(Policy = CreatePolicy)]
    public async Task<IActionResult> Register([FromBody] SaveIncomingDocumentRequest request, CancellationToken ct)
        => FromResult(await _documents.RegisterAsync(request, ct));

    [HttpPut("{id:guid}")]
    [Authorize(Policy = EditPolicy)]
    public async Task<IActionResult> Update(Guid id, [FromBody] SaveIncomingDocumentRequest request, CancellationToken ct)
        => FromResult(await _documents.UpdateAsync(id, request, ct));

    // ---------------------------------------------------------------- Tệp của văn bản (EO-M1)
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
    [RequireAnyPermission("eoffice.incoming_doc.view", "eoffice.incoming_doc.create", "eoffice.incoming_doc.edit")]
    public Task<IActionResult> MediaTokens([FromBody] IssueEOfficeMediaTokensRequest request, CancellationToken ct) => MediaTokensCore(Files_, request, ct);

    [HttpGet("attachments/{attachmentId:guid}/content")]
    [RequireAnyPermission("eoffice.incoming_doc.view", "eoffice.incoming_doc.create", "eoffice.incoming_doc.edit")]
    public Task<IActionResult> FileContent(Guid attachmentId, [FromQuery] EOfficeFileVariant variant = EOfficeFileVariant.Original,
        [FromQuery] bool download = false, CancellationToken ct = default)
        => ContentCore(Files_, attachmentId, variant, download, ct);
}
