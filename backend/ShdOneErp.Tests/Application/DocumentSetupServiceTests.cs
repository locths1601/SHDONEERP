using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.EOffice.Documents;
using ShdOneErp.Application.Modules.EOffice.Shared;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.EOffice;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Enums;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>Thiết lập Văn thư (EO-02): loại văn bản dùng chung toàn hệ thống, sổ văn bản theo pháp nhân, một sổ mặc định mỗi nhóm.</summary>
public sealed class DocumentSetupServiceTests
{
    private readonly Guid _me = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _otherLe = Guid.NewGuid();
    private readonly Mock<ICurrentUser> _user = new();
    private readonly Mock<IPermissionResolver> _permissions = new();

    public DocumentSetupServiceTests()
    {
        _user.Setup(u => u.UserId).Returns(_me);
        _permissions.Setup(p => p.HasPermissionAsync(_me, EOfficePermissions.SettingManage, _le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
    }

    private ShdOneErpDbContext Context()
    {
        var c = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        foreach (var id in new[] { _le, _otherLe })
        {
            var le = new LegalEntity("LE" + id.ToString("N")[..4], "Pháp nhân", status: EntityStatus.Active);
            typeof(LegalEntity).GetProperty("Id")!.SetValue(le, id);
            c.LegalEntities.Add(le);
        }
        c.SaveChanges();
        return c;
    }

    private DocumentSetupService Service(ShdOneErpDbContext c) => new(c, _user.Object, _permissions.Object, Mock.Of<IDocumentSetupReader>());

    private static SaveDocumentBookRequest Book(Guid le, string code, string kind = DocumentBookKinds.Incoming, bool isDefault = false, bool active = true)
        => new() { LegalEntityId = le, Kind = kind, Code = code, Name = "Sổ " + code, IsDefault = isDefault, SortOrder = 10, IsActive = active };

    [Fact]
    public async Task Types_need_the_setting_code_at_global_scope()
    {
        await using var c = Context();
        var request = new SaveDocumentTypeRequest { Code = "qd", Name = "Quyết định", Abbreviation = "QĐ" };
        (await Service(c).CreateTypeAsync(request)).ErrorCode.Should().Be("FORBIDDEN");

        _permissions.Setup(p => p.HasGlobalPermissionAsync(_me, EOfficePermissions.SettingManage, It.IsAny<CancellationToken>())).ReturnsAsync(true);
        var created = await Service(c).CreateTypeAsync(request);
        created.Success.Should().BeTrue(created.Message);
        (await c.EOfficeDocumentTypes.SingleAsync()).Code.Should().Be("QD");
        (await Service(c).CreateTypeAsync(request)).ErrorCode.Should().Be("DUPLICATE_CODE");
    }

    [Theory]
    [InlineData("Q/Đ", true, true, "DOCUMENT_INVALID_TYPE_ABBREVIATION")]
    [InlineData("QĐ", false, false, "DOCUMENT_INVALID_TYPE_USAGE")]
    public void Type_rules(string abbreviation, bool incoming, bool outgoing, string error)
    {
        var act = () => new EOfficeDocumentType("QD", new DocumentTypeValues("Quyết định", abbreviation, incoming, outgoing, 0, true));
        act.Should().Throw<BusinessRuleViolationException>().Which.Code.Should().Be(error);
    }

    [Fact]
    public async Task First_book_of_a_kind_becomes_default_and_a_new_default_replaces_the_old_one()
    {
        await using var c = Context();
        var first = await Service(c).CreateBookAsync(Book(_le, "VBDEN"));
        first.Success.Should().BeTrue(first.Message);
        var second = await Service(c).CreateBookAsync(Book(_le, "VBDEN-MAT", isDefault: true));
        second.Success.Should().BeTrue(second.Message);

        var books = await c.EOfficeDocumentBooks.ToListAsync();
        books.Single(b => b.Id == first.Data).IsDefault.Should().BeFalse();
        books.Single(b => b.Id == second.Data).IsDefault.Should().BeTrue();
        (await Service(c).CreateBookAsync(Book(_le, "vbden"))).ErrorCode.Should().Be("DUPLICATE_CODE");
    }

    [Fact]
    public async Task Default_book_cannot_be_unset_or_deactivated_and_kind_is_locked()
    {
        await using var c = Context();
        var id = (await Service(c).CreateBookAsync(Book(_le, "VBDEN"))).Data;
        var book = await c.EOfficeDocumentBooks.SingleAsync();

        (await Service(c).UpdateBookAsync(id, Book(_le, "VBDEN", isDefault: false))).ErrorCode.Should().Be("DOCUMENT_DEFAULT_BOOK_REQUIRED");
        (await Service(c).UpdateBookAsync(id, Book(_le, "VBDEN", isDefault: true, active: false))).ErrorCode.Should().Be("DOCUMENT_DEFAULT_BOOK_INACTIVE");
        (await Service(c).UpdateBookAsync(id, Book(_le, "VBDEN", DocumentBookKinds.Outgoing, isDefault: true))).ErrorCode.Should().Be("DOCUMENT_BOOK_LOCKED");
        book.IsDefault.Should().BeTrue();
        book.IsActive.Should().BeTrue();
    }

    [Fact]
    public async Task Books_need_the_setting_code_at_that_legal_entity()
    {
        await using var c = Context();
        (await Service(c).CreateBookAsync(Book(_otherLe, "VBDEN"))).ErrorCode.Should().Be("FORBIDDEN");
        (await Service(c).CreateDefaultBooksAsync(_otherLe)).ErrorCode.Should().Be("FORBIDDEN");
        (await c.EOfficeDocumentBooks.CountAsync()).Should().Be(0);
    }

    [Fact]
    public async Task Default_books_fill_only_kinds_without_a_default()
    {
        await using var c = Context();
        await Service(c).CreateBookAsync(Book(_le, "DEN-RIENG"));

        var result = await Service(c).CreateDefaultBooksAsync(_le);

        result.Data.Should().Be(2);
        var books = await c.EOfficeDocumentBooks.Where(b => b.LegalEntityId == _le).ToListAsync();
        books.Select(b => b.Code).Should().BeEquivalentTo("DEN-RIENG", "VBDI", "VBNB");
        books.Where(b => b.IsDefault).Select(b => b.Kind).Should().BeEquivalentTo(DocumentBookKinds.All);
        (await Service(c).CreateDefaultBooksAsync(_le)).Data.Should().Be(0);
    }
}
