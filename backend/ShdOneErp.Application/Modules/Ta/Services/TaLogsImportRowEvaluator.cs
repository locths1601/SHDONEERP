using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>Một dòng của tệp log sau khi tách ô: mã chấm công, nội dung ô thời gian và thời gian đọc được (null = không đọc được).</summary>
public sealed record TaLogImportRawRow(int RowNumber, string AttendanceCode, string TimeText, DateTime? LogTime);

/// <summary>
/// Nhân viên của pháp nhân đã chọn, tra theo mã chấm công. Thời gian làm việc lấy như engine tính công:
/// từ ngày bắt đầu sớm nhất tới ngày kết thúc muộn nhất của các quan hệ lao động (<paramref name="LastEnd"/> null = chưa có ngày nghỉ);
/// nhân viên chưa có quan hệ lao động nào thì xét theo trạng thái hồ sơ (<paramref name="IsResigned"/>).
/// </summary>
public sealed record TaLogImportEmployee(
    Guid EmployeeId, string EmployeeCode, string? EmployeeName, string AttendanceCode,
    bool HasEmploymentRows, DateOnly? FirstStart, DateOnly? LastEnd, bool IsResigned);

/// <summary>
/// Xét từng dòng của tệp log (T06) — thuần tính toán, không đọc ghi dữ liệu. Thứ tự xét, dừng ở lỗi đầu tiên:
/// thiếu mã → mã lạ → thiếu / sai thời gian → ngày chưa tới → ngoài thời gian làm việc → trùng log đang có → trùng dòng phía trên;
/// sau đó <see cref="MarkLocked"/> bỏ các dòng thuộc kỳ công đã khóa (T31).
/// Dòng không được nhận chỉ bị bỏ qua; các dòng khác vẫn được nhận.
/// </summary>
public static class TaLogsImportRowEvaluator
{
    public const string DefaultTimeFormat = "dd/MM/yyyy HH:mm";

    /// <param name="employees">Nhân viên của pháp nhân đã chọn có mã chấm công xuất hiện trong tệp.</param>
    /// <param name="existingActiveLogs">Log còn hiệu lực đang có (nhân viên, giờ tới phút).</param>
    /// <param name="today">"Hôm nay" theo giờ địa phương — log của ngày chưa tới bị từ chối như khi HR nhập tay.</param>
    /// <param name="expectedTimeFormat">Định dạng thời gian nêu trong lý do khi không đọc được giờ (tệp và máy đẩy khác nhau).</param>
    public static List<TaLogImportRowDto> Evaluate(
        IReadOnlyList<TaLogImportRawRow> rows,
        IReadOnlyCollection<TaLogImportEmployee> employees,
        IReadOnlySet<(Guid EmployeeId, DateTime LogTime)> existingActiveLogs,
        DateOnly today,
        string expectedTimeFormat = DefaultTimeFormat)
    {
        var byCode = employees.GroupBy(e => e.AttendanceCode, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => g.ToList(), StringComparer.OrdinalIgnoreCase);
        var firstRowOf = new Dictionary<(Guid, DateTime), int>();
        var result = new List<TaLogImportRowDto>(rows.Count);

        foreach (var raw in rows)
        {
            var dto = new TaLogImportRowDto { RowNumber = raw.RowNumber, AttendanceCode = raw.AttendanceCode, TimeText = raw.TimeText };
            result.Add(dto);

            if (raw.AttendanceCode.Length == 0)
            {
                Reject(dto, TaLogImportRowResults.Invalid, "Thiếu mã chấm công.");
                continue;
            }
            var employee = Match(byCode, raw.AttendanceCode);
            if (employee == null)
            {
                Reject(dto, TaLogImportRowResults.UnknownCode,
                    $"Mã chấm công {raw.AttendanceCode} chưa gán cho nhân viên nào của pháp nhân này. Hãy khai báo ở tab Hồ sơ chấm công.");
                continue;
            }
            dto.EmployeeId = employee.EmployeeId;
            dto.EmployeeCode = employee.EmployeeCode;
            dto.EmployeeName = employee.EmployeeName ?? employee.EmployeeCode;

            if (raw.TimeText.Length == 0)
            {
                Reject(dto, TaLogImportRowResults.Invalid, "Thiếu thời gian chấm công.");
                continue;
            }
            if (raw.LogTime == null)
            {
                Reject(dto, TaLogImportRowResults.Invalid, $"Thời gian \"{raw.TimeText}\" không đúng định dạng {expectedTimeFormat}.");
                continue;
            }
            var logTime = TaAttendanceLog.TruncateToMinute(raw.LogTime.Value);
            dto.LogTime = logTime;
            var logDate = DateOnly.FromDateTime(logTime);

            if (logDate > today)
            {
                Reject(dto, TaLogImportRowResults.Invalid, "Ngày chấm công chưa tới.");
                continue;
            }
            var outside = OutsideEmployment(employee, logDate);
            if (outside != null)
            {
                Reject(dto, TaLogImportRowResults.OutsideEmployment, outside);
                continue;
            }

            var key = (employee.EmployeeId, logTime);
            if (existingActiveLogs.Contains(key))
            {
                Reject(dto, TaLogImportRowResults.Duplicate, "Nhân viên đã có log chấm công đúng phút này.");
                continue;
            }
            if (firstRowOf.TryGetValue(key, out var firstRow))
            {
                Reject(dto, TaLogImportRowResults.Duplicate, $"Trùng nhân viên và phút với dòng {firstRow}.");
                continue;
            }
            firstRowOf[key] = raw.RowNumber;
            dto.Result = TaLogImportRowResults.Accepted;
        }
        return result;
    }

