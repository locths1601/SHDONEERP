using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Khai báo / sửa quỹ phép (TA_CORE_SPEC_V1 §3.4, ticket T21). Mỗi dòng: nhân viên × loại nghỉ có trừ quỹ × năm × tháng
/// (tháng trống = cả năm). Giảm quỹ xuống dưới số đã dùng KHÔNG bị chặn: số còn lại hiện âm để HR thấy và xử lý.
/// </summary>
public class TaLeaveEntitlementWriteService : ITaLeaveEntitlementWriteService
{
    public const string EditPermission = "ta.leave_balance.edit";

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;

    public TaLeaveEntitlementWriteService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissionResolver)
    {
        _context = context;
        _currentUser = currentUser;
        _permissionResolver = permissionResolver;
    }

    private Guid? UserId => _currentUser.UserId;

    public async Task<Result<Guid>> CreateAsync(CreateTaLeaveEntitlementRequest r, CancellationToken ct = default)
    {
        var employee = await _context.Employees.AsNoTracking()
            .Where(e => e.Id == r.EmployeeId && !e.IsDeleted)
            .Select(e => new { e.Id, e.LegalEntityId, e.EmployeeCode })
            .FirstOrDefaultAsync(ct);
        // Cổng thứ hai sau policy của endpoint: quyền phải có tại ĐÚNG pháp nhân của nhân viên (fail-closed).
        // Không phân biệt "không tồn tại" với "ngoài phạm vi" để không lộ nhân viên của pháp nhân khác.
        if (employee == null || !await HasEditAsync(employee.LegalEntityId, ct))
            return Result<Guid>.Fail("FORBIDDEN", $"Bạn không có quyền {EditPermission} tại pháp nhân của nhân viên này.");

        var leaveType = await _context.TaLeaveTypes.AsNoTracking().FirstOrDefaultAsync(t => t.Id == r.LeaveTypeId, ct);
        if (LeaveTypeError(leaveType, employee.LegalEntityId) is { } typeError) return Result<Guid>.Fail(typeError.ErrorCode!, typeError.Message!);
        if (r.Year is < TaLeaveEntitlement.MinYear or > TaLeaveEntitlement.MaxYear)
            return Result<Guid>.Fail("INVALID_YEAR", $"Năm phải trong khoảng {TaLeaveEntitlement.MinYear}–{TaLeaveEntitlement.MaxYear}.");
        if (r.Month is < 1 or > 12)
            return Result<Guid>.Fail("INVALID_MONTH", "Tháng phải từ 1 đến 12, hoặc để trống nếu cấp cho cả năm.");
        if (TaLeaveEntitlement.DaysError(r.Days) is { } daysError) return Result<Guid>.Fail("INVALID_DAYS", daysError);

        var year = (short)r.Year;
        var month = (byte?)r.Month;
        var duplicate = Result<Guid>.Fail("DUPLICATE_ENTITLEMENT",
            $"Nhân viên {employee.EmployeeCode} đã có dòng khai báo {leaveType!.Name} cho {PeriodLabel(r.Year, r.Month)}. Hãy sửa dòng đó thay vì thêm mới.");
        if (await _context.TaLeaveEntitlements.AnyAsync(e => e.EmployeeId == employee.Id && e.LeaveTypeId == leaveType.Id && e.Year == year && e.Month == month, ct))
            return duplicate;

        var entitlement = new TaLeaveEntitlement(employee.Id, employee.LegalEntityId, leaveType.Id, r.Year, r.Month, r.Days, r.Note, UserId);
        _context.TaLeaveEntitlements.Add(entitlement);
        try
        {
            await _context.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex) when (TaDbErrors.IsDuplicateKey(ex))
        {
            return duplicate; // hai người cùng khai báo một dòng: unique constraint chặn người đến sau
        }
        return Result<Guid>.Ok(entitlement.Id, "Đã khai báo quỹ phép.");
    }

    public async Task<Result> UpdateAsync(Guid id, UpdateTaLeaveEntitlementRequest r, CancellationToken ct = default)
    {
        var entitlement = await _context.TaLeaveEntitlements.FirstOrDefaultAsync(e => e.Id == id, ct);
        if (entitlement == null) return Result.Fail("NOT_FOUND", "Không tìm thấy dòng khai báo quỹ phép.");
        if (!await HasEditAsync(entitlement.LegalEntityId, ct))
            return Result.Fail("FORBIDDEN", $"Bạn không có quyền {EditPermission} tại pháp nhân của dòng khai báo này.");
        if (TaRowVersion.Check(entitlement.RowVersion, r.RowVersionBase64) is { } stale) return stale;
        if (TaLeaveEntitlement.DaysError(r.Days) is { } daysError) return Result.Fail("INVALID_DAYS", daysError);

        entitlement.Update(r.Days, r.Note, UserId);
        try
        {
            await _context.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result.Fail("CONCURRENCY_CONFLICT", "Dữ liệu đã bị người khác thay đổi. Vui lòng tải lại trang.");
        }
        return Result.Ok("Đã lưu quỹ phép.");
    }

    /// <summary>Loại nghỉ dùng được để khai báo quỹ cho nhân viên của pháp nhân này; NULL = hợp lệ. Dùng chung với nhập Excel.</summary>
    internal static Result? LeaveTypeError(TaLeaveType? leaveType, Guid legalEntityId)
    {
        if (leaveType == null) return Result.Fail("REFERENCE_NOT_FOUND", "Loại nghỉ không tồn tại.");
        if (leaveType.LegalEntityId.HasValue && leaveType.LegalEntityId != legalEntityId)
            return Result.Fail("REFERENCE_SCOPE_MISMATCH", $"Loại nghỉ {leaveType.Code} thuộc pháp nhân khác với nhân viên.");
        if (!leaveType.IsActive) return Result.Fail("REFERENCE_INACTIVE", $"Loại nghỉ {leaveType.Code} đã ngừng dùng.");
        return leaveType.DeductBalance
            ? null
            : Result.Fail("LEAVE_TYPE_NOT_DEDUCTING", $"Loại nghỉ {leaveType.Code} không trừ quỹ nên không khai báo quỹ được.");
    }

    internal static string PeriodLabel(int year, int? month) => month.HasValue ? $"tháng {month:00}/{year}" : $"cả năm {year}";

    private Task<bool> HasEditAsync(Guid legalEntityId, CancellationToken ct)
        => TaPermissions.HasAsync(_permissionResolver, UserId, EditPermission, legalEntityId, ct);
}
