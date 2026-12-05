using System.Globalization;
using System.Text;
using Microsoft.EntityFrameworkCore;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.Hrm.Legal;
using ShdOneErp.Application.Modules.StudentDirectory.Common;
using ShdOneErp.Domain.Entities.Hrm;

namespace ShdOneErp.Application.Modules.Hrm.Offboarding;

/// <summary>
/// E5.2 — HR nhập nghỉ việc hàng loạt từ Excel: tải mẫu (kèm danh mục lý do) → tải lên → xem trước từng dòng hợp lệ / lỗi
/// → xác nhận lưu các dòng hợp lệ. Mỗi dòng lưu riêng qua <see cref="IOffboardingService.CreateDirectAsync"/> (kênh "Import"),
/// nên quy tắc nghiệp vụ chỉ có một nơi; dòng lỗi không chặn dòng khác.
/// </summary>
public interface IOffboardingImportService
{
    Task<Result<DownloadedFile>> TemplateAsync(CancellationToken ct = default);
    Task<Result<OffboardingImportPreviewDto>> PreviewAsync(IUploadedFile file, CancellationToken ct = default);
    Task<Result<OffboardingImportCommitResultDto>> CommitAsync(OffboardingImportCommitRequest request, CancellationToken ct = default);
}

public class OffboardingImportService : IOffboardingImportService
{
    public const int MaxRows = 500;
    private const long MaxFileBytes = 5 * 1024 * 1024;

    // Tiêu đề cột trong file mẫu (khi đọc: bỏ dấu, bỏ "*", không phân biệt hoa thường)
    internal const string ColCode = "Mã NV *";
    internal const string ColSubmitted = "Ngày nộp đơn";
    internal const string ColLastDay = "Ngày làm việc cuối *";
    internal const string ColReason = "Mã lý do *";
    internal const string ColNote = "Ghi chú";
    internal const string ColRehire = "Được tái tuyển (Có/Không)";
    internal const string ColExit = "Phỏng vấn nghỉ việc (Cần/Không)";
    internal const string ColWaiver = "Lý do miễn phỏng vấn";
    internal const string ColLock = "Khóa tài khoản (Ngay/Cuối ngày)";
    private static readonly string[] Columns = { ColCode, ColSubmitted, ColLastDay, ColReason, ColNote, ColRehire, ColExit, ColWaiver, ColLock };

    private static readonly string[] DateFormats = { "dd/MM/yyyy", "d/M/yyyy", "yyyy-MM-dd", "dd-MM-yyyy", "d-M-yyyy", "dd.MM.yyyy" };

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly IOffboardingService _offboarding;

