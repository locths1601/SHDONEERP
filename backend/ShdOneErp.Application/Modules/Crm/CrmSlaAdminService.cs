using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Common.Scheduling;
using ShdOneErp.Domain.Common;
using ShdOneErp.Domain.Entities.Crm;

namespace ShdOneErp.Application.Modules.Crm;

// FEAT-15 (B2): quản trị chính sách SLA, nhóm phân bổ, báo cáo vi phạm (SCR-CRM-13) + dải SLA trên trang lead.

public class CrmSlaPolicyDto
{
    public Guid? Id { get; set; }
    public Guid? BusinessUnitId { get; set; }
    public string? BusinessUnitName { get; set; }
    public string PriorityTier { get; set; } = "Warm";
    public int FirstResponseMinutes { get; set; }
    public string WarnAtPercents { get; set; } = "50,80";
    public int? ReclaimAfterMinutes { get; set; }
    public bool IsActive { get; set; } = true;
    public bool IsDefaultInCode { get; set; }
    public string? RowVersion { get; set; }

    [System.Text.Json.Serialization.JsonIgnore]
    public byte[]? RowVersionBytes { get; set; }
}

public class CrmAssignmentPoolDto
{
    public Guid? Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public Guid BusinessUnitId { get; set; }
    public string? BusinessUnitName { get; set; }
    public Guid? BranchId { get; set; }
    public string? BranchName { get; set; }
    public Guid? ProgramId { get; set; }
    public string? ProgramName { get; set; }
    public int WipLimit { get; set; } = 50;
    public bool IsActive { get; set; } = true;
    public int MemberCount { get; set; }
    public string? LastAssignedName { get; set; }
    public List<CrmAssignmentPoolMemberDto> Members { get; set; } = new();
    public string? RowVersion { get; set; }

    [System.Text.Json.Serialization.JsonIgnore]
    public byte[]? RowVersionBytes { get; set; }
}

public class CrmAssignmentPoolMemberDto
{
    public Guid UserId { get; set; }
    public string? FullName { get; set; }
    public bool IsActive { get; set; } = true;
    public int OpenLeadCount { get; set; }
}

public class CrmSlaViolationReportQuery
{
    public Guid? BusinessUnitId { get; set; }
    public DateTime? FromDate { get; set; }
    public DateTime? ToDate { get; set; }
}

public class CrmSlaViolationRowDto
{
    public Guid UserId { get; set; }
    public string? FullName { get; set; }
    public int AssignedCount { get; set; }
    public int BreachedCount { get; set; }
    public int ReclaimedCount { get; set; }
    public double? AvgFirstResponseMinutes { get; set; }
}

public class CrmLeadSlaDto
{
    public Guid LeadId { get; set; }
    public string Status { get; set; } = string.Empty;
    public string PriorityTier { get; set; } = "Warm";
    public Guid? AssignedToUserId { get; set; }
    public DateTime? AssignedAtUtc { get; set; }
    public DateTime? SlaDeadlineUtc { get; set; }
    public bool IsSlaBreached { get; set; }
    public DateTime? FirstContactedAtUtc { get; set; }
    public Guid? ScopeLegalEntityId { get; set; }
    public Guid? ScopeBusinessUnitId { get; set; }
    public Guid? ScopeBranchId { get; set; }
    public int ViolationCount { get; set; }

    // tính ở service
    /// <summary>Running | Met | Breached | None.</summary>
    public string State { get; set; } = "None";
    public int? RemainingWorkingMinutes { get; set; }
    public int? TotalWorkingMinutes { get; set; }
    public string? CalendarCode { get; set; }
    public string? TimeZoneId { get; set; }
}

public interface ICrmSlaReadService
{
    Task<IReadOnlyList<CrmSlaPolicyDto>> GetPoliciesAsync(CancellationToken ct = default);
    Task<IReadOnlyList<CrmAssignmentPoolDto>> GetPoolsAsync(Guid? businessUnitId, CancellationToken ct = default);
    Task<CrmAssignmentPoolDto?> GetPoolAsync(Guid id, CancellationToken ct = default);
    Task<IReadOnlyList<CrmSlaViolationRowDto>> GetViolationReportAsync(CrmSlaViolationReportQuery query, CancellationToken ct = default);
    Task<CrmLeadSlaDto?> GetLeadSlaAsync(Guid leadId, CancellationToken ct = default);
}

