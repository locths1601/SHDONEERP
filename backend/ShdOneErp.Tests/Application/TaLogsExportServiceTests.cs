using System.IO.Compression;
using System.Xml.Linq;
using FluentAssertions;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Services;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// T09 — xuất log chấm công ra Excel: quyền <c>ta.log.export</c> độc lập với quyền xem (rule 40) và xét lại theo pháp nhân ở
/// tầng service; bộ lọc hiện tại được chuyển nguyên cho thủ tục đọc; vượt giới hạn số dòng → báo rõ, không cắt bớt âm thầm;
/// ô có dạng công thức bị vô hiệu hóa; tên tệp mang khoảng ngày.
/// </summary>
public class TaLogsExportServiceTests
{
    private const string ExportPermission = "ta.log.export";

    private readonly Mock<ICurrentUser> _currentUser = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Mock<ITaLogsExportReader> _reader = new();
    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _otherLe = Guid.NewGuid();

    private TaAttendanceLogExportQuery? _readQuery;
    private int? _readMaxRows;

    public TaLogsExportServiceTests()
    {
        _currentUser.Setup(u => u.UserId).Returns(_userId);
        ReaderReturns(0);
    }

    /// <summary>Cấp một mã quyền tại các pháp nhân nêu tên; mọi câu hỏi quyền khác trả "không" (mặc định của Moq).</summary>
    private void Grant(string permissionCode, params Guid[] legalEntityIds)
    {
        _permissions.Setup(p => p.HasAnyScopePermissionAsync(_userId, permissionCode, It.IsAny<CancellationToken>())).ReturnsAsync(true);
        foreach (var legalEntityId in legalEntityIds)
            _permissions.Setup(p => p.HasPermissionAsync(_userId, permissionCode, legalEntityId, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
                .ReturnsAsync(true);
    }

    private void ReaderReturns(int totalCount, params TaAttendanceLogRowDto[] rows)
        => _reader.Setup(r => r.ReadAsync(It.IsAny<TaAttendanceLogExportQuery>(), It.IsAny<int>(), It.IsAny<CancellationToken>()))
            .Callback<TaAttendanceLogExportQuery, int, CancellationToken>((q, max, _) => { _readQuery = q; _readMaxRows = max; })
            .ReturnsAsync(new TaAttendanceLogExportData(totalCount, rows));

    private TaLogsExportService Service() => new(_reader.Object, _currentUser.Object, _permissions.Object);

    private TaAttendanceLogExportQuery December(Guid? legalEntityId = null) => new()
    {
        LegalEntityId = legalEntityId,
        FromDate = new DateOnly(2026, 12, 1),
        ToDate = new DateOnly(2026, 12, 31),
    };

    private TaAttendanceLogRowDto Row(string employeeName = "Trần An", string? voidReason = null, string source = "Manual") => new()
    {
        Id = Guid.NewGuid(),
        EmployeeId = Guid.NewGuid(),
        EmployeeCode = "NV001",
        EmployeeName = employeeName,
        LegalEntityId = _le,
        LegalEntityName = "Pháp nhân SHD",
        LogTime = new DateTime(2026, 12, 1, 8, 3, 0),
        Source = source,
        DeviceName = source == "Device" ? "Cổng chính" : null,
        IsOutOfZone = false,
        Status = voidReason is null ? "Active" : "Voided",
        VoidReason = voidReason,
        VoidedAtUtc = voidReason is null ? null : new DateTime(2026, 12, 2, 1, 0, 0, DateTimeKind.Utc),
        VoidedByName = voidReason is null ? null : "HR Thu",
        CreatedByName = source == "Manual" ? "HR Thu" : null,
        CreatedAtUtc = new DateTime(2026, 12, 1, 1, 5, 0, DateTimeKind.Utc),
    };

    /// <summary>Đọc sheet đầu tiên của tệp xlsx: mỗi dòng là danh sách giá trị ô (inline string).</summary>
    private static List<List<string>> ReadFirstSheet(Stream content)
    {
        using var zip = new ZipArchive(content, ZipArchiveMode.Read, leaveOpen: true);
        using var sheet = zip.GetEntry("xl/worksheets/sheet1.xml")!.Open();
        var ns = XNamespace.Get("http://schemas.openxmlformats.org/spreadsheetml/2006/main");
        return XDocument.Load(sheet).Descendants(ns + "row")
            .Select(row => row.Elements(ns + "c").Select(c => string.Concat(c.Descendants(ns + "t").Select(t => t.Value))).ToList())
            .ToList();
    }

    // ------------------------------------------------------------------ Quyền: ta.log.export, độc lập, theo pháp nhân

    [Fact]
    public async Task Export_NotSignedIn_IsUnauthorized_AndReadsNothing()
    {
        _currentUser.Setup(u => u.UserId).Returns((Guid?)null);

        var result = await Service().ExportAsync(December(_le));

        result.ErrorCode.Should().Be("UNAUTHORIZED");
        _reader.Verify(r => r.ReadAsync(It.IsAny<TaAttendanceLogExportQuery>(), It.IsAny<int>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Export_WithViewButNoExport_IsForbidden_AndReadsNothing()
    {
        Grant("ta.log.view", _le);
        Grant("ta.log.create", _le);
        Grant("ta.log.import", _le);
        Grant("ta.log.delete", _le);

        var withLegalEntity = await Service().ExportAsync(December(_le));
        var allLegalEntities = await Service().ExportAsync(December());

        withLegalEntity.ErrorCode.Should().Be("FORBIDDEN");
        allLegalEntities.ErrorCode.Should().Be("FORBIDDEN");
        _reader.Verify(r => r.ReadAsync(It.IsAny<TaAttendanceLogExportQuery>(), It.IsAny<int>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Export_ChosenLegalEntityWhereTheUserHasNoExport_IsForbidden_EvenWithExportElsewhere()
    {
        Grant(ExportPermission, _otherLe);

        var result = await Service().ExportAsync(December(_le));

        result.ErrorCode.Should().Be("FORBIDDEN");
        _reader.Verify(r => r.ReadAsync(It.IsAny<TaAttendanceLogExportQuery>(), It.IsAny<int>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Export_WithOnlyTheExportPermission_ReturnsAnXlsxFile()
    {
        Grant(ExportPermission, _le);
        ReaderReturns(1, Row());

        var result = await Service().ExportAsync(December(_le));

        result.Success.Should().BeTrue(result.Message);
        result.Data!.ContentType.Should().Be("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        var rows = ReadFirstSheet(result.Data.Content);
        rows.Should().HaveCount(2, "một dòng tiêu đề + một log");
        rows[1].Should().Contain(new[] { "NV001", "Trần An", "Pháp nhân SHD", "01/12/2026", "08:03", "HR nhập tay", "Hiệu lực" });
    }

    [Fact]
    public async Task Export_AllLegalEntities_NeedsTheExportPermissionSomewhere_ThenTheReaderScopesTheRows()
    {
        Grant(ExportPermission, _otherLe);

        var result = await Service().ExportAsync(December());

        result.Success.Should().BeTrue(result.Message);
        _readQuery!.LegalEntityId.Should().BeNull("phạm vi theo pháp nhân có ta.log.export do thủ tục đọc áp");
    }

    // ------------------------------------------------------------------ Bộ lọc, khoảng ngày, tên tệp

    [Fact]
    public async Task Export_PassesTheCurrentFiltersToTheReader_WithTheRowCap()
    {
        Grant(ExportPermission, _le);
        var employeeId = Guid.NewGuid();
        var query = December(_le);
        query.EmployeeId = employeeId;
        query.Source = " Device ";
        query.Status = "Active";
        query.IsOutOfZone = true;

        await Service().ExportAsync(query);

        _readQuery.Should().NotBeNull();
        _readQuery!.LegalEntityId.Should().Be(_le);
        _readQuery.EmployeeId.Should().Be(employeeId);
        _readQuery.FromDate.Should().Be(new DateOnly(2026, 12, 1));
        _readQuery.ToDate.Should().Be(new DateOnly(2026, 12, 31));
        _readQuery.Source.Should().Be("Device");
        _readQuery.Status.Should().Be("Active");
        _readQuery.IsOutOfZone.Should().BeTrue();
        _readMaxRows.Should().Be(TaLogsExportService.MaxRows);
    }

    [Theory]
    [InlineData(null, "2026-12-31")]
    [InlineData("2026-12-01", null)]
    [InlineData(null, null)]
    public async Task Export_WithoutBothDates_IsRejected(string? from, string? to)
    {
        Grant(ExportPermission, _le);
        var query = new TaAttendanceLogExportQuery
        {
            LegalEntityId = _le,
            FromDate = from is null ? null : DateOnly.Parse(from),
            ToDate = to is null ? null : DateOnly.Parse(to),
        };

        var result = await Service().ExportAsync(query);

        result.ErrorCode.Should().Be("DATE_RANGE_REQUIRED");
        _reader.Verify(r => r.ReadAsync(It.IsAny<TaAttendanceLogExportQuery>(), It.IsAny<int>(), It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Export_FromAfterTo_IsRejected()
    {
        Grant(ExportPermission, _le);
        var query = December(_le);
        query.FromDate = new DateOnly(2027, 1, 1);

        (await Service().ExportAsync(query)).ErrorCode.Should().Be("INVALID_DATE_RANGE");
    }

    [Fact]
    public async Task Export_FileNameCarriesTheDateRange()
    {
        Grant(ExportPermission, _le);

        var result = await Service().ExportAsync(December(_le));

        result.Data!.FileName.Should().Be("Log_cham_cong_20261201_20261231.xlsx");
    }

    // ------------------------------------------------------------------ Giới hạn số dòng

    [Fact]
    public async Task Export_MoreRowsThanTheCap_IsRejectedWithAClearMessage_NotSilentlyTruncated()
    {
        Grant(ExportPermission, _le);
        ReaderReturns(TaLogsExportService.MaxRows + 1);

        var result = await Service().ExportAsync(December(_le));

        result.Success.Should().BeFalse();
        result.ErrorCode.Should().Be("EXPORT_TOO_LARGE");
        result.Message.Should().Contain((TaLogsExportService.MaxRows + 1).ToString("N0", new System.Globalization.CultureInfo("vi-VN")))
            .And.Contain(TaLogsExportService.MaxRows.ToString("N0", new System.Globalization.CultureInfo("vi-VN")))
            .And.Contain("thu hẹp");
    }

    [Fact]
    public async Task Export_ExactlyTheCap_IsAllowed()
    {
        Grant(ExportPermission, _le);
        ReaderReturns(TaLogsExportService.MaxRows, Row());

        (await Service().ExportAsync(December(_le))).Success.Should().BeTrue();
    }

    [Fact]
    public async Task Export_NoMatchingLogs_StillReturnsAFileWithTheHeaderRow()
    {
        Grant(ExportPermission, _le);

        var result = await Service().ExportAsync(December(_le));

        result.Success.Should().BeTrue();
        ReadFirstSheet(result.Data!.Content).Should().ContainSingle();
    }

    // ------------------------------------------------------------------ Chống chèn công thức (CSV / formula injection)

    [Theory]
    [InlineData("=HYPERLINK(\"http://evil.example\",\"Bấm\")")]
    [InlineData("+cmd|' /C calc'!A0")]
    [InlineData("-2+3")]
    [InlineData("@SUM(1+1)")]
    [InlineData("  =1+1")]
    public async Task Export_CellsThatLookLikeFormulas_AreWrittenAsInertText(string payload)
    {
        Grant(ExportPermission, _le);
        ReaderReturns(1, Row(employeeName: payload, voidReason: payload));

        var result = await Service().ExportAsync(December(_le));

        var dataRow = ReadFirstSheet(result.Data!.Content)[1];
        dataRow.Should().Contain("'" + payload, "tên nhân viên có dạng công thức phải được ghi thành chữ");
        dataRow.Should().NotContain(payload);
        dataRow.Should().OnlyContain(v => v.Length == 0 || !"=+-@".Contains(v.TrimStart()[0]) || v.StartsWith('\''));
    }

    [Fact]
    public async Task Export_VoidedLog_CarriesReasonVoiderAndLocalVoidTime()
    {
        Grant(ExportPermission, _le);
        ReaderReturns(1, Row(voidReason: "Nhập nhầm giờ"));

        var result = await Service().ExportAsync(December(_le));

        var dataRow = ReadFirstSheet(result.Data!.Content)[1];
        // 01:00 UTC ngày 02/12 = 08:00 giờ Việt Nam.
        dataRow.Should().Contain(new[] { "Đã hủy", "Nhập nhầm giờ", "HR Thu", "02/12/2026 08:00" });
    }
}
