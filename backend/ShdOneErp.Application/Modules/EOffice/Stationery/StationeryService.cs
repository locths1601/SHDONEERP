using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.EOffice.Calendar;
using ShdOneErp.Application.Modules.EOffice.Shared;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.EOffice;

namespace ShdOneErp.Application.Modules.EOffice.Stationery;

/// <summary>
/// Văn phòng phẩm (EO-13, EO-14; SPEC – Hành chính §3 v0.2). Ghi qua EF Core, đọc qua SP (<see cref="IStationeryReader"/>).
/// Policy của endpoint chỉ là cổng ngoài: mỗi thao tác kiểm lại quyền tại pháp nhân của mặt hàng / đề nghị.
/// Tồn kho: mọi thay đổi có phiếu kho; hai người cấp cùng lúc → rowversion của mặt hàng chặn người sau (409), CHECK OnHand ≥ 0 ở DB là lớp cuối.
/// </summary>
public sealed class StationeryService : IStationeryService
{
    private const string NotFoundMessage = "Không tìm thấy đề nghị hoặc bạn không có quyền xem.";
    private const string ItemNotFoundMessage = "Không tìm thấy mặt hàng hoặc bạn không có quyền quản lý kho tại pháp nhân này.";

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly IStationeryReader _reader;

    public StationeryService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions, IStationeryReader reader)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
        _reader = reader;
    }

    /// <summary>Thời điểm hiện tại; test thay được.</summary>
    public Func<DateTime> UtcNow { get; set; } = () => DateTime.UtcNow;

    private DateOnly Today => DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(UtcNow(), CalendarService.BusinessTimeZone));

    private Task<bool> HasAsync(string code, Guid legalEntityId, CancellationToken ct)
        => EOfficePermissions.HasAsync(_permissions, _currentUser.UserId, code, legalEntityId, ct);

    private static Result Unauthenticated() => Result.Fail("UNAUTHORIZED", "Bạn chưa đăng nhập.");
    private static Result Forbidden(string code) => Result.Fail("FORBIDDEN", $"Bạn không có quyền {code} tại pháp nhân này.");

    // =====================================================================
    // Đọc
    // =====================================================================

    public async Task<IReadOnlyList<StationeryLegalEntityOptionDto>> GetLegalEntityOptionsAsync(string? purpose, CancellationToken ct = default)
        => _currentUser.UserId is { } me
            ? await _reader.GetLegalEntityOptionsAsync(me, StationeryLegalEntityPurposes.Normalize(purpose), ct)
            : Array.Empty<StationeryLegalEntityOptionDto>();

    public async Task<PagedResult<StationeryItemDto>> GetItemsAsync(StationeryItemQuery query, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me || query.LegalEntityId is null || query.LegalEntityId == Guid.Empty)
            return new PagedResult<StationeryItemDto>(Array.Empty<StationeryItemDto>(), 1, query.PageSize, 0);
        return await _reader.GetItemsAsync(me, query, ct);
    }

    public async Task<IReadOnlyList<StationeryGroupDto>> GetGroupsAsync(Guid legalEntityId, CancellationToken ct = default)
        => _currentUser.UserId is { } me && legalEntityId != Guid.Empty
            ? await _reader.GetGroupsAsync(me, legalEntityId, ct)
            : Array.Empty<StationeryGroupDto>();

    public async Task<PagedResult<StationeryMovementDto>> GetMovementsAsync(Guid itemId, int pageNumber, int pageSize, CancellationToken ct = default)
        => _currentUser.UserId is { } me
            ? await _reader.GetMovementsAsync(me, itemId, pageNumber, pageSize, ct)
            : new PagedResult<StationeryMovementDto>(Array.Empty<StationeryMovementDto>(), 1, pageSize, 0);

    public async Task<PagedResult<StationeryRequestListItemDto>> GetRequestsAsync(StationeryRequestQuery query, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me)
            return new PagedResult<StationeryRequestListItemDto>(Array.Empty<StationeryRequestListItemDto>(), 1, query.PageSize, 0);
        query.View = query.View == StationeryRequestViews.All ? StationeryRequestViews.All : StationeryRequestViews.Mine;
        return await _reader.GetRequestsAsync(me, query, ct);
    }

    public async Task<Result<StationeryRequestDto>> GetRequestAsync(Guid id, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Result<StationeryRequestDto>.Fail("UNAUTHORIZED", "Bạn chưa đăng nhập.");
        var dto = await _reader.GetRequestAsync(me, id, ct);
        if (dto == null) return Result<StationeryRequestDto>.Fail("NOT_FOUND", NotFoundMessage);
        dto.CanCancel = dto.RequesterUserId == me && dto.Status == StationeryRequestStatuses.Submitted;
        return Result<StationeryRequestDto>.Ok(dto);
    }

    // =====================================================================
    // EO-13 — danh mục và kho (quyền eoffice.stationery.manage tại pháp nhân của mặt hàng)
    // =====================================================================

    public async Task<Result<Guid>> CreateItemAsync(SaveStationeryItemRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Fail<Guid>(Unauthenticated());
        if (request.LegalEntityId == Guid.Empty || !await HasAsync(EOfficePermissions.StationeryManage, request.LegalEntityId, ct))
            return Fail<Guid>(Forbidden(EOfficePermissions.StationeryManage));
        if (!await _context.LegalEntities.AnyAsync(x => x.Id == request.LegalEntityId, ct))
            return Result<Guid>.Fail("LEGAL_ENTITY_NOT_FOUND", "Pháp nhân không tồn tại.");

        return await Guard(async () =>
        {
            var item = new EOfficeStationeryItem(request.LegalEntityId, request.Code ?? string.Empty, request.ToValues(), me);
            if (await _context.EOfficeStationeryItems.AnyAsync(i => i.LegalEntityId == item.LegalEntityId && i.Code == item.Code, ct))
                return Result<Guid>.Fail("DUPLICATE_CODE", $"Mã hàng {item.Code} đã có trong danh mục của pháp nhân.");
            _context.EOfficeStationeryItems.Add(item);
            await _context.SaveChangesAsync(ct);
            return Result<Guid>.Ok(item.Id, "Đã thêm mặt hàng.");
        });
    }

    public async Task<Result> UpdateItemAsync(Guid id, SaveStationeryItemRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Unauthenticated();
        var item = await ManagedItemAsync(id, ct);
        if (item == null) return Result.Fail("NOT_FOUND", ItemNotFoundMessage);
        if (request.LegalEntityId != Guid.Empty && request.LegalEntityId != item.LegalEntityId)
            return Result.Fail("STATIONERY_LEGAL_ENTITY_LOCKED", "Không đổi được pháp nhân của mặt hàng đã tạo.");
        if (!string.IsNullOrWhiteSpace(request.Code) && !string.Equals(request.Code.Trim(), item.Code, StringComparison.OrdinalIgnoreCase))
            return Result.Fail("STATIONERY_CODE_LOCKED", "Không đổi được mã hàng đã tạo.");
        var conflict = EOfficeConcurrency.Check(item.RowVersion, request.RowVersionBase64);
        if (conflict != null) return conflict;

        return await Guard(async () =>
        {
            item.Update(request.ToValues(), me);
            await _context.SaveChangesAsync(ct);
            return Result.Ok("Đã lưu mặt hàng.");
        });
    }

    public async Task<Result<StationeryStockResultDto>> ReceiveAsync(Guid itemId, StationeryReceiptRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Fail<StationeryStockResultDto>(Unauthenticated());
        var item = await ManagedItemAsync(itemId, ct);
        if (item == null) return Result<StationeryStockResultDto>.Fail("NOT_FOUND", ItemNotFoundMessage);
        var conflict = EOfficeConcurrency.Check(item.RowVersion, request.RowVersionBase64);
        if (conflict != null) return Fail<StationeryStockResultDto>(conflict);
        var date = CheckDate(request.OccurredOn);
        if (!date.Success) return Fail<StationeryStockResultDto>(date);

        return await Guard(async () =>
        {
            var movement = item.Receive(request.Quantity, request.UnitPrice, date.Data, request.Note, me);
            _context.EOfficeStationeryMovements.Add(movement);
            await _context.SaveChangesAsync(ct);
            return Result<StationeryStockResultDto>.Ok(new StationeryStockResultDto { OnHand = item.OnHand, Delta = movement.Quantity },
                $"Đã nhập {movement.Quantity} {item.Unit}. Tồn: {item.OnHand}.");
        });
    }

    public async Task<Result<StationeryStockResultDto>> AdjustAsync(Guid itemId, StationeryAdjustmentRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Fail<StationeryStockResultDto>(Unauthenticated());
        var item = await ManagedItemAsync(itemId, ct);
        if (item == null) return Result<StationeryStockResultDto>.Fail("NOT_FOUND", ItemNotFoundMessage);
        // Số đếm so với tồn người dùng đang thấy: tồn đổi sau khi mở form (có người vừa cấp / nhập) thì phải đếm lại.
        var conflict = EOfficeConcurrency.Check(item.RowVersion, request.RowVersionBase64);
        if (conflict != null) return Fail<StationeryStockResultDto>(conflict);
        var date = CheckDate(request.OccurredOn);
        if (!date.Success) return Fail<StationeryStockResultDto>(date);

        return await Guard(async () =>
        {
            var movement = item.Adjust(request.CountedQuantity, date.Data, request.Reason, me);
            _context.EOfficeStationeryMovements.Add(movement);
            await _context.SaveChangesAsync(ct);
            return Result<StationeryStockResultDto>.Ok(new StationeryStockResultDto { OnHand = item.OnHand, Delta = movement.Quantity },
                $"Đã điều chỉnh {movement.Quantity:+#;-#} {item.Unit}. Tồn: {item.OnHand}.");
        });
    }

    private async Task<EOfficeStationeryItem?> ManagedItemAsync(Guid id, CancellationToken ct)
    {
        var item = await _context.EOfficeStationeryItems.FirstOrDefaultAsync(i => i.Id == id, ct);
        return item != null && await HasAsync(EOfficePermissions.StationeryManage, item.LegalEntityId, ct) ? item : null;
    }

    private Result<DateOnly> CheckDate(DateOnly? value)
    {
        var today = Today;
        var date = value ?? today;
        if (date > today) return Result<DateOnly>.Fail("STATIONERY_FUTURE_DATE", "Ngày phiếu không được sau hôm nay.");
        if (date < today.AddYears(-1)) return Result<DateOnly>.Fail("STATIONERY_DATE_TOO_OLD", "Ngày phiếu không được trước hôm nay quá một năm.");
        return Result<DateOnly>.Ok(date);
    }

    // =====================================================================
    // EO-14 — đề nghị, duyệt và cấp phát
    // =====================================================================

    public async Task<Result<CreateStationeryRequestResultDto>> CreateRequestAsync(CreateStationeryRequestRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Fail<CreateStationeryRequestResultDto>(Unauthenticated());
        if (request.LegalEntityId == Guid.Empty || !await HasAsync(EOfficePermissions.StationeryRequestCreate, request.LegalEntityId, ct))
            return Fail<CreateStationeryRequestResultDto>(Forbidden(EOfficePermissions.StationeryRequestCreate));

        var lines = request.Lines ?? new List<StationeryRequestLineInputDto>();
        var itemIds = lines.Select(l => l.ItemId).Distinct().ToList();
        var items = await _context.EOfficeStationeryItems.AsNoTracking()
            .Where(i => itemIds.Contains(i.Id) && i.LegalEntityId == request.LegalEntityId && i.IsActive)
            .ToDictionaryAsync(i => i.Id, ct);
        // HC-V03: không có ô tự nhập tên hàng — mọi dòng phải là mặt hàng đang dùng trong danh mục của pháp nhân.
        if (itemIds.Any(id => !items.ContainsKey(id)))
            return Result<CreateStationeryRequestResultDto>.Fail("STATIONERY_ITEM_NOT_FOUND",
                "Có mặt hàng không còn trong danh mục của pháp nhân. Tải lại danh mục rồi chọn lại.");

        return await Guard(async () =>
        {
            var entity = new EOfficeStationeryRequest(request.LegalEntityId, me, request.Note,
                lines.Select(l => new StationeryRequestLineInput(l.ItemId, l.Quantity, l.Note)).ToList());
            _context.EOfficeStationeryRequests.Add(entity);
            await _context.SaveChangesAsync(ct);

            var warnings = lines.Where(l => l.Quantity > items[l.ItemId].OnHand)
                .Select(l => $"{items[l.ItemId].Name}: xin {l.Quantity}, tồn còn {items[l.ItemId].OnHand} {items[l.ItemId].Unit}.")
                .ToList();
            return Result<CreateStationeryRequestResultDto>.Ok(new CreateStationeryRequestResultDto { Id = entity.Id, ShortageWarnings = warnings },
                warnings.Count == 0 ? "Đã gửi đề nghị." : "Đã gửi đề nghị. Một số mặt hàng vượt tồn, Hành chính có thể cấp ít hơn.");
        });
    }

    public async Task<Result> CancelRequestAsync(Guid id, DecideStationeryRequestRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Unauthenticated();
        var entity = await _context.EOfficeStationeryRequests.FirstOrDefaultAsync(r => r.Id == id, ct);
        if (entity == null || entity.RequesterUserId != me) return Result.Fail("NOT_FOUND", NotFoundMessage);
        var conflict = EOfficeConcurrency.Check(entity.RowVersion, request.RowVersionBase64);
        if (conflict != null) return conflict;

        return await Guard(async () =>
        {
            entity.Cancel(me);
            await _context.SaveChangesAsync(ct);
            return Result.Ok("Đã hủy đề nghị.");
        });
    }

    public async Task<Result> RejectRequestAsync(Guid id, DecideStationeryRequestRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Unauthenticated();
        var entity = await ApprovableRequestAsync(id, false, ct);
        if (entity == null) return Result.Fail("NOT_FOUND", NotFoundMessage);
        var conflict = EOfficeConcurrency.Check(entity.RowVersion, request.RowVersionBase64);
        if (conflict != null) return conflict;

        return await Guard(async () =>
        {
            entity.Reject(me, request.Reason);
            await _context.SaveChangesAsync(ct);
            return Result.Ok("Đã từ chối đề nghị.");
        });
    }

    public async Task<Result> IssueRequestAsync(Guid id, IssueStationeryRequestRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Unauthenticated();
        var entity = await ApprovableRequestAsync(id, true, ct);
        if (entity == null) return Result.Fail("NOT_FOUND", NotFoundMessage);
        var conflict = EOfficeConcurrency.Check(entity.RowVersion, request.RowVersionBase64);
        if (conflict != null) return conflict;

        var issued = new Dictionary<Guid, int>();
        foreach (var line in request.Lines ?? new List<StationeryIssueLineDto>())
            if (!issued.TryAdd(line.LineId, line.IssuedQuantity))
                return Result.Fail("STATIONERY_ISSUE_INCOMPLETE", "Mỗi dòng chỉ nhập số thực cấp một lần.");

        var itemIds = entity.Lines.Select(l => l.ItemId).ToList();
        var items = await _context.EOfficeStationeryItems
            .Where(i => itemIds.Contains(i.Id) && i.LegalEntityId == entity.LegalEntityId)
            .ToDictionaryAsync(i => i.Id, ct);
        if (itemIds.Any(i => !items.ContainsKey(i)))
            return Result.Fail("STATIONERY_ITEM_NOT_FOUND", "Có mặt hàng của đề nghị không còn trong danh mục.");

        return await Guard(async () =>
        {
            entity.MarkIssued(me, issued, request.Note);
            var today = Today;
            foreach (var line in entity.Lines.Where(l => l.IssuedQuantity > 0))
                _context.EOfficeStationeryMovements.Add(items[line.ItemId].Issue(line.IssuedQuantity!.Value, entity.Id, today, me));
            await _context.SaveChangesAsync(ct);
            return Result.Ok("Đã cấp văn phòng phẩm và trừ tồn kho.");
        });
    }

    private async Task<EOfficeStationeryRequest?> ApprovableRequestAsync(Guid id, bool withLines, CancellationToken ct)
    {
        var query = _context.EOfficeStationeryRequests.AsQueryable();
        if (withLines) query = query.Include(r => r.Lines);
        var entity = await query.FirstOrDefaultAsync(r => r.Id == id, ct);
        return entity != null && await HasAsync(EOfficePermissions.StationeryRequestApprove, entity.LegalEntityId, ct) ? entity : null;
    }

    // =====================================================================
    // Lỗi
    // =====================================================================

    private static Result<T> Fail<T>(Result r) => Result<T>.Fail(r.ErrorCode ?? "BAD_REQUEST", r.Message ?? "Đã xảy ra lỗi.", r.Details);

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

    /// <summary>
    /// Lỗi nghiệp vụ của Domain, ghi đồng thời (rowversion — gồm cả hai người cấp cùng một mặt hàng) và vi phạm CHECK tồn ≥ 0.
    /// </summary>
    private static (string Code, string Message)? Translate(Exception ex) => ex switch
    {
        BusinessRuleViolationException b => (b.Code, b.Message),
        DbUpdateConcurrencyException => (EOfficeConcurrency.ConflictCode,
            "Tồn kho hoặc đề nghị vừa được người khác thay đổi. Tải lại để xem số mới nhất."),
        DbUpdateException d when (d.InnerException?.Message ?? string.Empty).Contains("CK_EOffice_StationeryItems_OnHand", StringComparison.OrdinalIgnoreCase)
            => (EOfficeConcurrency.ConflictCode, "Tồn kho không đủ do vừa có người cấp. Tải lại để xem số mới nhất."),
        DbUpdateException d when EOfficeConcurrency.IsDuplicateKey(d) => ("DUPLICATE_CODE", "Dữ liệu đã tồn tại."),
        _ => null
    };
}
