using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Identity.Accounts;
using ShdOneErp.Domain.Common;

namespace ShdOneErp.Application.Modules.Hrm.Accounts;

/// <summary>Tài khoản đăng nhập + email công việc trên hồ sơ nhân sự (kiểm quyền HRM theo pháp nhân của hồ sơ).</summary>
public interface IEmployeeAccountService
{
    Task<Result<EmployeeAccountInfoDto>> GetAsync(Guid employeeId, CancellationToken ct = default);
    Task<Result<EmployeeAccountInfoDto>> SetWorkEmailAsync(Guid employeeId, SetWorkEmailRequest request, CancellationToken ct = default);
    Task<Result<EmployeeAccountInfoDto>> SetWorkPhoneAsync(Guid employeeId, SetWorkPhoneRequest request, CancellationToken ct = default);
}

public class EmployeeAccountService : IEmployeeAccountService
{
    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly IUserAccountReadService _read;
    private readonly IEmployeeAccountLinkService _links;

    public EmployeeAccountService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions,
        IUserAccountReadService read, IEmployeeAccountLinkService links)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
        _read = read;
        _links = links;
    }

    public async Task<Result<EmployeeAccountInfoDto>> GetAsync(Guid employeeId, CancellationToken ct = default)
    {
        var info = await _read.GetEmployeeAccountInfoAsync(employeeId, ct);
        if (info is null) return Result<EmployeeAccountInfoDto>.Fail("NOT_FOUND", "Không tìm thấy hồ sơ nhân sự.");
        if (!await CanAtAsync("hrm.employee.view", info.LegalEntityId, ct))
            return Result<EmployeeAccountInfoDto>.Fail("FORBIDDEN", "Bạn không có quyền xem hồ sơ nhân sự thuộc pháp nhân này.");
        return Result<EmployeeAccountInfoDto>.Ok(info);
    }

    public async Task<Result<EmployeeAccountInfoDto>> SetWorkEmailAsync(Guid employeeId, SetWorkEmailRequest request, CancellationToken ct = default)
    {
        var legalEntityId = await _context.Employees.Where(e => e.Id == employeeId && !e.IsDeleted).Select(e => (Guid?)e.LegalEntityId).FirstOrDefaultAsync(ct);
        if (legalEntityId is null) return Result<EmployeeAccountInfoDto>.Fail("NOT_FOUND", "Không tìm thấy hồ sơ nhân sự.");
        if (!await CanAtAsync("hrm.employee.edit", legalEntityId.Value, ct))
            return Result<EmployeeAccountInfoDto>.Fail("FORBIDDEN", "Bạn không có quyền sửa hồ sơ nhân sự thuộc pháp nhân này.");

        var saved = await _links.SetWorkEmailAsync(employeeId, request.WorkEmail, ct);
        if (!saved.Success) return Result<EmployeeAccountInfoDto>.Fail(saved.ErrorCode!, saved.Message!);
        var info = await _read.GetEmployeeAccountInfoAsync(employeeId, ct);
        return Result<EmployeeAccountInfoDto>.Ok(info!, saved.Message);
    }

    public async Task<Result<EmployeeAccountInfoDto>> SetWorkPhoneAsync(Guid employeeId, SetWorkPhoneRequest request, CancellationToken ct = default)
    {
        var employee = await _context.Employees.FirstOrDefaultAsync(e => e.Id == employeeId && !e.IsDeleted, ct);
        if (employee is null) return Result<EmployeeAccountInfoDto>.Fail("NOT_FOUND", "Không tìm thấy hồ sơ nhân sự.");
        if (!await CanAtAsync("hrm.employee.edit", employee.LegalEntityId, ct))
            return Result<EmployeeAccountInfoDto>.Fail("FORBIDDEN", "Bạn không có quyền sửa hồ sơ nhân sự thuộc pháp nhân này.");

        try { employee.SetWorkPhone(request.WorkPhone); }
        catch (BusinessRuleViolationException ex) { return Result<EmployeeAccountInfoDto>.Fail(ex.Code ?? "INVALID_WORK_PHONE", ex.Message); }
        await _context.SaveChangesAsync(ct);
        var info = await _read.GetEmployeeAccountInfoAsync(employeeId, ct);
        return Result<EmployeeAccountInfoDto>.Ok(info!, "Đã cập nhật số điện thoại công việc.");
    }

    private async Task<bool> CanAtAsync(string permission, Guid legalEntityId, CancellationToken ct) =>
        _currentUser.UserId.HasValue && await _permissions.HasPermissionAsync(_currentUser.UserId.Value, permission, legalEntityId, cancellationToken: ct);
}
