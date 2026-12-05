using System.Globalization;
using Microsoft.EntityFrameworkCore;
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
/// Nhập quỹ phép từ Excel / CSV (ticket T21). Mỗi dòng: mã nhân viên × mã loại nghỉ × năm × tháng (trống = cả năm) → số ngày.
///  - Quyền <c>ta.leave_balance.import</c> tại pháp nhân của nhân viên; không cần và không thay được bằng <c>ta.leave_balance.edit</c>.
///    Nhân viên ngoài phạm vi được báo như "không tìm thấy" để không lộ hồ sơ của pháp nhân khác.
///  - Xem trước và lưu dùng CHUNG một lần đọc + kiểm tra (<see cref="AnalyzeAsync"/>): lưu là đọc lại chính tệp đó,
///    còn bất kỳ dòng lỗi nào thì không ghi dòng nào.
///  - Dòng đã có khai báo (cùng nhân viên, loại nghỉ, năm, tháng) thì ghi đè số ngày và ghi chú.
/// </summary>
public class TaLeaveEntitlementImportService : ITaLeaveEntitlementImportService
{
    public const string ImportPermission = "ta.leave_balance.import";
    public const int MaxRows = 2000;
    public const long MaxFileBytes = 5 * 1024 * 1024;
    public const string TemplateFileName = "Mau_nhap_quy_phep.xlsx";

    // Tiêu đề cột của file mẫu (khi đọc: không phân biệt dấu, hoa thường, dấu "*").
    public const string ColEmployee = "Mã NV *";
    public const string ColLeaveType = "Mã loại nghỉ *";
    public const string ColYear = "Năm *";
    public const string ColMonth = "Tháng";
    public const string ColDays = "Số ngày *";
    public const string ColNote = "Ghi chú";
    private static readonly string[] Columns = { ColEmployee, ColLeaveType, ColYear, ColMonth, ColDays, ColNote };
    private static readonly string[] RequiredColumns = { ColEmployee, ColLeaveType, ColYear, ColDays };

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly ITaLeaveBalanceReadService _read;

