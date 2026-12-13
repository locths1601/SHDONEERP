using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.EOffice.Documents;
using ShdOneErp.Application.Modules.EOffice.Files;
using ShdOneErp.Application.Modules.EOffice.Shared;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.EOffice;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>Vào sổ văn bản đến (EO-03): số đến theo sổ và năm, cảnh báo trùng, quyền tại pháp nhân, sửa sổ có lịch sử.</summary>
public sealed class IncomingDocumentServiceTests
{
    private readonly Guid _me = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _otherLe = Guid.NewGuid();
    private readonly Mock<ICurrentUser> _user = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Mock<IEOfficeAttachmentLinker> _linker = new();

    private Guid _book;
    private Guid _secondBook;
    private Guid _otherLeBook;
    private Guid _type;
    private Guid _outgoingOnlyType;

    public IncomingDocumentServiceTests()
    {
        _user.Setup(u => u.UserId).Returns(_me);
        Grant(EOfficePermissions.IncomingDocCreate, _le);
        Grant(EOfficePermissions.IncomingDocEdit, _le);
        _linker.Setup(l => l.SyncAsync(It.IsAny<string>(), It.IsAny<Guid>(), It.IsAny<Guid>(), It.IsAny<IReadOnlyList<Guid>>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Result.Ok());
    }

    private void Grant(string code, Guid le)
        => _permissions.Setup(p => p.HasPermissionAsync(_me, code, le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);

    private ShdOneErpDbContext Context()
    {
        var c = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var book = new EOfficeDocumentBook(_le, DocumentBookKinds.Incoming, "VBDEN", new DocumentBookValues("Sổ văn bản đến", 10, true), null);
        var second = new EOfficeDocumentBook(_le, DocumentBookKinds.Incoming, "VBDEN-MAT", new DocumentBookValues("Sổ văn bản đến mật", 20, true), null);
        var other = new EOfficeDocumentBook(_otherLe, DocumentBookKinds.Incoming, "VBDEN", new DocumentBookValues("Sổ văn bản đến", 10, true), null);
        var type = new EOfficeDocumentType("QD", new DocumentTypeValues("Quyết định", "QĐ", true, true, 10, true));
        var outgoingOnly = new EOfficeDocumentType("TTR", new DocumentTypeValues("Tờ trình", "TTr", false, true, 20, true));
        c.AddRange(book, second, other, type, outgoingOnly);
        c.SaveChanges();
        (_book, _secondBook, _otherLeBook, _type, _outgoingOnlyType) = (book.Id, second.Id, other.Id, type.Id, outgoingOnly.Id);
        return c;
    }

    private IncomingDocumentService Service(ShdOneErpDbContext c)
        => new(c, _user.Object, _permissions.Object, Mock.Of<IIncomingDocumentReader>(), _linker.Object, Mock.Of<IEOfficeFileReader>());

    private SaveIncomingDocumentRequest Request(Guid? book = null, string symbol = "12/QĐ-UBND", string authority = "UBND TP Hà Nội",
        DateOnly? received = null, bool confirm = false)
        => new()
        {
            BookId = book ?? _book,
            ReceivedDate = received ?? new DateOnly(2026, 12, 13),
            DocumentTypeId = _type,
            Symbol = symbol,
            Summary = "V/v triển khai kế hoạch năm 2027",
            IssuingAuthority = authority,
            SignedDate = new DateOnly(2026, 12, 10),
            Urgency = DocumentUrgencies.Normal,
            Confidentiality = DocumentConfidentialities.Normal,
            AttachmentIds = new List<Guid> { Guid.NewGuid() },
            ConfirmDuplicate = confirm,
        };

    [Fact]
    public async Task Incoming_numbers_run_per_book_and_restart_each_year()
    {
        await using var c = Context();
        var s = Service(c);
        (await s.RegisterAsync(Request(symbol: "1/TB"))).Data!.IncomingNumber.Should().Be(1);
        (await s.RegisterAsync(Request(symbol: "2/TB"))).Data!.IncomingNumber.Should().Be(2);
        (await s.RegisterAsync(Request(book: _secondBook, symbol: "3/TB"))).Data!.IncomingNumber.Should().Be(1, "sổ khác có dãy số riêng");
        var nextYear = await s.RegisterAsync(Request(symbol: "4/TB", received: new DateOnly(2027, 1, 2)));
        nextYear.Data!.IncomingNumber.Should().Be(1, "sang năm mới đánh lại từ 1");
        nextYear.Data.Year.Should().Be(2027);
        (await s.RegisterAsync(Request(symbol: "5/TB"))).Data!.IncomingNumber.Should().Be(3);

        var doc = await c.EOfficeIncomingDocuments.SingleAsync(d => d.Symbol == "1/TB");
        doc.Status.Should().Be(IncomingDocumentStatuses.AwaitingAssignment);
        (await c.EOfficeIncomingDocumentLogs.CountAsync(l => l.DocumentId == doc.Id && l.Action == IncomingDocumentLogActions.Registered)).Should().Be(1);
    }

    [Fact]
    public async Task Registering_needs_the_create_code_at_the_legal_entity_of_the_book()
    {
        await using var c = Context();
        var result = await Service(c).RegisterAsync(Request(book: _otherLeBook));
        result.ErrorCode.Should().Be("FORBIDDEN");
        (await c.EOfficeIncomingDocuments.AnyAsync()).Should().BeFalse();
    }

    [Fact]
    public async Task Required_file_incoming_type_and_dates_are_checked()
    {
        await using var c = Context();
        var s = Service(c);
        var noFile = Request();
        noFile.AttachmentIds.Clear();
        (await s.RegisterAsync(noFile)).ErrorCode.Should().Be("DOCUMENT_FILE_REQUIRED");

        var wrongType = Request();
        wrongType.DocumentTypeId = _outgoingOnlyType;
        (await s.RegisterAsync(wrongType)).ErrorCode.Should().Be("DOCUMENT_TYPE_REQUIRED");

        var signedLater = Request();
        signedLater.SignedDate = signedLater.ReceivedDate.AddDays(1);
        (await s.RegisterAsync(signedLater)).ErrorCode.Should().Be("DOCUMENT_SIGNED_AFTER_RECEIVED");
        (await c.EOfficeDocumentBookCounters.AnyAsync(x => x.LastNumber > 0)).Should().BeFalse("lỗi kiểm tra không được tiêu số đến");
    }

    [Fact]
    public async Task Same_symbol_and_authority_in_the_year_warns_until_confirmed()
    {
        await using var c = Context();
        var s = Service(c);
        (await s.RegisterAsync(Request())).Success.Should().BeTrue();

        // Khác hoa thường và khoảng trắng vẫn là trùng; sổ khác cùng pháp nhân cũng trùng.
        var again = await s.RegisterAsync(Request(book: _secondBook, symbol: "12 / qđ-ubnd", authority: "ubnd  tp hà nội"));
        again.ErrorCode.Should().Be(IncomingDocumentService.DuplicateCode);
        again.Message.Should().Contain("số đến 1");

        (await s.RegisterAsync(Request(received: new DateOnly(2027, 1, 5)))).Success.Should().BeTrue("năm khác không trùng");
        var confirmed = await s.RegisterAsync(Request(book: _secondBook, symbol: "12 / qđ-ubnd", authority: "ubnd  tp hà nội", confirm: true));
        confirmed.Success.Should().BeTrue(confirmed.Message);
    }

    [Fact]
    public async Task Editing_keeps_the_number_logs_before_and_after_and_locks_book_and_year()
    {
        await using var c = Context();
        var s = Service(c);
        var saved = (await s.RegisterAsync(Request())).Data!;
        var doc = await c.EOfficeIncomingDocuments.SingleAsync();

        var edit = Request();
        edit.Summary = "V/v điều chỉnh kế hoạch";
        edit.DueDate = new DateOnly(2026, 12, 20);
        edit.RowVersionBase64 = Convert.ToBase64String(doc.RowVersion);
        var updated = await s.UpdateAsync(saved.Id, edit);
        updated.Success.Should().BeTrue(updated.Message);
        updated.Data!.IncomingNumber.Should().Be(1);

        var log = await c.EOfficeIncomingDocumentLogs.SingleAsync(l => l.Action == IncomingDocumentLogActions.Updated);
        log.ChangesJson.Should().Contain("\"field\":\"Trích yếu\"").And.Contain("V/v điều chỉnh kế hoạch").And.Contain("Hạn xử lý");
        log.ChangesJson.Should().NotContain("Số ký hiệu", "chỉ ghi trường đã đổi");

        var otherBook = Request(book: _secondBook);
        otherBook.RowVersionBase64 = edit.RowVersionBase64;
        (await s.UpdateAsync(saved.Id, otherBook)).ErrorCode.Should().Be("DOCUMENT_BOOK_LOCKED");

        var otherYear = Request(received: new DateOnly(2027, 1, 3));
        otherYear.RowVersionBase64 = edit.RowVersionBase64;
        (await s.UpdateAsync(saved.Id, otherYear)).ErrorCode.Should().Be("DOCUMENT_RECEIVED_YEAR_LOCKED");
    }

    [Fact]
    public async Task Editing_needs_the_edit_code()
    {
        await using var c = Context();
        var saved = (await Service(c).RegisterAsync(Request())).Data!;
        _permissions.Reset();
        Grant(EOfficePermissions.IncomingDocCreate, _le);
        (await Service(c).UpdateAsync(saved.Id, Request())).ErrorCode.Should().Be("FORBIDDEN");
    }

    [Theory]
    [InlineData("12/QĐ-UBND", "12 / qđ-ubnd")]
    [InlineData("Bộ Tài chính", "bộ  tài   CHÍNH")]
    public void Match_key_ignores_case_and_spaces(string a, string b)
        => EOfficeIncomingDocument.MatchKey(a).Should().Be(EOfficeIncomingDocument.MatchKey(b));

    [Fact]
    public void Match_key_keeps_vietnamese_marks()
        => EOfficeIncomingDocument.MatchKey("Bộ Tài chính").Should().NotBe(EOfficeIncomingDocument.MatchKey("Bo Tai chinh"));
}
