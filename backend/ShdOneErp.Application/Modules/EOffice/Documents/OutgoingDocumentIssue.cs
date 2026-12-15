using System.Globalization;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.EOffice.Files;
using ShdOneErp.Application.Modules.EOffice.Shared;
using ShdOneErp.Domain.Entities.EOffice;
using ShdOneErp.Domain.Events;
using ShdOneErp.Domain.Common;

namespace ShdOneErp.Application.Modules.EOffice.Documents;

// ------------------------------------------------------------------ DTO

public sealed class OutgoingIssueRequest
{
    /// <summary>Ngày ban hành (giờ Việt Nam); số văn bản tính theo năm của ngày này.</summary>
    public DateOnly IssuedDate { get; set; }
    /// <summary>Bản đã ký (scan hoặc tệp ký số ngoài hệ thống — Q11): ít nhất 1 tệp.</summary>
    public List<Guid> SignedAttachmentIds { get; set; } = new();
    public string? RowVersionBase64 { get; set; }
}

public sealed class OutgoingPublishRequest
{
    /// <summary>Bản đã ký của văn bản đã cấp số trước: ít nhất 1 tệp.</summary>
    public List<Guid> SignedAttachmentIds { get; set; } = new();
    public string? RowVersionBase64 { get; set; }
}

public sealed class OutgoingClerkReturnRequest
{
    public string Reason { get; set; } = string.Empty;
    public string? RowVersionBase64 { get; set; }
}

public sealed class OutgoingIssuedDto
{
    public Guid Id { get; set; }
    public int Year { get; set; }
    public int OutgoingNumber { get; set; }
    public string Symbol { get; set; } = string.Empty;
}

public interface IOutgoingDocumentIssueService
{
    /// <summary>Cấp số và phát hành một lần (đã có bản ký).</summary>
    Task<Result<OutgoingIssuedDto>> IssueAsync(Guid id, OutgoingIssueRequest request, CancellationToken ct = default);
    /// <summary>Cấp số trước, chưa cần bản ký (PO 14/12/2026) → "Đã cấp số".</summary>
    Task<Result<OutgoingIssuedDto>> AssignNumberAsync(Guid id, OutgoingIssueRequest request, CancellationToken ct = default);
    /// <summary>Phát hành văn bản "Đã cấp số" khi có bản ký.</summary>
    Task<Result<OutgoingIssuedDto>> PublishAsync(Guid id, OutgoingPublishRequest request, CancellationToken ct = default);
    Task<Result> ReturnAsync(Guid id, OutgoingClerkReturnRequest request, CancellationToken ct = default);
}

/// <summary>Số ký hiệu văn bản đi theo NĐ 30/2020: &lt;số&gt;/&lt;viết tắt loại&gt;-&lt;viết tắt đơn vị&gt;; loại không có viết tắt (Công văn): &lt;số&gt;/&lt;đơn vị&gt;.</summary>
public static class OutgoingDocumentSymbol
{
    public static string Format(int number, string? typeAbbreviation, string unitAbbreviation)
    {
        var n = number < 10 ? "0" + number.ToString(CultureInfo.InvariantCulture) : number.ToString(CultureInfo.InvariantCulture);
        return string.IsNullOrWhiteSpace(typeAbbreviation) ? $"{n}/{unitAbbreviation}" : $"{n}/{typeAbbreviation}-{unitAbbreviation}";
    }
}

/// <summary>
/// Văn thư cấp số và phát hành văn bản đi / nội bộ (EO-06, VT-O04, VT-O05). Văn thư là người có <c>eoffice.outgoing_doc.manage</c>
/// tại pháp nhân của văn bản. Số cấp theo sổ và năm của ngày ban hành bằng bộ đếm dùng chung với văn bản đến
/// (<see cref="EOfficeDocumentBookCounter"/>, RowVersion + thử lại; chỉ mục duy nhất (sổ, năm, số) là chốt cuối).
/// Phát hành bắt buộc tải bản đã ký (Q11: ký giấy / hệ thống khác); văn thư có thể cấp số trước rồi tải bản ký sau (PO 14/12/2026). Văn thư cũng trả lại được người soạn trước khi cấp số.
/// </summary>
public sealed class OutgoingDocumentIssueService : IOutgoingDocumentIssueService
{
    public const string SignedOwnerType = "OutgoingDocumentSigned";
    public const int MaxSignedFiles = 10;
    public const int ReasonMaxLength = 1000;
    private const int MaxNumberAttempts = 5;

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly IOutgoingDocumentReader _reader;
    private readonly IEOfficeAttachmentLinker _attachments;

