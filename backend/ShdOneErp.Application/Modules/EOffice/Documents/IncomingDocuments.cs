using System.Globalization;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.EOffice.Files;
using ShdOneErp.Application.Modules.EOffice.Shared;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.EOffice;

namespace ShdOneErp.Application.Modules.EOffice.Documents;

// ------------------------------------------------------------------ DTO

public sealed class IncomingDocumentQuery
{
    public Guid? LegalEntityId { get; set; }
    public Guid? BookId { get; set; }
    public int? Year { get; set; }
    public string? Status { get; set; }
    public string? Urgency { get; set; }
    public Guid? DocumentTypeId { get; set; }
    public DateOnly? FromDate { get; set; }
    public DateOnly? ToDate { get; set; }
    public string? SearchTerm { get; set; }
    /// <summary>"Cần tôi xử lý": tôi là chủ trì hoặc phối hợp của lượt đang xử lý (SPEC §2.1).</summary>
    public bool Mine { get; set; }
    /// <summary>Người xử lý: chủ trì hoặc phối hợp của lượt đang xử lý, hoặc của lượt đã hoàn thành văn bản (VT-L01).</summary>
    public Guid? HandlerUserId { get; set; }
    /// <summary>Một phần tên cơ quan ban hành (VT-L01).</summary>
    public string? IssuingAuthority { get; set; }
    public string? SortBy { get; set; }
    public string? SortOrder { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 25;
}

public sealed class IncomingDocumentListItemDto
{
    public Guid Id { get; set; }
    public Guid LegalEntityId { get; set; }
    public string LegalEntityName { get; set; } = string.Empty;
    public Guid BookId { get; set; }
    public string BookName { get; set; } = string.Empty;
    public int Year { get; set; }
    public int IncomingNumber { get; set; }
    public DateTime ReceivedDate { get; set; }
    public Guid DocumentTypeId { get; set; }
    public string DocumentTypeName { get; set; } = string.Empty;
    public string Symbol { get; set; } = string.Empty;
    public string Summary { get; set; } = string.Empty;
    public string IssuingAuthority { get; set; } = string.Empty;
    public DateTime SignedDate { get; set; }
    public DateTime? DueDate { get; set; }
    public string Urgency { get; set; } = DocumentUrgencies.Normal;
    public string Confidentiality { get; set; } = DocumentConfidentialities.Normal;
    public string Status { get; set; } = IncomingDocumentStatuses.AwaitingAssignment;
    public bool IsOverdue { get; set; }
    public bool CanViewContent { get; set; }
    public int AttachmentCount { get; set; }
    /// <summary>Người chủ trì đang giữ việc (EO-04).</summary>
    public Guid? LeadUserId { get; set; }
    public string? LeadName { get; set; }
}

public sealed class IncomingAssignmentPersonDto
{
    public Guid AssignmentId { get; set; }
    public Guid UserId { get; set; }
    public string? FullName { get; set; }
    public string? EmployeeCode { get; set; }
}

public sealed class IncomingAssignmentDto
{
    public Guid Id { get; set; }
    public Guid? ParentAssignmentId { get; set; }
    public int Level { get; set; }
    public Guid AssignerUserId { get; set; }
    public string? AssignerName { get; set; }
    public Guid LeadUserId { get; set; }
    public string? LeadName { get; set; }
    public string? LeadEmployeeCode { get; set; }
    public DateTime? DueDate { get; set; }
    public string? Direction { get; set; }
    public string Status { get; set; } = IncomingAssignmentStatuses.Active;
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? ClosedAtUtc { get; set; }
    public byte[]? RowVersion { get; set; }
    public List<IncomingAssignmentPersonDto> Coordinators { get; set; } = new();
}

public sealed class IncomingDocumentLogDto
{
    public Guid Id { get; set; }
    public string Action { get; set; } = string.Empty;
    public Guid ActorUserId { get; set; }
    public string? ActorName { get; set; }
    public string? Note { get; set; }
    public string? ChangesJson { get; set; }
    public DateTime CreatedAtUtc { get; set; }
}

public sealed class IncomingDocumentDto
{
    public Guid Id { get; set; }
    public Guid LegalEntityId { get; set; }
    public string LegalEntityName { get; set; } = string.Empty;
    public Guid BookId { get; set; }
    public string BookName { get; set; } = string.Empty;
    public int Year { get; set; }
    public int IncomingNumber { get; set; }
    public DateTime ReceivedDate { get; set; }
    public Guid DocumentTypeId { get; set; }
    public string DocumentTypeName { get; set; } = string.Empty;
    public string Symbol { get; set; } = string.Empty;
    public string Summary { get; set; } = string.Empty;
    public string IssuingAuthority { get; set; } = string.Empty;
    public string? SignerName { get; set; }
    public DateTime SignedDate { get; set; }
    public DateTime? DueDate { get; set; }
    public string Urgency { get; set; } = DocumentUrgencies.Normal;
    public string Confidentiality { get; set; } = DocumentConfidentialities.Normal;
    public string Status { get; set; } = IncomingDocumentStatuses.AwaitingAssignment;
    public bool IsOverdue { get; set; }
    public bool CanViewContent { get; set; }
    public bool CanEdit { get; set; }
    /// <summary>Lãnh đạo pháp nhân, văn bản Chờ phân công.</summary>
    public bool CanAssign { get; set; }
    /// <summary>Đổi phân công / gia hạn: lãnh đạo pháp nhân hoặc người giao lượt đang xử lý.</summary>
    public bool CanManage { get; set; }
    public bool IsLead { get; set; }
    public bool IsCoordinator { get; set; }
    public DateTime? CompletedAtUtc { get; set; }
    public Guid? CompletedByUserId { get; set; }
    public string? CompletedByName { get; set; }
    public string? ResultNote { get; set; }
    public Guid CreatedByUserId { get; set; }
    public string? CreatedByName { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;
    /// <summary>Rỗng khi người xem không được xem nội dung (độ mật — VT-S02).</summary>
    public List<EOfficeAttachmentDto> Attachments { get; set; } = new();
    public List<IncomingDocumentLogDto> Logs { get; set; } = new();
    public List<IncomingAssignmentDto> Assignments { get; set; } = new();
    /// <summary>Tệp kết quả xử lý (người chủ trì đính kèm); cùng điều kiện xem như tệp văn bản.</summary>
    public List<EOfficeAttachmentDto> ResultAttachments { get; set; } = new();
}

public sealed class IncomingDocumentDuplicateDto
{
    public Guid Id { get; set; }
    public Guid BookId { get; set; }
    public string BookName { get; set; } = string.Empty;
    public int Year { get; set; }
    public int IncomingNumber { get; set; }
    public DateTime ReceivedDate { get; set; }
    public string Symbol { get; set; } = string.Empty;
    public string IssuingAuthority { get; set; } = string.Empty;
    public string Summary { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
}

public sealed class IncomingDocumentDuplicateQuery
{
    public Guid LegalEntityId { get; set; }
    public DateOnly ReceivedDate { get; set; }
    public string Symbol { get; set; } = string.Empty;
    public string IssuingAuthority { get; set; } = string.Empty;
    public Guid? ExcludeId { get; set; }
}

public sealed class SaveIncomingDocumentRequest
{
    /// <summary>Chỉ dùng khi vào sổ; sửa sổ không đổi được sổ.</summary>
    public Guid BookId { get; set; }
    public DateOnly ReceivedDate { get; set; }
    public Guid DocumentTypeId { get; set; }
    public string Symbol { get; set; } = string.Empty;
    public string Summary { get; set; } = string.Empty;
    public string IssuingAuthority { get; set; } = string.Empty;
    public string? SignerName { get; set; }
    public DateOnly SignedDate { get; set; }
    public DateOnly? DueDate { get; set; }
    public string Urgency { get; set; } = DocumentUrgencies.Normal;
    public string Confidentiality { get; set; } = DocumentConfidentialities.Normal;
    public List<Guid> AttachmentIds { get; set; } = new();
    /// <summary>Văn thư đã xem cảnh báo trùng (VT-I02) và vẫn vào sổ.</summary>
    public bool ConfirmDuplicate { get; set; }
    public string? RowVersionBase64 { get; set; }

