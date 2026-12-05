using System.Reflection;
using ShdOneErp.Domain.Common;

namespace ShdOneErp.Domain.Entities.Ta;

/// <summary>Nguồn kích hoạt một lần tính công (CK_Ta_CalcRuns_Trigger).</summary>
public static class TaCalcTriggers
{
    public const string Nightly = "Nightly";
    public const string RequestApproved = "RequestApproved";
    public const string LogChanged = "LogChanged";
    public const string Manual = "Manual";

    public static readonly IReadOnlyList<string> All = new[] { Nightly, RequestApproved, LogChanged, Manual };
}

/// <summary>Trạng thái một lần tính công (CK_Ta_CalcRuns_Status).</summary>
public static class TaCalcRunStatuses
{
    public const string Queued = "Queued";
    public const string Running = "Running";
    public const string Succeeded = "Succeeded";
    public const string Failed = "Failed";
    public const string Skipped = "Skipped";
}

/// <summary>
/// Giá trị <c>CalculationStatus</c> của một ngày công (cột không có CHECK; tối đa 30 ký tự). NULL = ngày tính bình thường.
/// </summary>
public static class TaCalculationStatuses
{
    public const string BeforeJoinedDate = "BeforeJoinedDate";
    public const string AfterStoppedDate = "AfterStoppedDate";
    public const string NoSchedule = "NoSchedule";
    public const string InvalidPeriodBalance = "InvalidPeriodBalance";
    public const string MissingIn = "MissingIn";
    public const string MissingOut = "MissingOut";
    public const string NeedsExplanation = "NeedsExplanation";
    public const string Exempt = "Exempt";

    /// <summary>Nhân viên không còn hiệu lực ở ngày đó: ngày công không được tạo; nếu đã có thì xoá mềm (spec §5.2).</summary>
    public static bool IsNotEffective(string? status) => status is BeforeJoinedDate or AfterStoppedDate;
}

/// <summary>
/// Toàn bộ giá trị engine tính ra cho một ngày công và được lưu ở <c>Ta_TimecardDays</c> (tên thuộc tính = tên cột).
/// <see cref="TaTimecardDay"/> có đúng các thuộc tính này; thêm một cột engine = thêm ở cả hai nơi (TaTimecardDayTests canh).
/// </summary>
public record TaTimecardDayValues
{
    // Ngữ cảnh
    public Guid LegalEntityId { get; init; }
    public Guid? PeriodId { get; init; }
    public Guid? OrgUnitId { get; init; }
    public Guid? BranchId { get; init; }
    public Guid? DailyPatternId { get; init; }
    public Guid? ShiftId { get; init; }
    public string? ShiftName { get; init; }
    public string DayType { get; init; } = "Workday";
    public string? HolidayName { get; init; }

    // Log
    public DateTime? FirstIn { get; init; }
    public DateTime? LastOut { get; init; }
    public string? LogPairsJson { get; init; }

    // Thời gian (phút)
    public int RequiredMinutes { get; init; }
    public int RawLogMinutes { get; init; }
    public int WorkingMinutes { get; init; }
    public int NonOtMinutes { get; init; }
    public int LeaveMinutes { get; init; }
    public int PaidLeaveMinutes { get; init; }
    public int UnpaidLeaveMinutes { get; init; }
    public int SocialInsuranceLeaveMinutes { get; init; }
    public int MissionMinutes { get; init; }
    public int AbsentMinutes { get; init; }
    public int TotalMinutesForCardCount { get; init; }
    public int NightMinutes { get; init; }
    public int NightNonOtMinutes { get; init; }
    public int RealLateMinutes { get; init; }
    public int CalculatedLateMinutes { get; init; }
    public int RealEarlyMinutes { get; init; }
    public int CalculatedEarlyMinutes { get; init; }

