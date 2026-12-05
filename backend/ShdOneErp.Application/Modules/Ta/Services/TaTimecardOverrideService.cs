using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Sửa tay ngày công (TA_CORE_SPEC_V1 D11, §3.5; ticket T32).
///  - Chỉ các trường số của <see cref="TaTimecardOverrideFields"/>, lý do bắt buộc (kiểm ở entity — phía server, không tin client).
///  - Mỗi trường tối đa một sửa tay đang hiệu lực: thay giá trị = vô hiệu dòng cũ (giữ làm lịch sử) rồi thêm dòng mới; gỡ = vô hiệu.
///    Hai bước lưu riêng trong cùng giao dịch, để chỉ mục duy nhất có lọc không bao giờ thấy hai dòng đang hiệu lực.
///  - Quyền <c>ta.timecard.edit</c> tại pháp nhân của ngày (policy của endpoint chỉ là cổng ngoài).
///  - Phiên bản: người dùng gửi RowVersion của NGÀY CÔNG đang xem; mỗi lần sửa tay đánh dấu ngày đã đổi nên RowVersion đổi theo —
///    ngày vừa được tính lại hoặc vừa có người khác sửa tay ⇒ <c>CONCURRENCY_CONFLICT</c> (409).
///  - Ghi trong giao dịch giữ khóa ghi bảng công của pháp nhân (cùng khóa với tính lại — T17), nên không đan xen với một lô tính công;
///    kỳ đã khóa (T30) được kiểm trong giao dịch đó.
///  - Tính lại không đọc, không ghi sửa tay và cờ HasOverride (TaTimecardBatchWriter) — sửa tay sống qua mọi lần tính lại (G17).
///  - Nhật ký: mọi thay đổi đi qua EF SaveChanges nên AuditSaveChangesInterceptor ghi lại (ai, lúc nào, giá trị cũ / mới).
/// </summary>
public class TaTimecardOverrideService : ITaTimecardOverrideService
{
    public const string EditPermission = "ta.timecard.edit";
    /// <summary>Chờ lô tính công đang ghi của pháp nhân tối đa chừng này rồi báo bận.</summary>
    public static readonly TimeSpan LockTimeout = TimeSpan.FromSeconds(15);

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissionResolver;
    private readonly ITaPeriodLockGuard _periodLock;

