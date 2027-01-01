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

/// <summary>Phân công, đổi phân công, giao tiếp: người chủ trì, người phối hợp, hạn, ý kiến chỉ đạo.</summary>
public sealed class IncomingAssignRequest
{
    public Guid LeadUserId { get; set; }
    public List<Guid> CoordinatorUserIds { get; set; } = new();
    public DateOnly? DueDate { get; set; }
    public string? Direction { get; set; }
    /// <summary>Bắt buộc khi đổi phân công.</summary>
    public string? Reason { get; set; }
    /// <summary>Phiên bản văn bản người dùng đang xem (chống hai người thao tác cùng lúc).</summary>
    public string? RowVersionBase64 { get; set; }
}

public sealed class IncomingDueChangeRequest
{
    public DateOnly DueDate { get; set; }
    public string Reason { get; set; } = string.Empty;
    public string? RowVersionBase64 { get; set; }
}

public sealed class IncomingReturnRequest
{
    public string Reason { get; set; } = string.Empty;
    public string? RowVersionBase64 { get; set; }
}

/// <summary>Chủ trì cập nhật tiến độ (kèm tệp kết quả), phối hợp ghi ý kiến.</summary>
public sealed class IncomingProgressRequest
{
    public string Note { get; set; } = string.Empty;
    /// <summary>Toàn bộ tệp kết quả muốn giữ (chỉ người chủ trì). Null: không đổi tệp.</summary>
    public List<Guid>? ResultAttachmentIds { get; set; }
    public string? RowVersionBase64 { get; set; }
}

public sealed class IncomingCompleteRequest
{
    public string ResultNote { get; set; } = string.Empty;
    public List<Guid> ResultAttachmentIds { get; set; } = new();
    public string? RowVersionBase64 { get; set; }
}

// ------------------------------------------------------------------ hợp đồng

public interface IIncomingDocumentWorkflowService
{
    Task<Result<IReadOnlyList<IncomingAssigneeCandidateDto>>> SearchAssigneesAsync(Guid documentId, string? search, CancellationToken ct = default);
    Task<Result> AssignAsync(Guid documentId, IncomingAssignRequest request, CancellationToken ct = default);
    Task<Result> ReassignAsync(Guid documentId, IncomingAssignRequest request, CancellationToken ct = default);
    Task<Result> ChangeDueAsync(Guid documentId, IncomingDueChangeRequest request, CancellationToken ct = default);
    Task<Result> DelegateAsync(Guid documentId, IncomingAssignRequest request, CancellationToken ct = default);
    Task<Result> ReturnAsync(Guid documentId, IncomingReturnRequest request, CancellationToken ct = default);
    Task<Result> AddProgressAsync(Guid documentId, IncomingProgressRequest request, CancellationToken ct = default);
    Task<Result> CompleteAsync(Guid documentId, IncomingCompleteRequest request, CancellationToken ct = default);
}

// ------------------------------------------------------------------ service

/// <summary>
/// Phân công và xử lý văn bản đến (EO-04, VT-I03..I05; Q5 "một lãnh đạo, giao nhiều cấp").
/// <list type="bullet">
/// <item>Phân công: lãnh đạo pháp nhân (<c>eoffice.incoming_doc.approve</c>), văn bản Chờ phân công.</item>
/// <item>Đổi phân công, gia hạn: lãnh đạo pháp nhân hoặc người giao lượt đang xử lý; bắt buộc lý do.</item>
/// <item>Giao tiếp, chuyển lại, cập nhật tiến độ, hoàn thành: người chủ trì lượt đang xử lý. Phối hợp chỉ ghi ý kiến.</item>
/// </list>
/// Người nhận việc phải có <c>eoffice.incoming_doc.view</c> tại pháp nhân của văn bản. Mọi thao tác ghi lịch sử và tăng phiên bản văn bản.
/// </summary>
public sealed class IncomingDocumentWorkflowService : IIncomingDocumentWorkflowService
{
    public const string ResultOwnerType = "IncomingDocumentResult";
    public const int MaxResultAttachments = 20;
    private const int ReasonMaxLength = EOfficeIncomingDocumentLog.NoteMaxLength;

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly IIncomingDocumentReader _reader;
    private readonly IEOfficeAttachmentLinker _attachments;

