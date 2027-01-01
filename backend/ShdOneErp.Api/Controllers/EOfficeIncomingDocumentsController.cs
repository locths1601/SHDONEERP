using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.EOffice.Documents;
using ShdOneErp.Application.Modules.EOffice.Files;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Văn phòng số — Văn thư: văn bản đến (EO-03 vào sổ, EO-04 phân công và xử lý). Policy trên từng action là cổng ngoài; service kiểm lại quyền tại pháp nhân của sổ,
/// SP đọc chỉ trả văn bản người dùng được thấy (văn thư của pháp nhân, người vào sổ; EO-04 thêm người phân công, chủ trì, phối hợp).
/// </summary>
[Route("api/v1/eoffice/incoming-documents")]
[Authorize]
public class EOfficeIncomingDocumentsController : EOfficeAttachmentControllerBase
{
    private const string CreatePolicy = "Permission:eoffice.incoming_doc.create";
    private const string EditPolicy = "Permission:eoffice.incoming_doc.edit";
    private const string Files_ = IncomingDocumentService.AttachmentOwnerType;

    private const string Results_ = IncomingDocumentWorkflowService.ResultOwnerType;
    private const string ApprovePolicy = "Permission:eoffice.incoming_doc.approve";

    private readonly IIncomingDocumentService _documents;
    private readonly IIncomingDocumentWorkflowService _workflow;
    private readonly IDocumentRegisterService _registers;

    public EOfficeIncomingDocumentsController(IIncomingDocumentService documents, IIncomingDocumentWorkflowService workflow,
        IDocumentRegisterService registers, IEOfficeFileService files)
        : base(files)
    {
        _documents = documents;
        _workflow = workflow;
        _registers = registers;
    }

    [HttpGet]
    [RequireAnyPermission("eoffice.incoming_doc.view", "eoffice.incoming_doc.create", "eoffice.incoming_doc.edit", "eoffice.incoming_doc.approve")]
    public async Task<IActionResult> GetPaged([FromQuery] IncomingDocumentQuery query, CancellationToken ct)
        => FromResult(await _documents.GetPagedAsync(query, ct));

    /// <summary>Ô đếm theo trạng thái với cùng bộ lọc danh sách (trừ trạng thái), chỉ văn bản tôi được thấy (EO-07).</summary>
    [HttpGet("status-counts")]
    [RequireAnyPermission("eoffice.incoming_doc.view", "eoffice.incoming_doc.create", "eoffice.incoming_doc.edit", "eoffice.incoming_doc.approve")]
    public async Task<IActionResult> GetStatusCounts([FromQuery] IncomingDocumentQuery query, CancellationToken ct)
        => FromResult(await _registers.GetIncomingStatusCountsAsync(query, ct));

    /// <summary>Người xử lý của các văn bản tôi được thấy, cho ô lọc "Người xử lý" (VT-L01).</summary>
    [HttpGet("handlers")]
    [RequireAnyPermission("eoffice.incoming_doc.view", "eoffice.incoming_doc.create", "eoffice.incoming_doc.edit", "eoffice.incoming_doc.approve")]
    public async Task<IActionResult> GetHandlers(CancellationToken ct) => FromResult(await _documents.GetHandlersAsync(ct));

    /// <summary>Xuất sổ văn bản đến ra Excel theo khoảng ngày đến (VT-L04; cần eoffice.incoming_doc.export tại pháp nhân của sổ).</summary>
    [HttpGet("register/export")]
    [Authorize(Policy = "Permission:eoffice.incoming_doc.export")]
    public async Task<IActionResult> ExportRegister([FromQuery] DocumentRegisterQuery query, CancellationToken ct)
    {
        var result = await _registers.ExportIncomingAsync(query, ct);
        return result.Success ? File(result.Data!.Content, result.Data.ContentType, result.Data.FileName) : FromResult(result);
    }

    [HttpGet("{id:guid}")]
    [RequireAnyPermission("eoffice.incoming_doc.view", "eoffice.incoming_doc.create", "eoffice.incoming_doc.edit", "eoffice.incoming_doc.approve")]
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

    // ---------------------------------------------------------------- Phân công và xử lý (EO-04)
    // Service kiểm vai trò trên từng văn bản (lãnh đạo pháp nhân, người giao, người chủ trì, người phối hợp).

    /// <summary>Người nhận việc: có quyền xem văn bản đến tại pháp nhân của văn bản.</summary>
    [HttpGet("{id:guid}/assignees")]
    [RequireAnyPermission("eoffice.incoming_doc.view", "eoffice.incoming_doc.approve")]
    public async Task<IActionResult> SearchAssignees(Guid id, [FromQuery] string? search, CancellationToken ct)
        => FromResult(await _workflow.SearchAssigneesAsync(id, search, ct));

    [HttpPost("{id:guid}/assign")]
    [Authorize(Policy = ApprovePolicy)]
    public async Task<IActionResult> Assign(Guid id, [FromBody] IncomingAssignRequest request, CancellationToken ct)
        => FromResult(await _workflow.AssignAsync(id, request, ct));

    [HttpPost("{id:guid}/reassign")]
    [RequireAnyPermission("eoffice.incoming_doc.view", "eoffice.incoming_doc.approve")]
    public async Task<IActionResult> Reassign(Guid id, [FromBody] IncomingAssignRequest request, CancellationToken ct)
        => FromResult(await _workflow.ReassignAsync(id, request, ct));

