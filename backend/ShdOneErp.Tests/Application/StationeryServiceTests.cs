using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.EOffice.Shared;
using ShdOneErp.Application.Modules.EOffice.Stationery;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.EOffice;
using ShdOneErp.Domain.Entities.Identity;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Enums;
using ShdOneErp.Domain.Events;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// Văn phòng phẩm (EO-13, EO-14; SPEC – Hành chính §3 v0.2) — domain và tầng service: danh mục, nhập kho, kiểm kê,
/// đề nghị (chỉ mặt hàng trong danh mục, vượt tồn chỉ cảnh báo), cấp phát (không quá tồn, không quá số xin), hủy, từ chối, quyền theo pháp nhân.
/// Lọc quyền của SP và chặn hai người cấp cùng lúc (rowversion) là SQL: có test riêng ở StationerySqlIntegrationTests.
/// </summary>
public sealed class StationeryServiceTests
{
    private static readonly DateTime NowUtc = new(2027, 3, 10, 3, 0, 0, DateTimeKind.Utc); // 10/03/2027 10:00 giờ Việt Nam

    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Mock<IStationeryReader> _reader = new();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _otherLe = Guid.NewGuid();
    private readonly Guid _staff = Guid.NewGuid();
    private readonly Guid _admin = Guid.NewGuid();
    private readonly Guid _outsider = Guid.NewGuid();
    private readonly Guid _pen = Guid.NewGuid();
    private readonly Guid _paper = Guid.NewGuid();
    private readonly Guid _retired = Guid.NewGuid();
    private readonly Guid _foreign = Guid.NewGuid();
    private Guid _acting;

    public StationeryServiceTests()
    {
        _acting = _admin;
        _currentUser.Setup(u => u.UserId).Returns(() => _acting);
        Grant(_staff, EOfficePermissions.StationeryRequestView, EOfficePermissions.StationeryRequestCreate);
        Grant(_admin, EOfficePermissions.StationeryRequestView, EOfficePermissions.StationeryRequestCreate,
            EOfficePermissions.StationeryRequestApprove, EOfficePermissions.StationeryManage);
    }

