using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.EOffice.Files;
using ShdOneErp.Application.Modules.EOffice.Shared;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.EOffice;
using ShdOneErp.Domain.Events;

namespace ShdOneErp.Application.Modules.EOffice.Documents;

// ------------------------------------------------------------------ DTO

public sealed class OutgoingDocumentQuery
{
    public Guid? LegalEntityId { get; set; }
    public Guid? BookId { get; set; }
    public string? Status { get; set; }
    /// <summary>Năm cấp số (chỉ văn bản đã phát hành).</summary>
    public int? Year { get; set; }
    public string? Urgency { get; set; }
    public Guid? DocumentTypeId { get; set; }
    /// <summary>Khoảng ngày: ngày ban hành nếu đã phát hành, ngày tạo dự thảo nếu chưa.</summary>
    public DateOnly? FromDate { get; set; }
    public DateOnly? ToDate { get; set; }
    public string? SearchTerm { get; set; }
    /// <summary>"Việc chờ tôi": đến lượt tôi duyệt, hoặc dự thảo của tôi đang Dự thảo / Bị trả lại.</summary>
    public bool Mine { get; set; }
    public string? SortOrder { get; set; }
    public int PageNumber { get; set; } = 1;
    public int PageSize { get; set; } = 25;
}

public sealed class OutgoingDocumentListItemDto
{
    public Guid Id { get; set; }
    public Guid LegalEntityId { get; set; }
    public string LegalEntityName { get; set; } = string.Empty;
    public Guid BookId { get; set; }
    public string BookName { get; set; } = string.Empty;
    public string BookKind { get; set; } = DocumentBookKinds.Outgoing;
    public Guid DocumentTypeId { get; set; }
    public string DocumentTypeName { get; set; } = string.Empty;
    public string Summary { get; set; } = string.Empty;
    public string? ExternalRecipients { get; set; }
    public string Urgency { get; set; } = DocumentUrgencies.Normal;
    public string Confidentiality { get; set; } = DocumentConfidentialities.Normal;
    public string Status { get; set; } = OutgoingDocumentStatuses.Draft;
    public int Round { get; set; }
    public int? Year { get; set; }
    public int? OutgoingNumber { get; set; }
    public string? Symbol { get; set; }
    public DateTime? IssuedDate { get; set; }
    public bool CanViewContent { get; set; }
    public Guid CreatedByUserId { get; set; }
    public string? CreatedByName { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public Guid? PendingApproverUserId { get; set; }
    public string? PendingApproverName { get; set; }
    public int AttachmentCount { get; set; }
}

public sealed class OutgoingApproverDto
{
    public Guid Id { get; set; }
    public int Round { get; set; }
    public int StepOrder { get; set; }
    public Guid UserId { get; set; }
    public string? FullName { get; set; }
    public string? EmployeeCode { get; set; }
    public string Status { get; set; } = OutgoingApproverStatuses.Waiting;
    public DateTime? ActedAtUtc { get; set; }
    public string? Comment { get; set; }
}

public sealed class OutgoingPersonDto
{
    public Guid UserId { get; set; }
    public string? FullName { get; set; }
    public string? EmployeeCode { get; set; }
    /// <summary>Nơi nhận có mặt vì thuộc phòng ban này khi phát hành; null: chọn đích danh.</summary>
    public Guid? SourceOrgUnitId { get; set; }
}

/// <summary>Phòng ban nơi nhận. <see cref="MemberCount"/>: số người nhận qua phòng ban này (0 khi chưa phát hành).</summary>
public sealed class OutgoingRecipientUnitDto
{
    public Guid OrgUnitId { get; set; }
    public string? Name { get; set; }
    public int MemberCount { get; set; }
}

/// <summary>Phòng ban chọn được làm nơi nhận ở một pháp nhân.</summary>
public sealed class OutgoingOrgUnitOptionDto
{
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? Code { get; set; }
    public Guid? ParentOrgUnitId { get; set; }
}

/// <summary>Một người thuộc phòng ban nơi nhận (tính cả phòng con) tại ngày phát hành.</summary>
public sealed class OutgoingRecipientUnitMemberRow
{
    public Guid UserId { get; set; }
    public Guid OrgUnitId { get; set; }
}

public sealed class OutgoingDocumentLogDto
{
    public Guid Id { get; set; }
    public string Action { get; set; } = string.Empty;
    public Guid ActorUserId { get; set; }
    public string? ActorName { get; set; }
    public int? Round { get; set; }
    public string? Note { get; set; }
    public DateTime CreatedAtUtc { get; set; }
}

public sealed class OutgoingDocumentVersionDto
{
    public int Round { get; set; }
    public Guid SubmittedByUserId { get; set; }
    public string? SubmittedByName { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    /// <summary>Ảnh chụp JSON lúc gửi (chỉ trả khi người xem đọc được nội dung).</summary>
    public string? SnapshotJson { get; set; }
}

public sealed class OutgoingDocumentDto
{
    public Guid Id { get; set; }
    public Guid LegalEntityId { get; set; }
    public string LegalEntityName { get; set; } = string.Empty;
    public Guid BookId { get; set; }
    public string BookName { get; set; } = string.Empty;
    public string BookKind { get; set; } = DocumentBookKinds.Outgoing;
    public Guid DocumentTypeId { get; set; }
    public string DocumentTypeName { get; set; } = string.Empty;
    public string Summary { get; set; } = string.Empty;
    public string? Content { get; set; }
    public string? ExternalRecipients { get; set; }
    public Guid SignerUserId { get; set; }
    public string? SignerName { get; set; }
    public string Urgency { get; set; } = DocumentUrgencies.Normal;
    public string Confidentiality { get; set; } = DocumentConfidentialities.Normal;
    public string Status { get; set; } = OutgoingDocumentStatuses.Draft;
    public int Round { get; set; }
    public bool NoApproverConfirmed { get; set; }
    public int? Year { get; set; }
    public int? OutgoingNumber { get; set; }
    public string? Symbol { get; set; }
    public DateTime? IssuedDate { get; set; }
    public DateTime? IssuedAtUtc { get; set; }
    public bool CanViewContent { get; set; }
    public bool IsClerk { get; set; }
    public bool CanEdit { get; set; }
    public bool CanRecall { get; set; }
    public bool CanApprove { get; set; }
    public Guid CreatedByUserId { get; set; }
    public string? CreatedByName { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? UpdatedAtUtc { get; set; }
    public byte[]? RowVersion { get; set; }
    public string? RowVersionBase64 => RowVersion != null ? Convert.ToBase64String(RowVersion) : null;
    public List<EOfficeAttachmentDto> Attachments { get; set; } = new();
    /// <summary>Bản đã ký văn thư tải lên khi phát hành (EO-06). Rỗng khi người xem không được xem nội dung.</summary>
    public List<EOfficeAttachmentDto> SignedAttachments { get; set; } = new();
    public List<OutgoingDocumentLogDto> Logs { get; set; } = new();
    public List<OutgoingApproverDto> Approvers { get; set; } = new();
    public List<OutgoingPersonDto> Recipients { get; set; } = new();
    public List<OutgoingRecipientUnitDto> RecipientUnits { get; set; } = new();
    public List<OutgoingDocumentVersionDto> Versions { get; set; } = new();
}

public sealed class SaveOutgoingDocumentRequest
{
    /// <summary>Sổ văn bản đi hoặc nội bộ; chỉ dùng khi tạo (không đổi sổ sau khi tạo).</summary>
    public Guid BookId { get; set; }
    public Guid DocumentTypeId { get; set; }
    public string Summary { get; set; } = string.Empty;
    public string? Content { get; set; }
    public string? ExternalRecipients { get; set; }
    public List<Guid> RecipientUserIds { get; set; } = new();
    /// <summary>Phòng ban nơi nhận nội bộ (gồm phòng con), mở rộng thành từng người khi phát hành.</summary>
    public List<Guid> RecipientOrgUnitIds { get; set; } = new();
    public Guid SignerUserId { get; set; }
    public string Urgency { get; set; } = DocumentUrgencies.Normal;
    public string Confidentiality { get; set; } = DocumentConfidentialities.Normal;
    public List<Guid> AttachmentIds { get; set; } = new();
    public string? RowVersionBase64 { get; set; }

