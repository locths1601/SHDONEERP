using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.EOffice.Calendar;

namespace ShdOneErp.Application.Modules.EOffice.Overview;

/// <summary>
/// Ô đếm của Tổng quan Văn phòng số (EO-15 TQ-01, TQ-04). Mỗi số chỉ tính khi người dùng có quyền tương ứng; cờ <c>Can*</c>
/// cho giao diện biết ô nào hiện. Đặt xe thêm vào khi phân hệ đó có màn hình (EO-12 đang tạm dừng).
/// </summary>
public sealed record EOfficeOverviewCountsDto
{
    public bool CanMeeting { get; init; }
    public bool CanNewsfeed { get; init; }
    public bool CanReviewNewsfeed { get; init; }
    public bool CanStationery { get; init; }
    public bool CanIssueStationery { get; init; }
    public bool CanManageStationery { get; init; }
    public bool CanIncoming { get; init; }
    public bool CanAssignIncoming { get; init; }
    public bool CanOutgoing { get; init; }
    public int MeetingsToday { get; init; }
    public int PendingInvitations { get; init; }
    public int UnconfirmedPosts { get; init; }
    public int NewsfeedReviewPending { get; init; }
    public int StationeryMyPending { get; init; }
    public int StationeryToIssue { get; init; }
    public int StationeryLowStock { get; init; }
    /// <summary>Văn bản đến "Cần tôi xử lý" (chủ trì / phối hợp lượt đang xử lý).</summary>
    public int IncomingMine { get; init; }
    public int IncomingMineOverdue { get; init; }
    /// <summary>Văn bản đến chờ phân công ở pháp nhân tôi là lãnh đạo phân công.</summary>
    public int IncomingToAssign { get; init; }
    /// <summary>Văn bản đi "Cần tôi xử lý": dự thảo / bị trả lại của tôi, chờ tôi duyệt, chờ tôi phát hành.</summary>
    public int OutgoingMine { get; init; }
    /// <summary>Ngày (giờ Việt Nam) mà ô "Lịch hôm nay" đếm.</summary>
    public DateOnly Today { get; init; }
}

public interface IEOfficeOverviewReader
{
    Task<EOfficeOverviewCountsDto?> GetCountsAsync(Guid userId, DateTime todayFromUtc, DateTime todayToUtc, CancellationToken ct = default);
}

public interface IEOfficeOverviewService
{
    Task<EOfficeOverviewCountsDto> GetCountsAsync(CancellationToken ct = default);
}

public sealed class EOfficeOverviewService : IEOfficeOverviewService
{
    private readonly ICurrentUser _currentUser;
    private readonly IEOfficeOverviewReader _reader;

    public EOfficeOverviewService(ICurrentUser currentUser, IEOfficeOverviewReader reader)
    {
        _currentUser = currentUser;
        _reader = reader;
    }

    public Func<DateTime> UtcNow { get; set; } = () => DateTime.UtcNow;

    /// <summary>Khoảng UTC của "hôm nay" theo giờ làm việc (Việt Nam): [00:00, 24:00) địa phương.</summary>
    public static (DateOnly Day, DateTime FromUtc, DateTime ToUtc) TodayRange(DateTime utcNow)
    {
        var tz = CalendarService.BusinessTimeZone;
        var day = DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(utcNow, DateTimeKind.Utc), tz));
        var from = TimeZoneInfo.ConvertTimeToUtc(day.ToDateTime(TimeOnly.MinValue, DateTimeKind.Unspecified), tz);
        var to = TimeZoneInfo.ConvertTimeToUtc(day.AddDays(1).ToDateTime(TimeOnly.MinValue, DateTimeKind.Unspecified), tz);
        return (day, from, to);
    }

    public async Task<EOfficeOverviewCountsDto> GetCountsAsync(CancellationToken ct = default)
    {
        var (day, from, to) = TodayRange(UtcNow());
        if (_currentUser.UserId is not { } me) return new EOfficeOverviewCountsDto { Today = day };
        var counts = await _reader.GetCountsAsync(me, from, to, ct);
        return (counts ?? new EOfficeOverviewCountsDto()) with { Today = day };
    }
}
