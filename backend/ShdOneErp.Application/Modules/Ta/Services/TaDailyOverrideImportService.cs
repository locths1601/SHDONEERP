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
/// Nhập đổi ca theo ngày từ Excel / CSV (TA_CORE_SPEC_V1 §7 — Lịch, ticket T10). Mỗi dòng: mã nhân viên × ngày × mã mẫu ngày.
///  - Quyền <c>ta.schedule.import</c> tại pháp nhân của nhân viên; không cần và không thay được bằng <c>ta.schedule.edit</c>.
///    Nhân viên ngoài phạm vi được báo như "không tìm thấy" để không lộ hồ sơ của pháp nhân khác.
///  - Xem trước và lưu dùng CHUNG một lần đọc + kiểm tra (<see cref="AnalyzeAsync"/>): lưu là đọc lại chính tệp đó,
///    còn bất kỳ dòng lỗi nào thì không ghi dòng nào.
///  - Tệp hợp lệ được ghi theo từng lô như đổi ca hàng loạt (<see cref="TaDailyOverrideChunkWriter"/>, T37): lô bị người
///    khác tranh chấp không lưu và được báo trong kết quả; lưu lại chính tệp đó là an toàn (ngày đã lưu được ghi đè).
///  - Ngày đã có đổi ca thì ghi đè và nguồn thành <see cref="TaDailyOverrideSources.Import"/>.
///  - Giới hạn như đổi ca hàng loạt: tối đa 200 nhân viên, các ngày nằm trong 62 ngày liên tiếp.
///  - T39: các dòng có thể đến từ lưới trên màn hình (<see cref="PreviewRowsAsync"/> / <see cref="CommitRowsAsync"/>) thay vì
///    từ tệp — chỉ khác bước tách dòng (<c>ReadRows</c>); kiểm tra, khóa kỳ và ghi theo lô là một.
///  - Kênh sửa (sửa ca trực tiếp trên Bảng phân ca — <see cref="GridPatternsAsync"/> / <see cref="PreviewGridAsync"/> /
///    <see cref="CommitGridAsync"/>): cùng các dòng của lưới, nhưng quyền là <c>ta.schedule.edit</c> (cổng chung và theo
///    pháp nhân của từng nhân viên) và đổi ca được ghi với nguồn <see cref="TaDailyOverrideSources.Manual"/>.
///    Không kênh nào chấp nhận quyền của kênh kia (rule 40).
/// </summary>
public class TaDailyOverrideImportService : ITaDailyOverrideImportService
{
    public const string ImportPermission = "ta.schedule.import";
    public const string EditPermission = "ta.schedule.edit";
    public const int MaxEmployees = TaScheduleWriteService.MaxBulkEmployees;
    public const int MaxDays = TaScheduleWriteService.MaxBulkDays;
    public const int MaxRows = MaxEmployees * MaxDays;
    public const int MaxReasonLength = 500;
    public const long MaxFileBytes = 5 * 1024 * 1024;
    public const string TemplateFileName = "Mau_nhap_doi_ca.xlsx";

    // Tiêu đề cột của file mẫu (khi đọc: không phân biệt dấu, hoa thường, dấu "*").
    public const string ColEmployee = "Mã NV *";
    public const string ColDate = "Ngày *";
    public const string ColPattern = "Mã mẫu ngày *";
    public const string ColReason = "Lý do";
    private static readonly string[] Columns = { ColEmployee, ColDate, ColPattern, ColReason };
    private static readonly string[] RequiredColumns = { ColEmployee, ColDate, ColPattern };

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly ITaScheduleReadService _read;
    private readonly ITaPeriodLockGuard _periodLock;

