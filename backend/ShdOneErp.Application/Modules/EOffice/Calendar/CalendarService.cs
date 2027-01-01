using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Common.Scheduling;
using ShdOneErp.Application.Modules.EOffice.Files;
using ShdOneErp.Application.Modules.EOffice.Shared;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.EOffice;
using ShdOneErp.Domain.Events;

namespace ShdOneErp.Application.Modules.EOffice.Calendar;

/// <summary>
/// Lịch công tác (EO-09..EO-11). Ghi qua EF Core, đọc qua SP (<see cref="ICalendarReader"/>). Policy của endpoint chỉ là cổng ngoài:
/// mỗi thao tác kiểm lại quyền tại pháp nhân của sự kiện / phòng. Mức xem (Full / Limited / Busy) tính ở SQL (fn_EOffice_Calendar_Access).
/// Trùng phòng: kiểm trước bằng SP để báo lỗi rõ, và unique (phòng, ô 5 phút) ở DB chặn hai người lưu cùng lúc (LCT-05).
/// Trùng người tham gia chỉ là cảnh báo (LCT-06).
/// </summary>
public sealed class CalendarService : ICalendarService
{
    public const string AttachmentOwnerType = "CalendarEvent";
    public const string RoomConflictCode = "CALENDAR_ROOM_CONFLICT";
    public const int MaxAttachments = 20;
    public const int MaxRangeDays = 62;
    public const int SuggestionCount = 3;
    public const int SuggestionSearchDays = 7;
    public const int SuggestionStepMinutes = 15;
    public static readonly TimeZoneInfo BusinessTimeZone = CalendarSnapshot.ResolveTimeZone("SE Asia Standard Time");

    private const string NotFoundMessage = "Không tìm thấy sự kiện hoặc bạn không có quyền xem.";
    private const string RoomConflictMessage = "Phòng đã có người đặt trong khung giờ này. Chọn giờ khác hoặc phòng khác.";

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly ICalendarReader _reader;
    private readonly IEOfficeAttachmentLinker _attachments;
    private readonly IEOfficeFileReader _files;

