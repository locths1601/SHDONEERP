using System.IO.Compression;
using ShdOneErp.Application.Common.Interfaces;
using ShdOneErp.Application.Common.Models;
using ShdOneErp.Application.Modules.StudentDirectory.Common;
using ShdOneErp.Application.Modules.StudentDirectory.DTOs;
using ShdOneErp.Application.Modules.StudentDirectory.Interfaces;

namespace ShdOneErp.Infrastructure.Persistence.StoredProcedures.ReadServices;

/// <summary>
/// Read-side tài chính bảo lãnh, invoice, file xuất (migration 20261113_0041) — chỉ gọi Stored Procedure.
///   sp_Student_Sponsorship_GetByPartyId   (@PartyId, @CurrentUserId)
///   sp_Student_Invoice_GetList            (@CurrentUserId, filters, paging)  -> summary, rows
///   sp_Student_Checklist_GetExportFiles   (@CurrentUserId, @PartyId, @ItemId, @StageCode, @PassedOnly)
/// </summary>
public class StudentFinanceReadService : IStudentFinanceReadService
{
    private readonly ISpExecutor _spExecutor;
    private readonly ICurrentUser _currentUser;

    public StudentFinanceReadService(ISpExecutor spExecutor, ICurrentUser currentUser)
    {
        _spExecutor = spExecutor;
        _currentUser = currentUser;
    }

    public Task<IReadOnlyList<StudentSponsorshipFileDto>> GetSponsorshipsAsync(Guid partyId, CancellationToken cancellationToken = default) =>
        _spExecutor.ExecuteStoredProcedureListAsync<StudentSponsorshipFileDto>(
            "sp_Student_Sponsorship_GetByPartyId",
            new { PartyId = partyId, CurrentUserId = _currentUser.UserId },
            cancellationToken);

    public Task<StudentInvoiceListResultDto> GetInvoicesAsync(StudentInvoiceQuery query, CancellationToken cancellationToken = default)
    {
        var page = query.PageNumber < 1 ? 1 : query.PageNumber;
        var size = query.PageSize is < 1 or > 200 ? 50 : query.PageSize;
        return _spExecutor.ExecuteStoredProcedureMultipleAsync<StudentInvoiceListResultDto>(
            "sp_Student_Invoice_GetList",
            async reader =>
            {
                var summary = await reader.ReadFirstOrDefaultAsync<StudentInvoiceSummaryDto>() ?? new StudentInvoiceSummaryDto();
                var items = (await reader.ReadListAsync<StudentSchoolInvoiceDto>()).ToList();
                return new StudentInvoiceListResultDto
                {
                    Summary = summary,
                    Items = items,
                    TotalCount = items.Count > 0 ? items[0].TotalRows : 0,
                    PageNumber = page,
                    PageSize = size
                };
            },
            new
            {
                CurrentUserId = _currentUser.UserId,
                query.PartyId,
                SearchTerm = query.SearchTerm,
                Status = string.IsNullOrWhiteSpace(query.Status) ? null : query.Status,
                query.IntakeTermItemId,
                query.TargetSchoolItemId,
                DueFilter = string.IsNullOrWhiteSpace(query.DueFilter) ? null : query.DueFilter,
                PageNumber = page,
                PageSize = size
            },
            cancellationToken);
    }

    public Task<IReadOnlyList<StudentChecklistExportFileDto>> GetExportFilesAsync(
        Guid? partyId, Guid? itemId, string? stageCode, bool passedOnly, CancellationToken cancellationToken = default) =>
        _spExecutor.ExecuteStoredProcedureListAsync<StudentChecklistExportFileDto>(
            "sp_Student_Checklist_GetExportFiles",
            new
            {
                CurrentUserId = _currentUser.UserId,
                PartyId = partyId,
                ItemId = itemId,
                StageCode = string.IsNullOrWhiteSpace(stageCode) ? null : stageCode,
                PassedOnly = passedOnly
            },
            cancellationToken);
}

/// <summary>
/// Tải bản scan theo tên file chuẩn Phụ lục 4A và đóng gói ZIP theo học viên (G21, US-KR-04).
///   - Danh sách file lấy từ SP (đã áp Data Scope); từng file đọc qua IDocumentStorageService
///     với quyền student.directory.view (kiểm tra lại quyền theo pháp nhân của tài liệu).
///   - ZIP: thư mục theo giai đoạn, tên file chuẩn, chống trùng tên & ZIP traversal; giới hạn 300 file / 500MB.
/// </summary>
public class StudentDossierExportService : IStudentDossierExportService
{
    private const string ViewPermission = "student.directory.view";
    private const int MaxFiles = 300;
    private const long MaxTotalBytes = 500L * 1024 * 1024;

    private readonly IStudentFinanceReadService _readService;
    private readonly IDocumentStorageService _documentStorage;
    private readonly ICurrentUser _currentUser;

