using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Ta;

/// <summary>
/// Hồ sơ chấm công của một nhân viên (spec §3.3, bảng Ta_EmployeeTimeProfiles): mã trên máy chấm công, quyền
/// check-in web / mobile, miễn chấm công. Mỗi nhân viên tối đa một dòng; chưa có dòng = chưa có mã,
/// không được check-in web / mobile, không miễn chấm công.
/// </summary>
public class TaEmployeeTimeProfile : BaseEntity
{
    public const int AttendanceCodeMaxLength = 50;

    public Guid EmployeeId { get; private set; }
    /// <summary>Pháp nhân của nhân viên — phạm vi không trùng của <see cref="AttendanceCode"/>.</summary>
    public Guid LegalEntityId { get; private set; }
    /// <summary>Mã của nhân viên trên máy chấm công; null = chưa khai báo.</summary>
    public string? AttendanceCode { get; private set; }
    public bool MobileCheckInAllowed { get; private set; }
    public bool WebCheckInAllowed { get; private set; }
    public bool IsAttendanceExempt { get; private set; }
    public Guid? CreatedByUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }

    private TaEmployeeTimeProfile() { }

    public TaEmployeeTimeProfile(Guid employeeId, Guid legalEntityId, string? attendanceCode,
        bool mobileCheckInAllowed, bool webCheckInAllowed, bool isAttendanceExempt, Guid? userId)
    {
        if (employeeId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_EMPLOYEE_REQUIRED", "Phải chọn nhân viên.");
        EmployeeId = employeeId;
        CreatedByUserId = userId;
        Apply(legalEntityId, attendanceCode, mobileCheckInAllowed, webCheckInAllowed, isAttendanceExempt);
    }

    /// <param name="legalEntityId">Pháp nhân HIỆN TẠI của nhân viên: hồ sơ đi theo nhân viên khi nhân viên chuyển pháp nhân.</param>
    public void Update(Guid legalEntityId, string? attendanceCode, bool mobileCheckInAllowed, bool webCheckInAllowed,
        bool isAttendanceExempt, Guid? userId)
    {
        Apply(legalEntityId, attendanceCode, mobileCheckInAllowed, webCheckInAllowed, isAttendanceExempt);
        UpdatedByUserId = userId;
        MarkUpdated();
    }

    /// <summary>Mã máy chấm công đã chuẩn hoá: bỏ khoảng trắng hai đầu, chuỗi rỗng = chưa khai báo (null).</summary>
    public static string? NormalizeAttendanceCode(string? attendanceCode)
        => string.IsNullOrWhiteSpace(attendanceCode) ? null : attendanceCode.Trim();

    private void Apply(Guid legalEntityId, string? attendanceCode, bool mobileCheckInAllowed, bool webCheckInAllowed, bool isAttendanceExempt)
    {
        if (legalEntityId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_LEGAL_ENTITY_REQUIRED", "Nhân viên chưa thuộc pháp nhân nào.");
        var code = NormalizeAttendanceCode(attendanceCode);
        if (code is { Length: > AttendanceCodeMaxLength })
            throw new BusinessRuleViolationException("TA_ATTENDANCE_CODE_TOO_LONG", $"Mã chấm công tối đa {AttendanceCodeMaxLength} ký tự.");

        LegalEntityId = legalEntityId;
        AttendanceCode = code;
        MobileCheckInAllowed = mobileCheckInAllowed;
        WebCheckInAllowed = webCheckInAllowed;
        IsAttendanceExempt = isAttendanceExempt;
    }
}