    public OutgoingDocumentValues ToValues() => new(DocumentTypeId, Summary, Content, ExternalRecipients, SignerUserId, Urgency, Confidentiality);
}

public sealed class OutgoingSubmitRequest
{
    /// <summary>Người duyệt theo thứ tự (tối đa 10). Rỗng → đi thẳng tới "Chờ phát hành", cần <see cref="ConfirmNoApprover"/>.</summary>
    public List<Guid> ApproverUserIds { get; set; } = new();
    public bool ConfirmNoApprover { get; set; }
    public string? RowVersionBase64 { get; set; }
}

public sealed class OutgoingDecisionRequest
{
    public string? Comment { get; set; }
    public string? RowVersionBase64 { get; set; }
}

public sealed class OutgoingDocumentSavedDto
{
    public Guid Id { get; set; }
}

public sealed class OutgoingDocumentAccessRow
{
    public Guid DocumentId { get; set; }
    public bool IsClerk { get; set; }
    public bool IsDrafter { get; set; }
    public bool CanViewContent { get; set; }
}

public static class OutgoingPeopleRoles
{
    public const string Approver = "Approver";
    public const string Recipient = "Recipient";
    public const string Signer = "Signer";
    public static bool IsValid(string? r) => r is Approver or Recipient or Signer;
}

// ------------------------------------------------------------------ hợp đồng

public interface IOutgoingDocumentReader
{
    Task<PagedResult<OutgoingDocumentListItemDto>> GetPagedAsync(Guid userId, OutgoingDocumentQuery query, CancellationToken ct = default);
    Task<OutgoingDocumentDto?> GetByIdAsync(Guid id, Guid userId, CancellationToken ct = default);
    Task<OutgoingDocumentAccessRow?> GetAccessAsync(Guid id, Guid userId, CancellationToken ct = default);
    Task<IReadOnlyList<IncomingAssigneeCandidateDto>> SearchPeopleAsync(Guid legalEntityId, Guid userId, string role, string? search,
        CancellationToken ct = default);
    Task<IReadOnlyList<OutgoingOrgUnitOptionDto>> GetOrgUnitOptionsAsync(Guid legalEntityId, Guid userId, CancellationToken ct = default);
    /// <summary>Người dùng đang hoạt động thuộc các phòng ban (gồm phòng con) tại <paramref name="asOf"/>, có quyền xem văn bản đi của pháp nhân.</summary>
    Task<IReadOnlyList<OutgoingRecipientUnitMemberRow>> GetRecipientUnitMembersAsync(Guid legalEntityId, IReadOnlyCollection<Guid> orgUnitIds,
        DateOnly asOf, CancellationToken ct = default);
}

public interface IOutgoingDocumentService
{
    Task<Result<PagedResult<OutgoingDocumentListItemDto>>> GetPagedAsync(OutgoingDocumentQuery query, CancellationToken ct = default);
    Task<Result<OutgoingDocumentDto>> GetByIdAsync(Guid id, CancellationToken ct = default);
    Task<Result<IReadOnlyList<IncomingAssigneeCandidateDto>>> SearchPeopleAsync(Guid legalEntityId, string role, string? search, CancellationToken ct = default);
    Task<Result<IReadOnlyList<OutgoingOrgUnitOptionDto>>> GetOrgUnitOptionsAsync(Guid legalEntityId, CancellationToken ct = default);
    Task<Result<OutgoingDocumentSavedDto>> CreateAsync(SaveOutgoingDocumentRequest request, CancellationToken ct = default);
    Task<Result<OutgoingDocumentSavedDto>> UpdateAsync(Guid id, SaveOutgoingDocumentRequest request, CancellationToken ct = default);
    Task<Result> SubmitAsync(Guid id, OutgoingSubmitRequest request, CancellationToken ct = default);
    Task<Result> ApproveAsync(Guid id, OutgoingDecisionRequest request, CancellationToken ct = default);
    Task<Result> ReturnAsync(Guid id, OutgoingDecisionRequest request, CancellationToken ct = default);
    Task<Result> RecallAsync(Guid id, OutgoingDecisionRequest request, CancellationToken ct = default);
}

// ------------------------------------------------------------------ service

/// <summary>
/// Dự thảo văn bản đi / nội bộ và duyệt tuần tự (EO-05). Tạo cần <c>eoffice.outgoing_doc.create</c> tại pháp nhân của sổ; người soạn
/// sửa, gửi duyệt, thu hồi dự thảo của mình (cần <c>.create</c> hoặc <c>.edit</c>); người duyệt cần <c>.approve</c> và đúng lượt.
/// Ai thấy văn bản nào tính trong SQL (<c>fn_EOffice_OutgoingDocument_Access</c>).
/// </summary>
public sealed class OutgoingDocumentService : IOutgoingDocumentService
{
    public const string AttachmentOwnerType = "OutgoingDocument";
    public const int MaxAttachments = 20;
    public const string NoApproverConfirmCode = "DOCUMENT_NO_APPROVER_CONFIRM";

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly IOutgoingDocumentReader _reader;
    private readonly IEOfficeAttachmentLinker _attachments;
    private readonly IEOfficeFileReader _files;

