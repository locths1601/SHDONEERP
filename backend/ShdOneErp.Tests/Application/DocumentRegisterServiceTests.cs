using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.EOffice.Documents;
using ShdOneErp.Application.Modules.EOffice.Shared;
using ShdOneErp.Domain.Entities.EOffice;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// Xuất sổ văn bản (EO-07, VT-L04): cần quyền .export riêng tại pháp nhân của sổ (rule 40), đúng loại sổ, khoảng ngày ≤ 366 ngày;
/// mặc định từ đầu năm tới hôm nay. Dữ liệu sổ do SP lọc theo người được thấy (kiểm ở test SQL).
/// </summary>
public sealed class DocumentRegisterServiceTests
{
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _me = Guid.NewGuid();
    private readonly Mock<ICurrentUser> _user = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Mock<IDocumentRegisterReader> _reader = new();
    private Guid _incomingBook, _outgoingBook;

    public DocumentRegisterServiceTests()
    {
        _user.Setup(u => u.UserId).Returns(_me);
        _reader.Setup(r => r.GetIncomingRegisterAsync(_me, It.IsAny<Guid>(), It.IsAny<DateOnly>(), It.IsAny<DateOnly>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new[]
            {
                new IncomingRegisterRowDto { Year = 2026, IncomingNumber = 1, ReceivedDate = new DateTime(2026, 3, 2), Symbol = "=HYPERLINK(\"x\")",
                    Summary = "V/v thử", Status = IncomingDocumentStatuses.InProgress, Urgency = DocumentUrgencies.Flash },
            });
        _reader.Setup(r => r.GetOutgoingRegisterAsync(_me, It.IsAny<Guid>(), It.IsAny<DateOnly>(), It.IsAny<DateOnly>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Array.Empty<OutgoingRegisterRowDto>());
    }

    private void Grant(string code)
        => _permissions.Setup(p => p.HasPermissionAsync(_me, code, _le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);

    private ShdOneErpDbContext Context()
    {
        var c = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var incoming = new EOfficeDocumentBook(_le, DocumentBookKinds.Incoming, "VBDEN", new DocumentBookValues("Sổ đến", 1, true), null);
        var outgoing = new EOfficeDocumentBook(_le, DocumentBookKinds.Outgoing, "VBDI", new DocumentBookValues("Sổ đi", 2, true), null);
        c.AddRange(incoming, outgoing);
        c.SaveChanges();
        (_incomingBook, _outgoingBook) = (incoming.Id, outgoing.Id);
        return c;
    }

    private DocumentRegisterService Service(ShdOneErpDbContext c) => new(c, _user.Object, _permissions.Object, _reader.Object);

    [Fact]
    public async Task Export_needs_the_export_permission_at_the_books_legal_entity()
    {
        await using var c = Context();
        // Có quyền quản lý văn thư nhưng không có .export: vẫn bị chặn (rule 40, .export độc lập).
        Grant(EOfficePermissions.IncomingDocCreate);
        (await Service(c).ExportIncomingAsync(new DocumentRegisterQuery { BookId = _incomingBook })).ErrorCode.Should().Be("FORBIDDEN");

        Grant(EOfficePermissions.IncomingDocExport);
        var r = await Service(c).ExportIncomingAsync(new DocumentRegisterQuery { BookId = _incomingBook });
        r.Success.Should().BeTrue(r.Message);
        r.Data!.FileName.Should().StartWith("So_van_ban_den_VBDEN_");
        r.Data.Content.Length.Should().BeGreaterThan(0);

        // Mặc định: từ 01/01 năm nay tới hôm nay.
        var today = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));
        _reader.Verify(x => x.GetIncomingRegisterAsync(_me, _incomingBook, new DateOnly(today.Year, 1, 1), today, It.IsAny<CancellationToken>()));
    }

    [Fact]
    public async Task Export_checks_book_kind_and_date_range()
    {
        await using var c = Context();
        Grant(EOfficePermissions.IncomingDocExport);
        Grant(EOfficePermissions.OutgoingDocExport);

        // Sổ đi không xuất được bằng đường văn bản đến, và ngược lại.
        (await Service(c).ExportIncomingAsync(new DocumentRegisterQuery { BookId = _outgoingBook })).ErrorCode.Should().Be("NOT_FOUND");
        (await Service(c).ExportOutgoingAsync(new DocumentRegisterQuery { BookId = _incomingBook })).ErrorCode.Should().Be("NOT_FOUND");
        (await Service(c).ExportOutgoingAsync(new DocumentRegisterQuery { BookId = Guid.Empty })).ErrorCode.Should().Be("VALIDATION_ERROR");

        var from = new DateOnly(2026, 1, 1);
        (await Service(c).ExportOutgoingAsync(new DocumentRegisterQuery { BookId = _outgoingBook, FromDate = from, ToDate = from.AddDays(-1) }))
            .ErrorCode.Should().Be("VALIDATION_ERROR");
        (await Service(c).ExportOutgoingAsync(new DocumentRegisterQuery { BookId = _outgoingBook, FromDate = from, ToDate = from.AddDays(366) }))
            .ErrorCode.Should().Be("VALIDATION_ERROR");
        var ok = await Service(c).ExportOutgoingAsync(new DocumentRegisterQuery { BookId = _outgoingBook, FromDate = from, ToDate = from.AddDays(365) });
        ok.Success.Should().BeTrue(ok.Message);
        ok.Data!.FileName.Should().Be("So_van_ban_di_VBDI_20260101_20270101.xlsx");
    }

    [Theory]
    [InlineData(DocumentUrgencies.Flash, "Hỏa tốc")]
    [InlineData(DocumentUrgencies.VeryUrgent, "Thượng khẩn")]
    [InlineData(DocumentUrgencies.Normal, "Thường")]
    public void Urgency_labels_follow_decree_30(string code, string label) => DocumentRegisterService.UrgencyLabel(code).Should().Be(label);
}