    public StudentDossierExportService(IStudentFinanceReadService readService, IDocumentStorageService documentStorage, ICurrentUser currentUser)
    {
        _readService = readService;
        _documentStorage = documentStorage;
        _currentUser = currentUser;
    }

    public async Task<Result<StudentDossierFileResult>> GetItemFileAsync(Guid itemId, CancellationToken cancellationToken = default)
    {
        if (!_currentUser.UserId.HasValue)
            return Result<StudentDossierFileResult>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        var row = (await _readService.GetExportFilesAsync(null, itemId, null, false, cancellationToken)).FirstOrDefault();
        if (row is null)
            return Result<StudentDossierFileResult>.Fail("NOT_FOUND", "Hạng mục chưa có bản scan hoặc nằm ngoài phạm vi được cấp quyền.");

        var stream = await OpenAsync(row.DocumentId, cancellationToken);
        if (stream is null)
            return Result<StudentDossierFileResult>.Fail("FORBIDDEN", "Bạn không có quyền truy cập tài liệu này.");

        return Result<StudentDossierFileResult>.Ok(new StudentDossierFileResult
        {
            Content = stream,
            FileName = StudentDossierFileNaming.BuildFileName(row.FileNamePattern, row.DocumentName, row.DisplayOrder, row.StudentFullName, row.StudentCode, row.OriginalFileName),
            ContentType = string.IsNullOrWhiteSpace(row.ContentType) ? "application/octet-stream" : row.ContentType
        });
    }

    public async Task<Result<StudentDossierFileResult>> BuildZipAsync(Guid partyId, string? stageCode, bool passedOnly, CancellationToken cancellationToken = default)
    {
        if (!_currentUser.UserId.HasValue)
            return Result<StudentDossierFileResult>.Fail("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

        var rows = await _readService.GetExportFilesAsync(partyId, null, stageCode, passedOnly, cancellationToken);
        if (rows.Count == 0)
            return Result<StudentDossierFileResult>.Fail("NO_FILES", passedOnly
                ? "Chưa có bản scan nào ở trạng thái Đạt để xuất."
                : "Học viên chưa có bản scan nào trong checklist để xuất.");
        if (rows.Count > MaxFiles)
            return Result<StudentDossierFileResult>.Fail("BATCH_TOO_LARGE", $"Mỗi lần xuất tối đa {MaxFiles} file. Vui lòng chọn theo giai đoạn.");

        var buffer = new MemoryStream();
        var written = 0;
        long totalBytes = 0;
        using (var zip = new ZipArchive(buffer, ZipArchiveMode.Create, leaveOpen: true))
        {
            var usedNames = new Dictionary<string, HashSet<string>>(StringComparer.OrdinalIgnoreCase);
            // Một tài liệu có thể dùng lại ở nhiều giai đoạn => vẫn xuất theo từng giai đoạn (đúng bộ nộp).
            foreach (var row in rows)
            {
                await using var source = await OpenAsync(row.DocumentId, cancellationToken);
                if (source is null)
                    continue;

                var folder = StudentDossierFileNaming.BuildStageFolder(row.StageOrder, row.StageName);
                if (!usedNames.TryGetValue(folder, out var used))
                    usedNames[folder] = used = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

                var fileName = StudentDossierFileNaming.MakeUnique(
                    StudentDossierFileNaming.BuildFileName(row.FileNamePattern, row.DocumentName, row.DisplayOrder, row.StudentFullName, row.StudentCode, row.OriginalFileName),
                    used);

                var entry = zip.CreateEntry($"{folder}/{fileName}", CompressionLevel.Fastest);
                await using var target = entry.Open();
                var buf = new byte[81920];
                int read;
                while ((read = await source.ReadAsync(buf, cancellationToken)) > 0)
                {
                    totalBytes += read;
                    if (totalBytes > MaxTotalBytes)
                        return Result<StudentDossierFileResult>.Fail("BATCH_TOO_LARGE", "Tổng dung lượng vượt 500MB. Vui lòng xuất theo từng giai đoạn.");
                    await target.WriteAsync(buf.AsMemory(0, read), cancellationToken);
                }
                written++;
            }
        }

        if (written == 0)
            return Result<StudentDossierFileResult>.Fail("FORBIDDEN", "Không có tài liệu nào bạn được quyền tải.");

        buffer.Position = 0;
        var first = rows[0];
        var stageName = string.IsNullOrWhiteSpace(stageCode) ? null : first.StageName;
        return Result<StudentDossierFileResult>.Ok(new StudentDossierFileResult
        {
            Content = buffer,
            FileName = StudentDossierFileNaming.BuildZipName(first.StudentCode, first.StudentFullName, stageName),
            ContentType = "application/zip",
            FileCount = written
        });
    }

    private async Task<Stream?> OpenAsync(Guid documentId, CancellationToken cancellationToken)
    {
        try
        {
            return await _documentStorage.GetDocumentStreamAsync(documentId, _currentUser.UserId!.Value, ViewPermission, cancellationToken);
        }
        catch (UnauthorizedAccessException)
        {
            return null;
        }
    }
}