    public OutgoingDocumentService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions,
        IOutgoingDocumentReader reader, IEOfficeAttachmentLinker attachments, IEOfficeFileReader files)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
        _reader = reader;
        _attachments = attachments;
        _files = files;
    }

    // ------------------------------------------------------------------ đọc

    public async Task<Result<PagedResult<OutgoingDocumentListItemDto>>> GetPagedAsync(OutgoingDocumentQuery query, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Result<PagedResult<OutgoingDocumentListItemDto>>.Fail("UNAUTHORIZED", "Bạn chưa đăng nhập.");
        return Result<PagedResult<OutgoingDocumentListItemDto>>.Ok(await _reader.GetPagedAsync(me, query, ct));
    }

    public async Task<Result<OutgoingDocumentDto>> GetByIdAsync(Guid id, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Result<OutgoingDocumentDto>.Fail("UNAUTHORIZED", "Bạn chưa đăng nhập.");
        var dto = await _reader.GetByIdAsync(id, me, ct);
        if (dto == null) return Result<OutgoingDocumentDto>.Fail("NOT_FOUND", "Không tìm thấy văn bản hoặc bạn không có quyền xem.");
        if (dto.CanViewContent)
        {
            dto.Attachments = (await _files.GetAttachmentsByOwnerAsync(AttachmentOwnerType, id, ct)).ToList();
            if (dto.Status == OutgoingDocumentStatuses.Issued)
                dto.SignedAttachments = (await _files.GetAttachmentsByOwnerAsync(OutgoingDocumentIssueService.SignedOwnerType, id, ct)).ToList();
        }
        return Result<OutgoingDocumentDto>.Ok(dto);
    }

    public async Task<Result<IReadOnlyList<IncomingAssigneeCandidateDto>>> SearchPeopleAsync(Guid legalEntityId, string role, string? search,
        CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Result<IReadOnlyList<IncomingAssigneeCandidateDto>>.Fail("UNAUTHORIZED", "Bạn chưa đăng nhập.");
        if (!OutgoingPeopleRoles.IsValid(role)) return Result<IReadOnlyList<IncomingAssigneeCandidateDto>>.Fail("VALIDATION_ERROR", "Vai trò không hợp lệ.");
        var term = string.IsNullOrWhiteSpace(search) ? null : search.Trim();
        if (term is { Length: > 100 }) term = term[..100];
        return Result<IReadOnlyList<IncomingAssigneeCandidateDto>>.Ok(await _reader.SearchPeopleAsync(legalEntityId, me, role, term, ct));
    }

    public async Task<Result<IReadOnlyList<OutgoingOrgUnitOptionDto>>> GetOrgUnitOptionsAsync(Guid legalEntityId, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Result<IReadOnlyList<OutgoingOrgUnitOptionDto>>.Fail("UNAUTHORIZED", "Bạn chưa đăng nhập.");
        return Result<IReadOnlyList<OutgoingOrgUnitOptionDto>>.Ok(await _reader.GetOrgUnitOptionsAsync(legalEntityId, me, ct));
    }

