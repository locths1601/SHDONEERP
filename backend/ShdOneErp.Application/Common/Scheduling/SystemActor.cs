namespace ShdOneErp.Application.Common.Scheduling;

/// <summary>
/// Danh tính "hệ thống" cho tác vụ nền (outbox, hẹn giờ) — không có HttpContext. Chỉ worker nền mở phạm vi này;
/// trong phạm vi, ICurrentUser trả UserId = tài khoản hệ thống (cấu hình <c>Platform:SystemActorUserId</c>) và IsAdmin = true
/// để workflow cho phép hành động hệ thống (RECLAIM, ASSIGN tự động). Lịch sử ghi người thực hiện là tài khoản này (AS-B-14).
/// </summary>
public static class SystemActor
{
    /// <summary>Tài khoản quản trị seed "Hệ thống Quản trị".</summary>
    public static readonly Guid DefaultUserId = Guid.Parse("B0000000-0000-0000-0000-000000000001");

    private static readonly AsyncLocal<Guid?> Current = new();

    public static Guid ConfiguredUserId { get; set; } = DefaultUserId;

    public static Guid? UserId => Current.Value;

    public static IDisposable Begin() => Begin(ConfiguredUserId);

    public static IDisposable Begin(Guid userId)
    {
        var previous = Current.Value;
        Current.Value = userId;
        return new Scope(previous);
    }

    private sealed class Scope : IDisposable
    {
        private readonly Guid? _previous;
        public Scope(Guid? previous) => _previous = previous;
        public void Dispose() => Current.Value = _previous;
    }
}
