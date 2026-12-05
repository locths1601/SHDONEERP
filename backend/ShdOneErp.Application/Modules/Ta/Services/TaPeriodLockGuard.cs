using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>Lỗi chuẩn khi một thay đổi chạm vào ngày của kỳ công đã khóa (spec §5.1).</summary>
public static class TaPeriodLock
{
    public const string ErrorCode = "TA_PERIOD_LOCKED";

    public static Result Error(TaLockedPeriod period)
        => Result.Fail(ErrorCode,
            $"Kỳ công {period.Code} ({period.FromDate:dd/MM/yyyy} – {period.ToDate:dd/MM/yyyy}) đã khóa nên không thay đổi được dữ liệu trong kỳ. " +
            "Người có quyền quản lý kỳ công phải mở lại kỳ trước.");
}

/// <inheritdoc cref="ITaPeriodLockGuard" />
public class TaPeriodLockGuard : ITaPeriodLockGuard
{
    private readonly IShdOneErpDbContext _context;

    public TaPeriodLockGuard(IShdOneErpDbContext context) => _context = context;

    public async Task<bool> IsLockedAsync(Guid legalEntityId, DateOnly date, CancellationToken ct = default)
        => await FindLockedAsync(legalEntityId, date, date, ct) != null;

    public Task<TaLockedPeriod?> FindLockedAsync(Guid legalEntityId, DateOnly fromDate, DateOnly toDate, CancellationToken ct = default)
        => _context.TaTimecardPeriods.AsNoTracking()
            .Where(p => p.LegalEntityId == legalEntityId && p.Status == TaPeriodStatuses.Locked && p.FromDate <= toDate && p.ToDate >= fromDate)
            .OrderBy(p => p.FromDate)
            .Select(p => new TaLockedPeriod(p.Id, p.Code, p.FromDate, p.ToDate))
            .FirstOrDefaultAsync(ct);
}
