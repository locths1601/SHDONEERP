using System.Globalization;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Hrm.Legal;
using ShdOneErp.Application.Modules.StudentDirectory.Common;
using ShdOneErp.Application.Modules.Ta.DTOs;
using ShdOneErp.Application.Modules.Ta.Interfaces;
using ShdOneErp.Application.Modules.Ta.Shared;

namespace ShdOneErp.Application.Modules.Ta.Services;

/// <summary>
/// Xuất log chấm công đang lọc ra Excel (TA_CORE_SPEC_V1 §3.3, §6 — ticket T09).
///  - Quyền <c>ta.log.export</c>, độc lập với xem / thêm / nhập / hủy log (rule 40): chọn pháp nhân → cần quyền xuất tại pháp
///    nhân đó; không chọn → cần quyền xuất ở ít nhất một pháp nhân, và thủ tục đọc chỉ lấy log của các pháp nhân có quyền xuất.
///  - Cùng bộ lọc với danh sách log; khoảng ngày bắt buộc vì tên tệp mang khoảng ngày.
///  - Quá <see cref="MaxRows"/> log thì từ chối với số log khớp và giới hạn (<c>EXPORT_TOO_LARGE</c>) — không cắt bớt âm thầm.
///  - Mọi ô là chữ (inline string) và đi qua <see cref="StudentExcelPackageHelper.SanitizeSpreadsheetFormula"/> trong bộ tạo tệp:
///    giá trị bắt đầu bằng = + - @ (kể cả sau khoảng trắng) được thêm dấu nháy đơn nên không thành công thức.
/// </summary>
public class TaLogsExportService : ITaLogsExportService
{
    public const string ExportPermission = "ta.log.export";

    /// <summary>
    /// TBD – default applied: ticket không nêu số. 20.000 log ≈ một tháng của 160 nhân viên chấm 4 lần mỗi ngày; tệp được dựng
    /// trong bộ nhớ (XML) nên không để lớn hơn. Cần nhiều hơn thì xuất theo pháp nhân / khoảng ngày nhỏ hơn.
    /// </summary>
    public const int MaxRows = 20_000;

    public const string ContentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

    private static readonly CultureInfo Vi = CultureInfo.GetCultureInfo("vi-VN");

    private static readonly string[] Headers =
    {
        "Mã nhân viên", "Họ và tên", "Pháp nhân", "Ngày", "Giờ", "Nguồn", "Thiết bị", "Ngoài vùng", "Trạng thái",
        "Lý do hủy", "Người hủy", "Thời điểm hủy", "Người nhập", "Thời điểm ghi nhận",
    };

    /// <summary>Nhãn nguồn — trùng với giao diện (<c>LOG_SOURCE_LABELS</c>); "Manual" theo Q-LOGSRC.</summary>
    private static readonly IReadOnlyDictionary<string, string> SourceLabels = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
    {
        ["Device"] = "Máy chấm công",
        ["Mobile"] = "Điện thoại",
        ["Web"] = "Web",
        ["Import"] = "Nhập từ tệp",
        ["Explanation"] = "Giải trình",
        ["Manual"] = "HR nhập tay",
    };

    private static readonly IReadOnlyDictionary<string, string> StatusLabels = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
    {
        ["Active"] = "Hiệu lực",
        ["Voided"] = "Đã hủy",
    };

    private readonly ITaLogsExportReader _reader;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly TimeProvider _clock;

    public TaLogsExportService(ITaLogsExportReader reader, ICurrentUser currentUser, IPermissionResolver permissions, TimeProvider? clock = null)
    {
        _reader = reader;
        _currentUser = currentUser;
        _permissions = permissions;
        _clock = clock ?? TimeProvider.System;
    }

