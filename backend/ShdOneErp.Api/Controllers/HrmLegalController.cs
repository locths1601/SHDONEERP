using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Hrm.Legal;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Tab Pháp lý của hồ sơ nhân sự + "Việc cần làm hôm nay" (HRM-EMP-001 E3).
/// Quyền theo pháp nhân (quản lý HĐ, xem lương, thông tin nhạy cảm) được kiểm tra ở service.
/// </summary>
[Route("api/v1/hrm")]
[Authorize]
public class HrmLegalController : ApiControllerBase
{
    private const string ContractViewPolicy = "Permission:hrm.contract.view";
    private const string ContractManagePolicy = "Permission:hrm.contract.manage";
    private const string EmployeeViewPolicy = "Permission:hrm.employee.view";
    private const string PiiEditPolicy = "Permission:hrm.employee.pii.edit";

    private readonly IHrmLegalService _service;

    public HrmLegalController(IHrmLegalService service)
    {
        _service = service;
    }

    [HttpGet("employees/{employeeId:guid}/legal")]
    [Authorize(Policy = ContractViewPolicy)]
    public async Task<IActionResult> GetLegal([FromRoute] Guid employeeId, CancellationToken ct)
        => FromResult(await _service.GetLegalAsync(employeeId, ct));

    [HttpPut("employees/{employeeId:guid}/legal-identifiers")]
    [Authorize(Policy = PiiEditPolicy)]
    public async Task<IActionResult> UpdateIdentifiers([FromRoute] Guid employeeId, [FromBody] UpdateLegalIdentifiersRequest request, CancellationToken ct)
        => FromResult(await _service.UpdateIdentifiersAsync(employeeId, request, ct));

    /// <summary>Phụ lục không đi kèm thay đổi công tác (vd. đổi thời giờ làm việc) — mục 6.1 cách 3.</summary>
    [HttpPost("legal/contracts/{contractId:guid}/amendments")]
    [Authorize(Policy = ContractManagePolicy)]
    public async Task<IActionResult> AddAmendment([FromRoute] Guid contractId, [FromBody] AddContractAmendmentRequest request, CancellationToken ct)
    {
        var result = await _service.AddAmendmentAsync(contractId, request, ct);
        return result.Success ? ApiCreated($"/api/v1/hrm/legal/amendments/{result.Data}", new { id = result.Data }, result.Message) : FromResult(result);
    }

    [HttpPost("legal/contracts/{contractId:guid}/sign")]
    [Authorize(Policy = ContractManagePolicy)]
    public async Task<IActionResult> MarkSigned([FromRoute] Guid contractId, [FromBody] MarkContractSignedRequest request, CancellationToken ct)
        => FromResult(await _service.MarkContractSignedAsync(contractId, request, ct));

    [HttpPut("legal/contracts/{contractId:guid}")]
    [Authorize(Policy = ContractManagePolicy)]
    public async Task<IActionResult> UpdateDraft([FromRoute] Guid contractId, [FromBody] UpdateDraftContractRequest request, CancellationToken ct)
        => FromResult(await _service.UpdateDraftContractAsync(contractId, request, ct));

    [HttpPost("legal/contracts/{contractId:guid}/cancel")]
    [Authorize(Policy = ContractManagePolicy)]
    public async Task<IActionResult> CancelDraft([FromRoute] Guid contractId, [FromBody] CancelDraftContractRequest request, CancellationToken ct)
        => FromResult(await _service.CancelDraftContractAsync(contractId, request, ct));

    /// <summary>Tải file HĐ đã ký (multipart, field "file"). HĐ chưa ký sẽ chuyển sang Đã ký.</summary>
    [HttpPost("legal/contracts/{contractId:guid}/file")]
    [Authorize(Policy = ContractManagePolicy)]
    [RequestSizeLimit(12 * 1024 * 1024)]
    public async Task<IActionResult> UploadContractFile([FromRoute] Guid contractId, IFormFile? file, CancellationToken ct)
        => file is null || file.Length == 0
            ? ApiError("INVALID_FILE", "Không có tệp nào được tải lên.")
            : FromResult(await _service.AttachContractFileAsync(contractId, new FormFileUpload(file), ct));

    [HttpGet("legal/contracts/{contractId:guid}/file")]
    [Authorize(Policy = ContractViewPolicy)]
    public async Task<IActionResult> DownloadContractFile([FromRoute] Guid contractId, CancellationToken ct)
        => FileOrError(await _service.GetContractFileAsync(contractId, ct));

    [HttpPost("legal/amendments/{amendmentId:guid}/file")]
    [Authorize(Policy = ContractManagePolicy)]
    [RequestSizeLimit(12 * 1024 * 1024)]
    public async Task<IActionResult> UploadAmendmentFile([FromRoute] Guid amendmentId, IFormFile? file, CancellationToken ct)
        => file is null || file.Length == 0
            ? ApiError("INVALID_FILE", "Không có tệp nào được tải lên.")
            : FromResult(await _service.AttachAmendmentFileAsync(amendmentId, new FormFileUpload(file), ct));

    [HttpGet("legal/amendments/{amendmentId:guid}/file")]
    [Authorize(Policy = ContractViewPolicy)]
    public async Task<IActionResult> DownloadAmendmentFile([FromRoute] Guid amendmentId, CancellationToken ct)
        => FileOrError(await _service.GetAmendmentFileAsync(amendmentId, ct));

    /// <summary>Gắn căn cứ cho gói lương chưa kèm văn bản (vd. lương nhập lúc tiếp nhận, HĐ ký sau) — mục 6.3.</summary>
    [HttpPut("legal/packages/{packageId:guid}/source")]
    [Authorize(Policy = ContractManagePolicy)]
    public async Task<IActionResult> LinkPackageSource([FromRoute] Guid packageId, [FromBody] LinkPackageSourceRequest request, CancellationToken ct)
        => FromResult(await _service.LinkPackageSourceAsync(packageId, request, ct));

    /// <summary>Việc cần làm hôm nay: HĐ sắp hết hạn, sắp hết thử việc, HĐ chưa ký, chưa có HĐ, chờ tôi duyệt.</summary>
    [HttpGet("todo")]
    [Authorize(Policy = EmployeeViewPolicy)]
    public async Task<IActionResult> GetTodo([FromQuery] Guid? legalEntityId, CancellationToken ct)
        => ApiOk(await _service.GetTodoAsync(legalEntityId, ct));

    private IActionResult FileOrError(Result<DownloadedFile> result)
        => result.Success ? File(result.Data!.Content, result.Data.ContentType, result.Data.FileName) : FromResult(result);

    private sealed class FormFileUpload : IUploadedFile
    {
        private readonly IFormFile _file;
        public FormFileUpload(IFormFile file) => _file = file;
        public string FileName => _file.FileName;
        public string ContentType => string.IsNullOrWhiteSpace(_file.ContentType) ? "application/octet-stream" : _file.ContentType;
        public long Length => _file.Length;
        public Stream OpenReadStream() => _file.OpenReadStream();
    }
}
