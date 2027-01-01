using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.EOffice.Calendar;
using ShdOneErp.Application.Modules.EOffice.Files;

namespace ShdOneErp.Api.Controllers;

/// <summary>
/// Văn phòng số — Lịch công tác (EO-09..EO-11). Policy trên từng action là cổng ngoài; service kiểm lại quyền tại pháp nhân
/// của sự kiện / phòng, mức xem (Full / Limited / Busy) tính ở SQL. Trùng phòng trả 409 <c>CALENDAR_ROOM_CONFLICT</c>.
/// </summary>
[Route("api/v1/eoffice/calendar")]
[Authorize]
public class EOfficeCalendarController : EOfficeAttachmentControllerBase
{
    private const string ViewPolicy = "Permission:eoffice.meeting.view";
    private const string CreatePolicy = "Permission:eoffice.meeting.create";
    private const string RoomPolicy = "Permission:eoffice.meeting_room.manage";
    private const string SettingPolicy = "Permission:eoffice.setting.manage";
    private const string Files_ = CalendarService.AttachmentOwnerType;

    private readonly ICalendarService _calendar;

    public EOfficeCalendarController(ICalendarService calendar, IEOfficeFileService files) : base(files) => _calendar = calendar;

    // ---------------------------------------------------------------- EO-09 loại sự kiện
    [HttpGet("event-types")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetEventTypes(CancellationToken ct) => ApiOk(await _calendar.GetEventTypesAsync(false, ct));

    [HttpGet("settings/event-types")]
    [Authorize(Policy = SettingPolicy)]
    public async Task<IActionResult> GetAllEventTypes(CancellationToken ct) => ApiOk(await _calendar.GetEventTypesAsync(true, ct));

    [HttpPost("settings/event-types")]
    [Authorize(Policy = SettingPolicy)]
    public async Task<IActionResult> CreateEventType([FromBody] SaveCalendarEventTypeRequest request, CancellationToken ct)
        => FromResult(await _calendar.CreateEventTypeAsync(request, ct));

    [HttpPut("settings/event-types/{id:guid}")]
    [Authorize(Policy = SettingPolicy)]
    public async Task<IActionResult> UpdateEventType(Guid id, [FromBody] SaveCalendarEventTypeRequest request, CancellationToken ct)
        => FromResult(await _calendar.UpdateEventTypeAsync(id, request, ct));

    // ---------------------------------------------------------------- EO-09 phòng
    /// <summary>Phòng đang hoạt động người xem được chọn (mọi pháp nhân người xem có quyền xem lịch).</summary>
    [HttpGet("rooms")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetRooms([FromQuery] Guid? legalEntityId, CancellationToken ct)
        => ApiOk(await _calendar.GetRoomsAsync(false, false, legalEntityId, ct));

    [HttpGet("settings/rooms")]
    [Authorize(Policy = RoomPolicy)]
    public async Task<IActionResult> GetManagedRooms([FromQuery] Guid? legalEntityId, CancellationToken ct)
        => ApiOk(await _calendar.GetRoomsAsync(true, true, legalEntityId, ct));

    [HttpPost("settings/rooms")]
    [Authorize(Policy = RoomPolicy)]
    public async Task<IActionResult> CreateRoom([FromBody] SaveMeetingRoomRequest request, CancellationToken ct)
        => FromResult(await _calendar.CreateRoomAsync(request, ct));

    [HttpPut("settings/rooms/{id:guid}")]
    [Authorize(Policy = RoomPolicy)]
    public async Task<IActionResult> UpdateRoom(Guid id, [FromBody] SaveMeetingRoomRequest request, CancellationToken ct)
        => FromResult(await _calendar.UpdateRoomAsync(id, request, ct));

    // ---------------------------------------------------------------- Ô chọn
    /// <summary>
    /// Pháp nhân thêm lịch được (ô "Đơn vị" của form). Cổng ngoài là quyền xem vì người được ủy quyền không cần quyền thêm lịch riêng (LCT-14):
    /// SP tính theo quyền eoffice.meeting.create của người gọi, hoặc của <paramref name="onBehalfOfUserId"/> khi có ủy quyền đang hiệu lực.
    /// </summary>
    [HttpGet("legal-entity-options")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetLegalEntityOptions([FromQuery] Guid? onBehalfOfUserId, CancellationToken ct)
        => ApiOk(await _calendar.GetLegalEntityOptionsAsync(false, onBehalfOfUserId, ct));

    /// <summary>Pháp nhân người gọi thiết lập phòng được (ô "Pháp nhân" của màn thiết lập phòng).</summary>
    [HttpGet("settings/room-legal-entities")]
    [Authorize(Policy = RoomPolicy)]
    public async Task<IActionResult> GetRoomLegalEntities(CancellationToken ct) => ApiOk(await _calendar.GetLegalEntityOptionsAsync(true, null, ct));

    [HttpGet("org-units")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetOrgUnits(CancellationToken ct) => ApiOk(await _calendar.GetOrgUnitsAsync(ct));

    [HttpGet("user-candidates")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> SearchUsers([FromQuery] string? search, [FromQuery] Guid? orgUnitId, CancellationToken ct)
        => ApiOk(await _calendar.SearchUsersAsync(search, orgUnitId, ct));

    // ---------------------------------------------------------------- EO-11 xem
    [HttpGet("events")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetRange([FromQuery] CalendarRangeQuery query, CancellationToken ct)
        => Respond(await _calendar.GetRangeAsync(query, ct));

    [HttpGet("events/{id:guid}")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> GetEvent(Guid id, CancellationToken ct) => Respond(await _calendar.GetEventAsync(id, ct));

    // ---------------------------------------------------------------- EO-10 kiểm tra, thêm, sửa, hủy, trả lời
    /// <summary>Cổng ngoài là quyền xem: người được ủy quyền kiểm tra khi tạo thay; service kiểm quyền thêm của người gọi hoặc người ủy quyền.</summary>
    [HttpPost("events/check")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> Check([FromBody] CalendarCheckRequest request, CancellationToken ct) => Respond(await _calendar.CheckAsync(request, ct));

    /// <summary>Cổng ngoài là quyền xem: người được ủy quyền tạo thay (LCT-14); service kiểm eoffice.meeting.create của người gọi hoặc người ủy quyền.</summary>
    [HttpPost("events")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> CreateEvent([FromBody] SaveCalendarEventRequest request, CancellationToken ct)
        => Respond(await _calendar.CreateEventAsync(request, ct));

    /// <summary>Chủ trì / người tạo (cần eoffice.meeting.edit) hoặc người quản lý (eoffice.meeting.manage): service phân biệt.</summary>
    [HttpPut("events/{id:guid}")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> UpdateEvent(Guid id, [FromBody] SaveCalendarEventRequest request, CancellationToken ct)
        => Respond(await _calendar.UpdateEventAsync(id, request, ct));

    [HttpPost("events/{id:guid}/cancel")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> CancelEvent(Guid id, [FromBody] CalendarCancelRequest request, CancellationToken ct)
        => Respond(await _calendar.CancelEventAsync(id, request, ct));

    /// <summary>Người được mời trả lời: cần quyền xem lịch (ở bất kỳ pháp nhân nào) để vào được màn Lịch; dịch vụ chỉ cho người có tên trong danh sách mời.</summary>
    [HttpPost("events/{id:guid}/respond")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> RespondToEvent(Guid id, [FromBody] CalendarRespondRequest request, CancellationToken ct)
        => Respond(await _calendar.RespondAsync(id, request, ct));

    /// <summary>
    /// Điểm danh (LCT-17): người tham gia tự điểm danh, chủ trì / người đổi được sự kiện điểm danh hộ. Cổng ngoài là quyền xem;
    /// dịch vụ kiểm danh sách tham gia, khung giờ điểm danh và quyền điểm danh hộ.
    /// </summary>
    [HttpPost("events/{id:guid}/attendance")]
    [Authorize(Policy = ViewPolicy)]
    public async Task<IActionResult> SetAttendance(Guid id, [FromBody] CalendarAttendanceRequest request, CancellationToken ct)
        => Respond(await _calendar.SetAttendanceAsync(id, request, ct));

    // ---------------------------------------------------------------- Tệp của sự kiện (EO-M1)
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
    [Authorize(Policy = ViewPolicy)]
    public Task<IActionResult> MediaTokens([FromBody] IssueEOfficeMediaTokensRequest request, CancellationToken ct) => MediaTokensCore(Files_, request, ct);

    [HttpGet("attachments/{attachmentId:guid}/content")]
    [Authorize(Policy = ViewPolicy)]
    public Task<IActionResult> FileContent(Guid attachmentId, [FromQuery] EOfficeFileVariant variant = EOfficeFileVariant.Original,
        [FromQuery] bool download = false, CancellationToken ct = default)
        => ContentCore(Files_, attachmentId, variant, download, ct);

    private static bool IsBookingConflict(string? code)
        => code is CalendarService.RoomConflictCode or CalendarService.SeriesConflictCode;

    // Trùng phòng (kể cả các lần của chuỗi lặp, kèm danh sách trong errors) là xung đột (409) như ghi đồng thời; mã còn lại theo bảng chung của ApiControllerBase.
    private IActionResult Respond(Result result)
        => !result.Success && IsBookingConflict(result.ErrorCode)
            ? ApiError(result.ErrorCode!, result.Message ?? string.Empty, StatusCodes.Status409Conflict, result.Details)
            : FromResult(result);

    private IActionResult Respond<T>(Result<T> result)
        => !result.Success && IsBookingConflict(result.ErrorCode)
            ? ApiError(result.ErrorCode!, result.Message ?? string.Empty, StatusCodes.Status409Conflict, result.Details)
            : FromResult(result);
}
