using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Hrm;

namespace ShdOneErp.Application.Modules.Hrm.Offboarding;

/// <summary>
/// Chuỗi duyệt cấu hình được, dùng chung theo mã quy trình (docs/hrm/HRM_OFFBOARDING_E5_DESIGN.md mục 4).
/// Chuỗi riêng của pháp nhân ưu tiên hơn chuỗi chung tập đoàn.
/// </summary>
public interface IApprovalChainService
{
    Task<Result<ApprovalChainDto>> GetAsync(string processCode, Guid? legalEntityId, CancellationToken ct = default);
    Task<Result<ApprovalChainDto>> SaveAsync(string processCode, SaveApprovalChainRequest request, CancellationToken ct = default);
    /// <summary>Xóa chuỗi riêng của pháp nhân → dùng lại chuỗi chung tập đoàn.</summary>
    Task<Result> DeleteOwnAsync(string processCode, Guid legalEntityId, CancellationToken ct = default);
    /// <summary>Xem trước: với nhân sự này thì từng bước ai duyệt.</summary>
    Task<Result<List<ResolvedApprovalStepDto>>> PreviewAsync(string processCode, Guid employeeId, CancellationToken ct = default);
    /// <summary>Giải người duyệt từng bước cho nhân sự (dùng lúc gửi đơn).</summary>
    Task<Result<List<ResolvedApprovalStepDto>>> ResolveAsync(string processCode, Guid employeeId, Guid employmentId, Guid legalEntityId,
        CancellationToken ct = default);
}

public class ApprovalChainService : IApprovalChainService
{
    public const string ConfigPermission = "hrm.offboarding.config";

    /// <summary>Quyền dùng cho bước "theo quyền" và khi chuyển lên, theo từng quy trình.</summary>
    public static string ApprovePermissionOf(string processCode) => processCode switch
    {
        OffboardingCase.ProcessCode => "hrm.offboarding.approve",
        _ => $"hrm.{processCode.ToLowerInvariant()}.approve",
    };

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly IOffboardingReadService _read;

