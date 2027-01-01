using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.EOffice.DTOs;
using ShdOneErp.Application.Modules.EOffice.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Văn phòng số — Thiết lập chung (EO-01): mã viết tắt đơn vị và khung giờ đặt phòng theo pháp nhân.
/// Phạm vi pháp nhân được kiểm tra ở SP (đọc) và service (ghi).
/// </summary>
[Route("api/v1/eoffice/settings")]
[Authorize]
public class EOfficeSettingsController : ApiControllerBase
{
    private const string ManagePolicy = "Permission:eoffice.setting.manage";

    private readonly IEOfficeSettingReadService _read;
    private readonly IEOfficeSettingWriteService _write;

    public EOfficeSettingsController(IEOfficeSettingReadService read, IEOfficeSettingWriteService write)
    {
        _read = read;
        _write = write;
    }

    [HttpGet("legal-entities")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> GetLegalEntitySettings(CancellationToken ct) => ApiOk(await _read.GetLegalEntitySettingsAsync(ct));

    [HttpPut("legal-entities/{legalEntityId:guid}")]
    [Authorize(Policy = ManagePolicy)]
    public async Task<IActionResult> SaveLegalEntitySetting(Guid legalEntityId, [FromBody] SaveEOfficeLegalEntitySettingRequest request,
        CancellationToken ct)
        => FromResult(await _write.SaveLegalEntitySettingAsync(legalEntityId, request, ct));
}
