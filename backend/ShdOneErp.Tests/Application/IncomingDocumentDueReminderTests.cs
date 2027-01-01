using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using ShdOneErp.Application.Common.Notifications;
using ShdOneErp.Application.Common.Scheduling;
using ShdOneErp.Application.Modules.EOffice.Documents;
using ShdOneErp.Domain.Entities.EOffice;
using ShdOneErp.Infrastructure.Persistence;
using Xunit;

namespace ShdOneErp.Tests.Application;

/// <summary>
/// Nhắc hạn văn bản đến (EO-08, VT-L03): "sắp đến hạn" từ ngày làm việc liền trước hạn (lịch làm việc của pháp nhân), "quá hạn" sau ngày hạn;
/// gửi người chủ trì + người phân công; mỗi (văn bản, loại, hạn) một lần; đổi hạn thì nhắc lại; không nhắc văn bản đã hoàn thành / chưa phân công.
/// </summary>
public sealed class IncomingDocumentDueReminderTests
{
    private readonly Guid _le = Guid.NewGuid();
    private readonly Guid _assigner = Guid.NewGuid();
    private readonly Guid _lead = Guid.NewGuid();
    private readonly Mock<INotificationService> _notifications = new();
    private readonly Mock<IBusinessCalendarService> _calendars = new();
    private readonly List<NotificationRequest> _published = new();

    public IncomingDocumentDueReminderTests()
    {
        _notifications.Setup(n => n.PublishAsync(It.IsAny<NotificationRequest>(), It.IsAny<CancellationToken>()))
            .Callback<NotificationRequest, CancellationToken>((r, _) => _published.Add(r))
            .ReturnsAsync(1);
        // Lịch mặc định: Thứ Hai–Thứ Bảy làm việc, Chủ nhật nghỉ.
        _calendars.Setup(c => c.ResolveAsync(It.IsAny<Guid?>(), null, null, It.IsAny<CancellationToken>()))
            .ReturnsAsync(CalendarSnapshot.VietnamDefault());
    }

    private static ShdOneErpDbContext Context()
        => new(new DbContextOptionsBuilder<ShdOneErpDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    /// <summary>Văn bản đang xử lý, hạn <paramref name="due"/>, lượt phân công: người phân công → người chủ trì.</summary>
    private EOfficeIncomingDocument Add(ShdOneErpDbContext c, DateOnly due, int number = 1, bool assign = true)
    {
        var doc = new EOfficeIncomingDocument(_le, Guid.NewGuid(), number, new IncomingDocumentValues(new DateOnly(2026, 9, 1), Guid.NewGuid(),
            $"{number}/QĐ-UBND", "V/v thử", "UBND", null, new DateOnly(2026, 9, 1), due, DocumentUrgencies.Normal, DocumentConfidentialities.Normal),
            _assigner);
        c.EOfficeIncomingDocuments.Add(doc);
        if (assign)
        {
            doc.StartProcessing(due);
            c.EOfficeIncomingDocumentAssignments.Add(new EOfficeIncomingDocumentAssignment(doc.Id, null, _assigner, _lead, due, null));
        }
        c.SaveChanges();
        return doc;
    }

    private IncomingDocumentDueReminderService Service(ShdOneErpDbContext c, DateOnly today)
        => new(c, _notifications.Object, _calendars.Object) { UtcNow = () => today.ToDateTime(new TimeOnly(2, 0)) }; // 09:00 giờ VN

    private async Task<int> DrainAsync(ShdOneErpDbContext c, DateOnly today)
    {
        var n = 0;
        while (await Service(c, today).SendNextDueAsync()) n++;
        return n;
    }

    [Fact]
    public async Task Due_soon_starts_on_the_previous_working_day_and_is_sent_once()
    {
        await using var c = Context();
        // Hạn Thứ Hai 14/12/2026 → ngày làm việc liền trước là Thứ Bảy 12/12 (Chủ nhật 13/12 nghỉ).
        Add(c, new DateOnly(2026, 12, 14));

        (await DrainAsync(c, new DateOnly(2026, 12, 11))).Should().Be(0, "Thứ Sáu: chưa tới ngày làm việc liền trước hạn");
        (await DrainAsync(c, new DateOnly(2026, 12, 12))).Should().Be(1);
        _published.Should().ContainSingle().Which.Should().Match<NotificationRequest>(r =>
            r.EventCode == IncomingDocumentNotificationCodes.DueSoon && r.RecipientUserIds.Count == 2
            && r.RecipientUserIds.Contains(_lead) && r.RecipientUserIds.Contains(_assigner));
        (await DrainAsync(c, new DateOnly(2026, 12, 13))).Should().Be(0, "đã nhắc hạn này");
    }

    [Fact]
    public async Task Overdue_is_sent_after_the_due_date_and_a_new_due_date_is_reminded_again()
    {
        await using var c = Context();
        var doc = Add(c, new DateOnly(2026, 12, 10));

        (await DrainAsync(c, new DateOnly(2026, 12, 10))).Should().Be(1, "hạn hôm nay: chỉ nhắc sắp đến hạn");
        (await DrainAsync(c, new DateOnly(2026, 12, 11))).Should().Be(1);
        _published.Select(p => p.EventCode).Should().Equal(IncomingDocumentNotificationCodes.DueSoon, IncomingDocumentNotificationCodes.Overdue);
        (await DrainAsync(c, new DateOnly(2026, 12, 12))).Should().Be(0);

        // Gia hạn tới 15/12: hạn mới được nhắc lại.
        var tracked = await c.EOfficeIncomingDocuments.SingleAsync(d => d.Id == doc.Id);
        tracked.ChangeDue(new DateOnly(2026, 12, 15));
        await c.SaveChangesAsync();
        (await DrainAsync(c, new DateOnly(2026, 12, 14))).Should().Be(1);
        _published.Last().EventCode.Should().Be(IncomingDocumentNotificationCodes.DueSoon);
    }

    [Fact]
    public async Task Completed_unassigned_and_long_overdue_documents_are_not_reminded()
    {
        await using var c = Context();
        var done = Add(c, new DateOnly(2026, 12, 10), number: 1);
        done.Complete(_lead, "Đã xử lý");
        Add(c, new DateOnly(2026, 12, 10), number: 2, assign: false);
        Add(c, new DateOnly(2026, 10, 1), number: 3);
        await c.SaveChangesAsync();

        (await DrainAsync(c, new DateOnly(2026, 12, 11))).Should().Be(0);
        _published.Should().BeEmpty();
    }

    [Fact]
    public void Previous_working_day_skips_days_off()
    {
        var cal = CalendarSnapshot.VietnamDefault();
        IncomingDocumentDueReminderService.PreviousWorkingDay(cal, new DateOnly(2026, 12, 14)).Should().Be(new DateOnly(2026, 12, 12));
        IncomingDocumentDueReminderService.PreviousWorkingDay(cal, new DateOnly(2026, 12, 16)).Should().Be(new DateOnly(2026, 12, 15));
    }
}
