using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.EOffice.Documents;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Văn phòng số — Văn thư: thiết lập (EO-02). Loại văn bản dùng chung toàn SHD; sổ văn bản theo pháp nhân.
/// Policy trên từng action là cổng ngoài; service kiểm lại <c>eoffice.setting.manage</c> tại đúng pháp nhân (hoặc toàn hệ thống với loại văn bản),
/// SP đọc sổ lọc theo quyền trong SQL.
/// </summary>
[Route("api/v1/eoffice/documents")]
[Authorize]
public class EOfficeDocumentSetupController : ApiControllerBase
{
    private const string SettingPolicy = "Permission:eoffice.setting.manage";

    private readonly IDocumentSetupService _setup;

    public EOfficeDocumentSetupController(IDocumentSetupService setup) => _setup = setup;

    // ---------------------------------------------------------------- ô chọn cho form văn bản
    /// <summary>Loại văn bản đang dùng.</summary>
    [HttpGet("types")]
    [RequireAnyPermission("eoffice.incoming_doc.view", "eoffice.outgoing_doc.view", "eoffice.setting.manage")]
    public async Task<IActionResult> GetTypes(CancellationToken ct) => ApiOk(await _setup.GetTypesAsync(false, ct));

    /// <summary>Sổ đang dùng ở các pháp nhân người dùng vào sổ, soạn hoặc cấp số văn bản.</summary>
    [HttpGet("books")]
    [RequireAnyPermission("eoffice.incoming_doc.create", "eoffice.outgoing_doc.create", "eoffice.outgoing_doc.manage")]
    public async Task<IActionResult> GetBooks([FromQuery] Guid? legalEntityId, CancellationToken ct)
        => ApiOk(await _setup.GetBooksAsync(false, false, legalEntityId, ct));

    // ---------------------------------------------------------------- Thiết lập: loại văn bản
    [HttpGet("settings/types")]
    [Authorize(Policy = SettingPolicy)]
    public async Task<IActionResult> GetAllTypes(CancellationToken ct) => ApiOk(await _setup.GetTypesAsync(true, ct));

    [HttpPost("settings/types")]
    [Authorize(Policy = SettingPolicy)]
    public async Task<IActionResult> CreateType([FromBody] SaveDocumentTypeRequest request, CancellationToken ct)
        => FromResult(await _setup.CreateTypeAsync(request, ct));

    [HttpPut("settings/types/{id:guid}")]
    [Authorize(Policy = SettingPolicy)]
    public async Task<IActionResult> UpdateType(Guid id, [FromBody] SaveDocumentTypeRequest request, CancellationToken ct)
        => FromResult(await _setup.UpdateTypeAsync(id, request, ct));

    // ---------------------------------------------------------------- Thiết lập: sổ văn bản
    [HttpGet("settings/books")]
    [Authorize(Policy = SettingPolicy)]
    public async Task<IActionResult> GetManagedBooks([FromQuery] Guid? legalEntityId, CancellationToken ct)
        => ApiOk(await _setup.GetBooksAsync(true, true, legalEntityId, ct));

    [HttpPost("settings/books")]
    [Authorize(Policy = SettingPolicy)]
    public async Task<IActionResult> CreateBook([FromBody] SaveDocumentBookRequest request, CancellationToken ct)
        => FromResult(await _setup.CreateBookAsync(request, ct));

    [HttpPut("settings/books/{id:guid}")]
    [Authorize(Policy = SettingPolicy)]
    public async Task<IActionResult> UpdateBook(Guid id, [FromBody] SaveDocumentBookRequest request, CancellationToken ct)
        => FromResult(await _setup.UpdateBookAsync(id, request, ct));

    /// <summary>Tạo các sổ mặc định còn thiếu cho pháp nhân (pháp nhân tạo sau khi có Văn thư).</summary>
    [HttpPost("settings/books/defaults")]
    [Authorize(Policy = SettingPolicy)]
    public async Task<IActionResult> CreateDefaultBooks([FromQuery] Guid legalEntityId, CancellationToken ct)
        => FromResult(await _setup.CreateDefaultBooksAsync(legalEntityId, ct));
}
