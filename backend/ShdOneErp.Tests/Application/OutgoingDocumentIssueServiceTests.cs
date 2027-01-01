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
/// Văn thư cấp số và phát hành (EO-06, VT-O04, VT-O05): số theo sổ và năm của ngày ban hành, số ký hiệu theo NĐ 30/2020,
/// bắt buộc bản đã ký, chỉ văn thư của pháp nhân, chỉ văn bản "Chờ phát hành"; văn thư trả lại người soạn kèm lý do.
/// </summary>
public sealed class OutgoingDocumentIssueServiceTests
{
    private readonly Guid _le = Guid.NewGuid();
    private readonly Mock<ICurrentUser> _user = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Mock<IOutgoingDocumentReader> _reader = new();
    private readonly Mock<IEOfficeAttachmentLinker> _linker = new();
    private readonly Mock<IEOfficeFileReader> _files = new();
    private Guid _current;

    private User _drafter = null!, _clerk = null!, _director = null!;
    private Guid _book, _typeQd, _typeCv;
    private static readonly DateOnly Today = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));

    public OutgoingDocumentIssueServiceTests()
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

    private ShdOneErpDbContext Context(string? unitAbbreviation = "SHD")
    {
        var c = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        _drafter = new User("cv", "cv@x.vn", "hash", "Chuyên viên soạn");
        _clerk = new User("vt", "vt@x.vn", "hash", "Văn thư");
        _director = new User("gd", "gd@x.vn", "hash", "Giám đốc");
        c.Users.AddRange(_drafter, _clerk, _director);
        Grant(_drafter.Id, EOfficePermissions.OutgoingDocCreate);
        Grant(_director.Id, EOfficePermissions.OutgoingDocApprove);
        Grant(_clerk.Id, EOfficePermissions.OutgoingDocManage);

        var qd = new EOfficeDocumentType("QD", new DocumentTypeValues("Quyết định", "QĐ", true, true, 10, true));
        var cv = new EOfficeDocumentType("CV", new DocumentTypeValues("Công văn", null, true, true, 20, true));
        var book = new EOfficeDocumentBook(_le, DocumentBookKinds.Outgoing, "VBDI", new DocumentBookValues("Sổ văn bản đi", 10, true), null);
        c.AddRange(qd, cv, book);
        if (unitAbbreviation != null)
            c.EOfficeLegalEntitySettings.Add(new EOfficeLegalEntitySetting(_le, new EOfficeLegalEntitySettingValues(unitAbbreviation, 480, 1080), null));
        c.SaveChanges();
        (_book, _typeQd, _typeCv) = (book.Id, qd.Id, cv.Id);
        return c;
    }

    private OutgoingDocumentIssueService Issue(ShdOneErpDbContext c) => new(c, _user.Object, _permissions.Object, _reader.Object, _linker.Object);

    /// <summary>Dự thảo của người soạn, gửi không người duyệt (đã xác nhận) → "Chờ phát hành".</summary>
    private async Task<Guid> AwaitingIssueAsync(ShdOneErpDbContext c, Guid? type = null)
    {
        _current = _drafter.Id;
        var drafts = new OutgoingDocumentService(c, _user.Object, _permissions.Object, _reader.Object, _linker.Object, _files.Object);
        var created = await drafts.CreateAsync(new SaveOutgoingDocumentRequest
        {
            BookId = _book, DocumentTypeId = type ?? _typeQd, Summary = "V/v kế hoạch", Content = "Nội dung", ExternalRecipients = "Sở GD",
            SignerUserId = _director.Id,
        });
        created.Success.Should().BeTrue(created.Message);
        var submitted = await drafts.SubmitAsync(created.Data!.Id, new OutgoingSubmitRequest { ConfirmNoApprover = true });
        submitted.Success.Should().BeTrue(submitted.Message);
        c.ChangeTracker.Clear();
        return created.Data.Id;
    }

    private static OutgoingIssueRequest Signed(DateOnly? date = null) => new() { IssuedDate = date ?? Today, SignedAttachmentIds = new() { Guid.NewGuid() } };

    [Fact]
    public async Task Clerk_issues_with_next_number_and_symbol_per_book_and_year()
    {
        await using var c = Context();
        var first = await AwaitingIssueAsync(c);
        var second = await AwaitingIssueAsync(c, _typeCv);

        _current = _clerk.Id;
        var a = await Issue(c).IssueAsync(first, Signed());
        a.Success.Should().BeTrue(a.Message);
        (a.Data!.OutgoingNumber, a.Data.Symbol).Should().Be((1, "01/QĐ-SHD"));
        c.ChangeTracker.Clear();
        var b = await Issue(c).IssueAsync(second, Signed());
        // Công văn không có chữ viết tắt loại: <số>/<đơn vị>.
        (b.Data!.OutgoingNumber, b.Data.Symbol).Should().Be((2, "02/SHD"));

        var doc = await c.EOfficeOutgoingDocuments.AsNoTracking().SingleAsync(d => d.Id == first);
        (doc.Status, doc.Year, doc.IssuedDate, doc.IssuedByUserId).Should().Be((OutgoingDocumentStatuses.Issued, Today.Year, Today, _clerk.Id));
        (await c.EOfficeOutgoingDocumentLogs.AsNoTracking().AnyAsync(l => l.DocumentId == first && l.Action == OutgoingDocumentLogActions.Issued))
            .Should().BeTrue();
        _linker.Verify(l => l.SyncAsync(OutgoingDocumentIssueService.SignedOwnerType, first, _le, It.IsAny<IReadOnlyList<Guid>>(), It.IsAny<CancellationToken>()));
    }

    /// <summary>
    /// PO 14/12/2026: văn thư cấp số trước (chưa cần bản ký) → "Đã cấp số", số đã chiếm trong sổ; phát hành sau khi có bản ký,
    /// giữ nguyên số và ngày ban hành. Văn bản chưa phát hành chưa gửi thông báo, chưa trả lại được nữa.
    /// </summary>
    [Fact]
    public async Task Clerk_can_take_the_number_first_and_publish_when_the_signed_copy_arrives()
    {
        await using var c = Context();
        var first = await AwaitingIssueAsync(c);
        var second = await AwaitingIssueAsync(c, _typeCv);
        _current = _clerk.Id;

        var numbered = await Issue(c).AssignNumberAsync(first, new OutgoingIssueRequest { IssuedDate = Today });
        numbered.Success.Should().BeTrue(numbered.Message);
        numbered.Data!.Symbol.Should().Be("01/QĐ-SHD");
        c.ChangeTracker.Clear();
        var doc = await c.EOfficeOutgoingDocuments.AsNoTracking().SingleAsync(d => d.Id == first);
        (doc.Status, doc.OutgoingNumber, doc.IssuedByUserId).Should().Be((OutgoingDocumentStatuses.Numbered, 1, (Guid?)null));
        (await c.EOfficeOutgoingDocumentLogs.AsNoTracking().AnyAsync(l => l.DocumentId == first && l.Action == OutgoingDocumentLogActions.Numbered))
            .Should().BeTrue();
        _linker.Verify(l => l.SyncAsync(OutgoingDocumentIssueService.SignedOwnerType, first, It.IsAny<Guid>(), It.IsAny<IReadOnlyList<Guid>>(), It.IsAny<CancellationToken>()), Times.Never);

        // Số đã chiếm: văn bản sau lấy số kế tiếp.
        (await Issue(c).IssueAsync(second, Signed())).Data!.OutgoingNumber.Should().Be(2);
        c.ChangeTracker.Clear();

        // Không cấp số lần hai, không trả lại sau khi đã cấp số; phát hành cần bản ký.
        var rv = Convert.ToBase64String(doc.RowVersion);
        (await Issue(c).AssignNumberAsync(first, new OutgoingIssueRequest { IssuedDate = Today, RowVersionBase64 = rv })).ErrorCode
            .Should().Be("DOCUMENT_NOT_AWAITING_ISSUE");
        (await Issue(c).ReturnAsync(first, new OutgoingClerkReturnRequest { Reason = "Sai", RowVersionBase64 = rv })).ErrorCode
            .Should().Be("DOCUMENT_NOT_AWAITING_ISSUE");
        c.ChangeTracker.Clear();
        (await Issue(c).PublishAsync(first, new OutgoingPublishRequest { RowVersionBase64 = rv })).ErrorCode.Should().Be("DOCUMENT_SIGNED_FILE_REQUIRED");
        (await Issue(c).PublishAsync(second, new OutgoingPublishRequest { SignedAttachmentIds = new() { Guid.NewGuid() } })).ErrorCode
            .Should().Be("DOCUMENT_NOT_NUMBERED");
        c.ChangeTracker.Clear();

        var published = await Issue(c).PublishAsync(first, new OutgoingPublishRequest { SignedAttachmentIds = new() { Guid.NewGuid() }, RowVersionBase64 = rv });
        published.Success.Should().BeTrue(published.Message);
        doc = await c.EOfficeOutgoingDocuments.AsNoTracking().SingleAsync(d => d.Id == first);
        (doc.Status, doc.OutgoingNumber, doc.Symbol, doc.IssuedDate, doc.IssuedByUserId)
            .Should().Be((OutgoingDocumentStatuses.Issued, 1, "01/QĐ-SHD", Today, _clerk.Id));
        _linker.Verify(l => l.SyncAsync(OutgoingDocumentIssueService.SignedOwnerType, first, _le, It.IsAny<IReadOnlyList<Guid>>(), It.IsAny<CancellationToken>()));
    }

    /// <summary>
    /// PO 14/12/2026: phòng ban làm nơi nhận. Dự thảo chỉ nhận phòng ban đang hoạt động của pháp nhân; khi phát hành, người thuộc phòng ban
    /// tại ngày phát hành được thêm thành người nhận (ghi phòng ban nguồn), người đã chọn đích danh không lặp.
    /// </summary>
    [Fact]
    public async Task Recipient_units_are_expanded_to_their_members_when_issued()
    {
        await using var c = Context();
        var unit = new ShdOneErp.Domain.Entities.Organization.OrgUnit(_le, null, "PDT", "Phòng Đào tạo", null, "Department");
        var foreign = new ShdOneErp.Domain.Entities.Organization.OrgUnit(Guid.NewGuid(), null, "PKT", "Phòng Kế toán khác", null, "Department");
        var member = new User("nv", "nv@x.vn", "hash", "Nhân viên đào tạo");
        c.AddRange(unit, foreign, member);
        await c.SaveChangesAsync();
        Grant(_director.Id, EOfficePermissions.OutgoingDocView);

        _current = _drafter.Id;
        var drafts = new OutgoingDocumentService(c, _user.Object, _permissions.Object, _reader.Object, _linker.Object, _files.Object);
        SaveOutgoingDocumentRequest Request(params Guid[] units) => new()
        {
            BookId = _book, DocumentTypeId = _typeQd, Summary = "V/v lịch học", Content = "Nội dung", ExternalRecipients = "Sở GD",
            SignerUserId = _director.Id, RecipientUserIds = new() { _director.Id }, RecipientOrgUnitIds = units.ToList(),
        };
        (await drafts.CreateAsync(Request(foreign.Id))).ErrorCode.Should().Be("DOCUMENT_INVALID_RECIPIENTS", "phòng ban của pháp nhân khác");
        var created = await drafts.CreateAsync(Request(unit.Id));
        created.Success.Should().BeTrue(created.Message);
        var id = created.Data!.Id;
        (await drafts.SubmitAsync(id, new OutgoingSubmitRequest { ConfirmNoApprover = true })).Success.Should().BeTrue();
        c.ChangeTracker.Clear();

        _reader.Setup(r => r.GetRecipientUnitMembersAsync(_le, It.Is<IReadOnlyCollection<Guid>>(u => u.Single() == unit.Id), Today, It.IsAny<CancellationToken>()))
            .ReturnsAsync(new List<OutgoingRecipientUnitMemberRow>
            {
                new() { UserId = member.Id, OrgUnitId = unit.Id },
                new() { UserId = _director.Id, OrgUnitId = unit.Id },
            });
        _current = _clerk.Id;
        (await Issue(c).IssueAsync(id, Signed())).Success.Should().BeTrue();

        var rows = await c.EOfficeOutgoingDocumentRecipients.AsNoTracking().Where(r => r.DocumentId == id)
            .Select(r => new { r.UserId, r.SourceOrgUnitId }).ToListAsync();
        rows.Should().BeEquivalentTo(new[]
        {
            new { UserId = _director.Id, SourceOrgUnitId = (Guid?)null },
            new { UserId = member.Id, SourceOrgUnitId = (Guid?)unit.Id },
        });
    }

    [Fact]
    public async Task Issue_requires_clerk_signed_file_unit_abbreviation_and_awaiting_status()
    {
        await using var c = Context(unitAbbreviation: null);
        var id = await AwaitingIssueAsync(c);

        _current = _drafter.Id;
        (await Issue(c).IssueAsync(id, Signed())).ErrorCode.Should().Be("FORBIDDEN");

        _current = _clerk.Id;
        (await Issue(c).IssueAsync(id, new OutgoingIssueRequest { IssuedDate = Today })).ErrorCode.Should().Be("DOCUMENT_SIGNED_FILE_REQUIRED");
        (await Issue(c).IssueAsync(id, Signed(Today.AddDays(1)))).ErrorCode.Should().Be("DOCUMENT_INVALID_ISSUED_DATE");
        (await Issue(c).IssueAsync(id, Signed())).ErrorCode.Should().Be("DOCUMENT_UNIT_ABBREVIATION_REQUIRED");

        c.EOfficeLegalEntitySettings.Add(new EOfficeLegalEntitySetting(_le, new EOfficeLegalEntitySettingValues("SHD", 480, 1080), null));
        await c.SaveChangesAsync();
        c.ChangeTracker.Clear();
        (await Issue(c).IssueAsync(id, Signed())).Success.Should().BeTrue();
        c.ChangeTracker.Clear();
        // Đã phát hành: không cấp số lần nữa.
        (await Issue(c).IssueAsync(id, Signed())).ErrorCode.Should().Be("DOCUMENT_NOT_AWAITING_ISSUE");
    }

    [Fact]
    public async Task Clerk_return_needs_reason_and_sends_the_draft_back_editable()
    {
        await using var c = Context();
        var id = await AwaitingIssueAsync(c);

        _current = _clerk.Id;
        (await Issue(c).ReturnAsync(id, new OutgoingClerkReturnRequest { Reason = " " })).ErrorCode.Should().Be("DOCUMENT_RETURN_REASON_REQUIRED");
        var r = await Issue(c).ReturnAsync(id, new OutgoingClerkReturnRequest { Reason = "Thiếu nơi nhận" });
        r.Success.Should().BeTrue(r.Message);

        var doc = await c.EOfficeOutgoingDocuments.AsNoTracking().SingleAsync(d => d.Id == id);
        doc.Status.Should().Be(OutgoingDocumentStatuses.Returned);
        doc.IsEditable.Should().BeTrue();
        (await c.EOfficeOutgoingDocumentLogs.AsNoTracking().SingleAsync(l => l.DocumentId == id && l.Action == OutgoingDocumentLogActions.ClerkReturned))
            .Note.Should().Be("Thiếu nơi nhận");
    }

    [Theory]
    [InlineData(1, "QĐ", "SHD", "01/QĐ-SHD")]
    [InlineData(12, "TTr", "SHD-HN", "12/TTr-SHD-HN")]
    [InlineData(105, null, "SHD", "105/SHD")]
    public void Symbol_follows_decree_30(int number, string? type, string unit, string expected)
        => OutgoingDocumentSymbol.Format(number, type, unit).Should().Be(expected);
}
