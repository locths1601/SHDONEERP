using System.Globalization;
using FluentAssertions;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.StudentDirectory.Common;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// T36 — tổng hợp công của một kỳ: quyền <c>ta.timecard.export</c> độc lập với xem, xét tại pháp nhân của kỳ; payroll-feed chỉ cho
/// kỳ đã khóa; Excel và API cùng nội dung (đọc tệp xlsx trở lại để so); OT theo (mức, hệ số) thành các cột của bảng phẳng; ô có
/// dạng công thức bị vô hiệu hóa; vượt giới hạn số dòng → từ chối, không cắt bớt.
/// </summary>
public class TaTimecardExportServiceTests
{
    private const string ExportPermission = "ta.timecard.export";

    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Mock<ITaTimecardExportReader> _reader = new();
    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _periodId = Guid.NewGuid();
    private readonly Guid _an = Guid.NewGuid();
    private readonly Guid _binh = Guid.NewGuid();

    public TaTimecardExportServiceTests()
    {
        _currentUser.Setup(u => u.UserId).Returns(_userId);
        ReaderReturns("Locked");
    }

    private void Grant(string permissionCode)
        => _permissions.Setup(p => p.HasPermissionAsync(_userId, permissionCode, _le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);

    private TaTimecardExportService Service() => new(_reader.Object, _currentUser.Object, _permissions.Object);

    private TaTimecardSummaryHeaderRow Header(string status, int employeeCount = 2, bool canExport = true) => new()
    {
        PeriodId = _periodId,
        PeriodCode = "2026-12",
        LegalEntityId = _le,
        LegalEntityName = "Pháp nhân SHD",
        FromDate = new DateTime(2026, 12, 1),
        ToDate = new DateTime(2026, 12, 31),
        Status = status,
        CanExport = canExport,
        EmployeeCount = employeeCount,
    };

    /// <summary>Hai nhân viên: An làm 21 ngày + một ngày lễ có OT, Bình có OT thường, OT nghỉ bù và một ngày nghỉ không lương.</summary>
    private void ReaderReturns(string status, int? employeeCount = null, string anName = "Trần An")
    {
        var employees = new[]
        {
            new TaTimecardSummaryEmployeeRow
            {
                EmployeeId = _an, EmployeeCode = "NV001", EmployeeName = anName, OrgUnitName = "Kế toán", JobTitle = "Kế toán viên",
                DayCount = 23, WorkingCardCount = 21m, NormalWorkingMinutes = 10080, HolidayCardCount = 1m, RecognizedCardCount = 22m,
                PayableOtMinutes = 600, LateMinutes = 15, NightMinutes = 0,
            },
            new TaTimecardSummaryEmployeeRow
            {
                EmployeeId = _binh, EmployeeCode = "NV002", EmployeeName = "Lê Bình", OrgUnitName = "Kho",
                DayCount = 23, WorkingCardCount = 20.5m, NormalWorkingMinutes = 9840, LeavePaidCardCount = 0.5m, LeaveUnpaidCardCount = 1m,
                MissionCardCount = 0.25m, AbsentCardCount = 0.125m, HolidayCardCount = 1m, RecognizedCardCount = 22.25m,
                PayableOtMinutes = 150, OtCompOffMinutes = 90, EarlyMinutes = 20, NightMinutes = 60,
            },
        };
        var ot = new[]
        {
            new TaTimecardSummaryOtRow { EmployeeId = _an, OtIndex = 3, RatePercent = 300m, Minutes = 600 },
            new TaTimecardSummaryOtRow { EmployeeId = _binh, OtIndex = 1, RatePercent = 150m, Minutes = 90 },
            new TaTimecardSummaryOtRow { EmployeeId = _binh, OtIndex = 4, RatePercent = 210m, Minutes = 60 },
        };
        _reader.Setup(r => r.ReadAsync(_periodId, It.IsAny<int>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new TaTimecardSummaryData(Header(status, employeeCount ?? employees.Length), employees, ot));
    }

    private static Dictionary<string, string> RowOf(StudentExcelPackageHelper.ParsedTabularData sheet, string firstCell)
        => sheet.Rows.Single(r => r[sheet.Headers[0]] == firstCell);

    private static decimal Number(string text) => decimal.Parse(text, NumberStyles.Number, CultureInfo.InvariantCulture);

    // ------------------------------------------------------------------ Quyền: ta.timecard.export, độc lập, tại pháp nhân của kỳ

    [Fact]
    public async Task NotSignedIn_IsUnauthorized_ForBoth_AndReadsNothing()
    {
        _currentUser.Setup(u => u.UserId).Returns((Guid?)null);

        (await Service().GetPayrollFeedAsync(_periodId)).ErrorCode.Should().Be("UNAUTHORIZED");
        (await Service().ExportExcelAsync(_periodId)).ErrorCode.Should().Be("UNAUTHORIZED");
        _reader.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task ViewWithoutExport_IsForbidden_ForBoth()
    {
        Grant("ta.timecard.view");
        Grant("ta.timecard.edit");
        Grant("ta.timecard.manage");
        Grant("ta.timecard.approve");

        var feed = await Service().GetPayrollFeedAsync(_periodId);
        var excel = await Service().ExportExcelAsync(_periodId);

        feed.ErrorCode.Should().Be("FORBIDDEN");
        feed.Data.Should().BeNull();
        excel.ErrorCode.Should().Be("FORBIDDEN");
        excel.Data.Should().BeNull();
    }

    [Fact]
    public async Task ExportGrantedButTheProcedureSaysNo_IsForbidden_FailClosed()
    {
        Grant(ExportPermission);
        _reader.Setup(r => r.ReadAsync(_periodId, It.IsAny<int>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new TaTimecardSummaryData(Header("Locked", canExport: false), Array.Empty<TaTimecardSummaryEmployeeRow>(), Array.Empty<TaTimecardSummaryOtRow>()));

        (await Service().GetPayrollFeedAsync(_periodId)).ErrorCode.Should().Be("FORBIDDEN");
    }

    [Fact]
    public async Task UnknownPeriod_IsNotFound()
    {
        Grant(ExportPermission);
        _reader.Setup(r => r.ReadAsync(It.IsAny<Guid>(), It.IsAny<int>(), It.IsAny<CancellationToken>())).ReturnsAsync((TaTimecardSummaryData?)null);

        (await Service().GetPayrollFeedAsync(Guid.NewGuid())).ErrorCode.Should().Be("NOT_FOUND");
        (await Service().ExportExcelAsync(Guid.NewGuid())).ErrorCode.Should().Be("NOT_FOUND");
    }

    // ------------------------------------------------------------------ Payroll-feed: chỉ kỳ đã khóa

    [Theory]
    [InlineData("Open")]
    [InlineData("EmployeeConfirming")]
    [InlineData("ManagerApproving")]
    public async Task PayrollFeed_OnAPeriodNotLocked_IsRefused_WithoutData(string status)
    {
        Grant(ExportPermission);
        ReaderReturns(status);

        var feed = await Service().GetPayrollFeedAsync(_periodId);

        feed.ErrorCode.Should().Be("TA_PERIOD_NOT_LOCKED");
        feed.Data.Should().BeNull();
    }

    [Fact]
    public async Task Excel_OnAPeriodNotLocked_IsAllowed_AndSaysTheFiguresAreProvisional()
    {
        Grant(ExportPermission);
        ReaderReturns("ManagerApproving");

        var excel = await Service().ExportExcelAsync(_periodId);

        excel.Success.Should().BeTrue();
        excel.Data!.Content.Position = 0;
        var summary = StudentExcelPackageHelper.ParseFile(excel.Data.Content, "x.xlsx");
        summary.Rows.Should().HaveCount(3, "hai nhân viên + dòng tổng");
        var info = ReadSheet(excel.Data.Content, 2);
        info.Should().ContainSingle(r => r[0] == "Trạng thái kỳ").Which[1].Should().Contain("chưa khóa").And.Contain("số liệu tạm");
    }

    /// <summary>Đọc sheet thứ <paramref name="index"/> (1 = đầu tiên) của tệp xlsx: mỗi dòng là danh sách giá trị ô.</summary>
    private static List<List<string>> ReadSheet(Stream content, int index)
    {
        content.Position = 0;
        using var zip = new System.IO.Compression.ZipArchive(content, System.IO.Compression.ZipArchiveMode.Read, leaveOpen: true);
        using var sheet = zip.GetEntry($"xl/worksheets/sheet{index}.xml")!.Open();
        var ns = System.Xml.Linq.XNamespace.Get("http://schemas.openxmlformats.org/spreadsheetml/2006/main");
        return System.Xml.Linq.XDocument.Load(sheet).Descendants(ns + "row")
            .Select(row => row.Elements(ns + "c").Select(c => string.Concat(c.Descendants(ns + "t").Select(t => t.Value))).ToList())
            .ToList();
    }

    [Fact]
    public async Task PayrollFeed_OnALockedPeriod_ReturnsOneRowPerEmployee_WithOtPerLevelAndRate_AndTotals()
    {
        Grant(ExportPermission);

        var feed = (await Service().GetPayrollFeedAsync(_periodId)).Data!;

        feed.Period.PeriodCode.Should().Be("2026-12");
        feed.Period.Status.Should().Be("Locked");
        feed.Employees.Select(e => e.EmployeeCode).Should().Equal("NV001", "NV002");
        feed.OtColumns.Select(c => (c.OtIndex, c.RatePercent)).Should().Equal((1, (decimal?)150m), (3, (decimal?)300m), (4, (decimal?)210m));

        var binh = feed.Employees[1];
        binh.Ot.Select(o => (o.OtIndex, o.RatePercent, o.Minutes)).Should().Equal((1, (decimal?)150m, 90), (4, (decimal?)210m, 60));
        (binh.PayableOtMinutes, binh.OtCompOffMinutes).Should().Be((150, 90));

        feed.Totals.DayCount.Should().Be(46);
        feed.Totals.WorkingCardCount.Should().Be(41.5m);
        feed.Totals.NormalWorkingMinutes.Should().Be(19920);
        feed.Totals.HolidayCardCount.Should().Be(2m);
        feed.Totals.RecognizedCardCount.Should().Be(44.25m);
        feed.Totals.PayableOtMinutes.Should().Be(750);
        feed.Totals.OtCompOffMinutes.Should().Be(90);
        feed.Totals.Ot.Select(o => (o.OtIndex, o.RatePercent, o.Minutes)).Should().Equal((1, (decimal?)150m, 90), (3, (decimal?)300m, 600), (4, (decimal?)210m, 60));
    }

    // ------------------------------------------------------------------ Excel = API

    [Fact]
    public async Task ExcelAndPayrollFeed_HaveTheSameFigures_OnTheSamePeriod()
    {
        Grant(ExportPermission);

        var feed = (await Service().GetPayrollFeedAsync(_periodId)).Data!;
        var excel = (await Service().ExportExcelAsync(_periodId)).Data!;
        excel.Content.Position = 0;
        var sheet = StudentExcelPackageHelper.ParseFile(excel.Content, excel.FileName);

        excel.FileName.Should().Be("Tong_hop_cong_2026-12.xlsx");
        excel.ContentType.Should().Be("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        sheet.Headers.Should().ContainInOrder("Mã nhân viên", "Họ và tên", "Đơn vị", "Chức danh", "Số ngày đã tính", "Công làm việc",
            "Giờ làm việc thường (phút)", "Phép có lương (công)", "Nghỉ không lương (công)", "Nghỉ BHXH (công)", "Công tác (công)",
            "Vắng (công)", "Công lễ (công)", "Công được hưởng", "OT1 – 150% (phút)", "OT3 – 300% (phút)", "OT4 – 210% (phút)",
            "Tổng OT trả lương (phút)", "OT nghỉ bù (phút)", "Đi trễ (phút)", "Về sớm (phút)", "Giờ đêm (phút)");

        void SameAs(Dictionary<string, string> row, TaPayrollFeedAmountsDto amounts)
        {
            Number(row["Số ngày đã tính"]).Should().Be(amounts.DayCount);
            Number(row["Công làm việc"]).Should().Be(amounts.WorkingCardCount);
            Number(row["Giờ làm việc thường (phút)"]).Should().Be(amounts.NormalWorkingMinutes);
            Number(row["Phép có lương (công)"]).Should().Be(amounts.LeavePaidCardCount);
            Number(row["Nghỉ không lương (công)"]).Should().Be(amounts.LeaveUnpaidCardCount);
            Number(row["Nghỉ BHXH (công)"]).Should().Be(amounts.LeaveSocialInsuranceCardCount);
            Number(row["Công tác (công)"]).Should().Be(amounts.MissionCardCount);
            Number(row["Vắng (công)"]).Should().Be(amounts.AbsentCardCount);
            Number(row["Công lễ (công)"]).Should().Be(amounts.HolidayCardCount);
            Number(row["Công được hưởng"]).Should().Be(amounts.RecognizedCardCount);
            Number(row["Tổng OT trả lương (phút)"]).Should().Be(amounts.PayableOtMinutes);
            Number(row["OT nghỉ bù (phút)"]).Should().Be(amounts.OtCompOffMinutes);
            Number(row["Đi trễ (phút)"]).Should().Be(amounts.LateMinutes);
            Number(row["Về sớm (phút)"]).Should().Be(amounts.EarlyMinutes);
            Number(row["Giờ đêm (phút)"]).Should().Be(amounts.NightMinutes);
            foreach (var column in feed.OtColumns)
            {
                var header = $"OT{column.OtIndex} – {column.RatePercent:0.##}% (phút)";
                var minutes = amounts.Ot.SingleOrDefault(o => o.OtIndex == column.OtIndex && o.RatePercent == column.RatePercent)?.Minutes ?? 0;
                Number(row[header]).Should().Be(minutes, header);
            }
        }

        foreach (var employee in feed.Employees) SameAs(RowOf(sheet, employee.EmployeeCode), employee);
        SameAs(RowOf(sheet, "Tổng cộng"), feed.Totals);
    }

    /// <summary>T36b — HR cộng / lọc được trong Excel: mọi cột số liệu là ô số (cả dòng tổng), cột mã / tên / đơn vị / chức danh là chữ.</summary>
    [Fact]
    public async Task Excel_FigureColumnsAreNumericCells_TextColumnsStayText_IncludingTheTotalsRow()
    {
        Grant(ExportPermission);

        var excel = (await Service().ExportExcelAsync(_periodId)).Data!;
        var bytes = ((MemoryStream)excel.Content).ToArray();
        var rows = ExcelNumericCellsTests.ReadCells(bytes);

        rows.Should().HaveCount(4, "tiêu đề + hai nhân viên + dòng tổng");
        rows[0].Should().OnlyContain(c => c.IsText);
        foreach (var row in rows.Skip(1))
        {
            row.Should().HaveCount(22);
            row.Take(4).Should().OnlyContain(c => c.IsText, $"mã / tên / đơn vị / chức danh là chữ (dòng {row[0].Value})");
            row.Skip(4).Should().OnlyContain(c => c.IsNumber, $"số liệu là ô số (dòng {row[0].Value})");
        }

        var binh = rows.Single(r => r[0].Value == "NV002");
        binh[5].Value.Should().Be("20.5", "công làm việc");
        binh[11].Value.Should().Be("0.125", "vắng giữ 3 chữ số thập phân");
        binh[6].Value.Should().Be("9840", "phút là số nguyên");
        var totals = rows.Single(r => r[0].Value == "Tổng cộng");
        totals[1].Value.Should().Be("2 nhân viên");
        totals[13].Value.Should().Be("44.25", "công được hưởng của dòng tổng");
    }

    [Fact]
    public async Task Excel_CellsThatLookLikeFormulas_AreNeutralised()
    {
        Grant(ExportPermission);
        ReaderReturns("Locked", anName: "=HYPERLINK(\"http://x\")");

        var excel = (await Service().ExportExcelAsync(_periodId)).Data!;
        excel.Content.Position = 0;
        var sheet = StudentExcelPackageHelper.ParseFile(excel.Content, excel.FileName);

        RowOf(sheet, "NV001")["Họ và tên"].Should().Be("'=HYPERLINK(\"http://x\")");
    }

    [Fact]
    public async Task OtLevelWithoutARate_GetsItsOwnColumn_MarkedAsMissingRate()
    {
        Grant(ExportPermission);
        _reader.Setup(r => r.ReadAsync(_periodId, It.IsAny<int>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new TaTimecardSummaryData(Header("Locked", 1),
                new[] { new TaTimecardSummaryEmployeeRow { EmployeeId = _an, EmployeeCode = "NV001", EmployeeName = "An", PayableOtMinutes = 30 } },
                new[] { new TaTimecardSummaryOtRow { EmployeeId = _an, OtIndex = 2, RatePercent = null, Minutes = 30 } }));

        var feed = (await Service().GetPayrollFeedAsync(_periodId)).Data!;
        var excel = (await Service().ExportExcelAsync(_periodId)).Data!;
        excel.Content.Position = 0;
        var sheet = StudentExcelPackageHelper.ParseFile(excel.Content, excel.FileName);

        feed.OtColumns.Select(c => (c.OtIndex, c.RatePercent)).Should().Equal((2, (decimal?)null));
        RowOf(sheet, "NV001")["OT2 – chưa có hệ số (phút)"].Should().Be("30");
    }

    // ------------------------------------------------------------------ Giới hạn số dòng

    [Fact]
    public async Task OverTheRowCap_IsRefused_NeverTruncated()
    {
        Grant(ExportPermission);
        ReaderReturns("Locked", employeeCount: TaTimecardExportService.MaxRows + 1);

        (await Service().GetPayrollFeedAsync(_periodId)).ErrorCode.Should().Be("EXPORT_TOO_LARGE");
        (await Service().ExportExcelAsync(_periodId)).ErrorCode.Should().Be("EXPORT_TOO_LARGE");
        _reader.Verify(r => r.ReadAsync(_periodId, TaTimecardExportService.MaxRows, It.IsAny<CancellationToken>()), Times.Exactly(2));
    }
}
