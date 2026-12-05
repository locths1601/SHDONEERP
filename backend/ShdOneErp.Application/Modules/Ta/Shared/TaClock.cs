namespace ShdOneErp.Application.Modules.Ta.Shared;

/// <summary>"Hôm nay" theo giờ Việt Nam — máy chủ chạy UTC nên 00:00–07:00 giờ VN vẫn là ngày hôm trước theo UTC.</summary>
public static class TaClock
{
    private static readonly TimeZoneInfo Vietnam = ShdOneErp.Application.Common.Scheduling.CalendarSnapshot.ResolveTimeZone("SE Asia Standard Time");

    public static DateOnly Today() => DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, Vietnam));
}