    public IncomingDocumentValues ToValues() => new(ReceivedDate, DocumentTypeId, Symbol, Summary, IssuingAuthority, SignerName, SignedDate,
        DueDate, Urgency, Confidentiality);
}

public sealed class IncomingDocumentSavedDto
{
    public Guid Id { get; set; }
    public int Year { get; set; }
    public int IncomingNumber { get; set; }
}

public sealed class IncomingDocumentAccessRow
{
    public Guid DocumentId { get; set; }
    public bool IsClerk { get; set; }
    public bool IsLeader { get; set; }
    public bool CanViewContent { get; set; }
}

public sealed class IncomingAssigneeCandidateDto
{
    public Guid UserId { get; set; }
    public string FullName { get; set; } = string.Empty;
    public string? EmployeeCode { get; set; }
    public string? OrgUnitName { get; set; }
    public string? JobTitle { get; set; }
}

// ------------------------------------------------------------------ hợp đồng

public interface IIncomingDocumentReader
{
    Task<PagedResult<IncomingDocumentListItemDto>> GetPagedAsync(Guid userId, IncomingDocumentQuery query, CancellationToken ct = default);
    Task<IncomingDocumentDto?> GetByIdAsync(Guid id, Guid userId, CancellationToken ct = default);
    Task<IReadOnlyList<IncomingDocumentDuplicateDto>> FindDuplicatesAsync(Guid userId, Guid legalEntityId, int year, string symbolKey,
        string authorityKey, Guid? excludeId, CancellationToken ct = default);
    Task<IncomingDocumentAccessRow?> GetAccessAsync(Guid id, Guid userId, CancellationToken ct = default);
    Task<IReadOnlyList<IncomingAssigneeCandidateDto>> SearchAssigneesAsync(Guid documentId, Guid userId, string? search, CancellationToken ct = default);
    /// <summary>Người xử lý của các văn bản người dùng thấy được (cho ô lọc VT-L01).</summary>
    Task<IReadOnlyList<IncomingAssigneeCandidateDto>> GetHandlersAsync(Guid userId, CancellationToken ct = default);
}

public interface IIncomingDocumentService
{
    Task<Result<PagedResult<IncomingDocumentListItemDto>>> GetPagedAsync(IncomingDocumentQuery query, CancellationToken ct = default);
    Task<Result<IncomingDocumentDto>> GetByIdAsync(Guid id, CancellationToken ct = default);
    Task<Result<IReadOnlyList<IncomingAssigneeCandidateDto>>> GetHandlersAsync(CancellationToken ct = default);
    Task<Result<IReadOnlyList<IncomingDocumentDuplicateDto>>> FindDuplicatesAsync(IncomingDocumentDuplicateQuery query, CancellationToken ct = default);
    Task<Result<IncomingDocumentSavedDto>> RegisterAsync(SaveIncomingDocumentRequest request, CancellationToken ct = default);
    Task<Result<IncomingDocumentSavedDto>> UpdateAsync(Guid id, SaveIncomingDocumentRequest request, CancellationToken ct = default);
}

// ------------------------------------------------------------------ service

/// <summary>
/// Văn bản đến — vào sổ và sửa sổ (EO-03). Vào sổ cần <c>eoffice.incoming_doc.create</c>, sửa sổ cần <c>eoffice.incoming_doc.edit</c>,
/// đều tại pháp nhân của sổ. Ai xem được văn bản nào tính trong SQL (<c>fn_EOffice_IncomingDocument_Access</c>).
/// </summary>
public sealed class IncomingDocumentService : IIncomingDocumentService
{
    public const string AttachmentOwnerType = "IncomingDocument";
    public const int MaxAttachments = 20;
    public const string DuplicateCode = "DOCUMENT_DUPLICATE";
    private const int MaxNumberAttempts = 5;

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly IIncomingDocumentReader _reader;
    private readonly IEOfficeAttachmentLinker _attachments;
    private readonly IEOfficeFileReader _files;