    public TaTimecardOverrideService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissionResolver,
        ITaPeriodLockGuard periodLock)
    {
        _context = context;
        _currentUser = currentUser;
        _permissionResolver = permissionResolver;
        _periodLock = periodLock;
    }

    public async Task<Result<TaTimecardOverrideResultDto>> SetAsync(Guid timecardDayId, SetTaTimecardOverrideRequest request, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } userId) return Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        TaTimecardDayOverride created;
        try
        {
            created = new TaTimecardDayOverride(timecardDayId, request.FieldName, request.Value, request.Reason, userId, DateTime.UtcNow);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Fail(ex.Code, ex.Message);
        }

        return await WriteAsync(timecardDayId, request.RowVersionBase64, userId, async (day, now) =>
        {
            var previous = await _context.TaTimecardDayOverrides
                .FirstOrDefaultAsync(o => o.TimecardDayId == day.Id && o.FieldName == created.FieldName && o.IsActive, ct);
            previous?.Deactivate(userId, now);
            day.RecordOverrideChange(hasActiveOverride: true);
            await _context.SaveChangesAsync(ct);   // (1) dòng cũ thôi hiệu lực + phiên bản ngày công

            _context.TaTimecardDayOverrides.Add(created);
            await _context.SaveChangesAsync(ct);   // (2) dòng mới đang hiệu lực
            return Result<TaTimecardOverrideResultDto>.Ok(new TaTimecardOverrideResultDto { TimecardDayId = day.Id, OverrideId = created.Id },
                previous == null ? "Đã lưu giá trị sửa tay." : "Đã thay giá trị sửa tay; giá trị cũ được giữ trong lịch sử.");
        }, ct);
    }

    public async Task<Result<TaTimecardOverrideResultDto>> RemoveAsync(Guid timecardDayId, string fieldName, string? rowVersionBase64, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } userId) return Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        return await WriteAsync(timecardDayId, rowVersionBase64, userId, async (day, now) =>
        {
            var active = await _context.TaTimecardDayOverrides
                .FirstOrDefaultAsync(o => o.TimecardDayId == day.Id && o.FieldName == fieldName && o.IsActive, ct);
            if (active == null) return Fail("NOT_FOUND", "Trường này không có giá trị sửa tay đang hiệu lực.");

            var othersRemain = await _context.TaTimecardDayOverrides
                .AnyAsync(o => o.TimecardDayId == day.Id && o.FieldName != fieldName && o.IsActive, ct);
            active.Deactivate(userId, now);
            day.RecordOverrideChange(othersRemain);
            await _context.SaveChangesAsync(ct);
            return Result<TaTimecardOverrideResultDto>.Ok(new TaTimecardOverrideResultDto { TimecardDayId = day.Id },
                "Đã gỡ sửa tay; giá trị quay về giá trị bộ tính công.");
        }, ct);
    }

    /// <summary>
    /// Khung chung của mọi lần ghi: nạp ngày công (chưa xoá mềm), quyền sửa tại pháp nhân của ngày, phiên bản, rồi — trong giao dịch
    /// giữ khóa ghi bảng công của pháp nhân — kiểm kỳ đã khóa và chạy <paramref name="change"/> (tự lưu). Thất bại thì hủy giao dịch.
    /// </summary>
    private async Task<Result<TaTimecardOverrideResultDto>> WriteAsync(Guid timecardDayId, string? rowVersionBase64, Guid userId,
        Func<TaTimecardDay, DateTime, Task<Result<TaTimecardOverrideResultDto>>> change, CancellationToken ct)
    {
        async Task<Result<TaTimecardOverrideResultDto>> AttemptAsync(bool lockLegalEntity)
        {
            var day = await _context.TaTimecardDays.FirstOrDefaultAsync(d => d.Id == timecardDayId && !d.IsDeleted, ct);
            if (day == null) return Fail("NOT_FOUND", "Không tìm thấy ngày công (chưa tính công hoặc đã bị xoá).");
            if (!await TaPermissions.HasAsync(_permissionResolver, userId, EditPermission, day.LegalEntityId, ct))
                return Fail("FORBIDDEN", "Bạn không có quyền sửa tay bảng công của pháp nhân này.");
            // T38 (TBD – default applied, tách nhiệm vụ): không sửa tay / gỡ sửa tay ngày công của hồ sơ nhân viên của chính mình.
            if (await _context.Employees.AsNoTracking().AnyAsync(e => e.Id == day.EmployeeId && e.UserId == userId, ct))
                return Fail("FORBIDDEN", "Bạn không thể tự sửa tay bảng công của chính mình. Hãy nhờ một người khác có quyền sửa tay.");
            if (TaRowVersion.Check(day.RowVersion, rowVersionBase64) is { } stale) return Fail(stale.ErrorCode!, stale.Message!);

            if (lockLegalEntity && !await _context.LockTaTimecardLegalEntityAsync(day.LegalEntityId, LockTimeout, ct))
                return Fail("TA_TIMECARD_BUSY", "Bảng công của pháp nhân đang được tính lại. Vui lòng thử lại sau ít giây.");
            if (await _periodLock.FindLockedAsync(day.LegalEntityId, day.WorkDate, day.WorkDate, ct) is { } locked)
            {
                var error = TaPeriodLock.Error(locked);
                return Fail(error.ErrorCode!, error.Message!);
            }

            try
            {
                return await change(day, DateTime.UtcNow);
            }
            catch (DbUpdateConcurrencyException)
            {
                return Fail("CONCURRENCY_CONFLICT", "Ngày công đã bị người khác thay đổi hoặc vừa được tính lại. Vui lòng tải lại.");
            }
            catch (DbUpdateException ex) when (TaDbErrors.IsDuplicateKey(ex))
            {
                return Fail("CONCURRENCY_CONFLICT", "Trường này vừa được người khác sửa tay. Vui lòng tải lại.");
            }
        }

        var database = _context.Database;
        // EF InMemory (unit test): không có giao dịch, khóa ứng dụng hay ghi đồng thời.
        if ((database.ProviderName ?? string.Empty).Contains("InMemory", StringComparison.OrdinalIgnoreCase))
            return await AttemptAsync(lockLegalEntity: false);

        // Người gọi đã mở giao dịch (test tích hợp): khóa theo giao dịch đó; commit / rollback là việc của người gọi.
        if (database.CurrentTransaction != null)
            return await AttemptAsync(lockLegalEntity: true);

        var attempts = 0;
        return await database.CreateExecutionStrategy().ExecuteAsync(async () =>
        {
            // Lần thử lại sau lỗi kết nối tạm thời: bỏ thay đổi dở của lần trước để đọc lại từ đầu.
            if (attempts++ > 0) _context.ChangeTracker.Clear();

            await using var tx = await database.BeginTransactionAsync(ct);
            var result = await AttemptAsync(lockLegalEntity: true);
            if (result.Success) await tx.CommitAsync(ct);
            else await tx.RollbackAsync(ct);
            return result;
        });
    }

    private static Result<TaTimecardOverrideResultDto> Fail(string code, string message) => Result<TaTimecardOverrideResultDto>.Fail(code, message);
}
