using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.Interfaces;

namespace ShdOneErp.Application.Modules.Ta.Shared;

public class TaCurrentEmployeeResolver : ITaCurrentEmployeeResolver
{
    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;

    public TaCurrentEmployeeResolver(IShdOneErpDbContext context, ICurrentUser currentUser)
    {
        _context = context;
        _currentUser = currentUser;
    }

    public async Task<Result<TaCurrentEmployee>> ResolveAsync(CancellationToken ct = default)
    {
        // Fail-closed: không có người đăng nhập thì không được khớp với nhân viên chưa gắn tài khoản (UserId = null).
        if (_currentUser.UserId is not { } userId)
            return Result<TaCurrentEmployee>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        var employee = await _context.Employees.AsNoTracking()
            .Where(e => e.UserId == userId && !e.IsDeleted)
            .Select(e => new { e.Id, e.LegalEntityId })
            .FirstOrDefaultAsync(ct);
        return employee == null
            ? Result<TaCurrentEmployee>.Fail("NO_EMPLOYEE_PROFILE", "Tài khoản của bạn chưa được gắn với hồ sơ nhân sự. Hãy liên hệ Phòng Nhân sự.")
            : Result<TaCurrentEmployee>.Ok(new TaCurrentEmployee(employee.Id, employee.LegalEntityId, userId));
    }
}