    [HttpPost("{id:guid}/due")]
    [RequireAnyPermission("eoffice.incoming_doc.view", "eoffice.incoming_doc.approve")]
    public async Task<IActionResult> ChangeDue(Guid id, [FromBody] IncomingDueChangeRequest request, CancellationToken ct)
        => FromResult(await _workflow.ChangeDueAsync(id, request, ct));

    [HttpPost("{id:guid}/delegate")]
    [RequireAnyPermission("eoffice.incoming_doc.view", "eoffice.incoming_doc.approve")]
    public async Task<IActionResult> Delegate(Guid id, [FromBody] IncomingAssignRequest request, CancellationToken ct)
        => FromResult(await _workflow.DelegateAsync(id, request, ct));

    [HttpPost("{id:guid}/return")]
    [RequireAnyPermission("eoffice.incoming_doc.view", "eoffice.incoming_doc.approve")]
    public async Task<IActionResult> Return(Guid id, [FromBody] IncomingReturnRequest request, CancellationToken ct)
        => FromResult(await _workflow.ReturnAsync(id, request, ct));

    [HttpPost("{id:guid}/progress")]
    [RequireAnyPermission("eoffice.incoming_doc.view", "eoffice.incoming_doc.approve")]
    public async Task<IActionResult> AddProgress(Guid id, [FromBody] IncomingProgressRequest request, CancellationToken ct)
        => FromResult(await _workflow.AddProgressAsync(id, request, ct));

    [HttpPost("{id:guid}/complete")]
    [RequireAnyPermission("eoffice.incoming_doc.view", "eoffice.incoming_doc.approve")]
    public async Task<IActionResult> Complete(Guid id, [FromBody] IncomingCompleteRequest request, CancellationToken ct)
        => FromResult(await _workflow.CompleteAsync(id, request, ct));

    // ---------------------------------------------------------------- Tệp kết quả xử lý (EO-04)
    [HttpPost("results/uploads")]
    [RequireAnyPermission("eoffice.incoming_doc.view")]
    public Task<IActionResult> CreateResultUpload([FromBody] CreateEOfficeUploadRequest request, CancellationToken ct) => CreateUploadCore(Results_, request, ct);

    [HttpGet("results/uploads/{uploadId:guid}")]
    [RequireAnyPermission("eoffice.incoming_doc.view")]
    public Task<IActionResult> GetResultUpload(Guid uploadId, CancellationToken ct) => GetUploadCore(Results_, uploadId, ct);

    [HttpPut("results/uploads/{uploadId:guid}/chunks/{index:int}")]
    [RequireAnyPermission("eoffice.incoming_doc.view")]
    [RequestSizeLimit(ChunkRequestLimit)]
    public Task<IActionResult> UploadResultChunk(Guid uploadId, int index, CancellationToken ct) => UploadChunkCore(Results_, uploadId, index, ct);

    [HttpPost("results/uploads/{uploadId:guid}/complete")]
    [RequireAnyPermission("eoffice.incoming_doc.view")]
    public Task<IActionResult> CompleteResultUpload(Guid uploadId, CancellationToken ct) => CompleteUploadCore(Results_, uploadId, ct);

    [HttpDelete("results/uploads/{uploadId:guid}")]
    [RequireAnyPermission("eoffice.incoming_doc.view")]
    public Task<IActionResult> CancelResultUpload(Guid uploadId, CancellationToken ct) => CancelUploadCore(Results_, uploadId, ct);

    [HttpPost("results/attachments/media-tokens")]
    [RequireAnyPermission("eoffice.incoming_doc.view", "eoffice.incoming_doc.create", "eoffice.incoming_doc.edit", "eoffice.incoming_doc.approve")]
    public Task<IActionResult> ResultMediaTokens([FromBody] IssueEOfficeMediaTokensRequest request, CancellationToken ct) => MediaTokensCore(Results_, request, ct);

    [HttpGet("results/attachments/{attachmentId:guid}/content")]
    [RequireAnyPermission("eoffice.incoming_doc.view", "eoffice.incoming_doc.create", "eoffice.incoming_doc.edit", "eoffice.incoming_doc.approve")]
    public Task<IActionResult> ResultFileContent(Guid attachmentId, [FromQuery] EOfficeFileVariant variant = EOfficeFileVariant.Original,
        [FromQuery] bool download = false, CancellationToken ct = default)
        => ContentCore(Results_, attachmentId, variant, download, ct);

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
    [RequireAnyPermission("eoffice.incoming_doc.view", "eoffice.incoming_doc.create", "eoffice.incoming_doc.edit", "eoffice.incoming_doc.approve")]
    public Task<IActionResult> MediaTokens([FromBody] IssueEOfficeMediaTokensRequest request, CancellationToken ct) => MediaTokensCore(Files_, request, ct);

    [HttpGet("attachments/{attachmentId:guid}/content")]
    [RequireAnyPermission("eoffice.incoming_doc.view", "eoffice.incoming_doc.create", "eoffice.incoming_doc.edit", "eoffice.incoming_doc.approve")]
    public Task<IActionResult> FileContent(Guid attachmentId, [FromQuery] EOfficeFileVariant variant = EOfficeFileVariant.Original,
        [FromQuery] bool download = false, CancellationToken ct = default)
        => ContentCore(Files_, attachmentId, variant, download, ct);
}
