using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Hrm.Legal;
using ShdOneErp.Application.Modules.StudentDirectory.Common;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using ShdOneErp.Domain.Entities.Hrm;
using ShdOneErp.Domain.Entities.Organization;
using ShdOneErp.Domain.Entities.Ta;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// T21 — nhập quỹ phép từ Excel ("nhân viên × loại nghỉ × năm × tháng → số ngày"): kiểm tra từng dòng, xem trước không ghi,
/// lưu tất cả hoặc không lưu gì, ghi đè dòng đã có, và quyền <c>ta.leave_balance.import</c> độc lập với <c>ta.leave_balance.edit</c>.
/// </summary>
public class TaBalanceEntitlementImportTests
{
    private const string ImportPermission = "ta.leave_balance.import";
    private const string EditPermission = "ta.leave_balance.edit";
    private static readonly string[] Headers = { "Mã NV *", "Mã loại nghỉ *", "Năm *", "Tháng", "Số ngày *", "Ghi chú" };

    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Mock<ITaLeaveBalanceReadService> _read = new();
    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _otherLe = Guid.NewGuid();

    public TaBalanceEntitlementImportTests()
    {
        _currentUser.Setup(u => u.UserId).Returns(_userId);
        // Mặc định: người dùng có mọi quyền ở mọi pháp nhân; từng test thu bớt bằng Grant / GrantAt.
        _permissions.Setup(p => p.HasAnyScopePermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        _permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
    }

    private void Grant(string permission, bool allowed)
    {
        _permissions.Setup(p => p.HasAnyScopePermissionAsync(It.IsAny<Guid>(), permission, It.IsAny<CancellationToken>())).ReturnsAsync(allowed);
        _permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), permission, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(allowed);
    }

