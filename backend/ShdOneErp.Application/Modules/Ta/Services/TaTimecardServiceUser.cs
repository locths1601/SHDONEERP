using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Tài khoản dịch vụ tính công (A19), tạo bởi migration 20261205_0136: tên đăng nhập <see cref="Username"/>, không có mật khẩu
/// (đăng nhập mật khẩu bị từ chối), không liên kết SSO, thành viên nhóm <see cref="GroupCode"/> (phạm vi toàn hệ thống, quyền
/// <c>ta.timecard.view</c> + <c>ta.timecard.manage</c>). Tìm theo tên đăng nhập, không theo Id cứng; tài khoản bị khóa = không có.
/// </summary>
public class TaTimecardServiceUser : ITaServiceUser
{
    public const string Username = "svc-ta-calc";
    public const string GroupCode = "TA_SYSTEM_CALC";

    private readonly IShdOneErpDbContext _context;

    public TaTimecardServiceUser(IShdOneErpDbContext context) => _context = context;

    public async Task<Guid?> GetUserIdAsync(CancellationToken ct = default)
    {
        var id = await _context.Users.AsNoTracking()
            .Where(u => u.Username == Username && u.IsActive)
            .Select(u => (Guid?)u.Id)
            .FirstOrDefaultAsync(ct);
        return id;
    }
}