    /// <summary>
    /// T31: dòng đã được nhận mà ngày (theo lịch) thuộc một kỳ công đã khóa của <paramref name="legalEntityId"/> chuyển thành
    /// <see cref="TaLogImportRowResults.PeriodLocked"/> — log không được thêm vào kỳ đã khóa; các dòng khác giữ nguyên.
    /// </summary>
    public static void MarkLocked(IEnumerable<TaLogImportRowDto> rows, Guid legalEntityId, IReadOnlyCollection<TaLockedPeriod> locked)
    {
        if (locked.Count == 0) return;
        foreach (var row in rows.Where(r => r.Result == TaLogImportRowResults.Accepted && r.LogTime.HasValue))
        {
            var date = DateOnly.FromDateTime(row.LogTime!.Value);
            if (TaPeriodLock.Covering(locked, legalEntityId, date) is { } period)
                Reject(row, TaLogImportRowResults.PeriodLocked, TaPeriodLock.RowMessage(period, date));
        }
    }

    /// <summary>Khoảng ngày của các dòng đã được nhận (để tra kỳ đã khóa một lần); NULL = không có dòng nào.</summary>
    public static (DateOnly From, DateOnly To)? AcceptedDateRange(IReadOnlyCollection<TaLogImportRowDto> rows)
    {
        var dates = rows.Where(r => r.Result == TaLogImportRowResults.Accepted && r.LogTime.HasValue)
            .Select(r => DateOnly.FromDateTime(r.LogTime!.Value)).ToList();
        return dates.Count == 0 ? null : (dates.Min(), dates.Max());
    }

    private static void Reject(TaLogImportRowDto dto, string result, string message)
    {
        dto.Result = result;
        dto.Message = message;
    }

    /// <summary>Khớp mã không phân biệt hoa thường; nhiều hồ sơ chỉ khác hoa thường thì phải khớp chính xác.</summary>
    private static TaLogImportEmployee? Match(Dictionary<string, List<TaLogImportEmployee>> byCode, string code)
    {
        if (!byCode.TryGetValue(code, out var candidates)) return null;
        return candidates.FirstOrDefault(e => e.AttendanceCode == code) ?? (candidates.Count == 1 ? candidates[0] : null);
    }

    private static string? OutsideEmployment(TaLogImportEmployee employee, DateOnly logDate)
    {
        if (!employee.HasEmploymentRows)
            return employee.IsResigned ? "Nhân viên đã nghỉ việc và không có quan hệ lao động nào để đối chiếu ngày." : null;
        if (employee.FirstStart.HasValue && logDate < employee.FirstStart.Value)
            return $"Trước ngày vào làm ({employee.FirstStart.Value:dd'/'MM'/'yyyy}).";
        if (employee.LastEnd.HasValue && logDate > employee.LastEnd.Value)
            return $"Sau ngày làm việc cuối ({employee.LastEnd.Value:dd'/'MM'/'yyyy}).";
        return null;
    }
}