    private void GrantAt(string permission, Guid legalEntityId, bool allowed)
        => _permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), permission, legalEntityId, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(allowed);

    private ShdOneErpDbContext CreateContext()
    {
        var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        foreach (var (id, code) in new[] { (_le, "SHD"), (_otherLe, "SHD2") })
        {
            var le = new LegalEntity(code, $"Pháp nhân {code}", status: ShdOneErp.Domain.Enums.EntityStatus.Active);
            typeof(LegalEntity).GetProperty("Id")!.SetValue(le, id);
            context.LegalEntities.Add(le);
        }
        context.SaveChanges();
        return context;
    }

    private TaLeaveEntitlementImportService Import(ShdOneErpDbContext c) => new(c, _currentUser.Object, _permissions.Object, _read.Object);

    private static Employee AddEmployee(ShdOneErpDbContext c, Guid legalEntityId, string code)
    {
        var e = new Employee(code, Guid.NewGuid(), null, legalEntityId, null, null, "Phòng thử", "Nhân viên", "Other", "FullTime", null,
            new DateTime(2024, 1, 1), "Active", false, 0, false, null);
        c.Employees.Add(e);
        return e;
    }

    private TaLeaveType AddType(ShdOneErpDbContext c, Guid? legalEntityId, string code, bool deduct = true, bool active = true)
    {
        var t = new TaLeaveType(legalEntityId, code, $"Loại {code}", new TaLeaveTypeValues(TaLeavePayTypes.Paid, deduct, true, true, false, false, null, 0), _userId);
        if (!active) t.Deactivate(_userId);
        c.TaLeaveTypes.Add(t);
        return t;
    }

    private sealed class Upload : IUploadedFile
    {
        private readonly byte[] _bytes;
        public Upload(string fileName, byte[] bytes) { FileName = fileName; _bytes = bytes; }
        public string FileName { get; }
        public string ContentType => "application/octet-stream";
        public long Length => _bytes.Length;
        public Stream OpenReadStream() => new MemoryStream(_bytes);
    }

    private static IUploadedFile Xlsx(params string?[][] rows) => XlsxWithHeaders(Headers, rows);

    private static IUploadedFile XlsxWithHeaders(string[] headers, params string?[][] rows)
        => new Upload("quy-phep.xlsx", StudentExcelPackageHelper.BuildXlsx(
            new StudentExcelPackageHelper.ExcelSheetInput("Quỹ phép", headers, rows.Select(r => (IReadOnlyList<string?>)r).ToList())));

    private static string?[] Row(string? code, string? type, string? year, string? month, string? days, string? note = null)
        => new[] { code, type, year, month, days, note };

    // ------------------------------------------------------------------ Xem trước

    [Fact]
    public async Task Preview_ValidRows_ShowWhatWillBeCreatedOrOverwritten_AndWritesNothing()
    {
        await using var c = CreateContext();
        var pn = AddType(c, null, "PN");
        var emp = AddEmployee(c, _le, "NV001");
        c.TaLeaveEntitlements.Add(new TaLeaveEntitlement(emp.Id, _le, pn.Id, 2099, null, 10m, null, _userId));
        await c.SaveChangesAsync();

        var result = await Import(c).PreviewAsync(Xlsx(
            Row("nv001", "pn", "2099", "", "12", "Phép năm 2099"),
            Row("NV001", "PN", "2099", "3", "1,5")));

        result.Success.Should().BeTrue(result.Message);
        var preview = result.Data!;
        preview.TotalRows.Should().Be(2);
        preview.ValidRows.Should().Be(2);
        preview.ToCreate.Should().Be(1);
        preview.ToUpdate.Should().Be(1);
        preview.EmployeeCount.Should().Be(1);
        preview.CanCommit.Should().BeTrue();

        var whole = preview.Rows[0];
        whole.RowNumber.Should().Be(2, "dòng 1 của tệp là tiêu đề");
        whole.EmployeeId.Should().Be(emp.Id);
        whole.EmployeeCode.Should().Be("NV001");
        whole.LeaveTypeId.Should().Be(pn.Id);
        whole.Year.Should().Be(2099);
        whole.Month.Should().BeNull("ô tháng trống = cả năm");
        whole.Days.Should().Be(12m);
        whole.Action.Should().Be(TaLeaveEntitlementImportActions.Update);
        whole.CurrentDays.Should().Be(10m);

        var monthly = preview.Rows[1];
        monthly.Month.Should().Be(3);
        monthly.Days.Should().Be(1.5m, "dấu phẩy thập phân kiểu Việt Nam được chấp nhận");
        monthly.Action.Should().Be(TaLeaveEntitlementImportActions.Create);

        (await c.TaLeaveEntitlements.SingleAsync()).Days.Should().Be(10m, "xem trước không ghi gì");
    }

    [Fact]
    public async Task Preview_ReportsEachBadCell_WithTheRowNumber()
    {
        await using var c = CreateContext();
        AddType(c, null, "PN");
        AddType(c, null, "KL", deduct: false);
        AddType(c, null, "CU", active: false);
        AddType(c, _otherLe, "RIENG");
        AddEmployee(c, _le, "NV001");
        await c.SaveChangesAsync();

        var result = await Import(c).PreviewAsync(Xlsx(
            Row("", "PN", "2099", "", "12"),            // 2: thiếu mã NV
            Row("KHONGCO", "PN", "2099", "", "12"),     // 3: không có nhân viên
            Row("NV001", "XX", "2099", "", "12"),       // 4: không có loại nghỉ
            Row("NV001", "KL", "2099", "", "12"),       // 5: loại nghỉ không trừ quỹ
            Row("NV001", "CU", "2099", "", "12"),       // 6: loại nghỉ ngừng dùng
            Row("NV001", "RIENG", "2099", "", "12"),    // 7: loại nghỉ của pháp nhân khác
            Row("NV001", "PN", "99", "", "12"),         // 8: năm sai
            Row("NV001", "PN", "2099", "13", "12"),     // 9: tháng sai
            Row("NV001", "PN", "2099", "1", "abc"),     // 10: số ngày không phải số
            Row("NV001", "PN", "2099", "2", "400"),     // 11: số ngày ngoài khoảng
            Row("NV001", "PN", "2099", "4", "1.234"),   // 12: quá 2 chữ số thập phân
            Row("NV001", "PN", "2099", "5", ""),        // 13: thiếu số ngày
            Row("NV001", "PN", "2099", "6", "1"),       // 14: hợp lệ
            Row("NV001", "PN", "2099", "6", "2")));     // 15: trùng khóa với dòng 14

        result.Success.Should().BeTrue(result.Message);
        var preview = result.Data!;
        preview.CanCommit.Should().BeFalse();
        preview.ValidRows.Should().Be(1);
        preview.ErrorRows.Should().Be(13);
        string Errors(int rowNumber) => string.Join(" | ", preview.Rows.Single(r => r.RowNumber == rowNumber).Errors);
        Errors(2).Should().Contain("Thiếu mã nhân viên");
        Errors(3).Should().Contain("Không tìm thấy nhân viên KHONGCO");
        Errors(4).Should().Contain("Không có loại nghỉ XX");
        Errors(5).Should().Contain("không trừ quỹ");
        Errors(6).Should().Contain("ngừng dùng");
        Errors(7).Should().Contain("pháp nhân khác");
        Errors(8).Should().Contain("Năm \"99\"");
        Errors(9).Should().Contain("Tháng \"13\"");
        Errors(10).Should().Contain("không phải là số");
        Errors(11).Should().Contain("từ 0 đến 366");
        Errors(12).Should().Contain("2 chữ số thập phân");
        Errors(13).Should().Contain("Thiếu số ngày");
        Errors(14).Should().BeEmpty();
        Errors(15).Should().Contain("dòng 14");
    }

    [Fact]
    public async Task Preview_RejectsAFileWithoutTheRequiredColumns()
    {
        await using var c = CreateContext();

        var result = await Import(c).PreviewAsync(XlsxWithHeaders(new[] { "Mã NV *", "Năm *" }, new[] { "NV001", "2099" }));

        result.ErrorCode.Should().Be("TEMPLATE_MISMATCH");
        result.Message.Should().Contain("Mã loại nghỉ").And.Contain("Số ngày");
    }

    // ------------------------------------------------------------------ Lưu

    [Fact]
    public async Task Commit_CreatesNewRows_AndOverwritesExistingOnes()
    {
        await using var c = CreateContext();
        var pn = AddType(c, null, "PN");
        var emp = AddEmployee(c, _le, "NV001");
        var other = AddEmployee(c, _le, "NV002");
        c.TaLeaveEntitlements.Add(new TaLeaveEntitlement(emp.Id, _le, pn.Id, 2099, null, 10m, "cũ", _userId));
        await c.SaveChangesAsync();

        var result = await Import(c).CommitAsync(Xlsx(
            Row("NV001", "PN", "2099", "", "12", "mới"),
            Row("NV002", "PN", "2099", "7", "0.5")));

        result.Success.Should().BeTrue(result.Message);
        result.Data!.Created.Should().Be(1);
        result.Data.Updated.Should().Be(1);
        result.Data.EmployeeCount.Should().Be(2);

        var rows = await c.TaLeaveEntitlements.AsNoTracking().ToListAsync();
        rows.Should().HaveCount(2);
        rows.Single(r => r.EmployeeId == emp.Id).Should().Match<TaLeaveEntitlement>(r => r.Days == 12m && r.Note == "mới" && r.Month == null);
        rows.Single(r => r.EmployeeId == other.Id).Should().Match<TaLeaveEntitlement>(r => r.Days == 0.5m && r.Month == 7 && r.Year == 2099 && r.LegalEntityId == _le);
    }

    [Fact]
    public async Task Commit_WithAnyBadRow_WritesNothing()
    {
        await using var c = CreateContext();
        AddType(c, null, "PN");
        AddEmployee(c, _le, "NV001");
        await c.SaveChangesAsync();

        var result = await Import(c).CommitAsync(Xlsx(
            Row("NV001", "PN", "2099", "", "12"),
            Row("NV001", "PN", "2099", "1", "sai")));

        result.ErrorCode.Should().Be("IMPORT_HAS_ERRORS");
        result.Message.Should().Contain("dòng 3");
        c.TaLeaveEntitlements.Should().BeEmpty();
    }

    // ------------------------------------------------------------------ Quyền

    [Fact]
    public async Task Import_NeedsTheImportPermission_EditAloneIsNotEnough()
    {
        await using var c = CreateContext();
        AddType(c, null, "PN");
        AddEmployee(c, _le, "NV001");
        await c.SaveChangesAsync();
        Grant(ImportPermission, false); // vẫn còn ta.leave_balance.edit ở mọi pháp nhân
        var file = Xlsx(Row("NV001", "PN", "2099", "", "12"));

        (await Import(c).TemplateAsync()).ErrorCode.Should().Be("FORBIDDEN");
        (await Import(c).PreviewAsync(file)).ErrorCode.Should().Be("FORBIDDEN");
        (await Import(c).CommitAsync(file)).ErrorCode.Should().Be("FORBIDDEN");
        c.TaLeaveEntitlements.Should().BeEmpty();
    }

    [Fact]
    public async Task Import_WorksWithTheImportPermissionAlone()
    {
        await using var c = CreateContext();
        AddType(c, null, "PN");
        AddEmployee(c, _le, "NV001");
        await c.SaveChangesAsync();
        Grant(EditPermission, false);

        var result = await Import(c).CommitAsync(Xlsx(Row("NV001", "PN", "2099", "", "12")));

        result.Success.Should().BeTrue(result.Message);
    }

    [Fact]
    public async Task Import_TreatsEmployeesOfALegalEntityWithoutImportPermission_AsNotFound()
    {
        await using var c = CreateContext();
        AddType(c, null, "PN");
        AddEmployee(c, _le, "NV001");
        AddEmployee(c, _otherLe, "NV900");
        await c.SaveChangesAsync();
        GrantAt(ImportPermission, _otherLe, false);

        var preview = await Import(c).PreviewAsync(Xlsx(
            Row("NV001", "PN", "2099", "", "12"),
            Row("NV900", "PN", "2099", "", "12")));

        preview.Success.Should().BeTrue(preview.Message);
        preview.Data!.Rows[0].IsValid.Should().BeTrue();
        var hidden = preview.Data.Rows[1];
        hidden.Errors.Should().ContainSingle().Which.Should().Contain("Không tìm thấy nhân viên NV900");
        hidden.EmployeeId.Should().BeNull("không lộ hồ sơ của pháp nhân ngoài phạm vi");
        hidden.EmployeeName.Should().BeNull();
        preview.Data.CanCommit.Should().BeFalse();
    }
}