    public OutgoingDocumentIssueService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions,
        IOutgoingDocumentReader reader, IEOfficeAttachmentLinker attachments)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
        _reader = reader;
        _attachments = attachments;
    }

    public Task<Result<OutgoingIssuedDto>> IssueAsync(Guid id, OutgoingIssueRequest request, CancellationToken ct = default)
        => NumberAndMaybePublishAsync(id, request, publish: true, ct);

    public Task<Result<OutgoingIssuedDto>> AssignNumberAsync(Guid id, OutgoingIssueRequest request, CancellationToken ct = default)
        => NumberAndMaybePublishAsync(id, request, publish: false, ct);

    /// <summary>Phát hành văn bản đã cấp số trước (PO 14/12/2026): chỉ cần bản đã ký; số và ngày ban hành giữ nguyên.</summary>
    public async Task<Result<OutgoingIssuedDto>> PublishAsync(Guid id, OutgoingPublishRequest request, CancellationToken ct = default)
    {
        var (me, doc, error) = await LoadAsync(id, request.RowVersionBase64, ct);
        if (doc is null) return Fail(error!);
        if (doc.Status != OutgoingDocumentStatuses.Numbered || doc.IssuedDate is not { } issuedDate)
            return Result<OutgoingIssuedDto>.Fail("DOCUMENT_NOT_NUMBERED", "Văn bản không ở trạng thái Đã cấp số. Tải lại để xem trạng thái mới nhất.");
        var signed = request.SignedAttachmentIds ?? new List<Guid>();
        var signedError = CheckSigned(signed);
        if (signedError != null) return signedError;
        var (recipients, unitMembers) = await RecipientsAsync(doc, issuedDate, ct);
        var rowVersion = doc.RowVersion;
        try
        {
            return await InTransactionAsync(async () =>
            {
                var current = await _context.EOfficeOutgoingDocuments.FirstAsync(d => d.Id == id, ct);
                if (!current.RowVersion.SequenceEqual(rowVersion))
                    return Result<OutgoingIssuedDto>.Fail(EOfficeConcurrency.ConflictCode, EOfficeConcurrency.ConflictMessage);
                current.Publish(me);
                var done = await FinishPublishAsync(current, me, signed, recipients, unitMembers, ct);
                if (!done.Success) return done;
                await _context.SaveChangesAsync(ct);
                return Result<OutgoingIssuedDto>.Ok(Issued(current), $"Đã phát hành: số {current.Symbol}.");
            }, ct);
        }
        catch (Exception ex) when (Translate(ex) is { } e)
        {
            _context.ChangeTracker.Clear();
            return Result<OutgoingIssuedDto>.Fail(e.Code, e.Message);
        }
    }

    private async Task<Result<OutgoingIssuedDto>> NumberAndMaybePublishAsync(Guid id, OutgoingIssueRequest request, bool publish, CancellationToken ct)
    {
        var (me, doc, error) = await LoadAsync(id, request.RowVersionBase64, ct);
        if (doc is null) return Fail(error!);
        if (doc.Status != OutgoingDocumentStatuses.AwaitingIssue)
            return Result<OutgoingIssuedDto>.Fail("DOCUMENT_NOT_AWAITING_ISSUE", "Văn bản không ở trạng thái Chờ phát hành. Tải lại để xem trạng thái mới nhất.");

        var today = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));
        if (request.IssuedDate == default || request.IssuedDate > today)
            return Result<OutgoingIssuedDto>.Fail("DOCUMENT_INVALID_ISSUED_DATE", "Ngày ban hành bắt buộc và không sau hôm nay.");
        if (request.IssuedDate.Year != today.Year && request.IssuedDate.Year != today.Year - 1)
            return Result<OutgoingIssuedDto>.Fail("DOCUMENT_INVALID_ISSUED_DATE", "Ngày ban hành chỉ được trong năm nay hoặc năm trước.");
        var signed = request.SignedAttachmentIds ?? new List<Guid>();
        if (publish)
        {
            var signedError = CheckSigned(signed);
            if (signedError != null) return signedError;
        }

        var book = await _context.EOfficeDocumentBooks.AsNoTracking().FirstAsync(b => b.Id == doc.BookId, ct);
        if (!book.IsActive) return Result<OutgoingIssuedDto>.Fail("DOCUMENT_BOOK_INACTIVE", "Sổ văn bản đang ngừng dùng. Nhờ quản trị bật lại sổ.");
        var unit = await _context.EOfficeLegalEntitySettings.AsNoTracking().Where(s => s.LegalEntityId == doc.LegalEntityId)
            .Select(s => s.UnitAbbreviation).FirstOrDefaultAsync(ct);
        if (string.IsNullOrWhiteSpace(unit))
            return Result<OutgoingIssuedDto>.Fail("DOCUMENT_UNIT_ABBREVIATION_REQUIRED",
                "Pháp nhân chưa khai báo chữ viết tắt đơn vị (Thiết lập Văn phòng số → Pháp nhân): chưa dựng được số ký hiệu.");
        var typeAbbreviation = await _context.EOfficeDocumentTypes.AsNoTracking().Where(t => t.Id == doc.DocumentTypeId)
            .Select(t => t.Abbreviation).FirstOrDefaultAsync(ct);
        var (recipients, unitMembers) = publish ? await RecipientsAsync(doc, request.IssuedDate, ct)
            : (new List<Guid>(), new List<OutgoingRecipientUnitMemberRow>());

        var year = request.IssuedDate.Year;
        var rowVersion = doc.RowVersion;
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                var result = await InTransactionAsync(async () =>
                {
                    // Sau một lần thử lại ChangeTracker đã xoá: nạp lại văn bản và kiểm phiên bản lần đầu đọc được.
                    var current = await _context.EOfficeOutgoingDocuments.FirstAsync(d => d.Id == id, ct);
                    if (!current.RowVersion.SequenceEqual(rowVersion))
                        return Result<OutgoingIssuedDto>.Fail(EOfficeConcurrency.ConflictCode, EOfficeConcurrency.ConflictMessage);
                    var counter = await _context.EOfficeDocumentBookCounters.FirstOrDefaultAsync(c => c.BookId == book.Id && c.Year == year, ct);
                    if (counter == null)
                    {
                        counter = new EOfficeDocumentBookCounter(book.Id, year);
                        _context.EOfficeDocumentBookCounters.Add(counter);
                    }
                    var number = counter.Next();
                    var symbol = OutgoingDocumentSymbol.Format(number, typeAbbreviation, unit.Trim());
                    current.AssignNumber(year, number, symbol, request.IssuedDate);
                    if (publish)
                    {
                        current.Publish(me);
                        var done = await FinishPublishAsync(current, me, signed, recipients, unitMembers, ct);
                        if (!done.Success) return done;
                    }
                    else
                    {
                        _context.EOfficeOutgoingDocumentLogs.Add(new EOfficeOutgoingDocumentLog(id, OutgoingDocumentLogActions.Numbered, me, current.Round,
                            string.Create(CultureInfo.InvariantCulture, $"Số {symbol}, ngày {request.IssuedDate:dd/MM/yyyy}. Chờ bản đã ký.")));
                    }
                    await _context.SaveChangesAsync(ct);
                    return Result<OutgoingIssuedDto>.Ok(Issued(current),
                        publish ? $"Đã phát hành: số {symbol}." : $"Đã cấp số {symbol}. Tải bản đã ký lên để phát hành.");
                }, ct);
                return result;
            }
            // Hai văn bản cùng sổ cấp số cùng lúc: bộ đếm đổi phiên bản hoặc trùng — đọc lại bộ đếm và lấy số kế tiếp.
            catch (Exception ex) when (attempt < MaxNumberAttempts && IsNumberRace(ex))
            {
                _context.ChangeTracker.Clear();
            }
            catch (Exception ex) when (Translate(ex) is { } e)
            {
                _context.ChangeTracker.Clear();
                return Result<OutgoingIssuedDto>.Fail(e.Code, e.Message);
            }
        }
    }

    private static Result<OutgoingIssuedDto>? CheckSigned(List<Guid> signed)
    {
        if (signed.Count == 0) return Result<OutgoingIssuedDto>.Fail("DOCUMENT_SIGNED_FILE_REQUIRED", "Tải lên bản đã ký trước khi phát hành.");
        if (signed.Count > MaxSignedFiles) return Result<OutgoingIssuedDto>.Fail("DOCUMENT_TOO_MANY_FILES", $"Tối đa {MaxSignedFiles} tệp bản đã ký.");
        return null;
    }

    private static OutgoingIssuedDto Issued(EOfficeOutgoingDocument d)
        => new() { Id = d.Id, Year = d.Year ?? 0, OutgoingNumber = d.OutgoingNumber ?? 0, Symbol = d.Symbol ?? string.Empty };

    /// <summary>Người nhận đích danh, và người của phòng ban nơi nhận chốt tại ngày ban hành (không lặp với người đích danh).</summary>
    private async Task<(List<Guid> Recipients, List<OutgoingRecipientUnitMemberRow> UnitMembers)> RecipientsAsync(
        EOfficeOutgoingDocument doc, DateOnly issuedDate, CancellationToken ct)
    {
        var recipients = await _context.EOfficeOutgoingDocumentRecipients.AsNoTracking().Where(r => r.DocumentId == doc.Id && r.SourceOrgUnitId == null)
            .Select(r => r.UserId).ToListAsync(ct);
        var units = await _context.EOfficeOutgoingDocumentRecipientUnits.AsNoTracking().Where(r => r.DocumentId == doc.Id)
            .Select(r => r.OrgUnitId).ToListAsync(ct);
        var unitMembers = units.Count == 0 ? new List<OutgoingRecipientUnitMemberRow>()
            : ((await _reader.GetRecipientUnitMembersAsync(doc.LegalEntityId, units, issuedDate, ct)) ?? Array.Empty<OutgoingRecipientUnitMemberRow>())
                .Where(m => !recipients.Contains(m.UserId)).GroupBy(m => m.UserId).Select(g => g.First()).ToList();
        return (recipients, unitMembers);
    }

    /// <summary>Phần chung của phát hành: gắn bản ký, chốt người nhận theo phòng ban, ghi lịch sử, phát sự kiện thông báo.</summary>
    private async Task<Result<OutgoingIssuedDto>> FinishPublishAsync(EOfficeOutgoingDocument current, Guid me, List<Guid> signed,
        List<Guid> recipients, List<OutgoingRecipientUnitMemberRow> unitMembers, CancellationToken ct)
    {
        var id = current.Id;
        var linked = await _attachments.SyncAsync(SignedOwnerType, id, current.LegalEntityId, signed, ct);
        if (!linked.Success) return Fail(linked);
        var stale = await _context.EOfficeOutgoingDocumentRecipients.Where(r => r.DocumentId == id && r.SourceOrgUnitId != null).ToListAsync(ct);
        _context.EOfficeOutgoingDocumentRecipients.RemoveRange(stale);
        foreach (var m in unitMembers)
            _context.EOfficeOutgoingDocumentRecipients.Add(new EOfficeOutgoingDocumentRecipient(id, m.UserId, m.OrgUnitId));
        _context.EOfficeOutgoingDocumentLogs.Add(new EOfficeOutgoingDocumentLog(id, OutgoingDocumentLogActions.Issued, me, current.Round,
            string.Create(CultureInfo.InvariantCulture, $"Số {current.Symbol}, ngày {current.IssuedDate:dd/MM/yyyy}.")));
        current.AddDomainEvent(new OutgoingDocumentIssuedEvent
        {
            DocumentId = id, ActorUserId = me, DrafterUserId = current.CreatedByUserId, RecipientUserIds = recipients.Concat(unitMembers.Select(m => m.UserId)).ToList(),
        });
        return Result<OutgoingIssuedDto>.Ok(Issued(current));
    }

    public async Task<Result> ReturnAsync(Guid id, OutgoingClerkReturnRequest request, CancellationToken ct = default)
    {
        var (me, doc, error) = await LoadAsync(id, request.RowVersionBase64, ct);
        if (doc is null) return error!;
        var reason = (request.Reason ?? string.Empty).Trim();
        if (reason.Length == 0) return Result.Fail("DOCUMENT_RETURN_REASON_REQUIRED", "Ghi lý do trả lại.");
        if (reason.Length > ReasonMaxLength) return Result.Fail("DOCUMENT_RETURN_REASON_REQUIRED", $"Lý do tối đa {ReasonMaxLength} ký tự.");
        try
        {
            doc.ReturnFromClerk();
            _context.EOfficeOutgoingDocumentLogs.Add(new EOfficeOutgoingDocumentLog(id, OutgoingDocumentLogActions.ClerkReturned, me, doc.Round, reason));
            doc.AddDomainEvent(new OutgoingDocumentReturnedEvent { DocumentId = id, ActorUserId = me, DrafterUserId = doc.CreatedByUserId, Comment = reason });
            await _context.SaveChangesAsync(ct);
            return Result.Ok("Đã trả lại người soạn.");
        }
        catch (Exception ex) when (Translate(ex) is { } e)
        {
            _context.ChangeTracker.Clear();
            return Result.Fail(e.Code, e.Message);
        }
    }

    /// <summary>Đăng nhập; văn thư của pháp nhân (thấy văn bản theo SQL, có quyền manage); đúng phiên bản.</summary>
    private async Task<(Guid Me, EOfficeOutgoingDocument? Doc, Result? Error)> LoadAsync(Guid id, string? rowVersion, CancellationToken ct)
    {
        if (_currentUser.UserId is not { } me) return (Guid.Empty, null, Result.Fail("UNAUTHORIZED", "Bạn chưa đăng nhập."));
        var access = await _reader.GetAccessAsync(id, me, ct);
        if (access is null) return (me, null, Result.Fail("NOT_FOUND", "Không tìm thấy văn bản hoặc bạn không có quyền xem."));
        var doc = await _context.EOfficeOutgoingDocuments.FirstOrDefaultAsync(d => d.Id == id, ct);
        if (doc is null) return (me, null, Result.Fail("NOT_FOUND", "Không tìm thấy văn bản."));
        if (!await EOfficePermissions.HasAsync(_permissions, me, EOfficePermissions.OutgoingDocManage, doc.LegalEntityId, ct))
            return (me, null, Result.Fail("FORBIDDEN", "Chỉ văn thư của pháp nhân được cấp số và phát hành."));
        var conflict = EOfficeConcurrency.Check(doc.RowVersion, rowVersion);
        if (conflict != null) return (me, null, conflict);
        return (me, doc, null);
    }

    private async Task<Result<OutgoingIssuedDto>> InTransactionAsync(Func<Task<Result<OutgoingIssuedDto>>> work, CancellationToken ct)
    {
        if (_context.Database.CurrentTransaction != null || _context.Database.ProviderName == "Microsoft.EntityFrameworkCore.InMemory")
            return await Guarded();
        var strategy = _context.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            await using var tx = await _context.Database.BeginTransactionAsync(ct);
            var result = await Guarded();
            if (result.Success) await tx.CommitAsync(ct);
            else await tx.RollbackAsync(ct);
            return result;
        });

        async Task<Result<OutgoingIssuedDto>> Guarded()
        {
            var r = await work();
            if (!r.Success) _context.ChangeTracker.Clear();
            return r;
        }
    }

    private static bool IsNumberRace(Exception ex)
        => ex is DbUpdateConcurrencyException || (ex is DbUpdateException d && EOfficeConcurrency.IsDuplicateKey(d));

    private static Result<OutgoingIssuedDto> Fail(Result r) => Result<OutgoingIssuedDto>.Fail(r.ErrorCode ?? "VALIDATION_ERROR", r.Message ?? string.Empty);

    private static (string Code, string Message)? Translate(Exception ex) => ex switch
    {
        BusinessRuleViolationException b => (b.Code, b.Message),
        DbUpdateConcurrencyException => (EOfficeConcurrency.ConflictCode, EOfficeConcurrency.ConflictMessage),
        DbUpdateException d when EOfficeConcurrency.IsDuplicateKey(d) => (EOfficeConcurrency.ConflictCode, EOfficeConcurrency.ConflictMessage),
        _ => null
    };
}

/// <summary>Bản đã ký của văn bản đi (EO-06): văn thư tải lên; ai xem được nội dung văn bản thì mở được.</summary>
public sealed class OutgoingDocumentSignedAttachmentOwner : IEOfficeAttachmentOwner
{
    private readonly IOutgoingDocumentReader _reader;

    public OutgoingDocumentSignedAttachmentOwner(IOutgoingDocumentReader reader) => _reader = reader;

    public string OwnerType => OutgoingDocumentIssueService.SignedOwnerType;
    public string UploadPermissionCode => EOfficePermissions.OutgoingDocManage;

    public async Task<bool> CanViewAsync(Guid userId, Guid ownerId, CancellationToken ct = default)
        => (await _reader.GetAccessAsync(ownerId, userId, ct))?.CanViewContent == true;
}
