using ShdOneErp.Application.Common.Models;

namespace ShdOneErp.Application.Modules.Hrm.Accounts;

/// <summary>
/// Thẻ liên hệ nhanh (PO 27/11/2026): mọi người trong SHD đã đăng nhập xem được, CHỈ thông tin công việc
/// (mã, tên, chức danh, đơn vị, pháp nhân, email + SĐT công việc). Không có thông tin cá nhân trong lý lịch.
/// </summary>
public class EmployeeContactCardDto
{
    public Guid? EmployeeId { get; set; }
    public string? EmployeeCode { get; set; }
    public string FullName { get; set; } = string.Empty;
    public string? PositionName { get; set; }
    public string? DepartmentName { get; set; }
    public string? LegalEntityName { get; set; }
    public string? WorkEmail { get; set; }
    public string? WorkPhone { get; set; }
    public string? EmployeeStatus { get; set; }
    /// <summary>Tài khoản không gắn hồ sơ nhân sự (vd. quản trị hệ thống): chỉ có tên + email tài khoản.</summary>
    public bool IsAccountOnly { get; set; }
}

public interface IEmployeeContactCardService
{
    Task<Result<EmployeeContactCardDto>> GetByEmployeeAsync(Guid employeeId, CancellationToken ct = default);
    Task<Result<EmployeeContactCardDto>> GetByUserAsync(Guid userId, CancellationToken ct = default);
}
