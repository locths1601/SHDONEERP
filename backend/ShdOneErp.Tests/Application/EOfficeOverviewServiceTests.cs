using System.Reflection;
using FluentAssertions;
using Moq;
using ShdOneErp.Api.Controllers;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.EOffice.Overview;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>Tổng quan Văn phòng số (EO-15): "hôm nay" theo giờ Việt Nam và chuyển đúng khoảng UTC xuống SP.</summary>
public class EOfficeOverviewServiceTests
{
    [Fact]
    public void Today_range_is_local_midnight_to_midnight_in_utc()
    {
        // 23:30 UTC ngày 12 = 06:30 sáng ngày 13 ở Việt Nam.
        var (day, from, to) = EOfficeOverviewService.TodayRange(new DateTime(2026, 12, 12, 23, 30, 0, DateTimeKind.Utc));
        day.Should().Be(new DateOnly(2026, 12, 13));
        from.Should().Be(new DateTime(2026, 12, 12, 17, 0, 0));
        to.Should().Be(new DateTime(2026, 12, 13, 17, 0, 0));
    }

    [Fact]
    public async Task Passes_today_range_and_current_user_to_reader()
    {
        var me = Guid.NewGuid();
        var user = new Mock<ICurrentUser>();
        user.Setup(u => u.UserId).Returns(me);
        var reader = new Mock<IEOfficeOverviewReader>();
        reader.Setup(r => r.GetCountsAsync(me, new DateTime(2026, 12, 12, 17, 0, 0), new DateTime(2026, 12, 13, 17, 0, 0), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new EOfficeOverviewCountsDto { CanMeeting = true, MeetingsToday = 3 });
        var service = new EOfficeOverviewService(user.Object, reader.Object) { UtcNow = () => new DateTime(2026, 12, 13, 2, 0, 0, DateTimeKind.Utc) };

        var result = await service.GetCountsAsync();

        result.MeetingsToday.Should().Be(3);
        result.Today.Should().Be(new DateOnly(2026, 12, 13));
    }

    /// <summary>Văn thư, lãnh đạo chỉ có quyền văn bản cũng mở được Tổng quan (SP đã có ô Văn thư từ migration 0217).</summary>
    [Theory]
    [InlineData("eoffice.incoming_doc.view")]
    [InlineData("eoffice.incoming_doc.create")]
    [InlineData("eoffice.incoming_doc.edit")]
    [InlineData("eoffice.incoming_doc.approve")]
    [InlineData("eoffice.outgoing_doc.view")]
    [InlineData("eoffice.outgoing_doc.create")]
    [InlineData("eoffice.outgoing_doc.approve")]
    [InlineData("eoffice.outgoing_doc.manage")]
    public void Document_roles_can_open_the_overview(string code)
        => typeof(EOfficeOverviewController).GetCustomAttribute<RequireAnyPermissionAttribute>()!.PermissionCodes.Should().Contain(code);

    [Fact]
    public async Task Anonymous_gets_empty_counts_without_reading()
    {
        var reader = new Mock<IEOfficeOverviewReader>(MockBehavior.Strict);
        var service = new EOfficeOverviewService(Mock.Of<ICurrentUser>(), reader.Object);
        var result = await service.GetCountsAsync();
        result.CanMeeting.Should().BeFalse();
        result.MeetingsToday.Should().Be(0);
    }
}
