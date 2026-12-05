using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Ta;

/// <summary>
/// Quỹ phép HR khai báo cho một nhân viên, một loại nghỉ, một năm (spec §3.4, bảng Ta_LeaveEntitlements).
/// <see cref="Month"/> NULL = cấp cho cả năm; 1–12 = cấp theo tháng, chỉ dùng được từ tháng đó trở đi (Q-BAL-3).
/// Mỗi (nhân viên, loại nghỉ, năm, tháng) tối đa một dòng. Số dư = Σ Days − Σ ngày nghỉ đã duyệt của loại nghỉ có trừ quỹ.
/// </summary>
public class TaLeaveEntitlement : BaseEntity
{
    public const int MinYear = 2000;
    public const int MaxYear = 2100;
    public const decimal MaxDays = 366m;
    public const int NoteMaxLength = 500;

    public Guid EmployeeId { get; private set; }
    /// <summary>Pháp nhân của nhân viên lúc khai báo — phạm vi kiểm quyền của dòng.</summary>
    public Guid LegalEntityId { get; private set; }
    public Guid LeaveTypeId { get; private set; }
    public short Year { get; private set; }
    /// <summary>NULL = cả năm.</summary>
    public byte? Month { get; private set; }
    public decimal Days { get; private set; }
    public string? Note { get; private set; }
    public Guid? CreatedByUserId { get; private set; }
    public Guid? UpdatedByUserId { get; private set; }

    private TaLeaveEntitlement() { }

    public TaLeaveEntitlement(Guid employeeId, Guid legalEntityId, Guid leaveTypeId, int year, int? month, decimal days, string? note, Guid? userId)
    {
        if (employeeId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_EMPLOYEE_REQUIRED", "Phải chọn nhân viên.");
        if (legalEntityId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_LEGAL_ENTITY_REQUIRED", "Nhân viên chưa thuộc pháp nhân nào.");
        if (leaveTypeId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_LEAVE_TYPE_REQUIRED", "Phải chọn loại nghỉ.");
        if (year is < MinYear or > MaxYear)
            throw new BusinessRuleViolationException("TA_INVALID_YEAR", $"Năm phải trong khoảng {MinYear}–{MaxYear}.");
        if (month is < 1 or > 12)
            throw new BusinessRuleViolationException("TA_INVALID_MONTH", "Tháng phải từ 1 đến 12, hoặc để trống nếu cấp cho cả năm.");

        EmployeeId = employeeId;
        LegalEntityId = legalEntityId;
        LeaveTypeId = leaveTypeId;
        Year = (short)year;
        Month = (byte?)month;
        CreatedByUserId = userId;
        Apply(days, note);
    }

    /// <summary>Chỉ số ngày và ghi chú đổi được; nhân viên / loại nghỉ / năm / tháng là khóa của dòng.</summary>
    public void Update(decimal days, string? note, Guid? userId)
    {
        Apply(days, note);
        UpdatedByUserId = userId;
        MarkUpdated();
    }

    /// <summary>Lỗi của số ngày (NULL = hợp lệ): 0 … 366, tối đa 2 chữ số thập phân như cột DECIMAL(6,2).</summary>
    public static string? DaysError(decimal days)
    {
        if (days < 0 || days > MaxDays) return $"Số ngày phải từ 0 đến {MaxDays:0}.";
        return decimal.Round(days, 2) != days ? "Số ngày tối đa 2 chữ số thập phân." : null;
    }

    private void Apply(decimal days, string? note)
    {
        if (DaysError(days) is { } error)
            throw new BusinessRuleViolationException("TA_INVALID_ENTITLEMENT_DAYS", error);
        var text = string.IsNullOrWhiteSpace(note) ? null : note.Trim();
        if (text is { Length: > NoteMaxLength })
            throw new BusinessRuleViolationException("TA_NOTE_TOO_LONG", $"Ghi chú tối đa {NoteMaxLength} ký tự.");
        Days = days;
        Note = text;
    }
}
