using System.Text.Encodings.Web;
using System.Text.Json;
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
/// Nhập log chấm công từ tệp Excel / CSV (TA_CORE_SPEC_V1 §3.3, §7 — Log, ticket T06). Mỗi dòng: mã chấm công × thời gian.
///  - Quyền <c>ta.log.import</c> tại pháp nhân ĐÃ CHỌN; không cần và không thay được bằng quyền log khác (rule 40).
///  - Nhân viên được tìm theo mã chấm công (hồ sơ chấm công) TRONG pháp nhân đã chọn; log ghi vào pháp nhân đó.
///  - Xem trước và lưu dùng CHUNG một lần đọc + xét dòng (<see cref="AnalyzeAsync"/>): lưu là đọc lại chính tệp đó.
///  - Khác nhập đổi ca: dòng không nhận được (mã lạ, trùng, ngoài thời gian làm việc, sai định dạng) chỉ bị BỎ QUA và
///    được báo theo dòng; các dòng còn lại vẫn thành log. Lưu lại chính tệp đó không sinh log trùng.
///  - Lưu tạo MỘT đợt nhập (<see cref="TaLogImportBatch"/>) và ghi log theo lô <see cref="LogsPerChunk"/> dòng, mỗi lô một
///    giao dịch; số dòng đã nhận của đợt nhập được cộng trong chính giao dịch của lô nên luôn khớp số log thật.
///  - Mỗi log phát <c>TaAttendanceLogChangedEvent</c> như khi HR nhập tay (T05).
/// </summary>
public class TaLogsImportService : ITaLogsImportService
{
    public const string ImportPermission = "ta.log.import";
    /// <summary>TBD – default applied: ticket không nêu số; 10.000 dòng ≈ một tháng log của 80 nhân viên chấm 4 lần mỗi ngày.</summary>
    public const int MaxRows = 10_000;
    public const long MaxFileBytes = 5 * 1024 * 1024;
    public const int LogsPerChunk = 500;
    /// <summary>Số dòng bị bỏ qua được lưu lại trong đợt nhập; phần còn lại chỉ còn con số tổng.</summary>
    public const int MaxStoredErrors = 100;
    public const string TemplateFileName = "Mau_nhap_log_cham_cong.xlsx";
    private const int MaxRaceRetries = 3;

    // Tiêu đề cột của file mẫu (khi đọc: không phân biệt dấu, hoa thường, dấu "*").
    public const string ColCode = "Mã chấm công *";
    public const string ColTime = "Thời gian *";
    private static readonly string[] Columns = { ColCode, ColTime };