    // ------------------------------------------------------------------ tạo, sửa dự thảo (VT-O01)

    public async Task<Result<OutgoingDocumentSavedDto>> CreateAsync(SaveOutgoingDocumentRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Result<OutgoingDocumentSavedDto>.Fail("UNAUTHORIZED", "Bạn chưa đăng nhập.");
        var book = await _context.EOfficeDocumentBooks.AsNoTracking().FirstOrDefaultAsync(b => b.Id == request.BookId, ct);
        if (book == null || book.Kind == DocumentBookKinds.Incoming)
            return Result<OutgoingDocumentSavedDto>.Fail("DOCUMENT_INVALID_BOOK", "Chọn một sổ văn bản đi hoặc văn bản nội bộ.");
        if (!await EOfficePermissions.HasAsync(_permissions, me, EOfficePermissions.OutgoingDocCreate, book.LegalEntityId, ct))
            return Result<OutgoingDocumentSavedDto>.Fail("FORBIDDEN", "Bạn không có quyền soạn văn bản đi của pháp nhân này.");
        if (!book.IsActive) return Result<OutgoingDocumentSavedDto>.Fail("DOCUMENT_BOOK_INACTIVE", "Sổ văn bản đang ngừng dùng.");

        var check = await ValidateAsync(request, book.LegalEntityId, null, ct);
        if (!check.Success) return Fail(check);
        try
        {
            return await InTransactionAsync(async () =>
            {
                var document = new EOfficeOutgoingDocument(book.LegalEntityId, book.Id, request.ToValues(), me);
                _context.EOfficeOutgoingDocuments.Add(document);
                SetRecipients(document.Id, request.RecipientUserIds, existing: null);
                SetRecipientUnits(document.Id, request.RecipientOrgUnitIds ?? new List<Guid>(), existing: null);
                Log(document.Id, OutgoingDocumentLogActions.Created, me, null, null);
                var linked = await _attachments.SyncAsync(AttachmentOwnerType, document.Id, book.LegalEntityId, request.AttachmentIds, ct);
                if (!linked.Success) return Fail(linked);
                await _context.SaveChangesAsync(ct);
                return Result<OutgoingDocumentSavedDto>.Ok(new OutgoingDocumentSavedDto { Id = document.Id }, "Đã lưu dự thảo.");
            }, ct);
        }
        catch (Exception ex) when (Translate(ex) is { } e)
        {
            _context.ChangeTracker.Clear();
            return Result<OutgoingDocumentSavedDto>.Fail(e.Code, e.Message);
        }
    }

    public async Task<Result<OutgoingDocumentSavedDto>> UpdateAsync(Guid id, SaveOutgoingDocumentRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Result<OutgoingDocumentSavedDto>.Fail("UNAUTHORIZED", "Bạn chưa đăng nhập.");
        var document = await _context.EOfficeOutgoingDocuments.FirstOrDefaultAsync(d => d.Id == id, ct);
        if (document == null || document.CreatedByUserId != me)
            return Result<OutgoingDocumentSavedDto>.Fail("NOT_FOUND", "Không tìm thấy dự thảo của bạn.");
        if (!await CanDraftAsync(me, document.LegalEntityId, ct))
            return Result<OutgoingDocumentSavedDto>.Fail("FORBIDDEN", "Bạn không còn quyền soạn văn bản đi của pháp nhân này.");
        if (request.BookId != Guid.Empty && request.BookId != document.BookId)
            return Result<OutgoingDocumentSavedDto>.Fail("DOCUMENT_BOOK_LOCKED", "Không chuyển dự thảo sang sổ khác.");
        var conflict = EOfficeConcurrency.Check(document.RowVersion, request.RowVersionBase64);
        if (conflict != null) return Fail(conflict);
        var check = await ValidateAsync(request, document.LegalEntityId, document.DocumentTypeId, ct);
        if (!check.Success) return Fail(check);
        try
        {
            document.Update(request.ToValues(), me);
            var existing = await _context.EOfficeOutgoingDocumentRecipients.Where(r => r.DocumentId == id).ToListAsync(ct);
            SetRecipients(id, request.RecipientUserIds, existing);
            var existingUnits = await _context.EOfficeOutgoingDocumentRecipientUnits.Where(r => r.DocumentId == id).ToListAsync(ct);
            SetRecipientUnits(id, request.RecipientOrgUnitIds ?? new List<Guid>(), existingUnits);
            var linked = await _attachments.SyncAsync(AttachmentOwnerType, id, document.LegalEntityId, request.AttachmentIds, ct);
            if (!linked.Success) return Fail(linked);
            Log(id, OutgoingDocumentLogActions.Updated, me, document.Round == 0 ? null : document.Round, null);
            await _context.SaveChangesAsync(ct);
            return Result<OutgoingDocumentSavedDto>.Ok(new OutgoingDocumentSavedDto { Id = id }, "Đã lưu dự thảo.");
        }
        catch (Exception ex) when (Translate(ex) is { } e)
        {
            _context.ChangeTracker.Clear();
            return Result<OutgoingDocumentSavedDto>.Fail(e.Code, e.Message);
        }
    }

    // ------------------------------------------------------------------ gửi duyệt (VT-O02, VT-O03)

