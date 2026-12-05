using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Log chấm công (TA_CORE_SPEC_V1 §3.3, §7 — Log, gói TA-2): hồ sơ chấm công của nhân viên; danh sách log, HR thêm log
/// bằng tay, hủy (void) log. Sửa hồ sơ dùng quyền <c>ta.log.create</c> (Q-PERM-1, TBD – default applied: chưa có mã quyền riêng).
/// </summary>
[Route("api/v1/ta/logs")]
[Authorize]
public class TaLogsController : ApiControllerBase
{
    private const string ViewPolicy = "Permission:ta.log.view";
    private const string CreatePolicy = "Permission:ta.log.create";
    private const string DeletePolicy = "Permission:ta.log.delete";
    /// <summary>Rule 40: quyền nhập độc lập — có view / create / delete mà không có import thì không nhập được.</summary>
    private const string ImportPolicy = "Permission:ta.log.import";

    private readonly ITaLogsReadService _read;
    private readonly ITaLogsProfileWriteService _profiles;
    private readonly ITaLogsWriteService _logs;
    private readonly ITaLogsImportService _import;

    public TaLogsController(ITaLogsReadService read, ITaLogsProfileWriteService profiles, ITaLogsWriteService logs, ITaLogsImportService import)
    {
        _read = read;
        _profiles = profiles;
        _logs = logs;
        _import = import;
    }

    // ---------------------------------------------------------------- Hồ sơ chấm công

    /// <summary>Mỗi dòng một nhân viên (kể cả nhân viên chưa có hồ sơ) trong các pháp nhân người dùng được xem.</summary>
    [HttpGet("profiles")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetProfiles([FromQuery] TaEmployeeTimeProfileQuery q, CancellationToken ct)
        => ApiOk(await _read.GetProfilesAsync(q, ct)); // Kiểm tra đầu vào: TaEmployeeTimeProfileQueryValidator

    /// <summary>Lưu hồ sơ chấm công của một nhân viên; lần lưu đầu tiên tạo hồ sơ.</summary>
    [HttpPut("profiles/{employeeId:guid}")]
    [Authorize(Policy = CreatePolicy)]
    public async Task<IActionResult> SaveProfile(Guid employeeId, [FromBody] SaveTaEmployeeTimeProfileRequest r, CancellationToken ct)
        => FromResult(await _profiles.SaveAsync(employeeId, r, ct));

    // ---------------------------------------------------------------- Log chấm công

    /// <summary>Log chấm công (kể cả log đã hủy) trong các pháp nhân người dùng được xem, mới nhất trước.</summary>
    [HttpGet]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetLogs([FromQuery] TaAttendanceLogQuery q, CancellationToken ct)
        => ApiOk(await _read.GetLogsAsync(q, ct)); // Kiểm tra đầu vào: TaAttendanceLogQueryValidator

    /// <summary>HR thêm một log bằng tay (nguồn "Manual"). Trùng log còn hiệu lực cùng nhân viên, cùng phút → 409 <c>DUPLICATE_LOG</c>.</summary>
    [HttpPost]
    [Authorize(Policy = CreatePolicy)]
    public async Task<IActionResult> AddLog([FromBody] AddTaManualLogRequest r, CancellationToken ct)
    {
        var result = await _logs.AddManualAsync(r, ct);
        // Trùng log là xung đột với dữ liệu đang có (409), không phải dữ liệu nhập sai dạng (400).
        return result.ErrorCode == "DUPLICATE_LOG"
            ? ApiError(result.ErrorCode, result.Message ?? "Log chấm công bị trùng.", StatusCodes.Status409Conflict)
            : FromResult(result);
    }

    /// <summary>Hủy (void) một log kèm lý do. Log không bị xóa; đã hủy trước đó → 409 <c>CONCURRENCY_CONFLICT</c>.</summary>
    [HttpPost("{id:guid}/void")]
    [Authorize(Policy = DeletePolicy)]
    public async Task<IActionResult> VoidLog(Guid id, [FromBody] VoidTaAttendanceLogRequest r, CancellationToken ct)
        => FromResult(await _logs.VoidAsync(id, r, ct));

    // ---------------------------------------------------------------- Nhập log từ tệp (T06) — quyền ta.log.import

    /// <summary>File mẫu .xlsx: sheet nhập (mã chấm công, thời gian) + hướng dẫn.</summary>
    [HttpGet("import/template")]
    [Authorize(Policy = ImportPolicy)]
    public async Task<IActionResult> ImportTemplate(CancellationToken ct)
    {
        var result = await _import.TemplateAsync(ct);
        return result.Success ? File(result.Data!.Content, result.Data.ContentType, result.Data.FileName) : FromResult(result);
    }

    /// <summary>Đọc tệp và xét từng dòng theo mã chấm công của pháp nhân đã chọn; không ghi gì.</summary>
    [HttpPost("import/preview")]
    [Authorize(Policy = ImportPolicy)]
    [RequestSizeLimit(ImportRequestBytes)]
    public async Task<IActionResult> ImportPreview(IFormFile? file, [FromForm] Guid legalEntityId, CancellationToken ct)
        => file is null || file.Length == 0
            ? ApiError("INVALID_FILE", "Không có tệp nào được tải lên.")
            : FromResult(await _import.PreviewAsync(new FormFileUpload(file), legalEntityId, ct));

    /// <summary>
    /// Lưu chính tệp đã xem trước: xét lại toàn bộ, ghi một đợt nhập và các log nhận được; dòng không nhận được bị bỏ qua.
    /// Không còn dòng nào nhập được (tệp đã nhập rồi) → 400 <c>NOTHING_TO_IMPORT</c>.
    /// </summary>
    [HttpPost("import/commit")]
    [Authorize(Policy = ImportPolicy)]
    [RequestSizeLimit(ImportRequestBytes)]
    public async Task<IActionResult> ImportCommit(IFormFile? file, [FromForm] Guid legalEntityId, CancellationToken ct)
        => file is null || file.Length == 0
            ? ApiError("INVALID_FILE", "Không có tệp nào được tải lên.")
            : FromResult(await _import.CommitAsync(new FormFileUpload(file), legalEntityId, ct));

    /// <summary>Lịch sử nhập log trong các pháp nhân người dùng được nhập, mới nhất trước.</summary>
    [HttpGet("import/batches")]
    [Authorize(Policy = ImportPolicy)]
    public async Task<IActionResult> GetImportBatches([FromQuery] TaLogImportBatchQuery q, CancellationToken ct)
        => ApiOk(await _read.GetImportBatchesAsync(q, ct));

    /// <summary>Tệp tối đa 5 MB (kiểm ở service) + phần bao multipart.</summary>
    private const long ImportRequestBytes = 6 * 1024 * 1024;

    private sealed class FormFileUpload : ShdOneErp.Application.Modules.Hrm.Legal.IUploadedFile
    {
        private readonly IFormFile _file;
        public FormFileUpload(IFormFile file) => _file = file;
        public string FileName => _file.FileName;
        public string ContentType => string.IsNullOrWhiteSpace(_file.ContentType) ? "application/octet-stream" : _file.ContentType;
        public long Length => _file.Length;
        public Stream OpenReadStream() => _file.OpenReadStream();
    }
}
