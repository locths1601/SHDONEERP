namespace ShdOneErp.Application.Modules.Ta.Shared;

/// <summary>
/// Giờ địa phương của một pháp nhân — giờ của log chấm công (spec §3.3: "giờ địa phương của pháp nhân, cắt về phút").
/// Chưa có cột múi giờ cho pháp nhân (notes 02, S15: tập đoàn chỉ ở Việt Nam) nên mọi pháp nhân dùng giờ Việt Nam;
/// khi có cột múi giờ thì chỉ sửa ở đây.
/// </summary>
public static class TaLegalEntityTime
{
    private static readonly TimeZoneInfo Vietnam = ShdOneErp.Application.Common.Scheduling.CalendarSnapshot.ResolveTimeZone("SE Asia Standard Time");

    /// <summary>Thời điểm <paramref name="now"/> theo giờ địa phương của pháp nhân <paramref name="legalEntityId"/>, không gắn múi giờ.</summary>
    public static DateTime LocalTime(Guid legalEntityId, DateTimeOffset now)
        => DateTime.SpecifyKind(TimeZoneInfo.ConvertTime(now, Vietnam).DateTime, DateTimeKind.Unspecified);
}
