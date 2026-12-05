using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Ghi hồ sơ chấm công của nhân viên (TA_CORE_SPEC_V1 §3.3, gói TA-2): mã trên máy chấm công, cho phép check-in
/// web / mobile, miễn chấm công. Mỗi nhân viên tối đa một hồ sơ; lần lưu đầu tiên tạo hồ sơ.
/// </summary>
public class TaLogsProfileWriteService : ITaLogsProfileWriteService
{
    /// <summary>
    /// Q-PERM-1 (TBD – default applied): chưa có mã quyền riêng cho hồ sơ chấm công nên dùng quyền thêm log
    /// (mô tả đã seed của <c>ta.log.create</c> gồm cả quản lý thiết bị và điểm chấm công).
    /// </summary>
    public const string EditPermission = "ta.log.create";

    /// <summary>Index duy nhất (pháp nhân, mã máy) của migration 0098 — tên xuất hiện trong thông báo lỗi 2601 của SQL Server.</summary>
    private const string AttendanceCodeIndex = "UX_Ta_EmployeeTimeProfiles_AttendanceCode";

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;

    public TaLogsProfileWriteService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissionResolver)
    {
        _context = context;
        _currentUser = currentUser;
        _permissionResolver = permissionResolver;
    }

    private Guid? UserId => _currentUser.UserId;

    public async Task<Result> SaveAsync(Guid employeeId, SaveTaEmployeeTimeProfileRequest r, CancellationToken ct = default)
    {
        var employee = await _context.Employees.AsNoTracking()
            .Where(e => e.Id == employeeId && !e.IsDeleted)
            .Select(e => new { e.Id, e.LegalEntityId })
            .FirstOrDefaultAsync(ct);
        if (employee == null) return Result.Fail("NOT_FOUND", "Không tìm thấy nhân viên.");

        // Cổng thứ hai sau policy của endpoint: quyền phải có tại ĐÚNG pháp nhân của nhân viên (fail-closed).
        if (!await TaPermissions.HasAsync(_permissionResolver, UserId, EditPermission, employee.LegalEntityId, ct))
            return Result.Fail("FORBIDDEN", $"Bạn không có quyền {EditPermission} tại pháp nhân của nhân viên này.");

        var profile = await _context.TaEmployeeTimeProfiles.FirstOrDefaultAsync(p => p.EmployeeId == employee.Id, ct);
        if (profile != null)
        {
            // Người dùng mở form khi nhân viên chưa có hồ sơ (không gửi phiên bản) nhưng người khác đã tạo trước.
            if (string.IsNullOrWhiteSpace(r.RowVersionBase64)) return CreatedMeanwhile();
            var concurrency = TaRowVersion.Check(profile.RowVersion, r.RowVersionBase64);
            if (concurrency != null) return concurrency;
        }

        var code = TaEmployeeTimeProfile.NormalizeAttendanceCode(r.AttendanceCode);
        if (code != null)
        {
            var holderCode = await (
                from p in _context.TaEmployeeTimeProfiles
                join e in _context.Employees on p.EmployeeId equals e.Id
                where p.LegalEntityId == employee.LegalEntityId && p.AttendanceCode == code && p.EmployeeId != employee.Id
                select e.EmployeeCode).FirstOrDefaultAsync(ct);
            if (holderCode != null)
                return Result.Fail("DUPLICATE_CODE",
                    $"Mã chấm công '{code}' đang được dùng cho nhân viên {holderCode} trong cùng pháp nhân. Hãy nhập mã khác hoặc gỡ mã ở nhân viên đó trước.");
        }

        if (profile == null)
        {
            _context.TaEmployeeTimeProfiles.Add(new TaEmployeeTimeProfile(employee.Id, employee.LegalEntityId, code,
                r.MobileCheckInAllowed, r.WebCheckInAllowed, r.IsAttendanceExempt, UserId));
        }
        else
        {
            profile.Update(employee.LegalEntityId, code, r.MobileCheckInAllowed, r.WebCheckInAllowed, r.IsAttendanceExempt, UserId);
        }
        try
        {
            await _context.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex) when (TaDbErrors.IsDuplicateKey(ex))
        {
            // Hai người lưu cùng lúc: index duy nhất chặn người đến sau. Trùng mã máy → báo trùng; còn lại là trùng
            // "mỗi nhân viên một hồ sơ" (người khác vừa tạo hồ sơ cho chính nhân viên này).
            return (ex.InnerException?.Message ?? string.Empty).Contains(AttendanceCodeIndex, StringComparison.OrdinalIgnoreCase)
                ? Result.Fail("DUPLICATE_CODE", $"Mã chấm công '{code}' vừa được dùng cho một nhân viên khác trong cùng pháp nhân. Hãy nhập mã khác.")
                : CreatedMeanwhile();
        }
        return Result.Ok("Đã lưu hồ sơ chấm công.");
    }

    private static Result CreatedMeanwhile()
        => Result.Fail("CONCURRENCY_CONFLICT", "Hồ sơ chấm công của nhân viên này vừa được người khác tạo. Vui lòng tải lại trang.");
}
