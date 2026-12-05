using System.Globalization;
using System.Text.RegularExpressions;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Hrm.Legal;
using ShdOneErp.Application.Modules.StudentDirectory.Common;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Shared;
using ShdOneErp.Domain.Entities.Ta;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Tổng hợp công theo nhân viên của một kỳ công (TA_CORE_SPEC_V1 §7, TA-DEC-08 — ticket T36).
///  - Quyền <c>ta.timecard.export</c>, độc lập với xem / sửa / duyệt / tính lại bảng công (rule 40), xét lại tại pháp nhân của kỳ;
///    thủ tục đọc tự lọc lần nữa (<c>CanExport</c>) — một trong hai nói không là 403.
///  - Payroll-feed chỉ trả số liệu của kỳ <c>Locked</c>; tệp Excel xuất được ở mọi trạng thái, kỳ chưa khóa ghi rõ "số liệu tạm".
///  - Excel và payroll-feed dựng từ CÙNG một <see cref="TaPayrollFeedDto"/> nên con số giống hệt nhau.
///  - Bảng phẳng một dòng một nhân viên (Q-EXPORT — TBD, default applied), dòng "Tổng cộng" cuối; OT thành một cột cho mỗi cặp
///    (mức, hệ số) có phát sinh trong kỳ, chỉ phút trả lương; OT nghỉ bù cột riêng (Q-COMP-1 / A4); công lễ cột riêng và nằm
///    trong công được hưởng (Q-HOL-3 — TBD, default applied).
///  - Tệp dựng qua <see cref="StudentExcelPackageHelper.BuildXlsx"/> (bộ tạo của T09, có chống công thức). Mã / tên / đơn vị /
///    chức danh là ô chữ; mọi cột số liệu (cả dòng tổng) là ô số thật để HR cộng / lọc trong Excel (T36b) — công tối đa 3 chữ số
///    thập phân, thời lượng là phút nguyên.
///  - Không có bản ghi audit cho lần xuất: chưa có hiện thực <c>IAuditLogService</c> (wiki environment-gaps #10).
/// </summary>
public class TaTimecardExportService : ITaTimecardExportService
{
    public const string ExportPermission = "ta.timecard.export";

    /// <summary>Cùng giới hạn số dòng mỗi lần xuất với log chấm công (T09): quá thì từ chối, không cắt bớt.</summary>
    public const int MaxRows = TaLogsExportService.MaxRows;

    public const string ContentType = TaLogsExportService.ContentType;

    private static readonly CultureInfo Inv = CultureInfo.InvariantCulture;
    private static readonly CultureInfo Vi = CultureInfo.GetCultureInfo("vi-VN");

    private static readonly IReadOnlyDictionary<string, string> StatusLabels = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
    {
        [TaPeriodStatuses.Open] = "Đang mở",
        [TaPeriodStatuses.EmployeeConfirming] = "Nhân viên xác nhận",
        [TaPeriodStatuses.ManagerApproving] = "Quản lý duyệt",
        [TaPeriodStatuses.Locked] = "Đã khóa",
    };

    private readonly ITaTimecardExportReader _reader;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly TimeProvider _clock;

    public TaTimecardExportService(ITaTimecardExportReader reader, ICurrentUser currentUser, IPermissionResolver permissions, TimeProvider? clock = null)
    {
        _reader = reader;
        _currentUser = currentUser;
        _permissions = permissions;
        _clock = clock ?? TimeProvider.System;
    }

    public async Task<Result<TaPayrollFeedDto>> GetPayrollFeedAsync(Guid periodId, CancellationToken ct = default)
    {
        var loaded = await LoadAsync(periodId, ct);
        if (!loaded.Success) return Result<TaPayrollFeedDto>.Fail(loaded.ErrorCode!, loaded.Message!);
        var feed = loaded.Data!;
        if (!string.Equals(feed.Period.Status, TaPeriodStatuses.Locked, StringComparison.OrdinalIgnoreCase))
            return Result<TaPayrollFeedDto>.Fail("TA_PERIOD_NOT_LOCKED",
                $"Kỳ công {feed.Period.PeriodCode} chưa khóa — payroll-feed chỉ trả số liệu của kỳ đã khóa.");
        return Result<TaPayrollFeedDto>.Ok(feed);
    }

