namespace ShdOneErp.Application.Modules.Ta.DTOs;

// ============================================================================================================================
// T36 — tổng hợp công theo nhân viên của một kỳ công: tệp Excel cho HR và API payroll-feed cho lương (TA-DEC-08, spec §7).
// Cả hai dựng từ CÙNG một TaPayrollFeedDto nên con số giống hệt nhau.
// ============================================================================================================================

/// <summary>Kỳ công được tổng hợp (dòng đầu của <c>sp_Ta_Timecard_PeriodSummary_Get</c>).</summary>
public class TaPayrollFeedPeriodDto
{
    public Guid PeriodId { get; set; }
    public string PeriodCode { get; set; } = string.Empty;
    public Guid LegalEntityId { get; set; }
    public string LegalEntityName { get; set; } = string.Empty;
    public DateTime FromDate { get; set; }
    public DateTime ToDate { get; set; }
    /// <summary>Open | EmployeeConfirming | ManagerApproving | Locked.</summary>
    public string Status { get; set; } = string.Empty;
    public DateTime? LockedAtUtc { get; set; }
}

/// <summary>
/// Các con số của một nhân viên (hoặc của dòng tổng) trong kỳ — đều là GIÁ TRỊ HIỆU LỰC (sửa tay đang hiệu lực ?? giá trị engine,
/// qua <c>fn_Ta_Timecard_DayEffective</c>). Công tính theo ngày công (3 chữ số thập phân), thời lượng tính theo phút.
/// </summary>
public class TaPayrollFeedAmountsDto
{
    /// <summary>Số ngày công đã tính của nhân viên trong kỳ (dòng ngày không bị xoá mềm).</summary>
    public int DayCount { get; set; }
    /// <summary>Công làm việc (ngày lễ không sinh công làm việc).</summary>
    public decimal WorkingCardCount { get; set; }
    /// <summary>
    /// Giờ làm việc thường được trả (phút): phút làm trong giờ ca (NonOT) CHỈ của ngày bắt buộc không phải lễ. Đi làm ngày lễ / ngày
    /// không bắt buộc không cộng vào đây — chỉ được trả qua OT đã duyệt (Q-HOL-1 / A24).
    /// </summary>
    public int NormalWorkingMinutes { get; set; }
    public decimal LeavePaidCardCount { get; set; }
    public decimal LeaveUnpaidCardCount { get; set; }
    public decimal LeaveSocialInsuranceCardCount { get; set; }
    public decimal MissionCardCount { get; set; }
    public decimal AbsentCardCount { get; set; }
    /// <summary>Công lễ — cột riêng, không giảm khi đi làm ngày lễ (Q-HOL-1 / A5), và nằm trong <see cref="RecognizedCardCount"/> (Q-HOL-3).</summary>
    public decimal HolidayCardCount { get; set; }
    /// <summary>Công được hưởng = làm việc + phép có lương + công tác + công lễ.</summary>
    public decimal RecognizedCardCount { get; set; }
    /// <summary>Tổng phút OT trả lương (Σ các mức) — KHÔNG gồm OT nghỉ bù (Q-COMP-1 / A4).</summary>
    public int PayableOtMinutes { get; set; }
    /// <summary>Phút OT làm để nghỉ bù (phút làm thực tế; sổ nghỉ bù quy đổi theo hệ số) — cột riêng, không trả lương.</summary>
    public int OtCompOffMinutes { get; set; }
    public int LateMinutes { get; set; }
    public int EarlyMinutes { get; set; }
    /// <summary>Giờ đêm được trả (phút): giờ đêm trong giờ ca của ngày bắt buộc không phải lễ + giờ đêm trong OT đã duyệt.</summary>
    public int NightMinutes { get; set; }
    /// <summary>Phút OT trả lương theo từng (mức, hệ số); hệ số <c>null</c> = bộ hệ số OT của ca không có dòng cho mức đó.</summary>
    public List<TaPayrollFeedOtDto> Ot { get; set; } = new();
}

