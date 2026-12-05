using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Domain.Common;

namespace ShdOneErp.Application.Modules.Hrm.Accounts;

/// <summary>
/// HRM sở hữu Hrm_Employees.UserId / WorkEmail. Identity gắn tài khoản với hồ sơ qua interface này
/// (không ghi thẳng DbSet của HRM).
/// </summary>
public interface IEmployeeAccountLinkService
{
    /// <summary>Gắn hồ sơ (chưa xóa, chưa nghỉ, chưa gắn tài khoản khác) với user. Không SaveChanges.</summary>
    Task<Result> LinkAsync(Guid employeeId, Guid userId, CancellationToken ct = default);
    /// <summary>Bỏ gắn. Không SaveChanges.</summary>
    Task<Result> UnlinkAsync(Guid employeeId, CancellationToken ct = default);
    /// <summary>Đặt email công việc (không trùng hồ sơ khác đang làm việc). Có SaveChanges.</summary>
    Task<Result> SetWorkEmailAsync(Guid employeeId, string? workEmail, CancellationToken ct = default);
    Task<IReadOnlyList<Guid>> GetLinkedEmployeeIdsAsync(Guid userId, CancellationToken ct = default);
}

public class EmployeeAccountLinkService : IEmployeeAccountLinkService
{
    public const string ResignedStatus = "Resigned";
    private readonly IShdOneErpDbContext _context;

    public EmployeeAccountLinkService(IShdOneErpDbContext context) => _context = context;

    public async Task<Result> LinkAsync(Guid employeeId, Guid userId, CancellationToken ct = default)
    {
        var employee = await _context.Employees.FirstOrDefaultAsync(e => e.Id == employeeId, ct);
        if (employee is null || employee.IsDeleted)
            return Result.Fail("NOT_FOUND", "Không tìm thấy hồ sơ nhân sự.");
        if (employee.UserId == userId)
            return Result.Ok();
        if (employee.Status == ResignedStatus)
            return Result.Fail("EMPLOYEE_RESIGNED", $"Hồ sơ {employee.EmployeeCode} đã nghỉ việc — không gắn tài khoản.");
        if (employee.UserId.HasValue)
            return Result.Fail("EMPLOYEE_ALREADY_LINKED", $"Hồ sơ {employee.EmployeeCode} đã gắn với một tài khoản khác. Bỏ gắn ở tài khoản đó trước.");
        employee.LinkUser(userId);
        return Result.Ok();
    }

    public async Task<Result> UnlinkAsync(Guid employeeId, CancellationToken ct = default)
    {
        var employee = await _context.Employees.FirstOrDefaultAsync(e => e.Id == employeeId, ct);
        if (employee is null)
            return Result.Fail("NOT_FOUND", "Không tìm thấy hồ sơ nhân sự.");
        employee.LinkUser(null);
        return Result.Ok();
    }

    public async Task<Result> SetWorkEmailAsync(Guid employeeId, string? workEmail, CancellationToken ct = default)
    {
        var employee = await _context.Employees.FirstOrDefaultAsync(e => e.Id == employeeId && !e.IsDeleted, ct);
        if (employee is null)
            return Result.Fail("NOT_FOUND", "Không tìm thấy hồ sơ nhân sự.");
        try { employee.SetWorkEmail(workEmail); }
        catch (BusinessRuleViolationException ex) { return Result.Fail(ex.Code ?? "INVALID_WORK_EMAIL", ex.Message); }

        if (employee.WorkEmail is { } email)
        {
            var taken = await _context.Employees.AnyAsync(e => e.Id != employeeId && !e.IsDeleted && e.Status != ResignedStatus
                && e.WorkEmail == email, ct);
            if (taken)
                return Result.Fail("WORK_EMAIL_IN_USE", $"Email công việc {email} đã thuộc hồ sơ nhân sự khác đang làm việc.");
        }
        await _context.SaveChangesAsync(ct);
        return Result.Ok("Đã cập nhật email công việc.");
    }

    public async Task<IReadOnlyList<Guid>> GetLinkedEmployeeIdsAsync(Guid userId, CancellationToken ct = default) =>
        await _context.Employees.Where(e => e.UserId == userId && !e.IsDeleted).Select(e => e.Id).ToListAsync(ct);
}