    public IncomingDocumentService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions,
        IIncomingDocumentReader reader, IEOfficeAttachmentLinker attachments, IEOfficeFileReader files)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
        _reader = reader;
        _attachments = attachments;
        _files = files;
    }

    // ------------------------------------------------------------------ đọc

    public async Task<Result<PagedResult<IncomingDocumentListItemDto>>> GetPagedAsync(IncomingDocumentQuery query, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Result<PagedResult<IncomingDocumentListItemDto>>.Fail("UNAUTHORIZED", "Bạn chưa đăng nhập.");
        return Result<PagedResult<IncomingDocumentListItemDto>>.Ok(await _reader.GetPagedAsync(me, query, ct));
    }

    public async Task<Result<IReadOnlyList<IncomingAssigneeCandidateDto>>> GetHandlersAsync(CancellationToken ct = default)
        => _currentUser.UserId is { } me
            ? Result<IReadOnlyList<IncomingAssigneeCandidateDto>>.Ok(await _reader.GetHandlersAsync(me, ct))
            : Result<IReadOnlyList<IncomingAssigneeCandidateDto>>.Fail("UNAUTHORIZED", "Bạn chưa đăng nhập.");

    public async Task<Result<IncomingDocumentDto>> GetByIdAsync(Guid id, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Result<IncomingDocumentDto>.Fail("UNAUTHORIZED", "Bạn chưa đăng nhập.");
        var dto = await _reader.GetByIdAsync(id, me, ct);
        if (dto == null) return Result<IncomingDocumentDto>.Fail("NOT_FOUND", "Không tìm thấy văn bản hoặc bạn không có quyền xem.");
        if (dto.CanViewContent)
        {
            dto.Attachments = (await _files.GetAttachmentsByOwnerAsync(AttachmentOwnerType, id, ct)).ToList();
            dto.ResultAttachments = (await _files.GetAttachmentsByOwnerAsync(IncomingDocumentWorkflowService.ResultOwnerType, id, ct)).ToList();
        }
        return Result<IncomingDocumentDto>.Ok(dto);
    }