    // OT (phút) — đủ 10 mức (D5)
    public int OtRealMinutes { get; init; }
    public int OtApprovedMinutes { get; init; }
    public int Ot1Minutes { get; init; }
    public int Ot2Minutes { get; init; }
    public int Ot3Minutes { get; init; }
    public int Ot4Minutes { get; init; }
    public int Ot5Minutes { get; init; }
    public int Ot6Minutes { get; init; }
    public int Ot7Minutes { get; init; }
    public int Ot8Minutes { get; init; }
    public int Ot9Minutes { get; init; }
    public int Ot10Minutes { get; init; }
    public int OtCompOffMinutes { get; init; }

    // Công
    public decimal ShiftCardCount { get; init; }
    public decimal WorkingCardCount { get; init; }
    public decimal LeavePaidCardCount { get; init; }
    public decimal LeaveUnpaidCardCount { get; init; }
    public decimal LeaveSocialInsuranceCardCount { get; init; }
    public decimal MissionCardCount { get; init; }
    public decimal AbsentCardCount { get; init; }
    /// <summary>Công lễ (T15, migration 0133): công của ca trên ngày lễ có ca; đã gồm trong <see cref="RecognizedCardCount"/>.</summary>
    public decimal HolidayCardCount { get; init; }
    public decimal RecognizedCardCount { get; init; }

    // Trạng thái
    public string? CalculationStatus { get; init; }
    public string? DebugNote { get; init; }
    public bool HasOverlapConflict { get; init; }
    public bool HasOutOfZoneLog { get; init; }
}

/// <summary>
/// Kết quả công của một nhân viên trong một ngày (<c>Ta_TimecardDays</c>, khóa duy nhất EmployeeId + WorkDate).
/// Chỉ dịch vụ tính công ghi các giá trị engine; <see cref="HasOverride"/> và bảng sửa tay thuộc tính năng sửa tay (D11),
/// tính lại không bao giờ đụng tới.
/// </summary>
public class TaTimecardDay : BaseEntity
{
    public Guid EmployeeId { get; private set; }
    public DateOnly WorkDate { get; private set; }

    // ---- Giá trị engine: cùng tên, cùng kiểu với TaTimecardDayValues (kiểm ở TaTimecardDayTests) ----

    // Ngữ cảnh
    public Guid LegalEntityId { get; private set; }
    public Guid? PeriodId { get; private set; }
    public Guid? OrgUnitId { get; private set; }
    public Guid? BranchId { get; private set; }
    public Guid? DailyPatternId { get; private set; }
    public Guid? ShiftId { get; private set; }
    public string? ShiftName { get; private set; }
    public string DayType { get; private set; } = "Workday";
    public string? HolidayName { get; private set; }

    // Log
    public DateTime? FirstIn { get; private set; }
    public DateTime? LastOut { get; private set; }
    public string? LogPairsJson { get; private set; }

    // Thời gian (phút)
    public int RequiredMinutes { get; private set; }
    public int RawLogMinutes { get; private set; }
    public int WorkingMinutes { get; private set; }
    public int NonOtMinutes { get; private set; }
    public int LeaveMinutes { get; private set; }
    public int PaidLeaveMinutes { get; private set; }
    public int UnpaidLeaveMinutes { get; private set; }
    public int SocialInsuranceLeaveMinutes { get; private set; }
    public int MissionMinutes { get; private set; }
    public int AbsentMinutes { get; private set; }
    public int TotalMinutesForCardCount { get; private set; }
    public int NightMinutes { get; private set; }
    public int NightNonOtMinutes { get; private set; }
    public int RealLateMinutes { get; private set; }
    public int CalculatedLateMinutes { get; private set; }
    public int RealEarlyMinutes { get; private set; }
    public int CalculatedEarlyMinutes { get; private set; }

