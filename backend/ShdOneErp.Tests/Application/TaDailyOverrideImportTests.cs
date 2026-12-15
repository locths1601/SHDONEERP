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
/// T10 — nhập đổi ca theo ngày từ Excel ("nhân viên × ngày × mẫu ngày"): kiểm tra từng dòng, xem trước không ghi,
/// lưu tất cả hoặc không lưu gì, ghi đè đổi ca có sẵn, và quyền <c>ta.schedule.import</c> độc lập với <c>ta.schedule.edit</c>.
/// </summary>
public class TaDailyOverrideImportTests
{
    private const string ImportPermission = "ta.schedule.import";
    private const string EditPermission = "ta.schedule.edit";
    private static readonly string[] Headers = { "Mã NV *", "Ngày *", "Mã mẫu ngày *", "Lý do" };

    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Mock<ITaScheduleReadService> _read = new();
    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _otherLe = Guid.NewGuid();

    public TaDailyOverrideImportTests()
    {
        _currentUser.Setup(u => u.UserId).Returns(_userId);
        // Mặc định: người dùng có mọi quyền ở mọi pháp nhân; từng test thu bớt bằng Grant / GrantAt.
        _permissions.Setup(p => p.HasAnyScopePermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        _permissions.Setup(p => p.HasGlobalPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync(true);
        _permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), It.IsAny<string>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
    }

    /// <summary>Cấp / thu một mã quyền ở mọi pháp nhân (cả cổng "có ở bất kỳ phạm vi nào" lẫn kiểm tra theo pháp nhân).</summary>
    private void Grant(string permission, bool allowed)
    {
        _permissions.Setup(p => p.HasAnyScopePermissionAsync(It.IsAny<Guid>(), permission, It.IsAny<CancellationToken>())).ReturnsAsync(allowed);
        _permissions.Setup(p => p.HasGlobalPermissionAsync(It.IsAny<Guid>(), permission, It.IsAny<CancellationToken>())).ReturnsAsync(allowed);
        _permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), permission, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(allowed);
    }

