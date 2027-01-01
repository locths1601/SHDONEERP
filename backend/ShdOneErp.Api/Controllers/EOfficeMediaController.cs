using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Modules.EOffice.Files;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Xem tệp đính kèm Văn phòng số bằng mã xem ngắn hạn (ADR-014). Thẻ ảnh / video / khung PDF của trình duyệt không gửi
/// được header Authorization, nên URL mang mã xem do endpoint có kiểm quyền của lane cấp (vd. Bảng tin). Mã gắn với một người
/// và một tệp; mỗi yêu cầu (kể cả từng đoạn Range của video) kiểm lại người đó còn được xem tệp không.
/// </summary>
[Route("api/v1/eoffice/media")]
[AllowAnonymous]
public class EOfficeMediaController : EOfficeAttachmentControllerBase
{
    public EOfficeMediaController(IEOfficeFileService files) : base(files) { }

    /// <summary>Mã sai, hết hạn, hoặc người được cấp không còn được xem tệp: 404, cùng một phản hồi.</summary>
    [HttpGet("{token}")]
    public async Task<IActionResult> Content(string token, [FromQuery] EOfficeFileVariant variant = EOfficeFileVariant.Original,
        [FromQuery] bool download = false, CancellationToken ct = default)
        => FileResultCore(await Files.OpenWithMediaTokenAsync(token, variant, ct), download);
}