    // OT (phút) — đủ 10 mức (D5)
    public int OtRealMinutes { get; private set; }
    public int OtApprovedMinutes { get; private set; }
    public int Ot1Minutes { get; private set; }
    public int Ot2Minutes { get; private set; }
    public int Ot3Minutes { get; private set; }
    public int Ot4Minutes { get; private set; }
    public int Ot5Minutes { get; private set; }
    public int Ot6Minutes { get; private set; }
    public int Ot7Minutes { get; private set; }
    public int Ot8Minutes { get; private set; }
    public int Ot9Minutes { get; private set; }
    public int Ot10Minutes { get; private set; }
    public int OtCompOffMinutes { get; private set; }

    // Công
    public decimal ShiftCardCount { get; private set; }
    public decimal WorkingCardCount { get; private set; }
    public decimal LeavePaidCardCount { get; private set; }
    public decimal LeaveUnpaidCardCount { get; private set; }
    public decimal LeaveSocialInsuranceCardCount { get; private set; }
    public decimal MissionCardCount { get; private set; }
    public decimal AbsentCardCount { get; private set; }
    public decimal HolidayCardCount { get; private set; }
    public decimal RecognizedCardCount { get; private set; }

    // Trạng thái
    public string? CalculationStatus { get; private set; }
    public string? DebugNote { get; private set; }
    public bool HasOverlapConflict { get; private set; }
    public bool HasOutOfZoneLog { get; private set; }

    // ---- Thuộc về Application, engine không trả ----
    public bool HasOverride { get; private set; }
    public bool IsDeleted { get; private set; }
    public Guid? CalcRunId { get; private set; }
    public DateTime? CalculatedAtUtc { get; private set; }

    private TaTimecardDay() { }