    /// <param name="periodLock">Kiểm kỳ đã khóa (T30/T31) — DI luôn cấp; NULL = bộ mặc định trên cùng DbContext.</param>
    public TaDailyOverrideImportService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions, ITaScheduleReadService read,
        ITaPeriodLockGuard? periodLock = null)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
        _read = read;
        _periodLock = periodLock ?? new TaPeriodLockGuard(context);
    }

    private Guid? UserId => _currentUser.UserId;

    // ------------------------------------------------------------ File mẫu

    public async Task<Result<DownloadedFile>> TemplateAsync(CancellationToken ct = default)
    {
        var denied = await DenyAsync(ImportChannel, ct);
        if (denied != null) return Fail<DownloadedFile>(denied);

        // Danh mục mẫu ngày người gọi được dùng — đọc qua stored procedure (rule 15), đã lọc theo quyền nhập.
        var patterns = await _read.GetImportPatternsAsync(ct);
        var patternRows = patterns.Select(p => (IReadOnlyList<string?>)new[]
        {
            p.Code,
            StudentExcelPackageHelper.SanitizeSpreadsheetFormula(p.Name),
            p.ShiftCode ?? "Ngày nghỉ",
            p.StartOffsetMinutes.HasValue && p.EndOffsetMinutes.HasValue
                ? $"{TaShift.Format(p.StartOffsetMinutes.Value)} – {TaShift.Format(p.EndOffsetMinutes.Value)}"
                : string.Empty,
            StudentExcelPackageHelper.SanitizeSpreadsheetFormula(p.LegalEntityName ?? "Dùng chung"),
        }).ToList();
        var guide = new List<IReadOnlyList<string?>>
        {
            new[] { ColEmployee, "Bắt buộc", "Mã nhân viên thuộc pháp nhân bạn được nhập đổi ca (VD: SHD260001)." },
            new[] { ColDate, "Bắt buộc", "dd/MM/yyyy — ngày được đổi ca. Mỗi nhân viên một dòng cho mỗi ngày." },
            new[] { ColPattern, "Bắt buộc", "Mã ở sheet \"Mẫu ngày\": mẫu dùng chung hoặc mẫu riêng của pháp nhân của nhân viên." },
            new[] { ColReason, "Không bắt buộc", $"Tối đa {MaxReasonLength} ký tự." },
            new[] { "Giới hạn", "", $"Mỗi tệp tối đa {MaxEmployees} nhân viên; các ngày trong tệp nằm trong {MaxDays} ngày liên tiếp." },
            new[] { "Ghi đè", "", "Ngày đã có đổi ca sẽ được ghi đè bằng mẫu ngày trong tệp và ghi nguồn \"Nhập Excel\"." },
            new[] { "Lưu", "", "Tệp còn dòng lỗi thì không dòng nào được lưu — sửa tệp rồi tải lên lại." },
        };
        var bytes = StudentExcelPackageHelper.BuildXlsx(
            new StudentExcelPackageHelper.ExcelSheetInput("Đổi ca", Columns, Array.Empty<IReadOnlyList<string?>>()),
            new StudentExcelPackageHelper.ExcelSheetInput("Mẫu ngày", new[] { "Mã mẫu ngày", "Tên mẫu ngày", "Ca", "Giờ ca", "Pháp nhân" }, patternRows),
            new StudentExcelPackageHelper.ExcelSheetInput("Hướng dẫn", new[] { "Cột", "Bắt buộc", "Cách nhập" }, guide));
        return Result<DownloadedFile>.Ok(new DownloadedFile
        {
            Content = new MemoryStream(bytes),
            FileName = TemplateFileName,
            ContentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        });
    }

    // ------------------------------------------------------------ Xem trước / Lưu

    public Task<Result<TaDailyOverrideImportPreviewDto>> PreviewAsync(IUploadedFile file, CancellationToken ct = default)
        => AnalyzeAsync(() => ReadRows(file), FileSource(file), ImportChannel, ct);

    public async Task<Result<TaDailyOverrideImportCommitResultDto>> CommitAsync(IUploadedFile file, CancellationToken ct = default)
        => await CommitAnalysisAsync(await AnalyzeAsync(() => ReadRows(file), FileSource(file), ImportChannel, ct), FileSource(file), ImportChannel, ct);

    // ------------------------------------------------------------ Lưới trên màn hình (T39)

    public async Task<Result<IReadOnlyList<TaDailyOverrideImportPatternDto>>> PatternsAsync(CancellationToken ct = default)
    {
        var denied = await DenyAsync(ImportChannel, ct);
        if (denied != null) return Fail<IReadOnlyList<TaDailyOverrideImportPatternDto>>(denied);
        // Cùng stored procedure với sheet "Mẫu ngày" của file mẫu (đã lọc theo quyền nhập) — rule 15.
        return Result<IReadOnlyList<TaDailyOverrideImportPatternDto>>.Ok(await _read.GetImportPatternsAsync(ct));
    }

    public Task<Result<TaDailyOverrideImportPreviewDto>> PreviewRowsAsync(TaDailyOverrideImportRowsRequest request, CancellationToken ct = default)
        => AnalyzeAsync(() => ReadRows(request, ImportChannel), GridSource, ImportChannel, ct);

    public async Task<Result<TaDailyOverrideImportCommitResultDto>> CommitRowsAsync(TaDailyOverrideImportRowsRequest request, CancellationToken ct = default)
        => await CommitAnalysisAsync(await AnalyzeAsync(() => ReadRows(request, ImportChannel), GridSource, ImportChannel, ct), GridSource, ImportChannel, ct);

    // ------------------------------------------------------------ Kênh sửa: lưới của Bảng phân ca (ta.schedule.edit)

    public async Task<Result<IReadOnlyList<TaDailyOverrideImportPatternDto>>> GridPatternsAsync(CancellationToken ct = default)
    {
        var denied = await DenyAsync(EditChannel, ct);
        if (denied != null) return Fail<IReadOnlyList<TaDailyOverrideImportPatternDto>>(denied);
        // SP riêng lọc theo ta.schedule.edit (migration 20261207_0190) — rule 15 / rule 40.
        return Result<IReadOnlyList<TaDailyOverrideImportPatternDto>>.Ok(await _read.GetGridPatternsAsync(ct));
    }

    public Task<Result<TaDailyOverrideImportPreviewDto>> PreviewGridAsync(TaDailyOverrideImportRowsRequest request, CancellationToken ct = default)
        => AnalyzeAsync(() => ReadRows(request, EditChannel), GridSource, EditChannel, ct);

    public async Task<Result<TaDailyOverrideImportCommitResultDto>> CommitGridAsync(TaDailyOverrideImportRowsRequest request, CancellationToken ct = default)
        => await CommitAnalysisAsync(await AnalyzeAsync(() => ReadRows(request, EditChannel), GridSource, EditChannel, ct), GridSource, EditChannel, ct);

    // ------------------------------------------------------------ Kênh: quyền yêu cầu + nguồn ghi (nhập ≠ sửa, rule 40)

    /// <summary>
    /// Quyền mà kênh đòi hỏi (cổng chung và theo pháp nhân của từng nhân viên), nguồn ghi vào đổi ca và lời nhắn.
    /// Kiểm tra dòng, khóa kỳ và ghi theo lô là một cho cả hai kênh.
    /// </summary>
    /// <param name="Verb">Động từ trong lời nhắn giới hạn: "nhập" (tệp / ngăn nhập) hay "sửa" (sửa trên Bảng phân ca).</param>
    private sealed record Channel(string Permission, string WriteSource, string ScopePhrase, string SavedPrefix, string Verb);

    private static readonly Channel ImportChannel = new(ImportPermission, TaDailyOverrideSources.Import, "nhập đổi ca", "Đã nhập đổi ca", "nhập");

    private static readonly Channel EditChannel = new(EditPermission, TaDailyOverrideSources.Manual, "sửa đổi ca", "Đã lưu đổi ca", "sửa");

    // ------------------------------------------------------------ Lưu (dùng chung cho tệp và lưới)

    /// <summary>Lời nhắn khác nhau giữa nhập từ tệp và nhập bằng lưới; mọi kiểm tra và cách ghi là một.</summary>
    private sealed record ImportSource(string FileName, string DateFormat, Func<IReadOnlyList<int>, string> HasErrors, string RetryHint);

    private static ImportSource FileSource(IUploadedFile file) => new(file.FileName, "dd/MM/yyyy",
        bad => $"Tệp còn {bad.Count} dòng lỗi (dòng {string.Join(", ", bad.Take(10))}{(bad.Count > 10 ? "…" : string.Empty)}). Không có dòng nào được lưu — hãy sửa tệp rồi tải lên lại.",
        "Hãy xem trước lại rồi lưu lại chính tệp này.");

    private static readonly ImportSource GridSource = new(string.Empty, "yyyy-MM-dd",
        bad => $"Còn {bad.Count} ô lỗi. Không có ô nào được lưu — hãy sửa các ô lỗi rồi kiểm tra lại.",
        "Hãy kiểm tra lại rồi lưu lần nữa.");

    private async Task<Result<TaDailyOverrideImportCommitResultDto>> CommitAnalysisAsync(
        Result<TaDailyOverrideImportPreviewDto> analysis, ImportSource source, Channel channel, CancellationToken ct)
    {
        if (!analysis.Success) return Fail<TaDailyOverrideImportCommitResultDto>(analysis);

        var preview = analysis.Data!;
        var rows = preview.Rows;
        // T31: có ngày thuộc kỳ đã khóa → báo đúng mã khóa kỳ (dòng đó cũng đã là dòng lỗi của bản xem trước); không lưu dòng nào.
        var lockedDays = rows.Where(r => r.EmployeeId.HasValue && r.LegalEntityId.HasValue && r.WorkDate.HasValue)
            .Select(r => new TaDailyOverrideDay(r.EmployeeId!.Value, r.LegalEntityId!.Value, DateOnly.FromDateTime(r.WorkDate!.Value),
                r.DailyPatternId ?? Guid.Empty, r.Reason)).ToList();
        if (await TaScheduleWriteService.FirstLockedDayAsync(_periodLock, lockedDays, ct) is { } locked)
            return Fail<TaDailyOverrideImportCommitResultDto>(locked.ErrorCode!, locked.Message!);
        if (!preview.CanCommit)
            return Fail<TaDailyOverrideImportCommitResultDto>("IMPORT_HAS_ERRORS",
                source.HasErrors(preview.Rows.Where(r => !r.IsValid).Select(r => r.RowNumber).ToList()));

        var result = new TaDailyOverrideImportCommitResultDto
        {
            EmployeeCount = preview.EmployeeCount, FromDate = preview.FromDate!.Value, ToDate = preview.ToDate!.Value,
        };
        // Ghi theo lô, theo thứ tự nhân viên xuất hiện trong tệp; "thêm" hay "ghi đè" được xác định lại lúc ghi từng lô.
        var days = rows.Select(row => new TaDailyOverrideDay(row.EmployeeId!.Value, row.LegalEntityId!.Value,
            DateOnly.FromDateTime(row.WorkDate!.Value), row.DailyPatternId!.Value, row.Reason)).ToList();
        await new TaDailyOverrideChunkWriter(_context).WriteAsync(days, channel.WriteSource, UserId, result, ct);

        if (result.Chunks.All(chunk => !chunk.Saved))
            // Người khác vừa đổi ca cho cùng nhân viên / ngày (unique EmployeeId + WorkDate) ở mọi lô.
            return Fail<TaDailyOverrideImportCommitResultDto>(TaDailyOverrideChunkWriter.ConflictCode,
                "Có ngày vừa được người khác đổi ca. Không có dòng nào được lưu — vui lòng xem trước lại rồi lưu.");
        var saved = $"{channel.SavedPrefix}: thêm {result.Created}, ghi đè {result.Updated} ngày.";
        return Result<TaDailyOverrideImportCommitResultDto>.Ok(result, result.Failed == 0
            ? saved
            : $"{saved} {TaDailyOverrideChunkWriter.DescribeNotSaved(result)} {source.RetryHint}");
    }

    // ------------------------------------------------------------ Đọc + kiểm tra (dùng chung cho tệp / lưới, xem trước / lưu)

    /// <summary>Một dòng của tệp hoặc một ô của lưới sau khi tách giá trị, trước khi tra cứu.</summary>
    private sealed record RawRow(TaDailyOverrideImportRowDto Dto, DateOnly? Date);

    /// <summary>
    /// Chỉ đọc: không theo dõi và không ghi gì. Lưu thì ghi theo lô từ các dòng hợp lệ trả về ở đây.
    /// <paramref name="read"/> chỉ được gọi sau cổng quyền.
    /// </summary>
    private async Task<Result<TaDailyOverrideImportPreviewDto>> AnalyzeAsync(Func<Result<List<RawRow>>> read, ImportSource source, Channel channel, CancellationToken ct)
    {
        var denied = await DenyAsync(channel, ct);
        if (denied != null) return Fail<TaDailyOverrideImportPreviewDto>(denied);
        var userId = UserId!.Value;

        return await AnalyzeRowsAsync(read(), source, channel, userId, ct);
    }

    private async Task<Result<TaDailyOverrideImportPreviewDto>> AnalyzeRowsAsync(Result<List<RawRow>> read, ImportSource source, Channel channel, Guid userId, CancellationToken ct)
    {
        if (!read.Success) return Fail<TaDailyOverrideImportPreviewDto>(read);
        var rows = read.Data!;

        // ---- Giới hạn của cả tệp (giống đổi ca hàng loạt)
        var codes = rows.Select(r => r.Dto.EmployeeCode).Where(c => c.Length > 0).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        if (codes.Count > MaxEmployees)
            return Fail<TaDailyOverrideImportPreviewDto>("TOO_MANY_EMPLOYEES", $"Có {codes.Count} nhân viên; mỗi lần {channel.Verb} tối đa {MaxEmployees} nhân viên.");

        var dates = rows.Where(r => r.Date.HasValue).Select(r => r.Date!.Value).ToList();
        DateOnly? minDate = dates.Count > 0 ? dates.Min() : null;
        DateOnly? maxDate = dates.Count > 0 ? dates.Max() : null;
        if (minDate.HasValue && maxDate!.Value.DayNumber - minDate.Value.DayNumber + 1 > MaxDays)
            return Fail<TaDailyOverrideImportPreviewDto>("DATE_RANGE_TOO_LONG",
                $"Các ngày cần {channel.Verb} trải từ {Vi(minDate.Value)} đến {Vi(maxDate.Value)} ({maxDate.Value.DayNumber - minDate.Value.DayNumber + 1} ngày); mỗi lần {channel.Verb} tối đa {MaxDays} ngày.");

        // ---- Tra cứu một lần cho cả tệp
        // Mã nhân viên: tìm cả dạng viết hoa để kết quả không phụ thuộc collation của cột.
        var lookupCodes = codes.Concat(codes.Select(c => c.ToUpperInvariant())).Distinct().ToList();
        var found = await _context.Employees.AsNoTracking()
            .Where(e => lookupCodes.Contains(e.EmployeeCode) && !e.IsDeleted)
            .Select(e => new EmployeeRef(e.Id, e.EmployeeCode, e.LegalEntityId, e.PartyId)).ToListAsync(ct);

        // Phạm vi: chỉ nhân viên của pháp nhân mà người gọi có quyền của kênh (nhập / sửa) mới được coi là "tìm thấy".
        var allowedLegalEntities = new HashSet<Guid>();
        foreach (var le in found.Select(e => e.LegalEntityId).Distinct())
            if (await _permissions.HasPermissionAsync(userId, channel.Permission, le, cancellationToken: ct))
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

        var patternCodes = rows.Select(r => r.Dto.PatternCode).Where(c => c.Length > 0).Distinct().ToList();
        var patternsByCode = (await _context.TaDailyPatterns.AsNoTracking().Where(p => patternCodes.Contains(p.Code)).ToListAsync(ct))
            .GroupBy(p => p.Code).ToDictionary(g => g.Key, g => g.ToList());

        var employeeIds = employees.Values.SelectMany(g => g).Select(e => e.Id).Distinct().ToList();
        var existing = new Dictionary<(Guid EmployeeId, DateOnly WorkDate), TaDailyOverride>();
        if (employeeIds.Count > 0 && minDate.HasValue)
        {
            var from = minDate.Value;
            var to = maxDate!.Value;
            existing = (await _context.TaDailyOverrides.AsNoTracking()
                    .Where(o => employeeIds.Contains(o.EmployeeId) && o.WorkDate >= from && o.WorkDate <= to).ToListAsync(ct))
                .ToDictionary(o => (o.EmployeeId, o.WorkDate));
        }

        // Mã mẫu ngày đang có của các ngày sẽ bị ghi đè + mã ca của mẫu ngày trong tệp — chỉ để hiển thị.
        var currentPatternIds = existing.Values.Select(o => o.DailyPatternId).Distinct().ToList();
        var currentPatternCodes = await _context.TaDailyPatterns.AsNoTracking().Where(p => currentPatternIds.Contains(p.Id))
            .ToDictionaryAsync(p => p.Id, p => p.Code, ct);
        var shiftIds = patternsByCode.Values.SelectMany(g => g).Where(p => p.ShiftId.HasValue).Select(p => p.ShiftId!.Value).Distinct().ToList();
        var shiftCodes = await _context.TaShifts.AsNoTracking().Where(s => shiftIds.Contains(s.Id)).ToDictionaryAsync(s => s.Id, s => s.Code, ct);

        // T31: kỳ đã khóa của các pháp nhân trong tệp — ngày thuộc kỳ đã khóa là dòng lỗi.
        var lockedPeriods = minDate.HasValue && allowedLegalEntities.Count > 0
            ? await _periodLock.ListLockedAsync(allowedLegalEntities, minDate.Value, maxDate!.Value, ct)
            : Array.Empty<TaLockedPeriod>();

        // ---- Từng dòng
        var plan = new List<TaDailyOverrideImportRowDto>(rows.Count);
        var firstRowOf = new Dictionary<(Guid, DateOnly), int>();
        foreach (var raw in rows)
        {
            var dto = raw.Dto;
            var errors = dto.Errors;

            EmployeeRef? employee = null;
            if (dto.EmployeeCode.Length == 0) errors.Add("Thiếu mã nhân viên.");
            else
            {
                employee = Match(employees, dto.EmployeeCode);
                if (employee == null)
                    errors.Add($"Không tìm thấy nhân viên {dto.EmployeeCode} trong phạm vi bạn được {channel.ScopePhrase}.");
            }
            if (employee != null)
            {
                dto.EmployeeId = employee.Id;
                dto.EmployeeCode = employee.Code;
                dto.EmployeeName = names.GetValueOrDefault(employee.PartyId) ?? employee.Code;
                dto.LegalEntityId = employee.LegalEntityId;
                dto.LegalEntityName = legalEntityNames.GetValueOrDefault(employee.LegalEntityId);
            }

            if (dto.DateText.Length == 0) errors.Add("Thiếu ngày.");
            else if (raw.Date == null) errors.Add($"Ngày \"{dto.DateText}\" không đúng định dạng {source.DateFormat}.");
            else dto.WorkDate = raw.Date.Value.ToDateTime(TimeOnly.MinValue);

            if (dto.PatternCode.Length == 0) errors.Add("Thiếu mã mẫu ngày.");
            else if (employee != null)
            {
                // Mẫu ngày dùng được cho nhân viên: dùng chung hoặc cùng pháp nhân (ưu tiên mẫu riêng của pháp nhân).
                var candidates = patternsByCode.GetValueOrDefault(dto.PatternCode) ?? new List<TaDailyPattern>();
                var pattern = candidates.Where(p => p.IsUsableFrom(employee.LegalEntityId)).OrderByDescending(p => p.LegalEntityId.HasValue).FirstOrDefault();
                if (pattern == null)
                    errors.Add(candidates.Count > 0
                        ? $"Mẫu ngày {dto.PatternCode} thuộc pháp nhân khác với nhân viên."
                        : $"Không có mẫu ngày {dto.PatternCode}.");
                else if (!pattern.IsActive) errors.Add($"Mẫu ngày {dto.PatternCode} đang ngừng sử dụng.");
                else
                {
                    dto.DailyPatternId = pattern.Id;
                    dto.DailyPatternName = pattern.Name;
                    dto.ShiftCode = pattern.ShiftId.HasValue ? shiftCodes.GetValueOrDefault(pattern.ShiftId.Value) : null;
                }
            }

            if (dto.Reason is { Length: > MaxReasonLength }) errors.Add($"Lý do tối đa {MaxReasonLength} ký tự.");

            if (employee != null && raw.Date.HasValue
                && TaPeriodLock.Covering(lockedPeriods, employee.LegalEntityId, raw.Date.Value) is { } lockedPeriod)
                errors.Add(TaPeriodLock.RowMessage(lockedPeriod, raw.Date.Value));

            if (employee != null && raw.Date.HasValue)
            {
                var key = (employee.Id, raw.Date.Value);
                if (firstRowOf.TryGetValue(key, out var firstRow)) errors.Add($"Trùng nhân viên và ngày với dòng {firstRow}.");
                else firstRowOf[key] = dto.RowNumber;

                if (existing.TryGetValue(key, out var current))
                {
                    dto.Action = TaDailyOverrideImportActions.Update;
                    dto.CurrentPatternCode = currentPatternCodes.GetValueOrDefault(current.DailyPatternId);
                    dto.CurrentSource = current.Source;
                }
                else dto.Action = TaDailyOverrideImportActions.Create;
            }
            plan.Add(dto);
        }

        var valid = plan.Where(row => row.IsValid).ToList();
        var preview = new TaDailyOverrideImportPreviewDto
        {
            FileName = source.FileName,
            TotalRows = plan.Count,
            ValidRows = valid.Count,
            ErrorRows = plan.Count - valid.Count,
            ToCreate = valid.Count(r => r.Action == TaDailyOverrideImportActions.Create),
            ToUpdate = valid.Count(r => r.Action == TaDailyOverrideImportActions.Update),
            EmployeeCount = codes.Count,
            FromDate = minDate?.ToDateTime(TimeOnly.MinValue),
            ToDate = maxDate?.ToDateTime(TimeOnly.MinValue),
            CanCommit = valid.Count == plan.Count,
            Rows = plan,
        };
        return Result<TaDailyOverrideImportPreviewDto>.Ok(preview);
    }

    private sealed record EmployeeRef(Guid Id, string Code, Guid LegalEntityId, Guid PartyId);

    /// <summary>Khớp mã nhân viên không phân biệt hoa thường; có nhiều hồ sơ chỉ khác hoa thường thì phải khớp chính xác.</summary>
    private static EmployeeRef? Match(Dictionary<string, List<EmployeeRef>> employees, string code)
    {
        if (!employees.TryGetValue(code, out var candidates)) return null;
        return candidates.FirstOrDefault(e => e.Code == code) ?? (candidates.Count == 1 ? candidates[0] : null);
    }

    /// <summary>Tách tệp thành các dòng thô (mã nhân viên, ngày, mã mẫu ngày, lý do); chưa tra cứu dữ liệu.</summary>
    private static Result<List<RawRow>> ReadRows(IUploadedFile file)
    {
        if (file.Length == 0) return Result<List<RawRow>>.Fail("INVALID_FILE", "Tệp rỗng.");
        if (file.Length > MaxFileBytes) return Result<List<RawRow>>.Fail("FILE_TOO_LARGE", "Tệp quá lớn (tối đa 5 MB).");

        StudentExcelPackageHelper.ParsedTabularData parsed;
        try
        {
            using var stream = file.OpenReadStream();
            parsed = StudentExcelPackageHelper.ParseFile(stream, file.FileName, MaxRows + 1);
        }
        catch (Exception ex) when (ex is InvalidDataException or System.Xml.XmlException or IOException)
        {
            return Result<List<RawRow>>.Fail("INVALID_FILE", ex is InvalidDataException ? ex.Message : "Không đọc được tệp. Hãy dùng file mẫu .xlsx.");
        }

        var headers = parsed.Headers.Where(h => !string.IsNullOrWhiteSpace(h)).GroupBy(TaImportText.HeaderKey).ToDictionary(g => g.Key, g => g.First());
        string? Header(string column) => headers.GetValueOrDefault(TaImportText.HeaderKey(column));
        var missing = RequiredColumns.Where(c => Header(c) == null).Select(c => c.TrimEnd(' ', '*')).ToList();
        if (missing.Count > 0)
            return Result<List<RawRow>>.Fail("TEMPLATE_MISMATCH", $"Tệp thiếu cột: {string.Join(", ", missing)}. Hãy dùng file mẫu.");

        var dataRows = parsed.Rows.Where(r => r.Values.Any(v => !string.IsNullOrWhiteSpace(v))).ToList();
        if (dataRows.Count == 0) return Result<List<RawRow>>.Fail("EMPTY_FILE", "Tệp chưa có dòng dữ liệu nào.");
        if (dataRows.Count > MaxRows)
            return Result<List<RawRow>>.Fail("TOO_MANY_ROWS",
                $"Tối đa {MaxRows} dòng mỗi lần nhập ({MaxEmployees} nhân viên × {MaxDays} ngày).");

        string Cell(Dictionary<string, string> row, string column)
        {
            var header = Header(column);
            return header != null && row.TryGetValue(header, out var value) ? value.Trim() : string.Empty;
        }

        var rows = new List<RawRow>(dataRows.Count);
        for (var i = 0; i < dataRows.Count; i++)
        {
            var row = dataRows[i];
            var dateText = Cell(row, ColDate);
            var reason = Cell(row, ColReason);
            rows.Add(new RawRow(
                new TaDailyOverrideImportRowDto
                {
                    RowNumber = i + 2, // dòng 1 là tiêu đề
                    EmployeeCode = Cell(row, ColEmployee),
                    DateText = dateText,
                    PatternCode = Cell(row, ColPattern).ToUpperInvariant(), // mã danh mục TA luôn lưu viết hoa
                    Reason = reason.Length == 0 ? null : reason,
                },
                dateText.Length > 0 && TaImportText.TryParseDate(dateText, out var date) ? date : null));
        }
        return Result<List<RawRow>>.Ok(rows);
    }

    /// <summary>
    /// Tách các ô của lưới (T39) thành dòng thô; chưa tra cứu dữ liệu. <c>RowNumber</c> = vị trí (đếm từ 0) trong
    /// <see cref="TaDailyOverrideImportRowsRequest.Rows"/>. Ngày phải là "yyyy-MM-dd" (lưới gửi ngày ISO, không theo định dạng hiển thị).
    /// </summary>
    private static Result<List<RawRow>> ReadRows(TaDailyOverrideImportRowsRequest? request, Channel channel)
    {
        var input = request?.Rows ?? new List<TaDailyOverrideImportRowInput?>();
        if (input.Count == 0) return Result<List<RawRow>>.Fail("EMPTY_ROWS", channel == EditChannel ? "Chưa có ô nào được sửa để lưu." : "Chưa có ô nào được sửa để nhập.");
        if (input.Count > MaxRows)
            return Result<List<RawRow>>.Fail("TOO_MANY_ROWS",
                $"Tối đa {MaxRows} ô mỗi lần {channel.Verb} ({MaxEmployees} nhân viên × {MaxDays} ngày).");

        var rows = new List<RawRow>(input.Count);
        for (var i = 0; i < input.Count; i++)
        {
            var item = input[i];
            var dateText = item?.WorkDate?.Trim() ?? string.Empty;
            var reason = item?.Reason?.Trim() ?? string.Empty;
            rows.Add(new RawRow(
                new TaDailyOverrideImportRowDto
                {
                    RowNumber = i,
                    EmployeeCode = item?.EmployeeCode?.Trim() ?? string.Empty,
                    DateText = dateText,
                    PatternCode = (item?.PatternCode?.Trim() ?? string.Empty).ToUpperInvariant(),
                    Reason = reason.Length == 0 ? null : reason,
                },
                DateOnly.TryParseExact(dateText, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date) ? date : null));
        }
        return Result<List<RawRow>>.Ok(rows);
    }

    // ------------------------------------------------------------ Helpers

    /// <summary>Cổng fail-closed của service: chưa đăng nhập hoặc không có quyền của kênh ở bất kỳ pháp nhân nào → từ chối.</summary>
    private async Task<Result?> DenyAsync(Channel channel, CancellationToken ct)
    {
        if (UserId is not { } userId) return Result.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
        // Rule 40: .import là quyền độc lập — có ta.schedule.edit mà không có ta.schedule.import thì không được nhập,
        // và có ta.schedule.import mà không có ta.schedule.edit thì không được sửa trên lưới.
        return await _permissions.HasAnyScopePermissionAsync(userId, channel.Permission, ct)
            ? null
            : Result.Fail("FORBIDDEN", $"Bạn không có quyền {channel.Permission}.");
    }

    private static string Vi(DateOnly date) => date.ToString("dd'/'MM'/'yyyy", CultureInfo.InvariantCulture);

    private static Result<T> Fail<T>(Result failure) => Result<T>.Fail(failure.ErrorCode!, failure.Message!);

    private static Result<T> Fail<T>(string code, string message) => Result<T>.Fail(code, message);
}