/// <summary>Một dòng nhân viên của tổng hợp công.</summary>
public class TaPayrollFeedEmployeeDto : TaPayrollFeedAmountsDto
{
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string EmployeeName { get; set; } = string.Empty;
    public string? OrgUnitName { get; set; }
    public string? JobTitle { get; set; }
}

/// <summary>Phút OT trả lương ở một mức (<c>Ot1..Ot10</c>) với hệ số (%) của mức đó trong bộ hệ số OT của ca.</summary>
public class TaPayrollFeedOtDto
{
    public int OtIndex { get; set; }
    public decimal? RatePercent { get; set; }
    public int Minutes { get; set; }
}

/// <summary>Một cột OT của bảng phẳng: các cặp (mức, hệ số) có phát sinh trong kỳ, theo mức rồi hệ số.</summary>
public class TaPayrollFeedOtColumnDto
{
    public int OtIndex { get; set; }
    public decimal? RatePercent { get; set; }
}

/// <summary>
/// Tổng hợp công của một kỳ: bảng phẳng một dòng một nhân viên (Q-EXPORT) + dòng tổng. Nội dung của <c>GET payroll-feed</c>
/// (chỉ kỳ đã khóa) và của tệp Excel <c>GET timecards/export</c>.
/// </summary>
public class TaPayrollFeedDto
{
    public TaPayrollFeedPeriodDto Period { get; set; } = new();
    public List<TaPayrollFeedOtColumnDto> OtColumns { get; set; } = new();
    public List<TaPayrollFeedEmployeeDto> Employees { get; set; } = new();
    public TaPayrollFeedAmountsDto Totals { get; set; } = new();
}

// ---------------------------------------------------------------- Dữ liệu thô từ thủ tục đọc

/// <summary>Kết quả dòng 1 của <c>sp_Ta_Timecard_PeriodSummary_Get</c>: kỳ + người gọi có quyền xuất ở pháp nhân của kỳ không.</summary>
public class TaTimecardSummaryHeaderRow : TaPayrollFeedPeriodDto
{
    public bool CanExport { get; set; }
    /// <summary>Số nhân viên khớp (kể cả khi vượt giới hạn và không có dòng nào được trả).</summary>
    public int EmployeeCount { get; set; }
}

/// <summary>Dòng nhân viên như thủ tục trả (chưa gắn OT).</summary>
public class TaTimecardSummaryEmployeeRow
{
    public Guid EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string EmployeeName { get; set; } = string.Empty;
    public string? OrgUnitName { get; set; }
    public string? JobTitle { get; set; }
    public int DayCount { get; set; }
    public decimal WorkingCardCount { get; set; }
    public int NormalWorkingMinutes { get; set; }
    public decimal LeavePaidCardCount { get; set; }
    public decimal LeaveUnpaidCardCount { get; set; }
    public decimal LeaveSocialInsuranceCardCount { get; set; }
    public decimal MissionCardCount { get; set; }
    public decimal AbsentCardCount { get; set; }
    public decimal HolidayCardCount { get; set; }
    public decimal RecognizedCardCount { get; set; }
    public int PayableOtMinutes { get; set; }
    public int OtCompOffMinutes { get; set; }
    public int LateMinutes { get; set; }
    public int EarlyMinutes { get; set; }
    public int NightMinutes { get; set; }
}

/// <summary>Phút OT trả lương của một nhân viên ở một (mức, hệ số).</summary>
public class TaTimecardSummaryOtRow
{
    public Guid EmployeeId { get; set; }
    public int OtIndex { get; set; }
    public decimal? RatePercent { get; set; }
    public int Minutes { get; set; }
}

/// <summary>Toàn bộ kết quả của thủ tục; <c>null</c> ở tầng đọc = kỳ không tồn tại.</summary>
public sealed record TaTimecardSummaryData(
    TaTimecardSummaryHeaderRow Header,
    IReadOnlyList<TaTimecardSummaryEmployeeRow> Employees,
    IReadOnlyList<TaTimecardSummaryOtRow> Ot);