    public TaTimecardDay(Guid employeeId, DateOnly workDate, TaTimecardDayValues values, Guid calcRunId, DateTime calculatedAtUtc)
    {
        if (employeeId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_EMPLOYEE_REQUIRED", "Ngày công phải thuộc về một nhân viên.");
        if (values.LegalEntityId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_LEGAL_ENTITY_REQUIRED", "Ngày công phải thuộc về một pháp nhân.");
        EmployeeId = employeeId;
        WorkDate = workDate;
        CopyValues(values);
        CalcRunId = calcRunId;
        CalculatedAtUtc = calculatedAtUtc;
    }

    /// <summary>
    /// Ghi kết quả engine lên dòng đã có (cùng Id) và hồi sinh dòng đã xoá mềm. Trả <c>false</c> và KHÔNG đổi gì khi kết quả
    /// giống hệt và dòng đang hiệu lực — nhờ vậy tính lại không làm đổi RowVersion.
    /// </summary>
    public bool ApplyCalculation(TaTimecardDayValues values, Guid calcRunId, DateTime calculatedAtUtc)
    {
        var changed = CopyValues(values);
        if (!changed && !IsDeleted) return false;
        IsDeleted = false;
        Touch(calcRunId, calculatedAtUtc);
        return true;
    }

    /// <summary>Nhân viên không còn hiệu lực ở ngày này: xoá mềm, giữ nguyên giá trị và dữ liệu sửa tay. Trả <c>false</c> nếu đã xoá.</summary>
    public bool SoftDelete(Guid calcRunId, DateTime calculatedAtUtc)
    {
        if (IsDeleted) return false;
        IsDeleted = true;
        Touch(calcRunId, calculatedAtUtc);
        return true;
    }

    /// <summary>
    /// Tính năng sửa tay (T32) vừa thêm / thay / gỡ một sửa tay của ngày: ghi lại cờ <see cref="HasOverride"/> (còn sửa tay đang hiệu
    /// lực hay không) và đánh dấu dòng đã đổi — nhờ vậy RowVersion của ngày đổi sau MỖI lần sửa tay, người khác đang mở ngày cũ bị
    /// từ chối (409). Giá trị engine không đổi.
    /// </summary>
    public void RecordOverrideChange(bool hasActiveOverride)
    {
        HasOverride = hasActiveOverride;
        MarkUpdated();
    }

    /// <summary>Cặp (thuộc tính của <see cref="TaTimecardDayValues"/>, thuộc tính cùng tên của entity) — mỗi cột engine một cặp.</summary>
    private static readonly (PropertyInfo Source, PropertyInfo Target)[] ValueColumns =
        typeof(TaTimecardDayValues).GetProperties(BindingFlags.Public | BindingFlags.Instance)
            .Where(p => p.DeclaringType == typeof(TaTimecardDayValues))
            .Select(p => (p, typeof(TaTimecardDay).GetProperty(p.Name)
                             ?? throw new InvalidOperationException($"TaTimecardDay thiếu thuộc tính '{p.Name}' của TaTimecardDayValues.")))
            .ToArray();

    /// <summary>Chép từng giá trị engine sang entity; chỉ gán cột thật sự khác (để EF chỉ UPDATE khi có thay đổi). Trả true nếu có cột đổi.</summary>
    private bool CopyValues(TaTimecardDayValues values)
    {
        var changed = false;
        foreach (var (source, target) in ValueColumns)
        {
            var value = source.GetValue(values);
            if (Equals(target.GetValue(this), value)) continue;
            target.SetValue(this, value);
            changed = true;
        }
        return changed;
    }

    private void Touch(Guid calcRunId, DateTime calculatedAtUtc)
    {
        CalcRunId = calcRunId;
        CalculatedAtUtc = calculatedAtUtc;
        MarkUpdated();
    }
}

/// <summary>Một lần chạy tính công (<c>Ta_CalcRuns</c>): ai kích hoạt, phạm vi, số lượng, thời gian và lỗi nếu có.</summary>
public class TaCalcRun
{
    public Guid Id { get; private set; } = Guid.NewGuid();
    public string Trigger { get; private set; } = TaCalcTriggers.Manual;
    public Guid LegalEntityId { get; private set; }
    public DateOnly FromDate { get; private set; }
    public DateOnly ToDate { get; private set; }
    public int EmployeeCount { get; private set; }
    public int DayRowCount { get; private set; }
    public string Status { get; private set; } = TaCalcRunStatuses.Queued;
    public DateTime? StartedAtUtc { get; private set; }
    public DateTime? FinishedAtUtc { get; private set; }
    public int? DurationMs { get; private set; }
    public string? ErrorJson { get; private set; }
    public string? ParametersJson { get; private set; }
    public Guid? RequestedByUserId { get; private set; }
    public DateTime CreatedAtUtc { get; private set; } = DateTime.UtcNow;

    private TaCalcRun() { }

    /// <summary>Tạo một lần chạy bắt đầu ngay (trạng thái Running).</summary>
    public static TaCalcRun Start(string trigger, Guid legalEntityId, DateOnly fromDate, DateOnly toDate, Guid? requestedByUserId,
        string? parametersJson, DateTime startedAtUtc)
    {
        if (!TaCalcTriggers.All.Contains(trigger))
            throw new BusinessRuleViolationException("TA_INVALID_CALC_TRIGGER", "Nguồn kích hoạt tính công không hợp lệ.");
        if (legalEntityId == Guid.Empty)
            throw new BusinessRuleViolationException("TA_LEGAL_ENTITY_REQUIRED", "Lần tính công phải thuộc về một pháp nhân.");
        if (toDate < fromDate)
            throw new BusinessRuleViolationException("TA_INVALID_CALC_RANGE", "Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.");
        return new TaCalcRun
        {
            Trigger = trigger,
            LegalEntityId = legalEntityId,
            FromDate = fromDate,
            ToDate = toDate,
            RequestedByUserId = requestedByUserId,
            ParametersJson = parametersJson,
            Status = TaCalcRunStatuses.Running,
            StartedAtUtc = startedAtUtc,
        };
    }

    /// <summary>
    /// Đưa một lần chạy vào hàng đợi (trạng thái Queued) để worker nền xử lý (T17). <paramref name="requestedByUserId"/> = null:
    /// lần chạy hệ thống (đêm, sự kiện) — chạy dưới tài khoản dịch vụ tính công (A19). <paramref name="id"/>: Id cố định do người gọi
    /// tính ra (lần chạy theo sự kiện, T20 — xếp hàng lại cùng sự kiện không tạo lần chạy thứ hai); null = Id mới.
    /// </summary>
    public static TaCalcRun Queue(string trigger, Guid legalEntityId, DateOnly fromDate, DateOnly toDate, Guid? requestedByUserId,
        string? parametersJson, DateTime createdAtUtc, Guid? id = null)
    {
        var run = Start(trigger, legalEntityId, fromDate, toDate, requestedByUserId, parametersJson, createdAtUtc);
        if (id is { } fixedId && fixedId != Guid.Empty) run.Id = fixedId;
        run.Status = TaCalcRunStatuses.Queued;
        run.StartedAtUtc = null;
        run.CreatedAtUtc = createdAtUtc;
        return run;
    }

    /// <summary>Worker nhận lần chạy đang chờ (Queued → Running). Lần chạy không ở trạng thái chờ thì không nhận được lần nữa.</summary>
    public void Claim(DateTime startedAtUtc)
    {
        if (Status != TaCalcRunStatuses.Queued)
            throw new BusinessRuleViolationException("TA_CALC_RUN_NOT_QUEUED", "Lần tính công này không còn ở trạng thái chờ.");
        Status = TaCalcRunStatuses.Running;
        StartedAtUtc = startedAtUtc;
    }

    /// <summary>Tiến độ sau mỗi lô đã lưu: TỔNG số nhân viên / ngày công đã ghi tới lúc này (giá trị tuyệt đối, gọi lại vẫn đúng).</summary>
    public void ReportProgress(int employeeCount, int dayRowCount)
    {
        if (Status != TaCalcRunStatuses.Running)
            throw new BusinessRuleViolationException("TA_CALC_RUN_NOT_RUNNING", "Lần tính công này đã kết thúc.");
        EmployeeCount = Math.Max(0, employeeCount);
        DayRowCount = Math.Max(0, dayRowCount);
    }

    public void Succeed(int employeeCount, int dayRowCount, DateTime finishedAtUtc, int durationMs)
    {
        EmployeeCount = employeeCount;
        DayRowCount = dayRowCount;
        Finish(TaCalcRunStatuses.Succeeded, finishedAtUtc, durationMs);
    }

    /// <summary>Kết thúc thành công, giữ số lượng đã ghi qua <see cref="ReportProgress"/>.</summary>
    public void Succeed(DateTime finishedAtUtc, int durationMs) => Finish(TaCalcRunStatuses.Succeeded, finishedAtUtc, durationMs);

    public void Fail(string errorJson, DateTime finishedAtUtc, int durationMs)
    {
        ErrorJson = errorJson;
        Finish(TaCalcRunStatuses.Failed, finishedAtUtc, durationMs);
    }

    /// <summary>
    /// Kết thúc mà không ghi ngày công nào vì mọi ngày cần tính thuộc kỳ công đã khóa (spec §5.1, T31); <paramref name="noteJson"/> cùng
    /// dạng với ErrorJson (<c>code</c>, <c>message</c>) để danh sách lần chạy nói được lý do. Giữ số lượng đã ghi qua <see cref="ReportProgress"/>.
    /// </summary>
    public void Skip(string noteJson, DateTime finishedAtUtc, int durationMs)
    {
        ErrorJson = noteJson;
        Finish(TaCalcRunStatuses.Skipped, finishedAtUtc, durationMs);
    }

    private void Finish(string status, DateTime finishedAtUtc, int durationMs)
    {
        if (Status != TaCalcRunStatuses.Running)
            throw new BusinessRuleViolationException("TA_CALC_RUN_NOT_RUNNING", "Lần tính công này đã kết thúc.");
        Status = status;
        FinishedAtUtc = finishedAtUtc;
        DurationMs = Math.Max(0, durationMs);
    }
}