    public Task<Result> SubmitAsync(Guid id, OutgoingSubmitRequest request, CancellationToken ct = default)
        => RunAsync(id, request.RowVersionBase64, async (me, doc) =>
        {
            if (doc.CreatedByUserId != me) return Result.Fail("FORBIDDEN", "Chỉ người soạn được gửi duyệt dự thảo.");
            if (!await CanDraftAsync(me, doc.LegalEntityId, ct))
                return Result.Fail("FORBIDDEN", "Bạn không còn quyền soạn văn bản đi của pháp nhân này.");
            doc.EnsureEditable();

            var approvers = request.ApproverUserIds ?? new List<Guid>();
            if (approvers.Distinct().Count() != approvers.Count) return Result.Fail("DOCUMENT_INVALID_APPROVERS", "Một người chỉ duyệt một lần trong một vòng.");
            if (approvers.Count > EOfficeOutgoingDocument.MaxApprovers)
                return Result.Fail("DOCUMENT_INVALID_APPROVERS", $"Tối đa {EOfficeOutgoingDocument.MaxApprovers} người duyệt.");
            if (approvers.Contains(me)) return Result.Fail("DOCUMENT_SELF_APPROVER", "Người soạn không tự duyệt dự thảo của mình.");
            if (approvers.Count == 0 && !request.ConfirmNoApprover)
                return Result.Fail(NoApproverConfirmCode, "Dự thảo chưa có người duyệt sẽ đi thẳng tới văn thư để cấp số. Xác nhận nếu đúng như vậy.");
            var people = await CheckPeopleAsync(approvers, EOfficePermissions.OutgoingDocApprove, doc.LegalEntityId,
                "Có người duyệt không còn hoạt động hoặc không có quyền duyệt văn bản đi của pháp nhân.", ct);
            if (!people.Success) return people;

            var book = await _context.EOfficeDocumentBooks.AsNoTracking().FirstAsync(b => b.Id == doc.BookId, ct);
            var recipients = await _context.EOfficeOutgoingDocumentRecipients.AsNoTracking().Where(r => r.DocumentId == doc.Id)
                .Select(r => r.UserId).ToListAsync(ct);
            var units = await _context.EOfficeOutgoingDocumentRecipientUnits.AsNoTracking().Where(r => r.DocumentId == doc.Id)
                .Select(r => r.OrgUnitId).ToListAsync(ct);
            if (book.Kind == DocumentBookKinds.Internal && recipients.Count == 0 && units.Count == 0)
                return Result.Fail("DOCUMENT_RECIPIENT_REQUIRED", "Văn bản nội bộ cần ít nhất một người nhận hoặc phòng ban nhận trong hệ thống.");
            if (book.Kind == DocumentBookKinds.Outgoing && string.IsNullOrWhiteSpace(doc.ExternalRecipients))
                return Result.Fail("DOCUMENT_RECIPIENT_REQUIRED", "Ghi nơi nhận bên ngoài của văn bản đi.");
            var files = await _files.GetAttachmentsByOwnerAsync(AttachmentOwnerType, doc.Id, ct);
            if (string.IsNullOrWhiteSpace(doc.Content) && files.Count == 0)
                return Result.Fail("DOCUMENT_CONTENT_REQUIRED", "Nhập nội dung hoặc đính kèm tệp dự thảo trước khi gửi duyệt.");

            var round = doc.Submit(approvers.Count > 0);
            for (var i = 0; i < approvers.Count; i++)
                _context.EOfficeOutgoingDocumentApprovers.Add(new EOfficeOutgoingDocumentApprover(doc.Id, round, i + 1, approvers[i]));
            _context.EOfficeOutgoingDocumentVersions.Add(new EOfficeOutgoingDocumentVersion(doc.Id, round,
                await SnapshotAsync(doc, recipients, units, approvers, files, ct), me));
            Log(doc.Id, OutgoingDocumentLogActions.Submitted, me, round,
                approvers.Count == 0 ? "Không có người duyệt (đã xác nhận)." : null);
            if (approvers.Count > 0)
                doc.AddDomainEvent(new OutgoingDocumentApprovalRequestedEvent { DocumentId = doc.Id, ActorUserId = me, ApproverUserId = approvers[0], Round = round });
            await _context.SaveChangesAsync(ct);
            return Result.Ok(approvers.Count > 0 ? "Đã gửi duyệt." : "Đã chuyển văn thư cấp số.");
        }, ct);

    // ------------------------------------------------------------------ duyệt, trả lại (VT-O02)

    public Task<Result> ApproveAsync(Guid id, OutgoingDecisionRequest request, CancellationToken ct = default)
        => RunAsync(id, request.RowVersionBase64, async (me, doc) =>
        {
            var (step, error) = await MyStepAsync(me, doc, ct);
            if (step is null) return error!;
            step.Approve(request.Comment);
            doc.Touch();
            Log(doc.Id, OutgoingDocumentLogActions.Approved, me, doc.Round, step.Comment);
            // Lưu bước này trước: chỉ mục "mỗi văn bản một người đến lượt" không cho hai dòng Pending cùng lúc.
            await _context.SaveChangesAsync(ct);

            var next = await _context.EOfficeOutgoingDocumentApprovers
                .Where(p => p.DocumentId == doc.Id && p.Round == doc.Round && p.StepOrder == step.StepOrder + 1)
                .FirstOrDefaultAsync(ct);
            if (next is null)
            {
                doc.FinishApproval();
                doc.AddDomainEvent(new OutgoingDocumentApprovedEvent { DocumentId = doc.Id, ActorUserId = me, DrafterUserId = doc.CreatedByUserId });
            }
            else
            {
                next.Activate();
                doc.AddDomainEvent(new OutgoingDocumentApprovalRequestedEvent { DocumentId = doc.Id, ActorUserId = me, ApproverUserId = next.UserId, Round = doc.Round });
            }
            await _context.SaveChangesAsync(ct);
            return Result.Ok(next is null ? "Đã duyệt. Dự thảo chờ văn thư cấp số và phát hành." : "Đã duyệt, chuyển người duyệt kế tiếp.");
        }, ct);