    public TaLeaveEntitlementImportService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions, ITaLeaveBalanceReadService read)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
        _read = read;
    }

    private Guid? UserId => _currentUser.UserId;

    // ------------------------------------------------------------ File mẫu

    public async Task<Result<DownloadedFile>> TemplateAsync(CancellationToken ct = default)
    {
        var denied = await DenyAsync(ct);
        if (denied != null) return Fail<DownloadedFile>(denied);

        // Danh mục loại nghỉ có trừ quỹ trong phạm vi được nhập — đọc qua stored procedure (rule 15).
        var types = await _read.GetLeaveTypesAsync(null, forImport: true, ct);
        var typeRows = types.Where(t => t.IsActive).Select(t => (IReadOnlyList<string?>)new[]
        {
            t.Code,
            StudentExcelPackageHelper.SanitizeSpreadsheetFormula(t.Name),
            StudentExcelPackageHelper.SanitizeSpreadsheetFormula(t.LegalEntityName ?? "Dùng chung"),
        }).ToList();
        var guide = new List<IReadOnlyList<string?>>
        {
            new[] { ColEmployee, "Bắt buộc", "Mã nhân viên thuộc pháp nhân bạn được nhập quỹ phép (VD: SHD260001)." },
            new[] { ColLeaveType, "Bắt buộc", "Mã ở sheet \"Loại nghỉ\" — chỉ loại nghỉ có trừ quỹ." },
            new[] { ColYear, "Bắt buộc", $"Năm của quỹ ({TaLeaveEntitlement.MinYear}–{TaLeaveEntitlement.MaxYear})." },
            new[] { ColMonth, "Không bắt buộc", "Để trống = cấp cho cả năm. 1–12 = cấp theo tháng, chỉ dùng được từ tháng đó trở đi." },
            new[] { ColDays, "Bắt buộc", $"Số ngày, 0–{TaLeaveEntitlement.MaxDays:0}, tối đa 2 chữ số thập phân (VD: 12 hoặc 1,5)." },
            new[] { ColNote, "Không bắt buộc", $"Tối đa {TaLeaveEntitlement.NoteMaxLength} ký tự." },
            new[] { "Ghi đè", "", "Dòng đã có khai báo (cùng nhân viên, loại nghỉ, năm, tháng) sẽ được ghi đè số ngày và ghi chú." },
            new[] { "Lưu", "", $"Tối đa {MaxRows} dòng. Tệp còn dòng lỗi thì không dòng nào được lưu — sửa tệp rồi tải lên lại." },
        };
        var bytes = StudentExcelPackageHelper.BuildXlsx(
            new StudentExcelPackageHelper.ExcelSheetInput("Quỹ phép", Columns, Array.Empty<IReadOnlyList<string?>>()),
            new StudentExcelPackageHelper.ExcelSheetInput("Loại nghỉ", new[] { "Mã loại nghỉ", "Tên loại nghỉ", "Pháp nhân" }, typeRows),
            new StudentExcelPackageHelper.ExcelSheetInput("Hướng dẫn", new[] { "Cột", "Bắt buộc", "Cách nhập" }, guide));
        return Result<DownloadedFile>.Ok(new DownloadedFile
        {
            Content = new MemoryStream(bytes),
            FileName = TemplateFileName,
            ContentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        });
    }

    // ------------------------------------------------------------ Xem trước / Lưu

    public async Task<Result<TaLeaveEntitlementImportPreviewDto>> PreviewAsync(IUploadedFile file, CancellationToken ct = default)
    {
        var analysis = await AnalyzeAsync(file, trackExisting: false, ct);
        return analysis.Success
            ? Result<TaLeaveEntitlementImportPreviewDto>.Ok(analysis.Data!.Preview)
            : Fail<TaLeaveEntitlementImportPreviewDto>(analysis);
    }

    public async Task<Result<TaLeaveEntitlementImportCommitResultDto>> CommitAsync(IUploadedFile file, CancellationToken ct = default)
    {
        var analysis = await AnalyzeAsync(file, trackExisting: true, ct);
        if (!analysis.Success) return Fail<TaLeaveEntitlementImportCommitResultDto>(analysis);

        var (preview, plan) = analysis.Data!;
        if (!preview.CanCommit)
        {
            var bad = preview.Rows.Where(r => !r.IsValid).Select(r => r.RowNumber).ToList();
            var listed = string.Join(", ", bad.Take(10)) + (bad.Count > 10 ? "…" : string.Empty);
            return Fail<TaLeaveEntitlementImportCommitResultDto>("IMPORT_HAS_ERRORS",
                $"Tệp còn {bad.Count} dòng lỗi (dòng {listed}). Không có dòng nào được lưu — hãy sửa tệp rồi tải lên lại.");
        }

        var result = new TaLeaveEntitlementImportCommitResultDto { EmployeeCount = preview.EmployeeCount };
        foreach (var item in plan)
        {
            var row = item.Row;
            if (item.Existing != null)
            {
                item.Existing.Update(row.Days!.Value, row.Note, UserId);
                result.Updated++;
            }
            else
            {
                _context.TaLeaveEntitlements.Add(new TaLeaveEntitlement(row.EmployeeId!.Value, row.LegalEntityId!.Value, row.LeaveTypeId!.Value,
                    row.Year!.Value, row.Month, row.Days!.Value, row.Note, UserId));
                result.Created++;
            }
        }

        try
        {
            // Một lần SaveChanges = một giao dịch: cả tệp cùng được ghi hoặc không dòng nào.
            await _context.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex) when (ex is DbUpdateConcurrencyException || TaDbErrors.IsDuplicateKey(ex))
        {
            return Fail<TaLeaveEntitlementImportCommitResultDto>("CONCURRENCY_CONFLICT",
                "Có dòng quỹ phép vừa được người khác thay đổi. Không có dòng nào được lưu — vui lòng xem trước lại rồi lưu.");
        }
        return Result<TaLeaveEntitlementImportCommitResultDto>.Ok(result, $"Đã nhập quỹ phép: thêm {result.Created}, ghi đè {result.Updated} dòng.");
    }

    // ------------------------------------------------------------ Đọc + kiểm tra tệp (dùng chung cho xem trước và lưu)

    private sealed record PlannedRow(TaLeaveEntitlementImportRowDto Row, TaLeaveEntitlement? Existing);

    private sealed record Analysis(TaLeaveEntitlementImportPreviewDto Preview, List<PlannedRow> Plan);

    private sealed record EmployeeRef(Guid Id, string Code, Guid LegalEntityId, Guid PartyId);

    /// <param name="trackExisting">true khi sắp ghi: dòng khai báo có sẵn được EF theo dõi để cập nhật.</param>
    private async Task<Result<Analysis>> AnalyzeAsync(IUploadedFile file, bool trackExisting, CancellationToken ct)
    {
        var denied = await DenyAsync(ct);
        if (denied != null) return Fail<Analysis>(denied);
        var userId = UserId!.Value;

        var read = ReadRows(file);
        if (!read.Success) return Fail<Analysis>(read);
        var rows = read.Data!;

        // ---- Tra cứu một lần cho cả tệp
        var codes = rows.Select(r => r.EmployeeCode).Where(c => c.Length > 0).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        // Mã nhân viên: tìm cả dạng viết hoa để kết quả không phụ thuộc collation của cột.
        var lookupCodes = codes.Concat(codes.Select(c => c.ToUpperInvariant())).Distinct().ToList();
        var found = await _context.Employees.AsNoTracking()
            .Where(e => lookupCodes.Contains(e.EmployeeCode) && !e.IsDeleted)
            .Select(e => new EmployeeRef(e.Id, e.EmployeeCode, e.LegalEntityId, e.PartyId)).ToListAsync(ct);

        // Phạm vi: chỉ nhân viên của pháp nhân mà người gọi có quyền nhập mới được coi là "tìm thấy".
        var allowedLegalEntities = new HashSet<Guid>();
        foreach (var le in found.Select(e => e.LegalEntityId).Distinct())
            if (await _permissions.HasPermissionAsync(userId, ImportPermission, le, cancellationToken: ct))
                allowedLegalEntities.Add(le);
        var employees = found.Where(e => allowedLegalEntities.Contains(e.LegalEntityId))
            .GroupBy(e => e.Code, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(g => g.Key, g => g.ToList(), StringComparer.OrdinalIgnoreCase);

        var partyIds = employees.Values.SelectMany(g => g).Select(e => e.PartyId).Distinct().ToList();
        var names = (await _context.Persons.AsNoTracking().Where(p => partyIds.Contains(p.PartyId))
                .Select(p => new { p.PartyId, p.LastName, p.FirstName }).ToListAsync(ct))
            .ToDictionary(p => p.PartyId, p => $"{p.LastName} {p.FirstName}".Trim());
        var legalEntityNames = await _context.LegalEntities.AsNoTracking().Where(l => allowedLegalEntities.Contains(l.Id))
            .ToDictionaryAsync(l => l.Id, l => l.Name, ct);

        var typeCodes = rows.Select(r => r.LeaveTypeCode).Where(c => c.Length > 0).Distinct().ToList();
        var typesByCode = (await _context.TaLeaveTypes.AsNoTracking().Where(t => typeCodes.Contains(t.Code)).ToListAsync(ct))
            .GroupBy(t => t.Code).ToDictionary(g => g.Key, g => g.ToList());

        var employeeIds = employees.Values.SelectMany(g => g).Select(e => e.Id).Distinct().ToList();
        var years = rows.Where(r => r.Year.HasValue).Select(r => (short)r.Year!.Value).Distinct().ToList();
        var existing = new Dictionary<(Guid, Guid, int, int?), TaLeaveEntitlement>();
        if (employeeIds.Count > 0 && years.Count > 0)
        {
            var query = _context.TaLeaveEntitlements.Where(e => employeeIds.Contains(e.EmployeeId) && years.Contains(e.Year));
            if (!trackExisting) query = query.AsNoTracking();
            existing = (await query.ToListAsync(ct)).ToDictionary(e => (e.EmployeeId, e.LeaveTypeId, (int)e.Year, (int?)e.Month));
        }

        // ---- Từng dòng
        var plan = new List<PlannedRow>(rows.Count);
        var firstRowOf = new Dictionary<(Guid, Guid, int, int?), int>();
        foreach (var dto in rows)
        {
            var errors = dto.Errors; // lỗi định dạng của năm / tháng / số ngày đã có từ lúc đọc tệp

            EmployeeRef? employee = null;
            if (dto.EmployeeCode.Length == 0) errors.Insert(0, "Thiếu mã nhân viên.");
            else
            {
                employee = Match(employees, dto.EmployeeCode);
                if (employee == null) errors.Insert(0, $"Không tìm thấy nhân viên {dto.EmployeeCode} trong phạm vi bạn được nhập quỹ phép.");
            }
            if (employee != null)
            {
                dto.EmployeeId = employee.Id;
                dto.EmployeeCode = employee.Code;
                dto.EmployeeName = names.GetValueOrDefault(employee.PartyId) ?? employee.Code;
                dto.LegalEntityId = employee.LegalEntityId;
                dto.LegalEntityName = legalEntityNames.GetValueOrDefault(employee.LegalEntityId);
            }

            if (dto.LeaveTypeCode.Length == 0) errors.Add("Thiếu mã loại nghỉ.");
            else if (employee != null)
            {
                // Loại nghỉ dùng được cho nhân viên: dùng chung hoặc cùng pháp nhân (ưu tiên loại riêng của pháp nhân).
                var candidates = typesByCode.GetValueOrDefault(dto.LeaveTypeCode) ?? new List<TaLeaveType>();
                var type = candidates.Where(t => t.LegalEntityId == null || t.LegalEntityId == employee.LegalEntityId)
                    .OrderByDescending(t => t.LegalEntityId.HasValue).FirstOrDefault();
                var typeError = candidates.Count == 0
                    ? $"Không có loại nghỉ {dto.LeaveTypeCode}."
                    : TaLeaveEntitlementWriteService.LeaveTypeError(type ?? candidates[0], employee.LegalEntityId)?.Message;
                if (typeError != null) errors.Add(typeError);
                else
                {
                    dto.LeaveTypeId = type!.Id;
                    dto.LeaveTypeName = type.Name;
                }
            }

            if (dto.Note is { Length: > TaLeaveEntitlement.NoteMaxLength }) errors.Add($"Ghi chú tối đa {TaLeaveEntitlement.NoteMaxLength} ký tự.");

            TaLeaveEntitlement? current = null;
            var monthKnown = dto.MonthText.Length == 0 || dto.Month.HasValue;
            if (employee != null && dto.LeaveTypeId.HasValue && dto.Year.HasValue && monthKnown)
            {
                var key = (employee.Id, dto.LeaveTypeId.Value, dto.Year.Value, dto.Month);
                if (firstRowOf.TryGetValue(key, out var firstRow)) errors.Add($"Trùng nhân viên, loại nghỉ, năm và tháng với dòng {firstRow}.");
                else firstRowOf[key] = dto.RowNumber;

                if (existing.TryGetValue(key, out current))
                {
                    dto.Action = TaLeaveEntitlementImportActions.Update;
                    dto.CurrentDays = current.Days;
                }
                else dto.Action = TaLeaveEntitlementImportActions.Create;
            }
            plan.Add(new PlannedRow(dto, current));
        }

        var valid = plan.Where(p => p.Row.IsValid).Select(p => p.Row).ToList();
        var preview = new TaLeaveEntitlementImportPreviewDto
        {
            FileName = file.FileName,
            TotalRows = plan.Count,
            ValidRows = valid.Count,
            ErrorRows = plan.Count - valid.Count,
            ToCreate = valid.Count(r => r.Action == TaLeaveEntitlementImportActions.Create),
            ToUpdate = valid.Count(r => r.Action == TaLeaveEntitlementImportActions.Update),
            EmployeeCount = codes.Count,
            CanCommit = valid.Count == plan.Count,
            Rows = plan.Select(p => p.Row).ToList(),
        };
        return Result<Analysis>.Ok(new Analysis(preview, plan));
    }

    /// <summary>Khớp mã nhân viên không phân biệt hoa thường; có nhiều hồ sơ chỉ khác hoa thường thì phải khớp chính xác.</summary>
    private static EmployeeRef? Match(Dictionary<string, List<EmployeeRef>> employees, string code)
    {
        if (!employees.TryGetValue(code, out var candidates)) return null;
        return candidates.FirstOrDefault(e => e.Code == code) ?? (candidates.Count == 1 ? candidates[0] : null);
    }

    /// <summary>Tách tệp thành các dòng thô và kiểm định dạng của năm / tháng / số ngày; chưa tra cứu dữ liệu.</summary>
    private static Result<List<TaLeaveEntitlementImportRowDto>> ReadRows(IUploadedFile file)
    {
        if (file.Length == 0) return Fail<List<TaLeaveEntitlementImportRowDto>>("INVALID_FILE", "Tệp rỗng.");
        if (file.Length > MaxFileBytes) return Fail<List<TaLeaveEntitlementImportRowDto>>("FILE_TOO_LARGE", "Tệp quá lớn (tối đa 5 MB).");

        StudentExcelPackageHelper.ParsedTabularData parsed;
        try
        {
            using var stream = file.OpenReadStream();
            parsed = StudentExcelPackageHelper.ParseFile(stream, file.FileName, MaxRows + 1);
        }
        catch (Exception ex) when (ex is InvalidDataException or System.Xml.XmlException or IOException)
        {
            return Fail<List<TaLeaveEntitlementImportRowDto>>("INVALID_FILE", ex is InvalidDataException ? ex.Message : "Không đọc được tệp. Hãy dùng file mẫu .xlsx.");
        }

        var headers = parsed.Headers.Where(h => !string.IsNullOrWhiteSpace(h)).GroupBy(TaImportText.HeaderKey).ToDictionary(g => g.Key, g => g.First());
        string? Header(string column) => headers.GetValueOrDefault(TaImportText.HeaderKey(column));
        var missing = RequiredColumns.Where(c => Header(c) == null).Select(c => c.TrimEnd(' ', '*')).ToList();
        if (missing.Count > 0)
            return Fail<List<TaLeaveEntitlementImportRowDto>>("TEMPLATE_MISMATCH", $"Tệp thiếu cột: {string.Join(", ", missing)}. Hãy dùng file mẫu.");

        var dataRows = parsed.Rows.Where(r => r.Values.Any(v => !string.IsNullOrWhiteSpace(v))).ToList();
        if (dataRows.Count == 0) return Fail<List<TaLeaveEntitlementImportRowDto>>("EMPTY_FILE", "Tệp chưa có dòng dữ liệu nào.");
        if (dataRows.Count > MaxRows) return Fail<List<TaLeaveEntitlementImportRowDto>>("TOO_MANY_ROWS", $"Tối đa {MaxRows} dòng mỗi lần nhập.");

        string Cell(Dictionary<string, string> row, string column)
        {
            var header = Header(column);
            return header != null && row.TryGetValue(header, out var value) ? value.Trim() : string.Empty;
        }

        var rows = new List<TaLeaveEntitlementImportRowDto>(dataRows.Count);
        for (var i = 0; i < dataRows.Count; i++)
        {
            var row = dataRows[i];
            var note = Cell(row, ColNote);
            var dto = new TaLeaveEntitlementImportRowDto
            {
                RowNumber = i + 2, // dòng 1 là tiêu đề
                EmployeeCode = Cell(row, ColEmployee),
                LeaveTypeCode = Cell(row, ColLeaveType).ToUpperInvariant(), // mã danh mục TA luôn lưu viết hoa
                YearText = Cell(row, ColYear),
                MonthText = Cell(row, ColMonth),
                DaysText = Cell(row, ColDays),
                Note = note.Length == 0 ? null : note,
            };

            if (dto.YearText.Length == 0) dto.Errors.Add("Thiếu năm.");
            else if (TryWholeNumber(dto.YearText, out var year) && year is >= TaLeaveEntitlement.MinYear and <= TaLeaveEntitlement.MaxYear) dto.Year = year;
            else dto.Errors.Add($"Năm \"{dto.YearText}\" không hợp lệ ({TaLeaveEntitlement.MinYear}–{TaLeaveEntitlement.MaxYear}).");

            if (dto.MonthText.Length > 0)
            {
                if (TryWholeNumber(dto.MonthText, out var month) && month is >= 1 and <= 12) dto.Month = month;
                else dto.Errors.Add($"Tháng \"{dto.MonthText}\" không hợp lệ (1–12, hoặc để trống nếu cấp cho cả năm).");
            }

            if (dto.DaysText.Length == 0) dto.Errors.Add("Thiếu số ngày.");
            else if (!TryDecimal(dto.DaysText, out var days)) dto.Errors.Add($"Số ngày \"{dto.DaysText}\" không phải là số.");
            else if (TaLeaveEntitlement.DaysError(days) is { } daysError) dto.Errors.Add(daysError);
            else dto.Days = days;

            rows.Add(dto);
        }
        return Result<List<TaLeaveEntitlementImportRowDto>>.Ok(rows);
    }

    /// <summary>Số thập phân viết kiểu Việt Nam ("1,5") hoặc kiểu Excel ("1.5"); không nhận dấu phân cách hàng nghìn.</summary>
    private static bool TryDecimal(string text, out decimal value)
        => decimal.TryParse(text.Replace(',', '.'), NumberStyles.AllowDecimalPoint | NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out value);

    /// <summary>Số nguyên; Excel có thể trả "2026.0" cho ô số.</summary>
    private static bool TryWholeNumber(string text, out int value)
    {
        value = 0;
        if (!TryDecimal(text, out var number) || number != decimal.Truncate(number) || Math.Abs(number) > 100000) return false;
        value = (int)number;
        return true;
    }

    // ------------------------------------------------------------ Helpers

    /// <summary>Cổng fail-closed của service: chưa đăng nhập hoặc không có quyền nhập ở bất kỳ pháp nhân nào → từ chối.</summary>
    private async Task<Result?> DenyAsync(CancellationToken ct)
    {
        if (UserId is not { } userId) return Result.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
        // Rule 40: .import là quyền độc lập — có ta.leave_balance.edit mà không có ta.leave_balance.import thì không được nhập.
        return await _permissions.HasAnyScopePermissionAsync(userId, ImportPermission, ct)
            ? null
            : Result.Fail("FORBIDDEN", $"Bạn không có quyền {ImportPermission}.");
    }

    private static Result<T> Fail<T>(Result failure) => Result<T>.Fail(failure.ErrorCode!, failure.Message!);

    private static Result<T> Fail<T>(string code, string message) => Result<T>.Fail(code, message);
}
