using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Xem <see cref="ITaCompOffLedgerService"/>. Đọc bằng SP (<see cref="ITaCompOffLedgerReadService"/>); EF chỉ dùng cho tra cứu kiểm tra
/// của lệnh (pháp nhân của nhân viên, cài đặt hạn dùng — rule 15, ngoại lệ validation) và để ghi dòng điều chỉnh.
/// </summary>
public class TaCompOffLedgerService : ITaCompOffLedgerService
{
    public const string ViewPermission = "ta.leave_balance.view";
    public const string EditPermission = "ta.leave_balance.edit";

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;
    private readonly ITaCompOffLedgerReadService _read;
    private readonly ITaPeriodLockGuard _periodLock;

    /// <param name="periodLock">Kiểm kỳ đã khóa (T30/T31) — DI luôn cấp; NULL = bộ mặc định trên cùng DbContext.</param>
    public TaCompOffLedgerService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissionResolver,
        ITaCompOffLedgerReadService read, ITaPeriodLockGuard? periodLock = null)
    {
        _context = context;
        _currentUser = currentUser;
        _permissionResolver = permissionResolver;
        _read = read;
        _periodLock = periodLock ?? new TaPeriodLockGuard(context);
    }

    private Guid? UserId => _currentUser.UserId;

    public async Task<Result<PagedResult<TaCompOffBalanceRowDto>>> GetPagedAsync(TaCompOffBalanceQuery query, CancellationToken ct = default)
    {
        if (!UserId.HasValue) return Result<PagedResult<TaCompOffBalanceRowDto>>.Fail("FORBIDDEN", "Bạn chưa đăng nhập.");
        // Lọc một pháp nhân: phải có quyền xem ở đó. Không lọc: thủ tục chỉ trả nhân viên của các pháp nhân được xem.
        if (query.LegalEntityId.HasValue && !await HasAsync(ViewPermission, query.LegalEntityId.Value, ct))
            return Result<PagedResult<TaCompOffBalanceRowDto>>.Fail("FORBIDDEN", $"Bạn không có quyền {ViewPermission} tại pháp nhân này.");
        return Result<PagedResult<TaCompOffBalanceRowDto>>.Ok(await _read.GetPagedAsync(query, ct));
    }

    public async Task<Result<TaCompOffLedgerDto>> GetLedgerAsync(Guid employeeId, CancellationToken ct = default)
    {
        var legalEntityId = await EmployeeLegalEntityAsync(employeeId, ct);
        // Không phân biệt "không tồn tại" với "ngoài phạm vi" để không lộ nhân viên của pháp nhân khác.
        if (legalEntityId == null || !await HasAsync(ViewPermission, legalEntityId.Value, ct))
            return Result<TaCompOffLedgerDto>.Fail("FORBIDDEN", $"Bạn không có quyền {ViewPermission} tại pháp nhân của nhân viên này.");
        var ledger = await _read.GetLedgerAsync(employeeId, ct);
        return ledger == null
            ? Result<TaCompOffLedgerDto>.Fail("FORBIDDEN", $"Bạn không có quyền {ViewPermission} tại pháp nhân của nhân viên này.")
            : Result<TaCompOffLedgerDto>.Ok(ledger);
    }

    public async Task<Result<Guid>> AdjustAsync(CreateTaCompOffAdjustmentRequest r, CancellationToken ct = default)
    {
        var legalEntityId = await EmployeeLegalEntityAsync(r.EmployeeId, ct);
        if (legalEntityId == null || !await HasAsync(EditPermission, legalEntityId.Value, ct))
            return Result<Guid>.Fail("FORBIDDEN", $"Bạn không có quyền {EditPermission} tại pháp nhân của nhân viên này.");
        if (TaCompOffLedgerEntry.AdjustMinutesError(r.Minutes) is { } minutesError) return Result<Guid>.Fail("INVALID_MINUTES", minutesError);
        if (TaCompOffLedgerEntry.NoteError(r.Note) is { } noteError) return Result<Guid>.Fail("NOTE_REQUIRED", noteError);
        var entryDate = r.EntryDate.HasValue ? DateOnly.FromDateTime(r.EntryDate.Value) : TaClock.Today();
        if (entryDate.Year is < 2000 or > 2100) return Result<Guid>.Fail("INVALID_DATE", "Ngày điều chỉnh không hợp lệ.");
        // T31 (TBD – default applied): dòng điều chỉnh mang ngày của kỳ đã khóa thì không ghi — kỳ đã khóa không nhận thay đổi nào.
        if (await _periodLock.FindLockedAsync(legalEntityId.Value, entryDate, entryDate, ct) is { } locked) return TaPeriodLock.Error<Guid>(locked);

        var expiryMonths = await _context.TaLegalEntitySettings.AsNoTracking()
            .Where(s => s.LegalEntityId == legalEntityId.Value).Select(s => (int?)s.CompOffExpiryMonths).FirstOrDefaultAsync(ct) ?? 0;
        var entry = TaCompOffLedgerEntry.Adjustment(r.EmployeeId, legalEntityId.Value, entryDate, r.Minutes, r.Note,
            TaCompOffLedgerEntry.ExpireDateFor(entryDate, expiryMonths), UserId, DateTime.UtcNow);
        _context.TaCompOffLedger.Add(entry);
        await _context.SaveChangesAsync(ct);
        return Result<Guid>.Ok(entry.Id, "Đã ghi điều chỉnh sổ nghỉ bù.");
    }

    /// <summary>Pháp nhân hiện tại của nhân viên (chưa xoá); <c>null</c> khi không có hoặc chưa đăng nhập.</summary>
    private async Task<Guid?> EmployeeLegalEntityAsync(Guid employeeId, CancellationToken ct)
    {
        if (!UserId.HasValue || employeeId == Guid.Empty) return null;
        return await _context.Employees.AsNoTracking()
            .Where(e => e.Id == employeeId && !e.IsDeleted)
            .Select(e => (Guid?)e.LegalEntityId)
            .FirstOrDefaultAsync(ct);
    }

    private Task<bool> HasAsync(string permission, Guid legalEntityId, CancellationToken ct)
        => TaPermissions.HasAsync(_permissionResolver, UserId, permission, legalEntityId, ct);
}