    public Task<Result> ReturnAsync(Guid id, OutgoingDecisionRequest request, CancellationToken ct = default)
        => RunAsync(id, request.RowVersionBase64, async (me, doc) =>
        {
            var (step, error) = await MyStepAsync(me, doc, ct);
            if (step is null) return error!;
            step.ReturnBack(request.Comment ?? string.Empty);
            await CancelRoundAsync(doc, exceptId: step.Id, ct);
            doc.ReturnToDrafter();
            Log(doc.Id, OutgoingDocumentLogActions.Returned, me, doc.Round, step.Comment);
            doc.AddDomainEvent(new OutgoingDocumentReturnedEvent
            {
                DocumentId = doc.Id, ActorUserId = me, DrafterUserId = doc.CreatedByUserId, Comment = step.Comment ?? string.Empty,
            });
            await _context.SaveChangesAsync(ct);
            return Result.Ok("Đã trả lại dự thảo cho người soạn.");
        }, ct);

    // ------------------------------------------------------------------ thu hồi (VT-O06)

    public Task<Result> RecallAsync(Guid id, OutgoingDecisionRequest request, CancellationToken ct = default)
        => RunAsync(id, request.RowVersionBase64, async (me, doc) =>
        {
            if (doc.CreatedByUserId != me) return Result.Fail("FORBIDDEN", "Chỉ người soạn được thu hồi dự thảo.");
            if (doc.Status != OutgoingDocumentStatuses.PendingApproval)
                return Result.Fail("DOCUMENT_NOT_PENDING", "Dự thảo không ở trạng thái Chờ duyệt.");
            var acted = await _context.EOfficeOutgoingDocumentApprovers.AnyAsync(p => p.DocumentId == doc.Id && p.Round == doc.Round
                && (p.Status == OutgoingApproverStatuses.Approved || p.Status == OutgoingApproverStatuses.Returned), ct);
            if (acted) return Result.Fail("DOCUMENT_RECALL_TOO_LATE", "Đã có người duyệt xử lý dự thảo trong vòng này: không thu hồi được nữa.");
            await CancelRoundAsync(doc, exceptId: null, ct);
            doc.Recall();
            Log(doc.Id, OutgoingDocumentLogActions.Recalled, me, doc.Round, request.Comment);
            await _context.SaveChangesAsync(ct);
            return Result.Ok("Đã thu hồi dự thảo.");
        }, ct);

    // ------------------------------------------------------------------ dùng chung

    private async Task<(EOfficeOutgoingDocumentApprover? Step, Result? Error)> MyStepAsync(Guid me, EOfficeOutgoingDocument doc, CancellationToken ct)
    {
        if (doc.Status != OutgoingDocumentStatuses.PendingApproval)
            return (null, Result.Fail("DOCUMENT_NOT_PENDING", "Dự thảo không ở trạng thái Chờ duyệt. Tải lại để xem trạng thái mới nhất."));
        var step = await _context.EOfficeOutgoingDocumentApprovers
            .FirstOrDefaultAsync(p => p.DocumentId == doc.Id && p.Status == OutgoingApproverStatuses.Pending, ct);
        if (step is null || step.UserId != me) return (null, Result.Fail("DOCUMENT_NOT_YOUR_TURN", "Chưa tới lượt bạn duyệt dự thảo này."));
        if (!await EOfficePermissions.HasAsync(_permissions, me, EOfficePermissions.OutgoingDocApprove, doc.LegalEntityId, ct))
            return (null, Result.Fail("FORBIDDEN", "Bạn không còn quyền duyệt văn bản đi của pháp nhân này."));
        return (step, null);
    }

    private async Task CancelRoundAsync(EOfficeOutgoingDocument doc, Guid? exceptId, CancellationToken ct)
    {
        var open = await _context.EOfficeOutgoingDocumentApprovers
            .Where(p => p.DocumentId == doc.Id && p.Round == doc.Round
                        && (p.Status == OutgoingApproverStatuses.Waiting || p.Status == OutgoingApproverStatuses.Pending))
            .ToListAsync(ct);
        foreach (var p in open.Where(p => p.Id != exceptId)) p.Cancel();
    }

    private async Task<bool> CanDraftAsync(Guid me, Guid legalEntityId, CancellationToken ct)
        => await EOfficePermissions.HasAsync(_permissions, me, EOfficePermissions.OutgoingDocCreate, legalEntityId, ct)
           || await EOfficePermissions.HasAsync(_permissions, me, EOfficePermissions.OutgoingDocEdit, legalEntityId, ct);