    public OffboardingImportService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions, IOffboardingService offboarding)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
        _offboarding = offboarding;
    }

    private Guid? UserId => _currentUser.UserId;
    private static DateTime Today => DateTime.UtcNow.Date;

    // =====================================================================================
    // File mẫu
    // =====================================================================================

    public async Task<Result<DownloadedFile>> TemplateAsync(CancellationToken ct = default)
    {
        var denied = await DenyAsync(ct);
        if (denied != null) return Result<DownloadedFile>.Fail(denied.Value.Code, denied.Value.Message);

        var reasons = await (from r in _context.TerminationReasons.AsNoTracking()
                             join g in _context.TerminationReasonGroups.AsNoTracking() on r.GroupId equals g.Id
                             join le in _context.LegalEntities.AsNoTracking() on r.LegalEntityId equals (Guid?)le.Id into les
                             from le in les.DefaultIfEmpty()
                             where r.IsActive && g.IsActive
                             orderby g.SortOrder, r.SortOrder
                             select new { r.Code, r.Name, Group = g.Name, LegalEntity = le == null ? "Dùng chung" : le.Name, r.DefaultRehireEligible, r.RequiresExitInterview })
            .ToListAsync(ct);

        var guide = new List<IReadOnlyList<string?>>
        {
            new[] { ColCode, "Bắt buộc", "Mã nhân viên đang làm việc (VD: SHD260001)." },
            new[] { ColSubmitted, "Không bắt buộc", "dd/MM/yyyy. Bỏ trống = hôm nay." },
            new[] { ColLastDay, "Bắt buộc", "dd/MM/yyyy — ngày cuối cùng còn làm việc. Không trước ngày nộp đơn / ngày vào làm." },
            new[] { ColReason, "Bắt buộc", "Mã ở sheet \"Lý do nghỉ việc\" (đúng pháp nhân của nhân viên hoặc lý do dùng chung)." },
            new[] { ColNote, "Không bắt buộc", "" },
            new[] { ColRehire, "Không bắt buộc", "Có / Không. Bỏ trống = theo lý do." },
            new[] { ColExit, "Không bắt buộc", "Cần / Không. Bỏ trống = theo lý do." },
            new[] { ColWaiver, "Khi lý do bắt buộc phỏng vấn mà chọn \"Không\"", "" },
            new[] { ColLock, "Bắt buộc nếu nhân viên có tài khoản đăng nhập", "Ngay = khóa ngay khi lưu; Cuối ngày = khóa khi qua ngày làm việc cuối." },
        };
        var bytes = StudentExcelPackageHelper.BuildXlsx(
            new StudentExcelPackageHelper.ExcelSheetInput("Nghỉ việc", Columns, Array.Empty<IReadOnlyList<string?>>()),
            new StudentExcelPackageHelper.ExcelSheetInput("Lý do nghỉ việc",
                new[] { "Mã lý do", "Tên lý do", "Nhóm", "Pháp nhân", "Mặc định tái tuyển", "Bắt buộc phỏng vấn" },
                reasons.Select(r => (IReadOnlyList<string?>)new string?[]
                {
                    r.Code, r.Name, r.Group, r.LegalEntity, r.DefaultRehireEligible ? "Có" : "Không", r.RequiresExitInterview ? "Có" : "Không",
                }).ToList()),
            new StudentExcelPackageHelper.ExcelSheetInput("Hướng dẫn", new[] { "Cột", "Bắt buộc", "Cách nhập" }, guide));
        return Result<DownloadedFile>.Ok(new DownloadedFile
        {
            Content = new MemoryStream(bytes),
            FileName = "Mau_nhap_nghi_viec.xlsx",
            ContentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        });
    }

    // =====================================================================================
    // Xem trước
    // =====================================================================================

    public async Task<Result<OffboardingImportPreviewDto>> PreviewAsync(IUploadedFile file, CancellationToken ct = default)
    {
        var denied = await DenyAsync(ct);
        if (denied != null) return Result<OffboardingImportPreviewDto>.Fail(denied.Value.Code, denied.Value.Message);
        if (file.Length == 0) return Result<OffboardingImportPreviewDto>.Fail("INVALID_FILE", "Tệp rỗng.");
        if (file.Length > MaxFileBytes) return Result<OffboardingImportPreviewDto>.Fail("FILE_TOO_LARGE", "Tệp quá lớn (tối đa 5 MB).");

        StudentExcelPackageHelper.ParsedTabularData parsed;
        try
        {
            await using var stream = file.OpenReadStream();
            parsed = StudentExcelPackageHelper.ParseFile(stream, file.FileName, MaxRows + 1);
        }
        catch (Exception ex) when (ex is InvalidDataException or System.Xml.XmlException or IOException)
        {
            return Result<OffboardingImportPreviewDto>.Fail("INVALID_FILE", ex is InvalidDataException ? ex.Message : "Không đọc được tệp. Hãy dùng file mẫu .xlsx.");
        }

        var map = parsed.Headers.Where(h => !string.IsNullOrWhiteSpace(h)).GroupBy(Key).ToDictionary(g => g.Key, g => g.First());
        string? Header(string col) => map.GetValueOrDefault(Key(col));
        var missing = new[] { ColCode, ColLastDay, ColReason }.Where(c => Header(c) == null).Select(c => c.TrimEnd(' ', '*')).ToList();
        if (missing.Count > 0)
            return Result<OffboardingImportPreviewDto>.Fail("TEMPLATE_MISMATCH", $"Tệp thiếu cột: {string.Join(", ", missing)}. Hãy dùng file mẫu.");

        var rows = parsed.Rows.Where(r => r.Values.Any(v => !string.IsNullOrWhiteSpace(v))).ToList();
        if (rows.Count == 0) return Result<OffboardingImportPreviewDto>.Fail("EMPTY_FILE", "Tệp chưa có dòng dữ liệu nào.");
        if (rows.Count > MaxRows) return Result<OffboardingImportPreviewDto>.Fail("TOO_MANY_ROWS", $"Tối đa {MaxRows} dòng mỗi lần nhập.");

        string Cell(Dictionary<string, string> row, string col)
        {
            var h = Header(col);
            return h != null && row.TryGetValue(h, out var v) ? v.Trim() : string.Empty;
        }

        var result = new List<OffboardingImportRowDto>();
        var seenEmployments = new Dictionary<Guid, int>();
        var permissionCache = new Dictionary<Guid, bool>();
        for (var i = 0; i < rows.Count; i++)
        {
            var row = rows[i];
            var dto = new OffboardingImportRowDto
            {
                RowNumber = i + 2, // dòng 1 là tiêu đề
                EmployeeCode = Cell(row, ColCode),
                ReasonCode = Cell(row, ColReason),
                ReasonNote = NullIfEmpty(Cell(row, ColNote)),
                ExitInterviewWaiverReason = NullIfEmpty(Cell(row, ColWaiver)),
            };
            result.Add(dto);
            await ValidateRowAsync(dto, row, Cell, seenEmployments, permissionCache, ct);
        }

        return Result<OffboardingImportPreviewDto>.Ok(new OffboardingImportPreviewDto
        {
            FileName = file.FileName, TotalRows = result.Count, ValidRows = result.Count(r => r.IsValid), Rows = result,
        });
    }

    private async Task ValidateRowAsync(OffboardingImportRowDto dto, Dictionary<string, string> row, Func<Dictionary<string, string>, string, string> cell,
        Dictionary<Guid, int> seenEmployments, Dictionary<Guid, bool> permissionCache, CancellationToken ct)
    {
        var errors = dto.Errors;

        // Ngày
        var submittedText = cell(row, ColSubmitted);
        DateTime submitted = Today;
        if (!string.IsNullOrEmpty(submittedText))
        {
            if (TryDate(submittedText, out var d)) submitted = d;
            else errors.Add($"Ngày nộp đơn \"{submittedText}\" không đúng định dạng dd/MM/yyyy.");
        }
        dto.SubmittedDate = submitted;
        var lastText = cell(row, ColLastDay);
        if (string.IsNullOrEmpty(lastText)) errors.Add("Thiếu ngày làm việc cuối.");
        else if (TryDate(lastText, out var last)) dto.LastDay = last;
        else errors.Add($"Ngày làm việc cuối \"{lastText}\" không đúng định dạng dd/MM/yyyy.");

        // Lựa chọn Có / Không
        dto.RehireEligible = YesNo(cell(row, ColRehire), "có", "không", "Được tái tuyển", errors);
        dto.ExitInterviewRequired = YesNo(cell(row, ColExit), "cần", "không", "Phỏng vấn nghỉ việc", errors);
        var lockText = Plain(cell(row, ColLock));
        dto.AccountLockMode = lockText switch
        {
            "" => null,
            "ngay" or "khoa ngay" or "immediate" => AccountLockModes.Immediate,
            "cuoi ngay" or "cuoi ngay lam viec cuoi" or "khoa cuoi ngay" or "atlastday" => AccountLockModes.AtLastDay,
            _ => null,
        };
        if (lockText.Length > 0 && dto.AccountLockMode == null) errors.Add("Khóa tài khoản chỉ nhận \"Ngay\" hoặc \"Cuối ngày\".");

        // Nhân sự
        if (string.IsNullOrEmpty(dto.EmployeeCode))
        {
            errors.Add("Thiếu mã nhân viên.");
            return;
        }
        var candidates = await (from e in _context.Employees.AsNoTracking()
                                join m in _context.Employments.AsNoTracking() on e.Id equals m.EmployeeId
                                where e.EmployeeCode == dto.EmployeeCode && !e.IsDeleted && EmploymentStatuses.Effective.Contains(m.Status)
                                orderby m.IsPrimary descending, m.StartDate descending
                                select new { Employee = e, Employment = m }).ToListAsync(ct);
        if (candidates.Count == 0)
        {
            var exists = await _context.Employees.AsNoTracking().AnyAsync(e => e.EmployeeCode == dto.EmployeeCode && !e.IsDeleted, ct);
            errors.Add(exists ? $"Nhân viên {dto.EmployeeCode} không còn quan hệ lao động đang hiệu lực." : $"Không tìm thấy mã nhân viên {dto.EmployeeCode}.");
            return;
        }
        if (candidates.Select(c => c.Employee.Id).Distinct().Count() > 1)
        {
            errors.Add($"Mã {dto.EmployeeCode} trùng ở nhiều hồ sơ — hãy ghi nhận trực tiếp trên hồ sơ nhân sự.");
            return;
        }
        var employee = candidates[0].Employee;
        var employment = candidates[0].Employment;
        dto.EmployeeId = employee.Id;
        dto.EmploymentId = employment.Id;
        dto.HasUserAccount = employee.UserId.HasValue;
        dto.EmployeeName = await _context.Persons.AsNoTracking().Where(p => p.PartyId == employee.PartyId)
            .Select(p => (p.LastName + " " + p.FirstName).Trim()).FirstOrDefaultAsync(ct) ?? employee.EmployeeCode;
        dto.LegalEntityName = await _context.LegalEntities.AsNoTracking().Where(l => l.Id == employment.LegalEntityId).Select(l => l.Name).FirstOrDefaultAsync(ct);

        if (!permissionCache.TryGetValue(employment.LegalEntityId, out var allowed))
            permissionCache[employment.LegalEntityId] = allowed = UserId.HasValue
                && await _permissions.HasPermissionAsync(UserId.Value, OffboardingService.ImportPermission, employment.LegalEntityId, cancellationToken: ct);
        if (!allowed) errors.Add($"Bạn không có quyền nhập nghỉ việc tại pháp nhân {dto.LegalEntityName}.");
        if (employment.IsTerminationScheduled) errors.Add($"Đã có ngày nghỉ việc {employment.EndDate:dd/MM/yyyy}.");
        if (await _context.OffboardingCases.AsNoTracking().AnyAsync(c => c.EmploymentId == employment.Id && OffboardingStatuses.Open.Contains(c.Status), ct))
            errors.Add("Đang có hồ sơ nghỉ việc chưa xử lý xong.");
        if (seenEmployments.TryGetValue(employment.Id, out var firstRow)) errors.Add($"Trùng nhân viên với dòng {firstRow}.");
        else seenEmployments[employment.Id] = dto.RowNumber;

        // Lý do theo pháp nhân (ưu tiên lý do riêng của pháp nhân)
        if (string.IsNullOrEmpty(dto.ReasonCode)) errors.Add("Thiếu mã lý do.");
        else
        {
            var reason = await _context.TerminationReasons.AsNoTracking()
                .Where(r => r.Code == dto.ReasonCode && r.IsActive && (r.LegalEntityId == null || r.LegalEntityId == employment.LegalEntityId))
                .OrderByDescending(r => r.LegalEntityId != null).FirstOrDefaultAsync(ct);
            if (reason == null) errors.Add($"Mã lý do {dto.ReasonCode} không có (hoặc không dùng được) tại pháp nhân này.");
            else
            {
                dto.TerminationReasonId = reason.Id;
                dto.ReasonName = reason.Name;
                var exitRequired = dto.ExitInterviewRequired ?? reason.RequiresExitInterview;
                if (reason.RequiresExitInterview && !exitRequired && string.IsNullOrWhiteSpace(dto.ExitInterviewWaiverReason))
                    errors.Add("Lý do này bắt buộc phỏng vấn nghỉ việc — ghi \"Lý do miễn phỏng vấn\".");
            }
        }

        if (dto.LastDay.HasValue)
        {
            var dates = OffboardingService.ValidateDates(submitted, dto.LastDay.Value, employment);
            if (dates != null) errors.Add(dates.Value.Message);
        }
        if (dto.HasUserAccount && dto.AccountLockMode == null && lockText.Length == 0)
            errors.Add("Nhân viên có tài khoản đăng nhập — chọn Khóa tài khoản: Ngay hoặc Cuối ngày.");
    }

    // =====================================================================================
    // Lưu
    // =====================================================================================

    public async Task<Result<OffboardingImportCommitResultDto>> CommitAsync(OffboardingImportCommitRequest request, CancellationToken ct = default)
    {
        var denied = await DenyAsync(ct);
        if (denied != null) return Result<OffboardingImportCommitResultDto>.Fail(denied.Value.Code, denied.Value.Message);
        if (request.Rows.Count == 0) return Result<OffboardingImportCommitResultDto>.Fail("EMPTY_IMPORT", "Không có dòng nào để lưu.");
        if (request.Rows.Count > MaxRows) return Result<OffboardingImportCommitResultDto>.Fail("TOO_MANY_ROWS", $"Tối đa {MaxRows} dòng mỗi lần nhập.");

        var codes = await _context.Employees.AsNoTracking().Where(e => request.Rows.Select(r => r.EmployeeId).Contains(e.Id))
            .ToDictionaryAsync(e => e.Id, e => e.EmployeeCode, ct);
        var output = new OffboardingImportCommitResultDto();
        foreach (var row in request.Rows.OrderBy(r => r.RowNumber))
        {
            row.Channel = OffboardingChannels.Import;
            var saved = await _offboarding.CreateFromImportAsync(row, ct);
            output.Rows.Add(new OffboardingImportRowResultDto
            {
                RowNumber = row.RowNumber, Success = saved.Success, CaseNumber = saved.Data?.CaseNumber,
                EmployeeCode = codes.GetValueOrDefault(row.EmployeeId), Message = saved.Message ?? string.Empty,
            });
        }
        output.Created = output.Rows.Count(r => r.Success);
        output.Failed = output.Rows.Count - output.Created;
        return Result<OffboardingImportCommitResultDto>.Ok(output, output.Failed == 0
            ? $"Đã ghi nhận nghỉ việc cho {output.Created} nhân viên."
            : $"Đã ghi nhận {output.Created} dòng, {output.Failed} dòng lỗi.");
    }

    // =====================================================================================
    // Tiện ích
    // =====================================================================================

    private async Task<(string Code, string Message)?> DenyAsync(CancellationToken ct)
    {
        if (!UserId.HasValue) return ("UNAUTHORIZED", "Không xác định được người dùng.");
        // Rule 40: .import là quyền độc lập — không đòi thêm .manage
        if (!await _permissions.HasAnyScopePermissionAsync(UserId.Value, OffboardingService.ImportPermission, ct))
            return ("FORBIDDEN", $"Cần quyền {OffboardingService.ImportPermission}.");
        return null;
    }

    internal static bool TryDate(string text, out DateTime date)
    {
        text = text.Trim();
        if (DateTime.TryParseExact(text, DateFormats, CultureInfo.InvariantCulture, DateTimeStyles.None, out date))
        {
            date = date.Date;
            return true;
        }
        // Ô dạng số (ngày Excel chưa định dạng)
        if (double.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out var serial) && serial is > 20000 and < 80000)
        {
            date = DateTime.FromOADate(serial).Date;
            return true;
        }
        date = default;
        return false;
    }

    private static bool? YesNo(string text, string yes, string no, string column, List<string> errors)
    {
        var plain = Plain(text);
        if (plain.Length == 0) return null;
        if (plain == Plain(yes) || plain is "co" or "yes" or "x" or "1" or "true") return true;
        if (plain == Plain(no) || plain is "khong" or "no" or "0" or "false" or "mien") return false;
        errors.Add($"{column} chỉ nhận \"{char.ToUpper(yes[0]) + yes[1..]}\" hoặc \"Không\".");
        return null;
    }

    private static string? NullIfEmpty(string value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    /// <summary>Khóa so khớp tiêu đề: bỏ "*", phần trong ngoặc, dấu tiếng Việt, khoảng trắng thừa.</summary>
    internal static string Key(string header)
    {
        var h = header.Replace("*", " ");
        var paren = h.IndexOf('(');
        if (paren > 0) h = h[..paren];
        return Plain(h);
    }

    internal static string Plain(string value)
    {
        var normalized = value.Trim().ToLowerInvariant().Replace('đ', 'd').Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(normalized.Length);
        var space = false;
        foreach (var ch in normalized)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(ch) == UnicodeCategory.NonSpacingMark) continue;
            if (char.IsWhiteSpace(ch))
            {
                if (!space && sb.Length > 0) sb.Append(' ');
                space = true;
                continue;
            }
            sb.Append(ch);
            space = false;
        }
        return sb.ToString().Trim();
    }
}