    public CalendarService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions, ICalendarReader reader,
        IEOfficeAttachmentLinker attachments, IEOfficeFileReader files)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
        _reader = reader;
        _attachments = attachments;
        _files = files;
    }

    /// <summary>Thời điểm hiện tại; test thay được để kiểm gợi ý khung giờ.</summary>
    public Func<DateTime> UtcNow { get; set; } = () => DateTime.UtcNow;

    private Task<bool> HasAsync(string code, Guid? legalEntityId, CancellationToken ct)
        => EOfficePermissions.HasAsync(_permissions, _currentUser.UserId, code, legalEntityId, ct);

    /// <summary>Quyền của một người khác (người ủy quyền) — người được ủy quyền làm thay trong phạm vi quyền của người ủy quyền (LCT-14).</summary>
    private Task<bool> HasForAsync(Guid userId, string code, Guid legalEntityId, CancellationToken ct)
        => EOfficePermissions.HasAsync(_permissions, userId, code, legalEntityId, ct);

    /// <summary>
    /// Người được tính quyền thêm lịch: chính người gọi, hoặc người ủy quyền khi tạo thay (cần ủy quyền đang hiệu lực, LCT-14).
    /// Khi kiểm tra cho một sự kiện đã có (<paramref name="existingEventId"/>), chỉ cần quyền đổi / hủy sự kiện đó — không xét quyền thêm.
    /// </summary>
    private async Task<Result<Guid>> CreatorForAsync(Guid me, Guid? onBehalfOfUserId, Guid legalEntityId, Guid? existingEventId, CancellationToken ct)
    {
        if (legalEntityId == Guid.Empty) return Result<Guid>.Fail("FORBIDDEN", $"Bạn không có quyền {EOfficePermissions.MeetingCreate} tại pháp nhân này.");
        if (existingEventId is { } eventId)
        {
            var entity = await _context.EOfficeCalendarEvents.AsNoTracking().FirstOrDefaultAsync(e => e.Id == eventId, ct);
            var editable = await EnsureCanEditAsync(entity, me, ct);
            return editable.Success ? Result<Guid>.Ok(entity!.HostUserId) : Result<Guid>.Fail(editable.ErrorCode!, editable.Message!);
        }
        if (onBehalfOfUserId is { } principal && principal != Guid.Empty && principal != me)
        {
            if (!await IsActiveDelegateAsync(principal, me, ct))
                return Result<Guid>.Fail("FORBIDDEN", "Bạn không được ủy quyền tạo lịch thay người này, hoặc ủy quyền đã bị thu hồi.");
            return await HasForAsync(principal, EOfficePermissions.MeetingCreate, legalEntityId, ct)
                ? Result<Guid>.Ok(principal)
                : Result<Guid>.Fail("FORBIDDEN", $"Người ủy quyền không có quyền {EOfficePermissions.MeetingCreate} tại pháp nhân này.");
        }
        return await HasAsync(EOfficePermissions.MeetingCreate, legalEntityId, ct)
            ? Result<Guid>.Ok(me)
            : Result<Guid>.Fail("FORBIDDEN", $"Bạn không có quyền {EOfficePermissions.MeetingCreate} tại pháp nhân này.");
    }

    private Task<bool> IsActiveDelegateAsync(Guid principalUserId, Guid delegateUserId, CancellationToken ct)
        => _context.EOfficeCalendarDelegations.AnyAsync(d => d.PrincipalUserId == principalUserId && d.DelegateUserId == delegateUserId
                                                             && d.RevokedAtUtc == null, ct);

    private static Result Forbidden(string code) => Result.Fail("FORBIDDEN", $"Bạn không có quyền {code} tại pháp nhân này.");
    private static Result NotFound() => Result.Fail("NOT_FOUND", NotFoundMessage);
    private static Result Unauthenticated() => Result.Fail("UNAUTHORIZED", "Bạn chưa đăng nhập.");

    // =====================================================================
    // EO-09 — loại sự kiện (dùng chung toàn SHD, quyền eoffice.setting.manage toàn hệ thống)
    // =====================================================================

    public Task<IReadOnlyList<CalendarEventTypeDto>> GetEventTypesAsync(bool includeInactive, CancellationToken ct = default)
        => _reader.GetEventTypesAsync(includeInactive, ct);

    public async Task<Result<Guid>> CreateEventTypeAsync(SaveCalendarEventTypeRequest request, CancellationToken ct = default)
    {
        if (!await HasAsync(EOfficePermissions.SettingManage, null, ct))
            return Result<Guid>.Fail("FORBIDDEN", "Loại sự kiện dùng chung toàn hệ thống: cần quyền eoffice.setting.manage ở phạm vi toàn hệ thống.");

        return await Guard(async () =>
        {
            var type = new EOfficeCalendarEventType(request.Code, request.ToValues());
            if (await _context.EOfficeCalendarEventTypes.AnyAsync(t => t.Code == type.Code, ct))
                return Result<Guid>.Fail("DUPLICATE_CODE", $"Mã loại {type.Code} đã tồn tại.");
            if (!type.IsActive && !await _context.EOfficeCalendarEventTypes.AnyAsync(t => t.IsActive, ct))
                return Result<Guid>.Fail("CALENDAR_LAST_ACTIVE_TYPE", "Phải còn ít nhất một loại sự kiện đang dùng.");
            _context.EOfficeCalendarEventTypes.Add(type);
            await _context.SaveChangesAsync(ct);
            return Result<Guid>.Ok(type.Id, "Đã thêm loại sự kiện.");
        });
    }

    public async Task<Result> UpdateEventTypeAsync(Guid id, SaveCalendarEventTypeRequest request, CancellationToken ct = default)
    {
        if (!await HasAsync(EOfficePermissions.SettingManage, null, ct))
            return Result.Fail("FORBIDDEN", "Loại sự kiện dùng chung toàn hệ thống: cần quyền eoffice.setting.manage ở phạm vi toàn hệ thống.");
        var type = await _context.EOfficeCalendarEventTypes.FirstOrDefaultAsync(t => t.Id == id, ct);
        if (type == null) return Result.Fail("NOT_FOUND", "Không tìm thấy loại sự kiện.");
        var conflict = EOfficeConcurrency.Check(type.RowVersion, request.RowVersionBase64);
        if (conflict != null) return conflict;
        if (type.IsActive && !request.IsActive && !await _context.EOfficeCalendarEventTypes.AnyAsync(t => t.IsActive && t.Id != id, ct))
            return Result.Fail("CALENDAR_LAST_ACTIVE_TYPE", "Phải còn ít nhất một loại sự kiện đang dùng.");

        return await Guard(async () =>
        {
            // Đổi cờ chỉ áp dụng cho sự kiện tạo hoặc sửa sau đó (SPEC §2.3): sự kiện cũ giữ dữ liệu đã lưu.
            type.Update(request.ToValues());
            await _context.SaveChangesAsync(ct);
            return Result.Ok("Đã lưu loại sự kiện.");
        });
    }

    // =====================================================================
    // EO-09 — phòng họp / khu tiếp khách (quyền eoffice.meeting_room.manage tại pháp nhân của phòng)
    // =====================================================================

    public async Task<IReadOnlyList<MeetingRoomDto>> GetRoomsAsync(bool manageOnly, bool includeInactive, Guid? legalEntityId, CancellationToken ct = default)
        => _currentUser.UserId is { } me
            ? await _reader.GetRoomsAsync(me, manageOnly, includeInactive, legalEntityId, ct)
            : Array.Empty<MeetingRoomDto>();

    public async Task<Result<Guid>> CreateRoomAsync(SaveMeetingRoomRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Fail<Guid>(Unauthenticated());
        if (request.LegalEntityId == Guid.Empty || !await HasAsync(EOfficePermissions.MeetingRoomManage, request.LegalEntityId, ct))
            return Fail<Guid>(Forbidden(EOfficePermissions.MeetingRoomManage));
        if (!await _context.LegalEntities.AnyAsync(x => x.Id == request.LegalEntityId, ct))
            return Result<Guid>.Fail("LEGAL_ENTITY_NOT_FOUND", "Pháp nhân không tồn tại.");

        return await Guard(async () =>
        {
            var room = new EOfficeMeetingRoom(request.LegalEntityId, request.ToValues(), me);
            if (await _context.EOfficeMeetingRooms.AnyAsync(r => r.LegalEntityId == room.LegalEntityId && r.Name == room.Name, ct))
                return Result<Guid>.Fail("DUPLICATE_CODE", $"Pháp nhân đã có phòng tên \"{room.Name}\".");
            _context.EOfficeMeetingRooms.Add(room);
            await _context.SaveChangesAsync(ct);
            return Result<Guid>.Ok(room.Id, "Đã thêm phòng.");
        });
    }

    public async Task<Result> UpdateRoomAsync(Guid id, SaveMeetingRoomRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Unauthenticated();
        var room = await _context.EOfficeMeetingRooms.FirstOrDefaultAsync(r => r.Id == id, ct);
        if (room == null || !await HasAsync(EOfficePermissions.MeetingRoomManage, room.LegalEntityId, ct))
            return Result.Fail("NOT_FOUND", "Không tìm thấy phòng hoặc bạn không có quyền thiết lập phòng tại pháp nhân này.");
        if (request.LegalEntityId != Guid.Empty && request.LegalEntityId != room.LegalEntityId)
            return Result.Fail("CALENDAR_ROOM_LEGAL_ENTITY_LOCKED", "Không đổi được pháp nhân của phòng đã tạo.");
        var conflict = EOfficeConcurrency.Check(room.RowVersion, request.RowVersionBase64);
        if (conflict != null) return conflict;

        return await Guard(async () =>
        {
            var name = (request.Name ?? string.Empty).Trim();
            if (await _context.EOfficeMeetingRooms.AnyAsync(r => r.Id != id && r.LegalEntityId == room.LegalEntityId && r.Name == name, ct))
                return Result.Fail("DUPLICATE_CODE", $"Pháp nhân đã có phòng tên \"{name}\".");
            room.Update(request.ToValues(), me);
            await _context.SaveChangesAsync(ct);
            return Result.Ok("Đã lưu phòng.");
        });
    }

    // =====================================================================
    // Ô chọn của form
    // =====================================================================

    public async Task<IReadOnlyList<CalendarLegalEntityOptionDto>> GetLegalEntityOptionsAsync(bool forRoomManage, Guid? onBehalfOfUserId = null,
        CancellationToken ct = default)
        => _currentUser.UserId is { } me
            ? await _reader.GetLegalEntityOptionsAsync(me, forRoomManage, onBehalfOfUserId, ct)
            : Array.Empty<CalendarLegalEntityOptionDto>();

    public async Task<IReadOnlyList<CalendarOrgUnitDto>> GetOrgUnitsAsync(CancellationToken ct = default)
        => _currentUser.UserId is { } me ? await _reader.GetOrgUnitsAsync(me, ct) : Array.Empty<CalendarOrgUnitDto>();

    public async Task<IReadOnlyList<CalendarUserCandidateDto>> SearchUsersAsync(string? searchTerm, Guid? orgUnitId, CancellationToken ct = default)
        => _currentUser.UserId is { } me ? await _reader.SearchUsersAsync(me, searchTerm, orgUnitId, ct) : Array.Empty<CalendarUserCandidateDto>();

    // =====================================================================
    // EO-11 — xem
    // =====================================================================

    public async Task<Result<IReadOnlyList<CalendarEventListItemDto>>> GetRangeAsync(CalendarRangeQuery query, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Fail<IReadOnlyList<CalendarEventListItemDto>>(Unauthenticated());
        if (!CalendarViews.IsValid(query.View))
            return Result<IReadOnlyList<CalendarEventListItemDto>>.Fail("CALENDAR_INVALID_VIEW", "Chế độ xem không hợp lệ.");
        if (query.ToUtc <= query.FromUtc || (query.ToUtc - query.FromUtc).TotalDays > MaxRangeDays)
            return Result<IReadOnlyList<CalendarEventListItemDto>>.Fail("CALENDAR_INVALID_RANGE", $"Khoảng xem phải từ 1 phút tới {MaxRangeDays} ngày.");
        if (query.View == CalendarViews.Room && query.RoomId is null)
            return Result<IReadOnlyList<CalendarEventListItemDto>>.Fail("CALENDAR_ROOM_REQUIRED", "Chọn phòng để xem lịch phòng.");
        if (query.View == CalendarViews.User && query.UserId is null)
            return Result<IReadOnlyList<CalendarEventListItemDto>>.Fail("CALENDAR_USER_REQUIRED", "Chọn người để xem lịch.");

        query.FromUtc = AsUtc(query.FromUtc);
        query.ToUtc = AsUtc(query.ToUtc);
        return Result<IReadOnlyList<CalendarEventListItemDto>>.Ok(await _reader.GetRangeAsync(me, query, ct));
    }

    public async Task<Result<CalendarEventDto>> GetEventAsync(Guid id, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Fail<CalendarEventDto>(Unauthenticated());
        var dto = await _reader.GetByIdAsync(id, me, ct);
        if (dto == null) return Fail<CalendarEventDto>(NotFound());

        if (dto.AccessLevel == CalendarAccessLevels.Full)
        {
            dto.Attachments = (await _files.GetAttachmentsByOwnerAsync(AttachmentOwnerType, id, ct)).ToList();
            dto.MyResponse = dto.Participants.FirstOrDefault(p => p.UserId == me)?.Response;
            dto.CanEdit = dto.Status == CalendarEventStatuses.Scheduled
                          && (await CanEditAsync(dto.IsHost, dto.IsCreator, dto.CanManage, dto.DelegatorUserId, dto.LegalEntityId, ct)).Allowed;
            if (dto.AttendanceEnabled && dto.Status == CalendarEventStatuses.Scheduled)
            {
                var now = UtcNow();
                var start = AsUtc(dto.StartUtc);
                var opens = start.AddMinutes(-dto.AttendanceOpenMinutes);
                dto.CanCheckIn = now >= opens && now <= AsUtc(dto.EndUtc)
                                 && dto.Participants.Any(p => p.UserId == me) && dto.Attendances.All(a => a.UserId != me);
                dto.CanMarkAttendance = (dto.IsHost || dto.CanEdit) && now >= opens && now <= AsUtc(dto.EndUtc).AddHours(AttendanceMarkGraceHours);
            }
        }
        return Result<CalendarEventDto>.Ok(dto);
    }

    // =====================================================================
    // EO-10 — kiểm tra, thêm, sửa, hủy, trả lời
    // =====================================================================

    public async Task<Result<CalendarCheckResultDto>> CheckAsync(CalendarCheckRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Fail<CalendarCheckResultDto>(Unauthenticated());
        var subject = await CreatorForAsync(me, request.OnBehalfOfUserId, request.LegalEntityId, request.ExcludeEventId, ct);
        if (!subject.Success) return Fail<CalendarCheckResultDto>(subject);

        var users = (request.ParticipantUserIds ?? new List<Guid>()).Append(request.HostUserId ?? subject.Data).Where(id => id != Guid.Empty).Distinct().ToList();
        var result = await EvaluateAsync(me, request.LegalEntityId, AsUtc(request.StartUtc), AsUtc(request.EndUtc), request.IsAllDay, request.RoomId, users,
            Math.Max(0, request.GuestCount), request.ExcludeEventId, withSuggestions: true, ct);
        if (request.Recurrence != null && request.ExcludeEventId == null)
        {
            var series = ExpandSeries(request.Recurrence, AsUtc(request.StartUtc), AsUtc(request.EndUtc));
            if (!series.Success) result.SeriesError = series.Message;
            else
            {
                result.SeriesOccurrences = series.Data!.Occurrences.Count;
                result.SeriesRuleText = series.Data.RuleText;
                result.SeriesConflicts = await SeriesConflictsAsync(me, request.LegalEntityId, series.Data.Occurrences.Skip(1), request.IsAllDay,
                    request.RoomId, Math.Max(0, request.GuestCount), _ => null, ct);
            }
        }
        return Result<CalendarCheckResultDto>.Ok(result);
    }

    public async Task<Result<CalendarSaveResultDto>> CreateEventAsync(SaveCalendarEventRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Fail<CalendarSaveResultDto>(Unauthenticated());

        // Tạo thay (LCT-14): cần ủy quyền đang hiệu lực; quyền thêm lịch xét theo người ủy quyền, không theo người được ủy quyền.
        var subject = await CreatorForAsync(me, request.OnBehalfOfUserId, request.LegalEntityId, null, ct);
        if (!subject.Success) return Fail<CalendarSaveResultDto>(subject);
        Guid? onBehalf = subject.Data == me ? null : subject.Data;
        if (!await _context.LegalEntities.AnyAsync(x => x.Id == request.LegalEntityId, ct))
            return Result<CalendarSaveResultDto>.Fail("LEGAL_ENTITY_NOT_FOUND", "Pháp nhân không tồn tại.");

        var prepared = await PrepareAsync(me, onBehalf ?? me, request.LegalEntityId, request, null, ct);
        if (!prepared.Success) return Fail<CalendarSaveResultDto>(prepared);
        var (type, content, warnings) = prepared.Data!;

        if (request.Recurrence != null) return await CreateSeriesAsync(me, onBehalf, request, type, content, warnings, ct);

        return await Guard(async () =>
        {
            var entity = new EOfficeCalendarEvent(request.LegalEntityId, type, content, me, onBehalf);
            _context.EOfficeCalendarEvents.Add(entity);
            _context.EOfficeCalendarEventLogs.Add(new EOfficeCalendarEventLog(entity.Id, CalendarEventLogActions.Created, me, onBehalf));
            var linked = await LinkAttachmentsAsync(entity, request.AttachmentIds, ct);
            if (!linked.Success) return Fail<CalendarSaveResultDto>(linked);
            await _context.SaveChangesAsync(ct);
            return Result<CalendarSaveResultDto>.Ok(new CalendarSaveResultDto { Id = entity.Id, Warnings = warnings }, "Đã thêm lịch.");
        });
    }

    public async Task<Result<CalendarSaveResultDto>> UpdateEventAsync(Guid id, SaveCalendarEventRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Fail<CalendarSaveResultDto>(Unauthenticated());
        var entity = await LoadAsync(id, ct);
        var editable = await EnsureCanEditAsync(entity, me, ct);
        if (!editable.Success) return Fail<CalendarSaveResultDto>(editable);
        var actingFor = editable.Data;
        if (request.LegalEntityId != Guid.Empty && request.LegalEntityId != entity!.LegalEntityId)
            return Result<CalendarSaveResultDto>.Fail("CALENDAR_LEGAL_ENTITY_LOCKED", "Không đổi được pháp nhân của sự kiện đã tạo.");
        var conflict = EOfficeConcurrency.Check(entity!.RowVersion, request.RowVersionBase64);
        if (conflict != null) return Fail<CalendarSaveResultDto>(conflict);

        var following = request.SeriesScope == CalendarSeriesScopes.Following && entity.SeriesId is { } seriesId
            ? await FollowingAsync(seriesId, entity.StartUtc, ct)
            : null;
        var moving = following?.Select(o => o.Id).Append(entity.Id).ToHashSet();
        var prepared = await PrepareAsync(me, entity.HostUserId, entity.LegalEntityId, request, entity.Id, ct, moving);
        if (!prepared.Success) return Fail<CalendarSaveResultDto>(prepared);
        var (type, content, warnings) = prepared.Data!;

        if (following != null)
            return await UpdateFollowingAsync(me, actingFor, entity, following, moving!, request, type, content, warnings, ct);

        return await Guard(async () =>
        {
            entity.Update(type, content, me);
            _context.EOfficeCalendarEventLogs.Add(new EOfficeCalendarEventLog(entity.Id, CalendarEventLogActions.Updated, me, actingFor));
            var linked = await LinkAttachmentsAsync(entity, request.AttachmentIds, ct);
            if (!linked.Success) return Fail<CalendarSaveResultDto>(linked);
            await _context.SaveChangesAsync(ct);
            return Result<CalendarSaveResultDto>.Ok(new CalendarSaveResultDto { Id = entity.Id, Warnings = warnings }, "Đã lưu lịch.");
        });
    }

    public async Task<Result> CancelEventAsync(Guid id, CalendarCancelRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Unauthenticated();
        var entity = await LoadAsync(id, ct);
        var editable = await EnsureCanEditAsync(entity, me, ct);
        if (!editable.Success) return Fail(editable);
        var conflict = EOfficeConcurrency.Check(entity!.RowVersion, request.RowVersionBase64);
        if (conflict != null) return conflict;

        return await Guard(async () =>
        {
            entity.Cancel(request.Reason, me);
            _context.EOfficeCalendarEventLogs.Add(new EOfficeCalendarEventLog(entity.Id, CalendarEventLogActions.Cancelled, me, editable.Data));
            if (request.SeriesScope == CalendarSeriesScopes.Following && entity.SeriesId is { } seriesId)
            {
                var following = await FollowingAsync(seriesId, entity.StartUtc, ct);
                foreach (var occ in following)
                {
                    occ.Cancel(request.Reason, me);
                    occ.ClearDomainEvents();
                    _context.EOfficeCalendarEventLogs.Add(new EOfficeCalendarEventLog(occ.Id, CalendarEventLogActions.Cancelled, me, editable.Data));
                }
                if (following.Count > 0)
                    ReplaceLeaderEvent(entity, $"{CalendarNotificationHandler.TimeText(entity)} và {following.Count} lần sau");
                await _context.SaveChangesAsync(ct);
                return Result.Ok($"Đã hủy {following.Count + 1} lần của chuỗi lịch.");
            }
            await _context.SaveChangesAsync(ct);
            return Result.Ok("Đã hủy lịch.");
        });
    }

    public async Task<Result> RespondAsync(Guid id, CalendarRespondRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Unauthenticated();
        var entity = await _context.EOfficeCalendarEvents.Include(e => e.Participants).FirstOrDefaultAsync(e => e.Id == id, ct);
        if (entity == null || entity.Participants.All(p => p.UserId != me)) return NotFound();

        return await Guard(async () =>
        {
            entity.Respond(me, request.Response);
            await _context.SaveChangesAsync(ct);
            return Result.Ok("Đã gửi trả lời.");
        });
    }

    // =====================================================================
    // Lặp lại (LCT-07)
    // =====================================================================

    private sealed record SeriesPlan(CalendarRecurrenceRule Rule, string RuleText, List<(DateTime StartUtc, DateTime EndUtc)> Occurrences);

    /// <summary>Trải quy tắc lặp thành các lần (UTC), giữ giờ trong ngày theo giờ Việt Nam. Chỉ áp dụng cho sự kiện trong một ngày.</summary>
    private static Result<SeriesPlan> ExpandSeries(CalendarRecurrenceRequest r, DateTime startUtc, DateTime endUtc)
    {
        if (endUtc <= startUtc || LocalDate(startUtc) != LocalDate(endUtc.AddTicks(-1)))
            return Result<SeriesPlan>.Fail("CALENDAR_INVALID_RECURRENCE", "Lặp lại chỉ áp dụng cho sự kiện trong một ngày.");
        var rule = new CalendarRecurrenceRule(r.Frequency, r.Interval, r.WeekDays ?? new List<int>(), r.UntilDate?.Date, r.Count);
        try
        {
            var duration = endUtc - startUtc;
            var occurrences = CalendarRecurrence.Expand(ToLocal(startUtc), rule).Select(local => ToUtc(local)).Select(s => (s, s + duration)).ToList();
            return Result<SeriesPlan>.Ok(new SeriesPlan(rule, CalendarRecurrence.Describe(rule, ToLocal(startUtc).Date, occurrences.Count), occurrences));
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result<SeriesPlan>.Fail(ex.Code, ex.Message);
        }
    }

    /// <summary>Các lần không lưu được (lỗi khung giờ / phòng, trùng phòng). Trùng người tham gia chỉ cảnh báo nên không tính.</summary>
    private async Task<List<CalendarSeriesConflictDto>> SeriesConflictsAsync(Guid me, Guid legalEntityId, IEnumerable<(DateTime StartUtc, DateTime EndUtc)> occurrences,
        bool isAllDay, Guid? roomId, int guestHeadcount, Func<DateTime, Guid?> excludeFor, CancellationToken ct,
        IReadOnlySet<Guid>? movingEventIds = null)
    {
        var conflicts = new List<CalendarSeriesConflictDto>();
        foreach (var (s, e) in occurrences)
        {
            var check = await EvaluateAsync(me, legalEntityId, s, e, isAllDay, roomId, Array.Empty<Guid>(), guestHeadcount, excludeFor(s),
                withSuggestions: false, ct, movingEventIds);
            var reason = check.Errors.FirstOrDefault() ?? (check.RoomConflicts.Count > 0 ? "Phòng đã có người đặt." : null);
            if (reason != null) conflicts.Add(new CalendarSeriesConflictDto { StartUtc = s, EndUtc = e, Reason = reason });
        }
        return conflicts;
    }

    private static Result<T> SeriesConflictFail<T>(IReadOnlyList<CalendarSeriesConflictDto> conflicts, string message)
        => Result<T>.Fail(SeriesConflictCode, message,
            conflicts.Select(c => new ErrorDetail(c.StartUtc.ToString("O"), $"{ToLocal(c.StartUtc):dd/MM/yyyy HH:mm}: {c.Reason}")).ToList());

    public const string SeriesConflictCode = "CALENDAR_SERIES_CONFLICT";

    private async Task<Result<CalendarSaveResultDto>> CreateSeriesAsync(Guid me, Guid? onBehalf, SaveCalendarEventRequest request,
        EOfficeCalendarEventType type, CalendarEventContent content, List<string> warnings, CancellationToken ct)
    {
        var plan = ExpandSeries(request.Recurrence!, content.StartUtc, content.EndUtc);
        if (!plan.Success) return Fail<CalendarSaveResultDto>(plan);
        var guestHeadcount = content.Guests.Where(g => !string.IsNullOrWhiteSpace(g.FullName) || !string.IsNullOrWhiteSpace(g.Organization))
            .Sum(g => 1 + Math.Max(0, g.Companions));
        var conflicts = await SeriesConflictsAsync(me, request.LegalEntityId, plan.Data!.Occurrences.Skip(1), content.IsAllDay, content.RoomId,
            guestHeadcount, _ => null, ct);
        if (conflicts.Count > 0 && !request.SkipConflicts)
            return SeriesConflictFail<CalendarSaveResultDto>(conflicts,
                $"{conflicts.Count} lần trong chuỗi không đặt được (trùng phòng hoặc ngoài khung giờ). Đổi giờ / phòng hoặc chọn bỏ qua các lần này.");
        var skipped = conflicts.Select(c => c.StartUtc).ToHashSet();
        var kept = plan.Data.Occurrences.Where((o, i) => i == 0 || !skipped.Contains(o.StartUtc)).ToList();
        if (kept.Count < 2)
            return Result<CalendarSaveResultDto>.Fail(SeriesConflictCode, "Sau khi bỏ các lần trùng, chuỗi chỉ còn một lần. Hãy thêm lịch không lặp.");

        return await Guard(async () =>
        {
            var series = new EOfficeCalendarSeries(request.LegalEntityId, plan.Data.Rule, plan.Data.RuleText, me);
            _context.EOfficeCalendarSeries.Add(series);
            EOfficeCalendarEvent? leader = null;
            foreach (var (s, e) in kept)
            {
                var entity = new EOfficeCalendarEvent(request.LegalEntityId, type, content with { StartUtc = s, EndUtc = e }, me, onBehalf);
                entity.AttachToSeries(series.Id);
                _context.EOfficeCalendarEvents.Add(entity);
                _context.EOfficeCalendarEventLogs.Add(new EOfficeCalendarEventLog(entity.Id, CalendarEventLogActions.Created, me, onBehalf));
                if (leader == null) leader = entity;
                else entity.ClearDomainEvents(); // cả chuỗi chỉ một thông báo
            }
            ReplaceLeaderEvent(leader!, kept.Count == plan.Data.Occurrences.Count
                ? plan.Data.RuleText
                : $"{plan.Data.RuleText} (bỏ {plan.Data.Occurrences.Count - kept.Count} lần trùng)");
            // Tệp đính kèm gắn với lần đầu của chuỗi.
            var linked = await LinkAttachmentsAsync(leader!, request.AttachmentIds, ct);
            if (!linked.Success) return Fail<CalendarSaveResultDto>(linked);
            await _context.SaveChangesAsync(ct);
            return Result<CalendarSaveResultDto>.Ok(new CalendarSaveResultDto
            {
                Id = leader!.Id, Warnings = warnings, OccurrenceCount = kept.Count, SkippedCount = plan.Data.Occurrences.Count - kept.Count,
            }, $"Đã thêm {kept.Count} lần lịch lặp lại.");
        });
    }

    /// <summary>
    /// Sửa lần này và các lần sau của chuỗi: mỗi lần dời đúng bằng độ lệch giờ bắt đầu của lần này, cùng thời lượng mới; nội dung khác chép theo lần này.
    /// Lần nào không đặt được thì từ chối cả thao tác kèm danh sách (không bỏ qua khi sửa).
    /// </summary>
    private async Task<Result<CalendarSaveResultDto>> UpdateFollowingAsync(Guid me, Guid? actingFor, EOfficeCalendarEvent entity,
        List<EOfficeCalendarEvent> following, IReadOnlySet<Guid> moving,
        SaveCalendarEventRequest request, EOfficeCalendarEventType type, CalendarEventContent content, List<string> warnings, CancellationToken ct)
    {
        var shift = content.StartUtc - entity.StartUtc;
        var duration = content.EndUtc - content.StartUtc;
        var planned = following.Select(o => (Event: o, Start: o.StartUtc + shift, End: o.StartUtc + shift + duration)).ToList();
        var guestHeadcount = content.Guests.Where(g => !string.IsNullOrWhiteSpace(g.FullName) || !string.IsNullOrWhiteSpace(g.Organization))
            .Sum(g => 1 + Math.Max(0, g.Companions));
        var conflicts = await SeriesConflictsAsync(me, entity.LegalEntityId, planned.Select(p => (p.Start, p.End)), content.IsAllDay, content.RoomId,
            guestHeadcount, _ => null, ct, moving);
        if (conflicts.Count > 0)
            return SeriesConflictFail<CalendarSaveResultDto>(conflicts, $"{conflicts.Count} lần sau không đổi được (trùng phòng hoặc ngoài khung giờ).");

        return await Guard(async () =>
        {
            entity.Update(type, content, me);
            _context.EOfficeCalendarEventLogs.Add(new EOfficeCalendarEventLog(entity.Id, CalendarEventLogActions.Updated, me, actingFor));
            foreach (var (occ, s, e) in planned)
            {
                occ.Update(type, content with { StartUtc = s, EndUtc = e }, me);
                occ.ClearDomainEvents();
                _context.EOfficeCalendarEventLogs.Add(new EOfficeCalendarEventLog(occ.Id, CalendarEventLogActions.Updated, me, actingFor));
            }
            if (planned.Count > 0)
                ReplaceLeaderEvent(entity, $"{CalendarNotificationHandler.TimeText(entity)} và {planned.Count} lần sau");
            var linked = await LinkAttachmentsAsync(entity, request.AttachmentIds, ct);
            if (!linked.Success) return Fail<CalendarSaveResultDto>(linked);
            await _context.SaveChangesAsync(ct);
            return Result<CalendarSaveResultDto>.Ok(new CalendarSaveResultDto { Id = entity.Id, Warnings = warnings, OccurrenceCount = planned.Count + 1 },
                $"Đã lưu {planned.Count + 1} lần của chuỗi lịch.");
        });
    }

    /// <summary>Các lần chưa hủy sau một giờ bắt đầu trong chuỗi, kèm người tham gia / khách / phòng để sửa hoặc hủy.</summary>
    private Task<List<EOfficeCalendarEvent>> FollowingAsync(Guid seriesId, DateTime afterStartUtc, CancellationToken ct)
        => _context.EOfficeCalendarEvents
            .Include(e => e.Participants).Include(e => e.Guests).Include(e => e.RoomSlots)
            .Where(e => e.SeriesId == seriesId && e.StartUtc > afterStartUtc && e.Status == CalendarEventStatuses.Scheduled)
            .OrderBy(e => e.StartUtc)
            .ToListAsync(ct);

    /// <summary>Thông báo của lần đầu thay giờ bằng mô tả chuỗi, để cả chuỗi chỉ gửi một thông báo.</summary>
    private static void ReplaceLeaderEvent(EOfficeCalendarEvent leader, string seriesText)
    {
        var events = leader.DomainEvents.ToList();
        leader.ClearDomainEvents();
        foreach (var ev in events)
            leader.AddDomainEvent(ev switch
            {
                CalendarEventScheduledEvent x => x with { SeriesText = seriesText },
                CalendarEventChangedEvent x => x with { SeriesText = seriesText },
                CalendarEventCancelledEvent x => x with { SeriesText = seriesText },
                _ => ev,
            });
    }

    // =====================================================================
    // Điểm danh (LCT-17)
    // =====================================================================

    /// <summary>Chủ trì / người đổi được sự kiện điểm danh hộ tới bao nhiêu giờ sau khi kết thúc (để sửa sau buổi).</summary>
    public const int AttendanceMarkGraceHours = 24;

    /// <summary>
    /// Điểm danh trên loại có bật Điểm danh: người tham gia tự điểm danh từ trước giờ (thiết lập pháp nhân) tới khi kết thúc;
    /// chủ trì hoặc người đổi được sự kiện điểm danh hộ / bỏ điểm danh người tham gia tới <see cref="AttendanceMarkGraceHours"/> giờ sau khi kết thúc.
    /// </summary>
    public async Task<Result> SetAttendanceAsync(Guid id, CalendarAttendanceRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Unauthenticated();
        var entity = await _context.EOfficeCalendarEvents.AsNoTracking().Include(e => e.Participants).FirstOrDefaultAsync(e => e.Id == id, ct);
        var access = entity == null ? null : await _reader.GetAccessAsync(id, me, ct);
        if (entity == null || access?.AccessLevel != CalendarAccessLevels.Full) return NotFound();
        if (entity.IsCancelled) return Result.Fail("CALENDAR_EVENT_CANCELLED", "Sự kiện đã bị hủy.");
        if (!entity.AttendanceEnabled) return Result.Fail("CALENDAR_ATTENDANCE_DISABLED", "Loại sự kiện này không bật điểm danh.");

        var target = request.UserId is { } u && u != Guid.Empty ? u : me;
        if (entity.Participants.All(p => p.UserId != target))
            return Result.Fail("CALENDAR_ATTENDANCE_NOT_PARTICIPANT", "Chỉ điểm danh được người có tên trong danh sách tham gia.");
        var marker = entity.HostUserId == me || (await EnsureCanEditAsync(entity, me, ct)).Success;
        if (target != me && !marker)
            return Result.Fail("FORBIDDEN", "Chỉ người chủ trì hoặc người đổi được sự kiện mới điểm danh hộ.");

        var openMinutes = await _context.EOfficeLegalEntitySettings.AsNoTracking().Where(s => s.LegalEntityId == entity.LegalEntityId)
            .Select(s => (int?)s.CalendarAttendanceOpenMinutes).FirstOrDefaultAsync(ct) ?? EOfficeLegalEntitySetting.DefaultCalendarAttendanceOpenMinutes;
        var now = UtcNow();
        var opens = AsUtc(entity.StartUtc).AddMinutes(-openMinutes);
        var closes = marker ? AsUtc(entity.EndUtc).AddHours(AttendanceMarkGraceHours) : AsUtc(entity.EndUtc);
        if (now < opens)
            return Result.Fail("CALENDAR_ATTENDANCE_NOT_OPEN", $"Điểm danh mở từ {ToLocal(opens):HH:mm dd/MM}.");
        if (now > closes) return Result.Fail("CALENDAR_ATTENDANCE_CLOSED", "Đã hết giờ điểm danh.");

        var existing = await _context.EOfficeCalendarAttendances.FirstOrDefaultAsync(a => a.EventId == id && a.UserId == target, ct);
        if (request.Present == (existing != null)) return Result.Ok(request.Present ? "Đã điểm danh." : "Đã bỏ điểm danh.");
        if (request.Present) _context.EOfficeCalendarAttendances.Add(new EOfficeCalendarAttendance(id, target, me, now));
        else _context.EOfficeCalendarAttendances.Remove(existing!);
        try
        {
            await _context.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex) when (request.Present && EOfficeConcurrency.IsDuplicateKey(ex))
        {
            // Người khác vừa điểm danh cùng người này: kết quả như mong muốn.
        }
        catch (DbUpdateConcurrencyException)
        {
            // Bản ghi vừa bị bỏ bởi người khác: kết quả như mong muốn.
        }
        return Result.Ok(request.Present ? "Đã điểm danh." : "Đã bỏ điểm danh.");
    }

    // =====================================================================
    // Nội bộ
    // =====================================================================

    private Task<EOfficeCalendarEvent?> LoadAsync(Guid id, CancellationToken ct)
        => _context.EOfficeCalendarEvents
            .Include(e => e.Participants)
            .Include(e => e.Guests)
            .Include(e => e.RoomSlots)
            .FirstOrDefaultAsync(e => e.Id == id, ct);

    /// <summary>
    /// Đổi, hủy (LCT-09): người chủ trì hoặc người tạo (kể cả người được tạo thay) có eoffice.meeting.edit tại pháp nhân của sự kiện,
    /// người có eoffice.meeting.manage ở đó, hoặc người được ủy quyền của chủ trì / người tạo — xét theo quyền eoffice.meeting.edit
    /// của người ủy quyền (LCT-14). Người không xem được sự kiện nhận NOT_FOUND; xem được nhưng không có quyền sửa nhận FORBIDDEN.
    /// Kết quả: người được làm thay (ghi nhật ký), <c>null</c> khi tự làm.
    /// </summary>
    private async Task<Result<Guid?>> EnsureCanEditAsync(EOfficeCalendarEvent? entity, Guid me, CancellationToken ct)
    {
        if (entity == null) return Result<Guid?>.Fail("NOT_FOUND", NotFoundMessage);
        var access = await _reader.GetAccessAsync(entity.Id, me, ct);
        if (access == null) return Result<Guid?>.Fail("NOT_FOUND", NotFoundMessage);
        var isCreator = entity.CreatedByUserId == me || entity.OnBehalfOfUserId == me;
        var (allowed, actingFor) = await CanEditAsync(entity.HostUserId == me, isCreator, access.CanManage, access.DelegatorUserId, entity.LegalEntityId, ct);
        if (!allowed)
            return Result<Guid?>.Fail("FORBIDDEN", "Chỉ người chủ trì, người tạo, người được ủy quyền hoặc người quản lý lịch công tác được đổi, hủy sự kiện này.");
        if (entity.IsCancelled) return Result<Guid?>.Fail("CALENDAR_EVENT_CANCELLED", "Sự kiện đã bị hủy.");
        return Result<Guid?>.Ok(actingFor);
    }

    private async Task<(bool Allowed, Guid? ActingFor)> CanEditAsync(bool isHost, bool isCreator, bool canManage, Guid? delegatorUserId,
        Guid legalEntityId, CancellationToken ct)
    {
        if (canManage && await HasAsync(EOfficePermissions.MeetingManage, legalEntityId, ct)) return (true, null);
        if ((isHost || isCreator) && await HasAsync(EOfficePermissions.MeetingEdit, legalEntityId, ct)) return (true, null);
        if (delegatorUserId is { } principal && await HasForAsync(principal, EOfficePermissions.MeetingEdit, legalEntityId, ct))
            return (true, principal);
        return (false, null);
    }

    /// <summary>Kiểm tra đầu vào theo cấu hình loại và giờ đặt phòng; trả nội dung sẵn để ghi và các cảnh báo không chặn.</summary>
    private async Task<Result<(EOfficeCalendarEventType Type, CalendarEventContent Content, List<string> Warnings)>> PrepareAsync(Guid me,
        Guid defaultHostUserId, Guid legalEntityId, SaveCalendarEventRequest request, Guid? excludeEventId, CancellationToken ct,
        IReadOnlySet<Guid>? movingEventIds = null)
    {
        var type = await _context.EOfficeCalendarEventTypes.FirstOrDefaultAsync(t => t.Id == request.EventTypeId, ct);
        if (type == null) return PrepareFail("CALENDAR_TYPE_NOT_FOUND", "Chọn loại sự kiện.");

        var hostUserId = request.HostUserId == Guid.Empty ? defaultHostUserId : request.HostUserId;
        var participants = (request.ParticipantUserIds ?? new List<Guid>()).Where(id => id != Guid.Empty).Distinct().ToList();
        var everyone = participants.Append(hostUserId).Distinct().ToList();
        if (everyone.Count > EOfficeCalendarEvent.MaxParticipants)
            return PrepareFail("CALENDAR_TOO_MANY_PARTICIPANTS", $"Tối đa {EOfficeCalendarEvent.MaxParticipants} người tham gia.");
        var activeCount = await _context.Users.CountAsync(u => everyone.Contains(u.Id) && u.IsActive, ct);
        if (activeCount != everyone.Count)
            return PrepareFail("CALENDAR_INVALID_PARTICIPANT", "Có người chủ trì hoặc người tham gia không tồn tại hoặc đã ngừng hoạt động.");
        if ((request.AttachmentIds?.Count ?? 0) > MaxAttachments)
            return PrepareFail("CALENDAR_TOO_MANY_FILES", $"Tối đa {MaxAttachments} tệp đính kèm.");

        var startUtc = AsUtc(request.StartUtc);
        var endUtc = AsUtc(request.EndUtc);
        if (!type.AllowMultiDay && endUtc > startUtc && LocalDate(startUtc) != LocalDate(endUtc.AddTicks(-1)))
            return PrepareFail("CALENDAR_MULTI_DAY_NOT_ALLOWED", $"Loại \"{type.Name}\" chỉ diễn ra trong một ngày.");

        var roomId = request.LocationKind == CalendarLocationKinds.Room ? request.RoomId : null;
        var guests = (request.Guests ?? new List<CalendarGuestRequest>())
            .Select(g => new CalendarGuestInput(g.FullName, g.Organization, g.JobTitle, g.Companions)).ToList();
        var guestHeadcount = guests.Where(g => !string.IsNullOrWhiteSpace(g.FullName) || !string.IsNullOrWhiteSpace(g.Organization))
            .Sum(g => 1 + Math.Max(0, g.Companions));

        var check = await EvaluateAsync(me, legalEntityId, startUtc, endUtc, request.IsAllDay, roomId, everyone, guestHeadcount, excludeEventId,
            withSuggestions: false, ct, movingEventIds);
        if (check.Errors.Count > 0) return PrepareFail("CALENDAR_INVALID_BOOKING", check.Errors[0]);
        if (check.RoomConflicts.Count > 0) return PrepareFail(RoomConflictCode, RoomConflictMessage);

        var warnings = new List<string>();
        if (check.BusyParticipants.Count > 0)
            warnings.Add($"Trùng lịch: {string.Join(", ", check.BusyParticipants.Select(b => b.FullName))}.");
        if (check.CapacityWarning != null) warnings.Add(check.CapacityWarning);

        var content = new CalendarEventContent(type.Id, request.Title, startUtc, endUtc, request.IsAllDay, request.LocationKind, roomId,
            request.OnlineUrl, request.Address, hostUserId, request.Agenda, request.IsPrivate, participants, guests, request.PreparationItems,
            request.PreparationNote);
        return Result<(EOfficeCalendarEventType, CalendarEventContent, List<string>)>.Ok((type, content, warnings));
    }

    private static Result<(EOfficeCalendarEventType, CalendarEventContent, List<string>)> PrepareFail(string code, string message)
        => Result<(EOfficeCalendarEventType, CalendarEventContent, List<string>)>.Fail(code, message);

    /// <summary>Lỗi chặn (giờ, phòng, khung giờ), trùng phòng, trùng người, sức chứa và — nếu cần — gợi ý khung giờ (LCT-04..06).</summary>
    private async Task<CalendarCheckResultDto> EvaluateAsync(Guid me, Guid legalEntityId, DateTime startUtc, DateTime endUtc, bool isAllDay, Guid? roomId,
        IReadOnlyList<Guid> users, int guestHeadcount, Guid? excludeEventId, bool withSuggestions, CancellationToken ct,
        IReadOnlySet<Guid>? movingEventIds = null)
    {
        // Các lần cùng chuỗi đang được dời cùng lúc: chỗ cũ của chúng sắp trống, không tính là trùng.
        bool Moving(Guid eventId) => movingEventIds?.Contains(eventId) == true;
        var result = new CalendarCheckResultDto();
        if (endUtc <= startUtc)
        {
            result.Errors.Add("Giờ kết thúc phải sau giờ bắt đầu.");
            return result;
        }
        if (endUtc - startUtc > EOfficeCalendarEvent.MaxDuration)
        {
            result.Errors.Add("Một sự kiện kéo dài tối đa 31 ngày.");
            return result;
        }

        var (windowStart, windowEnd) = await BookingWindowAsync(legalEntityId, ct);
        EOfficeMeetingRoom? room = null;
        if (roomId is { } rid)
        {
            room = await _context.EOfficeMeetingRooms.AsNoTracking().FirstOrDefaultAsync(r => r.Id == rid, ct);
            if (room == null || room.LegalEntityId != legalEntityId)
                result.Errors.Add("Phòng không thuộc pháp nhân của sự kiện.");
            else if (!room.IsActive)
                result.Errors.Add($"Phòng \"{room.Name}\" đã ngừng hoạt động.");
            if (isAllDay)
                result.Errors.Add("Không đặt phòng cho sự kiện cả ngày.");
            if (!EOfficeCalendarEvent.IsOnSlotGrid(startUtc) || !EOfficeCalendarEvent.IsOnSlotGrid(endUtc))
                result.Errors.Add("Giờ đặt phòng phải theo bước 5 phút.");

            var localStart = ToLocal(startUtc);
            var localEnd = ToLocal(endUtc);
            var startMinutes = localStart.Hour * 60 + localStart.Minute;
            var endMinutes = localEnd.Date == localStart.Date ? localEnd.Hour * 60 + localEnd.Minute
                : localEnd.Date == localStart.Date.AddDays(1) && localEnd.TimeOfDay == TimeSpan.Zero ? 1440 : int.MaxValue;
            if (startMinutes < windowStart || endMinutes > windowEnd)
                result.Errors.Add($"Chỉ đặt phòng trong khung {FormatMinutes(windowStart)}–{FormatMinutes(windowEnd)} trong cùng một ngày.");
        }
        if (result.Errors.Count > 0) return result;

        if (room != null)
        {
            var roomBusy = await _reader.GetRoomBusyAsync(me, room.Id, startUtc, endUtc, excludeEventId, ct);
            result.RoomConflicts = roomBusy
                .Where(b => !Moving(b.EventId))
                .Select(b => new CalendarIntervalDto { StartUtc = b.StartUtc, EndUtc = b.EndUtc, Label = b.HostName is null ? b.Title : $"{b.Title} · {b.HostName}" })
                .ToList();
            var headcount = users.Count + guestHeadcount;
            if (headcount > room.Capacity)
                result.CapacityWarning = $"Số người dự ({headcount}) vượt sức chứa phòng \"{room.Name}\" ({room.Capacity}).";
        }

        var busy = await _reader.GetBusyAsync(me, users, startUtc, endUtc, excludeEventId, ct);
        result.BusyParticipants = busy
            .Where(b => !Moving(b.EventId))
            .GroupBy(b => (b.UserId, b.FullName))
            .Select(g => new CalendarBusyPersonDto
            {
                UserId = g.Key.UserId,
                FullName = g.Key.FullName,
                Intervals = g.Select(b => new CalendarIntervalDto
                {
                    StartUtc = b.StartUtc, EndUtc = b.EndUtc, Label = b.ShowAs == CalendarShowAs.Away ? "Vắng mặt" : "Bận",
                }).ToList(),
            })
            .OrderBy(p => p.FullName)
            .ToList();

        if (withSuggestions && !isAllDay && (result.RoomConflicts.Count > 0 || result.BusyParticipants.Count > 0))
            result.Suggestions = await SuggestAsync(me, startUtc, endUtc - startUtc, room?.Id, users, windowStart, windowEnd, excludeEventId, ct);

        return result;
    }

    /// <summary>
    /// Tối đa 3 khung giờ gần nhất (bước 15 phút, thứ Hai–thứ Sáu, trong khung giờ đặt phòng của pháp nhân, trong 7 ngày kể từ ngày đã chọn)
    /// mà mọi người tham gia đều rảnh và phòng còn trống (LCT-04).
    /// </summary>
    private async Task<List<CalendarIntervalDto>> SuggestAsync(Guid me, DateTime requestedStartUtc, TimeSpan duration, Guid? roomId, IReadOnlyList<Guid> users,
        int windowStart, int windowEnd, Guid? excludeEventId, CancellationToken ct)
    {
        var suggestions = new List<CalendarIntervalDto>();
        if (duration.TotalMinutes > windowEnd - windowStart) return suggestions;

        var firstDay = LocalDate(requestedStartUtc);
        var fromUtc = ToUtc(firstDay);
        var toUtc = ToUtc(firstDay.AddDays(SuggestionSearchDays + 1));
        var busy = (await _reader.GetBusyAsync(me, users, fromUtc, toUtc, excludeEventId, ct)).Select(b => (b.StartUtc, b.EndUtc)).ToList();
        if (roomId is { } rid)
            busy.AddRange((await _reader.GetRoomBusyAsync(me, rid, fromUtc, toUtc, excludeEventId, ct)).Select(b => (b.StartUtc, b.EndUtc)));

        var earliest = RoundUp(UtcNow(), SuggestionStepMinutes);
        for (var day = 0; day <= SuggestionSearchDays && suggestions.Count < SuggestionCount; day++)
        {
            var date = firstDay.AddDays(day);
            if (date.DayOfWeek is DayOfWeek.Saturday or DayOfWeek.Sunday) continue;
            for (var minute = windowStart; minute + duration.TotalMinutes <= windowEnd && suggestions.Count < SuggestionCount; minute += SuggestionStepMinutes)
            {
                var start = ToUtc(date.AddMinutes(minute));
                var end = start + duration;
                if (start < earliest || start == requestedStartUtc) continue;
                if (busy.Any(b => b.StartUtc < end && b.EndUtc > start)) continue;
                suggestions.Add(new CalendarIntervalDto { StartUtc = start, EndUtc = end });
            }
        }
        return suggestions;
    }

    private async Task<(int Start, int End)> BookingWindowAsync(Guid legalEntityId, CancellationToken ct)
    {
        var setting = await _context.EOfficeLegalEntitySettings.AsNoTracking()
            .Where(s => s.LegalEntityId == legalEntityId)
            .Select(s => new { s.RoomBookingStartMinutes, s.RoomBookingEndMinutes })
            .FirstOrDefaultAsync(ct);
        return setting == null
            ? (EOfficeLegalEntitySetting.DefaultRoomBookingStartMinutes, EOfficeLegalEntitySetting.DefaultRoomBookingEndMinutes)
            : (setting.RoomBookingStartMinutes, setting.RoomBookingEndMinutes);
    }

    private Task<Result> LinkAttachmentsAsync(EOfficeCalendarEvent entity, IReadOnlyList<Guid>? attachmentIds, CancellationToken ct)
        => _attachments.SyncAsync(AttachmentOwnerType, entity.Id, entity.LegalEntityId, attachmentIds ?? Array.Empty<Guid>(), ct);

    public static DateTime AsUtc(DateTime value) => value.Kind switch
    {
        DateTimeKind.Utc => value,
        DateTimeKind.Local => value.ToUniversalTime(),
        _ => DateTime.SpecifyKind(value, DateTimeKind.Utc),
    };

    private static DateTime ToLocal(DateTime utc) => TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(utc, DateTimeKind.Utc), BusinessTimeZone);
    private static DateTime LocalDate(DateTime utc) => ToLocal(utc).Date;
    private static DateTime ToUtc(DateTime local) => TimeZoneInfo.ConvertTimeToUtc(DateTime.SpecifyKind(local, DateTimeKind.Unspecified), BusinessTimeZone);

    private static DateTime RoundUp(DateTime utc, int minutes)
    {
        var ticks = TimeSpan.FromMinutes(minutes).Ticks;
        return new DateTime((utc.Ticks + ticks - 1) / ticks * ticks, DateTimeKind.Utc);
    }

    private static string FormatMinutes(int minutes) => $"{minutes / 60:00}:{minutes % 60:00}";

    private static Result<T> Fail<T>(Result r) => Result<T>.Fail(r.ErrorCode ?? "BAD_REQUEST", r.Message ?? "Đã xảy ra lỗi.", r.Details);
    private static Result Fail<T>(Result<T> r) => Result.Fail(r.ErrorCode ?? "BAD_REQUEST", r.Message ?? "Đã xảy ra lỗi.", r.Details);

    private static async Task<Result> Guard(Func<Task<Result>> action)
    {
        try
        {
            return await action();
        }
        catch (Exception ex) when (Translate(ex) is { } error)
        {
            return Result.Fail(error.Code, error.Message);
        }
    }

    private static async Task<Result<T>> Guard<T>(Func<Task<Result<T>>> action)
    {
        try
        {
            return await action();
        }
        catch (Exception ex) when (Translate(ex) is { } error)
        {
            return Result<T>.Fail(error.Code, error.Message);
        }
    }

    /// <summary>Lỗi nghiệp vụ của Domain, ghi đồng thời (rowversion) và trùng ô phòng (unique index) thành Result.</summary>
    private static (string Code, string Message)? Translate(Exception ex) => ex switch
    {
        BusinessRuleViolationException b => (b.Code, b.Message),
        DbUpdateConcurrencyException => (EOfficeConcurrency.ConflictCode, EOfficeConcurrency.ConflictMessage),
        DbUpdateException d when EOfficeConcurrency.IsDuplicateKey(d) && IsRoomSlotViolation(d) => (RoomConflictCode, RoomConflictMessage),
        DbUpdateException d when EOfficeConcurrency.IsDuplicateKey(d) => ("DUPLICATE_CODE", "Dữ liệu đã tồn tại."),
        _ => null
    };

    private static bool IsRoomSlotViolation(DbUpdateException ex)
        => (ex.InnerException?.Message ?? string.Empty).Contains("UX_EOffice_CalendarRoomSlots_Room_Slot", StringComparison.OrdinalIgnoreCase);
}