    /// <summary>Loại văn bản, người ký, nơi nhận nội bộ, số tệp.</summary>
    private async Task<Result> ValidateAsync(SaveOutgoingDocumentRequest request, Guid legalEntityId, Guid? currentTypeId, CancellationToken ct)
    {
        var type = await _context.EOfficeDocumentTypes.AsNoTracking().FirstOrDefaultAsync(t => t.Id == request.DocumentTypeId, ct);
        if (type == null || !type.ForOutgoing || (!type.IsActive && type.Id != currentTypeId))
            return Result.Fail("DOCUMENT_TYPE_REQUIRED", "Chọn một loại văn bản đang dùng cho văn bản đi.");
        if (request.SignerUserId == Guid.Empty) return Result.Fail("DOCUMENT_SIGNER_REQUIRED", "Chọn người ký.");
        var signerOk = await _context.Users.AnyAsync(u => u.Id == request.SignerUserId && u.IsActive, ct)
            && (await EOfficePermissions.HasAsync(_permissions, request.SignerUserId, EOfficePermissions.OutgoingDocView, legalEntityId, ct)
                || await EOfficePermissions.HasAsync(_permissions, request.SignerUserId, EOfficePermissions.OutgoingDocApprove, legalEntityId, ct));
        if (!signerOk) return Result.Fail("DOCUMENT_SIGNER_INVALID", "Người ký không còn hoạt động hoặc không có quyền văn bản đi của pháp nhân.");

        var recipients = request.RecipientUserIds ?? new List<Guid>();
        if (recipients.Distinct().Count() != recipients.Count) return Result.Fail("DOCUMENT_INVALID_RECIPIENTS", "Nơi nhận bị trùng.");
        if (recipients.Count > EOfficeOutgoingDocument.MaxRecipients)
            return Result.Fail("DOCUMENT_INVALID_RECIPIENTS", $"Tối đa {EOfficeOutgoingDocument.MaxRecipients} nơi nhận trong hệ thống.");
        var people = await CheckPeopleAsync(recipients, EOfficePermissions.OutgoingDocView, legalEntityId,
            "Có nơi nhận không còn hoạt động hoặc không có quyền xem văn bản đi của pháp nhân.", ct);
        if (!people.Success) return people;

        var units = request.RecipientOrgUnitIds ?? new List<Guid>();
        if (units.Distinct().Count() != units.Count) return Result.Fail("DOCUMENT_INVALID_RECIPIENTS", "Phòng ban nơi nhận bị trùng.");
        if (units.Count > EOfficeOutgoingDocument.MaxRecipientUnits)
            return Result.Fail("DOCUMENT_INVALID_RECIPIENTS", $"Tối đa {EOfficeOutgoingDocument.MaxRecipientUnits} phòng ban nhận.");
        if (units.Count > 0)
        {
            var valid = await _context.OrgUnits.AsNoTracking()
                .CountAsync(u => units.Contains(u.Id) && u.LegalEntityId == legalEntityId && u.Status == "Active", ct);
            if (valid != units.Count)
                return Result.Fail("DOCUMENT_INVALID_RECIPIENTS", "Có phòng ban nhận không thuộc pháp nhân hoặc đã ngừng hoạt động.");
        }

        if ((request.AttachmentIds?.Count ?? 0) > MaxAttachments) return Result.Fail("DOCUMENT_TOO_MANY_FILES", $"Tối đa {MaxAttachments} tệp đính kèm.");
        return Result.Ok();
    }

    private async Task<Result> CheckPeopleAsync(IReadOnlyCollection<Guid> ids, string permission, Guid legalEntityId, string message, CancellationToken ct)
    {
        if (ids.Count == 0) return Result.Ok();
        var active = await _context.Users.Where(u => ids.Contains(u.Id) && u.IsActive).Select(u => u.Id).ToListAsync(ct);
        foreach (var id in ids)
            if (!active.Contains(id) || !await EOfficePermissions.HasAsync(_permissions, id, permission, legalEntityId, ct))
                return Result.Fail("DOCUMENT_INVALID_PERSON", message);
        return Result.Ok();
    }

    private void SetRecipients(Guid documentId, IReadOnlyCollection<Guid> wanted, List<EOfficeOutgoingDocumentRecipient>? existing)
    {
        existing ??= new List<EOfficeOutgoingDocumentRecipient>();
        foreach (var r in existing.Where(r => !wanted.Contains(r.UserId)))
            _context.EOfficeOutgoingDocumentRecipients.Remove(r);
        foreach (var id in wanted.Where(id => existing.All(r => r.UserId != id)))
            _context.EOfficeOutgoingDocumentRecipients.Add(new EOfficeOutgoingDocumentRecipient(documentId, id));
    }

    private void SetRecipientUnits(Guid documentId, IReadOnlyCollection<Guid> wanted, List<EOfficeOutgoingDocumentRecipientUnit>? existing)
    {
        existing ??= new List<EOfficeOutgoingDocumentRecipientUnit>();
        foreach (var r in existing.Where(r => !wanted.Contains(r.OrgUnitId)))
            _context.EOfficeOutgoingDocumentRecipientUnits.Remove(r);
        foreach (var id in wanted.Where(id => existing.All(r => r.OrgUnitId != id)))
            _context.EOfficeOutgoingDocumentRecipientUnits.Add(new EOfficeOutgoingDocumentRecipientUnit(documentId, id));
    }

