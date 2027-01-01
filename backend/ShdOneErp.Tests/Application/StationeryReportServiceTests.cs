using FluentAssertions;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.EOffice.Shared;
using ShdOneErp.Application.Modules.EOffice.Stationery;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>Báo cáo cấp phát VPP (HC-V06): kiểm khoảng tháng; xuất Excel cần riêng eoffice.stationery.export tại pháp nhân.</summary>
public sealed class StationeryReportServiceTests
{
    private readonly Guid _me = Guid.NewGuid();
    private readonly Guid _le = Guid.NewGuid();
    private readonly Mock<ICurrentUser> _user = new();
    private readonly Mock<IPermissionResolver> _permissions = new();
    private readonly Mock<IStationeryReportReader> _reader = new();

    public StationeryReportServiceTests()
    {
        _user.Setup(u => u.UserId).Returns(_me);
        _reader.Setup(r => r.GetIssueReportAsync(_me, _le, It.IsAny<DateOnly>(), It.IsAny<DateOnly>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new[] { new StationeryIssueReportRowDto { Month = "2027-03", ItemCode = "BUT", ItemName = "Bút", Unit = "cây", Quantity = 4, Amount = 20000 } });
    }

    private StationeryReportService Service() => new(_user.Object, _permissions.Object, _reader.Object);

    [Theory]
    [InlineData("2027-03", "2027-02", "sau tháng bắt đầu")]
    [InlineData("2026-03", "2027-03", "tối đa 12 tháng")]
    [InlineData("03/2027", "2027-03", "yyyy-MM")]
    public void Rejects_bad_month_ranges(string from, string to, string message)
        => StationeryReportService.ParseRange(new StationeryIssueReportQuery { LegalEntityId = _le, FromMonth = from, ToMonth = to })
            .Message.Should().Contain(message);

    [Fact]
    public async Task Passes_first_days_of_months_to_reader()
    {
        var result = await Service().GetIssueReportAsync(new StationeryIssueReportQuery { LegalEntityId = _le, FromMonth = "2026-04", ToMonth = "2027-03" });
        result.Success.Should().BeTrue();
        _reader.Verify(r => r.GetIssueReportAsync(_me, _le, new DateOnly(2026, 4, 1), new DateOnly(2027, 3, 1), It.IsAny<CancellationToken>()));
    }

    [Fact]
    public async Task Export_needs_the_export_code_at_that_legal_entity()
    {
        var q = new StationeryIssueReportQuery { LegalEntityId = _le, FromMonth = "2027-03", ToMonth = "2027-03" };
        (await Service().ExportIssueReportAsync(q)).ErrorCode.Should().Be("FORBIDDEN");

        _permissions.Setup(p => p.HasPermissionAsync(_me, EOfficePermissions.StationeryExport, _le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
        var file = await Service().ExportIssueReportAsync(q);
        file.Success.Should().BeTrue(file.Message);
        file.Data!.FileName.Should().Be("Bao_cao_cap_phat_VPP_2027-03_2027-03.xlsx");
        file.Data.Content.Length.Should().BeGreaterThan(0);
    }
}