    private void Grant(Guid user, params string[] codes)
    {
        foreach (var code in codes)
            _permissions.Setup(p => p.HasPermissionAsync(user, code, _le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(true);
    }

    private static T WithId<T>(T entity, Guid id) where T : BaseEntity
    {
        typeof(BaseEntity).GetProperty("Id")!.SetValue(entity, id);
        return entity;
    }

    private static StationeryItemValues Values(string name, string unit = "cái", bool active = true, int minStock = 0)
        => new(name, "Bút viết", unit, 5000, minStock, active);

    private ShdOneErpDbContext CreateContext()
    {
        var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        foreach (var (id, code) in new[] { (_le, "SHD"), (_otherLe, "SHD2") })
        {
            var le = new LegalEntity(code, "Pháp nhân " + code, status: EntityStatus.Active);
            typeof(LegalEntity).GetProperty("Id")!.SetValue(le, id);
            context.LegalEntities.Add(le);
        }
        foreach (var (id, name) in new[] { (_staff, "Nhân viên"), (_admin, "Hành chính"), (_outsider, "Người ngoài") })
            context.Users.Add(WithId(new User(name + id.ToString("N")[..4], id.ToString("N")[..8] + "@vpp.test", "x", name), id));

        var pen = WithId(new EOfficeStationeryItem(_le, "BUT-BI", Values("Bút bi xanh", "cây"), null), _pen);
        pen.Receive(20, 4000, new DateOnly(2027, 3, 1), null, null);
        var paper = WithId(new EOfficeStationeryItem(_le, "GIAY-A4", Values("Giấy A4", "ram"), null), _paper);
        paper.Receive(5, 70000, new DateOnly(2027, 3, 1), null, null);
        context.EOfficeStationeryItems.AddRange(pen, paper,
            WithId(new EOfficeStationeryItem(_le, "CU", Values("Mặt hàng cũ", active: false), null), _retired),
            WithId(new EOfficeStationeryItem(_otherLe, "BUT-BI", Values("Bút bi pháp nhân khác"), null), _foreign));
        context.SaveChanges();
        context.ChangeTracker.Clear();
        return context;
    }

    private StationeryService Service(ShdOneErpDbContext c) => new(c, _currentUser.Object, _permissions.Object, _reader.Object) { UtcNow = () => NowUtc };

    private async Task<Guid> SubmitAsync(ShdOneErpDbContext c, int pens = 3, int papers = 2)
    {
        _acting = _staff;
        var result = await Service(c).CreateRequestAsync(new CreateStationeryRequestRequest
        {
            LegalEntityId = _le,
            Note = "Cho phòng kế toán",
            Lines = new() { new() { ItemId = _pen, Quantity = pens }, new() { ItemId = _paper, Quantity = papers } },
        });
        result.Success.Should().BeTrue(result.Message);
        c.ChangeTracker.Clear();
        _acting = _admin;
        return result.Data!.Id;
    }

    private static IssueStationeryRequestRequest Issue(EOfficeStationeryRequest request, int pens, int papers) => new()
    {
        RowVersionBase64 = "",
        Lines = request.Lines.Select(l => new StationeryIssueLineDto { LineId = l.Id, IssuedQuantity = l.SortOrder == 0 ? pens : papers }).ToList(),
    };

    // ---------------------------------------------------------------- EO-13 danh mục và kho

    [Fact]
    public async Task Item_code_is_upper_cased_and_unique_within_the_legal_entity()
    {
        await using var c = CreateContext();
        var created = await Service(c).CreateItemAsync(new SaveStationeryItemRequest
        {
            LegalEntityId = _le, Code = " kep-giay ", Name = "Kẹp giấy", Unit = "hộp", UnitPrice = 12000, MinStock = 5,
        });
        created.Success.Should().BeTrue(created.Message);
        (await c.EOfficeStationeryItems.SingleAsync(i => i.Id == created.Data)).Code.Should().Be("KEP-GIAY");

        var duplicate = await Service(c).CreateItemAsync(new SaveStationeryItemRequest { LegalEntityId = _le, Code = "but-bi", Name = "Bút", Unit = "cây" });
        duplicate.ErrorCode.Should().Be("DUPLICATE_CODE");

        var badCode = await Service(c).CreateItemAsync(new SaveStationeryItemRequest { LegalEntityId = _le, Code = "Bút bi", Name = "Bút", Unit = "cây" });
        badCode.ErrorCode.Should().Be("STATIONERY_INVALID_CODE");
    }

    [Fact]
    public async Task Only_the_stock_keeper_of_that_legal_entity_can_change_the_catalog()
    {
        await using var c = CreateContext();
        _acting = _staff;
        (await Service(c).CreateItemAsync(new SaveStationeryItemRequest { LegalEntityId = _le, Code = "X", Name = "X", Unit = "cái" }))
            .ErrorCode.Should().Be("FORBIDDEN");
        _acting = _admin;
        (await Service(c).CreateItemAsync(new SaveStationeryItemRequest { LegalEntityId = _otherLe, Code = "X", Name = "X", Unit = "cái" }))
            .ErrorCode.Should().Be("FORBIDDEN");
        (await Service(c).ReceiveAsync(_foreign, new StationeryReceiptRequest { Quantity = 1, RowVersionBase64 = "" }))
            .ErrorCode.Should().Be("NOT_FOUND");
    }

    [Fact]
    public async Task Editing_an_item_keeps_its_code_and_never_touches_the_stock()
    {
        await using var c = CreateContext();
        var renamed = await Service(c).UpdateItemAsync(_pen, new SaveStationeryItemRequest
        {
            LegalEntityId = _le, Name = "Bút bi Thiên Long", Unit = "cây", UnitPrice = 4500, MinStock = 10, RowVersionBase64 = "",
        });
        renamed.Success.Should().BeTrue(renamed.Message);
        var pen = await c.EOfficeStationeryItems.SingleAsync(i => i.Id == _pen);
        pen.Name.Should().Be("Bút bi Thiên Long");
        pen.OnHand.Should().Be(20);

        (await Service(c).UpdateItemAsync(_pen, new SaveStationeryItemRequest { Code = "KHAC", Name = "Bút", Unit = "cây", RowVersionBase64 = "" }))
            .ErrorCode.Should().Be("STATIONERY_CODE_LOCKED");
    }

    [Fact]
    public async Task Receiving_stock_adds_to_on_hand_and_writes_a_movement_with_the_balance()
    {
        await using var c = CreateContext();
        var result = await Service(c).ReceiveAsync(_pen, new StationeryReceiptRequest { Quantity = 30, UnitPrice = 3800, Note = "Nhập tháng 3", RowVersionBase64 = "" });

        result.Success.Should().BeTrue(result.Message);
        result.Data!.OnHand.Should().Be(50);
        var movement = await c.EOfficeStationeryMovements.SingleAsync(m => m.ItemId == _pen && m.Kind == StationeryMovementKinds.Receipt);
        movement.Quantity.Should().Be(30);
        movement.BalanceAfter.Should().Be(50);
        movement.UnitPrice.Should().Be(3800);
        movement.OccurredOn.Should().Be(new DateOnly(2027, 3, 10));
    }

    [Fact]
    public async Task Receipt_date_cannot_be_in_the_future()
    {
        await using var c = CreateContext();
        var result = await Service(c).ReceiveAsync(_pen, new StationeryReceiptRequest
        {
            Quantity = 1, OccurredOn = new DateOnly(2027, 3, 11), RowVersionBase64 = "",
        });
        result.ErrorCode.Should().Be("STATIONERY_FUTURE_DATE");
    }

    [Fact]
    public async Task Stock_count_sets_on_hand_to_the_counted_number_and_needs_a_reason()
    {
        await using var c = CreateContext();
        (await Service(c).AdjustAsync(_pen, new StationeryAdjustmentRequest { CountedQuantity = 18, RowVersionBase64 = "" }))
            .ErrorCode.Should().Be("STATIONERY_REASON_REQUIRED");
        (await Service(c).AdjustAsync(_pen, new StationeryAdjustmentRequest { CountedQuantity = 20, Reason = "Đếm lại", RowVersionBase64 = "" }))
            .ErrorCode.Should().Be("STATIONERY_NO_DIFFERENCE");

        var result = await Service(c).AdjustAsync(_pen, new StationeryAdjustmentRequest { CountedQuantity = 18, Reason = "Hỏng 2 cây", RowVersionBase64 = "" });
        result.Success.Should().BeTrue(result.Message);
        result.Data!.Delta.Should().Be(-2);
        result.Data.OnHand.Should().Be(18);
        (await c.EOfficeStationeryMovements.SingleAsync(m => m.Kind == StationeryMovementKinds.Adjustment)).Note.Should().Be("Hỏng 2 cây");
    }

    [Fact]
    public async Task Stale_row_version_on_a_stock_count_is_a_conflict()
    {
        await using var c = CreateContext();
        var result = await Service(c).AdjustAsync(_pen, new StationeryAdjustmentRequest
        {
            CountedQuantity = 10, Reason = "x", RowVersionBase64 = Convert.ToBase64String(new byte[] { 1, 2, 3, 4, 5, 6, 7, 8 }),
        });
        result.ErrorCode.Should().Be(EOfficeConcurrency.ConflictCode);
    }

    // ---------------------------------------------------------------- EO-14 đề nghị và cấp phát

    [Fact]
    public async Task A_request_can_exceed_stock_with_a_warning_and_raises_a_submitted_event()
    {
        await using var c = CreateContext();
        _acting = _staff;
        var service = Service(c);
        var result = await service.CreateRequestAsync(new CreateStationeryRequestRequest
        {
            LegalEntityId = _le,
            Lines = new() { new() { ItemId = _pen, Quantity = 2 }, new() { ItemId = _paper, Quantity = 8, Note = "In hồ sơ" } },
        });

        result.Success.Should().BeTrue(result.Message);
        result.Data!.ShortageWarnings.Should().ContainSingle().Which.Should().Contain("Giấy A4");
        var request = await c.EOfficeStationeryRequests.Include(r => r.Lines).SingleAsync(r => r.Id == result.Data.Id);
        request.Status.Should().Be(StationeryRequestStatuses.Submitted);
        request.RequesterUserId.Should().Be(_staff);
        request.Lines.Should().HaveCount(2);
        request.DomainEvents.OfType<StationeryRequestSubmittedEvent>().Should().ContainSingle();
    }

    [Fact]
    public async Task A_request_only_takes_active_items_of_its_own_legal_entity()
    {
        await using var c = CreateContext();
        _acting = _staff;
        foreach (var item in new[] { _retired, _foreign, Guid.NewGuid() })
        {
            var result = await Service(c).CreateRequestAsync(new CreateStationeryRequestRequest
            {
                LegalEntityId = _le, Lines = new() { new() { ItemId = item, Quantity = 1 } },
            });
            result.ErrorCode.Should().Be("STATIONERY_ITEM_NOT_FOUND");
        }

        (await Service(c).CreateRequestAsync(new CreateStationeryRequestRequest
        {
            LegalEntityId = _le, Lines = new() { new() { ItemId = _pen, Quantity = 1 }, new() { ItemId = _pen, Quantity = 2 } },
        })).ErrorCode.Should().Be("STATIONERY_DUPLICATE_ITEM");

        (await Service(c).CreateRequestAsync(new CreateStationeryRequestRequest { LegalEntityId = _le }))
            .ErrorCode.Should().Be("STATIONERY_EMPTY_REQUEST");

        (await Service(c).CreateRequestAsync(new CreateStationeryRequestRequest
        {
            LegalEntityId = _otherLe, Lines = new() { new() { ItemId = _foreign, Quantity = 1 } },
        })).ErrorCode.Should().Be("FORBIDDEN");
    }

    [Fact]
    public async Task Issuing_deducts_the_issued_quantities_and_writes_one_movement_per_issued_line()
    {
        await using var c = CreateContext();
        var id = await SubmitAsync(c, pens: 3, papers: 2);
        var request = await c.EOfficeStationeryRequests.Include(r => r.Lines).AsNoTracking().SingleAsync(r => r.Id == id);

        var result = await Service(c).IssueRequestAsync(id, Issue(request, pens: 3, papers: 0));

        result.Success.Should().BeTrue(result.Message);
        c.ChangeTracker.Clear();
        (await c.EOfficeStationeryItems.SingleAsync(i => i.Id == _pen)).OnHand.Should().Be(17);
        (await c.EOfficeStationeryItems.SingleAsync(i => i.Id == _paper)).OnHand.Should().Be(5);
        var movement = await c.EOfficeStationeryMovements.SingleAsync(m => m.Kind == StationeryMovementKinds.Issue);
        movement.ItemId.Should().Be(_pen);
        movement.Quantity.Should().Be(-3);
        movement.BalanceAfter.Should().Be(17);
        movement.RequestId.Should().Be(id);
        movement.UnitPrice.Should().Be((await c.EOfficeStationeryItems.SingleAsync(i => i.Id == _pen)).UnitPrice, "phiếu cấp giữ đơn giá lúc cấp");
        var saved = await c.EOfficeStationeryRequests.Include(r => r.Lines).SingleAsync(r => r.Id == id);
        saved.Status.Should().Be(StationeryRequestStatuses.Issued);
        saved.DecidedByUserId.Should().Be(_admin);
        saved.Lines.Single(l => l.ItemId == _paper).IssuedQuantity.Should().Be(0);
    }

    [Fact]
    public async Task Cannot_issue_more_than_on_hand_or_more_than_requested_and_nothing_changes()
    {
        await using var c = CreateContext();
        var id = await SubmitAsync(c, pens: 3, papers: 8);
        var request = await c.EOfficeStationeryRequests.Include(r => r.Lines).AsNoTracking().SingleAsync(r => r.Id == id);

        (await Service(c).IssueRequestAsync(id, Issue(request, pens: 3, papers: 8))).ErrorCode.Should().Be("STATIONERY_INSUFFICIENT_STOCK");
        c.ChangeTracker.Clear();
        (await Service(c).IssueRequestAsync(id, Issue(request, pens: 4, papers: 1))).ErrorCode.Should().Be("STATIONERY_INVALID_QUANTITY");
        c.ChangeTracker.Clear();
        (await Service(c).IssueRequestAsync(id, Issue(request, pens: 0, papers: 0))).ErrorCode.Should().Be("STATIONERY_NOTHING_ISSUED");
        c.ChangeTracker.Clear();

        (await c.EOfficeStationeryItems.SingleAsync(i => i.Id == _pen)).OnHand.Should().Be(20);
        (await c.EOfficeStationeryItems.SingleAsync(i => i.Id == _paper)).OnHand.Should().Be(5);
        (await c.EOfficeStationeryMovements.CountAsync(m => m.Kind == StationeryMovementKinds.Issue)).Should().Be(0);
        (await c.EOfficeStationeryRequests.SingleAsync(r => r.Id == id)).Status.Should().Be(StationeryRequestStatuses.Submitted);
    }

    [Fact]
    public async Task Only_an_approver_of_that_legal_entity_can_issue_or_reject()
    {
        await using var c = CreateContext();
        var id = await SubmitAsync(c);
        var request = await c.EOfficeStationeryRequests.Include(r => r.Lines).AsNoTracking().SingleAsync(r => r.Id == id);

        _acting = _staff;
        (await Service(c).IssueRequestAsync(id, Issue(request, 1, 1))).ErrorCode.Should().Be("NOT_FOUND");
        (await Service(c).RejectRequestAsync(id, new DecideStationeryRequestRequest { Reason = "x", RowVersionBase64 = "" })).ErrorCode.Should().Be("NOT_FOUND");
    }

    [Fact]
    public async Task Rejecting_needs_a_reason_and_closes_the_request()
    {
        await using var c = CreateContext();
        var id = await SubmitAsync(c);
        (await Service(c).RejectRequestAsync(id, new DecideStationeryRequestRequest { RowVersionBase64 = "" }))
            .ErrorCode.Should().Be("STATIONERY_REASON_REQUIRED");
        c.ChangeTracker.Clear();

        var rejected = await Service(c).RejectRequestAsync(id, new DecideStationeryRequestRequest { Reason = "Đã cấp đủ trong tháng", RowVersionBase64 = "" });
        rejected.Success.Should().BeTrue(rejected.Message);
        var saved = await c.EOfficeStationeryRequests.SingleAsync(r => r.Id == id);
        saved.Status.Should().Be(StationeryRequestStatuses.Rejected);
        saved.DecisionNote.Should().Be("Đã cấp đủ trong tháng");
        saved.DomainEvents.OfType<StationeryRequestDecidedEvent>().Should().ContainSingle(e => e.RequesterUserId == _staff);
    }

    [Fact]
    public async Task Only_the_requester_can_cancel_and_only_while_waiting()
    {
        await using var c = CreateContext();
        var id = await SubmitAsync(c);

        _acting = _outsider;
        (await Service(c).CancelRequestAsync(id, new DecideStationeryRequestRequest { RowVersionBase64 = "" })).ErrorCode.Should().Be("NOT_FOUND");

        _acting = _staff;
        (await Service(c).CancelRequestAsync(id, new DecideStationeryRequestRequest { RowVersionBase64 = "" })).Success.Should().BeTrue();
        c.ChangeTracker.Clear();
        (await c.EOfficeStationeryRequests.SingleAsync(r => r.Id == id)).Status.Should().Be(StationeryRequestStatuses.Cancelled);

        (await Service(c).CancelRequestAsync(id, new DecideStationeryRequestRequest { RowVersionBase64 = "" }))
            .ErrorCode.Should().Be("STATIONERY_REQUEST_CLOSED");
        _acting = _admin;
        c.ChangeTracker.Clear();
        var request = await c.EOfficeStationeryRequests.Include(r => r.Lines).AsNoTracking().SingleAsync(r => r.Id == id);
        (await Service(c).IssueRequestAsync(id, Issue(request, 1, 1))).ErrorCode.Should().Be("STATIONERY_REQUEST_CLOSED");
    }

    [Fact]
    public async Task Request_detail_tells_the_requester_whether_they_can_still_cancel()
    {
        await using var c = CreateContext();
        var id = Guid.NewGuid();
        _reader.Setup(r => r.GetRequestAsync(_staff, id, It.IsAny<CancellationToken>()))
            .ReturnsAsync(new StationeryRequestDto { Id = id, RequesterUserId = _staff, Status = StationeryRequestStatuses.Submitted });
        _reader.Setup(r => r.GetRequestAsync(_outsider, id, It.IsAny<CancellationToken>())).ReturnsAsync((StationeryRequestDto?)null);

        _acting = _staff;
        (await Service(c).GetRequestAsync(id)).Data!.CanCancel.Should().BeTrue();
        _acting = _outsider;
        (await Service(c).GetRequestAsync(id)).ErrorCode.Should().Be("NOT_FOUND");
    }

    [Fact]
    public void Low_stock_flag_only_applies_when_a_minimum_is_set()
    {
        var item = new EOfficeStationeryItem(_le, "A", Values("A", minStock: 10), null);
        item.IsLowStock.Should().BeTrue();
        item.Receive(10, null, new DateOnly(2027, 1, 1), null, null);
        item.IsLowStock.Should().BeFalse();
        new EOfficeStationeryItem(_le, "B", Values("B"), null).IsLowStock.Should().BeFalse();
    }

    // ================================================================== HC-V01 nhập danh mục từ Excel

    private sealed class BytesFile : ShdOneErp.Application.Modules.Hrm.Legal.IUploadedFile
    {
        private readonly byte[] _bytes;
        public BytesFile(byte[] bytes) => _bytes = bytes;
        public string FileName => "vpp.xlsx";
        public string ContentType => "application/octet-stream";
        public long Length => _bytes.Length;
        public Stream OpenReadStream() => new MemoryStream(_bytes);
    }

    private static BytesFile Sheet(params string?[][] rows) => new(ShdOneErp.Application.Modules.StudentDirectory.Common.StudentExcelPackageHelper.BuildXlsx(
        new ShdOneErp.Application.Modules.StudentDirectory.Common.StudentExcelPackageHelper.ExcelSheetInput("Danh mục VPP",
            new[] { "Mã hàng *", "Tên hàng *", "Đơn vị tính *", "Nhóm hàng", "Đơn giá", "Tồn tối thiểu" },
            rows.Select(r => (IReadOnlyList<string?>)r).ToList())));

    private StationeryItemImportService Import(ShdOneErpDbContext c) => new(c, _currentUser.Object, _permissions.Object);

    [Fact]
    public async Task Import_creates_new_codes_and_updates_existing_without_touching_stock()
    {
        Grant(_admin, EOfficePermissions.StationeryImport);
        await using var c = CreateContext();
        var file = Sheet(
            new[] { "but-bi", "Bút bi xanh Thiên Long", "cây", "Bút viết", "", "15" },
            new[] { "KEP-GIAY", "Kẹp giấy", "hộp", null, "12.000", "5" });

        var preview = await Import(c).PreviewAsync(_le, file);
        preview.Success.Should().BeTrue(preview.Message);
        preview.Data!.CanCommit.Should().BeTrue();
        preview.Data.ToUpdate.Should().Be(1);
        preview.Data.ToCreate.Should().Be(1);

        var commit = await Import(c).CommitAsync(_le, file);
        commit.Success.Should().BeTrue(commit.Message);
        c.ChangeTracker.Clear();
        var pen = await c.EOfficeStationeryItems.SingleAsync(i => i.Id == _pen);
        pen.Name.Should().Be("Bút bi xanh Thiên Long");
        pen.MinStock.Should().Be(15);
        pen.UnitPrice.Should().Be(5000, "đơn giá để trống thì giữ nguyên");
        pen.OnHand.Should().Be(20, "nhập danh mục không đổi tồn");
        var clip = await c.EOfficeStationeryItems.SingleAsync(i => i.LegalEntityId == _le && i.Code == "KEP-GIAY");
        clip.UnitPrice.Should().Be(12000);
        clip.OnHand.Should().Be(0);
        clip.IsActive.Should().BeTrue();
        (await c.EOfficeStationeryItems.SingleAsync(i => i.Id == _foreign)).Name.Should().Be("Bút bi pháp nhân khác", "chỉ chạm danh mục của pháp nhân đã chọn");
    }

    [Fact]
    public async Task Import_with_any_bad_row_saves_nothing()
    {
        Grant(_admin, EOfficePermissions.StationeryImport);
        await using var c = CreateContext();
        var file = Sheet(
            new[] { "MOI-1", "Hàng mới", "cái", null, null, null },
            new[] { "MOI-1", "Trùng mã", "cái", null, null, null },
            new[] { "MÃ CÓ DẤU", "Sai mã", "cái", null, null, null },
            new[] { "MOI-2", "", "cái", null, "abc", "1,5" });

        var preview = await Import(c).PreviewAsync(_le, file);
        preview.Data!.CanCommit.Should().BeFalse();
        preview.Data.ErrorRows.Should().Be(3);
        preview.Data.Rows[1].Errors.Should().Contain(e => e.Contains("dòng 2"));
        preview.Data.Rows[3].Errors.Should().HaveCountGreaterThanOrEqualTo(2);

        var commit = await Import(c).CommitAsync(_le, file);
        commit.Success.Should().BeFalse();
        commit.ErrorCode.Should().Be("IMPORT_HAS_ERRORS");
        (await c.EOfficeStationeryItems.AnyAsync(i => i.Code == "MOI-1")).Should().BeFalse();
    }

    [Fact]
    public async Task Import_needs_the_import_code_at_that_legal_entity_manage_is_not_enough()
    {
        await using var c = CreateContext();
        var file = Sheet(new[] { "MOI", "Hàng mới", "cái", null, null, null });
        (await Import(c).PreviewAsync(_le, file)).ErrorCode.Should().Be("FORBIDDEN", "admin chỉ có .manage, chưa có .import");

        Grant(_admin, EOfficePermissions.StationeryImport);
        (await Import(c).CommitAsync(_otherLe, file)).ErrorCode.Should().Be("FORBIDDEN", "có .import ở pháp nhân khác không đủ");
    }
}
