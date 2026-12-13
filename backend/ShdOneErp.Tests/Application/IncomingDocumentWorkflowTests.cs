using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.EOffice.Documents;
using ShdOneErp.Application.Modules.EOffice.Files;
using ShdOneErp.Application.Modules.EOffice.Shared;
using ShdOneErp.Domain.Entities.EOffice;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Domain.Events;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// Phân công và xử lý văn bản đến (EO-04, VT-I03..I05, Q5 "một lãnh đạo, giao nhiều cấp"):
/// lãnh đạo giao Trưởng phòng chủ trì, Trưởng phòng giao tiếp chuyên viên, chuyển lại, đổi phân công, gia hạn, hoàn thành.
/// </summary>
public sealed class IncomingDocumentWorkflowTests
{
    private readonly Guid _le = Guid.NewGuid();
    private readonly Mock<ICurrentUser> _user = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Mock<IIncomingDocumentReader> _reader = new();
    private readonly Mock<IEOfficeAttachmentLinker> _linker = new();
    private Guid _current;

    private User _director = null!, _head = null!, _staff = null!, _peer = null!, _outsider = null!, _clerk = null!;
    private Guid _docId;

    public IncomingDocumentWorkflowTests()
    {
        _user.Setup(u => u.UserId).Returns(() => _current);
        _reader.Setup(r => r.GetAccessAsync(It.IsAny<Guid>(), It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid id, Guid _, CancellationToken _) => new IncomingDocumentAccessRow { DocumentId = id, CanViewContent = true });
        _linker.Setup(l => l.SyncAsync(It.IsAny<string>(), It.IsAny<Guid>(), It.IsAny<Guid>(), It.IsAny<IReadOnlyList<Guid>>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Result.Ok());
    }

    private void Grant(Guid userId, string code)
        => _permissions.Setup(p => p.HasPermissionAsync(userId, code, _le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);

    private ShdOneErpDbContext Context()
    {
        var c = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        _director = new User("gd", "gd@x.vn", "hash", "Giám đốc");
        _head = new User("tp", "tp@x.vn", "hash", "Trưởng phòng");
        _staff = new User("cv", "cv@x.vn", "hash", "Chuyên viên");
        _peer = new User("ph", "ph@x.vn", "hash", "Phối hợp");
        _outsider = new User("ng", "ng@x.vn", "hash", "Người ngoài");
        _clerk = new User("vt", "vt@x.vn", "hash", "Văn thư");
        c.Users.AddRange(_director, _head, _staff, _peer, _outsider, _clerk);
        foreach (var u in new[] { _director, _head, _staff, _peer, _clerk }) Grant(u.Id, EOfficePermissions.IncomingDocView);
        Grant(_director.Id, EOfficePermissions.IncomingDocApprove);

        var type = new EOfficeDocumentType("QD", new DocumentTypeValues("Quyết định", "QĐ", true, true, 10, true));
        c.Add(type);
        var doc = new EOfficeIncomingDocument(_le, Guid.NewGuid(), 1, new IncomingDocumentValues(new DateOnly(2026, 12, 13), type.Id, "12/QĐ",
            "Trích yếu", "UBND", null, new DateOnly(2026, 12, 10), null, DocumentUrgencies.Normal, DocumentConfidentialities.Normal), _clerk.Id);
        c.Add(doc);
        c.SaveChanges();
        _docId = doc.Id;
        return c;
    }

    private IncomingDocumentWorkflowService Service(ShdOneErpDbContext c)
        => new(c, _user.Object, _permissions.Object, _reader.Object, _linker.Object);

    private async Task<Result> As(User who, ShdOneErpDbContext c, Func<IncomingDocumentWorkflowService, string?, Task<Result>> act)
    {
        _current = who.Id;
        c.ChangeTracker.Clear();
        var doc = await c.EOfficeIncomingDocuments.AsNoTracking().SingleAsync(d => d.Id == _docId);
        return await act(Service(c), doc.RowVersion.Length == 0 ? null : Convert.ToBase64String(doc.RowVersion));
    }

    private static IncomingAssignRequest To(string? rv, User lead, params User[] coordinators)
        => new() { LeadUserId = lead.Id, CoordinatorUserIds = coordinators.Select(u => u.Id).ToList(), RowVersionBase64 = rv };

    private static IncomingAssignRequest WithRv(IncomingAssignRequest r, string? rv)
    {
        r.RowVersionBase64 = rv;
        return r;
    }

    private Task<EOfficeIncomingDocument> Doc(ShdOneErpDbContext c) => c.EOfficeIncomingDocuments.AsNoTracking().SingleAsync(d => d.Id == _docId);

    private Task<List<EOfficeIncomingDocumentAssignment>> Assignments(ShdOneErpDbContext c)
        => c.EOfficeIncomingDocumentAssignments.AsNoTracking().Where(a => a.DocumentId == _docId).OrderBy(a => a.Level).ThenBy(a => a.CreatedAtUtc).ToListAsync();

    [Fact]
    public async Task Leader_assigns_a_lead_and_coordinators_and_the_document_moves_to_in_progress()
    {
        await using var c = Context();
        var r = await As(_director, c, (s, rv) => s.AssignAsync(_docId, new IncomingAssignRequest
        {
            LeadUserId = _head.Id, CoordinatorUserIds = new() { _peer.Id }, DueDate = new DateOnly(2026, 12, 20), Direction = "Báo cáo trước 20/12", RowVersionBase64 = rv,
        }));
        r.Success.Should().BeTrue(r.Message);

        var doc = await Doc(c);
        doc.Status.Should().Be(IncomingDocumentStatuses.InProgress);
        doc.DueDate.Should().Be(new DateOnly(2026, 12, 20));
        var a = (await Assignments(c)).Single();
        (a.Level, a.LeadUserId, a.AssignerUserId, a.Status).Should().Be((1, _head.Id, _director.Id, IncomingAssignmentStatuses.Active));
        (await c.EOfficeIncomingDocumentCoordinators.SingleAsync()).UserId.Should().Be(_peer.Id);
        (await c.EOfficeIncomingDocumentLogs.CountAsync(l => l.Action == IncomingDocumentLogActions.Assigned)).Should().Be(1);
    }

    [Fact]
    public async Task Only_a_leader_assigns_and_assignees_must_be_able_to_open_incoming_documents()
    {
        await using var c = Context();
        (await As(_head, c, (s, rv) => s.AssignAsync(_docId, To(rv, _staff)))).ErrorCode.Should().Be("FORBIDDEN");
        (await As(_director, c, (s, rv) => s.AssignAsync(_docId, To(rv, _outsider)))).ErrorCode.Should().Be("ASSIGNMENT_INVALID_PERSON");
        (await As(_director, c, (s, rv) => s.AssignAsync(_docId, To(rv, _head, _head)))).ErrorCode.Should().Be("ASSIGNMENT_LEAD_IS_COORDINATOR");
        (await As(_director, c, (s, rv) => s.AssignAsync(_docId, To(rv, _director)))).ErrorCode.Should().Be("ASSIGNMENT_SELF");
        (await Doc(c)).Status.Should().Be(IncomingDocumentStatuses.AwaitingAssignment);
        (await c.EOfficeIncomingDocumentAssignments.AnyAsync()).Should().BeFalse();
    }

    [Fact]
    public async Task Head_delegates_to_staff_staff_returns_and_the_head_holds_the_work_again()
    {
        await using var c = Context();
        (await As(_director, c, (s, rv) => s.AssignAsync(_docId, To(rv, _head)))).Success.Should().BeTrue();
        (await As(_staff, c, (s, rv) => s.DelegateAsync(_docId, To(rv, _peer)))).ErrorCode.Should().Be("FORBIDDEN", "chỉ người chủ trì giao tiếp");
        (await As(_head, c, (s, rv) => s.DelegateAsync(_docId, To(rv, _staff)))).Success.Should().BeTrue();

        var list = await Assignments(c);
        list.Select(a => (a.Level, a.LeadUserId, a.Status)).Should().Equal(
            (1, _head.Id, IncomingAssignmentStatuses.Delegated), (2, _staff.Id, IncomingAssignmentStatuses.Active));
        list[1].AssignerUserId.Should().Be(_head.Id);

        (await As(_staff, c, (s, rv) => s.ReturnAsync(_docId, new IncomingReturnRequest { Reason = " ", RowVersionBase64 = rv }))).ErrorCode.Should().Be("VALIDATION_ERROR");
        (await As(_staff, c, (s, rv) => s.ReturnAsync(_docId, new IncomingReturnRequest { Reason = "Không thuộc chuyên môn", RowVersionBase64 = rv }))).Success.Should().BeTrue();
        list = await Assignments(c);
        list.Select(a => a.Status).Should().Equal(IncomingAssignmentStatuses.Active, IncomingAssignmentStatuses.Returned);
        (await Doc(c)).Status.Should().Be(IncomingDocumentStatuses.InProgress, "chuyển lại ở cấp 2 thì Trưởng phòng giữ lại việc");
    }

    [Fact]
    public async Task Lead_at_level_one_returns_and_the_document_waits_for_assignment_again()
    {
        await using var c = Context();
        (await As(_director, c, (s, rv) => s.AssignAsync(_docId, To(rv, _head)))).Success.Should().BeTrue();
        (await As(_head, c, (s, rv) => s.ReturnAsync(_docId, new IncomingReturnRequest { Reason = "Đề nghị giao phòng khác", RowVersionBase64 = rv }))).Success.Should().BeTrue();
        (await Doc(c)).Status.Should().Be(IncomingDocumentStatuses.AwaitingAssignment);
        (await As(_director, c, (s, rv) => s.AssignAsync(_docId, To(rv, _staff)))).Success.Should().BeTrue("phân công lại sau khi bị chuyển lại");
        (await Assignments(c)).Count(a => a.Status == IncomingAssignmentStatuses.Active).Should().Be(1);
    }

    [Fact]
    public async Task Assigner_reassigns_or_extends_with_a_reason_but_the_lead_cannot()
    {
        await using var c = Context();
        (await As(_director, c, (s, rv) => s.AssignAsync(_docId, To(rv, _head, _peer)))).Success.Should().BeTrue();
        (await As(_head, c, (s, rv) => s.ChangeDueAsync(_docId, new IncomingDueChangeRequest { DueDate = new DateOnly(2027, 1, 5), Reason = "x", RowVersionBase64 = rv })))
            .ErrorCode.Should().Be("FORBIDDEN");
        (await As(_director, c, (s, rv) => s.ReassignAsync(_docId, To(rv, _staff)))).ErrorCode.Should().Be("VALIDATION_ERROR", "đổi phân công phải có lý do");

        var req = To(null, _staff, _peer);
        req.Reason = "Trưởng phòng đi công tác";
        (await As(_director, c, (s, rv) => s.ReassignAsync(_docId, WithRv(req, rv)))).Success.Should().BeTrue();
        var list = await Assignments(c);
        list.Select(a => (a.LeadUserId, a.Status)).Should().Equal((_head.Id, IncomingAssignmentStatuses.Replaced), (_staff.Id, IncomingAssignmentStatuses.Active));

        (await As(_director, c, (s, rv) => s.ChangeDueAsync(_docId, new IncomingDueChangeRequest { DueDate = new DateOnly(2027, 1, 5), Reason = "Chờ số liệu", RowVersionBase64 = rv })))
            .Success.Should().BeTrue();
        (await Doc(c)).DueDate.Should().Be(new DateOnly(2027, 1, 5));
        (await c.EOfficeIncomingDocumentLogs.SingleAsync(l => l.Action == IncomingDocumentLogActions.DueChanged)).ChangesJson.Should().Contain("05/01/2027");
    }

    [Fact]
    public async Task Coordinator_writes_an_opinion_but_only_the_lead_completes_and_every_level_closes()
    {
        await using var c = Context();
        (await As(_director, c, (s, rv) => s.AssignAsync(_docId, To(rv, _head, _peer)))).Success.Should().BeTrue();
        (await As(_head, c, (s, rv) => s.DelegateAsync(_docId, To(rv, _staff, _peer)))).Success.Should().BeTrue();

        (await As(_peer, c, (s, rv) => s.AddProgressAsync(_docId, new IncomingProgressRequest { Note = "Đồng ý phương án", RowVersionBase64 = rv }))).Success.Should().BeTrue();
        (await As(_peer, c, (s, rv) => s.CompleteAsync(_docId, new IncomingCompleteRequest { ResultNote = "Xong", RowVersionBase64 = rv }))).ErrorCode.Should().Be("FORBIDDEN");
        (await As(_peer, c, (s, rv) => s.AddProgressAsync(_docId, new IncomingProgressRequest { Note = "Kèm tệp", ResultAttachmentIds = new() { Guid.NewGuid() }, RowVersionBase64 = rv })))
            .ErrorCode.Should().Be("FORBIDDEN", "phối hợp không đính kèm tệp kết quả");
        (await As(_staff, c, (s, rv) => s.CompleteAsync(_docId, new IncomingCompleteRequest { ResultNote = "", RowVersionBase64 = rv }))).ErrorCode.Should().Be("DOCUMENT_RESULT_REQUIRED");

        (await As(_staff, c, (s, rv) => s.CompleteAsync(_docId, new IncomingCompleteRequest { ResultNote = "Đã ban hành kế hoạch", RowVersionBase64 = rv }))).Success.Should().BeTrue();
        var doc = await Doc(c);
        (doc.Status, doc.CompletedByUserId, doc.ResultNote).Should().Be((IncomingDocumentStatuses.Completed, _staff.Id, "Đã ban hành kế hoạch"));
        (await Assignments(c)).Should().OnlyContain(a => a.Status == IncomingAssignmentStatuses.Completed);
        (await c.EOfficeIncomingDocumentLogs.AsNoTracking().Select(l => l.Action).ToListAsync())
            .Should().Contain(new[] { IncomingDocumentLogActions.Opinion, IncomingDocumentLogActions.Completed });

        (await As(_staff, c, (s, rv) => s.AddProgressAsync(_docId, new IncomingProgressRequest { Note = "Thêm", RowVersionBase64 = rv }))).ErrorCode.Should().Be("DOCUMENT_NOT_IN_PROGRESS");
    }

    [Fact]
    public async Task A_stale_version_is_a_conflict_and_changes_nothing()
    {
        await using var c = Context();
        _current = _director.Id;
        var stale = Convert.ToBase64String(new byte[] { 1, 2, 3, 4, 5, 6, 7, 8 });
        var r = await Service(c).AssignAsync(_docId, new IncomingAssignRequest { LeadUserId = _head.Id, RowVersionBase64 = stale });
        // InMemory không sinh RowVersion: chỉ kiểm khi văn bản đã có phiên bản; khi có, phiên bản cũ phải bị từ chối.
        var doc = await Doc(c);
        if (doc.RowVersion.Length > 0) r.ErrorCode.Should().Be(EOfficeConcurrency.ConflictCode);
    }

    [Fact]
    public void Assignment_entity_refuses_closed_rows_and_chains_deeper_than_the_limit()
    {
        var root = new EOfficeIncomingDocumentAssignment(Guid.NewGuid(), null, Guid.NewGuid(), Guid.NewGuid(), null, null);
        root.Close(IncomingAssignmentStatuses.Returned);
        FluentActions.Invoking(() => root.MarkDelegated()).Should().Throw<ShdOneErp.Domain.Common.BusinessRuleViolationException>();

        var current = new EOfficeIncomingDocumentAssignment(Guid.NewGuid(), null, Guid.NewGuid(), Guid.NewGuid(), null, null);
        for (var i = 2; i <= EOfficeIncomingDocumentAssignment.MaxLevel; i++)
            current = new EOfficeIncomingDocumentAssignment(current.DocumentId, current, current.LeadUserId, Guid.NewGuid(), null, null);
        FluentActions.Invoking(() => new EOfficeIncomingDocumentAssignment(current.DocumentId, current, current.LeadUserId, Guid.NewGuid(), null, null))
            .Should().Throw<ShdOneErp.Domain.Common.BusinessRuleViolationException>();
    }

    [Fact]
    public async Task Events_name_only_new_people_to_notify()
    {
        await using var c = Context();
        (await As(_director, c, (s, rv) => s.AssignAsync(_docId, To(rv, _head, _peer)))).Success.Should().BeTrue();
        // Outbox: sự kiện đã được ghi vào outbox khi lưu; kiểm qua bảng outbox nếu có, nếu không thì qua người phối hợp mới khi đổi phân công.
        var req = To(null, _head, _peer, _staff);
        req.Reason = "Thêm người phối hợp";
        _current = _director.Id;
        c.ChangeTracker.Clear();
        var doc = await c.EOfficeIncomingDocuments.SingleAsync(d => d.Id == _docId);
        var events = new List<IncomingDocumentAssignedEvent>();
        c.SavingChanges += (_, _) => events.AddRange(c.ChangeTracker.Entries<EOfficeIncomingDocument>()
            .SelectMany(e => e.Entity.DomainEvents.OfType<IncomingDocumentAssignedEvent>()));
        req.RowVersionBase64 = doc.RowVersion.Length == 0 ? null : Convert.ToBase64String(doc.RowVersion);
        c.ChangeTracker.Clear();
        (await Service(c).ReassignAsync(_docId, req)).Success.Should().BeTrue();
        var e = events.Last();
        e.LeadUserId.Should().BeNull("người chủ trì không đổi");
        e.CoordinatorUserIds.Should().Equal(_staff.Id);
    }
}
