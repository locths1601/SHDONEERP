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
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// Dự thảo văn bản đi / nội bộ và duyệt tuần tự (EO-05, VT-O01..O03, VT-O06): người soạn tạo, gửi duyệt cho người duyệt theo thứ tự,
/// trả lại kèm ý kiến rồi gửi lại (vòng mới, giữ phiên bản), thu hồi khi chưa ai xử lý, không người duyệt phải xác nhận.
/// </summary>
public sealed class OutgoingDocumentServiceTests
{
    private readonly Guid _le = Guid.NewGuid();
    private readonly Mock<ICurrentUser> _user = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Mock<IOutgoingDocumentReader> _reader = new();
    private readonly Mock<IEOfficeAttachmentLinker> _linker = new();
    private readonly Mock<IEOfficeFileReader> _files = new();
    private Guid _current;

    private User _drafter = null!, _head = null!, _director = null!, _staff = null!, _outsider = null!;
    private Guid _outBook, _internalBook, _type;

    public OutgoingDocumentServiceTests()
    {
        _user.Setup(u => u.UserId).Returns(() => _current);
        _reader.Setup(r => r.GetAccessAsync(It.IsAny<Guid>(), It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid id, Guid _, CancellationToken _) => new OutgoingDocumentAccessRow { DocumentId = id, CanViewContent = true });
        _linker.Setup(l => l.SyncAsync(It.IsAny<string>(), It.IsAny<Guid>(), It.IsAny<Guid>(), It.IsAny<IReadOnlyList<Guid>>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Result.Ok());
        _files.Setup(f => f.GetAttachmentsByOwnerAsync(It.IsAny<string>(), It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Array.Empty<EOfficeAttachmentDto>());
    }

    private void Grant(Guid userId, string code)
        => _permissions.Setup(p => p.HasPermissionAsync(userId, code, _le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);

    private ShdOneErpDbContext Context()
    {
        var c = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        _drafter = new User("cv", "cv@x.vn", "hash", "Chuyên viên soạn");
        _head = new User("tp", "tp@x.vn", "hash", "Trưởng phòng");
        _director = new User("gd", "gd@x.vn", "hash", "Giám đốc");
        _staff = new User("nv", "nv@x.vn", "hash", "Nhân viên nhận");
        _outsider = new User("ng", "ng@x.vn", "hash", "Người ngoài");
        c.Users.AddRange(_drafter, _head, _director, _staff, _outsider);
        Grant(_drafter.Id, EOfficePermissions.OutgoingDocCreate);
        foreach (var u in new[] { _drafter, _head, _director, _staff }) Grant(u.Id, EOfficePermissions.OutgoingDocView);
        Grant(_head.Id, EOfficePermissions.OutgoingDocApprove);
        Grant(_director.Id, EOfficePermissions.OutgoingDocApprove);

        var type = new EOfficeDocumentType("CV", new DocumentTypeValues("Công văn", "CV", true, true, 10, true));
        var outBook = new EOfficeDocumentBook(_le, DocumentBookKinds.Outgoing, "VBDI", new DocumentBookValues("Sổ văn bản đi", 10, true), null);
        var internalBook = new EOfficeDocumentBook(_le, DocumentBookKinds.Internal, "VBNB", new DocumentBookValues("Sổ nội bộ", 20, true), null);
        c.AddRange(type, outBook, internalBook);
        c.SaveChanges();
        (_type, _outBook, _internalBook) = (type.Id, outBook.Id, internalBook.Id);
        return c;
    }

    private OutgoingDocumentService Service(ShdOneErpDbContext c) => new(c, _user.Object, _permissions.Object, _reader.Object, _linker.Object, _files.Object);

    private SaveOutgoingDocumentRequest Draft(Guid? book = null, string? content = "Nội dung dự thảo", string? external = "Sở Giáo dục", params User[] recipients)
        => new()
        {
            BookId = book ?? _outBook, DocumentTypeId = _type, Summary = "V/v kế hoạch năm 2027", Content = content, ExternalRecipients = external,
            SignerUserId = _director.Id, RecipientUserIds = recipients.Select(u => u.Id).ToList(),
        };

    private async Task<Guid> CreateAsync(ShdOneErpDbContext c, SaveOutgoingDocumentRequest? request = null)
    {
        _current = _drafter.Id;
        var r = await Service(c).CreateAsync(request ?? Draft());
        r.Success.Should().BeTrue(r.Message);
        return r.Data!.Id;
    }

    private async Task<Result> As(User who, ShdOneErpDbContext c, Guid id, Func<OutgoingDocumentService, string?, Task<Result>> act)
    {
        _current = who.Id;
        c.ChangeTracker.Clear();
        var doc = await c.EOfficeOutgoingDocuments.AsNoTracking().SingleAsync(d => d.Id == id);
        return await act(Service(c), doc.RowVersion.Length == 0 ? null : Convert.ToBase64String(doc.RowVersion));
    }

    private static OutgoingSubmitRequest Chain(string? rv, params User[] approvers)
        => new() { ApproverUserIds = approvers.Select(u => u.Id).ToList(), RowVersionBase64 = rv };

    private static Task<EOfficeOutgoingDocument> Doc(ShdOneErpDbContext c, Guid id) => c.EOfficeOutgoingDocuments.AsNoTracking().SingleAsync(d => d.Id == id);

    private static Task<List<EOfficeOutgoingDocumentApprover>> Steps(ShdOneErpDbContext c, Guid id)
        => c.EOfficeOutgoingDocumentApprovers.AsNoTracking().Where(p => p.DocumentId == id).OrderBy(p => p.Round).ThenBy(p => p.StepOrder).ToListAsync();

    [Fact]
    public async Task Sequential_approval_moves_turn_by_turn_and_ends_awaiting_issue()
    {
        await using var c = Context();
        var id = await CreateAsync(c);
        (await Doc(c, id)).Status.Should().Be(OutgoingDocumentStatuses.Draft);

        (await As(_drafter, c, id, (s, rv) => s.SubmitAsync(id, Chain(rv, _head, _director)))).Success.Should().BeTrue();
        var steps = await Steps(c, id);
        steps.Select(p => (p.UserId, p.Status)).Should().Equal((_head.Id, OutgoingApproverStatuses.Pending), (_director.Id, OutgoingApproverStatuses.Waiting));
        (await Doc(c, id)).Status.Should().Be(OutgoingDocumentStatuses.PendingApproval);

        // Người duyệt 2 chưa tới lượt.
        (await As(_director, c, id, (s, rv) => s.ApproveAsync(id, new OutgoingDecisionRequest { RowVersionBase64 = rv }))).ErrorCode
            .Should().Be("DOCUMENT_NOT_YOUR_TURN");

        (await As(_head, c, id, (s, rv) => s.ApproveAsync(id, new OutgoingDecisionRequest { Comment = "Đồng ý", RowVersionBase64 = rv }))).Success.Should().BeTrue();
        (await Steps(c, id)).Select(p => p.Status).Should().Equal(OutgoingApproverStatuses.Approved, OutgoingApproverStatuses.Pending);
        (await As(_director, c, id, (s, rv) => s.ApproveAsync(id, new OutgoingDecisionRequest { RowVersionBase64 = rv }))).Success.Should().BeTrue();

        (await Doc(c, id)).Status.Should().Be(OutgoingDocumentStatuses.AwaitingIssue);
        (await c.EOfficeOutgoingDocumentVersions.CountAsync(v => v.DocumentId == id)).Should().Be(1);
    }

    [Fact]
    public async Task Return_needs_a_comment_and_resubmitting_opens_a_new_round_with_its_own_version()
    {
        await using var c = Context();
        var id = await CreateAsync(c);
        await As(_drafter, c, id, (s, rv) => s.SubmitAsync(id, Chain(rv, _head, _director)));

        (await As(_head, c, id, (s, rv) => s.ReturnAsync(id, new OutgoingDecisionRequest { Comment = " ", RowVersionBase64 = rv }))).ErrorCode
            .Should().Be("DOCUMENT_RETURN_REASON_REQUIRED");
        (await As(_head, c, id, (s, rv) => s.ReturnAsync(id, new OutgoingDecisionRequest { Comment = "Sửa trích yếu", RowVersionBase64 = rv }))).Success
            .Should().BeTrue();
        (await Doc(c, id)).Status.Should().Be(OutgoingDocumentStatuses.Returned);
        (await Steps(c, id)).Select(p => p.Status).Should().Equal(OutgoingApproverStatuses.Returned, OutgoingApproverStatuses.Recalled);

        var edit = Draft();
        edit.Summary = "V/v kế hoạch năm 2027 (sửa)";
        (await As(_drafter, c, id, (s, rv) => { edit.RowVersionBase64 = rv; return s.UpdateAsync(id, edit).ContinueWith(t => (Result)t.Result); })).Success
            .Should().BeTrue();
        (await As(_drafter, c, id, (s, rv) => s.SubmitAsync(id, Chain(rv, _head)))).Success.Should().BeTrue();

        var doc = await Doc(c, id);
        (doc.Status, doc.Round).Should().Be((OutgoingDocumentStatuses.PendingApproval, 2));
        var versions = await c.EOfficeOutgoingDocumentVersions.AsNoTracking().Where(v => v.DocumentId == id).OrderBy(v => v.Round).ToListAsync();
        versions.Select(v => v.Round).Should().Equal(1, 2);
        versions[0].SnapshotJson.Should().Contain("V/v kế hoạch năm 2027\"");
        versions[1].SnapshotJson.Should().Contain("(sửa)");
        (await Steps(c, id)).Where(p => p.Round == 2).Select(p => (p.UserId, p.Status)).Should().Equal((_head.Id, OutgoingApproverStatuses.Pending));
    }

    [Fact]
    public async Task Without_approvers_the_drafter_must_confirm_and_the_draft_goes_straight_to_awaiting_issue()
    {
        await using var c = Context();
        var id = await CreateAsync(c);
        (await As(_drafter, c, id, (s, rv) => s.SubmitAsync(id, Chain(rv)))).ErrorCode.Should().Be(OutgoingDocumentService.NoApproverConfirmCode);
        (await Doc(c, id)).Status.Should().Be(OutgoingDocumentStatuses.Draft);

        (await As(_drafter, c, id, (s, rv) => s.SubmitAsync(id, new OutgoingSubmitRequest { ConfirmNoApprover = true, RowVersionBase64 = rv })))
            .Success.Should().BeTrue();
        var doc = await Doc(c, id);
        (doc.Status, doc.NoApproverConfirmed).Should().Be((OutgoingDocumentStatuses.AwaitingIssue, true));
    }

    [Fact]
    public async Task Drafter_recalls_only_before_anyone_in_the_round_has_acted()
    {
        await using var c = Context();
        var id = await CreateAsync(c);
        await As(_drafter, c, id, (s, rv) => s.SubmitAsync(id, Chain(rv, _head, _director)));
        (await As(_drafter, c, id, (s, rv) => s.RecallAsync(id, new OutgoingDecisionRequest { RowVersionBase64 = rv }))).Success.Should().BeTrue();
        (await Doc(c, id)).Status.Should().Be(OutgoingDocumentStatuses.Draft);
        (await Steps(c, id)).Should().OnlyContain(p => p.Status == OutgoingApproverStatuses.Recalled);

        await As(_drafter, c, id, (s, rv) => s.SubmitAsync(id, Chain(rv, _head, _director)));
        await As(_head, c, id, (s, rv) => s.ApproveAsync(id, new OutgoingDecisionRequest { RowVersionBase64 = rv }));
        (await As(_drafter, c, id, (s, rv) => s.RecallAsync(id, new OutgoingDecisionRequest { RowVersionBase64 = rv }))).ErrorCode
            .Should().Be("DOCUMENT_RECALL_TOO_LATE");
    }

    [Fact]
    public async Task Approvers_must_hold_approve_and_the_drafter_cannot_approve_own_draft()
    {
        await using var c = Context();
        var id = await CreateAsync(c);
        (await As(_drafter, c, id, (s, rv) => s.SubmitAsync(id, Chain(rv, _staff)))).ErrorCode.Should().Be("DOCUMENT_INVALID_PERSON");
        (await As(_drafter, c, id, (s, rv) => s.SubmitAsync(id, Chain(rv, _drafter)))).ErrorCode.Should().Be("DOCUMENT_SELF_APPROVER");
        (await As(_drafter, c, id, (s, rv) => s.SubmitAsync(id, Chain(rv, _head, _head)))).ErrorCode.Should().Be("DOCUMENT_INVALID_APPROVERS");
        (await As(_head, c, id, (s, rv) => s.SubmitAsync(id, Chain(rv, _director)))).ErrorCode.Should().Be("FORBIDDEN");
        (await Doc(c, id)).Status.Should().Be(OutgoingDocumentStatuses.Draft);
    }

    [Fact]
    public async Task Recipients_and_content_are_checked_at_submit_and_on_save()
    {
        await using var c = Context();
        // Nơi nhận nội bộ phải mở được văn bản đi của pháp nhân.
        _current = _drafter.Id;
        (await Service(c).CreateAsync(Draft(_internalBook, recipients: _outsider))).ErrorCode.Should().Be("DOCUMENT_INVALID_PERSON");

        var internalDoc = await CreateAsync(c, Draft(_internalBook, external: null));
        (await As(_drafter, c, internalDoc, (s, rv) => s.SubmitAsync(internalDoc, Chain(rv, _head)))).ErrorCode.Should().Be("DOCUMENT_RECIPIENT_REQUIRED");

        var outDoc = await CreateAsync(c, Draft(content: null));
        (await As(_drafter, c, outDoc, (s, rv) => s.SubmitAsync(outDoc, Chain(rv, _head)))).ErrorCode.Should().Be("DOCUMENT_CONTENT_REQUIRED");
    }

    [Fact]
    public async Task Stale_version_is_a_conflict_and_a_submitted_draft_is_no_longer_editable()
    {
        await using var c = Context();
        var id = await CreateAsync(c);
        _current = _drafter.Id;
        (await Service(c).SubmitAsync(id, Chain(Convert.ToBase64String(new byte[] { 1, 2, 3, 4, 5, 6, 7, 8 }), _head))).ErrorCode
            .Should().Be(EOfficeConcurrency.ConflictCode);

        await As(_drafter, c, id, (s, rv) => s.SubmitAsync(id, Chain(rv, _head)));
        var edit = Draft();
        (await As(_drafter, c, id, (s, rv) => { edit.RowVersionBase64 = rv; return s.UpdateAsync(id, edit).ContinueWith(t => (Result)t.Result); })).ErrorCode
            .Should().Be("DOCUMENT_NOT_EDITABLE");
    }
}
