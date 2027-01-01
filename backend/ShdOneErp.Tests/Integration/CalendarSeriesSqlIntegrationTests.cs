using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.EOffice.Calendar;
using ShdOneErp.Application.Modules.EOffice.Files;
using ShdOneErp.Application.Modules.EOffice.Shared;
using ShdOneErp.Domain.Entities.EOffice;
using ShdOneErp.Infrastructure.Persistence;
using ShdOneErp.Tests.TestSupport;
using Xunit;

namespace ShdOneErp.Tests.Integration;

/// <summary>
/// LCT-07 trên SQL Server thật: tạo chuỗi lặp lại lưu nhiều sự kiện, nhật ký và chuỗi trong một lượt — các khoá ngoại
/// (nhật ký → sự kiện, sự kiện → chuỗi) phải được EF chèn đúng thứ tự. DB giả trong bộ nhớ không kiểm khoá ngoại nên không bắt được lỗi này.
/// Rollback ở cuối.
/// </summary>
[Collection("SqlServer")]
public class CalendarSeriesSqlIntegrationTests
{
    [HrActionSqlIntegrationTests.DatabaseFact]
    public async Task Creating_and_cancelling_a_series_saves_events_logs_and_series_in_one_go()
    {
        await using var context = new ShdOneErpDbContext(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseSqlServer(TestDatabase.ConnectionString).Options);
        if (!await context.Database.SqlQueryRaw<int>("SELECT COUNT(1) AS [Value] FROM sys.tables WHERE name = 'EOffice_CalendarSeries'").AnyAsync(v => v > 0))
            return; // DB chưa chạy migration 0205
        await using var tx = await context.Database.BeginTransactionAsync();
        var me = await context.Users.Where(u => u.IsActive).OrderBy(u => u.CreatedAtUtc).Select(u => u.Id).FirstAsync();
        var le = await context.LegalEntities.OrderBy(l => l.CreatedAtUtc).Select(l => l.Id).FirstAsync();
        var type = await context.EOfficeCalendarEventTypes.Where(t => t.Code == "PERSONAL").Select(t => t.Id).FirstAsync();

        var currentUser = new Mock<ICurrentUser>();
        currentUser.Setup(u => u.UserId).Returns(me);
        var permissions = new Mock<IPermissionResolver>();
        permissions.Setup(p => p.HasPermissionAsync(me, It.IsAny<string>(), le, It.IsAny<Guid?>(), It.IsAny<Guid?>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);
        var reader = new Mock<ICalendarReader>();
        reader.Setup(r => r.GetBusyAsync(It.IsAny<Guid>(), It.IsAny<IReadOnlyCollection<Guid>>(), It.IsAny<DateTime>(), It.IsAny<DateTime>(),
            It.IsAny<Guid?>(), It.IsAny<CancellationToken>())).ReturnsAsync(Array.Empty<CalendarBusyRow>());
        reader.Setup(r => r.GetAccessAsync(It.IsAny<Guid>(), me, It.IsAny<CancellationToken>()))
            .ReturnsAsync((Guid id, Guid _, CancellationToken _) => new CalendarAccessRow { EventId = id, AccessLevel = CalendarAccessLevels.Full, IsHost = true });
        var linker = new Mock<IEOfficeAttachmentLinker>();
        linker.Setup(l => l.SyncAsync(It.IsAny<string>(), It.IsAny<Guid>(), It.IsAny<Guid>(), It.IsAny<IReadOnlyList<Guid>>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(Result.Ok());
        var start = new DateTime(2030, 1, 7, 2, 0, 0, DateTimeKind.Utc); // Thứ Hai 07/01/2030 09:00 giờ Việt Nam
        var service = new CalendarService(context, currentUser.Object, permissions.Object, reader.Object, linker.Object, Mock.Of<IEOfficeFileReader>())
        {
            UtcNow = () => start.AddDays(-7),
        };

        var created = await service.CreateEventAsync(new SaveCalendarEventRequest
        {
            LegalEntityId = le,
            EventTypeId = type,
            Title = "Chuỗi thử SQL",
            StartUtc = start,
            EndUtc = start.AddHours(1),
            LocationKind = CalendarLocationKinds.None,
            HostUserId = me,
            ParticipantUserIds = new List<Guid>(),
            Recurrence = new CalendarRecurrenceRequest { Frequency = CalendarRecurrenceFrequencies.Weekly, WeekDays = new List<int> { 1, 3 }, Count = 4 },
        });

        created.Success.Should().BeTrue(created.Message);
        var seriesId = await context.EOfficeCalendarEvents.Where(e => e.Id == created.Data!.Id).Select(e => e.SeriesId).SingleAsync();
        seriesId.Should().NotBeNull();
        (await context.EOfficeCalendarEvents.CountAsync(e => e.SeriesId == seriesId)).Should().Be(4);
        var ids = await context.EOfficeCalendarEvents.Where(e => e.SeriesId == seriesId).OrderBy(e => e.StartUtc).Select(e => e.Id).ToListAsync();
        (await context.EOfficeCalendarEventLogs.CountAsync(l => ids.Contains(l.EventId))).Should().Be(4);

        context.ChangeTracker.Clear();
        var rowVersion = await context.EOfficeCalendarEvents.Where(e => e.Id == ids[1]).Select(e => e.RowVersion).SingleAsync();
        var cancelled = await service.CancelEventAsync(ids[1], new CalendarCancelRequest
        {
            Reason = "Thử hủy chuỗi", SeriesScope = CalendarSeriesScopes.Following, RowVersionBase64 = Convert.ToBase64String(rowVersion),
        });
        cancelled.Success.Should().BeTrue(cancelled.Message);
        (await context.EOfficeCalendarEvents.CountAsync(e => e.SeriesId == seriesId && e.Status == CalendarEventStatuses.Cancelled)).Should().Be(3);

        await tx.RollbackAsync();
    }
}