    private void GrantAt(string permission, Guid legalEntityId, bool allowed)
        => _permissions.Setup(p => p.HasPermissionAsync(It.IsAny<Guid>(), permission, legalEntityId, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(allowed);

    private ShdOneErpDbContext CreateContext()
    {
        var options = new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options;
        var context = new ShdOneErpDbContext(options);
        foreach (var (id, code) in new[] { (_le, "SHD"), (_otherLe, "SHD2") })
        {
            var le = new LegalEntity(code, $"Pháp nhân {code}", status: ShdOneErp.Domain.Enums.EntityStatus.Active);
            typeof(LegalEntity).GetProperty("Id")!.SetValue(le, id);
            context.LegalEntities.Add(le);
        }
        context.SaveChanges();
        return context;
    }

    private TaDailyOverrideImportService Import(ShdOneErpDbContext c) => new(c, _currentUser.Object, _permissions.Object, _read.Object);

    private Employee AddEmployee(ShdOneErpDbContext c, Guid legalEntityId, string code)
    {
        var e = new Employee(code, Guid.NewGuid(), null, legalEntityId, null, null, "Phòng thử", "Nhân viên", "Other", "FullTime", null,
            new DateTime(2024, 1, 1), "Active", false, 0, false, null);
        c.Employees.Add(e);
        return e;
    }

    private TaDailyPattern AddPattern(ShdOneErpDbContext c, Guid? legalEntityId, string code, bool active = true)
    {
        var p = new TaDailyPattern(legalEntityId, code, $"Mẫu {code}", null, false, _userId);
        if (!active) p.Deactivate(_userId);
        c.TaDailyPatterns.Add(p);
        return p;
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
        => new Upload("doi-ca.xlsx", StudentExcelPackageHelper.BuildXlsx(
            new StudentExcelPackageHelper.ExcelSheetInput("Đổi ca", headers, rows.Select(r => (IReadOnlyList<string?>)r).ToList())));

    private static string?[] Row(string? code, string? date, string? pattern, string? reason = null) => new[] { code, date, pattern, reason };

    // ------------------------------------------------------------------ Xem trước

    [Fact]
    public async Task Preview_ValidRows_ShowWhatWillBeCreatedOrUpdated_AndWritesNothing()
    {
        await using var c = CreateContext();
        var hc = AddPattern(c, null, "HC");
        var dem = AddPattern(c, _le, "DEM");
        var emp = AddEmployee(c, _le, "NV001");
        c.TaDailyOverrides.Add(new TaDailyOverride(emp.Id, _le, new DateOnly(2026, 12, 8), hc.Id, TaDailyOverrideSources.Manual, "Đổi tay", _userId));
        await c.SaveChangesAsync();

        var result = await Import(c).PreviewAsync(Xlsx(
            Row("NV001", "07/12/2026", "HC", "Tăng ca cuối năm"),
            Row("nv001", "08/12/2026", "dem")));

        result.Success.Should().BeTrue();
        var preview = result.Data!;
        preview.TotalRows.Should().Be(2);
        preview.ValidRows.Should().Be(2);
        preview.ErrorRows.Should().Be(0);
        preview.ToCreate.Should().Be(1);
        preview.ToUpdate.Should().Be(1);
        preview.EmployeeCount.Should().Be(1);
        preview.FromDate.Should().Be(new DateTime(2026, 12, 7));
        preview.ToDate.Should().Be(new DateTime(2026, 12, 8));
        preview.CanCommit.Should().BeTrue();

        var first = preview.Rows[0];
        first.RowNumber.Should().Be(2, "dòng 1 của tệp là tiêu đề");
        first.EmployeeId.Should().Be(emp.Id);
        first.WorkDate.Should().Be(new DateTime(2026, 12, 7));
        first.DailyPatternId.Should().Be(hc.Id);
        first.Reason.Should().Be("Tăng ca cuối năm");
        first.Action.Should().Be("Create");
        first.IsValid.Should().BeTrue();

        var second = preview.Rows[1];
        second.DailyPatternId.Should().Be(dem.Id, "mã nhân viên và mã mẫu ngày không phân biệt hoa thường");
        second.Action.Should().Be("Update");
        second.CurrentPatternCode.Should().Be("HC");
        second.CurrentSource.Should().Be(TaDailyOverrideSources.Manual);

        // Xem trước không ghi gì: vẫn chỉ có dòng đổi ca có sẵn, nguyên vẹn.
        var stored = await c.TaDailyOverrides.AsNoTracking().SingleAsync();
        stored.DailyPatternId.Should().Be(hc.Id);
        stored.Source.Should().Be(TaDailyOverrideSources.Manual);
    }

    [Fact]
    public async Task Preview_InvalidRows_AreReportedPerRow_WithTheReason()
    {
        await using var c = CreateContext();
        AddPattern(c, null, "HC");
        AddPattern(c, _otherLe, "RIENG2");
        AddPattern(c, null, "CU", active: false);
        AddEmployee(c, _le, "NV001");
        await c.SaveChangesAsync();

        var result = await Import(c).PreviewAsync(Xlsx(
            Row("NV001", "07/12/2026", "HC"),           // 2: hợp lệ
            Row("NV999", "07/12/2026", "HC"),           // 3: không có nhân viên
            Row("NV001", "32/13/2026", "HC"),           // 4: ngày sai
            Row("NV001", "09/12/2026", "KHONGCO"),      // 5: không có mẫu ngày
            Row("NV001", "10/12/2026", "RIENG2"),       // 6: mẫu ngày của pháp nhân khác
            Row("NV001", "11/12/2026", "CU"),           // 7: mẫu ngày đã ngừng
            Row("NV001", "07/12/2026", "HC"),           // 8: trùng nhân viên + ngày với dòng 2
            Row("", "12/12/2026", "HC"),                // 9: thiếu mã nhân viên
            Row("NV001", "", "HC"),                     // 10: thiếu ngày
            Row("NV001", "13/12/2026", ""),             // 11: thiếu mẫu ngày
            Row("NV001", "14/12/2026", "HC", new string('x', 501)))); // 12: lý do quá dài

        result.Success.Should().BeTrue();
        var preview = result.Data!;
        preview.TotalRows.Should().Be(11);
        preview.ValidRows.Should().Be(1);
        preview.ErrorRows.Should().Be(10);
        preview.CanCommit.Should().BeFalse();

        string ErrorOf(int rowNumber) => string.Join(" | ", preview.Rows.Single(r => r.RowNumber == rowNumber).Errors);
        preview.Rows.Single(r => r.RowNumber == 2).IsValid.Should().BeTrue();
        ErrorOf(3).Should().Contain("Không tìm thấy nhân viên NV999");
        ErrorOf(4).Should().Contain("32/13/2026").And.Contain("dd/MM/yyyy");
        ErrorOf(5).Should().Contain("Không có mẫu ngày KHONGCO");
        ErrorOf(6).Should().Contain("RIENG2").And.Contain("pháp nhân khác");
        ErrorOf(7).Should().Contain("CU").And.Contain("ngừng sử dụng");
        ErrorOf(8).Should().Contain("dòng 2");
        ErrorOf(9).Should().Contain("Thiếu mã nhân viên");
        ErrorOf(10).Should().Contain("Thiếu ngày");
        ErrorOf(11).Should().Contain("Thiếu mã mẫu ngày");
        ErrorOf(12).Should().Contain("500 ký tự");
        (await c.TaDailyOverrides.CountAsync()).Should().Be(0);
    }

    [Fact]
    public async Task Preview_PatternCodeUsedByTwoLegalEntities_ResolvesToTheEmployeesOwn()
    {
        await using var c = CreateContext();
        var mine = AddPattern(c, _le, "CA1");
        var theirs = AddPattern(c, _otherLe, "CA1");
        AddEmployee(c, _le, "NV001");
        AddEmployee(c, _otherLe, "NV002");
        await c.SaveChangesAsync();

        var preview = (await Import(c).PreviewAsync(Xlsx(Row("NV001", "07/12/2026", "CA1"), Row("NV002", "07/12/2026", "CA1")))).Data!;

        preview.Rows.Select(r => r.DailyPatternId).Should().Equal(mine.Id, theirs.Id);
    }

    [Fact]
    public async Task Preview_EmployeeOfLegalEntityWithoutImportPermission_IsOutOfScope_AndRevealsNothingAboutThem()
    {
        await using var c = CreateContext();
        AddPattern(c, null, "HC");
        AddEmployee(c, _le, "NV001");
        AddEmployee(c, _otherLe, "NV002");
        await c.SaveChangesAsync();
        GrantAt(ImportPermission, _otherLe, false);

        var preview = (await Import(c).PreviewAsync(Xlsx(Row("NV001", "07/12/2026", "HC"), Row("NV002", "07/12/2026", "HC")))).Data!;

        preview.Rows[0].IsValid.Should().BeTrue();
        var outOfScope = preview.Rows[1];
        outOfScope.IsValid.Should().BeFalse();
        outOfScope.Errors.Should().ContainSingle().Which.Should().Contain("Không tìm thấy nhân viên NV002");
        outOfScope.EmployeeId.Should().BeNull();
        outOfScope.EmployeeName.Should().BeNull();
        outOfScope.LegalEntityName.Should().BeNull();
    }

    [Fact]
    public async Task Preview_DatesSpanningMoreThan62Days_AreRejected_LikeTheBulkAction()
    {
        await using var c = CreateContext();
        AddPattern(c, null, "HC");
        AddEmployee(c, _le, "NV001");
        await c.SaveChangesAsync();

        var within = await Import(c).PreviewAsync(Xlsx(Row("NV001", "01/12/2026", "HC"), Row("NV001", "31/01/2027", "HC")));  // 62 ngày
        var beyond = await Import(c).PreviewAsync(Xlsx(Row("NV001", "01/12/2026", "HC"), Row("NV001", "01/02/2027", "HC")));  // 63 ngày

        within.Success.Should().BeTrue();
        beyond.ErrorCode.Should().Be("DATE_RANGE_TOO_LONG");
        beyond.Message.Should().Contain("62");
    }

    [Fact]
    public async Task Preview_MoreThan200Employees_IsRejected_LikeTheBulkAction()
    {
        await using var c = CreateContext();
        AddPattern(c, null, "HC");
        for (var i = 1; i <= 201; i++) AddEmployee(c, _le, $"NV{i:000}");
        await c.SaveChangesAsync();
        string?[][] Rows(int count) => Enumerable.Range(1, count).Select(i => Row($"NV{i:000}", "07/12/2026", "HC")).ToArray();

        var within = await Import(c).PreviewAsync(Xlsx(Rows(200)));
        var beyond = await Import(c).PreviewAsync(Xlsx(Rows(201)));

        within.Success.Should().BeTrue();
        within.Data!.EmployeeCount.Should().Be(200);
        beyond.ErrorCode.Should().Be("TOO_MANY_EMPLOYEES");
        beyond.Message.Should().Contain("200");
    }

    [Fact]
    public async Task Preview_FileWithoutTheRequiredColumns_IsRejected()
    {
        await using var c = CreateContext();

        var result = await Import(c).PreviewAsync(XlsxWithHeaders(new[] { "Mã NV *", "Ngày *" }, new string?[] { "NV001", "07/12/2026" }));

        result.ErrorCode.Should().Be("TEMPLATE_MISMATCH");
        result.Message.Should().Contain("Mã mẫu ngày");
    }

    [Fact]
    public async Task Preview_FileWithNoDataRows_IsRejected()
    {
        await using var c = CreateContext();

        var result = await Import(c).PreviewAsync(Xlsx());

        result.ErrorCode.Should().Be("EMPTY_FILE");
    }

    [Fact]
    public async Task Preview_CsvFile_AndIsoOrSerialDates_AreAccepted()
    {
        await using var c = CreateContext();
        AddPattern(c, null, "HC");
        AddEmployee(c, _le, "NV001");
        await c.SaveChangesAsync();
        // 46363 = ngày 07/12/2026 theo số sê-ri của Excel (ô ngày chưa định dạng).
        var csv = new Upload("doi-ca.csv", System.Text.Encoding.UTF8.GetBytes("Mã NV,Ngày,Mã mẫu ngày,Lý do\nNV001,2026-12-08,HC,\nNV001,46363,HC,\n"));

        var preview = (await Import(c).PreviewAsync(csv)).Data!;

        preview.ValidRows.Should().Be(2);
        preview.Rows.Select(r => r.WorkDate).Should().Equal(new DateTime(2026, 12, 8), new DateTime(2026, 12, 7));
    }

    // ------------------------------------------------------------------ Lưu

    [Fact]
    public async Task Commit_ValidFile_AddsNewDays_AndOverwritesExistingOnes_WhichBecomeImportSourced()
    {
        await using var c = CreateContext();
        var hc = AddPattern(c, null, "HC");
        var dem = AddPattern(c, _le, "DEM");
        var emp = AddEmployee(c, _le, "NV001");
        c.TaDailyOverrides.Add(new TaDailyOverride(emp.Id, _le, new DateOnly(2026, 12, 8), hc.Id, TaDailyOverrideSources.Manual, "Đổi tay", _userId));
        await c.SaveChangesAsync();

        var result = await Import(c).CommitAsync(Xlsx(
            Row("NV001", "07/12/2026", "HC", "Trực"),
            Row("NV001", "08/12/2026", "DEM", "Chuyển ca đêm")));

        result.Success.Should().BeTrue();
        result.Data!.Created.Should().Be(1);
        result.Data.Updated.Should().Be(1);
        result.Data.EmployeeCount.Should().Be(1);
        result.Data.FromDate.Should().Be(new DateTime(2026, 12, 7));
        result.Data.ToDate.Should().Be(new DateTime(2026, 12, 8));

        var stored = await c.TaDailyOverrides.AsNoTracking().OrderBy(o => o.WorkDate).ToListAsync();
        stored.Should().HaveCount(2, "ngày đã có đổi ca được ghi đè, không tạo dòng thứ hai");
        stored.Should().OnlyContain(o => o.EmployeeId == emp.Id && o.LegalEntityId == _le && o.Source == TaDailyOverrideSources.Import);
        stored.Select(o => o.DailyPatternId).Should().Equal(hc.Id, dem.Id);
        stored.Select(o => o.Reason).Should().Equal("Trực", "Chuyển ca đêm");
        stored[1].UpdatedByUserId.Should().Be(_userId);
    }

    [Fact]
    public async Task Commit_FileWithOneInvalidRow_WritesNothingAtAll()
    {
        await using var c = CreateContext();
        var hc = AddPattern(c, null, "HC");
        AddPattern(c, _le, "DEM");
        var emp = AddEmployee(c, _le, "NV001");
        c.TaDailyOverrides.Add(new TaDailyOverride(emp.Id, _le, new DateOnly(2026, 12, 8), hc.Id, TaDailyOverrideSources.Manual, "Đổi tay", _userId));
        await c.SaveChangesAsync();

        var result = await Import(c).CommitAsync(Xlsx(
            Row("NV001", "07/12/2026", "HC"),       // hợp lệ, thêm mới
            Row("NV001", "08/12/2026", "DEM"),      // hợp lệ, ghi đè
            Row("NV001", "09/12/2026", "KHONGCO"))); // lỗi

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("IMPORT_HAS_ERRORS");
        result.Message.Should().Contain("dòng 4").And.Contain("Không có dòng nào được lưu");
        var stored = await c.TaDailyOverrides.AsNoTracking().SingleAsync();
        stored.WorkDate.Should().Be(new DateOnly(2026, 12, 8));
        stored.DailyPatternId.Should().Be(hc.Id);
        stored.Source.Should().Be(TaDailyOverrideSources.Manual);
        stored.Reason.Should().Be("Đổi tay");
    }

    // ------------------------------------------------------------------ Quyền: .import độc lập với .edit (rule 40)

    [Fact]
    public async Task UserWithEditButWithoutImportPermission_CannotPreviewCommitOrGetTheTemplate()
    {
        await using var c = CreateContext();
        AddPattern(c, null, "HC");
        AddEmployee(c, _le, "NV001");
        await c.SaveChangesAsync();
        Grant(ImportPermission, false);
        Grant(EditPermission, true);
        var file = Xlsx(Row("NV001", "07/12/2026", "HC"));

        var preview = await Import(c).PreviewAsync(file);
        var commit = await Import(c).CommitAsync(file);
        var template = await Import(c).TemplateAsync();

        preview.ErrorCode.Should().Be("FORBIDDEN");
        commit.ErrorCode.Should().Be("FORBIDDEN");
        template.ErrorCode.Should().Be("FORBIDDEN");
        (await c.TaDailyOverrides.CountAsync()).Should().Be(0);
        _read.Verify(r => r.GetImportPatternsAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task UserWithImportButWithoutEditPermission_CanImport()
    {
        await using var c = CreateContext();
        AddPattern(c, null, "HC");
        AddEmployee(c, _le, "NV001");
        await c.SaveChangesAsync();
        Grant(EditPermission, false);
        Grant(ImportPermission, true);

        var result = await Import(c).CommitAsync(Xlsx(Row("NV001", "07/12/2026", "HC")));

        result.Success.Should().BeTrue();
        (await c.TaDailyOverrides.CountAsync()).Should().Be(1);
    }

    [Fact]
    public async Task Commit_RowOfLegalEntityWhereUserOnlyHasEdit_FailsTheWholeFile()
    {
        await using var c = CreateContext();
        AddPattern(c, null, "HC");
        AddEmployee(c, _le, "NV001");
        AddEmployee(c, _otherLe, "NV002");
        await c.SaveChangesAsync();
        GrantAt(ImportPermission, _otherLe, false); // tại pháp nhân kia chỉ có ta.schedule.edit

        var result = await Import(c).CommitAsync(Xlsx(Row("NV001", "07/12/2026", "HC"), Row("NV002", "07/12/2026", "HC")));

        result.ErrorCode.Should().Be("IMPORT_HAS_ERRORS");
        (await c.TaDailyOverrides.CountAsync()).Should().Be(0);
    }

    [Fact]
    public async Task NotSignedIn_IsRejected()
    {
        await using var c = CreateContext();
        _currentUser.Setup(u => u.UserId).Returns((Guid?)null);

        var result = await Import(c).CommitAsync(Xlsx(Row("NV001", "07/12/2026", "HC")));

        result.ErrorCode.Should().Be("UNAUTHORIZED");
    }

    // ------------------------------------------------------------------ T39: lưới trên màn hình (các ô đã sửa thay cho tệp)

    private static TaDailyOverrideImportRowsRequest Cells(params (string? Code, string? Date, string? Pattern)[] cells) => new()
    {
        Rows = cells.Select(c => (TaDailyOverrideImportRowInput?)new TaDailyOverrideImportRowInput
        {
            EmployeeCode = c.Code, WorkDate = c.Date, PatternCode = c.Pattern,
        }).ToList(),
    };

    [Fact]
    public async Task Rows_Preview_SharesTheFileChecks_AndRowNumberIsTheIndexTheClientSent()
    {
        await using var c = CreateContext();
        var hc = AddPattern(c, null, "HC");
        AddPattern(c, _otherLe, "RIENG2");
        var emp = AddEmployee(c, _le, "NV001");
        c.TaDailyOverrides.Add(new TaDailyOverride(emp.Id, _le, new DateOnly(2026, 12, 8), hc.Id, TaDailyOverrideSources.Manual, null, _userId));
        await c.SaveChangesAsync();

        var result = await Import(c).PreviewRowsAsync(Cells(
            ("NV001", "2026-12-07", "hc"),        // 0: thêm mới (mã không phân biệt hoa thường)
            ("NV001", "2026-12-08", "HC"),        // 1: ghi đè
            ("NV999", "2026-12-09", "HC"),        // 2: không có nhân viên
            ("NV001", "07/12/2026", "HC"),        // 3: lưới gửi ngày ISO, định dạng khác là lỗi
            ("NV001", "2026-12-10", "RIENG2"),    // 4: mẫu ngày của pháp nhân khác
            ("NV001", "2026-12-11", "KHONGCO"))); // 5: mã gõ / dán không có trong danh mục

        result.Success.Should().BeTrue(result.Message);
        var preview = result.Data!;
        preview.Rows.Select(r => r.RowNumber).Should().Equal(0, 1, 2, 3, 4, 5);
        preview.FileName.Should().BeEmpty();
        preview.ToCreate.Should().Be(1);
        preview.ToUpdate.Should().Be(1);
        preview.ErrorRows.Should().Be(4);
        preview.CanCommit.Should().BeFalse();
        preview.Rows[0].DailyPatternId.Should().Be(hc.Id);
        preview.Rows[1].Action.Should().Be("Update");
        preview.Rows[2].Errors.Should().ContainSingle().Which.Should().Contain("Không tìm thấy nhân viên NV999");
        preview.Rows[3].Errors.Should().ContainSingle().Which.Should().Contain("yyyy-MM-dd");
        preview.Rows[4].Errors.Should().ContainSingle().Which.Should().Contain("pháp nhân khác");
        preview.Rows[5].Errors.Should().ContainSingle().Which.Should().Contain("Không có mẫu ngày KHONGCO");
        (await c.TaDailyOverrides.CountAsync()).Should().Be(1, "xem trước không ghi gì");
    }

    [Fact]
    public async Task Rows_DuplicateEmployeeAndDay_IsAnErrorOnTheSecondRow()
    {
        await using var c = CreateContext();
        AddPattern(c, null, "HC");
        AddEmployee(c, _le, "NV001");
        await c.SaveChangesAsync();

        var preview = (await Import(c).PreviewRowsAsync(Cells(("NV001", "2026-12-07", "HC"), ("nv001", "2026-12-07", "HC")))).Data!;

        preview.Rows[0].IsValid.Should().BeTrue();
        preview.Rows[1].Errors.Should().ContainSingle().Which.Should().Contain("Trùng nhân viên và ngày với dòng 0");
    }

    [Fact]
    public async Task Rows_OutOfScopeEmployee_IsReportedAsNotFound()
    {
        await using var c = CreateContext();
        AddPattern(c, null, "HC");
        AddEmployee(c, _otherLe, "NV002");
        await c.SaveChangesAsync();
        GrantAt(ImportPermission, _otherLe, false);

        var row = (await Import(c).PreviewRowsAsync(Cells(("NV002", "2026-12-07", "HC")))).Data!.Rows.Single();

        row.Errors.Should().ContainSingle().Which.Should().Contain("Không tìm thấy nhân viên NV002");
        row.EmployeeId.Should().BeNull();
        row.EmployeeName.Should().BeNull();
    }

    [Fact]
    public async Task Rows_Limits_AreTheFileLimits()
    {
        await using var c = CreateContext();
        AddPattern(c, null, "HC");
        for (var i = 1; i <= 201; i++) AddEmployee(c, _le, $"NV{i:000}");
        await c.SaveChangesAsync();

        var empty = await Import(c).PreviewRowsAsync(new TaDailyOverrideImportRowsRequest());
        var tooManyEmployees = await Import(c).PreviewRowsAsync(Cells(Enumerable.Range(1, 201).Select(i => ((string?)$"NV{i:000}", (string?)"2026-12-07", (string?)"HC")).ToArray()));
        var tooLong = await Import(c).PreviewRowsAsync(Cells(("NV001", "2026-12-01", "HC"), ("NV001", "2027-02-01", "HC")));
        var tooManyRows = await Import(c).PreviewRowsAsync(Cells(Enumerable.Range(0, TaDailyOverrideImportService.MaxRows + 1)
            .Select(_ => ((string?)"NV001", (string?)"2026-12-07", (string?)"HC")).ToArray()));
        var request = Cells(("NV001", "2026-12-07", "HC"));
        request.Rows[0]!.Reason = new string('x', 501);
        var longReason = await Import(c).PreviewRowsAsync(request);

        empty.ErrorCode.Should().Be("EMPTY_ROWS");
        tooManyEmployees.ErrorCode.Should().Be("TOO_MANY_EMPLOYEES");
        tooLong.ErrorCode.Should().Be("DATE_RANGE_TOO_LONG");
        tooManyRows.ErrorCode.Should().Be("TOO_MANY_ROWS");
        longReason.Data!.Rows.Single().Errors.Should().ContainSingle().Which.Should().Contain("500 ký tự");
    }

    [Fact]
    public async Task Rows_Commit_WritesImportSourcedDays_AndReportsCreatedAndUpdated()
    {
        await using var c = CreateContext();
        var hc = AddPattern(c, null, "HC");
        var dem = AddPattern(c, _le, "DEM");
        var emp = AddEmployee(c, _le, "NV001");
        c.TaDailyOverrides.Add(new TaDailyOverride(emp.Id, _le, new DateOnly(2026, 12, 8), hc.Id, TaDailyOverrideSources.Manual, "Đổi tay", _userId));
        await c.SaveChangesAsync();

        var result = await Import(c).CommitRowsAsync(Cells(("NV001", "2026-12-07", "HC"), ("NV001", "2026-12-08", "DEM")));

        result.Success.Should().BeTrue(result.Message);
        result.Data!.Created.Should().Be(1);
        result.Data.Updated.Should().Be(1);
        result.Data.Failed.Should().Be(0);
        result.Data.Chunks.Should().ContainSingle().Which.Saved.Should().BeTrue();
        result.Data.FromDate.Should().Be(new DateTime(2026, 12, 7));
        result.Data.ToDate.Should().Be(new DateTime(2026, 12, 8));
        var stored = await c.TaDailyOverrides.AsNoTracking().OrderBy(o => o.WorkDate).ToListAsync();
        stored.Should().OnlyContain(o => o.Source == TaDailyOverrideSources.Import && o.EmployeeId == emp.Id);
        stored.Select(o => o.DailyPatternId).Should().Equal(hc.Id, dem.Id);
    }

    [Fact]
    public async Task Rows_Commit_WithOneInvalidCell_WritesNothingAtAll()
    {
        await using var c = CreateContext();
        AddPattern(c, null, "HC");
        AddEmployee(c, _le, "NV001");
        await c.SaveChangesAsync();

        var result = await Import(c).CommitRowsAsync(Cells(("NV001", "2026-12-07", "HC"), ("NV001", "2026-12-08", "KHONGCO")));

        result.ErrorCode.Should().Be("IMPORT_HAS_ERRORS");
        result.Message.Should().Contain("1 ô lỗi").And.Contain("Không có ô nào được lưu");
        (await c.TaDailyOverrides.CountAsync()).Should().Be(0);
    }

    [Fact]
    public async Task Rows_UserWithEditButWithoutImportPermission_CannotListPatternsPreviewOrCommit()
    {
        await using var c = CreateContext();
        AddPattern(c, null, "HC");
        AddEmployee(c, _le, "NV001");
        await c.SaveChangesAsync();
        Grant(ImportPermission, false);
        Grant(EditPermission, true);

        var patterns = await Import(c).PatternsAsync();
        var preview = await Import(c).PreviewRowsAsync(Cells(("NV001", "2026-12-07", "HC")));
        var commit = await Import(c).CommitRowsAsync(Cells(("NV001", "2026-12-07", "HC")));

        patterns.ErrorCode.Should().Be("FORBIDDEN");
        preview.ErrorCode.Should().Be("FORBIDDEN");
        commit.ErrorCode.Should().Be("FORBIDDEN");
        (await c.TaDailyOverrides.CountAsync()).Should().Be(0);
        _read.Verify(r => r.GetImportPatternsAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Rows_Patterns_AreTheTemplateCatalogue()
    {
        await using var c = CreateContext();
        var catalogue = new List<TaDailyOverrideImportPatternDto> { new() { Code = "HC", Name = "Hành chính" } };
        _read.Setup(r => r.GetImportPatternsAsync(It.IsAny<CancellationToken>())).ReturnsAsync(catalogue);

        var result = await Import(c).PatternsAsync();

        result.Success.Should().BeTrue();
        result.Data.Should().BeSameAs(catalogue);
    }

    // ------------------------------------------------------------------ Kênh sửa trên lưới (Bảng phân ca): ta.schedule.edit, không phải .import

    [Fact]
    public async Task PreviewGrid_requires_edit_permission_not_import()
    {
        await using var c = CreateContext();
        AddPattern(c, null, "HC");
        AddEmployee(c, _le, "NV001");
        await c.SaveChangesAsync();
        Grant(EditPermission, false);
        Grant(ImportPermission, true);

        var patterns = await Import(c).GridPatternsAsync();
        var preview = await Import(c).PreviewGridAsync(Cells(("NV001", "2026-12-07", "HC")));
        var commit = await Import(c).CommitGridAsync(Cells(("NV001", "2026-12-07", "HC")));

        preview.Success.Should().BeFalse();
        preview.ErrorCode.Should().Be("FORBIDDEN");
        preview.Message.Should().Contain(EditPermission);
        commit.ErrorCode.Should().Be("FORBIDDEN");
        patterns.ErrorCode.Should().Be("FORBIDDEN");
        (await c.TaDailyOverrides.CountAsync()).Should().Be(0);
        _read.Verify(r => r.GetGridPatternsAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Grid_limit_messages_say_edit_not_import()
    {
        await using var c = CreateContext();
        AddPattern(c, null, "HC");
        for (var i = 1; i <= 201; i++) AddEmployee(c, _le, $"NV{i:000}");
        await c.SaveChangesAsync();

        var empty = await Import(c).PreviewGridAsync(new TaDailyOverrideImportRowsRequest());
        var tooManyEmployees = await Import(c).PreviewGridAsync(Cells(Enumerable.Range(1, 201).Select(i => ((string?)$"NV{i:000}", (string?)"2026-12-07", (string?)"HC")).ToArray()));
        var tooLong = await Import(c).PreviewGridAsync(Cells(("NV001", "2026-12-01", "HC"), ("NV001", "2027-02-01", "HC")));
        var importEmpty = await Import(c).PreviewRowsAsync(new TaDailyOverrideImportRowsRequest());

        empty.ErrorCode.Should().Be("EMPTY_ROWS");
        empty.Message.Should().Be("Chưa có ô nào được sửa để lưu.");
        tooManyEmployees.Message.Should().Contain("mỗi lần sửa tối đa").And.NotContain("nhập");
        tooLong.Message.Should().Contain("Các ngày cần sửa").And.NotContain("nhập");
        importEmpty.Message.Should().Be("Chưa có ô nào được sửa để nhập.");
    }

    [Fact]
    public async Task PreviewRows_still_requires_import_not_edit()
    {
        await using var c = CreateContext();
        AddPattern(c, null, "HC");
        AddEmployee(c, _le, "NV001");
        await c.SaveChangesAsync();
        Grant(ImportPermission, false);
        Grant(EditPermission, true);

        var preview = await Import(c).PreviewRowsAsync(Cells(("NV001", "2026-12-07", "HC")));

        preview.Success.Should().BeFalse();
        preview.ErrorCode.Should().Be("FORBIDDEN");
        preview.Message.Should().Contain(ImportPermission);
    }

    [Fact]
    public async Task CommitGrid_with_edit_writes_like_rows_commit()
    {
        await using var c = CreateContext();
        var hc = AddPattern(c, null, "HC");
        var dem = AddPattern(c, _le, "DEM");
        var emp = AddEmployee(c, _le, "NV001");
        c.TaDailyOverrides.Add(new TaDailyOverride(emp.Id, _le, new DateOnly(2026, 12, 8), hc.Id, TaDailyOverrideSources.Import, null, _userId));
        await c.SaveChangesAsync();
        Grant(ImportPermission, false);
        Grant(EditPermission, true);

        var result = await Import(c).CommitGridAsync(Cells(("NV001", "2026-12-07", "HC"), ("NV001", "2026-12-08", "DEM")));

        result.Success.Should().BeTrue(result.Message);
        result.Data!.Created.Should().Be(1);
        result.Data.Updated.Should().Be(1);
        result.Data.Failed.Should().Be(0);
        var stored = await c.TaDailyOverrides.AsNoTracking().OrderBy(o => o.WorkDate).ToListAsync();
        stored.Should().HaveCount(2).And.OnlyContain(o => o.EmployeeId == emp.Id);
        stored.Select(o => o.DailyPatternId).Should().Equal(hc.Id, dem.Id);
        // Sửa trên lưới là sửa tay, không phải nhập Excel.
        stored.Should().OnlyContain(o => o.Source == TaDailyOverrideSources.Manual);
    }

    [Fact]
    public async Task PreviewGrid_employee_of_legal_entity_without_edit_is_not_found()
    {
        await using var c = CreateContext();
        AddPattern(c, null, "HC");
        AddEmployee(c, _le, "NV001");
        AddEmployee(c, _otherLe, "NV002");
        await c.SaveChangesAsync();
        GrantAt(EditPermission, _otherLe, false); // tại pháp nhân kia chỉ có ta.schedule.import (mặc định có)

        var preview = (await Import(c).PreviewGridAsync(Cells(("NV001", "2026-12-07", "HC"), ("NV002", "2026-12-07", "HC")))).Data!;
        var commit = await Import(c).CommitGridAsync(Cells(("NV001", "2026-12-07", "HC"), ("NV002", "2026-12-07", "HC")));

        preview.Rows[0].IsValid.Should().BeTrue();
        preview.Rows[1].Errors.Should().ContainSingle().Which.Should().Contain("Không tìm thấy nhân viên NV002");
        preview.Rows[1].EmployeeId.Should().BeNull();
        preview.CanCommit.Should().BeFalse();
        commit.ErrorCode.Should().Be("IMPORT_HAS_ERRORS");
        (await c.TaDailyOverrides.CountAsync()).Should().Be(0);
    }

    [Fact]
    public async Task GridPatterns_AreTheEditCatalogue_NotTheImportOne()
    {
        await using var c = CreateContext();
        var catalogue = new List<TaDailyOverrideImportPatternDto> { new() { Code = "HC", Name = "Hành chính" } };
        _read.Setup(r => r.GetGridPatternsAsync(It.IsAny<CancellationToken>())).ReturnsAsync(catalogue);
        Grant(ImportPermission, false);
        Grant(EditPermission, true);

        var result = await Import(c).GridPatternsAsync();

        result.Success.Should().BeTrue();
        result.Data.Should().BeSameAs(catalogue);
        _read.Verify(r => r.GetImportPatternsAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    // ------------------------------------------------------------------ File mẫu

    [Fact]
    public async Task Template_HasTheImportColumns_AndListsThePatternsTheUserMayUse()
    {
        await using var c = CreateContext();
        _read.Setup(r => r.GetImportPatternsAsync(It.IsAny<CancellationToken>())).ReturnsAsync(new List<TaDailyOverrideImportPatternDto>
        {
            new() { Code = "HC", Name = "Hành chính", ShiftCode = "CA_HC", StartOffsetMinutes = 480, EndOffsetMinutes = 1050 },
            new() { Code = "NGHI", Name = "=Nghỉ", LegalEntityName = "Pháp nhân SHD" },
        });

        var result = await Import(c).TemplateAsync();

        result.Success.Should().BeTrue();
        result.Data!.FileName.Should().Be("Mau_nhap_doi_ca.xlsx");
        using var buffer = new MemoryStream();
        await result.Data.Content.CopyToAsync(buffer);
        buffer.Position = 0;
        // Sheet đầu là sheet nhập: đúng 4 cột và chưa có dòng nào → tải lên lại ngay thì báo tệp chưa có dữ liệu.
        var firstSheet = StudentExcelPackageHelper.ParseFile(buffer, "mau.xlsx");
        firstSheet.Headers.Should().Equal(Headers);
        firstSheet.Rows.Should().BeEmpty();
        var catalog = SheetXml(buffer.ToArray(), 2);
        catalog.Should().Contain("HC").And.Contain("CA_HC").And.Contain("08:00 – 17:30").And.Contain("Dùng chung").And.Contain("Pháp nhân SHD");
        catalog.Should().NotContain(">=Nghỉ<", "ô bắt đầu bằng '=' phải được vô hiệu hoá để không thành công thức");
    }

    private static string SheetXml(byte[] xlsx, int sheetNumber)
    {
        using var archive = new System.IO.Compression.ZipArchive(new MemoryStream(xlsx));
        using var reader = new StreamReader(archive.GetEntry($"xl/worksheets/sheet{sheetNumber}.xml")!.Open());
        return reader.ReadToEnd();
    }
}