    public async Task<Result<DownloadedFile>> ExportAsync(TaAttendanceLogExportQuery query, CancellationToken ct = default)
    {
        if (_currentUser.UserId is not { } userId) return Result<DownloadedFile>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        var allowed = query.LegalEntityId is { } legalEntityId
            ? await _permissions.HasPermissionAsync(userId, ExportPermission, legalEntityId, cancellationToken: ct)
            : await _permissions.HasAnyScopePermissionAsync(userId, ExportPermission, ct);
        if (!allowed)
            return Result<DownloadedFile>.Fail("FORBIDDEN", query.LegalEntityId.HasValue
                ? $"Bạn không có quyền {ExportPermission} tại pháp nhân đã chọn."
                : $"Bạn không có quyền {ExportPermission}.");

        if (query.FromDate is not { } from || query.ToDate is not { } to)
            return Result<DownloadedFile>.Fail("DATE_RANGE_REQUIRED", "Chọn \"Từ ngày\" và \"Đến ngày\" trước khi xuất log chấm công.");
        if (from > to)
            return Result<DownloadedFile>.Fail("INVALID_DATE_RANGE", "\"Từ ngày\" phải trước hoặc bằng \"Đến ngày\".");

        var filters = new TaAttendanceLogExportQuery
        {
            LegalEntityId = query.LegalEntityId,
            EmployeeId = query.EmployeeId,
            FromDate = from,
            ToDate = to,
            Source = string.IsNullOrWhiteSpace(query.Source) ? null : query.Source.Trim(),
            Status = string.IsNullOrWhiteSpace(query.Status) ? null : query.Status.Trim(),
            IsOutOfZone = query.IsOutOfZone,
        };
        var data = await _reader.ReadAsync(filters, MaxRows, ct);
        if (data.TotalCount > MaxRows)
            return Result<DownloadedFile>.Fail("EXPORT_TOO_LARGE",
                $"Bộ lọc hiện tại khớp {data.TotalCount.ToString("N0", Vi)} log, vượt giới hạn {MaxRows.ToString("N0", Vi)} log mỗi lần xuất. " +
                "Hãy thu hẹp khoảng ngày hoặc chọn pháp nhân / nhân viên rồi xuất lại.");

        var rows = data.Rows.Select(ToCells).ToList();
        var bytes = StudentExcelPackageHelper.BuildXlsx(
            new StudentExcelPackageHelper.ExcelSheetInput("Log chấm công", Headers, rows),
            new StudentExcelPackageHelper.ExcelSheetInput("Thông tin", new[] { "Mục", "Giá trị" }, Summary(filters, data)));

        return Result<DownloadedFile>.Ok(new DownloadedFile
        {
            Content = new MemoryStream(bytes),
            FileName = FileName(from, to),
            ContentType = ContentType,
        });
    }

    /// <summary>Tên tệp mang khoảng ngày đã lọc, chỉ ký tự ASCII (an toàn cho header Content-Disposition).</summary>
    public static string FileName(DateOnly from, DateOnly to)
        => $"Log_cham_cong_{from.ToString("yyyyMMdd", CultureInfo.InvariantCulture)}_{to.ToString("yyyyMMdd", CultureInfo.InvariantCulture)}.xlsx";

    private static IReadOnlyList<string?> ToCells(TaAttendanceLogRowDto r) => new[]
    {
        r.EmployeeCode,
        r.EmployeeName,
        r.LegalEntityName,
        r.LogTime.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture),
        r.LogTime.ToString("HH:mm", CultureInfo.InvariantCulture),
        SourceLabels.TryGetValue(r.Source, out var source) ? source : r.Source,
        r.DeviceName,
        r.IsOutOfZone ? "Có" : string.Empty,
        StatusLabels.TryGetValue(r.Status, out var status) ? status : r.Status,
        r.VoidReason,
        r.VoidedByName,
        r.VoidedAtUtc is { } voidedAt ? LocalStamp(r.LegalEntityId, voidedAt) : null,
        r.CreatedByName,
        LocalStamp(r.LegalEntityId, r.CreatedAtUtc),
    };

    /// <summary>Thời điểm UTC của hệ thống (hủy, ghi nhận) → giờ địa phương của pháp nhân, tới phút.</summary>
    private static string LocalStamp(Guid legalEntityId, DateTime utc)
        => TaLegalEntityTime.LocalTime(legalEntityId, new DateTimeOffset(DateTime.SpecifyKind(utc, DateTimeKind.Utc)))
            .ToString("dd/MM/yyyy HH:mm", CultureInfo.InvariantCulture);

    private List<IReadOnlyList<string?>> Summary(TaAttendanceLogExportQuery q, TaAttendanceLogExportData data)
    {
        var first = data.Rows.FirstOrDefault();
        var legalEntity = q.LegalEntityId is null
            ? "Mọi pháp nhân bạn được xuất"
            : first?.LegalEntityName ?? "Pháp nhân đã chọn";
        var employee = q.EmployeeId is null
            ? "Mọi nhân viên"
            : first is null ? "Nhân viên đã chọn" : $"{first.EmployeeCode} — {first.EmployeeName}";
        var exportedAt = TaLegalEntityTime.LocalTime(q.LegalEntityId ?? Guid.Empty, _clock.GetUtcNow());
        return new List<IReadOnlyList<string?>>
        {
            new[] { "Khoảng ngày", $"{q.FromDate!.Value.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture)} – {q.ToDate!.Value.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture)}" },
            new[] { "Pháp nhân", legalEntity },
            new[] { "Nhân viên", employee },
            new[] { "Nguồn", q.Source is null ? "Mọi nguồn" : SourceLabels.TryGetValue(q.Source, out var s) ? s : q.Source },
            new[] { "Trạng thái", q.Status is null ? "Mọi trạng thái (kể cả log đã hủy)" : StatusLabels.TryGetValue(q.Status, out var st) ? st : q.Status },
            new[] { "Vị trí", q.IsOutOfZone switch { true => "Chỉ log ngoài vùng", false => "Chỉ log trong vùng", null => "Mọi vị trí" } },
            new[] { "Số log", data.Rows.Count.ToString("N0", Vi) },
            new[] { "Xuất lúc", exportedAt.ToString("dd/MM/yyyy HH:mm", CultureInfo.InvariantCulture) },
        };
    }
}