    public async Task<Result<IReadOnlyList<IncomingDocumentDuplicateDto>>> FindDuplicatesAsync(IncomingDocumentDuplicateQuery query,
        CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Result<IReadOnlyList<IncomingDocumentDuplicateDto>>.Fail("UNAUTHORIZED", "Bạn chưa đăng nhập.");
        var symbolKey = EOfficeIncomingDocument.MatchKey(query.Symbol);
        var authorityKey = EOfficeIncomingDocument.MatchKey(query.IssuingAuthority);
        if (query.LegalEntityId == Guid.Empty || symbolKey.Length == 0 || authorityKey.Length == 0)
            return Result<IReadOnlyList<IncomingDocumentDuplicateDto>>.Ok(Array.Empty<IncomingDocumentDuplicateDto>());
        var rows = await _reader.FindDuplicatesAsync(me, query.LegalEntityId, query.ReceivedDate.Year, symbolKey, authorityKey, query.ExcludeId, ct);
        return Result<IReadOnlyList<IncomingDocumentDuplicateDto>>.Ok(rows);
    }

    // ------------------------------------------------------------------ vào sổ

    public async Task<Result<IncomingDocumentSavedDto>> RegisterAsync(SaveIncomingDocumentRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Result<IncomingDocumentSavedDto>.Fail("UNAUTHORIZED", "Bạn chưa đăng nhập.");
        var book = await _context.EOfficeDocumentBooks.AsNoTracking().FirstOrDefaultAsync(b => b.Id == request.BookId, ct);
        if (book == null || book.Kind != DocumentBookKinds.Incoming)
            return Result<IncomingDocumentSavedDto>.Fail("DOCUMENT_INVALID_BOOK", "Chọn một sổ văn bản đến.");
        if (!await EOfficePermissions.HasAsync(_permissions, me, EOfficePermissions.IncomingDocCreate, book.LegalEntityId, ct))
            return Result<IncomingDocumentSavedDto>.Fail("FORBIDDEN", "Bạn không có quyền vào sổ văn bản đến của pháp nhân này.");
        if (!book.IsActive)
            return Result<IncomingDocumentSavedDto>.Fail("DOCUMENT_BOOK_INACTIVE", "Sổ văn bản đang ngừng dùng.");

        var check = await ValidateAsync(request, book.LegalEntityId, null, null, ct);
        if (!check.Success) return Fail(check);

        var year = request.ReceivedDate.Year;
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                var saved = await InTransactionAsync(async () =>
                {
                    var counter = await _context.EOfficeDocumentBookCounters.FirstOrDefaultAsync(c => c.BookId == book.Id && c.Year == year, ct);
                    if (counter == null)
                    {
                        counter = new EOfficeDocumentBookCounter(book.Id, year);
                        _context.EOfficeDocumentBookCounters.Add(counter);
                    }
                    var number = counter.Next();
                    var document = new EOfficeIncomingDocument(book.LegalEntityId, book.Id, number, request.ToValues(), me);
                    _context.EOfficeIncomingDocuments.Add(document);
                    _context.EOfficeIncomingDocumentLogs.Add(new EOfficeIncomingDocumentLog(document.Id, IncomingDocumentLogActions.Registered, me));
                    var linked = await _attachments.SyncAsync(AttachmentOwnerType, document.Id, book.LegalEntityId, request.AttachmentIds, ct);
                    if (!linked.Success) return Fail(linked);
                    await _context.SaveChangesAsync(ct);
                    return Result<IncomingDocumentSavedDto>.Ok(new IncomingDocumentSavedDto { Id = document.Id, Year = year, IncomingNumber = number },
                        string.Create(CultureInfo.InvariantCulture, $"Đã vào sổ: số đến {number}/{year}."));
                }, ct);
                if (!saved.Success) _context.ChangeTracker.Clear();
                return saved;
            }
            // Hai người vào sổ cùng lúc: bộ đếm đổi phiên bản hoặc trùng (sổ, năm) — đọc lại bộ đếm và lấy số kế tiếp.
            catch (Exception ex) when (attempt < MaxNumberAttempts && IsNumberRace(ex))
            {
                _context.ChangeTracker.Clear();
            }
            catch (Exception ex) when (Translate(ex) is { } e)
            {
                _context.ChangeTracker.Clear();
                return Result<IncomingDocumentSavedDto>.Fail(e.Code, e.Message);
            }
        }
    }

    // ------------------------------------------------------------------ sửa sổ (VT-I06)

    public async Task<Result<IncomingDocumentSavedDto>> UpdateAsync(Guid id, SaveIncomingDocumentRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Result<IncomingDocumentSavedDto>.Fail("UNAUTHORIZED", "Bạn chưa đăng nhập.");
        var document = await _context.EOfficeIncomingDocuments.FirstOrDefaultAsync(d => d.Id == id, ct);
        if (document == null) return Result<IncomingDocumentSavedDto>.Fail("NOT_FOUND", "Không tìm thấy văn bản.");
        if (!await EOfficePermissions.HasAsync(_permissions, me, EOfficePermissions.IncomingDocEdit, document.LegalEntityId, ct))
            return Result<IncomingDocumentSavedDto>.Fail("FORBIDDEN", "Bạn không có quyền sửa sổ văn bản đến của pháp nhân này.");
        if (request.BookId != Guid.Empty && request.BookId != document.BookId)
            return Result<IncomingDocumentSavedDto>.Fail("DOCUMENT_BOOK_LOCKED", "Không chuyển được văn bản sang sổ khác sau khi vào sổ.");
        var conflict = EOfficeConcurrency.Check(document.RowVersion, request.RowVersionBase64);
        if (conflict != null) return Fail(conflict);

        var check = await ValidateAsync(request, document.LegalEntityId, document.Id, document.DocumentTypeId, ct);
        if (!check.Success) return Fail(check);

        var before = await SnapshotAsync(document, ct);
        try
        {
            document.Update(request.ToValues(), me);
            var linked = await _attachments.SyncAsync(AttachmentOwnerType, document.Id, document.LegalEntityId, request.AttachmentIds, ct);
            if (!linked.Success) return Fail(linked);
            var after = await SnapshotAsync(document, ct, request.AttachmentIds.Count);
            var changes = before.Diff(after);
            if (changes.Count > 0)
                _context.EOfficeIncomingDocumentLogs.Add(new EOfficeIncomingDocumentLog(document.Id, IncomingDocumentLogActions.Updated, me,
                    changesJson: JsonSerializer.Serialize(changes, JsonOptions)));
            await _context.SaveChangesAsync(ct);
            return Result<IncomingDocumentSavedDto>.Ok(new IncomingDocumentSavedDto { Id = document.Id, Year = document.Year, IncomingNumber = document.IncomingNumber },
                changes.Count > 0 ? "Đã lưu thông tin sổ." : "Không có thay đổi.");
        }
        catch (Exception ex) when (Translate(ex) is { } e)
        {
            return Result<IncomingDocumentSavedDto>.Fail(e.Code, e.Message);
        }
    }

    // ------------------------------------------------------------------ dùng chung

    /// <summary>Loại văn bản, số tệp, cảnh báo trùng. Loại đang dùng của văn bản cũ được giữ dù đã ngừng dùng.</summary>
    private async Task<Result> ValidateAsync(SaveIncomingDocumentRequest request, Guid legalEntityId, Guid? excludeId, Guid? currentTypeId,
        CancellationToken ct)
    {
        var type = await _context.EOfficeDocumentTypes.AsNoTracking().FirstOrDefaultAsync(t => t.Id == request.DocumentTypeId, ct);
        if (type == null || !type.ForIncoming || (!type.IsActive && type.Id != currentTypeId))
            return Result.Fail("DOCUMENT_TYPE_REQUIRED", "Chọn một loại văn bản đang dùng cho văn bản đến.");
        var count = request.AttachmentIds?.Count ?? 0;
        if (count == 0) return Result.Fail("DOCUMENT_FILE_REQUIRED", "Đính kèm ít nhất một tệp văn bản.");
        if (count > MaxAttachments) return Result.Fail("DOCUMENT_TOO_MANY_FILES", $"Tối đa {MaxAttachments} tệp đính kèm.");

        if (!request.ConfirmDuplicate)
        {
            var symbolKey = EOfficeIncomingDocument.MatchKey(request.Symbol);
            var authorityKey = EOfficeIncomingDocument.MatchKey(request.IssuingAuthority);
            var year = request.ReceivedDate.Year;
            var duplicate = await _context.EOfficeIncomingDocuments.AsNoTracking()
                .Where(d => d.LegalEntityId == legalEntityId && d.Year == year && d.SymbolKey == symbolKey && d.AuthorityKey == authorityKey
                            && (excludeId == null || d.Id != excludeId))
                .OrderByDescending(d => d.ReceivedDate)
                .Select(d => new { d.IncomingNumber, d.Year })
                .FirstOrDefaultAsync(ct);
            if (duplicate != null)
                return Result.Fail(DuplicateCode, string.Create(CultureInfo.InvariantCulture,
                    $"Văn bản cùng số ký hiệu và cơ quan ban hành đã vào sổ năm {duplicate.Year} (số đến {duplicate.IncomingNumber}). Xác nhận nếu vẫn vào sổ."));
        }
        return Result.Ok();
    }

    private async Task<Snapshot> SnapshotAsync(EOfficeIncomingDocument d, CancellationToken ct, int? attachmentCount = null)
    {
        var typeName = await _context.EOfficeDocumentTypes.AsNoTracking().Where(t => t.Id == d.DocumentTypeId).Select(t => t.Name).FirstOrDefaultAsync(ct);
        var files = attachmentCount ?? await _context.EOfficeAttachments.AsNoTracking().CountAsync(a => a.OwnerType == AttachmentOwnerType && a.OwnerId == d.Id, ct);
        return new Snapshot(new (string, string?)[]
        {
            ("Ngày đến", Day(d.ReceivedDate)),
            ("Loại văn bản", typeName),
            ("Số ký hiệu", d.Symbol),
            ("Trích yếu", d.Summary),
            ("Cơ quan ban hành", d.IssuingAuthority),
            ("Người ký", d.SignerName),
            ("Ngày ký", Day(d.SignedDate)),
            ("Hạn xử lý", d.DueDate is { } due ? Day(due) : null),
            ("Độ khẩn", d.Urgency),
            ("Độ mật", d.Confidentiality),
            ("Số tệp đính kèm", files.ToString(CultureInfo.InvariantCulture)),
        });
    }

    private static string Day(DateOnly d) => d.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture);

    private sealed record Snapshot(IReadOnlyList<(string Field, string? Value)> Values)
    {
        public List<FieldChange> Diff(Snapshot after)
        {
            var list = new List<FieldChange>();
            for (var i = 0; i < Values.Count; i++)
                if (!string.Equals(Values[i].Value, after.Values[i].Value, StringComparison.Ordinal))
                    list.Add(new FieldChange(Values[i].Field, Values[i].Value, after.Values[i].Value));
            return list;
        }
    }

    private sealed record FieldChange(string Field, string? Before, string? After);

    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
    };

    /// <summary>Lưu trong một transaction (bộ đếm + văn bản + lịch sử + tệp). Ứng dụng bật thử lại nên chạy qua execution strategy.</summary>
    private async Task<Result<T>> InTransactionAsync<T>(Func<Task<Result<T>>> work, CancellationToken ct)
    {
        if (_context.Database.CurrentTransaction != null || _context.Database.ProviderName == "Microsoft.EntityFrameworkCore.InMemory")
            return await work();
        var strategy = _context.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            await using var tx = await _context.Database.BeginTransactionAsync(ct);
            var result = await work();
            if (result.Success) await tx.CommitAsync(ct);
            else await tx.RollbackAsync(ct);
            return result;
        });
    }

    private static bool IsNumberRace(Exception ex)
        => ex is DbUpdateConcurrencyException || (ex is DbUpdateException d && EOfficeConcurrency.IsDuplicateKey(d));

    private static Result<IncomingDocumentSavedDto> Fail(Result r) => Result<IncomingDocumentSavedDto>.Fail(r.ErrorCode ?? "VALIDATION_ERROR", r.Message ?? string.Empty);

    private static (string Code, string Message)? Translate(Exception ex) => ex switch
    {
        BusinessRuleViolationException b => (b.Code, b.Message),
        DbUpdateConcurrencyException => (EOfficeConcurrency.ConflictCode, EOfficeConcurrency.ConflictMessage),
        DbUpdateException d when EOfficeConcurrency.IsDuplicateKey(d) => (EOfficeConcurrency.ConflictCode,
            "Có người vừa vào sổ cùng lúc. Bấm Lưu lại để lấy số đến kế tiếp."),
        _ => null
    };
}

/// <summary>Tệp của văn bản đến: chỉ người xem được nội dung văn bản (VT-S01 + độ mật VT-S02) mở được.</summary>
public sealed class IncomingDocumentAttachmentOwner : IEOfficeAttachmentOwner
{
    private readonly IIncomingDocumentReader _reader;

    public IncomingDocumentAttachmentOwner(IIncomingDocumentReader reader) => _reader = reader;

    public string OwnerType => IncomingDocumentService.AttachmentOwnerType;
    public string UploadPermissionCode => EOfficePermissions.IncomingDocCreate;

    public async Task<bool> CanViewAsync(Guid userId, Guid ownerId, CancellationToken ct = default)
        => (await _reader.GetAccessAsync(ownerId, userId, ct))?.CanViewContent == true;
}