    private async Task<string> SnapshotAsync(EOfficeOutgoingDocument d, IReadOnlyCollection<Guid> recipients, IReadOnlyCollection<Guid> units,
        IReadOnlyList<Guid> approvers, IReadOnlyList<EOfficeAttachmentDto> files, CancellationToken ct)
    {
        var unitNames = units.Count == 0 ? new List<string>()
            : await _context.OrgUnits.AsNoTracking().Where(u => units.Contains(u.Id)).OrderBy(u => u.Name).Select(u => u.Name).ToListAsync(ct);
        var people = recipients.Concat(approvers).Append(d.SignerUserId).Distinct().ToList();
        var names = await _context.Users.AsNoTracking().Where(u => people.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.FullName, ct);
        var typeName = await _context.EOfficeDocumentTypes.AsNoTracking().Where(t => t.Id == d.DocumentTypeId).Select(t => t.Name).FirstOrDefaultAsync(ct);
        string? Name(Guid id) => names.TryGetValue(id, out var n) ? n : null;
        return JsonSerializer.Serialize(new
        {
            documentTypeName = typeName,
            summary = d.Summary,
            content = d.Content,
            externalRecipients = d.ExternalRecipients,
            signerName = Name(d.SignerUserId),
            urgency = d.Urgency,
            confidentiality = d.Confidentiality,
            recipients = recipients.Select(Name).ToList(),
            recipientUnits = unitNames,
            approvers = approvers.Select(Name).ToList(),
            files = files.Select(f => new { f.Id, f.FileName, f.SizeBytes }).ToList(),
        }, JsonOptions);
    }

    private void Log(Guid documentId, string action, Guid me, int? round, string? note)
        => _context.EOfficeOutgoingDocumentLogs.Add(new EOfficeOutgoingDocumentLog(documentId, action, me, round, note));

    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
    };

    /// <summary>Đăng nhập, thấy văn bản (VT-S01), đúng phiên bản; chạy trong một transaction, lỗi nghiệp vụ thành Result.</summary>
    private async Task<Result> RunAsync(Guid documentId, string? rowVersion, Func<Guid, EOfficeOutgoingDocument, Task<Result>> work, CancellationToken ct)
    {
        if (_currentUser.UserId is not { } me) return Result.Fail("UNAUTHORIZED", "Bạn chưa đăng nhập.");
        if (await _reader.GetAccessAsync(documentId, me, ct) is null)
            return Result.Fail("NOT_FOUND", "Không tìm thấy văn bản hoặc bạn không có quyền xem.");
        try
        {
            return await InTransactionAsync(async () =>
            {
                var doc = await _context.EOfficeOutgoingDocuments.FirstOrDefaultAsync(d => d.Id == documentId, ct);
                if (doc is null) return Result.Fail("NOT_FOUND", "Không tìm thấy văn bản.");
                var conflict = EOfficeConcurrency.Check(doc.RowVersion, rowVersion);
                if (conflict != null) return conflict;
                return await work(me, doc);
            }, ct);
        }
        catch (Exception ex) when (Translate(ex) is { } e)
        {
            _context.ChangeTracker.Clear();
            return Result.Fail(e.Code, e.Message);
        }
    }

    private async Task<TResult> InTransactionAsync<TResult>(Func<Task<TResult>> work, CancellationToken ct) where TResult : Result
    {
        if (_context.Database.CurrentTransaction != null || _context.Database.ProviderName == "Microsoft.EntityFrameworkCore.InMemory")
            return await Guarded(work);
        var strategy = _context.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            await using var tx = await _context.Database.BeginTransactionAsync(ct);
            var result = await Guarded(work);
            if (result.Success) await tx.CommitAsync(ct);
            else await tx.RollbackAsync(ct);
            return result;
        });

        // Lỗi nghiệp vụ giữa hai lần lưu: bỏ mọi thay đổi đang theo dõi để không lưu dở dang.
        async Task<TResult> Guarded(Func<Task<TResult>> w)
        {
            var r = await w();
            if (!r.Success) _context.ChangeTracker.Clear();
            return r;
        }
    }

    private static Result<OutgoingDocumentSavedDto> Fail(Result r) => Result<OutgoingDocumentSavedDto>.Fail(r.ErrorCode ?? "VALIDATION_ERROR", r.Message ?? string.Empty);

    private static (string Code, string Message)? Translate(Exception ex) => ex switch
    {
        BusinessRuleViolationException b => (b.Code, b.Message),
        DbUpdateConcurrencyException => (EOfficeConcurrency.ConflictCode, EOfficeConcurrency.ConflictMessage),
        DbUpdateException d when EOfficeConcurrency.IsDuplicateKey(d) => (EOfficeConcurrency.ConflictCode, EOfficeConcurrency.ConflictMessage),
        _ => null
    };
}

/// <summary>Tệp dự thảo văn bản đi: chỉ người xem được nội dung văn bản (VT-S01 + độ mật VT-S02) mở được.</summary>
public sealed class OutgoingDocumentAttachmentOwner : IEOfficeAttachmentOwner
{
    private readonly IOutgoingDocumentReader _reader;

    public OutgoingDocumentAttachmentOwner(IOutgoingDocumentReader reader) => _reader = reader;

    public string OwnerType => OutgoingDocumentService.AttachmentOwnerType;
    public string UploadPermissionCode => EOfficePermissions.OutgoingDocCreate;

    public async Task<bool> CanViewAsync(Guid userId, Guid ownerId, CancellationToken ct = default)
        => (await _reader.GetAccessAsync(ownerId, userId, ct))?.CanViewContent == true;
}
