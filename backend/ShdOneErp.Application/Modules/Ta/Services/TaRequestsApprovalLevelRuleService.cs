using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// HR cấu hình quy tắc cấp duyệt bổ sung (TA-DEC-04, T29) — xem <see cref="ITaApprovalLevelRuleService"/>. Quyền
/// <c>ta.setup.manage</c> xét TẠI pháp nhân của quy tắc (fail-closed), không tin pháp nhân do trình duyệt gửi khi sửa / xóa.
/// Xóa là xóa hẳn: đơn đã gửi giữ mô tả + người duyệt đã chốt ở <c>Ta_RequestApprovalSteps</c>, không tham chiếu quy tắc.
/// </summary>
public class TaApprovalLevelRuleService : ITaApprovalLevelRuleService
{
    public const string ManagePermission = "ta.setup.manage";

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;

    public TaApprovalLevelRuleService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
    }

    private Guid? UserId => _currentUser.UserId;

    public async Task<Result<Guid>> CreateAsync(SaveTaApprovalLevelRuleRequest r, CancellationToken ct = default)
    {
        if (r.LegalEntityId == Guid.Empty)
            return Result<Guid>.Fail("LEGAL_ENTITY_REQUIRED", "Phải chọn pháp nhân.", Field("legalEntityId", "Phải chọn pháp nhân."));
        if (!await CanManageAsync(r.LegalEntityId, ct)) return Result<Guid>.Fail(Forbidden.ErrorCode!, Forbidden.Message!);
        if (!await _context.LegalEntities.AsNoTracking().AnyAsync(l => l.Id == r.LegalEntityId, ct))
            return Result<Guid>.Fail("LEGAL_ENTITY_NOT_FOUND", "Không tìm thấy pháp nhân.");

        var values = Values(r);
        if (await ValidateAsync(values, ct) is { } invalid) return Result<Guid>.Fail(invalid.ErrorCode!, invalid.Message!, invalid.Details);

        var rule = new TaApprovalLevelRule(r.LegalEntityId, values, UserId);
        _context.TaApprovalLevelRules.Add(rule);
        var saved = await SaveAsync(ct);
        return saved ?? Result<Guid>.Ok(rule.Id, "Đã thêm cấp duyệt bổ sung. Đơn gửi từ bây giờ mới áp dụng.");
    }

    public async Task<Result> UpdateAsync(Guid id, SaveTaApprovalLevelRuleRequest r, CancellationToken ct = default)
    {
        var (rule, error) = await LoadForChangeAsync(id, r.RowVersionBase64, ct);
        if (rule == null) return error!;

        var values = Values(r);
        if (await ValidateAsync(values, ct) is { } invalid) return invalid;

        rule.Update(values, UserId);
        var saved = await SaveAsync(ct);
        return saved != null ? Result.Fail(saved.ErrorCode!, saved.Message!) : Result.Ok("Đã lưu cấp duyệt bổ sung. Đơn đã gửi trước đó không đổi.");
    }

    public async Task<Result> DeleteAsync(Guid id, string? rowVersionBase64, CancellationToken ct = default)
    {
        var (rule, error) = await LoadForChangeAsync(id, rowVersionBase64, ct);
        if (rule == null) return error!;

        _context.TaApprovalLevelRules.Remove(rule);
        var saved = await SaveAsync(ct);
        return saved != null ? Result.Fail(saved.ErrorCode!, saved.Message!) : Result.Ok("Đã xóa cấp duyệt bổ sung. Đơn đã gửi trước đó không đổi.");
    }

    // ------------------------------------------------------------------ Helpers

    private static TaApprovalLevelRuleValues Values(SaveTaApprovalLevelRuleRequest r)
        => TaApprovalLevelRule.Normalize(new TaApprovalLevelRuleValues(r.RequestType ?? string.Empty, r.ConditionType ?? string.Empty, r.Threshold,
            r.ApproverEmployeeId, r.SortOrder, r.IsActive, r.Note));

    private Task<bool> CanManageAsync(Guid legalEntityId, CancellationToken ct)
        => TaPermissions.HasAsync(_permissions, UserId, ManagePermission, legalEntityId, ct);

    private static readonly Result Forbidden = Result.Fail("FORBIDDEN", $"Bạn không có quyền {ManagePermission} tại pháp nhân của cấp duyệt này.");

    private static List<ErrorDetail> Field(string field, string message) => new() { new ErrorDetail { Field = field, Message = message } };

    /// <summary>Quy tắc đang theo dõi, đã qua kiểm quyền tại pháp nhân của nó và phiên bản dòng; NULL kèm lỗi khi không được sửa.</summary>
    private async Task<(TaApprovalLevelRule? Rule, Result? Error)> LoadForChangeAsync(Guid id, string? rowVersionBase64, CancellationToken ct)
    {
        var rule = await _context.TaApprovalLevelRules.FirstOrDefaultAsync(x => x.Id == id, ct);
        if (rule == null) return (null, Result.Fail("NOT_FOUND", "Không tìm thấy cấp duyệt bổ sung."));
        if (!await CanManageAsync(rule.LegalEntityId, ct)) return (null, Forbidden);
        if (TaRowVersion.Check(rule.RowVersion, rowVersionBase64) is { } conflict) return (null, conflict);
        return (rule, null);
    }

    private async Task<Result?> ValidateAsync(TaApprovalLevelRuleValues values, CancellationToken ct)
    {
        if (TaApprovalLevelRule.Check(values) is { } error)
            return Result.Fail(error.Code, error.Message, Field(error.Field, error.Message));
        if (values.ApproverEmployeeId is { } approver)
        {
            var hasAccount = await (from e in _context.Employees.AsNoTracking()
                                    join u in _context.Users.AsNoTracking() on e.UserId equals u.Id
                                    where e.Id == approver && !e.IsDeleted && u.IsActive
                                    select e.Id).AnyAsync(ct);
            if (!hasAccount)
            {
                const string message = "Người duyệt phải là nhân viên có tài khoản đang hoạt động (để trống = người có quyền duyệt thay của pháp nhân).";
                return Result.Fail("APPROVER_NO_ACCOUNT", message, Field("approverEmployeeId", message));
            }
        }
        return null;
    }

    private async Task<Result<Guid>?> SaveAsync(CancellationToken ct)
    {
        try
        {
            await _context.SaveChangesAsync(ct);
            return null;
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result<Guid>.Fail("CONCURRENCY_CONFLICT", "Cấp duyệt vừa được người khác thay đổi. Vui lòng tải lại trang.");
        }
    }
}