    public ApprovalChainService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions, IOffboardingReadService read)
    {
        _read = read;
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
    }

    private static DateTime Today => DateTime.UtcNow.Date;

    // ================================================================== Cấu hình

    public async Task<Result<ApprovalChainDto>> GetAsync(string processCode, Guid? legalEntityId, CancellationToken ct = default)
    {
        if (!await CanConfigAsync(legalEntityId, ct)) return Result<ApprovalChainDto>.Fail("FORBIDDEN", $"Cần quyền {ConfigPermission}.");
        // SP: chuỗi riêng của pháp nhân, không có thì chuỗi chung; LegalEntityId trả về là của chuỗi tìm được
        var dto = await _read.GetChainAsync(processCode, legalEntityId, ct)
                  ?? new ApprovalChainDto { ProcessCode = processCode, Name = "" };
        dto.IsOwn = dto.Id.HasValue && dto.LegalEntityId == legalEntityId;
        dto.LegalEntityId = legalEntityId;
        if (!legalEntityId.HasValue) dto.LegalEntityName = null;
        return Result<ApprovalChainDto>.Ok(dto);
    }

    public async Task<Result<ApprovalChainDto>> SaveAsync(string processCode, SaveApprovalChainRequest request, CancellationToken ct = default)
    {
        if (!await CanConfigAsync(request.LegalEntityId, ct)) return Result<ApprovalChainDto>.Fail("FORBIDDEN", $"Cần quyền {ConfigPermission}.");
        var chain = await _context.ApprovalChains.Include(c => c.Steps)
            .FirstOrDefaultAsync(c => c.ProcessCode == processCode && c.LegalEntityId == request.LegalEntityId, ct);
        if (chain != null && !string.IsNullOrWhiteSpace(request.RowVersionBase64)
            && !chain.RowVersion.SequenceEqual(Convert.FromBase64String(request.RowVersionBase64)))
            return Result<ApprovalChainDto>.Fail("CONCURRENCY_CONFLICT", "Chuỗi duyệt vừa được người khác cập nhật. Vui lòng tải lại.");

        List<ApprovalChainStep> steps;
        try
        {
            steps = request.Steps.Select((s, i) => new ApprovalChainStep(i + 1, s.Name, s.ApproverType, s.ApproverRefId, s.WhenMissing,
                s.SkipIfSameAsRequesterOrPrevious, s.CanAdjustOutcome, s.DueDays)).ToList();
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result<ApprovalChainDto>.Fail(ex.Code ?? "VALIDATION_ERROR", ex.Message);
        }
        if (steps.Count == 0) return Result<ApprovalChainDto>.Fail("CHAIN_STEPS_REQUIRED", "Chuỗi duyệt phải có ít nhất một bước.");
        if (!steps.Any(s => s.CanAdjustOutcome))
            return Result<ApprovalChainDto>.Fail("OUTCOME_STEP_REQUIRED",
                "Cần ít nhất một bước được chốt ngày làm việc cuối và thời điểm khóa tài khoản (thường là bước HR).");
        foreach (var s in steps.Where(s => s.ApproverType == ApproverTypes.PositionType))
            if (!await _context.PositionTypes.AnyAsync(p => p.Id == s.ApproverRefId, ct))
                return Result<ApprovalChainDto>.Fail("APPROVER_REF_NOT_FOUND", $"Bước \"{s.Name}\": không tìm thấy chức vụ chuẩn.");
        foreach (var s in steps.Where(s => s.ApproverType == ApproverTypes.SpecificUser))
            if (!await _context.Users.AnyAsync(u => u.Id == s.ApproverRefId && u.IsActive, ct))
                return Result<ApprovalChainDto>.Fail("APPROVER_REF_NOT_FOUND", $"Bước \"{s.Name}\": người duyệt không tồn tại hoặc đã bị khóa.");

        try
        {
            if (chain == null)
            {
                chain = new ApprovalChain(processCode, request.LegalEntityId, request.Name);
                _context.ApprovalChains.Add(chain);
            }
            else
            {
                chain.Rename(request.Name, request.IsActive);
                _context.ApprovalChainSteps.RemoveRange(chain.Steps);
            }
            chain.ReplaceSteps(steps);
            foreach (var s in chain.Steps) _context.ApprovalChainSteps.Add(s);
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result<ApprovalChainDto>.Fail(ex.Code ?? "VALIDATION_ERROR", ex.Message);
        }
        await _context.SaveChangesAsync(ct);
        return await GetAsync(processCode, request.LegalEntityId, ct);
    }

    public async Task<Result> DeleteOwnAsync(string processCode, Guid legalEntityId, CancellationToken ct = default)
    {
        if (!await CanConfigAsync(legalEntityId, ct)) return Result.Fail("FORBIDDEN", $"Cần quyền {ConfigPermission}.");
        var chain = await _context.ApprovalChains.Include(c => c.Steps)
            .FirstOrDefaultAsync(c => c.ProcessCode == processCode && c.LegalEntityId == legalEntityId, ct);
        if (chain == null) return Result.Ok("Pháp nhân đang dùng chuỗi chung tập đoàn.");
        _context.ApprovalChainSteps.RemoveRange(chain.Steps);
        _context.ApprovalChains.Remove(chain);
        await _context.SaveChangesAsync(ct);
        return Result.Ok("Đã bỏ chuỗi riêng — pháp nhân dùng chuỗi chung tập đoàn.");
    }

    public async Task<Result<List<ResolvedApprovalStepDto>>> PreviewAsync(string processCode, Guid employeeId, CancellationToken ct = default)
    {
        var employment = await _context.Employments.AsNoTracking()
            .Where(m => m.EmployeeId == employeeId && m.IsPrimary)
            .OrderByDescending(m => m.StartDate).FirstOrDefaultAsync(ct)
            ?? await _context.Employments.AsNoTracking().Where(m => m.EmployeeId == employeeId).OrderByDescending(m => m.StartDate).FirstOrDefaultAsync(ct);
        if (employment == null) return Result<List<ResolvedApprovalStepDto>>.Fail("NOT_FOUND", "Nhân sự chưa có quan hệ lao động.");
        return await ResolveAsync(processCode, employeeId, employment.Id, employment.LegalEntityId, ct);
    }

    // ================================================================== Giải người duyệt

    public async Task<Result<List<ResolvedApprovalStepDto>>> ResolveAsync(string processCode, Guid employeeId, Guid employmentId, Guid legalEntityId,
        CancellationToken ct = default)
    {
        var chain = await FindChainAsync(processCode, legalEntityId, ct);
        if (chain == null || !chain.IsActive || chain.Steps.Count == 0)
            return Result<List<ResolvedApprovalStepDto>>.Fail("APPROVAL_CHAIN_MISSING", "Chưa thiết lập quy trình duyệt cho pháp nhân này.");

        var requesterUserId = await _context.Employees.AsNoTracking().Where(e => e.Id == employeeId).Select(e => e.UserId).FirstOrDefaultAsync(ct);
        var assignment = await _context.WorkAssignments.AsNoTracking()
            .Where(w => w.EmploymentId == employmentId && w.IsPrimary && w.EffectiveFrom <= Today && (w.EffectiveTo == null || w.EffectiveTo >= Today))
            .OrderByDescending(w => w.EffectiveFrom).FirstOrDefaultAsync(ct)
            ?? await _context.WorkAssignments.AsNoTracking().Where(w => w.EmploymentId == employmentId)
                .OrderByDescending(w => w.IsPrimary).ThenByDescending(w => w.EffectiveFrom).FirstOrDefaultAsync(ct);

        var permission = ApprovePermissionOf(processCode);
        var result = new List<ResolvedApprovalStepDto>();
        var previous = new HashSet<Guid>();
        foreach (var step in chain.Steps.OrderBy(s => s.StepNo))
        {
            var r = new ResolvedApprovalStepDto
            {
                StepNo = step.StepNo, StepName = step.Name, ApproverType = step.ApproverType,
                CanAdjustOutcome = step.CanAdjustOutcome, DueDays = step.DueDays,
            };
            (Guid UserId, string Display)? found = step.ApproverType switch
            {
                ApproverTypes.DirectManager => await DirectManagerAsync(employeeId, assignment, ct),
                ApproverTypes.UnitHead => await PositionHolderAsync(assignment?.OrgUnitId, null, employeeId, ct),
                ApproverTypes.PositionType => await PositionHolderAsync(assignment?.OrgUnitId, step.ApproverRefId, employeeId, ct),
                ApproverTypes.SpecificUser => await UserAsync(step.ApproverRefId!.Value, ct),
                _ => null,
            };

            if (step.ApproverType == ApproverTypes.Permission)
            {
                r.ApproverPermission = permission;
                r.ApproverDisplay = "Người có quyền duyệt (Phòng Nhân sự)";
            }
            else if (found.HasValue)
            {
                r.ApproverUserId = found.Value.UserId;
                r.ApproverDisplay = found.Value.Display;
            }
            else
            {
                var why = step.ApproverType == ApproverTypes.DirectManager ? await MissingManagerReasonAsync(employeeId, assignment, ct) : null;
                if (step.WhenMissing == ApproverMissingBehaviors.Escalate)
                {
                    r.ApproverPermission = permission;
                    r.ApproverDisplay = "Người có quyền duyệt (Phòng Nhân sự)";
                    r.Note = $"{why ?? "Không tìm được người duyệt theo cấu hình"} — chuyển cho người có quyền duyệt.";
                }
                else
                {
                    r.Skipped = true;
                    r.ApproverDisplay = "—";
                    r.Note = $"{why ?? "Không tìm được người duyệt"} — bỏ qua bước.";
                }
            }

            if (!r.Skipped && step.SkipIfSameAsRequesterOrPrevious && r.ApproverUserId.HasValue)
            {
                if (r.ApproverUserId == requesterUserId) { r.Skipped = true; r.Note = "Người duyệt chính là người nghỉ — bỏ qua bước."; }
                else if (previous.Contains(r.ApproverUserId.Value)) { r.Skipped = true; r.Note = "Đã duyệt ở bước trước — bỏ qua bước."; }
            }
            if (!r.Skipped && r.ApproverUserId.HasValue) previous.Add(r.ApproverUserId.Value);
            result.Add(r);
        }

        // Luôn phải có ít nhất một bước được chốt kết quả (ngày cuối, khóa tài khoản) — nếu bước đó bị bỏ qua thì chuyển cho người có quyền
        if (!result.Any(r => !r.Skipped && r.CanAdjustOutcome))
        {
            var outcome = result.LastOrDefault(r => r.CanAdjustOutcome) ?? result.Last();
            outcome.Skipped = false;
            outcome.CanAdjustOutcome = true;
            outcome.ApproverUserId = null;
            outcome.ApproverPermission = permission;
            outcome.ApproverDisplay = "Người có quyền duyệt (Phòng Nhân sự)";
            outcome.Note = "Bước chốt kết quả không có người duyệt — chuyển cho người có quyền duyệt.";
        }
        return Result<List<ResolvedApprovalStepDto>>.Ok(result);
    }

    private async Task<(Guid, string)?> DirectManagerAsync(Guid employeeId, WorkAssignment? assignment, CancellationToken ct)
    {
        var managerId = assignment?.ReportingManagerEmployeeId
            ?? await _context.Employees.AsNoTracking().Where(e => e.Id == employeeId).Select(e => e.DirectManagerEmployeeId).FirstOrDefaultAsync(ct);
        return managerId.HasValue ? await EmployeeUserAsync(managerId.Value, ct) : null;
    }

    /// <summary>Lý do không tìm được quản lý trực tiếp để HR biết cần sửa gì (chưa gán quản lý / quản lý chưa có tài khoản).</summary>
    private async Task<string> MissingManagerReasonAsync(Guid employeeId, WorkAssignment? assignment, CancellationToken ct)
    {
        var managerId = assignment?.ReportingManagerEmployeeId
            ?? await _context.Employees.AsNoTracking().Where(e => e.Id == employeeId).Select(e => e.DirectManagerEmployeeId).FirstOrDefaultAsync(ct);
        if (!managerId.HasValue) return "Nhân sự chưa được gán quản lý trực tiếp";
        var m = await _context.Employees.AsNoTracking().Where(x => x.Id == managerId).Select(x => new { x.UserId, x.PartyId, x.EmployeeCode }).FirstOrDefaultAsync(ct);
        if (m == null) return "Không tìm thấy hồ sơ quản lý trực tiếp";
        var p = await _context.Persons.AsNoTracking().Where(x => x.PartyId == m.PartyId).Select(x => new { x.LastName, x.FirstName }).FirstOrDefaultAsync(ct);
        var name = p == null ? m.EmployeeCode : $"{p.LastName} {p.FirstName}".Trim();
        return m.UserId == null
            ? $"Quản lý trực tiếp {name} chưa có tài khoản đăng nhập"
            : $"Tài khoản của quản lý trực tiếp {name} đang bị khóa";
    }

    /// <summary>
    /// Người giữ chức vụ trưởng (positionTypeId = null) hoặc chức vụ chuẩn chỉ định, tìm trong đơn vị rồi đi lên đơn vị cha.
    /// Bỏ qua chính người nộp (VD người nghỉ là trưởng phòng → lấy trưởng đơn vị cấp trên).
    /// </summary>
    private async Task<(Guid, string)?> PositionHolderAsync(Guid? orgUnitId, Guid? positionTypeId, Guid requesterEmployeeId, CancellationToken ct)
    {
        var unitId = orgUnitId;
        for (var depth = 0; unitId.HasValue && depth < 12; depth++)
        {
            var positionIds = await _context.OrgUnitPositions.AsNoTracking()
                .Where(p => p.OrgUnitId == unitId && p.IsActive && (positionTypeId == null ? p.IsHead : p.PositionTypeId == positionTypeId))
                .Select(p => p.Id).ToListAsync(ct);
            if (positionIds.Count > 0)
            {
                var holders = await _context.WorkAssignments.AsNoTracking()
                    .Where(w => w.OrgUnitPositionId != null && positionIds.Contains(w.OrgUnitPositionId.Value) && w.EmployeeId != requesterEmployeeId
                        && w.EffectiveFrom <= Today && (w.EffectiveTo == null || w.EffectiveTo >= Today))
                    .OrderByDescending(w => w.IsPrimary).ThenBy(w => w.EffectiveFrom)
                    .Select(w => w.EmployeeId).ToListAsync(ct);
                foreach (var holder in holders)
                {
                    var user = await EmployeeUserAsync(holder, ct);
                    if (user.HasValue) return user;
                }
            }
            unitId = await _context.OrgUnits.AsNoTracking().Where(u => u.Id == unitId).Select(u => u.ParentOrgUnitId).FirstOrDefaultAsync(ct);
        }
        return null;
    }

    /// <summary>Tài khoản đăng nhập (đang hoạt động) của nhân sự, kèm tên hiển thị.</summary>
    private async Task<(Guid, string)?> EmployeeUserAsync(Guid employeeId, CancellationToken ct)
    {
        var e = await _context.Employees.AsNoTracking().Where(x => x.Id == employeeId).Select(x => new { x.UserId, x.PartyId, x.EmployeeCode }).FirstOrDefaultAsync(ct);
        if (e?.UserId == null) return null;
        if (!await _context.Users.AsNoTracking().AnyAsync(u => u.Id == e.UserId && u.IsActive, ct)) return null;
        var p = await _context.Persons.AsNoTracking().Where(x => x.PartyId == e.PartyId).Select(x => new { x.LastName, x.FirstName }).FirstOrDefaultAsync(ct);
        return (e.UserId.Value, p == null ? e.EmployeeCode : $"{p.LastName} {p.FirstName}".Trim());
    }

    private async Task<(Guid, string)?> UserAsync(Guid userId, CancellationToken ct)
    {
        var u = await _context.Users.AsNoTracking().Where(x => x.Id == userId && x.IsActive).Select(x => new { x.Id, x.FullName }).FirstOrDefaultAsync(ct);
        return u == null ? null : (u.Id, u.FullName);
    }

    // ================================================================== tiện ích

    private async Task<ApprovalChain?> FindChainAsync(string processCode, Guid? legalEntityId, CancellationToken ct)
    {
        if (legalEntityId.HasValue)
        {
            var own = await _context.ApprovalChains.AsNoTracking().Include(c => c.Steps)
                .FirstOrDefaultAsync(c => c.ProcessCode == processCode && c.LegalEntityId == legalEntityId, ct);
            if (own != null) return own;
        }
        return await _context.ApprovalChains.AsNoTracking().Include(c => c.Steps)
            .FirstOrDefaultAsync(c => c.ProcessCode == processCode && c.LegalEntityId == null, ct);
    }

    private async Task<bool> CanConfigAsync(Guid? legalEntityId, CancellationToken ct)
    {
        if (!_currentUser.UserId.HasValue) return false;
        return legalEntityId.HasValue
            ? await _permissions.HasPermissionAsync(_currentUser.UserId.Value, ConfigPermission, legalEntityId, cancellationToken: ct)
            : await _permissions.HasGlobalPermissionAsync(_currentUser.UserId.Value, ConfigPermission, ct);
    }
}