    private static readonly JsonSerializerOptions ErrorsJsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
    };

    private readonly IShdOneErpDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IPermissionResolver _permissions;
    private readonly ITaPeriodLockGuard _periodLock;

    /// <param name="periodLock">Kiểm kỳ đã khóa (T30/T31) — DI luôn cấp; NULL = bộ mặc định trên cùng DbContext.</param>
    public TaLogsImportService(IShdOneErpDbContext context, ICurrentUser currentUser, IPermissionResolver permissions,
        ITaPeriodLockGuard? periodLock = null)
    {
        _context = context;
        _currentUser = currentUser;
        _permissions = permissions;
        _periodLock = periodLock ?? new TaPeriodLockGuard(context);
    }

    private Guid? UserId => _currentUser.UserId;

    // ------------------------------------------------------------ File mẫu

    public async Task<Result<DownloadedFile>> TemplateAsync(CancellationToken ct = default)
    {
        if (UserId is not { } userId) return Result<DownloadedFile>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
        if (!await _permissions.HasAnyScopePermissionAsync(userId, ImportPermission, ct))
            return Result<DownloadedFile>.Fail("FORBIDDEN", $"Bạn không có quyền {ImportPermission}.");

        var guide = new List<IReadOnlyList<string?>>
        {
            new[] { ColCode, "Bắt buộc", "Mã của nhân viên trên máy chấm công, đúng như đã khai báo ở tab \"Hồ sơ chấm công\" của pháp nhân được chọn khi nhập." },
            new[] { ColTime, "Bắt buộc", "dd/MM/yyyy HH:mm (VD: 01/12/2026 08:03) — giờ địa phương. Giây bị bỏ: log lưu tới phút." },
            new[] { "Mỗi dòng", "", "Một lần chấm công. Không cần ghi vào / ra: hệ thống tự ghép theo ca." },
            new[] { "Giới hạn", "", $"Mỗi tệp tối đa {MaxRows:N0} dòng và 5 MB (.xlsx hoặc .csv)." },
            new[] { "Dòng bị bỏ qua", "", "Mã chấm công chưa khai báo, log trùng (nhân viên đã có log đúng phút đó), giờ ngoài thời gian làm việc của nhân viên, thời gian sai định dạng hoặc chưa tới. Các dòng khác vẫn được nhập." },
            new[] { "Nhập lại", "", "Nhập lại chính tệp này không tạo log trùng." },
        };
        var bytes = StudentExcelPackageHelper.BuildXlsx(
            new StudentExcelPackageHelper.ExcelSheetInput("Log chấm công", Columns, Array.Empty<IReadOnlyList<string?>>()),
            new StudentExcelPackageHelper.ExcelSheetInput("Hướng dẫn", new[] { "Cột", "Bắt buộc", "Cách nhập" }, guide));
        return Result<DownloadedFile>.Ok(new DownloadedFile
        {
            Content = new MemoryStream(bytes),
            FileName = TemplateFileName,
            ContentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        });
    }

    // ------------------------------------------------------------ Xem trước / Lưu

    public Task<Result<TaLogImportPreviewDto>> PreviewAsync(IUploadedFile file, Guid legalEntityId, CancellationToken ct = default)
        => AnalyzeAsync(file, legalEntityId, ct);

    public async Task<Result<TaLogImportCommitResultDto>> CommitAsync(IUploadedFile file, Guid legalEntityId, CancellationToken ct = default)
    {
        var analysis = await AnalyzeAsync(file, legalEntityId, ct);
        if (!analysis.Success) return Result<TaLogImportCommitResultDto>.Fail(analysis.ErrorCode!, analysis.Message!);
        var preview = analysis.Data!;
        if (!preview.CanCommit) return NothingToImport(preview, preview.Rows);

        var userId = UserId!.Value;
        var trackedBefore = _context.ChangeTracker.Entries().Select(e => e.Entity).ToHashSet(ReferenceEqualityComparer.Instance);
        var batch = new TaLogImportBatch(legalEntityId, file.FileName, preview.TotalRows, userId);
        batch.SetErrors(ErrorsJson(preview.Rows));
        _context.TaLogImportBatches.Add(batch);

        var accepted = 0;
        var lostRace = false;
        foreach (var chunk in preview.Rows.Where(r => r.Result == TaLogImportRowResults.Accepted).Chunk(LogsPerChunk))
        {
            var rows = chunk.ToList();
            for (var attempt = 0; rows.Count > 0; attempt++)
            {
                try
                {
                    var current = rows;
                    // T38: kiểm lại kỳ đã khóa trong giao dịch ghi của lô (kỳ có thể vừa bị khóa sau lúc xem trước): dòng thuộc kỳ
                    // vừa khóa được bỏ với kết quả PeriodLocked, như lúc xem trước. Khung chạy lại được (lỗi kết nối tạm thời).
                    var written = await _periodLock.WriteAsync(new[] { legalEntityId }, async () =>
                    {
                        Release(trackedBefore, batch);
                        if (TaLogsImportRowEvaluator.AcceptedDateRange(current) is { } range)
                            TaLogsImportRowEvaluator.MarkLocked(current, legalEntityId,
                                await _periodLock.ListLockedAsync(new[] { legalEntityId }, range.From, range.To, ct));
                        var kept = current.Where(r => r.Result == TaLogImportRowResults.Accepted).ToList();
                        if (kept.Count == 0) return Result.Ok();
                        foreach (var row in kept)
                            _context.TaAttendanceLogs.Add(TaAttendanceLog.CreateImported(row.EmployeeId!.Value, legalEntityId, row.LogTime!.Value, batch.Id, userId));
                        batch.SetAccepted(accepted + kept.Count);
                        await _context.SaveChangesAsync(ct);
                        return Result.Ok();
                    }, ct);
                    if (!written.Success) return Result<TaLogImportCommitResultDto>.Fail(written.ErrorCode!, written.Message!);
                    var savedRows = rows.Count(r => r.Result == TaLogImportRowResults.Accepted);
                    if (savedRows != rows.Count) lostRace = true;   // có dòng vừa thuộc kỳ khóa: ghi lại kết quả từng dòng
                    accepted += savedRows;
                    Release(trackedBefore, batch);
                    break;
                }
                catch (DbUpdateException ex) when (TaDbErrors.IsDuplicateKey(ex) && attempt < MaxRaceRetries)
                {
                    // Người / nguồn khác vừa ghi log đúng phút đó (index duy nhất của migration 0129): bỏ lô đang dở,
                    // đọc lại log đang có rồi ghi lại phần chưa trùng. Dòng vừa bị trùng được báo như mọi dòng trùng khác.
                    Release(trackedBefore, batch);
                    batch.SetAccepted(accepted);
                    var existing = await ExistingActiveAsync(legalEntityId, rows, ct);
                    foreach (var row in rows.Where(r => existing.Contains((r.EmployeeId!.Value, r.LogTime!.Value))))
                    {
                        row.Result = TaLogImportRowResults.Duplicate;
                        row.Message = "Nhân viên vừa có log chấm công đúng phút này từ nguồn khác.";
                        lostRace = true;
                    }
                    rows = rows.Where(r => r.Result == TaLogImportRowResults.Accepted).ToList();
                }
            }
        }

        if (accepted == 0)
        {
            // Mọi dòng được nhận lúc xem trước đều vừa bị nguồn khác ghi trước: không có gì để lưu, không tạo đợt nhập.
            _context.ChangeTracker.Entries().Where(e => ReferenceEquals(e.Entity, batch)).ToList().ForEach(e => e.State = EntityState.Detached);
            return NothingToImport(Count(new TaLogImportPreviewDto(), preview.Rows), preview.Rows);
        }
        if (lostRace)
        {
            batch.SetErrors(ErrorsJson(preview.Rows));
            await _context.SaveChangesAsync(ct);
            Release(trackedBefore, batch);
        }

        var saved = preview.Rows.Where(r => r.Result == TaLogImportRowResults.Accepted).ToList();
        var result = Count(new TaLogImportCommitResultDto
        {
            BatchId = batch.Id,
            EmployeeCount = saved.Select(r => r.EmployeeId).Distinct().Count(),
            FromDate = saved.Min(r => r.LogTime)?.Date,
            ToDate = saved.Max(r => r.LogTime)?.Date,
        }, preview.Rows);
        return Result<TaLogImportCommitResultDto>.Ok(result, result.RejectedRows == 0
            ? $"Đã nhập {result.AcceptedRows} log chấm công."
            : $"Đã nhập {result.AcceptedRows} log chấm công, bỏ qua {result.RejectedRows} dòng.");
    }

    private static Result<TaLogImportCommitResultDto> NothingToImport(TaLogImportCounts counts, IEnumerable<TaLogImportRowDto> rows)
        => rows.FirstOrDefault(r => r.Result == TaLogImportRowResults.PeriodLocked) is { } locked
            // T31: không còn gì để nhập và có dòng thuộc kỳ đã khóa → báo đúng mã khóa kỳ như mọi đường ghi khác của module.
            ? Result<TaLogImportCommitResultDto>.Fail(TaPeriodLock.ErrorCode,
                $"Không có dòng nào nhập được: {counts.PeriodLockedRows} dòng thuộc kỳ công đã khóa (dòng {locked.RowNumber}: {locked.Message})" +
                (counts.RejectedRows > counts.PeriodLockedRows ? $", {counts.RejectedRows - counts.PeriodLockedRows} dòng bị bỏ qua vì lý do khác" : "") +
                ". Người có quyền quản lý kỳ công phải mở lại kỳ trước.")
            : Result<TaLogImportCommitResultDto>.Fail("NOTHING_TO_IMPORT",
            counts.DuplicateRows == counts.TotalRows
                ? "Mọi dòng của tệp đã có log đúng phút đó — tệp này đã được nhập. Không có log mới nào được tạo."
                : $"Không có dòng nào nhập được ({counts.RejectedRows} dòng bị bỏ qua). Hãy xem lý do ở từng dòng.");

    // ------------------------------------------------------------ Đọc + xét tệp (dùng chung cho xem trước và lưu)

    /// <summary>Chỉ đọc: không theo dõi và không ghi gì.</summary>
    private async Task<Result<TaLogImportPreviewDto>> AnalyzeAsync(IUploadedFile file, Guid legalEntityId, CancellationToken ct)
    {
        if (UserId is null) return Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
        if (legalEntityId == Guid.Empty) return Fail("LEGAL_ENTITY_REQUIRED", "Phải chọn pháp nhân của tệp log.");
        // Cổng thứ hai sau policy của endpoint (rule 40): quyền nhập phải có tại ĐÚNG pháp nhân đã chọn; có quyền log khác không đủ.
        if (!await TaPermissions.HasAsync(_permissions, UserId, ImportPermission, legalEntityId, ct))
            return Fail("FORBIDDEN", $"Bạn không có quyền {ImportPermission} tại pháp nhân này.");
        var legalEntityName = await _context.LegalEntities.AsNoTracking().Where(l => l.Id == legalEntityId).Select(l => l.Name).FirstOrDefaultAsync(ct);
        if (legalEntityName == null) return Fail("LEGAL_ENTITY_NOT_FOUND", "Không tìm thấy pháp nhân.");

        var read = ReadRows(file);
        if (!read.Success) return Fail(read.ErrorCode!, read.Message!);
        var rows = read.Data!;

        // ---- Tra cứu một lần cho cả tệp: hồ sơ chấm công của pháp nhân đã chọn có mã xuất hiện trong tệp.
        var employees = await TaLogsEmployeeCodeLookup.EmployeesAsync(_context, legalEntityId, rows.Select(r => r.AttendanceCode), ct);
        var employeeIds = employees.Select(e => e.EmployeeId).Distinct().ToList();

        var times = rows.Where(r => r.LogTime.HasValue).Select(r => TaAttendanceLog.TruncateToMinute(r.LogTime!.Value)).ToList();
        var existing = employeeIds.Count > 0 && times.Count > 0
            ? await ExistingActiveAsync(employeeIds, times.Min(), times.Max(), ct)
            : new HashSet<(Guid, DateTime)>();

        var evaluated = TaLogsImportRowEvaluator.Evaluate(rows, employees, existing, TaClock.Today());
        // T31: log không được thêm vào ngày của kỳ công đã khóa (pháp nhân đã chọn = pháp nhân ghi trên log).
        if (TaLogsImportRowEvaluator.AcceptedDateRange(evaluated) is { } range)
            TaLogsImportRowEvaluator.MarkLocked(evaluated, legalEntityId,
                await _periodLock.ListLockedAsync(new[] { legalEntityId }, range.From, range.To, ct));
        var acceptedRows = evaluated.Where(r => r.Result == TaLogImportRowResults.Accepted).ToList();
        var preview = Count(new TaLogImportPreviewDto
        {
            FileName = file.FileName,
            LegalEntityId = legalEntityId,
            LegalEntityName = legalEntityName,
            EmployeeCount = acceptedRows.Select(r => r.EmployeeId).Distinct().Count(),
            FromDate = acceptedRows.Count > 0 ? acceptedRows.Min(r => r.LogTime)!.Value.Date : null,
            ToDate = acceptedRows.Count > 0 ? acceptedRows.Max(r => r.LogTime)!.Value.Date : null,
            CanCommit = acceptedRows.Count > 0,
            Rows = evaluated,
        }, evaluated);
        return Result<TaLogImportPreviewDto>.Ok(preview);
    }

    private static T Count<T>(T counts, IReadOnlyCollection<TaLogImportRowDto> rows) where T : TaLogImportCounts
    {
        counts.TotalRows = rows.Count;
        counts.AcceptedRows = rows.Count(r => r.Result == TaLogImportRowResults.Accepted);
        counts.DuplicateRows = rows.Count(r => r.Result == TaLogImportRowResults.Duplicate);
        counts.UnknownCodeRows = rows.Count(r => r.Result == TaLogImportRowResults.UnknownCode);
        counts.OutsideEmploymentRows = rows.Count(r => r.Result == TaLogImportRowResults.OutsideEmployment);
        counts.InvalidRows = rows.Count(r => r.Result == TaLogImportRowResults.Invalid);
        counts.PeriodLockedRows = rows.Count(r => r.Result == TaLogImportRowResults.PeriodLocked);
        return counts;
    }

    private Task<HashSet<(Guid, DateTime)>> ExistingActiveAsync(Guid legalEntityId, IReadOnlyCollection<TaLogImportRowDto> rows, CancellationToken ct)
        => ExistingActiveAsync(rows.Select(r => r.EmployeeId!.Value).Distinct().ToList(), rows.Min(r => r.LogTime!.Value), rows.Max(r => r.LogTime!.Value), ct);

    /// <summary>Log còn hiệu lực của các nhân viên trong khoảng giờ của tệp — ở MỌI pháp nhân, vì trùng xét theo nhân viên + phút.</summary>
    private Task<HashSet<(Guid, DateTime)>> ExistingActiveAsync(List<Guid> employeeIds, DateTime from, DateTime to, CancellationToken ct)
        => TaLogsEmployeeCodeLookup.ExistingActiveAsync(_context, employeeIds, from, to, ct);

    /// <summary>Tách tệp thành các dòng thô (mã chấm công, thời gian); chưa tra cứu dữ liệu.</summary>
    private static Result<List<TaLogImportRawRow>> ReadRows(IUploadedFile file)
    {
        if (file.Length == 0) return Result<List<TaLogImportRawRow>>.Fail("INVALID_FILE", "Tệp rỗng.");
        if (file.Length > MaxFileBytes) return Result<List<TaLogImportRawRow>>.Fail("FILE_TOO_LARGE", "Tệp quá lớn (tối đa 5 MB).");

        StudentExcelPackageHelper.ParsedTabularData parsed;
        try
        {
            using var stream = file.OpenReadStream();
            parsed = StudentExcelPackageHelper.ParseFile(stream, file.FileName, MaxRows + 1);
        }
        catch (Exception ex) when (ex is InvalidDataException or System.Xml.XmlException or IOException)
        {
            return Result<List<TaLogImportRawRow>>.Fail("INVALID_FILE",
                ex is InvalidDataException ? ex.Message : "Không đọc được tệp. Hãy dùng file mẫu .xlsx.");
        }

        var headers = parsed.Headers.Where(h => !string.IsNullOrWhiteSpace(h)).GroupBy(TaImportText.HeaderKey).ToDictionary(g => g.Key, g => g.First());
        string? Header(string column) => headers.GetValueOrDefault(TaImportText.HeaderKey(column));
        var missing = Columns.Where(c => Header(c) == null).Select(c => c.TrimEnd(' ', '*')).ToList();
        if (missing.Count > 0)
            return Result<List<TaLogImportRawRow>>.Fail("TEMPLATE_MISMATCH", $"Tệp thiếu cột: {string.Join(", ", missing)}. Hãy dùng file mẫu.");

        var dataRows = parsed.Rows.Where(r => r.Values.Any(v => !string.IsNullOrWhiteSpace(v))).ToList();
        if (dataRows.Count == 0) return Result<List<TaLogImportRawRow>>.Fail("EMPTY_FILE", "Tệp chưa có dòng dữ liệu nào.");
        if (dataRows.Count > MaxRows)
            return Result<List<TaLogImportRawRow>>.Fail("TOO_MANY_ROWS", $"Tối đa {MaxRows:N0} dòng mỗi lần nhập. Hãy tách tệp theo khoảng ngày.");

        string Cell(Dictionary<string, string> row, string column)
        {
            var header = Header(column);
            return header != null && row.TryGetValue(header, out var value) ? value.Trim() : string.Empty;
        }

        var rows = new List<TaLogImportRawRow>(dataRows.Count);
        for (var i = 0; i < dataRows.Count; i++)
        {
            var timeText = Cell(dataRows[i], ColTime);
            rows.Add(new TaLogImportRawRow(
                i + 2, // dòng 1 là tiêu đề
                Cell(dataRows[i], ColCode),
                timeText,
                TaImportDateTime.TryParse(timeText, out var time) ? time : null));
        }
        return Result<List<TaLogImportRawRow>>.Ok(rows);
    }

    // ------------------------------------------------------------ Helpers

    /// <summary>Các dòng bị bỏ qua (tối đa <see cref="MaxStoredErrors"/>) để xem lại ở lịch sử nhập; null khi không có.</summary>
    private static string? ErrorsJson(IEnumerable<TaLogImportRowDto> rows)
    {
        var errors = rows.Where(r => r.Result != TaLogImportRowResults.Accepted).Take(MaxStoredErrors)
            .Select(r => new TaLogImportBatchErrorDto { Row = r.RowNumber, Code = Cut(r.AttendanceCode), Time = Cut(r.TimeText), Result = r.Result, Message = r.Message })
            .ToList();
        return errors.Count == 0 ? null : JsonSerializer.Serialize(errors, ErrorsJsonOptions);
    }

    private static string Cut(string text) => text.Length <= 60 ? text : text[..60] + "…";

    /// <summary>Nhả khỏi change tracker mọi thứ lô vừa xong đưa vào (log, outbox, dòng nhật ký) — trừ đợt nhập còn dùng tiếp.</summary>
    private void Release(HashSet<object> trackedBefore, TaLogImportBatch batch)
    {
        foreach (var entry in _context.ChangeTracker.Entries().ToList())
            if (!ReferenceEquals(entry.Entity, batch) && !trackedBefore.Contains(entry.Entity)) entry.State = EntityState.Detached;
    }

    private static Result<TaLogImportPreviewDto> Fail(string code, string message) => Result<TaLogImportPreviewDto>.Fail(code, message);
}
