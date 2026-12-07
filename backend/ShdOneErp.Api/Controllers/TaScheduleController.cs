using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Hrm.Legal;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Lịch làm việc (TA_CORE_SPEC_V1 §7 — Lịch, gói TA-1): gán lịch theo tầng, đổi ca theo ngày, lịch đã resolve;
/// nhập đổi ca theo ngày từ Excel (T10) — quyền <c>ta.schedule.import</c> riêng, không dùng chung <c>ta.schedule.edit</c>.
/// </summary>
[Route("api/v1/ta/schedule")]
[Authorize]
public class TaScheduleController : ApiControllerBase
{
    private const string ViewPolicy = "Permission:ta.schedule.view";
    private const string EditPolicy = "Permission:ta.schedule.edit";
    private const string ImportPolicy = "Permission:ta.schedule.import";

    private readonly ITaScheduleReadService _read;
    private readonly ITaScheduleWriteService _write;
    private readonly ITaDailyOverrideImportService _import;

    public TaScheduleController(ITaScheduleReadService read, ITaScheduleWriteService write, ITaDailyOverrideImportService import)
    {
        _read = read;
        _write = write;
        _import = import;
    }

    // ---------------------------------------------------------------- Gán lịch

    [HttpGet("assignments")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetAssignments([FromQuery] TaScheduleAssignmentQuery q, CancellationToken ct)
        => ApiOk(await _read.GetAssignmentsAsync(q, ct));

    [HttpPost("assignments")]
    [Authorize(Policy = EditPolicy)]
    public async Task<IActionResult> CreateAssignment([FromBody] CreateTaScheduleAssignmentRequest r, CancellationToken ct)
    {
        var result = await _write.CreateAssignmentAsync(r, ct);
        return result.Success
            ? ApiCreated($"/api/v1/ta/schedule/assignments/{result.Data}", new { id = result.Data }, result.Message)
            : FromResult(result);
    }

    [HttpPut("assignments/{id:guid}")]
    [Authorize(Policy = EditPolicy)]
    public async Task<IActionResult> UpdateAssignment(Guid id, [FromBody] UpdateTaScheduleAssignmentRequest r, CancellationToken ct)
        => FromResult(await _write.UpdateAssignmentAsync(id, r, ct));

    [HttpDelete("assignments/{id:guid}")]
    [Authorize(Policy = EditPolicy)]
    public async Task<IActionResult> DeleteAssignment(Guid id, [FromQuery] string? rowVersion, CancellationToken ct)
        => FromResult(await _write.DeleteAssignmentAsync(id, rowVersion ?? string.Empty, ct));

    // ---------------------------------------------------------------- Đổi ca theo ngày

    [HttpGet("daily-overrides")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetDailyOverrides([FromQuery] TaDailyOverrideQuery q, CancellationToken ct)
        => ApiOk(await _read.GetDailyOverridesAsync(q, ct));

    [HttpPost("daily-overrides/bulk")]
    [Authorize(Policy = EditPolicy)]
    public async Task<IActionResult> BulkUpsertDailyOverrides([FromBody] BulkUpsertTaDailyOverridesRequest r, CancellationToken ct)
        => FromResult(await _write.BulkUpsertDailyOverridesAsync(r, ct));

    [HttpPut("daily-overrides/{id:guid}")]
    [Authorize(Policy = EditPolicy)]
    public async Task<IActionResult> UpdateDailyOverride(Guid id, [FromBody] UpdateTaDailyOverrideRequest r, CancellationToken ct)
        => FromResult(await _write.UpdateDailyOverrideAsync(id, r, ct));

    [HttpDelete("daily-overrides/{id:guid}")]
    [Authorize(Policy = EditPolicy)]
    public async Task<IActionResult> DeleteDailyOverride(Guid id, [FromQuery] string? rowVersion, CancellationToken ct)
        => FromResult(await _write.DeleteDailyOverrideAsync(id, rowVersion ?? string.Empty, ct));

    // ---------------------------------------------------------------- Nhập đổi ca từ Excel (T10)

    /// <summary>File mẫu .xlsx: sheet nhập + danh mục mẫu ngày người gọi được dùng + hướng dẫn.</summary>
    [HttpGet("daily-overrides/import/template")]
    [Authorize(Policy = ImportPolicy)]
    public async Task<IActionResult> ImportTemplate(CancellationToken ct)
    {
        var result = await _import.TemplateAsync(ct);
        return result.Success ? File(result.Data!.Content, result.Data.ContentType, result.Data.FileName) : FromResult(result);
    }

    /// <summary>Đọc và kiểm tra tệp, trả từng dòng kèm lỗi; không ghi gì.</summary>
    [HttpPost("daily-overrides/import/preview")]
    [Authorize(Policy = ImportPolicy)]
    [RequestSizeLimit(ImportRequestBytes)]
    public async Task<IActionResult> ImportPreview(IFormFile? file, CancellationToken ct)
        => file is null || file.Length == 0
            ? ApiError("INVALID_FILE", "Không có tệp nào được tải lên.")
            : FromResult(await _import.PreviewAsync(new FormFileUpload(file), ct));

    /// <summary>Lưu chính tệp đã xem trước: kiểm tra lại toàn bộ, còn dòng lỗi thì không ghi dòng nào.</summary>
    [HttpPost("daily-overrides/import/commit")]
    [Authorize(Policy = ImportPolicy)]
    [RequestSizeLimit(ImportRequestBytes)]
    public async Task<IActionResult> ImportCommit(IFormFile? file, CancellationToken ct)
        => file is null || file.Length == 0
            ? ApiError("INVALID_FILE", "Không có tệp nào được tải lên.")
            : FromResult(await _import.CommitAsync(new FormFileUpload(file), ct));

    /// <summary>T39 — mẫu ngày người gọi được dùng khi nhập (danh sách chọn của lưới nhập đổi ca).</summary>
    [HttpGet("daily-overrides/import/patterns")]
    [Authorize(Policy = ImportPolicy)]
    public async Task<IActionResult> ImportPatterns(CancellationToken ct)
        => FromResult(await _import.PatternsAsync(ct));

    /// <summary>T39 — kiểm tra các ô đã sửa trên lưới; <c>rowNumber</c> của kết quả = vị trí (từ 0) trong <c>rows</c>. Không ghi gì.</summary>
    [HttpPost("daily-overrides/import/rows/preview")]
    [Authorize(Policy = ImportPolicy)]
    [RequestSizeLimit(ImportRequestBytes)]
    public async Task<IActionResult> ImportRowsPreview([FromBody] TaDailyOverrideImportRowsRequest? r, CancellationToken ct)
        => FromResult(await _import.PreviewRowsAsync(r ?? new TaDailyOverrideImportRowsRequest(), ct));

    /// <summary>T39 — lưu các ô đã sửa trên lưới: kiểm tra lại toàn bộ, còn ô lỗi thì không ghi ô nào.</summary>
    [HttpPost("daily-overrides/import/rows/commit")]
    [Authorize(Policy = ImportPolicy)]
    [RequestSizeLimit(ImportRequestBytes)]
    public async Task<IActionResult> ImportRowsCommit([FromBody] TaDailyOverrideImportRowsRequest? r, CancellationToken ct)
        => FromResult(await _import.CommitRowsAsync(r ?? new TaDailyOverrideImportRowsRequest(), ct));

    // ---------------------------------------------------------------- Sửa ca trên lưới của Bảng phân ca
    // Sửa, không phải nhập (rule 40): quyền ta.schedule.edit; service kiểm lại theo pháp nhân của từng nhân viên.

    /// <summary>Mẫu ngày người gọi được dùng khi sửa đổi ca trên lưới (lọc theo ta.schedule.edit).</summary>
    [HttpGet("daily-overrides/grid/patterns")]
    [Authorize(Policy = EditPolicy)]
    public async Task<IActionResult> GridPatterns(CancellationToken ct)
        => FromResult(await _import.GridPatternsAsync(ct));

    /// <summary>Kiểm tra các ô đã sửa trên lưới; <c>rowNumber</c> của kết quả = vị trí (từ 0) trong <c>rows</c>. Không ghi gì.</summary>
    [HttpPost("daily-overrides/grid/preview")]
    [Authorize(Policy = EditPolicy)]
    [RequestSizeLimit(ImportRequestBytes)]
    public async Task<IActionResult> GridPreview([FromBody] TaDailyOverrideImportRowsRequest? r, CancellationToken ct)
        => FromResult(await _import.PreviewGridAsync(r ?? new TaDailyOverrideImportRowsRequest(), ct));

    /// <summary>Lưu các ô đã sửa trên lưới: kiểm tra lại toàn bộ, còn ô lỗi thì không ghi ô nào.</summary>
    [HttpPost("daily-overrides/grid/commit")]
    [Authorize(Policy = EditPolicy)]
    [RequestSizeLimit(ImportRequestBytes)]
    public async Task<IActionResult> GridCommit([FromBody] TaDailyOverrideImportRowsRequest? r, CancellationToken ct)
        => FromResult(await _import.CommitGridAsync(r ?? new TaDailyOverrideImportRowsRequest(), ct));

    // ---------------------------------------------------------------- Lịch đã resolve

    /// <summary>Lịch từng ngày của 1 nhân viên (tối đa 62 ngày) — cùng logic resolve engine tính công dùng.</summary>
    [HttpGet("resolved")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetResolved([FromQuery] TaResolvedScheduleQuery q, CancellationToken ct)
        => ApiOk(await _read.GetResolvedAsync(q, ct)); // Kiểm tra đầu vào: TaResolvedScheduleQueryValidator

    // ---------------------------------------------------------------- Bảng phân ca

    /// <summary>Bảng phân ca dạng roster: mỗi dòng 1 nhân viên, mỗi ngày 1 ô (tối đa 31 ngày); phân trang theo nhân viên.</summary>
    [HttpGet("roster")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetRoster([FromQuery] TaRosterQuery q, CancellationToken ct)
        => ApiOk(await _read.GetRosterAsync(q, ct)); // Kiểm tra đầu vào: TaRosterQueryValidator

    /// <summary>Đơn nghỉ / công tác / OT / trễ-sớm của các nhân viên trên trang roster.</summary>
    [HttpGet("roster/requests")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetRosterRequests([FromQuery] TaRosterRequestsQuery q, CancellationToken ct)
        => ApiOk(await _read.GetRosterRequestsAsync(q, ct)); // Kiểm tra đầu vào: TaRosterRequestsQueryValidator

    /// <summary>Tổng hợp theo ngày cho toàn bộ tập nhân viên đã lọc.</summary>
    [HttpGet("roster/summary")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetRosterSummary([FromQuery] TaRosterSummaryQuery q, CancellationToken ct)
        => ApiOk(await _read.GetRosterSummaryAsync(q, ct)); // Kiểm tra đầu vào: TaRosterSummaryQueryValidator

    /// <summary>Tệp tối đa 5 MB (kiểm ở service) + phần bao multipart.</summary>
    private const long ImportRequestBytes = 6 * 1024 * 1024;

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
