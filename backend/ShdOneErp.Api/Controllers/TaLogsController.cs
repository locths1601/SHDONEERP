using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Log chấm công (TA_CORE_SPEC_V1 §3.3, §7 — Log, gói TA-2). Hiện có: hồ sơ chấm công của nhân viên.
/// Sửa hồ sơ dùng quyền <c>ta.log.create</c> (Q-PERM-1, TBD – default applied: chưa có mã quyền riêng).
/// </summary>
[Route("api/v1/ta/logs")]
[Authorize]
public class TaLogsController : ApiControllerBase
{
    private const string ViewPolicy = "Permission:ta.log.view";
    private const string CreatePolicy = "Permission:ta.log.create";

    private readonly ITaLogsReadService _read;
    private readonly ITaLogsProfileWriteService _profiles;

    public TaLogsController(ITaLogsReadService read, ITaLogsProfileWriteService profiles)
    {
        _read = read;
        _profiles = profiles;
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
}