    public IncomingDocumentWorkflowService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions,
        IIncomingDocumentReader reader, IEOfficeAttachmentLinker attachments)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
        _reader = reader;
        _attachments = attachments;
    }

    public async Task<Result<IReadOnlyList<IncomingAssigneeCandidateDto>>> SearchAssigneesAsync(Guid documentId, string? search, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } me) return Result<IReadOnlyList<IncomingAssigneeCandidateDto>>.Fail("UNAUTHORIZED", "Bạn chưa đăng nhập.");
        var term = search?.Trim();
        if (term is { Length: > 100 }) term = term[..100];
        return Result<IReadOnlyList<IncomingAssigneeCandidateDto>>.Ok(await _reader.SearchAssigneesAsync(documentId, me, term, ct));
    }

    // ------------------------------------------------------------------ lãnh đạo phân công (VT-I03)

    public Task<Result> AssignAsync(Guid documentId, IncomingAssignRequest request, CancellationToken ct = default)
        => RunAsync(documentId, request.RowVersionBase64, async (me, doc) =>
        {
            if (!await EOfficePermissions.HasAsync(_permissions, me, EOfficePermissions.IncomingDocApprove, doc.LegalEntityId, ct))
                return Result.Fail("FORBIDDEN", "Chỉ lãnh đạo được phân công văn bản đến của pháp nhân này.");
            if (doc.Status != IncomingDocumentStatuses.AwaitingAssignment)
                return Result.Fail("DOCUMENT_NOT_AWAITING", "Văn bản đã được phân công. Tải lại để xem phân công mới nhất.");
            var people = await CheckPeopleAsync(doc, me, request, ct);
            if (!people.Success) return people;

            doc.StartProcessing(request.DueDate);
            var assignment = new EOfficeIncomingDocumentAssignment(doc.Id, null, me, request.LeadUserId, doc.DueDate, request.Direction);
            AddAssignment(assignment, request.CoordinatorUserIds);
            Log(doc, IncomingDocumentLogActions.Assigned, me, assignment.Direction);
            doc.AddDomainEvent(new IncomingDocumentAssignedEvent
            {
                DocumentId = doc.Id, ActorUserId = me, LeadUserId = assignment.LeadUserId, CoordinatorUserIds = Distinct(request.CoordinatorUserIds),
            });
            await _context.SaveChangesAsync(ct);
            return Result.Ok("Đã phân công.");
        }, ct);

    // ------------------------------------------------------------------ đổi phân công, gia hạn (VT-I05)

    public Task<Result> ReassignAsync(Guid documentId, IncomingAssignRequest request, CancellationToken ct = default)
        => RunAsync(documentId, request.RowVersionBase64, async (me, doc) =>
        {
            var active = await ActiveAsync(doc, ct);
            if (active is null) return NotInProgress(doc);
            if (!await CanManageAsync(me, doc, active, ct))
                return Result.Fail("FORBIDDEN", "Chỉ người giao việc hoặc lãnh đạo pháp nhân được đổi phân công.");
            var reason = Reason(request.Reason);
            if (reason is null) return ReasonRequired("đổi phân công");
            var people = await CheckPeopleAsync(doc, active.AssignerUserId, request, ct);
            if (!people.Success) return people;

            var oldCoordinators = await CoordinatorIdsAsync(active.Id, ct);
            var parent = active.ParentAssignmentId is { } pid ? await _context.EOfficeIncomingDocumentAssignments.FirstAsync(a => a.Id == pid, ct) : null;
            if (request.DueDate is { } due && active.Level == 1) doc.ChangeDue(due);
            var dueForLevel = request.DueDate ?? active.DueDate;
            var next = active.ReplaceWith(request.LeadUserId, dueForLevel, request.Direction, parent);
            doc.Touch();
            await _context.SaveChangesAsync(ct); // đóng lượt cũ trước: mỗi văn bản tối đa một lượt Active (chỉ mục lọc)

            AddAssignment(next, request.CoordinatorUserIds);
            Log(doc, IncomingDocumentLogActions.Reassigned, me, reason);
            var newCoordinators = Distinct(request.CoordinatorUserIds).Where(id => !oldCoordinators.Contains(id) && id != active.LeadUserId).ToList();
            doc.AddDomainEvent(new IncomingDocumentAssignedEvent
            {
                DocumentId = doc.Id, ActorUserId = me,
                LeadUserId = next.LeadUserId != active.LeadUserId ? next.LeadUserId : null,
                CoordinatorUserIds = newCoordinators,
            });
            await _context.SaveChangesAsync(ct);
            return Result.Ok("Đã đổi phân công.");
        }, ct);

    public Task<Result> ChangeDueAsync(Guid documentId, IncomingDueChangeRequest request, CancellationToken ct = default)
        => RunAsync(documentId, request.RowVersionBase64, async (me, doc) =>
        {
            var active = await ActiveAsync(doc, ct);
            if (active is null) return NotInProgress(doc);
            if (!await CanManageAsync(me, doc, active, ct))
                return Result.Fail("FORBIDDEN", "Chỉ người giao việc hoặc lãnh đạo pháp nhân được gia hạn.");
            var reason = Reason(request.Reason);
            if (reason is null) return ReasonRequired("gia hạn");
            var before = doc.DueDate;
            doc.ChangeDue(request.DueDate);
            active.ChangeDue(request.DueDate);
            Log(doc, IncomingDocumentLogActions.DueChanged, me, reason,
                $"[{{\"field\":\"Hạn xử lý\",\"before\":{Json(before)},\"after\":{Json(request.DueDate)}}}]");
            if (active.LeadUserId != me)
                doc.AddDomainEvent(new IncomingDocumentDueChangedEvent { DocumentId = doc.Id, ActorUserId = me, LeadUserId = active.LeadUserId, Reason = reason });
            await _context.SaveChangesAsync(ct);
            return Result.Ok("Đã đổi hạn xử lý.");
        }, ct);

    // ------------------------------------------------------------------ người chủ trì: giao tiếp, chuyển lại (Q5, VT-I05)

    public Task<Result> DelegateAsync(Guid documentId, IncomingAssignRequest request, CancellationToken ct = default)
        => RunAsync(documentId, request.RowVersionBase64, async (me, doc) =>
        {
            var active = await ActiveAsync(doc, ct);
            if (active is null) return NotInProgress(doc);
            if (active.LeadUserId != me) return Result.Fail("FORBIDDEN", "Chỉ người chủ trì được giao tiếp văn bản này.");
            if (request.DueDate is { } due && doc.DueDate is { } docDue && due > docDue)
                return Result.Fail("ASSIGNMENT_DUE_AFTER_DOCUMENT", "Hạn giao tiếp không được sau hạn xử lý của văn bản.");
            var people = await CheckPeopleAsync(doc, me, request, ct);
            if (!people.Success) return people;

            var child = new EOfficeIncomingDocumentAssignment(doc.Id, active, me, request.LeadUserId, request.DueDate ?? doc.DueDate, request.Direction);
            active.MarkDelegated();
            doc.Touch();
            await _context.SaveChangesAsync(ct);

            AddAssignment(child, request.CoordinatorUserIds);
            Log(doc, IncomingDocumentLogActions.Delegated, me, child.Direction);
            doc.AddDomainEvent(new IncomingDocumentAssignedEvent
            {
                DocumentId = doc.Id, ActorUserId = me, LeadUserId = child.LeadUserId, CoordinatorUserIds = Distinct(request.CoordinatorUserIds),
            });
            await _context.SaveChangesAsync(ct);
            return Result.Ok("Đã giao tiếp.");
        }, ct);

    public Task<Result> ReturnAsync(Guid documentId, IncomingReturnRequest request, CancellationToken ct = default)
        => RunAsync(documentId, request.RowVersionBase64, async (me, doc) =>
        {
            var active = await ActiveAsync(doc, ct);
            if (active is null) return NotInProgress(doc);
            if (active.LeadUserId != me) return Result.Fail("FORBIDDEN", "Chỉ người chủ trì được chuyển lại văn bản này.");
            var reason = Reason(request.Reason);
            if (reason is null) return ReasonRequired("chuyển lại");

            active.Close(IncomingAssignmentStatuses.Returned);
            if (active.ParentAssignmentId is null) doc.BackToAwaiting();
            else doc.Touch();
            await _context.SaveChangesAsync(ct);

            if (active.ParentAssignmentId is { } pid)
            {
                var parent = await _context.EOfficeIncomingDocumentAssignments.FirstAsync(a => a.Id == pid, ct);
                parent.Reactivate();
            }
            Log(doc, IncomingDocumentLogActions.Returned, me, reason);
            doc.AddDomainEvent(new IncomingDocumentReturnedEvent { DocumentId = doc.Id, ActorUserId = me, AssignerUserId = active.AssignerUserId, Reason = reason });
            await _context.SaveChangesAsync(ct);
            return Result.Ok(active.ParentAssignmentId is null ? "Đã chuyển lại. Văn bản chờ phân công lại." : "Đã chuyển lại cho người giao.");
        }, ct);

    // ------------------------------------------------------------------ xử lý (VT-I04)

    public Task<Result> AddProgressAsync(Guid documentId, IncomingProgressRequest request, CancellationToken ct = default)
        => RunAsync(documentId, request.RowVersionBase64, async (me, doc) =>
        {
            var active = await ActiveAsync(doc, ct);
            if (active is null) return NotInProgress(doc);
            var isLead = active.LeadUserId == me;
            if (!isLead && !(await CoordinatorIdsAsync(active.Id, ct)).Contains(me))
                return Result.Fail("FORBIDDEN", "Chỉ người chủ trì hoặc người phối hợp được ghi ý kiến.");
            var note = Reason(request.Note);
            if (note is null) return Result.Fail("VALIDATION_ERROR", $"Nhập nội dung (tối đa {ReasonMaxLength} ký tự).");
            if (request.ResultAttachmentIds is { } ids)
            {
                if (!isLead) return Result.Fail("FORBIDDEN", "Chỉ người chủ trì đính kèm tệp kết quả.");
                var linked = await SyncResultsAsync(doc, ids, ct);
                if (!linked.Success) return linked;
            }
            doc.Touch();
            Log(doc, isLead ? IncomingDocumentLogActions.Progress : IncomingDocumentLogActions.Opinion, me, note);
            await _context.SaveChangesAsync(ct);
            return Result.Ok(isLead ? "Đã cập nhật tiến độ." : "Đã ghi ý kiến.");
        }, ct);

    public Task<Result> CompleteAsync(Guid documentId, IncomingCompleteRequest request, CancellationToken ct = default)
        => RunAsync(documentId, request.RowVersionBase64, async (me, doc) =>
        {
            var active = await ActiveAsync(doc, ct);
            if (active is null) return NotInProgress(doc);
            if (active.LeadUserId != me) return Result.Fail("FORBIDDEN", "Chỉ người chủ trì được bấm Hoàn thành (VT-I04).");
            var linked = await SyncResultsAsync(doc, request.ResultAttachmentIds, ct);
            if (!linked.Success) return linked;

            doc.Complete(me, request.ResultNote);
            var assigners = new List<Guid>();
            EOfficeIncomingDocumentAssignment? cursor = active;
            while (cursor is not null)
            {
                cursor.Close(IncomingAssignmentStatuses.Completed);
                assigners.Add(cursor.AssignerUserId);
                cursor = cursor.ParentAssignmentId is { } pid ? await _context.EOfficeIncomingDocumentAssignments.FirstAsync(a => a.Id == pid, ct) : null;
            }
            Log(doc, IncomingDocumentLogActions.Completed, me, doc.ResultNote);
            doc.AddDomainEvent(new IncomingDocumentCompletedEvent
            {
                DocumentId = doc.Id, ActorUserId = me,
                NotifyUserIds = assigners.Append(doc.CreatedByUserId).Where(id => id != me).Distinct().ToList(),
            });
            await _context.SaveChangesAsync(ct);
            return Result.Ok("Đã hoàn thành xử lý văn bản.");
        }, ct);

    // ------------------------------------------------------------------ dùng chung

    /// <summary>
    /// Khung chung: đăng nhập, văn bản tồn tại và người dùng thấy được (VT-S01), đúng phiên bản; chạy trong một transaction.
    /// Lỗi nghiệp vụ / tranh chấp được dịch thành Result.
    /// </summary>
    private async Task<Result> RunAsync(Guid documentId, string? rowVersion, Func<Guid, EOfficeIncomingDocument, Task<Result>> work, CancellationToken ct)
    {
        if (_currentUser.UserId is not { } me) return Result.Fail("UNAUTHORIZED", "Bạn chưa đăng nhập.");
        if (await _reader.GetAccessAsync(documentId, me, ct) is null)
            return Result.Fail("NOT_FOUND", "Không tìm thấy văn bản hoặc bạn không có quyền xem.");
        try
        {
            return await InTransactionAsync(async () =>
            {
                var doc = await _context.EOfficeIncomingDocuments.FirstOrDefaultAsync(d => d.Id == documentId, ct);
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

    private async Task<Result> InTransactionAsync(Func<Task<Result>> work, CancellationToken ct)
    {
        if (_context.Database.CurrentTransaction != null || _context.Database.ProviderName == "Microsoft.EntityFrameworkCore.InMemory")
            return await Guarded(work);
        var strategy = _context.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            await using var tx = await _context.Database.BeginTransactionAsync(ct);
            var result = await Guarded(work);
            if (result.Success) await tx.CommitAsync(ct);
            else
            {
                await tx.RollbackAsync(ct);
                _context.ChangeTracker.Clear();
            }
            return result;
        });

        // Lỗi nghiệp vụ giữa hai lần lưu: bỏ mọi thay đổi đang theo dõi để không lưu dở dang.
        async Task<Result> Guarded(Func<Task<Result>> w)
        {
            var r = await w();
            if (!r.Success) _context.ChangeTracker.Clear();
            return r;
        }
    }

    private Task<EOfficeIncomingDocumentAssignment?> ActiveAsync(EOfficeIncomingDocument doc, CancellationToken ct)
        => doc.Status != IncomingDocumentStatuses.InProgress
            ? Task.FromResult<EOfficeIncomingDocumentAssignment?>(null)
            : _context.EOfficeIncomingDocumentAssignments.FirstOrDefaultAsync(a => a.DocumentId == doc.Id && a.Status == IncomingAssignmentStatuses.Active, ct);

    private async Task<bool> CanManageAsync(Guid me, EOfficeIncomingDocument doc, EOfficeIncomingDocumentAssignment active, CancellationToken ct)
        => active.AssignerUserId == me
           || await EOfficePermissions.HasAsync(_permissions, me, EOfficePermissions.IncomingDocApprove, doc.LegalEntityId, ct);

    private async Task<HashSet<Guid>> CoordinatorIdsAsync(Guid assignmentId, CancellationToken ct)
        => (await _context.EOfficeIncomingDocumentCoordinators.Where(c => c.AssignmentId == assignmentId).Select(c => c.UserId).ToListAsync(ct)).ToHashSet();

    /// <summary>Chủ trì + phối hợp: không trùng nhau, không phải người giao, đang hoạt động, có quyền xem văn bản đến tại pháp nhân.</summary>
    private async Task<Result> CheckPeopleAsync(EOfficeIncomingDocument doc, Guid assignerUserId, IncomingAssignRequest request, CancellationToken ct)
    {
        if (request.LeadUserId == Guid.Empty) return Result.Fail("ASSIGNMENT_LEAD_REQUIRED", "Chọn người chủ trì.");
        if (request.LeadUserId == assignerUserId) return Result.Fail("ASSIGNMENT_SELF", "Không giao việc cho chính mình.");
        var coordinators = Distinct(request.CoordinatorUserIds);
        if (coordinators.Contains(request.LeadUserId))
            return Result.Fail("ASSIGNMENT_LEAD_IS_COORDINATOR", "Người chủ trì không đồng thời là người phối hợp.");
        if (coordinators.Count > EOfficeIncomingDocumentAssignment.MaxCoordinators)
            return Result.Fail("ASSIGNMENT_TOO_MANY", $"Tối đa {EOfficeIncomingDocumentAssignment.MaxCoordinators} người phối hợp.");
        if (request.DueDate is { } due && due < doc.ReceivedDate)
            return Result.Fail("DOCUMENT_DUE_BEFORE_RECEIVED", "Hạn xử lý không được trước ngày đến.");

        var ids = coordinators.Append(request.LeadUserId).ToList();
        var active = await _context.Users.Where(u => ids.Contains(u.Id) && u.IsActive).Select(u => u.Id).ToListAsync(ct);
        foreach (var id in ids)
        {
            if (!active.Contains(id) || !await EOfficePermissions.HasAsync(_permissions, id, EOfficePermissions.IncomingDocView, doc.LegalEntityId, ct))
                return Result.Fail("ASSIGNMENT_INVALID_PERSON",
                    id == request.LeadUserId
                        ? "Người chủ trì không còn hoạt động hoặc không có quyền xem văn bản đến của pháp nhân."
                        : "Có người phối hợp không còn hoạt động hoặc không có quyền xem văn bản đến của pháp nhân.");
        }
        return Result.Ok();
    }

    private void AddAssignment(EOfficeIncomingDocumentAssignment assignment, IEnumerable<Guid> coordinators)
    {
        _context.EOfficeIncomingDocumentAssignments.Add(assignment);
        foreach (var id in Distinct(coordinators))
            _context.EOfficeIncomingDocumentCoordinators.Add(new EOfficeIncomingDocumentCoordinator(assignment.Id, id));
    }

    private async Task<Result> SyncResultsAsync(EOfficeIncomingDocument doc, IReadOnlyCollection<Guid> ids, CancellationToken ct)
    {
        if (ids.Count > MaxResultAttachments) return Result.Fail("VALIDATION_ERROR", $"Tối đa {MaxResultAttachments} tệp kết quả.");
        return await _attachments.SyncAsync(ResultOwnerType, doc.Id, doc.LegalEntityId, ids.Distinct().ToList(), ct);
    }

    private void Log(EOfficeIncomingDocument doc, string action, Guid me, string? note, string? changesJson = null)
        => _context.EOfficeIncomingDocumentLogs.Add(new EOfficeIncomingDocumentLog(doc.Id, action, me, note, changesJson));

    private static List<Guid> Distinct(IEnumerable<Guid>? ids) => (ids ?? Array.Empty<Guid>()).Where(id => id != Guid.Empty).Distinct().ToList();

    private static string? Reason(string? text)
    {
        var t = text?.Trim();
        return string.IsNullOrEmpty(t) || t.Length > ReasonMaxLength ? null : t;
    }

    private static string Json(DateOnly? d) => d is { } v ? $"\"{v:dd/MM/yyyy}\"" : "null";

    private static Result ReasonRequired(string action) => Result.Fail("VALIDATION_ERROR", $"Ghi lý do {action} (tối đa {ReasonMaxLength} ký tự).");

    private static Result NotInProgress(EOfficeIncomingDocument doc) => Result.Fail("DOCUMENT_NOT_IN_PROGRESS",
        doc.Status == IncomingDocumentStatuses.Completed ? "Văn bản đã hoàn thành." : "Văn bản chưa được phân công.");

    private static (string Code, string Message)? Translate(Exception ex) => ex switch
    {
        BusinessRuleViolationException b => (b.Code, b.Message),
        DbUpdateConcurrencyException => (EOfficeConcurrency.ConflictCode, EOfficeConcurrency.ConflictMessage),
        DbUpdateException d when EOfficeConcurrency.IsDuplicateKey(d) => (EOfficeConcurrency.ConflictCode,
            "Có người vừa thao tác trên văn bản này. Tải lại để xem phân công mới nhất."),
        _ => null
    };
}

/// <summary>Tệp kết quả xử lý: người có quyền xem văn bản đến tải lên (service chỉ cho người chủ trì gắn vào); xem như tệp văn bản.</summary>
public sealed class IncomingDocumentResultAttachmentOwner : IEOfficeAttachmentOwner
{
    private readonly IIncomingDocumentReader _reader;

    public IncomingDocumentResultAttachmentOwner(IIncomingDocumentReader reader) => _reader = reader;

    public string OwnerType => IncomingDocumentWorkflowService.ResultOwnerType;
    public string UploadPermissionCode => EOfficePermissions.IncomingDocView;

    public async Task<bool> CanViewAsync(Guid userId, Guid ownerId, CancellationToken ct = default)
        => (await _reader.GetAccessAsync(ownerId, userId, ct))?.CanViewContent == true;
}