    public async Task<Result<DownloadedFile>> ExportExcelAsync(Guid periodId, CancellationToken ct = default)
    {
        var loaded = await LoadAsync(periodId, ct);
        if (!loaded.Success) return Result<DownloadedFile>.Fail(loaded.ErrorCode!, loaded.Message!);
        var feed = loaded.Data!;

        var headers = Headers(feed);
        var kinds = headers.Select((_, i) => i < TextColumnCount
            ? StudentExcelPackageHelper.ExcelColumnKind.Text
            : StudentExcelPackageHelper.ExcelColumnKind.Number).ToList();
        var bytes = StudentExcelPackageHelper.BuildXlsx(
            new StudentExcelPackageHelper.ExcelSheetInput("Tổng hợp công", headers, Rows(feed), kinds),
            new StudentExcelPackageHelper.ExcelSheetInput("Thông tin", new[] { "Mục", "Giá trị" }, Info(feed)));
        return Result<DownloadedFile>.Ok(new DownloadedFile
        {
            Content = new MemoryStream(bytes),
            FileName = FileName(feed.Period.PeriodCode),
            ContentType = ContentType,
        });
    }

    /// <summary>Tên tệp mang mã kỳ, chỉ ký tự ASCII an toàn (header Content-Disposition).</summary>
    public static string FileName(string periodCode)
        => $"Tong_hop_cong_{Regex.Replace(periodCode ?? string.Empty, "[^A-Za-z0-9_-]", "_")}.xlsx";

    // ------------------------------------------------------------------ Đọc + kiểm tra quyền + dựng nội dung chung

    private async Task<Result<TaPayrollFeedDto>> LoadAsync(Guid periodId, CancellationToken ct)
    {
        if (_currentUser.UserId is not { } userId) return Result<TaPayrollFeedDto>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        var data = await _reader.ReadAsync(periodId, MaxRows, ct);
        if (data is null) return Result<TaPayrollFeedDto>.Fail("NOT_FOUND", "Không tìm thấy kỳ công.");

        var header = data.Header;
        if (!data.Header.CanExport
            || !await TaPermissions.HasAsync(_permissions, userId, ExportPermission, header.LegalEntityId, ct))
            return Result<TaPayrollFeedDto>.Fail("FORBIDDEN", $"Bạn không có quyền {ExportPermission} tại pháp nhân của kỳ công này.");

        if (header.EmployeeCount > MaxRows)
            return Result<TaPayrollFeedDto>.Fail("EXPORT_TOO_LARGE",
                $"Kỳ công có {header.EmployeeCount.ToString("N0", Vi)} nhân viên, vượt giới hạn {MaxRows.ToString("N0", Vi)} dòng mỗi lần xuất.");

        return Result<TaPayrollFeedDto>.Ok(Build(data));
    }