public interface ICrmSlaAdminService
{
    Task<Result<Guid>> SavePolicyAsync(CrmSlaPolicyDto request, CancellationToken ct = default);
    Task<Result<Guid>> SavePoolAsync(Guid? id, CrmAssignmentPoolDto request, CancellationToken ct = default);
    Task<Result<CrmLeadSlaDto>> GetLeadSlaAsync(Guid leadId, CancellationToken ct = default);
}

public class CrmSlaAdminService : ICrmSlaAdminService
{
    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly ICrmSlaReadService _read;
    private readonly IBusinessCalendarService _calendars;

    public CrmSlaAdminService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions, ICrmSlaReadService read,
        IBusinessCalendarService calendars)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
        _read = read;
        _calendars = calendars;
    }

    public async Task<Result<Guid>> SavePolicyAsync(CrmSlaPolicyDto r, CancellationToken ct = default)
    {
        if (!await CanManageAsync(r.BusinessUnitId, ct))
            return Result<Guid>.Fail("FORBIDDEN", "Cấu hình SLA cần quyền crm.sla.manage (chính sách mặc định: phạm vi toàn hệ thống).");
        List<int> warns;
        try
        {
            warns = (r.WarnAtPercents ?? string.Empty).Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Select(int.Parse).ToList();
        }
        catch (FormatException)
        {
            return Result<Guid>.Fail("VALIDATION_ERROR", "Mốc cảnh báo là các số phần trăm, phân tách dấu phẩy (ví dụ 50,80).");
        }

        var policy = await _context.CrmSlaPolicies.FirstOrDefaultAsync(p => p.BusinessUnitId == r.BusinessUnitId && p.PriorityTier == r.PriorityTier, ct);
        try
        {
            if (policy is null)
            {
                policy = new CrmSlaPolicy(r.BusinessUnitId, r.PriorityTier, r.FirstResponseMinutes, warns, r.ReclaimAfterMinutes, _currentUser.UserId);
                if (!r.IsActive) policy.Update(r.FirstResponseMinutes, warns, r.ReclaimAfterMinutes, false, _currentUser.UserId);
                _context.CrmSlaPolicies.Add(policy);
            }
            else
            {
                if (!string.IsNullOrWhiteSpace(r.RowVersion) && Convert.ToBase64String(policy.RowVersion) != r.RowVersion)
                    return Result<Guid>.Fail("CONCURRENCY_CONFLICT", "Chính sách đã bị người khác sửa, vui lòng tải lại.");
                policy.Update(r.FirstResponseMinutes, warns, r.ReclaimAfterMinutes, r.IsActive, _currentUser.UserId);
            }
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result<Guid>.Fail("VALIDATION_ERROR", ex.Message);
        }
        await _context.SaveChangesAsync(ct);
        return Result<Guid>.Ok(policy.Id, "Đã lưu chính sách SLA. Áp dụng cho các lần giao lead tiếp theo.");
    }

    public async Task<Result<Guid>> SavePoolAsync(Guid? id, CrmAssignmentPoolDto r, CancellationToken ct = default)
    {
        if (!await CanManageAsync(r.BusinessUnitId, ct))
            return Result<Guid>.Fail("FORBIDDEN", "Cấu hình nhóm phân bổ cần quyền crm.sla.manage ở khối này.");
        var bu = await _context.BusinessUnits.AsNoTracking().FirstOrDefaultAsync(b => b.Id == r.BusinessUnitId, ct);
        if (bu is null) return Result<Guid>.Fail("VALIDATION_ERROR", "Khối không tồn tại.");
        if (r.BranchId is { } br && !await _context.Branches.AnyAsync(b => b.Id == br && (b.BusinessUnitId == null || b.BusinessUnitId == r.BusinessUnitId), ct))
            return Result<Guid>.Fail("VALIDATION_ERROR", "Chi nhánh không thuộc khối.");

        CrmAssignmentPool? pool;
        try
        {
            if (id is { } pid)
            {
                pool = await _context.CrmAssignmentPools.Include(p => p.Members).FirstOrDefaultAsync(p => p.Id == pid, ct);
                if (pool is null) return Result<Guid>.Fail("NOT_FOUND", "Không tìm thấy nhóm phân bổ.");
                if (pool.BusinessUnitId != r.BusinessUnitId) return Result<Guid>.Fail("VALIDATION_ERROR", "Không đổi khối của nhóm phân bổ.");
                if (!string.IsNullOrWhiteSpace(r.RowVersion) && Convert.ToBase64String(pool.RowVersion) != r.RowVersion)
                    return Result<Guid>.Fail("CONCURRENCY_CONFLICT", "Nhóm phân bổ đã bị người khác sửa, vui lòng tải lại.");
                pool.Update(r.Name, r.BranchId, r.ProgramId, r.WipLimit, r.IsActive, _currentUser.UserId);
            }
            else
            {
                var code = (r.Code ?? string.Empty).Trim().ToUpperInvariant();
                if (await _context.CrmAssignmentPools.AnyAsync(p => p.Code == code, ct))
                    return Result<Guid>.Fail("DUPLICATE_CODE", $"Mã nhóm {code} đã tồn tại.");
                pool = new CrmAssignmentPool(code, r.Name, r.BusinessUnitId, r.BranchId, r.ProgramId, r.WipLimit, _currentUser.UserId);
                _context.CrmAssignmentPools.Add(pool);
            }
        }
        catch (BusinessRuleViolationException ex)
        {
            return Result<Guid>.Fail("VALIDATION_ERROR", ex.Message);
        }

        // Thành viên phải có quyền làm việc với lead trong phạm vi nhóm
        foreach (var m in r.Members.Where(m => m.IsActive))
        {
            var ok = await _permissions.HasPermissionAsync(m.UserId, CrmPermissions.LeadOwn, bu.LegalEntityId, bu.Id, r.BranchId, ct)
                     || await _permissions.HasPermissionAsync(m.UserId, CrmPermissions.LeadEdit, bu.LegalEntityId, bu.Id, r.BranchId, ct);
            if (!ok)
            {
                var name = await _context.Users.AsNoTracking().Where(u => u.Id == m.UserId).Select(u => u.FullName).FirstOrDefaultAsync(ct);
                return Result<Guid>.Fail("VALIDATION_ERROR", $"{name ?? m.UserId.ToString()} không có quyền làm việc với lead trong phạm vi nhóm.");
            }
        }
        pool.ReplaceMembers(r.Members.Select(m => (m.UserId, m.IsActive)));
        try
        {
            await _context.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Result<Guid>.Fail("CONCURRENCY_CONFLICT", "Nhóm phân bổ đã bị người khác sửa, vui lòng tải lại.");
        }
        return Result<Guid>.Ok(pool.Id, "Đã lưu nhóm phân bổ.");
    }

    public async Task<Result<CrmLeadSlaDto>> GetLeadSlaAsync(Guid leadId, CancellationToken ct = default)
    {
        var dto = await _read.GetLeadSlaAsync(leadId, ct);
        if (dto is null) return Result<CrmLeadSlaDto>.Fail("NOT_FOUND", "Không tìm thấy lead hoặc bạn không có quyền xem.");
        var cal = await _calendars.ResolveAsync(dto.ScopeLegalEntityId, dto.ScopeBusinessUnitId, dto.ScopeBranchId, ct);
        dto.CalendarCode = cal.Code;
        dto.TimeZoneId = cal.TimeZone.Id;
        if (dto.SlaDeadlineUtc is { } deadline && dto.AssignedAtUtc is { } assigned)
        {
            dto.TotalWorkingMinutes = (int)Math.Round(BusinessCalendarMath.WorkingMinutesBetween(cal, assigned, deadline));
            var contacted = dto.FirstContactedAtUtc is { } fc && fc >= assigned;
            if (dto.IsSlaBreached) dto.State = "Breached";
            else if (contacted || dto.Status != CrmLeadStatuses.Assigned) dto.State = "Met";
            else
            {
                dto.State = DateTime.UtcNow > deadline ? "Breached" : "Running";
                dto.RemainingWorkingMinutes = (int)Math.Round(BusinessCalendarMath.WorkingMinutesBetween(cal, DateTime.UtcNow, deadline));
            }
        }
        return Result<CrmLeadSlaDto>.Ok(dto);
    }

    private async Task<bool> CanManageAsync(Guid? businessUnitId, CancellationToken ct)
    {
        if (_currentUser.IsAdmin) return true;
        if (_currentUser.UserId is not { } uid) return false;
        if (businessUnitId is { } bu)
        {
            var le = await _context.BusinessUnits.AsNoTracking().Where(b => b.Id == bu).Select(b => (Guid?)b.LegalEntityId).FirstOrDefaultAsync(ct);
            return le is { } l && await _permissions.HasPermissionAsync(uid, CrmSlaPermissions.Manage, l, bu, null, ct);
        }
        return await _permissions.HasGlobalPermissionAsync(uid, CrmSlaPermissions.Manage, ct);
    }
}