    private static TaPayrollFeedDto Build(TaTimecardSummaryData data)
    {
        var otByEmployee = data.Ot.GroupBy(o => o.EmployeeId).ToDictionary(g => g.Key, g => g.ToList());
        var employees = data.Employees.Select(r =>
        {
            var e = new TaPayrollFeedEmployeeDto
            {
                EmployeeId = r.EmployeeId,
                EmployeeCode = r.EmployeeCode,
                EmployeeName = r.EmployeeName,
                OrgUnitName = r.OrgUnitName,
                JobTitle = r.JobTitle,
                DayCount = r.DayCount,
                WorkingCardCount = r.WorkingCardCount,
                NormalWorkingMinutes = r.NormalWorkingMinutes,
                LeavePaidCardCount = r.LeavePaidCardCount,
                LeaveUnpaidCardCount = r.LeaveUnpaidCardCount,
                LeaveSocialInsuranceCardCount = r.LeaveSocialInsuranceCardCount,
                MissionCardCount = r.MissionCardCount,
                AbsentCardCount = r.AbsentCardCount,
                HolidayCardCount = r.HolidayCardCount,
                RecognizedCardCount = r.RecognizedCardCount,
                PayableOtMinutes = r.PayableOtMinutes,
                OtCompOffMinutes = r.OtCompOffMinutes,
                LateMinutes = r.LateMinutes,
                EarlyMinutes = r.EarlyMinutes,
                NightMinutes = r.NightMinutes,
            };
            if (otByEmployee.TryGetValue(r.EmployeeId, out var ot)) e.Ot = Ot(ot);
            return e;
        }).ToList();

        var totals = new TaPayrollFeedAmountsDto
        {
            DayCount = employees.Sum(e => e.DayCount),
            WorkingCardCount = employees.Sum(e => e.WorkingCardCount),
            NormalWorkingMinutes = employees.Sum(e => e.NormalWorkingMinutes),
            LeavePaidCardCount = employees.Sum(e => e.LeavePaidCardCount),
            LeaveUnpaidCardCount = employees.Sum(e => e.LeaveUnpaidCardCount),
            LeaveSocialInsuranceCardCount = employees.Sum(e => e.LeaveSocialInsuranceCardCount),
            MissionCardCount = employees.Sum(e => e.MissionCardCount),
            AbsentCardCount = employees.Sum(e => e.AbsentCardCount),
            HolidayCardCount = employees.Sum(e => e.HolidayCardCount),
            RecognizedCardCount = employees.Sum(e => e.RecognizedCardCount),
            PayableOtMinutes = employees.Sum(e => e.PayableOtMinutes),
            OtCompOffMinutes = employees.Sum(e => e.OtCompOffMinutes),
            LateMinutes = employees.Sum(e => e.LateMinutes),
            EarlyMinutes = employees.Sum(e => e.EarlyMinutes),
            NightMinutes = employees.Sum(e => e.NightMinutes),
            Ot = Ot(data.Ot.Where(o => otByEmployee.ContainsKey(o.EmployeeId))),
        };

        return new TaPayrollFeedDto
        {
            Period = new TaPayrollFeedPeriodDto
            {
                PeriodId = data.Header.PeriodId,
                PeriodCode = data.Header.PeriodCode,
                LegalEntityId = data.Header.LegalEntityId,
                LegalEntityName = data.Header.LegalEntityName,
                FromDate = data.Header.FromDate,
                ToDate = data.Header.ToDate,
                Status = data.Header.Status,
                LockedAtUtc = data.Header.LockedAtUtc,
            },
            OtColumns = totals.Ot.Select(o => new TaPayrollFeedOtColumnDto { OtIndex = o.OtIndex, RatePercent = o.RatePercent }).ToList(),
            Employees = employees,
            Totals = totals,
        };
    }

    /// <summary>Gộp theo (mức, hệ số), sắp theo mức rồi hệ số (hệ số trống sau cùng).</summary>
    private static List<TaPayrollFeedOtDto> Ot(IEnumerable<TaTimecardSummaryOtRow> rows)
        => rows.GroupBy(o => (o.OtIndex, o.RatePercent))
            .Select(g => new TaPayrollFeedOtDto { OtIndex = g.Key.OtIndex, RatePercent = g.Key.RatePercent, Minutes = g.Sum(o => o.Minutes) })
            .Where(o => o.Minutes != 0)
            .OrderBy(o => o.OtIndex).ThenBy(o => o.RatePercent is null).ThenBy(o => o.RatePercent)
            .ToList();

    // ------------------------------------------------------------------ Excel

    public static string OtHeader(TaPayrollFeedOtColumnDto column)
        => column.RatePercent is { } rate
            ? $"OT{column.OtIndex} – {rate.ToString("0.##", Inv)}% (phút)"
            : $"OT{column.OtIndex} – chưa có hệ số (phút)";

    /// <summary>Mã / tên / đơn vị / chức danh là chữ; mọi cột sau đó là số liệu (ô số, cả dòng tổng — T36b).</summary>
    private const int TextColumnCount = 4;

    private static List<string> Headers(TaPayrollFeedDto feed)
    {
        var headers = new List<string>
        {
            "Mã nhân viên", "Họ và tên", "Đơn vị", "Chức danh", "Số ngày đã tính", "Công làm việc", "Giờ làm việc thường (phút)",
            "Phép có lương (công)", "Nghỉ không lương (công)", "Nghỉ BHXH (công)", "Công tác (công)", "Vắng (công)", "Công lễ (công)",
            "Công được hưởng",
        };
        headers.AddRange(feed.OtColumns.Select(OtHeader));
        headers.AddRange(new[] { "Tổng OT trả lương (phút)", "OT nghỉ bù (phút)", "Đi trễ (phút)", "Về sớm (phút)", "Giờ đêm (phút)" });
        return headers;
    }

    private static List<IReadOnlyList<string?>> Rows(TaPayrollFeedDto feed)
    {
        var rows = feed.Employees
            .Select(e => Cells(feed, new string?[] { e.EmployeeCode, e.EmployeeName, e.OrgUnitName, e.JobTitle }, e))
            .ToList();
        rows.Add(Cells(feed, new string?[] { "Tổng cộng", $"{feed.Employees.Count.ToString("N0", Vi)} nhân viên", null, null }, feed.Totals));
        return rows;
    }

    private static IReadOnlyList<string?> Cells(TaPayrollFeedDto feed, IEnumerable<string?> leading, TaPayrollFeedAmountsDto a)
    {
        var cells = new List<string?>(leading)
        {
            Minutes(a.DayCount), Card(a.WorkingCardCount), Minutes(a.NormalWorkingMinutes), Card(a.LeavePaidCardCount),
            Card(a.LeaveUnpaidCardCount), Card(a.LeaveSocialInsuranceCardCount), Card(a.MissionCardCount), Card(a.AbsentCardCount),
            Card(a.HolidayCardCount), Card(a.RecognizedCardCount),
        };
        cells.AddRange(feed.OtColumns.Select(c =>
            Minutes(a.Ot.Where(o => o.OtIndex == c.OtIndex && o.RatePercent == c.RatePercent).Sum(o => o.Minutes))));
        cells.AddRange(new[]
        {
            Minutes(a.PayableOtMinutes), Minutes(a.OtCompOffMinutes), Minutes(a.LateMinutes), Minutes(a.EarlyMinutes), Minutes(a.NightMinutes),
        });
        return cells;
    }

    private static string Card(decimal value) => value.ToString("0.###", Inv);

    private static string Minutes(int value) => value.ToString(Inv);

    private List<IReadOnlyList<string?>> Info(TaPayrollFeedDto feed)
    {
        var p = feed.Period;
        var locked = string.Equals(p.Status, TaPeriodStatuses.Locked, StringComparison.OrdinalIgnoreCase);
        var statusLabel = StatusLabels.TryGetValue(p.Status, out var label) ? label : p.Status;
        var exportedAt = TaLegalEntityTime.LocalTime(p.LegalEntityId, _clock.GetUtcNow());
        return new List<IReadOnlyList<string?>>
        {
            new[] { "Pháp nhân", p.LegalEntityName },
            new[] { "Kỳ công", p.PeriodCode },
            new[] { "Khoảng ngày", $"{p.FromDate.ToString("dd/MM/yyyy", Inv)} – {p.ToDate.ToString("dd/MM/yyyy", Inv)}" },
            new[] { "Trạng thái kỳ", locked ? statusLabel : $"{statusLabel} — kỳ chưa khóa, số liệu tạm (có thể còn tính lại / sửa tay)" },
            new[] { "Số nhân viên", feed.Employees.Count.ToString("N0", Vi) },
            new[] { "Xuất lúc", exportedAt.ToString("dd/MM/yyyy HH:mm", Inv) },
            new[] { "Giá trị", "Giá trị hiệu lực: sửa tay đang hiệu lực thay cho giá trị bộ tính công." },
            new[] { "Giờ làm việc thường", "Chỉ ngày bắt buộc không phải lễ. Đi làm ngày lễ / ngày nghỉ chỉ được trả qua OT đã duyệt." },
            new[] { "Công lễ", "Cột riêng, không giảm khi đi làm ngày lễ, và nằm trong công được hưởng." },
            new[] { "OT", "Mỗi cột một mức OT kèm hệ số, chỉ phút trả lương. OT nghỉ bù là cột riêng, không trả lương." },
            new[] { "Giờ đêm", "Giờ đêm trong giờ ca của ngày bắt buộc không phải lễ + giờ đêm trong OT đã duyệt." },
            new[] { "Định dạng số", "Các cột số liệu là ô số (cộng / lọc được). Công: tối đa 3 chữ số thập phân. Thời lượng: phút." },
        };
    }
}
